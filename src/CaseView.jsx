import { useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Download, ExternalLink, Pencil, Plus } from 'lucide-react';
import { ruleName, dayCount, WhatsAppButton } from './Agenda.jsx';
import Messages from './Messages.jsx';
import { MahakimImport, ProcedurePicker } from './CaseTools.jsx';
import { labels } from './Dossiers.jsx';
import { findConflicts } from './conflicts.js';
import { dateToday } from './office.js';
import { money } from './locale.js';
import { dir, formatDate, t } from './i18n.js';

export const degrees = { premiere: t('المرحلة الابتدائية', 'Première instance'), appel: t('مرحلة الاستئناف', 'Appel'), cassation: t('مرحلة النقض', 'Cassation') };

export default function CaseView({ dossier, data, session, can, firm, onBack, onEdit, onAdd, onOpen, onUpdate, onImport, onTasks, onDownload, notify }) {
  const [tab, setTab] = useState('suivi');
  const [step, setStep] = useState({ date: dateToday(), texte: '' });
  const today = dateToday();
  const linked = kind => data[kind].filter(row => row.dossier === dossier.id);
  const conflicts = findConflicts(data, { client: dossier.client, adverse: dossier.adverse, dossierId: dossier.id });
  const write = can('dossiers', 2);
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const tabs = [['suivi', t('المتابعة', 'Suivi')], ['audiences', t('الجلسات')], ['delais', t('الآجال', 'Délais')], ['tasks', t('المهام')], ['memos', t('المذكرات')],
    can('documents', 1) && ['documents', t('الوثائق')], can('factures', 1) && ['finance', t('الأتعاب', 'Honoraires')], session && can('messages', 1) && ['messages', t('الرسائل', 'Messages')]].filter(Boolean);
  const steps = [...(dossier.etapes || [])].sort((a, b) => b.date.localeCompare(a.date));
  const Row = ({ kind, row, title, detail, side, children }) => <article className="due-row"><button className="link" disabled={!can(kind, 2)} onClick={() => onOpen(kind, row)}><b dir="auto">{title}</b></button>
    <small dir="auto">{detail}</small><span className="row-side">{side}{children}</span></article>;
  const Add = ({ kind, label }) => can(kind, 2) && <button className="outline" onClick={() => onAdd(kind, { dossier: dossier.id, ...(kind === 'audiences' ? { tribunal: dossier.tribunal, responsable: dossier.responsable } : {}), ...(kind === 'documents' ? { degre: dossier.degre || 'premiere' } : {}), ...(kind === 'factures' ? { client: dossier.client } : {}) })}><Plus size={15}/> {label}</button>;
  const none = <p className="empty">{t('لا توجد عناصر.', 'Rien pour l’instant.')}</p>;

  return <div className="content"><button className="link back" onClick={onBack}><Back size={16}/> {t('جميع الملفات')}</button>
    <div className="page-heading"><div><h1 dir="auto">{dossier.objet}</h1><p><bdi>{dossier.reference || dossier.id}</bdi> · {labels[dossier.statut] || dossier.statut} · {labels[dossier.type] || dossier.type}</p></div>
      {write && <button className="primary" onClick={onEdit}><Pencil size={16}/> {t('تعديل')}</button>}</div>
    {conflicts.length > 0 && <ConflictNotice conflicts={conflicts}/>}
    <dl className="panel case-facts">{[[t('الموكل'), dossier.client], [t('الطرف الخصم', 'Partie adverse'), dossier.adverse], [t('محامي الخصم', 'Avocat adverse'), dossier.avocatAdverse], [t('المحكمة'), t(dossier.tribunal || '')],
      [t('الدرجة', 'Degré'), degrees[dossier.degre]], [t('المحامي المسؤول'), dossier.responsable], [t('تاريخ فتح الملف'), formatDate(dossier.ouverture)], [t('الجلسة المقبلة'), formatDate(dossier.prochaine)]]
      .map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value || '—'}</dd></div>)}</dl>
    {dossier.description && <p dir="auto">{dossier.description}</p>}
    <div className="template-tabs" role="group" aria-label={t('أقسام الملف', 'Rubriques du dossier')}>{tabs.map(([key, label]) => <button key={key} className="outline" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
    <section className="panel docket">
      {tab === 'suivi' && <><h2>{t('المتابعة على محاكم', 'Suivi sur mahakim.ma')}</h2>
        <p>{t('افتح البوابة وابحث عن الملف، ثم انسخ النتيجة وألصقها هنا، أو سجّل الإجراء يدويا.', 'Ouvrez le portail, cherchez le dossier, puis copiez le résultat et collez-le ici. Vous pouvez aussi noter une étape à la main.')}</p>
        <div className="office-tools">{dossier.reference && <button className="outline" onClick={() => navigator.clipboard.writeText(dossier.reference).then(() => notify(t('تم نسخ الرقم.', 'Numéro copié.')), () => notify(dossier.reference))}><Copy size={15}/> <bdi>{dossier.reference}</bdi></button>}
          <a className="outline" href="https://www.mahakim.ma" target="_blank" rel="noreferrer"><ExternalLink size={15}/> mahakim.ma</a>
          {write && <button className="outline" onClick={() => onUpdate({ ...dossier, mahakimCheck: today })}>{t('تمت المراجعة اليوم', 'Vérifié aujourd’hui')}</button>}
          {write && <MahakimImport dossier={dossier} audiences={linked('audiences')} onImport={onImport}/>}
          <small>{t('آخر مراجعة: ', 'Dernière vérification : ')}{formatDate(dossier.mahakimCheck)}</small></div>
        {write && <form className="step-form" onSubmit={event => { event.preventDefault(); if (!step.texte.trim()) return;
          onUpdate({ ...dossier, mahakimCheck: today, etapes: [...(dossier.etapes || []), { ...step, texte: step.texte.trim(), id: crypto.randomUUID() }] }); setStep({ date: today, texte: '' }); }}>
          <input type="date" required aria-label={t('التاريخ')} value={step.date} onChange={event => setStep({ ...step, date: event.target.value })}/>
          <input dir="auto" required aria-label={t('الإجراء')} placeholder={t('مثال: إدراج الملف في المداولة', 'Ex. : affaire mise en délibéré')} value={step.texte} onChange={event => setStep({ ...step, texte: event.target.value })}/>
          <button className="primary">{t('إضافة', 'Ajouter')}</button></form>}
        <ol className="timeline">{steps.map(item => <li key={item.id}><time>{formatDate(item.date)}</time> <span dir="auto">{item.texte}</span></li>)}</ol>{!steps.length && none}</>}
      {tab === 'audiences' && <><Add kind="audiences" label={t('جلسة جديدة')}/>{linked('audiences').sort((a, b) => b.date.localeCompare(a.date)).map(row => <Row key={row.id} kind="audiences" row={row} title={row.objet || t(row.hearingType || 'جلسة')} detail={[t(row.tribunal || ''), row.resultat].filter(Boolean).join(' · ')} side={<bdi>{formatDate(row.date)} {row.heure}</bdi>}>{row.date >= today && <WhatsAppButton hearing={row} data={data} firm={firm}/>}</Row>)}{!linked('audiences').length && none}</>}
      {tab === 'delais' && <><Add kind="delais" label={t('أجل جديد', 'Nouveau délai')}/>{linked('delais').map(row => <Row key={row.id} kind="delais" row={row} title={ruleName(row.voie)} detail={row.article} side={<><strong>{formatDate(row.echeance)}</strong>{row.statut === 'A faire' && <small>{dayCount(row.echeance, today)}</small>}</>}/>)}{!linked('delais').length && none}</>}
      {tab === 'tasks' && <><Add kind="tasks" label={t('مهمة جديدة')}/>{write && <ProcedurePicker dossier={dossier} onAdd={onTasks}/>}{linked('tasks').sort((a, b) => a.date.localeCompare(b.date)).map(row => <Row key={row.id} kind="tasks" row={row} title={row.objet} detail={t(row.statut)} side={formatDate(row.date)}/>)}{!linked('tasks').length && none}</>}
      {tab === 'memos' && <><Add kind="memos" label={t('مذكرة جديدة')}/>{linked('memos').map(row => <Row key={row.id} kind="memos" row={row} title={row.nom} detail={t(row.type || '')} side={formatDate(row.echeance || row.date)}/>)}{!linked('memos').length && none}</>}
      {tab === 'documents' && <><Add kind="documents" label={t('وثيقة جديدة')}/>{[...Object.keys(degrees), ''].map(degree => { const rows = linked('documents').filter(row => (row.degre || '') === degree); return rows.length > 0 && <div key={degree}><h3>{degrees[degree] || t('غير مصنف', 'Non classé')}</h3>
        {rows.map(row => <Row key={row.id} kind="documents" row={row} title={row.nom} detail={[row.source && t('أودعها الموكل', 'Déposé par le client'), row.partage && t('مشتركة مع الموكل', 'Partagé avec le client'), row.signature && t('موقعة من ', 'Signé par ') + row.signature.nom].filter(Boolean).join(' · ')} side={formatDate(row.date)}>
          {row.fileName && <button className="icon-button" aria-label={t('تنزيل المرفق')} onClick={() => onDownload('documents', row)}><Download size={16}/></button>}</Row>)}</div>; })}{!linked('documents').length && none}</>}
      {tab === 'finance' && <><div className="office-tools"><Add kind="factures" label={t('فاتورة جديدة')}/><Add kind="expenses" label={t('مصروف جديد')}/></div>{linked('factures').map(row => <Row key={row.id} kind="factures" row={row} title={row.numero || row.id} detail={t(row.invoiceStatus || 'صادرة')} side={<><strong>{money(row.montant)}</strong><small>{t('المبلغ المتبقي')} {money(row.montant - (row.paye || 0))}</small></>}/>)}
        {linked('expenses').map(row => <Row key={row.id} kind="expenses" row={row} title={t(row.categorie)} detail={row.description} side={money(row.montant)}/>)}{!linked('factures').length && !linked('expenses').length && none}</>}
      {tab === 'messages' && <Messages dossier={dossier.id} user={session.user} canWrite={can('messages', 2)}/>}
    </section></div>;
}

export function ConflictNotice({ conflicts }) {
  return <div className="conflict" role="alert"><b>{t('تعارض مصالح محتمل', 'Conflit d’intérêts possible')}</b><ul>{conflicts.map((item, index) => <li key={index} dir="auto">
    {item.kind === 'client' ? t(`${item.name} موكل لدى المكتب.`, `${item.name} est client du cabinet.`)
      : t(`${item.name} خصم في الملف ${item.dossier.objet}.`, `${item.name} est partie adverse dans le dossier « ${item.dossier.objet} ».`)}</li>)}</ul></div>;
}
