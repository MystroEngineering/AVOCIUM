// Sauvegarde / restauration cohérentes base + pièces (SEC-05).
// Base : instantané logique lu dans une transaction REPEATABLE READ READ ONLY (toutes les tables au même instant).
// Pièces : objets déjà chiffrés par STORAGE_KEY (disque ou stockage objet S3), copiés tels quels avec leur empreinte.
// L'archive de la base est compressée puis chiffrée avec BACKUP_KEY, clé distincte des clés applicatives.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { execSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import pg from 'pg';
import { diskStore } from './object-store.mjs';

// Compatibilité : un dossier (storageDir) désigne le pilote disque.
const storeOf = ({ store, storageDir }) => store || diskStore(storageDir || './storage');

const sha = data => createHash('sha256').update(data).digest('hex');
const key = base64 => {
  const buffer = Buffer.from(base64 || '', 'base64');
  if (buffer.length !== 32) throw new Error('BACKUP_KEY doit contenir 32 octets en base64.');
  return buffer;
};
function encrypt(plain, k) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(k), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}
function decrypt(payload, k) {
  const decipher = createDecipheriv('aes-256-gcm', key(k), payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
}
const pgUrl = url => url.replace(/\?schema=[^&]*/, '');

export async function backup({ databaseUrl, storageDir, store, backupKey, outDir }) {
  const started = Date.now();
  const source = storeOf({ store, storageDir });
  const client = new pg.Client({ connectionString: pgUrl(databaseUrl) });
  await client.connect();
  const snapshot = { tables: {}, sequences: [] };
  let pieces = [];
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables = (await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY table_name`)).rows.map(row => row.table_name);
    for (const table of tables) snapshot.tables[table] = (await client.query(`SELECT coalesce(json_agg(t), '[]'::json) AS rows FROM "${table}" t`)).rows[0].rows;
    snapshot.sequences = (await client.query(`SELECT sequencename AS name, last_value FROM pg_sequences WHERE schemaname = 'public' AND last_value IS NOT NULL`)).rows;
    snapshot.migrations = (await client.query(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`)).rows.map(row => row.migration_name);
    pieces = (snapshot.tables.DocumentVersion || []).filter(row => row.statut !== 'REJETE').map(row => row.nomInterne);
    await client.query('COMMIT');
  } finally { await client.end(); }

  const dir = resolve(outDir, new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(join(dir, 'pieces'), { recursive: true });
  const db = encrypt(gzipSync(Buffer.from(JSON.stringify(snapshot))), backupKey);
  await writeFile(join(dir, 'base.json.gz.enc'), db);
  const manifestPieces = {};
  const manquantes = [];
  for (const name of pieces) {
    const content = await source.get(name);
    if (!content) { manquantes.push(name); continue; }
    await writeFile(join(dir, 'pieces', name), content);
    manifestPieces[name] = sha(content);
  }
  const manifest = {
    format: 'avocium-sauvegarde', version: 1, creeLe: new Date().toISOString(), dureeMs: Date.now() - started,
    base: { fichier: 'base.json.gz.enc', sha256: sha(db), tables: Object.fromEntries(Object.entries(snapshot.tables).map(([name, rows]) => [name, rows.length])), migrations: snapshot.migrations },
    pieces: manifestPieces, piecesManquantes: manquantes, stockageSource: source.kind,
  };
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { dir, manifest };
}

export async function restore({ backupDir, databaseUrl, storageDir, store, backupKey }) {
  const started = Date.now();
  const target = storeOf({ store, storageDir });
  const manifest = JSON.parse(await readFile(join(backupDir, 'manifest.json'), 'utf8'));
  const encrypted = await readFile(join(backupDir, manifest.base.fichier));
  if (sha(encrypted) !== manifest.base.sha256) throw new Error('Empreinte de la sauvegarde de base invalide.');
  const snapshot = JSON.parse(gunzipSync(decrypt(encrypted, backupKey)).toString('utf8'));

  // Schéma : mêmes migrations que la source, sur une base cible vide.
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'pipe' });
  const client = new pg.Client({ connectionString: pgUrl(databaseUrl) });
  await client.connect();
  try {
    const existing = (await client.query('SELECT count(*)::int AS n FROM "Cabinet"')).rows[0].n;
    if (existing) throw new Error('La base cible n’est pas vide : restauration refusée.');
    await client.query('BEGIN');
    // Ordre d'insertion libre : contraintes et déclencheurs suspendus le temps de la restauration (rôle propriétaire requis).
    await client.query(`SET LOCAL session_replication_role = replica`);
    for (const [table, rows] of Object.entries(snapshot.tables)) {
      if (rows.length) await client.query(`INSERT INTO "${table}" SELECT * FROM json_populate_recordset(null::"${table}", $1::json)`, [JSON.stringify(rows)]);
    }
    for (const sequence of snapshot.sequences) await client.query('SELECT setval($1, $2)', [`"${sequence.name}"`, sequence.last_value]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { await client.end(); }

  for (const [name, digest] of Object.entries(manifest.pieces)) {
    const content = await readFile(join(backupDir, 'pieces', name));
    if (sha(content) !== digest) throw new Error(`Empreinte de la pièce ${name} invalide.`);
    await target.put(name, content);
  }
  return { manifest, dureeMs: Date.now() - started };
}

/** Contrôles après restauration : nombres de lignes et empreinte de chaque pièce déchiffrée. */
export async function verify({ databaseUrl, storageDir, store, storageKey, manifest }) {
  const target = storeOf({ store, storageDir });
  const client = new pg.Client({ connectionString: pgUrl(databaseUrl) });
  await client.connect();
  const ecarts = [];
  try {
    for (const [table, count] of Object.entries(manifest.base.tables)) {
      const found = (await client.query(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0].n;
      if (found !== count) ecarts.push(`${table} : ${found} ligne(s) au lieu de ${count}`);
    }
    const versions = (await client.query(`SELECT "nomInterne", sha256 FROM "DocumentVersion" WHERE statut <> 'REJETE'`)).rows;
    for (const row of versions) {
      const content = await target.get(row.nomInterne);
      if (!content) { ecarts.push(`pièce absente : ${row.nomInterne}`); continue; }
      if (sha(decrypt(content, storageKey)) !== row.sha256) ecarts.push(`empreinte pièce : ${row.nomInterne}`);
    }
    const audit = await client.query(`SELECT tgname FROM pg_trigger WHERE tgname IN ('audit_sans_modification', 'audit_sans_vidage')`);
    if (audit.rowCount !== 2) ecarts.push('déclencheurs d’audit absents');
    return { conforme: ecarts.length === 0, ecarts, piecesVerifiees: versions.length };
  } finally { await client.end(); }
}

export const listBackups = async dir => (existsSync(dir) ? (await readdir(dir)).sort() : []);
