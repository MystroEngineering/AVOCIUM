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
import { ligneMontants, sum } from '../common/money';
import { page, pageArgs, paginationSchema } from '../common/pagination';
import { PrismaService, Tx } from '../common/prisma.service';
import { centimes, dateIso, fromDate, texte, toDate, uuid, Zod } from '../common/validation';
import { statutFacture, syntheseFinanciere } from './synthese';

const facture = z.object({
  clientId: uuid, numero: z.string().trim().min(1).max(40).optional(), dateEmission: dateIso, dateEcheance: dateIso.optional(),
  statut: z.enum(['BROUILLON', 'EMISE']).default('EMISE'),
  lignes: z.array(z.object({ libelle: texte(300), quantiteMilli: z.number().int().positive().max(1_000_000_000), prixUnitaireCentimes: centimes.nonnegative(), tauxTvaPb: z.number().int().min(0).max(10000).default(0) })).min(1).max(200),
}).refine(value => !value.dateEcheance || value.dateEcheance >= value.dateEmission, 'échéance antérieure à l’émission');
const paiement = z.object({
  clientId: uuid.optional(), montantCentimes: centimes.positive(), dateEffective: dateIso, mode: z.enum(['VIREMENT', 'ESPECES', 'CHEQUE', 'CARTE', 'AUTRE']),
  reference: z.string().trim().max(100).optional(),
  affectations: z.array(z.object({ factureId: uuid, montantCentimes: centimes.positive() })).max(50).default([]),
});
const annulation = z.object({ motif: z.string().trim().min(5).max(500) });
const listeFactures = paginationSchema(['dateEmission', 'numero'] as const).extend({ dossierId: uuid.optional(), statut: z.enum(['BROUILLON', 'EMISE', 'PARTIELLE', 'PAYEE', 'ANNULEE']).optional() });
const periode = z.object({ du: dateIso, au: dateIso }).refine(value => value.du <= value.au, 'du doit précéder au');

const factureDto = (row: Prisma.FactureGetPayload<{ include: { affectations: { include: { paiement: true } } } }>) => {
  const paye = sum(row.affectations.filter(item => item.paiement.statut !== 'ANNULE').map(item => item.montantCentimes));
  return {
    id: row.id, numero: row.numero, dossierId: row.dossierId, clientId: row.clientId, statut: row.statut, devise: row.devise,
    dateEmission: fromDate(row.dateEmission), dateEcheance: fromDate(row.dateEcheance), totalCentimes: row.totalCentimes,
    payeCentimes: paye, resteDuCentimes: row.statut === 'ANNULEE' || row.statut === 'BROUILLON' ? 0n : row.totalCentimes - paye, version: row.version,
  };
};

