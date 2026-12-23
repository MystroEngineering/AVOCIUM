import { useState } from 'react';
import { Scale } from 'lucide-react';
import { api } from './api.js';
import { dir, lang, setLanguage, t } from './i18n.js';

export function Frame({ children }) {
  return <main className="gate" dir={dir}><div className="gate-head"><Scale size={28}/><strong>AVOCIUM</strong><button className="link" lang={lang === 'fr' ? 'ar' : 'fr'} onClick={() => setLanguage(lang === 'fr' ? 'ar' : 'fr')}>{lang === 'fr' ? 'العربية' : 'Français'}</button></div>{children}</main>;
}
export default function Login({ setup, signup, creating, onDone }) {
  const [create, setCreate] = useState(setup || Boolean(creating));
  const [otp, setOtp] = useState(null);
  const [form, setForm] = useState({ firm: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (key, label, props) => <label className="field">{label}<input required value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...props}/></label>;
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const answer = await api(create ? 'register' : 'login', { method: 'POST', body: otp === null ? form : { ...form, otp } });
      if (answer.otp) { setOtp(''); setBusy(false); } else onDone();
    }
    catch (problem) { setError(problem.message); setBusy(false); }
  }
  return <Frame><form className="panel gate-card" onSubmit={submit}><h1>{create ? t('إنشاء حساب المكتب', 'Créer votre cabinet') : t('تسجيل الدخول', 'Connexion')}</h1>
    {create && <>{field('firm', t('اسم المكتب', 'Nom du cabinet'), { autoComplete: 'organization' })}{field('name', t('اسمك الكامل', 'Votre nom complet'), { autoComplete: 'name' })}</>}
    {otp !== null ? <label className="field">{t('رمز تطبيق المصادقة أو رمز نجدة', 'Code de l’application d’authentification, ou code de secours')}<input required autoFocus dir="ltr" autoComplete="one-time-code" value={otp} onChange={event => setOtp(event.target.value)}/></label> : <>{field('email', t('البريد الإلكتروني'), { type: 'email', autoComplete: 'username', dir: 'ltr' })}{field('password', t('كلمة المرور', 'Mot de passe'), { type: 'password', dir: 'ltr', minLength: create ? 10 : undefined, autoComplete: create ? 'new-password' : 'current-password' })}</>}
    {create && <small>{t('10 أحرف على الأقل.', '10 caractères au minimum.')}</small>}{error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{create ? t('إنشاء الحساب', 'Créer le compte') : t('دخول', 'Se connecter')}</button>
    {signup && !setup && <button type="button" className="link" onClick={() => { setCreate(!create); setError(''); }}>{create ? t('لدي حساب', 'J’ai déjà un compte') : t('إنشاء مكتب جديد', 'Créer un cabinet')}</button>}</form></Frame>;
}
