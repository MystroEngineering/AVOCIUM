/**
 * Recette sécurité (cahier §3) : deux cabinets fictifs, deux dossiers disjoints, tous les profils.
 * Lecture, modification, export, pièce et tableau de bord : autorisé ou refusé, côté serveur.
 */
import request from 'supertest';
import { logger } from '../src/common/logger';
import { StorageService } from '../src/documents/storage.service';
import { bootstrap, Cabinet, cabinetFictif, codeFrais, connecter, Ctx, ouvrirDossier, PASSWORD, Poste, poste, secretMfa } from './helpers';

let ctx: Ctx;
let A: Cabinet;
let B: Cabinet;
const postes = {} as Record<'ASSOCIE' | 'AVOCAT' | 'AVOCAT2' | 'SECRETAIRE' | 'COMPTABLE' | 'CLIENT' | 'ADMIN' | 'ASSOCIE_B', Poste>;
let d1: { id: string; version: number }; // affecté à AVOCAT (+ SECRETAIRE)
let d2: { id: string; version: number }; // affecté à AVOCAT2 uniquement
let pieceD2: string; // version DISPONIBLE, catégorie ordinaire
let justificatifD2: string; // version DISPONIBLE, catégorie FINANCE

const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n`);
const CONTENU_SECRET = 'CONTENU-CONFIDENTIEL-DE-LA-PIECE';

beforeAll(async () => {
  ctx = await bootstrap();
  A = await cabinetFictif(ctx.prisma, 'Cabinet A');
  B = await cabinetFictif(ctx.prisma, 'Cabinet B');
  for (const role of ['ASSOCIE', 'AVOCAT', 'AVOCAT2', 'SECRETAIRE', 'COMPTABLE', 'CLIENT', 'ADMIN'] as const) postes[role] = await connecter(ctx.server, A.membres[role].email);
  postes.ASSOCIE_B = await connecter(ctx.server, B.membres.ASSOCIE.email);
  d1 = await ouvrirDossier(postes.SECRETAIRE, A, 'Dossier D1');
  const created = await postes.ASSOCIE.post('/dossiers', { objet: 'Dossier D2 confidentiel', ouvertLe: '2026-11-03', avocatAppartenanceId: A.membres.AVOCAT2.appartenanceId, parties: [{ partieId: A.client.id, role: 'CLIENT' }] });
  d2 = created.body;
  pieceD2 = (await postes.ASSOCIE.upload(`/dossiers/${d2.id}/documents`, { titre: 'Mémoire' }, Buffer.concat([pdf('memoire'), Buffer.from(CONTENU_SECRET)]), 'memoire.pdf')).body.version.id;
  justificatifD2 = (await postes.ASSOCIE.upload(`/dossiers/${d2.id}/documents`, { titre: 'Reçu', categorie: 'FINANCE' }, pdf('recu'), 'recu.pdf')).body.version.id;
  await ctx.documents.analyserEnAttente();
});
afterAll(async () => ctx.app.close());

describe('SEC-02 — matrice sur un dossier non affecté (D2)', () => {
  type Attendu = { lire: number; modifier: number; exporte: boolean | 403; piece: number; justificatif: number; synthese: number };
  const attendus: Record<string, Attendu> = {
    ASSOCIE: { lire: 200, modifier: 200, exporte: true, piece: 200, justificatif: 200, synthese: 200 },
    AVOCAT: { lire: 404, modifier: 404, exporte: false, piece: 404, justificatif: 404, synthese: 403 },
    SECRETAIRE: { lire: 404, modifier: 404, exporte: 403, piece: 404, justificatif: 404, synthese: 403 },
    COMPTABLE: { lire: 200, modifier: 403, exporte: 403, piece: 404, justificatif: 200, synthese: 200 },
    CLIENT: { lire: 404, modifier: 404, exporte: 403, piece: 404, justificatif: 404, synthese: 403 },
    ADMIN: { lire: 404, modifier: 404, exporte: 403, piece: 404, justificatif: 404, synthese: 403 },
    ASSOCIE_B: { lire: 404, modifier: 404, exporte: false, piece: 404, justificatif: 404, synthese: 200 },
  };

  for (const [role, attendu] of Object.entries(attendus)) {
    it(`${role} : lecture ${attendu.lire}, modification ${attendu.modifier}, export, pièces, tableau de bord`, async () => {
      const p = postes[role as keyof typeof postes];
      expect((await p.get(`/dossiers/${d2.id}`)).status).toBe(attendu.lire);
      const current = await ctx.prisma.dossier.findUniqueOrThrow({ where: { id: d2.id } });
      expect((await p.patch(`/dossiers/${d2.id}`, { version: current.version, etape: `essai-${role}` })).status).toBe(attendu.modifier);
      const exported = await p.get('/dossiers/export');
      if (attendu.exporte === 403) expect(exported.status).toBe(403);
      else expect(exported.text.includes('Dossier D2 confidentiel')).toBe(attendu.exporte);
      expect((await p.get(`/documents/versions/${pieceD2}/contenu`)).status).toBe(attendu.piece);
      expect((await p.get(`/documents/versions/${justificatifD2}/contenu`)).status).toBe(attendu.justificatif);
      expect((await p.get('/finance/synthese?du=2026-01-01&au=2026-12-31')).status).toBe(attendu.synthese);
    });
  }

  it('les listes, compteurs et recherches ne révèlent pas D2 aux profils non affectés', async () => {
    for (const role of ['AVOCAT', 'SECRETAIRE'] as const) {
      const list = await postes[role].get('/dossiers?q=confidentiel');
      expect(list.body).toMatchObject({ total: 0, donnees: [] });
    }
    expect((await postes.ASSOCIE_B.get('/dossiers')).body.donnees.some((d: any) => d.id === d2.id)).toBe(false);
    expect((await postes.ADMIN.get('/dossiers')).status).toBe(403);
    expect((await postes.ASSOCIE.get('/dossiers?q=confidentiel')).body.total).toBe(1);
  });

  it('la comptabilité ne voit que les justificatifs financiers du dossier', async () => {
    const docs = (await postes.COMPTABLE.get(`/dossiers/${d2.id}/documents`)).body;
    expect(docs.map((d: any) => d.categorie)).toEqual(['FINANCE']);
    const refused = await postes.COMPTABLE.upload(`/dossiers/${d2.id}/documents`, { titre: 'Note', categorie: 'PIECE' }, pdf('x'), 'x.pdf');
    expect(refused.status).toBe(403);
  });

  it('l’administration technique gère les comptes sans accéder au fond des affaires', async () => {
    expect((await postes.ADMIN.get('/utilisateurs')).status).toBe(200);
    expect((await postes.ADMIN.get(`/dossiers/${d1.id}/audiences`)).status).toBe(404);
    expect((await postes.ADMIN.get('/audit')).status).toBe(403);
  });

  it('les refus sont tracés dans le journal d’audit', async () => {
    const refus = await ctx.prisma.evenementAudit.count({ where: { cabinetId: A.cabinet.id, resultat: 'REFUSE', objetId: d2.id } });
    expect(refus).toBeGreaterThan(0);
  });
});

describe('SEC-02 — réaffectation et portail client', () => {
  it('retrait d’affectation : l’avocat perd l’accès dès la requête suivante', async () => {
    const dossier = await ouvrirDossier(postes.SECRETAIRE, A, 'Dossier réaffecté');
    expect((await postes.AVOCAT.get(`/dossiers/${dossier.id}`)).status).toBe(200);
    const affectation = (await postes.ASSOCIE.get(`/dossiers/${dossier.id}`)).body.affectations.find((a: any) => a.appartenanceId === A.membres.AVOCAT.appartenanceId);
    expect((await postes.ASSOCIE.delete(`/dossiers/${dossier.id}/affectations/${affectation.id}`)).status).toBe(204);
    expect((await postes.AVOCAT.get(`/dossiers/${dossier.id}`)).status).toBe(404);
    expect((await postes.AVOCAT.get(`/dossiers/${dossier.id}/audiences`)).status).toBe(404);
    // La secrétaire ne peut pas réaffecter (réservé à l'associé).
    expect((await postes.SECRETAIRE.post(`/dossiers/${dossier.id}/affectations`, { appartenanceId: A.membres.AVOCAT.appartenanceId })).status).toBe(403);
  });

  it('le client ne voit que les versions publiées pour lui ; la dépublication coupe l’accès', async () => {
    const depot = await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Jugement' }, pdf('jugement'), 'jugement.pdf');
    const interne = await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Note interne' }, pdf('interne'), 'interne.pdf');
    await ctx.documents.analyserEnAttente();
    expect((await postes.CLIENT.get(`/dossiers/${d1.id}`)).status).toBe(404); // rien de publié encore
    const publication = await postes.AVOCAT.post(`/documents/versions/${depot.body.version.id}/publications`, { partieId: A.client.id });
    expect(publication.status).toBe(201);
    const docs = (await postes.CLIENT.get(`/dossiers/${d1.id}/documents`)).body;
    expect(docs.map((d: any) => d.titre)).toEqual(['Jugement']);
    expect((await postes.CLIENT.get(`/documents/versions/${depot.body.version.id}/contenu`)).status).toBe(200);
    expect((await postes.CLIENT.get(`/documents/versions/${interne.body.version.id}/contenu`)).status).toBe(404);
    expect((await postes.CLIENT.patch(`/dossiers/${d1.id}`, { version: 1, objet: 'x' })).status).toBe(403);
    expect((await postes.AVOCAT.delete(`/documents/publications/${publication.body.id}`)).status).toBe(204);
    expect((await postes.CLIENT.get(`/documents/versions/${depot.body.version.id}/contenu`)).status).toBe(404);
  });
});

describe('SEC-03 — pièces', () => {
  it('quarantaine bloquante, puis disponible après analyse ; virus rejeté', async () => {
    const depot = await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Pièce' }, pdf('piece'), 'piece.pdf');
    expect(depot.status).toBe(201);
    expect(depot.body.version.statut).toBe('QUARANTAINE');
    expect((await postes.AVOCAT.get(`/documents/versions/${depot.body.version.id}/contenu`)).status).toBe(423);
    const eicar = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
    const virus = await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Virus' }, eicar, 'test.txt');
    await ctx.documents.analyserEnAttente();
    const ok = await postes.AVOCAT.get(`/documents/versions/${depot.body.version.id}/contenu`);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-disposition']).toContain('attachment');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect((await postes.AVOCAT.get(`/documents/versions/${virus.body.version.id}/contenu`)).status).toBe(410);
    expect((await ctx.prisma.documentVersion.findUniqueOrThrow({ where: { id: virus.body.version.id } })).statut).toBe('REJETE');
  });

  it('type réel, extension, taille', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    expect((await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Faux PDF' }, png, 'faux.pdf')).status).toBe(415);
    expect((await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Exécutable' }, Buffer.from('MZ\x90\x00'), 'outil.exe')).status).toBe(415);
    const big = Buffer.concat([pdf('gros'), Buffer.alloc(3 * 1024 * 1024)]);
    expect((await postes.AVOCAT.upload(`/dossiers/${d1.id}/documents`, { titre: 'Gros' }, big, 'gros.pdf')).status).toBe(413);
  });

  it('nom interne aléatoire et stockage chiffré : le contenu n’apparaît pas en clair dans le stockage', async () => {
    const version = await ctx.prisma.documentVersion.findUniqueOrThrow({ where: { id: pieceD2 } });
    expect(version.nomInterne).toMatch(/^[0-9a-f-]{36}$/);
    const raw = await ctx.app.get(StorageService).raw(version.nomInterne);
    expect(raw.length).toBeGreaterThan(CONTENU_SECRET.length);
    expect(raw.includes(Buffer.from(CONTENU_SECRET))).toBe(false);
  });

  it('services réellement utilisés : pilote de stockage et antivirus annoncés par l’environnement', async () => {
    const storage = ctx.app.get(StorageService);
    expect(storage.kind).toBe(process.env.TEST_S3_ENDPOINT ? 's3' : 'disque');
    const versions = await ctx.prisma.documentVersion.findMany({ where: { analyse: { not: null } }, select: { analyse: true, statut: true } });
    const moteur = process.env.TEST_CLAMAV_HOST ? 'clamav:' : 'simule:';
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.every(version => version.analyse!.startsWith(moteur) || version.analyse === 'empreinte_alteree')).toBe(true);
    // EICAR détecté par le moteur réel quand clamd est fourni (« Eicar-Test-Signature FOUND »).
    expect(versions.some(version => version.statut === 'REJETE' && version.analyse!.startsWith(moteur))).toBe(true);
    if (process.env.CI) expect(Boolean(process.env.TEST_S3_ENDPOINT && process.env.TEST_CLAMAV_HOST) || process.env.AVOCIUM_SERVICES === 'simules').toBe(true);
  });
});

describe('SEC-01 — identité et sessions', () => {
  it('MFA obligatoire pour l’associé : aucun accès avant vérification', async () => {
    const agent = request.agent(ctx.server);
    const login = await agent.post('/api/v1/auth/connexion').send({ email: A.membres.ASSOCIE.email, motDePasse: PASSWORD });
    expect(login.body.etatMfa).toBe('A_VERIFIER');
    const blocked = await agent.get('/api/v1/dossiers');
    expect(blocked.status).toBe(401);
    expect(blocked.body.erreur.code).toBe('MFA_REQUISE');
  });

  it('anti-rejeu TOTP : un code accepté est refusé ensuite, même dans sa fenêtre et en envois simultanés', async () => {
    const R = await cabinetFictif(ctx.prisma, 'Rejeu');
    const email = R.membres.ASSOCIE.email;
    await connecter(ctx.server, email); // enrôlement : le secret est connu du test
    const ouvrir = async () => {
      const agent = request.agent(ctx.server);
      const login = await agent.post('/api/v1/auth/connexion').send({ email, motDePasse: PASSWORD });
      expect(login.body.etatMfa).toBe('A_VERIFIER');
      return (code: string) => agent.post('/api/v1/auth/mfa/verification').set('X-CSRF-Token', login.body.csrfToken).send({ code });
    };
    const code = await codeFrais(email, secretMfa(email)!);
    const [premier, second] = [await ouvrir(), await ouvrir()];
    expect((await premier(code)).status).toBe(200);
    const rejeu = await second(code);
    expect(rejeu.status).toBe(400);
    expect(rejeu.body.erreur.message).toContain('déjà été utilisé');

    const autre = await codeFrais(email, secretMfa(email)!);
    const postes = await Promise.all([ouvrir(), ouvrir(), ouvrir()]);
    const statuts = (await Promise.all(postes.map(envoyer => envoyer(autre)))).map(reponse => reponse.status).sort();
    expect(statuts).toEqual([200, 400, 400]);
    const user = await ctx.prisma.utilisateur.findUniqueOrThrow({ where: { email } });
    expect(await ctx.prisma.evenementAudit.count({ where: { acteurId: user.id, action: 'auth.mfa.verification', resultat: 'REFUSE' } })).toBe(3);
  });

  it('code de secours : utilisable une seule fois, tracé', async () => {
    const tag = Date.now();
    const user = await ctx.prisma.utilisateur.findUniqueOrThrow({ where: { email: A.membres.ADMIN.email } });
    const { createHash } = await import('node:crypto');
    const code = `secours-${tag}`;
    await ctx.prisma.utilisateur.update({ where: { id: user.id }, data: { recoveryHashes: { push: createHash('sha256').update(code).digest('hex') } } });
    const use = async () => {
      const agent = request.agent(ctx.server);
      const login = await agent.post('/api/v1/auth/connexion').send({ email: A.membres.ADMIN.email, motDePasse: PASSWORD });
      return agent.post('/api/v1/auth/mfa/verification').set('X-CSRF-Token', login.body.csrfToken).send({ codeSecours: code });
    };
    expect((await use()).status).toBe(200);
    expect((await use()).status).toBe(400);
    expect(await ctx.prisma.evenementAudit.count({ where: { acteurId: user.id, action: 'auth.mfa.code_secours' } })).toBe(1);
  });

  it('CSRF : mutation sans jeton ou depuis une autre origine refusée', async () => {
    const p = postes.AVOCAT;
    expect((await p.agent.post('/api/v1/parties').send({ type: 'PHYSIQUE', nom: 'Sans jeton' })).status).toBe(403);
    expect((await p.agent.post('/api/v1/parties').set('X-CSRF-Token', 'faux').send({ type: 'PHYSIQUE', nom: 'Faux jeton' })).status).toBe(403);
    expect((await p.agent.post('/api/v1/parties').set('X-CSRF-Token', p.csrf).set('Origin', 'https://attaquant.example').send({ type: 'PHYSIQUE', nom: 'Autre origine' })).status).toBe(403);
    expect((await p.post('/parties', { type: 'PHYSIQUE', nom: 'Jeton valide' })).status).toBe(201);
  });

  it('cookie de session HttpOnly et SameSite=Strict', async () => {
    const login = await request(ctx.server).post('/api/v1/auth/connexion').send({ email: A.membres.SECRETAIRE.email, motDePasse: PASSWORD });
    const cookie = String(login.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('désactivation : toutes les sessions du membre sont révoquées immédiatement', async () => {
    const victim = await connecter(ctx.server, B.membres.AVOCAT2.email);
    expect((await victim.get('/dossiers')).status).toBe(200);
    const admin = await connecter(ctx.server, B.membres.ADMIN.email);
    expect((await admin.post(`/utilisateurs/${B.membres.AVOCAT2.appartenanceId}/desactivation`)).status).toBe(200);
    expect((await victim.get('/dossiers')).status).toBe(401);
    expect((await request(ctx.server).post('/api/v1/auth/connexion').send({ email: B.membres.AVOCAT2.email, motDePasse: PASSWORD })).status).toBe(403);
  });

  it('invitation à durée limitée : usage unique, refus après expiration ou révocation', async () => {
    const admin = await connecter(ctx.server, B.membres.ADMIN.email);
    const invitation = (await admin.post('/utilisateurs/invitations', { email: `nouvel.avocat.${Date.now()}@exemple.test`, role: 'AVOCAT', dureeHeures: 24 })).body;
    const accept = (jeton: string) => request(ctx.server).post('/api/v1/auth/invitations/acceptation').send({ jeton, nom: 'Nouvel avocat', motDePasse: 'Un-mot-de-passe-long-2026' });
    expect((await accept(invitation.jeton)).status).toBe(200);
    expect((await accept(invitation.jeton)).status).toBe(410);
    expect((await connecter(ctx.server, invitation.email, 'Un-mot-de-passe-long-2026').then(p => p.get('/dossiers'))).status).toBe(200);

    const expiree = (await admin.post('/utilisateurs/invitations', { email: `expiree.${Date.now()}@exemple.test`, role: 'SECRETAIRE' })).body;
    await ctx.prisma.invitation.update({ where: { id: expiree.id }, data: { expireLe: new Date(Date.now() - 1000) } });
    expect((await accept(expiree.jeton)).status).toBe(410);
    const revoquee = (await admin.post('/utilisateurs/invitations', { email: `revoquee.${Date.now()}@exemple.test`, role: 'SECRETAIRE' })).body;
    expect((await admin.delete(`/utilisateurs/invitations/${revoquee.id}`)).status).toBe(204);
    expect((await accept(revoquee.jeton)).status).toBe(410);
    // Un associé ne peut pas créer d'administrateur.
    expect((await postes.ASSOCIE_B.post('/utilisateurs/invitations', { email: 'x@exemple.test', role: 'ADMIN' })).status).toBe(403);
  });

  it('blocage du compte après 5 échecs', async () => {
    const email = B.membres.SECRETAIRE.email;
    for (let i = 0; i < 5; i++) expect((await request(ctx.server).post('/api/v1/auth/connexion').send({ email, motDePasse: 'mauvais' })).status).toBe(401);
    const blocked = await request(ctx.server).post('/api/v1/auth/connexion').send({ email, motDePasse: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.body.erreur.code).toBe('COMPTE_BLOQUE');
  });

  it('limitation des tentatives par adresse (SEC-04)', async () => {
    process.env.THROTTLE_DISABLED = '0';
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) statuses.push((await request(ctx.server).post('/api/v1/auth/connexion').send({ email: `inconnu${i}@exemple.test`, motDePasse: 'x' })).status);
      expect(statuses).toContain(429);
    } finally {
      process.env.THROTTLE_DISABLED = '1';
    }
  });
});

describe('SEC-04 / SEC-05 — journaux, export, audit', () => {
  it('aucun contenu sensible dans les journaux applicatifs', async () => {
    const lines: string[] = [];
    logger.setSink(line => lines.push(line));
    process.env.LOG_SILENT = '0';
    try {
      const agent = request.agent(ctx.server);
      const login = await agent.post('/api/v1/auth/connexion').send({ email: A.membres.SECRETAIRE.email, motDePasse: PASSWORD });
      const p = poste(agent, login.body.csrfToken);
      await p.upload(`/dossiers/${d1.id}/documents`, { titre: 'Pièce journalisée' }, Buffer.concat([pdf('log'), Buffer.from(CONTENU_SECRET)]), 'log.pdf');
      await p.get(`/dossiers/${d1.id}?jeton=secret-en-parametre`);
      await request(ctx.server).post('/api/v1/auth/connexion').send({ email: A.membres.SECRETAIRE.email, motDePasse: 'Mauvais-mot-de-passe-123' });
      const cookie = String(login.headers['set-cookie']).split(';')[0].split('=')[1];
      const all = lines.join('\n');
      expect(lines.length).toBeGreaterThan(0);
      for (const secret of [PASSWORD, 'Mauvais-mot-de-passe-123', login.body.csrfToken, cookie, CONTENU_SECRET, 'secret-en-parametre']) expect(all).not.toContain(secret);
    } finally {
      process.env.LOG_SILENT = '1';
      logger.setSink(line => process.stdout.write(line + '\n'));
    }
  });

  it('export CSV : cellules interprétables comme formules neutralisées', async () => {
    await postes.ASSOCIE.post('/dossiers', { objet: '=HYPERLINK("http://exemple.test","clic")', ouvertLe: '2026-11-05', parties: [{ partieId: A.client.id, role: 'CLIENT' }] });
    const csv = (await postes.ASSOCIE.get('/dossiers/export')).text;
    expect(csv).toContain(`"'=HYPERLINK(""http://exemple.test"",""clic"")"`);
  });

  it('journal d’audit : insertion seule (UPDATE, DELETE et TRUNCATE refusés par la base)', async () => {
    await expect(ctx.prisma.$executeRawUnsafe(`UPDATE "EvenementAudit" SET action = 'falsifie'`)).rejects.toThrow(/insertion seule/);
    await expect(ctx.prisma.$executeRawUnsafe(`DELETE FROM "EvenementAudit"`)).rejects.toThrow(/insertion seule/);
    await expect(ctx.prisma.$executeRawUnsafe(`TRUNCATE "EvenementAudit"`)).rejects.toThrow(/insertion seule/);
  });

  it('consultation du journal : associé de son seul cabinet', async () => {
    const own = (await postes.ASSOCIE.get('/audit?taille=200')).body.donnees;
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((e: any) => e.cabinetId === A.cabinet.id)).toBe(true);
    expect(own.some((e: any) => e.action === 'document.consultation')).toBe(true);
  });
});
