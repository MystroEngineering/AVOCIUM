import { useCallback, useEffect, useState } from 'react';
import { Check, Download, ShieldCheck, Upload, X } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { api, download } from './api.js';
import { money } from './locale.js';
import { locale, t } from './i18n.js';

export function TwoFactor({ user, notify }) {
  const [on, setOn] = useState(user.twoFactor);
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const run = async work => { setError(''); try { await work(); setValue(''); } catch (problem) { setError(problem.message); } };
  let picture = '';
  if (setup) { const code = qrcode(0, 'M'); code.addData(setup.uri); code.make(); picture = code.createDataURL(5, 8); }
  return <div className="import-box"><h2><ShieldCheck size={16}/> {t('التحقق بخطوتين', 'Double authentification')}</h2>
    {codes ? <div className="portal-new"><b>{t('احتفظ برموز النجدة هذه في مكان آمن. لن تظهر مرة أخرى.', 'Gardez ces codes de secours en lieu sûr. Ils ne seront plus affichés.')}</b><pre dir="ltr">{codes.join('\n')}</pre><button className="outline" onClick={() => setCodes(null)}>{t('حفظتها', 'Je les ai notés')}</button></div>
      : on ? <form className="step-form" onSubmit={event => { event.preventDefault(); run(async () => { await api('2fa/disable', { method: 'POST', body: { password: value } }); setOn(false); notify(t('تم التعطيل.', 'Désactivée.')); }); }}><p>{t('مفعّل لحسابك.', 'Activée pour votre compte.')}</p><input required type="password" autoComplete="current-password" aria-label={t('كلمة المرور', 'Mot de passe')} placeholder={t('كلمة المرور', 'Mot de passe')} value={value} onChange={event => setValue(event.target.value)}/><button className="outline">{t('تعطيل', 'Désactiver')}</button></form>
      : setup ? <form onSubmit={event => { event.preventDefault(); run(async () => { const answer = await api('2fa/enable', { method: 'POST', body: { code: value } }); setCodes(answer.codes); setOn(true); setSetup(null); }); }}><p>{t('امسح الرمز بتطبيق مصادقة (Google Authenticator مثلا)، ثم أدخل الرقم الظاهر.', 'Scannez ce code avec une application d’authentification (Google Authenticator, par exemple), puis saisissez le nombre affiché.')}</p><img src={picture} width="190" height="190" alt={t('رمز QR', 'Code QR')}/><p><bdi className="secret">{setup.secret}</bdi></p>
        <div className="step-form"><input required inputMode="numeric" autoComplete="one-time-code" dir="ltr" aria-label={t('الرمز', 'Code')} value={value} onChange={event => setValue(event.target.value)}/><button className="primary">{t('تفعيل', 'Activer')}</button></div></form>
      : <><p>{t('يحمي حسابك حتى إذا سُرقت كلمة المرور.', 'Protège votre compte même si votre mot de passe est volé.')}</p><button className="primary" onClick={() => run(async () => setSetup(await api('2fa/setup', { method: 'POST', body: {} })))}>{t('تفعيل', 'Activer')}</button></>}
    {error && <p className="form-error" role="alert">{error}</p>}</div>;
}

