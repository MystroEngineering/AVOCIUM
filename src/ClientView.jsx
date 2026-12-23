import { ArrowLeft, ArrowRight, FolderOpen, MessageCircle, Pencil, Phone, Plus, UserRound } from 'lucide-react';
import { labels } from './Dossiers.jsx';
import { whatsappNumber } from './whatsapp.js';
import { billable } from './office.js';
import { money } from './locale.js';
import { dir, formatDate, t } from './i18n.js';

export const plural = (count, ar, one, many) => t(`${ar}: ${count}`, `${count} ${count > 1 ? many : one}`);

export function ClientCards({ rows, data, onOpen }) {
  return <div className="people">{rows.map(row => {
    const count = data.dossiers.filter(item => item.client === row.nom).length;
    return <button key={row.id} className="person" onClick={() => onOpen(row.id)}><span className="person-icon"><UserRound size={18}/></span>
      <span><b dir="auto">{row.nom}</b><small dir="auto">{[row.ville, row.telephone].filter(Boolean).join(' · ') || '—'}</small></span><i>{plural(count, 'الملفات', 'dossier', 'dossiers')}</i></button>;
  })}{!rows.length && <p className="empty">{t('لا توجد نتائج مطابقة.')}</p>}</div>;
}

export default function ClientView({ client, data, can, onBack, onEdit, onAdd, onOpen, onCase, onDownload }) {
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const mine = kind => data[kind].filter(row => row.client === client.nom);
  const cases = mine('dossiers'), invoices = mine('factures').filter(billable);
  const due = invoices.reduce((total, row) => total + Number(row.montant || 0) - Number(row.paye || 0), 0);
  const phone = whatsappNumber(client.telephone);
  const Section = ({ kind, title, label, rows, render }) => can(kind, 1) && <section className="panel docket"><div className="section-head"><h2>{title} ({rows.length})</h2>
    {can(kind, 2) && <button className="outline" onClick={() => onAdd(kind, { client: client.nom })}><Plus size={15}/> {label}</button>}</div>{rows.map(render)}{!rows.length && <p className="empty">{t('لا توجد عناصر.', 'Rien pour l’instant.')}</p>}</section>;
  const meeting = kind => row => <button key={row.id} className="due-row" onClick={() => onOpen(kind, row)}><span><b dir="auto">{row.objet || row.client}</b></span><small><bdi>{formatDate(row.date)} {row.heure}</bdi></small></button>;
  return <div className="content"><button className="link back" onClick={onBack}><Back size={16}/> {t('الموكلون')}</button>
    <div className="page-heading"><div><h1 dir="auto">{client.nom}</h1><p>{client.type === 'Personne morale' ? t('شخص اعتباري') : t('شخص ذاتي')}</p></div><div className="office-tools">
      {client.telephone && <a className="outline" href={'tel:' + client.telephone.replace(/[^\d+]/g, '')}><Phone size={15}/> {t('اتصال', 'Appeler')}</a>}
      {phone && <a className="outline" target="_blank" rel="noreferrer" href={'https://wa.me/' + phone}><MessageCircle size={15}/> WhatsApp</a>}
      {can('clients', 2) && <button className="primary" onClick={onEdit}><Pencil size={16}/> {t('تعديل')}</button>}</div></div>
    <dl className="panel case-facts">{[[t('الهاتف'), client.telephone], [t('البريد الإلكتروني'), client.email], [t('المدينة'), client.ville], [t('العنوان'), client.adresse], [t('رقم الهوية'), client.cin], ['ICE', client.ice], ...(can('factures', 1) ? [[t('الرصيد المتبقي'), money(due)]] : [])]
      .map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value || '—'}</dd></div>)}</dl>
    {client.notes && <p dir="auto">{client.notes}</p>}
    {client.fileName && <p><button className="outline" onClick={() => onDownload('clients', client)}>{t('وثيقة الهوية', 'Pièce d’identité')} : <bdi>{client.fileName}</bdi></button></p>}
    <Section kind="dossiers" title={t('الملفات')} label={t('ملف جديد')} rows={cases} render={row => <button key={row.id} className="due-row" onClick={() => onCase(row.id)}><FolderOpen size={16}/><span><b dir="auto">{row.objet}</b><small dir="auto">{[row.reference, t(row.tribunal || '')].filter(Boolean).join(' · ')}</small></span><small>{labels[row.statut] || row.statut}</small></button>}/>
    <Section kind="factures" title={t('الفواتير')} label={t('فاتورة جديدة')} rows={mine('factures')} render={row => <button key={row.id} className="due-row" onClick={() => onOpen('factures', row)}><span><b><bdi>{row.numero || row.id}</bdi></b><small>{t(row.invoiceStatus || 'صادرة')}</small></span><strong>{money(row.montant)}</strong></button>}/>
    <Section kind="consultations" title={t('الاستشارات', 'Consultations')} label={t('استشارة جديدة', 'Nouvelle consultation')} rows={mine('consultations')} render={meeting('consultations')}/>
    <Section kind="rdv" title={t('المواعيد', 'Rendez-vous')} label={t('موعد جديد', 'Nouveau rendez-vous')} rows={mine('rdv')} render={meeting('rdv')}/>
  </div>;
}
