import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DiskStore, S3Store } from './object-store';

/**
 * Pilote objet (SOC-01 / SEC-03) contre un serveur S3 minimal en mémoire : forme des requêtes, signature AWS v4,
 * préfixe, absence d'URL publique. L'exercice contre un vrai service S3 (SeaweedFS) et un vrai clamd est fait en CI.
 */
describe('Stockage objet compatible S3', () => {
  const objects = new Map<string, Buffer>();
  const requests: { method: string; url: string; authorization: string }[] = [];
  let server: Server;
  let store: S3Store;

  const body = (request: IncomingMessage) => new Promise<Buffer>(resolve => {
    const chunks: Buffer[] = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks)));
  });

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      const authorization = String(request.headers.authorization || '');
      requests.push({ method: request.method!, url: request.url!, authorization });
      if (!authorization.startsWith('AWS4-HMAC-SHA256 Credential=CLE-TEST/')) {
        response.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }
      const key = decodeURIComponent(new URL(request.url!, 'http://x').pathname);
      if (request.method === 'HEAD' && key.replace(/\/$/, '') === '/pieces-test') return response.writeHead(200).end();
      if (request.method === 'PUT') { objects.set(key, await body(request)); return response.writeHead(200, { ETag: '"x"' }).end(); }
      if (request.method === 'GET') {
        const found = objects.get(key);
        if (!found) return response.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code><Message>absent</Message></Error>');
        return response.writeHead(200, { 'Content-Length': found.length }).end(found);
      }
      if (request.method === 'DELETE') { objects.delete(key); return response.writeHead(204).end(); }
      response.writeHead(400).end();
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    store = new S3Store({ endpoint: `http://127.0.0.1:${port}`, region: 'us-east-1', bucket: 'pieces-test', prefix: 'cabinet/', accessKeyId: 'CLE-TEST', secretAccessKey: 'secret-de-test', forcePathStyle: true });
  });
  afterAll(() => new Promise(resolve => server.close(resolve)));

  it('vérifie le compartiment, écrit, relit et supprime sous le préfixe, requêtes signées', async () => {
    await store.check();
    const name = '6f1c2b4e-1111-4222-8333-944455556666';
    await store.put(name, Buffer.from('contenu chiffré'));
    expect([...objects.keys()]).toEqual([`/pieces-test/cabinet/${name}`]);
    expect((await store.get(name)).toString()).toBe('contenu chiffré');
    await store.remove(name);
    expect(objects.size).toBe(0);
    expect(requests.every(item => item.authorization.includes('SignedHeaders=') && item.authorization.includes('Signature='))).toBe(true);
    expect(requests.some(item => /[?&]X-Amz-Signature=/.test(item.url))).toBe(false); // aucune URL présignée
  });

  it('un objet absent est signalé comme fichier absent (ENOENT)', async () => {
    await expect(store.get('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('identifiants refusés : erreur, pas de repli silencieux', async () => {
    const { port } = server.address() as AddressInfo;
    const intruder = new S3Store({ endpoint: `http://127.0.0.1:${port}`, region: 'us-east-1', bucket: 'pieces-test', prefix: '', accessKeyId: 'AUTRE', secretAccessKey: 'x', forcePathStyle: true });
    await expect(intruder.check()).rejects.toBeTruthy();
  });

  it('pilote disque : même interface', async () => {
    const disk = new DiskStore(mkdtempSync(join(tmpdir(), 'avocium-disque-')));
    await disk.check();
    await disk.put('a', Buffer.from('x'));
    expect((await disk.get('a')).toString()).toBe('x');
    await expect(disk.put('a', Buffer.from('y'))).rejects.toMatchObject({ code: 'EEXIST' });
    await disk.remove('a');
    await expect(disk.get('a')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
