import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Canal, NotificationStatut, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { Public } from '../auth/auth.guard';
import { conflict, forbidden, invalid, notFound } from '../common/errors';
import { page, paginationSchema } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import { heure, texte, uuid, Zod } from '../common/validation';
import { configurationDe, NotificationsService } from './notifications.service';
import { variablesInconnues, VARIABLES } from './rendu';

const liste = paginationSchema(['createdAt', 'planifieeLe'] as const).extend({ statut: z.nativeEnum(NotificationStatut).optional(), dossierId: uuid.optional(), canal: z.nativeEnum(Canal).optional() });
const configuration = z.object({
  canaux: z.object({ EMAIL: z.boolean(), WHATSAPP: z.boolean() }).strict(),
  envoi: z.record(z.string().regex(/^[a-z_]{3,40}$/), z.enum(['AUTOMATIQUE', 'MANUEL'])).default({}),
  rappel: z.object({ joursAvant: z.number().int().min(0).max(14), heure }).strict(),
}).strict();
const modele = z.object({
  code: z.string().regex(/^[a-z_]{3,40}$/), canal: z.enum(['EMAIL', 'WHATSAPP']), langue: z.enum(['ar', 'fr']).default('ar'),
  sujet: z.string().trim().max(200).optional(), corps: texte(2000),
}).strict();
const preference = z.object({ canaux: z.array(z.nativeEnum(Canal)).max(3), langue: z.enum(['ar', 'fr']).default('ar') }).strict();

const notificationDto = (row: Prisma.NotificationGetPayload<{}>) => ({
  id: row.id, canal: row.canal, destinataire: row.destinataire, destinataireType: row.destinataireType, dossierId: row.dossierId, evenementCle: row.evenementCle,
  modele: row.modele, modeleVersion: row.modeleVersion, payload: row.payload, statut: row.statut, tentatives: row.tentatives, derniereErreur: row.derniereErreur,
  planifieeLe: row.planifieeLe, envoyeeLe: row.envoyeeLe, annuleeLe: row.annuleeLe, fournisseurId: row.fournisseurId, createdAt: row.createdAt,
});

/**
 * Notifications (COM-01) : journal des envois visible par le cabinet, envoi manuel, relance d'un échec, annulation,
 * configuration des canaux et des rappels, modèles validés, préférences des destinataires, rappels signés des fournisseurs.
 */
