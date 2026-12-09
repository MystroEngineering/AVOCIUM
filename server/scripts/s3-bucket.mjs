// Prépare le compartiment privé des pièces (stockage objet compatible S3).
// Usage : node scripts/s3-bucket.mjs   (lit S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)
// Crée le compartiment s'il n'existe pas, puis vérifie l'écriture, la lecture et la suppression d'un objet témoin.
import 'dotenv/config';
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { storeFromEnv } from './object-store.mjs';

const env = process.env;
if (!env.S3_BUCKET) throw new Error('S3_BUCKET manquant.');
const client = new S3Client({
  endpoint: env.S3_ENDPOINT || undefined, region: env.S3_REGION || 'us-east-1', forcePathStyle: (env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
});
let cree = false;
try {
  await client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
} catch {
  await client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
  cree = true;
}
const store = storeFromEnv({ ...env, STORAGE_DRIVER: 's3' });
const name = randomUUID();
const witness = Buffer.from(`témoin ${name}`);
await store.put(name, witness);
const back = await store.get(name);
await store.remove(name);
const ok = Boolean(back?.equals(witness)) && (await store.get(name)) === null;
console.log(JSON.stringify({ compartiment: env.S3_BUCKET, cree, ecritureLectureSuppression: ok ? 'OK' : 'ECHEC' }));
if (!ok) process.exit(1);
