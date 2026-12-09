import { createHash } from 'node:crypto';
import { z } from 'zod';
import { toCentimes } from '../common/money';

/**
 * Reprise des données du prototype (SOC-04) — analyse à blanc, sans écriture.
 * Format produit par le bouton « تصدير البيانات للترحيل » du front (src/migration.js).
 */
const ligne = z.record(z.string(), z.unknown());
export const exportSchema = z.object({
  format: z.literal('avocium-export-local'),
  version: z.literal(1),
  sourceId: z.string().min(8).max(100),
  poste: z.string().max(200).optional(),
  exporteLe: z.string().max(40),
  donnees: z.object({
    clients: z.array(ligne).max(50000).default([]),
    dossiers: z.array(ligne).max(50000).default([]),
    audiences: z.array(ligne).max(200000).default([]),
    documents: z.array(ligne).max(100000).default([]),
    factures: z.array(ligne).max(100000).default([]),
    expenses: z.array(ligne).max(100000).default([]),
    tasks: z.array(ligne).max(100000).default([]),
  }).passthrough(),
  pieces: z.array(z.object({ id: z.string().max(200), nom: z.string().max(300), taille: z.number().int().nonnegative(), sha256: z.string().regex(/^[0-9a-f]{64}$/), contenuBase64: z.string() })).max(10000).default([]),
});
export type ExportLocal = z.infer<typeof exportSchema>;

export type DecisionClient = 'nouveau' | string; // « nouveau » ou id d'une Partie existante
export interface PartieExistante { id: string; nom: string; identifiant: string | null; sourceKey: string | null }

export interface Anomalie { type: string; entite: string; id: string; message: string; bloquante: boolean }

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim());
export const normaliser = (text: string) => text.normalize('NFKC').toLocaleLowerCase('fr').replace(/[ً-ْـ]/g, '').replace(/[\s\-_.]+/g, ' ').trim();
export const cle = (sourceId: string, entite: string, id: string) => `${sourceId}:${entite}:${id}`;

export function empreinteExport(data: ExportLocal) {
  return createHash('sha256').update(JSON.stringify({ sourceId: data.sourceId, donnees: data.donnees, pieces: data.pieces.map(item => [item.id, item.sha256]) })).digest('hex');
}

const IGNORES = ['courts', 'memos', 'templates', 'judgments', 'notes', 'motions', 'steps', 'activities', 'legalRefs'];

