// Usage : node scripts/backup.mjs [dossier-de-sortie]
// Lit DATABASE_URL, BACKUP_KEY et le stockage des pièces (STORAGE_DRIVER, STORAGE_DIR ou S3_*) depuis l'environnement ou .env.
import 'dotenv/config';
import { backup } from './backup-lib.mjs';
import { storeFromEnv } from './object-store.mjs';

const { dir, manifest } = await backup({ databaseUrl: process.env.DATABASE_URL, store: storeFromEnv(), backupKey: process.env.BACKUP_KEY, outDir: process.argv[2] || process.env.BACKUP_DIR || './backups' });
console.log(JSON.stringify({ sauvegarde: dir, tables: manifest.base.tables, pieces: Object.keys(manifest.pieces).length, piecesManquantes: manifest.piecesManquantes, dureeMs: manifest.dureeMs }, null, 2));
