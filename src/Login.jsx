import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Building2, Eye, EyeOff, KeyRound, Lock, LockKeyhole, Mail, Scale, ShieldCheck, Ticket, User } from 'lucide-react';
import { auth, setCsrf } from './api.js';

/**
 * Connexion au serveur du cabinet : mot de passe, choix du cabinet, puis vérification en deux étapes (TOTP).
 * Premier accès d'un associé ou d'un administrateur : enrôlement guidé et codes de secours affichés une seule fois.
 * Appelle onSession(session) une fois la session complète (etatMfa = OK).
 */
/** Champ de saisie avec icône à droite (RTL) et, pour un mot de passe, bouton afficher / masquer à gauche. */
function Field({ label, icon: Icon, reveal, children }) {
  return <label className="field"><span>{label}</span>
    <span className={`field-control${Icon ? ' has-icon' : ''}${reveal ? ' has-reveal' : ''}`}>
      {Icon && <Icon className="field-icon" size={19} aria-hidden="true"/>}
      {children}
      {reveal && <button type="button" className="field-reveal" onClick={reveal.toggle} aria-label={reveal.shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} aria-pressed={reveal.shown}>
        {reveal.shown ? <EyeOff size={19}/> : <Eye size={19}/>}
      </button>}
    </span>
  </label>;
}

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
  const [showPassword, setShowPassword] = useState(false);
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

  const reveal = { shown: showPassword, toggle: () => setShowPassword(shown => !shown) };
  const passwordType = showPassword ? 'text' : 'password';
  const arrow = <ArrowLeft size={17} className="login-arrow" aria-hidden="true"/>;

  return <div className="login-page" dir="rtl" lang="ar">
    <div className="login-glow" aria-hidden="true"><span/><span/></div>
    <section className="login-card" aria-labelledby="login-title">
      <div className="login-band" aria-hidden="true"/>
      <div className="login-body">
      <header className="login-brand">
        <span className="brand-icon"><Scale size={32}/></span>
        <p className="login-wordmark" dir="ltr">AVO<span>CIUM</span></p>
        <small>إدارة المكتب القانوني</small>
      </header>
      <h1 id="login-title">{({ password: 'تسجيل الدخول', cabinet: 'اختيار المكتب', code: 'التحقق بخطوتين', enrol: 'تفعيل التحقق بخطوتين', backup: 'رموز الاسترجاع', invitation: 'قبول دعوة' })[step]}</h1>
      {accepted && step === 'password' && <p className="login-hint" role="status">تم إنشاء الحساب. سجّل الدخول ببريدك الإلكتروني وكلمة المرور التي اخترتها.</p>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <form onSubmit={submit} noValidate>
        {step === 'password' && <>
          <Field label="البريد الإلكتروني" icon={Mail}><input ref={focus} type="email" dir="ltr" autoComplete="username" placeholder="nom@cabinet.ma" required value={values.email} onChange={set('email')}/></Field>
          <Field label="كلمة المرور" icon={Lock} reveal={reveal}><input type={passwordType} dir="ltr" autoComplete="current-password" placeholder="••••••••" required value={values.motDePasse} onChange={set('motDePasse')}/></Field>
          <button className="btn btn-primary login-submit" disabled={busy || !values.email || !values.motDePasse}><span>دخول</span>{arrow}</button>
          <button type="button" className="btn btn-ghost login-alt" onClick={() => { setStep('invitation'); setError(''); }}>لدي رمز دعوة</button>
        </>}
        {step === 'invitation' && <>
          <p className="login-hint">أدخل رمز الدعوة الذي أرسله لك المكتب، ثم اختر اسمك وكلمة مرور (12 حرفا على الأقل). صلاحية الرمز محدودة ويُستعمل مرة واحدة.</p>
          <Field label="رمز الدعوة" icon={Ticket}><input ref={focus} dir="ltr" autoComplete="off" value={values.jeton} onChange={set('jeton')}/></Field>
          <Field label="الاسم الكامل" icon={User}><input dir="auto" autoComplete="name" value={values.nom} onChange={set('nom')}/></Field>
          <Field label="كلمة المرور" icon={Lock} reveal={reveal}><input type={passwordType} dir="ltr" autoComplete="new-password" placeholder="••••••••" value={values.motDePasse} onChange={set('motDePasse')}/></Field>
          <button className="btn btn-primary login-submit" disabled={busy || values.jeton.trim().length < 20 || values.nom.trim().length < 2 || !values.motDePasse}><KeyRound size={18}/><span>إنشاء الحساب</span></button>
          <button type="button" className="btn btn-ghost login-alt" onClick={() => { setStep('password'); setError(''); }}>رجوع إلى تسجيل الدخول</button>
        </>}
        {step === 'cabinet' && <>
          <p className="login-hint">حسابك مرتبط بأكثر من مكتب. اختر المكتب الذي تريد العمل فيه.</p>
          <Field label="المكتب" icon={Building2}><select ref={focus} value={values.cabinetId} onChange={set('cabinetId')}><option value="">اختر…</option>{cabinets.map(item => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></Field>
          <Field label="كلمة المرور" icon={Lock} reveal={reveal}><input type={passwordType} dir="ltr" autoComplete="current-password" placeholder="••••••••" value={values.motDePasse} onChange={set('motDePasse')}/></Field>
          <button className="btn btn-primary login-submit" disabled={busy || !values.cabinetId || !values.motDePasse}><span>متابعة</span>{arrow}</button>
        </>}
        {step === 'code' && <>
          {useBackup
            ? <label className="field"><span>رمز الاسترجاع</span><input ref={focus} dir="ltr" autoComplete="off" value={values.secours} onChange={set('secours')}/></label>
            : <label className="field"><span>الرمز المكون من 6 أرقام في تطبيق المصادقة</span><input ref={focus} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="otp" value={values.code} onChange={set('code')}/></label>}
          <button className="btn btn-primary login-submit" disabled={busy || (useBackup ? values.secours.length < 8 : values.code.length !== 6)}><ShieldCheck size={18}/><span>تحقق</span></button>
          <button type="button" className="btn btn-ghost login-alt" onClick={() => { setUseBackup(!useBackup); setError(''); }}>{useBackup ? 'استعمال رمز التطبيق' : 'استعمال رمز استرجاع'}</button>
        </>}
        {step === 'enrol' && <>
          <p className="login-hint">هذا الحساب يتطلب التحقق بخطوتين. أضف المفتاح أدناه في تطبيق مصادقة (مثل Google Authenticator أو Microsoft Authenticator)، ثم أدخل الرمز الذي يظهر.</p>
          {enrolment ? <div className="totp-secret"><span>المفتاح</span><code dir="ltr">{enrolment.secret.match(/.{1,4}/g).join(' ')}</code>
            <a href={enrolment.otpauth} dir="ltr">فتح في تطبيق المصادقة على هذا الجهاز</a></div> : <p className="login-hint">جارٍ تحضير المفتاح…</p>}
          <label className="field"><span>الرمز المكون من 6 أرقام</span><input ref={focus} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="otp" value={values.code} onChange={set('code')}/></label>
          <button className="btn btn-primary login-submit" disabled={busy || !enrolment || values.code.length !== 6}><KeyRound size={18}/><span>تفعيل</span></button>
        </>}
        {step === 'backup' && <>
          <p className="login-hint">احتفظ بهذه الرموز في مكان آمن. كل رمز يُستعمل مرة واحدة إذا فقدت هاتفك. لن تظهر مرة أخرى.</p>
          <ol className="backup-codes" dir="ltr">{backupCodes.map(code => <li key={code}><code>{code}</code></li>)}</ol>
          <label className="check-line"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)}/> حفظت هذه الرموز في مكان آمن</label>
          <button type="button" className="btn btn-primary login-submit" disabled={!saved} onClick={() => onSession(session)}><span>متابعة إلى المكتب</span>{arrow}</button>
        </>}
      </form>
      </div>
      <footer className="login-foot">منصة لإدارة المكاتب القانونية. الوصول مخصص لأعضاء المكتب وموكليه المدعوين.</footer>
    </section>
    <p className="login-secure"><LockKeyhole size={15} aria-hidden="true"/> اتصال آمن ومشفّر · تحقق بخطوتين</p>
  </div>;
}
