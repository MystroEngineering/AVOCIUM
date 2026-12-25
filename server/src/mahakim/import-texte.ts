import { ElementExterne } from './source';

/**
 * Import du résultat de suivi copié depuis le portail mahakim.ma (JUD-03, saisie assistée).
 *
 * L'avocat ouvre lui-même le suivi du dossier sur le portail, copie le texte du résultat (Ctrl+A, Ctrl+C) et le colle
 * dans AVOCIUM. L'analyse est locale : aucune donnée du dossier ne quitte le serveur du cabinet. Elle ne dépend pas de
 * la mise en page exacte du portail : elle lit les dates, l'heure et des mots-clés (جلسة، حكم، تبليغ، خبرة…), que le
 * tableau ait été copié une rangée par ligne (cellules séparées par des tabulations) ou une cellule par ligne.
 * Le texte collé n'est jamais conservé ; seuls les éléments reconnus sont importés, après confirmation de l'avocat.
 *
 * Chaque audience devient un élément « جلسة » à sa date ; ce qui s'y est passé (renvoi, mise en délibéré, jugement…)
 * devient un élément distinct à la même date. Clés externes : « TYPE:AAAA-MM-JJ:n » (n = rang parmi les éléments de
 * même type à la même date). Un même résultat collé deux fois donne les mêmes clés : rien n'est dupliqué, et un
 * libellé qui change à une date déjà connue devient un écart à valider.
 */
export interface AnalyseImport {
  /** Numéro de dossier lu dans le texte (forme normalisée « numéro/code/année »), s'il y figure. */
  reference: string | null;
  /** Juridiction lue dans le texte, s'il y figure. */
  tribunal: string | null;
  elements: ElementExterne[];
  /** Lignes non vides qui n'ont rien donné (en-têtes, champs sans date…). */
  lignesIgnorees: number;
  avertissements: string[];
}

export const TEXTE_MAX = 50_000;
const ELEMENTS_MAX = 500;

/** Chiffres arabes orientaux et persans vers chiffres latins ; marques de direction, tatouil et espaces insécables retirés. */
export function normaliserTexte(texte: string) {
  return texte
    .replace(/[٠-٩]/g, chiffre => String(chiffre.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, chiffre => String(chiffre.charCodeAt(0) - 0x06F0))
    .replace(/[​-‏‪-‮⁦-⁩﻿ـ]/g, '')
    .replace(/ /g, ' ')
    .replace(/\r\n?/g, '\n');
}

const ANNEE = (valeur: string) => /^\d{4}$/.test(valeur) && Number(valeur) >= 1990 && Number(valeur) <= 2100;

/**
 * Numéro de dossier sous une forme comparable « numéro/code/année » (espaces et zéros de tête retirés).
 * Le numéro s'écrit aussi dans l'ordre inverse « année/code/numéro » (2026/8221/69902) : il est alors retourné.
 */
export function normaliserReference(reference: string | null | undefined) {
  if (!reference) return null;
  const parties = normaliserTexte(reference).match(/\d+/g);
  // Forme complète du portail : année + code (4 chiffres) + numéro, sans séparateur (2025 + 1201 + 123 → 20251201123).
  if (parties?.length === 1 && parties[0].length >= 9 && parties[0].length <= 15 && ANNEE(parties[0].slice(0, 4))) {
    const [complet] = parties;
    return [complet.slice(8), complet.slice(4, 8), complet.slice(0, 4)].map(part => String(Number(part))).join('/');
  }
  if (!parties || parties.length < 2) return null;
  const ordre = parties.length === 3 && ANNEE(parties[0]) && !ANNEE(parties[2]) ? [...parties].reverse() : parties;
  return ordre.map(part => String(Number(part))).join('/');
}

const DATE = /(?<![\d/])(?:(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})|(\d{4})[/.-](\d{1,2})[/.-](\d{1,2}))(?![\d/])/g;
const HEURE = /(?<![\d/.-])([01]?\d|2[0-3])\s?[:h]\s?([0-5]\d)(?![\d/])/;
/**
 * Numéro de dossier marocain : numéro / code de la catégorie (3 à 4 chiffres, ex. 1201) / année, ou année / code / numéro.
 * Le code central de 3 ou 4 chiffres le distingue d'une date (jour ou mois sur 1 ou 2 chiffres).
 */
const REFERENCE = /(?<![\d/])(?:\d{1,7}\s*\/\s*\d{3,4}\s*\/\s*\d{4}|\d{4}\s*\/\s*\d{3,4}\s*\/\s*\d{1,7}|(?:19|20)\d{2}\d{4}\d{1,7})(?![\d/])/g;
const TRIBUNAL = /(المحكمة\s+(?:الابتدائية|التجارية|الإدارية|الادارية|الزجرية|الاجتماعية)[^\t|\n]*|محكمة\s+(?:الاستئناف|الإستئناف|النقض)[^\t|\n]*|مركز\s+القاضي\s+المقيم[^\t|\n]*)/;

