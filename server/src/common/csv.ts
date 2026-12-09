/** Export CSV compatible Excel ; neutralise les cellules interprétables comme formules (SEC-04). */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text.trim())) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows: unknown[][]): string {
  return '﻿' + rows.map(row => row.map(csvCell).join(';')).join('\r\n');
}
