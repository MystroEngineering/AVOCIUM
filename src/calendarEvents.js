import { RULES } from './deadlines.js';
import { isOpenTask } from './office.js';
import { formatDate } from './i18n.js';
import { APPOINTMENT, consultName, isOpenConsult, isScheduled } from './consultations.js';
import { writingItems } from './writing.js';

const voie = id => RULES.find(rule => rule.id === id)?.ar || 'أجل الطعن';
export const calendarTypes = [['hearing', 'الجلسات'], ['writing', 'المذكرات'], ['deadline', 'الآجال'], ['task', 'المهام'], ['meeting', 'المواعيد'], ['consult', 'الاستشارات']];

/** Rendez-vous et consultations : le rendez-vous à sa date, la consultation à sa date et à son échéance. */
export function consultationEvents(rows, today, onEdit) {
  const edit = row => onEdit ? [{ label: 'تعديل', run: () => onEdit('consultations', row) }] : [];
  const name = row => { const who = consultName(row); return who === '—' ? '' : who; };
  return [
    ...rows.filter(isScheduled).map(row => ({
      id: `con-${row.id}`, type: row.ctype === APPOINTMENT ? 'meeting' : 'consult', date: row.date, time: row.heure,
      title: [row.ctype || 'موعد', name(row) || row.objet].filter(Boolean).join(' — '), sub: name(row) ? row.objet || '' : '', who: row.responsable || '',
      caseId: row.dossier, note: row.notes || '', actions: edit(row),
    })),
    ...rows.filter(row => row.echeance && isOpenConsult(row) && row.echeance !== row.date).map(row => ({
      id: `cone-${row.id}`, type: 'deadline', date: row.echeance, title: `أجل ${row.ctype || 'الاستشارة'} — ${name(row) || row.reference || ''}`,
      sub: row.objet || '', who: row.responsable || '', caseId: row.dossier, note: row.echeance < today ? 'متأخر' : '', actions: edit(row),
    })),
  ];
}

/**
 * Événements du cabinet pour le calendrier : audiences, écrits à déposer, délais de recours, tâches, rendez-vous.
 * onEdit(section, record) ajoute « تعديل » à la fiche de l'événement ; onWritten(item, done) ajoute « تمت الكتابة ».
 */
export function officeEvents(data, today, { onWritten, onEdit } = {}) {
  const caseOf = id => data.dossiers.find(row => row.id === id);
  const caseName = id => { const row = caseOf(id); return row ? row.client || row.objet || row.reference || id : ''; };
  const edit = (section, row) => onEdit ? [{ label: 'تعديل', run: () => onEdit(section, row) }] : [];
  const writing = writingItems(data, today).filter(row => !row.writtenAt && row.deadline).map(row => ({
    id: row.key, type: 'writing', date: row.deadline, time: row.time, title: [row.source === 'memo' ? row.text : 'مذكرة للإيداع', caseName(row.dossier)].filter(Boolean).join(' — '),
    sub: row.source === 'memo' ? row.label : row.text, where: row.court, caseId: row.dossier, note: row.decided && row.source === 'hearing' ? `قرار جلسة ${formatDate(row.decided)}` : '',
    actions: [...(onWritten ? [{ label: 'تمت الكتابة', run: () => onWritten(row, true) }] : []), ...(row.memo ? edit('memos', row.memo) : [])],
  }));
  const hearings = data.audiences.filter(row => row.statut !== 'Annulée').map(row => ({
    id: `aud-${row.id}`, type: 'hearing', date: row.date, time: row.heure, title: `${row.objet || row.hearingType || 'جلسة'} — ${caseName(row.dossier)}`,
    where: [row.tribunal, row.salle && `القاعة ${row.salle}`].filter(Boolean).join(' · '), sub: row.resultat ? `النتيجة: ${row.resultat}` : '', who: row.responsable || '',
    caseId: row.dossier, note: row.notes || '', actions: edit('audiences', row),
  }));
  const deadlines = (data.delais || []).filter(row => row.statut === 'A faire' && row.echeance).map(row => ({
    id: `del-${row.id}`, type: 'deadline', date: row.echeance, title: `${voie(row.voie)} — ${caseName(row.dossier)}`, sub: row.article || '', caseId: row.dossier,
    note: row.limite && row.limite !== row.echeance ? `آخر أجل محتمل: ${formatDate(row.limite)}` : '',
  }));
  const tasks = (data.tasks || []).filter(row => isOpenTask(row) && row.date).map(row => ({
    id: `tsk-${row.id}`, type: 'task', date: row.date, time: row.heure || '', title: row.objet || row.nom || 'مهمة', sub: row.dossier ? caseName(row.dossier) : '',
    who: row.responsable || '', where: row.lieu || '', caseId: row.dossier, note: row.notes || '', actions: edit('tasks', row),
  }));
  return [...hearings, ...writing, ...deadlines, ...tasks, ...consultationEvents(data.consultations || [], today, onEdit)];
}
