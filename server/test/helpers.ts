import type { INestApplication } from '@nestjs/common';
import type { Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { hashPassword } from '../src/auth/password';
import { totp, totpStep } from '../src/auth/totp';
import { createApp } from '../src/bootstrap';
import { Faults } from '../src/common/faults';
import { PrismaService } from '../src/common/prisma.service';
import { DocumentsService } from '../src/documents/documents.service';

export const PASSWORD = 'Mot-de-passe-fictif-2026!';
const secrets = new Map<string, string>();
const lastSteps = new Map<string, number>();

/**
 * Code TOTP pour une nouvelle connexion du même compte. Le serveur refuse un code déjà accepté (anti-rejeu) :
 * on prend le premier pas admis (courant ± 1) qui n'a pas encore servi, et on attend le suivant au besoin.
 */
export const secretMfa = (email: string) => secrets.get(email);

export async function codeFrais(email: string, secret: string) {
  for (;;) {
    const now = Date.now();
    const current = totpStep(now);
    const last = lastSteps.get(email) ?? -Infinity;
    const drift = [-1, 0, 1].find(value => current + value > last);
    if (drift !== undefined) {
      lastSteps.set(email, current + drift);
      return totp(secret, now + drift * 30_000);
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

export async function bootstrap() {
  const app = await createApp();
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    faults: app.get(Faults),
    documents: app.get(DocumentsService),
    server: app.getHttpServer(),
  };
}
export type Ctx = Awaited<ReturnType<typeof bootstrap>>;

export const ROLES: Role[] = ['ASSOCIE', 'AVOCAT', 'SECRETAIRE', 'COMPTABLE', 'CLIENT', 'ADMIN'];

/** Cabinet fictif avec un compte par profil (et un second avocat). */
export async function cabinetFictif(prisma: PrismaService, nom: string) {
  const tag = randomUUID().slice(0, 8);
  const cabinet = await prisma.cabinet.create({ data: { nom: `${nom} ${tag}` } });
  const passwordHash = await hashPassword(PASSWORD);
  const membres = {} as Record<Role | 'AVOCAT2', { email: string; appartenanceId: string; utilisateurId: string }>;
  for (const role of [...ROLES, 'AVOCAT2'] as const) {
    const email = `${role.toLowerCase()}.${tag}@exemple.test`;
    const user = await prisma.utilisateur.create({ data: { email, nom: `${role} ${nom}`, passwordHash } });
    const appartenance = await prisma.appartenance.create({ data: { cabinetId: cabinet.id, utilisateurId: user.id, role: role === 'AVOCAT2' ? 'AVOCAT' : role } });
    membres[role] = { email, appartenanceId: appartenance.id, utilisateurId: user.id };
  }
  const client = await prisma.partie.create({ data: { cabinetId: cabinet.id, type: 'PHYSIQUE', nom: `Client fictif ${tag}`, identifiant: `CIN-${tag}` } });
  await prisma.accesClient.create({ data: { cabinetId: cabinet.id, appartenanceId: membres.CLIENT.appartenanceId, partieId: client.id } });
  return { cabinet, membres, client };
}
export type Cabinet = Awaited<ReturnType<typeof cabinetFictif>>;

/** Session authentifiée (un « poste ») : cookie conservé, jeton CSRF ajouté aux mutations, MFA traitée. */
export async function connecter(server: any, email: string, password = PASSWORD) {
  const agent = request.agent(server);
  const login = await agent.post('/api/v1/auth/connexion').send({ email, motDePasse: password });
  if (login.status !== 200) throw new Error(`Connexion impossible (${login.status}) : ${JSON.stringify(login.body)}`);
  let csrf: string = login.body.csrfToken;
  if (login.body.etatMfa === 'A_ENROLER') {
    const enrol = await agent.post('/api/v1/auth/mfa/enrolement').set('X-CSRF-Token', csrf);
    secrets.set(email, enrol.body.secret);
    const activation = await agent.post('/api/v1/auth/mfa/activation').set('X-CSRF-Token', csrf).send({ code: await codeFrais(email, enrol.body.secret) });
    csrf = activation.body.csrfToken;
  } else if (login.body.etatMfa === 'A_VERIFIER') {
    const verification = await agent.post('/api/v1/auth/mfa/verification').set('X-CSRF-Token', csrf).send({ code: await codeFrais(email, secrets.get(email)!) });
    csrf = verification.body.csrfToken;
  }
  return poste(agent, csrf);
}

export function poste(agent: ReturnType<typeof request.agent>, csrf: string) {
  return {
    agent,
    csrf,
    get: (url: string) => agent.get('/api/v1' + url),
    post: (url: string, body?: object, key?: string) => {
      const call = agent.post('/api/v1' + url).set('X-CSRF-Token', csrf);
      if (key) call.set('Idempotency-Key', key);
      return body ? call.send(body) : call;
    },
    patch: (url: string, body: object) => agent.patch('/api/v1' + url).set('X-CSRF-Token', csrf).send(body),
    put: (url: string, body: object) => agent.put('/api/v1' + url).set('X-CSRF-Token', csrf).send(body),
    delete: (url: string) => agent.delete('/api/v1' + url).set('X-CSRF-Token', csrf),
    upload: (url: string, fields: Record<string, string>, file: Buffer, name: string) => {
      const call = agent.post('/api/v1' + url).set('X-CSRF-Token', csrf);
      for (const [key, value] of Object.entries(fields)) call.field(key, value);
      return call.attach('fichier', file, name);
    },
  };
}
export type Poste = ReturnType<typeof poste>;

export const cleIdem = () => `cle-${randomUUID()}`;

/** Crée un dossier via l'API (ouverture par la secrétaire, avocat désigné). */
export async function ouvrirDossier(secretaire: Poste, cab: Cabinet, objet = 'Recouvrement de créance fictive', avocat: 'AVOCAT' | 'AVOCAT2' = 'AVOCAT') {
  const response = await secretaire.post('/dossiers', {
    objet, ouvertLe: '2026-11-02', avocatAppartenanceId: cab.membres[avocat].appartenanceId,
    parties: [{ partieId: cab.client.id, role: 'CLIENT', qualite: 'DEMANDEUR' }, { nouvelle: { type: 'MORALE', nom: 'Société adverse fictive' }, role: 'ADVERSAIRE', qualite: 'DEFENDEUR' }],
  });
  if (response.status !== 201) throw new Error(`Ouverture impossible : ${JSON.stringify(response.body)}`);
  return response.body as { id: string; reference: string; version: number };
}
