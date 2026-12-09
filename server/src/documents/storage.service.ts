import { Injectable, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { config } from '../config';
import { decrypt, encrypt } from '../common/crypto';
import { ObjectStore, storeFromConfig } from './object-store';

/**
 * Stockage privé des pièces (SEC-03) : nom interne aléatoire, chiffrement AES-256-GCM au repos avec une clé
 * distincte de celle des secrets applicatifs. Le pilote (disque ou objet S3) ne reçoit que du contenu chiffré.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private store?: ObjectStore;

  private get driver() {
    return (this.store ??= storeFromConfig(config()));
  }

  /** Refus de démarrer si le stockage configuré n'est pas joignable (plutôt qu'un échec au premier dépôt). */
  async onModuleInit() {
    await this.driver.check();
  }

  get kind() {
    return this.driver.kind;
  }

  private checkName(name: string) {
    if (!/^[0-9a-f-]{36}$/.test(name)) throw new Error('Nom interne invalide');
    return name;
  }

  async put(content: Buffer) {
    const name = randomUUID();
    await this.driver.put(name, encrypt(content, config().STORAGE_KEY));
    return name;
  }

  async get(name: string) {
    return decrypt(await this.driver.get(this.checkName(name)), config().STORAGE_KEY);
  }

  /** Contenu tel que stocké (chiffré) : sert aux contrôles d'exploitation et aux tests. */
  raw(name: string) {
    return this.driver.get(this.checkName(name));
  }

  async remove(name: string) {
    await this.driver.remove(this.checkName(name));
  }
}
