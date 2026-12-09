import { statutFacture, syntheseFinanciere } from './synthese';

const facture = (id: string, dateEmission: string, total: number, statut = 'EMISE') => ({ id, statut, dateEmission, totalCentimes: BigInt(total) });
const paiement = (id: string, date: string | null, montant: number, affectations: [string, number][], statut: 'VALIDE' | 'ANNULE' | 'HISTORIQUE_A_RAPPROCHER' = 'VALIDE') => ({
  id, statut, dateEffective: date, montantCentimes: BigInt(montant), affectations: affectations.map(([factureId, m]) => ({ factureId, montantCentimes: BigInt(m) })),
});

describe('MET-05 — cas de recette du cahier', () => {
  // Facture de 3 000 MAD en novembre, paiements de 1 000 MAD en décembre et 500 MAD en janvier.
  const factures = [facture('F1', '2026-11-10', 300000)];
  const paiements = [paiement('P1', '2026-12-05', 100000, [['F1', 100000]]), paiement('P2', '2027-01-08', 50000, [['F1', 50000]])];

  it('facturé en novembre 3 000, encaissé en décembre 1 000 et en janvier 500, solde 1 500', () => {
    const result = syntheseFinanciere(factures, paiements, { du: '2026-11-01', au: '2027-01-31' });
    expect(result.mois).toEqual([
      { mois: '2026-11', factureCentimes: 300000n, encaisseCentimes: 0n },
      { mois: '2026-12', factureCentimes: 0n, encaisseCentimes: 100000n },
      { mois: '2027-01', factureCentimes: 0n, encaisseCentimes: 50000n },
    ]);
    expect(result.totaux).toMatchObject({ factureCentimes: 300000n, encaisseCentimes: 150000n, resteDuCentimes: 150000n });
  });

  it('le reste dû est calculé à la date de fin de période', () => {
    expect(syntheseFinanciere(factures, paiements, { du: '2026-11-01', au: '2026-12-31' }).totaux.resteDuCentimes).toBe(200000n);
  });

  it('paiement annulé : ni encaissé ni déduit', () => {
    const result = syntheseFinanciere(factures, [...paiements, paiement('P3', '2026-12-20', 150000, [['F1', 150000]], 'ANNULE')], { du: '2026-11-01', au: '2027-01-31' });
    expect(result.totaux).toMatchObject({ encaisseCentimes: 150000n, resteDuCentimes: 150000n });
  });

  it('brouillon et facture annulée exclus du facturé', () => {
    const result = syntheseFinanciere([...factures, facture('F2', '2026-11-12', 99900, 'BROUILLON'), facture('F3', '2026-11-13', 50000, 'ANNULEE')], [], { du: '2026-11-01', au: '2026-11-30' });
    expect(result.totaux.factureCentimes).toBe(300000n);
  });

  it('historique à rapprocher : déduit du reste dû mais jamais ventilé par mois', () => {
    const result = syntheseFinanciere(factures, [paiement('H1', null, 120000, [['F1', 120000]], 'HISTORIQUE_A_RAPPROCHER')], { du: '2026-11-01', au: '2026-12-31' });
    expect(result.totaux).toMatchObject({ encaisseCentimes: 0n, resteDuCentimes: 180000n, historiqueARapprocherCentimes: 120000n });
    expect(result.mois.every(m => m.encaisseCentimes === 0n)).toBe(true);
  });

  it('avance : part non affectée d’un règlement', () => {
    const result = syntheseFinanciere(factures, [paiement('P4', '2026-12-01', 400000, [['F1', 300000]])], { du: '2026-11-01', au: '2026-12-31' });
    expect(result.totaux).toMatchObject({ avancesCentimes: 100000n, resteDuCentimes: 0n });
  });

  it('arrondis : sommes exactes en centimes', () => {
    const many = Array.from({ length: 3 }, (_, i) => paiement(`P${i}`, '2026-12-01', 3333, [['F1', 3333]]));
    expect(syntheseFinanciere([facture('F1', '2026-11-01', 9999)], many, { du: '2026-11-01', au: '2026-12-31' }).totaux.resteDuCentimes).toBe(0n);
  });
});

describe('statut d’une facture', () => {
  it('se déduit des règlements', () => {
    expect(statutFacture('EMISE', 1000n, 0n)).toBe('EMISE');
    expect(statutFacture('EMISE', 1000n, 400n)).toBe('PARTIELLE');
    expect(statutFacture('PARTIELLE', 1000n, 1000n)).toBe('PAYEE');
    expect(statutFacture('PAYEE', 1000n, 0n)).toBe('EMISE');
    expect(statutFacture('ANNULEE', 1000n, 1000n)).toBe('ANNULEE');
  });
});
