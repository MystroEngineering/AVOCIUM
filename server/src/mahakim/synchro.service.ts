import { Injectable } from '@nestjs/common';
import { OrigineSynchro, Prisma, TypeEvenement } from '@prisma/client';
import { config } from '../config';
import { sha256 } from '../common/crypto';
import { logger } from '../common/logger';
import { PrismaService, Tx } from '../common/prisma.service';
import { fromDate, toDate } from '../common/validation';
import { DelaisService } from '../delais/delais.service';
import { dateLocale, prochainCreneau } from '../notifications/fuseau';
import { NotificationsService } from '../notifications/notifications.service';
import { ElementExterne, SourceIndisponible, SourcesJudiciaires } from './source';

type Suivi = Prisma.SuiviJudiciaireGetPayload<{}>;
type SuiviDossier = Suivi & { procedure: { dossierId: string } };

/** Prochaine vérification automatique : créneau suivant de la journée (heure de Casablanca). */
export const prochaineVerification = (apres = new Date()) => prochainCreneau(apres, config().MAHAKIM_CRENEAUX);

/** Reprises progressives : 1 min, 2, 4, 8… plafonnées à 6 h. */
export const delaiReprise = (echecs: number) => Math.min(60_000 * 2 ** Math.max(0, echecs - 1), 6 * 3_600_000);

