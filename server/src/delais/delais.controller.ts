import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ModeComptage, Niveau, Prisma, UniteDelai } from '@prisma/client';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { config } from '../config';
import { conflict, forbidden, invalid, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { dateIso, fromDate, texte, toDate, uuid, Zod } from '../common/validation';
import { codeJuridique } from '../judiciaire/judiciaire.controller';
import { NotificationsService } from '../notifications/notifications.service';
import { DelaisService, echeanceDto } from './delais.service';
import { calculer, choisirRegle, Declencheur } from './moteur';

const DECLENCHEURS = ['EXPERTISE', 'DECISION', 'NOTIFICATION', 'EXECUTION', 'AUTRE'] as const;
const regle = z.object({
  code: z.string().trim().min(2).max(60), libelle: texte(200), typeRecours: codeJuridique, niveau: z.nativeEnum(Niveau).nullable().default(null), nature: codeJuridique.nullable().default(null),
  declencheur: z.enum(DECLENCHEURS), duree: z.number().int().min(1).max(3650), unite: z.nativeEnum(UniteDelai), comptage: z.nativeEnum(ModeComptage).default('CALENDAIRE'),
  joursSemaineExclus: z.array(z.number().int().min(0).max(6)).max(7).default([]), premierJourExclu: z.boolean().default(true), dernierJourExclu: z.boolean().default(false), reportSiNonOuvre: z.boolean().default(true),
  effetDu: dateIso, effetAu: dateIso.nullable().default(null), source: texte(500),
}).strict().refine(value => !value.effetAu || value.effetAu > value.effetDu, 'effetAu doit suivre effetDu');
const nouveauJeu = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_-]{1,39}$/), libelle: texte(200), source: texte(500), fictif: z.boolean().default(false),
  regles: z.array(regle).min(1).max(200), joursNonOuvres: z.array(z.object({ date: dateIso, libelle: texte(120) }).strict()).max(400).default([]),
}).strict();
const validationJeu = z.object({ valideParNom: texte(200), valideReference: texte(200) }).strict();
const simulation = z.object({ typeRecours: codeJuridique, declencheur: z.enum(DECLENCHEURS), dateFait: dateIso, niveau: z.nativeEnum(Niveau).optional(), nature: codeJuridique.optional() }).strict();
const validationEcheance = z.object({ version: z.number().int().positive(), date: dateIso.optional(), justification: z.string().trim().min(10).max(1000).optional() }).strict();
const attribution = z.object({ version: z.number().int().positive(), attribueAId: uuid }).strict();
const listeEcheances = z.object({ statut: z.enum(['A_VERIFIER', 'CALCULEE', 'VALIDEE', 'FAITE', 'ANNULEE']).optional(), du: dateIso.optional(), au: dateIso.optional(), miennes: z.enum(['true', 'false']).optional() });

type JeuRow = Prisma.JeuReglesGetPayload<{ include: { regles: true; joursNonOuvres: true } }>;
const jeuDto = (row: JeuRow) => ({
  id: row.id, code: row.code, version: row.version, libelle: row.libelle, source: row.source, fictif: row.fictif, statut: row.statut,
  valideParNom: row.valideParNom, valideReference: row.valideReference, valideLe: row.valideLe, createdAt: row.createdAt,
  regles: row.regles.map(item => ({ ...item, effetDu: fromDate(item.effetDu), effetAu: fromDate(item.effetAu) })),
  joursNonOuvres: row.joursNonOuvres.map(item => ({ date: fromDate(item.date), libelle: item.libelle })).sort((a, b) => a.date!.localeCompare(b.date!)),
});

/**
 * Délais judiciaires (JUD-02).
 * Référentiel : un jeu de règles est saisi en brouillon, puis enregistré comme validé avec le nom du juriste et la référence
 * de sa validation ; il est alors figé (déclencheur SQL) et toute correction passe par une nouvelle version.
 * Un jeu marqué fictif ne peut pas être validé en recette ni en production.
 */
