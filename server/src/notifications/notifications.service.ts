import { Injectable } from '@nestjs/common';
import { Canal, NotificationStatut, Prisma } from '@prisma/client';
import { config } from '../config';
import { ApiError, conflict, notFound } from '../common/errors';
import { logger } from '../common/logger';
import { PrismaService, Tx } from '../common/prisma.service';
import { fromDate } from '../common/validation';
import { ErreurEnvoi, Fournisseurs, verifierSignature } from './fournisseurs';
import { formaterDate, heureLocaleVersUtc } from './fuseau';
import { rendre } from './rendu';

export type Destinataire = { type: 'MEMBRE' | 'PARTIE'; id: string };
export type ModeEnvoi = 'AUTOMATIQUE' | 'MANUEL';

export interface ConfigNotifications {
  canaux: Record<Canal, boolean>;
  /** Mode d'envoi par modèle (rappel_audience, echeance_a_verifier…) ; AUTOMATIQUE par défaut. */
  envoi: Record<string, ModeEnvoi>;
  rappel: { joursAvant: number; heure: string };
}

export const CONFIG_DEFAUT: ConfigNotifications = {
  canaux: { INTERNE: true, EMAIL: false, WHATSAPP: false },
  envoi: {},
  rappel: { joursAvant: 1, heure: '09:00' },
};

export const configurationDe = (valeur: unknown): ConfigNotifications => {
  const brut = (valeur ?? {}) as Partial<ConfigNotifications>;
  return {
    canaux: { ...CONFIG_DEFAUT.canaux, ...(brut.canaux ?? {}), INTERNE: true },
    envoi: { ...(brut.envoi ?? {}) },
    rappel: { ...CONFIG_DEFAUT.rappel, ...(brut.rappel ?? {}) },
  };
};

const MAX_TENTATIVES = 3;
const BAIL_MS = 5 * 60_000;
const RANG: Partial<Record<NotificationStatut, number>> = { ENVOYEE: 1, DELIVREE: 2, LUE: 3 };

type Row = Prisma.NotificationGetPayload<{}>;

