// Mode serveur : correspondance entre le modèle de l'écran et l'API, chargement, et synchronisation des modifications.
// Les écrans gardent leur modèle (data.dossiers, data.clients…) ; ce module traduit chaque changement en appels API.
// Ce qui n'a pas encore d'équivalent côté serveur est refusé avec un message clair (rien n'est perdu en silence).
import { api, ApiError, pages } from './api.js';
import { readAttachment, archiveFile } from './office.js';

export class Unsupported extends Error {}

/** Collections portées par le serveur ; les autres restent enregistrées dans ce navigateur. */
export const SERVER_COLLECTIONS = ['dossiers', 'clients', 'audiences', 'documents'];

const statutVersServeur = { 'En cours': 'EN_COURS', 'Audience prévue': 'EN_COURS', 'En attente': 'SUSPENDU', 'Clôturé': 'CLOS', 'Archivé': 'ARCHIVE' };
const groupeVersServeur = { active: 'EN_COURS', pending: 'SUSPENDU', closed: 'CLOS', archived: 'ARCHIVE' };
const statutDepuisServeur = { OUVERT: 'En cours', EN_COURS: 'En cours', SUSPENDU: 'En attente', CLOS: 'Clôturé', ARCHIVE: 'Archivé' };
const niveaux = { premiere_instance: 'PREMIERE_INSTANCE', appel: 'APPEL', cassation: 'CASSATION' };
const niveauDepuis = Object.fromEntries(Object.entries(niveaux).map(([key, value]) => [value, key]));
const qualites = { demandeur: 'DEMANDEUR', defendeur: 'DEFENDEUR', autre: 'AUTRE' };
const qualiteDepuis = Object.fromEntries(Object.entries(qualites).map(([key, value]) => [value, key]));
const audienceStatut = { PROGRAMMEE: 'Programmée', A_DATER: 'Programmée', RENVOYEE: 'Reportée', TENUE: 'Tenue', ANNULEE: 'Annulée' };

/** Champs de la fiche conservés dans les compléments du dossier (liste blanche de l'API). */
const complements = {
  fileStatus: 'situation', responsable: 'responsable', honoraires: 'honoraires', appealCourt: 'courAppel', theirRef: 'referenceAdverse',
  archiveRef: 'referenceArchive', adversaireRole: 'qualiteAdverse', executionNo: 'numeroExecution', executionDate: 'dateExecution',
  closedAt: 'dateCloture', result: 'resultat', closeReason: 'motifCloture',
};
const champsDossier = ['objet', 'description', 'type', 'statut', 'level', 'stage', 'ouverture'];
const champsProcedure = { tribunal: 'juridiction', reference: 'referenceJudiciaire', chamber: 'chambre', judge: 'juge' };
/** Champs calculés ou propres à l'écran, jamais envoyés. */
const ignores = new Set(['id', 'code', 'prochaine', 'client', 'adversaire', 'clientRole', 'parent', '_v', '_proc', '_links', '_full', 'dateCreation']);

const empty = value => value === undefined || value === null || value === '';
const same = (a, b) => (empty(a) && empty(b)) || String(a ?? '') === String(b ?? '');
const names = text => String(text || '').split(/[،,]/).map(name => name.trim()).filter(Boolean);

export function statutServeur(statut, settings) {
  const group = settings?.caseStatuses?.find(item => item.id === statut)?.group;
  return statutVersServeur[statut] || groupeVersServeur[group] || 'EN_COURS';
}

