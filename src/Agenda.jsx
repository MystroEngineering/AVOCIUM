import { useState } from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { addDays, dateToday, isOpenTask } from './office.js';
import { RULES } from './deadlines.js';
import { formatDate, locale, t } from './i18n.js';
import { hearingReminder, whatsappNumber } from './whatsapp.js';
import { consultName, isOpenConsult, isScheduled } from './consultations.js';

export const ruleName = id => { const rule = RULES.find(item => item.id === id); return rule ? t(rule.ar, rule.fr) : id; };
const list = value => Array.isArray(value) ? value : [];

/** Tout ce qui approche ou dépasse : base du rôle du jour et de la cloche des rappels. */
export function reminders(data, today) {
  const caseName = id => data.dossiers.find(row => row.id === id)?.objet || id || '';
  const soon = (rows, field, days, kind, label) => rows.filter(row => row[field] && row[field] <= addDays(today, days))
    .map(row => ({ id: row.id, kind, row, date: row[field], label: label(row), detail: caseName(row.dossier) }));
  return [
    ...soon(list(data.delais).filter(row => row.statut === 'A faire'), 'echeance', 15, 'delais', row => ruleName(row.voie)),
    ...soon(list(data.audiences).filter(row => row.statut === 'Programmée' && row.date >= today), 'date', 1, 'audiences', row => row.objet || row.hearingType || 'جلسة'),
    ...soon(list(data.tasks).filter(row => isOpenTask(row)), 'date', 1, 'tasks', row => row.objet),
    ...soon(list(data.memos).filter(row => isOpenTask(row)), 'echeance', 5, 'memos', row => row.nom),
    ...soon(list(data.consultations).filter(row => isScheduled(row) && isOpenConsult(row) && row.date >= today), 'date', 1, 'consultations', row => consultName(row) + (row.objet ? ' — ' + row.objet : '')),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export function dayCount(date, today) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days === 0 ? 'اليوم' : days > 0 ? `باقي: ${days} يوم` : `متأخر: ${-days} يوم`;
}

export function WhatsAppButton({ hearing, data, firm }) {
  const dossier = data.dossiers.find(row => row.id === hearing.dossier);
  const client = data.clients.find(row => row.nom === dossier?.client);
  if (!client || !whatsappNumber(client.telephone)) return null;
  return <a className="whatsapp" target="_blank" rel="noreferrer" href={hearingReminder(hearing, client, firm)}
    aria-label={`تذكير ${client.nom} بالجلسة عبر واتساب`} title="تذكير الموكل عبر واتساب"><MessageCircle size={16}/></a>;
}

/** Rôle du jour : audiences et rendez-vous de la journée, puis ce qui arrive à échéance. */
export default function Agenda({ data, firm, onOpen, onCase }) {
  const today = dateToday();
  const [day, setDay] = useState(today);
  const byHour = (a, b) => (a.heure || '').localeCompare(b.heure || '');
  const hearings = data.audiences.filter(row => row.date === day && row.statut !== 'Annulée').sort(byHour);
  const meetings = list(data.consultations).filter(row => row.date === day && isScheduled(row)).sort(byHour);
  const due = reminders(data, today).filter(item => !['audiences', 'consultations'].includes(item.kind));
  const title = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'));
  return <div className="content"><div className="page-heading"><div><h1>جدول اليوم</h1><p>{title}</p></div>
    <div className="office-tools no-print">
      <button className="outline" onClick={() => setDay(addDays(day, -1))}>اليوم السابق</button>
      <input className="day-input" type="date" aria-label="التاريخ" value={day} onChange={event => event.target.value && setDay(event.target.value)}/>
      <button className="outline" onClick={() => setDay(addDays(day, 1))}>اليوم التالي</button>
      {day !== today && <button className="outline" onClick={() => setDay(today)}>اليوم</button>}
      <button className="outline" onClick={() => window.print()}><Printer size={15}/> طباعة</button>
    </div></div>
    <div className="agenda-columns">
      <section className="panel docket"><h2>الجلسات: {hearings.length}</h2>
        {hearings.map(row => { const dossier = data.dossiers.find(item => item.id === row.dossier); return <article key={row.id} className="docket-row">
          <time>{row.heure || '—'}</time>
          <div><b dir="auto">{row.tribunal || dossier?.tribunal || '—'}</b>
            <p dir="auto"><button className="link" onClick={() => onCase(row.dossier)}><bdi>{dossier?.reference || dossier?.code || row.dossier}</bdi></button> · {row.objet || row.hearingType || 'جلسة'}</p>
            <small dir="auto">{[dossier?.client, row.salle && 'القاعة ' + row.salle, row.responsable].filter(Boolean).join(' · ')}</small></div>
          <span className="no-print"><WhatsAppButton hearing={row} data={data} firm={firm}/></span>
        </article>; })}
        {!hearings.length && <p className="empty">لا جلسات في هذا اليوم.</p>}
        {meetings.length > 0 && <><h2>المواعيد والاستشارات</h2>{meetings.map(row => <article className="docket-row" key={row.id}>
          <time>{row.heure || '—'}</time><div><button className="link" onClick={() => onOpen('consultations', row)}>{consultName(row)}</button><p dir="auto">{row.objet}</p></div><span/></article>)}</>}
      </section>
      <section className="panel docket"><h2>آجال ومهام قريبة</h2>
        {due.map(item => <button key={item.kind + item.id} className="due-row" data-late={item.date < today} onClick={() => onOpen(item.kind, item.row)}>
          <span><b dir="auto">{item.label}</b><small dir="auto">{item.detail}</small></span><span><strong>{dayCount(item.date, today)}</strong><small><bdi>{formatDate(item.date)}</bdi></small></span></button>)}
        {!due.length && <p className="empty">لا شيء قريب.</p>}
      </section>
    </div></div>;
}
