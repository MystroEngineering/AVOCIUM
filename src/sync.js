import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { kinds } from './permissions.js';

const id = (kind, row) => kind + '/' + row;
export function difference(before, after) {
  const ops = [];
  for (const kind of kinds) {
    if (before[kind] === after[kind]) continue;
    const old = new Map((before[kind] || []).map(row => [row.id, row]));
    for (const row of after[kind] || []) {
      if (old.get(row.id) !== row) ops.push({ kind, op: 'put', id: row.id, value: row, version: row._v || 0 });
      old.delete(row.id);
    }
    for (const row of old.values()) ops.push({ kind, op: 'delete', id: row.id, version: row._v || 0 });
  }
  return ops;
}

/** Garde l'état de l'application aligné sur le serveur : envoie les différences, relit les changements des collègues. */
export function useServerData(first, onError) {
  const [data, setData] = useState(first.data);
  const [pending, setPending] = useState(false);
  const [online, setOnline] = useState(first.online);
  const [lastMessage, setLastMessage] = useState(first.lastMessage);
  const known = useRef(first.data), current = useRef(first.data), stamp = useRef(first.stamp);
  const queue = useRef([]), busy = useRef(false), retry = useRef(null);
  const chain = useRef(new Map()); // nos propres écritures : ancienne version -> nouvelle
  const report = useRef(onError);
  report.current = onError;
  current.current = data;

  const refresh = useCallback(async force => {
    if (busy.current || queue.current.length) return;
    const seen = current.current;
    const answer = await api('data?stamp=' + encodeURIComponent(force ? '' : stamp.current));
    setLastMessage(answer.lastMessage);
    setOnline(answer.online);
    if (answer.unchanged || busy.current || queue.current.length || (!force && seen !== current.current)) return;
    stamp.current = answer.stamp;
    chain.current.clear();
    known.current = answer.data;
    setData(answer.data);
  }, []);

  const flush = useCallback(async () => {
    if (busy.current || !queue.current.length) return;
    busy.current = true;
    setPending(true);
    const batch = queue.current.slice(0, 200);
    const resolve = operation => {
      const versions = chain.current.get(id(operation.kind, operation.id));
      let version = operation.version;
      while (versions?.has(version)) version = versions.get(version);
      return version;
    };
    // Une seule opération par élément et par envoi, pour que chaque version soit confirmée avant la suivante.
    const unique = [], used = new Set();
    for (const operation of batch) {
      const name = id(operation.kind, operation.id);
      if (used.has(name)) break;
      used.add(name); unique.push({ ...operation, version: resolve(operation) });
    }
    try {
      const { versions } = await api('data', { method: 'POST', body: { ops: unique } });
      unique.forEach((operation, index) => {
        const name = id(operation.kind, operation.id);
        if (!chain.current.has(name)) chain.current.set(name, new Map());
        if (versions[index] !== operation.version) chain.current.get(name).set(operation.version, versions[index]);
      });
      queue.current.splice(0, unique.length);
      busy.current = false;
      if (queue.current.length) return flush();
      setPending(false);
      await refresh(true).catch(() => {});
    } catch (error) {
      busy.current = false;
      report.current(error);
      if (!error.status || error.status >= 500) { retry.current = setTimeout(flush, 5000); return; }
      // Refus : on abandonne l'envoi et on revient à l'état réel du serveur.
      queue.current = [];
      setPending(false);
      await refresh(true).catch(report.current);
    }
  }, [refresh]);

  useEffect(() => {
    const ops = difference(known.current, data);
    known.current = data;
    if (ops.length) { queue.current.push(...ops); setPending(true); clearTimeout(retry.current); flush(); }
  }, [data, flush]);
  useEffect(() => {
    const timer = setInterval(() => refresh().catch(error => { if (error.status === 401) report.current(error); }), 15_000);
    const warn = event => { if (queue.current.length) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { clearInterval(timer); clearTimeout(retry.current); window.removeEventListener('beforeunload', warn); };
  }, [refresh]);
  return { data, setData, pending, lastMessage, online };
}
