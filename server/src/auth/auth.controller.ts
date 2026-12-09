import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ROLES_PRIVILEGIES } from '../access/policy';
import { AuditService } from '../audit/audit.service';
import { config } from '../config';
import { decryptText, encryptText, randomToken, sha256 } from '../common/crypto';
import { ApiError, conflict, invalid } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { Zod } from '../common/validation';
import { EtapeMfa, Public } from './auth.guard';
import { hashPassword, PASSWORD_MIN, verifyPassword } from './password';
import { SessionService } from './session.service';
import { matchTotp, newTotpSecret, otpauthUri } from './totp';

const MAX_ECHECS = 5;
const BLOCAGE_MINUTES = 15;

const connexion = z.object({ email: z.string().trim().toLowerCase().email().max(254), motDePasse: z.string().min(1).max(256), cabinetId: z.string().uuid().optional() });
const codeMfa = z.object({ code: z.string().regex(/^\d{6}$/).optional(), codeSecours: z.string().min(8).max(64).optional() }).refine(value => value.code || value.codeSecours, 'code ou codeSecours requis');
const acceptation = z.object({ jeton: z.string().min(20).max(200), nom: z.string().trim().min(2).max(120), motDePasse: z.string().min(PASSWORD_MIN).max(256) });

@Controller('auth')
export class AuthController {
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionService, private readonly audit: AuditService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('connexion')
  @HttpCode(200)
  async connexion(@Body(new Zod(connexion)) body: z.infer<typeof connexion>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const user = await this.prisma.utilisateur.findFirst({ where: { email: { equals: body.email, mode: 'insensitive' } }, include: { appartenances: { where: { actif: true } } } });
    if (user?.bloqueJusqua && user.bloqueJusqua > new Date()) {
      await this.audit.log({ utilisateurId: user.id, ip: request.ip }, { action: 'auth.connexion', objetType: 'Utilisateur', objetId: user.id, resultat: 'REFUSE', details: { raison: 'compte_bloque' } });
      throw new ApiError(429, 'COMPTE_BLOQUE', 'Trop de tentatives. Réessayez plus tard.');
    }
    const valid = await verifyPassword(user?.passwordHash ?? null, body.motDePasse);
    if (!user || !valid || !user.actif) {
      if (user) {
        const echecs = user.echecsConnexion + 1;
        await this.prisma.utilisateur.update({
          where: { id: user.id },
          data: { echecsConnexion: echecs >= MAX_ECHECS ? 0 : echecs, bloqueJusqua: echecs >= MAX_ECHECS ? new Date(Date.now() + BLOCAGE_MINUTES * 60_000) : undefined },
        });
      }
      await this.audit.log({ utilisateurId: user?.id, ip: request.ip }, { action: 'auth.connexion', objetType: 'Utilisateur', objetId: user?.id, resultat: 'REFUSE' });
      throw new ApiError(401, 'IDENTIFIANTS_INVALIDES', 'Identifiants invalides.');
    }

    const memberships = user.appartenances;
    const appartenance = body.cabinetId ? memberships.find(item => item.cabinetId === body.cabinetId) : memberships.length === 1 ? memberships[0] : undefined;
    if (!appartenance) {
      if (!memberships.length) throw new ApiError(403, 'AUCUN_CABINET', 'Ce compte n’a accès à aucun cabinet.');
      const cabinets = await this.prisma.cabinet.findMany({ where: { id: { in: memberships.map(item => item.cabinetId) } }, select: { id: true, nom: true } });
      throw conflict('CHOIX_CABINET', 'Choisissez un cabinet.', { cabinets });
    }

    const privileged = ROLES_PRIVILEGIES.includes(appartenance.role);
    const etatMfa = user.mfaActive ? 'A_VERIFIER' : privileged ? 'A_ENROLER' : 'OK';
    await this.prisma.utilisateur.update({ where: { id: user.id }, data: { echecsConnexion: 0, bloqueJusqua: null } });
    const { token, session } = await this.sessions.create(user.id, appartenance, etatMfa);
    this.sessions.setCookie(response, token);
    await this.audit.log({ utilisateurId: user.id, cabinetId: appartenance.cabinetId, ip: request.ip }, { action: 'auth.connexion', objetType: 'Session', objetId: session.id });
    return { utilisateur: { id: user.id, nom: user.nom, email: user.email }, cabinetId: appartenance.cabinetId, role: appartenance.role, etatMfa, csrfToken: session.csrfToken };
  }

