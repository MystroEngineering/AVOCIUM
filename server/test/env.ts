// Configuration des tests : données fictives, clés de test (jamais utilisées ailleurs).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://avocium:avocium@localhost:54339/avocium_test?schema=public';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
process.env.STORAGE_KEY = Buffer.alloc(32, 2).toString('base64');
process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'avocium-test-storage-'));
process.env.UPLOAD_MAX_BYTES = String(2 * 1024 * 1024);
process.env.THROTTLE_DISABLED = '1';
process.env.LOG_SILENT = '1';

// Services réels facultatifs (CI) : stockage objet compatible S3 et antivirus clamd.
// Sans ces variables : pilote disque et analyseur simulé (signature EICAR).
if (process.env.TEST_S3_ENDPOINT) {
  process.env.STORAGE_DRIVER = 's3';
  process.env.S3_ENDPOINT = process.env.TEST_S3_ENDPOINT;
  process.env.S3_BUCKET = process.env.TEST_S3_BUCKET || 'avocium-test';
  process.env.S3_ACCESS_KEY_ID = process.env.TEST_S3_ACCESS_KEY_ID;
  process.env.S3_SECRET_ACCESS_KEY = process.env.TEST_S3_SECRET_ACCESS_KEY;
  process.env.S3_PREFIX = `test-${Date.now()}-${process.pid}/`;
}
if (process.env.TEST_CLAMAV_HOST) {
  process.env.CLAMAV_HOST = process.env.TEST_CLAMAV_HOST;
  process.env.CLAMAV_PORT = process.env.TEST_CLAMAV_PORT || '3310';
}

// Lot P2 : fournisseur de messages simulé, rappels signés avec un secret de test, simulateur Mahakim (données fictives).
process.env.NOTIF_FOURNISSEUR = 'simule';
process.env.NOTIF_RAPPEL_SECRET = 'secret-de-test-rappels-fournisseur-0123456789';
process.env.MAHAKIM_MODE = 'simulateur';
process.env.MAHAKIM_DELAI_MS = '300';
process.env.MAHAKIM_ATTENTE_SECONDES = '0';
