import { ACTIONS, MATRICE, portee, ROLES_PRIVILEGIES } from './policy';

describe('matrice des droits (SEC-02)', () => {
  it('refus par défaut : toute action non listée est refusée', () => {
    expect(portee('ADMIN', 'dossier.lire')).toBeUndefined();
    expect(portee('CLIENT', 'dossier.modifier')).toBeUndefined();
    expect(portee('SECRETAIRE', 'finance.lire')).toBeUndefined();
  });
  it('l’administration technique n’a accès à aucun contenu d’affaire', () => {
    const allowed = ACTIONS.filter(action => MATRICE[action].ADMIN);
    expect(allowed).toEqual(['utilisateur.gerer']);
  });
  it('seul l’associé affecte, annule un paiement, lit l’audit et importe', () => {
    for (const action of ['dossier.affecter', 'finance.annuler', 'audit.lire', 'import.executer'] as const) expect(Object.keys(MATRICE[action])).toEqual(['ASSOCIE']);
  });
  it('le client ne voit que des éléments publiés', () => {
    for (const action of ACTIONS) if (MATRICE[action].CLIENT) expect(MATRICE[action].CLIENT).toBe('publie');
  });
  it('MFA obligatoire pour les comptes privilégiés', () => {
    expect(ROLES_PRIVILEGIES).toEqual(['ASSOCIE', 'ADMIN']);
  });
});
