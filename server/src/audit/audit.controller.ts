import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../common/prisma.service';
import { Zod } from '../common/validation';

const filtres = z.object({
  page: z.coerce.number().int().min(1).default(1),
  taille: z.coerce.number().int().min(1).max(200).default(50),
  action: z.string().max(60).optional(),
  objetId: z.string().max(60).optional(),
});

/** Consultation du journal d'audit, réservée à l'associé habilité (SEC-05). */
@Controller('audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  @Get()
  async lister(@Acteur() actor: Actor, @Query(new Zod(filtres)) params: z.infer<typeof filtres>) {
    await this.access.exiger(actor, 'audit.lire');
    const where = { cabinetId: actor.cabinetId, ...(params.action ? { action: params.action } : {}), ...(params.objetId ? { objetId: params.objetId } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.evenementAudit.findMany({ where, orderBy: { id: 'desc' }, skip: (params.page - 1) * params.taille, take: params.taille }),
      this.prisma.evenementAudit.count({ where }),
    ]);
    return { donnees: rows.map(row => ({ ...row, id: row.id.toString() })), page: params.page, taille: params.taille, total };
  }
}
