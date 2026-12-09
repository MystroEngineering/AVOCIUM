import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from '../config';
import { decrypt, encrypt } from '../common/crypto';

/**
 * Stockage privé des pièces (SEC-03) : nom interne aléatoire, chiffrement AES-256-GCM au repos
 * avec une clé distincte de celle des secrets applicatifs. Pilote disque ; un pilote objet (S3)
 * implémentera la même interface.
 */
@Injectable()
export class StorageService {
  private get dir() {
    return resolve(config().STORAGE_DIR);
  }

  private path(name: string) {
    if (!/^[0-9a-f-]{36}$/.test(name)) throw new Error('Nom interne invalide');
    return join(this.dir, name);
  }

  async put(content: Buffer) {
    const name = randomUUID();
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.path(name), encrypt(content, config().STORAGE_KEY), { flag: 'wx' });
    return name;
  }

  async get(name: string) {
    return decrypt(await readFile(this.path(name)), config().STORAGE_KEY);
  }

  async remove(name: string) {
    await rm(this.path(name), { force: true });
  }
}
