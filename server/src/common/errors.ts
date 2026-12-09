import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { logger } from './logger';

/**
 * Format d'erreur unique de l'API (SOC-03) :
 * { "erreur": { "code": "CONFLIT_VERSION", "message": "...", "details": {...} } }
 */
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly details?: unknown) {
    super(message);
  }
}

export const notFound = (what = 'Ressource') => new ApiError(404, 'INTROUVABLE', `${what} introuvable.`);
export const forbidden = (message = 'Action non autorisée.') => new ApiError(403, 'REFUS', message);
export const conflict = (code: string, message: string, details?: unknown) => new ApiError(409, code, message, details);
export const invalid = (message: string, details?: unknown) => new ApiError(400, 'ENTREE_INVALIDE', message, details);

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest();
    let status = 500;
    let body: { code: string; message: string; details?: unknown } = { code: 'ERREUR_INTERNE', message: 'Erreur interne.' };

    if (exception instanceof ApiError) {
      status = exception.status;
      body = { code: exception.code, message: exception.message, details: exception.details };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2002') {
      status = 409;
      body = { code: 'CONFLIT_UNICITE', message: 'Cette valeur existe déjà.', details: { champs: exception.meta?.target } };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2025') {
      status = 404;
      body = { code: 'INTROUVABLE', message: 'Ressource introuvable.' };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const code = status === 429 ? 'TROP_DE_REQUETES' : status === 413 ? 'FICHIER_TROP_VOLUMINEUX' : status === 404 ? 'INTROUVABLE' : 'REQUETE_REFUSEE';
      body = { code, message: status === 429 ? 'Trop de tentatives, réessayez plus tard.' : exception.message };
    }
    if (status >= 500) {
      // Pas de contenu métier dans les journaux : type d'erreur et route seulement (SEC-04).
      logger.error('erreur_non_geree', { route: request?.route?.path, methode: request?.method, type: (exception as Error)?.constructor?.name, message: (exception as Error)?.message?.slice(0, 200) });
    }
    response.status(status).json({ erreur: body });
  }
}