/** Libellés de champs et d'en-têtes de tableau du portail, retirés des cellules. */
const ETIQUETTE = /^(تاريخ\s+(?:الإجراء|الاجراء|الجلسة(?:\s+(?:المقبلة|القادمة|الموالية))?|الحكم|القرار)|نوع\s+(?:الإجراء|الاجراء)|الجلسة\s+(?:المقبلة|القادمة|الموالية)|على\s+الساعة|الساعة|التاريخ|الإجراء|الاجراء|القرار|النتيجة|المآل)(?=\s|:|$)\s*:?\s*/;
/** Lignes datées qui décrivent la consultation elle-même, pas l'affaire. */
const LIGNE_TECHNIQUE = /(تاريخ\s+(?:الطبع|الطباعة|الاطلاع|الاستخراج)|آخر\s+تحيين|اخر\s+تحيين|جميع\s+الحقوق|copyright)/i;
/** Indique qu'une seconde date de la ligne est la prochaine audience. */
const PROCHAINE = /(الجلسة\s+(?:المقبلة|القادمة|الموالية)|لجلسة|إلى\s+جلسة|الى\s+جلسة|بجلسة|جلس)/;
const NON_DECISION = /(للمداولة|المداولة|للنطق|تأخير|تاخير|تأجيل|إدراج|ادراج|إعادة|اعادة|حجز)/;
const SEULE_AUDIENCE = /^(?:ال)?جلسة(?:\s+(?:عادية|علنية))?$/;

