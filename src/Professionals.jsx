import { useState } from 'react';
import { Mail, MapPin, MessageCircle, Pencil, Phone, Plus, Search, Trash2, UserRoundSearch } from 'lucide-react';
import { proKindLabel, proKinds } from './professionals.js';
import { whatsappNumber } from './whatsapp.js';

const initials = name => String(name || '').replace(/^(ذة?\.|الأستاذة?|Me|Maître)\s*/, '').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');

/** « المهنيون القضائيون » : carnet d'adresses partagé (مفوضون، خبراء، موثقون، عدول، تراجمة، زملاء). */
export default function Professionals({ rows, onAdd, onEdit, onDelete }) {
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const kinds = [...proKinds.map(([id]) => id), ...new Set(rows.map(row => row.kind).filter(id => id && !proKinds.some(([key]) => key === id)))];
  const shown = rows.filter(row => (kind === 'all' || row.kind === kind)
    && (!term || [row.nom, row.ville, row.specialty, row.tribunal, row.telephone].join(' ').toLowerCase().includes(term)))
    .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'ar'));
  return <div className="content pros-page">
    <div className="page-heading"><div><h1>المهنيون القضائيون</h1><p>دفتر عناوين مشترك: مفوضون قضائيون، خبراء، موثقون، عدول، تراجمة، زملاء.</p></div>
      <button className="primary" onClick={() => onAdd({})}><Plus size={18}/> إضافة مهني</button></div>
    <label className="search pros-search"><Search size={17}/><input type="search" aria-label="بحث في المهنيين" value={query} onChange={event => setQuery(event.target.value)} placeholder="الاسم، المدينة، التخصص، المحكمة…"/></label>
    <div className="case-pills pros-kinds" role="group" aria-label="النوع">
      {['all', ...kinds].map(id => <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{id === 'all' ? 'الكل' : proKindLabel(id)} <small>{id === 'all' ? rows.length : rows.filter(row => row.kind === id).length}</small></button>)}
    </div>
    {shown.length === 0 ? <div className="client-empty"><UserRoundSearch size={26}/><p>{rows.length ? 'لا توجد نتائج مطابقة.' : 'لا يوجد مهنيون مسجلون بعد.'}</p></div>
    : <div className="client-grid">{shown.map(row => { const phone = whatsappNumber(row.telephone); return <article key={row.id} className="pro-card">
      <div className="pro-card-head">
        <span className="pro-avatar" aria-hidden="true">{initials(row.nom)}</span>
        <div className="pro-card-main">
          <b dir="auto">{row.nom}</b>
          <span className="pro-kind" data-kind={row.kind}>{proKindLabel(row.kind)}</span>
          {row.specialty && <small dir="auto">{row.specialty}</small>}
          {(row.ville || row.tribunal) && <small dir="auto"><MapPin size={12}/> {[row.ville, row.tribunal].filter(Boolean).join(' · ')}</small>}
        </div>
      </div>
      {row.notes && <p className="pro-notes" dir="auto">{row.notes}</p>}
      <div className="pro-actions">
        {row.telephone && <a className="pro-link" href={`tel:${row.telephone}`}><Phone size={14}/><bdi dir="ltr">{row.telephone}</bdi></a>}
        {phone && <a className="pro-link whatsapp" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label="واتساب"><MessageCircle size={15}/></a>}
        {row.email && <a className="pro-link" href={`mailto:${row.email}`} aria-label="البريد الإلكتروني"><Mail size={15}/></a>}
        <span className="pro-spacer"/>
        <button className="icon-button" aria-label="تعديل" onClick={() => onEdit(row)}><Pencil size={15}/></button>
        <button className="icon-button danger-icon" aria-label="حذف" onClick={() => onDelete(row)}><Trash2 size={15}/></button>
      </div>
    </article>; })}</div>}
  </div>;
}
