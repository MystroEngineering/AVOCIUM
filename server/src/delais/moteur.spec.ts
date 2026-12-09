import reference from './jeux-reference.fictifs.json';
import { ajouterMois, calculer, choisirRegle, declencheursPrevus, Declencheur, RegleCalcul, voiesDeRecours } from './moteur';

/** Jeux de référence fictifs : toute modification du moteur doit continuer à donner ces résultats. */
const regles: RegleCalcul[] = reference.jeux.flatMap(jeu =>
  jeu.regles.map(regle => ({
    ...regle,
    declencheur: regle.declencheur as Declencheur,
    unite: regle.unite as RegleCalcul['unite'],
    comptage: regle.comptage as RegleCalcul['comptage'],
    jeu: { code: jeu.code, version: jeu.version, fictif: jeu.fictif },
    joursNonOuvres: Object.fromEntries(jeu.joursNonOuvres.map(item => [item.date, item.libelle])),
  })),
);

describe('moteur de délais (jeux de référence fictifs)', () => {
  it('le référentiel de test est explicitement fictif', () => {
    expect(reference.avertissement).toMatch(/FICTIVES/);
    expect(reference.jeux.every(jeu => jeu.fictif)).toBe(true);
  });

  for (const cas of reference.cas) {
    it(cas.nom, () => {
      const regle = choisirRegle(regles, { typeRecours: cas.typeRecours, declencheur: cas.declencheur as Declencheur, niveau: cas.niveau, dateFait: cas.dateFait });
      expect(regle?.code ?? null).toBe(cas.regle);
      if (!regle) return;
      const calcul = calculer(regle, cas.dateFait);
      expect(calcul.echeance).toBe(cas.echeance);
      if ('etapes' in cas && cas.etapes) expect(calcul.etapes.map(etape => etape.code)).toEqual(cas.etapes);
      // Calcul explicable : chaque étape porte une date et un texte ; la règle et sa source sont citées.
      expect(calcul.etapes.every(etape => etape.date && etape.texte)).toBe(true);
      expect(calcul.regle.source).toBeTruthy();
      expect(calcul.jeu.fictif).toBe(true);
    });
  }

  it('le premier jour peut être compté (paramètre de la règle)', () => {
    const base = regles.find(regle => regle.code === 'F-APPEL')!;
    expect(calculer({ ...base, premierJourExclu: false, reportSiNonOuvre: false }, '2026-11-10').echeance).toBe('2026-12-09');
    expect(calculer({ ...base, unite: 'MOIS', duree: 1, premierJourExclu: false, reportSiNonOuvre: false }, '2026-11-10').echeance).toBe('2026-12-09');
  });

  it('sans report, une échéance non ouvrée est conservée', () => {
    const base = regles.find(regle => regle.code === 'F-APPEL')!;
    expect(calculer({ ...base, reportSiNonOuvre: false }, '2026-11-25').echeance).toBe('2026-12-25');
  });

  it('ajout de mois : quantième conservé ou dernier jour du mois', () => {
    expect(ajouterMois('2026-03-31', 1)).toEqual({ date: '2026-04-30', finDeMois: true });
    expect(ajouterMois('2026-01-15', 1)).toEqual({ date: '2026-02-15', finDeMois: false });
    expect(ajouterMois('2026-11-30', 3)).toEqual({ date: '2027-02-28', finDeMois: true });
    expect(ajouterMois('2026-12-31', 2)).toEqual({ date: '2027-02-28', finDeMois: true });
  });

  it('refuse une date invalide plutôt que de deviner', () => {
    const base = regles.find(regle => regle.code === 'F-APPEL')!;
    expect(() => calculer(base, '2026-02-30')).toThrow(/Date invalide/);
    expect(() => calculer(base, '30/01/2026')).toThrow(/Date invalide/);
  });

  it('calendrier sans jour ouvré : erreur explicite', () => {
    const base = regles.find(regle => regle.code === 'F-OPPOSITION')!;
    expect(() => calculer({ ...base, joursSemaineExclus: [0, 1, 2, 3, 4, 5, 6] }, '2026-11-10')).toThrow(/jour ouvré/);
  });

  it('voies de recours et déclencheurs prévus par le référentiel', () => {
    expect(voiesDeRecours(regles, { niveau: 'PREMIERE_INSTANCE' })).toEqual(['APPEL', 'OPPOSITION', 'RETRACTATION']);
    expect(declencheursPrevus(regles, { typeRecours: 'APPEL', niveau: 'PREMIERE_INSTANCE' })).toEqual(['NOTIFICATION']);
  });
});
