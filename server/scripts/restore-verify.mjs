// Exercice de restauration sur environnement isolé (SEC-05) :
// sauvegarde la base courante, restaure dans un PostgreSQL neuf et temporaire, vérifie, mesure, puis détruit l'environnement.
// Usage : node scripts/restore-verify.mjs   → écrit le compte rendu dans backups/exercices/.
import 'dotenv/config';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, restore, verify } from './backup-lib.mjs';
import { startCluster, stopCluster } from './pg-cluster.mjs';
import { storeFromEnv } from './object-store.mjs';

const started = Date.now();
const work = await mkdtemp(join(tmpdir(), 'avocium-restauration-'));
const clusterDir = join(work, 'pg');
const port = Number(process.env.PGPORT_RESTORE || 54349);
let report;
try {
  // Source : le stockage configuré (disque ou S3). Cible : un dossier temporaire isolé, détruit à la fin.
  const source = storeFromEnv();
  const saved = await backup({ databaseUrl: process.env.DATABASE_URL, store: source, backupKey: process.env.BACKUP_KEY, outDir: join(work, 'sauvegardes') });
  const cluster = await startCluster({ dir: clusterDir, port, databases: ['avocium_restauree'] });
  const target = cluster.url('avocium_restauree');
  const restored = await restore({ backupDir: saved.dir, databaseUrl: target, storageDir: join(work, 'pieces'), backupKey: process.env.BACKUP_KEY });
  const checks = await verify({ databaseUrl: target, storageDir: join(work, 'pieces'), storageKey: process.env.STORAGE_KEY, manifest: saved.manifest });
  report = {
    exercice: new Date().toISOString(), source: process.env.DATABASE_URL.replace(/\/\/[^@]+@/, '//***@'),
    stockageSource: source.describe(), sauvegardeMs: saved.manifest.dureeMs, restaurationMs: restored.dureeMs, totalMs: Date.now() - started,
    tables: saved.manifest.base.tables, pieces: Object.keys(saved.manifest.pieces).length, ...checks,
  };
} finally {
  stopCluster(clusterDir);
  await rm(work, { recursive: true, force: true });
}
await mkdir('backups/exercices', { recursive: true });
const file = join('backups/exercices', `exercice-${report.exercice.replace(/[:.]/g, '-')}.json`);
await writeFile(file, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, compteRendu: file }, null, 2));
if (!report.conforme) process.exit(1);