@Controller()
export class DelaisController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly delais: DelaisService, private readonly notifications: NotificationsService) {}

  @Get('delais/jeux')
  async jeux(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'delai.lire');
    const rows = await this.prisma.jeuRegles.findMany({ where: { cabinetId: actor.cabinetId }, include: { regles: true, joursNonOuvres: true }, orderBy: [{ code: 'asc' }, { version: 'desc' }] });
    return rows.map(jeuDto);
  }

  @Post('delais/jeux')
  async creerJeu(@Acteur() actor: Actor, @Body(new Zod(nouveauJeu)) body: z.infer<typeof nouveauJeu>) {
    await this.access.exiger(actor, 'regle.gerer');
    const codes = body.regles.map(item => item.code);
    if (new Set(codes).size !== codes.length) throw invalid('Deux règles portent le même code.');
    const row = await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'jeu:' + actor.cabinetId + ':' + body.code}))`;
      const last = await tx.jeuRegles.findFirst({ where: { cabinetId: actor.cabinetId, code: body.code }, orderBy: { version: 'desc' }, select: { version: true } });
      const jeu = await tx.jeuRegles.create({ data: { cabinetId: actor.cabinetId, code: body.code, version: (last?.version ?? 0) + 1, libelle: body.libelle, source: body.source, fictif: body.fictif, creeParId: actor.utilisateurId } });
      await tx.regleDelai.createMany({ data: body.regles.map(item => ({ ...item, cabinetId: actor.cabinetId, jeuId: jeu.id, effetDu: toDate(item.effetDu), effetAu: item.effetAu ? toDate(item.effetAu) : null })) });
      if (body.joursNonOuvres.length) await tx.jourNonOuvre.createMany({ data: body.joursNonOuvres.map(item => ({ cabinetId: actor.cabinetId, jeuId: jeu.id, date: toDate(item.date), libelle: item.libelle })) });
      await this.audit.log(actor, { action: 'delai.jeu.creer', objetType: 'JeuRegles', objetId: jeu.id, details: { code: body.code, version: jeu.version, regles: body.regles.length, fictif: body.fictif } }, tx);
      return tx.jeuRegles.findUniqueOrThrow({ where: { id: jeu.id }, include: { regles: true, joursNonOuvres: true } });
    });
    return jeuDto(row);
  }

  /** Enregistre la validation par un juriste : le jeu devient utilisable et figé. */
  @Post('delais/jeux/:id/validation')
  @HttpCode(200)
  async validerJeu(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(validationJeu)) body: z.infer<typeof validationJeu>) {
    await this.access.exiger(actor, 'regle.gerer');
    const jeu = await this.prisma.jeuRegles.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!jeu) throw notFound('Jeu de règles');
    if (jeu.fictif && ['recette', 'production'].includes(config().NODE_ENV)) throw forbidden('Un jeu de règles fictif ne peut pas être validé en recette ni en production.');
    const updated = await this.prisma.jeuRegles.updateMany({ where: { id, statut: 'BROUILLON' }, data: { statut: 'VALIDE', valideParNom: body.valideParNom, valideReference: body.valideReference, valideLe: new Date(), enregistreParId: actor.utilisateurId } });
    if (!updated.count) throw conflict('STATUT_INCOMPATIBLE', 'Seul un jeu en brouillon peut être validé.');
    await this.audit.log(actor, { action: 'delai.jeu.valider', objetType: 'JeuRegles', objetId: id, details: { code: jeu.code, version: jeu.version, valideParNom: body.valideParNom, valideReference: body.valideReference } });
    return jeuDto(await this.prisma.jeuRegles.findUniqueOrThrow({ where: { id }, include: { regles: true, joursNonOuvres: true } }));
  }

  /** Retrait : le jeu n'est plus utilisé pour les nouveaux calculs ; les délais déjà calculés gardent leur explication. */
  @Post('delais/jeux/:id/retrait')
  @HttpCode(200)
  async retirerJeu(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'regle.gerer');
    const updated = await this.prisma.jeuRegles.updateMany({ where: { id, cabinetId: actor.cabinetId, statut: { not: 'RETIRE' } }, data: { statut: 'RETIRE' } });
    if (!updated.count) throw notFound('Jeu de règles');
    await this.audit.log(actor, { action: 'delai.jeu.retirer', objetType: 'JeuRegles', objetId: id });
    return jeuDto(await this.prisma.jeuRegles.findUniqueOrThrow({ where: { id }, include: { regles: true, joursNonOuvres: true } }));
  }

  /** Simulation explicable sans écriture : sert au juriste pour contrôler le référentiel sur ses jeux de référence. */
  @Post('delais/simulation')
  @HttpCode(200)
  async simuler(@Acteur() actor: Actor, @Body(new Zod(simulation)) body: z.infer<typeof simulation>) {
    await this.access.exiger(actor, 'delai.lire');
    const regles = await this.delais.regles(this.prisma, actor.cabinetId);
    const trouvee = choisirRegle(regles, { ...body, declencheur: body.declencheur as Declencheur });
    if (!trouvee) return { statut: 'A_VERIFIER', motif: 'REGLE_MANQUANTE', calcul: null };
    return { statut: 'CALCULEE', motif: null, calcul: calculer(trouvee, body.dateFait) };
  }

  @Get('dossiers/:id/echeances')
  async parDossier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.dossier(actor, 'delai.lire', id);
    const rows = await this.prisma.echeance.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId }, orderBy: [{ date: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }] });
    return rows.map(row => echeanceDto(row));
  }

  /** Tableau des délais : à vérifier en premier (sans date), puis par échéance. */
  @Get('echeances')
  async lister(@Acteur() actor: Actor, @Query(new Zod(listeEcheances)) params: z.infer<typeof listeEcheances>) {
    const dossiers = await this.access.dossierWhere(actor, 'delai.lire');
    const rows = await this.prisma.echeance.findMany({
      where: {
        cabinetId: actor.cabinetId, dossier: dossiers,
        ...(params.statut ? { statut: params.statut } : { statut: { notIn: ['ANNULEE', 'FAITE'] } }),
        ...(params.du || params.au ? { date: { ...(params.du ? { gte: toDate(params.du) } : {}), ...(params.au ? { lte: toDate(params.au) } : {}) } } : {}),
        ...(params.miennes === 'true' ? { attribueAId: actor.appartenanceId } : {}),
      },
      orderBy: [{ date: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }], take: 500,
    });
    return rows.map(row => echeanceDto(row));
  }

  /**
   * Validation humaine. Un délai calculé est confirmé tel quel ou corrigé avec justification ;
   * un délai « à vérifier » exige une date et une justification (détermination manuelle par l'avocat).
   */
  @Post('echeances/:id/validation')
  @HttpCode(200)
  async valider(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(validationEcheance)) body: z.infer<typeof validationEcheance>) {
    const row = await this.echeance(actor, id, 'delai.valider');
    if (!['CALCULEE', 'A_VERIFIER'].includes(row.statut)) throw conflict('STATUT_INCOMPATIBLE', 'Ce délai est déjà validé, fait ou annulé.');
    const manuelle = row.statut === 'A_VERIFIER' || (body.date !== undefined && body.date !== fromDate(row.date));
    if (row.statut === 'A_VERIFIER' && !body.date) throw invalid('Indiquez la date retenue pour ce délai à vérifier.');
    if (manuelle && !body.justification) throw invalid('Une justification est requise quand la date retenue diffère du calcul.');
    const date = body.date ?? fromDate(row.date)!;
    const calcul = manuelle ? { ...((row.calcul as object | null) ?? {}), correction: { date, justification: body.justification, par: actor.utilisateurId, le: new Date().toISOString(), dateCalculee: fromDate(row.date) } } : undefined;
    const result = await this.prisma.$transaction(async tx => {
      const updated = await tx.echeance.updateMany({
        where: { id, cabinetId: actor.cabinetId, version: body.version },
        data: { statut: 'VALIDEE', date: toDate(date), valideParId: actor.utilisateurId, valideLe: new Date(), version: { increment: 1 }, ...(calcul ? { calcul: calcul as Prisma.InputJsonValue } : {}) },
      });
      const current = await tx.echeance.findUniqueOrThrow({ where: { id } });
      if (!updated.count) throw conflict('CONFLIT_VERSION', 'Ce délai a été recalculé entre-temps : vérifiez le nouveau calcul.', { actuel: echeanceDto(current) });
      await this.notifications.annulerEvenementPrefixe(tx, `echeance:${id}:`, 'Délai validé', actor.utilisateurId);
      await this.audit.log(actor, { action: 'delai.valider', objetType: 'Echeance', objetId: id, details: { date, manuelle, dateCalculee: fromDate(row.date) } }, tx);
      return current;
    });
    return echeanceDto(result);
  }

  @Patch('echeances/:id')
  async attribuer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(attribution)) body: z.infer<typeof attribution>) {
    const row = await this.echeance(actor, id, 'delai.valider');
    const membre = await this.prisma.appartenance.findFirst({ where: { id: body.attribueAId, cabinetId: actor.cabinetId, actif: true, role: { in: ['ASSOCIE', 'AVOCAT', 'SECRETAIRE'] } } });
    if (!membre) throw invalid('Membre inconnu ou inactif.');
    const result = await this.prisma.$transaction(async tx => {
      const updated = await tx.echeance.updateMany({ where: { id, cabinetId: actor.cabinetId, version: body.version }, data: { attribueAId: membre.id, version: { increment: 1 } } });
      const current = await tx.echeance.findUniqueOrThrow({ where: { id } });
      if (!updated.count) throw conflict('CONFLIT_VERSION', 'Ce délai a été modifié entre-temps.', { actuel: echeanceDto(current) });
      if (['A_VERIFIER', 'CALCULEE'].includes(current.statut)) {
        await this.notifications.notifier(tx, {
          cabinetId: actor.cabinetId, evenementCle: `echeance:${id}:v${current.version}`, modele: current.statut === 'A_VERIFIER' ? 'echeance_a_verifier' : 'echeance_a_valider', dossierId: row.dossierId,
          destinataires: [{ type: 'MEMBRE', id: membre.id }], payload: { echeanceId: id, dossierId: row.dossierId, typeRecours: row.typeRecours, motif: row.motif, echeance: fromDate(row.date) }, acteurId: actor.utilisateurId,
        });
      }
      await this.audit.log(actor, { action: 'delai.attribuer', objetType: 'Echeance', objetId: id, details: { attribueAId: membre.id } }, tx);
      return current;
    });
    return echeanceDto(result);
  }

  private async echeance(actor: Actor, id: string, action: 'delai.lire' | 'delai.valider') {
    const row = await this.prisma.echeance.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Délai');
    await this.access.dossier(actor, action, row.dossierId);
    return row;
  }
}
