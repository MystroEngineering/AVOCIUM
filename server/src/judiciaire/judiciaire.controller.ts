import { Body, Controller, Get, HttpCode, Param, Post, Patch } from '@nestjs/common';
import { Niveau, Prisma, RolePartie } from '@prisma/client';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { conflict, invalid, notFound } from '../common/errors';
import { PrismaService, Tx } from '../common/prisma.service';
import { dateIso, fromDate, texte, toDate, uuid, Zod } from '../common/validation';
import { DelaisService, echeanceDto } from '../delais/delais.service';

const court = (max: number) => z.string().trim().max(max).optional();
/** Code de voie de recours ou de nature (APPEL, CASSATION, REFERE…) : la liste vient du référentiel du cabinet. */
export const codeJuridique = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,39}$/, 'code en majuscules (A-Z, 0-9, _)');
const details = z.record(z.string().regex(/^[a-zA-Z]{1,30}$/), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).refine(value => Object.keys(value).length <= 20, '20 champs au plus');
const partiesInstance = z.array(z.object({ partieId: uuid, role: z.nativeEnum(RolePartie), qualite: court(60) }).strict()).max(30);

const nouvelleProcedure = z.object({
  parentId: uuid.optional(), niveau: z.nativeEnum(Niveau).optional(), nature: codeJuridique.optional(), typeRecours: codeJuridique.optional(),
  juridiction: court(200), referenceJudiciaire: court(60), chambre: court(120), juge: court(120), ouverteLe: dateIso.optional(), parties: partiesInstance.optional(),
}).strict();
const TYPES_SAISIS = ['EXPERTISE', 'DECISION', 'NOTIFICATION', 'EXECUTION', 'AUTRE'] as const;
const nouvelEvenement = z.object({ type: z.enum(TYPES_SAISIS), date: dateIso.optional(), libelle: texte(300), details: details.optional(), lieAId: uuid.optional(), partieId: uuid.optional() }).strict();
const modificationEvenement = z.object({ version: z.number().int().positive(), date: dateIso.nullable().optional(), libelle: texte(300).optional(), details: details.optional() }).strict();
const annulation = z.object({ motif: texte(500) }).strict();
const recours = z.object({
  typeRecours: codeJuridique, niveau: z.nativeEnum(Niveau), date: dateIso, libelle: texte(300).optional(), partieId: uuid.optional(),
  juridiction: court(200), referenceJudiciaire: court(60), chambre: court(120), juge: court(120), nature: codeJuridique.optional(),
}).strict();

type ProcedureRow = Prisma.ProcedureGetPayload<{ include: { parties: { include: { partie: true } } } }>;
type EvenementRow = Prisma.EvenementJudiciaireGetPayload<{}>;

export const procedureDto = (row: Prisma.ProcedureGetPayload<{}> & Partial<Pick<ProcedureRow, 'parties'>>) => ({
  id: row.id, dossierId: row.dossierId, parentId: row.parentId, niveau: row.niveau, nature: row.nature, typeRecours: row.typeRecours,
  juridiction: row.juridiction, referenceJudiciaire: row.referenceJudiciaire, chambre: row.chambre, juge: row.juge, ouverteLe: fromDate(row.ouverteLe), version: row.version,
  ...(row.parties ? { parties: row.parties.map(item => ({ id: item.id, partieId: item.partieId, nom: item.partie.nom, role: item.role, qualite: item.qualite })) } : {}),
});

export const evenementDto = (row: EvenementRow, auteurs?: Map<string, string>) => ({
  id: row.id, dossierId: row.dossierId, procedureId: row.procedureId, type: row.type, date: fromDate(row.date), libelle: row.libelle, details: row.details,
  lieAId: row.lieAId, procedureCibleId: row.procedureCibleId, partieId: row.partieId, source: row.source, cleExterne: row.cleExterne,
  auteur: row.auteurId ? { id: row.auteurId, nom: auteurs?.get(row.auteurId) ?? null } : null, enregistreLe: row.createdAt, modifieLe: row.updatedAt,
  annuleLe: row.annuleLe, version: row.version,
});

/**
 * Procédures et exécution (JUD-01) : plusieurs instances par dossier, reliées par leur instance parente ; faits datés
 * (expertise, décision, notification, recours, exécution) avec source, auteur et date d'enregistrement ;
 * un recours ouvre une nouvelle instance liée. Chaque décision ou notification relance le calcul des délais (JUD-02).
 */
