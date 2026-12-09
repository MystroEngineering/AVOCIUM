import { Injectable } from '@nestjs/common';

/**
 * Points de panne nommés, actifs uniquement en environnement de test (recette P0 :
 * « une panne au milieu d'un paiement ou d'un renvoi laisse une opération complète ou aucune écriture »).
 */
@Injectable()
export class Faults {
  private armed = new Set<string>();
  arm(point: string) {
    if (process.env.NODE_ENV !== 'test') throw new Error('Injection de panne réservée aux tests.');
    this.armed.add(point);
  }
  check(point: string) {
    if (this.armed.delete(point)) throw new Error(`Panne simulée : ${point}`);
  }
}
