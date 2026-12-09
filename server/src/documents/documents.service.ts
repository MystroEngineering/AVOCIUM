import { Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor';
import { AuditService } from '../audit/audit.service';
import { config } from '../config';
import { sha256 } from '../common/crypto';
import { ApiError } from '../common/errors';
import { logger } from '../common/logger';
import { PrismaService, Tx } from '../common/prisma.service';
import { checkFile, cleanName } from './file-check';
import { scan } from './scanner';
import { StorageService } from './storage.service';

/** Cycle de vie d'une pièce (SEC-03) : quarantaine → analyse → disponible | rejetée ; retrait tracé. */
@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly audit: AuditService) {}

  /** Dépose une nouvelle version en quarantaine. Le fichier est écrit avant la transaction et supprimé si elle échoue. */
  async deposer(actor: Partial<Actor> & { cabinetId: string }, documentId: string, originalName: string, content: Buffer, tx?: Tx, expectedSha?: string) {
    if (content.length > config().UPLOAD_MAX_BYTES) throw new ApiError(413, 'FICHIER_TROP_VOLUMINEUX', 'Fichier trop volumineux.');
    const name = cleanName(originalName);
    const checked = checkFile(name, content);
    if (!checked.ok) throw new ApiError(415, 'TYPE_REFUSE', checked.raison);
    const digest = sha256(content);
    if (expectedSha && expectedSha !== digest) throw new ApiError(422, 'EMPREINTE_DIFFERENTE', 'L’empreinte de la pièce ne correspond pas.');
    const internal = await this.storage.put(content);
    const write = async (client: Tx) => {
      const last = await client.documentVersion.findFirst({ where: { documentId }, orderBy: { numero: 'desc' }, select: { numero: true } });
      const version = await client.documentVersion.create({
        data: { cabinetId: actor.cabinetId, documentId, numero: (last?.numero ?? 0) + 1, nomOriginal: name, nomInterne: internal, mime: checked.mime, taille: content.length, sha256: digest, deposeParId: actor.utilisateurId },
      });
      await this.audit.log(actor, { action: 'document.depot', objetType: 'DocumentVersion', objetId: version.id, details: { documentId, taille: content.length, sha256: digest } }, client);
      return version;
    };
    try {
      return tx ? await write(tx) : await this.prisma.$transaction(write);
    } catch (error) {
      await this.storage.remove(internal);
      throw error;
    }
  }

  /** Analyse les versions en quarantaine (appelé par le worker). */
  async analyserEnAttente(limit = 20) {
    const pending = await this.prisma.documentVersion.findMany({ where: { statut: 'QUARANTAINE' }, orderBy: { createdAt: 'asc' }, take: limit });
    let traitees = 0;
    for (const version of pending) {
      try {
        const content = await this.storage.get(version.nomInterne);
        const intact = sha256(content) === version.sha256;
        const result = intact ? await scan(content) : { sain: false, detail: 'empreinte_alteree' };
        await this.prisma.documentVersion.update({
          where: { id: version.id },
          data: result.sain ? { statut: 'DISPONIBLE', analyse: result.detail, valideeLe: new Date() } : { statut: 'REJETE', analyse: result.detail },
        });
        if (!result.sain) await this.storage.remove(version.nomInterne);
        await this.audit.log({ cabinetId: version.cabinetId }, { action: result.sain ? 'document.valide' : 'document.rejete', objetType: 'DocumentVersion', objetId: version.id, resultat: result.sain ? 'OK' : 'REFUSE', details: { analyse: result.detail } });
        traitees++;
      } catch (error) {
        // La pièce reste en quarantaine ; nouvelle tentative au prochain passage.
        logger.warn('analyse_echec', { versionId: version.id, type: (error as Error).constructor.name });
      }
    }
    return traitees;
  }
}
