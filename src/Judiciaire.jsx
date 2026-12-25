import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, ClipboardPaste, Copy, ExternalLink, FileSearch, Gavel, GitBranch, History, Plus, RefreshCw, Send, ShieldCheck, Undo2, X } from 'lucide-react';
import { api } from './api.js';
import { formatDay, formatMoment } from './caseModel.js';
import {
  age, explication, fraicheurs, motifs, niveaux, nomDe, origine, originesSynchro, resultatsSynchro, sources, statutsAudience, statutsEcheance, typesFait, voie, voies,
} from './judiciaireLabels.js';
import { MAHAKIM_SUIVI_URL, partiesDossier } from './mahakim.js';
import { suivreSurMahakim } from './MahakimSuivi.jsx';
import './judiciaire.css';

/**
 * Lot P2, mode serveur : instances et faits de procédure (JUD-01), délais expliqués et validés (JUD-02),
 * suivi externe et écarts (JUD-03), publication au portail client (COM-02). Toutes les saisies se font
 * dans la page (formulaires intégrés, sans fenêtre) ; une saisie refusée par le serveur reste dans le formulaire.
 */

const Badge = ({ tone, children }) => <span className="dd-badge" data-tone={tone}>{children}</span>;
const Empty = ({ children }) => <p className="dd-empty">{children}</p>;

/** Formulaire intégré à la page : la saisie est conservée tant que l'enregistrement n'a pas réussi. */
export function InlineForm({ title, fields, initial = {}, submit = 'حفظ', onSubmit, onCancel }) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = key => event => setValues(previous => ({ ...previous, [key]: event.target.value }));
  return <form className="jd-form" aria-label={title} onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try { if (await onSubmit(values) !== false) onCancel?.(); }
    finally { setBusy(false); }
  }}>
    {title && <h3>{title}</h3>}
    <div className="form-grid">{fields.filter(Boolean).map(([key, text, type, options, required, hint]) => <label key={key} className={type === 'textarea' ? 'wide' : ''}>
      <span>{text}{required && <b aria-hidden="true"> *</b>}</span>
      {options ? <select value={values[key] ?? ''} onChange={set(key)} required={required}>
        {!required && <option value="">—</option>}
        {required && !values[key] && <option value="">اختر…</option>}
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select> : type === 'textarea' ? <textarea dir="auto" value={values[key] ?? ''} onChange={set(key)} required={required} minLength={required ? 10 : undefined}/>
        : <input dir={type === 'email' ? 'ltr' : 'auto'} type={type || 'text'} value={values[key] ?? ''} onChange={set(key)} required={required}/>}
      {hint && <small>{hint}</small>}
    </label>)}</div>
    <div className="jd-form-actions">
      {onCancel && <button type="button" className="outline" disabled={busy} onClick={onCancel}>إلغاء</button>}
      <button type="submit" className="primary" disabled={busy}><Check size={16}/> {busy ? 'جارٍ الحفظ…' : submit}</button>
    </div>
  </form>;
}

/** Exécute un appel, affiche le résultat ; renvoie false en cas d'échec (le formulaire garde la saisie). */
function useAction(notify, reload) {
  return useCallback(async (call, success) => {
    try {
      const result = await call();
      if (success) notify(typeof success === 'function' ? success(result) : success);
      await reload?.();
      return result ?? true;
    } catch (failure) {
      notify(failure.message || 'تعذر حفظ العملية.');
      return false;
    }
  }, [notify, reload]);
}

/** Un délai : date, statut, motif « à vérifier », calcul expliqué pas à pas et validation humaine. */
export function Echeance({ row, notify, onDone, dossierLabel, onOpenCase }) {
  const [mode, setMode] = useState('');
  const act = useAction(notify, onDone);
  const lignes = explication(row.calcul);
  const ouvert = ['A_VERIFIER', 'CALCULEE'].includes(row.statut);
  return <li className="jd-deadline" data-state={row.statut} data-late={row.depassee}>
    <div className="jd-deadline-head">
      <strong>{row.typeRecours ? `أجل ${voie(row.typeRecours)}` : 'أجل طعن يجب تحديد نوعه وتاريخه'}</strong>
      <bdi className="jd-date">{row.date ? formatDay(row.date) : 'بدون تاريخ'}</bdi>
      <Badge tone={row.statut}>{statutsEcheance[row.statut] || row.statut}</Badge>
      {row.depassee && <Badge tone="late">متجاوز</Badge>}
      {row.calcul?.jeu?.fictif && <Badge tone="fictif">قاعدة تجريبية غير مصادق عليها قانونيا</Badge>}
    </div>
    {dossierLabel && <button className="dd-link" onClick={onOpenCase}>{dossierLabel}</button>}
    {row.motif && <p className="jd-warning" role="note">{motifs[row.motif] || row.motif}</p>}
    {row.dateDepart && <p className="jd-muted">نقطة الانطلاق: <bdi>{formatDay(row.dateDepart)}</bdi>{row.valideLe && <> · صودق عليه في {formatMoment(row.valideLe)}</>}</p>}
    {lignes.length > 0 && <details className="jd-explain"><summary>طريقة الحساب</summary>
      <ol>{lignes.map((line, index) => <li key={index}>{line}</li>)}</ol>
      {origine(row.calcul) && <p className="jd-muted">{origine(row.calcul)}</p>}
    </details>}
    {ouvert && !mode && <div className="jd-row-actions">
      {row.statut === 'CALCULEE' && <button className="primary" onClick={() => act(() => api.post(`/echeances/${row.id}/validation`, { version: row.version }), 'تمت المصادقة على الأجل.')}><ShieldCheck size={15}/> مصادقة على التاريخ المحسوب</button>}
      <button className="outline" onClick={() => setMode('date')}>{row.statut === 'A_VERIFIER' ? 'تحديد التاريخ يدويا' : 'تصحيح التاريخ'}</button>
    </div>}
    {mode === 'date' && <InlineForm title="تحديد تاريخ الأجل" submit="مصادقة"
      initial={{ date: row.date || '' }}
      fields={[['date', 'التاريخ المعتمد', 'date', null, true], ['justification', 'التعليل (10 أحرف على الأقل)', 'textarea', null, true]]}
      onCancel={() => setMode('')}
      onSubmit={values => act(() => api.post(`/echeances/${row.id}/validation`, { version: row.version, date: values.date, justification: values.justification.trim() }), 'تمت المصادقة على الأجل.')}/>}
  </li>;
}

