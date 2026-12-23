import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { kinds, level, moduleOf, modules, presets } from '../src/permissions.js';
import { templateSeeds } from '../src/templates.js';
import { askAssistant } from './assistant.mjs';
import { base32, checkTotp, openVault } from './vault.mjs';

const derive = promisify(scrypt);
const DAY = 86_400_000;
const FILE_KINDS = ['documents', 'memos', 'clients'];
const MAX_FILE = 20 * 1024 * 1024;
const MAX_JSON = 5 * 1024 * 1024;

class Refusal extends Error {
  constructor(status, code) { super(code); this.status = status; }
}
const deny = (status, code) => { throw new Refusal(status, code); };
const sha = value => createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();
const text = (value, max = 200) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) deny(400, 'invalid');
  return value.trim();
};

async function hashSecret(secret) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + (await derive(secret, salt, 64)).toString('hex');
}
async function checkSecret(secret, stored) {
  const [salt, expected] = stored.split(':');
  const actual = await derive(String(secret), Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) deny(413, 'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  try {
    const value = JSON.parse((await readBody(req, MAX_JSON)).toString('utf8'));
    if (value && typeof value === 'object') return value;
  } catch (error) { if (error instanceof Refusal) throw error; }
  return deny(400, 'invalid');
}

export function createApi(store, options) {
  const { dir, openSignup = false, secure = false, trustProxy = false, ai, appKey, plans = [], bank = '', support = '' } = options;
  const vault = openVault(dir, appKey);
  const dummyHash = hashSecret(randomUUID());
  const attempts = new Map();
  const presence = new Map(); // dernière activité de chaque membre, en mémoire

  function throttle(key) {
    const at = Date.now();
    if (attempts.size > 5000) for (const [id, entry] of attempts) if (entry.until < at) attempts.delete(id);
    const entry = attempts.get(key);
    if (!entry || entry.until < at) attempts.set(key, { count: 1, until: at + 15 * 60_000 });
    else if (++entry.count > 10) deny(429, 'too_many');
  }
  const address = req => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;
  const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).find(part => part.startsWith(name + '='))?.slice(name.length + 1);

  function setSession(res, kind, subject, length) {
    const token = randomBytes(32).toString('base64url');
    store.run('DELETE FROM sessions WHERE expires < ?', Date.now());
    store.run('INSERT INTO sessions VALUES(?,?,?,?)', sha(token), kind, subject, Date.now() + length);
    res.setHeader('Set-Cookie', `av_${kind}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${length / 1000}${secure ? '; Secure' : ''}`);
  }
  const subjectOf = (req, kind) => {
    const token = cookie(req, 'av_' + kind);
    return token && store.get('SELECT subject FROM sessions WHERE token=? AND kind=? AND expires>?', sha(token), kind, Date.now())?.subject;
  };
  function currentUser(req) {
    const id = subjectOf(req, 'user');
    const row = id && store.get('SELECT * FROM users WHERE id=? AND active=1', id);
    return row && { ...row, perms: JSON.parse(row.perms) };
  }
  // Abonnement : le premier cabinet inscrit exploite la plateforme et n'a pas d'échéance.
  const operatorFirm = () => store.get('SELECT id FROM firms ORDER BY rowid LIMIT 1')?.id;
  const isOperator = user => user.role === 'admin' && user.firm === operatorFirm();
  function subscription(firm) {
    const row = store.get('SELECT plan,until,trial FROM firms WHERE id=?', firm);
    const plan = plans.find(item => item.id === row.plan) || null;
    return { plan: plan?.id || null, until: row.until, trial: Boolean(row.trial), expired: row.until !== null && row.until < Date.now(), seats: row.until === null || !plan ? null : plan.seats, ai: row.until === null || !plan ? ai?.quota || 0 : plan.ai };
  }
  const requireActive = firm => { if (subscription(firm).expired) deny(402, 'expired'); };
  const members = firm => store.get('SELECT COUNT(*) AS count FROM users WHERE firm=? AND active=1', firm).count;
  const requireSeat = firm => { const { seats } = subscription(firm); if (seats !== null && members(firm) >= seats) deny(409, 'seats'); };
  const publicUser = user => ({ twoFactor: Boolean(user.totp), id: user.id, name: user.name, email: user.email, role: user.role, perms: user.perms, active: Boolean(user.active) });
  const need = (user, module, wanted) => { if (level(user, module) < wanted) deny(403, 'forbidden'); };
  const audit = (firm, actor, action, target) => store.run('INSERT INTO audit(firm,actor,action,target,at) VALUES(?,?,?,?,?)', firm, actor, action, target, now());
  const bump = firm => store.run('UPDATE firms SET rev=rev+1 WHERE id=?', firm);
  const list = (firm, kind) => store.all('SELECT value,version FROM records WHERE firm=? AND kind=? ORDER BY rowid DESC', firm, kind)
    .map(row => ({ ...JSON.parse(row.value), _v: row.version }));
  const find = (firm, kind, id) => {
    const row = store.get('SELECT value,version FROM records WHERE firm=? AND kind=? AND id=?', firm, kind, id);
    return row && { ...JSON.parse(row.value), _v: row.version };
  };
  function write(firm, kind, value, version) {
    const { _v, ...clean } = value;
    store.run('INSERT INTO records VALUES(?,?,?,?,?) ON CONFLICT(firm,kind,id) DO UPDATE SET value=excluded.value, version=excluded.version',
      firm, kind, clean.id, JSON.stringify(clean), version);
  }

  function sessionInfo(user) {
    const setup = !store.get('SELECT 1 FROM firms LIMIT 1');
    if (!user) return { setup, signup: setup || openSignup, plans: openSignup ? plans : [], support };
    return { user: publicUser(user), firm: store.get('SELECT id,name FROM firms WHERE id=?', user.firm), ai: Boolean(ai?.key), support, subscription: subscription(user.firm), operator: isOperator(user) && openSignup };
  }

  async function register(body) {
    const setup = !store.get('SELECT 1 FROM firms LIMIT 1');
    if (!setup && !openSignup) deny(403, 'signup_closed');
    const user = await buildUser({ ...body, role: 'admin' });
    const firm = randomUUID();
    const firmName = text(body.firm);
    store.transaction(() => {
      if (!openSignup && store.get('SELECT 1 FROM firms LIMIT 1')) deny(403, 'signup_closed');
      const first = !store.get('SELECT 1 FROM firms LIMIT 1');
      store.run('INSERT INTO firms(id,name,created,plan,until,trial) VALUES(?,?,?,?,?,?)', firm, firmName, now(), first ? null : plans.at(-1)?.id || null, first ? null : Date.now() + 14 * DAY, first ? 0 : 1);
      insertUser(firm, user);
      write(firm, 'settings', { id: 'cabinet', nom: firmName }, 1);
      for (const template of templateSeeds) write(firm, 'templates', template, 1);
      audit(firm, user.id, 'register', firm);
    });
    return user.id;
  }
  function permissions(body) {
    const role = Object.hasOwn(presets, body.role) ? body.role : deny(400, 'invalid');
    const perms = Object.fromEntries(modules.map(name => {
      const value = body.perms?.[name] ?? presets[role][name];
      return [name, [0, 1, 2].includes(value) ? value : deny(400, 'invalid')];
    }));
    return { role, perms };
  }
  function password(value) {
    if (typeof value !== 'string' || value.length < 10 || value.length > 200) deny(400, 'weak_password');
    return value;
  }
  async function buildUser(body) {
    const email = text(body.email).toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) deny(400, 'invalid_email');
    return { id: randomUUID(), email, name: text(body.name), ...permissions(body), hash: await hashSecret(password(body.password)) };
  }
  function insertUser(firm, user) {
    if (store.get('SELECT 1 FROM users WHERE email=?', user.email)) deny(409, 'email_used');
    store.run('INSERT INTO users(id,firm,email,name,role,perms,hash) VALUES(?,?,?,?,?,?,?)', user.id, firm, user.email, user.name, user.role, JSON.stringify(user.perms), user.hash);
  }

  // Règles que l'interface applique aussi, mais que le serveur doit garantir.
  function checkRecord(firm, kind, value, previous) {
    if (kind === 'settings' && value.id !== 'cabinet') deny(400, 'invalid');
    if (kind === 'clients') {
      const name = text(value.nom);
      if (list(firm, 'clients').some(row => row.id !== value.id && row.nom.trim() === name)) deny(409, 'duplicate_client');
      value.nom = name;
    }
    if (kind === 'factures') {
      const number = row => row.numero || row.id;
      if (list(firm, 'factures').some(row => row.id !== value.id && number(row) === number(value))) deny(409, 'duplicate_number');
    }
    if (kind === 'documents') {
      // La signature et l'origine sont établies par le serveur, jamais par l'interface.
      for (const key of ['signature', 'source']) {
        if (previous?.[key]) value[key] = previous[key]; else delete value[key];
      }
    }
    return value;
  }
  const isDraft = row => row.invoiceStatus === 'مسودة';
  function checkDelete(firm, kind, row) {
    if (kind === 'settings') deny(403, 'forbidden');
    if (kind === 'dossiers' && ['audiences', 'delais', 'documents', 'factures', 'memos', 'tasks', 'expenses']
      .some(other => list(firm, other).some(item => item.dossier === row.id))) deny(409, 'linked');
    if (kind === 'clients' && ['dossiers', 'factures', 'consultations', 'rdv'].some(other => list(firm, other).some(item => item.client === row.nom))) deny(409, 'linked');
    if (kind === 'factures' && !isDraft(row)) deny(409, 'issued');
    if (kind === 'documents' && row.signature) deny(409, 'signed');
  }

  function applyOperation(user, operation) {
    const { kind, op, version } = operation;
    if (!kinds.includes(kind)) deny(400, 'invalid');
    need(user, moduleOf[kind], 2);
    const id = text(op === 'put' ? operation.value?.id : operation.id);
    const previous = find(user.firm, kind, id);
    if ((previous?._v || 0) !== Number(version || 0)) deny(409, 'conflict');
    if (op === 'put') {
      const next = (previous?._v || 0) + 1;
      write(user.firm, kind, checkRecord(user.firm, kind, { ...operation.value }, previous), next);
      if (kind === 'clients' && previous && previous.nom !== operation.value.nom.trim()) renameClient(user.firm, previous.nom, operation.value.nom.trim());
      audit(user.firm, user.id, previous ? 'update' : 'create', kind + '/' + id);
      return { version: next };
    }
    if (op !== 'delete' || !previous) deny(400, 'invalid');
    checkDelete(user.firm, kind, previous);
    store.run('DELETE FROM records WHERE firm=? AND kind=? AND id=?', user.firm, kind, id);
    const file = store.get('SELECT path FROM files WHERE firm=? AND kind=? AND record=?', user.firm, kind, id);
    if (file) store.run('DELETE FROM files WHERE path=?', file.path);
    if (kind === 'dossiers') store.run('DELETE FROM messages WHERE firm=? AND dossier=?', user.firm, id);
    if (kind === 'clients') store.run('UPDATE portals SET revoked=1 WHERE firm=? AND client=?', user.firm, id);
    audit(user.firm, user.id, 'delete', kind + '/' + id);
    return { version: 0, orphan: file?.path };
  }
  function renameClient(firm, from, to) {
    for (const kind of ['dossiers', 'factures', 'consultations', 'rdv'])
      for (const row of list(firm, kind)) if (row.client === from) write(firm, kind, { ...row, client: to }, row._v + 1);
  }

  async function saveFile(firm, kind, id, name, data) {
    if (!data.length) deny(400, 'empty');
    const path = randomUUID();
    await writeFile(join(dir, 'files', path), vault.seal(data), { mode: 0o600 });
    const old = store.get('SELECT path FROM files WHERE firm=? AND kind=? AND record=?', firm, kind, id);
    store.run('INSERT INTO files VALUES(?,?,?,?,?,?,?) ON CONFLICT(firm,kind,record) DO UPDATE SET path=excluded.path,name=excluded.name,size=excluded.size,sha256=excluded.sha256',
      firm, kind, id, path, name, data.length, sha(data));
    if (old) await unlink(join(dir, 'files', old.path)).catch(() => {});
  }
  async function sendFile(res, firm, kind, id) {
    const file = store.get('SELECT * FROM files WHERE firm=? AND kind=? AND record=?', firm, kind, id);
    if (!file) deny(404, 'not_found');
    await sendData(res, file);
  }
  async function sendData(res, file) {
    const data = vault.open(await readFile(join(dir, 'files', file.path)));
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))}` });
    res.end(data);
  }
  const fileName = url => {
    const name = text(url.searchParams.get('name') || '', 200).replace(/[\u0000-\u001f\\/]/g, '-');
    return name;
  };

  function portalOf(req) {
    const id = subjectOf(req, 'portal');
    const portal = id && store.get('SELECT * FROM portals WHERE id=? AND revoked=0 AND expires>?', id, Date.now());
    const client = portal && find(portal.firm, 'clients', portal.client);
    if (!client) deny(401, 'login');
    return { portal, client };
  }
  function portalView({ portal, client }) {
    const pick = (row, keys) => Object.fromEntries(keys.map(key => [key, row[key]]));
    const { firm } = portal;
    const cases = list(firm, 'dossiers').filter(row => row.client === client.nom);
    const ids = new Set(cases.map(row => row.id));
    return {
      firm: store.get('SELECT name FROM firms WHERE id=?', firm).name, client: client.nom,
      dossiers: cases.map(row => pick(row, ['id', 'objet', 'type', 'statut', 'tribunal', 'reference', 'degre', 'prochaine'])),
      audiences: list(firm, 'audiences').filter(row => ids.has(row.dossier)).map(row => pick(row, ['id', 'dossier', 'date', 'heure', 'objet', 'tribunal', 'salle', 'statut'])),
      factures: list(firm, 'factures').filter(row => row.client === client.nom && !isDraft(row))
        .map(row => pick(row, ['id', 'numero', 'date', 'echeance', 'montant', 'paye', 'invoiceStatus'])),
      documents: list(firm, 'documents').filter(row => ids.has(row.dossier) && row.partage)
        .map(row => pick(row, ['id', 'nom', 'fileName', 'dossier', 'date', 'source', 'aSigner', 'signature'])),
    };
  }
  const sharedDocument = (req, id) => {
    const context = portalOf(req);
    if (!portalView(context).documents.some(row => row.id === id)) deny(404, 'not_found');
    return { ...context, document: find(context.portal.firm, 'documents', id) };
  };

  /** Vérifie un code d'application ou un code de secours, chacun utilisable une seule fois. */
  function useSecondFactor(user, sent) {
    const step = checkTotp(vault.open(Buffer.from(user.totp)), sent, user.totp_last);
    if (step && store.run('UPDATE users SET totp_last=? WHERE id=? AND totp_last<?', step, user.id, step).changes) return;
    const codes = JSON.parse(user.recovery), used = sha(String(sent).replace(/[\s-]/g, '').toUpperCase());
    if (!codes.includes(used)) deny(401, 'bad_code');
    store.run('UPDATE users SET recovery=? WHERE id=?', JSON.stringify(codes.filter(code => code !== used)), user.id);
  }

  async function secondFactor(req, user, action) {
    const body = await readJson(req);
    throttle('2fa:' + user.id);
    if (action === 'setup') {
      if (user.totp) deny(409, 'invalid');
      const secret = randomBytes(20);
      store.run('UPDATE users SET pending=? WHERE id=?', vault.seal(secret), user.id);
      const code = base32(secret);
      return { secret: code, uri: `otpauth://totp/AVOCIUM:${encodeURIComponent(user.email)}?secret=${code}&issuer=AVOCIUM` };
    }
    if (action === 'enable') {
      if (!user.pending || user.totp) deny(409, 'invalid');
      const step = checkTotp(vault.open(Buffer.from(user.pending)), body.code);
      if (!step) deny(401, 'bad_code');
      const codes = Array.from({ length: 8 }, () => base32(randomBytes(10)).slice(0, 10));
      store.run('UPDATE users SET totp=pending, pending=NULL, totp_last=?, recovery=? WHERE id=?', step, JSON.stringify(codes.map(sha)), user.id);
      audit(user.firm, user.id, '2fa_enable', user.id);
      return { codes };
    }
    if (action !== 'disable') deny(404, 'not_found');
    if (!await checkSecret(body.password, user.hash)) deny(401, 'bad_login');
    store.run("UPDATE users SET totp=NULL, pending=NULL, recovery='[]' WHERE id=?", user.id);
    audit(user.firm, user.id, '2fa_disable', user.id);
    return { ok: true };
  }

  async function billing(req, res, url, user, path) {
    if (user.role !== 'admin') deny(403, 'forbidden');
    const operator = isOperator(user);
    const columns = 'p.id,p.plan,p.months,p.amount,p.reference,p.status,p.name,p.at,f.name AS firm';
    if (req.method === 'GET' && !path[1]) return { ...subscription(user.firm), used: members(user.firm), plans, bank, support, operator,
      payments: store.all(`SELECT ${columns} FROM payments p JOIN firms f ON f.id=p.firm WHERE p.firm=? ORDER BY p.at DESC`, user.firm),
      queue: operator ? store.all(`SELECT ${columns} FROM payments p JOIN firms f ON f.id=p.firm WHERE p.status='pending' ORDER BY p.at`) : [] };
    if (req.method === 'PUT') {
      if (subscription(user.firm).until === null) deny(409, 'invalid');
      const plan = plans.find(item => item.id === url.searchParams.get('plan')) || deny(400, 'invalid');
      const months = Number(url.searchParams.get('months')), amount = Number(url.searchParams.get('amount'));
      if (![1, 12].includes(months) || !(amount > 0) || amount > 1e7) deny(400, 'invalid');
      if (members(user.firm) > plan.seats) deny(409, 'too_many_users');
      if (store.get("SELECT COUNT(*) AS count FROM payments WHERE firm=? AND status='pending'", user.firm).count >= 3) deny(429, 'too_many');
      const reference = text(url.searchParams.get('reference') || ''), name = fileName(url);
      const data = await readBody(req, MAX_FILE);
      if (!data.length) deny(400, 'empty');
      const stored = randomUUID();
      await writeFile(join(dir, 'files', stored), vault.seal(data), { mode: 0o600 });
      store.run("INSERT INTO payments VALUES(?,?,?,?,?,?,'pending',?,?,?)", randomUUID(), user.firm, plan.id, months, amount, reference, stored, name, now());
      audit(user.firm, user.id, 'payment_declare', plan.id);
      return { ok: true };
    }
    const payment = store.get('SELECT * FROM payments WHERE id=?', path[1] || '');
    if (!payment || (!operator && payment.firm !== user.firm)) deny(404, 'not_found');
    if (req.method === 'GET' && path[2] === 'proof') { await sendData(res, payment); return null; }
    if (req.method !== 'POST' || !operator) deny(403, 'forbidden');
    const { accept } = await readJson(req);
    store.transaction(() => {
      if (!store.run("UPDATE payments SET status=? WHERE id=? AND status='pending'", accept === true ? 'accepted' : 'refused', payment.id).changes) deny(409, 'invalid');
      if (accept === true) {
        const current = store.get('SELECT until FROM firms WHERE id=?', payment.firm).until;
        const end = new Date(Math.max(Date.now(), current || 0));
        end.setUTCMonth(end.getUTCMonth() + payment.months);
        store.run('UPDATE firms SET plan=?, until=?, trial=0 WHERE id=?', payment.plan, end.getTime(), payment.firm);
      }
      audit(user.firm, user.id, accept === true ? 'payment_accept' : 'payment_refuse', payment.id);
    });
    return { ok: true };
  }

  async function route(req, res, url) {
    const path = url.pathname.slice(5).split('/').map(decodeURIComponent);
    const key = req.method + ' ' + path[0];
    if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-avocium'] !== '1') deny(403, 'forbidden');

    if (key === 'GET session') return sessionInfo(currentUser(req));
    if (key === 'POST register') {
      throttle('register:' + address(req));
      setSession(res, 'user', await register(await readJson(req)), 7 * DAY);
      return { ok: true };
    }
    if (key === 'POST login') {
      const body = await readJson(req);
      const email = String(body.email || '').trim().toLowerCase();
      throttle(`login:${address(req)}:${email}`);
      const user = store.get('SELECT * FROM users WHERE email=? AND active=1', email);
      const valid = await checkSecret(body.password, user?.hash || await dummyHash);
      if (!user || !valid) deny(401, 'bad_login');
      if (user.totp) {
        if (!body.otp) return { otp: true };
        useSecondFactor(user, body.otp);
      }
      setSession(res, 'user', user.id, 7 * DAY);
      return { ok: true };
    }
    if (key === 'POST logout') {
      for (const kind of ['user', 'portal']) {
        const token = cookie(req, 'av_' + kind);
        if (kind === 'user' && token && !url.searchParams.get('portal')) presence.delete(subjectOf(req, 'user'));
        if (token && (url.searchParams.get('portal') ? 'portal' : 'user') === kind) store.run('DELETE FROM sessions WHERE token=?', sha(token));
      }
      return { ok: true };
    }
    if (path[0] === 'client') return clientRoute(req, res, url, path.slice(1));

    const user = currentUser(req) || deny(401, 'login');

    if (path[0] === 'billing') return billing(req, res, url, user, path);
    if (key === 'POST 2fa') return secondFactor(req, user, path[1]);

    if (key === 'GET data') {
      presence.set(user.id, Date.now());
      const online = store.all('SELECT id,name FROM users WHERE firm=? AND active=1 ORDER BY name', user.firm).filter(row => presence.get(row.id) > Date.now() - 45_000);
      const { rev } = store.get('SELECT rev FROM firms WHERE id=?', user.firm);
      const lastMessage = level(user, 'messages') ? store.get('SELECT MAX(id) AS id FROM messages WHERE firm=?', user.firm).id || 0 : 0;
      const stamp = `${rev}:${JSON.stringify(user.perms)}:${user.role}`;
      if (url.searchParams.get('stamp') === stamp) return { unchanged: true, lastMessage, online };
      return { stamp, lastMessage, online, data: Object.fromEntries(kinds.map(kind => [kind, level(user, moduleOf[kind]) ? list(user.firm, kind) : []])) };
    }
    if (key === 'POST data') {
      requireActive(user.firm);
      const { ops } = await readJson(req);
      if (!Array.isArray(ops) || ops.length > 500) deny(400, 'invalid');
      const orphans = [];
      const results = store.transaction(() => {
        const applied = ops.map(operation => applyOperation(user, operation));
        bump(user.firm);
        return applied;
      });
      for (const result of results) if (result.orphan) orphans.push(unlink(join(dir, 'files', result.orphan)).catch(() => {}));
      await Promise.all(orphans);
      return { versions: results.map(result => result.version) };
    }
    if (path[0] === 'files') {
      const [, kind, id] = path;
      if (!FILE_KINDS.includes(kind) || !id) deny(400, 'invalid');
      if (req.method === 'GET') {
        need(user, moduleOf[kind], 1);
        await sendFile(res, user.firm, kind, id);
        audit(user.firm, user.id, 'download', kind + '/' + id);
        return null;
      }
      if (req.method !== 'PUT') deny(405, 'invalid');
      need(user, moduleOf[kind], 2);
      requireActive(user.firm);
      const data = await readBody(req, MAX_FILE);
      if (kind === 'documents' && find(user.firm, kind, id)?.signature) deny(409, 'signed');
      await saveFile(user.firm, kind, id, fileName(url), data);
      return { ok: true };
    }
    if (path[0] === 'messages') {
      const dossier = url.searchParams.get('dossier') || '';
      if (dossier) { need(user, 'dossiers', 1); if (!find(user.firm, 'dossiers', dossier)) deny(404, 'not_found'); }
      if (req.method === 'GET') {
        need(user, 'messages', 1);
        return store.all('SELECT id,user,author,body,at FROM messages WHERE firm=? AND dossier=? ORDER BY id DESC LIMIT 200', user.firm, dossier).reverse();
      }
      need(user, 'messages', 2);
      requireActive(user.firm);
      const body = text((await readJson(req)).body, 5000);
      store.run('INSERT INTO messages(firm,dossier,user,author,body,at) VALUES(?,?,?,?,?,?)', user.firm, dossier, user.id, user.name, body, now());
      return { ok: true };
    }
    if (key === 'POST password') {
      const body = await readJson(req);
      throttle('password:' + user.id);
      if (!await checkSecret(body.current, user.hash)) deny(401, 'bad_login');
      store.run('UPDATE users SET hash=? WHERE id=?', await hashSecret(password(body.next)), user.id);
      store.run("DELETE FROM sessions WHERE kind='user' AND subject=?", user.id);
      setSession(res, 'user', user.id, 7 * DAY);
      return { ok: true };
    }
    if (path[0] === 'users') {
      if (user.role !== 'admin') deny(403, 'forbidden');
      if (req.method === 'GET') return store.all('SELECT * FROM users WHERE firm=? ORDER BY name', user.firm).map(row => publicUser({ ...row, perms: JSON.parse(row.perms) }));
      const body = await readJson(req);
      if (req.method === 'POST') {
        const created = await buildUser(body);
        requireActive(user.firm);
        store.transaction(() => { requireSeat(user.firm); insertUser(user.firm, created); audit(user.firm, user.id, 'user_create', created.id); });
        return { id: created.id };
      }
      const target = store.get('SELECT * FROM users WHERE firm=? AND id=?', user.firm, path[1] || '') || deny(404, 'not_found');
      const next = permissions(body);
      if (target.id === user.id && (next.role !== 'admin' || body.active === false)) deny(409, 'self');
      if (!target.active && body.active !== false) requireSeat(user.firm);
      if (body.reset2fa === true && target.id !== user.id) store.run("UPDATE users SET totp=NULL, pending=NULL, recovery='[]' WHERE id=?", target.id);
      const hash = body.password ? await hashSecret(password(body.password)) : target.hash;
      store.run('UPDATE users SET name=?,role=?,perms=?,active=?,hash=? WHERE id=?', text(body.name), next.role, JSON.stringify(next.perms), body.active === false ? 0 : 1, hash, target.id);
      if (body.active === false || (body.password && target.id !== user.id)) store.run("DELETE FROM sessions WHERE kind='user' AND subject=?", target.id);
      audit(user.firm, user.id, 'user_update', target.id);
      return { ok: true };
    }
    if (key === 'GET audit') {
      if (user.role !== 'admin') deny(403, 'forbidden');
      return store.all('SELECT a.id,a.action,a.target,a.at,COALESCE(u.name,a.actor) AS actor FROM audit a LEFT JOIN users u ON u.id=a.actor WHERE a.firm=? ORDER BY a.id DESC LIMIT 100', user.firm);
    }
    if (path[0] === 'portals') {
      need(user, 'portal', req.method === 'GET' ? 1 : 2);
      if (req.method === 'GET') return store.all('SELECT id,client,expires,seen,tries FROM portals WHERE firm=? AND revoked=0 AND expires>?', user.firm, Date.now())
        .map(row => ({ ...row, locked: row.tries >= 8, nom: find(user.firm, 'clients', row.client)?.nom || '' }));
      if (req.method === 'DELETE') {
        store.run('UPDATE portals SET revoked=1 WHERE firm=? AND id=?', user.firm, path[1] || '');
        return { ok: true };
      }
      requireActive(user.firm);
      const { client } = await readJson(req);
      if (!find(user.firm, 'clients', String(client))) deny(404, 'not_found');
      const id = randomUUID(), token = randomBytes(24).toString('base64url'), code = String(randomInt(1_000_000)).padStart(6, '0');
      const hashed = await hashSecret(code);
      store.transaction(() => {
        store.run('UPDATE portals SET revoked=1 WHERE firm=? AND client=?', user.firm, client);
        store.run('INSERT INTO portals VALUES(?,?,?,?,?,0,?,0,NULL)', id, user.firm, client, sha(token), hashed, Date.now() + 90 * DAY);
        audit(user.firm, user.id, 'portal_create', client);
      });
      return { id, token, code };
    }
    if (key === 'POST assistant') {
      need(user, 'assistant', 1);
      if (!ai?.key) deny(503, 'ai_off');
      requireActive(user.firm);
      const quota = subscription(user.firm).ai;
      if (!quota) deny(403, 'ai_plan');
      const body = await readJson(req);
      const month = now().slice(0, 7);
      const used = store.get('SELECT count FROM ai_usage WHERE firm=? AND month=?', user.firm, month)?.count || 0;
      if (used >= quota) deny(429, 'ai_quota');
      store.run('INSERT INTO ai_usage VALUES(?,?,1) ON CONFLICT(firm,month) DO UPDATE SET count=count+1', user.firm, month);
      try { return { text: await askAssistant(ai, body), left: quota - used - 1 }; }
      catch (error) {
        store.run('UPDATE ai_usage SET count=count-1 WHERE firm=? AND month=?', user.firm, month);
        if (error.message === 'invalid') deny(400, 'invalid');
        console.error('Assistant:', error.message);
        deny(502, 'ai_failed');
      }
    }
    deny(404, 'not_found');
  }

  async function clientRoute(req, res, url, path) {
    if (req.method === 'POST' && path[0] === 'login') {
      const body = await readJson(req);
      throttle('portal:' + address(req));
      const portal = store.get('SELECT * FROM portals WHERE token=? AND revoked=0 AND expires>?', sha(String(body.token || '')), Date.now());
      if (!portal || portal.tries >= 8) deny(401, 'bad_login');
      // Compté avant la vérification : des essais simultanés ne contournent pas la limite.
      store.run('UPDATE portals SET tries=tries+1 WHERE id=?', portal.id);
      if (!await checkSecret(body.code, portal.code)) deny(401, 'bad_login');
      store.run('UPDATE portals SET tries=0, seen=? WHERE id=?', now(), portal.id);
      setSession(res, 'portal', portal.id, DAY / 2);
      return { ok: true };
    }
    if (req.method === 'GET' && path[0] === 'data') return portalView(portalOf(req));
    if (req.method === 'GET' && path[0] === 'files') {
      const { portal } = sharedDocument(req, path[1]);
      await sendFile(res, portal.firm, 'documents', path[1]);
      return null;
    }
    if (req.method === 'PUT' && path[0] === 'files') {
      const context = portalOf(req);
      const { portal } = context;
      requireActive(portal.firm);
      const dossier = url.searchParams.get('dossier') || '';
      if (!portalView(context).dossiers.some(row => row.id === dossier)) deny(404, 'not_found');
      const name = fileName(url);
      const data = await readBody(req, MAX_FILE);
      if (list(portal.firm, 'documents').filter(row => row.source === 'client:' + portal.client).length >= 200) deny(429, 'too_many');
      const id = 'DOC-' + randomUUID();
      await saveFile(portal.firm, 'documents', id, name, data);
      write(portal.firm, 'documents', { id, nom: name, fileName: name, dossier, categorie: 'مرفق', date: now().slice(0, 10), partage: true, source: 'client:' + portal.client }, 1);
      audit(portal.firm, 'client:' + portal.client, 'deposit', 'documents/' + id);
      bump(portal.firm);
      return { ok: true };
    }
    if (req.method === 'POST' && path[0] === 'sign') {
      const body = await readJson(req);
      const { portal, client, document } = sharedDocument(req, path[1]);
      requireActive(portal.firm);
      const file = store.get("SELECT sha256 FROM files WHERE firm=? AND kind='documents' AND record=?", portal.firm, document.id);
      if (!document.aSigner || document.signature || !file || body.consent !== true) deny(409, 'cannot_sign');
      const signature = { nom: text(body.name), client: client.nom, at: now(), sha256: file.sha256, ip: address(req), agent: String(req.headers['user-agent'] || '').slice(0, 300) };
      write(portal.firm, 'documents', { ...document, signature }, document._v + 1);
      audit(portal.firm, 'client:' + portal.client, 'sign', 'documents/' + document.id);
      bump(portal.firm);
      return { ok: true };
    }
    deny(404, 'not_found');
  }

  return async function handle(req, res, url) {
    try {
      const result = await route(req, res, url);
      if (result === null) return;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(result));
    } catch (error) {
      const known = error instanceof Refusal || error instanceof URIError;
      if (!known) console.error(error);
      if (res.headersSent) return res.destroy();
      res.writeHead(error.status || (known ? 400 : 500), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(error.status === 413 ? { Connection: 'close' } : {}) });
      res.end(JSON.stringify({ error: known ? error.message : 'server' }));
    }
  };
}
