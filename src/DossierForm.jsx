import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight, FileText, Landmark, Paperclip, Plus, Save, Trash2, Upload, UserPlus, Users, X } from 'lucide-react';
import { adversaries as splitAdversaries, clientRoles, fileStatuses, label, levels, stages } from './caseModel.js';
import { categoryLabel, choices, statusLabel, typeLabel } from './settings.js';
import { allCourts } from './courts.js';
import { findConflicts } from './conflicts.js';
import ConflictNotice from './ConflictNotice.jsx';

const MAX_FILE = 20 * 1024 * 1024;
const emptyClient = { nom: '', type: 'Personne physique', telephone: '', cin: '', email: '', ville: '' };
const normalize = text => String(text || '').normalize('NFKC').toLocaleLowerCase('ar').replace(/[ً-ْـ]/g, '').replace(/\s+/g, ' ').trim();
const size = bytes => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} ك.ب` : `${(bytes / 1024 / 1024).toFixed(1)} م.ب`;
const sections = [['general', 'المعلومات العامة', FileText], ['parties', 'الأطراف', Users], ['court', 'الجهة القضائية', Landmark], ['files', 'المرفقات', Paperclip]];
const sectionOf = { objet: 'general', type: 'general', statut: 'general', ouverture: 'general', responsable: 'general', honoraires: 'general', description: 'general',
  client: 'parties', clientRole: 'parties', adversaire: 'parties', nouveauClient: 'parties', tribunal: 'court', reference: 'court', chamber: 'court', judge: 'court' };

function initialState(dossier, today, preset) {
  const values = dossier ? { ...dossier } : {
    objet: '', description: '', client: '', clientRole: 'demandeur', adversaireRole: 'defendeur', type: '', statut: 'En cours',
    level: 'premiere_instance', stage: 'requete', fileStatus: 'preparation', ouverture: today, responsable: '', honoraires: '',
    tribunal: '', appealCourt: '', chamber: '', reference: '', judge: '', theirRef: '', archiveRef: '', prochaine: '',
    ...preset,
  };
  const names = splitAdversaries(values);
  return { values, adversaries: names.length ? names : [''], clientMode: 'existing', newClient: emptyClient };
}

/** Champ de formulaire : libellé, indicateur obligatoire, aide et message d'erreur reliés au contrôle. */
function Field({ id, text, required, error, hint, wide, children }) {
  return <div className={`field${wide ? ' field-wide' : ''}`} data-invalid={Boolean(error)}>
    <label htmlFor={id}>{text}{required && <abbr title="حقل إلزامي" aria-hidden="true">*</abbr>}</label>
    {children}
    {hint && !error && <small id={`${id}-hint`} className="field-hint">{hint}</small>}
    {error && <small id={`${id}-error`} className="field-error"><AlertCircle size={14}/> {error}</small>}
  </div>;
}

export default function DossierForm({ data, settings, dossier, today, preset, onSave, onCancel }) {
  const draftKey = `avocium-brouillon-dossier-${dossier?.id || 'nouveau'}`;
  const pristine = useMemo(() => initialState(dossier, today, preset), [dossier, today, preset]);
  const [state, setState] = useState(() => {
    try {
      // Ouvert depuis la fiche d'un mandant : on part de ce mandant, pas d'un brouillon antérieur.
      const draft = !preset && JSON.parse(sessionStorage.getItem(draftKey));
      if (draft?.state) return draft.state;
    } catch {}
    return pristine;
  });
  const [restored, setRestored] = useState(() => { try { return !preset && JSON.parse(sessionStorage.getItem(draftKey))?.at || ''; } catch { return ''; } });
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [errors, setErrors] = useState({});
  // Section affichée sur ordinateur (fiche sur un écran, sans défilement) ; les autres restent montées, donc rien n'est perdu.
  const [step, setStep] = useState('general');
  const goTo = id => {
    setStep(id);
    requestAnimationFrame(() => document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const formRef = useRef(null);
  const lastAdversary = useRef(null);
  const focusAdversary = useRef(false);
  const fileInput = useRef(null);

  const { values, adversaries, clientMode, newClient } = state;
  const required = useMemo(() => new Set(['objet', ...settings.requiredFields]), [settings.requiredFields]);
  const dirty = files.length > 0 || JSON.stringify(state) !== JSON.stringify(pristine);

  // Brouillon : chaque saisie est conservée dans la session du navigateur jusqu'à l'enregistrement.
  useEffect(() => {
    if (dirty) sessionStorage.setItem(draftKey, JSON.stringify({ at: new Date().toISOString(), state }));
    else sessionStorage.removeItem(draftKey);
  }, [state, dirty, draftKey]);
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    const shortcut = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); formRef.current?.requestSubmit(); }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    if (focusAdversary.current) { lastAdversary.current?.focus(); focusAdversary.current = false; }
  }, [adversaries.length]);

  const set = key => event => setState(previous => ({ ...previous, values: { ...previous.values, [key]: event.target.value } }));
  const setClient = key => event => setState(previous => ({ ...previous, newClient: { ...previous.newClient, [key]: event.target.value } }));
  const setAdversary = index => event => setState(previous => ({ ...previous, adversaries: previous.adversaries.map((name, at) => at === index ? event.target.value : name) }));

  function validate(current = state) {
    const found = {};
    const filled = key => String(current.values[key] ?? '').trim() !== '';
    if (!filled('objet')) found.objet = 'أدخل موضوع الملف.';
    if (required.has('client')) {
      if (current.clientMode === 'new' && !current.newClient.nom.trim()) found.nouveauClient = 'أدخل اسم الموكل الجديد.';
      if (current.clientMode === 'existing' && !filled('client')) found.client = 'اختر الموكل أو أضف موكلا جديدا.';
    }
    if (required.has('adversaire') && !current.adversaries.some(name => name.trim())) found.adversaire = 'أضف خصما واحدا على الأقل.';
    for (const key of required) {
      if (['objet', 'client', 'adversaire'].includes(key) || found[key]) continue;
      if (!filled(key)) found[key] = 'هذا الحقل إلزامي.';
    }
    if (filled('honoraires') && !(Number(current.values.honoraires) >= 0)) found.honoraires = 'أدخل مبلغا صحيحا.';
    if (current.clientMode === 'new' && current.newClient.email && !/^\S+@\S+\.\S+$/.test(current.newClient.email)) found.email = 'البريد الإلكتروني غير صحيح.';
    return found;
  }
  // Après une première tentative, les erreurs se mettent à jour pendant la saisie.
  useEffect(() => { if (submitted) setErrors(validate()); }, [state, submitted]); // eslint-disable-line react-hooks/exhaustive-deps

  const similar = clientMode === 'new' && newClient.nom.trim()
    ? data.clients.filter(client => normalize(client.nom) === normalize(newClient.nom) || (newClient.cin && client.cin && normalize(client.cin) === normalize(newClient.cin)))
    : [];

  function addFiles(list) {
    const accepted = [];
    const refused = [];
    for (const file of list) (file.size > MAX_FILE ? refused : accepted).push(file);
    setFileError(refused.length ? `يتجاوز ${refused.map(file => `«${file.name}»`).join('، ')} الحد الأقصى (20 م.ب).` : '');
    const category = settings.documentCategories.find(item => item.active)?.id || '';
    setFiles(previous => [...previous, ...accepted.map(file => ({ key: crypto.randomUUID(), file, nom: file.name.replace(/\.[^.]+$/, ''), categorie: category }))]);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSubmitted(true);
    const found = validate();
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      // L'onglet du premier champ à corriger s'ouvre, puis le champ reçoit le focus.
      setStep(sectionOf[first] || (first === 'email' ? 'parties' : 'general'));
      requestAnimationFrame(() => {
        const target = document.getElementById(`f-${first}`) || document.getElementById(`section-${sectionOf[first]}`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target?.focus?.({ preventScroll: true });
      });
      return;
    }
    setSaving(true);
    const record = { ...values, adversaire: adversaries.map(name => name.trim()).filter(Boolean).join('، '), honoraires: values.honoraires === '' ? '' : Number(values.honoraires) };
    const ok = await onSave({ record, newClient: clientMode === 'new' ? { ...newClient, nom: newClient.nom.trim() } : null, attachments: files });
    setSaving(false);
    if (ok) sessionStorage.removeItem(draftKey);
  }

  function cancel() {
    if (dirty && !window.confirm('توجد تغييرات غير محفوظة. هل تريد تجاهلها؟')) return;
    sessionStorage.removeItem(draftKey);
    onCancel();
  }

  const errorCount = Object.keys(errors).length;
  const sectionErrors = id => Object.keys(errors).filter(key => sectionOf[key] === id || (id === 'parties' && key === 'email')).length;
  const describe = key => errors[key] ? `f-${key}-error` : undefined;
  const control = (key, extra = {}) => ({ id: `f-${key}`, value: values[key] ?? '', onChange: set(key), 'aria-invalid': Boolean(errors[key]), 'aria-describedby': describe(key), required: required.has(key), ...extra });
  const courts = [...new Set([...data.courts.filter(row => row.active !== false).map(row => row.nom), ...data.dossiers.map(row => row.tribunal)].filter(Boolean))];
  // Registre du cabinet d'abord, puis la carte judiciaire (décret 2.23.665) pour les juridictions qui n'y sont pas encore.
  const mapCourts = allCourts.map(row => row.nom).filter(name => !courts.includes(name));
  const appealCourts = [...new Set([...data.courts.filter(row => row.active !== false && row.type === 'محكمة الاستئناف').map(row => row.nom), ...allCourts.filter(row => row.type === 'محكمة الاستئناف').map(row => row.nom)])];
  const conflicts = findConflicts(data, { client: clientMode === 'new' ? newClient.nom.trim() : values.client, adverse: adversaries.filter(name => name.trim()).join('\n'), dossierId: dossier?.id });
  const lawyers = [...new Set(data.dossiers.map(row => row.responsable).filter(Boolean))];
  const existingDocs = dossier ? data.documents.filter(row => row.dossier === dossier.id) : [];
  const title = dossier ? 'تعديل الملف' : 'ملف جديد';

  const stepIndex = sections.findIndex(([id]) => id === step);
  return <form ref={formRef} className="case-form-page cf-fit" data-step={step} lang="ar" dir="rtl" noValidate onSubmit={submit} aria-labelledby="case-form-title">
    <header className="form-page-head">
      <div>
        <p className="eyebrow-ar">{dossier ? <>الملف <bdi dir="ltr">{dossier.reference || dossier.id}</bdi></> : 'الملفات القضائية'}</p>
        <h1 id="case-form-title">{title}</h1>
        <p className="form-page-lead">الحقول المعلَّمة بـ<abbr title="حقل إلزامي">*</abbr> إلزامية. تُحفظ مسودة تلقائيا في هذا المتصفح أثناء الكتابة.</p>
      </div>
      <nav className="form-sections" aria-label="أقسام النموذج">
        {sections.map(([id, name, Icon], index) => <a key={id} href={`#section-${id}`} onClick={event => { event.preventDefault(); goTo(id); }}
          aria-current={step === id ? 'step' : undefined} data-invalid={sectionErrors(id) > 0}><span className="step-index">{sectionErrors(id) ? '!' : index + 1}</span><Icon size={16}/>{name}</a>)}
      </nav>
    </header>

    {restored && dirty && <div className="notice" role="status">
      <span>استرجعنا مسودة غير محفوظة ({new Date(restored).toLocaleString('ar-MA', { dateStyle: 'short', timeStyle: 'short' })}).</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setState(pristine); setRestored(''); setErrors({}); setSubmitted(false); }}>تجاهل المسودة</button>
    </div>}

    <section id="section-general" className="form-section" data-active={step === 'general'} tabIndex={-1} aria-labelledby="h-general">
      <header><span className="step-index">1</span><div><h2 id="h-general">المعلومات العامة</h2><p>موضوع الملف ونوعه وحالته.</p></div></header>
      <div className="form-fields">
        <Field id="f-objet" text="موضوع الملف" required error={errors.objet} wide><input dir="auto" autoFocus={!dossier} placeholder="مثال: نزاع تجاري — تحصيل مستحقات" {...control('objet', { required: true })}/></Field>
        <Field id="f-type" text="نوع الملف" required={required.has('type')} error={errors.type}>
          <select {...control('type')}><option value="">اختر…</option>{choices(settings.caseTypes, values.type).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            {values.type && !settings.caseTypes.some(item => item.id === values.type) && <option value={values.type}>{typeLabel(settings, values.type)}</option>}</select>
        </Field>
        <Field id="f-statut" text="الحالة" required={required.has('statut')} error={errors.statut}>
          <select {...control('statut')}><option value="">اختر…</option>{choices(settings.caseStatuses, values.statut).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            {values.statut && !settings.caseStatuses.some(item => item.id === values.statut) && <option value={values.statut}>{statusLabel(settings, values.statut)}</option>}</select>
        </Field>
        <Field id="f-level" text="الدرجة"><select {...control('level')}>{levels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field id="f-stage" text="مرحلة التقاضي"><select {...control('stage')}>{stages.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field id="f-fileStatus" text="وضعية الملف"><select {...control('fileStatus')}>{fileStatuses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field id="f-ouverture" text="تاريخ الفتح" required={required.has('ouverture')} error={errors.ouverture}><input type="date" dir="ltr" {...control('ouverture')}/></Field>
        <Field id="f-responsable" text="المحامي المسؤول" required={required.has('responsable')} error={errors.responsable}>
          <input dir="auto" list="lawyers" {...control('responsable')}/><datalist id="lawyers">{lawyers.map(name => <option key={name} value={name}/>)}</datalist>
        </Field>
        <Field id="f-honoraires" text="الأتعاب المتفق عليها (د.م.)" required={required.has('honoraires')} error={errors.honoraires}>
          <input type="number" dir="ltr" min="0" step="0.01" inputMode="decimal" {...control('honoraires')}/>
        </Field>
        <Field id="f-description" text="وصف الملف" required={required.has('description')} error={errors.description} wide>
          <textarea dir="auto" rows={3} placeholder="الوقائع الأساسية، طلبات الموكل…" {...control('description')}/>
        </Field>
      </div>
    </section>

    <section id="section-parties" className="form-section" data-active={step === 'parties'} tabIndex={-1} aria-labelledby="h-parties">
      <header><span className="step-index">2</span><div><h2 id="h-parties">الأطراف</h2><p>الموكل وصفته، ثم الخصوم. يمكن إضافة موكل جديد دون مغادرة الصفحة.</p></div></header>
      <div className="form-fields">
        {clientMode === 'existing' ? <Field id="f-client" text="الموكل" required={required.has('client')} error={errors.client} wide>
          <div className="input-with-action">
            <select {...control('client')}><option value="">اختر موكلا…</option>
              {values.client && !data.clients.some(row => row.nom === values.client) && <option value={values.client}>{values.client}</option>}
              {data.clients.map(row => <option key={row.id} value={row.nom}>{row.nom}{row.ville ? ` — ${row.ville}` : ''}</option>)}</select>
            <button type="button" className="btn btn-secondary" onClick={() => setState(previous => ({ ...previous, clientMode: 'new' }))}><UserPlus size={17}/> موكل جديد</button>
          </div>
        </Field> : <fieldset className="inline-panel field-wide" aria-labelledby="new-client-title">
          <div className="inline-panel-head">
            <h3 id="new-client-title"><UserPlus size={17}/> موكل جديد</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setState(previous => ({ ...previous, clientMode: 'existing' }))}><X size={15}/> اختيار موكل موجود</button>
          </div>
          <div className="form-fields">
            <Field id="f-nouveauClient" text="الاسم أو التسمية" required error={errors.nouveauClient} wide>
              <input dir="auto" autoFocus id="f-nouveauClient" value={newClient.nom} onChange={setClient('nom')} aria-invalid={Boolean(errors.nouveauClient)} aria-describedby={describe('nouveauClient')}/>
            </Field>
            <Field id="f-ctype" text="النوع"><select id="f-ctype" value={newClient.type} onChange={setClient('type')}><option value="Personne physique">شخص ذاتي</option><option value="Personne morale">شخص اعتباري</option></select></Field>
            <Field id="f-cin" text={newClient.type === 'Personne morale' ? 'رقم السجل التجاري' : 'رقم البطاقة الوطنية'}><input id="f-cin" dir="ltr" value={newClient.cin} onChange={setClient('cin')}/></Field>
            <Field id="f-tel" text="الهاتف"><input id="f-tel" type="tel" dir="ltr" inputMode="tel" placeholder="06 00 00 00 00" value={newClient.telephone} onChange={setClient('telephone')}/></Field>
            <Field id="f-email" text="البريد الإلكتروني" error={errors.email}><input id="f-email" type="email" dir="ltr" value={newClient.email} onChange={setClient('email')} aria-invalid={Boolean(errors.email)}/></Field>
            <Field id="f-ville" text="المدينة"><input id="f-ville" dir="auto" value={newClient.ville} onChange={setClient('ville')}/></Field>
          </div>
          {similar.length > 0 && <div className="notice notice-warning" role="status">
            <AlertCircle size={17}/><span>يوجد موكل مسجل بنفس {similar[0].cin && normalize(similar[0].cin) === normalize(newClient.cin) ? 'رقم الهوية' : 'الاسم'}: <b>{similar[0].nom}</b>{similar[0].ville && ` — ${similar[0].ville}`}.</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setState(previous => ({ ...previous, clientMode: 'existing', values: { ...previous.values, client: similar[0].nom } }))}>استعمال الموكل الموجود</button>
          </div>}
          <p className="field-hint">يُنشأ الموكل في سجل الموكلين عند حفظ الملف.</p>
        </fieldset>}
        <Field id="f-clientRole" text="صفة الموكل في الملف" required={required.has('clientRole')} error={errors.clientRole}>
          <select {...control('clientRole')}><option value="">اختر…</option>{clientRoles.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        </Field>
        <Field id="f-adversaireRole" text="صفة الخصم في الملف">
          <select {...control('adversaireRole')}><option value="">اختر…</option>{clientRoles.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        </Field>
        <div className="field field-wide" data-invalid={Boolean(errors.adversaire)}>
          <span className="field-label" id="adversaries-label">الخصوم{required.has('adversaire') && <abbr title="حقل إلزامي" aria-hidden="true">*</abbr>}</span>
          <ul className="repeat-list" aria-labelledby="adversaries-label">
            {adversaries.map((name, index) => <li key={index}>
              <input dir="auto" id={index === 0 ? 'f-adversaire' : undefined} ref={index === adversaries.length - 1 ? lastAdversary : undefined} aria-label={`الخصم ${index + 1}`} placeholder="اسم الخصم (شخص أو شركة)" value={name} onChange={setAdversary(index)}/>
              <button type="button" className="btn btn-icon" aria-label={`حذف الخصم ${index + 1}`} disabled={adversaries.length === 1 && !name}
                onClick={() => setState(previous => ({ ...previous, adversaries: previous.adversaries.length === 1 ? [''] : previous.adversaries.filter((_, at) => at !== index) }))}><Trash2 size={16}/></button>
            </li>)}
          </ul>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { focusAdversary.current = true; setState(previous => ({ ...previous, adversaries: [...previous.adversaries, ''] })); }}><Plus size={16}/> إضافة خصم</button>
          {errors.adversaire && <small id="f-adversaire-error" className="field-error"><AlertCircle size={14}/> {errors.adversaire}</small>}
        </div>
      </div>
      {conflicts.length > 0 && <ConflictNotice conflicts={conflicts}/>}
    </section>

    <section id="section-court" className="form-section" data-active={step === 'court'} tabIndex={-1} aria-labelledby="h-court">
      <header><span className="step-index">3</span><div><h2 id="h-court">الجهة القضائية</h2><p>المحكمة ومراجع الملف لديها.</p></div></header>
      <div className="form-fields">
        <Field id="f-tribunal" text="المحكمة" required={required.has('tribunal')} error={errors.tribunal} wide>
          <input dir="auto" list="courts" placeholder="ابدأ الكتابة لاختيار محكمة من السجل أو من الخريطة القضائية" {...control('tribunal')}/><datalist id="courts">{[...courts, ...mapCourts].map(name => <option key={name} value={name}/>)}</datalist>
        </Field>
        <Field id="f-reference" text="رقم الملف بالمحكمة" required={required.has('reference')} error={errors.reference} hint="مثال: 2026/8201/1542">
          <input dir="ltr" className="ltr-value" autoComplete="off" {...control('reference')}/>
        </Field>
        <Field id="f-chamber" text="الغرفة" required={required.has('chamber')} error={errors.chamber}><input dir="auto" {...control('chamber')}/></Field>
        <Field id="f-judge" text="القاضي المقرر" required={required.has('judge')} error={errors.judge}><input dir="auto" {...control('judge')}/></Field>
        <Field id="f-prochaine" text="الجلسة المقبلة"><input type="date" dir="ltr" {...control('prochaine')}/></Field>
        <Field id="f-appealCourt" text="محكمة الاستئناف"><input dir="auto" list="appeal-courts" {...control('appealCourt')}/><datalist id="appeal-courts">{appealCourts.map(name => <option key={name} value={name}/>)}</datalist></Field>
        <Field id="f-theirRef" text="مرجع الخصم"><input dir="ltr" className="ltr-value" {...control('theirRef')}/></Field>
        <Field id="f-archiveRef" text="مرجع الأرشيف"><input dir="ltr" className="ltr-value" {...control('archiveRef')}/></Field>
      </div>
    </section>

    <section id="section-files" className="form-section" data-active={step === 'files'} tabIndex={-1} aria-labelledby="h-files">
      <header><span className="step-index">4</span><div><h2 id="h-files">المرفقات</h2><p>الوثائق تُحفظ مع الملف عند الضغط على «حفظ الملف».</p></div></header>
      <div className={`dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); addFiles([...event.dataTransfer.files]); }}>
        <Upload size={22}/>
        <p><b>اسحب الوثائق هنا</b> أو</p>
        <button type="button" className="btn btn-secondary" onClick={() => fileInput.current?.click()}><Paperclip size={16}/> اختيار ملفات</button>
        <input ref={fileInput} type="file" multiple hidden onChange={event => { addFiles([...event.target.files]); event.target.value = ''; }}/>
        <small>الحد الأقصى 20 م.ب للملف الواحد.</small>
      </div>
      {fileError && <p className="field-error" role="alert"><AlertCircle size={14}/> {fileError}</p>}
      {files.length > 0 && <ul className="attachment-list" aria-label="الوثائق المضافة">
        {files.map(item => <li key={item.key}>
          <Paperclip size={16} aria-hidden="true"/>
          <input dir="auto" aria-label="اسم الوثيقة" value={item.nom} onChange={event => setFiles(previous => previous.map(row => row.key === item.key ? { ...row, nom: event.target.value } : row))}/>
          <select aria-label="فئة الوثيقة" value={item.categorie} onChange={event => setFiles(previous => previous.map(row => row.key === item.key ? { ...row, categorie: event.target.value } : row))}>
            {choices(settings.documentCategories, item.categorie).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <small><bdi dir="ltr">{item.file.name}</bdi> · {size(item.file.size)}</small>
          <button type="button" className="btn btn-icon" aria-label={`إزالة ${item.nom}`} onClick={() => setFiles(previous => previous.filter(row => row.key !== item.key))}><Trash2 size={16}/></button>
        </li>)}
      </ul>}
      {existingDocs.length > 0 && <div className="existing-docs">
        <h3>وثائق مسجلة في هذا الملف ({existingDocs.length})</h3>
        <ul>{existingDocs.map(row => <li key={row.id}><FileText size={15} aria-hidden="true"/><span dir="auto">{row.nom}</span><small>{categoryLabel(settings, row.categorie)}</small></li>)}</ul>
      </div>}
    </section>

    <div className="form-actionbar" role="region" aria-label="حفظ الملف">
      <div className="form-actionbar-inner">
        <p className="form-state" aria-live="polite">
          {errorCount > 0 ? <span className="state-error"><AlertCircle size={16}/> {errorCount === 1 ? 'حقل واحد يحتاج إلى مراجعة' : `${errorCount} حقول تحتاج إلى مراجعة`}</span>
            : dirty ? <span>تغييرات غير محفوظة{files.length > 0 && ` · ${files.length} مرفق`}</span>
            : <span className="state-ok"><Check size={16}/> لا توجد تغييرات</span>}
        </p>
        <span className="cf-steps">
          <button type="button" className="btn btn-secondary" disabled={stepIndex <= 0} onClick={() => goTo(sections[stepIndex - 1][0])}><ChevronRight size={16}/> السابق</button>
          <button type="button" className="btn btn-secondary" disabled={stepIndex >= sections.length - 1} onClick={() => goTo(sections[stepIndex + 1][0])}>التالي <ChevronLeft size={16}/></button>
        </span>
        <button type="button" className="btn btn-secondary" onClick={cancel} disabled={saving}>إلغاء</button>
        <button type="submit" className="btn btn-primary" disabled={saving} aria-keyshortcuts="Control+S"><Save size={18}/> {saving ? 'جارٍ الحفظ…' : 'حفظ الملف'}</button>
      </div>
    </div>
  </form>;
}