  @EtapeMfa()
  @Post('deconnexion')
  @HttpCode(204)
  async deconnexion(@Req() request: any, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(request.session.id);
    this.sessions.clearCookie(response);
    await this.audit.log({ utilisateurId: request.session.utilisateurId, cabinetId: request.session.cabinetId }, { action: 'auth.deconnexion', objetType: 'Session', objetId: request.session.id });
  }

  @EtapeMfa()
  @Get('moi')
  async moi(@Req() request: any) {
    const session = request.session;
    const user = await this.prisma.utilisateur.findUniqueOrThrow({ where: { id: session.utilisateurId } });
    return { utilisateur: { id: user.id, nom: user.nom, email: user.email, mfaActive: user.mfaActive }, cabinetId: session.cabinetId, role: request.actor?.role, etatMfa: session.etatMfa, csrfToken: session.csrfToken };
  }

  /** Étape 1 de l'enrôlement : génère un secret (stocké chiffré, inactif tant qu'il n'est pas confirmé). */
  @EtapeMfa()
  @Post('mfa/enrolement')
  @HttpCode(200)
  async enrolement(@Req() request: any) {
    const user = await this.prisma.utilisateur.findUniqueOrThrow({ where: { id: request.session.utilisateurId } });
    if (user.mfaActive) throw conflict('MFA_DEJA_ACTIVE', 'La vérification en deux étapes est déjà active.');
    const secret = newTotpSecret();
    await this.prisma.utilisateur.update({ where: { id: user.id }, data: { mfaSecretEnc: encryptText(secret, config().APP_ENCRYPTION_KEY) } });
    return { secret, otpauth: otpauthUri(secret, user.email) };
  }

  /** Étape 2 : confirmation par un code ; renvoie les codes de secours (affichés une seule fois). */
  @EtapeMfa()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/activation')
  @HttpCode(200)
  async activation(@Body(new Zod(z.object({ code: z.string().regex(/^\d{6}$/) }))) body: { code: string }, @Req() request: any, @Res({ passthrough: true }) response: Response) {
    const user = await this.prisma.utilisateur.findUniqueOrThrow({ where: { id: request.session.utilisateurId } });
    if (user.mfaActive || !user.mfaSecretEnc) throw conflict('MFA_ETAT', 'Commencez par l’enrôlement.');
    const step = matchTotp(decryptText(user.mfaSecretEnc, config().APP_ENCRYPTION_KEY), body.code);
    if (step === null) throw invalid('Code incorrect.');
    const codes = Array.from({ length: 10 }, () => randomToken(9));
    await this.prisma.utilisateur.update({ where: { id: user.id }, data: { mfaActive: true, mfaDernierPas: step, recoveryHashes: codes.map(code => sha256(code)) } });
    const { token, session } = await this.sessions.rotate(request.session.id, 'OK');
    this.sessions.setCookie(response, token);
    await this.audit.log({ utilisateurId: user.id, cabinetId: session.cabinetId ?? undefined }, { action: 'auth.mfa.activation', objetType: 'Utilisateur', objetId: user.id });
    return { codesSecours: codes, csrfToken: session.csrfToken };
  }

