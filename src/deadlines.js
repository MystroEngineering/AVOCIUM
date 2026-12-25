// Délais de recours civils. Loi 58-25 pour les décisions rendues à partir de REFORM, textes antérieurs avant.
// Sources secondaires : à relire par un avocat avant toute utilisation réelle (voir README).
export const REFORM = '2026-08-24';
export const RULES = [
  { id: 'appel', ar: 'استئناف حكم ابتدائي', fr: 'Appel d’un jugement', days: 30, article: 'art. 204, loi 58-25', abroad: true,
    old: type => type === 'Commercial' ? [15, 'art. 18, loi 53-95'] : type === 'Famille' ? [15, 'ancien CPC, art. 134'] : [30, 'ancien CPC, art. 134'] },
  { id: 'refere', ar: 'استئناف أمر استعجالي', fr: 'Appel d’une ordonnance de référé', days: 15, article: 'art. 230, loi 58-25', old: () => [15, 'ancien CPC, art. 153'] },
  { id: 'opposition', ar: 'التعرض على حكم غيابي', fr: 'Opposition à un jugement par défaut', days: 15, article: 'art. 200, loi 58-25', old: () => [10, 'ancien CPC, art. 130'] },
  { id: 'cassation', ar: 'الطعن بالنقض', fr: 'Pourvoi en cassation', days: 30, article: 'art. 380, loi 58-25', old: () => [30, 'ancien CPC, art. 358'] },
  { id: 'injonction', ar: 'التعرض على أمر بالأداء', fr: 'Opposition à une injonction de payer', days: 15, article: 'art. 239, loi 58-25' },
  { id: 'appel-injonction', ar: 'استئناف حكم التعرض على أمر بالأداء', fr: 'Appel du jugement sur opposition à injonction', days: 15, article: 'art. 242, loi 58-25' },
  { id: 'etat-civil', ar: 'استئناف في الحالة المدنية', fr: 'Appel en matière d’état civil', days: 15, article: 'art. 279, loi 58-25' },
  { id: 'difficultes', ar: 'استئناف في صعوبات المقاولة', fr: 'Appel, entreprises en difficulté', days: 10, article: 'art. 762 et 764, Code de commerce', old: () => [10, 'art. 762 et 764, Code de commerce'] },
  { id: 'autre', ar: 'أجل آخر (إدخال يدوي)', fr: 'Autre délai (saisie manuelle)', days: 0, article: '' },
];
const shift = (key, days) => {
  const date = new Date(key + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Renvoie { days, article, prudent, limit } ou { problem }. */
export function computeDeadline({ voie, jugement, notification, etranger, jours }, type) {
  const rule = RULES.find(item => item.id === voie);
  if (!rule || !notification) return { problem: 'incomplete' };
  if (jugement && jugement > notification) return { problem: 'order' };
  const manual = Number(jours);
  let days, article;
  if (Number.isInteger(manual) && manual > 0) [days, article] = [manual, ''];
  else if (type === 'Pénal' || voie === 'autre') return { problem: 'manual' };
  else if (!jugement) return { problem: 'incomplete' };
  else if (jugement < REFORM) {
    if (!rule.old) return { problem: 'manual' };
    [days, article] = rule.old(type);
  } else {
    days = rule.days; article = rule.article;
    if (etranger && rule.abroad) { days *= 2; article += ' et 209'; }
  }
  // Délai franc : ni le jour de la notification ni le dernier jour ne comptent. La date prudente ignore ce jour de grâce.
  return { days, article, prudent: shift(notification, days), limit: shift(notification, days + 1) };
}
