import { useEffect, useRef, useState } from 'react';
import { Bell, Search } from 'lucide-react';
import { dayCount } from './Agenda.jsx';

// Barre du haut : recherche rapide (Ctrl K) et cloche des rappels.
const sources = {
  dossiers: ['ملف', ['objet', 'reference', 'code', 'id', 'client', 'adversaire']],
  clients: ['موكل', ['nom', 'telephone', 'cin', 'ice', 'email']],
  factures: ['فاتورة', ['numero', 'id', 'client']],
  documents: ['وثيقة', ['nom', 'tags', 'fileName']],
  audiences: ['جلسة', ['objet', 'tribunal', 'date']],
};

export function QuickSearch({ data, onOpen }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  useEffect(() => {
    const focus = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus(); } };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  const term = query.trim().toLowerCase();
  const results = term.length < 2 ? [] : Object.entries(sources).flatMap(([kind, [label, keys]]) => (data[kind] || [])
    .filter(row => keys.some(key => String(row[key] ?? '').toLowerCase().includes(term))).slice(0, 6).map(row => ({ kind, label, row })));
  return <div className="quick-search" role="search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setQuery(''); }} onKeyDown={event => event.key === 'Escape' && setQuery('')}>
    <Search size={16} aria-hidden="true"/>
    <input ref={input} type="search" aria-label="بحث سريع" placeholder="ملف، موكل، رقم…" value={query} onChange={event => setQuery(event.target.value)}/>
    <kbd dir="ltr" aria-hidden="true">Ctrl K</kbd>
    {term.length >= 2 && <div className="dropdown">{results.map(({ kind, label, row }) => <button type="button" key={kind + row.id} onClick={() => { setQuery(''); onOpen(kind, row); }}>
      <b dir="auto">{row.objet || row.nom || row.numero || row.id}</b><small dir="auto">{label} · <bdi>{row.reference || row.client || row.telephone || row.date || row.code || row.id}</bdi></small></button>)}
      {!results.length && <p>لا توجد نتائج مطابقة.</p>}</div>}
  </div>;
}

export function Notifications({ items, today, onOpen }) {
  const [open, setOpen] = useState(false);
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [allowed, setAllowed] = useState(supported && Notification.permission === 'granted');
  // Notification du système une fois par jour et par rappel, si l'utilisateur l'a autorisée sur cet appareil.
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
      new Notification('AVOCIUM', { body: `تذكيرات جديدة: ${fresh.length} (جلسات، آجال أو مهام)`, lang: 'ar', dir: 'rtl' });
    } catch { /* certains navigateurs mobiles l'interdisent */ }
  }, [allowed, items, today]);
  return <div className="bell" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button type="button" className="icon-button" aria-expanded={open} aria-label={`التذكيرات: ${items.length}`} onClick={() => setOpen(!open)}><Bell size={20}/>{items.length > 0 && <span className="badge">{items.length}</span>}</button>
    {open && <div className="dropdown">{items.slice(0, 20).map(item => <button type="button" key={item.kind + item.id} onClick={() => { setOpen(false); onOpen(item.kind, item.row); }}>
      <b dir="auto">{item.label}</b><small dir="auto">{[dayCount(item.date, today), item.detail].filter(Boolean).join(' · ')}</small></button>)}
      {!items.length && <p>لا تذكيرات.</p>}
      {supported && !allowed && Notification.permission !== 'denied' && <button type="button" className="link" onClick={() => Notification.requestPermission().then(value => setAllowed(value === 'granted'))}>تفعيل إشعارات الجهاز</button>}
    </div>}
  </div>;
}