@Controller()
export class FinanceController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly idempotency: IdempotencyService, private readonly faults: Faults) {}

  @Post('dossiers/:id/factures')
  async creerFacture(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) dossierId: string, @Body(new Zod(facture)) body: z.infer<typeof facture>) {
    await this.access.dossier(actor, 'finance.ecrire', dossierId);
    const lignes = body.lignes.map(item => {
      const prix = BigInt(item.prixUnitaireCentimes);
      const { ht, tva } = ligneMontants(item.quantiteMilli, prix, item.tauxTvaPb);
      return { libelle: item.libelle, quantiteMilli: item.quantiteMilli, prixUnitaireCentimes: prix, tauxTvaPb: item.tauxTvaPb, montantHtCentimes: ht, montantTvaCentimes: tva };
    });
    const total = sum(lignes.map(item => item.montantHtCentimes + item.montantTvaCentimes));
    const row = await this.prisma.$transaction(async tx => {
      if (!(await tx.partie.count({ where: { id: body.clientId, cabinetId: actor.cabinetId } }))) throw invalid('Client inconnu dans ce cabinet.');
      const numero = body.numero ?? (await this.prochainNumero(tx, actor.cabinetId, body.dateEmission));
      const created = await tx.facture.create({
        data: { cabinetId: actor.cabinetId, dossierId, clientId: body.clientId, numero, statut: body.statut, dateEmission: toDate(body.dateEmission), dateEcheance: body.dateEcheance ? toDate(body.dateEcheance) : null, totalCentimes: total, lignes: { create: lignes } },
        include: { affectations: { include: { paiement: true } } },
      });
      await this.audit.log(actor, { action: 'facture.creer', objetType: 'Facture', objetId: created.id, details: { numero, totalCentimes: total, statut: body.statut } }, tx);
      return created;
    });
    return factureDto(row);
  }

  /** Numéro unique par cabinet, attribué sous verrou transactionnel. */
  private async prochainNumero(tx: Tx, cabinetId: string, dateEmission: string) {
    const year = dateEmission.slice(0, 4);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'facture:' + cabinetId}))`;
    const count = await tx.facture.count({ where: { cabinetId, numero: { startsWith: `F-${year}-` } } });
    return `F-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  @Get('factures')
  async factures(@Acteur() actor: Actor, @Query(new Zod(listeFactures)) params: z.infer<typeof listeFactures>) {
    const dossiers = await this.access.dossierWhere(actor, 'finance.lire');
    const where: Prisma.FactureWhereInput = { cabinetId: actor.cabinetId, dossier: dossiers, ...(params.dossierId ? { dossierId: params.dossierId } : {}), ...(params.statut ? { statut: params.statut } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.facture.findMany({ where, ...pageArgs(params), include: { affectations: { include: { paiement: true } } } }),
      this.prisma.facture.count({ where }),
    ]);
    return page(rows.map(factureDto), total, params);
  }

  @Get('factures/:id')
  async factureDetail(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const row = await this.prisma.facture.findFirst({ where: { id, cabinetId: actor.cabinetId }, include: { lignes: true, affectations: { include: { paiement: true } } } });
    if (!row) throw notFound('Facture');
    await this.access.dossier(actor, 'finance.lire', row.dossierId);
    return {
      ...factureDto(row),
      lignes: row.lignes.map(item => ({ libelle: item.libelle, quantiteMilli: item.quantiteMilli, prixUnitaireCentimes: item.prixUnitaireCentimes, tauxTvaPb: item.tauxTvaPb, montantHtCentimes: item.montantHtCentimes, montantTvaCentimes: item.montantTvaCentimes })),
      reglements: row.affectations.map(item => ({ paiementId: item.paiementId, montantCentimes: item.montantCentimes, dateEffective: fromDate(item.paiement.dateEffective), statut: item.paiement.statut })),
    };
  }

  /**
   * Commande « enregistrer et affecter un paiement » (SOC-03, MET-04) : factures verrouillées (FOR UPDATE)
   * pour qu'un paiement concurrent ne dépasse jamais le reste dû ; tout ou rien.
   */
  @Post('paiements')
  async payer(@Acteur() actor: Actor, @Body(new Zod(paiement)) body: z.infer<typeof paiement>, @Headers('idempotency-key') key: string | undefined, @Res({ passthrough: true }) response: Response) {
    await this.access.exiger(actor, 'finance.ecrire');
    const allocated = body.affectations.reduce((total, item) => total + item.montantCentimes, 0);
    if (allocated > body.montantCentimes) throw invalid('Les affectations dépassent le montant du paiement.');
    if (new Set(body.affectations.map(item => item.factureId)).size !== body.affectations.length) throw invalid('Une facture apparaît deux fois.');

    const result = await this.idempotency.run(actor, key, 'POST /paiements', body, async () => {
      const created = await this.prisma.$transaction(async tx => {
        const ids = body.affectations.map(item => item.factureId);
        if (ids.length) await tx.$queryRaw`SELECT id FROM "Facture" WHERE id = ANY(${ids}::uuid[]) AND "cabinetId" = ${actor.cabinetId}::uuid ORDER BY id FOR UPDATE`;
        const factures = await tx.facture.findMany({ where: { id: { in: ids }, cabinetId: actor.cabinetId }, include: { affectations: { include: { paiement: true } } } });
        if (factures.length !== ids.length) throw invalid('Facture inconnue dans ce cabinet.');
        for (const row of factures) {
          await this.access.dossier(actor, 'finance.ecrire', row.dossierId, tx);
          if (row.statut === 'BROUILLON' || row.statut === 'ANNULEE') throw invalid(`La facture ${row.numero} n’est pas émise.`);
          const reste = factureDto(row).resteDuCentimes;
          const part = BigInt(body.affectations.find(item => item.factureId === row.id)!.montantCentimes);
          if (part > reste) throw conflict('DEPASSEMENT_RESTE_DU', `Le montant affecté dépasse le reste dû de la facture ${row.numero}.`, { factureId: row.id, resteDuCentimes: reste });
        }
        const created = await tx.paiement.create({
          data: { cabinetId: actor.cabinetId, clientId: body.clientId, montantCentimes: BigInt(body.montantCentimes), dateEffective: toDate(body.dateEffective), mode: body.mode, reference: body.reference, creeParId: actor.utilisateurId },
        });
        for (const item of body.affectations) {
          await tx.affectationPaiement.create({ data: { cabinetId: actor.cabinetId, paiementId: created.id, factureId: item.factureId, montantCentimes: BigInt(item.montantCentimes) } });
        }
        this.faults.check('paiement.apres-affectation');
        await this.recalculerStatuts(tx, ids);
        await this.audit.log(actor, { action: 'paiement.enregistrer', objetType: 'Paiement', objetId: created.id, details: { montantCentimes: body.montantCentimes, factures: ids.length } }, tx);
        return created;
      });
      return { status: 201, body: { id: created.id, montantCentimes: created.montantCentimes, dateEffective: fromDate(created.dateEffective), statut: created.statut, affectations: body.affectations } };
    });
    response.status(result.status);
    if (result.rejouee) response.setHeader('Idempotent-Replayed', 'true');
    return result.body;
  }

  /** Correction traçable : le paiement n'est jamais supprimé, il est annulé avec motif (rôle habilité seulement). */
  @Post('paiements/:id/annulation')
  async annuler(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(annulation)) body: z.infer<typeof annulation>) {
    await this.access.exiger(actor, 'finance.annuler');
    return this.prisma.$transaction(async tx => {
      const row = await tx.paiement.findFirst({ where: { id, cabinetId: actor.cabinetId }, include: { affectations: true } });
      if (!row) throw notFound('Paiement');
      if (row.statut === 'ANNULE') throw conflict('DEJA_ANNULE', 'Paiement déjà annulé.');
      await tx.paiement.update({ where: { id }, data: { statut: 'ANNULE' } });
      await this.recalculerStatuts(tx, row.affectations.map(item => item.factureId));
      await this.audit.log(actor, { action: 'paiement.annuler', objetType: 'Paiement', objetId: id, details: { motif: body.motif, montantCentimes: row.montantCentimes } }, tx);
      return { id, statut: 'ANNULE' };
    });
  }

  private async recalculerStatuts(tx: Tx, factureIds: string[]) {
    for (const row of await tx.facture.findMany({ where: { id: { in: factureIds } }, include: { affectations: { include: { paiement: true } } } })) {
      const paid = sum(row.affectations.filter(item => item.paiement.statut !== 'ANNULE').map(item => item.montantCentimes));
      const next = statutFacture(row.statut, row.totalCentimes, paid);
      if (next !== row.statut) await tx.facture.update({ where: { id: row.id }, data: { statut: next as never, version: { increment: 1 } } });
    }
  }

  @Get('finance/synthese')
  async synthese(@Acteur() actor: Actor, @Query(new Zod(periode)) params: z.infer<typeof periode>) {
    await this.access.exiger(actor, 'finance.synthese');
    const [factures, paiements] = await Promise.all([
      this.prisma.facture.findMany({ where: { cabinetId: actor.cabinetId }, select: { id: true, statut: true, dateEmission: true, totalCentimes: true } }),
      this.prisma.paiement.findMany({ where: { cabinetId: actor.cabinetId }, include: { affectations: true } }),
    ]);
    return syntheseFinanciere(
      factures.map(row => ({ ...row, dateEmission: fromDate(row.dateEmission)! })),
      paiements.map(row => ({ id: row.id, statut: row.statut, dateEffective: fromDate(row.dateEffective), montantCentimes: row.montantCentimes, affectations: row.affectations.map(item => ({ factureId: item.factureId, montantCentimes: item.montantCentimes })) })),
      params,
    );
  }
}
