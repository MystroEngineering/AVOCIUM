import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { config } from '../config';
import { safeEqual } from '../common/crypto';
import { ApiError, forbidden } from '../common/errors';
import { SessionService } from './session.service';

export const Public = () => SetMetadata('public', true);
/** Route accessible pendant l'étape MFA (enrôlement ou vérification). */
export const EtapeMfa = () => SetMetadata('etapeMfa', true);
/** Route accessible avec une session sans cabinet (ex. : choix du cabinet). */
export const SansCabinet = () => SetMetadata('sansCabinet', true);

const MUTATIONS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Garde global, refus par défaut (SEC-01, SEC-02) :
 * session valide, MFA terminée, contrôle d'origine et jeton CSRF pour toute mutation.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const flag = (key: string) => this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]);

    // Contrôle d'origine sur toute mutation venant d'un navigateur (défense CSRF complémentaire).
    const origin = request.headers.origin;
    if (MUTATIONS.has(request.method) && origin && origin !== config().APP_ORIGIN) throw forbidden('Origine non autorisée.');
    if (flag('public')) return true;

    const resolved = await this.sessions.resolve(request.cookies?.[SessionService.cookieName()]);
    if (!resolved) throw new ApiError(401, 'NON_AUTHENTIFIE', 'Session absente ou expirée.');
    const { session, appartenance } = resolved;

    if (MUTATIONS.has(request.method)) {
      const sent = request.headers['x-csrf-token'];
      if (typeof sent !== 'string' || !safeEqual(sent, session.csrfToken)) throw forbidden('Jeton CSRF invalide.');
    }
    if (session.etatMfa !== 'OK' && !flag('etapeMfa')) throw new ApiError(401, 'MFA_REQUISE', 'Vérification en deux étapes requise.', { etatMfa: session.etatMfa });
    if (!appartenance && !flag('sansCabinet') && !flag('etapeMfa')) throw forbidden('Aucun cabinet sélectionné.');

    request.session = session;
    request.actor = appartenance && {
      utilisateurId: session.utilisateurId,
      appartenanceId: appartenance.id,
      cabinetId: appartenance.cabinetId,
      role: appartenance.role,
      sessionId: session.id,
      etatMfa: session.etatMfa,
      ip: request.ip,
    };
    return true;
  }
}
