import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { logger } from './common/logger';
import { DocumentsService } from './documents/documents.service';
import { SynchroService } from './mahakim/synchro.service';
import { NotificationsService } from './notifications/notifications.service';

/**
 * Worker : analyse antivirus des pièces en quarantaine (SOC-01), file des notifications (COM-01)
 * et synchronisation des suivis judiciaires arrivés à échéance (JUD-03).
 * Sans prestataire configuré, les messages externes passent en échec visible et relançable, jamais perdus.
 */
async function tick(documents: DocumentsService, notifications: NotificationsService, synchro: SynchroService) {
  const scanned = await documents.analyserEnAttente();
  const envois = await notifications.traiterFile();
  const suivis = await synchro.passage();
  if (scanned || envois.traitees || suivis) logger.info('worker_passage', { piecesAnalysees: scanned, notifications: envois, suivis });
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const documents = app.get(DocumentsService);
  const notifications = app.get(NotificationsService);
  const synchro = app.get(SynchroService);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  logger.info('worker_demarre');
  while (!stopping) {
    try { await tick(documents, notifications, synchro); } catch (error) { logger.error('worker_erreur', { type: (error as Error).constructor.name }); }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  await app.close();
}

main();
