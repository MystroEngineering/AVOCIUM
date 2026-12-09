import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Actor } from '../access/actor';
import { sha256 } from './crypto';
import { ApiError, conflict, invalid } from './errors';
import { PrismaService } from './prisma.service';

/**
 * Commandes rejouables (SOC-03) : l'en-tête Idempotency-Key est obligatoire.
 * - même clé + même contenu, déjà traitée → la réponse enregistrée est renvoyée telle quelle ;
 * - même clé + contenu différent → 422 ;
 * - même clé encore en cours de traitement → 409 (double clic simultané).
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(actor: Actor, key: string | undefined, route: string, payload: unknown, execute: () => Promise<{ status: number; body: T }>) {
    if (!key || !/^[A-Za-z0-9_\-:.]{8,128}$/.test(key)) throw invalid('En-tête Idempotency-Key requis (8 à 128 caractères).');
    const empreinte = sha256(route + '\n' + JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    const where = { cabinetId_utilisateurId_cle: { cabinetId: actor.cabinetId, utilisateurId: actor.utilisateurId, cle: key } };

    try {
      await this.prisma.cleIdempotence.create({ data: { cabinetId: actor.cabinetId, utilisateurId: actor.utilisateurId, cle: key, route, empreinte } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      const existing = await this.prisma.cleIdempotence.findUnique({ where });
      if (!existing) throw conflict('IDEMPOTENCE_EN_COURS', 'Requête identique en cours de traitement.');
      if (existing.empreinte !== empreinte || existing.route !== route) throw new ApiError(422, 'IDEMPOTENCE_DIFFERENTE', 'Cette clé a déjà servi pour une autre requête.');
      if (existing.statutHttp === null) throw conflict('IDEMPOTENCE_EN_COURS', 'Requête identique en cours de traitement.');
      return { status: existing.statutHttp, body: existing.reponse as T, rejouee: true };
    }

    try {
      const result = await execute();
      const reponse = JSON.parse(JSON.stringify(result.body, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)));
      await this.prisma.cleIdempotence.update({ where, data: { statutHttp: result.status, reponse } });
      return { ...result, rejouee: false };
    } catch (error) {
      // Échec : la clé est libérée pour permettre une nouvelle tentative (aucune écriture métier n'a eu lieu).
      await this.prisma.cleIdempotence.delete({ where }).catch(() => undefined);
      throw error;
    }
  }
}
