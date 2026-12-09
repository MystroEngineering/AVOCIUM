# Contrat de l'API v1 (SOC-03)

Base : `/api/v1`. Format : JSON en UTF-8. Les montants sont des **entiers en centimes** (MAD). Les dates sont au format `AAAA-MM-JJ` et les heures au format `HH:MM`.

Les schémas de validation (Zod) se trouvent dans chaque contrôleur. Ils font foi en cas d'écart avec cette page.

## Conventions

| Sujet | Règle |
| --- | --- |
| Authentification | Cookie de session `avocium_session` (`__Host-avocium_session` en recette/production) : HttpOnly, SameSite=Strict, Secure hors développement. Expiration après 30 min d'inactivité et après 12 h au total (paramétrable). Le jeton est renouvelé après la MFA. |
| CSRF | Toute mutation (POST/PATCH/DELETE) doit porter l'en-tête `X-CSRF-Token`, reçu à la connexion. Une `Origin` différente de `APP_ORIGIN` est refusée. |
| Validation | Toutes les entrées (corps, paramètres, requête) sont validées côté serveur. Un champ inconnu ou invalide renvoie `400 ENTREE_INVALIDE` avec `details` par champ. |
| Pagination | `?page=1&taille=25&tri=<champ>&sens=asc\|desc`. La taille est plafonnée à 100. Seuls les champs de tri de la liste blanche de chaque route sont acceptés. Le départage se fait par `id`, ce qui rend l'ordre stable. Réponse : `{ donnees, page, taille, total }`. |
| Concurrence | Chaque objet modifiable porte un champ `version`, à renvoyer dans le PATCH ou la commande. Si la version est périmée, la réponse est `409 CONFLIT_VERSION` avec `details.actuel` (les données à jour à recharger avant de réessayer). |
| Idempotence | Les commandes rejouables (`POST /audiences/:id/renvoi`, `POST /paiements`) exigent l'en-tête `Idempotency-Key`. Même clé et même corps : la réponse d'origine est rejouée (`Idempotent-Replayed: true`). Même clé et corps différent : `422 IDEMPOTENCE_DIFFERENTE`. Clé en cours de traitement : `409 IDEMPOTENCE_EN_COURS`. |
| Transactions | Chaque commande métier écrit tout ou rien. Cela est vérifié par injection de panne : voir la recette. |
| Erreurs | `{ "erreur": { "code", "message", "details"? } }`. Le message est en français et ne contient aucune donnée interne. |
| Limites de débit | Global : 300 requêtes/min. Connexion, MFA et invitations : 10/min. Dépôt de pièces : 30/min. Téléchargement : 60/min. Export CSV : 10/min. Imports : 5 à 10/min. Dépassement : `429`. |

### Codes d'erreur