/** Empreinte stable d'un élément externe : toute différence de contenu change l'empreinte. */
export function empreinte(element: ElementExterne) {
  const details = Object.fromEntries(Object.entries(element.details ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  return sha256(JSON.stringify([element.type, element.date, element.heure ?? null, element.libelle.trim(), details]));
}

const TYPES: Record<ElementExterne['type'], TypeEvenement> = { AUDIENCE: 'AUDIENCE', DECISION: 'DECISION', NOTIFICATION: 'NOTIFICATION', EXPERTISE: 'EXPERTISE', AUTRE: 'AUTRE' };

export const valeurExterne = (element: ElementExterne) => ({ type: element.type, date: element.date, heure: element.heure ?? null, libelle: element.libelle, details: element.details ?? {} });

/**
 * Synchronisation avec la source externe (JUD-03).
 * - appel borné par un délai d'attente, reprises progressives après échec, données existantes conservées ;
 * - chaque élément est un fait de source MAHAKIM, dédupliqué par sa clé externe ;
 * - un élément modifié côté source ou une audience future inconnue du cabinet devient une divergence à valider,
 *   jamais une écriture silencieuse ;
 * - journal de chaque passage ; dernier succès et dernier changement tenus à jour (âge des données) ;
 * - vérification automatique aux créneaux du cabinet (09:00, 12:00, 15:00, 18:00 par défaut, heure de Casablanca) ;
 *   une nouveauté trouvée par le worker est signalée au responsable du dossier (modèle « nouveaute_mahakim ») ;
 * - le résultat du portail collé par l'avocat (import manuel) passe par le même circuit : mêmes clés, même file de validation.
 */
@Injectable()
export class SynchroService {
  constructor(
    private readonly prisma: PrismaService, private readonly sources: SourcesJudiciaires,
    private readonly notifications: NotificationsService, private readonly delais: DelaisService,
  ) {}

  async synchroniser(suiviId: string, declenchePar?: string) {
    const suivi = await this.prisma.suiviJudiciaire.findUniqueOrThrow({ where: { id: suiviId }, include: { procedure: { select: { dossierId: true } } } });
    const source = this.sources.courante();
    const debut = new Date();
    let elements: ElementExterne[];
    try {
      elements = await this.consulter(source, suivi);
    } catch (error) {
      const erreur = error instanceof SourceIndisponible ? error : new SourceIndisponible('ERREUR_SOURCE', 'Erreur inattendue de la source.');
      if (!(error instanceof SourceIndisponible)) logger.warn('synchro_erreur', { suiviId, type: (error as Error).constructor.name });
      const echecs = suivi.echecsConsecutifs + 1;
      // La source désactivée n'est pas une panne : on ne relance pas avant le prochain créneau.
      const prochain = erreur.code === 'DESACTIVEE' ? prochaineVerification() : new Date(Date.now() + delaiReprise(echecs));
      return this.prisma.$transaction(async tx => {
        await tx.suiviJudiciaire.update({ where: { id: suivi.id }, data: { dernierEssai: debut, echecsConsecutifs: erreur.code === 'DESACTIVEE' ? suivi.echecsConsecutifs : echecs, derniereErreur: `${erreur.code} : ${erreur.message}`, prochainEssai: prochain } });
        return tx.journalSynchronisation.create({ data: { cabinetId: suivi.cabinetId, suiviId: suivi.id, debut, fin: new Date(), resultat: 'ECHEC', erreur: `${erreur.code} : ${erreur.message}`, declenchePar } });
      });
    }

    return this.appliquer(suivi, elements, { origine: 'AUTOMATIQUE', declenchePar, debut });
  }

  /**
   * Applique des éléments de la source à un suivi : faits nouveaux, éléments inchangés, écarts à valider.
   * Utilisé par la synchronisation et par l'import du résultat collé depuis le portail.
   */
  async appliquer(suivi: SuiviDossier, elements: ElementExterne[], options: { origine: OrigineSynchro; declenchePar?: string; debut?: Date }) {
    const debut = options.debut ?? new Date();
    const { origine, declenchePar } = options;
    return this.prisma.$transaction(async tx => {
      // Une seule application à la fois par suivi : la seconde voit les écritures de la première et ne crée aucun doublon.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'suivi:' + suivi.id}))`;
      const bilan = { nouveaux: 0, inchanges: 0, divergences: 0 };
      const aujourdhui = dateLocale(new Date());
      for (const element of dedoublonner(elements)) {
        const signe = empreinte(element);
        const existant = await tx.evenementJudiciaire.findUnique({ where: { procedureId_source_cleExterne: { procedureId: suivi.procedureId, source: 'MAHAKIM', cleExterne: element.cle } } });
        if (!existant) {
          await tx.evenementJudiciaire.create({
            data: {
              cabinetId: suivi.cabinetId, dossierId: suivi.procedure.dossierId, procedureId: suivi.procedureId, type: TYPES[element.type], date: element.date ? toDate(element.date) : null,
              libelle: element.libelle.slice(0, 300), details: { ...(element.details ?? {}), ...(element.heure ? { heure: element.heure } : {}) }, source: 'MAHAKIM', cleExterne: element.cle, empreinteExterne: signe,
            },
          });
          bilan.nouveaux++;
          if (element.type === 'AUDIENCE' && element.date && element.date >= aujourdhui) bilan.divergences += await this.ecartAudience(tx, suivi, element, signe);
          continue;
        }
        if (existant.empreinteExterne === signe) {
          bilan.inchanges++;
          continue;
        }
        // Modifié côté source : la valeur du cabinet reste en place jusqu'à validation.
        const audience = existant.type === 'AUDIENCE' ? await this.audienceCorrespondante(tx, suivi, fromDate(existant.date)) : null;
        bilan.divergences += await this.divergence(tx, suivi, element, signe, 'MODIFICATION_EXTERNE', {
          evenementId: existant.id, audienceId: audience?.id ?? null,
          valeurInterne: { type: existant.type, date: fromDate(existant.date), libelle: existant.libelle, details: existant.details, ...(audience ? { audience: { id: audience.id, date: fromDate(audience.date), heure: audience.heure } } : {}) },
        });
      }
      const changement = bilan.nouveaux > 0 || bilan.divergences > 0;
      // Un import manuel rafraîchit les données sans toucher au calendrier ni aux échecs de la vérification automatique.
      const etat = origine === 'AUTOMATIQUE' ? { dernierEssai: debut, echecsConsecutifs: 0, derniereErreur: null, prochainEssai: prochaineVerification() } : {};
      await tx.suiviJudiciaire.update({ where: { id: suivi.id }, data: { ...etat, dernierSucces: new Date(), ...(changement ? { dernierChangement: new Date() } : {}) } });
      const journal = await tx.journalSynchronisation.create({ data: { cabinetId: suivi.cabinetId, suiviId: suivi.id, debut, fin: new Date(), resultat: changement ? 'NOUVEAUTES' : 'INCHANGE', ...bilan, declenchePar, origine } });
      // Vérification du worker (personne ne regarde l'écran) : le responsable du dossier est prévenu de la nouveauté.
      if (changement && origine === 'AUTOMATIQUE' && !declenchePar) {
        const responsable = await this.delais.responsable(tx, suivi.cabinetId, suivi.procedure.dossierId);
        if (responsable) {
          await this.notifications.notifier(tx, {
            cabinetId: suivi.cabinetId, evenementCle: `mahakim:${suivi.id}:${journal.id}`, modele: 'nouveaute_mahakim', dossierId: suivi.procedure.dossierId,
            destinataires: [{ type: 'MEMBRE', id: responsable }],
            payload: { procedureId: suivi.procedureId, nouveautes: String(bilan.nouveaux), ecarts: String(bilan.divergences) },
          });
        }
      }
      return journal;
    });
  }

  /** Passage du worker : suivis actifs arrivés à échéance, un par un. */
  async passage(limite = 20) {
    if (!this.sources.courante().active) return 0;
    const dus = await this.prisma.suiviJudiciaire.findMany({ where: { actif: true, prochainEssai: { lte: new Date() } }, orderBy: { prochainEssai: 'asc' }, take: limite, select: { id: true } });
    for (const suivi of dus) await this.synchroniser(suivi.id);
    return dus.length;
  }

  private async consulter(source: ReturnType<SourcesJudiciaires['courante']>, suivi: Suivi) {
    const controle = new AbortController();
    const minuteur = setTimeout(() => controle.abort(), config().MAHAKIM_DELAI_MS);
    try {
      return await Promise.race([
        source.consulter({ reference: suivi.reference, tribunal: suivi.tribunal }, controle.signal),
        new Promise<never>((_resolve, reject) => controle.signal.addEventListener('abort', () => reject(new SourceIndisponible('DELAI_DEPASSE', 'Délai d’attente dépassé.')), { once: true })),
      ]);
    } finally {
      clearTimeout(minuteur);
    }
  }

  /** Audience future vue sur la source sans équivalent au cabinet (même instance, même date). */
  private async ecartAudience(tx: Tx, suivi: SuiviDossier, element: ElementExterne, signe: string) {
    const meme = await tx.audience.count({ where: { cabinetId: suivi.cabinetId, procedureId: suivi.procedureId, date: toDate(element.date!), statut: { not: 'ANNULEE' } } });
    if (meme) return 0;
    const prochaine = await tx.audience.findFirst({ where: { cabinetId: suivi.cabinetId, procedureId: suivi.procedureId, statut: { in: ['PROGRAMMEE', 'A_DATER'] } }, orderBy: [{ date: { sort: 'asc', nulls: 'first' } }] });
    return this.divergence(tx, suivi, element, signe, 'ECART_AUDIENCE', {
      audienceId: prochaine?.id ?? null,
      valeurInterne: prochaine ? { audience: { id: prochaine.id, date: fromDate(prochaine.date), heure: prochaine.heure, statut: prochaine.statut } } : null,
    });
  }

  private async audienceCorrespondante(tx: Tx, suivi: Suivi, date: string | null) {
    if (!date) return null;
    return tx.audience.findFirst({ where: { cabinetId: suivi.cabinetId, procedureId: suivi.procedureId, date: toDate(date), statut: { in: ['PROGRAMMEE', 'A_DATER'] } } });
  }

  /** Écrit une divergence une seule fois par élément, contenu et nature (une synchronisation répétée n'en crée pas d'autre). */
  private async divergence(tx: Tx, suivi: SuiviDossier, element: ElementExterne, signe: string, nature: 'MODIFICATION_EXTERNE' | 'ECART_AUDIENCE', extra: { evenementId?: string; audienceId: string | null; valeurInterne: Prisma.InputJsonValue | null }) {
    const crees = await tx.divergence.createManyAndReturn({
      data: [{
        cabinetId: suivi.cabinetId, suiviId: suivi.id, dossierId: suivi.procedure.dossierId, procedureId: suivi.procedureId, nature, cleExterne: element.cle, empreinte: signe,
        evenementId: extra.evenementId ?? null, audienceId: extra.audienceId, valeurInterne: extra.valeurInterne ?? Prisma.DbNull, valeurExterne: valeurExterne(element),
      }],
      skipDuplicates: true,
      select: { id: true },
    });
    return crees.length;
  }
}

/** Une même clé renvoyée deux fois dans la même réponse n'est traitée qu'une fois (la dernière occurrence fait foi). */
function dedoublonner(elements: ElementExterne[]) {
  return [...new Map(elements.filter(item => item && typeof item.cle === 'string' && item.cle).map(item => [item.cle, item])).values()];
}
