import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { createApi } from './api.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

export function startServer({ port, dir, dist = join(root, 'dist'), host, ...options }) {
  const store = openStore(dir);
  const api = createApi(store, { dir, ...options });
  const server = createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400).end(); return; }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    let target;
    try { target = resolve(dist, '.' + decodeURIComponent(url.pathname)); } catch { res.writeHead(400).end(); return; }
    if (!target.startsWith(dist + sep) || !extname(target)) target = join(dist, 'index.html');
    try {
      const data = await readFile(target);
      res.writeHead(200, { 'Content-Type': types[extname(target)] || 'application/octet-stream',
        'Cache-Control': target.includes(sep + 'assets' + sep) ? 'public, max-age=31536000, immutable' : 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable. Lancez « npm run build » si le site n’est pas compilé.'); }
  });
  server.on('close', () => store.close());
  return new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, () => done(server)); });
}

export const settings = (env = process.env) => ({
  appKey: env.APP_KEY, bank: env.BILLING_BANK || '', support: env.SUPPORT_EMAIL || '',
  plans: JSON.parse(readFileSync(env.PLANS_FILE || new URL('./plans.json', import.meta.url), 'utf8')),
  port: Number(env.PORT || 3001), dir: resolve(env.DATA_DIR || join(root, 'data')),
  openSignup: env.OPEN_SIGNUP === '1', secure: env.COOKIE_SECURE === '1', trustProxy: env.TRUST_PROXY === '1',
  ai: { key: env.ANTHROPIC_API_KEY, model: env.ASSISTANT_MODEL || 'claude-sonnet-5-6', quota: Number(env.ASSISTANT_QUOTA || 200) },
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = settings();
  await startServer(config);
  console.log(`AVOCIUM : http://localhost:${config.port}`);
}
