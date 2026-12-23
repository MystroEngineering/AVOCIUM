import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from './api.js';
import { modules, presets } from './permissions.js';
import { whatsappNumber } from './whatsapp.js';
import { locale, t } from './i18n.js';

export const roleNames = { admin: t('مدير المكتب', 'Administrateur'), avocat: t('محام', 'Avocat'), stagiaire: t('محام متمرن', 'Avocat stagiaire'), secretariat: t('كتابة المكتب', 'Secrétariat'), comptable: t('محاسب', 'Comptable') };
const moduleNames = { dossiers: t('الملفات والجلسات والآجال', 'Dossiers, audiences, délais'), clients: t('الموكلون والاستشارات', 'Clients et consultations'), documents: t('الوثائق والقوالب', 'Documents et modèles'), finance: t('الأتعاب والمصاريف', 'Honoraires et frais'), messages: t('الرسائل', 'Messagerie'), portal: t('فضاء الموكل', 'Espace client'), assistant: t('المساعد', 'Assistant') };
const levels = [t('ممنوع', 'Aucun accès'), t('اطلاع', 'Lecture'), t('تعديل', 'Modification')];

function useList(path) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then(setRows).catch(problem => setError(problem.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { rows, load, error, setError };
}

export function Team({ user, notify }) {
  const { rows, load, error, setError } = useList('users');
  const [form, setForm] = useState(null);
  const history = useList('audit');
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  async function save(event) {
    event.preventDefault(); setError('');
    try { await api(form.id ? 'users/' + form.id : 'users', { method: form.id ? 'PUT' : 'POST', body: form }); setForm(null); notify(t('تم الحفظ.')); load(); history.load(); }
    catch (problem) { setError(problem.message); }
  }
  return <><section className="panel docket"><button className="primary" onClick={() => { setError(''); setForm({ name: '', email: '', password: '', role: 'avocat', perms: presets.avocat, active: true }); }}><Plus size={16}/> {t('عضو جديد', 'Nouveau membre')}</button>
    {rows.map(row => <article className="due-row" key={row.id}><b>{row.name}</b><small><bdi>{row.email}</bdi> · {roleNames[row.role]}{row.twoFactor && ' · ' + t('تحقق بخطوتين', 'double authentification')}{!row.active && ' · ' + t('موقوف', 'Accès suspendu')}</small>
      <button className="icon-button" aria-label={t('تعديل') + ' ' + row.name} onClick={() => { setError(''); setForm({ ...row, password: '' }); }}><Pencil size={16}/></button></article>)}
    {error && !form && <p className="form-error" role="alert">{error}</p>}</section>
    <section className="panel docket"><details><summary>{t('سجل العمليات', 'Journal des actions')}</summary><div className="table-wrap"><table><tbody>{history.rows.map(row => <tr key={row.id}><td>{new Date(row.at).toLocaleString(locale)}</td><td>{row.actor}</td><td><bdi>{row.action}</bdi></td><td><bdi>{row.target}</bdi></td></tr>)}</tbody></table></div></details></section>
    {form && <div className="modal-backdrop"><form className="modal case-form" role="dialog" aria-modal="true" aria-labelledby="member-title" onSubmit={save}>
      <div className="modal-head"><h2 id="member-title">{form.id ? form.name : t('عضو جديد', 'Nouveau membre')}</h2><button type="button" className="icon-button" aria-label={t('إغلاق')} onClick={() => setForm(null)}><X size={18}/></button></div>
      <div className="form-grid"><label><span>{t('الاسم')}</span><input required value={form.name} onChange={event => set('name', event.target.value)}/></label>
        <label><span>{t('البريد الإلكتروني')}</span><input required type="email" disabled={Boolean(form.id)} value={form.email} onChange={event => set('email', event.target.value)}/></label>
        <label><span>{form.id ? t('كلمة مرور جديدة (اختياري)', 'Nouveau mot de passe (facultatif)') : t('كلمة مرور مؤقتة', 'Mot de passe provisoire')}</span><input required={!form.id} minLength={10} type="password" autoComplete="new-password" value={form.password} onChange={event => set('password', event.target.value)}/></label>
        <label><span>{t('الصفة', 'Fonction')}</span><select disabled={form.id === user.id} value={form.role} onChange={event => setForm(previous => ({ ...previous, role: event.target.value, perms: presets[event.target.value] }))}>{Object.entries(roleNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        {form.role !== 'admin' && modules.map(name => <label key={name}><span>{moduleNames[name]}</span><select value={form.perms[name] || 0} onChange={event => set('perms', { ...form.perms, [name]: Number(event.target.value) })}>{levels.map((label, index) => <option key={index} value={index}>{label}</option>)}</select></label>)}
        {form.id && form.id !== user.id && form.twoFactor && <label className="check"><input type="checkbox" checked={Boolean(form.reset2fa)} onChange={event => set('reset2fa', event.target.checked)}/><span>{t('إلغاء التحقق بخطوتين (هاتف ضائع)', 'Retirer la double authentification (téléphone perdu)')}</span></label>}
        {form.id && form.id !== user.id && <label className="check"><input type="checkbox" checked={form.active} onChange={event => set('active', event.target.checked)}/><span>{t('الحساب مفعّل', 'Accès actif')}</span></label>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="outline" onClick={() => setForm(null)}>{t('إلغاء')}</button><button className="primary">{t('حفظ')}</button></div></form></div>}</>;
}

export function PortalAdmin({ clients, canWrite, notify }) {
  const { rows, load, error, setError } = useList('portals');
  const [client, setClient] = useState('');
  const [created, setCreated] = useState(null);
  async function create(event) {
    event.preventDefault(); setError('');
    try {
      const answer = await api('portals', { method: 'POST', body: { client } });
      setCreated({ ...answer, client: clients.find(row => row.id === client), url: window.location.origin + '/portail#' + answer.token }); setClient(''); load();
    } catch (problem) { setError(problem.message); }
  }
  const copy = value => navigator.clipboard.writeText(value).then(() => notify(t('تم النسخ.', 'Copié.')), () => notify(t('تعذر النسخ.', 'Copie impossible : sélectionnez le texte.')));
  const phone = whatsappNumber(created?.client?.telephone);
  return <section className="panel docket"><p>{t('يرى الموكل ملفاته وجلساته وفواتيره والوثائق المشتركة معه فقط، ويمكنه إيداع وثائق وتوقيعها.', 'Le client voit ses dossiers, ses audiences, ses factures et les seuls documents partagés avec lui. Il peut déposer des pièces et signer.')}</p>
    {canWrite && <form className="step-form" onSubmit={create}><select required aria-label={t('الموكل')} value={client} onChange={event => setClient(event.target.value)}><option value="">{t('اختر…')}</option>{clients.map(row => <option key={row.id} value={row.id}>{row.nom}</option>)}</select><button className="primary"><KeyRound size={16}/> {t('إنشاء ولوج', 'Créer un accès')}</button></form>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {created && <div className="portal-new" role="status"><b dir="auto">{created.client?.nom}</b><p>{t('أرسل الرابط والرمز في رسالتين منفصلتين. لن يظهر الرمز مرة أخرى.', 'Envoyez le lien et le code séparément. Le code ne sera plus affiché.')}</p>
      <div><input readOnly dir="ltr" aria-label={t('الرابط', 'Lien')} value={created.url} onFocus={event => event.target.select()}/><button className="outline" onClick={() => copy(created.url)}><Copy size={15}/> {t('نسخ', 'Copier')}</button>
        {phone && <a className="outline" target="_blank" rel="noreferrer" href={`https://wa.me/${phone}?text=${encodeURIComponent(t('رابط فضائكم لدى المكتب: ', 'Votre espace client : ') + created.url)}`}>WhatsApp</a>}</div>
      <p>{t('الرمز: ', 'Code : ')}<strong className="portal-code"><bdi>{created.code}</bdi></strong></p></div>}
    {rows.map(row => <article key={row.id} className="due-row"><b dir="auto">{row.nom}</b><small>{row.locked ? t('مقفل بعد محاولات فاشلة', 'Bloqué après plusieurs codes erronés') : row.seen ? t('آخر دخول: ', 'Dernière visite : ') + new Date(row.seen).toLocaleString(locale) : t('لم يدخل بعد', 'Pas encore consulté')} · {t('صالح إلى ', 'valable jusqu’au ')}{new Date(row.expires).toLocaleDateString(locale)}</small>
      {canWrite && <button className="icon-button" aria-label={t('إلغاء الولوج', 'Révoquer l’accès')} onClick={() => window.confirm(t('إلغاء ولوج هذا الموكل؟', 'Révoquer l’accès de ce client ?')) && api('portals/' + row.id, { method: 'DELETE' }).then(load, problem => setError(problem.message))}><Trash2 size={16}/></button>}</article>)}</section>;
}
