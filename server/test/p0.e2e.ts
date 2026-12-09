/**
 * Recette P0 (cahier §2) et parcours de référence (§1), sur PostgreSQL réel.
 * Chaque bloc cite l'exigence vérifiée.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrap, cabinetFictif, cleIdem, connecter, Ctx, ouvrirDossier, Poste, Cabinet } from './helpers';

let ctx: Ctx;
let cab: Cabinet;
let secretaire: Poste;
let secretaire2: Poste;
let avocat: Poste;
let comptable: Poste;
let associe: Poste;

beforeAll(async () => {
  ctx = await bootstrap();
  cab = await cabinetFictif(ctx.prisma, 'Cabinet Atlas');
  secretaire = await connecter(ctx.server, cab.membres.SECRETAIRE.email);
  secretaire2 = await connecter(ctx.server, cab.membres.SECRETAIRE.email); // second poste, même personne
  avocat = await connecter(ctx.server, cab.membres.AVOCAT.email);
  comptable = await connecter(ctx.server, cab.membres.COMPTABLE.email);
  associe = await connecter(ctx.server, cab.membres.ASSOCIE.email);
});
afterAll(async () => ctx.app.close());

describe('Parcours de référence (§1) — de l’ouverture au règlement, sur deux postes', () => {
  it('ouverture, renvoi, rappel, paiement partiel et encaissement au mois du paiement', async () => {
    // La secrétaire ouvre l'affaire, identifie les parties et attribue un avocat.
    const dossier = await ouvrirDossier(secretaire, cab);
    const detail = await avocat.get(`/dossiers/${dossier.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.parties.map((p: any) => p.role).sort()).toEqual(['ADVERSAIRE', 'CLIENT']);
    expect(detail.body.affectations.some((a: any) => a.appartenanceId === cab.membres.AVOCAT.appartenanceId)).toBe(true);

    // Une audience est programmée, l'avocat enregistre le résultat et la date de renvoi.
    const audience = (await secretaire.post(`/dossiers/${dossier.id}/audiences`, { date: '2026-12-10', heure: '09:30', tribunal: 'Tribunal de première instance fictif', responsableId: cab.membres.AVOCAT.appartenanceId })).body.audience;
    const renvoi = await avocat.post(`/audiences/${audience.id}/renvoi`, { version: audience.version, resultat: 'Renvoi pour production de pièces', renvoi: { date: '2027-01-14', heure: '10:00' } }, cleIdem());
    expect(renvoi.status).toBe(201);
    expect(renvoi.body.audience.statut).toBe('RENVOYEE');
    expect(renvoi.body.suivante).toMatchObject({ precedenteId: audience.id, date: '2027-01-14', statut: 'PROGRAMMEE' });

    // La secrétaire retrouve immédiatement le nouvel événement, depuis l'autre poste, dans le dossier et l'agenda.
    const liste = await secretaire2.get(`/dossiers/${dossier.id}/audiences`);
    expect(liste.body.map((a: any) => a.id)).toEqual(expect.arrayContaining([audience.id, renvoi.body.suivante.id]));
    const agenda = await secretaire2.get('/audiences?du=2027-01-01&au=2027-01-31');
    expect(agenda.body.map((a: any) => a.id)).toContain(renvoi.body.suivante.id);

    // Le rappel de la nouvelle audience est en file (canal interne, client : COM-01, P2).
    const rappel = await ctx.prisma.notification.findFirst({ where: { evenementCle: `rappel:audience:${renvoi.body.suivante.id}:2027-01-14`, canal: 'INTERNE' } });
    expect(rappel?.statut).toBe('EN_ATTENTE');

    // Le comptable émet la facture et enregistre un paiement partiel.
    const facture = await comptable.post(`/dossiers/${dossier.id}/factures`, { clientId: cab.client.id, dateEmission: '2026-11-15', lignes: [{ libelle: 'Honoraires — forfait', quantiteMilli: 1000, prixUnitaireCentimes: 300000 }] });
    expect(facture.status).toBe(201);
    const paiement = await comptable.post('/paiements', { clientId: cab.client.id, montantCentimes: 100000, dateEffective: '2026-12-05', mode: 'VIREMENT', affectations: [{ factureId: facture.body.id, montantCentimes: 100000 }] }, cleIdem());
    expect(paiement.status).toBe(201);
    expect((await comptable.get(`/factures/${facture.body.id}`)).body).toMatchObject({ statut: 'PARTIELLE', payeCentimes: 100000, resteDuCentimes: 200000 });

    // La direction voit l'encaissement au mois du paiement (et non au mois de la facture).
    const synthese = (await associe.get('/finance/synthese?du=2026-11-01&au=2026-12-31')).body;
    const novembre = synthese.mois.find((m: any) => m.mois === '2026-11');
    const decembre = synthese.mois.find((m: any) => m.mois === '2026-12');
    expect(novembre.factureCentimes).toBeGreaterThanOrEqual(300000);
    expect(decembre.encaisseCentimes).toBeGreaterThanOrEqual(100000);
    expect(novembre.encaisseCentimes).toBe(0);
  });
});

describe('SOC-03 — idempotence, concurrence, transactions', () => {
  let dossierId: string;
  beforeAll(async () => { dossierId = (await ouvrirDossier(secretaire, cab, 'Dossier concurrence')).id; });

  async function audience() {
    return (await avocat.post(`/dossiers/${dossierId}/audiences`, { date: '2026-12-20', heure: '11:00' })).body.audience;
  }

  it('double clic (même clé) : une seule nouvelle audience, la seconde réponse est rejouée', async () => {
    const a = await audience();
    const key = cleIdem();
    const body = { version: a.version, renvoi: { date: '2027-02-01' } };
    const [first, second] = await Promise.all([avocat.post(`/audiences/${a.id}/renvoi`, body, key), avocat.post(`/audiences/${a.id}/renvoi`, body, key)]);
    const statuses = [first.status, second.status].sort();
    // L'une est créée ; l'autre est soit rejouée (201 + en-tête), soit refusée car encore en cours (409).
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);
    const replay = await avocat.post(`/audiences/${a.id}/renvoi`, body, key);
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(await ctx.prisma.audience.count({ where: { precedenteId: a.id } })).toBe(1);
  });

  it('deux postes simultanés (clés différentes) : une seule audience suivante, l’autre reçoit CONFLIT_VERSION', async () => {
    const a = await audience();
    const body = { version: a.version, renvoi: { date: '2027-02-02' } };
    const results = await Promise.all([avocat.post(`/audiences/${a.id}/renvoi`, body, cleIdem()), secretaire.post(`/audiences/${a.id}/renvoi`, body, cleIdem())]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(results.find(r => r.status === 409)!.body.erreur.code).toMatch(/CONFLIT_VERSION|RENVOI_EXISTANT/);
    expect(await ctx.prisma.audience.count({ where: { precedenteId: a.id } })).toBe(1);
  });

  it('même clé, contenu différent : 422', async () => {
    const a = await audience();
    const key = cleIdem();
    await avocat.post(`/audiences/${a.id}/renvoi`, { version: a.version, renvoi: null }, key);
    const other = await avocat.post(`/audiences/${a.id}/renvoi`, { version: a.version, renvoi: { date: '2027-03-01' } }, key);
    expect(other.status).toBe(422);
  });

  it('clé d’idempotence absente : 400', async () => {
    const a = await audience();
    expect((await avocat.post(`/audiences/${a.id}/renvoi`, { version: a.version, renvoi: null })).status).toBe(400);
  });

  it('renvoi sans date : audience « à dater » et tâche à compléter', async () => {
    const a = await audience();
    const response = await avocat.post(`/audiences/${a.id}/renvoi`, { version: a.version, renvoi: {} }, cleIdem());
    expect(response.status).toBe(201);
    expect(response.body.suivante).toMatchObject({ statut: 'A_DATER', date: null });
    expect(response.body.tache.titre).toBe('Compléter la date de renvoi');
  });

  it('panne au milieu d’un renvoi : aucune écriture, puis la même clé réussit', async () => {
    const a = await audience();
    const key = cleIdem();
    const body = { version: a.version, resultat: 'Renvoi', renvoi: { date: '2027-04-01' } };
    ctx.faults.arm('renvoi.apres-audience');
    expect((await avocat.post(`/audiences/${a.id}/renvoi`, body, key)).status).toBe(500);
    const after = await ctx.prisma.audience.findUniqueOrThrow({ where: { id: a.id } });
    expect(after).toMatchObject({ version: a.version, statut: 'PROGRAMMEE', resultat: null });
    expect(await ctx.prisma.audience.count({ where: { precedenteId: a.id } })).toBe(0);
    expect((await avocat.post(`/audiences/${a.id}/renvoi`, body, key)).status).toBe(201);
  });

  it('panne au milieu d’un paiement : ni paiement ni affectation', async () => {
    const facture = (await comptable.post(`/dossiers/${dossierId}/factures`, { clientId: cab.client.id, dateEmission: '2026-11-20', lignes: [{ libelle: 'Honoraires', quantiteMilli: 1000, prixUnitaireCentimes: 50000 }] })).body;
    const before = await ctx.prisma.paiement.count();
    ctx.faults.arm('paiement.apres-affectation');
    const failed = await comptable.post('/paiements', { montantCentimes: 20000, dateEffective: '2026-12-01', mode: 'ESPECES', affectations: [{ factureId: facture.id, montantCentimes: 20000 }] }, cleIdem());
    expect(failed.status).toBe(500);
    expect(await ctx.prisma.paiement.count()).toBe(before);
    expect(await ctx.prisma.affectationPaiement.count({ where: { factureId: facture.id } })).toBe(0);
    expect((await comptable.get(`/factures/${facture.id}`)).body.statut).toBe('EMISE');
  });

  it('paiements concurrents : le reste dû n’est jamais dépassé', async () => {
    const facture = (await comptable.post(`/dossiers/${dossierId}/factures`, { clientId: cab.client.id, dateEmission: '2026-11-21', lignes: [{ libelle: 'Honoraires', quantiteMilli: 1000, prixUnitaireCentimes: 100000 }] })).body;
    const payer = () => comptable.post('/paiements', { montantCentimes: 70000, dateEffective: '2026-12-02', mode: 'CHEQUE', affectations: [{ factureId: facture.id, montantCentimes: 70000 }] }, cleIdem());
    const results = await Promise.all([payer(), payer()]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await comptable.get(`/factures/${facture.id}`)).body).toMatchObject({ payeCentimes: 70000, resteDuCentimes: 30000 });
  });

  it('modification concurrente d’un dossier : 409 avec les données actuelles à recharger', async () => {
    const current = (await avocat.get(`/dossiers/${dossierId}`)).body;
    expect((await avocat.patch(`/dossiers/${dossierId}`, { version: current.version, etape: 'instruction' })).status).toBe(200);
    const stale = await secretaire.patch(`/dossiers/${dossierId}`, { version: current.version, objet: 'Objet modifié' });
    expect(stale.status).toBe(409);
    expect(stale.body.erreur.code).toBe('CONFLIT_VERSION');
    expect(stale.body.erreur.details.actuel.version).toBe(current.version + 1);
  });

  it('validation serveur : entrée invalide refusée avec le détail des champs', async () => {
    const response = await secretaire.post('/dossiers', { objet: '', ouvertLe: '2026-13-45', parties: [] });
    expect(response.status).toBe(400);
    expect(response.body.erreur.code).toBe('ENTREE_INVALIDE');
    expect(response.body.erreur.details.map((d: any) => d.champ)).toEqual(expect.arrayContaining(['objet', 'ouvertLe', 'parties']));
  });

  it('pagination stable et tri limité à la liste blanche', async () => {
    const pageOne = await associe.get('/dossiers?taille=1&tri=reference&sens=asc');
    expect(pageOne.status).toBe(200);
    expect(pageOne.body).toMatchObject({ page: 1, taille: 1 });
    expect(pageOne.body.total).toBeGreaterThan(1);
    expect((await associe.get('/dossiers?tri=objet;DROP TABLE')).status).toBe(400);
  });
});

describe('SOC-02 — identité stable d’un client après renommage', () => {
  it('renommer la partie ne change ni son id ni ses rattachements', async () => {
    const dossier = await ouvrirDossier(secretaire, cab, 'Dossier renommage');
    const partie = (await secretaire.get(`/parties?q=${encodeURIComponent(cab.client.identifiant!)}`)).body.donnees[0];
    const renamed = await secretaire.patch(`/parties/${partie.id}`, { version: partie.version, nom: 'Client fictif renommé' });
    expect(renamed.body).toMatchObject({ id: cab.client.id, nom: 'Client fictif renommé' });
    const detail = await avocat.get(`/dossiers/${dossier.id}`);
    expect(detail.body.parties.find((p: any) => p.role === 'CLIENT')).toMatchObject({ partieId: cab.client.id, nom: 'Client fictif renommé' });
  });
});

describe('SOC-04 — reprise des données des navigateurs', () => {
  const pdf = Buffer.from('%PDF-1.4\n% pièce fictive\n');
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const exportFictif = (sourceId: string, overrides: Record<string, unknown> = {}) => ({
    format: 'avocium-export-local', version: 1, sourceId, poste: 'Poste accueil', exporteLe: '2026-12-09T08:00:00.000Z',
    donnees: {
      clients: [{ id: 'CLI-001', nom: `Société Import ${sourceId}`, type: 'Personne morale', telephone: '0500000000', cin: `ICE-${sourceId}` }],
      dossiers: [{ id: `DOS-${sourceId}`, objet: 'Litige importé', client: `Société Import ${sourceId}`, type: 'Commercial', tribunal: 'Tribunal de commerce fictif', reference: '2026/8201/1', statut: 'En cours', ouverture: '2026-09-12', adversaire: 'Adversaire A، Adversaire B', clientRole: 'demandeur' }],
      audiences: [{ id: 'AUD-1', dossier: `DOS-${sourceId}`, date: '2026-11-24', heure: '09:30', statut: 'Programmée', objet: 'Mise en état' }],
      documents: [
        { id: 'DOC-1', dossier: `DOS-${sourceId}`, nom: 'Requête', categorie: 'Acte juridique', fileName: 'requete.pdf' },
        { id: 'DOC-2', dossier: `DOS-${sourceId}`, nom: 'Pièce perdue', categorie: 'Pièce', fileName: 'perdue.pdf' },
      ],
      factures: [{ id: 'FAC-1', numero: `FAC-${sourceId}`, client: `Société Import ${sourceId}`, dossier: `DOS-${sourceId}`, montant: 8500.5, paye: 5000, date: '2026-10-15', echeance: '2026-11-01' }],
      expenses: [{ id: 'EXP-1', dossier: `DOS-${sourceId}`, categorie: 'Frais de justice', montant: 350, date: '2026-10-01' }],
      tasks: [{ id: 'TSK-1', dossier: `DOS-${sourceId}`, objet: 'Préparer la réplique', date: '2026-12-15', statut: 'نشطة' }],
      notes: [{ id: 'N1' }],
      ...overrides,
    },
    pieces: [{ id: 'DOC-1', nom: 'requete.pdf', taille: pdf.length, sha256: sha(pdf), contenuBase64: pdf.toString('base64') }],
  });

  it('analyse à blanc : compteurs, totaux, pièce manquante, historique à rapprocher, aucune écriture', async () => {
    const before = await ctx.prisma.dossier.count();
    const response = await associe.post('/imports/analyse', { export: exportFictif('src-analyse') });
    expect(response.status).toBe(200);
    expect(response.body.compteurs).toMatchObject({ dossiers: 1, factures: 1, pieces: 1, piecesValides: 1 });
    expect(response.body.totaux).toMatchObject({ facturesCentimes: 850050, regleCentimes: 500000, fraisCentimes: 35000 });
    const types = response.body.anomalies.map((a: any) => a.type);
    expect(types).toEqual(expect.arrayContaining(['piece_manquante', 'historique_a_rapprocher', 'non_repris']));
    expect(response.body.bloquant).toBe(false);
    expect(await ctx.prisma.dossier.count()).toBe(before);
  });

  it('import répété : mêmes totaux, aucun doublon ; ancien solde sans date exclu des mois', async () => {
    const data = exportFictif('src-repete');
    const first = await associe.post('/imports', { export: data });
    expect(first.status).toBe(201);
    expect(first.body.rapport.verification.conforme).toBe(true);
    const second = await associe.post('/imports', { export: data });
    expect(second.body).toMatchObject({ id: first.body.id, rejoue: true });
    expect(await ctx.prisma.dossier.count({ where: { sourceKey: 'src-repete:dossier:DOS-src-repete' } })).toBe(1);
    const facture = await ctx.prisma.facture.findFirstOrThrow({ where: { sourceKey: 'src-repete:facture:FAC-1' }, include: { affectations: { include: { paiement: true } } } });
    expect(facture.totalCentimes).toBe(850050n);
    expect(facture.affectations[0].paiement).toMatchObject({ statut: 'HISTORIQUE_A_RAPPROCHER', dateEffective: null, montantCentimes: 500000n });
    const synthese = (await associe.get('/finance/synthese?du=2026-01-01&au=2026-12-31')).body;
    expect(synthese.totaux.historiqueARapprocherCentimes).toBeGreaterThanOrEqual(500000);
    // Une export différent du même navigateur (même sourceId) ne recrée pas les lignes déjà importées.
    const enrichi = exportFictif('src-repete', { notes: [{ id: 'N1' }, { id: 'N2' }] });
    const third = await associe.post('/imports', { export: enrichi });
    expect(third.body.rapport.ecrits.dejaPresents).toBeGreaterThan(0);
    expect(third.body.rapport.ecrits.dossiers).toBe(0);
    expect(await ctx.prisma.facture.count({ where: { sourceKey: 'src-repete:facture:FAC-1' } })).toBe(1);
  });

  it('client ambigu : import bloqué jusqu’à la décision, puis rattaché à la partie choisie', async () => {
    const existing = await ctx.prisma.partie.create({ data: { cabinetId: cab.cabinet.id, type: 'MORALE', nom: 'Société Homonyme' } });
    const data = exportFictif('src-ambigu', { clients: [{ id: 'CLI-9', nom: 'Société  homonyme', type: 'Personne morale' }], factures: [] });
    (data.donnees.dossiers[0] as any).client = 'Société  homonyme';
    const blocked = await associe.post('/imports', { export: data });
    expect(blocked.status).toBe(409);
    expect(blocked.body.erreur.details.anomalies.map((a: any) => a.type)).toContain('client_a_revoir');
    const ok = await associe.post('/imports', { export: data, decisions: { clients: { 'CLI-9': existing.id } } });
    expect(ok.status).toBe(201);
    const dossier = await ctx.prisma.dossier.findFirstOrThrow({ where: { sourceKey: 'src-ambigu:dossier:DOS-src-ambigu' }, include: { parties: true } });
    expect(dossier.parties.find(p => p.role === 'CLIENT')!.partieId).toBe(existing.id);
  });

  it('interruption puis reprise : le lot se termine sans doublon', async () => {
    const data = exportFictif('src-reprise', {
      dossiers: [1, 2, 3].map(n => ({ id: `DOS-R${n}`, objet: `Dossier ${n}`, client: 'Société Import src-reprise', statut: 'En cours', ouverture: '2026-09-12' })),
      audiences: [], documents: [], factures: [], expenses: [], tasks: [],
    });
    data.pieces = [];
    ctx.faults.arm('import.apres-dossier');
    expect((await associe.post('/imports', { export: data })).status).toBe(500);
    const lot = await ctx.prisma.importLot.findFirstOrThrow({ where: { sourceId: 'src-reprise' } });
    expect(lot.statut).toBe('EN_COURS');
    const resumed = await associe.post('/imports', { export: data });
    expect(resumed.status).toBe(201);
    expect(resumed.body).toMatchObject({ id: lot.id, statut: 'IMPORTE' });
    expect(await ctx.prisma.dossier.count({ where: { sourceKey: { startsWith: 'src-reprise:dossier:' } } })).toBe(3);
  });

  it('annulation du seul lot concerné, refusée si ses données ont été modifiées', async () => {
    const a = (await associe.post('/imports', { export: exportFictif('src-annule-a') })).body;
    const b = (await associe.post('/imports', { export: exportFictif('src-annule-b') })).body;
    expect((await associe.delete(`/imports/${a.id}`)).status).toBe(200);
    expect(await ctx.prisma.dossier.count({ where: { importLotId: a.id } })).toBe(0);
    expect(await ctx.prisma.dossier.count({ where: { importLotId: b.id } })).toBe(1);

    const dossierB = await ctx.prisma.dossier.findFirstOrThrow({ where: { importLotId: b.id } });
    await associe.patch(`/dossiers/${dossierB.id}`, { version: dossierB.version, etape: 'expertise' });
    const refused = await associe.delete(`/imports/${b.id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.erreur.details.raisons).toContain('dossiers modifiés depuis l’import');
  });

  it('pièce importée : empreinte vérifiée, passe par la quarantaine', async () => {
    const lot = await ctx.prisma.importLot.findFirstOrThrow({ where: { sourceId: 'src-repete' } });
    const version = await ctx.prisma.documentVersion.findFirstOrThrow({ where: { document: { importLotId: lot.id } } });
    expect(version.sha256).toBe(sha(pdf));
    expect(['QUARANTAINE', 'DISPONIBLE']).toContain(version.statut);
    const bad = exportFictif('src-empreinte');
    bad.pieces[0].sha256 = '0'.repeat(64);
    const response = await associe.post('/imports/analyse', { export: bad });
    expect(response.body.anomalies.map((a: any) => a.type)).toContain('empreinte_invalide');
    expect(response.body.bloquant).toBe(true);
  });

  it('export produit par un vrai navigateur (fixture) : analyse, import vérifié, pièce intacte', async () => {
    // Fixture générée par src/migration.js dans Edge headless à partir des données de démonstration du front.
    const data = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'export-navigateur.json'), 'utf8'));
    const analyse = await associe.post('/imports/analyse', { export: data });
    expect(analyse.status).toBe(200);
    expect(analyse.body.bloquant).toBe(false);
    expect(analyse.body.compteurs).toMatchObject({ dossiers: data.donnees.dossiers.length, pieces: 1, piecesValides: 1 });
    const imported = await associe.post('/imports', { export: data });
    expect(imported.status).toBe(201);
    expect(imported.body.rapport.verification).toMatchObject({ conforme: true, pieces: { attendues: 1, conformes: 1 } });
    const piece = data.pieces[0];
    const version = await ctx.prisma.documentVersion.findFirstOrThrow({ where: { document: { sourceKey: `${data.sourceId}:document:${piece.id}` } } });
    expect(version.sha256).toBe(piece.sha256);
  });

  it('import réservé à l’associé', async () => {
    expect((await secretaire.post('/imports/analyse', { export: exportFictif('src-refus') })).status).toBe(403);
  });
});
