import { addDays } from './office.js';
import { statusGroup } from './settings.js';

/** Décisions qui appellent un écrit du cabinet : délai (مهلة), réponse, réplique, mémoire, conclusions… */
const writingPattern = /مهل|جواب|تعقيب|مذكر|مستنتج|للاطلاع|الإدلاء|إدلاء|d[ée]lai|r[ée]pon|r[ée]pli|conclusion|m[ée]moire/i;
export const needsWriting = text => writingPattern.test(text || '');

const DONE = 'مكتملة';
const moment = row => `${row.date || ''}${row.heure || ''}`;

/**
 * Agenda de rédaction, sur le modèle de « أجندة الكتابة » de Massattir :
 * - pour chaque dossier en cours, la dernière audience tenue dont le résultat demande un écrit
 *   (délai, réponse, mémoire…) ; l'échéance est la prochaine audience du dossier ;
 * - les mémoires saisis dans « المذكرات » (échéance = date limite du mémoire).
 * Un résultat d'audience repris en mémoire (memo.fromHearing) n'apparaît qu'une fois, sous la forme du mémoire.
 * Les écrits marqués « تمت الكتابة » sont gardés dans data.writing ([{ id, at }]).
 */
export function writingItems(data, today) {
  const cases = new Map((data.dossiers || []).map(row => [row.id, row]));
  const hearings = (data.audiences || []).filter(row => row.statut !== 'Annulée');
  const marks = new Map((data.writing || []).map(row => [row.id, row.at]));
  const memos = data.memos || [];
  const taken = new Set(memos.map(row => row.fromHearing).filter(Boolean));
  const closed = row => !row || (data.settings ? ['closed', 'archived'].includes(statusGroup(data.settings, row.statut)) : ['Clôturé', 'Archivé'].includes(row.statut));

  const latest = new Map();
  for (const row of hearings) {
    if (!row.resultat || row.date > today) continue;
    const current = latest.get(row.dossier);
    if (!current || moment(row) > moment(current)) latest.set(row.dossier, row);
  }
  const items = [];
  for (const row of latest.values()) {
    const dossier = cases.get(row.dossier);
    if (closed(dossier) || taken.has(row.id) || !needsWriting(row.resultat)) continue;
    const next = hearings.filter(item => item.dossier === row.dossier && item.date > row.date).sort((a, b) => moment(a).localeCompare(moment(b)))[0];
    items.push({ key: `aud:${row.id}`, source: 'hearing', hearingId: row.id, dossier: row.dossier, text: row.resultat, label: row.objet || row.hearingType || '',
      decided: row.date, deadline: next?.date || null, time: next?.heure || '', court: row.tribunal || dossier?.tribunal || '', writtenAt: marks.get(`aud:${row.id}`) || null });
  }
  for (const row of memos) {
    if (row.dossier && closed(cases.get(row.dossier)) && row.statut !== DONE) continue;
    items.push({ key: `mem:${row.id}`, source: 'memo', memoId: row.id, dossier: row.dossier, text: row.nom, label: row.type ? `مذكرة ${row.type}` : 'مذكرة',
      decided: row.date || '', deadline: row.echeance || null, time: '', court: cases.get(row.dossier)?.tribunal || '', writtenAt: row.statut === DONE ? (row.doneAt || row.echeance || row.date || today) : null, memo: row });
  }
  return items.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
}

export function writingGroups(items, today) {
  return {
    todo: items.filter(row => !row.writtenAt && (!row.deadline || row.deadline >= today)),
    late: items.filter(row => !row.writtenAt && row.deadline && row.deadline < today),
    done: items.filter(row => row.writtenAt).sort((a, b) => String(b.writtenAt).localeCompare(String(a.writtenAt))),
  };
}

/** « اليوم », « غدا », « بعد 3 أيام », « منذ 2 أيام ». */
export function relativeDay(today, date) {
  const days = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000);
  if (days === 0) return 'اليوم';
  if (days === 1) return 'غدا';
  if (days > 1) return `بعد ${days} ${days <= 10 ? 'أيام' : 'يوما'}`;
  return `منذ ${-days} ${-days <= 10 ? 'أيام' : 'يوما'}`;
}

export const isUrgent = (row, today) => !row.writtenAt && row.deadline && row.deadline <= addDays(today, 3);
