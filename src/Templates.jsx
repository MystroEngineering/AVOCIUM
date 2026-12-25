import { useEffect, useState } from 'react';
import { BookOpen, Copy, Download, FileSignature, FileText, Pencil, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { dateToday } from './office.js';
import { domaines, exportText, fillTemplate, knownVariables, languages, pricing, templateLevels, templateSeeds, types, variables } from './templates.js';
import './templates.css';

/** Libellés lisibles des variables, proposés dans l'éditeur et dans le formulaire de remplissage. */
const variableLabels = {
  'client.name': 'اسم الموكل', 'client.email': 'بريد الموكل', 'client.address': 'عنوان الموكل', 'client.cin': 'رقم بطاقة الموكل',
  'adverse.name': 'الطرف الخصم', 'adverse.address': 'عنوان الخصم', 'case.reference': 'رقم الملف', 'case.subject': 'موضوع الملف', 'case.chamber': 'الغرفة',
  'court.name': 'المحكمة', 'hearing.date': 'تاريخ الجلسة', 'judgment.date': 'تاريخ الحكم', 'judgment.reference': 'رقم الحكم',
  'attorney.name': 'المحامي', 'firm.name': 'المكتب', 'firm.city': 'المدينة', 'bar.name': 'هيئة المحامين', date: 'التاريخ', amount: 'المبلغ', hourly_rate: 'الأتعاب بالساعة', success_rate: 'نسبة النتيجة', scope: 'نطاق العمل',
};
const labelOf = key => variableLabels[key] || key;
/** Aperçu lisible d'une carte : variables remplacées par leur libellé, lignes vides retirées. */
const excerptOf = text => text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => `«${labelOf(key)}»`).split('\n').filter(line => line.trim()).join('\n');
const firstText = row => Object.entries(row.content || {}).find(([, value]) => value?.trim()) || ['ar', ''];

/**
 * Page « النماذج » : bibliothèque unique des modèles du cabinet (fusion de l'ancienne page « قوالب المستندات » et de la
 * section « نماذج المستندات » des paramètres). Catégories à côté, recherche, cartes avec activation, utilisation avec
 * les données d'un dossier, envoi, export, duplication, modification et suppression.
 */
