-- JUD-03 : import du résultat copié depuis le portail Mahakim, tracé dans le même journal que les synchronisations.
CREATE TYPE "OrigineSynchro" AS ENUM ('AUTOMATIQUE', 'IMPORT_MANUEL');

ALTER TABLE "JournalSynchronisation" ADD COLUMN "origine" "OrigineSynchro" NOT NULL DEFAULT 'AUTOMATIQUE';
