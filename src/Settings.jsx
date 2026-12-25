import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Building2, Check, Database, Download, FileText, FolderCog, Landmark, Plus, RotateCcw, Trash2, Type } from 'lucide-react';
import { caseFieldOptions, fontOptions, newSettingId, statusGroups } from './settings.js';
import { courtTypes } from './office.js';

const groups = [
  ['dossiers', 'الملفات', 'Dossiers', FolderCog, 'أنواع الملفات، الحالات والحقول الإلزامية'],
  ['juridictions', 'المحاكم', 'Juridictions', Landmark, 'سجل المحاكم المقترحة عند إدخال الملفات'],
  ['documents', 'الوثائق والنماذج', 'Documents et modèles', FileText, 'فئات الوثائق ونماذج المستندات'],
  ['apparence', 'المظهر', 'Apparence', Type, 'خط الواجهة المستعمل في جميع الشاشات'],
  ['cabinet', 'المكتب والبيانات', 'Cabinet et données', Building2, 'هوية المكتب، العملة، التخزين، التصدير والاستعادة'],
];

/** Identité du cabinet, reprise dans l'en-tête des notes d'honoraires et dans les rappels WhatsApp. */
const firmFields = [
  ['nom', 'اسم المكتب', 'مكتب الأستاذ…', 'wide'], ['barreau', 'هيئة المحامين', 'الدار البيضاء'],
  ['adresse', 'العنوان', '', 'wide'], ['telephone', 'الهاتف', '', '', 'tel', 'ltr'], ['email', 'البريد الإلكتروني', '', '', 'email', 'ltr'],
  ['ice', 'ICE', '', '', 'text', 'ltr'], ['identifiantFiscal', 'التعريف الضريبي (IF)', '', '', 'text', 'ltr'], ['patente', 'رقم الضريبة المهنية (TP)', '', '', 'text', 'ltr'], ['rib', 'RIB', '', 'wide', 'text', 'ltr'],
];
function FirmForm({ firm, onChange }) {
  return <section className="settings-card" aria-labelledby="firm-title">
    <header><div><h3 id="firm-title">هوية المكتب</h3><p>تظهر في رأس بيان الأتعاب وفي رسائل التذكير بالجلسات.</p></div></header>
    <div className="firm-grid">{firmFields.map(([key, text, placeholder, wide, type = 'text', dir = 'auto']) => <label key={key} className={wide ? 'wide' : ''}>
      <span>{text}</span><input type={type} dir={dir} placeholder={placeholder} value={firm[key] || ''} onChange={event => onChange({ ...firm, [key]: event.target.value })}/></label>)}</div>
  </section>;
}

/**
 * Éditeur d'une liste paramétrable : libellés arabe et français, activation, ordre.
 * Un élément utilisé par des dossiers ne peut pas être supprimé, seulement désactivé.
 */
function ListEditor({ title, description, rows, onChange, usage, prefix, extra, unit = 'ملف' }) {
  const [focusId, setFocusId] = useState('');
  const refs = useRef({});
  useEffect(() => { if (focusId) { refs.current[focusId]?.focus(); setFocusId(''); } }, [focusId]);
  const edit = (id, changes) => onChange(rows.map(row => row.id === id ? { ...row, ...changes } : row));
  const move = (index, delta) => {
    const next = [...rows];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    onChange(next);
  };
  const duplicates = new Set(rows.map(row => row.ar.trim()).filter((name, index, all) => name && all.indexOf(name) !== index));
  return <section className="settings-card" aria-labelledby={`${prefix}-title`}>
    <header><div><h3 id={`${prefix}-title`}>{title}</h3><p>{description}</p></div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { const id = newSettingId(prefix); onChange([...rows, { id, ar: '', fr: '', active: true, ...(extra?.defaults || {}) }]); setFocusId(id); }}><Plus size={16}/> إضافة</button>
    </header>
    <div className="table-wrap"><table className="settings-table">
      <thead><tr><th scope="col">التسمية بالعربية</th><th scope="col" lang="fr">Libellé en français</th>{extra && <th scope="col">{extra.title}</th>}<th scope="col">الاستعمال</th><th scope="col">مفعّل</th><th scope="col"><span className="sr-only">الترتيب والحذف</span></th></tr></thead>
      <tbody>{rows.map((row, index) => {
        const used = usage(row.id);
        return <tr key={row.id} data-inactive={!row.active}>
          <td><input ref={element => { refs.current[row.id] = element; }} dir="rtl" lang="ar" aria-label={`التسمية بالعربية ${index + 1}`} value={row.ar} aria-invalid={!row.ar.trim() || duplicates.has(row.ar.trim())}
            onChange={event => edit(row.id, { ar: event.target.value })}/>
            {!row.ar.trim() && <small className="field-error">التسمية العربية مطلوبة</small>}
            {duplicates.has(row.ar.trim()) && <small className="field-error">تسمية مكررة</small>}</td>
          <td><input dir="ltr" lang="fr" aria-label={`Libellé en français ${index + 1}`} value={row.fr} onChange={event => edit(row.id, { fr: event.target.value })}/></td>
          {extra && <td>{extra.render(row, changes => edit(row.id, changes))}</td>}
          <td><span className="usage">{used ? `${used} ${unit}` : '—'}</span></td>
          <td><label className="switch"><input type="checkbox" checked={row.active} onChange={event => edit(row.id, { active: event.target.checked })}/><span className="sr-only">تفعيل {row.ar}</span><i aria-hidden="true"/></label></td>
          <td><div className="row-tools">
            <button type="button" className="btn btn-icon" aria-label="تحريك إلى الأعلى" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15}/></button>
            <button type="button" className="btn btn-icon" aria-label="تحريك إلى الأسفل" disabled={index === rows.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15}/></button>
            <button type="button" className="btn btn-icon btn-icon-danger" aria-label={`حذف ${row.ar}`} disabled={used > 0}
              title={used ? 'مستعمل: يمكن تعطيله بدل حذفه' : undefined} onClick={() => onChange(rows.filter(item => item.id !== row.id))}><Trash2 size={15}/></button>
          </div></td>
        </tr>;
      })}</tbody>
    </table></div>
  </section>;
}