export function analyser(data: ExportLocal, existantes: PartieExistante[], decisions: Record<string, DecisionClient> = {}) {
  const anomalies: Anomalie[] = [];
  const add = (type: string, entite: string, id: string, message: string, bloquante = false) => anomalies.push({ type, entite, id, message, bloquante });
  const { clients, dossiers, audiences, documents, factures, expenses, tasks } = data.donnees;

  // Doublons d'identifiants dans la source.
  for (const [entite, rows] of Object.entries({ clients, dossiers, audiences, documents, factures, expenses, tasks })) {
    const seen = new Set<string>();
    for (const row of rows) {
      const id = str(row.id);
      if (!id) add('identifiant_manquant', entite, '?', 'Ligne sans identifiant, ignorée.');
      else if (seen.has(id)) add('doublon_identifiant', entite, id, 'Identifiant présent deux fois dans la source.', true);
      seen.add(id);
    }
  }

  // Rapprochement des clients : identifiant fiable d'abord, similitude de nom à revoir ensuite.
  const clientsRapproches = clients.filter(row => str(row.id)).map(row => {
    const id = str(row.id);
    const nom = str(row.nom);
    const cin = str(row.cin);
    const dejaImporte = existantes.find(item => item.sourceKey === cle(data.sourceId, 'client', id));
    const parIdentifiant = cin ? existantes.find(item => item.identifiant && normaliser(item.identifiant) === normaliser(cin)) : undefined;
    const homonymes = existantes.filter(item => normaliser(item.nom) === normaliser(nom));
    const decision = decisions[id];
    let statut: 'deja_importe' | 'identifiant' | 'a_revoir' | 'nouveau' | 'decide';
    let partieId: string | null = null;
    if (dejaImporte) { statut = 'deja_importe'; partieId = dejaImporte.id; }
    else if (decision) {
      statut = 'decide';
      partieId = decision === 'nouveau' ? null : decision;
      if (decision !== 'nouveau' && !existantes.some(item => item.id === decision)) add('decision_invalide', 'clients', id, 'La partie choisie n’existe pas dans ce cabinet.', true);
    } else if (parIdentifiant) { statut = 'identifiant'; partieId = parIdentifiant.id; }
    else if (homonymes.length) {
      statut = 'a_revoir';
      add('client_a_revoir', 'clients', id, `Nom proche de ${homonymes.length} partie(s) existante(s) : décision requise.`, true);
    } else statut = 'nouveau';
    return { id, nom, statut, partieId, candidats: homonymes.map(item => ({ id: item.id, nom: item.nom })) };
  });
  const nomsClients = new Map<string, string[]>();
  for (const client of clientsRapproches) nomsClients.set(normaliser(client.nom), [...(nomsClients.get(normaliser(client.nom)) ?? []), client.id]);
  for (const [nom, ids] of nomsClients) if (ids.length > 1) add('clients_homonymes_source', 'clients', ids.join(','), `Plusieurs clients source portent le nom « ${nom} » : les dossiers rattachés par nom sont ambigus.`, true);
  const clientParNom = (nom: string) => {
    const ids = nomsClients.get(normaliser(nom)) ?? [];
    return ids.length === 1 ? ids[0] : undefined;
  };

  const dossierIds = new Set(dossiers.map(row => str(row.id)));
  for (const row of dossiers) if (!clientParNom(str(row.client))) add('client_introuvable', 'dossiers', str(row.id), `Client « ${str(row.client)} » introuvable ou ambigu.`, true);
  for (const [entite, rows] of Object.entries({ audiences, documents, factures, expenses })) {
    for (const row of rows) if (!dossierIds.has(str(row.dossier))) add('dossier_introuvable', entite, str(row.id), 'Ligne rattachée à un dossier absent : non importée.');
  }
  for (const row of tasks) if (str(row.dossier) && !dossierIds.has(str(row.dossier))) add('dossier_introuvable', 'tasks', str(row.id), 'Tâche rattachée à un dossier absent : non importée.');
  for (const row of factures) if (!clientParNom(str(row.client))) add('client_introuvable', 'factures', str(row.id), `Client « ${str(row.client)} » introuvable ou ambigu.`, true);

  // Pièces : présence, taille et empreinte (le contenu est vérifié à nouveau à l'import).
  const pieces = new Map(data.pieces.map(item => [item.id, item]));
  let piecesValides = 0;
  for (const row of documents) {
    const id = str(row.id);
    if (!str(row.fileName)) continue;
    const piece = pieces.get(id);
    if (!piece) { add('piece_manquante', 'documents', id, `Pièce « ${str(row.fileName)} » absente de l’export (IndexedDB du poste source).`); continue; }
    const content = Buffer.from(piece.contenuBase64, 'base64');
    if (content.length !== piece.taille || createHash('sha256').update(content).digest('hex') !== piece.sha256) add('empreinte_invalide', 'documents', id, 'Taille ou empreinte de la pièce incohérente.', true);
    else piecesValides++;
  }

  // Montants : contrôle de lisibilité et totaux de rapprochement.
  let totalFactures = 0n;
  let totalRegle = 0n;
  let totalFrais = 0n;
  let historique = 0;
  for (const row of factures) {
    try {
      const montant = toCentimes(row.montant as number);
      const paye = toCentimes((row.paye as number) ?? 0);
      if (montant <= 0n) add('montant_invalide', 'factures', str(row.id), 'Montant nul ou négatif.', true);
      if (paye > montant) add('regle_superieur', 'factures', str(row.id), 'Montant réglé supérieur au montant facturé.', true);
      totalFactures += montant;
      totalRegle += paye;
      if (paye > 0n) historique++;
    } catch { add('montant_invalide', 'factures', str(row.id), 'Montant illisible.', true); }
  }
  for (const row of expenses) {
    try { totalFrais += toCentimes(row.montant as number); } catch { add('montant_invalide', 'expenses', str(row.id), 'Montant illisible.', true); }
  }
  if (historique) add('historique_a_rapprocher', 'factures', '*', `${historique} règlement(s) sans date : importés comme « historique à rapprocher », exclus de la ventilation mensuelle.`);
  for (const key of IGNORES) {
    const rows = (data.donnees as Record<string, unknown>)[key];
    if (Array.isArray(rows) && rows.length) add('non_repris', key, '*', `${rows.length} ligne(s) « ${key} » non reprises dans ce lot.`);
  }

  return {
    sourceId: data.sourceId,
    poste: data.poste ?? null,
    empreinte: empreinteExport(data),
    compteurs: { clients: clients.length, dossiers: dossiers.length, audiences: audiences.length, documents: documents.length, factures: factures.length, frais: expenses.length, taches: tasks.length, pieces: data.pieces.length, piecesValides },
    totaux: { facturesCentimes: totalFactures, regleCentimes: totalRegle, fraisCentimes: totalFrais },
    clients: clientsRapproches,
    anomalies,
    bloquant: anomalies.some(item => item.bloquante),
  };
}
export type Rapport = ReturnType<typeof analyser>;