@Controller()
export class NotificationsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly notifications: NotificationsService) {}

  /** Messages des dossiers accessibles (et ceux adressés à l'utilisateur). Les échecs se filtrent par statut=ECHEC. */
  @Get('notifications')
  async lister(@Acteur() actor: Actor, @Query(new Zod(liste)) params: z.infer<typeof liste>) {
    const dossiers = await this.access.dossierWhere(actor, 'notification.lire');
    const accessibles = (await this.prisma.dossier.findMany({ where: { AND: [dossiers, params.dossierId ? { id: params.dossierId } : {}] }, select: { id: true } })).map(row => row.id);
    const where: Prisma.NotificationWhereInput = {
      cabinetId: actor.cabinetId,
      OR: [{ dossierId: { in: accessibles } }, ...(params.dossierId ? [] : [{ destinataire: actor.appartenanceId, destinataireType: 'MEMBRE' }])],
      ...(params.statut ? { statut: params.statut } : {}), ...(params.canal ? { canal: params.canal } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, skip: (params.page - 1) * params.taille, take: params.taille, orderBy: [{ [params.tri]: params.sens }, { id: 'asc' }] }),
      this.prisma.notification.count({ where }),
    ]);
    return page(rows.map(notificationDto), total, params);
  }

  /** Boîte interne : messages INTERNE adressés à l'utilisateur connecté. */
  @Get('notifications/miennes')
  async miennes(@Acteur() actor: Actor) {
    const rows = await this.prisma.notification.findMany({ where: { cabinetId: actor.cabinetId, canal: 'INTERNE', destinataire: actor.appartenanceId, statut: { in: ['ENVOYEE', 'DELIVREE', 'LUE'] } }, orderBy: { planifieeLe: 'desc' }, take: 100 });
    return rows.map(notificationDto);
  }

  @Get('notifications/configuration')
  async lireConfiguration(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'notification.lire');
    return { ...(await this.notifications.configuration(this.prisma, actor.cabinetId)), variables: VARIABLES };
  }

  @Put('notifications/configuration')
  async ecrireConfiguration(@Acteur() actor: Actor, @Body(new Zod(configuration)) body: z.infer<typeof configuration>) {
    await this.access.exiger(actor, 'notification.configurer');
    const valeur = configurationDe({ ...body, canaux: { ...body.canaux, INTERNE: true } });
    await this.prisma.cabinet.update({ where: { id: actor.cabinetId }, data: { configNotifications: valeur as unknown as Prisma.InputJsonValue } });
    await this.audit.log(actor, { action: 'notification.configurer', objetType: 'Cabinet', objetId: actor.cabinetId, details: { canaux: valeur.canaux, envoi: valeur.envoi, rappel: valeur.rappel } });
    return valeur;
  }

  @Get('notifications/:id')
  async lire(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const row = await this.charger(actor, id, 'notification.lire');
    const journal = await this.prisma.notificationJournal.findMany({ where: { notificationId: id }, orderBy: [{ at: 'asc' }, { id: 'asc' }] });
    return { ...notificationDto(row), journal: journal.map(item => ({ statut: item.statut, origine: item.origine, detail: item.detail, acteurId: item.acteurId, at: item.at })) };
  }

  @Post('notifications/:id/envoi')
  @HttpCode(200)
  async declencher(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.charger(actor, id, 'notification.gerer');
    const row = await this.notifications.declencher(id, actor.cabinetId, actor.utilisateurId);
    await this.audit.log(actor, { action: 'notification.envoi_manuel', objetType: 'Notification', objetId: id });
    return notificationDto(row);
  }

  @Post('notifications/:id/relance')
  @HttpCode(200)
  async relancer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.charger(actor, id, 'notification.gerer');
    const row = await this.notifications.relancer(id, actor.cabinetId, actor.utilisateurId);
    await this.audit.log(actor, { action: 'notification.relance', objetType: 'Notification', objetId: id });
    return notificationDto(row);
  }

  @Post('notifications/:id/annulation')
  @HttpCode(200)
  async annuler(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.charger(actor, id, 'notification.gerer');
    const row = await this.notifications.annuler(id, actor.cabinetId, actor.utilisateurId);
    await this.audit.log(actor, { action: 'notification.annulation', objetType: 'Notification', objetId: id });
    return notificationDto(row);
  }

  @Get('modeles-messages')
  async modeles(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'notification.lire');
    return this.prisma.modeleMessage.findMany({ where: { cabinetId: actor.cabinetId }, orderBy: [{ code: 'asc' }, { canal: 'asc' }, { langue: 'asc' }, { version: 'desc' }] });
  }

  /** Nouvelle version d'un modèle, en brouillon : elle ne part qu'une fois validée. */
  @Post('modeles-messages')
  async creerModele(@Acteur() actor: Actor, @Body(new Zod(modele)) body: z.infer<typeof modele>) {
    await this.access.exiger(actor, 'notification.configurer');
    const inconnues = variablesInconnues(`${body.sujet ?? ''} ${body.corps}`);
    if (inconnues.length) throw invalid('Variables inconnues dans le modèle.', { variables: inconnues, autorisees: VARIABLES });
    const row = await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`modele:${actor.cabinetId}:${body.code}:${body.canal}:${body.langue}`}))`;
      const last = await tx.modeleMessage.findFirst({ where: { cabinetId: actor.cabinetId, code: body.code, canal: body.canal, langue: body.langue }, orderBy: { version: 'desc' }, select: { version: true } });
      return tx.modeleMessage.create({ data: { cabinetId: actor.cabinetId, ...body, version: (last?.version ?? 0) + 1, creeParId: actor.utilisateurId } });
    });
    await this.audit.log(actor, { action: 'modele.creer', objetType: 'ModeleMessage', objetId: row.id, details: { code: row.code, canal: row.canal, langue: row.langue, version: row.version } });
    return row;
  }

  /** Validation par une autre personne que l'auteur (contrôle à quatre yeux), sauf cabinet d'un seul associé. */
  @Post('modeles-messages/:id/validation')
  @HttpCode(200)
  async validerModele(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'notification.configurer');
    const row = await this.prisma.modeleMessage.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Modèle');
    if (row.creeParId === actor.utilisateurId && (await this.prisma.appartenance.count({ where: { cabinetId: actor.cabinetId, role: 'ASSOCIE', actif: true } })) > 1) {
      throw forbidden('Un modèle est validé par un autre associé que son auteur.');
    }
    const updated = await this.prisma.modeleMessage.updateMany({ where: { id, statut: 'BROUILLON' }, data: { statut: 'VALIDE', valideParId: actor.utilisateurId, valideLe: new Date() } });
    if (!updated.count) throw conflict('STATUT_INCOMPATIBLE', 'Seul un modèle en brouillon peut être validé.');
    // Les versions validées antérieures sont retirées : une seule version active par code, canal et langue.
    await this.prisma.modeleMessage.updateMany({ where: { cabinetId: actor.cabinetId, code: row.code, canal: row.canal, langue: row.langue, statut: 'VALIDE', version: { lt: row.version } }, data: { statut: 'RETIRE' } });
    await this.audit.log(actor, { action: 'modele.valider', objetType: 'ModeleMessage', objetId: id, details: { code: row.code, version: row.version } });
    return this.prisma.modeleMessage.findUniqueOrThrow({ where: { id } });
  }

  /** Préférence de contact d'une partie (consentement aux canaux externes). */
  @Put('parties/:id/preference-contact')
  async preferencePartie(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(preference)) body: z.infer<typeof preference>) {
    await this.access.exiger(actor, 'partie.ecrire');
    if (!(await this.prisma.partie.count({ where: { id, cabinetId: actor.cabinetId } }))) throw notFound('Partie');
    const canaux = [...new Set(body.canaux.filter(canal => canal !== 'INTERNE'))];
    const row = await this.prisma.preferenceContact.upsert({
      where: { cabinetId_partieId: { cabinetId: actor.cabinetId, partieId: id } },
      update: { canaux, langue: body.langue, version: { increment: 1 } },
      create: { cabinetId: actor.cabinetId, partieId: id, canaux, langue: body.langue },
    });
    await this.audit.log(actor, { action: 'partie.preference_contact', objetType: 'Partie', objetId: id, details: { canaux, langue: body.langue } });
    return { partieId: id, canaux: row.canaux, langue: row.langue };
  }

  /** Préférence de l'utilisateur connecté (membre du cabinet). */
  @Put('moi/preference-contact')
  async preferenceMembre(@Acteur() actor: Actor, @Body(new Zod(preference)) body: z.infer<typeof preference>) {
    if (actor.role === 'CLIENT') throw forbidden('Les préférences du client sont gérées par le cabinet.');
    const canaux = [...new Set(body.canaux.filter(canal => canal !== 'INTERNE'))];
    const row = await this.prisma.preferenceContact.upsert({
      where: { cabinetId_appartenanceId: { cabinetId: actor.cabinetId, appartenanceId: actor.appartenanceId } },
      update: { canaux, langue: body.langue, version: { increment: 1 } },
      create: { cabinetId: actor.cabinetId, appartenanceId: actor.appartenanceId, canaux, langue: body.langue },
    });
    return { canaux: row.canaux, langue: row.langue };
  }

  /**
   * Rappel (callback) d'un fournisseur : route publique, authentifiée par signature HMAC sur le corps brut.
   * Rejouable sans doublon (identifiant d'événement unique).
   */
  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post('notifications/rappels/:fournisseur')
  @HttpCode(200)
  async rappel(@Param('fournisseur', new Zod(z.string().regex(/^[a-z0-9_-]{2,30}$/))) fournisseur: string, @Req() request: Request & { rawBody?: Buffer }, @Headers('x-avocium-signature') signature?: string) {
    return this.notifications.rappelFournisseur(fournisseur, request.rawBody, signature);
  }

  private async charger(actor: Actor, id: string, action: 'notification.lire' | 'notification.gerer') {
    const row = await this.prisma.notification.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Notification');
    if (row.dossierId) await this.access.dossier(actor, action, row.dossierId);
    else if (!(row.destinataireType === 'MEMBRE' && row.destinataire === actor.appartenanceId && action === 'notification.lire')) await this.access.exiger(actor, action);
    return row;
  }
}
