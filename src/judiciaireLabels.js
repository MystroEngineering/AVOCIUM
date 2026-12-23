// Libellés arabes et explication des calculs de délais du lot P2 (procédures, délais, suivi externe, notifications, portail).
// Les codes viennent de l'API ; un code inconnu est affiché tel quel plutôt que masqué.
import { formatDay } from './caseModel.js';

export const niveaux = [['PREMIERE_INSTANCE', 'الدرجة الأولى'], ['APPEL', 'الاستئناف'], ['CASSATION', 'النقض'], ['EXECUTION', 'التنفيذ']];
export const typesFait = [['DECISION', 'حكم / قرار'], ['NOTIFICATION', 'تبليغ'], ['EXPERTISE', 'خبرة'], ['EXECUTION', 'إجراء تنفيذ'], ['AUTRE', 'واقعة أخرى']];
const autresTypes = { RECOURS: 'طعن', AUDIENCE: 'جلسة', INSTANCE: 'فتح درجة' };
export const voies = [['APPEL', 'استئناف', 'APPEL'], ['CASSATION', 'نقض', 'CASSATION'], ['OPPOSITION', 'تعرض', null], ['RETRACTATION', 'إعادة النظر', null]];
export const statutsEcheance = { A_VERIFIER: 'للتحقق', CALCULEE: 'محسوب — ينتظر المصادقة', VALIDEE: 'مصادق عليه', FAITE: 'منجز', ANNULEE: 'ملغى' };
export const motifs = {
  REGLE_MANQUANTE: 'لا توجد قاعدة مصادق عليها لهذا الطعن في مرجع الآجال.',
  REGLE_NON_EN_VIGUEUR: 'لا توجد قاعدة سارية في تاريخ الواقعة.',
  DATE_NOTIFICATION_MANQUANTE: 'تاريخ التبليغ غير مسجل: سجّل التبليغ لحساب الأجل.',
  DATE_DECISION_MANQUANTE: 'تاريخ الحكم غير مسجل.',
  FAIT_DECLENCHEUR_MANQUANT: 'الواقعة المنشئة للأجل غير مسجلة.',
  CALCUL_IMPOSSIBLE: 'تعذر الحساب الآلي.',
};
export const sources = { SAISIE: 'إدخال يدوي', MAHAKIM: 'محاكم', IMPORT: 'استيراد' };
/** Origine d'un passage du suivi Mahakim et son résultat (journal). */
export const originesSynchro = { AUTOMATIQUE: 'تحقق تلقائي', IMPORT_MANUEL: 'استيراد يدوي' };
export const resultatsSynchro = { NOUVEAUTES: 'معطيات جديدة', INCHANGE: 'لا جديد', ECHEC: 'تعذر التحقق' };
export const fraicheurs = { A_JOUR: 'محينة', ANCIENNE: 'قديمة (أكثر من 24 ساعة)', EN_ECHEC: 'فشل آخر تحيين', JAMAIS: 'لم تتم أي مزامنة بعد' };
export const statutsAudience = { PROGRAMMEE: 'مبرمجة', A_DATER: 'بدون تاريخ', RENVOYEE: 'مؤجلة', TENUE: 'منعقدة', ANNULEE: 'ملغاة' };
export const statutsNotification = { A_VALIDER: 'ينتظر الإرسال اليدوي', EN_ATTENTE: 'في قائمة الانتظار', ENVOYEE: 'أُرسل', DELIVREE: 'وصل', LUE: 'قُرئ', ECHEC: 'فشل', ANNULEE: 'ملغى' };
export const canaux = { INTERNE: 'داخلي', EMAIL: 'بريد إلكتروني', WHATSAPP: 'واتساب' };
const declencheurs = { DECISION: 'تاريخ الحكم', NOTIFICATION: 'تاريخ التبليغ', EXPERTISE: 'تاريخ إيداع الخبرة', EXECUTION: 'تاريخ إجراء التنفيذ' };

export const nomDe = (list, code) => list.find(([key]) => key === code)?.[1] || autresTypes[code] || code || '—';
export const voie = code => voies.find(([key]) => key === code)?.[1] || code;

/** Âge des données de la source externe, en clair. */
export function age(minutes) {
  if (minutes === null || minutes === undefined) return 'لا توجد بيانات من المصدر';
  if (minutes < 1) return 'قبل أقل من دقيقة';
  if (minutes < 60) return `قبل ${minutes} دقيقة`;
  if (minutes < 48 * 60) return `قبل ${Math.floor(minutes / 60)} ساعة`;
  return `قبل ${Math.floor(minutes / 1440)} يوما`;
}

/** Étapes du calcul (codes stables de l'API) rédigées en arabe, avec la règle et son origine. */
export function explication(calcul) {
  if (!calcul?.etapes) return [];
  const day = value => formatDay(value) || value;
  const lignes = calcul.etapes.map(step => ({
    DEPART: `نقطة الانطلاق: ${declencheurs[calcul.regle?.declencheur] || 'الواقعة'} في ${day(step.date)}.`,
    PREMIER_JOUR_EXCLU: 'لا يُحتسب يوم نقطة الانطلاق.',
    PREMIER_JOUR_COMPTE: 'يُحتسب يوم نقطة الانطلاق.',
    AJOUT_JOURS: `إضافة ${step.duree} يوما متتابعة: ${day(step.date)}.`,
    AJOUT_JOURS_OUVRES: `إضافة ${step.duree} يوم عمل (أُغفل ${step.joursIgnores?.length || 0} يوم غير مفتوح): ${day(step.date)}.`,
    AJOUT_MOIS: `إضافة ${step.duree} شهر: ${day(step.date)}.`,
    FIN_DE_MOIS: `اليوم غير موجود في شهر الوصول: يُعتمد آخر يوم من الشهر (${day(step.date)}).`,
    DELAI_FRANC: `أجل كامل: لا يُحتسب اليوم الأخير، فينتقل الأجل إلى ${day(step.date)}.`,
    REPORT: `يوم ${day(step.de)} غير مفتوح (${step.motif}): يُمدد الأجل إلى ${day(step.date)}.`,
    ECHEANCE: `آخر أجل: ${day(step.date)}.`,
  })[step.code] || step.texte);
  if (calcul.correction) lignes.push(`تصحيح يدوي: ${day(calcul.correction.date)} بدل ${day(calcul.correction.dateCalculee) || '—'} — ${calcul.correction.justification}`);
  return lignes;
}

export function origine(calcul) {
  if (!calcul?.regle) return '';
  const jeu = calcul.jeu ? ` · المرجع ${calcul.jeu.code} الإصدار ${calcul.jeu.version}` : '';
  return `القاعدة ${calcul.regle.code} (${calcul.regle.source})${jeu}`;
}
