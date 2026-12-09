# Lot P0 — socle partagé, reprise, droits et sécurité

Référence : *AVOCIUM — Cahier des charges de développement v1.0* (9 décembre 2026).

Branche : `p0-socle`. SHA de départ : `bc087c1` (branche `fiche-dossier`). `origin/main` est à `74d5e45`.

## Point de départ vérifié (cahier §1)

| Constat du cahier | Vérification sur `bc087c1` |
| --- | --- |
| Interface React/Vite, RTL arabe, vues cartes/tableaux, calendriers, Kanban, exports, modèles AR/FR/EN, impression | Confirmé : `src/App.jsx`, `Dossiers.jsx`, `DossierDetail.jsx`, `OfficeViews.jsx`, `Analytics.jsx`, `Templates.jsx`, `office.js`. Aucune de ces capacités n'est retirée par ce lot. |
| Données structurées dans `localStorage`, pièces dans IndexedDB | Confirmé : clé `avocium-demo-v1` (`App.jsx:78`), base `avocium-files`, magasin `attachments` (`office.js:46`). |
| L'indicateur d'encaissement utilise la date de facture | Confirmé : `Analytics.jsx:74` regroupe `paye` par mois de facture (le README le signale aussi). Côté serveur, c'est corrigé : `GET /finance/synthese` ventile par date effective du paiement. Côté écran, la correction se fera au branchement du front (lot suivant). |
| Backend existant | Aucun. Pas de serveur, de base, d'authentification ni de tests automatisés. Build front : OK. |
| Instructions du dépôt | Pas de `CLAUDE.md` ni de `CONTRIBUTING`. Le `README.md` décrit le prototype local. |

## Statut par exigence

Légende :

- **livré** : implémenté et prouvé par un test ou un exercice ;
- **à compléter** : partiellement livré, le reste est listé ;
- **à créer** : prévu dans un lot ultérieur ;
- **bloqué** : dépend d'une décision ou d'un accès externe.

