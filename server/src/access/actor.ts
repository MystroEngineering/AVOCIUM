import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { EtatMfa, Role } from '@prisma/client';

/** Identité vérifiée de l'appelant, posée par le garde d'authentification. */
export interface Actor {
  utilisateurId: string;
  appartenanceId: string;
  cabinetId: string;
  role: Role;
  sessionId: string;
  etatMfa: EtatMfa;
  ip?: string;
}

export const Acteur = createParamDecorator((_data: unknown, context: ExecutionContext): Actor => context.switchToHttp().getRequest().actor);
