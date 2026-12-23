import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index.mjs';

const dir = mkdtempSync(join(tmpdir(), 'avocium-'));
let server, base, fake, prompts = [];
before(async () => {
  fake = createServer(async (req, res) => { let body = ''; for await (const part of req) body += part; prompts.push(JSON.parse(body)); res.end(JSON.stringify({ content: [{ type: 'text', text: 'réponse' }] })); });
  await new Promise(done => fake.listen(0, '127.0.0.1', done));
  server = await startServer({ port: 0, host: '127.0.0.1', dir, openSignup: true, ai: { key: 'k', model: 'm', quota: 1, url: `http://127.0.0.1:${fake.address().port}` } });
  base = `http://127.0.0.1:${server.address().port}/api/`;
});
after(async () => { for (const item of [server, fake]) { item.closeAllConnections(); await new Promise(done => item.close(done)); } rmSync(dir, { recursive: true }); });

function person() {
  let cookies = {};
  return async (method, path, body, headers = { 'X-Avocium': '1' }) => {
    const response = await fetch(base + path, { method, headers: { ...headers, cookie: Object.entries(cookies).map(pair => pair.join('=')).join('; ') }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) });
    for (const line of response.headers.getSetCookie()) { const [name, value] = line.split(';')[0].split('='); cookies[name] = value; assert.match(line, /HttpOnly; SameSite=Strict/); }
    const type = response.headers.get('content-type') || '';
    return { status: response.status, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };
}
const put = (kind, value, version = 0) => ({ ops: [{ kind, op: 'put', value, version }] });
const admin = person(), other = person(), clerk = person(), client = person(), stranger = person();
const ok = answer => { assert.equal(answer.status, 200, JSON.stringify(answer.body)); return answer.body; };

