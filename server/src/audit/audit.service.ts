import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Actor } from '../access/actor';
import { redact } from '../common/logger';
import { PrismaService, Tx } from '../common/prisma.service';

export interface AuditEntry {
  action: string;
  objetType: string;
  objetId?: string | null;
  resultat?: 'OK' | 'REFUSE' | 'ECHEC';
  details?: Record<string, unknown>;
}

/** Journal d'audit (SEC-05) : acteur, cabinet, action, objet, résultat, horodatage. Insertion seule. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(actor: Partial<Actor> | null, entry: AuditEntry, tx?: Tx) {
    const client = tx ?? this.prisma;
    await client.evenementAudit.create({
      data: {
        cabinetId: actor?.cabinetId ?? null,
        acteurId: actor?.utilisateurId ?? null,
        ip: actor?.ip ?? null,
        action: entry.action,
        objetType: entry.objetType,
        objetId: entry.objetId ?? null,
        resultat: entry.resultat ?? 'OK',
        details: entry.details ? (redact(entry.details) as Prisma.InputJsonValue) : undefined,
      },
    });
  }
}