  @EtapeMfa()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/verification')
  @HttpCode(200)
  async verification(@Body(new Zod(codeMfa)) body: z.infer<typeof codeMfa>, @Req() request: any, @Res({ passthrough: true }) response: Response) {
    const user = await this.prisma.utilisateur.findUniqueOrThrow({ where: { id: request.session.utilisateurId } });
    if (!user.mfaActive || !user.mfaSecretEnc) throw conflict('MFA_ETAT', 'Vérification en deux étapes non activée.');
    const actor = { utilisateurId: user.id, cabinetId: request.session.cabinetId ?? undefined, ip: request.ip };
    let ok = false;
    let motif = 'code_incorrect';
    if (body.code) {
      const step = matchTotp(decryptText(user.mfaSecretEnc, config().APP_ENCRYPTION_KEY), body.code);
      if (step !== null) {
        // Anti-rejeu : le pas n'est consommé que s'il est postérieur au dernier pas accepté. La condition est
        // évaluée par la base au moment de l'écriture : deux envois simultanés du même code ne passent pas tous les deux.
        const claimed = await this.prisma.utilisateur.updateMany({ where: { id: user.id, OR: [{ mfaDernierPas: null }, { mfaDernierPas: { lt: step } }] }, data: { mfaDernierPas: step } });
        ok = claimed.count === 1;
        if (!ok) motif = 'code_deja_utilise';
      }
    } else if (body.codeSecours) {
      const hashed = sha256(body.codeSecours);
      // Même principe : la suppression n'aboutit que si le code est encore présent au moment de l'écriture.
      const claimed = await this.prisma.utilisateur.updateMany({ where: { id: user.id, recoveryHashes: { has: hashed } }, data: { recoveryHashes: user.recoveryHashes.filter(item => item !== hashed) } });
      if (claimed.count === 1) {
        await this.audit.log(actor, { action: 'auth.mfa.code_secours', objetType: 'Utilisateur', objetId: user.id, details: { restants: user.recoveryHashes.length - 1 } });
        ok = true;
      }
    }
    if (!ok) {
      await this.audit.log(actor, { action: 'auth.mfa.verification', objetType: 'Utilisateur', objetId: user.id, resultat: 'REFUSE', details: { motif } });
      throw invalid(motif === 'code_deja_utilise' ? 'Ce code a déjà été utilisé. Attendez le code suivant.' : 'Code incorrect.');
    }
    const { token, session } = await this.sessions.rotate(request.session.id, 'OK');
    this.sessions.setCookie(response, token);
    await this.audit.log(actor, { action: 'auth.mfa.verification', objetType: 'Session', objetId: session.id });
    return { csrfToken: session.csrfToken };
  }

  /** Acceptation d'une invitation à durée limitée : crée le compte ou rattache un compte existant. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('invitations/acceptation')
  @HttpCode(200)
  async accepter(@Body(new Zod(acceptation)) body: z.infer<typeof acceptation>) {
    const invitation = await this.prisma.invitation.findUnique({ where: { tokenHash: sha256(body.jeton) } });
    if (!invitation || invitation.accepteeLe || invitation.revoqueeLe || invitation.expireLe <= new Date()) {
      throw new ApiError(410, 'INVITATION_INVALIDE', 'Invitation expirée, révoquée ou déjà utilisée.');
    }
    const result = await this.prisma.$transaction(async tx => {
      const marked = await tx.invitation.updateMany({ where: { id: invitation.id, accepteeLe: null }, data: { accepteeLe: new Date() } });
      if (!marked.count) throw new ApiError(410, 'INVITATION_INVALIDE', 'Invitation déjà utilisée.');
      const existing = await tx.utilisateur.findFirst({ where: { email: { equals: invitation.email, mode: 'insensitive' } } });
      const user = existing ?? (await tx.utilisateur.create({ data: { email: invitation.email.toLowerCase(), nom: body.nom, passwordHash: await hashPassword(body.motDePasse) } }));
      // Un compte déjà membre du cabinet avec un autre rôle ne change pas de rôle par une invitation (ex. : un associé invité au portail).
      const actuelle = await tx.appartenance.findUnique({ where: { cabinetId_utilisateurId: { cabinetId: invitation.cabinetId, utilisateurId: user.id } } });
      if (actuelle?.actif && actuelle.role !== invitation.role) throw new ApiError(409, 'DEJA_MEMBRE', 'Ce compte est déjà membre du cabinet avec un autre rôle.');
      const appartenance = await tx.appartenance.upsert({
        where: { cabinetId_utilisateurId: { cabinetId: invitation.cabinetId, utilisateurId: user.id } },
        update: { role: invitation.role, actif: true },
        create: { cabinetId: invitation.cabinetId, utilisateurId: user.id, role: invitation.role },
      });
      // Portail (COM-02) : rattachement aux clients représentés, limités aux parties du cabinet.
      if (invitation.role === 'CLIENT' && invitation.partieIds.length) {
        const parties = await tx.partie.findMany({ where: { id: { in: invitation.partieIds }, cabinetId: invitation.cabinetId }, select: { id: true } });
        await tx.accesClient.createMany({ data: parties.map(partie => ({ cabinetId: invitation.cabinetId, appartenanceId: appartenance.id, partieId: partie.id })), skipDuplicates: true });
      }
      await this.audit.log({ utilisateurId: user.id, cabinetId: invitation.cabinetId }, { action: 'auth.invitation.acceptee', objetType: 'Invitation', objetId: invitation.id, details: { role: invitation.role, compteExistant: Boolean(existing) } }, tx);
      return { utilisateurId: user.id, appartenanceId: appartenance.id };
    });
    return result;
  }
}
