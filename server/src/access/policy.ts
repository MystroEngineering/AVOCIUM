import type { Role } from '@prisma/client';

/**
 * Matrice action × rôle × périmètre (SEC-02). Tout ce qui n'est pas listé est refusé.
 * Périmètres :
 *  - cabinet : tous les dossiers du cabinet de la session ;
 *  - affecte : dossiers où l'appartenance a une affectation en cours ;
 *  - publie  : éléments explicitement publiés pour les parties représentées par le compte client.
 * Proposition de conception à valider par le cabinet (voir docs/matrice-permissions.md à la racine du dépôt).
 */
export type Portee = 'cabinet' | 'affecte' | 'publie';

export const ACTIONS = [
  'dossier.lire', 'dossier.creer', 'dossier.modifier', 'dossier.affecter', 'dossier.exporter',
  'partie.lire', 'partie.ecrire',
  'audience.lire', 'audience.ecrire',
  'document.lire', 'document.deposer', 'document.retirer', 'document.publier',
  'finance.lire', 'finance.ecrire', 'finance.annuler', 'finance.synthese',
  'utilisateur.gerer', 'audit.lire', 'import.executer',
] as const;
export type Action = (typeof ACTIONS)[number];

export const MATRICE: Record<Action, Partial<Record<Role, Portee>>> = {
  'dossier.lire': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte', COMPTABLE: 'cabinet', CLIENT: 'publie' },
  'dossier.creer': { ASSOCIE: 'cabinet', AVOCAT: 'cabinet', SECRETAIRE: 'cabinet' },
  'dossier.modifier': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte' },
  'dossier.affecter': { ASSOCIE: 'cabinet' },
  'dossier.exporter': { ASSOCIE: 'cabinet', AVOCAT: 'affecte' },
  'partie.lire': { ASSOCIE: 'cabinet', AVOCAT: 'cabinet', SECRETAIRE: 'cabinet', COMPTABLE: 'cabinet' },
  'partie.ecrire': { ASSOCIE: 'cabinet', AVOCAT: 'cabinet', SECRETAIRE: 'cabinet' },
  'audience.lire': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte', CLIENT: 'publie' },
  'audience.ecrire': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte' },
  'document.lire': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte', COMPTABLE: 'cabinet', CLIENT: 'publie' },
  'document.deposer': { ASSOCIE: 'cabinet', AVOCAT: 'affecte', SECRETAIRE: 'affecte', COMPTABLE: 'cabinet' },
  'document.retirer': { ASSOCIE: 'cabinet', AVOCAT: 'affecte' },
  'document.publier': { ASSOCIE: 'cabinet', AVOCAT: 'affecte' },
  'finance.lire': { ASSOCIE: 'cabinet', COMPTABLE: 'cabinet', AVOCAT: 'affecte' },
  'finance.ecrire': { ASSOCIE: 'cabinet', COMPTABLE: 'cabinet' },
  'finance.annuler': { ASSOCIE: 'cabinet' },
  'finance.synthese': { ASSOCIE: 'cabinet', COMPTABLE: 'cabinet' },
  'utilisateur.gerer': { ASSOCIE: 'cabinet', ADMIN: 'cabinet' },
  'audit.lire': { ASSOCIE: 'cabinet' },
  'import.executer': { ASSOCIE: 'cabinet' },
};

/** La comptabilité ne voit et ne dépose que les justificatifs financiers. */
export const CATEGORIE_FINANCE = 'FINANCE';

/** Comptes privilégiés : MFA obligatoire (SEC-01). */
export const ROLES_PRIVILEGIES: Role[] = ['ASSOCIE', 'ADMIN'];

export const portee = (role: Role, action: Action): Portee | undefined => MATRICE[action][role];
