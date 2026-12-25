import { useState } from 'react';
import { FolderPlus, Handshake, MessageCircle, Pencil, Plus, Receipt, Search, Trash2, X } from 'lucide-react';
import CalendarBoard from './CalendarBoard.jsx';
import { consultationEvents } from './calendarEvents.js';
import { whatsappNumber } from './whatsapp.js';
import { formatDate } from './i18n.js';
import { money } from './locale.js';
import { consultModes, consultName, consultStatuses, consultSteps, consultTypes, isLateConsult, nextConsultRef } from './consultations.js';

const label = (pairs, id) => pairs.find(([key]) => key === id)?.[1] || id || '—';

/** Liste des consultations : onglets par statut, recherche, tableau avec statut modifiable sur place. */
export default function Consultations({ data, today, onEdit, onAdd, onStatus, onDelete, onToCase, onToInvoice, onOpenCase, onOpenInvoice }) {
  const rows = data.consultations || [];
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('table');
  const term = query.trim().toLowerCase();
  const tests = { all: () => true, late: row => isLateConsult(row, today), ...Object.fromEntries(consultSteps.map(id => [id, row => row.statut === id])) };
  const shown = rows.filter(tests[tab])
    .filter(row => !term || [row.reference, row.objet, row.ctype, row.client, row.prospectName, row.conseil].join(' ').toLowerCase().includes(term))
    .sort((a, b) => `${b.date || ''}${b.heure || ''}`.localeCompare(`${a.date || ''}${a.heure || ''}`));
  const tabs = [['all', 'الكل'], ...consultSteps.map(id => [id, label(consultStatuses, id)]), ['late', 'متأخر']];
  const phoneOf = row => row.who === 'prospect' ? row.prospectPhone : data.clients.find(client => client.nom === row.client)?.telephone;
  const caseRef = id => { const row = data.dossiers.find(item => item.id === id); return row?.reference || row?.code || id; };

  return <div className="content consult-page">
    <div className="page-heading"><div><h1>الاستشارات</h1><p>{rows.length} استشارة · المواعيد والاستشارات القانونية للمكتب</p></div>
      <button className="primary" onClick={onAdd}><Plus size={18}/> استشارة جديدة</button></div>
    <nav className="dd-tabs" role="tablist" aria-label="حالة الاستشارة">
      {tabs.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} data-late={id === 'late' && rows.some(tests.late)} onClick={() => setTab(id)}>{name}<span>{rows.filter(tests[id]).length}</span></button>)}
    </nav>
    <div className="consult-tools">
      <label className="search"><Search size={17}/><input type="search" aria-label="بحث في الاستشارات" value={query} onChange={event => setQuery(event.target.value)} placeholder="المرجع، الموكل، الموضوع، النوع…"/></label>
      <div className="clients-kinds" role="group" aria-label="طريقة العرض">
        {[['table', 'جدول'], ['month', 'شهر'], ['week', 'أسبوع']].map(([id, name]) => <button key={id} className="outline" aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
      </div>
    </div>
    {view !== 'table' ? <CalendarBoard key={view} initialView={view} today={today} onOpenCase={onOpenCase} onAdd={date => onAdd({ date })} addLabel="استشارة جديدة في هذا اليوم"
      types={[['meeting', 'المواعيد'], ['consult', 'الاستشارات'], ['deadline', 'الآجال']]} events={consultationEvents(shown, today, (section, row) => onEdit(row))}/>
      : <section className="case-table consult-table">{shown.length === 0
        ? <div className="client-empty"><Handshake size={26}/><p>{rows.length ? 'لا توجد استشارات مطابقة.' : 'لا توجد استشارات بعد.'}</p></div>
        : <table>
          <thead><tr>{['المرجع', 'الموكل', 'الوصف', 'نوع الاستشارة', 'الموعد', 'الأجل', 'الأتعاب', 'الحالة', ''].map((name, index) => <th key={index} scope="col">{name || <span className="sr-only">الإجراءات</span>}</th>)}</tr></thead>
          <tbody>{shown.map(row => {
            const phone = whatsappNumber(phoneOf(row));
            const late = isLateConsult(row, today);
            return <tr key={row.id}>
              <td className="consult-ref"><bdi dir="ltr">{row.reference || '—'}</bdi></td>
              <td><span dir="auto">{consultName(row)}</span>{row.who === 'prospect' && <small className="consult-sub">زبون محتمل</small>}</td>
              <td className="consult-desc"><span dir="auto">{row.objet || '—'}</span>
                {row.responsable && <small className="consult-sub" dir="auto">المكلف: {row.responsable}</small>}
                {row.conseil && <small className="consult-sub consult-clamp" dir="auto">{row.conseil}</small>}
                {row.dossier && <button className="link consult-sub" onClick={() => onOpenCase(row.dossier)}><bdi dir="ltr">{caseRef(row.dossier)}</bdi></button>}</td>
              <td className="consult-type">{row.ctype || '—'}</td>
              <td>{row.date ? <><bdi dir="ltr">{formatDate(row.date)}</bdi>{row.heure && <small className="consult-sub"><bdi dir="ltr">{row.heure}</bdi>{row.mode && ` · ${label(consultModes, row.mode)}`}</small>}</> : '—'}</td>
              <td data-late={late}>{row.echeance ? <bdi dir="ltr">{formatDate(row.echeance)}</bdi> : '—'}</td>
              <td>{Number(row.montant) > 0 ? money(row.montant) : '—'}{row.regle && <span className="consult-paid" title="مؤداة"> ✓</span>}</td>
              <td><select className="consult-status" data-status={row.statut} aria-label="الحالة" value={row.statut} onChange={event => onStatus(row, event.target.value)}>
                {consultStatuses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></td>
              <td className="row-actions consult-actions">
                {phone && <a className="whatsapp" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" title="واتساب" aria-label="واتساب"><MessageCircle size={16}/></a>}
                {!row.dossier && <button title="فتح ملف" aria-label="فتح ملف" onClick={() => onToCase(row)}><FolderPlus size={16}/></button>}
                {row.facture ? <button title="عرض الفاتورة" aria-label="عرض الفاتورة" onClick={() => onOpenInvoice(row.facture)}><Receipt size={16}/></button>
                  : Number(row.montant) > 0 && <button title="فوترة" aria-label="فوترة" onClick={() => onToInvoice(row)}><Receipt size={16}/></button>}
                <button title="تعديل" aria-label="تعديل" onClick={() => onEdit(row)}><Pencil size={16}/></button>
                <button title="حذف" aria-label="حذف" onClick={() => onDelete(row)}><Trash2 size={16}/></button>
              </td>
            </tr>;
          })}</tbody>
        </table>}</section>}
  </div>;
}

/** Formulaire de consultation : mandant existant ou prospect, rendez-vous, honoraires, suivi et conseil donné. */
export function ConsultationForm({ initial, data, today, onSave, onClose }) {
  const [form, setForm] = useState(() => initial?.id ? { ...initial } : {
    who: initial?.client ? 'client' : 'prospect', client: '', date: today, heure: '10:00', duree: 30, mode: 'cabinet',
    statut: 'en_attente', montant: 0, regle: false, ctype: consultTypes[0], ...initial,
  });
  const set = key => event => setForm(previous => ({ ...previous, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const types = [...new Set([...consultTypes, ...(data.consultations || []).map(row => row.ctype), form.ctype].filter(Boolean))];
  const ready = form.who === 'client' ? Boolean(form.client) : Boolean(String(form.prospectName || '').trim());
  function submit(event) {
    event.preventDefault();
    if (!ready || !String(form.objet || '').trim()) return;
    const record = {
      ...form, id: form.id || `CON-${crypto.randomUUID()}`, objet: form.objet.trim(),
      reference: String(form.reference || '').trim() || nextConsultRef(data.consultations || [], today),
      montant: Number(form.montant) || 0, duree: Number(form.duree) || 30,
      ...(form.who === 'client' ? { prospectName: '', prospectPhone: '' } : { client: '', prospectName: form.prospectName.trim() }),
    };
    onSave(record);
  }
  return <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal case-form consult-form" role="dialog" aria-modal="true" aria-labelledby="consult-title">
      <div className="modal-head"><h2 id="consult-title">{form.id ? 'تعديل الاستشارة' : 'استشارة جديدة'}</h2>
        <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}><X size={20}/></button></div>
      <form onSubmit={submit}><div className="form-grid">
        <div className="wide consult-who" role="group" aria-label="صاحب الطلب">
          {[['prospect', 'زبون محتمل (ليس موكلا بعد)'], ['client', 'موكل حالي']].map(([id, name]) => <button key={id} type="button" className="outline" aria-pressed={form.who === id} onClick={() => setForm(previous => ({ ...previous, who: id }))}>{name}</button>)}
        </div>
        {form.who === 'client'
          ? <label className="wide"><span>الموكل</span><select value={form.client || ''} onChange={set('client')} required><option value="">اختر…</option>
            {data.clients.map(client => <option key={client.id} value={client.nom}>{client.nom}</option>)}</select></label>
          : <><label><span>اسم الزبون المحتمل</span><input dir="auto" value={form.prospectName || ''} onChange={set('prospectName')} required/></label>
            <label><span>الهاتف</span><input dir="ltr" type="tel" value={form.prospectPhone || ''} onChange={set('prospectPhone')}/></label></>}
        <label><span>المرجع الداخلي</span><input dir="ltr" value={form.reference || ''} onChange={set('reference')} placeholder="تلقائي"/></label>
        <label><span>نوع الاستشارة</span><input dir="auto" list="consult-types" value={form.ctype || ''} onChange={set('ctype')}/>
          <datalist id="consult-types">{types.map(type => <option key={type} value={type}/>)}</datalist></label>
        <label className="wide"><span>الوصف</span><textarea dir="auto" value={form.objet || ''} onChange={set('objet')} required/></label>
        <label><span>الأجل</span><input type="date" value={form.echeance || ''} onChange={set('echeance')}/></label>
        <label><span>التاريخ</span><input type="date" value={form.date || ''} onChange={set('date')}/></label>
        <label><span>الساعة</span><input type="time" value={form.heure || ''} onChange={set('heure')}/></label>
        <label><span>المدة (دقيقة)</span><input type="number" min="5" step="5" value={form.duree ?? ''} onChange={set('duree')}/></label>
        <label><span>طريقة الاستشارة</span><select value={form.mode || ''} onChange={set('mode')}>{consultModes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span>المكلفون</span><input dir="auto" value={form.responsable || ''} onChange={set('responsable')} placeholder="الأستاذ…"/></label>
        <label><span>الأتعاب المتفق عليها (د.م.)</span><input type="number" min="0" step="0.01" value={form.montant ?? ''} onChange={set('montant')}/></label>
        <label className="consult-check"><input type="checkbox" checked={Boolean(form.regle)} onChange={set('regle')}/><span>مؤداة</span></label>
        <label><span>الحالة</span><select value={form.statut} onChange={set('statut')}>{consultStatuses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="wide"><span>ملاحظات</span><textarea dir="auto" value={form.notes || ''} onChange={set('notes')}/></label>
        <label className="wide"><span>الاستشارة المقدمة</span><textarea dir="auto" value={form.conseil || ''} onChange={set('conseil')}/></label>
      </div>
      <div className="modal-actions">
        <button type="button" className="outline" onClick={onClose}>إلغاء</button>
        <button type="submit" className="primary" disabled={!ready || !String(form.objet || '').trim()}>حفظ</button>
      </div></form>
    </div>
  </div>;
}
