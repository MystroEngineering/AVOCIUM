import { useEffect, useRef, useState } from 'react';
import { KeyRound, LogIn, Scale, ShieldCheck } from 'lucide-react';
import { auth, setCsrf } from './api.js';

/**
 * Connexion au serveur du cabinet : mot de passe, choix du cabinet, puis vérification en deux étapes (TOTP).
 * Premier accès d'un associé ou d'un administrateur : enrôlement guidé et codes de secours affichés une seule fois.
 * Appelle onSession(session) une fois la session complète (etatMfa = OK).
 */
export default function Login({ onSession, initial }) {
  const [step, setStep] = useState(initial?.etatMfa === 'A_VERIFIER' ? 'code' : initial?.etatMfa === 'A_ENROLER' ? 'enrol' : 'password');
  const [values, setValues] = useState({ email: '', motDePasse: '', cabinetId: '', code: '', secours: '', jeton: '', nom: '' });
  const [cabinets, setCabinets] = useState([]);
  const [useBackup, setUseBackup] = useState(false);
  const [enrolment, setEnrolment] = useState(null);
  const [backupCodes, setBackupCodes] = useState(null);
  const [saved, setSaved] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [session, setSession] = useState(initial || null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const focus = useRef(null);

  useEffect(() => { focus.current?.focus(); }, [step, useBackup]);
  useEffect(() => {
    if (step !== 'enrol' || enrolment) return;
    auth.enrolement().then(setEnrolment).catch(failure => setError(failure.message));
  }, [step, enrolment]);

  const set = key => event => setValues(previous => ({ ...previous, [key]: event.target.value }));
  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) {
      if (failure.code === 'CHOIX_CABINET') { setCabinets(failure.details?.cabinets || []); setStep('cabinet'); }
      else setError(failure.code === 'ENTREE_INVALIDE' && step !== 'password' ? 'الرمز غير صحيح أو مستعمل مسبقا. انتظر الرمز التالي ثم أعد المحاولة.' : failure.message);
    } finally { setBusy(false); }
  }

  const login = () => run(async () => {
    const result = await auth.connexion(values.email.trim(), values.motDePasse, values.cabinetId || undefined);
    setCsrf(result.csrfToken);
    setSession(result);
    setValues(previous => ({ ...previous, motDePasse: '' }));
    if (result.etatMfa === 'OK') onSession(result);
    else setStep(result.etatMfa === 'A_VERIFIER' ? 'code' : 'enrol');
  });
  const verify = () => run(async () => {
    const result = await auth.verification(useBackup ? { codeSecours: values.secours.trim() } : { code: values.code.trim() });
    setCsrf(result.csrfToken);
    onSession({ ...session, etatMfa: 'OK', csrfToken: result.csrfToken });
  });
  const activate = () => run(async () => {
    const result = await auth.activation(values.code.trim());
    setCsrf(result.csrfToken);
    setSession(previous => ({ ...previous, etatMfa: 'OK', csrfToken: result.csrfToken }));
    setBackupCodes(result.codesSecours);
    setStep('backup');
  });
  // Invitation (portail client ou nouveau membre) : création du compte avec le rôle de l'invitation, puis connexion normale.
  const accept = () => run(async () => {
    await auth.acceptation({ jeton: values.jeton.trim(), nom: values.nom.trim(), motDePasse: values.motDePasse });
    setValues(previous => ({ ...previous, jeton: '', motDePasse: '' }));
    setStep('password');
    setError('');
    setAccepted(true);
  });
  const submit = event => { event.preventDefault(); if (!busy) ({ password: login, cabinet: login, code: verify, enrol: activate, invitation: accept })[step]?.(); };

  return <div className="login-page" dir="rtl" lang="ar">
    <section className="login-card" aria-labelledby="login-title">
      <header className="login-brand"><span className="brand-icon"><Scale size={26}/></span><div><strong>AVOCIUM</strong><small>إدارة المكتب القانوني</small></div></header>
      <h1 id="login-title">{({ password: 'تسجيل الدخول', cabinet: 'اختيار المكتب', code: 'التحقق بخطوتين', enrol: 'تفعيل التحقق بخطوتين', backup: 'رموز الاسترجاع', invitation: 'قبول دعوة' })[step]}</h1>
      {accepted && step === 'password' && <p className="login-hint" role="status">تم إنشاء الحساب. سجّل الدخول ببريدك الإلكتروني وكلمة المرور التي اخترتها.</p>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <form onSubmit={submit} noValidate>
        {step === 'password' && <>
          <label className="field"><span>البريد الإلكتروني</span><input ref={focus} type="email" dir="ltr" autoComplete="username" required value={values.email} onChange={set('email')}/></label>
          <label className="field"><span>كلمة المرور</span><input type="password" dir="ltr" autoComplete="current-password" required value={values.motDePasse} onChange={set('motDePasse')}/></label>
          <button className="btn btn-primary login-submit" disabled={busy || !values.email || !values.motDePasse}><LogIn size={18}/> دخول</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setStep('invitation'); setError(''); }}>لدي رمز دعوة</button>
        </>}
        {step === 'invitation' && <>
          <p className="login-hint">أدخل رمز الدعوة الذي أرسله لك المكتب، ثم اختر اسمك وكلمة مرور (12 حرفا على الأقل). صلاحية الرمز محدودة ويُستعمل مرة واحدة.</p>
          <label className="field"><span>رمز الدعوة</span><input ref={focus} dir="ltr" autoComplete="off" value={values.jeton} onChange={set('jeton')}/></label>
          <label className="field"><span>الاسم الكامل</span><input dir="auto" autoComplete="name" value={values.nom} onChange={set('nom')}/></label>
          <label className="field"><span>كلمة المرور</span><input type="password" dir="ltr" autoComplete="new-password" value={values.motDePasse} onChange={set('motDePasse')}/></label>
          <button className="btn btn-primary login-submit" disabled={busy || values.jeton.trim().length < 20 || values.nom.trim().length < 2 || !values.motDePasse}><KeyRound size={18}/> إنشاء الحساب</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setStep('password'); setError(''); }}>رجوع إلى تسجيل الدخول</button>
        </>}
        {step === 'cabinet' && <>
          <p className="login-hint">حسابك مرتبط بأكثر من مكتب. اختر المكتب الذي تريد العمل فيه.</p>
          <label className="field"><span>المكتب</span><select ref={focus} value={values.cabinetId} onChange={set('cabinetId')}><option value="">اختر…</option>{cabinets.map(item => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>
          <label className="field"><span>كلمة المرور</span><input type="password" dir="ltr" autoComplete="current-password" value={values.motDePasse} onChange={set('motDePasse')}/></label>
          <button className="btn btn-primary login-submit" disabled={busy || !values.cabinetId || !values.motDePasse}>متابعة</button>
        </>}
        {step === 'code' && <>
          {useBackup
            ? <label className="field"><span>رمز الاسترجاع</span><input ref={focus} dir="ltr" autoComplete="off" value={values.secours} onChange={set('secours')}/></label>
            : <label className="field"><span>الرمز المكون من 6 أرقام في تطبيق المصادقة</span><input ref={focus} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="otp" value={values.code} onChange={set('code')}/></label>}
          <button className="btn btn-primary login-submit" disabled={busy || (useBackup ? values.secours.length < 8 : values.code.length !== 6)}><ShieldCheck size={18}/> تحقق</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setUseBackup(!useBackup); setError(''); }}>{useBackup ? 'استعمال رمز التطبيق' : 'استعمال رمز استرجاع'}</button>
        </>}
        {step === 'enrol' && <>
          <p className="login-hint">هذا الحساب يتطلب التحقق بخطوتين. أضف المفتاح أدناه في تطبيق مصادقة (مثل Google Authenticator أو Microsoft Authenticator)، ثم أدخل الرمز الذي يظهر.</p>
          {enrolment ? <div className="totp-secret"><span>المفتاح</span><code dir="ltr">{enrolment.secret.match(/.{1,4}/g).join(' ')}</code>
            <a href={enrolment.otpauth} dir="ltr">فتح في تطبيق المصادقة على هذا الجهاز</a></div> : <p className="login-hint">جارٍ تحضير المفتاح…</p>}
          <label className="field"><span>الرمز المكون من 6 أرقام</span><input ref={focus} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="otp" value={values.code} onChange={set('code')}/></label>
          <button className="btn btn-primary login-submit" disabled={busy || !enrolment || values.code.length !== 6}><KeyRound size={18}/> تفعيل</button>
        </>}
        {step === 'backup' && <>
          <p className="login-hint">احتفظ بهذه الرموز في مكان آمن. كل رمز يُستعمل مرة واحدة إذا فقدت هاتفك. لن تظهر مرة أخرى.</p>
          <ol className="backup-codes" dir="ltr">{backupCodes.map(code => <li key={code}><code>{code}</code></li>)}</ol>
          <label className="check-line"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)}/> حفظت هذه الرموز في مكان آمن</label>
          <button type="button" className="btn btn-primary login-submit" disabled={!saved} onClick={() => onSession(session)}>متابعة إلى المكتب</button>
        </>}
      </form>
    </section>
  </div>;
}
