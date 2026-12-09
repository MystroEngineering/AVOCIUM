import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessService } from './access/access.service';
import { AudiencesController } from './audiences/audiences.controller';
import { AuditController } from './audit/audit.controller';
import { AuditService } from './audit/audit.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard, Public } from './auth/auth.guard';
import { SessionService } from './auth/session.service';
import { ErrorFilter } from './common/errors';
import { Faults } from './common/faults';
import { IdempotencyService } from './common/idempotency.service';
import { PrismaService } from './common/prisma.service';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { StorageService } from './documents/storage.service';
import { DossiersController } from './dossiers/dossiers.controller';
import { FinanceController } from './finance/finance.controller';
import { ImportsController } from './imports/imports.controller';
import { ImportsService } from './imports/imports.service';
import { UsersController } from './users/users.controller';

@Controller('sante')
class SanteController {
  constructor(private readonly prisma: PrismaService) {}
  @Public()
  @Get()
  async sante() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { statut: 'ok' };
  }
}

@Module({
  imports: [
    // Limitation des tentatives (SEC-04) : valeur par défaut, resserrée sur connexion, invitations, exports et dépôts.
    ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }], skipIf: () => process.env.THROTTLE_DISABLED === '1' }),
  ],
  controllers: [SanteController, AuthController, UsersController, DossiersController, AudiencesController, FinanceController, DocumentsController, ImportsController, AuditController],
  providers: [
    PrismaService, AuditService, AccessService, SessionService, IdempotencyService, Faults, StorageService, DocumentsService, ImportsService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
