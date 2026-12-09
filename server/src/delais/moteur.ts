/**
 * Moteur de calcul des délais judiciaires (JUD-02), sans accès à la base.
 *
 * Le moteur n'embarque AUCUNE règle de droit : durées, faits déclencheurs, modes de comptage, jours exclus,
 * calendriers et dates d'effet sont des données versionnées, fournies et validées par un juriste.
 * Il applique ces paramètres et explique chaque étape pour qu'un avocat puisse vérifier le résultat.
 */

export type Unite = 'JOURS' | 'MOIS';
export type Comptage = 'CALENDAIRE' | 'OUVRABLE';
export type Declencheur = 'EXPERTISE' | 'DECISION' | 'NOTIFICATION' | 'RECOURS' | 'EXECUTION' | 'AUTRE';

export interface RegleCalcul {
  id?: string;
  code: string;
  libelle: string;
  typeRecours: string;
  niveau: string | null;
  nature: string | null;
  declencheur: Declencheur;
  duree: number;
  unite: Unite;
  comptage: Comptage;
  joursSemaineExclus: number[];
  premierJourExclu: boolean;
  dernierJourExclu: boolean;
  reportSiNonOuvre: boolean;
  /** Dates AAAA-MM-JJ ; effetAu exclu. */
  effetDu: string;
  effetAu: string | null;
  source: string;
  jeu: { id?: string; code: string; version: number; fictif: boolean; valideParNom?: string | null; valideReference?: string | null };
  /** Jours non ouvrés du jeu (AAAA-MM-JJ → libellé). */
  joursNonOuvres: Record<string, string>;
}

/** Étape d'explication : un code stable (affiché en arabe ou en français par l'interface) et un texte français. */
export interface Etape {
  code: 'DEPART' | 'PREMIER_JOUR_EXCLU' | 'PREMIER_JOUR_COMPTE' | 'AJOUT_JOURS' | 'AJOUT_JOURS_OUVRES' | 'AJOUT_MOIS' | 'FIN_DE_MOIS' | 'DELAI_FRANC' | 'REPORT' | 'ECHEANCE';
  date: string;
  texte: string;
  [cle: string]: unknown;
}

export interface Calcul {
  echeance: string;
  dateDepart: string;
  etapes: Etape[];
  regle: { id?: string; code: string; libelle: string; typeRecours: string; declencheur: Declencheur; duree: number; unite: Unite; comptage: Comptage; source: string; effetDu: string; effetAu: string | null };
  jeu: RegleCalcul['jeu'];
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const parse = (value: string) => {
  if (!ISO.test(value)) throw new Error(`Date invalide : ${value}`);
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`Date invalide : ${value}`);
  return date;
};
const iso = (date: Date) => date.toISOString().slice(0, 10);
export const ajouterJours = (value: string, jours: number) => {
  const date = parse(value);
  date.setUTCDate(date.getUTCDate() + jours);
  return iso(date);
};
const dernierJourDuMois = (annee: number, mois: number) => new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();

/** Ajoute des mois en gardant le quantième ; s'il n'existe pas dans le mois d'arrivée, on retient le dernier jour du mois. */
export function ajouterMois(value: string, mois: number) {
  const date = parse(value);
  const total = date.getUTCFullYear() * 12 + date.getUTCMonth() + mois;
  const annee = Math.floor(total / 12);
  const m = total - annee * 12;
  const fin = dernierJourDuMois(annee, m);
  const jour = Math.min(date.getUTCDate(), fin);
  return { date: iso(new Date(Date.UTC(annee, m, jour))), finDeMois: jour < date.getUTCDate() };
}

/** Raison pour laquelle un jour n'est pas ouvré, ou null s'il l'est. */
export function nonOuvre(value: string, regle: Pick<RegleCalcul, 'joursSemaineExclus' | 'joursNonOuvres'>) {
  if (regle.joursNonOuvres[value]) return regle.joursNonOuvres[value];
  const jour = parse(value).getUTCDay();
  return regle.joursSemaineExclus.includes(jour) ? JOURS[jour] : null;
}

const MAX_ITERATIONS = 3700;

