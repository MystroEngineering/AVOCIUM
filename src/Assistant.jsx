import { useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { api } from './api.js';
import { t } from './i18n.js';

const tasks = [['question', t('سؤال قانوني', 'Question juridique'), t('مثال: ما هو أجل استئناف حكم المحكمة التجارية؟', 'Ex. : quel est le délai d’appel d’un jugement du tribunal de commerce ?')], ['acte', t('صياغة محرر', 'Rédiger un acte'), t('صف المحرر والوقائع والأطراف…', 'Décrivez l’acte, les faits et les parties…')],
  ['resume', t('تلخيص', 'Résumer'), t('ألصق النص المراد تلخيصه…', 'Collez le texte à résumer…')], ['traduction', t('ترجمة عربي ↔ فرنسي', 'Traduire arabe ↔ français'), t('ألصق النص المراد ترجمته…', 'Collez le texte à traduire…')]];
export default function Assistant({ enabled }) {
  const [task, setTask] = useState('question');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [state, setState] = useState({});
  async function send(event) {
    event.preventDefault();
    if (!input.trim() || state.busy) return;
    const next = [...messages, { role: 'user', content: input.trim() }];
    setMessages(next); setInput(''); setState({ busy: true });
    try { const answer = await api('assistant', { method: 'POST', body: { task, messages: next.slice(-29) } }); setMessages([...next, { role: 'assistant', content: answer.text }]); setState({ left: answer.left }); }
    catch (problem) { setMessages(messages); setInput(next.at(-1).content); setState({ error: problem.message }); }
  }
  return <section className="panel docket"><p className="form-note">{t('يُرسل النص إلى خدمة ذكاء اصطناعي خارجية. احذف المعطيات الشخصية، وراجع كل جواب قبل استعماله.', 'Votre texte est envoyé à un service d’IA externe. Retirez les données personnelles et vérifiez chaque réponse avant de l’utiliser.')}</p>
    {!enabled && <p className="conflict">{t('المساعد غير مفعّل: يجب إضافة مفتاح الخدمة على الخادم.', 'L’assistant n’est pas activé : une clé d’accès doit être ajoutée sur le serveur (voir README).')}</p>}
    <div className="template-tabs" role="group" aria-label={t('المهمة', 'Tâche')}>{tasks.map(([key, name]) => <button className="outline" key={key} disabled={state.busy} aria-pressed={task === key} onClick={() => { setTask(key); setMessages([]); setState({}); }}>{name}</button>)}</div>
    <div className="chat"><div className="chat-list" aria-live="polite">{messages.map((row, index) => <article key={index} data-mine={row.role === 'user'}><p dir="auto">{row.content}</p>{row.role === 'assistant' && <button className="link" onClick={() => navigator.clipboard.writeText(row.content)}><Copy size={14}/> {t('نسخ', 'Copier')}</button>}</article>)}{state.busy && <p>{t('جارٍ إعداد الجواب…', 'Réponse en cours…')}</p>}</div>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      <form onSubmit={send}><textarea dir="auto" rows="4" maxLength={60000} aria-label={t('طلبك', 'Votre demande')} placeholder={tasks.find(([key]) => key === task)[2]} value={input} onChange={event => setInput(event.target.value)}/><button className="primary" disabled={!enabled || state.busy || !input.trim()}><Send size={16}/> {t('إرسال')}</button></form>
      {state.left !== undefined && <small>{t('الطلبات المتبقية هذا الشهر: ', 'Demandes restantes ce mois-ci : ')}{state.left}</small>}</div></section>;
}
