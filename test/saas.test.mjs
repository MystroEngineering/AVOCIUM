import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from '../server/index.mjs';
import { totp, checkTotp } from '../server/vault.mjs';

const dir = mkdtempSync(join(tmpdir(), 'avocium-'));
const plans = JSON.parse(readFileSync('server/plans.json', 'utf8'));
let server, base;
before(async () => { server = await startServer({ port: 0, host: '127.0.0.1', dir, openSignup: true, plans, ai: { key: 'k', model: 'm', quota: 5, url: 'http://127.0.0.1:1' } }); base = `http://127.0.0.1:${server.address().port}/api/`; });
after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); rmSync(dir, { recursive: true }); });
function person() {
  const cookies = {};
  return async (method, path, body) => {
    const response = await fetch(base + path, { method, headers: { 'X-Avocium': '1', cookie: Object.entries(cookies).map(pair => pair.join('=')).join('; ') }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) });
    for (const line of response.headers.getSetCookie()) { const [name, value] = line.split(';')[0].split('='); cookies[name] = value; }
    const json = (response.headers.get('content-type') || '').includes('json');
    return { status: response.status, body: json ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };
}
const ok = answer => { assert.equal(answer.status, 200, JSON.stringify(answer.body)); return answer.body; };
const put = value => ({ ops: [{ kind: 'clients', op: 'put', value, version: 0 }] });
const operator = person(), firm = person();
const sql = (text, ...args) => { const db = new DatabaseSync(join(dir, 'avocium.db')); const result = db.prepare(text).run(...args); db.close(); return result; };
const decode = text => { let bits = ''; for (const char of text) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2))); };

test('TOTP : vecteurs de la RFC 6238 et anti-rejeu', () => {
  const secret = Buffer.from('12345678901234567890');
  assert.equal(totp(secret, 1), '287082'); assert.equal(totp(secret, Math.floor(1111111109 / 30)), '081804');
  const step = Math.floor(Date.now() / 30000), code = totp(secret, step);
  assert.ok(checkTotp(secret, code)); assert.equal(checkTotp(secret, code, step + 1), 0);
});
test('essai, expiration, virement validé par la plateforme', async () => {
  ok(await operator('POST', 'register', { firm: 'Plateforme', name: 'Op', email: 'op@x.ma', password: 'motdepasse-op' }));
  ok(await firm('POST', 'register', { firm: 'Cabinet', name: 'Me', email: 'me@x.ma', password: 'motdepasse-me' }));
  assert.equal(ok(await operator('GET', 'session')).subscription.until, null);
  const trial = ok(await firm('GET', 'session'));
  assert.equal(trial.operator, false); assert.ok(trial.subscription.trial && trial.subscription.until > Date.now() + 13 * 864e5);
  ok(await firm('POST', 'data', put({ id: 'A', nom: 'A' })));
  sql('UPDATE firms SET until=? WHERE name=?', Date.now() - 1000, 'Cabinet');
  assert.equal((await firm('POST', 'data', put({ id: 'B', nom: 'B' }))).status, 402);
  assert.equal(ok(await firm('GET', 'data')).data.clients.length, 1, 'lecture toujours possible');
  const proof = new TextEncoder().encode('reçu');
  assert.equal((await firm('PUT', 'billing?plan=x&months=12&amount=1&reference=r&name=a.pdf', proof)).status, 400);
  ok(await firm('PUT', 'billing?plan=solo&months=12&amount=100&reference=VIR1&name=a.pdf', proof));
  const [row] = ok(await operator('GET', 'billing')).queue;
  assert.deepEqual(ok(await firm('GET', 'billing')).queue, []);
  assert.equal((await firm('POST', 'billing/' + row.id, { accept: true })).status, 403, 'un cabinet ne valide pas son propre paiement');
  assert.equal(ok(await operator('GET', `billing/${row.id}/proof`)).toString(), 'reçu');
  ok(await operator('POST', 'billing/' + row.id, { accept: true }));
  assert.equal((await operator('POST', 'billing/' + row.id, { accept: true })).status, 409, 'un paiement ne compte qu’une fois');
  ok(await firm('POST', 'data', put({ id: 'B', nom: 'B' })));
  assert.equal((await firm('POST', 'users', { name: 'X', email: 'x@x.ma', password: 'provisoire-1', role: 'avocat' })).body.error, 'seats');
  assert.equal((await firm('POST', 'assistant', { task: 'question', messages: [{ role: 'user', content: 'x' }] })).body.error, 'ai_plan');
});
test('double authentification : activation, connexion, code de secours', async () => {
  const { secret } = ok(await firm('POST', '2fa/setup', {})), key = decode(secret);
  assert.equal((await firm('POST', '2fa/enable', { code: '000000' })).status, 401);
  const step = Math.floor(Date.now() / 30000);
  const { codes } = ok(await firm('POST', '2fa/enable', { code: totp(key, step - 1) }));
  const login = person(), form = { email: 'me@x.ma', password: 'motdepasse-me' };
  assert.deepEqual(ok(await login('POST', 'login', form)), { otp: true });
  assert.equal((await login('GET', 'data')).status, 401, 'le mot de passe seul n’ouvre pas de session');
  assert.equal((await login('POST', 'login', { ...form, otp: totp(key, step - 1) })).status, 401, 'code déjà utilisé');
  ok(await login('POST', 'login', { ...form, otp: totp(key, Math.floor(Date.now() / 30000)) })); ok(await login('GET', 'data'));
  ok(await person()('POST', 'login', { ...form, otp: codes[0].toLowerCase() }));
  assert.equal((await person()('POST', 'login', { ...form, otp: codes[0] })).status, 401);
  assert.equal((await firm('POST', '2fa/disable', { password: 'faux' })).status, 401);
});
test('pièces chiffrées sur le disque, lisibles par l’application', async () => {
  ok(await operator('PUT', 'files/documents/D?name=a.txt', new TextEncoder().encode('texte confidentiel')));
  for (const name of readdirSync(join(dir, 'files'))) assert.equal(readFileSync(join(dir, 'files', name)).includes('confidentiel'), false);
  assert.equal(ok(await operator('GET', 'files/documents/D')).toString(), 'texte confidentiel');
});
test('une base de la version précédente est complétée sans perte', async () => {
  const old = mkdtempSync(join(tmpdir(), 'avocium-')), db = new DatabaseSync(join(old, 'avocium.db'));
  db.exec("CREATE TABLE firms(id TEXT PRIMARY KEY, name TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL); INSERT INTO firms VALUES('F','Ancien',3,'x'); CREATE TABLE users(id TEXT PRIMARY KEY, firm TEXT NOT NULL REFERENCES firms(id), email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, perms TEXT NOT NULL, hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);");
  db.close();
  const again = await startServer({ port: 0, host: '127.0.0.1', dir: old, plans });
  const answer = await (await fetch(`http://127.0.0.1:${again.address().port}/api/session`)).json();
  assert.equal(answer.setup, false);
  again.closeAllConnections(); await new Promise(done => again.close(done));
  const check = new DatabaseSync(join(old, 'avocium.db')); assert.equal(check.prepare('SELECT until FROM firms').get().until, null); check.close(); rmSync(old, { recursive: true });
});
