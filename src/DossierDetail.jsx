import { useEffect, useState } from 'react';
import {
  BookOpen, CalendarDays, Check, Copy, Download, FileText, Gavel, GitBranch, Hammer, Hash,
  Lock, MessageCircle, Pencil, Plus, Receipt, Save, Scale, Trash2, Unlock, User, UserCheck, X,
} from 'lucide-react';
import { statusLabel, typeLabel } from './settings.js';
import { money } from './locale.js';
import { billable } from './office.js';
import {
  activityKinds, adversaries, caseLevel, caseStage, clientRoles, fileStatuses, formatDay, formatMoment,
  itemLevel, label, levels, newId, opposingRole, outcomes, stages, whatsappLink,
} from './caseModel.js';
import { serverMode } from './api.js';
import Judiciaire, { EcheancesApercu } from './Judiciaire.jsx';
import './dossier-detail.css';

const subKinds = [['appel', 'استئناف'], ['cassation', 'نقض'], ['execution', 'تنفيذ'], ['parallele', 'مسطرة موازية']];
const levelFiltered = ['hearings', 'tasks', 'documents', 'expenses', 'notes', 'motions'];

function Dialog({ title, fields, initial = {}, onSubmit, onClose }) {
  const [values, setValues] = useState(initial);
  useEffect(() => {
    const close = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  const set = key => event => setValues(previous => ({ ...previous, [key]: event.target.value }));
  return <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal case-form" role="dialog" aria-modal="true" aria-labelledby="detail-dialog-title" onSubmit={event => {
      event.preventDefault();
      onSubmit(values);
    }}>
      <div className="modal-head"><h2 id="detail-dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}><X size={20}/></button></div>
      <div className="form-grid">{fields.map(([key, text, type, options, required]) => <label key={key} className={type === 'textarea' ? 'wide' : ''}>
        <span>{text}</span>
        {options ? <select value={values[key] ?? ''} onChange={set(key)} required={required}>
          {!required && <option value="">—</option>}
          {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select> : type === 'textarea' ? <textarea dir="auto" value={values[key] ?? ''} onChange={set(key)} required={required}/>
          : <input dir="auto" type={type || 'text'} value={values[key] ?? ''} onChange={set(key)} required={required}/>}
      </label>)}</div>
      <div className="modal-actions">
        <button type="button" className="outline" onClick={onClose}>إلغاء</button>
        <button type="submit" className="primary"><Save size={17}/> حفظ</button>
      </div>
    </form>
  </div>;
}

function Card({ title, icon: Icon, action, children, className = '' }) {
  return <section className={`dd-card ${className}`}>
    <header>{Icon && <Icon size={17}/>}<h2>{title}</h2>{action}</header>
    {children}
  </section>;
}

const Empty = ({ children }) => <p className="dd-empty">{children}</p>;
const Badge = ({ tone, children }) => <span className="dd-badge" data-tone={tone}>{children}</span>;

function Entries({ title, rows, placeholder, onAdd, onDelete, dossier }) {
  const [text, setText] = useState('');
  return <Card title={title}>
    <form className="dd-compose" onSubmit={event => {
      event.preventDefault();
      if (!text.trim()) return;
      onAdd(text.trim());
      setText('');
    }}>
      <textarea dir="auto" aria-label={title} value={text} placeholder={placeholder} onChange={event => setText(event.target.value)}/>
      <button className="primary" disabled={!text.trim()}><Save size={16}/> حفظ</button>
    </form>
    {rows.length ? rows.map(row => <div className="dd-entry" key={row.id}>
      <p dir="auto">{row.body}</p>
      <small>{label(levels, itemLevel(row, dossier))}<br/>{formatMoment(row.createdAt)}</small>
      <button className="dd-icon" aria-label="حذف" onClick={() => onDelete(row)}><Trash2 size={15}/></button>
    </div>) : <Empty>لا توجد عناصر بعد.</Empty>}
  </Card>;
}

export default function DossierDetail({ data, settings, dossier, today, update, notify, onOpenCase, onEdit, onAdd, onEditRow, onDeleteRow, onDeleteCase, onDownload, onReload }) {
  const [tab, setTab] = useState('overview');
  const [levelFilter, setLevelFilter] = useState('all');
  const [taskView, setTaskView] = useState('todo');
  const [dialog, setDialog] = useState(null);
  const [journal, setJournal] = useState({ kind: 'appel', text: '' });
  const [reference, setReference] = useState({ title: '', note: '' });

  const level = caseLevel(dossier);
  const stage = caseStage(dossier);
  const closed = stage === 'clos';
  const ofCase = key => (data[key] || []).filter(row => row.dossier === dossier.id);
  const inLevel = row => levelFilter === 'all' || itemLevel(row, dossier) === levelFilter;
  const byNewest = (a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || ''));

  const hearings = ofCase('audiences').sort((a, b) => (b.date + (b.heure || '')).localeCompare(a.date + (a.heure || '')));
  const tasks = ofCase('tasks').sort((a, b) => Number(a.statut === 'مكتملة') - Number(b.statut === 'مكتملة') || (a.date || '9').localeCompare(b.date || '9'));
  const documents = ofCase('documents').sort(byNewest);
  const invoices = ofCase('factures').sort(byNewest);
  const expenses = ofCase('expenses').sort(byNewest);
  const judgments = ofCase('judgments').sort(byNewest);
  const notes = ofCase('notes').sort(byNewest);
  const motions = ofCase('motions').sort(byNewest);
  const steps = ofCase('steps').sort(byNewest);
  const activities = ofCase('activities').sort((a, b) => b.at.localeCompare(a.at));
  const refs = ofCase('legalRefs').sort(byNewest);
  const children = data.dossiers.filter(row => row.parent === dossier.id);
  const parent = data.dossiers.find(row => row.id === dossier.parent);
  const client = data.clients.find(row => row.nom === dossier.client);
  const nextHearing = [...hearings].reverse().find(row => row.date >= today && row.statut !== 'Annulée');
  const openTasks = tasks.filter(row => row.statut !== 'مكتملة');
  const taskGroups = {
    todo: openTasks.filter(row => !row.date || row.date >= today),
    late: openTasks.filter(row => row.date && row.date < today),
    done: tasks.filter(row => row.statut === 'مكتملة'),
  };
  const invoiced = invoices.filter(billable).reduce((sum, row) => sum + Number(row.montant || 0), 0);
  const paid = invoices.filter(billable).reduce((sum, row) => sum + Number(row.paye || 0), 0);
  const spent = expenses.reduce((sum, row) => sum + Number(row.montant || 0), 0);
  const parties = adversaries(dossier);
  const theirRole = dossier.adversaireRole || opposingRole(dossier.clientRole);
  const daysToHearing = nextHearing ? Math.round((new Date(nextHearing.date + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000) : null;
  const addHearing = () => onAdd('audiences', preset({ tribunal: dossier.tribunal || '', responsable: dossier.responsable || '' }));

  const activity = (text, kind = 'systeme', caseId = dossier.id) => ({ id: newId('ACT'), dossier: caseId, kind, text, at: new Date().toISOString() });
  const patch = (changes, logText) => update(previous => ({
    ...previous,
    dossiers: previous.dossiers.map(row => row.id === dossier.id ? { ...row, ...changes } : row),
    activities: logText ? [activity(logText), ...(previous.activities || [])] : previous.activities,
  }));
  const insert = (key, record, logText) => update(previous => ({
    ...previous,
    [key]: [{ dossier: dossier.id, createdAt: new Date().toISOString(), ...record, id: newId(key.slice(0, 3).toUpperCase()) }, ...(previous[key] || [])],
    activities: logText ? [activity(logText), ...(previous.activities || [])] : previous.activities,
  }));
  const drop = (key, row) => {
    if (!window.confirm('هل تريد حذف هذا العنصر؟')) return;
    update(previous => ({ ...previous, [key]: previous[key].filter(item => item.id !== row.id) }));
  };

  function createSubCase(kind) {
    const nextLevel = kind === 'appel' || kind === 'cassation' ? kind : level;
    const court = kind === 'appel' ? dossier.appealCourt || '' : kind === 'cassation' ? 'محكمة النقض' : dossier.tribunal;
    const record = {
      id: newId('DOS'), parent: dossier.id, objet: dossier.objet, description: dossier.description || '', client: dossier.client,
      type: dossier.type, responsable: dossier.responsable, clientRole: dossier.clientRole, adversaire: dossier.adversaire,
      adversaireRole: dossier.adversaireRole, honoraires: '', tribunal: court, appealCourt: kind === 'appel' ? '' : dossier.appealCourt,
      level: nextLevel, stage: kind === 'execution' ? 'execution' : 'requete', fileStatus: kind === 'execution' ? 'execution' : 'preparation',
      statut: 'En cours', ouverture: today, prochaine: '', reference: '',
    };
    const name = label(subKinds, kind);
    update(previous => ({
      ...previous,
      dossiers: [record, ...previous.dossiers.map(row => row.id === dossier.id && (kind === 'appel' || kind === 'cassation') ? { ...row, stage: 'recours' } : row)],
      activities: [activity(`إنشاء ملف فرعي (${name}): ${record.id}`), activity(`ملف فرعي (${name}) من الملف ${dossier.id}`, 'systeme', record.id), ...(previous.activities || [])],
    }));
    notify('تم إنشاء الملف الفرعي. أكمل معلوماته.');
    onOpenCase(record.id);
    onEdit(record);
  }

  function remindClient() {
    if (!nextHearing) return;
    const text = `السلام عليكم ${dossier.client}،\nنذكركم بجلسة ملفكم «${dossier.objet}» يوم ${formatDay(nextHearing.date)}${nextHearing.heure ? ' على الساعة ' + nextHearing.heure : ''} بـ${nextHearing.tribunal || dossier.tribunal || 'المحكمة'}.`;
    const link = whatsappLink(client?.telephone, text);
    if (!link) return notify('لا يوجد رقم هاتف لهذا الموكل.');
    window.open(link, '_blank', 'noopener');
    insert('activities', { kind: 'whatsapp', text: 'تذكير الموكل بالجلسة عبر واتساب', at: new Date().toISOString() });
  }

  const dialogs = {
    judgment: {
      title: 'تسجيل حكم',
      fields: [['date', 'تاريخ الحكم', 'date', null, true], ['outcome', 'منطوق الحكم', 'select', outcomes, true], ['tribunal', 'المحكمة'],
        ['number', 'رقم الحكم'], ['summary', 'المنطوق', 'textarea']],
      initial: { date: today, outcome: 'favorable', tribunal: dossier.tribunal || '' },
      submit: values => {
        insert('judgments', { ...values, level }, `تسجيل حكم: ${label(outcomes, values.outcome)}`);
        patch({ stage: 'jugement', fileStatus: 'juge' });
      },
    },
    exec: {
      title: 'الانتقال إلى التنفيذ',
      fields: [['executionNo', 'رقم ملف التنفيذ'], ['executionDate', 'تاريخ فتح ملف التنفيذ', 'date']],
      initial: { executionNo: dossier.executionNo || '', executionDate: today },
      submit: values => patch({ ...values, stage: 'execution', fileStatus: 'execution' }, `الانتقال إلى التنفيذ${values.executionNo ? ' — ملف ' + values.executionNo : ''}`),
    },
    close: {
      title: 'إغلاق الملف',
      fields: [['closedAt', 'تاريخ الإغلاق', 'date', null, true], ['result', 'النتيجة', 'select', outcomes], ['closeReason', 'سبب الإغلاق', 'textarea']],
      initial: { closedAt: today, result: judgments[0]?.outcome || '' },
      submit: values => patch({ ...values, stage: 'clos', statut: 'Clôturé', fileStatus: 'archive' }, 'إغلاق الملف'),
    },
    subcase: {
      title: 'ملف فرعي جديد',
      fields: [['kind', 'نوع الملف الفرعي', 'select', subKinds, true]],
      initial: { kind: level === 'premiere_instance' ? 'appel' : level === 'appel' ? 'cassation' : 'execution' },
      submit: values => createSubCase(values.kind),
    },
    step: {
      title: 'إضافة مرحلة',
      fields: [['date', 'التاريخ', 'date', null, true], ['title', 'المرحلة', 'text', null, true], ['description', 'الوصف', 'textarea']],
      initial: { date: today },
      submit: values => insert('steps', { ...values, level }, `مرحلة: ${values.title}`),
    },
  };
  const current = dialog && dialogs[dialog];

  const tabs = [
    ['overview', 'ملخص'], ...(serverMode ? [['procedures', 'المساطر والآجال']] : []), ['subcases', 'الملفات الفرعية', children.length], ['hearings', 'الجلسات', hearings.filter(inLevel).length],
    ['tasks', 'الإجراءات', openTasks.filter(inLevel).length], ['steps', 'المسار', steps.length], ['judgments', 'الأحكام', judgments.length],
    ['documents', 'الوثائق', documents.filter(inLevel).length], ['expenses', 'المحاسبة', expenses.filter(inLevel).length],
    ['invoices', 'الفوترة', invoices.length], ['notes', 'ملاحظات', notes.filter(inLevel).length], ['motions', 'ملتمسات', motions.filter(inLevel).length],
    ['journal', 'السجل'], ['legal', 'المراجع القانونية', refs.length],
  ];
  const rowActions = (section, row) => <div className="row-actions">
    <button aria-label="تعديل" onClick={() => onEditRow(section, row)}><Pencil size={15}/></button>
    <button aria-label="حذف" onClick={() => onDeleteRow(section, row)}><Trash2 size={15}/></button>
  </div>;
  const addButton = (text, onClick) => <button className="primary dd-add" onClick={onClick}><Plus size={16}/> {text}</button>;
  const preset = extra => ({ dossier: dossier.id, level, ...extra });

  const info = [
    ['الموكل', <>{dossier.client || '—'}{client?.telephone && <small> · <bdi dir="ltr">{client.telephone}</bdi></small>}</>],
    ['صفة الموكل في الملف', label(clientRoles, dossier.clientRole)],
    ['أطراف النزاع', parties.length ? parties.map((name, index) => <span key={index} className="dd-party"><bdi>{name}</bdi>{theirRole && <small> ({label(clientRoles, theirRole)})</small>}</span>) : '—', 'wide'],
    ['المحكمة الابتدائية', dossier.tribunal], ['محكمة الاستئناف', dossier.appealCourt], ['الغرفة', dossier.chamber],
    ['رقم الملف', dossier.reference && <bdi dir="ltr">{dossier.reference}</bdi>], ['القاضي المقرر', dossier.judge],
    ['مرجعنا', <bdi dir="ltr">{dossier.code || dossier.id}</bdi>], ['مرجعهم', dossier.theirRef], ['مرجع الأرشيف', dossier.archiveRef],
    ['المكلفون', dossier.responsable], ['تاريخ الفتح', formatDay(dossier.ouverture)],
    ['الأتعاب المتفق عليها', dossier.honoraires ? money(dossier.honoraires) : ''],
    ...(dossier.executionNo ? [['رقم ملف التنفيذ', <bdi dir="ltr">{dossier.executionNo}</bdi>]] : []),
  ];
  const chain = [parent, dossier, ...children].filter(Boolean);

  return <section className="case-workspace dd" lang="ar" dir="rtl">
    <div className="dd-head">
      <div className="dd-title">
        <div className="dd-meta">
          <Badge tone="level">{label(levels, level)}</Badge>
          {dossier.type && <Badge>{typeLabel(settings, dossier.type)}</Badge>}
          {dossier.statut && <Badge>{statusLabel(settings, dossier.statut)}</Badge>}
          <span className="dd-ourref">مرجعنا <bdi dir="ltr">{dossier.code || dossier.id}</bdi></span>
        </div>
        <h1 dir="auto">{dossier.objet || '—'}</h1>
        <p className="dd-parties">
          <b>{dossier.client || '—'}</b>{dossier.clientRole && <small> ({label(clientRoles, dossier.clientRole)})</small>}
          <span className="dd-versus">في مواجهة</span>
          {parties.length ? parties.map((name, index) => <span key={index}>{index > 0 && '، '}<bdi>{name}</bdi></span>) : '—'}{parties.length > 0 && theirRole && <small> ({label(clientRoles, theirRole)})</small>}
        </p>
      </div>
      <div className="dd-actions">
        {!closed && <button className="primary" onClick={addHearing}><CalendarDays size={17}/> إضافة جلسة</button>}
        <button className="outline" onClick={() => onEdit(dossier)}><Pencil size={16}/> تعديل</button>
        {!closed && <button className="outline" onClick={() => setDialog('judgment')}><Gavel size={16}/> تسجيل حكم</button>}
        {!closed && level === 'premiere_instance' && judgments.length > 0 && <button className="outline" onClick={() => createSubCase('appel')}><GitBranch size={16}/> الطعن بالاستئناف</button>}
        {!closed && level === 'appel' && judgments.length > 0 && <button className="outline" onClick={() => createSubCase('cassation')}><Scale size={16}/> الطعن بالنقض</button>}
        {!closed && judgments.length > 0 && stage !== 'execution' && <button className="outline" onClick={() => setDialog('exec')}><Hammer size={16}/> الانتقال إلى التنفيذ</button>}
        {closed ? <button className="outline" onClick={() => patch({ stage: 'instruction', statut: 'En cours', fileStatus: 'audience', closedAt: '', closeReason: '', result: '' }, 'إعادة فتح الملف')}><Unlock size={16}/> إعادة الفتح</button>
          : <button className="outline" onClick={() => setDialog('close')}><Lock size={16}/> إغلاق الملف</button>}
        <button className="danger dd-delete" aria-label="حذف الملف" onClick={() => onDeleteCase(dossier)}><Trash2 size={16}/></button>
      </div>
    </div>

    <dl className="keyfacts" aria-label="المعلومات الأساسية للملف">
      <div className="keyfact"><dt><Hash size={15} aria-hidden="true"/> رقم الملف بالمحكمة</dt>
        <dd><span className="keyfact-value"><bdi dir="ltr">{dossier.reference || '—'}</bdi></span><span className="keyfact-sub">{dossier.tribunal || 'المحكمة غير محددة'}</span></dd></div>
      <div className="keyfact"><dt><User size={15} aria-hidden="true"/> الموكل</dt>
        <dd><span className="keyfact-value" dir="auto">{dossier.client || '—'}</span><span className="keyfact-sub">{label(clientRoles, dossier.clientRole)}{client?.telephone && <> · <bdi dir="ltr">{client.telephone}</bdi></>}</span></dd></div>
      <div className="keyfact"><dt><FileText size={15} aria-hidden="true"/> وضعية الملف</dt>
        <dd><select aria-label="وضعية الملف" className="dd-status" value={dossier.fileStatus || ''} onChange={event => patch({ fileStatus: event.target.value }, `وضعية الملف: ${label(fileStatuses, event.target.value)}`)}>
          {!dossier.fileStatus && <option value="">غير محددة</option>}
          {fileStatuses.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select><span className="keyfact-sub">{label(stages, stage)}</span></dd></div>
      <div className="keyfact" data-tone="hearing" data-soon={daysToHearing !== null && daysToHearing <= 7}><dt><CalendarDays size={15} aria-hidden="true"/> الجلسة المقبلة</dt>
        <dd>{nextHearing ? <><span className="keyfact-value"><bdi dir="ltr">{formatDay(nextHearing.date)}</bdi>{nextHearing.heure && <> · <bdi dir="ltr">{nextHearing.heure}</bdi></>}</span>
          <span className="keyfact-sub">{daysToHearing === 0 ? 'اليوم' : daysToHearing === 1 ? 'غدا' : `بعد ${daysToHearing} يوما`}{(nextHearing.tribunal || dossier.tribunal) && ` · ${nextHearing.tribunal || dossier.tribunal}`}</span></>
          : <><span className="keyfact-value">لا توجد جلسة مبرمجة</span>{!closed && <button className="dd-link" onClick={addHearing}><Plus size={14}/> برمجة جلسة</button>}</>}</dd></div>
      <div className="keyfact"><dt><UserCheck size={15} aria-hidden="true"/> المحامي المسؤول</dt>
        <dd><span className="keyfact-value" dir="auto">{dossier.responsable || '—'}</span>{dossier.judge && <span className="keyfact-sub">القاضي المقرر: {dossier.judge}</span>}</dd></div>
    </dl>

    {closed && <div className="dd-closed"><Lock size={16}/> ملف مغلق — {formatDay(dossier.closedAt)}{dossier.closeReason && ` · ${dossier.closeReason}`} {dossier.result && <Badge tone={dossier.result}>{label(outcomes, dossier.result)}</Badge>}</div>}

    <nav className="dd-tabs" role="tablist" aria-label="أقسام الملف">
      {tabs.map(([id, name, count]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
        {name}{count > 0 && <span>{count}</span>}
      </button>)}
    </nav>

    {levelFiltered.includes(tab) && <div className="dd-levels" role="group" aria-label="الدرجة">
      {[['all', 'الكل'], ...levels].map(([id, name]) => <button key={id} aria-pressed={levelFilter === id} onClick={() => setLevelFilter(id)}>{name}</button>)}
    </div>}

    {tab === 'overview' && <div className="dd-overview">
      <div className="dd-main">
        <Card title="معلومات الملف">
          <dl className="dd-info">{info.map(([term, value, wide]) => <div key={term} className={wide ? 'wide' : ''}><dt>{term}</dt><dd>{value || '—'}</dd></div>)}</dl>
          {dossier.description && <p className="dd-description" dir="auto">{dossier.description}</p>}
        </Card>
        <Card title="مرحلة التقاضي">
          <ol className="dd-stages">{stages.map(([id, name], index) => {
            const position = stages.findIndex(([key]) => key === stage);
            return <li key={id} data-state={index < position ? 'done' : index === position ? 'current' : 'next'}>
              <button disabled={closed || id === 'clos'} onClick={() => patch({ stage: id }, `مرحلة التقاضي: ${name}`)}>
                <i>{index < position ? <Check size={12}/> : index + 1}</i><span>{name}</span>
              </button>
            </li>;
          })}</ol>
        </Card>
        {chain.length > 1 && <Card title="تفاصيل المراحل" icon={GitBranch}>
          <div className="dd-chain">{chain.map(row => <button key={row.id} className="dd-level-card" aria-current={row.id === dossier.id} onClick={() => row.id !== dossier.id && onOpenCase(row.id)}>
            <b>{label(levels, caseLevel(row))}{row.id === dossier.parent && <small> · الملف الأصلي</small>}</b>
            {row.tribunal && <span>{row.tribunal}</span>}
            {row.reference && <span>رقم الملف : <bdi dir="ltr">{row.reference}</bdi></span>}
            {row.judge && <span>{caseLevel(row) === 'cassation' ? 'المستشار المقرر' : 'القاضي المقرر'} : {row.judge}</span>}
            <small>{label(stages, caseStage(row))}</small>
          </button>)}</div>
        </Card>}
        <Card title="النشاط الأخير" action={activities.length > 4 && <button className="dd-link" onClick={() => setTab('journal')}>عرض الكل</button>}>
          {activities.length ? <ul className="dd-feed">{activities.slice(0, 4).map(row => <li key={row.id}>
            <Badge>{label(activityKinds, row.kind)}</Badge><span dir="auto">{row.text}</span><small>{formatMoment(row.at)}</small>
          </li>)}</ul> : <Empty>لا يوجد نشاط مسجل بعد.</Empty>}
        </Card>
      </div>
      <aside className="dd-side">
        <Card title="الجلسة المقبلة" icon={CalendarDays}>
          {nextHearing ? <div className="dd-next">
            <strong>{formatDay(nextHearing.date)}{nextHearing.heure && <> · <bdi dir="ltr">{nextHearing.heure}</bdi></>}</strong>
            <span>{nextHearing.hearingType || nextHearing.objet}</span>
            <span>{nextHearing.tribunal}{nextHearing.salle && ` · القاعة ${nextHearing.salle}`}</span>
            <button className="outline" onClick={remindClient}><MessageCircle size={15}/> تذكير الموكل</button>
          </div> : <Empty>لا توجد جلسة مبرمجة.</Empty>}
          {!closed && addButton('إضافة جلسة', addHearing)}
        </Card>
        {serverMode && <Card title="آجال الطعن" icon={Gavel}>
          <EcheancesApercu dossierId={dossier.id} today={today} onOpen={() => setTab('procedures')}/>
        </Card>}
        <Card title={serverMode ? 'إجراءات للمتابعة (هذا الجهاز)' : 'آجال قانونية للمراقبة'} icon={FileText}>
          {openTasks.length ? <ul className="dd-deadlines">{openTasks.slice(0, 5).map(row => <li key={row.id} data-late={row.date && row.date < today}>
            <span dir="auto">{row.objet}</span><bdi>{formatDay(row.date)}</bdi>
          </li>)}</ul> : <Empty>لا توجد آجال مفتوحة.</Empty>}
          {addButton('إضافة إجراء', () => onAdd('tasks', preset()))}
        </Card>
        <Card title="الأتعاب والمصاريف" icon={Receipt}>
          <dl className="dd-money">
            <div><dt>الأتعاب المتفق عليها</dt><dd>{money(dossier.honoraires)}</dd></div>
            <div><dt>المفوتر</dt><dd>{money(invoiced)}</dd></div>
            <div><dt>المؤدى</dt><dd>{money(paid)}</dd></div>
            <div data-tone={invoiced - paid > 0 ? 'due' : ''}><dt>الباقي</dt><dd>{money(invoiced - paid)}</dd></div>
            <div><dt>المصاريف</dt><dd>{money(spent)}</dd></div>
          </dl>
        </Card>
      </aside>
    </div>}

    {tab === 'procedures' && serverMode && <Judiciaire dossier={dossier} data={data} today={today} notify={notify} onChanged={onReload}/>}

    {tab === 'subcases' && <Card title="الملفات الفرعية" action={addButton('ملف فرعي جديد', () => setDialog('subcase'))}>
      <p className="dd-hint">استئناف أو نقض أو تنفيذ أو مسطرة موازية: أنشئ ملفا فرعيا يأخذ نفس الأطراف.</p>
      {parent && <button className="dd-row-link" onClick={() => onOpenCase(parent.id)}><span>الملف الأصلي : <bdi>{parent.id}</bdi> — {parent.objet}</span><Badge tone="level">{label(levels, caseLevel(parent))}</Badge></button>}
      {children.map(row => <button key={row.id} className="dd-row-link" onClick={() => onOpenCase(row.id)}>
        <span><bdi>{row.code || row.id}</bdi> — {row.objet}</span><Badge tone="level">{label(levels, caseLevel(row))} · {label(stages, caseStage(row))}</Badge>
      </button>)}
      {!children.length && <Empty>لا توجد ملفات فرعية.</Empty>}
    </Card>}

    {tab === 'hearings' && <Card title="الجلسات" action={addButton('إضافة جلسة', () => onAdd('audiences', preset({ tribunal: dossier.tribunal || '', responsable: dossier.responsable || '' })))}>
      <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>النوع</th><th>المحكمة</th><th>الحالة</th><th>القرار / النتيجة</th><th>المكلف بالجلسة</th><th></th></tr></thead>
        <tbody>{hearings.filter(inLevel).map(row => <tr key={row.id} data-upcoming={row.date >= today}>
          <td><bdi>{formatDay(row.date)}</bdi> {row.heure && <small dir="ltr">{row.heure}</small>}</td>
          <td>{row.hearingType || row.objet || '—'}</td><td>{row.tribunal || '—'}{row.salle && <small> · {row.salle}</small>}</td>
          <td><Badge tone={row.statut}>{({ Programmée: 'مبرمجة', Reportée: 'مؤجلة', Tenue: 'منعقدة', Annulée: 'ملغاة' })[row.statut] || row.statut}</Badge></td>
          <td dir="auto">{row.resultat || row.notes || '—'}</td><td>{row.responsable || '—'}</td><td>{rowActions('audiences', row)}</td>
        </tr>)}</tbody></table>
        {!hearings.filter(inLevel).length && <Empty>لا توجد جلسات.</Empty>}</div>
    </Card>}

    {tab === 'tasks' && <Card title="الإجراءات والمهام والآجال" action={addButton('إضافة إجراء', () => onAdd('tasks', preset()))}>
      <div className="dd-levels" role="group" aria-label="حالة الإجراءات">
        {[['todo', 'المفتوحة'], ['late', 'متأخر'], ['done', 'المنجزة']].map(([id, name]) => <button key={id} aria-pressed={taskView === id} onClick={() => setTaskView(id)}>{name} ({taskGroups[id].filter(inLevel).length})</button>)}
      </div>
      {taskGroups[taskView].filter(inLevel).map(row => <div className="dd-task" key={row.id} data-late={taskView === 'late'}>
        <input type="checkbox" aria-label="منجز" checked={row.statut === 'مكتملة'} onChange={event => update(previous => ({
          ...previous, tasks: previous.tasks.map(item => item.id === row.id ? { ...item, statut: event.target.checked ? 'مكتملة' : 'نشطة' } : item),
        }))}/>
        <div><b dir="auto">{row.objet}</b>{row.notes && <small dir="auto">{row.notes}</small>}</div>
        <bdi>{formatDay(row.date)}</bdi>{rowActions('tasks', row)}
      </div>)}
      {!taskGroups[taskView].filter(inLevel).length && <Empty>لا توجد إجراءات.</Empty>}
    </Card>}

    {tab === 'steps' && <Card title="المسار الإجرائي" action={addButton('إضافة مرحلة', () => setDialog('step'))}>
      {steps.length ? <ol className="dd-timeline">{steps.map(row => <li key={row.id}>
        <bdi>{formatDay(row.date)}</bdi><div><b dir="auto">{row.title}</b>{row.description && <p dir="auto">{row.description}</p>}</div>
        <button className="dd-icon" aria-label="حذف" onClick={() => drop('steps', row)}><Trash2 size={15}/></button>
      </li>)}</ol> : <Empty>لا توجد مراحل مسجلة.</Empty>}
    </Card>}

    {tab === 'judgments' && <Card title="الأحكام" action={!closed && addButton('تسجيل حكم', () => setDialog('judgment'))}>
      {judgments.length ? judgments.map(row => <article className="dd-judgment" key={row.id}>
        <header><Gavel size={16}/><b>{formatDay(row.date)}</b><Badge tone="level">{label(levels, row.level)}</Badge><Badge tone={row.outcome}>{label(outcomes, row.outcome)}</Badge>
          <button className="dd-icon" aria-label="حذف" onClick={() => drop('judgments', row)}><Trash2 size={15}/></button></header>
        {(row.tribunal || row.number) && <small>{row.tribunal}{row.number && <> · حكم عدد <bdi dir="ltr">{row.number}</bdi></>}</small>}
        {row.summary && <p dir="auto">{row.summary}</p>}
      </article>) : <Empty>لم يسجل أي حكم بعد.</Empty>}
    </Card>}

    {tab === 'documents' && <Card title="الوثائق" action={addButton('إضافة وثيقة', () => onAdd('documents', preset()))}>
      <div className="table-wrap"><table><thead><tr><th>اسم الوثيقة</th><th>الفئة</th><th>التاريخ</th><th>المرفق</th><th></th></tr></thead>
        <tbody>{documents.filter(inLevel).map(row => <tr key={row.id}>
          <td dir="auto">{row.nom}{row.prive && <Badge tone="private">سري</Badge>}</td><td>{row.categorie}</td><td><bdi>{formatDay(row.date)}</bdi></td>
          <td>{row.fileName ? <button className="dd-link" onClick={() => onDownload(row)}><Download size={14}/> {row.fileName}</button> : '—'}</td>
          <td>{rowActions('documents', row)}</td>
        </tr>)}</tbody></table>
        {!documents.filter(inLevel).length && <Empty>لا توجد وثائق.</Empty>}</div>
    </Card>}

    {tab === 'expenses' && <Card title="المحاسبة — المصاريف" action={addButton('إضافة عملية', () => onAdd('expenses', preset()))}>
      <p className="dd-total">إجمالي المصاريف : <b>{money(expenses.filter(inLevel).reduce((sum, row) => sum + Number(row.montant || 0), 0))}</b></p>
      <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>الفئة</th><th>الوصف</th><th>المبلغ</th><th></th></tr></thead>
        <tbody>{expenses.filter(inLevel).map(row => <tr key={row.id}><td><bdi>{formatDay(row.date)}</bdi></td><td>{row.categorie}</td>
          <td dir="auto">{row.description || row.supplier || '—'}</td><td>{money(row.montant)}</td><td>{rowActions('expenses', row)}</td></tr>)}</tbody></table>
        {!expenses.filter(inLevel).length && <Empty>لا توجد مصاريف.</Empty>}</div>
    </Card>}

    {tab === 'invoices' && <Card title="الفوترة" action={addButton('فاتورة جديدة', () => onAdd('factures', preset({ client: dossier.client })))}>
      <div className="dd-kpis"><div><span>المفوتر</span><b>{money(invoiced)}</b></div><div><span>المؤدى</span><b>{money(paid)}</b></div><div data-tone="due"><span>لم تؤد بعد</span><b>{money(invoiced - paid)}</b></div></div>
      <div className="table-wrap"><table><thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الحالة</th><th>المبلغ</th><th>المؤدى</th><th>الاستحقاق</th><th></th></tr></thead>
        <tbody>{invoices.map(row => <tr key={row.id}><td><bdi>{row.numero || row.id}</bdi></td><td><bdi>{formatDay(row.date)}</bdi></td>
          <td><Badge tone={Number(row.paye) >= Number(row.montant) ? 'favorable' : row.echeance && row.echeance < today ? 'defavorable' : ''}>{row.invoiceStatus || 'صادرة'}</Badge></td>
          <td>{money(row.montant)}</td><td>{money(row.paye)}</td><td><bdi>{formatDay(row.echeance)}</bdi></td><td>{rowActions('factures', row)}</td></tr>)}</tbody></table>
        {!invoices.length && <Empty>لا توجد فواتير.</Empty>}</div>
    </Card>}

    {tab === 'notes' && <Entries title="ملاحظات" dossier={dossier} rows={notes.filter(inLevel)} placeholder="اكتب ملاحظة…"
      onAdd={body => insert('notes', { body, level: levelFilter === 'all' ? level : levelFilter })} onDelete={row => drop('notes', row)}/>}
    {tab === 'motions' && <Entries title="ملتمسات" dossier={dossier} rows={motions.filter(inLevel)} placeholder="اكتب ملتمسا…"
      onAdd={body => insert('motions', { body, level: levelFilter === 'all' ? level : levelFilter }, 'إضافة ملتمس')} onDelete={row => drop('motions', row)}/>}

    {tab === 'journal' && <Card title="سجل النشاط">
      <form className="dd-compose dd-journal" onSubmit={event => {
        event.preventDefault();
        if (!journal.text.trim()) return;
        insert('activities', { kind: journal.kind, text: journal.text.trim(), at: new Date().toISOString() });
        setJournal(previous => ({ ...previous, text: '' }));
      }}>
        <select aria-label="نوع النشاط" value={journal.kind} onChange={event => setJournal(previous => ({ ...previous, kind: event.target.value }))}>
          {activityKinds.filter(([id]) => id !== 'systeme').map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <input dir="auto" aria-label="وصف النشاط" placeholder="مكالمة مع الموكل، بريد للخصم…" value={journal.text} onChange={event => setJournal(previous => ({ ...previous, text: event.target.value }))}/>
        <button className="primary" disabled={!journal.text.trim()}><Plus size={16}/> إضافة</button>
      </form>
      {activities.length ? <ul className="dd-feed">{activities.map(row => <li key={row.id}>
        <Badge tone={row.kind === 'systeme' ? '' : 'level'}>{label(activityKinds, row.kind)}</Badge><span dir="auto">{row.text}</span><small>{formatMoment(row.at)}</small>
      </li>)}</ul> : <Empty>لا يوجد نشاط مسجل بعد.</Empty>}
    </Card>}

    {tab === 'legal' && <Card title="المراجع القانونية" icon={BookOpen}>
      <p className="dd-hint">أضف المواد القانونية والقرارات التي يستند إليها هذا الملف، مثال: المادة 26 من القانون 49.16.</p>
      <form className="dd-compose dd-journal" onSubmit={event => {
        event.preventDefault();
        if (!reference.title.trim()) return;
        insert('legalRefs', { title: reference.title.trim(), note: reference.note.trim() });
        setReference({ title: '', note: '' });
      }}>
        <input dir="auto" aria-label="المرجع" placeholder="المرجع (مادة، قانون، قرار…)" value={reference.title} onChange={event => setReference(previous => ({ ...previous, title: event.target.value }))}/>
        <input dir="auto" aria-label="ملاحظة" placeholder="لماذا هذا المرجع؟" value={reference.note} onChange={event => setReference(previous => ({ ...previous, note: event.target.value }))}/>
        <button className="primary" disabled={!reference.title.trim()}><Plus size={16}/> إضافة</button>
      </form>
      {refs.length ? refs.map(row => <div className="dd-entry" key={row.id}>
        <p dir="auto"><b>{row.title}</b>{row.note && <><br/>{row.note}</>}</p>
        <button className="dd-icon" aria-label="نسخ المرجع" onClick={() => navigator.clipboard?.writeText(row.title).then(() => notify('تم نسخ المرجع'), () => notify('تعذر النسخ'))}><Copy size={15}/></button>
        <button className="dd-icon" aria-label="حذف" onClick={() => drop('legalRefs', row)}><Trash2 size={15}/></button>
      </div>) : <Empty>لا توجد مراجع بعد.</Empty>}
    </Card>}

    {current && <Dialog title={current.title} fields={current.fields} initial={current.initial} onClose={() => setDialog(null)}
      onSubmit={values => { setDialog(null); if (dialog !== 'subcase') notify('تم الحفظ.'); current.submit(values); }}/>}
  </section>;
}
