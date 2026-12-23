import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from './api.js';
import { locale, t } from './i18n.js';

export default function Messages({ dossier = '', user, canWrite }) {
  const [rows, setRows] = useState(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const path = 'messages?dossier=' + encodeURIComponent(dossier);
  const load = useCallback(() => api(path).then(next => { setRows(next); setError(''); }).catch(problem => setError(problem.message)), [path]);
  useEffect(() => { load(); const timer = setInterval(load, 8000); return () => clearInterval(timer); }, [load]);
  const last = rows?.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [last]);
  async function send(event) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try { await api(path, { method: 'POST', body: { body } }); setBody(''); await load(); }
    catch (problem) { setError(problem.message); } finally { setBusy(false); }
  }
  return <div className="chat"><div className="chat-list" aria-live="polite">
    {rows?.map(row => <article key={row.id} data-mine={row.user === user.id}><b>{row.author}</b><p dir="auto">{row.body}</p>
      <time>{new Date(row.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</time></article>)}
    {rows && !rows.length && <p className="empty">{t('لا رسائل بعد.', 'Aucun message pour l’instant.')}</p>}<span ref={end}/></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {canWrite && <form onSubmit={send}><textarea dir="auto" rows="2" aria-label={t('رسالة', 'Message')} placeholder={t('اكتب رسالة للفريق…', 'Écrire à l’équipe…')} maxLength={5000} value={body} onChange={event => setBody(event.target.value)}/>
      <button className="primary" disabled={busy || !body.trim()}><Send size={16}/> {t('إرسال')}</button></form>}</div>;
}
export function MessagesPage({ data, user, canWrite }) {
  const [dossier, setDossier] = useState('');
  return <section className="panel chat-page"><label className="field">{t('المحادثة', 'Conversation')}<select value={dossier} onChange={event => setDossier(event.target.value)}>
    <option value="">{t('كل الفريق', 'Toute l’équipe')}</option>{data.dossiers.map(row => <option key={row.id} value={row.id}>{row.reference || row.id} — {row.objet}</option>)}</select></label>
    <Messages key={dossier} dossier={dossier} user={user} canWrite={canWrite}/></section>;
}
