// Petit lanceur PostgreSQL basé sur les binaires du paquet embedded-postgres.
// Passe par pg_ctl (qui abaisse les privilèges sous Windows) et force l'encodage UTF-8.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';

const platformPackage = { win32: 'windows-x64', linux: process.arch === 'arm64' ? 'linux-arm64' : 'linux-x64', darwin: process.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64' }[process.platform];
const bin = join(fileURLToPath(new URL('..', import.meta.url)), 'node_modules', '@embedded-postgres', platformPackage, 'native', 'bin');
const exe = name => join(bin, process.platform === 'win32' ? `${name}.exe` : name);

export async function startCluster({ dir, port, user = 'avocium', password = 'avocium', databases = [] }) {
  dir = resolve(dir);
  if (!existsSync(join(dir, 'PG_VERSION'))) {
    const tmp = mkdtempSync(join(tmpdir(), 'avocium-pw-'));
    const pwfile = join(tmp, 'pw');
    writeFileSync(pwfile, password);
    try {
      execFileSync(exe('initdb'), ['-D', dir, '-U', user, `--pwfile=${pwfile}`, '--auth=scram-sha-256', '-E', 'UTF8', '--locale=C', '--no-instructions'], { stdio: 'pipe' });
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  execFileSync(exe('pg_ctl'), ['-D', dir, '-o', `-p ${port} -c listen_addresses=localhost`, '-l', join(dir, 'server.log'), '-w', 'start'], { stdio: 'ignore' });
  const client = new pg.Client({ host: 'localhost', port, user, password, database: 'postgres' });
  await client.connect();
  try {
    for (const name of databases) {
      const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (!exists.rowCount) await client.query(`CREATE DATABASE "${name.replace(/"/g, '')}"`);
    }
  } finally { await client.end(); }
  return { dir, port, url: db => `postgresql://${user}:${password}@localhost:${port}/${db}?schema=public` };
}

export function stopCluster(dir) {
  try { execFileSync(exe('pg_ctl'), ['-D', resolve(dir), '-m', 'fast', '-w', 'stop'], { stdio: 'pipe' }); } catch { /* déjà arrêté */ }
}