@Controller()
export class JudiciaireController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly delais: DelaisService) {}

  @Get('dossiers/:id/procedures')
  async lister(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.dossier(actor, 'judiciaire.lire', id);
    const [procedures, evenements, audiences, echeances, suivis] = await Promise.all([
      this.prisma.procedure.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId }, include: { parties: { include: { partie: true } } }, orderBy: [{ ouverteLe: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] }),
      this.prisma.evenementJudiciaire.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] }),
      this.prisma.audience.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { heure: 'asc' }], select: { id: true, procedureId: true, date: true, heure: true, statut: true, objet: true, precedenteId: true } }),
      this.prisma.echeance.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId, statut: { not: 'ANNULEE' } }, orderBy: [{ date: { sort: 'asc', nulls: 'first' } }] }),
      this.prisma.suiviJudiciaire.findMany({ where: { cabinetId: actor.cabinetId, procedure: { dossierId: id } } }),
    ]);
    const auteurs = await this.auteurs(evenements.map(row => row.auteurId));
    return procedures.map(procedure => ({
      ...procedureDto(procedure),
      enfants: procedures.filter(item => item.parentId === procedure.id).map(item => item.id),
      evenements: evenements.filter(row => row.procedureId === procedure.id).map(row => evenementDto(row, auteurs)),
      audiences: audiences.filter(row => row.procedureId === procedure.id).map(row => ({ ...row, date: fromDate(row.date) })),
      echeances: echeances.filter(row => row.procedureId === procedure.id).map(row => echeanceDto(row)),
      suivi: suivis.find(row => row.procedureId === procedure.id) ? { actif: suivis.find(row => row.procedureId === procedure.id)!.actif, dernierSucces: suivis.find(row => row.procedureId === procedure.id)!.dernierSucces } : null,
    }));
  }

  /** Nouvelle instance (parente facultative : appel, cassation, exécution d'une décision). */
  @Post('dossiers/:id/procedures')
  async creer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(nouvelleProcedure)) body: z.infer<typeof nouvelleProcedure>) {
    const dossier = await this.access.dossier(actor, 'judiciaire.ecrire', id);
    const row = await this.prisma.$transaction(async tx => {
      if (body.parentId && !(await tx.procedure.count({ where: { id: body.parentId, dossierId: id, cabinetId: actor.cabinetId } }))) throw invalid('Instance parente inconnue dans ce dossier.');
      const { parties, ouverteLe, ...champs } = body;
      const created = await tx.procedure.create({ data: { cabinetId: actor.cabinetId, dossierId: id, ...champs, niveau: body.niveau ?? dossier.niveau, ouverteLe: ouverteLe ? toDate(ouverteLe) : null, creeParId: actor.utilisateurId } });
      await this.rattacherParties(tx, actor, created.id, parties ?? []);
      await this.audit.log(actor, { action: 'procedure.creer', objetType: 'Procedure', objetId: created.id, details: { dossierId: id, parentId: body.parentId ?? null, niveau: created.niveau } }, tx);
      return tx.procedure.findUniqueOrThrow({ where: { id: created.id }, include: { parties: { include: { partie: true } } } });
    });
    return procedureDto(row);
  }

  /** Fait de procédure daté. Une notification se rattache à la décision notifiée ; les délais sont recalculés dans la même transaction. */
  @Post('procedures/:id/evenements')
  async ajouter(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(nouvelEvenement)) body: z.infer<typeof nouvelEvenement>) {
    const procedure = await this.procedure(actor, id, 'judiciaire.ecrire');
    const result = await this.prisma.$transaction(async tx => {
      const lie = await this.verifierLien(tx, actor, procedure.dossierId, body.type, body.lieAId);
      await this.verifierPartie(tx, actor, body.partieId);
      const row = await tx.evenementJudiciaire.create({
        data: { cabinetId: actor.cabinetId, dossierId: procedure.dossierId, procedureId: id, type: body.type, date: body.date ? toDate(body.date) : null, libelle: body.libelle, details: body.details ?? {}, lieAId: body.lieAId, partieId: body.partieId, auteurId: actor.utilisateurId },
      });
      const decisionId = body.type === 'DECISION' ? row.id : body.type === 'NOTIFICATION' && lie?.type === 'DECISION' ? lie.id : null;
      const echeances = decisionId ? await this.delais.recalculerDecision(tx, actor.cabinetId, decisionId, actor.utilisateurId) : [];
      await this.audit.log(actor, { action: 'evenement.creer', objetType: 'EvenementJudiciaire', objetId: row.id, details: { type: body.type, procedureId: id, lieAId: body.lieAId ?? null } }, tx);
      return { row, echeances };
    });
    return { evenement: evenementDto(result.row, await this.auteurs([result.row.auteurId])), echeances: result.echeances.map(row => echeanceDto(row)) };
  }

  /** Lecture d'un fait avec ses liens : décision → notifications, recours → instance ouverte et sa première audience. */
  @Get('evenements/:id')
  async lire(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const row = await this.evenement(actor, id, 'judiciaire.lire');
    const [lies, lieA, echeances] = await Promise.all([
      this.prisma.evenementJudiciaire.findMany({ where: { lieAId: id, cabinetId: actor.cabinetId }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] }),
      row.lieAId ? this.prisma.evenementJudiciaire.findFirst({ where: { id: row.lieAId, cabinetId: actor.cabinetId } }) : null,
      this.prisma.echeance.findMany({ where: { decisionId: id, cabinetId: actor.cabinetId, statut: { not: 'ANNULEE' } } }),
    ]);
    const cibles = [row, ...lies].map(item => item.procedureCibleId).filter((value): value is string => Boolean(value));
    const instances = await this.prisma.procedure.findMany({
      where: { id: { in: cibles }, cabinetId: actor.cabinetId },
      include: { audiences: { where: { statut: { not: 'ANNULEE' } }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { heure: 'asc' }], take: 1 } },
    });
    const auteurs = await this.auteurs([row, ...lies, ...(lieA ? [lieA] : [])].map(item => item.auteurId));
    const instance = (procedureId: string | null) => {
      const found = instances.find(item => item.id === procedureId);
      return found && { ...procedureDto(found), premiereAudience: found.audiences[0] ? { id: found.audiences[0].id, date: fromDate(found.audiences[0].date), heure: found.audiences[0].heure, statut: found.audiences[0].statut } : null };
    };
    return {
      ...evenementDto(row, auteurs),
      lieA: lieA ? evenementDto(lieA, auteurs) : null,
      lies: lies.map(item => ({ ...evenementDto(item, auteurs), procedureCible: instance(item.procedureCibleId) ?? null })),
      procedureCible: instance(row.procedureCibleId) ?? null,
      echeances: echeances.map(item => echeanceDto(item)),
    };
  }

  @Patch('evenements/:id')
  async modifier(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(modificationEvenement)) body: z.infer<typeof modificationEvenement>) {
    const current = await this.evenement(actor, id, 'judiciaire.ecrire');
    if (current.annuleLe) throw conflict('EVENEMENT_ANNULE', 'Ce fait a été annulé.');
    if (current.source !== 'SAISIE') throw conflict('SOURCE_EXTERNE', 'Un fait importé se corrige par la file de validation, pas par une saisie.');
    const result = await this.prisma.$transaction(async tx => {
      const updated = await tx.evenementJudiciaire.updateMany({
        where: { id, cabinetId: actor.cabinetId, version: body.version },
        data: { ...(body.date !== undefined ? { date: body.date ? toDate(body.date) : null } : {}), ...(body.libelle ? { libelle: body.libelle } : {}), ...(body.details ? { details: body.details } : {}), version: { increment: 1 } },
      });
      const row = await tx.evenementJudiciaire.findUniqueOrThrow({ where: { id } });
      if (!updated.count) throw conflict('CONFLIT_VERSION', 'Ce fait a été modifié entre-temps.', { actuel: evenementDto(row) });
      const echeances = await this.recalculer(tx, actor, row);
      await this.audit.log(actor, { action: 'evenement.modifier', objetType: 'EvenementJudiciaire', objetId: id, details: { champs: Object.keys(body).filter(key => key !== 'version'), ancienneDate: fromDate(current.date) } }, tx);
      return { row, echeances };
    });
    return { evenement: evenementDto(result.row, await this.auteurs([result.row.auteurId])), echeances: result.echeances.map(row => echeanceDto(row)) };
  }

  /** Annulation tracée (jamais de suppression) : les délais qui en dépendent sont recalculés. */
  @Post('evenements/:id/annulation')
  @HttpCode(200)
  async annuler(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(annulation)) body: z.infer<typeof annulation>) {
    const current = await this.evenement(actor, id, 'judiciaire.ecrire');
    if (current.annuleLe) return evenementDto(current);
    const row = await this.prisma.$transaction(async tx => {
      const row = await tx.evenementJudiciaire.update({ where: { id }, data: { annuleLe: new Date(), version: { increment: 1 }, details: { ...(current.details as object), motifAnnulation: body.motif } } });
      await this.recalculer(tx, actor, row);
      await this.audit.log(actor, { action: 'evenement.annuler', objetType: 'EvenementJudiciaire', objetId: id, details: { motif: body.motif } }, tx);
      return row;
    });
    return evenementDto(row);
  }

  /**
   * Recours contre une décision : en une transaction, le fait RECOURS, la nouvelle instance (parente = instance de la décision,
   * parties reprises) et la clôture du délai correspondant.
   */
  @Post('evenements/:id/recours')
  async former(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(recours)) body: z.infer<typeof recours>) {
    const decision = await this.evenement(actor, id, 'judiciaire.ecrire');
    if (decision.type !== 'DECISION' || decision.annuleLe) throw invalid('Un recours se forme contre une décision non annulée.');
    const result = await this.prisma.$transaction(async tx => {
      await this.verifierPartie(tx, actor, body.partieId);
      const parent = await tx.procedure.findUniqueOrThrow({ where: { id: decision.procedureId }, include: { parties: true } });
      const instance = await tx.procedure.create({
        data: {
          cabinetId: actor.cabinetId, dossierId: decision.dossierId, parentId: parent.id, niveau: body.niveau, nature: body.nature ?? parent.nature, typeRecours: body.typeRecours,
          juridiction: body.juridiction, referenceJudiciaire: body.referenceJudiciaire, chambre: body.chambre, juge: body.juge, ouverteLe: toDate(body.date), creeParId: actor.utilisateurId,
        },
      });
      if (parent.parties.length) {
        await tx.partieProcedure.createMany({ data: parent.parties.map(item => ({ cabinetId: actor.cabinetId, procedureId: instance.id, partieId: item.partieId, role: item.role, qualite: item.qualite })) });
      }
      const fait = await tx.evenementJudiciaire.create({
        data: {
          cabinetId: actor.cabinetId, dossierId: decision.dossierId, procedureId: decision.procedureId, type: 'RECOURS', date: toDate(body.date),
          libelle: body.libelle ?? `Recours : ${body.typeRecours}`, details: { typeRecours: body.typeRecours }, lieAId: decision.id, procedureCibleId: instance.id, partieId: body.partieId, auteurId: actor.utilisateurId,
        },
      });
      await this.delais.recoursExerce(tx, actor.cabinetId, decision.id, body.typeRecours);
      await this.audit.log(actor, { action: 'recours.former', objetType: 'EvenementJudiciaire', objetId: fait.id, details: { decisionId: decision.id, typeRecours: body.typeRecours, procedureId: instance.id } }, tx);
      return { fait, instance: await tx.procedure.findUniqueOrThrow({ where: { id: instance.id }, include: { parties: { include: { partie: true } } } }) };
    });
    return { recours: evenementDto(result.fait), procedure: procedureDto(result.instance) };
  }

  /**
   * Chronologie du dossier : instances, faits et audiences dans l'ordre des dates, chacun avec sa source,
   * son auteur et sa date d'enregistrement. Les faits annulés restent visibles et marqués.
   */
  @Get('dossiers/:id/chronologie')
  async chronologie(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.dossier(actor, 'judiciaire.lire', id);
    const [procedures, evenements, audiences] = await Promise.all([
      this.prisma.procedure.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId } }),
      this.prisma.evenementJudiciaire.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId } }),
      this.prisma.audience.findMany({ where: { dossierId: id, cabinetId: actor.cabinetId } }),
    ]);
    const auteurs = await this.auteurs([...procedures.map(row => row.creeParId), ...evenements.map(row => row.auteurId), ...audiences.map(row => row.creeParId)]);
    const auteur = (value: string | null) => (value ? { id: value, nom: auteurs.get(value) ?? null } : null);
    const niveau = new Map(procedures.map(row => [row.id, row.niveau]));
    const items = [
      ...procedures.map(row => ({ id: row.id, nature: 'INSTANCE' as const, type: row.typeRecours ?? row.niveau, date: fromDate(row.ouverteLe), libelle: [row.juridiction, row.referenceJudiciaire].filter(Boolean).join(' — ') || row.niveau, procedureId: row.id, niveau: row.niveau, source: 'SAISIE', auteur: auteur(row.creeParId), enregistreLe: row.createdAt, annule: false })),
      ...evenements.map(row => ({ id: row.id, nature: 'EVENEMENT' as const, type: row.type, date: fromDate(row.date), libelle: row.libelle, procedureId: row.procedureId, niveau: niveau.get(row.procedureId) ?? null, source: row.source, auteur: auteur(row.auteurId), enregistreLe: row.createdAt, annule: Boolean(row.annuleLe), lieAId: row.lieAId, procedureCibleId: row.procedureCibleId })),
      ...audiences.map(row => ({ id: row.id, nature: 'AUDIENCE' as const, type: row.statut, date: fromDate(row.date), heure: row.heure, libelle: row.objet ?? 'Audience', procedureId: row.procedureId, niveau: row.procedureId ? niveau.get(row.procedureId) ?? null : null, source: row.importLotId ? 'IMPORT' : 'SAISIE', auteur: auteur(row.creeParId), enregistreLe: row.createdAt, annule: row.statut === 'ANNULEE' })),
    ];
    // Dates connues d'abord, dans l'ordre ; à date égale, ordre d'enregistrement ; faits sans date en fin de liste.
    items.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0) || a.enregistreLe.getTime() - b.enregistreLe.getTime());
    return items;
  }

  private async recalculer(tx: Tx, actor: Actor, row: EvenementRow) {
    if (row.type === 'DECISION') return this.delais.recalculerDecision(tx, actor.cabinetId, row.id, actor.utilisateurId);
    if (row.type === 'NOTIFICATION' && row.lieAId) {
      const lie = await tx.evenementJudiciaire.findFirst({ where: { id: row.lieAId, cabinetId: actor.cabinetId } });
      if (lie?.type === 'DECISION') return this.delais.recalculerDecision(tx, actor.cabinetId, lie.id, actor.utilisateurId);
    }
    return [];
  }

  private async verifierLien(tx: Tx, actor: Actor, dossierId: string, type: string, lieAId?: string) {
    if (!lieAId) return null;
    const lie = await tx.evenementJudiciaire.findFirst({ where: { id: lieAId, cabinetId: actor.cabinetId, dossierId, annuleLe: null } });
    if (!lie) throw invalid('Fait lié inconnu dans ce dossier.');
    if (type === 'NOTIFICATION' && !['DECISION', 'EXPERTISE'].includes(lie.type)) throw invalid('Une notification se rattache à une décision ou à un rapport d’expertise.');
    return lie;
  }

  private async verifierPartie(tx: Tx, actor: Actor, partieId?: string) {
    if (partieId && !(await tx.partie.count({ where: { id: partieId, cabinetId: actor.cabinetId } }))) throw invalid('Partie inconnue dans ce cabinet.');
  }

  private async rattacherParties(tx: Tx, actor: Actor, procedureId: string, parties: z.infer<typeof partiesInstance>) {
    for (const item of parties) {
      await this.verifierPartie(tx, actor, item.partieId);
      await tx.partieProcedure.create({ data: { cabinetId: actor.cabinetId, procedureId, partieId: item.partieId, role: item.role, qualite: item.qualite } });
    }
  }

  private async procedure(actor: Actor, id: string, action: 'judiciaire.lire' | 'judiciaire.ecrire') {
    const row = await this.prisma.procedure.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Procédure');
    await this.access.dossier(actor, action, row.dossierId);
    return row;
  }

  private async evenement(actor: Actor, id: string, action: 'judiciaire.lire' | 'judiciaire.ecrire') {
    const row = await this.prisma.evenementJudiciaire.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Fait de procédure');
    await this.access.dossier(actor, action, row.dossierId);
    return row;
  }

  /** Noms des auteurs (utilisateurs) pour la chronologie, en une requête. */
  private async auteurs(ids: (string | null)[]) {
    const uniques = [...new Set(ids.filter((value): value is string => Boolean(value)))];
    if (!uniques.length) return new Map<string, string>();
    const rows = await this.prisma.utilisateur.findMany({ where: { id: { in: uniques } }, select: { id: true, nom: true } });
    return new Map(rows.map(row => [row.id, row.nom]));
  }
}