/** Aperçu des délais ouverts d'un dossier (carte de la fiche, mode serveur). */
export function EcheancesApercu({ dossierId, today, onOpen }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get(`/dossiers/${dossierId}/echeances`).then(result => alive && setRows(result)).catch(() => alive && setRows([]));
    return () => { alive = false; };
  }, [dossierId]);
  const open = (rows || []).filter(row => ['A_VERIFIER', 'CALCULEE', 'VALIDEE'].includes(row.statut));
  if (rows === null) return <Empty>جارٍ التحميل…</Empty>;
  return <>
    {open.length ? <ul className="dd-deadlines">{open.slice(0, 5).map(row => <li key={row.id} data-late={row.depassee || (row.date && row.date < today)}>
      <span>{row.typeRecours ? `أجل ${voie(row.typeRecours)}` : 'أجل طعن للتحديد'} · <small>{statutsEcheance[row.statut]}</small></span><bdi>{row.date ? formatDay(row.date) : 'للتحقق'}</bdi>
    </li>)}</ul> : <Empty>لا توجد آجال طعن مفتوحة.</Empty>}
    <button className="outline dd-add" onClick={onOpen}><Gavel size={15}/> المساطر والآجال</button>
  </>;
}

/** Libellés par défaut posés par le serveur (« Recours : APPEL », « Audience ») rendus en arabe ; une saisie reste telle quelle. */
const libelleChrono = item => {
  if (item.nature === 'AUDIENCE' && item.libelle === 'Audience') return '';
  const recours = item.type === 'RECOURS' && /^Recours : ([A-Z_]+)$/.exec(item.libelle || '');
  return recours ? voie(recours[1]) : item.libelle;
};

/** Ordre d'affichage : chaque instance suivie de ses instances filles (appel, cassation, exécution). */
function arbre(procedures) {
  const result = [];
  const visit = (row, depth) => {
    result.push({ ...row, depth });
    procedures.filter(item => item.parentId === row.id).forEach(child => visit(child, depth + 1));
  };
  procedures.filter(row => !row.parentId || !procedures.some(item => item.id === row.parentId)).forEach(row => visit(row, 0));
  return result;
}

const divergenceTexte = row => {
  const ext = row.valeurExterne || {};
  const int = row.valeurInterne || {};
  if (row.nature === 'ECART_AUDIENCE') return `المصدر يشير إلى جلسة في ${formatDay(ext.date)}${ext.heure ? ` على ${ext.heure}` : ''}، والمسجل في المكتب: ${int.audience ? formatDay(int.audience.date) : 'لا شيء'}.`;
  return `تغيّر في المصدر: «${ext.libelle || ''}» بتاريخ ${formatDay(ext.date)} (المسجل: «${int.libelle || ''}» بتاريخ ${formatDay(int.date)}).`;
};

export function Divergences({ rows, notify, onDone, labelFor }) {
  const act = useAction(notify, onDone);
  if (!rows.length) return <Empty>لا توجد فروق تنتظر المراجعة.</Empty>;
  return <ul className="jd-list">{rows.map(row => <li key={row.id}>
    <div><Badge tone="A_VERIFIER">{row.nature === 'ECART_AUDIENCE' ? 'فرق في الجلسات' : 'تغيير في المصدر'}</Badge>{labelFor && <span className="jd-muted"> {labelFor(row)}</span>}</div>
    <p dir="auto">{divergenceTexte(row)}</p>
    <small className="jd-muted">رُصد في {formatMoment(row.createdAt)}</small>
    <div className="jd-row-actions">
      <button className="primary" onClick={() => act(() => api.post(`/divergences/${row.id}/acceptation`, {}), 'اعتُمدت قيمة المصدر وأعيد حساب ما يتعلق بها.')}><Check size={15}/> اعتماد قيمة المصدر</button>
      <button className="outline" onClick={() => act(() => api.post(`/divergences/${row.id}/rejet`, {}), 'رُفض الفرق؛ بقيت القيمة المسجلة في المكتب.')}><X size={15}/> الإبقاء على المسجل</button>
    </div>
  </li>)}</ul>;
}

const PORTAIL_MAHAKIM = MAHAKIM_SUIVI_URL;

/**
 * Import du résultat de suivi copié depuis mahakim.ma (JUD-03). L'avocat consulte lui-même le portail ; le texte collé
 * est analysé sur le serveur du cabinet (aperçu sans écriture), puis importé après confirmation. Rien n'est envoyé ailleurs.
 */
