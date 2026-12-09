import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { config } from '../config';

/** Élément observé sur la source externe pour une affaire (audience, décision, notification…). */
export interface ElementExterne {
  /** Identifiant stable côté source : sert à dédupliquer entre deux synchronisations. */
  cle: string;
  type: 'AUDIENCE' | 'DECISION' | 'NOTIFICATION' | 'EXPERTISE' | 'AUTRE';
  date: string | null;
  heure?: string | null;
  libelle: string;
  details?: Record<string, string | number | boolean | null>;
}

export interface RequeteAffaire {
  reference: string;
  tribunal: string;
}

export class SourceIndisponible extends Error {
  constructor(public readonly code: 'DESACTIVEE' | 'DELAI_DEPASSE' | 'ERREUR_SOURCE' | 'AFFAIRE_INTROUVABLE', message: string) {
    super(message);
  }
}

/**
 * Adaptateur de source judiciaire (JUD-03). Aucun accès réel n'est implémenté : l'existence d'un accès autorisé
 * (convention, API ouverte au cabinet) n'a pas été établie. Seuls existent la source désactivée (par défaut)
 * et un simulateur sur données fictives. Un adaptateur réel s'ajoute ici, derrière la même interface.
 */
export interface SourceJudiciaire {
  readonly nom: string;
  readonly active: boolean;
  consulter(requete: RequeteAffaire, signal: AbortSignal): Promise<ElementExterne[]>;
}

export class SourceDesactivee implements SourceJudiciaire {
  readonly nom = 'desactivee';
  readonly active = false;
  async consulter(): Promise<ElementExterne[]> {
    throw new SourceIndisponible('DESACTIVEE', 'Source externe désactivée : la saisie manuelle reste disponible.');
  }
}

type Panne = { mode: 'erreur' | 'lenteur'; restantes: number };

/**
 * Simulateur Mahakim sur données fictives : même interface que la source réelle, réponses pilotables par les tests
 * (jeu de données, panne, lenteur). Sans jeu défini, il produit pour toute référence une affaire fictive déterministe.
 * Interdit en production par la configuration.
 */
@Injectable()
export class SimulateurMahakim implements SourceJudiciaire {
  readonly nom = 'simulateur';
  readonly active = true;
  private readonly affaires = new Map<string, ElementExterne[]>();
  private panne: Panne | null = null;
  appels = 0;

  private cle(requete: RequeteAffaire) {
    return `${requete.tribunal.trim().toLowerCase()}|${requete.reference.trim().toLowerCase()}`;
  }

  definir(requete: RequeteAffaire, elements: ElementExterne[]) {
    this.affaires.set(this.cle(requete), elements.map(item => ({ ...item })));
  }

  /** Les n prochains appels échouent (erreur) ou dépassent le délai d'attente (lenteur). */
  tomberEnPanne(mode: Panne['mode'], restantes = 1) {
    this.panne = { mode, restantes };
  }

  reinitialiser() {
    this.affaires.clear();
    this.panne = null;
    this.appels = 0;
  }

  async consulter(requete: RequeteAffaire, signal: AbortSignal): Promise<ElementExterne[]> {
    this.appels++;
    if (this.panne && this.panne.restantes > 0) {
      this.panne.restantes--;
      const mode = this.panne.mode;
      if (!this.panne.restantes) this.panne = null;
      if (mode === 'erreur') throw new SourceIndisponible('ERREUR_SOURCE', 'Le service distant a répondu par une erreur (simulation).');
      // Lenteur : ne répond jamais avant l'abandon par délai d'attente.
      await new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new SourceIndisponible('DELAI_DEPASSE', 'Délai d’attente dépassé.')), { once: true }));
    }
    const definis = this.affaires.get(this.cle(requete));
    if (definis) return definis.map(item => ({ ...item }));
    if (/introuvable/i.test(requete.reference)) throw new SourceIndisponible('AFFAIRE_INTROUVABLE', 'Affaire introuvable sur la source.');
    return this.affaireFictive(requete);
  }

  /** Affaire fictive stable dérivée de la référence (démonstration seulement). */
  private affaireFictive(requete: RequeteAffaire): ElementExterne[] {
    const graine = parseInt(createHash('sha256').update(this.cle(requete)).digest('hex').slice(0, 6), 16);
    const jour = (decalage: number) => new Date(Date.UTC(2026, 10, 1) + ((graine % 20) + decalage) * 86_400_000).toISOString().slice(0, 10);
    return [
      { cle: `${requete.reference}#A1`, type: 'AUDIENCE', date: jour(0), heure: '09:00', libelle: 'Audience (donnée fictive du simulateur)', details: { salle: `Salle ${(graine % 5) + 1}` } },
      { cle: `${requete.reference}#A2`, type: 'AUDIENCE', date: jour(28), heure: '10:30', libelle: 'Audience de renvoi (donnée fictive du simulateur)', details: { salle: `Salle ${(graine % 5) + 1}` } },
    ];
  }
}

/** Source choisie par la configuration (MAHAKIM_MODE). */
@Injectable()
export class SourcesJudiciaires {
  private readonly desactivee = new SourceDesactivee();
  constructor(private readonly simulateur: SimulateurMahakim) {}

  courante(): SourceJudiciaire {
    return config().MAHAKIM_MODE === 'simulateur' ? this.simulateur : this.desactivee;
  }
}
