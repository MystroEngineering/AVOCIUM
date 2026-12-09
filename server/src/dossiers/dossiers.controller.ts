import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DossierStatut, Niveau, PartieType, Prisma, Qualite, RolePartie } from '@prisma/client';
import type { Response } from 'express';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { toCsv } from '../common/csv';
import { conflict, invalid, notFound } from '../common/errors';
import { page, pageArgs, paginationSchema } from '../common/pagination';
import { PrismaService, Tx } from '../common/prisma.service';
import { dateIso, fromDate, texte, toDate, uuid, Zod } from '../common/validation';

const nouvellePartie = z.object({
  type: z.nativeEnum(PartieType), nom: texte(200), identifiant: z.string().trim().max(50).optional(),
  telephone: z.string().trim().max(30).optional(), email: z.string().trim().email().max(254).optional(), alias: z.array(texte(200)).max(10).default([]),
});
const partieDossier = z.object({ partieId: uuid.optional(), nouvelle: nouvellePartie.optional(), role: z.nativeEnum(RolePartie), qualite: z.nativeEnum(Qualite).optional() })
  .refine(value => Boolean(value.partieId) !== Boolean(value.nouvelle), 'partieId ou nouvelle (exclusifs)');
const creation = z.object({
  reference: z.string().trim().min(1).max(40).optional(), objet: texte(300), description: z.string().max(5000).optional(), type: z.string().max(40).optional(),
  ouvertLe: dateIso, niveau: z.nativeEnum(Niveau).default('PREMIERE_INSTANCE'), parties: z.array(partieDossier).min(1).max(30),
  avocatAppartenanceId: uuid.optional(),
});
const modification = z.object({
  version: z.number().int().positive(), objet: texte(300).optional(), description: z.string().max(5000).nullable().optional(), type: z.string().max(40).nullable().optional(),
  statut: z.nativeEnum(DossierStatut).optional(), niveau: z.nativeEnum(Niveau).optional(), etape: z.string().max(60).nullable().optional(),
});
const listeDossiers = paginationSchema(['updatedAt', 'reference', 'ouvertLe'] as const).extend({ q: z.string().trim().max(100).optional(), statut: z.nativeEnum(DossierStatut).optional() });
const affectation = z.object({ appartenanceId: uuid, fonction: z.enum(['RESPONSABLE', 'COLLABORATEUR', 'SECRETAIRE']).default('COLLABORATEUR') });
const listeParties = paginationSchema(['nom', 'createdAt'] as const).extend({ q: z.string().trim().max(100).optional() });
const modificationPartie = z.object({ version: z.number().int().positive(), nom: texte(200).optional(), alias: z.array(texte(200)).max(10).optional(), identifiant: z.string().trim().max(50).nullable().optional(), telephone: z.string().trim().max(30).nullable().optional(), email: z.string().trim().email().nullable().optional() });

export const dossierDto = (row: Prisma.DossierGetPayload<{}>) => ({
  id: row.id, reference: row.reference, objet: row.objet, description: row.description, type: row.type, statut: row.statut, niveau: row.niveau,
  etape: row.etape, ouvertLe: fromDate(row.ouvertLe), parentId: row.parentId, version: row.version, updatedAt: row.updatedAt,
});

