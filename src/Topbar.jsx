import { useEffect, useRef, useState } from 'react';
import { Bell, Moon, Search, Sun, Zap } from 'lucide-react';
import { api } from './api.js';
import { dayCount } from './Agenda.jsx';
import { t } from './i18n.js';

const sources = { dossiers: [t('ملف', 'Dossier'), ['objet', 'reference', 'id', 'client', 'adverse']], clients: [t('الموكل'), ['nom', 'telephone', 'cin', 'ice', 'email']], pros: [t('مهني قضائي', 'Professionnel'), ['nom', 'telephone', 'ville']], factures: [t('فاتورة', 'Facture'), ['numero', 'id', 'client']], documents: [t('وثيقة', 'Document'), ['nom', 'tags', 'fileName']], audiences: [t('جلسة'), ['objet', 'tribunal', 'date']] };
export function QuickSearch({ data, can, onOpen }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  useEffect(() => {
    const focus = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus(); } };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  const term = query.trim().toLowerCase();
  const results = term.length < 2 ? [] : Object.entries(sources).flatMap(([kind, [label, keys]]) => can(kind, 1) ? data[kind].filter(row => keys.some(key => String(row[key] ?? '').toLowerCase().includes(term))).slice(0, 6).map(row => ({ kind, label, row })) : []);
  return <div className="quick-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setQuery(''); }} onKeyDown={event => event.key === 'Escape' && setQuery('')}>
    <Search size={16}/><input ref={input} type="search" aria-label={t('بحث سريع', 'Recherche rapide')} placeholder={t('ملف، موكل، رقم… (Ctrl K)', 'Dossier, client, numéro… (Ctrl K)')} value={query} onChange={event => setQuery(event.target.value)}/>
    {term.length >= 2 && <div className="dropdown">{results.map(({ kind, label, row }) => <button key={kind + row.id} onClick={() => { setQuery(''); onOpen(kind, row); }}><b dir="auto">{row.objet || row.nom || row.numero || row.id}</b><small dir="auto">{label} · {row.reference || row.client || row.telephone || row.date || row.id}</small></button>)}{!results.length && <p>{t('لا توجد نتائج مطابقة.')}</p>}</div>}</div>;
}
const creatable = [['clients', t('موكل جديد')], ['dossiers', t('ملف جديد')], ['audiences', t('جلسة جديدة')], ['delais', t('أجل جديد', 'Nouveau délai')], ['tasks', t('مهمة جديدة')], ['rdv', t('موعد جديد', 'Nouveau rendez-vous')], ['consultations', t('استشارة جديدة', 'Nouvelle consultation')], ['documents', t('وثيقة جديدة')], ['factures', t('فاتورة جديدة')]];
export function QuickActions({ can, onCreate }) {
  const [open, setOpen] = useState(false);
  return <div className="bell" onKeyDown={event => event.key === 'Escape' && setOpen(false)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button className="outline quick-actions-button" aria-expanded={open} aria-label={t('إجراءات سريعة', 'Actions rapides')} onClick={() => setOpen(!open)}><Zap size={16}/> <span>{t('إجراءات سريعة', 'Actions rapides')}</span></button>
    {open && <div className="dropdown">{creatable.filter(([kind]) => can(kind, 2)).map(([kind, label]) => <button key={kind} onClick={() => { setOpen(false); onCreate(kind); }}><b>{label}</b></button>)}</div>}</div>;
}
export function ThemeButton() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  return <button className="icon-button" aria-label={dark ? t('الوضع الفاتح', 'Mode clair') : t('الوضع الداكن', 'Mode sombre')} onClick={() => {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'; setDark(!dark);
    try { localStorage.setItem('avocium-theme', dark ? 'light' : 'dark'); } catch { /* confort uniquement */ }
  }}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>;
}
export function Notifications({ items, today, onOpen }) {
  const [open, setOpen] = useState(false);
  const supported = 'Notification' in window;
  const [allowed, setAllowed] = useState(supported && Notification.permission === 'granted');
  useEffect(() => {
    if (!allowed || !items.length) return;
    const key = 'avocium-rappels';
    let sent = {};
    try { sent = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* premier passage */ }
    const seen = sent.day === today ? sent.ids : [];
    const fresh = items.filter(item => !seen.includes(item.kind + item.id));
    if (!fresh.length) return;
    try {
      localStorage.setItem(key, JSON.stringify({ day: today, ids: [...seen, ...fresh.map(item => item.kind + item.id)] }));
      new Notification('AVOCIUM', { body: t(`لديك ${fresh.length} تذكير`, `${fresh.length} rappel${fresh.length > 1 ? 's' : ''} : audiences, délais ou tâches à venir`) });
    } catch { /* certains navigateurs mobiles l'interdisent */ }
  }, [allowed, items, today]);
  return <div className="bell" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}><button className="icon-button" aria-expanded={open} aria-label={t('التذكيرات', 'Rappels') + ' (' + items.length + ')'} onClick={() => setOpen(!open)}><Bell size={20}/>{items.length > 0 && <span className="badge">{items.length}</span>}</button>
    {open && <div className="dropdown">{items.slice(0, 20).map(item => <button key={item.kind + item.id} onClick={() => { setOpen(false); onOpen(item.kind, item.row); }}><b dir="auto">{item.label}</b><small dir="auto">{dayCount(item.date, today)} · {item.detail}</small></button>)}{!items.length && <p>{t('لا تذكيرات.', 'Aucun rappel.')}</p>}
      {supported && !allowed && Notification.permission !== 'denied' && <button className="link" onClick={() => Notification.requestPermission().then(value => setAllowed(value === 'granted'))}>{t('تفعيل إشعارات الجهاز', 'Activer les notifications sur cet appareil')}</button>}</div>}</div>;
}
export function Password({ onClose, notify }) {
  const [form, setForm] = useState({ current: '', next: '' });
  const [error, setError] = useState('');
  async function save(event) { event.preventDefault(); try { await api('password', { method: 'POST', body: form }); notify(t('تم تغيير كلمة المرور.', 'Mot de passe modifié.')); onClose(); } catch (problem) { setError(problem.message); } }
  return <div className="modal-backdrop"><form className="modal case-form" role="dialog" aria-modal="true" aria-label={t('تغيير كلمة المرور', 'Changer mon mot de passe')} onSubmit={save}><div className="gate-card">
    <label className="field">{t('كلمة المرور الحالية', 'Mot de passe actuel')}<input required type="password" autoComplete="current-password" value={form.current} onChange={event => setForm({ ...form, current: event.target.value })}/></label>
    <label className="field">{t('كلمة المرور الجديدة', 'Nouveau mot de passe')}<input required minLength={10} type="password" autoComplete="new-password" value={form.next} onChange={event => setForm({ ...form, next: event.target.value })}/></label>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="office-actions"><button className="primary">{t('حفظ')}</button><button type="button" className="outline" onClick={onClose}>{t('إلغاء')}</button></div></div></form></div>;
}
