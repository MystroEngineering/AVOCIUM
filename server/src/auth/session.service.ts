import { Injectable } from '@nestjs/common';
import type { EtatMfa } from '@prisma/client';
import type { Response } from 'express';
import { config } from '../config';
import { randomToken, sha256 } from '../common/crypto';
import { PrismaService } from '../common/prisma.service';

/**
 * Sessions côté serveur (SEC-01) : seul le haché du jeton est stocké ; expiration d'inactivité
 * et absolue ; rotation à la connexion et après vérification MFA ; révocation immédiate.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  static cookieName() {
    return config().secureCookies ? '__Host-avocium_session' : 'avocium_session';
  }

  async create(utilisateurId: string, appartenance: { id: string; cabinetId: string } | null, etatMfa: EtatMfa) {
    const token = randomToken();
    const session = await this.prisma.session.create({
      data: {
        tokenHash: sha256(token),
        utilisateurId,
        cabinetId: appartenance?.cabinetId,
        appartenanceId: appartenance?.id,
        csrfToken: randomToken(24),
        etatMfa,
        expireLe: new Date(Date.now() + config().SESSION_ABSOLUTE_MINUTES * 60_000),
      },
    });
    return { token, session };
  }

  async resolve(token: string | undefined) {
    if (!token) return null;
    const session = await this.prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { utilisateur: true } });
    const now = Date.now();
    if (!session || session.revoqueeLe || session.expireLe.getTime() <= now || !session.utilisateur.actif) return null;
    if (session.vueLe.getTime() + config().SESSION_IDLE_MINUTES * 60_000 <= now) {
      await this.revoke(session.id);
      return null;
    }
    const appartenance = session.appartenanceId
      ? await this.prisma.appartenance.findFirst({ where: { id: session.appartenanceId, actif: true } })
      : null;
    if (session.appartenanceId && !appartenance) return null;
    if (now - session.vueLe.getTime() > 60_000) await this.prisma.session.update({ where: { id: session.id }, data: { vueLe: new Date() } });
    return { session, appartenance };
  }

  /** Nouvelle session (nouveau jeton, nouveau jeton CSRF) et révocation de l'ancienne. */
  async rotate(sessionId: string, etatMfa: EtatMfa) {
    const old = await this.prisma.session.update({ where: { id: sessionId }, data: { revoqueeLe: new Date() } });
    const appartenance = old.appartenanceId && old.cabinetId ? { id: old.appartenanceId, cabinetId: old.cabinetId } : null;
    return this.create(old.utilisateurId, appartenance, etatMfa);
  }

  revoke(sessionId: string) {
    return this.prisma.session.updateMany({ where: { id: sessionId, revoqueeLe: null }, data: { revoqueeLe: new Date() } });
  }

  revokeForUser(utilisateurId: string, appartenanceId?: string) {
    return this.prisma.session.updateMany({ where: { utilisateurId, revoqueeLe: null, ...(appartenanceId ? { appartenanceId } : {}) }, data: { revoqueeLe: new Date() } });
  }

  setCookie(response: Response, token: string) {
    response.cookie(SessionService.cookieName(), token, {
      httpOnly: true,
      secure: config().secureCookies,
      sameSite: 'strict',
      path: '/',
      maxAge: config().SESSION_ABSOLUTE_MINUTES * 60_000,
    });
  }

  clearCookie(response: Response) {
    response.clearCookie(SessionService.cookieName(), { httpOnly: true, secure: config().secureCookies, sameSite: 'strict', path: '/' });
  }
}
