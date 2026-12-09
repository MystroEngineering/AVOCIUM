-- SEC-01 : anti-rejeu TOTP. Dernier pas de 30 s accepté pour chaque utilisateur.
ALTER TABLE "Utilisateur" ADD COLUMN "mfaDernierPas" INTEGER;