/** Dossier de l'API (liste ou fiche) → modèle de l'écran. */
export function dossierDepuis(row, previous = {}) {
  const extra = Object.fromEntries(Object.entries(complements).map(([front, back]) => [front, row.complements?.[back] ?? '']));
  const procedure = row.procedures?.[0];
  const client = row.parties?.find(item => item.role === 'CLIENT');
  return {
    ...previous,
    id: row.id, code: row.reference, objet: row.objet, description: row.description || '', type: row.type || '',
    statut: statutDepuisServeur[row.statut] || 'En cours', level: niveauDepuis[row.niveau] || 'premiere_instance', stage: row.etape || '',
    ouverture: row.ouvertLe, ...extra, _v: row.version,
    ...(row.parties ? {
      client: client?.nom || '', clientRole: qualiteDepuis[client?.qualite] || '',
      adversaire: row.parties.filter(item => item.role === 'ADVERSAIRE').map(item => item.nom).join('، '),
      _links: row.parties.map(item => ({ id: item.id, partieId: item.partieId, nom: item.nom, role: item.role, qualite: item.qualite })),
    } : { client: row.clients?.[0] || previous.client || '', adversaire: (row.adversaires || []).join('، ') }),
    ...(row.procedures ? {
      tribunal: procedure?.juridiction || '', reference: procedure?.referenceJudiciaire || '', chamber: procedure?.chambre || '', judge: procedure?.juge || '',
      _proc: procedure ? { id: procedure.id, version: procedure.version } : null, _full: true,
    } : { tribunal: row.juridiction || '', reference: row.referenceJudiciaire || '' }),
    ...(row.prochaineAudience !== undefined ? { prochaine: row.prochaineAudience?.date || '' } : {}),
  };
}

export const clientDepuis = row => ({
  id: row.id, nom: row.nom, type: row.type === 'MORALE' ? 'Personne morale' : 'Personne physique', cin: row.identifiant || '',
  telephone: row.telephone || '', email: row.email || '', ville: row.adresse || '', dateCreation: String(row.createdAt || '').slice(0, 10), _v: row.version,
});

export const audienceDepuis = row => ({
  id: row.id, dossier: row.dossierId, date: row.date || '', heure: row.heure || '', tribunal: row.tribunal || '', salle: row.salle || '',
  objet: row.objet || '', statut: audienceStatut[row.statut] || 'Programmée', resultat: row.resultat || '', _v: row.version, _statut: row.statut,
});

export const documentDepuis = row => {
  const version = row.derniereVersion || row.versions?.[0];
  return {
    id: row.id, dossier: row.dossierId, nom: row.titre, categorie: row.categorie, prive: row.confidentiel, date: String(version?.deposeLe || '').slice(0, 10),
    fileName: version?.nom || '', _versionId: version?.id, _statut: version?.statut,
  };
};

const partieDepuisClient = client => ({
  type: client.type === 'Personne morale' ? 'MORALE' : 'PHYSIQUE', nom: client.nom.trim(),
  ...(client.cin ? { identifiant: client.cin.trim() } : {}), ...(client.telephone ? { telephone: client.telephone.trim() } : {}),
  ...(client.email ? { email: client.email.trim() } : {}), ...(client.ville ? { adresse: client.ville.trim() } : {}),
});

/** Chargement initial : dossiers, mandants, audiences (−1 an / +2 ans) et pièces, avec plafond (§7). */
export async function chargerTout(today) {
  const year = Number(today.slice(0, 4));
  const [dossiers, clients, audiences, documents] = await Promise.all([
    pages('/dossiers?tri=updatedAt&sens=desc'),
    pages('/parties?role=CLIENT&tri=nom&sens=asc', 2000),
    api.get(`/audiences?du=${year - 1}${today.slice(4)}&au=${year + 2}${today.slice(4)}`),
    pages('/documents?tri=createdAt&sens=desc', 2000),
  ]);
  return {
    dossiers: dossiers.rows.map(row => dossierDepuis(row)), clients: clients.rows.map(clientDepuis),
    audiences: audiences.map(audienceDepuis), documents: documents.rows.map(documentDepuis),
    limites: { dossiers: dossiers.total > dossiers.rows.length ? dossiers.total : 0 },
  };
}

/** Recharge un dossier complet (fiche, audiences, pièces) et le fusionne dans les données de l'écran. */
export async function rechargerDossier(id) {
  const [detail, audiences, documents] = await Promise.all([api.get(`/dossiers/${id}`), api.get(`/dossiers/${id}/audiences`), pages(`/documents?dossierId=${id}`, 500)]);
  return { dossier: detail, audiences: audiences.map(audienceDepuis), documents: documents.rows.map(documentDepuis) };
}

