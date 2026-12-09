export const levels = [['premiere_instance', 'ابتدائي'], ['appel', 'استئناف'], ['cassation', 'نقض']];
export const stages = [
  ['precontentieux', 'ما قبل التقاضي'], ['requete', 'إيداع المقال'], ['instruction', 'الجلسات والتحقيق'],
  ['expertise', 'الخبرة'], ['delibere', 'المداولة'], ['jugement', 'صدور الحكم'],
  ['recours', 'طرق الطعن'], ['execution', 'التنفيذ'], ['clos', 'مغلق'],
];
export const fileStatuses = [
  ['plainte', 'شكاية'], ['pv', 'محضر'], ['preparation', 'في إعداد الدعوى'], ['procedure', 'في الإجراءات'],
  ['audience', 'في الجلسات'], ['notification', 'في التبليغ'], ['execution', 'في التنفيذ'], ['juge', 'محكوم'], ['archive', 'أرشيف'],
];
export const clientRoles = [['demandeur', 'مدعي'], ['defendeur', 'مدعى عليه'], ['autre', 'أخرى']];
export const outcomes = [
  ['favorable', 'لصالح الموكل'], ['defavorable', 'ضد الموكل'], ['partiel', 'لصالحه جزئيا'],
  ['renvoi', 'حكم تمهيدي / خبرة'], ['incompetence', 'عدم الاختصاص / عدم القبول'],
];
export const activityKinds = [
  ['appel', 'مكالمة'], ['email', 'بريد'], ['reunion', 'اجتماع'], ['courrier', 'مراسلة'],
  ['whatsapp', 'واتساب'], ['note', 'ملاحظة'], ['systeme', 'تلقائي'],
];

export const label = (pairs, key) => pairs.find(([value]) => value === key)?.[1] || key || '—';
export const caseLevel = dossier => dossier.level || 'premiere_instance';
export const caseStage = dossier => dossier.stage || (dossier.statut === 'Clôturé' || dossier.statut === 'Archivé' ? 'clos' : 'instruction');
export const itemLevel = (item, dossier) => item.level || caseLevel(dossier);
export const adversaries = dossier => String(dossier.adversaire || '').split(/[،,]/).map(name => name.trim()).filter(Boolean);
export const opposingRole = role => role === 'demandeur' ? 'defendeur' : role === 'defendeur' ? 'demandeur' : '';
export const formatDay = date => date ? date.slice(0, 10).split('-').reverse().join('/') : '—';
export const formatMoment = iso => iso ? new Date(iso).toLocaleString('ar-MA', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const newId = prefix => `${prefix}-${crypto.randomUUID()}`;

export function whatsappLink(phone, text) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = '212' + digits.slice(1);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '';
}

export const caseCollections = ['audiences', 'documents', 'factures', 'memos', 'tasks', 'expenses', 'judgments', 'notes', 'motions', 'steps', 'activities', 'legalRefs'];
