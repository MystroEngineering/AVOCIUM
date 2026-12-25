import { useState } from 'react';
import { BadgeCheck, Download, FolderOpen, Gavel, ListChecks, PenLine, Plus, Search, Send, X } from 'lucide-react';
import { statusGroup, statusLabel, typeLabel } from './settings.js';
import { adversaries, fileStatuses, label, levels, outcomes } from './caseModel.js';
import { downloadCsv } from './locale.js';
import './dossiers.css';

export const labels = {
  'En cours': 'نشط', 'Audience prévue': 'جلسة مبرمجة', 'En attente': 'معلق',
  'Clôturé': 'مغلق', 'Archivé': 'مؤرشف', Civil: 'مدني', Pénal: 'جنائي',
  Commercial: 'تجاري', Social: 'اجتماعي', Famille: 'أسري', Administratif: 'إداري', Autre: 'أخرى',
};

const groups = [['all', 'الكل'], ['active', 'نشط'], ['pending', 'معلق'], ['closed', 'مغلق'], ['archived', 'مؤرشف']];
/** Tuiles de suivi : les cinq étapes de travail d'un dossier en cours. */
const tiles = [['preparation', PenLine], ['procedure', ListChecks], ['audience', Gavel], ['notification', Send], ['execution', BadgeCheck]];
const formatDate = date => date ? date.split('-').reverse().join('/') : '—';
const emptyFilters = { fileStatus: '', type: '', appeal: '', court: '', level: '', from: '', to: '' };
const distinct = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));