export function fusionner(data, id, loaded) {
  const previous = data.dossiers.find(row => row.id === id);
  const dossier = dossierDepuis(loaded.dossier, previous);
  const next = loaded.audiences.filter(row => row.date && row.date >= new Date().toISOString().slice(0, 10) && row._statut === 'PROGRAMMEE').sort((a, b) => a.date.localeCompare(b.date))[0];
  dossier.prochaine = next?.date || '';
  return {
    ...data,
    dossiers: previous ? data.dossiers.map(row => row.id === id ? dossier : row) : [dossier, ...data.dossiers],
    audiences: [...loaded.audiences, ...data.audiences.filter(row => row.dossier !== id)],
    documents: [...loaded.documents, ...data.documents.filter(row => row.dossier !== id)],
  };
}

async function dossierComplet(row) {
  if (row._full) return row;
  return dossierDepuis(await api.get(`/dossiers/${row.id}`), row);
}

function partieId(data, nom) {
  const found = data.clients.find(client => client.nom === nom);
  if (!found) throw new Unsupported(`الموكل «${nom}» غير موجود في سجل الموكلين على الخادم.`);
  return found.id;
}

/** Corps de création d'un dossier (procédure principale, parties, compléments) depuis la fiche de l'écran. */
export function corpsCreation(record, data, settings, nouveauClient) {
  const qualite = qualites[record.clientRole];
  const adverse = qualites[record.adversaireRole] || (qualite === 'DEMANDEUR' ? 'DEFENDEUR' : qualite === 'DEFENDEUR' ? 'DEMANDEUR' : undefined);
  const procedure = Object.fromEntries(Object.entries({ juridiction: record.tribunal, referenceJudiciaire: record.reference, chambre: record.chamber, juge: record.judge }).filter(([, value]) => !empty(value)).map(([key, value]) => [key, String(value).trim()]));
  const extra = Object.fromEntries(Object.entries(complements).filter(([front]) => !empty(record[front])).map(([front, back]) => [back, front === 'honoraires' ? Number(record[front]) : String(record[front])]));
  return {
    objet: record.objet.trim(), ouvertLe: record.ouverture, niveau: niveaux[record.level] || 'PREMIERE_INSTANCE', statut: statutServeur(record.statut, settings),
    ...(record.description ? { description: record.description } : {}), ...(record.type ? { type: record.type } : {}), ...(record.stage ? { etape: record.stage } : {}),
    parties: [
      nouveauClient ? { nouvelle: partieDepuisClient(nouveauClient), role: 'CLIENT', ...(qualite ? { qualite } : {}) } : { partieId: partieId(data, record.client), role: 'CLIENT', ...(qualite ? { qualite } : {}) },
      ...names(record.adversaire).map(nom => ({ nouvelle: { type: 'PHYSIQUE', nom }, role: 'ADVERSAIRE', ...(adverse ? { qualite: adverse } : {}) })),
    ],
    ...(Object.keys(procedure).length ? { procedure } : {}),
    ...(Object.keys(extra).length ? { complements: extra } : {}),
  };
}