export default function Templates({ rows, cases, clients, firm = '', bar = '', onChange }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [rate, setRate] = useState('');
  const [dialog, setDialog] = useState(null);
  const [lang, setLang] = useState('ar');
  const [caseId, setCaseId] = useState('');
  const [overrides, setOverrides] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    if (!dialog) return;
    const close = event => { if (event.key === 'Escape') setDialog(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [dialog]);

  const term = query.trim().toLowerCase();
  const inCategory = row => category === 'inactive' ? row.active === false : !category || row.type === category;
  const levelOf = row => row.niveau || 'عام';
  const shown = rows.filter(row => inCategory(row) && (!level || levelOf(row) === level) && (!rate || row.pricing === rate)
    && [row.nom, row.domaine, ...Object.values(row.content || {})].some(value => String(value || '').toLowerCase().includes(term)));
  const categories = [...new Set([...types, ...rows.map(row => row.type).filter(Boolean)])];
  // Modèles de la bibliothèque absents des données du cabinet (données créées avant leur ajout) : ajout en un clic.
  const missing = templateSeeds.filter(seed => !rows.some(row => row.id === seed.id));

  function open(mode, row = { nom: '', type: category && category !== 'inactive' ? category : types[0], niveau: level || templateLevels[0], pricing: pricing[0], content: {} }) {
    setDialog({ mode, row });
    setLang(firstText(row)[0]);
    setCaseId('');
    setOverrides({});
    setError('');
  }
  const set = (id, changes) => onChange(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row));
  const duplicate = row => onChange(previous => [{ ...row, id: crypto.randomUUID(), nom: `${row.nom} (نسخة)`, content: { ...row.content } }, ...previous]);
  const remove = row => { if (window.confirm(`حذف النموذج «${row.nom}»؟`)) onChange(previous => previous.filter(item => item.id !== row.id)); };

  const record = dialog?.row;
  const editing = dialog?.mode === 'edit';
  const sharing = dialog?.mode === 'share';
  const text = record?.content[lang] || '';
  const tokens = variables(text);
  const dossier = cases.find(item => item.id === caseId);
  const client = clients.find(item => item.nom === dossier?.client);
  const defaults = {
    'client.name': dossier?.client, 'client.email': client?.email, 'client.address': client?.adresse, 'client.cin': client?.cin,
    'adverse.name': dossier?.adversaire, 'case.reference': dossier?.reference || dossier?.id, 'case.subject': dossier?.objet, 'case.chamber': dossier?.chamber,
    // Un modèle d'appel vise la cour d'appel du dossier quand elle est connue ; le titre « الأستاذ » n'est pas répété.
    'court.name': (record?.niveau === 'استئناف' && dossier?.appealCourt) || dossier?.tribunal, 'hearing.date': dossier?.prochaine,
    'attorney.name': dossier?.responsable?.replace(/^(الأستاذة?|ذة?\.)\s*/, ''), 'firm.name': firm, 'bar.name': bar, 'firm.city': bar, date: dateToday(),
  };
  const values = { ...defaults, ...overrides };
  const rendered = fillTemplate(text, values);
  const complete = Boolean(text.trim() && tokens.every(key => typeof values[key] === 'string' && values[key].trim()));

  function update(key, value) { setDialog(current => ({ ...current, row: { ...current.row, [key]: value } })); }
  function save(event) {
    event.preventDefault();
    if (!record.nom.trim() || !Object.values(record.content).some(value => value.trim())) {
      setError('أدخل اسم النموذج ومحتواه بلغة واحدة على الأقل.');
      return;
    }
    const next = { ...record, nom: record.nom.trim(), pricing: record.type === types[0] ? record.pricing || pricing[0] : '', id: record.id || crypto.randomUUID() };
    onChange(previous => record.id ? previous.map(row => row.id === record.id ? next : row) : [next, ...previous]);
    setDialog(null);
  }

  return <section className="content template-workspace tpl">
    <div className="page-heading"><div><h1>النماذج</h1><p>نماذج العقود والأتعاب والمراسلات والإنذارات والوكالات، تُملأ تلقائيا من بيانات الملف.</p></div>
      <div className="dossiers-actions">
        {missing.length > 0 && <button className="outline" onClick={() => onChange(previous => [...previous, ...missing.map(seed => ({ ...seed, content: { ...seed.content } }))])}><BookOpen size={16}/> إضافة نماذج المكتبة ({missing.length})</button>}
        <button className="primary" onClick={() => open('edit')}><Plus size={17}/> نموذج جديد</button>
      </div></div>

    <div className="tpl-layout">
      <nav className="tpl-cats" aria-label="فئات النماذج">
        {[['', 'كل النماذج', rows.length], ...categories.map(type => [type, type, rows.filter(row => row.type === type).length])].map(([id, name, count]) =>
          <button key={id || 'all'} type="button" aria-pressed={category === id} onClick={() => { setCategory(id); if (id !== types[0]) setRate(''); }}>
            <span>{name}</span><small>{count}</small></button>)}
        <hr/>
        <button type="button" aria-pressed={category === 'inactive'} onClick={() => setCategory('inactive')}><span>النماذج المعطّلة</span><small>{rows.filter(row => row.active === false).length}</small></button>
      </nav>

      <div className="tpl-main">
        <div className="tpl-tools">
          <label className="search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="البحث في النماذج" placeholder="ابحث بالاسم أو المحتوى…" value={query} onChange={event => setQuery(event.target.value)}/></label>
          {(!category || category === types[0]) && <select aria-label="نموذج الأتعاب" value={rate} onChange={event => setRate(event.target.value)}>
            <option value="">كل نماذج الأتعاب</option>{pricing.map(value => <option key={value}>{value}</option>)}</select>}
          <span className="tpl-count">{shown.length} نموذج</span>
        </div>
        <div className="tpl-levels" role="group" aria-label="الدرجة">
          <span>الدرجة:</span>
          {['', ...templateLevels].map(id => <button key={id || 'all'} type="button" aria-pressed={level === id} onClick={() => setLevel(id)}>
            {id || 'الكل'} <small>{rows.filter(row => inCategory(row) && (!id || levelOf(row) === id)).length}</small></button>)}
        </div>

        <div className="tpl-grid">
          {shown.map(row => {
            const [primaryLang, sample] = firstText(row);
            const tokensOf = variables(sample);
            return <article className="tpl-card" key={row.id} data-inactive={row.active === false}>
              <header>
                <span className="tpl-icon" aria-hidden="true"><FileText size={20}/></span>
                <div className="tpl-title"><h2 dir="auto" title={row.nom}>{row.nom}</h2>
                  <p><span className="tpl-type">{row.type}</span> <span className="tpl-level" data-level={levelOf(row)}>{levelOf(row)}</span>{row.domaine && <> <span className="tpl-domain">{row.domaine}</span></>}{row.pricing && <> · {row.pricing}</>}</p></div>
                <label className="switch" title={row.active === false ? 'معطّل' : 'مفعّل'}><input type="checkbox" checked={row.active !== false} onChange={event => set(row.id, { active: event.target.checked })}/>
                  <span className="sr-only">تفعيل {row.nom}</span><i aria-hidden="true"/></label>
              </header>
              <div className="lang-chips">{languages.map(([key, name]) => <span key={key} lang={key} data-on={Boolean(row.content?.[key]?.trim())}>{name}</span>)}</div>
              <p className="tpl-excerpt" lang={primaryLang} dir={primaryLang === 'ar' ? 'rtl' : 'ltr'}>{sample ? excerptOf(sample) : 'بدون محتوى'}</p>
              <small className="tpl-vars">{tokensOf.length ? `${tokensOf.length} متغيرات: ${tokensOf.slice(0, 4).map(labelOf).join('، ')}${tokensOf.length > 4 ? '…' : ''}` : 'بدون متغيرات'}</small>
              <footer>
                <button className="primary" onClick={() => open('preview', row)}><FileSignature size={15}/> استعمال</button>
                <div className="tpl-actions">
                  <button className="tpl-btn" title="إرسال بالبريد" aria-label="إرسال بالبريد" onClick={() => open('share', row)}><Send size={15}/></button>
                  <button className="tpl-btn" title="تصدير" aria-label="تصدير" onClick={() => exportText(row.nom, sample)}><Download size={15}/></button>
                  <button className="tpl-btn" title="نسخ النموذج" aria-label="نسخ النموذج" onClick={() => duplicate(row)}><Copy size={15}/></button>
                  <button className="tpl-btn" title="تعديل" aria-label="تعديل النموذج" onClick={() => open('edit', row)}><Pencil size={15}/></button>
                  <button className="tpl-btn tpl-danger" title="حذف" aria-label="حذف النموذج" onClick={() => remove(row)}><Trash2 size={15}/></button>
                </div>
              </footer>
            </article>;
          })}
        </div>
        {!shown.length && <p className="empty">لا توجد نماذج مطابقة.</p>}
      </div>
    </div>

    {dialog && <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null); }}>
      <article className={`modal case-form tpl-dialog ${editing ? '' : 'office-preview'}`} role="dialog" aria-modal="true" aria-labelledby="template-title">
        <div className="modal-head"><h2 id="template-title">{editing ? record.id ? 'تعديل النموذج' : 'نموذج جديد' : record.nom}</h2>
          <button className="icon-button" aria-label="إغلاق" onClick={() => setDialog(null)}><X size={18}/></button></div>
        {editing && <div className="form-grid">
          <label className="wide"><span>اسم النموذج</span><input value={record.nom} onChange={event => update('nom', event.target.value)}/></label>
          <label><span>الفئة</span><select value={record.type} onChange={event => update('type', event.target.value)}>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
          <label><span>الدرجة</span><select value={record.niveau || templateLevels[0]} onChange={event => update('niveau', event.target.value)}>{templateLevels.map(value => <option key={value}>{value}</option>)}</select></label>
          <label><span>المجال</span><input list="tpl-domaines" value={record.domaine || ''} onChange={event => update('domaine', event.target.value)}/>
            <datalist id="tpl-domaines">{domaines.map(value => <option key={value} value={value}/>)}</datalist></label>
          {record.type === types[0] && <label><span>نموذج الأتعاب</span><select value={record.pricing || pricing[0]} onChange={event => update('pricing', event.target.value)}>{pricing.map(value => <option key={value}>{value}</option>)}</select></label>}
        </div>}
        <div className="office-tools template-tabs" role="group" aria-label="لغة المستند">
          {languages.map(([key, label]) => <button className="outline" key={key} lang={key} aria-pressed={lang === key} onClick={() => setLang(key)}>{label}</button>)}
        </div>
        {editing ? <div className="tpl-editor">
          <label className="tpl-body"><span>محتوى النموذج</span><textarea className="template-body" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} value={text} onChange={event => update('content', { ...record.content, [lang]: event.target.value })}/></label>
          <div className="tpl-insert" aria-label="المتغيرات المتاحة"><span>إدراج متغير</span>{knownVariables.map(key => <button type="button" className="outline" key={key}
            onClick={() => update('content', { ...record.content, [lang]: text + '{{' + key + '}}' })} title={'{{' + key + '}}'}>{labelOf(key)}</button>)}</div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="modal-actions"><button className="outline" onClick={() => setDialog(null)}>إلغاء</button><button className="primary" onClick={save}>حفظ النموذج</button></div>
        </div> : <div className="tpl-use">
          <div className="form-grid tpl-fill">
            <label className="wide"><span>الملف</span><select value={caseId} onChange={event => { setCaseId(event.target.value); setOverrides({}); }}>
              <option value="">تعبئة يدوية</option>{cases.map(row => <option key={row.id} value={row.id}>{[row.reference || row.id, row.client, row.objet].filter(Boolean).join(' — ')}</option>)}</select></label>
            {tokens.map(key => <label key={key}><span>{labelOf(key)}</span><input dir="auto" value={Object.hasOwn(values, key) ? values[key] || '' : ''} onChange={event => setOverrides(previous => ({ ...previous, [key]: event.target.value }))}/></label>)}
          </div>
          <pre lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{rendered || 'لا يوجد محتوى بهذه اللغة.'}</pre>
          <div className="modal-actions">
            <button className="outline" disabled={!text} onClick={() => exportText(record.nom, rendered)}><Download size={15}/> تنزيل النص</button>
            <button className="outline" disabled={!text} onClick={() => window.print()}>طباعة / PDF</button>
            {sharing && <button className="primary" disabled={!complete} onClick={() => {
              window.location.href = 'mailto:' + encodeURIComponent(client?.email || '') + '?subject=' + encodeURIComponent(record.nom) + '&body=' + encodeURIComponent(rendered);
            }}><Send size={15}/> فتح مسودة البريد</button>}
          </div>
        </div>}
      </article>
    </div>}
  </section>;
}
