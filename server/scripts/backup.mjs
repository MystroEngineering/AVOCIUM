// Usage : node scripts/backup.mjs [dossier-de-sortie]   (lit DATABASE_URL, STORAGE_DIR, BACKUP_KEY depuis l'environnement ou .env)
import 'dotenv/config';
import { backup } from './backup-lib.mjs';

const { dir, manifest } = await backup({ databaseUrl: process.env.DATABASE_URL, storageDir: process.env.STORAGE_DIR || './storage', backupKey: process.env.BACKUP_KEY, outDir: process.argv[2] || process.env.BACKUP_DIR || './backups' });
console.log(JSON.stringify({ sauvegarde: dir, tables: manifest.base.tables, pieces: Object.keys(manifest.pieces).length, piecesManquantes: manifest.piecesManquantes, dureeMs: manifest.dureeMs }, null, 2));
