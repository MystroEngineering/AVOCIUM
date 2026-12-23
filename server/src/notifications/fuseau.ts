/**
 * Heure légale du cabinet (COM-01) : Africa/Casablanca. Le décalage change (heure d'été, mois de Ramadan) ;
 * il est lu dans la base de fuseaux d'ICU, jamais codé en dur.
 */
export const FUSEAU_CABINET = 'Africa/Casablanca';

/** Décalage du fuseau par rapport à UTC, en minutes, à un instant donné. */
export function decalageMinutes(instant: Date, fuseau = FUSEAU_CABINET) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: fuseau, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(instant);
  const get = (type: string) => Number(parts.find(part => part.type === type)!.value);
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((local - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/** Instant UTC correspondant à une date et une heure locales du fuseau (ex. : veille de l'audience à 09:00). */
export function heureLocaleVersUtc(date: string, heure: string, fuseau = FUSEAU_CABINET) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) throw new Error('Date ou heure invalide.');
  const [h, m] = heure.split(':').map(Number);
  const naif = Date.parse(date + 'T00:00:00Z') + (h * 60 + m) * 60_000;
  const premier = decalageMinutes(new Date(naif), fuseau);
  let utc = naif - premier * 60_000;
  const second = decalageMinutes(new Date(utc), fuseau);
  if (second !== premier) utc = naif - second * 60_000;
  return new Date(utc);
}

/** Date locale (AAAA-MM-JJ) d'un instant dans le fuseau. */
export function dateLocale(instant: Date, fuseau = FUSEAU_CABINET) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/** Date d'audience lisible dans la langue du destinataire (chiffres latins, usage marocain). */
export function formaterDate(date: string | null | undefined, langue: string) {
  if (!date) return '';
  const locale = langue === 'fr' ? 'fr-MA' : 'ar-MA-u-nu-latn';
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date + 'T12:00:00Z'));
}

/** Premier créneau (heures locales « HH:MM », triées) strictement après l'instant donné, aujourd'hui ou les jours suivants. */
export function prochainCreneau(apres: Date, creneaux: string[], fuseau = FUSEAU_CABINET) {
  const jour = dateLocale(apres, fuseau);
  for (let decalage = 0; decalage <= 2; decalage++) {
    const date = new Date(Date.parse(jour + 'T12:00:00Z') + decalage * 86_400_000).toISOString().slice(0, 10);
    for (const heure of creneaux) {
      const instant = heureLocaleVersUtc(date, heure, fuseau);
      if (instant.getTime() > apres.getTime()) return instant;
    }
  }
  throw new Error('Aucun créneau de vérification configuré.');
}
