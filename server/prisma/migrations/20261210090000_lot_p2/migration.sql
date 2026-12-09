-- CreateEnum
CREATE TYPE "TypeEvenement" AS ENUM ('AUDIENCE', 'EXPERTISE', 'DECISION', 'NOTIFICATION', 'RECOURS', 'EXECUTION', 'AUTRE');

-- CreateEnum
CREATE TYPE "SourceDonnee" AS ENUM ('SAISIE', 'MAHAKIM', 'IMPORT');

-- CreateEnum
CREATE TYPE "StatutReferentiel" AS ENUM ('BROUILLON', 'VALIDE', 'RETIRE');

-- CreateEnum
CREATE TYPE "UniteDelai" AS ENUM ('JOURS', 'MOIS');

-- CreateEnum
CREATE TYPE "ModeComptage" AS ENUM ('CALENDAIRE', 'OUVRABLE');

-- CreateEnum
CREATE TYPE "ResultatSynchro" AS ENUM ('NOUVEAUTES', 'INCHANGE', 'ECHEC');

-- CreateEnum
CREATE TYPE "StatutDivergence" AS ENUM ('A_TRAITER', 'ACCEPTEE', 'REJETEE');

-- AlterEnum
ALTER TYPE "EcheanceStatut" ADD VALUE 'CALCULEE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationStatut" ADD VALUE 'A_VALIDER';
ALTER TYPE "NotificationStatut" ADD VALUE 'DELIVREE';
ALTER TYPE "NotificationStatut" ADD VALUE 'LUE';

-- AlterTable
ALTER TABLE "Cabinet" ADD COLUMN     "configNotifications" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN     "partieIds" UUID[] DEFAULT ARRAY[]::UUID[];

-- AlterTable
ALTER TABLE "Procedure" ADD COLUMN     "creeParId" UUID,
ADD COLUMN     "nature" TEXT,
ADD COLUMN     "typeRecours" TEXT;

-- AlterTable
ALTER TABLE "Audience" ADD COLUMN     "creeParId" UUID;

-- AlterTable
ALTER TABLE "Publication" ADD COLUMN     "contenu" JSONB,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'DOCUMENT';

-- AlterTable
ALTER TABLE "Echeance" ADD COLUMN     "attribueAId" UUID,
ADD COLUMN     "calcul" JSONB,
ADD COLUMN     "dateDepart" DATE,
ADD COLUMN     "decisionId" UUID,
ADD COLUMN     "declencheurId" UUID,
ADD COLUMN     "motif" TEXT,
ADD COLUMN     "procedureId" UUID,
ADD COLUMN     "regleId" UUID,
ADD COLUMN     "typeRecours" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "valideLe" TIMESTAMP(3),
ADD COLUMN     "valideParId" UUID;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "annuleeLe" TIMESTAMP(3),
ADD COLUMN     "destinataireType" TEXT NOT NULL DEFAULT 'MEMBRE',
ADD COLUMN     "dossierId" UUID,
ADD COLUMN     "fournisseurId" TEXT,
ADD COLUMN     "modeleVersion" INTEGER;

