-- Garde-fous en base (SOC-02, SEC-05).

-- Montants : jamais négatifs ; paiements et affectations strictement positifs.
ALTER TABLE "Facture" ADD CONSTRAINT "facture_total_positif" CHECK ("totalCentimes" >= 0);
ALTER TABLE "Facture" ADD CONSTRAINT "facture_echeance_apres_emission" CHECK ("dateEcheance" IS NULL OR "dateEcheance" >= "dateEmission");
ALTER TABLE "LigneFacture" ADD CONSTRAINT "ligne_quantite_positive" CHECK ("quantiteMilli" > 0 AND "prixUnitaireCentimes" >= 0 AND "tauxTvaPb" BETWEEN 0 AND 10000);
ALTER TABLE "Paiement" ADD CONSTRAINT "paiement_montant_positif" CHECK ("montantCentimes" > 0);
ALTER TABLE "Paiement" ADD CONSTRAINT "paiement_date_sauf_historique" CHECK ("dateEffective" IS NOT NULL OR "statut" = 'HISTORIQUE_A_RAPPROCHER');
ALTER TABLE "AffectationPaiement" ADD CONSTRAINT "affectation_montant_positif" CHECK ("montantCentimes" > 0);
ALTER TABLE "Frais" ADD CONSTRAINT "frais_montant_positif" CHECK ("montantCentimes" > 0);
ALTER TABLE "Tache" ADD CONSTRAINT "tache_temps_positif" CHECK ("minutesPassees" >= 0);
ALTER TABLE "Convention" ADD CONSTRAINT "convention_pourcentage" CHECK ("pourcentagePb" IS NULL OR "pourcentagePb" BETWEEN 0 AND 10000);
ALTER TABLE "Audience" ADD CONSTRAINT "audience_pas_sa_propre_suivante" CHECK ("precedenteId" IS NULL OR "precedenteId" <> "id");
ALTER TABLE "Audience" ADD CONSTRAINT "audience_heure_format" CHECK ("heure" IS NULL OR "heure" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- Une adresse électronique est unique sans tenir compte de la casse.
CREATE UNIQUE INDEX "utilisateur_email_insensible" ON "Utilisateur" (lower("email"));

-- Journal d'audit en insertion seule : aucune modification ni suppression via l'application.
CREATE FUNCTION "audit_immuable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Le journal d''audit est en insertion seule (%).', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "audit_sans_modification" BEFORE UPDATE OR DELETE ON "EvenementAudit" FOR EACH ROW EXECUTE FUNCTION "audit_immuable"();
CREATE TRIGGER "audit_sans_vidage" BEFORE TRUNCATE ON "EvenementAudit" FOR EACH STATEMENT EXECUTE FUNCTION "audit_immuable"();
