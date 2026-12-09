import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { CATEGORIE_FINANCE } from '../access/policy';
import { AuditService } from '../audit/audit.service';
import { ApiError, forbidden, invalid, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { texte, uuid, Zod } from '../common/validation';
import { page, pageArgs, paginationSchema } from '../common/pagination';
import { DocumentsService } from './documents.service';
import { StorageService } from './storage.service';

const upload = () => FileInterceptor('fichier', { storage: memoryStorage(), limits: { fileSize: Number(process.env.UPLOAD_MAX_BYTES || 20 * 1024 * 1024), files: 1 } });
const listePieces = paginationSchema(['createdAt', 'titre'] as const).extend({ dossierId: uuid.optional() });
const meta = z.object({ titre: texte(200), categorie: z.string().trim().min(1).max(40).default('PIECE'), confidentiel: z.enum(['true', 'false']).default('false') });
const publication = z.object({ partieId: uuid });

@Controller()
export class DocumentsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly documents: DocumentsService, private readonly storage: StorageService, private readonly audit: AuditService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('dossiers/:id/documents')
  @UseInterceptors(upload())
  async deposer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) dossierId: string, @Body(new Zod(meta)) body: z.infer<typeof meta>, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw invalid('Fichier manquant (champ « fichier »).');
    await this.access.dossier(actor, 'document.deposer', dossierId);
    if (actor.role === 'COMPTABLE' && body.categorie !== CATEGORIE_FINANCE) throw forbidden('La comptabilité dépose uniquement des justificatifs financiers.');
    const result = await this.prisma.$transaction(async tx => {
      const document = await tx.document.create({ data: { cabinetId: actor.cabinetId, dossierId, titre: body.titre, categorie: body.categorie, confidentiel: body.confidentiel === 'true' } });
      const version = await this.documents.deposer(actor, document.id, file.originalname, file.buffer, tx);
      return { document, version };
    });
    return { id: result.document.id, titre: result.document.titre, version: this.versionDto(result.version) };
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('documents/:id/versions')
  @UseInterceptors(upload())
  async nouvelleVersion(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw invalid('Fichier manquant (champ « fichier »).');
    const document = await this.document(actor, id, 'document.deposer');
    const version = await this.documents.deposer(actor, document.id, file.originalname, file.buffer);
    return this.versionDto(version);
  }

  /**
   * Pièces de tous les dossiers accessibles (écran « Documents »), dernière version seulement, sans contenu.
   * Mêmes filtres que la liste par dossier ; le portail client passe par les publications de son dossier.
   */
  @Get('documents')
  async listerTout(@Acteur() actor: Actor, @Query(new Zod(listePieces)) params: z.infer<typeof listePieces>) {
    if (actor.role === 'CLIENT') throw forbidden('Le portail client consulte les pièces publiées dossier par dossier.');
    const where = { cabinetId: actor.cabinetId, dossier: await this.access.dossierWhere(actor, 'document.lire'), ...this.access.documentWhere(actor), ...(params.dossierId ? { dossierId: params.dossierId } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.document.findMany({ where, ...pageArgs(params), include: { versions: { orderBy: { numero: 'desc' }, take: 1 } } }),
      this.prisma.document.count({ where }),
    ]);
    return page(rows.map(row => ({ id: row.id, dossierId: row.dossierId, titre: row.titre, categorie: row.categorie, confidentiel: row.confidentiel, derniereVersion: row.versions[0] ? this.versionDto(row.versions[0]) : null })), total, params);
  }

  @Get('dossiers/:id/documents')
  async lister(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) dossierId: string) {
    await this.access.dossier(actor, 'document.lire', dossierId);
    const rows = await this.prisma.document.findMany({
      where: { dossierId, cabinetId: actor.cabinetId, ...this.access.documentWhere(actor) },
      include: { versions: { orderBy: { numero: 'desc' }, include: { publications: { where: { retireLe: null } } } } },
      orderBy: { createdAt: 'desc' },
    });
    const clientParties = actor.role === 'CLIENT' ? await this.partiesClient(actor) : null;
    return rows
      .map(row => ({
        id: row.id, titre: row.titre, categorie: row.categorie, confidentiel: row.confidentiel,
        versions: row.versions
          .filter(version => !clientParties || version.publications.some(item => clientParties.includes(item.partieId)))
          .map(version => this.versionDto(version)),
      }))
      .filter(row => !clientParties || row.versions.length);
  }

  /** Téléchargement contrôlé : droit revérifié à chaque lecture, pièce en quarantaine ou retirée refusée. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('documents/versions/:vid/contenu')
  async telecharger(@Acteur() actor: Actor, @Param('vid', new Zod(uuid)) vid: string, @Res() response: Response) {
    const version = await this.prisma.documentVersion.findFirst({ where: { id: vid, cabinetId: actor.cabinetId }, include: { document: true, publications: { where: { retireLe: null } } } });
    if (!version) throw notFound('Pièce');
    await this.document(actor, version.documentId, 'document.lire');
    if (actor.role === 'CLIENT') {
      const parties = await this.partiesClient(actor);
      if (!version.publications.some(item => parties.includes(item.partieId))) throw notFound('Pièce');
    }
    if (version.statut === 'QUARANTAINE') throw new ApiError(423, 'PIECE_EN_QUARANTAINE', 'La pièce est en cours d’analyse.');
    if (version.statut !== 'DISPONIBLE') throw new ApiError(410, 'PIECE_INDISPONIBLE', 'La pièce a été rejetée ou retirée.');
    const content = await this.storage.get(version.nomInterne);
    await this.audit.log(actor, { action: 'document.consultation', objetType: 'DocumentVersion', objetId: version.id });
    response.setHeader('Content-Type', version.mime);
    response.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(version.nomOriginal)}`);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    response.send(content);
  }

  @Post('documents/versions/:vid/retrait')
  @HttpCode(200)
  async retirer(@Acteur() actor: Actor, @Param('vid', new Zod(uuid)) vid: string) {
    const version = await this.prisma.documentVersion.findFirst({ where: { id: vid, cabinetId: actor.cabinetId } });
    if (!version) throw notFound('Pièce');
    await this.document(actor, version.documentId, 'document.retirer');
    await this.prisma.$transaction(async tx => {
      await tx.documentVersion.update({ where: { id: vid }, data: { statut: 'RETIRE' } });
      await tx.publication.updateMany({ where: { versionId: vid, retireLe: null }, data: { retireLe: new Date() } });
      await this.audit.log(actor, { action: 'document.retrait', objetType: 'DocumentVersion', objetId: vid }, tx);
    });
    return { id: vid, statut: 'RETIRE' };
  }

  /** Partage explicite d'une version avec un client du dossier (base du portail COM-02). */
  @Post('documents/versions/:vid/publications')
  async publier(@Acteur() actor: Actor, @Param('vid', new Zod(uuid)) vid: string, @Body(new Zod(publication)) body: z.infer<typeof publication>) {
    const version = await this.prisma.documentVersion.findFirst({ where: { id: vid, cabinetId: actor.cabinetId }, include: { document: true } });
    if (!version) throw notFound('Pièce');
    await this.document(actor, version.documentId, 'document.publier');
    if (version.statut !== 'DISPONIBLE') throw new ApiError(409, 'PIECE_NON_DISPONIBLE', 'Seule une pièce validée peut être partagée.');
    const client = await this.prisma.partieDossier.findFirst({ where: { dossierId: version.document.dossierId, partieId: body.partieId, role: 'CLIENT', fin: null } });
    if (!client) throw invalid('Cette partie n’est pas cliente du dossier.');
    const existing = await this.prisma.publication.findFirst({ where: { versionId: vid, partieId: body.partieId, retireLe: null } });
    const row = existing ?? (await this.prisma.publication.create({ data: { cabinetId: actor.cabinetId, dossierId: version.document.dossierId, partieId: body.partieId, versionId: vid, publieParId: actor.utilisateurId } }));
    if (!existing) await this.audit.log(actor, { action: 'document.publication', objetType: 'DocumentVersion', objetId: vid, details: { partieId: body.partieId } });
    return { id: row.id, versionId: vid, partieId: body.partieId };
  }

  @Delete('documents/publications/:id')
  @HttpCode(204)
  async depublier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const row = await this.prisma.publication.findFirst({ where: { id, cabinetId: actor.cabinetId, retireLe: null } });
    if (!row) throw notFound('Publication');
    await this.access.dossier(actor, 'document.publier', row.dossierId);
    await this.prisma.publication.update({ where: { id }, data: { retireLe: new Date() } });
    await this.audit.log(actor, { action: 'document.depublication', objetType: 'Publication', objetId: id });
  }

  private async document(actor: Actor, id: string, action: 'document.lire' | 'document.deposer' | 'document.retirer' | 'document.publier') {
    const document = await this.prisma.document.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!document) throw notFound('Document');
    await this.access.dossier(actor, action, document.dossierId);
    if (actor.role === 'COMPTABLE' && document.categorie !== CATEGORIE_FINANCE) throw notFound('Document');
    return document;
  }

  private async partiesClient(actor: Actor) {
    return (await this.prisma.accesClient.findMany({ where: { appartenanceId: actor.appartenanceId }, select: { partieId: true } })).map(row => row.partieId);
  }

  private versionDto(version: { id: string; numero: number; nomOriginal: string; mime: string; taille: number; sha256: string; statut: string; createdAt: Date }) {
    return { id: version.id, numero: version.numero, nom: version.nomOriginal, mime: version.mime, taille: version.taille, sha256: version.sha256, statut: version.statut, deposeLe: version.createdAt };
  }
}
