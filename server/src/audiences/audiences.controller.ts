import { Body, Controller, Get, Headers, Param, Post, Query, Res } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { conflict, invalid, notFound } from '../common/errors';
import { Faults } from '../common/faults';
import { IdempotencyService } from '../common/idempotency.service';
import { PrismaService } from '../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { dateIso, fromDate, heure, toDate, uuid, Zod } from '../common/validation';

const nouvelleAudience = z.object({
  date: dateIso.optional(), heure: heure.optional(), tribunal: z.string().trim().max(200).optional(), salle: z.string().trim().max(60).optional(),
  responsableId: uuid.optional(), objet: z.string().trim().max(300).optional(), procedureId: uuid.optional(),
});
const renvoi = z.object({
  version: z.number().int().positive(),
  resultat: z.string().trim().max(2000).optional(),
  decision: z.string().trim().max(2000).optional(),
  /** null : audience tenue sans renvoi. date absente : renvoi sans date → tâche « à compléter ». */
  renvoi: z.object({ date: dateIso.optional(), heure: heure.optional(), tribunal: z.string().trim().max(200).optional(), salle: z.string().trim().max(60).optional(), responsableId: uuid.optional(), objet: z.string().trim().max(300).optional() }).nullable(),
});
const agenda = z.object({ du: dateIso, au: dateIso }).refine(value => value.du <= value.au, 'du doit précéder au');

type AudienceRow = Prisma.AudienceGetPayload<{}>;
export const audienceDto = (row: AudienceRow) => ({
  id: row.id, dossierId: row.dossierId, procedureId: row.procedureId, precedenteId: row.precedenteId, date: fromDate(row.date), heure: row.heure,
  tribunal: row.tribunal, salle: row.salle, responsableId: row.responsableId, objet: row.objet, statut: row.statut, resultat: row.resultat, decision: row.decision, version: row.version,
});

