// Démarre un PostgreSQL local pour le développement, sans Docker. Données dans server/.pgdata.
// Arrêt : node scripts/dev-db.mjs stop
import { startCluster, stopCluster } from './pg-cluster.mjs';

const port = Number(process.env.PGPORT_DEV || 54329);
if (process.argv[2] === 'stop') {
  stopCluster('.pgdata');
  console.log('PostgreSQL arrêté.');
} else {
  const cluster = await startCluster({ dir: '.pgdata', port, databases: ['avocium', 'avocium_recette'] });
  console.log(`PostgreSQL prêt : ${cluster.url('avocium')}`);
}
