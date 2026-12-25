/**
 * Jeu de données FICTIF pour le développement (cahier §8 : données fictives uniquement).
 * Deux cabinets, un compte par profil, des dossiers, audiences, renvoi, pièce partagée, facture et paiement partiel.
 * Les opérations métier passent par l'API (mêmes contrôles, même journal d'audit qu'en usage réel).
 * Usage : npm run db:seed   — refuse de s'exécuter hors développement ; un cabinet déjà présent n'est pas recréé,
 * il reçoit seulement le référentiel de délais fictif s'il n'en a pas (base créée avant le lot P2).
 */
import 'dotenv/config';
import type { ModeComptage, Niveau, Role, TypeEvenement, UniteDelai } from '@prisma/client';
import request from 'supertest';
import { hashPassword } from '../src/auth/password';
import { createApp } from '../src/bootstrap';
import reference from '../src/delais/jeux-reference.fictifs.json';
import { PrismaService } from '../src/common/prisma.service';
import { DocumentsService } from '../src/documents/documents.service';
import { config } from '../src/config';

if ((process.env.NODE_ENV ?? 'development') !== 'development') throw new Error('Le jeu de données fictif ne se charge qu’en développement.');
process.env.THROTTLE_DISABLED = '1';
process.env.LOG_SILENT ??= '1';

