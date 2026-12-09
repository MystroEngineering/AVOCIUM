import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { SessionService } from '../auth/session.service';
import { randomToken, sha256 } from '../common/crypto';
import { forbidden, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { uuid, Zod } from '../common/validation';

const invitation = z.object({ email: z.string().trim().toLowerCase().email().max(254), role: z.nativeEnum(Role), dureeHeures: z.number().int().min(1).max(168).default(72) });
const reinitialisation = z.object({ motif: z.string().trim().min(10).max(500) });

/** Gestion des comptes (SEC-01). L'administration technique n'a pas accès au fond des affaires. */
@Controller('utilisateurs')
export class UsersController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly sessions: SessionService, private readonly audit: AuditService) {}

  @Get()
  async lister(@Acteur() actor: Actor) {
    await this.access.exiger(actor, 'utilisateur.gerer');
    const rows = await this.prisma.appartenance.findMany({ where: { cabinetId: actor.cabinetId }, include: { utilisateur: true }, orderBy: { createdAt: 'asc' } });
    return rows.map(row => ({ appartenanceId: row.id, utilisateurId: row.utilisateurId, nom: row.utilisateur.nom, email: row.utilisateur.email, role: row.role, actif: row.actif, mfaActive: row.utilisateur.mfaActive }));
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('invitations')
  async inviter(@Acteur() actor: Actor, @Body(new Zod(invitation)) body: z.infer<typeof invitation>) {
    await this.access.exiger(actor, 'utilisateur.gerer');
    if (body.role === 'ADMIN' && actor.role !== 'ADMIN') throw forbidden('Seule l’administration technique invite un administrateur.');
    const jeton = randomToken();
    const row = await this.prisma.invitation.create({
      data: { cabinetId: actor.cabinetId, email: body.email, role: body.role, tokenHash: sha256(jeton), expireLe: new Date(Date.now() + body.dureeHeures * 3_600_000), creeParId: actor.utilisateurId },
    });
    await this.audit.log(actor, { action: 'utilisateur.invitation', objetType: 'Invitation', objetId: row.id, details: { role: body.role, dureeHeures: body.dureeHeures } });
    // Le jeton n'est renvoyé qu'une fois ; l'envoi par courriel passera par la file de notifications (COM-01).
    return { id: row.id, email: row.email, role: row.role, expireLe: row.expireLe, jeton };
  }

  @Delete('invitations/:id')
  @HttpCode(204)
  async revoquerInvitation(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'utilisateur.gerer');
    const updated = await this.prisma.invitation.updateMany({ where: { id, cabinetId: actor.cabinetId, accepteeLe: null, revoqueeLe: null }, data: { revoqueeLe: new Date() } });
    if (!updated.count) throw notFound('Invitation');
    await this.audit.log(actor, { action: 'utilisateur.invitation.revoquee', objetType: 'Invitation', objetId: id });
  }

  /** Désactivation : l'appartenance est coupée et toutes ses sessions sont révoquées immédiatement. */
  @Post(':appartenanceId/desactivation')
  @HttpCode(200)
  async desactiver(@Acteur() actor: Actor, @Param('appartenanceId', new Zod(uuid)) appartenanceId: string) {
    await this.access.exiger(actor, 'utilisateur.gerer');
    const target = await this.prisma.appartenance.findFirst({ where: { id: appartenanceId, cabinetId: actor.cabinetId } });
    if (!target) throw notFound('Membre');
    if (target.id === actor.appartenanceId) throw forbidden('Impossible de désactiver son propre accès.');
    await this.prisma.$transaction(async tx => {
      await tx.appartenance.update({ where: { id: target.id }, data: { actif: false } });
      await tx.affectation.updateMany({ where: { appartenanceId: target.id, fin: null }, data: { fin: new Date() } });
      await tx.session.updateMany({ where: { appartenanceId: target.id, revoqueeLe: null }, data: { revoqueeLe: new Date() } });
      await this.audit.log(actor, { action: 'utilisateur.desactivation', objetType: 'Appartenance', objetId: target.id }, tx);
    });
    return { appartenanceId: target.id, actif: false };
  }

  /** Procédure de récupération MFA : motif obligatoire, sessions révoquées, opération auditée. */
  @Post(':appartenanceId/mfa/reinitialisation')
  @HttpCode(200)
  async reinitialiserMfa(@Acteur() actor: Actor, @Param('appartenanceId', new Zod(uuid)) appartenanceId: string, @Body(new Zod(reinitialisation)) body: z.infer<typeof reinitialisation>) {
    await this.access.exiger(actor, 'utilisateur.gerer');
    const target = await this.prisma.appartenance.findFirst({ where: { id: appartenanceId, cabinetId: actor.cabinetId } });
    if (!target) throw notFound('Membre');
    if (target.utilisateurId === actor.utilisateurId) throw forbidden('La réinitialisation doit être faite par une autre personne habilitée.');
    await this.prisma.utilisateur.update({ where: { id: target.utilisateurId }, data: { mfaActive: false, mfaSecretEnc: null, mfaDernierPas: null, recoveryHashes: [] } });
    await this.sessions.revokeForUser(target.utilisateurId);
    await this.audit.log(actor, { action: 'utilisateur.mfa.reinitialisation', objetType: 'Utilisateur', objetId: target.utilisateurId, details: { motif: body.motif } });
    return { utilisateurId: target.utilisateurId, mfaActive: false };
  }
}
