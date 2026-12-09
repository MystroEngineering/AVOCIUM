-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ASSOCIE', 'AVOCAT', 'SECRETAIRE', 'COMPTABLE', 'CLIENT', 'ADMIN');

-- CreateEnum
CREATE TYPE "EtatMfa" AS ENUM ('OK', 'A_VERIFIER', 'A_ENROLER');

-- CreateEnum
CREATE TYPE "DossierStatut" AS ENUM ('OUVERT', 'EN_COURS', 'SUSPENDU', 'CLOS', 'ARCHIVE');

-- CreateEnum
CREATE TYPE "PartieType" AS ENUM ('PHYSIQUE', 'MORALE');

-- CreateEnum
CREATE TYPE "RolePartie" AS ENUM ('CLIENT', 'ADVERSAIRE', 'TIERS', 'AVOCAT_ADVERSE', 'EXPERT');

-- CreateEnum
CREATE TYPE "Qualite" AS ENUM ('DEMANDEUR', 'DEFENDEUR', 'INTERVENANT', 'AUTRE');

-- CreateEnum
CREATE TYPE "Niveau" AS ENUM ('PREMIERE_INSTANCE', 'APPEL', 'CASSATION', 'EXECUTION');

-- CreateEnum
CREATE TYPE "AudienceStatut" AS ENUM ('PROGRAMMEE', 'A_DATER', 'TENUE', 'RENVOYEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "TacheStatut" AS ENUM ('A_FAIRE', 'EN_COURS', 'FAITE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "DocumentStatut" AS ENUM ('QUARANTAINE', 'DISPONIBLE', 'REJETE', 'RETIRE');

-- CreateEnum
CREATE TYPE "EcheanceStatut" AS ENUM ('A_VERIFIER', 'VALIDEE', 'FAITE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "ConventionType" AS ENUM ('FORFAIT', 'HORAIRE', 'POURCENTAGE');

-- CreateEnum
CREATE TYPE "FactureStatut" AS ENUM ('BROUILLON', 'EMISE', 'PARTIELLE', 'PAYEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "PaiementStatut" AS ENUM ('VALIDE', 'ANNULE', 'HISTORIQUE_A_RAPPROCHER');

-- CreateEnum
CREATE TYPE "Canal" AS ENUM ('INTERNE', 'EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationStatut" AS ENUM ('EN_ATTENTE', 'ENVOYEE', 'ECHEC', 'ANNULEE');

-- CreateEnum
CREATE TYPE "ImportStatut" AS ENUM ('EN_COURS', 'IMPORTE', 'ANNULE', 'ECHEC');

-- CreateTable
CREATE TABLE "Cabinet" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "devise" CHAR(3) NOT NULL DEFAULT 'MAD',
    "fuseau" TEXT NOT NULL DEFAULT 'Africa/Casablanca',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cabinet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "passwordHash" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "mfaSecretEnc" TEXT,
    "mfaActive" BOOLEAN NOT NULL DEFAULT false,
    "recoveryHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "echecsConnexion" INTEGER NOT NULL DEFAULT 0,
    "bloqueJusqua" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appartenance" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appartenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccesClient" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "appartenanceId" UUID NOT NULL,
    "partieId" UUID NOT NULL,

    CONSTRAINT "AccesClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "accepteeLe" TIMESTAMP(3),
    "revoqueeLe" TIMESTAMP(3),
    "creeParId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "cabinetId" UUID,
    "appartenanceId" UUID,
    "csrfToken" TEXT NOT NULL,
    "etatMfa" "EtatMfa" NOT NULL DEFAULT 'OK',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vueLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "revoqueeLe" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dossier" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT,
    "statut" "DossierStatut" NOT NULL DEFAULT 'OUVERT',
    "niveau" "Niveau" NOT NULL DEFAULT 'PREMIERE_INSTANCE',
    "etape" TEXT,
    "ouvertLe" DATE NOT NULL,
    "parentId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Dossier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Affectation" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "appartenanceId" UUID NOT NULL,
    "fonction" TEXT NOT NULL DEFAULT 'RESPONSABLE',
    "debut" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin" TIMESTAMP(3),

    CONSTRAINT "Affectation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Partie" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "type" "PartieType" NOT NULL,
    "nom" TEXT NOT NULL,
    "alias" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "identifiant" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Partie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartieDossier" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "partieId" UUID NOT NULL,
    "role" "RolePartie" NOT NULL,
    "qualite" "Qualite",
    "debut" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin" TIMESTAMP(3),

    CONSTRAINT "PartieDossier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Procedure" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "parentId" UUID,
    "niveau" "Niveau" NOT NULL DEFAULT 'PREMIERE_INSTANCE',
    "juridiction" TEXT,
    "referenceJudiciaire" TEXT,
    "chambre" TEXT,
    "juge" TEXT,
    "ouverteLe" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Procedure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Audience" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "procedureId" UUID,
    "precedenteId" UUID,
    "date" DATE,
    "heure" TEXT,
    "tribunal" TEXT,
    "salle" TEXT,
    "responsableId" UUID,
    "objet" TEXT,
    "statut" "AudienceStatut" NOT NULL DEFAULT 'PROGRAMMEE',
    "resultat" TEXT,
    "decision" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Audience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tache" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "audienceId" UUID,
    "titre" TEXT NOT NULL,
    "responsableId" UUID,
    "echeance" DATE,
    "statut" "TacheStatut" NOT NULL DEFAULT 'A_FAIRE',
    "minutesPassees" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Tache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "titre" TEXT NOT NULL,
    "categorie" TEXT NOT NULL,
    "confidentiel" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "nomOriginal" TEXT NOT NULL,
    "nomInterne" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "statut" "DocumentStatut" NOT NULL DEFAULT 'QUARANTAINE',
    "analyse" TEXT,
    "deposeParId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valideeLe" TIMESTAMP(3),

    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Publication" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "partieId" UUID NOT NULL,
    "versionId" UUID,
    "audienceId" UUID,
    "publieParId" UUID NOT NULL,
    "publieLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retireLe" TIMESTAMP(3),

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Echeance" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "date" DATE,
    "source" TEXT,
    "statut" "EcheanceStatut" NOT NULL DEFAULT 'A_VERIFIER',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Echeance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Convention" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "type" "ConventionType" NOT NULL,
    "montantCentimes" BIGINT,
    "tauxHoraireCentimes" BIGINT,
    "pourcentagePb" INTEGER,
    "assiette" TEXT,
    "conditions" TEXT,
    "numeroVersion" INTEGER NOT NULL DEFAULT 1,
    "valideeLe" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Convention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Facture" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "numero" TEXT NOT NULL,
    "statut" "FactureStatut" NOT NULL DEFAULT 'BROUILLON',
    "devise" CHAR(3) NOT NULL DEFAULT 'MAD',
    "dateEmission" DATE NOT NULL,
    "dateEcheance" DATE,
    "totalCentimes" BIGINT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Facture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LigneFacture" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "factureId" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "quantiteMilli" INTEGER NOT NULL,
    "prixUnitaireCentimes" BIGINT NOT NULL,
    "tauxTvaPb" INTEGER NOT NULL DEFAULT 0,
    "montantHtCentimes" BIGINT NOT NULL,
    "montantTvaCentimes" BIGINT NOT NULL,

    CONSTRAINT "LigneFacture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Paiement" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "clientId" UUID,
    "montantCentimes" BIGINT NOT NULL,
    "devise" CHAR(3) NOT NULL DEFAULT 'MAD',
    "dateEffective" DATE,
    "mode" TEXT NOT NULL,
    "reference" TEXT,
    "statut" "PaiementStatut" NOT NULL DEFAULT 'VALIDE',
    "creeParId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Paiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AffectationPaiement" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "paiementId" UUID NOT NULL,
    "factureId" UUID NOT NULL,
    "montantCentimes" BIGINT NOT NULL,

    CONSTRAINT "AffectationPaiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Frais" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "categorie" TEXT NOT NULL,
    "libelle" TEXT,
    "montantCentimes" BIGINT NOT NULL,
    "devise" CHAR(3) NOT NULL DEFAULT 'MAD',
    "date" DATE NOT NULL,
    "remboursable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importLotId" UUID,
    "sourceKey" TEXT,

    CONSTRAINT "Frais_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "canal" "Canal" NOT NULL,
    "destinataire" TEXT NOT NULL,
    "evenementCle" TEXT NOT NULL,
    "modele" TEXT,
    "payload" JSONB NOT NULL,
    "statut" "NotificationStatut" NOT NULL DEFAULT 'EN_ATTENTE',
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "derniereErreur" TEXT,
    "planifieeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "envoyeeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvenementAudit" (
    "id" BIGSERIAL NOT NULL,
    "cabinetId" UUID,
    "acteurId" UUID,
    "action" TEXT NOT NULL,
    "objetType" TEXT NOT NULL,
    "objetId" TEXT,
    "resultat" TEXT NOT NULL,
    "details" JSONB,
    "ip" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvenementAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleIdempotence" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "cle" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "statutHttp" INTEGER,
    "reponse" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CleIdempotence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportLot" (
    "id" UUID NOT NULL,
    "cabinetId" UUID NOT NULL,
    "sourceId" TEXT NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "nomSource" TEXT,
    "statut" "ImportStatut" NOT NULL DEFAULT 'EN_COURS',
    "rapport" JSONB NOT NULL,
    "creeParId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "termineLe" TIMESTAMP(3),
    "annuleLe" TIMESTAMP(3),

    CONSTRAINT "ImportLot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_email_key" ON "Utilisateur"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Appartenance_cabinetId_utilisateurId_key" ON "Appartenance"("cabinetId", "utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "Appartenance_id_cabinetId_key" ON "Appartenance"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "AccesClient_appartenanceId_partieId_key" ON "AccesClient"("appartenanceId", "partieId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_cabinetId_email_idx" ON "Invitation"("cabinetId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_utilisateurId_idx" ON "Session"("utilisateurId");

-- CreateIndex
CREATE INDEX "Dossier_cabinetId_statut_idx" ON "Dossier"("cabinetId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_id_cabinetId_key" ON "Dossier"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_cabinetId_reference_key" ON "Dossier"("cabinetId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_cabinetId_sourceKey_key" ON "Dossier"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "Affectation_appartenanceId_dossierId_idx" ON "Affectation"("appartenanceId", "dossierId");

-- CreateIndex
CREATE INDEX "Affectation_dossierId_idx" ON "Affectation"("dossierId");

-- CreateIndex
CREATE INDEX "Partie_cabinetId_nom_idx" ON "Partie"("cabinetId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "Partie_id_cabinetId_key" ON "Partie"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Partie_cabinetId_identifiant_key" ON "Partie"("cabinetId", "identifiant");

-- CreateIndex
CREATE UNIQUE INDEX "Partie_cabinetId_sourceKey_key" ON "Partie"("cabinetId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "PartieDossier_dossierId_partieId_role_key" ON "PartieDossier"("dossierId", "partieId", "role");

-- CreateIndex
CREATE INDEX "Procedure_cabinetId_referenceJudiciaire_idx" ON "Procedure"("cabinetId", "referenceJudiciaire");

-- CreateIndex
CREATE UNIQUE INDEX "Procedure_id_cabinetId_key" ON "Procedure"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Audience_precedenteId_key" ON "Audience"("precedenteId");

-- CreateIndex
CREATE INDEX "Audience_cabinetId_date_idx" ON "Audience"("cabinetId", "date");

-- CreateIndex
CREATE INDEX "Audience_dossierId_idx" ON "Audience"("dossierId");

-- CreateIndex
CREATE UNIQUE INDEX "Audience_id_cabinetId_key" ON "Audience"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Audience_cabinetId_sourceKey_key" ON "Audience"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "Tache_dossierId_idx" ON "Tache"("dossierId");

-- CreateIndex
CREATE UNIQUE INDEX "Tache_cabinetId_sourceKey_key" ON "Tache"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "Document_dossierId_idx" ON "Document"("dossierId");

-- CreateIndex
CREATE UNIQUE INDEX "Document_id_cabinetId_key" ON "Document"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Document_cabinetId_sourceKey_key" ON "Document"("cabinetId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_nomInterne_key" ON "DocumentVersion"("nomInterne");

-- CreateIndex
CREATE INDEX "DocumentVersion_cabinetId_statut_idx" ON "DocumentVersion"("cabinetId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_documentId_numero_key" ON "DocumentVersion"("documentId", "numero");

-- CreateIndex
CREATE INDEX "Publication_partieId_dossierId_idx" ON "Publication"("partieId", "dossierId");

-- CreateIndex
CREATE INDEX "Echeance_cabinetId_date_idx" ON "Echeance"("cabinetId", "date");

-- CreateIndex
CREATE INDEX "Facture_cabinetId_dateEmission_idx" ON "Facture"("cabinetId", "dateEmission");

-- CreateIndex
CREATE UNIQUE INDEX "Facture_id_cabinetId_key" ON "Facture"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Facture_cabinetId_numero_key" ON "Facture"("cabinetId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "Facture_cabinetId_sourceKey_key" ON "Facture"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "Paiement_cabinetId_dateEffective_idx" ON "Paiement"("cabinetId", "dateEffective");

-- CreateIndex
CREATE UNIQUE INDEX "Paiement_id_cabinetId_key" ON "Paiement"("id", "cabinetId");

-- CreateIndex
CREATE UNIQUE INDEX "Paiement_cabinetId_sourceKey_key" ON "Paiement"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "AffectationPaiement_factureId_idx" ON "AffectationPaiement"("factureId");

-- CreateIndex
CREATE UNIQUE INDEX "AffectationPaiement_paiementId_factureId_key" ON "AffectationPaiement"("paiementId", "factureId");

-- CreateIndex
CREATE UNIQUE INDEX "Frais_cabinetId_sourceKey_key" ON "Frais"("cabinetId", "sourceKey");

-- CreateIndex
CREATE INDEX "Notification_statut_planifieeLe_idx" ON "Notification"("statut", "planifieeLe");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_cabinetId_evenementCle_destinataire_canal_key" ON "Notification"("cabinetId", "evenementCle", "destinataire", "canal");

-- CreateIndex
CREATE INDEX "EvenementAudit_cabinetId_at_idx" ON "EvenementAudit"("cabinetId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "CleIdempotence_cabinetId_utilisateurId_cle_key" ON "CleIdempotence"("cabinetId", "utilisateurId", "cle");

-- CreateIndex
CREATE UNIQUE INDEX "ImportLot_cabinetId_empreinte_key" ON "ImportLot"("cabinetId", "empreinte");

-- AddForeignKey
ALTER TABLE "Appartenance" ADD CONSTRAINT "Appartenance_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appartenance" ADD CONSTRAINT "Appartenance_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccesClient" ADD CONSTRAINT "AccesClient_appartenanceId_cabinetId_fkey" FOREIGN KEY ("appartenanceId", "cabinetId") REFERENCES "Appartenance"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccesClient" ADD CONSTRAINT "AccesClient_partieId_cabinetId_fkey" FOREIGN KEY ("partieId", "cabinetId") REFERENCES "Partie"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_parentId_cabinetId_fkey" FOREIGN KEY ("parentId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Affectation" ADD CONSTRAINT "Affectation_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Affectation" ADD CONSTRAINT "Affectation_appartenanceId_cabinetId_fkey" FOREIGN KEY ("appartenanceId", "cabinetId") REFERENCES "Appartenance"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Partie" ADD CONSTRAINT "Partie_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartieDossier" ADD CONSTRAINT "PartieDossier_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartieDossier" ADD CONSTRAINT "PartieDossier_partieId_cabinetId_fkey" FOREIGN KEY ("partieId", "cabinetId") REFERENCES "Partie"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Procedure" ADD CONSTRAINT "Procedure_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Procedure" ADD CONSTRAINT "Procedure_parentId_cabinetId_fkey" FOREIGN KEY ("parentId", "cabinetId") REFERENCES "Procedure"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audience" ADD CONSTRAINT "Audience_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audience" ADD CONSTRAINT "Audience_procedureId_cabinetId_fkey" FOREIGN KEY ("procedureId", "cabinetId") REFERENCES "Procedure"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audience" ADD CONSTRAINT "Audience_precedenteId_fkey" FOREIGN KEY ("precedenteId") REFERENCES "Audience"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tache" ADD CONSTRAINT "Tache_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tache" ADD CONSTRAINT "Tache_audienceId_cabinetId_fkey" FOREIGN KEY ("audienceId", "cabinetId") REFERENCES "Audience"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_documentId_cabinetId_fkey" FOREIGN KEY ("documentId", "cabinetId") REFERENCES "Document"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convention" ADD CONSTRAINT "Convention_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Facture" ADD CONSTRAINT "Facture_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Facture" ADD CONSTRAINT "Facture_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Facture" ADD CONSTRAINT "Facture_clientId_cabinetId_fkey" FOREIGN KEY ("clientId", "cabinetId") REFERENCES "Partie"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneFacture" ADD CONSTRAINT "LigneFacture_factureId_cabinetId_fkey" FOREIGN KEY ("factureId", "cabinetId") REFERENCES "Facture"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_clientId_cabinetId_fkey" FOREIGN KEY ("clientId", "cabinetId") REFERENCES "Partie"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AffectationPaiement" ADD CONSTRAINT "AffectationPaiement_paiementId_cabinetId_fkey" FOREIGN KEY ("paiementId", "cabinetId") REFERENCES "Paiement"("id", "cabinetId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AffectationPaiement" ADD CONSTRAINT "AffectationPaiement_factureId_cabinetId_fkey" FOREIGN KEY ("factureId", "cabinetId") REFERENCES "Facture"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Frais" ADD CONSTRAINT "Frais_dossierId_cabinetId_fkey" FOREIGN KEY ("dossierId", "cabinetId") REFERENCES "Dossier"("id", "cabinetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportLot" ADD CONSTRAINT "ImportLot_cabinetId_fkey" FOREIGN KEY ("cabinetId") REFERENCES "Cabinet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