| HTTP | Codes |
| --- | --- |
| 400 | `ENTREE_INVALIDE` |
| 401 | `NON_AUTHENTIFIE`, `IDENTIFIANTS_INVALIDES`, `MFA_REQUISE` |
| 403 | `REFUS` (droit, jeton CSRF ou origine), `AUCUN_CABINET` (compte sans appartenance), `REQUETE_REFUSEE` (refus générique du framework) |
| 404 | `INTROUVABLE` (y compris un objet hors périmètre ou d'un autre cabinet) |
| 409 | `CHOIX_CABINET` (connexion d'un membre de plusieurs cabinets : renvoyer `cabinetId`), `CONFLIT_VERSION`, `CONFLIT_UNICITE`, `IDEMPOTENCE_EN_COURS`, `RENVOI_EXISTANT`, `DEPASSEMENT_RESTE_DU`, `DEJA_ANNULE`, `PIECE_NON_DISPONIBLE`, `IMPORT_BLOQUE`, `ANNULATION_IMPOSSIBLE`, `MFA_DEJA_ACTIVE`, `MFA_ETAT` |
| 410 | `INVITATION_INVALIDE`, `PIECE_INDISPONIBLE` |
| 413 / 415 | `FICHIER_TROP_VOLUMINEUX` / `TYPE_REFUSE` |
| 422 | `IDEMPOTENCE_DIFFERENTE`, `EMPREINTE_DIFFERENTE` |
| 423 | `PIECE_EN_QUARANTAINE` |
| 429 | `TROP_DE_REQUETES`, `COMPTE_BLOQUE` (5 échecs, 15 min) |
| 500 | `ERREUR_INTERNE` (détail uniquement dans le journal serveur, sans données sensibles) |

## Routes

Le droit indiqué renvoie à la [matrice des permissions](../matrice-permissions.md).

### Identité (SEC-01)

| Méthode et route | Droit | Corps / paramètres | Notes |
| --- | --- | --- | --- |
| `POST /auth/connexion` | public | `email, motDePasse, cabinetId?` | Réponse : `etatMfa` (`OK`, `A_VERIFIER` ou `A_ENROLER`) et `csrfToken`. |
| `POST /auth/mfa/enrolement` | session en attente de MFA | — | Renvoie le secret TOTP et l'URI `otpauth`. |
| `POST /auth/mfa/activation` | idem | `code` | Renvoie 10 codes de secours (affichés une seule fois). Le jeton de session est renouvelé. |
| `POST /auth/mfa/verification` | idem | `code` ou `codeSecours` | Un code de secours n'est utilisable qu'une fois, et son usage est tracé. |
| `POST /auth/deconnexion` | session | — | — |
| `GET /auth/moi` | session | — | — |
| `POST /auth/invitations/acceptation` | public | `jeton, nom, motDePasse` | Usage unique et durée limitée. |
| `GET /utilisateurs` | `utilisateur.gerer` | — | — |
| `POST /utilisateurs/invitations` | `utilisateur.gerer` | `email, role, dureeHeures` (1 à 168) | — |
| `DELETE /utilisateurs/invitations/:id` | `utilisateur.gerer` | — | Révoque l'invitation. |
| `POST /utilisateurs/:appartenanceId/desactivation` | `utilisateur.gerer` | — | Révoque les sessions et termine les affectations. |
| `POST /utilisateurs/:appartenanceId/mfa/reinitialisation` | `utilisateur.gerer` | `motif` | Procédure de récupération, auditée. |

### Dossiers et parties (SOC-02)

| Méthode et route | Droit | Corps / paramètres |
| --- | --- | --- |
| `GET /dossiers` | `dossier.lire` | `q` (référence, objet, référence judiciaire), `statut`, `tri` ∈ `updatedAt`, `reference`, `ouvertLe` |
| `GET /dossiers/export` | `dossier.exporter` | Mêmes filtres. Fichier CSV avec formules neutralisées. |
| `GET /dossiers/:id` | `dossier.lire` | Détail, parties, affectations. |
| `POST /dossiers` | `dossier.creer` | `objet, ouvertLe, niveau?, reference?, parties[{partieId \| nouvelle, role, qualite?}], avocatAppartenanceId?` (obligatoire pour la secrétaire) |
| `PATCH /dossiers/:id` | `dossier.modifier` | `version` + champs modifiés |
| `POST /dossiers/:id/affectations` | `dossier.affecter` | `appartenanceId, fonction` |
| `DELETE /dossiers/:id/affectations/:affectationId` | `dossier.affecter` | — |
| `GET /parties` · `POST /parties` · `PATCH /parties/:id` | `partie.lire` / `partie.ecrire` | L'identifiant de la partie est stable après renommage. Le PATCH exige `version`. |

### Audiences (MET-02, base P0)

| Méthode et route | Droit | Corps / paramètres |
| --- | --- | --- |
| `GET /dossiers/:id/audiences` | `audience.lire` | Le client ne voit que les audiences publiées pour lui. |
| `GET /audiences?du=&au=` | `audience.lire` | Agenda du périmètre de l'utilisateur. |
| `POST /dossiers/:id/audiences` | `audience.ecrire` | `date?, heure?, tribunal?, salle?, responsableId?, objet?, procedureId?` (sans date : statut « à dater ») |
| `POST /audiences/:id/renvoi` | `audience.ecrire` | En-tête `Idempotency-Key`. Corps : `version, resultat?, decision?, renvoi: {date?, heure?, tribunal?, salle?, responsableId?, objet?} \| null`. La commande, en une transaction, enregistre le résultat, crée l'audience suivante liée (`precedenteId` unique) ou une tâche si la date manque, annule l'ancien rappel et met le nouveau en file. Elle renvoie des avertissements `CHEVAUCHEMENT`. |

### Pièces (SEC-03)

| Méthode et route | Droit | Notes |
| --- | --- | --- |
| `POST /dossiers/:id/documents` | `document.deposer` | Multipart : `fichier`, `titre`, `categorie`, `confidentiel`. La pièce est mise en quarantaine. |
| `POST /documents/:id/versions` | `document.deposer` | Nouvelle version, empreinte SHA-256. |
| `GET /dossiers/:id/documents` | `document.lire` | Versions et statut. |
| `GET /documents/versions/:vid/contenu` | `document.lire` | Le droit est recontrôlé à chaque lecture. Une pièce en quarantaine renvoie `423`, une pièce rejetée ou retirée `410`. Chaque consultation est tracée. |
| `POST /documents/versions/:vid/retrait` | `document.retirer` | — |
| `POST /documents/versions/:vid/publications` | `document.publier` | `partieId` (cliente du dossier). Seule une pièce disponible peut être publiée. |
| `DELETE /documents/publications/:id` | `document.publier` | L'accès du client est coupé immédiatement. |

### Finance (base MET-04/MET-05)

| Méthode et route | Droit | Corps / paramètres |
| --- | --- | --- |
| `POST /dossiers/:id/factures` | `finance.ecrire` | `clientId, dateEmission, dateEcheance?, numero?, statut?, lignes[{libelle, quantiteMilli, prixUnitaireCentimes, tauxTvaPb}]`. Numérotation unique par cabinet. |
| `GET /factures` · `GET /factures/:id` | `finance.lire` | `dossierId?`, `statut?`, `tri` ∈ `dateEmission`, `numero` |
| `POST /paiements` | `finance.ecrire` | En-tête `Idempotency-Key`. Corps : `montantCentimes, dateEffective, mode, clientId?, reference?, affectations[{factureId, montantCentimes}]`. Les factures sont verrouillées pendant l'écriture, et un dépassement du reste dû renvoie `409 DEPASSEMENT_RESTE_DU`. |
| `POST /paiements/:id/annulation` | `finance.annuler` | `motif`. Opération traçable, sans suppression. |
| `GET /finance/synthese?du=&au=` | `finance.synthese` | Facturé selon la date de facture, encaissé selon la date effective du paiement, reste dû, historique à rapprocher (hors ventilation mensuelle). |

### Reprise (SOC-04)

| Méthode et route | Droit | Notes |
| --- | --- | --- |
| `POST /imports/analyse` | `import.executer` | Corps : `{ export, decisions? }`. Analyse à blanc, sans aucune écriture. Renvoie les compteurs, les totaux, les anomalies (bloquantes ou non) et les clients à revoir. |
| `POST /imports` | `import.executer` | Corps : `{ export, decisions? }`. Idempotent (même empreinte : lot rejoué) et reprenable après interruption. Renvoie le rapport avec un bloc `verification` (nombres, totaux, empreintes). |
| `GET /imports/:id` | `import.executer` | — |
| `DELETE /imports/:id` | `import.executer` | Annule le seul lot concerné, uniquement si ses données n'ont pas été modifiées depuis. Sinon : `409 ANNULATION_IMPOSSIBLE`. |

Le format d'export est `avocium-export-local` v1, produit par [src/migration.js](../../src/migration.js).

### Lot P2

Procédures et chronologie, délais, suivi externe, notifications et portail client : voir [../p2/README.md](../p2/README.md#routes-ajoutées).

### Audit et santé

| Méthode et route | Droit | Notes |
| --- | --- | --- |
| `GET /audit` | `audit.lire` | `action?`, `objetId?`, `page`, `taille` (≤ 200). Uniquement le cabinet de la session. |
| `GET /sante` | public | Contrôle de vie. Interroge la base. |