@Controller()
export class DossiersController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService) {}

  private filtres(params: { q?: string; statut?: DossierStatut }): Prisma.DossierWhereInput {
    return {
      ...(params.statut ? { statut: params.statut } : {}),
      ...(params.q ? { OR: [{ reference: { contains: params.q, mode: 'insensitive' } }, { objet: { contains: params.q, mode: 'insensitive' } }, { procedures: { some: { referenceJudiciaire: { contains: params.q } } } }] } : {}),
    };
  }

  @Get('dossiers')
  async lister(@Acteur() actor: Actor, @Query(new Zod(listeDossiers)) params: z.infer<typeof listeDossiers>) {
    const where = { AND: [await this.access.dossierWhere(actor, 'dossier.lire'), this.filtres(params)] };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dossier.findMany({ where, ...pageArgs(params) }),
      this.prisma.dossier.count({ where }),
    ]);
    return page(rows.map(dossierDto), total, params);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('dossiers/export')
  async exporter(@Acteur() actor: Actor, @Query(new Zod(listeDossiers)) params: z.infer<typeof listeDossiers>, @Res() response: Response) {
    const where = { AND: [await this.access.dossierWhere(actor, 'dossier.exporter'), this.filtres(params)] };
    const rows = await this.prisma.dossier.findMany({ where, orderBy: [{ reference: 'asc' }, { id: 'asc' }], take: 5000, include: { parties: { where: { role: 'CLIENT', fin: null }, include: { partie: true } } } });
    await this.audit.log(actor, { action: 'dossier.exporter', objetType: 'Dossier', details: { lignes: rows.length } });
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="avocium-dossiers.csv"');
    response.send(toCsv([['Référence', 'Objet', 'Clients', 'Statut', 'Niveau', 'Ouvert le'], ...rows.map(row => [row.reference, row.objet, row.parties.map(item => item.partie.nom).join(', '), row.statut, row.niveau, fromDate(row.ouvertLe)])]));
  }

  @Get('dossiers/:id')
  async lire(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const dossier = await this.access.dossier(actor, 'dossier.lire', id);
    const [parties, affectations, procedures] = await Promise.all([
      actor.role === 'CLIENT' ? [] : this.prisma.partieDossier.findMany({ where: { dossierId: id, fin: null }, include: { partie: true } }),
      actor.role === 'CLIENT' ? [] : this.prisma.affectation.findMany({ where: { dossierId: id, fin: null }, include: { appartenance: { include: { utilisateur: true } } } }),
      this.prisma.procedure.findMany({ where: { dossierId: id }, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      ...dossierDto(dossier),
      parties: parties.map(item => ({ id: item.id, partieId: item.partieId, nom: item.partie.nom, type: item.partie.type, role: item.role, qualite: item.qualite })),
      affectations: affectations.map(item => ({ id: item.id, appartenanceId: item.appartenanceId, nom: item.appartenance.utilisateur.nom, role: item.appartenance.role, fonction: item.fonction })),
      procedures: procedures.map(item => ({ id: item.id, parentId: item.parentId, niveau: item.niveau, juridiction: item.juridiction, referenceJudiciaire: item.referenceJudiciaire, version: item.version })),
    };
  }

  /** Ouverture d'une affaire en une transaction : dossier, parties, affectations (parcours de référence). */
  @Post('dossiers')
  async creer(@Acteur() actor: Actor, @Body(new Zod(creation)) body: z.infer<typeof creation>) {
    await this.access.exiger(actor, 'dossier.creer');
    if (actor.role === 'SECRETAIRE' && !body.avocatAppartenanceId) throw invalid('Désignez l’avocat en charge du dossier.');
    if (!body.parties.some(item => item.role === 'CLIENT')) throw invalid('Le dossier doit comporter au moins un client.');

    const dossier = await this.prisma.$transaction(async tx => {
      if (body.avocatAppartenanceId) {
        const avocat = await tx.appartenance.findFirst({ where: { id: body.avocatAppartenanceId, cabinetId: actor.cabinetId, actif: true, role: { in: ['AVOCAT', 'ASSOCIE'] } } });
        if (!avocat) throw invalid('Avocat inconnu dans ce cabinet.');
      }
      const reference = body.reference ?? (await this.prochaineReference(tx, actor.cabinetId, body.ouvertLe));
      const created = await tx.dossier.create({ data: { cabinetId: actor.cabinetId, reference, objet: body.objet, description: body.description, type: body.type, niveau: body.niveau, ouvertLe: toDate(body.ouvertLe), statut: 'EN_COURS' } });
      for (const item of body.parties) {
        let partieId = item.partieId;
        if (partieId) {
          if (!(await tx.partie.count({ where: { id: partieId, cabinetId: actor.cabinetId } }))) throw invalid('Partie inconnue dans ce cabinet.');
        } else {
          partieId = (await tx.partie.create({ data: { cabinetId: actor.cabinetId, ...item.nouvelle! } })).id;
        }
        await tx.partieDossier.create({ data: { cabinetId: actor.cabinetId, dossierId: created.id, partieId, role: item.role, qualite: item.qualite } });
      }
      const assignments = new Map<string, string>();
      if (actor.role === 'AVOCAT') assignments.set(actor.appartenanceId, 'RESPONSABLE');
      if (actor.role === 'SECRETAIRE') assignments.set(actor.appartenanceId, 'SECRETAIRE');
      if (body.avocatAppartenanceId) assignments.set(body.avocatAppartenanceId, 'RESPONSABLE');
      for (const [appartenanceId, fonction] of assignments) await tx.affectation.create({ data: { cabinetId: actor.cabinetId, dossierId: created.id, appartenanceId, fonction } });
      await this.audit.log(actor, { action: 'dossier.creer', objetType: 'Dossier', objetId: created.id, details: { parties: body.parties.length, affectations: assignments.size } }, tx);
      return created;
    });
    return dossierDto(dossier);
  }

  private async prochaineReference(tx: Tx, cabinetId: string, ouvertLe: string) {
    const year = ouvertLe.slice(0, 4);
    // Verrou transactionnel par cabinet : deux créations simultanées n'obtiennent pas la même référence.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'reference:' + cabinetId}))`;
    const count = await tx.dossier.count({ where: { cabinetId, reference: { startsWith: `D-${year}-` } } });
    return `D-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  /** Modification avec contrôle de version : 409 CONFLIT_VERSION et données actuelles à recharger. */
  @Patch('dossiers/:id')
  async modifier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(modification)) body: z.infer<typeof modification>) {
    await this.access.dossier(actor, 'dossier.modifier', id);
    const { version, ...changes } = body;
    const updated = await this.prisma.dossier.updateMany({ where: { id, cabinetId: actor.cabinetId, version }, data: { ...changes, version: { increment: 1 } } });
    const current = await this.prisma.dossier.findUniqueOrThrow({ where: { id } });
    if (!updated.count) throw conflict('CONFLIT_VERSION', 'Le dossier a été modifié entre-temps. Rechargez les données avant de réessayer.', { actuel: dossierDto(current) });
    await this.audit.log(actor, { action: 'dossier.modifier', objetType: 'Dossier', objetId: id, details: { champs: Object.keys(changes) } });
    return dossierDto(current);
  }

  @Post('dossiers/:id/affectations')
  async affecter(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(affectation)) body: z.infer<typeof affectation>) {
    await this.access.dossier(actor, 'dossier.affecter', id);
    const member = await this.prisma.appartenance.findFirst({ where: { id: body.appartenanceId, cabinetId: actor.cabinetId, actif: true, role: { in: ['AVOCAT', 'ASSOCIE', 'SECRETAIRE'] } } });
    if (!member) throw invalid('Membre inconnu ou non affectable.');
    const existing = await this.prisma.affectation.findFirst({ where: { dossierId: id, appartenanceId: member.id, fin: null } });
    if (existing) return { id: existing.id, appartenanceId: member.id, fonction: existing.fonction };
    const row = await this.prisma.affectation.create({ data: { cabinetId: actor.cabinetId, dossierId: id, appartenanceId: member.id, fonction: body.fonction } });
    await this.audit.log(actor, { action: 'dossier.affecter', objetType: 'Dossier', objetId: id, details: { appartenanceId: member.id, fonction: body.fonction } });
    return { id: row.id, appartenanceId: member.id, fonction: row.fonction };
  }

  /** Retrait d'affectation : l'accès disparaît dès la requête suivante (périmètre calculé à chaque appel). */
  @Delete('dossiers/:id/affectations/:affectationId')
  @HttpCode(204)
  async retirer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Param('affectationId', new Zod(uuid)) affectationId: string) {
    await this.access.dossier(actor, 'dossier.affecter', id);
    const updated = await this.prisma.affectation.updateMany({ where: { id: affectationId, dossierId: id, fin: null }, data: { fin: new Date() } });
    if (!updated.count) throw notFound('Affectation');
    await this.audit.log(actor, { action: 'dossier.desaffecter', objetType: 'Dossier', objetId: id, details: { affectationId } });
  }

  @Get('parties')
  async parties(@Acteur() actor: Actor, @Query(new Zod(listeParties)) params: z.infer<typeof listeParties>) {
    await this.access.exiger(actor, 'partie.lire');
    const where: Prisma.PartieWhereInput = {
      cabinetId: actor.cabinetId,
      ...(params.q ? { OR: [{ nom: { contains: params.q, mode: 'insensitive' } }, { alias: { has: params.q } }, { identifiant: params.q }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([this.prisma.partie.findMany({ where, ...pageArgs(params) }), this.prisma.partie.count({ where })]);
    return page(rows.map(row => ({ id: row.id, type: row.type, nom: row.nom, alias: row.alias, identifiant: row.identifiant, telephone: row.telephone, email: row.email, version: row.version })), total, params);
  }

  @Post('parties')
  async creerPartie(@Acteur() actor: Actor, @Body(new Zod(nouvellePartie)) body: z.infer<typeof nouvellePartie>) {
    await this.access.exiger(actor, 'partie.ecrire');
    const row = await this.prisma.partie.create({ data: { cabinetId: actor.cabinetId, ...body } });
    await this.audit.log(actor, { action: 'partie.creer', objetType: 'Partie', objetId: row.id });
    return { id: row.id, nom: row.nom, version: row.version };
  }

  /** Renommage : l'identifiant reste stable, les dossiers et factures continuent de pointer vers la même partie. */
  @Patch('parties/:id')
  async modifierPartie(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(modificationPartie)) body: z.infer<typeof modificationPartie>) {
    await this.access.exiger(actor, 'partie.ecrire');
    const { version, ...changes } = body;
    const updated = await this.prisma.partie.updateMany({ where: { id, cabinetId: actor.cabinetId, version }, data: { ...changes, version: { increment: 1 } } });
    const current = await this.prisma.partie.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!current) throw notFound('Partie');
    if (!updated.count) throw conflict('CONFLIT_VERSION', 'La partie a été modifiée entre-temps.', { actuel: { id: current.id, nom: current.nom, version: current.version } });
    await this.audit.log(actor, { action: 'partie.modifier', objetType: 'Partie', objetId: id, details: { champs: Object.keys(changes) } });
    return { id: current.id, nom: current.nom, alias: current.alias, version: current.version };
  }
}
