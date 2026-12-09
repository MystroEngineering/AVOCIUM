-- Compléments de la fiche dossier saisis à l'écran (liste blanche validée par l'API).
ALTER TABLE "Dossier" ADD COLUMN "complements" JSONB NOT NULL DEFAULT '{}';