test('cabinets isolés, droits et versions', async () => {
  assert.equal(ok(await admin('GET', 'session')).setup, true);
  assert.equal((await admin('POST', 'register', { firm: 'A', name: 'Admin', email: 'a@x.ma', password: 'court' })).body.error, 'weak_password');
  ok(await admin('POST', 'register', { firm: 'A', name: 'Admin', email: 'a@x.ma', password: 'motdepasse-a' }));
  ok(await other('POST', 'register', { firm: 'B', name: 'Autre', email: 'b@x.ma', password: 'motdepasse-b' }));
  assert.equal((await stranger('GET', 'data')).status, 401);
  assert.equal((await admin('POST', 'data', put('clients', { id: 'C', nom: 'X' }), {})).status, 403, 'en-tête anti-CSRF exigé');
  ok(await admin('POST', 'data', put('clients', { id: 'C1', nom: 'Client Un', telephone: '0600000000' })));
  ok(await admin('POST', 'data', put('clients', { id: 'C2', nom: 'Client Deux' })));
  assert.equal((await admin('POST', 'data', put('clients', { id: 'C3', nom: ' Client Un ' }))).body.error, 'duplicate_client');
  ok(await admin('POST', 'data', put('dossiers', { id: 'D1', objet: 'Un', client: 'Client Un', description: 'secret interne' })));
  ok(await admin('POST', 'data', put('dossiers', { id: 'D2', objet: 'Deux', client: 'Client Deux' })));
  assert.equal(ok(await other('GET', 'data')).data.dossiers.length, 0);
  assert.equal((await admin('POST', 'data', put('dossiers', { id: 'D1', objet: 'Écrasé' }, 0))).body.error, 'conflict');
  // Un lot refusé ne laisse aucune écriture partielle.
  assert.equal((await admin('POST', 'data', { ops: [...put('tasks', { id: 'T', objet: 'x' }).ops, ...put('dossiers', { id: 'D1' }, 9).ops] })).status, 409);
  assert.equal(ok(await admin('GET', 'data')).data.tasks.length, 0);
  assert.equal((await admin('POST', 'data', { ops: [{ kind: 'clients', op: 'delete', id: 'C1', version: 1 }] })).body.error, 'linked');
});
test('équipe : le serveur applique les droits', async () => {
  const { id } = ok(await admin('POST', 'users', { name: 'Stage', email: 's@x.ma', password: 'provisoire-1', role: 'stagiaire' }));
  ok(await clerk('POST', 'login', { email: 'S@x.ma', password: 'provisoire-1' }));
  ok(await admin('POST', 'data', put('factures', { id: 'F1', numero: 'NH-1', client: 'Client Un', dossier: 'D1', montant: 100, paye: 0, invoiceStatus: 'صادرة' })));
  assert.equal(ok(await clerk('GET', 'data')).data.factures.length, 0);
  assert.equal((await clerk('POST', 'data', put('factures', { id: 'F2', numero: '2' }))).status, 403);
  assert.equal((await clerk('POST', 'data', put('settings', { id: 'cabinet', nom: 'Pirate' }, 1))).status, 403);
  assert.equal((await clerk('GET', 'users')).status, 403);
  assert.equal((await clerk('POST', 'portals', { client: 'C1' })).status, 403);
  assert.equal((await admin('POST', 'data', { ops: [{ kind: 'factures', op: 'delete', id: 'F1', version: 1 }] })).body.error, 'issued');
  ok(await clerk('POST', 'messages?dossier=D1', { body: 'Bonjour' }));
  assert.equal(ok(await admin('GET', 'messages?dossier=D1'))[0].author, 'Stage');
  assert.equal((await other('GET', 'messages?dossier=D1')).status, 404);
  ok(await admin('PUT', 'users/' + id, { name: 'Stage', role: 'stagiaire', active: false }));
  assert.equal((await clerk('GET', 'data')).status, 401);
  assert.equal((await other('PUT', 'users/' + id, { name: 'x', role: 'admin' })).status, 404);
});
test('espace client : seulement ses éléments, dépôt et signature', async () => {
  const file = new TextEncoder().encode('contrat');
  for (const [id, dossier, partage] of [['P1', 'D1', true], ['P2', 'D1', false], ['P3', 'D2', true]]) {
    ok(await admin('PUT', `files/documents/${id}?name=${id}.pdf`, file));
    ok(await admin('POST', 'data', put('documents', { id, nom: id, fileName: id + '.pdf', dossier, partage, aSigner: true, signature: { nom: 'faux' } })));
  }
  const access = ok(await admin('POST', 'portals', { client: 'C1' }));
  const wrong = String((Number(access.code) + 1) % 1e6).padStart(6, '0');
  assert.equal((await client('POST', 'client/login', { token: access.token, code: wrong })).status, 401);
  ok(await client('POST', 'client/login', { token: access.token, code: access.code }));
  const view = ok(await client('GET', 'client/data'));
  assert.deepEqual(view.dossiers.map(row => row.id), ['D1']);
  assert.equal(JSON.stringify(view).includes('secret interne'), false);
  assert.deepEqual(view.documents.map(row => [row.id, row.signature]), [['P1', undefined]]);
  assert.equal(ok(await client('GET', 'client/files/P1')).toString(), 'contrat');
  for (const id of ['P2', 'P3']) { assert.equal((await client('GET', 'client/files/' + id)).status, 404); assert.equal((await client('POST', 'client/sign/' + id, { name: 'x', consent: true })).status, 404); }
  assert.equal((await client('GET', 'data')).status, 401);
  assert.equal((await client('PUT', 'client/files?dossier=D2&name=x.pdf', file)).status, 404);
  ok(await client('PUT', 'client/files?dossier=D1&name=' + encodeURIComponent('هوية.pdf'), file));
  assert.equal((await client('POST', 'client/sign/P1', { name: 'Client Un' })).status, 409);
  ok(await client('POST', 'client/sign/P1', { name: 'Client Un', consent: true }));
  const signed = ok(await admin('GET', 'data')).data.documents.find(row => row.id === 'P1');
  assert.equal(signed.signature.sha256.length, 64);
  assert.equal((await admin('PUT', 'files/documents/P1?name=autre.pdf', file)).body.error, 'signed');
  assert.equal((await admin('POST', 'data', { ops: [{ kind: 'documents', op: 'delete', id: 'P1', version: signed._v }] })).body.error, 'signed');
  // Renommer le client garde ses dossiers et son accès ; révoquer coupe la session en cours.
  ok(await admin('POST', 'data', put('clients', { id: 'C1', nom: 'Client Renommé' }, 1)));
  assert.equal(ok(await client('GET', 'client/data')).dossiers.length, 1);
  ok(await admin('DELETE', 'portals/' + access.id));
  assert.equal((await client('GET', 'client/data')).status, 401);
});
test('espace client : le lien se bloque après huit codes erronés', async () => {
  const access = ok(await admin('POST', 'portals', { client: 'C2' }));
  const wrong = String((Number(access.code) + 1) % 1e6).padStart(6, '0');
  await Promise.all(Array.from({ length: 8 }, () => stranger('POST', 'client/login', { token: access.token, code: wrong })));
  assert.notEqual((await stranger('POST', 'client/login', { token: access.token, code: access.code })).status, 200);
});
test('assistant : consigne à jour et quota', async () => {
  assert.equal(ok(await admin('POST', 'assistant', { task: 'question', messages: [{ role: 'user', content: 'Délai ?' }] })).text, 'réponse');
  assert.match(prompts[0].system, /Appel d’un jugement : 30 jours/);
  assert.equal((await admin('POST', 'assistant', { task: 'question', messages: [{ role: 'user', content: 'x' }] })).body.error, 'ai_quota');
});
test('connexion : essais limités', async () => {
  let last;
  for (let index = 0; index < 11; index++) last = await stranger('POST', 'login', { email: 'a@x.ma', password: 'faux' });
  assert.equal(last.status, 429);
});
