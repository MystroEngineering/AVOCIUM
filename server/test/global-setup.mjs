// Base PostgreSQL neuve et isolée pour chaque exécution des tests d'intégration.
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { startCluster, stopCluster } from '../scripts/pg-cluster.mjs';
import { TEST_DB_DIR, TEST_DB_PORT, TEST_DB_URL } from './db.mjs';

export default async function globalSetup() {
  stopCluster(TEST_DB_DIR);
  rmSync(TEST_DB_DIR, { recursive: true, force: true });
  await startCluster({ dir: TEST_DB_DIR, port: TEST_DB_PORT, databases: ['avocium_test'] });
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: TEST_DB_URL }, stdio: 'pipe' });
}