const states = { pending: t('قيد المراجعة', 'En attente'), accepted: t('مقبول', 'Accepté'), refused: t('مرفوض', 'Refusé') };
export const price = value => value === null ? t('السعر عند الطلب', 'Tarif sur demande') : money(value);
export function PlanCards({ plans, action }) {
  return <div className="plans">{plans.map(plan => <article key={plan.id}><h3>{t(plan.ar, plan.fr)}</h3><strong>{price(plan.yearly)}</strong>{plan.yearly !== null && <small>{t('في السنة', 'par an')}</small>}{plan.monthly !== null && <p>{price(plan.monthly)} {t('في الشهر', 'par mois')}</p>}
    <ul><li>{t(`المستخدمون: ${plan.seats}`, `${plan.seats} utilisateur${plan.seats > 1 ? 's' : ''}`)}</li><li>{plan.ai ? t(`طلبات المساعد شهريا: ${plan.ai}`, `${plan.ai} demandes à l’assistant par mois`) : t('دون مساعد', 'Sans assistant IA')}</li><li>{t('كل وظائف المكتب وفضاء الموكل', 'Toute la gestion du cabinet et l’espace client')}</li></ul>{action?.(plan)}</article>)}</div>;
}
export function Billing({ notify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ plan: '', months: 12, amount: '', reference: '' });
  const [file, setFile] = useState(null);
  const load = useCallback(() => api('billing').then(setData).catch(problem => setError(problem.message)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (work, message) => { setError(''); try { await work(); if (message) notify(message); await load(); } catch (problem) { setError(problem.message); } };
  if (!data) return <p className="form-error">{error}</p>;
  const planName = id => { const plan = data.plans.find(item => item.id === id); return plan ? t(plan.ar, plan.fr) : id; };
  const proof = row => <button className="icon-button" aria-label={t('تنزيل الإثبات', 'Télécharger le justificatif')} onClick={() => run(() => download(`billing/${row.id}/proof`, row.name))}><Download size={16}/></button>;
  const until = data.until && new Date(data.until).toLocaleDateString(locale);
  return <>{error && <p className="form-error" role="alert">{error}</p>}
    {data.operator && <section className="panel docket"><h2>{t('أداءات تنتظر المراجعة', 'Paiements à valider')} ({data.queue.length})</h2>{data.queue.map(row => <article className="due-row" key={row.id}><span><b dir="auto">{row.firm}</b><small>{planName(row.plan)} · {row.months} {t('شهر', 'mois')} · <bdi>{row.reference}</bdi></small></span><strong>{money(row.amount)}</strong><span className="row-side">{proof(row)}
      <button className="primary" onClick={() => window.confirm(t('تأكيد استلام هذا المبلغ في حسابك البنكي؟', 'Avez-vous bien reçu ce virement sur votre compte ?')) && run(() => api('billing/' + row.id, { method: 'POST', body: { accept: true } }))}><Check size={15}/> {t('قبول', 'Accepter')}</button><button className="outline" onClick={() => run(() => api('billing/' + row.id, { method: 'POST', body: { accept: false } }))}><X size={15}/> {t('رفض', 'Refuser')}</button></span></article>)}{!data.queue.length && <p className="empty">{t('لا شيء للمراجعة.', 'Rien à valider.')}</p>}</section>}
    {data.until === null ? <section className="panel docket"><h2>{t('حساب بدون أجل', 'Compte sans échéance')}</h2><p>{t('هذا المكتب يدير المنصة.', 'Ce cabinet exploite la plateforme : il n’a pas d’abonnement.')}</p></section> : <>
      <section className="panel docket"><h2>{planName(data.plan)}{data.trial && ' · ' + t('فترة تجريبية', 'essai gratuit')}</h2><p>{data.expired ? t(`انتهى الاشتراك يوم ${until}. بياناتك محفوظة للاطلاع فقط.`, `Terminé le ${until}. Vos données restent consultables, sans modification.`) : t(`صالح إلى ${until}`, `Valable jusqu’au ${until}`)} · {t('المستخدمون', 'Utilisateurs')} {data.used}/{data.seats}</p></section>
      <PlanCards plans={data.plans} action={plan => <button className="outline" aria-pressed={form.plan === plan.id} onClick={() => setForm({ ...form, plan: plan.id, amount: plan[form.months === 12 ? 'yearly' : 'monthly'] ?? '' })}>{t('اختيار', 'Choisir')}</button>}/>
      {form.plan && <form className="panel docket" onSubmit={event => { event.preventDefault(); run(async () => { await api('billing?' + new URLSearchParams({ ...form, name: file.name }), { method: 'PUT', file }); setForm({ ...form, plan: '', reference: '' }); setFile(null); }, t('أُرسل التصريح للمراجعة.', 'Déclaration envoyée. Elle sera vérifiée.')); }}><h2>{t('التصريح بتحويل بنكي', 'Déclarer un virement')}</h2>
        <p>{data.bank ? <bdi>{data.bank}</bdi> : t('اطلب المعلومات البنكية من الدعم.', 'Demandez les coordonnées bancaires au support.')} {data.support && <a href={'mailto:' + data.support}>{data.support}</a>}</p>
        <div className="step-form"><select aria-label={t('المدة', 'Durée')} value={form.months} onChange={event => { const months = Number(event.target.value); setForm({ ...form, months, amount: data.plans.find(item => item.id === form.plan)[months === 12 ? 'yearly' : 'monthly'] ?? '' }); }}><option value={12}>{t('سنة', '12 mois')}</option><option value={1}>{t('شهر', '1 mois')}</option></select>
          <input required type="number" min="1" step="0.01" placeholder={t('المبلغ (د.م.)')} aria-label={t('المبلغ (د.م.)')} value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })}/><input required maxLength={100} placeholder={t('مرجع التحويل', 'Référence du virement')} aria-label={t('مرجع التحويل', 'Référence du virement')} value={form.reference} onChange={event => setForm({ ...form, reference: event.target.value })}/>
          <label className="outline"><Upload size={15}/> {file?.name || t('إثبات التحويل', 'Justificatif')}<input className="visually-hidden" type="file" onChange={event => setFile(event.target.files[0] || null)}/></label><button className="primary" disabled={!file}>{t('إرسال')}</button></div></form>}
      {data.payments.length > 0 && <section className="panel docket"><h2>{t('الأداءات', 'Paiements')}</h2>{data.payments.map(row => <article className="due-row" key={row.id}><span><b>{planName(row.plan)}</b><small><bdi>{row.reference}</bdi> · {new Date(row.at).toLocaleDateString(locale)}</small></span><strong>{money(row.amount)}</strong><span className="row-side">{states[row.status]}{proof(row)}</span></article>)}</section>}</>}</>;
}