@Controller()
export class AudiencesController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly idempotency: IdempotencyService, private readonly faults: Faults, private readonly notifications: NotificationsService) {}

  @Get('dossiers/:id/audiences')
  async lister(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.dossier(actor, 'audience.lire', id);
    // Client : uniquement les audiences publiées pour lui.
    const publiees = actor.role === 'CLIENT' ? (await this.access.publicationsClient(actor)).map(row => row.audienceId).filter((value): value is string => Boolean(value)) : null;
    const rows = await this.prisma.audience.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId, ...(publiees ? { id: { in: publiees } } : {}) }, orderBy: [{ date: { sort: 'desc', nulls: 'first' } }, { heure: 'desc' }, { id: 'asc' }] });
    return rows.map(audienceDto);
  }

  /** Agenda / rôle : uniquement les audiences des dossiers accessibles. */
  @Get('audiences')
  async agenda(@Acteur() actor: Actor, @Query(new Zod(agenda)) params: z.infer<typeof agenda>) {
    const dossiers = await this.access.dossierWhere(actor, 'audience.lire');
    const rows = await this.prisma.audience.findMany({
      where: { cabinetId: actor.cabinetId, date: { gte: toDate(params.du), lte: toDate(params.au) }, dossier: dossiers, ...(actor.role === 'CLIENT' ? { id: { in: (await this.access.publicationsClient(actor)).map(row => row.audienceId).filter((value): value is string => Boolean(value)) } } : {}) },
      orderBy: [{ date: 'asc' }, { heure: 'asc' }, { id: 'asc' }], take: 1000,
    });
    return rows.map(audienceDto);
  }

  @Post('dossiers/:id/audiences')
  async creer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(nouvelleAudience)) body: z.infer<typeof nouvelleAudience>) {
    await this.access.dossier(actor, 'audience.ecrire', id);
    await this.verifierResponsable(actor, body.responsableId);
    if (body.procedureId && !(await this.prisma.procedure.count({ where: { id: body.procedureId, dossierId: id, cabinetId: actor.cabinetId } }))) throw invalid('Instance inconnue dans ce dossier.');
    const row = await this.prisma.$transaction(async tx => {
      const created = await tx.audience.create({
        data: { cabinetId: actor.cabinetId, dossierId: id, procedureId: body.procedureId, date: body.date ? toDate(body.date) : null, heure: body.heure, tribunal: body.tribunal, salle: body.salle, responsableId: body.responsableId, objet: body.objet, statut: body.date ? 'PROGRAMMEE' : 'A_DATER', creeParId: actor.utilisateurId },
      });
      await this.notifications.planifierRappelsAudience(tx, actor.cabinetId, created.id, actor.utilisateurId);
      await this.audit.log(actor, { action: 'audience.creer', objetType: 'Audience', objetId: created.id, details: { dossierId: id } }, tx);
      return created;
    });
    return { audience: audienceDto(row), avertissements: await this.chevauchements(actor.cabinetId, row) };
  }

  /**
   * Commande « enregistrer le résultat et le renvoi » (SOC-03, MET-02) :
   * une transaction, une clé d'idempotence, un contrôle de version. L'audience d'origine est conservée,
   * la suivante lui est liée (contrainte unique : jamais deux suivantes).
   */
  @Post('audiences/:id/renvoi')
  async renvoyer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(renvoi)) body: z.infer<typeof renvoi>, @Headers('idempotency-key') key: string | undefined, @Res({ passthrough: true }) response: Response) {
    const current = await this.prisma.audience.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!current) throw notFound('Audience');
    await this.access.dossier(actor, 'audience.ecrire', current.dossierId);
    if (body.renvoi?.responsableId) await this.verifierResponsable(actor, body.renvoi.responsableId);

    const result = await this.idempotency.run(actor, key, `POST /audiences/${id}/renvoi`, body, async () => {
      const outcome = await this.prisma.$transaction(async tx => {
        await this.notifications.annulerRappelsAudience(tx, id, body.renvoi ? 'Audience renvoyée' : 'Audience tenue', actor.utilisateurId);
        const updated = await tx.audience.updateMany({
          where: { id, cabinetId: actor.cabinetId, version: body.version },
          data: { statut: body.renvoi ? 'RENVOYEE' : 'TENUE', resultat: body.resultat, decision: body.decision, version: { increment: 1 } },
        });
        if (!updated.count) {
          const actuel = await tx.audience.findUniqueOrThrow({ where: { id } });
          throw conflict('CONFLIT_VERSION', 'L’audience a été modifiée entre-temps. Rechargez avant de réessayer.', { actuel: audienceDto(actuel) });
        }
        if (body.renvoi && (await tx.audience.count({ where: { precedenteId: id } }))) throw conflict('RENVOI_EXISTANT', 'Un renvoi existe déjà pour cette audience.');

        let suivante: AudienceRow | null = null;
        let tache = null;
        if (body.renvoi) {
          const next = body.renvoi;
          suivante = await tx.audience.create({
            data: {
              cabinetId: actor.cabinetId, dossierId: current.dossierId, procedureId: current.procedureId, precedenteId: id,
              date: next.date ? toDate(next.date) : null, heure: next.heure ?? (next.date ? current.heure : null),
              tribunal: next.tribunal ?? current.tribunal, salle: next.salle ?? current.salle, responsableId: next.responsableId ?? current.responsableId,
              objet: next.objet ?? current.objet, statut: next.date ? 'PROGRAMMEE' : 'A_DATER', creeParId: actor.utilisateurId,
            },
          });
          this.faults.check('renvoi.apres-audience');
          if (!next.date) {
            tache = await tx.tache.create({ data: { cabinetId: actor.cabinetId, dossierId: current.dossierId, audienceId: suivante.id, titre: 'Compléter la date de renvoi', responsableId: suivante.responsableId } });
          }
          // Les rappels de l'ancienne audience sont annulés (tous canaux) ; ceux de la suivante sont écrits dans la même transaction (file).
          // Les publications de l'audience au client suivent le renvoi : le client reçoit le rappel de la nouvelle date.
          const publications = await tx.publication.findMany({ where: { audienceId: id, retireLe: null } });
          for (const item of publications) {
            await tx.publication.create({ data: { cabinetId: actor.cabinetId, dossierId: item.dossierId, partieId: item.partieId, audienceId: suivante.id, type: 'AUDIENCE', publieParId: actor.utilisateurId } });
          }
          await this.notifications.planifierRappelsAudience(tx, actor.cabinetId, suivante.id, actor.utilisateurId);
        }
        await this.audit.log(actor, { action: body.renvoi ? 'audience.renvoi' : 'audience.resultat', objetType: 'Audience', objetId: id, details: { suivanteId: suivante?.id, sansDate: Boolean(body.renvoi && !body.renvoi.date) } }, tx);
        const origine = await tx.audience.findUniqueOrThrow({ where: { id } });
        return { origine, suivante, tache };
      });
      return {
        status: 201,
        body: {
          audience: audienceDto(outcome.origine),
          suivante: outcome.suivante && audienceDto(outcome.suivante),
          tache: outcome.tache && { id: outcome.tache.id, titre: outcome.tache.titre },
          avertissements: outcome.suivante ? await this.chevauchements(actor.cabinetId, outcome.suivante) : [],
        },
      };
    });
    response.status(result.status);
    if (result.rejouee) response.setHeader('Idempotent-Replayed', 'true');
    return result.body;
  }

  private async verifierResponsable(actor: Actor, responsableId?: string) {
    if (responsableId && !(await this.prisma.appartenance.count({ where: { id: responsableId, cabinetId: actor.cabinetId, actif: true } }))) throw invalid('Responsable inconnu dans ce cabinet.');
  }

  /** Avertissement (non bloquant) : même avocat, même date et même heure sur une autre audience. */
  private async chevauchements(cabinetId: string, row: AudienceRow) {
    if (!row.date || !row.responsableId || !row.heure) return [];
    const others = await this.prisma.audience.findMany({ where: { cabinetId, responsableId: row.responsableId, date: row.date, heure: row.heure, id: { not: row.id }, statut: { in: ['PROGRAMMEE'] } }, select: { id: true, dossierId: true } });
    return others.map(other => ({ code: 'CHEVAUCHEMENT', audienceId: other.id, message: 'Le responsable a déjà une audience à cette date et heure.' }));
  }
}
