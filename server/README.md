# AVOCIUM — API (lot P0)

NestJS 11, PostgreSQL 18, Prisma 6. Démarrage en cinq commandes, sans Docker :

```bash
npm ci && cp .env.example .env   # puis renseigner les trois clés (voir .env.example)
npm run db:start && npm run db:migrate && npm run db:seed
npm run dev                      # http://localhost:3000/api/v1/sante
```

Tests : `npm run typecheck && npm run test:unit && npm run test:integration`. Les tests d'intégration démarrent une base PostgreSQL isolée et jetable.

Documentation : [../docs/p0/](../docs/p0/) (exploitation, contrat d'API, sécurité, recette) et [../docs/matrice-permissions.md](../docs/matrice-permissions.md).

| Dossier | Contenu |
| --- | --- |
| `prisma/` | Schéma, migrations (dont les garde-fous SQL : contraintes et audit en insertion seule), jeu de données fictif |
| `src/access/` | Matrice des permissions et filtres de périmètre (SEC-02) |
| `src/auth/` | Mots de passe, sessions, MFA, invitations (SEC-01) |
| `src/documents/` | Quarantaine, antivirus, stockage chiffré (SEC-03) |
| `src/imports/` | Reprise des exports de navigateurs (SOC-04) |
| `src/finance/`, `src/audiences/`, `src/dossiers/` | Commandes métier (SOC-03) |
| `scripts/` | Base locale, sauvegarde, restauration, exercice de restauration isolé (SEC-05) |
| `test/` | Recette P0 et sécurité sur PostgreSQL réel |
