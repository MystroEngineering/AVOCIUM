import { stopCluster } from '../scripts/pg-cluster.mjs';
import { TEST_DB_DIR } from './db.mjs';

export default async function globalTeardown() {
  stopCluster(TEST_DB_DIR);
}
