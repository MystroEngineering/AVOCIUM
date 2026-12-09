import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, Tx } from '../common/prisma.service';
import { fromDate, toDate } from '../common/validation';
import { NotificationsService } from '../notifications/notifications.service';
import { calculer, Calcul, choisirRegle, Declencheur, declencheursPrevus, RegleCalcul, voiesDeRecours } from './moteur';

type EcheanceRow = Prisma.EcheanceGetPayload<{}>;
type Evenement = Prisma.EvenementJudiciaireGetPayload<{}>;

/** Motifs d'un délai « à vérifier » : l'interface les affiche, la personne attribuée les lève. */
export type Motif = 'REGLE_MANQUANTE' | 'REGLE_NON_EN_VIGUEUR' | 'DATE_NOTIFICATION_MANQUANTE' | 'DATE_DECISION_MANQUANTE' | 'FAIT_DECLENCHEUR_MANQUANT' | 'CALCUL_IMPOSSIBLE';

const FINALS = ['FAITE', 'ANNULEE'] as const;

export const echeanceDto = (row: EcheanceRow, aujourdhui = new Date().toISOString().slice(0, 10)) => ({
  id: row.id, dossierId: row.dossierId, procedureId: row.procedureId, decisionId: row.decisionId, declencheurId: row.declencheurId,
  typeRecours: row.typeRecours, libelle: row.libelle, date: fromDate(row.date), dateDepart: fromDate(row.dateDepart), statut: row.statut, motif: row.motif,
  calcul: row.calcul, attribueAId: row.attribueAId, valideParId: row.valideParId, valideLe: row.valideLe, version: row.version,
  depassee: Boolean(row.date && fromDate(row.date)! < aujourdhui && !FINALS.includes(row.statut as (typeof FINALS)[number])),
});

/**
 * Délais de recours (JUD-02) : calculés à partir des décisions et de leurs notifications, avec les seules règles
 * d'un jeu VALIDE. Sans règle ou sans date du fait déclencheur, le délai est « à vérifier », attribué au responsable
 * du dossier et rappelé. Un délai calculé n'est sûr qu'après validation par un avocat ; toute donnée modifiée
 * après validation fait repasser le délai en calcul à revalider.
 */
