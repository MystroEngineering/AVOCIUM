import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { config } from '../config';
import { dateLocale } from '../notifications/fuseau';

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

  /** Aperçu du déroulé fictif à une date donnée (tests et démonstration). */
  deroule(requete: RequeteAffaire, aujourdhui: string) {
    return this.affaireFictive(requete, aujourdhui);
  }

  /**
   * Affaire fictive dérivée de la référence (démonstration seulement), dans la forme d'un suivi réel du portail :
   * dépôt de la requête, désignation du juge rapporteur, audiences successives avec leur résultat (renvois, expertise,
   * mise en délibéré), jugement puis notification. Les dates sont fixées par la référence ; seul ce qui est échu à la
   * date du jour est visible, plus la prochaine audience. L'affaire avance donc avec le temps comme une vraie : une
   * audience passée reçoit son résultat (changement côté source) et la suivante apparaît (nouvelle audience à valider).
   */
  private affaireFictive(requete: RequeteAffaire, aujourdhui = dateLocale(new Date())): ElementExterne[] {
    const graine = parseInt(createHash('sha256').update(this.cle(requete)).digest('hex').slice(0, 6), 16);
    const JOUR = 86_400_000;
    const origine = Date.UTC(2026, 8, 1) + (graine % 40) * JOUR;
    const jour = (decalage: number) => new Date(origine + decalage * JOUR).toISOString().slice(0, 10);
    const ref = requete.reference;
    const salle = `القاعة ${(graine % 6) + 1}`;
    const heure = ['09:00', '09:30', '10:00', '10:30'][graine % 4];
    const commun = { simulation: true, juridiction: requete.tribunal };
    // Trois déroulés possibles : ordinaire, avec expertise, avec difficulté de convocation de la partie adverse.
    const scenario = graine % 3;
    const resultats = scenario === 1
      ? ['تأخير لجواب المدعى عليه', 'الأمر بإجراء خبرة حسابية', 'تأخير للتعقيب على تقرير الخبرة', 'حجز الملف للمداولة']
      : scenario === 2
        ? ['تأخير لاستدعاء المدعى عليه', 'تأخير لجواب المدعى عليه', 'تأخير للتعقيب', 'حجز الملف للمداولة']
        : ['تأخير لجواب المدعى عليه', 'تأخير للتعقيب', 'حجز الملف للمداولة'];

    // Avant le dépôt de la requête, l'affaire n'existe pas encore sur la source.
    if (jour(0) > aujourdhui) return [];
    const elements: ElementExterne[] = [
      { cle: `${ref}#DEPOT`, type: 'AUTRE', date: jour(0), libelle: 'إيداع المقال الافتتاحي وأداء الرسوم القضائية', details: { ...commun } },
    ];
    if (jour(2) <= aujourdhui) elements.push({ cle: `${ref}#QM`, type: 'AUTRE', date: jour(2), libelle: 'تعيين القاضي المقرر', details: { ...commun } });
    let date = 14;
    let prochaine = false;
    for (const [index, resultat] of resultats.entries()) {
      const jourAudience = jour(date);
      const passee = jourAudience < aujourdhui;
      elements.push({
        cle: `${ref}#J${index + 1}`, type: 'AUDIENCE', date: jourAudience, heure,
        libelle: index === 0 ? 'جلسة إعداد القضية' : 'جلسة',
        details: { ...commun, salle, ...(passee ? { resultat } : {}) },
      });
      if (!passee) { prochaine = true; break; }
      if (resultat.includes('خبرة')) {
        // Expertise : rapport déposé dix jours avant l'audience suivante, fixée huit semaines plus tard.
        date += 56;
        if (jour(date - 10) <= aujourdhui) elements.push({ cle: `${ref}#EXP`, type: 'EXPERTISE', date: jour(date - 10), libelle: 'إيداع تقرير الخبرة', details: { ...commun } });
      } else date += 21;
    }
    if (!prochaine) {
      // Après la mise en délibéré : jugement deux semaines plus tard, puis notification.
      const jugement = date - 21 + 14;
      if (jour(jugement) <= aujourdhui) elements.push({ cle: `${ref}#HKM`, type: 'DECISION', date: jour(jugement), libelle: 'صدور الحكم: الحكم على المدعى عليه بأداء المبلغ المطلوب مع الفوائد القانونية', details: { ...commun } });
      if (jour(jugement + 25) <= aujourdhui) elements.push({ cle: `${ref}#TBL`, type: 'NOTIFICATION', date: jour(jugement + 25), libelle: 'تبليغ الحكم إلى المدعى عليه', details: { ...commun } });
    }
    return elements;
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
