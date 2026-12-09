# Suivi de recette — lot P0

Exécution du 9 décembre 2026, branche `p0-socle` (départ : `bc087c1`).

Environnement :

- Windows 11, Node.js 25.2.0 ;
- PostgreSQL 18.7 via `embedded-postgres`, base isolée et jetable pour chaque exécution ;
- NestJS 11.2.12, Prisma 6.19.3, Jest 30.

Toutes les données sont fictives.

**Simulateur ou intégration réelle.**

- Simulés : antivirus (signature EICAR, sans `clamd`), envois courriel et WhatsApp (non configurés).
- Réellement vérifiés : PostgreSQL, chiffrement, sessions, MFA TOTP, navigateur réel pour l'export.

## Contrôles globaux

| Contrôle | Commande | Résultat obtenu |
| --- | --- | --- |
| Vérification statique du serveur | `npm run typecheck` | OK, 0 erreur |
| Build du serveur | `npm run build` | OK |
| Build du front | `npm run build` (racine) | OK : 329 kB JS, 101 kB gzip |
| Tests unitaires | `npm run test:unit` | **29/29** réussis (7 suites) |
| Tests d'intégration sur PostgreSQL | `npm run test:integration` | **49/49** réussis (2 suites) |
| Audit des dépendances de production | `npm audit --omit=dev` | Serveur : **0** vulnérabilité. Front : **0**. |
| Audit complet (développement inclus) | `npm audit` | Serveur : 18 modérées, toutes dans l'outillage de test (chaîne `jest` → `glob`), non embarquées en production. Front : 0. |
| Exercice de restauration | `npm run restore:verify` | **Conforme.** Voir ci-dessous. |
| Export navigateur → analyse serveur | Edge headless, `src/migration.js` | **Conforme.** Voir ci-dessous. |

## Tableau de suivi

Pour toutes les lignes :

- **Lot** : P0 ;
- **Branche** : `p0-socle` ;
- **Responsable** : exécution par le développement (agent IA), validation par le cabinet (à désigner).

La preuve est le test cité (`p0` = `server/test/p0.e2e.ts`, `séc` = `server/test/securite.e2e.ts`). Une ligne « OK » signifie que le résultat obtenu est conforme à l'attendu.

| ID | Scénario | Résultat attendu | Obtenu | Preuve | Anomalie ouverte |
| --- | --- | --- | --- | --- | --- |
| §1 | Parcours de référence sur deux postes : ouverture par la secrétaire, renvoi saisi par l'avocat, visible par la secrétaire sur un autre poste, rappel en file, paiement partiel, encaissement | Toutes les étapes réussies. L'encaissement apparaît au mois du paiement. | OK | p0 « ouverture, renvoi, rappel, paiement partiel… » | Parcours par l'interface : après le branchement du front |
| SOC-02 | Renommer un client | Même `id`, mêmes rattachements | OK | p0 « renommer la partie… » | — |
| SOC-03 | Double clic sur un renvoi (même clé) | Une seule audience suivante, réponse rejouée | OK | p0 « double clic… » | — |
| SOC-03 | Deux postes simultanés | Une seule audience suivante ; l'autre poste reçoit `409 CONFLIT_VERSION` | OK | p0 « deux postes simultanés… » | — |
| SOC-03 | Même clé, corps différent / clé absente | 422 / 400 | OK | p0 | — |
| SOC-03 | Panne au milieu d'un renvoi | Aucune écriture, puis succès avec la même clé | OK | p0 « panne au milieu d'un renvoi » | — |
| SOC-03 | Panne au milieu d'un paiement | Ni paiement ni affectation | OK | p0 « panne au milieu d'un paiement » | — |
| SOC-03 | Paiements concurrents | Le reste dû n'est jamais dépassé | OK | p0 « paiements concurrents » | — |
| SOC-03 | Modification concurrente d'un dossier | 409 avec les données à recharger | OK | p0 | — |
| SOC-03 | Entrée invalide, tri hors liste blanche | 400 détaillé, tri refusé, pagination stable | OK | p0 | — |
| SOC-04 | Analyse à blanc | Compteurs, totaux, pièce manquante, historique à rapprocher, **aucune écriture** | OK | p0 « analyse à blanc… » | — |
| SOC-04 | Import répété | Mêmes totaux, aucun doublon. Solde sans date exclu des mois. | OK | p0 « import répété… » | — |
| SOC-04 | Client homonyme | Import bloqué jusqu'à la décision, puis rattachement à la partie choisie | OK | p0 « client ambigu… » | — |
| SOC-04 | Interruption puis reprise | Lot terminé sans doublon | OK | p0 « interruption puis reprise » | — |
| SOC-04 | Annulation | Seul le lot concerné est annulé ; refus si ses données ont été modifiées | OK | p0 « annulation du seul lot… » | — |
| SOC-04 | Pièce importée | Empreinte vérifiée, passage en quarantaine | OK | p0 « pièce importée… » | — |
| SOC-04 | Export d'un **vrai navigateur** | Schéma accepté, empreinte calculée par le navigateur identique côté serveur, import `conforme` | OK | p0 « export produit par un vrai navigateur » | Rapport sur les postes réels du cabinet : à produire |
| SOC-04 | Import par un autre profil que l'associé | 403 | OK | p0 | — |
| SEC-02 | Matrice des 6 profils sur un dossier non affecté : lecture, modification, export, pièces, tableau de bord | Autorisé ou refusé selon la matrice | OK (7 cas : 6 profils + associé du cabinet B) | séc « SEC-02 — matrice… » | **Matrice à valider par le cabinet** |
| SEC-02 | Listes, compteurs et recherches | Le dossier non affecté n'apparaît pas | OK | séc | — |
| SEC-02 | Cloisonnement entre cabinets | Objet d'un autre cabinet : 404 | OK | séc « SEC-02 — matrice… » (cas ASSOCIE_B) | — |
| SEC-02 | Comptabilité | Uniquement les justificatifs `FINANCE` | OK | séc | — |
| SEC-02 | Administration technique | Gère les comptes, aucun accès aux affaires | OK | séc | — |
| SEC-02 | Refus tracés | Événement `REFUSE` dans l'audit | OK | séc | — |
| SEC-02 | Réaffectation | L'avocat retiré perd l'accès dès la requête suivante | OK | séc « retrait d'affectation… » | — |
| SEC-02 / COM-02 | Portail client | Seules les versions publiées pour ce client sont visibles ; la dépublication coupe la consultation et le téléchargement | OK | séc « le client ne voit que… » | Écrans du portail : à créer |
| SEC-03 | Quarantaine | Téléchargement bloqué (423), disponible après analyse, virus (EICAR) rejeté | OK (simulateur) | séc « quarantaine bloquante… » | Exercice avec `clamd` réel en recette |
| SEC-03 | Type réel, extension, taille | Refus 415 et 413 | OK | séc | — |
| SEC-03 | Stockage | Nom interne aléatoire, contenu absent en clair sur disque | OK | séc « nom interne aléatoire… » | — |
| SEC-01 | MFA de l'associé | Aucun accès avant vérification | OK | séc | Anti-rejeu TOTP |
| SEC-01 | Code de secours | Usage unique, tracé | OK | séc | — |
| SEC-01 | CSRF / Origin | Mutation sans jeton ou depuis une autre origine : 403 | OK | séc | — |
| SEC-01 | Cookie | HttpOnly, SameSite=Strict | OK | séc | `Secure` et `__Host-` : vérification en recette (https) |
| SEC-01 | Désactivation | Toutes les sessions révoquées immédiatement | OK | séc | — |
| SEC-01 | Invitation | Usage unique ; refus après expiration ou révocation | OK | séc | — |
| SEC-01 / SEC-04 | Blocage et limitation | Compte bloqué après 5 échecs ; 429 par adresse | OK | séc | — |
| SEC-04 | Journaux | Aucun mot de passe, jeton, contenu de pièce ni note dans les journaux | OK | séc « aucun contenu sensible… » | — |
| SEC-04 | Export CSV | Formules neutralisées | OK | séc + `csv.spec.ts` | — |
| SEC-05 | Journal d'audit | UPDATE, DELETE et TRUNCATE refusés par la base | OK | séc | Rôle base applicatif distinct (voir sécurité) |
| SEC-05 | Consultation de l'audit | Associé, son seul cabinet | OK | séc | — |
| SEC-05 | Restauration base + pièces sur environnement isolé | Nombres identiques, empreintes des pièces, déclencheurs présents | OK | exercice ci-dessous | Planification et responsables |
| MET-05 | Cas du cahier : 3 000 en novembre, 1 000 en décembre, 500 en janvier | Facturé en novembre 3 000 ; encaissé en décembre 1 000 et en janvier 500 ; solde 1 500 | OK | `synthese.spec.ts` | Écran : après le branchement du front |
| MET-05 | Arrondis, annulation de paiement, historique sans date | Ventilation correcte | OK | `synthese.spec.ts`, `money.spec.ts` | — |

