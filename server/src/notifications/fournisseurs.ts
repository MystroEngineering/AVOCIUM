import { Injectable } from '@nestjs/common';
import type { Canal } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { config } from '../config';
import { safeEqual } from '../common/crypto';

export interface MessageSortant {
  notificationId: string;
  /** Clé d'idempotence chez le fournisseur : stable pour une reprise automatique, nouvelle à chaque relance manuelle. */
  cle: string;
  canal: Exclude<Canal, 'INTERNE'>;
  adresse: string;
  sujet?: string | null;
  corps: string;
}

export interface Fournisseur {
  readonly nom: string;
  envoyer(message: MessageSortant): Promise<{ fournisseurId: string }>;
}

/** Échec d'envoi. definitive : inutile de réessayer automatiquement (configuration, adresse, modèle). */
export class ErreurEnvoi extends Error {
  constructor(message: string, public readonly definitive = false) {
    super(message);
  }
}

/**
 * Fournisseur simulé (développement et tests) : garde les messages en mémoire, peut tomber en panne à la demande.
 * Interdit en production par la configuration. Aucun message ne quitte le serveur.
 */
@Injectable()
export class FournisseurSimule implements Fournisseur {
  readonly nom = 'simule';
  readonly envoyes: (MessageSortant & { fournisseurId: string })[] = [];
  private pannes = 0;

  /** Les n prochains envois échouent (échec temporaire du fournisseur). */
  panne(n = 1) {
    this.pannes = n;
  }

  async envoyer(message: MessageSortant) {
    if (this.pannes > 0) {
      this.pannes--;
      throw new ErreurEnvoi('Fournisseur indisponible (panne simulée).');
    }
    // Idempotence côté fournisseur : une même clé n'est envoyée qu'une fois.
    const deja = this.envoyes.find(item => item.cle === message.cle);
    if (deja) return { fournisseurId: deja.fournisseurId };
    const fournisseurId = `sim-${message.cle}`;
    this.envoyes.push({ ...message, fournisseurId });
    return { fournisseurId };
  }
}

@Injectable()
export class Fournisseurs {
  constructor(private readonly simule: FournisseurSimule) {}

  /** Fournisseur du canal, ou null s'il n'est pas configuré (le message passe alors en échec visible). */
  pour(_canal: Exclude<Canal, 'INTERNE'>): Fournisseur | null {
    return config().NOTIF_FOURNISSEUR === 'simule' ? this.simule : null;
  }
}

/**
 * Signature des rappels fournisseur : en-tête « t=<horodatage unix>,v1=<HMAC-SHA256 hex de "t.corps"> ».
 * L'horodatage limite le rejeu à 5 minutes ; l'identifiant d'événement empêche tout doublon au-delà.
 */
export const TOLERANCE_RAPPEL_S = 300;

export function signerRappel(corps: Buffer | string, secret: string, horodatage = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${horodatage}.`).update(corps).digest('hex');
  return `t=${horodatage},v1=${v1}`;
}

export function verifierSignature(corps: Buffer, entete: string | undefined, secret: string, maintenant = Date.now()) {
  if (!entete) return false;
  const champs = Object.fromEntries(entete.split(',').map(part => part.trim().split('=', 2) as [string, string]));
  const horodatage = Number(champs.t);
  if (!Number.isInteger(horodatage) || !champs.v1 || !/^[0-9a-f]{64}$/.test(champs.v1)) return false;
  if (Math.abs(maintenant / 1000 - horodatage) > TOLERANCE_RAPPEL_S) return false;
  const attendu = createHmac('sha256', secret).update(`${horodatage}.`).update(corps).digest('hex');
  return safeEqual(attendu, champs.v1);
}
