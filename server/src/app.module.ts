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
import { DelaisController } from './delais/delais.controller';
import { DelaisService } from './delais/delais.service';
import { JudiciaireController } from './judiciaire/judiciaire.controller';
import { SimulateurMahakim, SourcesJudiciaires } from './mahakim/source';
import { SuiviController } from './mahakim/suivi.controller';
import { SynchroService } from './mahakim/synchro.service';
import { FournisseurSimule, Fournisseurs } from './notifications/fournisseurs';
import { NotificationsController } from './notifications/notifications.controller';
import { NotificationsService } from './notifications/notifications.service';
import { PortailController } from './portail/portail.controller';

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
  controllers: [SanteController, AuthController, UsersController, DossiersController, AudiencesController, FinanceController, DocumentsController, ImportsController, AuditController,
    // Lot P2
    JudiciaireController, DelaisController, SuiviController, NotificationsController, PortailController],
  providers: [
    PrismaService, AuditService, AccessService, SessionService, IdempotencyService, Faults, StorageService, DocumentsService, ImportsService,
    NotificationsService, Fournisseurs, FournisseurSimule, DelaisService, SynchroService, SourcesJudiciaires, SimulateurMahakim,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
