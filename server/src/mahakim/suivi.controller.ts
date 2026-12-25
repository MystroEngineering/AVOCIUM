import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { config } from '../config';
import { ApiError, conflict, invalid, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { heure, texte, toDate, uuid, Zod } from '../common/validation';
import { DelaisService, echeanceDto } from '../delais/delais.service';
import { evenementDto } from '../judiciaire/judiciaire.controller';
import { NotificationsService } from '../notifications/notifications.service';
import { analyserTexteMahakim, normaliserReference, TEXTE_MAX } from './import-texte';
import { SourcesJudiciaires } from './source';
import { SynchroService, valeurExterne } from './synchro.service';

const activation = z.object({ reference: texte(60).optional(), tribunal: texte(200).optional() }).strict();
const traitement = z.object({ commentaire: z.string().trim().max(500).optional() }).strict();
const rattachement = z.object({ lieAId: uuid }).strict();
/** Texte du résultat de suivi copié depuis le portail ; analysé en mémoire, jamais conservé. */
const texteCopie = z.object({ texte: z.string().trim().min(1, 'Collez le texte du résultat.').max(TEXTE_MAX + 10_000) }).strict();
const importConfirme = z.object({ texte: texteCopie.shape.texte, confirme: z.literal(true, { message: 'Confirmez que le résultat correspond au dossier, à la juridiction et au niveau affichés.' }) }).strict();
/** Page publique de suivi des dossiers : l'avocat y fait lui-même la recherche (l'API interne du portail n'est pas utilisée). */
const PORTAIL = 'https://www.mahakim.ma/suivi/dossier-suivi';
const listeDivergences = z.object({ statut: z.enum(['A_TRAITER', 'ACCEPTEE', 'REJETEE']).default('A_TRAITER'), dossierId: uuid.optional() });

type SuiviRow = Prisma.SuiviJudiciaireGetPayload<{}>;
const VIEILLES_DONNEES_MINUTES = 24 * 60;

/** État d'un suivi avec l'âge des données : l'interface affiche toujours de quand date la dernière synchronisation réussie. */
const suiviDto = (row: SuiviRow, maintenant = Date.now()) => {
  const ageMinutes = row.dernierSucces ? Math.floor((maintenant - row.dernierSucces.getTime()) / 60_000) : null;
  return {
    id: row.id, procedureId: row.procedureId, source: row.source, reference: row.reference, tribunal: row.tribunal, actif: row.actif,
    dernierEssai: row.dernierEssai, dernierSucces: row.dernierSucces, dernierChangement: row.dernierChangement, prochainEssai: row.prochainEssai,
    echecsConsecutifs: row.echecsConsecutifs, derniereErreur: row.derniereErreur, ageMinutes,
    // Un import manuel postérieur au dernier échec rend les données à jour, même si la vérification automatique échoue encore.
    fraicheur: ageMinutes === null ? 'JAMAIS' : row.echecsConsecutifs > 0 && (!row.dernierEssai || row.dernierEssai > row.dernierSucces!) ? 'EN_ECHEC' : ageMinutes > VIEILLES_DONNEES_MINUTES ? 'ANCIENNE' : 'A_JOUR',
  };
};

const divergenceDto = (row: Prisma.DivergenceGetPayload<{}>) => ({
  id: row.id, suiviId: row.suiviId, dossierId: row.dossierId, procedureId: row.procedureId, nature: row.nature, cleExterne: row.cleExterne,
  evenementId: row.evenementId, audienceId: row.audienceId, valeurInterne: row.valeurInterne, valeurExterne: row.valeurExterne,
  statut: row.statut, traiteParId: row.traiteParId, traiteLe: row.traiteLe, createdAt: row.createdAt,
});

/**
 * Suivi des affaires sur une source externe (JUD-03). Désactivable : sans source, la saisie manuelle des audiences
 * et des faits continue normalement. Les écarts passent par une file de validation.
 */
@Controller()
export class SuiviController {
  constructor(
    private readonly prisma: PrismaService, private readonly access: AccessService, private readonly audit: AuditService, private readonly synchro: SynchroService,
    private readonly sources: SourcesJudiciaires, private readonly notifications: NotificationsService, private readonly delais: DelaisService,
  ) {}

  @Get('suivi/source')
  async source(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'judiciaire.lire');
    const source = this.sources.courante();
    // Sans source active, la vérification automatique attend une autorisation ; l'import du résultat copié reste disponible.
    return {
      mode: config().MAHAKIM_MODE, active: source.active, donneesFictives: source.nom === 'simulateur',
      creneaux: config().MAHAKIM_CRENEAUX, fuseau: 'Africa/Casablanca', attenteSecondes: config().MAHAKIM_ATTENTE_SECONDES, importManuel: true, portail: PORTAIL,
    };
  }

  @Get('procedures/:id/suivi')
  async lire(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    const procedure = await this.procedure(actor, id, 'judiciaire.lire');
    const row = await this.prisma.suiviJudiciaire.findFirst({ where: { procedureId: procedure.id, cabinetId: actor.cabinetId } });
    if (!row) return { suivi: null, journal: [], saisieManuelle: true };
    const journal = await this.prisma.journalSynchronisation.findMany({ where: { suiviId: row.id }, orderBy: { debut: 'desc' }, take: 20 });
    return { suivi: suiviDto(row), journal, saisieManuelle: true };
  }

  /** Associe la référence et le tribunal de l'instance à la source ; réactive un suivi existant. */
  @Post('procedures/:id/suivi')
  async activer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(activation)) body: z.infer<typeof activation>) {
    const procedure = await this.procedure(actor, id, 'suivi.gerer');
    const reference = body.reference ?? procedure.referenceJudiciaire;
    const tribunal = body.tribunal ?? procedure.juridiction;
    if (!reference || !tribunal) throw invalid('Référence judiciaire et tribunal requis pour suivre l’affaire.');
    const row = await this.prisma.suiviJudiciaire.upsert({
      where: { procedureId_cabinetId: { procedureId: id, cabinetId: actor.cabinetId } },
      update: { reference, tribunal, actif: true, prochainEssai: new Date() },
      create: { cabinetId: actor.cabinetId, procedureId: id, reference, tribunal, creeParId: actor.utilisateurId },
    });
    await this.audit.log(actor, { action: 'suivi.activer', objetType: 'SuiviJudiciaire', objetId: row.id, details: { procedureId: id } });
    return suiviDto(row);
  }

  @Delete('procedures/:id/suivi')
  @HttpCode(200)
  async desactiver(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.procedure(actor, id, 'suivi.gerer');
    const row = await this.prisma.suiviJudiciaire.findFirst({ where: { procedureId: id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Suivi');
    const updated = await this.prisma.suiviJudiciaire.update({ where: { id: row.id }, data: { actif: false } });
    await this.audit.log(actor, { action: 'suivi.desactiver', objetType: 'SuiviJudiciaire', objetId: row.id });
    return suiviDto(updated);
  }

  /** Synchronisation immédiate à la demande. Une source indisponible renvoie l'état (échec tracé), pas une erreur bloquante. */
  @Post('procedures/:id/suivi/synchronisation')
  @HttpCode(200)
  async synchroniser(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.procedure(actor, id, 'suivi.gerer');
    const row = await this.prisma.suiviJudiciaire.findFirst({ where: { procedureId: id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Suivi');
    if (!row.actif) throw conflict('SUIVI_INACTIF', 'Le suivi de cette instance est désactivé.');
    const attente = config().MAHAKIM_ATTENTE_SECONDES * 1000;
    if (attente && row.dernierEssai && Date.now() - row.dernierEssai.getTime() < attente) {
      throw new ApiError(429, 'PATIENTER', 'Veuillez patienter une minute avant une nouvelle demande.', { reessayerApres: new Date(row.dernierEssai.getTime() + attente) });
    }
    const journal = await this.synchro.synchroniser(row.id, actor.utilisateurId);
    await this.audit.log(actor, { action: 'suivi.synchroniser', objetType: 'SuiviJudiciaire', objetId: row.id, resultat: journal.resultat === 'ECHEC' ? 'ECHEC' : 'OK', details: { resultat: journal.resultat, nouveaux: journal.nouveaux, divergences: journal.divergences } });
    return { journal, suivi: suiviDto(await this.prisma.suiviJudiciaire.findUniqueOrThrow({ where: { id: row.id } })) };
  }

  /**
   * Aperçu de l'import : analyse locale du texte copié depuis le portail, sans rien écrire. L'avocat voit les étapes et
   * audiences reconnues, et si le numéro lu dans le texte correspond bien à cette instance.
   */
  @Post('procedures/:id/suivi/import/apercu')
  @HttpCode(200)
  async apercu(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(texteCopie)) body: z.infer<typeof texteCopie>) {
    const procedure = await this.procedure(actor, id, 'suivi.gerer');
    const suivi = await this.prisma.suiviJudiciaire.findFirst({ where: { procedureId: procedure.id, cabinetId: actor.cabinetId } });
    return this.analyser(body.texte, suivi?.reference ?? procedure.referenceJudiciaire);
  }

  /**
   * Import confirmé : les éléments reconnus passent par le même circuit qu'une synchronisation (clés stables, aucun doublon,
   * écarts en file de validation). Le texte n'est pas conservé ; le journal indique l'origine « import manuel » et son auteur.
   */
  @Post('procedures/:id/suivi/import')
  @HttpCode(200)
  async importer(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(importConfirme)) body: z.infer<typeof importConfirme>) {
    const procedure = await this.procedure(actor, id, 'suivi.gerer');
    let suivi = await this.prisma.suiviJudiciaire.findFirst({ where: { procedureId: procedure.id, cabinetId: actor.cabinetId } });
    const reference = suivi?.reference ?? procedure.referenceJudiciaire;
    const tribunal = suivi?.tribunal ?? procedure.juridiction;
    if (!reference || !tribunal) throw invalid('Renseignez le numéro complet du dossier et sa juridiction pour cette instance.');
    const analyse = this.analyser(body.texte, reference);
    if (analyse.correspondance === false) {
      throw conflict('REFERENCE_DIFFERENTE', 'Le numéro de dossier lu dans le texte ne correspond pas à cette instance.', { lue: analyse.reference, attendue: analyse.referenceAttendue });
    }
    if (!analyse.elements.length) throw invalid('Résultat incomplet ou dates non reconnues. Vérifiez le texte copié avant de réessayer.', { avertissements: analyse.avertissements });
    // Premier import sans suivi : l'instance est rattachée au portail, sans activer la vérification automatique.
    suivi ??= await this.prisma.suiviJudiciaire.create({ data: { cabinetId: actor.cabinetId, procedureId: procedure.id, reference, tribunal, actif: false, creeParId: actor.utilisateurId } });
    const journal = await this.synchro.appliquer({ ...suivi, procedure: { dossierId: procedure.dossierId } }, analyse.elements, { origine: 'IMPORT_MANUEL', declenchePar: actor.utilisateurId });
    await this.audit.log(actor, { action: 'suivi.importer', objetType: 'SuiviJudiciaire', objetId: suivi.id, details: { elements: analyse.elements.length, nouveaux: journal.nouveaux, inchanges: journal.inchanges, divergences: journal.divergences } });
    return { journal, suivi: suiviDto(await this.prisma.suiviJudiciaire.findUniqueOrThrow({ where: { id: suivi.id } })) };
  }

  private analyser(texte: string, reference: string | null) {
    const analyse = analyserTexteMahakim(texte);
    const referenceAttendue = normaliserReference(reference);
    const correspondance = analyse.reference && referenceAttendue ? analyse.reference === referenceAttendue : null;
    const avertissements = correspondance === false
      ? [`رقم الملف في النص (${analyse.reference}) يختلف عن رقم هذه الدرجة (${referenceAttendue}).`, ...analyse.avertissements]
      : analyse.avertissements;
    return { ...analyse, avertissements, referenceAttendue, correspondance };
  }

  /** File de validation des écarts, limitée aux dossiers accessibles. */
  @Get('divergences')
  async lister(@Acteur() actor: Actor, @Query(new Zod(listeDivergences)) params: z.infer<typeof listeDivergences>) {
    const dossiers = await this.access.dossierWhere(actor, 'judiciaire.lire');
    const ids = (await this.prisma.dossier.findMany({ where: { AND: [dossiers, params.dossierId ? { id: params.dossierId } : {}] }, select: { id: true } })).map(row => row.id);
    const rows = await this.prisma.divergence.findMany({ where: { cabinetId: actor.cabinetId, statut: params.statut, dossierId: { in: ids } }, orderBy: { createdAt: 'asc' }, take: 500 });
    return rows.map(divergenceDto);
  }

  /**
   * Accepter un écart : la valeur de la source est appliquée (fait mis à jour, audience déplacée ou créée),
   * les rappels et les délais qui en dépendent sont recalculés dans la même transaction.
   */
  @Post('divergences/:id/acceptation')
  @HttpCode(200)
  async accepter(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(traitement)) body: z.infer<typeof traitement>) {
    const row = await this.divergence(actor, id);
    const externe = row.valeurExterne as ReturnType<typeof valeurExterne>;
    const result = await this.prisma.$transaction(async tx => {
      const marque = await tx.divergence.updateMany({ where: { id, statut: 'A_TRAITER' }, data: { statut: 'ACCEPTEE', traiteParId: actor.utilisateurId, traiteLe: new Date() } });
      if (!marque.count) throw conflict('DEJA_TRAITEE', 'Cet écart a déjà été traité.');
      let audienceId: string | null = null;
      let echeances: Prisma.EcheanceGetPayload<{}>[] = [];
      if (row.nature === 'MODIFICATION_EXTERNE' && row.evenementId) {
        const evenement = await tx.evenementJudiciaire.update({
          where: { id: row.evenementId },
          data: { date: externe.date ? toDate(externe.date) : null, libelle: externe.libelle.slice(0, 300), details: { ...externe.details, ...(externe.heure ? { heure: externe.heure } : {}) }, empreinteExterne: row.empreinte, version: { increment: 1 } },
        });
        if (evenement.type === 'DECISION') echeances = await this.delais.recalculerDecision(tx, actor.cabinetId, evenement.id, actor.utilisateurId);
        if (evenement.type === 'NOTIFICATION' && evenement.lieAId) echeances = await this.delais.recalculerDecision(tx, actor.cabinetId, evenement.lieAId, actor.utilisateurId);
      }
      if (externe.type === 'AUDIENCE' && externe.date) {
        const heureExterne = externe.heure && heure.safeParse(externe.heure).success ? externe.heure : null;
        // Audience du cabinet visée : celle repérée à la détection, sinon celle qui porte encore l'ancienne date observée
        // (l'écart a pu être détecté avant qu'un autre écart ne déplace l'audience).
        const programmable = { cabinetId: actor.cabinetId, procedureId: row.procedureId, statut: { in: ['PROGRAMMEE' as const, 'A_DATER' as const] } };
        const ancienneDate = (row.valeurInterne as { date?: string } | null)?.date;
        const cible = (row.audienceId ? await tx.audience.findFirst({ where: { ...programmable, id: row.audienceId } }) : null)
          ?? (ancienneDate ? await tx.audience.findFirst({ where: { ...programmable, date: toDate(ancienneDate) } }) : null);
        if (cible) {
          await tx.audience.update({ where: { id: cible.id }, data: { date: toDate(externe.date), heure: heureExterne ?? cible.heure, statut: 'PROGRAMMEE', version: { increment: 1 } } });
          await this.notifications.annulerRappelsAudience(tx, cible.id, 'Date corrigée depuis la source externe', actor.utilisateurId);
          audienceId = cible.id;
        } else {
          const procedure = await tx.procedure.findUniqueOrThrow({ where: { id: row.procedureId } });
          const responsable = await this.delais.responsable(tx, actor.cabinetId, row.dossierId);
          audienceId = (await tx.audience.create({
            data: { cabinetId: actor.cabinetId, dossierId: row.dossierId, procedureId: row.procedureId, date: toDate(externe.date), heure: heureExterne, tribunal: procedure.juridiction, responsableId: responsable, objet: externe.libelle.slice(0, 300), statut: 'PROGRAMMEE', creeParId: actor.utilisateurId },
          })).id;
        }
        await this.notifications.planifierRappelsAudience(tx, actor.cabinetId, audienceId, actor.utilisateurId);
      }
      await this.audit.log(actor, { action: 'divergence.accepter', objetType: 'Divergence', objetId: id, details: { nature: row.nature, audienceId, commentaire: body.commentaire ?? null } }, tx);
      return { audienceId, echeances };
    });
    return { divergence: divergenceDto(await this.prisma.divergence.findUniqueOrThrow({ where: { id } })), audienceId: result.audienceId, echeances: result.echeances.map(item => echeanceDto(item)) };
  }

  @Post('divergences/:id/rejet')
  @HttpCode(200)
  async rejeter(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(traitement)) body: z.infer<typeof traitement>) {
    const row = await this.divergence(actor, id);
    const marque = await this.prisma.divergence.updateMany({ where: { id, statut: 'A_TRAITER' }, data: { statut: 'REJETEE', traiteParId: actor.utilisateurId, traiteLe: new Date() } });
    if (!marque.count) throw conflict('DEJA_TRAITEE', 'Cet écart a déjà été traité.');
    await this.audit.log(actor, { action: 'divergence.rejeter', objetType: 'Divergence', objetId: id, details: { nature: row.nature, commentaire: body.commentaire ?? null } });
    return divergenceDto(await this.prisma.divergence.findUniqueOrThrow({ where: { id } }));
  }

  /** Rattache une notification importée à la décision qu'elle notifie : les délais de recours sont alors calculés. */
  @Post('evenements/:id/rattachement')
  @HttpCode(200)
  async rattacher(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string, @Body(new Zod(rattachement)) body: z.infer<typeof rattachement>) {
    const row = await this.prisma.evenementJudiciaire.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Fait de procédure');
    await this.access.dossier(actor, 'judiciaire.ecrire', row.dossierId);
    if (row.type !== 'NOTIFICATION' || row.annuleLe) throw invalid('Seule une notification non annulée se rattache à une décision.');
    const decision = await this.prisma.evenementJudiciaire.findFirst({ where: { id: body.lieAId, cabinetId: actor.cabinetId, dossierId: row.dossierId, type: 'DECISION', annuleLe: null } });
    if (!decision) throw invalid('Décision inconnue dans ce dossier.');
    const result = await this.prisma.$transaction(async tx => {
      const updated = await tx.evenementJudiciaire.update({ where: { id }, data: { lieAId: decision.id, version: { increment: 1 } } });
      const echeances = await this.delais.recalculerDecision(tx, actor.cabinetId, decision.id, actor.utilisateurId);
      await this.audit.log(actor, { action: 'evenement.rattacher', objetType: 'EvenementJudiciaire', objetId: id, details: { decisionId: decision.id } }, tx);
      return { updated, echeances };
    });
    return { evenement: evenementDto(result.updated), echeances: result.echeances.map(item => echeanceDto(item)) };
  }

  private async procedure(actor: Actor, id: string, action: 'judiciaire.lire' | 'suivi.gerer') {
    const row = await this.prisma.procedure.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Procédure');
    await this.access.dossier(actor, action, row.dossierId);
    return row;
  }

  private async divergence(actor: Actor, id: string) {
    const row = await this.prisma.divergence.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!row) throw notFound('Écart');
    await this.access.dossier(actor, 'divergence.traiter', row.dossierId);
    if (row.statut !== 'A_TRAITER') throw new ApiError(409, 'DEJA_TRAITEE', 'Cet écart a déjà été traité.');
    return row;
  }
}

