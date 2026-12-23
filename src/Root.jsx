import { useCallback, useEffect, useMemo, useState } from 'react';
import App, { initial } from './App.jsx';
import Login, { Frame } from './Login.jsx';
import Portal from './Portal.jsx';
import Landing from './Landing.jsx';
import { api, download } from './api.js';
import { archiveFile, downloadAttachment } from './office.js';
import { useServerData } from './sync.js';
import { t } from './i18n.js';

const key = 'avocium-demo-v1';
function loadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('lexcabinet-demo-v1'));
    if (saved && ['dossiers', 'clients', 'audiences', 'documents', 'factures'].every(name => Array.isArray(saved[name]))) return { ...initial, ...saved };
  } catch { /* données illisibles : on repart de la démonstration */ }
  return initial;
}
const localFiles = { put: (kind, id, file) => archiveFile(id, file), remove: (kind, id) => archiveFile(id, null), get: (kind, id, name) => downloadAttachment(id, name) };
function LocalApp() {
  const [data, setData] = useState(loadLocal);
  const [full, setFull] = useState(false);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(data)); setFull(false); } catch { setFull(true); } }, [data]);
  return <>{full && <p className="banner" role="alert">{t('تعذر حفظ البيانات في المتصفح.')}</p>}<App source={{ data, setData, pending: false, lastMessage: 0 }} storage={localFiles}/></>;
}
const serverFiles = {
  put: (kind, id, file) => api(`files/${kind}/${encodeURIComponent(id)}?name=${encodeURIComponent(file.name)}`, { method: 'PUT', file }),
  remove: async () => {}, // le serveur supprime le fichier avec son enregistrement
  get: async (kind, id, name) => { await download(`files/${kind}/${encodeURIComponent(id)}`, name); return true; },
};
function ServerApp({ session, first, onLogout, onExpired }) {
  const [problem, setProblem] = useState('');
  const source = useServerData(first, useCallback(error => { if (error.status === 401) onExpired(); else setProblem(error.message); }, [onExpired]));
  useEffect(() => { if (!source.pending) { const timer = setTimeout(() => setProblem(''), 8000); return () => clearTimeout(timer); } }, [source.pending, problem]);
  return <>{problem && <p className="banner" role="alert">{problem}</p>}<App source={source} session={session} storage={serverFiles} onLogout={onLogout}/></>;
}
export default function Root() {
  const [state, setState] = useState({ mode: 'loading' });
  const [entering, setEntering] = useState(null);
  const connect = useCallback(async () => {
    try {
      const session = await api('session');
      if (!session.user) return setState({ mode: 'login', session });
      const first = await api('data');
      setState({ mode: 'server', session, first });
    } catch (error) {
      // Le mode démonstration n'est choisi que si le site est publié sans serveur, jamais lors d'une panne.
      setState(error.code === 'no_api' ? { mode: 'local' } : { mode: 'error', message: error.message });
    }
  }, []);
  const client = useMemo(() => window.location.pathname.startsWith('/portail'), []);
  useEffect(() => { if (!client) connect(); }, [client, connect]);
  const logout = () => api('logout', { method: 'POST', body: {} }).finally(connect);
  if (client) return <Portal/>;
  if (state.mode === 'local') return <LocalApp/>;
  if (state.mode === 'login' && state.session.signup && !state.session.setup && entering === null) return <Landing {...state.session} onEnter={setEntering}/>;
  if (state.mode === 'login') return <Login creating={entering} key={String(state.session.setup)} {...state.session} onDone={connect}/>;
  if (state.mode === 'server') return <ServerApp key={state.session.user.id} session={state.session} first={state.first} onLogout={logout} onExpired={connect}/>;
  return <Frame>{state.mode === 'error' ? <div className="panel gate-card"><p role="alert">{state.message}</p><button className="primary" onClick={connect}>{t('إعادة المحاولة', 'Réessayer')}</button></div> : <p role="status">{t('جارٍ التحميل…', 'Chargement…')}</p>}</Frame>;
}
