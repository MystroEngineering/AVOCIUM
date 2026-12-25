import { useMemo, useState } from 'react';
import { Building2, ChevronRight, Download, FolderPlus, Mail, MessageCircle, Pencil, Phone, Plus, Search, Trash2, User, Users } from 'lucide-react';
import { whatsappNumber } from './whatsapp.js';
import { formatDate } from './i18n.js';
import { money } from './locale.js';
import { statusLabel, typeLabel } from './settings.js';
import { isScheduled } from './consultations.js';

const isCompany = client => client.type === 'Personne morale';
const kindLabel = client => isCompany(client) ? 'شركة' : 'شخص ذاتي';

/** « ملف واحد », « ملفان », « 3 ملفات », « 11 ملفا » : accord du nombre en arabe. */
export function casesCount(count) {
  if (!count) return 'لا ملفات';
  if (count === 1) return 'ملف واحد';
  if (count === 2) return 'ملفان';
  return `${count} ${count <= 10 ? 'ملفات' : 'ملفا'}`;
}

/** Tout ce que le cabinet tient sur un mandant : dossiers, audiences, pièces, factures, rendez-vous, journal. */
export function clientFile(data, client) {
  const cases = data.dossiers.filter(row => row.client === client.nom);
  const ids = new Set(cases.map(row => row.id));
  const ofCases = key => (data[key] || []).filter(row => ids.has(row.dossier));
  const invoices = (data.factures || []).filter(row => row.client === client.nom);
  const meetings = (data.consultations || []).filter(row => row.client === client.nom);
  const billed = invoices.reduce((total, row) => total + Number(row.montant || 0), 0);
  const paid = invoices.reduce((total, row) => total + Number(row.paye || 0), 0);
  return { cases, hearings: ofCases('audiences'), documents: ofCases('documents'), activities: ofCases('activities'), invoices, meetings, billed, paid, balance: billed - paid };
}

const Avatar = ({ client, size = 40 }) => <span className="client-avatar" style={{ width: size, height: size }} aria-hidden="true">
  {isCompany(client) ? <Building2 size={size / 2}/> : <User size={size / 2}/>}
</span>;

