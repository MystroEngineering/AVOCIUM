import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { PrismaService } from './common/prisma.service';
import { logger } from './common/logger';
import { DocumentsService } from './documents/documents.service';

/**
 * Worker (SOC-01) : analyse antivirus des pièces en quarantaine et traitement de la file de notifications.
 * Les canaux externes (courriel, WhatsApp) restent désactivés tant qu'aucun prestataire n'est configuré (COM-01) :
 * les messages passent en ECHEC visible et relançable, jamais perdus.
 */
async function tick(prisma: PrismaService, documents: DocumentsService) {
  const scanned = await documents.analyserEnAttente();
  const batch = await prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string; canal: string }[]>`
      SELECT id, canal FROM "Notification" WHERE statut = 'EN_ATTENTE' AND "planifieeLe" <= now()
      ORDER BY "planifieeLe" LIMIT 50 FOR UPDATE SKIP LOCKED`;
    for (const row of rows) {
      if (row.canal === 'INTERNE') await tx.notification.update({ where: { id: row.id }, data: { statut: 'ENVOYEE', envoyeeLe: new Date(), tentatives: { increment: 1 } } });
      else await tx.notification.update({ where: { id: row.id }, data: { statut: 'ECHEC', derniereErreur: 'Prestataire non configuré', tentatives: { increment: 1 } } });
    }
    return rows.length;
  });
  if (scanned || batch) logger.info('worker_passage', { piecesAnalysees: scanned, notifications: batch });
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const documents = app.get(DocumentsService);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  logger.info('worker_demarre');
  while (!stopping) {
    try { await tick(prisma, documents); } catch (error) { logger.error('worker_erreur', { type: (error as Error).constructor.name }); }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  await app.close();
}

main();