-- CreateTable
CREATE TABLE "PartieProcedure" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "procedureId" UUID NOT NULL,
    "partieId" UUID NOT NULL,
    "role" "RolePartie" NOT NULL,
    "qualite" TEXT,

    CONSTRAINT "PartieProcedure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvenementJudiciaire" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "procedureId" UUID NOT NULL,
    "type" "TypeEvenement" NOT NULL,
    "date" DATE,
    "libelle" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "lieAId" UUID,
    "procedureCibleId" UUID,
    "partieId" UUID,
    "source" "SourceDonnee" NOT NULL DEFAULT 'SAISIE',
    "cleExterne" TEXT,
    "empreinteExterne" CHAR(64),
    "auteurId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "annuleLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvenementJudiciaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JeuRegles" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fictif" BOOLEAN NOT NULL DEFAULT false,
    "statut" "StatutReferentiel" NOT NULL DEFAULT 'BROUILLON',
    "valideParNom" TEXT,
    "valideReference" TEXT,
    "enregistreParId" UUID,
    "valideLe" TIMESTAMP(3),
    "creeParId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JeuRegles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegleDelai" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "jeuId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "typeRecours" TEXT NOT NULL,
    "niveau" "Niveau",
    "nature" TEXT,
    "declencheur" "TypeEvenement" NOT NULL,
    "duree" INTEGER NOT NULL,
    "unite" "UniteDelai" NOT NULL,
    "comptage" "ModeComptage" NOT NULL DEFAULT 'CALENDAIRE',
    "joursSemaineExclus" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "premierJourExclu" BOOLEAN NOT NULL DEFAULT true,
    "dernierJourExclu" BOOLEAN NOT NULL DEFAULT false,
    "reportSiNonOuvre" BOOLEAN NOT NULL DEFAULT true,
    "effetDu" DATE NOT NULL,
    "effetAu" DATE,
    "source" TEXT NOT NULL,

    CONSTRAINT "RegleDelai_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JourNonOuvre" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "jeuId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "libelle" TEXT NOT NULL,

    CONSTRAINT "JourNonOuvre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuiviJudiciaire" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "procedureId" UUID NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MAHAKIM',
    "reference" TEXT NOT NULL,
    "tribunal" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "dernierEssai" TIMESTAMP(3),
    "dernierSucces" TIMESTAMP(3),
    "dernierChangement" TIMESTAMP(3),
    "echecsConsecutifs" INTEGER NOT NULL DEFAULT 0,
    "derniereErreur" TEXT,
    "prochainEssai" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creeParId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuiviJudiciaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalSynchronisation" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "suiviId" UUID NOT NULL,
    "debut" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3) NOT NULL,
    "resultat" "ResultatSynchro" NOT NULL,
    "nouveaux" INTEGER NOT NULL DEFAULT 0,
    "inchanges" INTEGER NOT NULL DEFAULT 0,
    "divergences" INTEGER NOT NULL DEFAULT 0,
    "erreur" TEXT,
    "declenchePar" UUID,

    CONSTRAINT "JournalSynchronisation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Divergence" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "suiviId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "procedureId" UUID NOT NULL,
    "nature" TEXT NOT NULL,
    "cleExterne" TEXT NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "evenementId" UUID,
    "audienceId" UUID,
    "valeurInterne" JSONB,
    "valeurExterne" JSONB NOT NULL,
    "statut" "StatutDivergence" NOT NULL DEFAULT 'A_TRAITER',
    "traiteParId" UUID,
    "traiteLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Divergence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationJournal" (
    "id" BIGSERIAL NOT NULL,
    "notificationId" UUID NOT NULL,
    "statut" "NotificationStatut" NOT NULL,
    "origine" TEXT NOT NULL,
    "detail" TEXT,
    "acteurId" UUID,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationJournal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RappelFournisseur" (
    "id" UUID NOT NULL,
    "fournisseur" TEXT NOT NULL,
    "evenementId" TEXT NOT NULL,
    "notificationId" UUID,
    "statut" TEXT NOT NULL,
    "recuLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RappelFournisseur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreferenceContact" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "partieId" UUID,
    "appartenanceId" UUID,
    "canaux" "Canal"[] DEFAULT ARRAY[]::"Canal"[],
    "langue" TEXT NOT NULL DEFAULT 'ar',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreferenceContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModeleMessage" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "canal" "Canal" NOT NULL,
    "langue" TEXT NOT NULL DEFAULT 'ar',
    "version" INTEGER NOT NULL,
    "sujet" TEXT,
    "corps" TEXT NOT NULL,
    "statut" "StatutReferentiel" NOT NULL DEFAULT 'BROUILLON',
    "creeParId" UUID NOT NULL,
    "valideParId" UUID,
    "valideLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModeleMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartieProcedure_procedureId_partieId_role_key" ON "PartieProcedure"("procedureId", "partieId", "role");

-- CreateIndex
CREATE INDEX "EvenementJudiciaire_dossierId_date_idx" ON "EvenementJudiciaire"("dossierId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "EvenementJudiciaire_id_cabinetId_key" ON "EvenementJudiciaire"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "EvenementJudiciaire_procedureId_source_cleExterne_key" ON "EvenementJudiciaire"("procedureId", "source", "cleExterne");

-- CreateIndex
CREATE UNIQUE INDEX "JeuRegles_id_cabinetId_key" ON "JeuRegles"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "JeuRegles_cabinetId_code_version_key" ON "JeuRegles"("cabinetId", "code", "version");

-- CreateIndex
CREATE INDEX "RegleDelai_cabinetId_typeRecours_declencheur_idx" ON "RegleDelai"("cabinetId", "typeRecours", "declencheur");

-- CreateIndex
CREATE UNIQUE INDEX "RegleDelai_jeuId_code_key" ON "RegleDelai"("jeuId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "JourNonOuvre_jeuId_date_key" ON "JourNonOuvre"("jeuId", "date");

-- CreateIndex
CREATE INDEX "SuiviJudiciaire_actif_prochainEssai_idx" ON "SuiviJudiciaire"("actif", "prochainEssai");

-- CreateIndex
CREATE UNIQUE INDEX "SuiviJudiciaire_id_cabinetId_key" ON "SuiviJudiciaire"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "SuiviJudiciaire_procedureId_cabinetId_key" ON "SuiviJudiciaire"("procedureId", "cabinetId");

-- CreateIndex
CREATE INDEX "JournalSynchronisation_suiviId_debut_idx" ON "JournalSynchronisation"("suiviId", "debut");

-- CreateIndex
CREATE INDEX "Divergence_cabinetId_statut_idx" ON "Divergence"("cabinetId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "Divergence_suiviId_cleExterne_empreinte_nature_key" ON "Divergence"("suiviId", "cleExterne", "empreinte", "nature");

-- CreateIndex
CREATE INDEX "NotificationJournal_notificationId_at_idx" ON "NotificationJournal"("notificationId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "RappelFournisseur_fournisseur_evenementId_key" ON "RappelFournisseur"("fournisseur", "evenementId");

-- CreateIndex
CREATE UNIQUE INDEX "PreferenceContact_cabinetId_partieId_key" ON "PreferenceContact"("cabinetId", "partieId");

-- CreateIndex
CREATE UNIQUE INDEX "PreferenceContact_cabinetId_appartenanceId_key" ON "PreferenceContact"("cabinetId", "appartenanceId");

-- CreateIndex
CREATE UNIQUE INDEX "ModeleMessage_cabinetId_code_canal_langue_version_key" ON "ModeleMessage"("cabinetId", "code", "canal", "langue", "version");

-- CreateIndex
CREATE INDEX "Procedure_dossierId_idx" ON "Procedure"("dossierId");

-- CreateIndex
CREATE INDEX "Echeance_cabinetId_statut_idx" ON "Echeance"("cabinetId", "statut");

-- CreateIndex
CREATE INDEX "Echeance_decisionId_idx" ON "Echeance"("decisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Echeance_id_cabinetId_key" ON "Echeance"("id", "cabinetId");

-- CreateIndex
CREATE INDEX "Notification_cabinetId_statut_idx" ON "Notification"("cabinetId", "statut");

-- CreateIndex
CREATE INDEX "Notification_fournisseurId_idx" ON "Notification"("fournisseurId");

-- AddForeignKey
ALTER TABLE "PartieProcedure" ADD CONSTRAINT "PartieProcedure_procedureId_cabinetId_fkey" FOREIGN KEY ("procedureId", "cabinetId") REFERENCES "Procedure"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartieProcedure" ADD CONSTRAINT "PartieProcedure_partieId_cabinetId_fkey" FOREIGN KEY ("partieId", "cabinetId") REFERENCES "Partie"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementJudiciaire" ADD CONSTRAINT "EvenementJudiciaire_procedureId_cabinetId_fkey" FOREIGN KEY ("procedureId", "cabinetId") REFERENCES "Procedure"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementJudiciaire" ADD CONSTRAINT "EvenementJudiciaire_lieAId_fkey" FOREIGN KEY ("lieAId") REFERENCES "EvenementJudiciaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_regleId_fkey" FOREIGN KEY ("regleId") REFERENCES "RegleDelai"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegleDelai" ADD CONSTRAINT "RegleDelai_jeuId_cabinetId_fkey" FOREIGN KEY ("jeuId", "cabinetId") REFERENCES "JeuRegles"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JourNonOuvre" ADD CONSTRAINT "JourNonOuvre_jeuId_cabinetId_fkey" FOREIGN KEY ("jeuId", "cabinetId") REFERENCES "JeuRegles"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuiviJudiciaire" ADD CONSTRAINT "SuiviJudiciaire_procedureId_cabinetId_fkey" FOREIGN KEY ("procedureId", "cabinetId") REFERENCES "Procedure"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalSynchronisation" ADD CONSTRAINT "JournalSynchronisation_suiviId_cabinetId_fkey" FOREIGN KEY ("suiviId", "cabinetId") REFERENCES "SuiviJudiciaire"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Divergence" ADD CONSTRAINT "Divergence_suiviId_cabinetId_fkey" FOREIGN KEY ("suiviId", "cabinetId") REFERENCES "SuiviJudiciaire"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationJournal" ADD CONSTRAINT "NotificationJournal_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Garde-fous du lot P2 (JUD-02, COM-01).

-- Règles de délais : valeurs cohérentes.
ALTER TABLE "RegleDelai" ADD CONSTRAINT "regle_duree_positive" CHECK ("duree" > 0);
ALTER TABLE "RegleDelai" ADD CONSTRAINT "regle_jours_semaine" CHECK ("joursSemaineExclus" <@ ARRAY[0,1,2,3,4,5,6]);
ALTER TABLE "RegleDelai" ADD CONSTRAINT "regle_periode" CHECK ("effetAu" IS NULL OR "effetAu" > "effetDu");
-- Un jeu validé porte le nom du juriste, la référence de validation et la date.
ALTER TABLE "JeuRegles" ADD CONSTRAINT "jeu_valide_trace" CHECK ("statut" <> 'VALIDE' OR ("valideParNom" IS NOT NULL AND "valideReference" IS NOT NULL AND "valideLe" IS NOT NULL));

-- Un jeu validé est figé : toute correction passe par une nouvelle version (historique des calculs préservé).
CREATE FUNCTION "regles_figees"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  jeu UUID := COALESCE(NEW."jeuId", OLD."jeuId");
BEGIN
  IF EXISTS (SELECT 1 FROM "JeuRegles" WHERE "id" = jeu AND "statut" <> 'BROUILLON') THEN
    RAISE EXCEPTION 'Jeu de règles validé ou retiré : créer une nouvelle version.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER "regle_figee" BEFORE INSERT OR UPDATE OR DELETE ON "RegleDelai" FOR EACH ROW EXECUTE FUNCTION "regles_figees"();
CREATE TRIGGER "jour_non_ouvre_fige" BEFORE INSERT OR UPDATE OR DELETE ON "JourNonOuvre" FOR EACH ROW EXECUTE FUNCTION "regles_figees"();

-- Historique des notifications en insertion seule.
CREATE TRIGGER "notification_journal_immuable" BEFORE UPDATE ON "NotificationJournal" FOR EACH ROW EXECUTE FUNCTION "audit_immuable"();
