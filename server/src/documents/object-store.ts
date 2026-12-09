import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Config } from '../config';

/**
 * Pilote de stockage des pièces. Le contenu reçu est déjà chiffré (AES-256-GCM, STORAGE_KEY) par StorageService :
 * ni le disque ni le prestataire objet ne voient une pièce en clair.
 */
export interface ObjectStore {
  readonly kind: 'disque' | 's3';
  put(name: string, content: Buffer): Promise<void>;
  get(name: string): Promise<Buffer>;
  remove(name: string): Promise<void>;
  /** Contrôle de démarrage : le stockage est joignable et accessible en écriture. */
  check(): Promise<void>;
}

export class DiskStore implements ObjectStore {
  readonly kind = 'disque';
  constructor(private readonly dir: string) {}

  private path(name: string) {
    return join(resolve(this.dir), name);
  }

  async put(name: string, content: Buffer) {
    await mkdir(resolve(this.dir), { recursive: true });
    await writeFile(this.path(name), content, { flag: 'wx' });
  }

  get(name: string) {
    return readFile(this.path(name));
  }

  async remove(name: string) {
    await rm(this.path(name), { force: true });
  }

  async check() {
    await mkdir(resolve(this.dir), { recursive: true });
  }
}

/**
 * Stockage objet privé compatible S3 (AWS, MinIO, Scaleway, OVHcloud…). Aucune URL publique ni présignée :
 * toute lecture passe par l'API, qui recontrôle le droit (SEC-03).
 */
export class S3Store implements ObjectStore {
  readonly kind = 's3';
  private readonly client: S3Client;

  constructor(private readonly options: { endpoint?: string; region: string; bucket: string; prefix: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean }) {
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
      // Sommes de contrôle seulement quand l'opération l'exige : compatibilité avec les services S3 non AWS.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 3,
    });
  }

  private key(name: string) {
    return this.options.prefix + name;
  }

  async put(name: string, content: Buffer) {
    // Le nom interne est un UUID aléatoire : pas d'écrasement possible d'une pièce existante.
    await this.client.send(new PutObjectCommand({ Bucket: this.options.bucket, Key: this.key(name), Body: content, ContentType: 'application/octet-stream' }));
  }

  async get(name: string) {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: this.key(name) }));
      return Buffer.from(await result.Body!.transformToByteArray());
    } catch (error) {
      if (error instanceof NoSuchKey) throw Object.assign(new Error(`Objet absent : ${name}`), { code: 'ENOENT' });
      throw error;
    }
  }

  async remove(name: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: this.key(name) }));
  }

  async check() {
    await this.client.send(new HeadBucketCommand({ Bucket: this.options.bucket }));
  }
}

export function storeFromConfig(cfg: Config): ObjectStore {
  if (cfg.STORAGE_DRIVER === 's3') {
    return new S3Store({
      endpoint: cfg.S3_ENDPOINT, region: cfg.S3_REGION, bucket: cfg.S3_BUCKET!, prefix: cfg.S3_PREFIX,
      accessKeyId: cfg.S3_ACCESS_KEY_ID!, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY!, forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
    });
  }
  return new DiskStore(cfg.STORAGE_DIR);
}
