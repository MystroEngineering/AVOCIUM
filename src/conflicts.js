// Conflits d'intérêts : un client déjà adversaire dans un autre dossier, ou un adversaire déjà client du cabinet.
// Comparaison tolérante : accents, hamza, tâ marbûta, mots creux (شركة، السيد، SARL…) et ordre des mots ignorés.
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
/** Adversaires d'un dossier : `adversaire` (modèle de cette application) ou `adverse` (données importées). */
const adversaries = dossier => split(dossier.adversaire ?? dossier.adverse);

/** Renvoie [{ kind: 'adverse', name, dossier }] (client déjà adversaire) et [{ kind: 'client', name }] (adversaire déjà client). */
export function findConflicts(data, { client, adverse, dossierId }) {
  const found = [];
  if (client) for (const dossier of data.dossiers) {
    if (dossier.id === dossierId) continue;
    if (adversaries(dossier).some(name => sameParty(name, client))) found.push({ kind: 'adverse', name: client, dossier });
  }
  for (const name of split(adverse)) for (const row of data.clients)
    if (sameParty(name, row.nom)) found.push({ kind: 'client', name: row.nom });
  return found;
}