function ImportMahakim({ procedure, portail, act, onClose }) {
  const [texte, setTexte] = useState('');
  const [apercu, setApercu] = useState(null);
  const [confirme, setConfirme] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');
  const pret = Boolean(procedure.referenceJudiciaire && procedure.juridiction);

  const analyser = async () => {
    setBusy(true);
    setErreur('');
    setConfirme(false);
    try { setApercu(await api.post(`/procedures/${procedure.id}/suivi/import/apercu`, { texte })); }
    catch (failure) { setApercu(null); setErreur(failure.message); }
    finally { setBusy(false); }
  };
  const importer = async () => {
    setBusy(true);
    const result = await act(() => api.post(`/procedures/${procedure.id}/suivi/import`, { texte, confirme: true }), ({ journal }) =>
      `اكتمل الاستيراد — عناصر جديدة: ${journal.nouveaux} · فروق للمراجعة: ${journal.divergences}${journal.inchanges ? ` · دون تغيير: ${journal.inchanges}` : ''}.`);
    setBusy(false);
    if (result) onClose();
  };

  return <section className="jd-form jd-import" aria-label="استيراد من mahakim.ma">
    <h3>استيراد من mahakim.ma</h3>
    <ol className="jd-steps">
      <li>افتح <a href={portail} target="avocium-mahakim" rel="noopener noreferrer">صفحة تتبع الملفات على mahakim.ma</a>، وابحث عن الملف <bdi dir="ltr">{procedure.referenceJudiciaire || '—'}</bdi>{partiesDossier(procedure.referenceJudiciaire) && <> (الرقم الكامل <bdi dir="ltr">{partiesDossier(procedure.referenceJudiciaire).complet}</bdi>)</>} لدى {procedure.juridiction || '—'}.</li>
      <li>حدد كل نص النتيجة (Ctrl+A) وانسخه (Ctrl+C).</li>
      <li>ألصقه هنا ثم اضغط «تحليل النص»، وراجع ما تم التعرف عليه قبل الاستيراد.</li>
    </ol>
    <p className="jd-muted">يُحلَّل النص داخل خادم المكتب ولا يُرسل إلى أي جهة خارجية، ولا يُحفظ بعد الاستيراد.</p>
    {!pret ? <p className="jd-warning">أدخل رقم الملف الكامل والمحكمة لهذه الدرجة قبل الاستيراد.</p> : <>
      <label className="jd-paste"><span>نص نتيجة التتبع</span>
        <textarea dir="rtl" rows={8} value={texte} placeholder="ألصق هنا نص نتيجة تتبع الملف…"
          onChange={event => { setTexte(event.target.value); setApercu(null); setConfirme(false); }}/>
      </label>
      <div className="jd-form-actions">
        <button type="button" className="outline" disabled={busy} onClick={onClose}>إلغاء</button>
        <button type="button" className="primary" disabled={busy || !texte.trim()} onClick={analyser}><FileSearch size={16}/> تحليل النص</button>
      </div>
      {erreur && <p className="jd-warning" role="alert">{erreur}</p>}
      {apercu && <div className="jd-preview" aria-live="polite">
        <p className="jd-preview-head">
          {apercu.correspondance === true && <span className="jd-ok"><Check size={15}/> رقم الملف مطابق: <bdi dir="ltr">{procedure.referenceJudiciaire}</bdi></span>}
          {apercu.correspondance === null && <span className="jd-muted">لم يُعثر على رقم الملف في النص؛ تأكد بنفسك أنه نتيجة هذا الملف.</span>}
          {apercu.tribunal && <span className="jd-muted">{apercu.tribunal}</span>}
        </p>
        {apercu.avertissements.map(item => <p key={item} className="jd-warning">{item}</p>)}
        {apercu.elements.length ? <div className="jd-preview-wrap"><table className="jd-preview-table">
          <thead><tr><th scope="col">التاريخ</th><th scope="col">النوع</th><th scope="col">البيان</th></tr></thead>
          <tbody>{apercu.elements.map(item => <tr key={item.cle}>
            <td><bdi>{formatDay(item.date)}</bdi></td>
            <td><Badge tone={item.type}>{nomDe(typesFait, item.type)}</Badge></td>
            <td dir="auto">{item.type === 'AUDIENCE' ? (item.heure ? <>على الساعة <bdi dir="ltr">{item.heure}</bdi></> : <span className="jd-muted">—</span>) : item.libelle}</td>
          </tr>)}</tbody>
        </table></div>
          : <p className="jd-warning">لم يُتعرف على أي تاريخ أو إجراء في النص. تحقق من أنك نسخت نتيجة التتبع كاملة.</p>}
        {apercu.lignesIgnorees > 0 && <p className="jd-muted">أسطر دون تاريخ لم تُعتمد (عناوين وبيانات الملف): {apercu.lignesIgnorees}</p>}
        {apercu.elements.length > 0 && apercu.correspondance !== false && <>
          <label className="check-line jd-confirm"><input type="checkbox" checked={confirme} onChange={event => setConfirme(event.target.checked)}/>
            تحققت من أن هذه النتيجة تطابق رقم الملف والمحكمة والمرحلة المعروضة.</label>
          <p className="jd-muted">الجلسات المقبلة غير المسجلة والتغييرات على ما سبق استيراده تُعرض في «الفروق» للمصادقة، ولا يُعدَّل أي شيء تلقائيا.</p>
          <div className="jd-form-actions">
            <button type="button" className="primary" disabled={!confirme || busy} onClick={importer}><Check size={16}/> استيراد العناصر ({apercu.elements.length})</button>
          </div>
        </>}
      </div>}
    </>}
  </section>;
}

