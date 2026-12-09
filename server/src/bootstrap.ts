import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { config } from './config';
import { logger } from './common/logger';

/** Construit l'application (partagé par main.ts et les tests d'intégration). */
export async function createApp() {
  const cfg = config();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ['error', 'warn'] });
  const express = app.getHttpAdapter().getInstance();
  express.set('trust proxy', cfg.secureCookies ? 1 : false);
  // Les montants en centimes (BigInt) sont sérialisés en nombres entiers.
  express.set('json replacer', (_key: string, value: unknown) => (typeof value === 'bigint' ? Number(value) : value));
  app.use(helmet());
  app.use(cookieParser());
  // Corps volumineux autorisé seulement pour la reprise de données (pièces encodées).
  app.use('/api/v1/imports', json({ limit: '200mb' }));
  // Rappels des fournisseurs (COM-01) : corps brut conservé pour vérifier la signature HMAC.
  app.use('/api/v1/notifications/rappels', json({ limit: '64kb', verify: (request, _response, buffer) => { (request as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); } }));
  app.use(json({ limit: '1mb' }));
  app.enableCors({ origin: cfg.APP_ORIGIN, credentials: true, allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'] });
  // Journal d'accès sans paramètres de requête, sans corps ni cookies (SEC-04).
  app.use((request: Request, response: Response, next: NextFunction) => {
    const start = Date.now();
    response.on('finish', () => logger.info('requete', { methode: request.method, route: request.path, statut: response.statusCode, ms: Date.now() - start, utilisateur: (request as any).actor?.utilisateurId }));
    next();
  });
  app.setGlobalPrefix('api/v1');
  return app;
}
