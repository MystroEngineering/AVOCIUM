import { Body, Controller, Delete, Get, HttpCode, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { SessionService } from '../auth/session.service';
import { randomToken, sha256 } from '../common/crypto';
import { forbidden, invalid, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { fromDate, texte, uuid, Zod } from '../common/validation';
import { DocumentsService } from '../documents/documents.service';
import { NotificationsService } from '../notifications/notifications.service';

const invitation = z.object({ email: z.string().trim().toLowerCase().email().max(254), partieIds: z.array(uuid).min(1).max(10), dureeHeures: z.number().int().min(1).max(168).default(72) }).strict();
const publication = z.discriminatedUnion('type', [
  z.object({ type: z.literal('AUDIENCE'), partieId: uuid, audienceId: uuid }).strict(),
  z.object({ type: z.literal('STATUT'), partieId: uuid, message: z.string().trim().max(1000).optional() }).strict(),
]);
const depot = z.object({ titre: texte(200) });
const upload = () => FileInterceptor('fichier', { storage: memoryStorage(), limits: { fileSize: Number(process.env.UPLOAD_MAX_BYTES || 20 * 1024 * 1024), files: 1 } });

/** Catégorie des pièces déposées par un client : visibles du cabinet, jamais d'un autre client sans publication. */
export const CATEGORIE_DEPOT_CLIENT = 'DEPOT_CLIENT';

/**
 * Portail client (COM-02).
 * Côté cabinet : invitations expirables et révocables liées aux clients représentés, publication explicite d'une audience,
 * d'un état du dossier ou d'une version de pièce (POST /documents/versions/:vid/publications), retrait, révocation d'accès.
 * Côté client : ses dossiers, uniquement les éléments publiés pour les parties qu'il représente, dépôt de pièces en quarantaine.
 * Aucune note interne n'est exposée : les réponses du portail sont construites champ par champ.
 */
@Controller()
export class PortailController {
  constructor(
    private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly sessions: SessionService,
    private readonly documents: DocumentsService, private readonly notifications: NotificationsService,
  ) {}

  // ——— Côté cabinet ———

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('portail/invitations')
  async inviter(@Acteur() actor: Actor, @Body(new Zod(invitation)) body: z.infer<typeof invitation>) {
    await this.access.exiger(actor, 'portail.inviter');
    const parties = [...new Set(body.partieIds)];
    if ((await this.prisma.partie.count({ where: { id: { in: parties }, cabinetId: actor.cabinetId } })) !== parties.length) throw invalid('Partie inconnue dans ce cabinet.');
    const jeton = randomToken();
    const row = await this.prisma.invitation.create({
      data: { cabinetId: actor.cabinetId, email: body.email, role: 'CLIENT', partieIds: parties, tokenHash: sha256(jeton), expireLe: new Date(Date.now() + body.dureeHeures * 3_600_000), creeParId: actor.utilisateurId },
    });
    await this.audit.log(actor, { action: 'portail.invitation', objetType: 'Invitation', objetId: row.id, details: { parties: parties.length, dureeHeures: body.dureeHeures } });
    // Le jeton n'est montré qu'une fois ; le cabinet le transmet au client par le canal de son choix.
    return { id: row.id, email: row.email, partieIds: row.partieIds, expireLe: row.expireLe, jeton };
  }

  @Delete('portail/invitations/:id')
  @HttpCode(204)
  async revoquerInvitation(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'portail.inviter');
    const updated = await this.prisma.invitation.updateMany({ where: { id, cabinetId: actor.cabinetId, role: 'CLIENT', accepteeLe: null, revoqueeLe: null }, data: { revoqueeLe: new Date() } });
    if (!updated.count) throw notFound('Invitation');
    await this.audit.log(actor, { action: 'portail.invitation.revoquee', objetType: 'Invitation', objetId: id });
  }

  /** Comptes invités et invitations en cours, avec les clients représentés. */
  @Get('portail/acces')
  async acces(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'portail.inviter');
    const [comptes, invitations] = await Promise.all([
      this.prisma.appartenance.findMany({ where: { cabinetId: actor.cabinetId, role: 'CLIENT' }, include: { utilisateur: { select: { nom: true, email: true } }, accesClients: { include: { partie: { select: { id: true, nom: true } } } } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.invitation.findMany({ where: { cabinetId: actor.cabinetId, role: 'CLIENT', accepteeLe: null, revoqueeLe: null, expireLe: { gt: new Date() } }, orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      comptes: comptes.map(row => ({ appartenanceId: row.id, nom: row.utilisateur.nom, email: row.utilisateur.email, actif: row.actif, parties: row.accesClients.map(item => item.partie) })),
      invitations: invitations.map(row => ({ id: row.id, email: row.email, partieIds: row.partieIds, expireLe: row.expireLe })),
    };
  }

  /** Retire un client représenté d'un compte : la consultation et le téléchargement suivants sont refusés. */
  @Delete('portail/acces/:appartenanceId/parties/:partieId')
  @HttpCode(204)
  async retirerPartie(@Acteur() actor: Actor, @Param('appartenanceId', new Zod(uuid)) appartenanceId: string, @Param('partieId', new Zod(uuid)) partieId: string) {
    await this.access.exiger(actor, 'portail.inviter');
    const deleted = await this.prisma.accesClient.deleteMany({ where: { appartenanceId, partieId, cabinetId: actor.cabinetId } });
    if (!deleted.count) throw notFound('Accès');
    await this.audit.log(actor, { action: 'portail.acces.retire', objetType: 'Appartenance', objetId: appartenanceId, details: { partieId } });
  }

  /** Révocation complète d'un compte invité : accès coupés, sessions fermées immédiatement. */
  @Post('portail/acces/:appartenanceId/revocation')
  @HttpCode(200)
  async revoquer(@Acteur() actor: Actor, @Param('appartenanceId', new Zod(uuid)) appartenanceId: string) {
    await this.access.exiger(actor, 'portail.inviter');
    const compte = await this.prisma.appartenance.findFirst({ where: { id: appartenanceId, cabinetId: actor.cabinetId, role: 'CLIENT' } });
    if (!compte) throw notFound('Compte client');
    await this.prisma.$transaction(async tx => {
      await tx.appartenance.update({ where: { id: compte.id }, data: { actif: false } });
      await tx.accesClient.deleteMany({ where: { appartenanceId: compte.id } });
      await tx.session.updateMany({ where: { appartenanceId: compte.id, revoqueeLe: null }, data: { revoqueeLe: new Date() } });
      await this.audit.log(actor, { action: 'portail.acces.revoque', objetType: 'Appartenance', objetId: compte.id }, tx);
    });
    return { appartenanceId: compte.id, actif: false };
  }

  /** Publication explicite pour un client du dossier : une audience (avec ses rappels) ou l'état du dossier. */
  @Post('dossiers/:id/publications')
  async publier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(publication)) body: z.infer<typeof publication>) {
    const dossier = await this.access.dossier(actor, 'portail.publier', id);
    const client = await this.prisma.partieDossier.findFirst({ where: { dossierId: id, partieId: body.partieId, role: 'CLIENT', fin: null } });
    if (!client) throw invalid('Cette partie n’est pas cliente du dossier.');
    const row = await this.prisma.$transaction(async tx => {
      if (body.type === 'AUDIENCE') {
        const audience = await tx.audience.findFirst({ where: { id: body.audienceId, dossierId: id, cabinetId: actor.cabinetId } });
        if (!audience) throw invalid('Audience inconnue dans ce dossier.');
        const existante = await tx.publication.findFirst({ where: { audienceId: audience.id, partieId: body.partieId, retireLe: null } });
        if (existante) return existante;
        const created = await tx.publication.create({ data: { cabinetId: actor.cabinetId, dossierId: id, partieId: body.partieId, audienceId: audience.id, type: 'AUDIENCE', publieParId: actor.utilisateurId } });
        await this.notifications.planifierRappelsAudience(tx, actor.cabinetId, audience.id, actor.utilisateurId);
        await this.audit.log(actor, { action: 'portail.publication', objetType: 'Audience', objetId: audience.id, details: { partieId: body.partieId } }, tx);
        return created;
      }
      const created = await tx.publication.create({
        data: { cabinetId: actor.cabinetId, dossierId: id, partieId: body.partieId, type: 'STATUT', contenu: { statut: dossier.statut, message: body.message ?? null }, publieParId: actor.utilisateurId },
      });
      await this.audit.log(actor, { action: 'portail.publication', objetType: 'Dossier', objetId: id, details: { partieId: body.partieId, type: 'STATUT' } }, tx);
      return created;
    });
    return this.publicationDto(row);
  }

  @Get('dossiers/:id/publications')
  async publications(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.dossier(actor, 'portail.publier', id);
    const rows = await this.prisma.publication.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId }, orderBy: { publieLe: 'desc' } });
    return rows.map(row => this.publicationDto(row));
  }

  /** Retrait d'une publication, quel que soit son type ; les rappels client d'une audience retirée sont annulés. */
  @Delete('publications/:id')
  @HttpCode(204)
  async retirer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const row = await this.prisma.publication.findFirst({ where: { id, cabinetId: actor.cabinetId, retireLe: null } });
    if (!row) throw notFound('Publication');
    await this.access.dossier(actor, 'portail.publier', row.dossierId);
    await this.prisma.$transaction(async tx => {
      await tx.publication.update({ where: { id }, data: { retireLe: new Date() } });
      if (row.audienceId) {
        const rappels = await tx.notification.findMany({ where: { cabinetId: actor.cabinetId, destinataire: row.partieId, evenementCle: { startsWith: `rappel:audience:${row.audienceId}:` }, statut: { in: ['EN_ATTENTE', 'A_VALIDER'] } }, select: { evenementCle: true } });
        for (const cle of new Set(rappels.map(item => item.evenementCle))) {
          await tx.notification.updateMany({ where: { cabinetId: actor.cabinetId, evenementCle: cle, destinataire: row.partieId, statut: { in: ['EN_ATTENTE', 'A_VALIDER'] } }, data: { statut: 'ANNULEE', annuleeLe: new Date() } });
        }
      }
      await this.audit.log(actor, { action: 'portail.depublication', objetType: 'Publication', objetId: id }, tx);
    });
  }

  // ——— Côté client ———

  /** Dossiers du client : seulement ceux où un élément a été publié pour une partie qu'il représente. */
  @Get('portail/dossiers')
  async mesDossiers(@Acteur() actor: Actor) {
    this.exigerClient(actor);
    const publications = await this.access.publicationsClient(actor);
    const ids = [...new Set(publications.map(row => row.dossierId))];
    const [dossiers, statuts, audiences] = await Promise.all([
      this.prisma.dossier.findMany({ where: { id: { in: ids }, cabinetId: actor.cabinetId }, select: { id: true, reference: true, objet: true }, orderBy: { reference: 'asc' } }),
      this.publicationsActives(actor, ids, 'STATUT'),
      this.publicationsActives(actor, ids, 'AUDIENCE'),
    ]);
    const futures = await this.prisma.audience.findMany({ where: { id: { in: audiences.map(row => row.audienceId!).filter(Boolean) }, statut: 'PROGRAMMEE', date: { gte: new Date(new Date().toISOString().slice(0, 10)) } }, orderBy: [{ date: 'asc' }, { heure: 'asc' }] });
    return dossiers.map(dossier => {
      const statut = statuts.find(row => row.dossierId === dossier.id);
      const prochaine = futures.find(row => row.dossierId === dossier.id);
      return { ...dossier, statut: statut ? statut.contenu : null, prochaineAudience: prochaine ? { date: fromDate(prochaine.date), heure: prochaine.heure, tribunal: prochaine.tribunal, salle: prochaine.salle } : null };
    });
  }

  /** Un dossier vu du portail : états, audiences et pièces publiés pour ce client, et ses propres dépôts. */
  @Get('portail/dossiers/:id')
  async monDossier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    this.exigerClient(actor);
    const dossier = await this.access.dossier(actor, 'dossier.lire', id);
    const [statuts, audiencesPubliees, pieces] = await Promise.all([
      this.publicationsActives(actor, [id], 'STATUT'),
      this.publicationsActives(actor, [id], 'AUDIENCE'),
      this.publicationsActives(actor, [id], 'DOCUMENT'),
    ]);
    const [audiences, versions, depots] = await Promise.all([
      this.prisma.audience.findMany({ where: { id: { in: audiencesPubliees.map(row => row.audienceId!).filter(Boolean) }, cabinetId: actor.cabinetId }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { heure: 'asc' }] }),
      this.prisma.documentVersion.findMany({ where: { id: { in: pieces.map(row => row.versionId!).filter(Boolean) }, cabinetId: actor.cabinetId }, include: { document: { select: { id: true, titre: true } } } }),
      this.prisma.documentVersion.findMany({ where: { cabinetId: actor.cabinetId, deposeParId: actor.utilisateurId, document: { dossierId: id, categorie: CATEGORIE_DEPOT_CLIENT } }, include: { document: { select: { id: true, titre: true } } }, orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      dossier: { id: dossier.id, reference: dossier.reference, objet: dossier.objet },
      statuts: statuts.map(row => ({ publieLe: row.publieLe, ...(row.contenu as object) })),
      audiences: audiences.map(row => ({ id: row.id, date: fromDate(row.date), heure: row.heure, tribunal: row.tribunal, salle: row.salle, statut: row.statut })),
      pieces: versions.map(row => ({ documentId: row.document.id, titre: row.document.titre, versionId: row.id, numero: row.numero, nom: row.nomOriginal, taille: row.taille, statut: row.statut, telechargeable: row.statut === 'DISPONIBLE' })),
      depots: depots.map(row => ({ documentId: row.document.id, titre: row.document.titre, versionId: row.id, nom: row.nomOriginal, taille: row.taille, statut: row.statut, deposeLe: row.createdAt })),
    };
  }

  /** Dépôt d'une pièce par le client : quarantaine et analyse antivirus comme toute pièce, visible du cabinet. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('portail/dossiers/:id/documents')
  @UseInterceptors(upload())
  async deposer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(depot)) body: z.infer<typeof depot>, @UploadedFile() file?: Express.Multer.File) {
    this.exigerClient(actor);
    if (!file) throw invalid('Fichier manquant (champ « fichier »).');
    await this.access.dossier(actor, 'dossier.lire', id);
    const result = await this.prisma.$transaction(async tx => {
      const document = await tx.document.create({ data: { cabinetId: actor.cabinetId, dossierId: id, titre: body.titre, categorie: CATEGORIE_DEPOT_CLIENT, confidentiel: false } });
      const version = await this.documents.deposer(actor, document.id, file.originalname, file.buffer, tx);
      return { document, version };
    });
    return { documentId: result.document.id, titre: result.document.titre, versionId: result.version.id, nom: result.version.nomOriginal, statut: result.version.statut };
  }

  private exigerClient(actor: Actor) {
    if (actor.role !== 'CLIENT') throw forbidden('Espace réservé aux comptes clients.');
  }

  private async publicationsActives(actor: Actor, dossierIds: string[], type: 'STATUT' | 'AUDIENCE' | 'DOCUMENT') {
    const parties = (await this.prisma.accesClient.findMany({ where: { appartenanceId: actor.appartenanceId }, select: { partieId: true } })).map(row => row.partieId);
    return this.prisma.publication.findMany({ where: { cabinetId: actor.cabinetId, dossierId: { in: dossierIds }, partieId: { in: parties }, retireLe: null, type }, orderBy: { publieLe: 'desc' } });
  }

  private publicationDto(row: { id: string; dossierId: string; partieId: string; type: string; audienceId: string | null; versionId: string | null; contenu: unknown; publieLe: Date; retireLe: Date | null }) {
    return { id: row.id, dossierId: row.dossierId, partieId: row.partieId, type: row.type, audienceId: row.audienceId, versionId: row.versionId, contenu: row.contenu, publieLe: row.publieLe, retireLe: row.retireLe };
  }
}

