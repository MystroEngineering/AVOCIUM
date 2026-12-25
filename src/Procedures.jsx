import { useState } from 'react';
import { AlarmClock, ClipboardList, History, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { formatDate } from './i18n.js';
import { isOpenTask } from './office.js';
import { label, levels } from './caseModel.js';
import { RULES } from './deadlines.js';
import { priorities, proKindLabel, proLinkKinds, procedureStateLabel, procedureStates } from './professionals.js';

const days = (today, date) => Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000);
const split = text => String(text || '').split(/[,،]/).map(part => part.trim()).filter(Boolean);
const tone = { 'نشطة': 'waiting', 'قيد الإنجاز': 'progress', 'مكتملة': 'done', 'ملغاة': 'cancelled' };

/**
 * « الإجراءات » (modèle Massattir) : procédures et tâches du cabinet par état, retards, délais légaux
 * et dernières étapes des dossiers ; filtres par membre, juridiction, professionnel et période.
 */
export default function Procedures({ data, today, onAdd, onEdit, onStatus, onDelete, onOpenCase, onOpenDelais }) {
  const [tab, setTab] = useState('all');
  const [filters, setFilters] = useState({ member: '', appeal: '', court: '', pro: '', from: '', to: '' });
  const set = key => event => setFilters({ ...filters, [key]: event.target.value });
  const caseOf = id => data.dossiers.find(row => row.id === id);
  const proOf = id => (data.professionals || []).find(row => row.id === id);
  const tasks = data.tasks || [];
  const members = [...new Set(tasks.flatMap(row => split(row.responsable)))].sort((a, b) => a.localeCompare(b, 'ar'));
  const appeals = [...new Set(data.dossiers.map(row => row.appealCourt).filter(Boolean))];
  const courts = [...new Set(data.dossiers.filter(row => !filters.appeal || row.appealCourt === filters.appeal).map(row => row.tribunal).filter(Boolean))];
  const late = row => isOpenTask(row) && row.date && row.date < today;
  const filtered = tasks.filter(row => {
    const dossier = caseOf(row.dossier);
    return (!filters.member || split(row.responsable).includes(filters.member)) && (!filters.appeal || dossier?.appealCourt === filters.appeal)
      && (!filters.court || dossier?.tribunal === filters.court) && (!filters.pro || row.proKind === filters.pro)
      && (!filters.from || (row.date || '') >= filters.from) && (!filters.to || (row.date || '9') <= filters.to);
  });
  const tests = { all: () => true, late, deadlines: row => isOpenTask(row) && row.kind === 'delai',
    ...Object.fromEntries(procedureStates.map(([id]) => [id, row => row.statut === id])) };
  const recourse = (data.delais || []).filter(row => row.statut === 'A faire' && row.echeance);
  const rows = tab === 'timeline' ? [] : filtered.filter(tests[tab]).sort((a, b) => Number(!isOpenTask(a)) - Number(!isOpenTask(b)) || (a.date || '9').localeCompare(b.date || '9'));
  const count = id => filtered.filter(tests[id]).length + (id === 'deadlines' ? recourse.length : 0);
  const tabs = [['all', 'الكل'], ...procedureStates, ['late', 'متأخر'], ['deadlines', 'الآجال القانونية'], ['timeline', 'آخر الإجراءات']];

  // Dernières étapes : résultats d'audience, procédures terminées et journal des dossiers.
  const timeline = tab !== 'timeline' ? [] : [
    ...data.audiences.filter(row => row.resultat && row.date <= today).map(row => ({ id: `a-${row.id}`, date: row.date, label: row.objet || 'جلسة', detail: row.resultat, dossier: row.dossier, source: 'جلسة' })),
    ...tasks.filter(row => row.statut === 'مكتملة').map(row => ({ id: `t-${row.id}`, date: row.doneAt || row.date || '', label: row.objet, detail: row.notes || '', dossier: row.dossier, source: 'إجراء' })),
    ...(data.activities || []).filter(row => row.kind !== 'systeme').map(row => ({ id: `j-${row.id}`, date: String(row.at || '').slice(0, 10), label: row.text, detail: '', dossier: row.dossier, source: 'السجل' })),
  ].filter(row => row.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);

  const CaseLine = ({ id }) => { const dossier = caseOf(id); if (!dossier) return null; return <>
    <button className="link" onClick={() => onOpenCase(id)}><bdi dir="ltr">{dossier.code || dossier.id}</bdi>{dossier.client ? ` · ${dossier.client}` : ''}</button>
    {dossier.reference && <span className="proc-level"><b>{label(levels, dossier.level || 'premiere_instance')}: </b><bdi dir="ltr">{dossier.reference}</bdi>{dossier.tribunal && <span className="case-muted"> · {dossier.tribunal}</span>}</span>}
  </>; };

  return <div className="content procedures-page">
    <div className="page-heading"><div><h1>الإجراءات</h1><p>{tasks.filter(isOpenTask).length} إجراء مفتوح</p></div>
      <button className="primary" onClick={() => onAdd({})}><Plus size={18}/> إضافة إجراء</button></div>
    <nav className="dd-tabs" role="tablist" aria-label="حالة الإجراء">
      {tabs.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} data-late={id === 'late' && count('late') > 0} onClick={() => setTab(id)}>
        {name}{id !== 'timeline' && <span>{count(id)}</span>}</button>)}
    </nav>
    {tab !== 'timeline' && <div className="case-filters-row">
      <select aria-label="المكلف" value={filters.member} onChange={set('member')}><option value="">كل الأعضاء</option>{members.map(name => <option key={name}>{name}</option>)}</select>
      <select aria-label="محكمة الاستئناف" value={filters.appeal} onChange={event => setFilters({ ...filters, appeal: event.target.value, court: '' })}><option value="">محكمة الاستئناف</option>{appeals.map(name => <option key={name}>{name}</option>)}</select>
      <select aria-label="المحكمة الابتدائية" value={filters.court} onChange={set('court')}><option value="">المحكمة الابتدائية</option>{courts.map(name => <option key={name}>{name}</option>)}</select>
      <select aria-label="المهني القضائي" value={filters.pro} onChange={set('pro')}><option value="">المهني القضائي</option>{proLinkKinds.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <label className="case-date">من<input type="date" value={filters.from} onChange={set('from')}/></label>
      <label className="case-date">إلى<input type="date" value={filters.to} onChange={set('to')}/></label>
    </div>}

    <section className="proc-list">
      {tab === 'timeline' ? (timeline.length ? timeline.map(row => <button key={row.id} className="proc-step" onClick={() => row.dossier && onOpenCase(row.dossier)}>
          <span className="proc-step-date">{formatDate(row.date)}</span>
          <span className="proc-step-main"><b dir="auto">{row.label}</b>{row.detail && <small dir="auto">{row.detail}</small>}
            {caseOf(row.dossier) && <small className="case-muted"><bdi dir="ltr">{caseOf(row.dossier).code || row.dossier}</bdi> · {caseOf(row.dossier).objet}</small>}</span>
          <span className="client-chip">{row.source}</span>
        </button>) : <div className="client-empty"><History size={26}/><p>لا توجد إجراءات مسجلة بعد.</p></div>)
      : <>
        {tab === 'deadlines' && recourse.map(row => { const left = days(today, row.echeance); return <article key={row.id} className="proc-item">
          <div className="proc-main">
            <div className="proc-title"><AlarmClock size={16} className="proc-alarm"/> {RULES.find(rule => rule.id === row.voie)?.ar || 'أجل الطعن'}</div>
            <div className="proc-meta"><span className={left < 0 ? 'proc-late' : ''}>{formatDate(row.echeance)} · {left < 0 ? `تجاوز بـ ${-left} يوما` : `${left} يوما متبقيا`}</span>
              <CaseLine id={row.dossier}/>{row.article && <span dir="ltr">{row.article}</span>}</div>
          </div>
          <button className="outline small" onClick={onOpenDelais}>آجال الطعن</button>
        </article>; })}
        {rows.length === 0 && !(tab === 'deadlines' && recourse.length) ? <div className="client-empty"><ClipboardList size={26}/><p>لا توجد إجراءات.</p></div>
        : rows.map(row => { const left = row.date ? days(today, row.date) : null; const pro = proOf(row.professional); const open = isOpenTask(row); return <article key={row.id} className="proc-item" data-done={!open}>
          <div className="proc-main">
            <div className="proc-title">{row.kind === 'delai' && <AlarmClock size={16} className="proc-alarm"/>}<span dir="auto">{row.objet}</span>
              {row.priority === 'haute' && <span className="proc-priority">{priorities.find(([id]) => id === 'haute')[1]}</span>}</div>
            <div className="proc-meta">
              <span className={late(row) ? 'proc-late' : ''}>{row.date ? `${formatDate(row.date)}${open ? left < 0 ? ` · تجاوز بـ ${-left} يوما` : ` · ${left} يوما متبقيا` : ''}` : 'بدون أجل'}</span>
              <CaseLine id={row.dossier}/>
              {row.lieu && <span><MapPin size={12}/> {row.lieu}</span>}
              {row.proKind && <span>{proKindLabel(row.proKind)}{pro ? ` : ${pro.nom}` : ''}</span>}
              {row.responsable && <span>{split(row.responsable).join('، ')}</span>}
            </div>
          </div>
          <select className="proc-status" data-tone={tone[row.statut] || 'waiting'} aria-label="حالة الإجراء" value={row.statut || 'نشطة'} onChange={event => onStatus(row, event.target.value)}>
            {procedureStates.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button className="icon-button" aria-label="تعديل" onClick={() => onEdit(row)}><Pencil size={15}/></button>
          <button className="icon-button danger-icon" aria-label="حذف" onClick={() => onDelete(row)}><Trash2 size={15}/></button>
        </article>; })}
      </>}
    </section>
  </div>;
}

