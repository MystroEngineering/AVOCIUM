import { divRound, formatCentimes, ligneMontants, toCentimes } from './money';

describe('montants en centimes (SOC-02)', () => {
  it('convertit sans flottant et arrondit au centime, demi vers le haut', () => {
    expect(toCentimes(8500)).toBe(850000n);
    expect(toCentimes(8500.5)).toBe(850050n);
    expect(toCentimes('1234,56')).toBe(123456n);
    expect(toCentimes(0.1 + 0.2)).toBe(30n);
    expect(toCentimes('10.005')).toBe(1001n);
    expect(toCentimes('10.004')).toBe(1000n);
    expect(() => toCentimes('abc')).toThrow();
  });

  it('ligne : quantité en millièmes, TVA en points de base', () => {
    expect(ligneMontants(1500, 10000n, 2000)).toEqual({ ht: 15000n, tva: 3000n });
    expect(ligneMontants(1000, 333n, 2000)).toEqual({ ht: 333n, tva: 67n });
    expect(divRound(5n, 2n)).toBe(3n);
  });

  it('affiche les centimes', () => {
    expect(formatCentimes(150000n)).toBe('1500.00');
    expect(formatCentimes(-5n)).toBe('-0.05');
  });
});