export default function Clients({ data, today, onOpen, onAdd, onExport }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const term = query.trim().toLowerCase();
  const rows = useMemo(() => data.clients
    .filter(client => (!kind || client.type === kind)
      && (!term || [client.nom, client.cin, client.ice, client.telephone, client.email, client.ville, client.adresse].join(' ').toLowerCase().includes(term)))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'ar')), [data.clients, term, kind]);

  return <div className="content clients-page">
    <div className="page-heading"><div><h1>الموكلون</h1><p>{data.clients.length} موكل مسجل</p></div>
      <div className="clients-heading-actions">
        <button className="outline" onClick={onExport}><Download size={16}/> تصدير CSV</button>
        <button className="primary" onClick={onAdd}><Plus size={18}/> موكل جديد</button>
      </div>
    </div>
    <div className="clients-tools">
      <label className="search clients-search"><Search size={18}/><input type="search" aria-label="بحث في الموكلين" value={query} onChange={event => setQuery(event.target.value)} placeholder="الاسم، رقم البطاقة، ICE، الهاتف، المدينة…"/></label>
      <div className="clients-kinds" role="group" aria-label="نوع الموكل">
        {[['', 'الكل'], ['Personne physique', 'أشخاص ذاتيون'], ['Personne morale', 'شركات']].map(([value, label]) => <button key={value} className="outline" aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}
      </div>
    </div>
    {rows.length ? <div className="client-grid">{rows.map(client => {
      const file = clientFile(data, client);
      const next = file.hearings.filter(row => row.statut === 'Programmée' && row.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
      return <button key={client.id} className="client-card" onClick={() => onOpen(client.id)}>
        <div className="client-card-head">
          <Avatar client={client}/>
          <div className="client-card-name"><b dir="auto">{client.nom}</b>
            <small>{client.telephone && <bdi dir="ltr">{client.telephone}</bdi>}{client.telephone && client.ville && ' · '}{client.ville}</small></div>
          <span className="client-chip">{casesCount(file.cases.length)}</span>
        </div>
        {(next || file.balance > 0) && <div className="client-card-flags">
          {next && <span className="client-chip" data-tone="info">جلسة <bdi dir="ltr">{formatDate(next.date)}</bdi></span>}
          {file.balance > 0 && <span className="client-chip" data-tone="warning">رصيد {money(file.balance)}</span>}
        </div>}
      </button>;
    })}</div>
      : <div className="client-empty"><Users size={28}/><p>{data.clients.length ? 'لا توجد نتائج مطابقة.' : 'لا يوجد موكلون بعد.'}</p>
        {!data.clients.length && <button className="primary" onClick={onAdd}><Plus size={18}/> موكل جديد</button>}</div>}
  </div>;
}

const activityKinds = { appel: 'مكالمة', systeme: 'النظام', whatsapp: 'واتساب', email: 'بريد', rdv: 'موعد', note: 'ملاحظة' };

export function ClientFiche({ data, client, settings, today, localOnly, onBack, onEdit, onDelete, onNewCase, onOpenCase, onDownload }) {
  const [tab, setTab] = useState('fiche');
  const file = clientFile(data, client);
  const phone = whatsappNumber(client.telephone);
  const caseName = id => { const row = data.dossiers.find(item => item.id === id); return row ? row.code || row.reference || row.id : id; };
  const journal = [
    ...file.activities.map(row => ({ at: row.at, kind: activityKinds[row.kind] || 'نشاط', text: row.text, dossier: row.dossier })),
    ...file.hearings.map(row => ({ at: `${row.date}T${row.heure || '00:00'}`, kind: 'جلسة', text: [row.objet, row.tribunal].filter(Boolean).join(' — '), dossier: row.dossier })),
    ...file.invoices.map(row => ({ at: row.date || '', kind: 'فاتورة', text: `بمبلغ ${money(row.montant)} · رقم ${row.numero || row.id}`, dossier: row.dossier })),
    ...file.meetings.map(row => ({ at: `${row.date}T${row.heure || '00:00'}`, kind: row.ctype || 'استشارة', text: row.objet || '' })),
  ].filter(row => row.at).sort((a, b) => b.at.localeCompare(a.at));
  const upcoming = [
    ...file.hearings.filter(row => row.statut === 'Programmée' && row.date >= today).map(row => ({ ...row, label: 'جلسة' })),
    ...file.meetings.filter(row => isScheduled(row) && row.date >= today).map(row => ({ ...row, label: row.ctype || 'استشارة' })),
  ].sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`)).slice(0, 5);
  const tabs = [['fiche', 'البطاقة'], ['cases', 'الملفات', file.cases.length], ['documents', 'الوثائق', file.documents.length], ['journal', 'السجل', journal.length]];
  const Item = ({ label, value, ltr }) => <div><dt>{label}</dt><dd>{ltr ? <bdi dir="ltr">{value || '—'}</bdi> : <bdi>{value || '—'}</bdi>}</dd></div>;

  return <div className="content dd client-fiche">
    <button className="dd-back" onClick={onBack}><ChevronRight size={16}/> الموكلون</button>
    <div className="client-fiche-head">
      <div className="client-fiche-title"><Avatar client={client} size={52}/>
        <div><h1 dir="auto">{client.nom}</h1>
          <div className="client-card-flags"><span className="client-chip">{kindLabel(client)}</span><span className="client-chip">{casesCount(file.cases.length)}</span>
            {client.dateCreation && <span className="client-since">موكل منذ <bdi dir="ltr">{formatDate(client.dateCreation)}</bdi></span>}</div></div>
      </div>
      <div className="dd-actions">
        {phone && <a className="outline client-whatsapp" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label="مراسلة عبر واتساب" title="واتساب"><MessageCircle size={17}/></a>}
        <button className="outline" onClick={onEdit}><Pencil size={16}/> تعديل</button>
        <button className="primary" onClick={onNewCase}><FolderPlus size={17}/> ملف جديد</button>
        <button className="danger dd-delete" aria-label="حذف الموكل" title="حذف الموكل" onClick={onDelete}><Trash2 size={16}/></button>
      </div>
    </div>
    <nav className="dd-tabs" role="tablist" aria-label="أقسام بطاقة الموكل">
      {tabs.map(([id, name, count]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}{count !== undefined && <span>{count}</span>}</button>)}
    </nav>

    {tab === 'fiche' && <div className="client-fiche-grid">
      <section className="dd-card client-identity"><header><h2>الهوية والاتصال</h2></header>
        <dl className="client-dl">
          {isCompany(client) ? <>
            <Item label="الشكل القانوني" value={client.formeJuridique}/>
            <Item label="رقم السجل التجاري" value={client.rc} ltr/>
            <Item label="التعريف الموحد (ICE)" value={client.ice} ltr/>
          </> : <>
            <Item label="رقم البطاقة الوطنية" value={client.cin} ltr/>
            <Item label="تاريخ الازدياد" value={client.dateNaissance && formatDate(client.dateNaissance)}/>
            <Item label="مكان الازدياد" value={client.lieuNaissance}/>
          </>}
          <Item label="الجنسية" value={client.nationalite}/>
          <Item label="المهنة / النشاط" value={client.profession}/>
          <Item label="الهاتف" value={client.telephone && <a href={`tel:${client.telephone.replace(/\s/g, '')}`}><Phone size={13}/> {client.telephone}</a>} ltr/>
          <Item label="البريد الإلكتروني" value={client.email && <a href={`mailto:${client.email}`}><Mail size={13}/> {client.email}</a>} ltr/>
          <Item label="العنوان" value={[client.adresse, client.ville].filter(Boolean).join('، ')}/>
        </dl>
        {client.notes && <p className="client-notes" dir="auto">{client.notes}</p>}
        {localOnly && <p className="client-hint">في وضع الخادم، تُحفظ على الخادم: الاسم، النوع، رقم البطاقة، الهاتف، البريد والمدينة فقط.</p>}
      </section>
      <section className="dd-card"><header><h2>الأتعاب والفواتير</h2></header>
        <div className="client-money">
          <div><span>المفوتر</span><strong>{money(file.billed)}</strong></div>
          <div><span>المسدد</span><strong>{money(file.paid)}</strong></div>
          <div data-tone={file.balance > 0 ? 'warning' : 'success'}><span>المتبقي</span><strong>{money(file.balance)}</strong></div>
        </div>
        {file.invoices.slice(0, 4).map(row => <div className="client-line" key={row.id}><bdi dir="ltr">{row.numero || row.id}</bdi><span>{formatDate(row.date)}</span><b>{money(Number(row.montant || 0) - Number(row.paye || 0))}</b></div>)}
        {!file.invoices.length && <p className="dd-empty">لا توجد فواتير لهذا الموكل.</p>}
      </section>
      <section className="dd-card"><header><h2>المواعيد القادمة</h2></header>
        {upcoming.map(row => <button key={row.id} className="dd-row-link" onClick={() => row.dossier && onOpenCase(row.dossier)}>
          <span><b>{row.label}</b> · <span dir="auto">{row.objet || row.tribunal || ''}</span></span>
          <bdi dir="ltr">{formatDate(row.date)}{row.heure ? ` ${row.heure}` : ''}</bdi></button>)}
        {!upcoming.length && <p className="dd-empty">لا جلسات ولا مواعيد مبرمجة.</p>}
      </section>
    </div>}

    {tab === 'cases' && <section className="dd-card">
      {file.cases.map(row => <button key={row.id} className="dd-row-link" onClick={() => onOpenCase(row.id)}>
        <span><bdi dir="ltr" className="client-ref">{row.reference || row.code || row.id}</bdi> — <span dir="auto">{row.objet}</span>{row.type && <small> · {typeLabel(settings, row.type)}</small>}</span>
        <span className="dd-badge">{statusLabel(settings, row.statut)}</span></button>)}
      {!file.cases.length && <p className="dd-empty">لا توجد ملفات لهذا الموكل.</p>}
      <button className="outline dd-add" onClick={onNewCase}><FolderPlus size={15}/> فتح ملف جديد</button>
    </section>}

    {tab === 'documents' && <section className="dd-card">
      {file.documents.map(row => <div key={row.id} className="client-line">
        <span dir="auto">{row.nom}</span><small>{caseName(row.dossier)} · {formatDate(row.date)}</small>
        {row.fileName ? <button className="icon-button" aria-label={`تنزيل ${row.nom}`} onClick={() => onDownload(row)}><Download size={16}/></button> : <span/>}
      </div>)}
      {!file.documents.length && <p className="dd-empty">لا توجد وثائق في ملفات هذا الموكل.</p>}
    </section>}

    {tab === 'journal' && <section className="dd-card">
      {journal.map((row, index) => <div key={index} className="client-journal">
        <small>{row.kind} · <bdi dir="ltr">{formatDate(row.at.slice(0, 10))}</bdi>{row.dossier && <> · <button className="link" onClick={() => onOpenCase(row.dossier)}>{caseName(row.dossier)}</button></>}</small>
        <p dir="auto">{row.text}</p></div>)}
      {!journal.length && <p className="dd-empty">لا يوجد نشاط مسجل.</p>}
    </section>}
  </div>;
}