/** Modifications d'un dossier existant : champs, compléments, procédure, parties, prochaine audience. */
async function synchroniserDossier(before, after, data, settings) {
  const known = new Set([...champsDossier, ...Object.keys(complements), ...Object.keys(champsProcedure), ...ignores]);
  const unknown = Object.keys({ ...before, ...after }).filter(key => !known.has(key) && !same(before[key], after[key]));
  if (unknown.length) throw new Unsupported('بعض هذه التعديلات غير متاحة بعد في وضع الخادم.');
  if (!same(before.parent, after.parent)) throw new Unsupported('ربط الملفات الفرعية غير متاح بعد في وضع الخادم.');

  const full = await dossierComplet(before);
  const body = {};
  if (!same(before.objet, after.objet)) body.objet = after.objet.trim();
  if (!same(before.description, after.description)) body.description = after.description || null;
  if (!same(before.type, after.type)) body.type = after.type || null;
  if (!same(before.statut, after.statut) && statutServeur(before.statut, settings) !== statutServeur(after.statut, settings)) body.statut = statutServeur(after.statut, settings);
  if (!same(before.level, after.level)) body.niveau = niveaux[after.level] || 'PREMIERE_INSTANCE';
  if (!same(before.stage, after.stage)) body.etape = after.stage || null;
  if (!same(before.ouverture, after.ouverture) && after.ouverture) body.ouvertLe = after.ouverture;
  const extra = Object.fromEntries(Object.entries(complements).filter(([front]) => !same(before[front], after[front]))
    .map(([front, back]) => [back, empty(after[front]) ? null : front === 'honoraires' ? Number(after[front]) : String(after[front])]));
  if (Object.keys(extra).length) body.complements = extra;
  if (Object.keys(body).length) await api.patch(`/dossiers/${after.id}`, { version: full._v, ...body });

  const procedure = {};
  for (const [front, back] of Object.entries(champsProcedure)) if (!same(before[front], after[front])) procedure[back] = empty(after[front]) ? null : String(after[front]).trim();
  if (Object.keys(procedure).length) {
    if (full._proc) await api.patch(`/procedures/${full._proc.id}`, { version: full._proc.version, ...procedure });
    else await api.post(`/dossiers/${after.id}/procedures`, procedure);
  }

  const links = full._links || [];
  const clientLink = links.find(link => link.role === 'CLIENT');
  const qualite = qualites[after.clientRole];
  if (!same(full.client, after.client) && !empty(after.client)) {
    await api.post(`/dossiers/${after.id}/parties`, { partieId: partieId(data, after.client), role: 'CLIENT', ...(qualite ? { qualite } : {}) });
    if (clientLink) await api.del(`/dossiers/${after.id}/parties/${clientLink.id}`);
  } else if (!same(before.clientRole, after.clientRole) && clientLink) {
    await api.post(`/dossiers/${after.id}/parties`, { partieId: clientLink.partieId, role: 'CLIENT', ...(qualite ? { qualite } : {}) });
  }
  const previousNames = links.filter(link => link.role === 'ADVERSAIRE').map(link => link.nom);
  const nextNames = names(after.adversaire);
  const adverse = qualites[after.adversaireRole] || (qualite === 'DEMANDEUR' ? 'DEFENDEUR' : qualite === 'DEFENDEUR' ? 'DEMANDEUR' : undefined);
  for (const nom of nextNames.filter(name => !previousNames.includes(name))) await api.post(`/dossiers/${after.id}/parties`, { nouvelle: { type: 'PHYSIQUE', nom }, role: 'ADVERSAIRE', ...(adverse ? { qualite: adverse } : {}) });
  for (const link of links.filter(item => item.role === 'ADVERSAIRE' && !nextNames.includes(item.nom))) await api.del(`/dossiers/${after.id}/parties/${link.id}`);

  // Date de prochaine audience saisie dans la fiche : crée l'audience si elle n'existe pas encore.
  if (!same(before.prochaine, after.prochaine) && !empty(after.prochaine)
    && !data.audiences.some(row => row.dossier === after.id && row.date === after.prochaine)) {
    await api.post(`/dossiers/${after.id}/audiences`, { date: after.prochaine, ...(after.tribunal ? { tribunal: after.tribunal } : {}) });
  }
}

async function synchroniserAudience(before, after) {
  if (!before) {
    return api.post(`/dossiers/${after.dossier}/audiences`, {
      ...(after.date ? { date: after.date } : {}), ...(after.heure ? { heure: after.heure } : {}), ...(after.tribunal ? { tribunal: after.tribunal } : {}),
      ...(after.salle ? { salle: after.salle } : {}), ...(after.objet ? { objet: after.objet } : {}),
    });
  }
  const changed = ['date', 'heure', 'tribunal', 'salle', 'objet', 'dossier'].filter(key => !same(before[key], after[key]));
  // Audience tenue : commande de résultat sans renvoi. Un renvoi se fait par « تأجيل » (commande dédiée, lot suivant à l'écran).
  if (!changed.length && after.statut === 'Tenue' && before.statut !== 'Tenue') {
    return api.post(`/audiences/${after.id}/renvoi`, { version: before._v, resultat: after.resultat || undefined, renvoi: null }, { 'Idempotency-Key': crypto.randomUUID() });
  }
  if (changed.length || !same(before.statut, after.statut) || !same(before.resultat, after.resultat)) {
    throw new Unsupported('تعديل جلسة مسجلة على الخادم يتم عبر التأجيل أو تسجيل انعقادها؛ التعديل الحر غير متاح بعد.');
  }
}

