// Usage : DATABASE_URL=<base cible vide> node scripts/restore.mjs <dossier-de-sauvegarde>
// Les pièces sont restaurées vers le stockage décrit par l'environnement : STORAGE_DIR (disque) ou S3_BUCKET/S3_PREFIX (objet).
import 'dotenv/config';
import { restore, verify } from './backup-lib.mjs';
import { storeFromEnv } from './object-store.mjs';

if (!process.argv[2]) throw new Error('Indiquez le dossier de sauvegarde.');
const store = storeFromEnv();
const { manifest, dureeMs } = await restore({ backupDir: process.argv[2], databaseUrl: process.env.DATABASE_URL, store, backupKey: process.env.BACKUP_KEY });
const result = await verify({ databaseUrl: process.env.DATABASE_URL, store, storageKey: process.env.STORAGE_KEY, manifest });
console.log(JSON.stringify({ restaureDepuis: process.argv[2], dureeMs, ...result }, null, 2));
if (!result.conforme) process.exit(1);
