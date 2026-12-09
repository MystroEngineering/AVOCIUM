// Usage : DATABASE_URL=<base cible vide> STORAGE_DIR=<dossier cible> node scripts/restore.mjs <dossier-de-sauvegarde>
import 'dotenv/config';
import { restore, verify } from './backup-lib.mjs';

if (!process.argv[2]) throw new Error('Indiquez le dossier de sauvegarde.');
const { manifest, dureeMs } = await restore({ backupDir: process.argv[2], databaseUrl: process.env.DATABASE_URL, storageDir: process.env.STORAGE_DIR || './storage', backupKey: process.env.BACKUP_KEY });
const result = await verify({ databaseUrl: process.env.DATABASE_URL, storageDir: process.env.STORAGE_DIR || './storage', storageKey: process.env.STORAGE_KEY, manifest });
console.log(JSON.stringify({ restaureDepuis: process.argv[2], dureeMs, ...result }, null, 2));
if (!result.conforme) process.exit(1);