/** Calcule l'échéance d'un délai à partir de la date du fait déclencheur. */
export function calculer(regle: RegleCalcul, dateDepart: string): Calcul {
  parse(dateDepart);
  if (!Number.isInteger(regle.duree) || regle.duree <= 0) throw new Error('Durée de délai invalide.');
  const etapes: Etape[] = [{ code: 'DEPART', date: dateDepart, texte: `Point de départ : ${regle.declencheur.toLowerCase()} du ${dateDepart}.` }];
  let fin: string;

  if (regle.unite === 'MOIS') {
    etapes.push(regle.premierJourExclu
      ? { code: 'PREMIER_JOUR_EXCLU', date: dateDepart, texte: 'Le jour du point de départ n’est pas compté.' }
      : { code: 'PREMIER_JOUR_COMPTE', date: dateDepart, texte: 'Le jour du point de départ est compté.' });
    const ajout = ajouterMois(dateDepart, regle.duree);
    fin = regle.premierJourExclu ? ajout.date : ajouterJours(ajout.date, -1);
    etapes.push({ code: 'AJOUT_MOIS', date: fin, duree: regle.duree, texte: `${regle.duree} mois à compter du ${dateDepart} : ${fin}.` });
    if (ajout.finDeMois) etapes.push({ code: 'FIN_DE_MOIS', date: ajout.date, texte: `Le quantième n’existe pas dans le mois d’arrivée : dernier jour du mois retenu (${ajout.date}).` });
  } else if (regle.comptage === 'OUVRABLE') {
    etapes.push(regle.premierJourExclu
      ? { code: 'PREMIER_JOUR_EXCLU', date: dateDepart, texte: 'Le jour du point de départ n’est pas compté.' }
      : { code: 'PREMIER_JOUR_COMPTE', date: dateDepart, texte: 'Le jour du point de départ est compté s’il est ouvré.' });
    let courant = regle.premierJourExclu ? dateDepart : ajouterJours(dateDepart, -1);
    const ignores: { date: string; motif: string }[] = [];
    let comptes = 0;
    for (let i = 0; comptes < regle.duree; i++) {
      if (i > MAX_ITERATIONS) throw new Error('Calendrier sans jour ouvré suffisant.');
      courant = ajouterJours(courant, 1);
      const motif = nonOuvre(courant, regle);
      if (motif) ignores.push({ date: courant, motif });
      else comptes++;
    }
    fin = courant;
    etapes.push({ code: 'AJOUT_JOURS_OUVRES', date: fin, duree: regle.duree, joursIgnores: ignores, texte: `${regle.duree} jours ouvrés comptés (${ignores.length} jour(s) non ouvré(s) ignoré(s)) : ${fin}.` });
  } else {
    etapes.push(regle.premierJourExclu
      ? { code: 'PREMIER_JOUR_EXCLU', date: dateDepart, texte: 'Le jour du point de départ n’est pas compté.' }
      : { code: 'PREMIER_JOUR_COMPTE', date: dateDepart, texte: 'Le jour du point de départ est compté.' });
    fin = ajouterJours(dateDepart, regle.premierJourExclu ? regle.duree : regle.duree - 1);
    etapes.push({ code: 'AJOUT_JOURS', date: fin, duree: regle.duree, texte: `${regle.duree} jours calendaires : ${fin}.` });
  }

  if (regle.dernierJourExclu) {
    fin = ajouterJours(fin, 1);
    etapes.push({ code: 'DELAI_FRANC', date: fin, texte: `Délai franc : le dernier jour n’est pas compté, l’échéance passe au ${fin}.` });
  }

  if (regle.reportSiNonOuvre) {
    for (let i = 0; ; i++) {
      if (i > MAX_ITERATIONS) throw new Error('Calendrier sans jour ouvré suffisant.');
      const motif = nonOuvre(fin, regle);
      if (!motif) break;
      const suivant = ajouterJours(fin, 1);
      etapes.push({ code: 'REPORT', date: suivant, de: fin, motif, texte: `Le ${fin} n’est pas ouvré (${motif}) : report au ${suivant}.` });
      fin = suivant;
    }
  }

  etapes.push({ code: 'ECHEANCE', date: fin, texte: `Échéance : ${fin}.` });
  return {
    echeance: fin,
    dateDepart,
    etapes,
    regle: { id: regle.id, code: regle.code, libelle: regle.libelle, typeRecours: regle.typeRecours, declencheur: regle.declencheur, duree: regle.duree, unite: regle.unite, comptage: regle.comptage, source: regle.source, effetDu: regle.effetDu, effetAu: regle.effetAu },
    jeu: regle.jeu,
  };
}

export interface Contexte {
  typeRecours: string;
  declencheur: Declencheur;
  /** Date du fait déclencheur : c'est la règle en vigueur à cette date qui s'applique (saisie rétroactive). */
  dateFait: string;
  niveau?: string | null;
  nature?: string | null;
}

const enVigueur = (regle: RegleCalcul, date: string) => regle.effetDu <= date && (!regle.effetAu || date < regle.effetAu);
const applicable = (regle: RegleCalcul, ctx: { niveau?: string | null; nature?: string | null }) =>
  (!regle.niveau || regle.niveau === ctx.niveau) && (!regle.nature || regle.nature === ctx.nature);

/**
 * Choisit la règle applicable : même voie de recours et même fait déclencheur, applicable à l'instance,
 * en vigueur à la date du fait. En cas de plusieurs candidates : la plus spécifique, puis la plus récente
 * (date d'effet), puis la version de jeu la plus haute.
 */
export function choisirRegle(regles: RegleCalcul[], ctx: Contexte): RegleCalcul | null {
  const candidates = regles.filter(regle => regle.typeRecours === ctx.typeRecours && regle.declencheur === ctx.declencheur && applicable(regle, ctx) && enVigueur(regle, ctx.dateFait));
  const poids = (regle: RegleCalcul) => (regle.niveau ? 2 : 0) + (regle.nature ? 1 : 0);
  candidates.sort((a, b) => poids(b) - poids(a) || b.effetDu.localeCompare(a.effetDu) || b.jeu.version - a.jeu.version);
  return candidates[0] ?? null;
}

/** Voies de recours prévues par le référentiel pour une instance, quelle que soit la date (pour signaler « à vérifier »). */
export function voiesDeRecours(regles: RegleCalcul[], ctx: { niveau?: string | null; nature?: string | null }) {
  return [...new Set(regles.filter(regle => applicable(regle, ctx)).map(regle => regle.typeRecours))].sort();
}

/** Déclencheurs prévus pour une voie de recours (ex. : la notification), pour savoir quelle date manque. */
export function declencheursPrevus(regles: RegleCalcul[], ctx: { typeRecours: string; niveau?: string | null; nature?: string | null }) {
  return [...new Set(regles.filter(regle => regle.typeRecours === ctx.typeRecours && applicable(regle, ctx)).map(regle => regle.declencheur))];
}
