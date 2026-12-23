/**
 * Recette du lot P2 sur données fictives : procédures (JUD-01), délais (JUD-02), suivi externe simulé (JUD-03),
 * notifications (COM-01) et portail client (COM-02). Les règles de délais utilisées sont FICTIVES.
 */
import request from 'supertest';
import reference from '../src/delais/jeux-reference.fictifs.json';
import { SimulateurMahakim } from '../src/mahakim/source';
import { SynchroService } from '../src/mahakim/synchro.service';
import { FournisseurSimule, signerRappel } from '../src/notifications/fournisseurs';
import { NotificationsService } from '../src/notifications/notifications.service';
import { bootstrap, Cabinet, cabinetFictif, cleIdem, connecter, Ctx, ouvrirDossier, Poste } from './helpers';

let ctx: Ctx;
let cab: Cabinet;
const p = {} as Record<'ASSOCIE' | 'AVOCAT' | 'SECRETAIRE' | 'CLIENT', Poste>;
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n`);
const SECRET = process.env.NOTIF_RAPPEL_SECRET!;

beforeAll(async () => {
  ctx = await bootstrap();
  cab = await cabinetFictif(ctx.prisma, 'Cabinet P2');
  for (const role of ['ASSOCIE', 'AVOCAT', 'SECRETAIRE', 'CLIENT'] as const) p[role] = await connecter(ctx.server, cab.membres[role].email);
});
afterAll(async () => {
  await ctx.app.close();
});

/** Instance de première instance avec une décision, éventuellement notifiée. */
async function instance(dossierId: string, ref: string, niveau = 'PREMIERE_INSTANCE', parentId?: string) {
  const response = await p.AVOCAT.post(`/dossiers/${dossierId}/procedures`, { niveau, juridiction: 'Tribunal fictif de Ville A', referenceJudiciaire: ref, ouverteLe: '2026-01-10', ...(parentId ? { parentId } : {}), parties: [{ partieId: cab.client.id, role: 'CLIENT', qualite: 'DEMANDEUR' }] });
  expect(response.status).toBe(201);
  return response.body as { id: string };
}
const fait = async (procedureId: string, body: object) => {
  const response = await p.AVOCAT.post(`/procedures/${procedureId}/evenements`, body);
  expect(response.status).toBe(201);
  return response.body as { evenement: { id: string; version: number }; echeances: any[] };
};
const jeuDepuisReference = (index: number) => {
  const { version: _version, ...jeu } = reference.jeux[index];
  return jeu;
};

describe('JUD-01 · procédures et exécution', () => {
  it('depuis la première instance, retrouver le jugement, sa notification, l’appel et sa première audience', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire fictive JUD-01');
    const pi = await instance(dossier.id, 'PI/2026/101');
    const jugement = await fait(pi.id, { type: 'DECISION', date: '2026-11-02', libelle: 'Jugement fictif', details: { sens: 'Rejet partiel' } });
    await fait(pi.id, { type: 'NOTIFICATION', date: '2026-11-10', libelle: 'Notification du jugement', lieAId: jugement.evenement.id });
    await fait(pi.id, { type: 'EXPERTISE', date: '2026-06-01', libelle: 'Rapport d’expertise fictif' });

    const appel = await p.AVOCAT.post(`/evenements/${jugement.evenement.id}/recours`, { typeRecours: 'APPEL', niveau: 'APPEL', date: '2026-11-20', juridiction: 'Cour d’appel fictive', referenceJudiciaire: 'CA/2026/55' });
    expect(appel.status).toBe(201);
    expect(appel.body.procedure).toMatchObject({ parentId: pi.id, niveau: 'APPEL', typeRecours: 'APPEL' });
    expect(appel.body.procedure.parties.map((item: any) => item.partieId)).toEqual([cab.client.id]);
    await p.SECRETAIRE.post(`/dossiers/${dossier.id}/audiences`, { procedureId: appel.body.procedure.id, date: '2027-02-10', heure: '10:00' });
    await p.SECRETAIRE.post(`/dossiers/${dossier.id}/audiences`, { procedureId: appel.body.procedure.id, date: '2027-01-12', heure: '09:00' });

    // Parcours : instance de première instance → décision → notification et recours → instance d'appel → première audience.
    const procedures = (await p.AVOCAT.get(`/dossiers/${dossier.id}/procedures`)).body;
    const premiere = procedures.find((item: any) => item.niveau === 'PREMIERE_INSTANCE' && !item.parentId);
    expect(premiere.enfants).toEqual([appel.body.procedure.id]);
    const decision = premiere.evenements.find((item: any) => item.type === 'DECISION');
    const detail = (await p.AVOCAT.get(`/evenements/${decision.id}`)).body;
    expect(detail.libelle).toBe('Jugement fictif');
    expect(detail.lies.find((item: any) => item.type === 'NOTIFICATION')).toMatchObject({ date: '2026-11-10', source: 'SAISIE' });
    const recours = detail.lies.find((item: any) => item.type === 'RECOURS');
    expect(recours.procedureCible).toMatchObject({ id: appel.body.procedure.id, niveau: 'APPEL', referenceJudiciaire: 'CA/2026/55' });
    expect(recours.procedureCible.premiereAudience).toMatchObject({ date: '2027-01-12', heure: '09:00' });

    // Chronologie datée avec source, auteur et date d'enregistrement.
    const chrono = (await p.AVOCAT.get(`/dossiers/${dossier.id}/chronologie`)).body;
    expect(chrono.map((item: any) => `${item.date}:${item.nature}:${item.type}`)).toEqual([
      '2026-01-10:INSTANCE:PREMIERE_INSTANCE', '2026-06-01:EVENEMENT:EXPERTISE', '2026-11-02:EVENEMENT:DECISION', '2026-11-10:EVENEMENT:NOTIFICATION',
      '2026-11-20:INSTANCE:APPEL', '2026-11-20:EVENEMENT:RECOURS', '2027-01-12:AUDIENCE:PROGRAMMEE', '2027-02-10:AUDIENCE:PROGRAMMEE',
    ]);
    expect(chrono.every((item: any) => item.source === 'SAISIE' && item.enregistreLe && item.auteur?.nom)).toBe(true);
    expect(chrono.find((item: any) => item.type === 'DECISION').auteur.nom).toBe('AVOCAT Cabinet P2');
  });

  it('correction versionnée, annulation tracée et contrôle d’accès', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire fictive JUD-01 bis');
    const pi = await instance(dossier.id, 'PI/2026/102');
    const expertise = await fait(pi.id, { type: 'EXPERTISE', date: '2026-05-01', libelle: 'Expertise' });
    const modifie = await p.AVOCAT.patch(`/evenements/${expertise.evenement.id}`, { version: 1, date: '2026-05-03' });
    expect(modifie.body.evenement).toMatchObject({ date: '2026-05-03', version: 2 });
    expect((await p.AVOCAT.patch(`/evenements/${expertise.evenement.id}`, { version: 1, date: '2026-05-04' })).status).toBe(409);
    const annule = await p.AVOCAT.post(`/evenements/${expertise.evenement.id}/annulation`, { motif: 'Saisie en double' });
    expect(annule.body.annuleLe).toBeTruthy();
    const chrono = (await p.AVOCAT.get(`/dossiers/${dossier.id}/chronologie`)).body;
    expect(chrono.find((item: any) => item.id === expertise.evenement.id).annule).toBe(true);
    // Une notification se rattache à une décision ou une expertise de ce dossier, pas d'ailleurs.
    expect((await p.AVOCAT.post(`/procedures/${pi.id}/evenements`, { type: 'NOTIFICATION', libelle: 'x', lieAId: '00000000-0000-4000-8000-000000000000' })).status).toBe(400);
    // Le portail client ne voit pas les procédures internes.
    expect((await p.CLIENT.get(`/dossiers/${dossier.id}/procedures`)).status).toBe(404);
  });
});

describe('JUD-02 · délais judiciaires (règles FICTIVES)', () => {
  let echeance: (rows: any[], type: string | null) => any;
  beforeAll(() => {
    echeance = (rows, type) => rows.find(item => item.typeRecours === type);
  });

  it('sans référentiel validé : délai « à vérifier », attribué au responsable et rappelé', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire sans règle');
    const pi = await instance(dossier.id, 'PI/2026/201');
    const decision = await fait(pi.id, { type: 'DECISION', date: '2026-11-02', libelle: 'Jugement' });
    const row = echeance(decision.echeances, null);
    expect(row).toMatchObject({ statut: 'A_VERIFIER', motif: 'REGLE_MANQUANTE', attribueAId: cab.membres.AVOCAT.appartenanceId, date: null });
    const rappel = await ctx.prisma.notification.findFirst({ where: { evenementCle: `echeance:${row.id}:v1`, destinataire: cab.membres.AVOCAT.appartenanceId } });
    expect(rappel).toMatchObject({ canal: 'INTERNE', statut: 'EN_ATTENTE', modele: 'echeance_a_verifier' });
    const miennes = (await p.AVOCAT.get('/echeances?statut=A_VERIFIER&miennes=true')).body;
    expect(miennes.map((item: any) => item.id)).toContain(row.id);
  });

  it('référentiel versionné : brouillon inutilisé, validation par un juriste, jeu figé', async () => {
    const brouillon = await p.ASSOCIE.post('/delais/jeux', jeuDepuisReference(0));
    expect(brouillon.status).toBe(201);
    expect(brouillon.body).toMatchObject({ code: 'FICTIF-TEST', version: 1, statut: 'BROUILLON', fictif: true });
    expect((await p.AVOCAT.post('/delais/jeux', jeuDepuisReference(0))).status).toBe(403);
    const avant = await p.AVOCAT.post('/delais/simulation', { typeRecours: 'APPEL', declencheur: 'NOTIFICATION', dateFait: '2026-11-10', niveau: 'PREMIERE_INSTANCE' });
    expect(avant.body.statut).toBe('A_VERIFIER');

    const valide = await p.ASSOCIE.post(`/delais/jeux/${brouillon.body.id}/validation`, { valideParNom: 'Juriste fictif (tests)', valideReference: 'Validation fictive n° 1' });
    expect(valide.body).toMatchObject({ statut: 'VALIDE', valideParNom: 'Juriste fictif (tests)' });
    const simulation = await p.AVOCAT.post('/delais/simulation', { typeRecours: 'APPEL', declencheur: 'NOTIFICATION', dateFait: '2026-11-10', niveau: 'PREMIERE_INSTANCE' });
    expect(simulation.body).toMatchObject({ statut: 'CALCULEE', calcul: { echeance: '2026-12-10', jeu: { code: 'FICTIF-TEST', version: 1, fictif: true } } });
    // Une règle d'un jeu validé ne se modifie pas (déclencheur SQL) : il faut une nouvelle version.
    const regle = brouillon.body.regles[0];
    await expect(ctx.prisma.regleDelai.update({ where: { id: regle.id }, data: { duree: 99 } })).rejects.toThrow(/nouvelle version/);
  });

  it('calcul explicable, notification manquante puis saisie, validation humaine et revalidation après correction', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire délais');
    const pi = await instance(dossier.id, 'PI/2026/202');
    const decision = await fait(pi.id, { type: 'DECISION', date: '2026-11-02', libelle: 'Jugement' });
    expect(echeance(decision.echeances, 'APPEL')).toMatchObject({ statut: 'A_VERIFIER', motif: 'DATE_NOTIFICATION_MANQUANTE' });
    expect(echeance(decision.echeances, 'RETRACTATION')).toMatchObject({ statut: 'CALCULEE', date: '2026-11-11' });

    const notification = await fait(pi.id, { type: 'NOTIFICATION', date: '2026-11-25', libelle: 'Notification', lieAId: decision.evenement.id });
    const appel = echeance(notification.echeances, 'APPEL');
    expect(appel).toMatchObject({ statut: 'CALCULEE', date: '2026-12-26', dateDepart: '2026-11-25', motif: null, declencheurId: notification.evenement.id });
    expect(appel.calcul.etapes.map((etape: any) => etape.code)).toEqual(['DEPART', 'PREMIER_JOUR_EXCLU', 'AJOUT_JOURS', 'REPORT', 'ECHEANCE']);
    expect(appel.calcul.etapes[3]).toMatchObject({ de: '2026-12-25', motif: 'Jour non ouvré fictif A' });
    expect(appel.calcul.regle).toMatchObject({ code: 'F-APPEL', source: 'Règle fictive F-APPEL' });

    // Validation humaine : avocat seulement ; une date différente exige une justification.
    expect((await p.SECRETAIRE.post(`/echeances/${appel.id}/validation`, { version: appel.version })).status).toBe(403);
    expect((await p.AVOCAT.post(`/echeances/${appel.id}/validation`, { version: appel.version, date: '2026-12-24' })).status).toBe(400);
    const validee = await p.AVOCAT.post(`/echeances/${appel.id}/validation`, { version: appel.version });
    expect(validee.body).toMatchObject({ statut: 'VALIDEE', valideParId: cab.membres.AVOCAT.utilisateurId, date: '2026-12-26' });

    // Correction de la date de notification : le délai est recalculé et doit être revalidé.
    const corrige = await p.AVOCAT.patch(`/evenements/${notification.evenement.id}`, { version: notification.evenement.version, date: '2026-11-10' });
    expect(echeance(corrige.body.echeances, 'APPEL')).toMatchObject({ statut: 'CALCULEE', date: '2026-12-10', valideParId: null });
    const rappel = await ctx.prisma.notification.findFirst({ where: { evenementCle: { startsWith: `echeance:${appel.id}:` }, modele: 'echeance_a_valider', payload: { path: ['contexte'], equals: 'revalidation' } } });
    expect(rappel).not.toBeNull();

    // Délai « à vérifier » levé manuellement : date et justification obligatoires.
    const opposition = (await p.AVOCAT.get(`/dossiers/${dossier.id}/echeances`)).body.find((item: any) => item.typeRecours === 'OPPOSITION');
    expect(opposition.statut).toBe('CALCULEE');
    const nouvelle = await fait(pi.id, { type: 'DECISION', libelle: 'Ordonnance sans date' });
    const aVerifier = echeance(nouvelle.echeances, 'RETRACTATION');
    expect(aVerifier).toMatchObject({ statut: 'A_VERIFIER', motif: 'DATE_DECISION_MANQUANTE' });
    expect((await p.AVOCAT.post(`/echeances/${aVerifier.id}/validation`, { version: aVerifier.version })).status).toBe(400);
    const manuelle = await p.AVOCAT.post(`/echeances/${aVerifier.id}/validation`, { version: aVerifier.version, date: '2026-12-20', justification: 'Date de l’ordonnance vérifiée au greffe (fictif)' });
    expect(manuelle.body).toMatchObject({ statut: 'VALIDEE', date: '2026-12-20' });
    expect(manuelle.body.calcul.correction.justification).toMatch(/greffe/);

    // Le recours exercé clôt le délai correspondant.
    await p.AVOCAT.post(`/evenements/${decision.evenement.id}/recours`, { typeRecours: 'APPEL', niveau: 'APPEL', date: '2026-12-01' });
    const apres = (await p.AVOCAT.get(`/dossiers/${dossier.id}/echeances`)).body.find((item: any) => item.id === appel.id);
    expect(apres.statut).toBe('FAITE');
  });

  it('changement de règle, saisie rétroactive et fin de mois (jeux de référence approuvés, fictifs)', async () => {
    const v2 = await p.ASSOCIE.post('/delais/jeux', jeuDepuisReference(1));
    expect(v2.body.version).toBe(2);
    await p.ASSOCIE.post(`/delais/jeux/${v2.body.id}/validation`, { valideParNom: 'Juriste fictif (tests)', valideReference: 'Validation fictive n° 2' });

    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire changement de règle');
    const pi = await instance(dossier.id, 'PI/2026/203');
    const recente = await fait(pi.id, { type: 'DECISION', date: '2026-12-30', libelle: 'Jugement récent' });
    const apresChangement = await fait(pi.id, { type: 'NOTIFICATION', date: '2027-01-05', libelle: 'Notification', lieAId: recente.evenement.id });
    expect(echeance(apresChangement.echeances, 'APPEL')).toMatchObject({ date: '2027-01-20', calcul: { regle: { code: 'F-APPEL-2027' }, jeu: { version: 2 } } });

    // Saisie aujourd'hui d'une notification passée : la règle en vigueur à la date de la notification s'applique.
    const ancienne = await fait(pi.id, { type: 'DECISION', date: '2026-12-01', libelle: 'Jugement plus ancien' });
    const retro = await fait(pi.id, { type: 'NOTIFICATION', date: '2026-12-20', libelle: 'Notification saisie après coup', lieAId: ancienne.evenement.id });
    expect(echeance(retro.echeances, 'APPEL')).toMatchObject({ date: '2027-01-19', calcul: { regle: { code: 'F-APPEL' }, jeu: { version: 1 } } });

    // Fin de mois puis reports (dimanche, jour non ouvré) sur une décision d'appel.
    const ca = await instance(dossier.id, 'CA/2027/9', 'APPEL', pi.id);
    const arret = await fait(ca.id, { type: 'DECISION', date: '2027-01-20', libelle: 'Arrêt fictif' });
    const notifArret = await fait(ca.id, { type: 'NOTIFICATION', date: '2027-01-31', libelle: 'Notification de l’arrêt', lieAId: arret.evenement.id });
    const cassation = echeance(notifArret.echeances, 'CASSATION');
    expect(cassation.date).toBe('2027-03-02');
    expect(cassation.calcul.etapes.map((etape: any) => etape.code)).toEqual(['DEPART', 'PREMIER_JOUR_EXCLU', 'AJOUT_MOIS', 'FIN_DE_MOIS', 'REPORT', 'REPORT', 'ECHEANCE']);
  });
});

describe('JUD-03 · suivi externe (simulateur, données fictives)', () => {
  it('deux synchronisations identiques, un changement, une interruption et une reprise', async () => {
    const simulateur = ctx.app.get(SimulateurMahakim);
    simulateur.reinitialiser();
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire suivie');
    const pi = await instance(dossier.id, 'PI/2026/777');
    const requete = { reference: 'PI/2026/777', tribunal: 'Tribunal fictif de Ville A' };
    simulateur.definir(requete, [
      { cle: 'A1', type: 'AUDIENCE', date: '2027-03-15', heure: '09:00', libelle: 'Audience fictive', details: { salle: 'Salle 2' } },
      { cle: 'D0', type: 'DECISION', date: '2026-10-01', libelle: 'Jugement avant dire droit (fictif)' },
    ]);
    const audience = (await p.SECRETAIRE.post(`/dossiers/${dossier.id}/audiences`, { procedureId: pi.id, date: '2027-03-01', heure: '09:00', responsableId: cab.membres.AVOCAT.appartenanceId })).body.audience;

    expect((await p.AVOCAT.get('/suivi/source')).body).toMatchObject({ mode: 'simulateur', active: true, donneesFictives: true });
    expect((await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi`, {})).body).toMatchObject({ reference: 'PI/2026/777', actif: true, fraicheur: 'JAMAIS' });
    const synchroniser = async () => (await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/synchronisation`)).body;

    const premiere = await synchroniser();
    expect(premiere.journal).toMatchObject({ resultat: 'NOUVEAUTES', nouveaux: 2, divergences: 1 });
    const seconde = await synchroniser();
    expect(seconde.journal).toMatchObject({ resultat: 'INCHANGE', nouveaux: 0, inchanges: 2, divergences: 0 });
    expect(seconde.suivi).toMatchObject({ fraicheur: 'A_JOUR', ageMinutes: 0, echecsConsecutifs: 0 });
    expect(await ctx.prisma.evenementJudiciaire.count({ where: { procedureId: pi.id, source: 'MAHAKIM' } })).toBe(2);

    // Changement côté source : rien n'est écrasé, un écart est mis en file une seule fois.
    simulateur.definir(requete, [
      { cle: 'A1', type: 'AUDIENCE', date: '2027-03-22', heure: '09:00', libelle: 'Audience fictive', details: { salle: 'Salle 2' } },
      { cle: 'D0', type: 'DECISION', date: '2026-10-01', libelle: 'Jugement avant dire droit (fictif)' },
    ]);
    expect((await synchroniser()).journal).toMatchObject({ resultat: 'NOUVEAUTES', nouveaux: 0, divergences: 1 });
    expect((await synchroniser()).journal).toMatchObject({ resultat: 'INCHANGE', divergences: 0 });
    const observation = await ctx.prisma.evenementJudiciaire.findFirst({ where: { procedureId: pi.id, cleExterne: 'A1' } });
    expect(observation?.date?.toISOString().slice(0, 10)).toBe('2027-03-15');

    // Interruption : délai d'attente dépassé, puis erreur ; reprises progressives ; données et saisie manuelle conservées.
    const dernierSucces = (await p.AVOCAT.get(`/procedures/${pi.id}/suivi`)).body.suivi.dernierSucces;
    simulateur.tomberEnPanne('lenteur');
    const lente = await synchroniser();
    expect(lente.journal).toMatchObject({ resultat: 'ECHEC' });
    expect(lente.journal.erreur).toMatch(/DELAI_DEPASSE/);
    expect(lente.suivi).toMatchObject({ echecsConsecutifs: 1, fraicheur: 'EN_ECHEC', dernierSucces });
    expect(new Date(lente.suivi.prochainEssai).getTime() - Date.now()).toBeGreaterThan(50_000);
    simulateur.tomberEnPanne('erreur');
    const erreur = await synchroniser();
    expect(erreur.suivi.echecsConsecutifs).toBe(2);
    expect(new Date(erreur.suivi.prochainEssai).getTime() - Date.now()).toBeGreaterThan(110_000);
    expect((await p.AVOCAT.post(`/procedures/${pi.id}/evenements`, { type: 'AUTRE', date: '2026-12-01', libelle: 'Saisie manuelle pendant la panne' })).status).toBe(201);

    // Reprise : succès, compteur remis à zéro, aucun doublon.
    const reprise = await synchroniser();
    expect(reprise.journal.resultat).toBe('INCHANGE');
    expect(reprise.suivi).toMatchObject({ echecsConsecutifs: 0, derniereErreur: null, fraicheur: 'A_JOUR' });
    expect(await ctx.prisma.evenementJudiciaire.count({ where: { procedureId: pi.id, source: 'MAHAKIM' } })).toBe(2);
    const journal = (await p.AVOCAT.get(`/procedures/${pi.id}/suivi`)).body.journal;
    expect(journal.map((item: any) => item.resultat)).toEqual(['INCHANGE', 'ECHEC', 'ECHEC', 'INCHANGE', 'NOUVEAUTES', 'INCHANGE', 'NOUVEAUTES']);

    // File de validation : l'avocat traite les écarts ; la secrétaire ne le peut pas.
    const file = (await p.AVOCAT.get(`/divergences?dossierId=${dossier.id}`)).body;
    expect(file.map((item: any) => item.nature).sort()).toEqual(['ECART_AUDIENCE', 'MODIFICATION_EXTERNE']);
    const ecart = file.find((item: any) => item.nature === 'ECART_AUDIENCE');
    expect((await p.SECRETAIRE.post(`/divergences/${ecart.id}/acceptation`, {})).status).toBe(403);
    expect((await p.AVOCAT.post(`/divergences/${ecart.id}/acceptation`, {})).body.audienceId).toBe(audience.id);
    const modification = file.find((item: any) => item.nature === 'MODIFICATION_EXTERNE');
    expect((await p.AVOCAT.post(`/divergences/${modification.id}/acceptation`, { commentaire: 'Vérifié au greffe (fictif)' })).body.audienceId).toBe(audience.id);
    const deplacee = await ctx.prisma.audience.findUniqueOrThrow({ where: { id: audience.id } });
    expect(deplacee.date?.toISOString().slice(0, 10)).toBe('2027-03-22');
    expect(await ctx.prisma.audience.count({ where: { procedureId: pi.id } })).toBe(1);
    const rappels = await ctx.prisma.notification.findMany({ where: { evenementCle: { startsWith: `rappel:audience:${audience.id}:` } } });
    expect(rappels.filter(item => item.statut === 'EN_ATTENTE').map(item => item.evenementCle)).toEqual([`rappel:audience:${audience.id}:2027-03-22`]);
    expect((await p.AVOCAT.post(`/divergences/${ecart.id}/rejet`, {})).status).toBe(409);

    // Désactivation : plus de synchronisation, la saisie manuelle continue.
    expect((await p.SECRETAIRE.delete(`/procedures/${pi.id}/suivi`)).body.actif).toBe(false);
    expect((await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/synchronisation`)).status).toBe(409);
  });

  it('import du résultat copié depuis le portail : aperçu sans écriture, contrôle du numéro, import confirmé, aucun doublon', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire importée');
    const pi = await instance(dossier.id, '1234/8201/2026');
    // Texte FICTIF, dans la forme d'un tableau copié depuis le portail (cellules séparées par des tabulations).
    const texte = [
      'رقم الملف\t1234/8201/2026',
      'المحكمة\tالمحكمة الابتدائية بمدينة وهمية',
      'تاريخ الإجراء\tنوع الإجراء\tالقرار\tتاريخ الجلسة المقبلة',
      '12/10/2026\tجلسة\tتأخير لجلسة\t16/11/2026',
      '16/11/2026\tجلسة\tإجراء خبرة\t18/01/2027',
    ].join('\n');

    const apercu = await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import/apercu`, { texte });
    expect(apercu.status).toBe(200);
    expect(apercu.body).toMatchObject({ reference: '1234/8201/2026', correspondance: true, tribunal: 'المحكمة الابتدائية بمدينة وهمية' });
    expect(apercu.body.elements.map((item: any) => item.cle)).toEqual(['AUDIENCE:2026-10-12:1', 'AUTRE:2026-10-12:1', 'AUDIENCE:2026-11-16:1', 'EXPERTISE:2026-11-16:1', 'AUDIENCE:2027-01-18:1']);
    expect(await ctx.prisma.evenementJudiciaire.count({ where: { procedureId: pi.id } })).toBe(0);

    // Sans confirmation, ou avec le résultat d'un autre dossier : rien n'est importé.
    expect((await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import`, { texte })).status).toBe(400);
    const autre = await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import`, { texte: texte.replace('1234/8201/2026', '999/8201/2026'), confirme: true });
    expect(autre.status).toBe(409);
    expect(autre.body.erreur.code).toBe('REFERENCE_DIFFERENTE');
    expect((await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import`, { texte: 'لا توجد نتائج', confirme: true })).status).toBe(400);

    const importe = await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import`, { texte, confirme: true });
    expect(importe.status).toBe(200);
    expect(importe.body.journal).toMatchObject({ origine: 'IMPORT_MANUEL', resultat: 'NOUVEAUTES', nouveaux: 5, divergences: 1, declenchePar: cab.membres.SECRETAIRE.utilisateurId });
    // Le premier import rattache l'instance au portail sans activer la vérification automatique.
    expect(importe.body.suivi).toMatchObject({ reference: '1234/8201/2026', actif: false, fraicheur: 'A_JOUR' });
    expect(await ctx.prisma.evenementJudiciaire.count({ where: { procedureId: pi.id, source: 'MAHAKIM' } })).toBe(5);
    const ecart = (await p.AVOCAT.get(`/divergences?dossierId=${dossier.id}`)).body;
    expect(ecart).toHaveLength(1);
    expect(ecart[0]).toMatchObject({ nature: 'ECART_AUDIENCE', valeurExterne: { date: '2027-01-18' } });

    // Le même texte collé une seconde fois : rien de nouveau, aucun doublon, aucune alerte (l'avocat est devant l'écran).
    const encore = await p.SECRETAIRE.post(`/procedures/${pi.id}/suivi/import`, { texte, confirme: true });
    expect(encore.body.journal).toMatchObject({ resultat: 'INCHANGE', nouveaux: 0, inchanges: 5, divergences: 0 });
    expect(await ctx.prisma.evenementJudiciaire.count({ where: { procedureId: pi.id, source: 'MAHAKIM' } })).toBe(5);
    expect(await ctx.prisma.notification.count({ where: { evenementCle: { startsWith: `mahakim:${importe.body.suivi.id}:` } } })).toBe(0);

    // Vérification automatique du worker qui trouve du nouveau : le responsable du dossier est prévenu.
    const automatique = await ctx.app.get(SynchroService).synchroniser(importe.body.suivi.id);
    expect(automatique).toMatchObject({ origine: 'AUTOMATIQUE', resultat: 'NOUVEAUTES' });
    const alertes = await ctx.prisma.notification.findMany({ where: { evenementCle: `mahakim:${importe.body.suivi.id}:${automatique.id}` } });
    expect(alertes.map(item => [item.modele, item.canal, item.destinataireType])).toEqual([['nouveaute_mahakim', 'INTERNE', 'MEMBRE']]);
    const suivi = (await p.AVOCAT.get(`/procedures/${pi.id}/suivi`)).body;
    expect(suivi.journal.map((item: any) => item.origine)).toEqual(['AUTOMATIQUE', 'IMPORT_MANUEL', 'IMPORT_MANUEL']);
  });
});

describe('COM-01 · notifications', () => {
  const fournisseur = () => ctx.app.get(FournisseurSimule);
  const service = () => ctx.app.get(NotificationsService);
  const rendreDu = (where: object) => ctx.prisma.notification.updateMany({ where, data: { planifieeLe: new Date(Date.now() - 1000) } });
  const rappel = (corps: object, signature?: string) => {
    const brut = JSON.stringify(corps);
    return request(ctx.server).post('/api/v1/notifications/rappels/simule').set('Content-Type', 'application/json').set('X-Avocium-Signature', signature ?? signerRappel(brut, SECRET)).send(brut);
  };
  let dossierId: string;

  beforeAll(async () => {
    await ctx.prisma.partie.update({ where: { id: cab.client.id }, data: { email: 'client.fictif@exemple.test' } });
    expect((await p.ASSOCIE.put('/notifications/configuration', { canaux: { EMAIL: true, WHATSAPP: false }, envoi: {}, rappel: { joursAvant: 1, heure: '09:00' } })).status).toBe(200);
    expect((await p.ASSOCIE.post('/modeles-messages', { code: 'rappel_audience', canal: 'EMAIL', corps: 'Bonjour {{destinataire.nom}}, {{dossier.notesInternes}}' })).status).toBe(400);
    const modele = await p.ASSOCIE.post('/modeles-messages', { code: 'rappel_audience', canal: 'EMAIL', langue: 'ar', sujet: 'تذكير بجلسة {{dossier.reference}}', corps: 'السيد(ة) {{destinataire.nom}}، جلسة ملفكم {{dossier.reference}} يوم {{audience.date}} على الساعة {{audience.heure}} — {{cabinet.nom}}' });
    expect(modele.body).toMatchObject({ statut: 'BROUILLON', version: 1 });
    expect((await p.ASSOCIE.post(`/modeles-messages/${modele.body.id}/validation`)).body.statut).toBe('VALIDE');
    expect((await p.AVOCAT.put(`/parties/${cab.client.id}/preference-contact`, { canaux: ['EMAIL'], langue: 'ar' })).body.canaux).toEqual(['EMAIL']);
    dossierId = (await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire notifications')).id;
  });

  it('un renvoi annule le rappel précédent ; un échec fournisseur reste visible et relançable', async () => {
    const audience = (await p.SECRETAIRE.post(`/dossiers/${dossierId}/audiences`, { date: '2027-01-14', heure: '09:30', responsableId: cab.membres.AVOCAT.appartenanceId })).body.audience;
    expect((await p.AVOCAT.post(`/dossiers/${dossierId}/publications`, { type: 'AUDIENCE', partieId: cab.client.id, audienceId: audience.id })).status).toBe(201);
    await p.AVOCAT.post(`/dossiers/${dossierId}/publications`, { type: 'AUDIENCE', partieId: cab.client.id, audienceId: audience.id });
    const premiers = await ctx.prisma.notification.findMany({ where: { evenementCle: `rappel:audience:${audience.id}:2027-01-14` }, orderBy: { canal: 'asc' } });
    // Dédoublonnage : un message par canal et destinataire, même après deux publications ; veille 09:00 heure de Casablanca (UTC+1).
    expect(premiers.map(item => `${item.canal}:${item.destinataireType}`)).toEqual(['INTERNE:MEMBRE', 'EMAIL:PARTIE']);
    expect(premiers.every(item => item.planifieeLe.toISOString() === '2027-01-13T08:00:00.000Z')).toBe(true);

    const renvoi = await p.AVOCAT.post(`/audiences/${audience.id}/renvoi`, { version: audience.version, resultat: 'Renvoi (fictif)', renvoi: { date: '2027-01-28', heure: '10:00' } }, cleIdem());
    expect(renvoi.status).toBe(201);
    const annules = await ctx.prisma.notification.findMany({ where: { id: { in: premiers.map(item => item.id) } } });
    expect(annules.every(item => item.statut === 'ANNULEE')).toBe(true);
    const journalAnnule = (await p.AVOCAT.get(`/notifications/${premiers[0].id}`)).body.journal;
    expect(journalAnnule.map((item: any) => item.statut)).toEqual(['EN_ATTENTE', 'ANNULEE']);
    expect(journalAnnule[1].detail).toBe('Audience renvoyée');
    const suivants = await ctx.prisma.notification.findMany({ where: { evenementCle: `rappel:audience:${renvoi.body.suivante.id}:2027-01-28` } });
    expect(suivants.map(item => item.canal).sort()).toEqual(['EMAIL', 'INTERNE']);
    const email = suivants.find(item => item.canal === 'EMAIL')!;

    // Échec du fournisseur : trois tentatives avec reprises progressives, puis échec visible.
    fournisseur().panne(3);
    for (let tentative = 1; tentative <= 3; tentative++) {
      await rendreDu({ id: email.id });
      await service().traiterFile();
    }
    const echec = (await p.SECRETAIRE.get(`/notifications?statut=ECHEC&dossierId=${dossierId}`)).body.donnees;
    expect(echec.map((item: any) => item.id)).toContain(email.id);
    expect(echec.find((item: any) => item.id === email.id)).toMatchObject({ tentatives: 3, derniereErreur: expect.stringMatching(/indisponible/) });

    // Relance par la secrétaire du dossier, puis envoi.
    expect((await p.SECRETAIRE.post(`/notifications/${email.id}/relance`)).body).toMatchObject({ statut: 'EN_ATTENTE', tentatives: 0 });
    await service().traiterFile();
    const envoyee = (await p.AVOCAT.get(`/notifications/${email.id}`)).body;
    expect(envoyee).toMatchObject({ statut: 'ENVOYEE', modeleVersion: 1 });
    const message = fournisseur().envoyes.find(item => item.notificationId === email.id)!;
    expect(message.adresse).toBe('client.fictif@exemple.test');
    expect(message.corps).toContain('2027');
    expect(message.sujet).toContain('D-');

    // Rappels signés du fournisseur : statut appliqué, rejeu sans doublon, signature contrôlée, pas de retour en arrière.
    const livre = await rappel({ evenementId: 'evt-1', fournisseurId: envoyee.fournisseurId, statut: 'DELIVREE' });
    expect(livre.body).toMatchObject({ traite: true });
    expect((await rappel({ evenementId: 'evt-1', fournisseurId: envoyee.fournisseurId, statut: 'DELIVREE' })).body).toMatchObject({ rejoue: true });
    expect((await rappel({ evenementId: 'evt-2', fournisseurId: envoyee.fournisseurId, statut: 'LUE' }, 't=1,v1=' + '0'.repeat(64))).status).toBe(401);
    await rappel({ evenementId: 'evt-3', fournisseurId: envoyee.fournisseurId, statut: 'LUE' });
    await rappel({ evenementId: 'evt-4', fournisseurId: envoyee.fournisseurId, statut: 'DELIVREE' });
    const final = (await p.AVOCAT.get(`/notifications/${email.id}`)).body;
    expect(final.statut).toBe('LUE');
    expect(final.journal.filter((item: any) => item.origine === 'FOURNISSEUR').length).toBe(3);
  });

  it('envoi manuel selon la configuration du cabinet, annulation, boîte interne', async () => {
    await p.ASSOCIE.put('/notifications/configuration', { canaux: { EMAIL: true, WHATSAPP: false }, envoi: { rappel_audience: 'MANUEL' }, rappel: { joursAvant: 1, heure: '09:00' } });
    expect((await p.AVOCAT.put('/notifications/configuration', { canaux: { EMAIL: false, WHATSAPP: false }, envoi: {}, rappel: { joursAvant: 1, heure: '09:00' } })).status).toBe(403);
    const audience = (await p.SECRETAIRE.post(`/dossiers/${dossierId}/audiences`, { date: '2027-01-21', heure: '11:00', responsableId: cab.membres.AVOCAT.appartenanceId })).body.audience;
    await p.AVOCAT.post(`/dossiers/${dossierId}/publications`, { type: 'AUDIENCE', partieId: cab.client.id, audienceId: audience.id });
    const email = await ctx.prisma.notification.findFirstOrThrow({ where: { evenementCle: `rappel:audience:${audience.id}:2027-01-21`, canal: 'EMAIL' } });
    expect(email.statut).toBe('A_VALIDER');
    await rendreDu({ id: email.id });
    await service().traiterFile();
    expect((await ctx.prisma.notification.findUniqueOrThrow({ where: { id: email.id } })).statut).toBe('A_VALIDER');
    expect((await p.AVOCAT.post(`/notifications/${email.id}/envoi`)).body.statut).toBe('EN_ATTENTE');
    expect((await p.AVOCAT.post(`/notifications/${email.id}/annulation`)).body.statut).toBe('ANNULEE');
    expect((await p.AVOCAT.post(`/notifications/${email.id}/relance`)).status).toBe(409);

    // Les messages internes dus arrivent dans la boîte du responsable.
    await rendreDu({ evenementCle: `rappel:audience:${audience.id}:2027-01-21`, canal: 'INTERNE' });
    await service().traiterFile();
    const boite = (await p.AVOCAT.get('/notifications/miennes')).body;
    expect(boite.some((item: any) => item.evenementCle === `rappel:audience:${audience.id}:2027-01-21`)).toBe(true);
    await p.ASSOCIE.put('/notifications/configuration', { canaux: { EMAIL: true, WHATSAPP: false }, envoi: {}, rappel: { joursAvant: 1, heure: '09:00' } });
  });
});

describe('COM-02 · portail client', () => {
  it('deux clients d’une même affaire reçoivent des pièces différentes ; la révocation coupe la consultation et le téléchargement suivants', async () => {
    const dossier = await ouvrirDossier(p.SECRETAIRE, cab, 'Affaire à deux clients');
    await p.AVOCAT.patch(`/dossiers/${dossier.id}`, { version: dossier.version, description: 'NOTE INTERNE CONFIDENTIELLE FICTIVE' });
    const clientB = await p.AVOCAT.post(`/dossiers/${dossier.id}/parties`, { nouvelle: { type: 'PHYSIQUE', nom: 'Cliente B fictive' }, role: 'CLIENT', qualite: 'DEMANDEUR' });
    const partieB = clientB.body.partieId as string;

    // Invitation du client B : expirable, révocable, liée au client représenté.
    expect((await p.SECRETAIRE.post('/portail/invitations', { email: 'b@exemple.test', partieIds: [partieB] })).status).toBe(403);
    const tag = Date.now();
    const revoquee = await p.AVOCAT.post('/portail/invitations', { email: `revoquee.${tag}@exemple.test`, partieIds: [partieB] });
    await p.AVOCAT.delete(`/portail/invitations/${revoquee.body.id}`);
    const accepter = (jeton: string, nom: string) => request(ctx.server).post('/api/v1/auth/invitations/acceptation').send({ jeton, nom, motDePasse: 'Mot-de-passe-client-fictif-2026' });
    expect((await accepter(revoquee.body.jeton, 'Xavier fictif')).status).toBe(410);
    const expiree = await p.AVOCAT.post('/portail/invitations', { email: `expiree.${tag}@exemple.test`, partieIds: [partieB], dureeHeures: 1 });
    await ctx.prisma.invitation.update({ where: { id: expiree.body.id }, data: { expireLe: new Date(Date.now() - 1000) } });
    expect((await accepter(expiree.body.jeton, 'Xavier fictif')).status).toBe(410);
    const invitation = await p.AVOCAT.post('/portail/invitations', { email: `cliente.b.${tag}@exemple.test`, partieIds: [partieB] });
    expect(invitation.status).toBe(201);
    expect((await accepter(invitation.body.jeton, 'Cliente B fictive')).status).toBe(200);
    const B = await connecter(ctx.server, `cliente.b.${tag}@exemple.test`, 'Mot-de-passe-client-fictif-2026');
    const A = p.CLIENT;

    // Pièces différentes pour chacun, état et audience publiés explicitement.
    const depot = async (titre: string) => (await p.AVOCAT.upload(`/dossiers/${dossier.id}/documents`, { titre }, pdf(titre), `${titre}.pdf`)).body.version.id as string;
    const pieceA = await depot('piece-pour-A');
    const pieceB = await depot('piece-pour-B');
    await depot('note-interne');
    await ctx.documents.analyserEnAttente();
    expect((await p.AVOCAT.post(`/documents/versions/${pieceA}/publications`, { partieId: cab.client.id })).status).toBe(201);
    expect((await p.AVOCAT.post(`/documents/versions/${pieceB}/publications`, { partieId: partieB })).status).toBe(201);
    await p.AVOCAT.post(`/dossiers/${dossier.id}/publications`, { type: 'STATUT', partieId: cab.client.id, message: 'Le dossier est en cours d’instruction.' });
    const audience = (await p.SECRETAIRE.post(`/dossiers/${dossier.id}/audiences`, { date: '2027-02-02', heure: '09:00' })).body.audience;
    for (const partieId of [cab.client.id, partieB]) await p.AVOCAT.post(`/dossiers/${dossier.id}/publications`, { type: 'AUDIENCE', partieId, audienceId: audience.id });

    const vueA = (await A.get(`/portail/dossiers/${dossier.id}`)).body;
    const vueB = (await B.get(`/portail/dossiers/${dossier.id}`)).body;
    expect(vueA.pieces.map((item: any) => item.versionId)).toEqual([pieceA]);
    expect(vueB.pieces.map((item: any) => item.versionId)).toEqual([pieceB]);
    expect(vueA.statuts[0]).toMatchObject({ message: 'Le dossier est en cours d’instruction.' });
    expect(vueB.statuts).toEqual([]);
    expect(vueA.audiences.map((item: any) => item.date)).toEqual(['2027-02-02']);
    // Aucune note interne, ni dans le portail ni dans les routes internes lues par un client.
    expect(JSON.stringify(vueA)).not.toContain('NOTE INTERNE');
    expect((await A.get(`/dossiers/${dossier.id}`)).body.description).toBeNull();
    expect((await A.get('/portail/dossiers')).body.find((item: any) => item.id === dossier.id).statut).toMatchObject({ message: 'Le dossier est en cours d’instruction.' });

    expect((await A.get(`/documents/versions/${pieceA}/contenu`)).status).toBe(200);
    expect((await A.get(`/documents/versions/${pieceB}/contenu`)).status).toBe(404);
    expect((await B.get(`/documents/versions/${pieceA}/contenu`)).status).toBe(404);

    // Dépôt par le client : quarantaine, visible du cabinet, pas de l'autre client.
    const envoi = await A.upload(`/portail/dossiers/${dossier.id}/documents`, { titre: 'Justificatif du client A' }, pdf('justificatif'), 'justificatif.pdf');
    expect(envoi.status).toBe(201);
    expect(envoi.body.statut).toBe('QUARANTAINE');
    expect((await A.get(`/portail/dossiers/${dossier.id}`)).body.depots.map((item: any) => item.versionId)).toEqual([envoi.body.versionId]);
    expect((await B.get(`/portail/dossiers/${dossier.id}`)).body.depots).toEqual([]);
    expect((await p.AVOCAT.get(`/dossiers/${dossier.id}/documents`)).body.some((item: any) => item.titre === 'Justificatif du client A')).toBe(true);
    expect((await p.AVOCAT.get('/portail/dossiers')).status).toBe(403);

    // Révocation : le rattachement du client A est retiré, la consultation et le téléchargement suivants sont refusés.
    expect((await p.AVOCAT.delete(`/portail/acces/${cab.membres.CLIENT.appartenanceId}/parties/${cab.client.id}`)).status).toBe(204);
    expect((await A.get(`/portail/dossiers/${dossier.id}`)).status).toBe(404);
    expect((await A.get(`/documents/versions/${pieceA}/contenu`)).status).toBe(404);
    expect((await B.get(`/documents/versions/${pieceB}/contenu`)).status).toBe(200);

    // Révocation complète du compte B : sessions fermées immédiatement.
    const comptes = (await p.AVOCAT.get('/portail/acces')).body.comptes;
    const compteB = comptes.find((item: any) => item.parties.some((partie: any) => partie.id === partieB));
    expect((await p.AVOCAT.post(`/portail/acces/${compteB.appartenanceId}/revocation`)).body.actif).toBe(false);
    expect((await B.get(`/portail/dossiers/${dossier.id}`)).status).toBe(401);
    expect((await B.get(`/documents/versions/${pieceB}/contenu`)).status).toBe(401);

    // Le compte A retrouve l'accès quand le cabinet le rattache de nouveau (état initial des autres tests).
    await ctx.prisma.accesClient.create({ data: { cabinetId: cab.cabinet.id, appartenanceId: cab.membres.CLIENT.appartenanceId, partieId: cab.client.id } });
  });

  it('un membre du cabinet invité au portail ne change pas de rôle', async () => {
    const invitation = await p.ASSOCIE.post('/portail/invitations', { email: cab.membres.AVOCAT.email, partieIds: [cab.client.id] });
    const accepte = await request(ctx.server).post('/api/v1/auth/invitations/acceptation').send({ jeton: invitation.body.jeton, nom: 'Xavier fictif', motDePasse: 'Mot-de-passe-client-fictif-2026' });
    expect(accepte.status).toBe(409);
    expect((await ctx.prisma.appartenance.findUniqueOrThrow({ where: { id: cab.membres.AVOCAT.appartenanceId } })).role).toBe('AVOCAT');
  });
});

