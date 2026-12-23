const normal = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const noise = new Set(['شركه', 'السيد', 'السيده', 'ste', 'societe', 'sarl', 'sa', 'm', 'mr', 'mme', 'الاستاذ', 'الاستاذه']);
const words = value => normal(value).split(' ').filter(word => word.length > 1 && !noise.has(word));
export function sameParty(a, b) {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
  if (!short.length) return false;
  if (short.length === 1 && long.length > 1 && short[0].length < 4) return false;
  return short.every(word => long.includes(word));
}
const split = value => String(value ?? '').split(/[\n;،,]+/).filter(part => part.trim());

/** Un client déjà adversaire dans un dossier, ou un adversaire déjà client du cabinet. */
export function findConflicts(data, { client, adverse, dossierId }) {
  const found = [];
  for (const dossier of data.dossiers) {
    if (dossier.id === dossierId) continue;
    if (client && split(dossier.adverse).some(name => sameParty(name, client))) found.push({ kind: 'adverse', name: client, dossier });
  }
  for (const name of split(adverse)) for (const row of data.clients)
    if (sameParty(name, row.nom)) found.push({ kind: 'client', name: row.nom });
  return found;
}