const MOT_DE_PASSE = 'Demo-Avocium-2026!'; // compte fictif local uniquement
const ROLES: Role[] = ['ASSOCIE', 'AVOCAT', 'SECRETAIRE', 'COMPTABLE', 'CLIENT', 'ADMIN'];
const CABINETS = [
  { nom: 'Cabinet fictif Atlas', domaine: 'atlas.exemple.test', ville: 'Ville A' },
  { nom: 'Cabinet fictif Oasis', domaine: 'oasis.exemple.test', ville: 'Ville B' },
];
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% Pièce fictive : ${label}\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n`);

async function main() {
  const app = await createApp();
  await app.init();
  const prisma = app.get(PrismaService);
  const server = app.getHttpServer();
  const passwordHash = await hashPassword(MOT_DE_PASSE);
  const comptes: string[] = [];

  try {
    for (const def of CABINETS) {
      const existant = await prisma.cabinet.findFirst({ where: { nom: def.nom } });
      if (existant) {
        const associe = await prisma.appartenance.findFirst({ where: { cabinetId: existant.id, role: 'ASSOCIE' } });
        const ajoute = associe && !(await prisma.jeuRegles.count({ where: { cabinetId: existant.id } }));
        if (ajoute) await referentielFictif(prisma, existant.id, associe.utilisateurId);
        const mahakim = await dossiersMahakim(prisma, server, existant.id, def.domaine);
        console.log(`${def.nom} : déjà présent${ajoute ? ' — référentiel de délais fictif ajouté' : ''}${mahakim ? ` — ${mahakim}` : ''}${!ajoute && !mahakim ? ', ignoré' : ''}.`);
        continue;
      }
      const cabinet = await prisma.cabinet.create({ data: { nom: def.nom } });
      const membres = {} as Record<Role, { email: string; appartenanceId: string; utilisateurId: string }>;
      for (const role of ROLES) {
        const email = `${role.toLowerCase()}@${def.domaine}`;
        const user = await prisma.utilisateur.create({ data: { email, nom: `${role[0]}${role.slice(1).toLowerCase()} fictif (${def.ville})`, passwordHash } });
        const appartenance = await prisma.appartenance.create({ data: { cabinetId: cabinet.id, utilisateurId: user.id, role } });
        membres[role] = { email, appartenanceId: appartenance.id, utilisateurId: user.id };
        comptes.push(email);
      }
      const client = await prisma.partie.create({ data: { cabinetId: cabinet.id, type: 'PHYSIQUE', nom: `Client fictif ${def.ville}`, identifiant: `FICTIF-${def.ville.slice(-1)}-001`, telephone: '+000 000 000 000' } });
      await prisma.accesClient.create({ data: { cabinetId: cabinet.id, appartenanceId: membres.CLIENT.appartenanceId, partieId: client.id } });

      // Profils sans double authentification : l'ouverture et le suivi passent par l'API.
      const secretaire = await connecter(server, membres.SECRETAIRE.email);
      const avocat = await connecter(server, membres.AVOCAT.email);
      const comptable = await connecter(server, membres.COMPTABLE.email);

      const dossiers = [];
      for (const [index, objet] of ['Recouvrement de créance fictive', 'Litige commercial fictif', 'Bail commercial fictif'].entries()) {
        const response = await secretaire.post('/dossiers', {
          objet, ouvertLe: `2026-1${index}-0${index + 2}`, avocatAppartenanceId: membres.AVOCAT.appartenanceId,
          parties: [{ partieId: client.id, role: 'CLIENT', qualite: 'DEMANDEUR' }, { nouvelle: { type: 'MORALE', nom: `Société adverse fictive ${index + 1}` }, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' }],
        });
        dossiers.push(ok(response, 'ouverture du dossier'));
      }
      const [d1, d2] = dossiers;

      const audience = ok(await secretaire.post(`/dossiers/${d1.id}/audiences`, { date: '2026-12-10', heure: '09:30', tribunal: 'Tribunal de première instance fictif', salle: 'Salle 2', responsableId: membres.AVOCAT.appartenanceId }), 'audience').audience;
      ok(await avocat.post(`/audiences/${audience.id}/renvoi`, { version: audience.version, resultat: 'Renvoi pour production de pièces', renvoi: { date: '2027-01-14', heure: '10:00' } }, `seed-renvoi-${audience.id}`), 'renvoi');
      ok(await secretaire.post(`/dossiers/${d2.id}/audiences`, { date: '2026-12-18', heure: '11:00', tribunal: 'Cour d’appel fictive' }), 'audience');

      const piece = ok(await avocat.upload(`/dossiers/${d1.id}/documents`, { titre: 'Requête introductive (fictive)' }, pdf('requête'), 'requete.pdf'), 'pièce');
      await app.get(DocumentsService).analyserEnAttente();
      ok(await avocat.post(`/documents/versions/${piece.version.id}/publications`, { partieId: client.id }), 'partage au client');

      const facture = ok(await comptable.post(`/dossiers/${d1.id}/factures`, { clientId: client.id, dateEmission: '2026-11-15', lignes: [{ libelle: 'Honoraires — forfait', quantiteMilli: 1000, prixUnitaireCentimes: 300000 }, { libelle: 'Frais de dossier', quantiteMilli: 1000, prixUnitaireCentimes: 50000 }] }), 'facture');
      ok(await comptable.post('/paiements', { clientId: client.id, montantCentimes: 100000, dateEffective: '2026-12-05', mode: 'VIREMENT', affectations: [{ factureId: facture.id, montantCentimes: 100000 }] }, `seed-paiement-${facture.id}`), 'paiement');
      // Lot P2 (développement uniquement) : référentiel de délais FICTIF, instance, jugement notifié → délais calculés à valider.
      {
        await referentielFictif(prisma, cabinet.id, membres.ASSOCIE.utilisateurId);
        const instance = ok(await avocat.post(`/dossiers/${d1.id}/procedures`, { niveau: 'PREMIERE_INSTANCE', juridiction: 'Tribunal de première instance fictif', referenceJudiciaire: `FICTIF/${def.ville.slice(-1)}/2026/1`, ouverteLe: '2026-10-02', parties: [{ partieId: client.id, role: 'CLIENT', qualite: 'DEMANDEUR' }] }), 'instance');
        const jugement = ok(await avocat.post(`/procedures/${instance.id}/evenements`, { type: 'DECISION', date: '2026-11-20', libelle: 'Jugement fictif' }), 'jugement');
        ok(await avocat.post(`/procedures/${instance.id}/evenements`, { type: 'NOTIFICATION', date: '2026-11-27', libelle: 'Notification du jugement (fictive)', lieAId: jugement.evenement.id }), 'notification');
      }
      const mahakim = await dossiersMahakim(prisma, server, cabinet.id, def.domaine);
      console.log(`${def.nom} : 6 comptes, 3 dossiers, 3 audiences, 1 pièce partagée, 1 facture, 1 paiement (et en développement : délais calculés sur règles fictives${mahakim ? `, ${mahakim}` : ''}).`);
    }
  } finally {
    await app.close();
  }
  if (comptes.length) {
    console.log(`\nComptes fictifs (mot de passe local : ${MOT_DE_PASSE}) :\n  ${comptes.join('\n  ')}`);
    console.log('Associé et administrateur : la double authentification est demandée à la première connexion.');
  }
}

/**
 * Dossiers d'essai pour le suivi Mahakim (JUD-03) : FICTIFS, dans la forme des vrais dossiers marocains (numéro
 * « numéro/code/année », juridictions existantes, parties en arabe). Les noms des parties sont inventés et marqués
 * « وهمي ». Avec MAHAKIM_MODE=simulateur, le suivi est activé et le premier dossier est synchronisé : le simulateur
 * renvoie un déroulé d'affaire (dépôt, audiences et renvois, expertise, jugement, notification) qui avance avec le temps.
 * Rien n'est envoyé au portail mahakim.ma. Sans effet si les dossiers existent déjà.
 */
const DOSSIERS_MAHAKIM = [
  { objet: 'نزاع تجاري – تحصيل مستحقات (ملف تجريبي)', client: { type: 'MORALE', nom: 'شركة الواحة للتجهيز (وهمية)' }, adverse: { type: 'MORALE', nom: 'شركة النخيل للتوزيع (وهمية)' },
    niveau: 'PREMIERE_INSTANCE', juridiction: 'المحكمة التجارية بالدار البيضاء', referenceJudiciaire: '1542/8201/2026', ouverteLe: '2026-09-10' },
  { objet: 'دعوى استحقاق عقار (ملف تجريبي)', client: { type: 'PHYSIQUE', nom: 'سعيد العلمي (وهمي)' }, adverse: { type: 'PHYSIQUE', nom: 'حسن البقالي (وهمي)' },
    niveau: 'PREMIERE_INSTANCE', juridiction: 'المحكمة الابتدائية بمكناس', referenceJudiciaire: '329/1201/2026', ouverteLe: '2026-09-22' },
  { objet: 'استئناف حكم تجاري (ملف تجريبي)', client: { type: 'MORALE', nom: 'شركة الأفق للخدمات (وهمية)' }, adverse: { type: 'MORALE', nom: 'شركة المدار للنقل (وهمية)' },
    niveau: 'APPEL', juridiction: 'محكمة الاستئناف التجارية بالدار البيضاء', referenceJudiciaire: '87/8228/2026', ouverteLe: '2026-10-05' },
] as const;

async function dossiersMahakim(prisma: PrismaService, server: any, cabinetId: string, domaine: string) {
  if (await prisma.procedure.findFirst({ where: { cabinetId, referenceJudiciaire: DOSSIERS_MAHAKIM[0].referenceJudiciaire } })) return '';
  const avocatMembre = await prisma.appartenance.findFirst({ where: { cabinetId, role: 'AVOCAT' } });
  if (!avocatMembre) return '';
  const avocat = await connecter(server, `avocat@${domaine}`);
  const simulateur = config().MAHAKIM_MODE === 'simulateur';
  for (const [index, def] of DOSSIERS_MAHAKIM.entries()) {
    const dossier = ok(await avocat.post('/dossiers', {
      objet: def.objet, ouvertLe: def.ouverteLe, avocatAppartenanceId: avocatMembre.id,
      parties: [{ nouvelle: def.client, role: 'CLIENT', qualite: 'DEMANDEUR' }, { nouvelle: def.adverse, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' }],
    }), 'dossier Mahakim');
    const instance = ok(await avocat.post(`/dossiers/${dossier.id}/procedures`, { niveau: def.niveau, juridiction: def.juridiction, referenceJudiciaire: def.referenceJudiciaire, ouverteLe: def.ouverteLe }), 'instance Mahakim');
    const procedureId = instance.procedure?.id ?? instance.id;
    if (!simulateur) continue;
    ok(await avocat.post(`/procedures/${procedureId}/suivi`, {}), 'activation du suivi');
    // Premier dossier synchronisé tout de suite ; les deux autres restent à « تحيين من محاكم » pour l'essai.
    if (index === 0) ok(await avocat.post(`/procedures/${procedureId}/suivi/synchronisation`, {}), 'synchronisation');
  }
  return simulateur ? '3 dossiers d’essai Mahakim suivis par le simulateur' : '3 dossiers d’essai Mahakim (simulateur désactivé : MAHAKIM_MODE=simulateur pour le suivi)';
}

/** Référentiel de délais FICTIF (développement) : marqué fictif et « non validé juridiquement », refusé en recette et production. */
async function referentielFictif(prisma: PrismaService, cabinetId: string, createurId: string) {
  const source = reference.jeux[0];
  const jeu = await prisma.jeuRegles.create({ data: { cabinetId, code: source.code, version: 1, libelle: source.libelle, source: source.source, fictif: true, creeParId: createurId } });
  await prisma.regleDelai.createMany({ data: source.regles.map(regle => ({ ...regle, niveau: regle.niveau as Niveau | null, declencheur: regle.declencheur as TypeEvenement, unite: regle.unite as UniteDelai, comptage: regle.comptage as ModeComptage, cabinetId, jeuId: jeu.id, effetDu: new Date(regle.effetDu + 'T00:00:00Z'), effetAu: null })) });
  await prisma.jourNonOuvre.createMany({ data: source.joursNonOuvres.map(jour => ({ cabinetId, jeuId: jeu.id, date: new Date(jour.date + 'T00:00:00Z'), libelle: jour.libelle })) });
  await prisma.jeuRegles.update({ where: { id: jeu.id }, data: { statut: 'VALIDE', valideParNom: 'AUCUN — données fictives de démonstration', valideReference: 'NON VALIDÉ JURIDIQUEMENT', valideLe: new Date() } });
}

async function connecter(server: any, email: string) {
  const agent = request.agent(server);
  const login = await agent.post('/api/v1/auth/connexion').send({ email, motDePasse: MOT_DE_PASSE });
  if (login.status !== 200 || login.body.etatMfa !== 'OK') throw new Error(`Connexion fictive impossible pour ${email}`);
  const csrf: string = login.body.csrfToken;
  return {
    post: (url: string, body: object, key?: string) => {
      const call = agent.post('/api/v1' + url).set('X-CSRF-Token', csrf);
      if (key) call.set('Idempotency-Key', key);
      return call.send(body);
    },
    upload: (url: string, fields: Record<string, string>, file: Buffer, name: string) => {
      const call = agent.post('/api/v1' + url).set('X-CSRF-Token', csrf);
      for (const [key, value] of Object.entries(fields)) call.field(key, value);
      return call.attach('fichier', file, name);
    },
  };
}

function ok(response: request.Response, what: string) {
  if (response.status >= 300) throw new Error(`Échec (${what}) : ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
}

main().catch(error => { console.error(error); process.exit(1); });