## Exercice de restauration (SEC-05)

Commande : `npm run restore:verify` sur la base de développement chargée par `npm run db:seed`. Compte rendu automatique :

| Mesure | Valeur |
| --- | --- |
| Tables sauvegardées | 27, dont `EvenementAudit` (28 lignes), `Dossier` (6), `Audience` (6), `Paiement` (2), `DocumentVersion` (2) |
| Durée de la sauvegarde | 433 ms |
| Durée de la restauration (migrations + données + pièces) | 11,4 s |
| Durée totale, création du PostgreSQL isolé incluse | 28,7 s |
| Pièces restaurées et vérifiées (déchiffrement + SHA-256) | 2/2 |
| Écarts | aucun : **conforme** |

Volume très faible. La mesure du RTO doit être refaite en recette avec un volume représentatif (§7).

## Analyse à blanc d'un export de navigateur (SOC-04)

Export produit dans Edge headless par `src/migration.js`, à partir des données de démonstration du front, avec une pièce jointe ajoutée dans IndexedDB.

| Compteur | Valeur |
| --- | --- |
| Clients / dossiers / audiences / documents / factures / tâches | 4 / 4 / 3 / 3 / 3 / 2 |
| Pièces exportées / valides | 1 / 1 |
| Anomalies bloquantes | 0 |
| Anomalies signalées | `historique_a_rapprocher` (soldes payés sans date de paiement), `non_repris` (collections du prototype non encore reprises : modèles, mémos, jugements…) |
| Deux exports successifs du même navigateur | Même `sourceId` (import idempotent) |

## Données de test et reproduction

- Fixtures : `server/test/helpers.ts` (cabinets « Atlas » et « Oasis », un compte par profil, adresses `@exemple.test`) et `server/test/fixtures/export-navigateur.json`.
- Reproduire : voir [exploitation.md](exploitation.md) § Vérifications.

## Hors périmètre de cette livraison

Ces points sont signalés pour que la livraison P0 puisse être prononcée en connaissance de cause :

- écrans du front reliés à l'API ;
- mesures de charge (§7) ;
- validation de la matrice des permissions et de l'inventaire des données personnelles ;
- `clamd` réel et stockage objet en recette ;
- planification des sauvegardes ;
- anti-rejeu TOTP.
