// Accès aux pièces stockées (déjà chiffrées) pour la sauvegarde et la restauration : disque ou objet S3.
// Même convention que src/documents/object-store.ts : clé = S3_PREFIX + nom interne.
import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export function diskStore(dir) {
  const path = name => join(resolve(dir), name);
  return {
    kind: 'disque',
    describe: () => `disque:${resolve(dir)}`,
    async get(name) { return existsSync(path(name)) ? readFile(path(name)) : null; },
    async put(name, content) { await mkdir(resolve(dir), { recursive: true }); await writeFile(path(name), content); },
    async remove(name) { await rm(path(name), { force: true }); },
  };
}

export function s3Store({ endpoint, region = 'us-east-1', bucket, prefix = 'pieces/', accessKeyId, secretAccessKey, forcePathStyle = true }) {
  if (!bucket || !accessKeyId || !secretAccessKey) throw new Error('S3_BUCKET, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY sont obligatoires avec STORAGE_DRIVER=s3.');
  const client = new S3Client({ endpoint, region, forcePathStyle, credentials: { accessKeyId, secretAccessKey }, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  return {
    kind: 's3',
    describe: () => `s3:${bucket}/${prefix}`,
    async get(name) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: prefix + name }));
        return Buffer.from(await result.Body.transformToByteArray());
      } catch (error) {
        if (error instanceof NoSuchKey || error?.name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async put(name, content) { await client.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + name, Body: content, ContentType: 'application/octet-stream' })); },
    async remove(name) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: prefix + name })); },
    async check() { await client.send(new HeadBucketCommand({ Bucket: bucket })); },
  };
}

/** Stockage décrit par l'environnement (même variables que l'API). `overrides` permet de viser un autre préfixe ou dossier. */
export function storeFromEnv(env = process.env, overrides = {}) {
  const value = { ...env, ...overrides };
  if ((value.STORAGE_DRIVER || 'disque') === 's3') {
    return s3Store({
      endpoint: value.S3_ENDPOINT || undefined, region: value.S3_REGION || 'us-east-1', bucket: value.S3_BUCKET, prefix: value.S3_PREFIX ?? 'pieces/',
      accessKeyId: value.S3_ACCESS_KEY_ID, secretAccessKey: value.S3_SECRET_ACCESS_KEY, forcePathStyle: (value.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
    });
  }
  return diskStore(value.STORAGE_DIR || './storage');
}