/** Onglet « المساطر والآجال » de la fiche dossier. */
export default function Judiciaire({ dossier, data, today, notify, onChanged }) {
  const [state, setState] = useState({ loading: true });
  const [open, setOpen] = useState('');
  const [jeton, setJeton] = useState(null);
  const id = dossier.id;

  const reload = useCallback(async () => {
    const [procedures, chronologie, source, divergences, publications, acces] = await Promise.allSettled([
      api.get(`/dossiers/${id}/procedures`), api.get(`/dossiers/${id}/chronologie`), api.get('/suivi/source'),
      api.get(`/divergences?dossierId=${id}`), api.get(`/dossiers/${id}/publications`), api.get('/portail/acces'),
    ]);
    if (procedures.status === 'rejected') { setState({ loading: false, error: procedures.reason.message }); return; }
    const suivis = await Promise.all(procedures.value.filter(row => row.suivi).map(row => api.get(`/procedures/${row.id}/suivi`).then(result => [row.id, result]).catch(() => [row.id, null])));
    const value = settled => (settled.status === 'fulfilled' ? settled.value : null);
    setState({
      loading: false, procedures: procedures.value, chronologie: value(chronologie) || [], source: value(source),
      divergences: value(divergences) || [], publications: value(publications), acces: value(acces), suivis: Object.fromEntries(suivis),
    });
  }, [id]);
  useEffect(() => { reload(); }, [reload]);
  const refresh = useCallback(async () => { await reload(); onChanged?.(); }, [reload, onChanged]);
  const act = useAction(notify, refresh);
  const close = () => setOpen('');

  if (state.loading) return <section className="dd-card"><Empty>جارٍ تحميل المساطر…</Empty></section>;
  if (state.error) return <section className="dd-card"><p className="jd-warning" role="alert">{state.error}</p><button className="outline" onClick={reload}>إعادة المحاولة</button></section>;

  const procedures = state.procedures;
  const evenements = procedures.flatMap(row => row.evenements);
  const decisions = evenements.filter(row => ['DECISION', 'EXPERTISE'].includes(row.type) && !row.annuleLe);
  const clients = (dossier._links || []).filter(row => row.role === 'CLIENT');
  const audiencesDossier = data.audiences.filter(row => row.dossier === id && row.date);
  const piecesDossier = data.documents.filter(row => row.dossier === id && row._versionId);
  const procedureLabel = row => [nomDe(niveaux, row.niveau), row.juridiction, row.referenceJudiciaire].filter(Boolean).join(' — ');
  const goTo = procedureId => document.getElementById(`proc-${procedureId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const instanceFields = parent => [
    ['niveau', 'الدرجة', 'select', niveaux, true], ['juridiction', 'المحكمة', 'text'], ['referenceJudiciaire', 'رقم الملف بالمحكمة', 'text'],
    ['chambre', 'الغرفة', 'text'], ['juge', 'القاضي المقرر', 'text'], ['ouverteLe', 'تاريخ الفتح', 'date'],
    !parent && procedures.length ? ['parentId', 'الدرجة الأصلية', 'select', procedures.map(row => [row.id, procedureLabel(row)])] : null,
  ];
  const clean = values => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '' && value !== undefined).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));

  const suiviBloc = row => {
    const source = state.source;
    const entry = state.suivis[row.id];
    const detail = entry?.suivi;
    const journal = entry?.journal || [];
    const automatique = Boolean(source?.active);
    const pret = Boolean(row.referenceJudiciaire && row.juridiction);
    const importOuvert = open === `import-${row.id}`;
    const portail = source?.portail || PORTAIL_MAHAKIM;
    const copier = async () => {
      const complet = partiesDossier(row.referenceJudiciaire)?.complet;
      try { await navigator.clipboard.writeText(complet || row.referenceJudiciaire); notify(complet ? `نُسخ الرقم الكامل ${complet} (السنة + الرمز + الرقم). ألصقه في خانة البحث على mahakim.ma.` : 'نُسخ رقم الملف. ألصقه في خانة البحث على mahakim.ma.'); }
      catch { notify('تعذر النسخ التلقائي؛ انسخ الرقم يدويا.'); }
    };
    const etat = !automatique ? 'الاتصال الآلي ببوابة محاكم في انتظار الترخيص. يبقى الاستيراد اليدوي متاحا.'
      : detail?.actif ? `يُحيَّن هذا الملف تلقائيا من محاكم في الساعات: ${(source.creneaux || []).join('، ')} (بتوقيت المغرب). يتوصل المحامي المسؤول بإشعار عند كل جديد.`
      : 'التحيين التلقائي غير مفعل لهذه الدرجة.';
    return <div className="jd-mahakim">
      <div className="jd-mahakim-head">
        <strong>تتبع محاكم mahakim.ma</strong>
        {source?.donneesFictives && <Badge tone="fictif">محاكاة — بيانات وهمية</Badge>}
        {detail && <Badge tone={detail.fraicheur}>{fraicheurs[detail.fraicheur]}</Badge>}
      </div>
      <p className="jd-muted">{etat}</p>
      {detail && <p className="jd-muted">آخر تحقق ناجح: {detail.dernierSucces ? `${formatMoment(detail.dernierSucces)} (${age(detail.ageMinutes)})` : 'لم يتم التحقق بعد'}
        {automatique && detail.dernierEssai && <> · آخر محاولة: {formatMoment(detail.dernierEssai)}</>}</p>}
      {automatique && detail?.derniereErreur && <p className="jd-muted">محاولات فاشلة متتالية: {detail.echecsConsecutifs} — المحاولة التالية {formatMoment(detail.prochainEssai)}. البيانات المسجلة محفوظة، ويمكن الاستيراد اليدوي.</p>}
      {!pret && <p className="jd-warning">أدخل رقم الملف الكامل والمحكمة لهذه الدرجة لتتبعها على محاكم.</p>}
      <div className="jd-row-actions">
        <button className="outline" onClick={() => suivreSurMahakim(row.referenceJudiciaire, notify)}><ExternalLink size={15}/> تتبع على mahakim.ma</button>
        {row.referenceJudiciaire && <button className="outline" onClick={copier}><Copy size={15}/> نسخ رقم الملف</button>}
        <button className="outline" aria-expanded={importOuvert} onClick={() => setOpen(importOuvert ? '' : `import-${row.id}`)}><ClipboardPaste size={15}/> استيراد من mahakim.ma</button>
        {automatique && detail?.actif && <button className="outline" onClick={() => act(() => api.post(`/procedures/${row.id}/suivi/synchronisation`, {}), result => ({
          NOUVEAUTES: `تم التحيين — عناصر جديدة: ${result.journal.nouveaux} · فروق للمراجعة: ${result.journal.divergences}.`,
          INCHANGE: 'تم التحيين: لا جديد في محاكم.',
          ECHEC: 'تعذر الوصول إلى محاكم. البيانات المسجلة محفوظة، ويمكنكم الاستيراد اليدوي.',
        })[result.journal.resultat])}><RefreshCw size={15}/> تحيين من محاكم</button>}
        {automatique && detail && (detail.actif
          ? <button className="outline" onClick={() => act(() => api.del(`/procedures/${row.id}/suivi`), 'أوقف التحيين التلقائي لهذه الدرجة.')}>إيقاف التحيين التلقائي</button>
          : pret && <button className="outline" onClick={() => act(() => api.post(`/procedures/${row.id}/suivi`, {}), 'فُعّل التحيين التلقائي لهذه الدرجة.')}><RefreshCw size={15}/> تفعيل التحيين التلقائي</button>)}
        {automatique && !detail && pret && <button className="outline" onClick={() => act(() => api.post(`/procedures/${row.id}/suivi`, {}), 'فُعّل التحيين التلقائي لهذه الدرجة.')}><RefreshCw size={15}/> تفعيل التحيين التلقائي</button>}
      </div>
      {importOuvert && <ImportMahakim procedure={row} portail={portail} act={act} onClose={close}/>}
      {journal.length > 0 && <details className="jd-journal">
        <summary>سجل التحيين ({journal.length})</summary>
        <ul>{journal.slice(0, 10).map(item => <li key={item.id}>
          <bdi>{formatMoment(item.debut)}</bdi> · {originesSynchro[item.origine] || item.origine} · {resultatsSynchro[item.resultat] || item.resultat}
          {item.resultat !== 'ECHEC' && <span className="jd-muted"> — جديد: {item.nouveaux} · فروق: {item.divergences}</span>}
        </li>)}</ul>
      </details>}
    </div>;
  };

  const faitRow = (row, procedure) => {
    const notifications = evenements.filter(item => item.lieAId === row.id && item.type === 'NOTIFICATION');
    const recours = evenements.filter(item => item.lieAId === row.id && item.type === 'RECOURS' && !item.annuleLe);
    const echeances = procedure.echeances.filter(item => item.decisionId === row.id);
    return <li key={row.id} className="jd-fact" data-cancelled={Boolean(row.annuleLe)} id={`fait-${row.id}`}>
      <div className="jd-fact-head">
        <Badge tone={row.type}>{nomDe(typesFait, row.type)}</Badge>
        <bdi className="jd-date">{row.date ? formatDay(row.date) : 'بدون تاريخ'}</bdi>
        <span dir="auto" className="jd-fact-title">{row.libelle}</span>
        {row.annuleLe && <Badge tone="Annulée">ملغى</Badge>}
      </div>
      <small className="jd-muted">{sources[row.source] || row.source}{row.auteur?.nom && ` · ${row.auteur.nom}`} · سُجّل في {formatMoment(row.enregistreLe)}{row.details?.motifAnnulation && ` · سبب الإلغاء: ${row.details.motifAnnulation}`}</small>
      {row.type === 'DECISION' && !row.annuleLe && <div className="jd-links">
        <span>التبليغ: {notifications.filter(item => !item.annuleLe).length ? notifications.filter(item => !item.annuleLe).map(item => <bdi key={item.id}>{formatDay(item.date)} </bdi>) : <b className="jd-missing">غير مسجل</b>}</span>
        {recours.map(item => {
          const target = procedures.find(proc => proc.id === item.procedureCibleId);
          const first = target?.audiences.find(audience => audience.statut !== 'ANNULEE');
          return <span key={item.id}>الطعن: {voie(item.details?.typeRecours)} في <bdi>{formatDay(item.date)}</bdi>
            {target && <> · <button className="dd-link" onClick={() => goTo(target.id)}><GitBranch size={13}/> {procedureLabel(target)}</button></>}
            {target && <> · الجلسة الأولى: {first ? <bdi>{formatDay(first.date)}{first.heure && ` ${first.heure}`}</bdi> : 'غير محددة بعد'}</>}
          </span>;
        })}
      </div>}
      {echeances.length > 0 && <ul className="jd-deadlines">{echeances.map(item => <Echeance key={item.id} row={item} notify={notify} onDone={refresh}/>)}</ul>}
      {!row.annuleLe && row.source === 'SAISIE' && !open.endsWith(row.id) && <div className="jd-row-actions">
        {row.type === 'DECISION' && <>
          <button className="outline" onClick={() => setOpen(`notif:${row.id}`)}><Send size={14}/> تسجيل التبليغ</button>
          <button className="outline" onClick={() => setOpen(`recours:${row.id}`)}><GitBranch size={14}/> تسجيل طعن</button>
        </>}
        <button className="dd-link" onClick={() => setOpen(`annuler:${row.id}`)}><Undo2 size={13}/> إلغاء الواقعة</button>
      </div>}
      {open === `notif:${row.id}` && <InlineForm title="تسجيل تبليغ الحكم" initial={{ date: today }} onCancel={close}
        fields={[['date', 'تاريخ التبليغ', 'date', null, true], ['libelle', 'البيان', 'text', null, true], ['partieId', 'الطرف المبلَّغ', 'select', (dossier._links || []).map(link => [link.partieId, link.nom])]]}
        onSubmit={values => act(() => api.post(`/procedures/${row.procedureId}/evenements`, { type: 'NOTIFICATION', lieAId: row.id, ...clean(values) }), 'سُجّل التبليغ وأعيد حساب الآجال.')}/>}
      {open === `recours:${row.id}` && <InlineForm title="تسجيل طعن — تُفتح درجة جديدة مرتبطة" initial={{ date: today, typeRecours: procedure.niveau === 'APPEL' ? 'CASSATION' : 'APPEL' }} onCancel={close}
        fields={[['typeRecours', 'نوع الطعن', 'select', voies.map(([code, name]) => [code, name]), true], ['date', 'تاريخ الطعن', 'date', null, true],
          ['juridiction', 'المحكمة المختصة', 'text'], ['referenceJudiciaire', 'رقم الملف الجديد', 'text'], ['chambre', 'الغرفة', 'text']]}
        onSubmit={values => {
          const niveau = voies.find(([code]) => code === values.typeRecours)?.[2] || procedure.niveau;
          return act(() => api.post(`/evenements/${row.id}/recours`, { ...clean(values), niveau }), `سُجّل الطعن وفُتحت درجة ${nomDe(niveaux, niveau)}.`);
        }}/>}
      {open === `annuler:${row.id}` && <InlineForm title="إلغاء الواقعة (تبقى ظاهرة في السجل)" submit="تأكيد الإلغاء" onCancel={close}
        fields={[['motif', 'سبب الإلغاء', 'textarea', null, true]]}
        onSubmit={values => act(() => api.post(`/evenements/${row.id}/annulation`, { motif: values.motif.trim() }), 'أُلغيت الواقعة وأعيد حساب الآجال المرتبطة.')}/>}
    </li>;
  };

  const publications = state.publications || [];
  const comptes = (state.acces?.comptes || []).filter(compte => compte.parties.some(partie => clients.some(client => client.partieId === partie.id)));

  return <div className="jd">
    <section className="dd-card">
      <header><Gavel size={17}/><h2>درجات التقاضي</h2>
        {open !== 'instance' && <button className="primary dd-add" onClick={() => setOpen('instance')}><Plus size={16}/> درجة جديدة</button>}</header>
      <p className="dd-hint">كل درجة (ابتدائية، استئناف، نقض، تنفيذ) بوقائعها: الأحكام، التبليغات، الخبرات، الطعون وإجراءات التنفيذ. الطعن في حكم يفتح درجة جديدة مرتبطة به، وتُحسب آجال الطعن انطلاقا من الحكم وتبليغه.</p>
      {open === 'instance' && <InlineForm title="درجة جديدة" initial={{ niveau: dossier.level === 'appel' ? 'APPEL' : 'PREMIERE_INSTANCE', ouverteLe: today }} onCancel={close}
        fields={instanceFields(false)}
        onSubmit={values => act(() => api.post(`/dossiers/${id}/procedures`, clean(values)), 'أضيفت الدرجة.')}/>}
      {!procedures.length && <Empty>لا توجد درجات مسجلة لهذا الملف.</Empty>}
    </section>

    {arbre(procedures).map(row => <section key={row.id} id={`proc-${row.id}`} className="dd-card jd-instance" style={{ '--depth': row.depth }}>
      <header><GitBranch size={17}/><h2>{nomDe(niveaux, row.niveau)}{row.typeRecours && <small> · {voie(row.typeRecours)}</small>}</h2>
        {row.parentId && <button className="dd-link" onClick={() => goTo(row.parentId)}>الدرجة الأصلية</button>}</header>
      <dl className="dd-info">
        <div><dt>المحكمة</dt><dd>{row.juridiction || '—'}</dd></div>
        <div><dt>رقم الملف</dt><dd><bdi dir="ltr">{row.referenceJudiciaire || '—'}</bdi></dd></div>
        <div><dt>الغرفة</dt><dd>{row.chambre || '—'}</dd></div>
        <div><dt>تاريخ الفتح</dt><dd>{row.ouverteLe ? formatDay(row.ouverteLe) : '—'}</dd></div>
        {row.parties?.length > 0 && <div className="wide"><dt>الأطراف</dt><dd>{row.parties.map(item => <span key={item.id} className="dd-party"><bdi>{item.nom}</bdi> <small>({item.role === 'CLIENT' ? 'موكل' : item.role === 'ADVERSAIRE' ? 'خصم' : item.role})</small></span>)}</dd></div>}
      </dl>
      {suiviBloc(row)}

      <h3 className="jd-sub"><CalendarDays size={15}/> الجلسات</h3>
      {row.audiences.length ? <ul className="jd-list jd-compact">{row.audiences.map(item => <li key={item.id}>
        <bdi className="jd-date">{item.date ? formatDay(item.date) : 'بدون تاريخ'}{item.heure && ` ${item.heure}`}</bdi> <Badge>{statutsAudience[item.statut] || item.statut}</Badge> <span dir="auto">{item.objet}</span>
      </li>)}</ul> : <Empty>لا توجد جلسات مرتبطة بهذه الدرجة.</Empty>}
      {open === `audience:${row.id}` ? <InlineForm title="جلسة لهذه الدرجة" initial={{ heure: '09:00', tribunal: row.juridiction || '' }} onCancel={close}
        fields={[['date', 'التاريخ', 'date', null, true], ['heure', 'الساعة', 'time'], ['tribunal', 'المحكمة', 'text'], ['salle', 'القاعة', 'text'], ['objet', 'الموضوع', 'text']]}
        onSubmit={values => act(() => api.post(`/dossiers/${id}/audiences`, { ...clean(values), procedureId: row.id }), 'أضيفت الجلسة وبُرمج التذكير.')}/>
        : <button className="dd-link" onClick={() => setOpen(`audience:${row.id}`)}><Plus size={13}/> إضافة جلسة لهذه الدرجة</button>}

      <h3 className="jd-sub"><History size={15}/> الوقائع والآجال</h3>
      {row.evenements.filter(item => item.type !== 'RECOURS').length ? <ul className="jd-facts">{row.evenements.filter(item => item.type !== 'RECOURS').map(item => faitRow(item, row))}</ul> : <Empty>لا توجد وقائع مسجلة.</Empty>}
      {row.echeances.filter(item => !item.decisionId).length > 0 && <ul className="jd-deadlines">{row.echeances.filter(item => !item.decisionId).map(item => <Echeance key={item.id} row={item} notify={notify} onDone={refresh}/>)}</ul>}
      {open === `fait:${row.id}` ? <InlineForm title="تسجيل واقعة" initial={{ type: 'DECISION', date: today }} onCancel={close}
        fields={[['type', 'نوع الواقعة', 'select', typesFait, true], ['date', 'التاريخ', 'date'], ['libelle', 'البيان (مثال: حكم ابتدائي بالأداء)', 'text', null, true],
          decisions.length ? ['lieAId', 'مرتبطة بـ (للتبليغ: الحكم أو الخبرة المبلغة)', 'select', decisions.map(item => [item.id, `${nomDe(typesFait, item.type)} ${formatDay(item.date)} — ${item.libelle}`])] : null]}
        onSubmit={values => {
          if (values.type === 'NOTIFICATION' && !values.lieAId) { notify('اختر الحكم أو الخبرة موضوع التبليغ.'); return false; }
          const body = clean(values);
          if (body.type !== 'NOTIFICATION') delete body.lieAId;
          return act(() => api.post(`/procedures/${row.id}/evenements`, body), result => result.echeances?.length ? `سُجّلت الواقعة وحُسب ${result.echeances.length} أجل للمراجعة.` : 'سُجّلت الواقعة.');
        }}/>
        : <button className="primary dd-add" onClick={() => setOpen(`fait:${row.id}`)}><Plus size={16}/> تسجيل واقعة</button>}
    </section>)}

    {state.divergences.length > 0 && <section className="dd-card">
      <header><RefreshCw size={17}/><h2>فروق المتابعة الآلية</h2></header>
      <p className="dd-hint">لا يُكتب أي تغيير من المصدر الخارجي في الملف دون مراجعة.</p>
      <Divergences rows={state.divergences} notify={notify} onDone={refresh}/>
    </section>}

    <section className="dd-card">
      <header><History size={17}/><h2>التسلسل الزمني</h2></header>
      {state.chronologie.length ? <ol className="jd-timeline">{state.chronologie.map(item => <li key={`${item.nature}-${item.id}`} data-cancelled={item.annule}>
        <bdi className="jd-date">{item.date ? formatDay(item.date) : 'بدون تاريخ'}</bdi>
        <div>
          <b>{item.nature === 'AUDIENCE' ? `جلسة (${statutsAudience[item.type] || item.type})` : item.nature === 'INSTANCE' ? `فتح درجة: ${nomDe(niveaux, item.niveau)}` : nomDe(typesFait, item.type)}</b>
          {item.nature !== 'INSTANCE' && libelleChrono(item) && <span dir="auto"> — {libelleChrono(item)}</span>}
          {item.niveau && item.nature !== 'INSTANCE' && <small> · {nomDe(niveaux, item.niveau)}</small>}
          <small className="jd-muted">{sources[item.source] || item.source} · {item.auteur?.nom || 'غير معروف'} · سُجّل في {formatMoment(item.enregistreLe)}{item.annule && ' · ملغى'}</small>
        </div>
      </li>)}</ol> : <Empty>لا توجد عناصر بعد.</Empty>}
    </section>

    {state.publications && <section className="dd-card">
      <header><Send size={17}/><h2>بوابة الموكل</h2></header>
      <p className="dd-hint">لا يرى الموكل إلا ما يُنشر له صراحة: حالة الملف، جلسة، أو نسخة من وثيقة. الملاحظات الداخلية لا تُنشر أبدا.</p>
      {!clients.length && <Empty>لا يوجد موكل مرتبط بهذا الملف.</Empty>}
      {clients.map(client => {
        const mine = publications.filter(row => row.partieId === client.partieId && !row.retireLe);
        const key = client.partieId;
        return <div key={key} className="jd-client">
          <h3><bdi>{client.nom}</bdi></h3>
          {mine.length ? <ul className="jd-list jd-compact">{mine.map(row => {
            const audience = row.type === 'AUDIENCE' && audiencesDossier.find(item => item.id === row.audienceId);
            const piece = row.type === 'DOCUMENT' && data.documents.find(item => item._versionId === row.versionId);
            return <li key={row.id}>
              <Badge>{row.type === 'AUDIENCE' ? 'جلسة' : row.type === 'DOCUMENT' ? 'وثيقة' : 'حالة الملف'}</Badge>
              <span dir="auto">{audience ? formatDay(audience.date) : piece ? piece.nom : row.contenu?.message || row.contenu?.statut || ''}</span>
              <small className="jd-muted"> · نُشر في {formatMoment(row.publieLe)}</small>
              <button className="dd-link" onClick={() => act(() => api.del(`/publications/${row.id}`), 'سُحب النشر.')}><X size={13}/> سحب</button>
            </li>;
          })}</ul> : <Empty>لم يُنشر شيء لهذا الموكل.</Empty>}
          {open === `pub:${key}` ? <InlineForm title="نشر للموكل" initial={{ type: 'STATUT' }} onCancel={close}
            fields={[['type', 'ما يُنشر', 'select', [['STATUT', 'حالة الملف'], ['AUDIENCE', 'جلسة'], ['DOCUMENT', 'وثيقة']], true],
              ['audienceId', 'الجلسة (عند نشر جلسة)', 'select', audiencesDossier.map(item => [item.id, `${formatDay(item.date)} ${item.heure || ''} — ${item.tribunal || ''}`])],
              ['versionId', 'الوثيقة (عند نشر وثيقة)', 'select', piecesDossier.map(item => [item._versionId, item.nom])],
              ['message', 'رسالة للموكل (حالة الملف)', 'textarea']]}
            onSubmit={values => {
              if (values.type === 'AUDIENCE' && !values.audienceId) { notify('اختر الجلسة.'); return false; }
              if (values.type === 'DOCUMENT' && !values.versionId) { notify('اختر الوثيقة.'); return false; }
              const call = values.type === 'DOCUMENT' ? () => api.post(`/documents/versions/${values.versionId}/publications`, { partieId: key })
                : values.type === 'AUDIENCE' ? () => api.post(`/dossiers/${id}/publications`, { type: 'AUDIENCE', partieId: key, audienceId: values.audienceId })
                : () => api.post(`/dossiers/${id}/publications`, { type: 'STATUT', partieId: key, ...(values.message?.trim() ? { message: values.message.trim() } : {}) });
              return act(call, 'نُشر العنصر في بوابة الموكل.');
            }}/>
            : <button className="outline dd-add" onClick={() => setOpen(`pub:${key}`)}><Plus size={15}/> نشر للموكل</button>}
        </div>;
      })}

      {state.acces && clients.length > 0 && <div className="jd-client">
        <h3>حسابات البوابة</h3>
        {comptes.length ? <ul className="jd-list jd-compact">{comptes.map(compte => <li key={compte.appartenanceId}>
          <bdi>{compte.nom}</bdi> <small dir="ltr">{compte.email}</small> {!compte.actif && <Badge tone="Annulée">موقوف</Badge>}
          <span className="jd-muted"> · {compte.parties.map(partie => partie.nom).join('، ')}</span>
          {compte.actif && <button className="dd-link" onClick={() => window.confirm(`إيقاف حساب ${compte.nom}؟ سيُمنع فورا من الاطلاع والتنزيل.`) && act(() => api.post(`/portail/acces/${compte.appartenanceId}/revocation`, {}), 'أوقف الحساب وأغلقت جلساته.')}><X size={13}/> إيقاف الحساب</button>}
        </li>)}</ul> : <Empty>لا يوجد حساب بوابة لموكلي هذا الملف.</Empty>}
        {jeton && <div className="jd-token" role="status">
          <p>رمز الدعوة لـ <bdi dir="ltr">{jeton.email}</bdi> (صالح إلى {formatMoment(jeton.expireLe)}). يظهر مرة واحدة فقط؛ أرسله للموكل بالوسيلة التي تختارها.</p>
          <code dir="ltr">{jeton.jeton}</code>
          <div className="jd-row-actions"><button className="outline" onClick={() => navigator.clipboard?.writeText(jeton.jeton).then(() => notify('نُسخ الرمز.'))}><Copy size={14}/> نسخ</button><button className="dd-link" onClick={() => setJeton(null)}>إخفاء</button></div>
        </div>}
        {open === 'invitation' ? <InlineForm title="دعوة موكل إلى البوابة" initial={{ partieId: clients[0]?.partieId, dureeHeures: '72' }} onCancel={close}
          fields={[['email', 'البريد الإلكتروني للموكل', 'email', null, true], ['partieId', 'الموكل الممثَّل', 'select', clients.map(client => [client.partieId, client.nom]), true],
            ['dureeHeures', 'مدة صلاحية الدعوة', 'select', [['24', '24 ساعة'], ['72', '3 أيام'], ['168', '7 أيام']], true]]}
          onSubmit={async values => {
            const result = await act(() => api.post('/portail/invitations', { email: values.email.trim(), partieIds: [values.partieId], dureeHeures: Number(values.dureeHeures) }), 'أُنشئت الدعوة.');
            if (result) setJeton(result);
            return result;
          }}/>
          : <button className="outline dd-add" onClick={() => setOpen('invitation')}><Send size={15}/> دعوة موكل</button>}
      </div>}
    </section>}
  </div>;
}
