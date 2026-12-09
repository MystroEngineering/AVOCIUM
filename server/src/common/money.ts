/**
 * Montants en centimes entiers (BigInt) — jamais de flottants pour l'argent (SOC-02).
 * Conversions depuis les saisies du prototype (nombres décimaux) avec arrondi au centime, demi vers le haut.
 */
export function toCentimes(value: number | string): bigint {
  const text = typeof value === 'number' ? value.toFixed(6) : String(value).trim().replace(',', '.');
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error(`Montant invalide : ${value}`);
  const [, sign, units, decimals = ''] = match;
  const padded = (decimals + '000').slice(0, 3);
  let cents = BigInt(units) * 100n + BigInt(padded.slice(0, 2));
  if (Number(padded[2]) >= 5) cents += 1n;
  return sign ? -cents : cents;
}

export const formatCentimes = (value: bigint) => {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
};

/** Ligne de facture : quantité en millièmes, taux de TVA en points de base (20 % = 2000). */
export function ligneMontants(quantiteMilli: number, prixUnitaireCentimes: bigint, tauxTvaPb: number) {
  const ht = divRound(BigInt(quantiteMilli) * prixUnitaireCentimes, 1000n);
  const tva = divRound(ht * BigInt(tauxTvaPb), 10000n);
  return { ht, tva };
}

/** Division entière arrondie au plus proche (demi vers le haut) pour des valeurs positives. */
export function divRound(numerator: bigint, denominator: bigint) {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
