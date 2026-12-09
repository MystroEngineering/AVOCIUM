/**
 * Routes utilisées par l'interface branchée sur l'API (lot P1) : fiche complète à la création, résumé des listes,
 * procédure modifiable, parties ajoutées ou retirées en cours de modification, compléments en liste blanche.
 */
import { bootstrap, Cabinet, cabinetFictif, connecter, Ctx, Poste } from './helpers';

let ctx: Ctx;
let cab: Cabinet;
let avocat: Poste;
let client: Poste;
let autreAvocat: Poste;

beforeAll(async () => {
  ctx = await bootstrap();
  cab = await cabinetFictif(ctx.prisma, 'Cabinet Branchement');
  avocat = await connecter(ctx.server, cab.membres.AVOCAT.email);
  client = await connecter(ctx.server, cab.membres.CLIENT.email);
  autreAvocat = await connecter(ctx.server, cab.membres.AVOCAT2.email);
});
afterAll(async () => ctx.app.close());

const fiche = () => ({
  objet: 'Recouvrement de factures (fictif)', ouvertLe: '2026-12-01', type: 'Commercial', niveau: 'PREMIERE_INSTANCE', etape: 'requete', statut: 'EN_COURS',
  parties: [
    { partieId: cab.client.id, role: 'CLIENT', qualite: 'DEMANDEUR' },
    { nouvelle: { type: 'MORALE', nom: 'Société adverse fictive' }, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' },
  ],
  procedure: { juridiction: 'المحكمة التجارية بالدار البيضاء', referenceJudiciaire: '2026/8201/1542', chambre: 'الغرفة الثالثة' },
  complements: { situation: 'preparation', responsable: 'Avocat fictif', honoraires: 15000, referenceArchive: 'A-12' },
});

describe('Branchement de l’interface — dossiers', () => {
  it('création en une transaction : procédure principale, compléments et résumé de liste', async () => {
    const created = await avocat.post('/dossiers', fiche());
    expect(created.status).toBe(201);
    expect(created.body.etape).toBe('requete');
    expect(created.body.complements).toMatchObject({ situation: 'preparation', honoraires: 15000 });

    const detail = await avocat.get(`/dossiers/${created.body.id}`);
    expect(detail.body.procedures).toEqual([expect.objectContaining({ juridiction: 'المحكمة التجارية بالدار البيضاء', referenceJudiciaire: '2026/8201/1542', chambre: 'الغرفة الثالثة', juge: null })]);
    expect(detail.body.parties.find((item: any) => item.role === 'CLIENT')).toMatchObject({ nom: cab.client.nom, identifiant: cab.client.identifiant });

    await avocat.post(`/dossiers/${created.body.id}/audiences`, { date: '2099-01-15', heure: '09:30', tribunal: 'المحكمة التجارية بالدار البيضاء' });
    await avocat.post(`/dossiers/${created.body.id}/audiences`, { date: '2099-03-01', heure: '10:00' });
    const liste = await avocat.get('/dossiers?q=2026/8201/1542');
    expect(liste.body.donnees).toEqual([expect.objectContaining({
      id: created.body.id, clients: [cab.client.nom], adversaires: ['Société adverse fictive'], juridiction: 'المحكمة التجارية بالدار البيضاء',
      referenceJudiciaire: '2026/8201/1542', prochaineAudience: { date: '2099-01-15', heure: '09:30' },
    })]);
  });

  it('compléments : liste blanche stricte, fusion partielle, null efface la valeur', async () => {
    const created = (await avocat.post('/dossiers', fiche())).body;
    const refus = await avocat.patch(`/dossiers/${created.id}`, { version: created.version, complements: { script: '<b>x</b>' } });
    expect(refus.status).toBe(400);
    const patched = await avocat.patch(`/dossiers/${created.id}`, { version: created.version, complements: { courAppel: 'محكمة الاستئناف التجارية', referenceArchive: null } });
    expect(patched.status).toBe(200);
    expect(patched.body.complements).toEqual({ situation: 'preparation', responsable: 'Avocat fictif', honoraires: 15000, courAppel: 'محكمة الاستئناف التجارية' });
  });

  it('procédure : ajout puis modification avec contrôle de version', async () => {
    const created = (await avocat.post('/dossiers', { ...fiche(), procedure: undefined })).body;
    const procedure = await avocat.post(`/dossiers/${created.id}/procedures`, { juridiction: 'المحكمة الابتدائية بفاس', referenceJudiciaire: '2026/1101/7' });
    expect(procedure.status).toBe(201);
    const modifiee = await avocat.patch(`/procedures/${procedure.body.id}`, { version: procedure.body.version, juge: 'ذ. قاضٍ متخيَّل' });
    expect(modifiee.body).toMatchObject({ juge: 'ذ. قاضٍ متخيَّل', version: procedure.body.version + 1 });
    const conflit = await avocat.patch(`/procedures/${procedure.body.id}`, { version: procedure.body.version, chambre: 'x' });
    expect(conflit.status).toBe(409);
    expect(conflit.body.erreur.details.actuel.juge).toBe('ذ. قاضٍ متخيَّل');
  });

  it('parties : ajout d’un adversaire en cours de modification, retrait historisé, dernier client protégé', async () => {
    const created = (await avocat.post('/dossiers', fiche())).body;
    const ajout = await avocat.post(`/dossiers/${created.id}/parties`, { nouvelle: { type: 'PHYSIQUE', nom: 'Second adversaire fictif' }, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' });
    expect(ajout.status).toBe(201);
    const rejoue = await avocat.post(`/dossiers/${created.id}/parties`, { partieId: ajout.body.partieId, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' });
    expect(rejoue.body.id).toBe(ajout.body.id); // pas de doublon
    const requalifie = await avocat.post(`/dossiers/${created.id}/parties`, { partieId: ajout.body.partieId, role: 'ADVERSAIRE', qualite: 'INTERVENANT' });
    expect(requalifie.body).toMatchObject({ id: ajout.body.id, qualite: 'INTERVENANT' });

    expect((await avocat.delete(`/dossiers/${created.id}/parties/${ajout.body.id}`)).status).toBe(204);
    const detail = (await avocat.get(`/dossiers/${created.id}`)).body;
    expect(detail.parties.map((item: any) => item.nom)).not.toContain('Second adversaire fictif');
    expect(await ctx.prisma.partieDossier.count({ where: { id: ajout.body.id, fin: { not: null } } })).toBe(1);

    const lienClient = detail.parties.find((item: any) => item.role === 'CLIENT');
    const refus = await avocat.delete(`/dossiers/${created.id}/parties/${lienClient.id}`);
    expect(refus.status).toBe(400);
  });

  it('pièces du cabinet : liste paginée limitée aux dossiers accessibles ; mandants sans les adversaires', async () => {
    const created = (await avocat.post('/dossiers', fiche())).body;
    const pdf = Buffer.from('%PDF-1.4\n% pièce fictive\n%%EOF');
    const depot = await avocat.upload(`/dossiers/${created.id}/documents`, { titre: 'Mise en demeure (fictive)', categorie: 'مراسلة' }, pdf, 'mise-en-demeure.pdf');
    expect(depot.status).toBe(201);
    const liste = await avocat.get(`/documents?dossierId=${created.id}`);
    expect(liste.body.donnees).toEqual([expect.objectContaining({ dossierId: created.id, titre: 'Mise en demeure (fictive)', categorie: 'مراسلة', derniereVersion: expect.objectContaining({ statut: 'QUARANTAINE', nom: 'mise-en-demeure.pdf' }) })]);
    expect((await autreAvocat.get(`/documents?dossierId=${created.id}`)).body.donnees).toEqual([]);
    expect((await client.get('/documents')).status).toBe(403);

    const mandants = (await avocat.get('/parties?role=CLIENT&taille=100')).body.donnees.map((row: any) => row.nom);
    expect(mandants).toContain(cab.client.nom);
    expect(mandants).not.toContain('Société adverse fictive');
  });

  it('droits : un avocat non affecté ne modifie ni la procédure ni les parties ; le client ne voit ni parties ni compléments', async () => {
    const created = (await avocat.post('/dossiers', fiche())).body;
    const detail = (await avocat.get(`/dossiers/${created.id}`)).body;
    expect((await autreAvocat.patch(`/procedures/${detail.procedures[0].id}`, { version: 1, juge: 'x' })).status).toBe(404);
    expect((await autreAvocat.post(`/dossiers/${created.id}/parties`, { partieId: cab.client.id, role: 'TIERS' })).status).toBe(404);

    const vueClient = await client.get('/dossiers');
    expect(vueClient.status).toBe(200);
    for (const row of vueClient.body.donnees) {
      expect(row.clients).toEqual([]);
      expect(row.adversaires).toEqual([]);
      expect(row.complements).toEqual({});
    }
  });
});
