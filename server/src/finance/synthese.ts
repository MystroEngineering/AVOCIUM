/**
 * Synthèse financière (MET-05, utilisée dès P0 pour la recette) — règles :
 *  - facturé : factures émises (ni brouillon ni annulées), ventilées au mois de la date d'émission ;
 *  - encaissé : règlements valides, ventilés au mois de la date effective du paiement ;
 *  - reste dû à la date de fin : total émis − affectations des règlements valides ou historiques ;
 *  - avances : part des règlements valides non encore affectée à une facture ;
 *  - historique à rapprocher : anciens soldes payés sans date, exclus de toute ventilation mensuelle.
 */
export interface FactureSynthese { id: string; statut: string; dateEmission: string; totalCentimes: bigint }
export interface PaiementSynthese {
  id: string;
  statut: 'VALIDE' | 'ANNULE' | 'HISTORIQUE_A_RAPPROCHER';
  dateEffective: string | null;
  montantCentimes: bigint;
  affectations: { factureId: string; montantCentimes: bigint }[];
}

const EMISES = new Set(['EMISE', 'PARTIELLE', 'PAYEE']);
const mois = (date: string) => date.slice(0, 7);

export function syntheseFinanciere(factures: FactureSynthese[], paiements: PaiementSynthese[], periode: { du: string; au: string }) {
  const parMois = new Map<string, { factureCentimes: bigint; encaisseCentimes: bigint }>();
  const bucket = (key: string) => {
    if (!parMois.has(key)) parMois.set(key, { factureCentimes: 0n, encaisseCentimes: 0n });
    return parMois.get(key)!;
  };
  const inPeriod = (date: string) => date >= periode.du && date <= periode.au;

  let facture = 0n;
  let encaisse = 0n;
  for (const row of factures) {
    if (!EMISES.has(row.statut) || !inPeriod(row.dateEmission)) continue;
    bucket(mois(row.dateEmission)).factureCentimes += row.totalCentimes;
    facture += row.totalCentimes;
  }
  for (const row of paiements) {
    if (row.statut !== 'VALIDE' || !row.dateEffective || !inPeriod(row.dateEffective)) continue;
    bucket(mois(row.dateEffective)).encaisseCentimes += row.montantCentimes;
    encaisse += row.montantCentimes;
  }

  const emisesALaDate = factures.filter(row => EMISES.has(row.statut) && row.dateEmission <= periode.au);
  const ids = new Set(emisesALaDate.map(row => row.id));
  let affecte = 0n;
  let avances = 0n;
  let historique = 0n;
  for (const row of paiements) {
    if (row.statut === 'ANNULE') continue;
    const counted = row.statut === 'HISTORIQUE_A_RAPPROCHER' || (row.dateEffective !== null && row.dateEffective <= periode.au);
    if (!counted) continue;
    const allocated = row.affectations.reduce((total, item) => total + item.montantCentimes, 0n);
    affecte += row.affectations.filter(item => ids.has(item.factureId)).reduce((total, item) => total + item.montantCentimes, 0n);
    if (row.statut === 'HISTORIQUE_A_RAPPROCHER') historique += row.montantCentimes;
    else avances += row.montantCentimes - allocated;
  }
  const totalEmis = emisesALaDate.reduce((total, row) => total + row.totalCentimes, 0n);

  return {
    periode,
    mois: [...parMois.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ mois: key, ...value })),
    totaux: { factureCentimes: facture, encaisseCentimes: encaisse, resteDuCentimes: totalEmis - affecte, avancesCentimes: avances, historiqueARapprocherCentimes: historique },
  };
}

/** Statut d'une facture déduit de ses affectations (règlements non annulés). */
export function statutFacture(statut: string, totalCentimes: bigint, payeCentimes: bigint) {
  if (statut === 'BROUILLON' || statut === 'ANNULEE') return statut;
  if (payeCentimes <= 0n) return 'EMISE';
  return payeCentimes >= totalCentimes ? 'PAYEE' : 'PARTIELLE';
}
