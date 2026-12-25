import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, ListOrdered, MessageCircle, Pencil, Plus, Printer } from 'lucide-react';
import CalendarBoard from './CalendarBoard.jsx';
import { calendarTypes, officeEvents } from './calendarEvents.js';
import { addDays } from './office.js';
import { adversaries, label, levels } from './caseModel.js';
import { typeLabel } from './settings.js';
import { whatsappNumber } from './whatsapp.js';
import { formatDate } from './i18n.js';
import { downloadCsv } from './locale.js';

const longDate = day => new Intl.DateTimeFormat('ar-MA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
const statusText = { 'Reportée': 'مؤجلة', Tenue: 'منعقدة', 'Annulée': 'ملغاة' };

/**
 * Audiences : rôle du jour groupé par juridiction (ou type d'affaire) et imprimable, agenda mensuel
 * (audiences, délais, consultations) et liste des audiences à venir.
 */
export default function Hearings({ data, settings, today, firm, onAdd, onEdit, onOpenCase, initialDay }) {
  const [view, setView] = useState('roll');
  const [day, setDay] = useState(initialDay || today);
  const [groupBy, setGroupBy] = useState(() => { try { return localStorage.getItem('avocium-roll-group') || 'court'; } catch { return 'court'; } });
  const [filters, setFilters] = useState({ court: '', type: '', level: '' });
  const caseOf = id => data.dossiers.find(row => row.id === id);
  const hearingLevel = row => row.level || caseOf(row.dossier)?.level || 'premiere_instance';
  const hearings = data.audiences.filter(row => (!filters.court || row.tribunal === filters.court)
    && (!filters.type || caseOf(row.dossier)?.type === filters.type) && (!filters.level || hearingLevel(row) === filters.level))
    .sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`));
  const courts = [...new Set(data.audiences.map(row => row.tribunal).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const types = [...new Set(data.dossiers.map(row => row.type).filter(Boolean))];
  const nextOf = row => data.audiences.filter(item => item.dossier === row.dossier && item.statut !== 'Annulée' && `${item.date}${item.heure}` > `${row.date}${row.heure}`)
    .sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`))[0];
  const setGroup = value => { setGroupBy(value); try { localStorage.setItem('avocium-roll-group', value); } catch {} };

  /** Message WhatsApp au mandant : rappel avant l'audience, compte rendu une fois le résultat saisi. */
  function whatsapp(row) {
    const dossier = caseOf(row.dossier);
    const client = data.clients.find(item => item.nom === dossier?.client);
    const phone = whatsappNumber(client?.telephone);
    if (!phone) return '';
    const number = dossier?.reference || dossier?.code || '';
    const next = nextOf(row);
    const text = row.resultat
      ? `السلام عليكم ${client.nom}، نخبركم أنه في جلسة ${formatDate(row.date)} بخصوص ملفكم عدد ${number} بـ${row.tribunal || ''}: ${row.resultat}.${next ? ` الجلسة المقبلة يوم ${formatDate(next.date)} على الساعة ${next.heure || ''}${next.objet ? ` (${next.objet})` : ''}.` : ''} ${firm}`
      : `السلام عليكم ${client.nom}، نذكركم بجلسة ملفكم عدد ${number} يوم ${formatDate(row.date)} على الساعة ${row.heure || ''} بـ${row.tribunal || ''}. ${firm}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }
  const WhatsApp = ({ row }) => { const href = whatsapp(row); return href ? <a className="whatsapp" href={href} target="_blank" rel="noreferrer" aria-label="واتساب" title="إرسال إلى الموكل"><MessageCircle size={16}/></a> : null; };
  const NextBadge = ({ row }) => { const next = nextOf(row); return next ? <span className="roll-next">الجلسة المقبلة: <bdi dir="ltr">{formatDate(next.date)}{next.heure ? ` · ${next.heure}` : ''}</bdi></span> : null; };

  const ofDay = hearings.filter(row => row.date === day);
  const groups = ofDay.reduce((all, row) => {
    const key = (groupBy === 'type' ? typeLabel(settings, caseOf(row.dossier)?.type) : row.tribunal) || '—';
    return { ...all, [key]: [...(all[key] || []), row] };
  }, {});
  const upcoming = hearings.filter(row => row.date >= today && row.date <= addDays(today, 60) && row.statut !== 'Annulée');

  return <div className="content hearings-page">
    <div className="no-print">
      <div className="page-heading"><div><h1>الجلسات</h1><p>{data.audiences.filter(row => row.date >= today && row.statut === 'Programmée').length} جلسة مبرمجة</p></div>
        <div className="dossiers-actions">
          {view === 'roll' && <button className="outline" onClick={() => window.print()}><Printer size={16}/> طباعة جدول الجلسات</button>}
          {view === 'list' && <button className="outline" onClick={() => downloadCsv('avocium-jalasat', [['التاريخ', 'الساعة', 'المحكمة', 'القاعة', 'رقم الملف', 'الموكل', 'موضوع الجلسة'],
            ...upcoming.map(row => [row.date, row.heure, row.tribunal, row.salle, caseOf(row.dossier)?.reference || row.dossier, caseOf(row.dossier)?.client, row.objet])])}><Download size={16}/> CSV</button>}
          <button className="primary" onClick={() => onAdd({ date: view === 'roll' ? day : today })}><Plus size={18}/> إضافة جلسة</button>
        </div>
      </div>
      <nav className="dd-tabs" role="tablist" aria-label="طريقة العرض">
        {[['roll', 'جدول الجلسات'], ['month', 'التقويم'], ['list', 'المقبلة']].map(([id, name]) => <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)}>{name}</button>)}
      </nav>
      <div className="case-filters-row">
        <select aria-label="المحكمة" value={filters.court} onChange={event => setFilters({ ...filters, court: event.target.value })}><option value="">المحكمة</option>{courts.map(name => <option key={name}>{name}</option>)}</select>
        <select aria-label="نوع القضية" value={filters.type} onChange={event => setFilters({ ...filters, type: event.target.value })}><option value="">نوع القضية</option>{types.map(id => <option key={id} value={id}>{typeLabel(settings, id)}</option>)}</select>
        <div className="case-pills">{[['', 'الكل'], ...levels].map(([id, name]) => <button key={id} aria-pressed={filters.level === id} onClick={() => setFilters({ ...filters, level: id })}>{name}</button>)}</div>
      </div>
    </div>

    {view === 'roll' && <>
      <div className="roll-nav no-print">
        <button className="outline" aria-label="اليوم السابق" onClick={() => setDay(addDays(day, -1))}><ChevronRight size={16}/></button>
        <input type="date" aria-label="اليوم" value={day} onChange={event => event.target.value && setDay(event.target.value)}/>
        <button className="outline" aria-label="اليوم التالي" onClick={() => setDay(addDays(day, 1))}><ChevronLeft size={16}/></button>
        <button className="outline" onClick={() => setDay(today)} disabled={day === today}>اليوم</button>
        <label className="roll-group">ترتيب حسب<select value={groupBy} onChange={event => setGroup(event.target.value)}><option value="court">المحكمة</option><option value="type">نوع القضية</option></select></label>
      </div>
      <section className="roll-sheet">
        <header><small className="print-only">{firm}</small><h2>جدول الجلسات — {longDate(day)}</h2><p>{ofDay.length} جلسة</p></header>
        {!ofDay.length && <p className="dash-empty"><CalendarDays size={18}/> لا جلسات في هذا اليوم.</p>}
        {Object.entries(groups).map(([group, rows]) => <div key={group} className="roll-group-block">
          <h3>{group}</h3>
          <table className="roll-table">
            <thead><tr>{['الساعة', 'القاعة', 'رقم الملف', 'نوع القضية', 'الموكل', 'الطرف الخصم', 'القاضي المقرر', 'موضوع الجلسة', 'النتيجة'].map(name => <th key={name}>{name}</th>)}<th className="no-print"><span className="sr-only">إجراءات</span></th></tr></thead>
            <tbody>{rows.map(row => { const dossier = caseOf(row.dossier); return <tr key={row.id} data-status={row.statut}>
              <td className="roll-time"><bdi dir="ltr">{row.heure || '—'}</bdi></td>
              <td>{row.salle || ''}</td>
              <td><button className="link" onClick={() => onOpenCase(row.dossier)}><bdi dir="ltr">{dossier?.reference || dossier?.code || row.dossier}</bdi></button></td>
              <td className="case-muted">{dossier?.type ? typeLabel(settings, dossier.type) : ''}</td>
              <td dir="auto">{dossier?.client || '—'}</td>
              <td dir="auto" className="case-muted">{adversaries(dossier || {}).join('، ')}</td>
              <td dir="auto">{row.judge || dossier?.judge || ''}</td>
              <td dir="auto">{row.objet || row.hearingType || ''}{statusText[row.statut] && <small className="roll-status">{statusText[row.statut]}</small>}</td>
              <td><button className="roll-result no-print" onClick={() => onEdit(row)}>{row.resultat || <span>+ النتيجة</span>}</button>
                <span className="print-only">{row.resultat || '______________'}</span><NextBadge row={row}/></td>
              <td className="no-print roll-actions"><WhatsApp row={row}/><button className="icon-button" aria-label="تعديل الجلسة" onClick={() => onEdit(row)}><Pencil size={15}/></button></td>
            </tr>; })}</tbody>
          </table>
          <ul className="roll-cards">{rows.map(row => { const dossier = caseOf(row.dossier); return <li key={row.id}>
            <div className="roll-card-time"><b dir="ltr">{row.heure || '—'}</b>{row.salle && <small>القاعة {row.salle}</small>}</div>
            <div className="roll-card-body">
              <button className="link" onClick={() => onOpenCase(row.dossier)}><bdi dir="ltr">{dossier?.reference || dossier?.code || row.dossier}</bdi></button>
              {dossier?.type && <span className="client-chip">{typeLabel(settings, dossier.type)}</span>}
              <p dir="auto">{dossier?.client || '—'}{adversaries(dossier || {}).length > 0 && <span className="case-muted"> — {adversaries(dossier).join('، ')}</span>}</p>
              {(row.judge || dossier?.judge || row.objet) && <small dir="auto">{[(row.judge || dossier?.judge) && `القاضي المقرر: ${row.judge || dossier.judge}`, row.objet].filter(Boolean).join(' · ')}</small>}
              <button className="roll-result" onClick={() => onEdit(row)}>{row.resultat || <span>+ النتيجة</span>}</button>
              <NextBadge row={row}/>
            </div>
            <WhatsApp row={row}/>
          </li>; })}</ul>
        </div>)}
      </section>
    </>}

    {view === 'month' && <CalendarBoard key={day} events={officeEvents({ ...data, audiences: hearings }, today)} types={calendarTypes} today={today} initialDay={day}
      onOpenCase={onOpenCase} onAdd={date => onAdd({ date })} addLabel="إضافة جلسة في هذا اليوم"
      dayAction={{ label: 'جدول الجلسات لهذا اليوم', icon: <ListOrdered size={16}/>, run: date => { setDay(date); setView('roll'); } }}/>}

    {view === 'list' && <section className="dash-panel">
      {upcoming.length ? upcoming.map(row => { const dossier = caseOf(row.dossier); return <button key={row.id} className="hearing-line" onClick={() => onOpenCase(row.dossier)}>
        <span className="hearing-line-date"><b>{formatDate(row.date)}</b><small dir="ltr">{row.heure}</small></span>
        <span className="hearing-line-main"><b dir="auto">{[dossier?.client, dossier?.objet].filter(Boolean).join(' — ')}</b><small dir="auto">{[row.tribunal, row.objet].filter(Boolean).join(' · ')}</small></span>
      </button>; }) : <p className="dash-empty">لا جلسات مبرمجة في الشهرين المقبلين.</p>}
    </section>}
  </div>;
}
