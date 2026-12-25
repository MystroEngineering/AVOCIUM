/**
 * Consultations du cabinet : un travail suivi (statut, échéance, honoraires) qui peut aussi être un rendez-vous
 * daté. Le demandeur est un mandant existant ou un prospect (nom et téléphone seulement).
 */
export const consultStatuses = [
  ['en_attente', 'في الانتظار'], ['en_etude', 'قيد الدراسة'], ['en_preparation', 'في إعداد المطلوب'],
  ['livree', 'تم التسليم'], ['archivee', 'مؤرشفة'], ['annulee', 'ملغاة'],
];
/** Étapes affichées en onglets (l'annulation reste accessible dans la liste déroulante). */
export const consultSteps = consultStatuses.slice(0, 5).map(([id]) => id);
export const consultTypes = ['استشارة قانونية', 'موعد', 'تأسيس شركة', 'مهمة خاصة', 'إجراءات وعقود قانونية', 'تحرير المراسلات', 'مراجعة وتحرير العقود'];
export const consultModes = [['cabinet', 'بالمكتب'], ['telephone', 'هاتفيا'], ['visio', 'عن بعد (فيديو)'], ['whatsapp', 'واتساب'], ['deplacement', 'تنقل']];
export const APPOINTMENT = 'موعد';

const legacyStatus = { 'Programmée': 'en_attente', Tenue: 'livree', 'Annulée': 'annulee' };
const legacyType = { 'Rendez-vous': APPOINTMENT, Consultation: 'استشارة قانونية' };

/** Reprend les fiches enregistrées avant ce modèle (statuts Programmée/Tenue/Annulée, champ type). */
export function normalizeConsultation(row) {
  const { type, ...rest } = row;
  return {
    ...rest,
    statut: legacyStatus[row.statut] || row.statut || 'en_attente',
    ctype: row.ctype || legacyType[type] || type || '',
    who: row.who || (row.client || !row.prospectName ? 'client' : 'prospect'),
  };
}

export const isOpenConsult = row => !['livree', 'archivee', 'annulee'].includes(row.statut);
export const isLateConsult = (row, today) => Boolean(row.echeance && row.echeance < today && isOpenConsult(row));
/** Rendez-vous à tenir : date fixée et consultation non annulée. */
export const isScheduled = row => Boolean(row.date) && row.statut !== 'annulee';
export const consultName = row => (row.who === 'prospect' ? row.prospectName : row.client) || row.client || row.prospectName || '—';
export const consultStatusLabel = id => consultStatuses.find(([key]) => key === id)?.[1] || id || '—';

/** Référence interne séquentielle par année : CON-2026-004. */
export function nextConsultRef(rows, today) {
  const year = today.slice(0, 4);
  const used = rows.map(row => String(row.reference || '').match(new RegExp(`^CON-${year}-(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return `CON-${year}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}