function dateIso(jour: number, mois: number, annee: number) {
  if (annee < 1990 || annee > 2100 || mois < 1 || mois > 12 || jour < 1) return null;
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCMonth() !== mois - 1) return null;
  return `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

export function typeEtape(texte: string): ElementExterne['type'] {
  if (/تبليغ/.test(texte)) return 'NOTIFICATION';
  if (/خبر[ةي]/.test(texte)) return 'EXPERTISE';
  if (/(حكم|قرار|قضت|صدر)/.test(texte) && !NON_DECISION.test(texte)) return 'DECISION';
  return 'AUTRE';
}

interface Ligne { dates: string[]; heure: string | null; cellules: string[]; brut: string }

/** Découpe une ligne : dates valides, heure, cellules de texte (tabulations, « | » ou grands espaces). */
function lire(brut: string, invalides: Set<string>): Ligne {
  const sansReference = brut.replace(REFERENCE, ' ');
  const dates: string[] = [];
  for (const trouve of sansReference.matchAll(DATE)) {
    const iso = trouve[1] ? dateIso(Number(trouve[1]), Number(trouve[2]), Number(trouve[3])) : dateIso(Number(trouve[6]), Number(trouve[5]), Number(trouve[4]));
    if (iso) dates.push(iso);
    else invalides.add(trouve[0]);
  }
  const sansDates = sansReference.replace(DATE, '\t');
  const heureTrouvee = sansDates.match(HEURE);
  const cellules = sansDates.replace(HEURE, '\t').split(/\t|\||\s{3,}/)
    .map(cellule => cellule.trim().replace(ETIQUETTE, '').replace(/^[\s:—-]+|[\s:—-]+$/g, '').trim())
    .filter(Boolean);
  return { dates, heure: heureTrouvee ? `${heureTrouvee[1].padStart(2, '0')}:${heureTrouvee[2]}` : null, cellules, brut };
}

export function analyserTexteMahakim(brut: string): AnalyseImport {
  const avertissements: string[] = [];
  const texte = normaliserTexte(brut).slice(0, TEXTE_MAX);
  if (brut.length > TEXTE_MAX) avertissements.push('النص طويل جدا: حُلّل الجزء الأول منه فقط.');

  let reference: string | null = null;
  let tribunal: string | null = null;
  let lignesIgnorees = 0;
  const invalides = new Set<string>();
  const lignes = texte.split('\n').map(ligne => ligne.trim()).filter(Boolean);

  // 1. Fiche du dossier : numéro et juridiction (pour vérifier que le résultat collé est le bon).
  lignes.forEach((ligne, index) => {
    if (!reference && /رقم\s+الملف/.test(ligne)) {
      // Le numéro suit le libellé sur la même ligne, ou sur la suivante quand le tableau est copié cellule par cellule.
      const trouve = [...ligne.matchAll(REFERENCE)][0] ?? [...(lignes[index + 1] ?? '').matchAll(REFERENCE)][0];
      if (trouve) reference = normaliserReference(trouve[0]);
    }
    if (!tribunal) {
      const trouve = ligne.match(TRIBUNAL);
      if (trouve) tribunal = trouve[0].trim().slice(0, 200);
    }
  });

  // 2. Rangées : une ligne datée avec du texte, ou une date seule suivie de cellules sur les lignes suivantes.
  const rangees: Ligne[] = [];
  let ouverte: Ligne | null = null;
  let libellePrecedent = '';
  // Une ligne sans date ni étiquette « تاريخ … » : une cellule de texte.
  const estCellule = (ligne: string | undefined) => Boolean(ligne) && !/^تاريخ\s/.test(ligne!) && !lire(ligne!, new Set()).dates.length;
  for (const [index, ligneBrute] of lignes.entries()) {
    if (LIGNE_TECHNIQUE.test(ligneBrute)) { lignesIgnorees++; ouverte = null; continue; }
    const ligne = lire(ligneBrute, invalides);
    const libelle = libellePrecedent;
    libellePrecedent = '';
    if (ligne.dates.length) {
      // Champ de fiche copié sur deux lignes (« تاريخ التسجيل » puis la date) : la date garde son libellé, sans ouvrir de rangée.
      // Un autre libellé « تاريخ … » suivi de cellules de texte est l'en-tête d'une colonne : la date ouvre alors une rangée.
      const champ = /^تاريخ\s+(التسجيل|الحكم|القرار)/.test(libelle) || (/^تاريخ\s/.test(libelle) && !estCellule(lignes[index + 1]));
      if (!ligne.cellules.length && champ) {
        rangees.push({ ...ligne, brut: `${libelle} ${ligne.brut}` });
        ouverte = null;
        continue;
      }
      const precedente = rangees.at(-1);
      // Date seule juste après une rangée d'audience qui n'a pas encore de date suivante : c'est la prochaine audience.
      if (!ligne.cellules.length && precedente && precedente.dates.length === 1 && PROCHAINE.test(precedente.cellules.join(' ')) && ligne.dates[0] > precedente.dates[0] && ouverte === precedente) {
        precedente.dates.push(...ligne.dates);
        precedente.heure ??= ligne.heure;
        ouverte = null;
        continue;
      }
      rangees.push(ligne);
      ouverte = ligne.cellules.length ? null : ligne;
      continue;
    }
    if (/^تاريخ\s/.test(ligneBrute) && ligneBrute.length <= 40) {
      libellePrecedent = ligneBrute;
      lignesIgnorees++;
      continue;
    }
    if (ouverte) {
      ouverte.cellules.push(...ligne.cellules);
      ouverte.heure ??= ligne.heure;
      continue;
    }
    lignesIgnorees++;
  }

  // 3. Éléments.
  const audiences = new Map<string, ElementExterne>();
  const etapes: ElementExterne[] = [];
  const audience = (date: string, heure: string | null) => {
    const deja = audiences.get(date);
    if (!deja || (!deja.heure && heure)) audiences.set(date, { cle: '', type: 'AUDIENCE', date, heure, libelle: 'جلسة' });
  };
  for (const rangee of rangees) {
    const texteRangee = rangee.cellules.join(' ');
    const [premiere, ...autres] = rangee.dates;
    const prochaine = autres.filter(date => date > premiere).sort().at(-1) ?? null;
    if (!rangee.cellules.length) {
      // Champ daté de la fiche : « الجلسة المقبلة : 26/09/2026 », « تاريخ التسجيل : 05/01/2026 »…
      if (/تاريخ\s+التسجيل/.test(rangee.brut)) etapes.push({ cle: '', type: 'AUTRE', date: premiere, libelle: 'تسجيل الملف' });
      else if (/جلسة/.test(rangee.brut)) audience(rangee.dates.at(-1)!, rangee.heure);
      else if (/تاريخ\s+(الحكم|القرار)/.test(rangee.brut)) etapes.push({ cle: '', type: 'DECISION', date: premiere, libelle: 'صدور الحكم' });
      else lignesIgnorees++;
      continue;
    }
    if (/تاريخ\s+التسجيل/.test(rangee.brut)) {
      etapes.push({ cle: '', type: 'AUTRE', date: premiere, libelle: 'تسجيل الملف' });
      continue;
    }
    const tenue = /جلس/.test(texteRangee);
    if (tenue) audience(premiere, prochaine ? null : rangee.heure);
    const resultat = rangee.cellules.filter(cellule => !SEULE_AUDIENCE.test(cellule)).join(' — ');
    if (resultat) etapes.push({ cle: '', type: typeEtape(resultat), date: premiere, libelle: resultat.slice(0, 300) });
    if (prochaine && PROCHAINE.test(texteRangee)) audience(prochaine, rangee.heure);
  }

  // 4. Clés stables : type, date et rang à cette date ; tri chronologique, l'audience avant ce qui s'y est passé.
  const rangs = new Map<string, number>();
  const elements = [...audiences.values(), ...etapes]
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || Number(b.type === 'AUDIENCE') - Number(a.type === 'AUDIENCE'))
    .map(element => {
      const base = `${element.type}:${element.date}`;
      const rang = (rangs.get(base) ?? 0) + 1;
      rangs.set(base, rang);
      return { ...element, cle: `${base}:${rang}` };
    });

  if (invalides.size) avertissements.push(`تواريخ غير صحيحة لم تُعتمد: ${[...invalides].slice(0, 5).join('، ')}`);
  if (elements.length > ELEMENTS_MAX) avertissements.push(`عدد كبير من العناصر: اعتُمد أول ${ELEMENTS_MAX} منها فقط.`);
  return { reference, tribunal, elements: elements.slice(0, ELEMENTS_MAX), lignesIgnorees, avertissements };
}
