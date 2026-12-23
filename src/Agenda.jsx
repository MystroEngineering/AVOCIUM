import { useState } from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { addDays, dateToday } from './office.js';
import { RULES } from './deadlines.js';
import { formatDate, locale, t } from './i18n.js';
import { hearingReminder, whatsappNumber } from './whatsapp.js';

const closed = ['Clôturé', 'Archivé'];
export const ruleName = id => { const rule = RULES.find(item => item.id === id); return rule ? t(rule.ar, rule.fr) : id; };

/** Tout ce qui approche ou dépasse : base du rôle, des rappels et de la cloche. */
export function reminders(data, today) {
  const caseName = id => data.dossiers.find(row => row.id === id)?.objet || id || '';
  const soon = (rows, field, days, kind, label) => rows.filter(row => row[field] && row[field] <= addDays(today, days))
    .map(row => ({ id: row.id, kind, row, date: row[field], label: label(row), detail: caseName(row.dossier) }));
  return [
    ...soon(data.delais.filter(row => row.statut === 'A faire'), 'echeance', 15, 'delais', row => ruleName(row.voie)),
    ...soon(data.audiences.filter(row => row.statut === 'Programmée' && row.date >= today), 'date', 1, 'audiences', row => row.objet || t(row.hearingType || 'جلسة')),
    ...soon(data.tasks.filter(row => row.statut !== 'مكتملة'), 'date', 1, 'tasks', row => row.objet),
    ...soon(data.memos.filter(row => row.statut !== 'مكتملة'), 'echeance', 5, 'memos', row => row.nom),
    ...['consultations', 'rdv'].flatMap(kind => soon(data[kind].filter(row => row.statut === 'Programmée' && row.date >= today), 'date', 1, kind, row => [row.client, row.objet].filter(Boolean).join(' — '))),
  ].sort((a, b) => a.date.localeCompare(b.date));
}
export function dayCount(date, today) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days === 0 ? t('اليوم') : days > 0 ? t('باقي ' + days + ' يوم', 'J-' + days) : t('متأخر ' + -days + ' يوم', 'Dépassé de ' + -days + ' j');
}

export function WhatsAppButton({ hearing, data, firm }) {
  const dossier = data.dossiers.find(row => row.id === hearing.dossier);
  const client = data.clients.find(row => row.nom === dossier?.client);
  if (!client || !whatsappNumber(client.telephone)) return null;
  return <a className="whatsapp" target="_blank" rel="noreferrer" href={hearingReminder(hearing, client, firm)}
    aria-label={t('تذكير عبر واتساب', 'Rappel WhatsApp à ') + client.nom} title={t('تذكير عبر واتساب', 'Rappel par WhatsApp')}><MessageCircle size={16}/></a>;
}

export default function Agenda({ data, firm, onOpen, onCase }) {
  const today = dateToday();
  const [day, setDay] = useState(today);
  const hearings = data.audiences.filter(row => row.date === day && row.statut !== 'Annulée').sort((a, b) => (a.heure || '').localeCompare(b.heure || ''));
  const meetings = ['consultations', 'rdv'].flatMap(kind => data[kind].map(row => ({ kind, row }))).filter(({ row }) => row.date === day && row.statut !== 'Annulée').sort((a, b) => (a.row.heure || '').localeCompare(b.row.heure || ''));
  const due = reminders(data, today).filter(item => !['audiences', 'consultations', 'rdv'].includes(item.kind));
  const stale = data.dossiers.filter(row => row.reference && !closed.includes(row.statut) && (!row.mahakimCheck || row.mahakimCheck < addDays(today, -7))).slice(0, 8);
  const title = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'));
  return <div className="content"><div className="page-heading"><div><h1>{t('جدول اليوم', 'Rôle du jour')}</h1><p>{title}</p></div>
    <div className="office-tools no-print">
      <button className="outline" onClick={() => setDay(addDays(day, -1))}>{t('السابق', 'Veille')}</button>
      <input className="day-input" type="date" aria-label={t('التاريخ')} value={day} onChange={event => event.target.value && setDay(event.target.value)}/>
      <button className="outline" onClick={() => setDay(addDays(day, 1))}>{t('التالي', 'Lendemain')}</button>
      <button className="outline" onClick={() => window.print()}><Printer size={15}/> {t('طباعة', 'Imprimer')}</button>
    </div></div>
    <div className="agenda-columns">
      <section className="panel docket"><h2>{t('الجلسات')} ({hearings.length})</h2>
        {hearings.map(row => { const dossier = data.dossiers.find(item => item.id === row.dossier); return <article key={row.id} className="docket-row">
          <time>{row.heure || '—'}</time>
          <div><b dir="auto">{t(row.tribunal || '')}</b><p dir="auto"><button className="link" onClick={() => onCase(row.dossier)}>{dossier?.reference || row.dossier}</button> · {row.objet || t(row.hearingType || 'جلسة')}</p>
            <small dir="auto">{[dossier?.client, row.salle && t('القاعة') + ' ' + row.salle, row.responsable].filter(Boolean).join(' · ')}</small></div>
          <span className="no-print"><WhatsAppButton hearing={row} data={data} firm={firm}/></span>
        </article>; })}
        {!hearings.length && <p className="empty">{t('لا جلسات في هذا اليوم.', 'Aucune audience ce jour-là.')}</p>}
        {meetings.length > 0 && <><h2>{t('المواعيد والاستشارات', 'Rendez-vous et consultations')}</h2>{meetings.map(({ kind, row }) => <article className="docket-row" key={row.id}>
          <time>{row.heure || '—'}</time><div><button className="link" onClick={() => onOpen(kind, row)}>{row.client || row.objet}</button><p dir="auto">{row.objet}</p></div></article>)}</>}
      </section>
      <div>
        <section className="panel docket"><h2>{t('آجال ومهام قريبة', 'Délais et tâches à venir')}</h2>
          {due.map(item => <button key={item.kind + item.id} className="due-row" data-late={item.date < today} onClick={() => onOpen(item.kind, item.row)}>
            <span><b dir="auto">{item.label}</b><small dir="auto">{item.detail}</small></span><span><strong>{dayCount(item.date, today)}</strong><small>{formatDate(item.date)}</small></span></button>)}
          {!due.length && <p className="empty">{t('لا شيء قريب.', 'Rien d’urgent.')}</p>}</section>
        {stale.length > 0 && <section className="panel docket no-print"><h2>{t('ملفات يجب مراجعتها على محاكم', 'À vérifier sur mahakim.ma')}</h2>
          {stale.map(row => <button className="due-row" key={row.id} onClick={() => onCase(row.id)}><span><b dir="auto">{row.objet}</b><small><bdi>{row.reference}</bdi></small></span>
            <small>{row.mahakimCheck ? formatDate(row.mahakimCheck) : t('لم تراجع', 'Jamais vérifié')}</small></button>)}</section>}
      </div>
    </div></div>;
}
