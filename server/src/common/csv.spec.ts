import { csvCell, toCsv } from './csv';

describe('CSV sûr (SEC-04)', () => {
  it('neutralise les formules, conserve les nombres négatifs', () => {
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvCell('+212600')).toBe(`"'+212600"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell('-12.5')).toBe('"-12.5"');
    expect(csvCell('Texte "cité"')).toBe('"Texte ""cité"""');
  });
  it('produit un fichier compatible Excel (BOM, point-virgule)', () => {
    expect(toCsv([['a', 1], ['b', null]])).toBe('﻿"a";"1"\r\n"b";""');
  });
});
