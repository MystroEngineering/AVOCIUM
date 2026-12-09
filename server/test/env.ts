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