@Injectable()
export class DelaisService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  /** Règles des jeux validés du cabinet, au format du moteur. */
  async regles(client: Tx | PrismaService, cabinetId: string): Promise<RegleCalcul[]> {
    const rows = await client.regleDelai.findMany({ where: { cabinetId, jeu: { statut: 'VALIDE' } }, include: { jeu: { include: { joursNonOuvres: true } } } });
    return rows.map(row => ({
      id: row.id, code: row.code, libelle: row.libelle, typeRecours: row.typeRecours, niveau: row.niveau, nature: row.nature,
      declencheur: row.declencheur as Declencheur, duree: row.duree, unite: row.unite, comptage: row.comptage, joursSemaineExclus: row.joursSemaineExclus,
      premierJourExclu: row.premierJourExclu, dernierJourExclu: row.dernierJourExclu, reportSiNonOuvre: row.reportSiNonOuvre,
      effetDu: fromDate(row.effetDu)!, effetAu: fromDate(row.effetAu), source: row.source,
      jeu: { id: row.jeu.id, code: row.jeu.code, version: row.jeu.version, fictif: row.jeu.fictif, valideParNom: row.jeu.valideParNom, valideReference: row.jeu.valideReference },
      joursNonOuvres: Object.fromEntries(row.jeu.joursNonOuvres.map(day => [fromDate(day.date)!, day.libelle])),
    }));
  }

  /** Recalcule les délais ouverts par une décision (création, notification, correction de date, annulation). */
  async recalculerDecision(tx: Tx, cabinetId: string, decisionId: string, acteurId?: string) {
    const decision = await tx.evenementJudiciaire.findFirst({ where: { id: decisionId, cabinetId, type: 'DECISION' }, include: { procedure: true } });
    if (!decision) return [];
    const existantes = await tx.echeance.findMany({ where: { cabinetId, decisionId, statut: { notIn: [...FINALS] } } });
    if (decision.annuleLe) {
      await this.annuler(tx, existantes.map(row => row.id), 'Décision annulée');
      return [];
    }
    const notification = await tx.evenementJudiciaire.findFirst({ where: { cabinetId, lieAId: decisionId, type: 'NOTIFICATION', annuleLe: null, date: { not: null } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
    const regles = await this.regles(tx, cabinetId);
    const ctx = { niveau: decision.procedure.niveau, nature: decision.procedure.nature };
    const voies = voiesDeRecours(regles, ctx);
    const resultats: EcheanceRow[] = [];

    const manquante = existantes.find(row => row.typeRecours === null);
    if (!voies.length) {
      resultats.push(await this.ecrire(tx, decision, manquante, null, { motif: 'REGLE_MANQUANTE' }, acteurId));
      return resultats;
    }
    if (manquante) await this.annuler(tx, [manquante.id], 'Règles disponibles');

    for (const typeRecours of voies) {
      let motif: Motif | null = null;
      let trouve: { calcul: Calcul; fait: Evenement } | null = null;
      // La notification prime : c'est le point de départ le plus courant ; l'ordre des autres faits suit le référentiel.
      const prevus = declencheursPrevus(regles, { typeRecours, ...ctx }).sort((a, b) => Number(b === 'NOTIFICATION') - Number(a === 'NOTIFICATION'));
      for (const declencheur of prevus) {
        const fait = declencheur === 'DECISION' ? decision : declencheur === 'NOTIFICATION' ? notification : null;
        if (!fait?.date) {
          motif ??= declencheur === 'NOTIFICATION' ? 'DATE_NOTIFICATION_MANQUANTE' : declencheur === 'DECISION' ? 'DATE_DECISION_MANQUANTE' : 'FAIT_DECLENCHEUR_MANQUANT';
          continue;
        }
        const regle = choisirRegle(regles, { typeRecours, declencheur, dateFait: fromDate(fait.date)!, ...ctx });
        if (!regle) {
          motif = 'REGLE_NON_EN_VIGUEUR';
          continue;
        }
        try {
          trouve = { calcul: calculer(regle, fromDate(fait.date)!), fait };
          motif = null;
          break;
        } catch {
          motif = 'CALCUL_IMPOSSIBLE';
        }
      }
      const existante = existantes.find(row => row.typeRecours === typeRecours);
      resultats.push(await this.ecrire(tx, decision, existante, typeRecours, trouve ? { calcul: trouve.calcul, fait: trouve.fait } : { motif: motif ?? 'REGLE_MANQUANTE' }, acteurId));
    }
    // Une voie de recours qui n'est plus prévue (jeu retiré) n'est pas supprimée en silence : elle repasse à vérifier.
    for (const orpheline of existantes.filter(row => row.typeRecours && !voies.includes(row.typeRecours))) {
      resultats.push(await this.ecrire(tx, decision, orpheline, orpheline.typeRecours, { motif: 'REGLE_MANQUANTE' }, acteurId));
    }
    return resultats;
  }

  private async ecrire(tx: Tx, decision: Evenement & { procedure: { id: string } }, existante: EcheanceRow | undefined, typeRecours: string | null, resultat: { calcul: Calcul; fait: Evenement } | { motif: Motif }, acteurId?: string) {
    const calcule = 'calcul' in resultat;
    const data = calcule
      ? { statut: 'CALCULEE' as const, date: toDate(resultat.calcul.echeance), dateDepart: toDate(resultat.calcul.dateDepart), regleId: resultat.calcul.regle.id ?? null, calcul: resultat.calcul as unknown as Prisma.InputJsonValue, motif: null, declencheurId: resultat.fait.id }
      : { statut: 'A_VERIFIER' as const, date: null, dateDepart: null, regleId: null, calcul: Prisma.DbNull, motif: resultat.motif, declencheurId: null };
    const libelle = typeRecours ? `Délai de recours : ${typeRecours}` : 'Délai de recours à déterminer';

    if (existante) {
      const inchange = calcule
        ? existante.statut !== 'A_VERIFIER' && fromDate(existante.date) === resultat.calcul.echeance && existante.regleId === (resultat.calcul.regle.id ?? null) && existante.declencheurId === resultat.fait.id
        : existante.statut === 'A_VERIFIER' && existante.motif === resultat.motif;
      if (inchange) return existante;
      const maj = await tx.echeance.update({
        where: { id: existante.id },
        data: { ...data, libelle, valideParId: null, valideLe: null, version: { increment: 1 } },
      });
      await this.alerter(tx, maj, acteurId, existante.statut === 'VALIDEE' ? 'revalidation' : undefined);
      return maj;
    }
    const attribueAId = await this.responsable(tx, decision.cabinetId, decision.dossierId);
    const cree = await tx.echeance.create({
      data: { cabinetId: decision.cabinetId, dossierId: decision.dossierId, procedureId: decision.procedureId, decisionId: decision.id, typeRecours, libelle, attribueAId, source: 'MOTEUR', ...data },
    });
    await this.alerter(tx, cree, acteurId);
    return cree;
  }

  /** Rappel à la personne attribuée : délai à vérifier (donnée manquante) ou délai calculé à valider. */
  private async alerter(tx: Tx, row: EcheanceRow, acteurId?: string, contexte?: string) {
    if (!row.attribueAId) return;
    const modele = row.statut === 'A_VERIFIER' ? 'echeance_a_verifier' : 'echeance_a_valider';
    await this.notifications.notifier(tx, {
      cabinetId: row.cabinetId, evenementCle: `echeance:${row.id}:v${row.version}`, modele, dossierId: row.dossierId,
      destinataires: [{ type: 'MEMBRE', id: row.attribueAId }],
      payload: { echeanceId: row.id, dossierId: row.dossierId, typeRecours: row.typeRecours, motif: row.motif, echeance: fromDate(row.date), contexte: contexte ?? null },
      acteurId,
    });
  }

  private async annuler(tx: Tx, ids: string[], raison: string) {
    if (!ids.length) return;
    await tx.echeance.updateMany({ where: { id: { in: ids } }, data: { statut: 'ANNULEE', motif: raison, version: { increment: 1 } } });
    for (const id of ids) await this.notifications.annulerEvenementPrefixe(tx, `echeance:${id}:`, raison);
  }

  /** Responsable du dossier (avocat affecté), sinon un associé actif : un délai à vérifier n'est jamais sans titulaire. */
  async responsable(tx: Tx | PrismaService, cabinetId: string, dossierId: string) {
    const affectation = await tx.affectation.findFirst({ where: { cabinetId, dossierId, fin: null, fonction: 'RESPONSABLE', appartenance: { actif: true } }, orderBy: { debut: 'asc' } });
    if (affectation) return affectation.appartenanceId;
    const associe = await tx.appartenance.findFirst({ where: { cabinetId, actif: true, role: 'ASSOCIE' }, orderBy: { createdAt: 'asc' } });
    return associe?.id ?? null;
  }

  /** Le recours a été exercé : le délai correspondant est marqué fait et ses rappels annulés. */
  async recoursExerce(tx: Tx, cabinetId: string, decisionId: string, typeRecours: string) {
    const rows = await tx.echeance.findMany({ where: { cabinetId, decisionId, typeRecours, statut: { notIn: [...FINALS] } }, select: { id: true } });
    if (!rows.length) return;
    await tx.echeance.updateMany({ where: { id: { in: rows.map(row => row.id) } }, data: { statut: 'FAITE', version: { increment: 1 } } });
    for (const row of rows) await this.notifications.annulerEvenementPrefixe(tx, `echeance:${row.id}:`, 'Recours exercé');
  }
}
