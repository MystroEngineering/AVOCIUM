import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Acteur, Actor } from '../access/actor';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { uuid, Zod } from '../common/validation';
import { exportSchema } from './analyse';
import { ImportsService } from './imports.service';

const demande = z.object({ export: exportSchema, decisions: z.object({ clients: z.record(z.string(), z.union([z.literal('nouveau'), z.string().uuid()])).default({}) }).default({ clients: {} }) });

/** Reprise des données des navigateurs (SOC-04) : analyse à blanc, import, consultation, annulation du lot. */
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService, private readonly access: AccessService, private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('analyse')
  @HttpCode(200)
  async analyse(@Acteur() actor: Actor, @Body(new Zod(demande)) body: z.infer<typeof demande>) {
    await this.access.exiger(actor, 'import.executer');
    const rapport = await this.imports.analyser(actor, body.export, body.decisions.clients);
    await this.audit.log(actor, { action: 'import.analyse', objetType: 'ImportLot', details: { empreinte: rapport.empreinte, bloquant: rapport.bloquant } });
    return rapport;
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  async importer(@Acteur() actor: Actor, @Body(new Zod(demande)) body: z.infer<typeof demande>) {
    await this.access.exiger(actor, 'import.executer');
    const { lot, rejoue } = await this.imports.importer(actor, body.export, body.decisions.clients);
    return { id: lot.id, statut: lot.statut, rejoue, rapport: lot.rapport };
  }

  @Get(':id')
  async lire(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'import.executer');
    const lot = await this.prisma.importLot.findFirst({ where: { id, cabinetId: actor.cabinetId } });
    if (!lot) throw notFound('Lot d’import');
    return { id: lot.id, statut: lot.statut, sourceId: lot.sourceId, empreinte: lot.empreinte, createdAt: lot.createdAt, termineLe: lot.termineLe, annuleLe: lot.annuleLe, rapport: lot.rapport };
  }

  @Delete(':id')
  async annuler(@Acteur() actor: Actor, @Param('id', new Zod(uuid)) id: string) {
    await this.access.exiger(actor, 'import.executer');
    return this.imports.annuler(actor, id);
  }
}