export default function Dossiers({ data, settings, today, onOpen, onCreate, selectedIds }) {
  const [group, setGroup] = useState(selectedIds ? 'no-hearing' : 'all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const set = key => event => setFilters(previous => ({ ...previous, [key]: event.target.value, ...(key === 'appeal' ? { court: '' } : {}) }));

  // Prochaine audience (renvoi) et dernière décision de chaque dossier.
  const rowsAll = data.dossiers.map(dossier => {
    const next = data.audiences.filter(row => row.dossier === dossier.id && row.statut !== 'Annulée' && row.date >= today).map(row => row.date).sort()[0]
      || (dossier.prochaine >= today ? dossier.prochaine : '');
    const decision = (data.judgments || []).filter(row => row.dossier === dossier.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]?.outcome;
    return { ...dossier, next, decision, adverse: adversaries(dossier), fileStatus: dossier.fileStatus || 'preparation', level: dossier.level || 'premiere_instance' };
  });
  const groupOf = row => statusGroup(settings, row.statut);
  const counts = Object.fromEntries(groups.map(([id]) => [id, id === 'all' ? rowsAll.length : rowsAll.filter(row => groupOf(row) === id).length]));
  const term = query.trim().toLocaleLowerCase();
  const rows = rowsAll.filter(row => (group === 'all' || groupOf(row) === group || (group === 'no-hearing' && selectedIds?.includes(row.id)))
    && (!filters.fileStatus || row.fileStatus === filters.fileStatus)
    && (!filters.type || row.type === filters.type)
    && (!filters.appeal || row.appealCourt === filters.appeal)
    && (!filters.court || row.tribunal === filters.court)
    && (!filters.level || row.level === filters.level)
    && (!filters.from || (row.ouverture || '') >= filters.from)
    && (!filters.to || (row.ouverture || '') <= filters.to)
    && (!term || [row.code, row.id, row.reference, row.theirRef, row.archiveRef, row.objet, row.client, ...row.adverse, row.tribunal, row.appealCourt, row.responsable]
      .join(' ').toLocaleLowerCase().includes(term)));
  const filtered = Object.values(filters).some(Boolean) || term || group !== 'all';
  const appeals = distinct(rowsAll.map(row => row.appealCourt));
  const courts = distinct(rowsAll.filter(row => !filters.appeal || row.appealCourt === filters.appeal).map(row => row.tribunal));
  const types = distinct(rowsAll.map(row => row.type));
  const ourRef = row => row.code || row.id;

  function exportCsv() {
    downloadCsv('avocium-dossiers', [
      ['مرجعنا', 'الموكل', 'الخصوم', 'النوع', 'رقم الملف', 'مرحلة التقاضي', 'القرار / النتيجة', 'وضعية الملف', 'المحكمة الابتدائية', 'محكمة الاستئناف', 'الجلسة المقبلة', 'المحامي المسؤول'],
      ...rows.map(row => [ourRef(row), row.client, row.adverse.join(' / '), typeLabel(settings, row.type), row.reference, label(levels, row.level),
        row.decision ? label(outcomes, row.decision) : '', label(fileStatuses, row.fileStatus), row.tribunal, row.appealCourt, row.next, row.responsable]),
    ]);
  }

  return <section className="case-workspace dossiers-page" lang="ar" dir="rtl">
    <div className="page-heading">
      <div><h1>الملفات</h1><p><bdi>{rows.length} / {rowsAll.length}</bdi> ملف</p></div>
      <div className="dossiers-actions">
        <button className="outline" onClick={exportCsv}><Download size={16}/> CSV</button>
        <button className="primary" onClick={onCreate}><Plus size={18}/> ملف جديد</button>
      </div>
    </div>

    <div className="file-tiles">{tiles.map(([id, Icon]) => <button key={id} data-status={id} aria-pressed={filters.fileStatus === id}
      onClick={() => setFilters(previous => ({ ...previous, fileStatus: previous.fileStatus === id ? '' : id }))}>
      <span className="file-tile-icon"><Icon size={17}/></span>
      <span><small>{label(fileStatuses, id)}</small><strong>{rowsAll.filter(row => row.fileStatus === id).length}</strong></span>
    </button>)}</div>

    <div className="case-pills" role="group" aria-label="حالة الملف">
      {[...groups, ...(selectedIds ? [['no-hearing', 'دون جلسة قادمة']] : [])].map(([id, name]) => <button key={id} aria-pressed={group === id} onClick={() => setGroup(id)}>
        {name} <span>{id === 'no-hearing' ? selectedIds.length : counts[id]}</span></button>)}
    </div>

    <div className="case-filters-row">
      <label className="search case-filter-search"><Search size={17}/><input type="search" aria-label="بحث في الملفات" value={query} onChange={event => setQuery(event.target.value)}
        placeholder="مرجع، رقم الملف، الموكل، الخصم، المحكمة…"/></label>
      <select aria-label="النوع" value={filters.type} onChange={set('type')}><option value="">النوع</option>{types.map(id => <option key={id} value={id}>{typeLabel(settings, id)}</option>)}</select>
      <select aria-label="محكمة الاستئناف" value={filters.appeal} onChange={set('appeal')}><option value="">محكمة الاستئناف</option>{appeals.map(name => <option key={name}>{name}</option>)}</select>
      <select aria-label="المحكمة الابتدائية" value={filters.court} onChange={set('court')}><option value="">المحكمة</option>{courts.map(name => <option key={name}>{name}</option>)}</select>
      <select aria-label="مرحلة التقاضي" value={filters.level} onChange={set('level')}><option value="">مرحلة التقاضي</option>{levels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="وضعية الملف" value={filters.fileStatus} onChange={set('fileStatus')}><option value="">وضعية الملف</option>{fileStatuses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <label className="case-date">من<input type="date" value={filters.from} onChange={set('from')}/></label>
      <label className="case-date">إلى<input type="date" value={filters.to} onChange={set('to')}/></label>
      {filtered && <button className="outline case-reset" onClick={() => { setFilters(emptyFilters); setQuery(''); setGroup('all'); }}><X size={15}/> مسح</button>}
    </div>

    <div className="case-list">{rows.length === 0
      ? <div className="case-empty" role="status"><FolderOpen size={26}/><p>{rowsAll.length ? 'لا توجد ملفات مطابقة.' : 'لا توجد ملفات بعد.'}</p>
        {!rowsAll.length && <button className="primary" onClick={onCreate}><Plus size={18}/> ملف جديد</button>}</div>
      : <div className="case-table"><table>
        <thead><tr>{['مرجعنا', 'الموكل', 'الطرف الخصم', 'النوع', 'رقم الملف', 'مرحلة التقاضي', 'القرار / النتيجة', 'الجلسة المقبلة', 'وضعية الملف', 'المحامي المسؤول'].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} onClick={() => onOpen(row)} data-closed={['closed', 'archived'].includes(groupOf(row))}>
          <td><button className="case-ref" onClick={event => { event.stopPropagation(); onOpen(row); }} aria-label={`فتح الملف ${row.objet || ourRef(row)}`}><bdi dir="ltr">{ourRef(row)}</bdi></button>
            {row.objet && <small dir="auto">{row.objet}</small>}</td>
          <td><span dir="auto" className="case-ellipsis">{row.client || '—'}</span></td>
          <td className="case-muted"><span dir="auto" className="case-ellipsis">{row.adverse[0] || '—'}{row.adverse.length > 1 && ' +' + (row.adverse.length - 1)}</span></td>
          <td>{row.type ? typeLabel(settings, row.type) : '—'}</td>
          <td className="case-muted"><bdi dir="ltr">{row.reference || '—'}</bdi></td>
          <td>{label(levels, row.level)}</td>
          <td className="case-muted">{row.decision ? label(outcomes, row.decision) : '—'}</td>
          <td>{row.next ? <bdi dir="ltr">{formatDate(row.next)}</bdi> : <span className="case-faint">—</span>}</td>
          <td><span className="file-badge" data-status={row.fileStatus}>{label(fileStatuses, row.fileStatus)}</span>
            {groupOf(row) !== 'active' && <small className="case-muted">{statusLabel(settings, row.statut)}</small>}</td>
          <td className="case-muted"><span dir="auto" className="case-ellipsis">{row.responsable || '—'}</span></td>
        </tr>)}</tbody>
      </table></div>}
    </div>
  </section>;
}