/**
 * File transactionnelle des notifications (COM-01).
 * - écrite dans la transaction de l'événement métier (rien n'est perdu si l'écriture échoue, rien n'est envoyé si elle est annulée) ;
 * - dédupliquée par événement, destinataire et canal (contrainte unique) ;
 * - envoi par le worker : réservation courte (bail), fournisseur idempotent (clé = id de notification), reprises progressives ;
 * - échec définitif visible et relançable ; historique des statuts en insertion seule.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService, private readonly fournisseurs: Fournisseurs) {}

  async configuration(client: Tx | PrismaService, cabinetId: string) {
    const cabinet = await client.cabinet.findUniqueOrThrow({ where: { id: cabinetId }, select: { configNotifications: true } });
    return configurationDe(cabinet.configNotifications);
  }

  /** Met en file un message par destinataire et par canal autorisé ; renvoie le nombre de messages créés (doublons ignorés). */
  async notifier(tx: Tx, args: { cabinetId: string; evenementCle: string; modele: string; dossierId?: string | null; destinataires: Destinataire[]; payload: Record<string, unknown>; planifieeLe?: Date; acteurId?: string }) {
    if (!args.destinataires.length) return 0;
    const cfg = await this.configuration(tx, args.cabinetId);
    const mode = cfg.envoi[args.modele] ?? 'AUTOMATIQUE';
    const preferences = await tx.preferenceContact.findMany({
      where: { cabinetId: args.cabinetId, OR: [{ partieId: { in: args.destinataires.filter(d => d.type === 'PARTIE').map(d => d.id) } }, { appartenanceId: { in: args.destinataires.filter(d => d.type === 'MEMBRE').map(d => d.id) } }] },
    });
    const rows: Prisma.NotificationCreateManyInput[] = [];
    for (const destinataire of new Map(args.destinataires.map(d => [`${d.type}:${d.id}`, d])).values()) {
      const pref = preferences.find(p => (destinataire.type === 'PARTIE' ? p.partieId : p.appartenanceId) === destinataire.id);
      // Une partie n'est contactée que sur les canaux qu'elle a acceptés ; un membre reçoit toujours le message interne.
      const externes = (pref?.canaux ?? []).filter(canal => canal !== 'INTERNE' && cfg.canaux[canal]);
      const canaux: Canal[] = destinataire.type === 'MEMBRE' ? ['INTERNE', ...externes] : externes;
      for (const canal of canaux) {
        rows.push({
          cabinetId: args.cabinetId, canal, destinataire: destinataire.id, destinataireType: destinataire.type, dossierId: args.dossierId ?? null,
          evenementCle: args.evenementCle, modele: args.modele, payload: args.payload as Prisma.InputJsonValue, planifieeLe: args.planifieeLe ?? new Date(),
          statut: canal !== 'INTERNE' && mode === 'MANUEL' ? 'A_VALIDER' : 'EN_ATTENTE',
        });
      }
    }
    if (!rows.length) return 0;
    const crees = await tx.notification.createManyAndReturn({ data: rows, skipDuplicates: true, select: { id: true, statut: true } });
    if (crees.length) await tx.notificationJournal.createMany({ data: crees.map(row => ({ notificationId: row.id, statut: row.statut, origine: 'PLANIFICATION', acteurId: args.acteurId ?? null })) });
    return crees.length;
  }

  /** Annule les messages pas encore partis d'un événement (ex. : renvoi d'audience). */
  async annulerEvenement(tx: Tx, cabinetId: string, evenementCle: string, detail: string, acteurId?: string) {
    return this.annulerOu(tx, { cabinetId, evenementCle }, detail, acteurId);
  }

  /** Annule les rappels en attente d'une audience (toutes dates). */
  async annulerRappelsAudience(tx: Tx, audienceId: string, detail: string, acteurId?: string) {
    return this.annulerEvenementPrefixe(tx, `rappel:audience:${audienceId}:`, detail, acteurId);
  }

  /** Annule les messages en attente dont la clé commence par un préfixe portant un identifiant unique (ex. « echeance:<id>: »). */
  async annulerEvenementPrefixe(tx: Tx, prefixe: string, detail: string, acteurId?: string) {
    return this.annulerOu(tx, { evenementCle: { startsWith: prefixe } }, detail, acteurId);
  }

  private async annulerOu(tx: Tx, where: Prisma.NotificationWhereInput, detail: string, acteurId?: string) {
    const rows = await tx.notification.findMany({ where: { ...where, statut: { in: ['EN_ATTENTE', 'A_VALIDER'] } }, select: { id: true } });
    if (!rows.length) return 0;
    await tx.notification.updateMany({ where: { id: { in: rows.map(row => row.id) }, statut: { in: ['EN_ATTENTE', 'A_VALIDER'] } }, data: { statut: 'ANNULEE', annuleeLe: new Date() } });
    await tx.notificationJournal.createMany({ data: rows.map(row => ({ notificationId: row.id, statut: 'ANNULEE' as const, origine: acteurId ? 'UTILISATEUR' : 'SYSTEME', detail, acteurId: acteurId ?? null })) });
    return rows.length;
  }

  /**
   * Rappels d'une audience programmée : responsable (interne + canaux acceptés) et clients à qui l'audience est publiée.
   * Envoyés la veille (configurable) à l'heure du cabinet, en heure de Casablanca.
   */
  async planifierRappelsAudience(tx: Tx, cabinetId: string, audienceId: string, acteurId?: string) {
    const audience = await tx.audience.findFirst({ where: { id: audienceId, cabinetId } });
    if (!audience?.date || audience.statut !== 'PROGRAMMEE') return 0;
    const date = fromDate(audience.date)!;
    const cfg = await this.configuration(tx, cabinetId);
    const jour = new Date(audience.date.getTime() - cfg.rappel.joursAvant * 86_400_000).toISOString().slice(0, 10);
    const quand = heureLocaleVersUtc(jour, cfg.rappel.heure);
    if (heureLocaleVersUtc(date, '23:59') < new Date()) return 0;
    const responsables = audience.responsableId
      ? [audience.responsableId]
      : (await tx.affectation.findMany({ where: { dossierId: audience.dossierId, fin: null, fonction: 'RESPONSABLE' }, select: { appartenanceId: true } })).map(row => row.appartenanceId);
    const clients = (await tx.publication.findMany({ where: { audienceId, retireLe: null }, select: { partieId: true } })).map(row => row.partieId);
    return this.notifier(tx, {
      // La date fait partie de la clé : une audience déplacée reçoit de nouveaux rappels, les anciens restant annulés.
      cabinetId, evenementCle: `rappel:audience:${audienceId}:${date}`, modele: 'rappel_audience', dossierId: audience.dossierId,
      destinataires: [...responsables.map(id => ({ type: 'MEMBRE' as const, id })), ...clients.map(id => ({ type: 'PARTIE' as const, id }))],
      payload: { audienceId, dossierId: audience.dossierId, date, heure: audience.heure, tribunal: audience.tribunal, salle: audience.salle },
      planifieeLe: quand < new Date() ? new Date() : quand, acteurId,
    });
  }

  /** Passage du worker : réserve un lot de messages dus puis les envoie un à un. */
  async traiterFile(limite = 50) {
    const ids = await this.prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Notification" WHERE statut = 'EN_ATTENTE' AND "planifieeLe" <= now()
        ORDER BY "planifieeLe" LIMIT ${limite} FOR UPDATE SKIP LOCKED`;
      if (rows.length) {
        // Bail : si le worker s'arrête pendant l'envoi, le message redevient dû après 5 minutes (le fournisseur déduplique).
        await tx.notification.updateMany({ where: { id: { in: rows.map(row => row.id) } }, data: { planifieeLe: new Date(Date.now() + BAIL_MS), tentatives: { increment: 1 } } });
      }
      return rows.map(row => row.id);
    });
    const bilan = { traitees: 0, envoyees: 0, reportees: 0, echecs: 0 };
    for (const id of ids) {
      const resultat = await this.envoyer(id);
      bilan.traitees++;
      if (resultat === 'ENVOYEE') bilan.envoyees++;
      else if (resultat === 'EN_ATTENTE') bilan.reportees++;
      else if (resultat === 'ECHEC') bilan.echecs++;
    }
    return bilan;
  }

  private async envoyer(id: string): Promise<NotificationStatut | null> {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row || row.statut !== 'EN_ATTENTE') return null;
    try {
      if (row.canal === 'INTERNE') return await this.transition(row, 'ENVOYEE', { envoyeeLe: new Date() }, 'WORKER');
      const canal = row.canal;
      const cfg = await this.configuration(this.prisma, row.cabinetId);
      if (!cfg.canaux[canal]) throw new ErreurEnvoi(`Canal ${canal} fermé par la configuration du cabinet.`, true);
      const fournisseur = this.fournisseurs.pour(canal);
      if (!fournisseur) throw new ErreurEnvoi('Prestataire non configuré.', true);
      const contact = await this.contact(row, canal);
      if (!contact.adresse) throw new ErreurEnvoi(canal === 'EMAIL' ? 'Adresse électronique manquante.' : 'Numéro de téléphone manquant.', true);
      const modele = await this.prisma.modeleMessage.findFirst({ where: { cabinetId: row.cabinetId, code: row.modele ?? '', canal, langue: contact.langue, statut: 'VALIDE' }, orderBy: { version: 'desc' } });
      if (!modele) throw new ErreurEnvoi(`Aucun modèle validé « ${row.modele} » (${canal}, ${contact.langue}).`, true);
      const valeurs = await this.valeurs(row, contact);
      const relances = await this.prisma.notificationJournal.count({ where: { notificationId: row.id, origine: 'UTILISATEUR', detail: 'Relance manuelle' } });
      const envoi = await fournisseur.envoyer({ notificationId: row.id, cle: `${row.id}.${relances}`, canal, adresse: contact.adresse, sujet: modele.sujet ? rendre(modele.sujet, valeurs) : null, corps: rendre(modele.corps, valeurs) });
      return await this.transition(row, 'ENVOYEE', { envoyeeLe: new Date(), fournisseurId: envoi.fournisseurId, modeleVersion: modele.version, derniereErreur: null }, 'WORKER', `${fournisseur.nom} : ${envoi.fournisseurId}`);
    } catch (error) {
      const definitive = error instanceof ErreurEnvoi ? error.definitive : false;
      const message = error instanceof ErreurEnvoi ? error.message : 'Erreur inattendue pendant l’envoi.';
      if (!(error instanceof ErreurEnvoi)) logger.warn('notification_erreur', { notificationId: row.id, type: (error as Error).constructor.name });
      if (!definitive && row.tentatives < MAX_TENTATIVES) {
        const delai = 2 ** row.tentatives * 60_000;
        return this.transition(row, 'EN_ATTENTE', { planifieeLe: new Date(Date.now() + delai), derniereErreur: message }, 'WORKER', `Échec temporaire (tentative ${row.tentatives}/${MAX_TENTATIVES}) : ${message}`);
      }
      return this.transition(row, 'ECHEC', { derniereErreur: message }, 'WORKER', message);
    }
  }

  /** Changement de statut conditionnel (le message n'a pas été annulé entre-temps) et trace dans l'historique. */
  private async transition(row: Row, statut: NotificationStatut, data: Prisma.NotificationUpdateManyMutationInput, origine: string, detail?: string, acteurId?: string, depuis: NotificationStatut[] = ['EN_ATTENTE']) {
    return this.prisma.$transaction(async tx => {
      const maj = await tx.notification.updateMany({ where: { id: row.id, statut: { in: depuis } }, data: { ...data, statut } });
      if (!maj.count) return null;
      await tx.notificationJournal.create({ data: { notificationId: row.id, statut, origine, detail, acteurId } });
      return statut;
    });
  }

  private async contact(row: Row, canal: Exclude<Canal, 'INTERNE'>) {
    const pref = await this.prisma.preferenceContact.findFirst({ where: row.destinataireType === 'PARTIE' ? { cabinetId: row.cabinetId, partieId: row.destinataire } : { cabinetId: row.cabinetId, appartenanceId: row.destinataire } });
    const langue = pref?.langue ?? 'ar';
    if (row.destinataireType === 'PARTIE') {
      const partie = await this.prisma.partie.findFirst({ where: { id: row.destinataire, cabinetId: row.cabinetId } });
      return { langue, nom: partie?.nom ?? '', adresse: canal === 'EMAIL' ? partie?.email : partie?.telephone };
    }
    const membre = await this.prisma.appartenance.findFirst({ where: { id: row.destinataire, cabinetId: row.cabinetId }, include: { utilisateur: true } });
    return { langue, nom: membre?.utilisateur.nom ?? '', adresse: canal === 'EMAIL' ? membre?.utilisateur.email : null };
  }

  private async valeurs(row: Row, contact: { langue: string; nom: string }) {
    const payload = (row.payload ?? {}) as Record<string, string | null>;
    const [cabinet, dossier] = await Promise.all([
      this.prisma.cabinet.findUnique({ where: { id: row.cabinetId }, select: { nom: true } }),
      row.dossierId ? this.prisma.dossier.findFirst({ where: { id: row.dossierId, cabinetId: row.cabinetId }, select: { reference: true, objet: true } }) : null,
    ]);
    return {
      'cabinet.nom': cabinet?.nom, 'destinataire.nom': contact.nom, 'dossier.reference': dossier?.reference, 'dossier.objet': dossier?.objet,
      'audience.date': formaterDate(payload.date, contact.langue), 'audience.heure': payload.heure, 'audience.tribunal': payload.tribunal, 'audience.salle': payload.salle,
      'echeance.type': payload.typeRecours, 'echeance.date': formaterDate(payload.echeance, contact.langue),
      'suivi.nouveautes': payload.nouveautes, 'suivi.ecarts': payload.ecarts,
    };
  }

  /** Envoi manuel : une personne du cabinet libère un message en attente de validation. */
  async declencher(id: string, cabinetId: string, acteurId: string) {
    const row = await this.charger(id, cabinetId);
    if (row.statut !== 'A_VALIDER') throw conflict('STATUT_INCOMPATIBLE', 'Ce message n’attend pas de validation.');
    await this.transition(row, 'EN_ATTENTE', { planifieeLe: row.planifieeLe > new Date() ? row.planifieeLe : new Date() }, 'UTILISATEUR', 'Envoi validé', acteurId, ['A_VALIDER']);
    return this.charger(id, cabinetId);
  }

  /** Relance d'un échec : le message repart avec un nouveau compteur de tentatives. */
  async relancer(id: string, cabinetId: string, acteurId: string) {
    const row = await this.charger(id, cabinetId);
    if (row.statut !== 'ECHEC') throw conflict('STATUT_INCOMPATIBLE', 'Seul un message en échec peut être relancé.');
    await this.transition(row, 'EN_ATTENTE', { planifieeLe: new Date(), tentatives: 0 }, 'UTILISATEUR', 'Relance manuelle', acteurId, ['ECHEC']);
    return this.charger(id, cabinetId);
  }

  async annuler(id: string, cabinetId: string, acteurId: string) {
    const row = await this.charger(id, cabinetId);
    if (!['EN_ATTENTE', 'A_VALIDER', 'ECHEC'].includes(row.statut)) throw conflict('STATUT_INCOMPATIBLE', 'Ce message est déjà parti ou annulé.');
    await this.transition(row, 'ANNULEE', { annuleeLe: new Date() }, 'UTILISATEUR', 'Annulation manuelle', acteurId, ['EN_ATTENTE', 'A_VALIDER', 'ECHEC']);
    return this.charger(id, cabinetId);
  }

  private async charger(id: string, cabinetId: string) {
    const row = await this.prisma.notification.findFirst({ where: { id, cabinetId } });
    if (!row) throw notFound('Notification');
    return row;
  }

  /**
   * Rappel (callback) d'un fournisseur : signature HMAC vérifiée, horodatage récent, identifiant d'événement unique.
   * Un rejeu renvoie 200 sans rien réécrire ; un statut plus ancien n'écrase pas un statut plus avancé.
   */
  async rappelFournisseur(fournisseur: string, corps: Buffer | undefined, signature: string | undefined) {
    const secret = config().NOTIF_RAPPEL_SECRET;
    if (!secret) throw new ApiError(503, 'RAPPELS_DESACTIVES', 'Rappels fournisseur non configurés.');
    if (!corps || !verifierSignature(corps, signature, secret)) throw new ApiError(401, 'SIGNATURE_INVALIDE', 'Signature absente, invalide ou expirée.');
    let message: { evenementId?: unknown; fournisseurId?: unknown; statut?: unknown; erreur?: unknown };
    try {
      message = JSON.parse(corps.toString('utf8'));
    } catch {
      throw new ApiError(400, 'ENTREE_INVALIDE', 'Corps JSON invalide.');
    }
    const statuts = ['DELIVREE', 'LUE', 'ECHEC'] as const;
    if (typeof message.evenementId !== 'string' || !message.evenementId || message.evenementId.length > 200 || typeof message.fournisseurId !== 'string' || !statuts.includes(message.statut as (typeof statuts)[number])) {
      throw new ApiError(400, 'ENTREE_INVALIDE', 'Champs evenementId, fournisseurId et statut requis.');
    }
    const statut = message.statut as (typeof statuts)[number];
    const erreur = typeof message.erreur === 'string' ? message.erreur.slice(0, 300) : null;
    try {
      return await this.prisma.$transaction(async tx => {
        const notification = await tx.notification.findFirst({ where: { fournisseurId: message.fournisseurId as string } });
        await tx.rappelFournisseur.create({ data: { fournisseur, evenementId: message.evenementId as string, notificationId: notification?.id, statut } });
        if (!notification) return { traite: false, motif: 'notification inconnue' };
        const avance = statut === 'ECHEC' ? ['ENVOYEE', 'DELIVREE'].includes(notification.statut) : (RANG[statut] ?? 0) > (RANG[notification.statut] ?? 0) && notification.statut !== 'ECHEC';
        if (avance) {
          await tx.notification.update({ where: { id: notification.id }, data: { statut, ...(statut === 'ECHEC' ? { derniereErreur: erreur ?? 'Échec signalé par le fournisseur.' } : {}) } });
        }
        await tx.notificationJournal.create({ data: { notificationId: notification.id, statut: avance ? statut : notification.statut, origine: 'FOURNISSEUR', detail: avance ? `Rappel ${statut}${erreur ? ' : ' + erreur : ''}` : `Rappel ${statut} ignoré (statut plus avancé)` } });
        return { traite: avance, notificationId: notification.id };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { traite: false, rejoue: true };
      throw error;
    }
  }
}