| ID | Statut | Livré dans ce lot | Reste / dépendance | Preuve |
| --- | --- | --- | --- | --- |
| SOC-01 | à compléter | API NestJS + PostgreSQL 18 + migrations Prisma (`server/`). Worker pour la file de pièces et les notifications. Configuration validée par environnement (`development`, `test`, `recette`, `production`) avec refus de démarrer sans antivirus ni TLS en recette/production. `.env.example` sans secret. Démarrage local sans Docker. Jeu de données fictif (`npm run db:seed`). | **Écrans non reliés à l'API** : le front reste sur `localStorage` (lot suivant). Stockage des pièces : système de fichiers chiffré ; un adaptateur objet privé (S3 ou compatible) est à ajouter pour la recette. Le déploiement de la recette n'est pas encore fait. | `server/src/config.ts`, [exploitation.md](exploitation.md) |
| SOC-02 | livré | Toutes les entités listées par le cahier, plus `AccesClient`, `Invitation`, `Session`, `Publication`, `CleIdempotence`, `ImportLot`. Identifiants UUID. Clés étrangères composites `(id, cabinetId)` qui interdisent un lien entre cabinets. Sommes en centimes `BigInt` avec devise. Dates d'émission, d'échéance et date effective séparées. `Procedure.parenteId`, `Audience.precedenteId` unique. Contraintes CHECK (montants ≥ 0, dates cohérentes, format d'heure). | — | `server/prisma/schema.prisma`, migrations ; test « renommer la partie ne change ni son id ni ses rattachements » |
| SOC-03 | livré | API `/api/v1`. Validation Zod sur toutes les entrées. Pagination stable avec tri en liste blanche. Format d'erreur unique. Idempotence (`Idempotency-Key`). Transactions. Champ `version` avec réponse 409 contenant les données à recharger. Commandes métier : renvoi, paiement avec affectation, publication d'une version de pièce. | La documentation OpenAPI générée est à ajouter (le contrat est rédigé à la main dans [api-v1.md](api-v1.md)). | `test/p0.e2e.ts` › SOC-03 (11 tests) |
| SOC-04 | livré | Bouton « تصدير البيانات للترحيل » (Paramètres) : export par navigateur, avec identifiant de poste stable et pièces IndexedDB (taille + SHA-256). Analyse à blanc. Rapprochement des clients par identifiant, ou décision explicite si homonyme. Doublons, pièces manquantes, empreintes. Lot d'origine conservé (`sourceKey`, `importLotId`). Import idempotent, reprise après panne, annulation limitée au lot et refusée si les données ont changé. « Historique à rapprocher » exclu des mois. La copie source n'est jamais modifiée. | Rapport de migration à blanc sur les **navigateurs réels du cabinet** : à produire au pilote (ici uniquement sur données de démonstration). | `test/p0.e2e.ts` › SOC-04 (8 tests, dont un export produit par Edge headless) |
| SEC-01 | à compléter | Comptes individuels. Invitations à durée limitée et à usage unique. Révocation des sessions à la désactivation. MFA TOTP obligatoire pour l'associé et l'administrateur, avec codes de secours à usage unique. Réinitialisation auditée avec motif. Mots de passe hachés en argon2id (`@node-rs/argon2`). Cookies HttpOnly, SameSite=Strict, Secure et préfixe `__Host-` en recette/production. CSRF et contrôle d'Origin. Expiration après inactivité et en absolu, rotation après MFA. Blocage après 5 échecs. | Anti-rejeu TOTP (refus d'un code déjà accepté dans sa fenêtre) : à ajouter. SSO éventuel : non demandé. | `test/securite.e2e.ts` › SEC-01 (8 tests) |
| SEC-02 | livré (à valider) | Matrice action × rôle × périmètre avec refus par défaut, appliquée aux listes, compteurs, recherches, export, téléchargements et traitements différés. Portail client fondé sur des publications explicites. | **Validation de la matrice par le cabinet.** Délégations fines (remplacement temporaire) : à définir. | [matrice-permissions.md](../matrice-permissions.md), `test/securite.e2e.ts` › SEC-02 (12 tests) |
| SEC-03 | à compléter | Quarantaine, taille maximale configurable, type réel (octets magiques) et extensions admises, antivirus (ClamAV INSTREAM, ou analyseur simulé EICAR en dev/test), nom interne aléatoire, chiffrement AES-256-GCM au repos, versions et SHA-256. Droit recontrôlé à chaque lecture. Dépôt, publication, consultation et retrait tracés. | Exercice avec un vrai `clamd` en recette (le démarrage est refusé sans lui). Stockage objet (voir SOC-01). | `test/securite.e2e.ts` › SEC-03 (3 tests) |
| SEC-04 | à compléter | Requêtes paramétrées (Prisma ; aucun SQL concaténé à partir d'une entrée). Tri en liste blanche. CSV neutralisé. Limites de débit (connexion, invitations, exports, téléversements, imports). Journaux expurgés (jetons, mots de passe, contenus, corps de requêtes). Requêtes journalisées sans paramètres de requête. `helmet`. TLS exigé en recette/production. | Assainissement des modèles riches : sans objet tant que les modèles restent dans le front (MET-06). Gestionnaire de secrets de l'environnement de recette : à brancher (les variables d'environnement sont prêtes). | `test/securite.e2e.ts` › SEC-04/05 |
| SEC-05 | à compléter | Journal d'audit (acteur, cabinet, action, objet, résultat, horodatage, IP) en insertion seule : UPDATE, DELETE et TRUNCATE sont refusés par des déclencheurs en base. Consultation réservée à l'associé. Sauvegarde cohérente base + pièces, archive chiffrée avec une clé distincte. **Restauration testée sur un PostgreSQL isolé** (compte rendu automatique). | Planification (fréquence pour une perte maximale d'1 h) et désignation des responsables : à décider avec le cabinet. Copie hors site. | [exploitation.md](exploitation.md), `npm run restore:verify` (résultat dans [recette.md](recette.md)) |
| SEC-06 | bloqué (validation) | Inventaire des données, finalités, destinataires et conservation proposés. Données minimales dans les messages externes (aucun envoi externe activé). | **Validation par le cabinet et son conseil** (loi 09-08, CNDP) avant production. Export individuel, rectification et suspension de purge : à créer après validation. | [donnees-personnelles.md](donnees-personnelles.md) |
| MET-02 | à compléter (base) | Commande de renvoi complète : résultat, décision, date et heure, tribunal, salle, responsable. Audience d'origine conservée et liée. Tâche si la date manque. Avertissement de chevauchement. Annulation et reprogrammation des rappels. Double clic ou deux postes : une seule audience suivante. | Écran relié à l'API. Rôle hebdomadaire. | `test/p0.e2e.ts` › parcours et SOC-03 |
| MET-05 | à compléter (base) | Synthèse serveur : facturé (date de facture), encaissé (date de paiement), reste dû, historique à rapprocher. Cas du cahier (3 000 / 1 000 / 500 → solde 1 500) vérifié. | Marges, filtres par avocat ou affaire, export. Tableau de bord du front branché sur l'API. | `src/finance/synthese.spec.ts` (8 tests) |
| COM-01 | à compléter (base) | File transactionnelle (`Notification`, déduplication par événement, destinataire et canal). Canal interne. Annulation du rappel précédent au renvoi. | Courriel et WhatsApp : **bloqués** faute de prestataire configuré (le worker marque l'envoi `ECHEC`, « Prestataire non configuré », visible et relançable). Préférences, modèles validés. | Parcours de référence (rappel en file) |
| COM-02 | à compléter (base) | Accès client rattaché aux parties représentées. Publication et dépublication explicites. | Écrans du portail. Dépôt de pièces par le client. Publication des statuts. | `test/securite.e2e.ts` › portail client |
| MET-01, 03, 04, 06 | à créer | Les modèles de données sont posés (Partie et alias, Tâche, Convention, Frais, LigneFacture). | Lot P1. | — |
| JUD-01 à 03 | à créer / bloqué | — | Lot P2. JUD-02 : règles à fournir par un juriste. JUD-03 : accès Mahakim autorisé à vérifier. | — |
| EXT-01 à 03 | à créer | — | Lot P3. | — |
| §7 budgets | à créer | Index candidats posés : cabinet + référence judiciaire, cabinet + date d'audience, cabinet + date de paiement et de facture, appartenance + dossier affecté. À valider sur les requêtes réelles, avec les plans d'exécution. | **Mesures de charge non réalisées** : elles demandent l'environnement de recette et le jeu de données synthétique de 10 000 dossiers. | — |

## Livrables du pilote (cahier §8)

| Livrable | État |
| --- | --- |
| Guide de démarrage | [exploitation.md](exploitation.md) § Démarrage |
| Matrice des permissions | [matrice-permissions.md](../matrice-permissions.md) — à valider |
| Inventaire des paramètres | [securite.md](securite.md) § Paramètres |
| Procédure de sauvegarde et de restauration éprouvée | [exploitation.md](exploitation.md) § Sauvegarde — exercice réussi en local, à rejouer en recette |
| Rapport de migration à blanc | Format et outil livrés. Rapport sur données de démonstration dans [recette.md](recette.md). **Rapport sur les postes du cabinet : à produire.** |
| Mesures de charge | **Non réalisées** (voir §7 ci-dessus) |
| Démonstration du parcours de référence | Par l'API, automatisée (test « Parcours de référence »). Par l'interface : après le branchement du front. |

## Contenu de la demande de fusion

- `server/` : API, schéma, migrations, worker, scripts (base locale, sauvegarde, restauration), tests.
- `src/migration.js` et le bouton d'export dans les Paramètres (SOC-04). Aucune autre modification du front.
- `docs/` : ce dossier.
- `.github/workflows/ci.yml` : build, typecheck, tests, audit des dépendances, exercice de restauration.

La demande ne contient aucun secret : `.env` est ignoré et seul `.env.example` est versionné, avec des valeurs vides. Les données sont fictives : comptes `@exemple.test` et la fixture `server/test/fixtures/export-navigateur.json`, issue des données de démonstration du front.