async function synchroniserDocument(before, after) {
  if (!before) {
    const blob = await readAttachment(after.id);
    if (!blob) throw new Unsupported('اختر ملفا لإرفاقه.');
    const file = blob instanceof File ? blob : new File([blob], after.fileName || after.nom || 'piece', { type: blob.type });
    await api.upload(`/dossiers/${after.dossier}/documents`, { titre: after.nom || file.name, categorie: after.categorie || 'مرفق', confidentiel: String(Boolean(after.prive)) }, file);
    await archiveFile(after.id, null).catch(() => {});
    return;
  }
  throw new Unsupported('تعديل وثيقة مودعة غير ممكن؛ أودع نسخة جديدة بدلا من ذلك.');
}

async function synchroniserClient(before, after) {
  if (!before) return api.post('/parties', partieDepuisClient(after));
  const body = {};
  if (!same(before.nom, after.nom)) body.nom = after.nom.trim();
  if (!same(before.cin, after.cin)) body.identifiant = after.cin || null;
  if (!same(before.telephone, after.telephone)) body.telephone = after.telephone || null;
  if (!same(before.email, after.email)) body.email = after.email || null;
  if (!same(before.ville, after.ville)) body.adresse = after.ville || null;
  if (!same(before.type, after.type)) throw new Unsupported('تغيير نوع الموكل غير متاح بعد في وضع الخادم.');
  if (Object.keys(body).length) await api.patch(`/parties/${after.id}`, { version: before._v, ...body });
}

/**
 * Traduit le passage de `before` à `after` en appels API. Renvoie la liste des dossiers à recharger.
 * Une modification sans équivalent serveur lève Unsupported : l'appelant revient à l'état précédent.
 */
export async function synchroniser(before, after, settings) {
  const touched = new Set();
  let clients = false;
  for (const key of SERVER_COLLECTIONS) {
    if (before[key] === after[key]) continue;
    const old = new Map(before[key].map(row => [row.id, row]));
    const now = new Map(after[key].map(row => [row.id, row]));
    for (const [id, row] of old) {
      if (now.has(id)) continue;
      if (key === 'documents' && row._versionId) { await api.post(`/documents/versions/${row._versionId}/retrait`); touched.add(row.dossier); continue; }
      throw new Unsupported(key === 'dossiers' ? 'حذف الملفات غير متاح في وضع الخادم؛ أغلق الملف أو أرشفه بدلا من ذلك.' : 'الحذف غير متاح بعد لهذا النوع من السجلات في وضع الخادم.');
    }
    for (const [id, row] of now) {
      const previous = old.get(id);
      if (previous === row) continue;
      if (key === 'dossiers') {
        if (!previous) throw new Unsupported('إنشاء ملف فرعي غير متاح بعد في وضع الخادم. أنشئ ملفا جديدا من قائمة الملفات.');
        await synchroniserDossier(previous, row, after, settings); touched.add(id);
      } else if (key === 'audiences') { await synchroniserAudience(previous, row); touched.add(row.dossier); }
      else if (key === 'documents') { await synchroniserDocument(previous, row); touched.add(row.dossier); }
      else if (key === 'clients') { await synchroniserClient(previous, row); clients = true; }
    }
  }
  return { dossiers: [...touched].filter(Boolean), clients };
}

export async function rechargerClients() {
  return (await pages('/parties?role=CLIENT&tri=nom&sens=asc', 2000)).rows.map(clientDepuis);
}

export { ApiError };