export default function Settings({ data, settings, onSettings, onCourts, onTemplates, onOpenTemplates, onExport, onReset, deviceId }) {
  const [group, setGroup] = useState(() => new URLSearchParams(window.location.search).get('groupe') || 'dossiers');
  const countCases = key => id => data.dossiers.filter(row => row[key] === id).length;
  const update = key => rows => onSettings({ ...settings, [key]: rows });
  const toggleRequired = key => onSettings({ ...settings, requiredFields: settings.requiredFields.includes(key) ? settings.requiredFields.filter(item => item !== key) : [...settings.requiredFields, key] });
  const current = groups.find(([id]) => id === group) || groups[0];

  return <div className="settings-layout" dir="rtl" lang="ar">
    <nav className="settings-nav" aria-label="مجموعات الإعدادات">
      {groups.map(([id, ar, fr, Icon, hint]) => <button key={id} type="button" aria-current={group === id ? 'page' : undefined} onClick={() => setGroup(id)}>
        <Icon size={19} aria-hidden="true"/><span><b>{ar}</b><small lang="fr" dir="ltr">{fr}</small></span>
        <span className="sr-only">{hint}</span>
      </button>)}
    </nav>
    <div className="settings-content">
      <header className="settings-head"><h2>{current[1]}</h2><p>{current[4]}. <span className="autosave"><Check size={14}/> تُحفظ التغييرات تلقائيا.</span></p></header>

      {group === 'dossiers' && <>
        <ListEditor title="أنواع الملفات" description="تظهر في نموذج الملف وفي الفلاتر والإحصائيات." prefix="type" rows={settings.caseTypes} onChange={update('caseTypes')} usage={countCases('type')}/>
        <ListEditor title="حالات الملف" description="كل حالة تنتمي إلى مجموعة تحدد العدادات (نشط، معلق، مغلق، مؤرشف)." prefix="statut" rows={settings.caseStatuses} onChange={update('caseStatuses')} usage={countCases('statut')}
          extra={{ title: 'المجموعة', defaults: { group: 'active' }, render: (row, edit) => <select aria-label={`مجموعة ${row.ar}`} value={row.group} onChange={event => edit({ group: event.target.value })}>
            {statusGroups.map(([id, ar]) => <option key={id} value={id}>{ar}</option>)}</select> }}/>
        <section className="settings-card" aria-labelledby="required-title">
          <header><div><h3 id="required-title">الحقول الإلزامية في نموذج الملف</h3><p>موضوع الملف إلزامي دائما. يُطلب الحقل المحدد قبل حفظ أي ملف.</p></div></header>
          <div className="check-grid">
            <label className="check-item is-locked"><input type="checkbox" checked disabled/><span><b>موضوع الملف</b><small lang="fr" dir="ltr">Objet du dossier</small></span></label>
            {caseFieldOptions.map(([key, ar, fr]) => <label key={key} className="check-item">
              <input type="checkbox" checked={settings.requiredFields.includes(key)} onChange={() => toggleRequired(key)}/>
              <span><b>{ar}</b><small lang="fr" dir="ltr">{fr}</small></span>
            </label>)}
          </div>
        </section>
      </>}

      {group === 'juridictions' && <ListEditor title="سجل المحاكم" description="تُقترح هذه المحاكم أثناء إدخال الملفات والجلسات." prefix="TRI" unit="ملف"
        rows={data.courts.map(row => ({ ...row, ar: row.nom || '', fr: row.nomFr || '', active: row.active !== false }))}
        onChange={rows => onCourts(rows.map(({ ar, fr, ...row }) => ({ ...row, nom: ar, nomFr: fr, type: row.type || courtTypes[0] })))}
        usage={id => { const court = data.courts.find(row => row.id === id); return court ? data.dossiers.filter(row => row.tribunal === court.nom).length : 0; }}
        extra={{ title: 'النوع والمدينة', defaults: { type: courtTypes[0], ville: '' }, render: (row, edit) => <div className="cell-pair">
          <select aria-label={`نوع ${row.ar}`} value={row.type} onChange={event => edit({ type: event.target.value })}>{courtTypes.map(type => <option key={type}>{type}</option>)}</select>
          <input dir="auto" aria-label={`مدينة ${row.ar}`} placeholder="المدينة" value={row.ville || ''} onChange={event => edit({ ville: event.target.value })}/>
        </div> }}/>}

      {group === 'documents' && <>
        <ListEditor title="فئات الوثائق" description="تُستعمل عند إرفاق الوثائق بالملفات." prefix="cat" unit="وثيقة" rows={settings.documentCategories} onChange={update('documentCategories')}
          usage={id => data.documents.filter(row => row.categorie === id).length}/>
        {/* Les modèles se gèrent désormais dans la page « النماذج » (fusion), avec leur activation. */}
        <section className="settings-card" aria-labelledby="tpl-title">
          <header><div><h3 id="tpl-title">النماذج</h3><p>{data.templates.length} نموذج، منها {data.templates.filter(row => row.active !== false).length} مفعّل. الإنشاء والتعديل والتفعيل والاستعمال تتم كلها في صفحة النماذج.</p></div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenTemplates}><FileText size={16}/> فتح صفحة النماذج</button></header>
        </section>
      </>}

      {group === 'apparence' && <section className="settings-card" aria-labelledby="font-title">
        <header><div><h3 id="font-title">خط الواجهة</h3><p>يُطبَّق فورا على القوائم والنماذج والفيش. كل الخطوط المقترحة مصممة للعربية وتُحمَّل من التطبيق نفسه.</p></div></header>
        <div className="font-choices" role="radiogroup" aria-label="خط الواجهة">
          {fontOptions.map(font => { const selected = (settings.appearance?.font || fontOptions[0].id) === font.id; return <label key={font.id} className="font-choice" data-selected={selected} style={{ '--font': `${font.family}, sans-serif` }}>
            <input type="radio" name="font" value={font.id} checked={selected} onChange={() => onSettings({ ...settings, appearance: { ...settings.appearance, font: font.id } })}/>
            <span className="font-choice-head"><b lang="en" dir="ltr">{font.name}</b>{selected && <span className="chip"><Check size={13}/> مستعمل</span>}</span>
            <span className="font-sample-title">نزاع تجاري – تحصيل مستحقات</span>
            <span className="font-sample">شركة الأطلس · المحكمة التجارية بالدار البيضاء · الجلسة المقبلة <bdi dir="ltr">24/11/2026</bdi> · رقم الملف <bdi dir="ltr">2026/8201/1542</bdi></span>
            <small>{font.hint}</small>
          </label>; })}
        </div>
      </section>}

      {group === 'cabinet' && <>
        <FirmForm firm={settings.cabinet || {}} onChange={cabinet => onSettings({ ...settings, cabinet })}/>
        <section className="settings-card">
          <header><div><h3>المكتب</h3><p>معلومات عامة عن هذه النسخة.</p></div></header>
          <dl className="settings-facts">
            <div><dt>العملة</dt><dd>الدرهم المغربي (د.م.)</dd></div>
            <div><dt>المنطقة الزمنية</dt><dd><bdi dir="ltr">Africa/Casablanca</bdi></dd></div>
            <div><dt>التخزين</dt><dd>محلي في هذا المتصفح</dd></div>
            <div><dt>معرّف هذا الجهاز</dt><dd><bdi dir="ltr" className="ltr-value">{deviceId}</bdi></dd></div>
          </dl>
        </section>
        <section className="settings-card">
          <header><div><h3><Database size={17}/> البيانات</h3><p>تصدير بيانات هذا المتصفح لنقلها إلى الخادم المشترك، أو استعادة بيانات العرض.</p></div></header>
          <div className="settings-actions">
            <button type="button" className="btn btn-primary" onClick={onExport}><Download size={17}/> تصدير البيانات للترحيل</button>
            {onReset && <button type="button" className="btn btn-danger" onClick={onReset}><RotateCcw size={17}/> استعادة بيانات العرض</button>}
          </div>
        </section>
      </>}
    </div>
  </div>;
}
