import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { forbidden, notFound } from '../common/errors';
import { PrismaService, Tx } from '../common/prisma.service';
import type { Actor } from './actor';
import { Action, CATEGORIE_FINANCE, portee, Portee } from './policy';

/**
 * Application de la matrice côté serveur (SEC-02) : listes, compteurs, recherches, exports et
 * téléchargements passent tous par dossierWhere()/dossier(). Un dossier hors périmètre de lecture
 * répond 404 (pas de fuite d'existence) ; lisible mais action refusée → 403.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async exiger(actor: Actor, action: Action): Promise<Portee> {
    const scope = portee(actor.role, action);
    if (!scope) {
      await this.audit.log(actor, { action, objetType: 'Autorisation', resultat: 'REFUSE' });
      throw forbidden();
    }
    return scope;
  }

  peut(actor: Actor, action: Action) {
    return Boolean(portee(actor.role, action));
  }

  /** Filtre Prisma des dossiers accessibles pour une action donnée. */
  async dossierWhere(actor: Actor, action: Action): Promise<Prisma.DossierWhereInput> {
    const scope = await this.exiger(actor, action);
    return this.whereFor(actor, scope);
  }

  /** Publications actives destinées aux parties que représente le compte client. */
  async publicationsClient(actor: Actor, tx?: Tx) {
    const client = tx ?? this.prisma;
    const parties = (await client.accesClient.findMany({ where: { appartenanceId: actor.appartenanceId }, select: { partieId: true } })).map(row => row.partieId);
    return client.publication.findMany({ where: { cabinetId: actor.cabinetId, partieId: { in: parties }, retireLe: null }, select: { dossierId: true, audienceId: true, versionId: true, partieId: true } });
  }

  private async whereFor(actor: Actor, scope: Portee, tx?: Tx): Promise<Prisma.DossierWhereInput> {
    if (scope === 'cabinet') return { cabinetId: actor.cabinetId };
    if (scope === 'affecte') return { cabinetId: actor.cabinetId, affectations: { some: { appartenanceId: actor.appartenanceId, fin: null } } };
    // Client : seuls les dossiers où un élément a été explicitement publié pour lui.
    const publications = await this.publicationsClient(actor, tx);
    return { cabinetId: actor.cabinetId, id: { in: [...new Set(publications.map(row => row.dossierId))] } };
  }

  /** Charge un dossier pour une action : 404 s'il n'est pas lisible, 403 si l'action n'est pas permise. */
  async dossier(actor: Actor, action: Action, dossierId: string, tx?: Tx) {
    const client = tx ?? this.prisma;
    const readScope = portee(actor.role, 'dossier.lire');
    const readable = readScope && (await client.dossier.findFirst({ where: { AND: [{ id: dossierId }, await this.whereFor(actor, readScope, tx)] } }));
    if (!readable) {
      await this.audit.log(actor, { action, objetType: 'Dossier', objetId: dossierId, resultat: 'REFUSE' });
      throw notFound('Dossier');
    }
    const scope = portee(actor.role, action);
    const allowed = scope && (await client.dossier.count({ where: { AND: [{ id: dossierId }, await this.whereFor(actor, scope, tx)] } }));
    if (!allowed) {
      await this.audit.log(actor, { action, objetType: 'Dossier', objetId: dossierId, resultat: 'REFUSE' });
      throw forbidden();
    }
    return readable;
  }

  /** Restriction documentaire supplémentaire : la comptabilité ne voit que les justificatifs financiers. */
  documentWhere(actor: Actor): Prisma.DocumentWhereInput {
    return actor.role === 'COMPTABLE' ? { categorie: CATEGORIE_FINANCE } : {};
  }
}
