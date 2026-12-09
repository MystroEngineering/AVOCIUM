# Sécurité et inventaire des paramètres (SEC-01 à SEC-05)

Référentiels : OWASP ASVS et OWASP File Upload Cheat Sheet (cités par le cahier).

## Mesures en place

### Identité et sessions (SEC-01)

- **Mots de passe.** Hachage argon2id via `@node-rs/argon2`, bibliothèque maintenue. Longueur minimale imposée à l'acceptation de l'invitation. Un compte inexistant déclenche un hachage factice, pour que la durée de réponse ne révèle pas l'existence d'un compte.
- **Blocage.** 15 minutes après 5 échecs consécutifs, en plus de la limite de débit par adresse.
- **Sessions côté serveur.** Seule l'empreinte SHA-256 du jeton est stockée. Expiration après inactivité et en absolu. Le jeton est renouvelé après la MFA. La déconnexion ou la désactivation du compte révoque la session immédiatement.
- **MFA TOTP** (RFC 6238) pour `ASSOCIE` et `ADMIN`. Le secret est chiffré en AES-256-GCM avec `APP_ENCRYPTION_KEY`. Les 10 codes de secours sont stockés sous forme d'empreintes, chacun utilisable une seule fois.
- **Cookies.** `HttpOnly`, `SameSite=Strict`, `Path=/`. En recette et en production, `Secure` et préfixe `__Host-` en plus.
- **CSRF.** Jeton par session dans l'en-tête `X-CSRF-Token`, plus contrôle de l'en-tête `Origin`, lorsqu'il est présent, sur chaque mutation.

### Autorisation (SEC-02)

Voir [matrice-permissions.md](../matrice-permissions.md).

### Pièces (SEC-03)

- **Liste blanche** : PDF, PNG, JPEG, DOC, DOCX, XLSX, ODT, TXT. L'extension doit correspondre à la signature binaire réelle.
- **Taille maximale** : `UPLOAD_MAX_BYTES`. La taille est vérifiée pendant la réception, avant toute écriture.
- **Quarantaine.** Chaque pièce y entre, puis le worker la fait analyser par l'antivirus. Résultat : `DISPONIBLE` ou `REJETE`. Le téléchargement répond `423` tant que la pièce est en quarantaine.
- **Stockage.** Nom interne UUID aléatoire, sans lien avec le nom d'origine. Contenu chiffré en AES-256-GCM avec `STORAGE_KEY`, distincte des autres clés. L'empreinte SHA-256 du clair est conservée.
- **Téléchargement.** Point d'accès contrôlé : le droit est revérifié à chaque lecture, ce qui rend une révocation immédiate. Réponse avec `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` et `Cache-Control: no-store`.

### Application (SEC-04)

- **Requêtes SQL.** Uniquement des requêtes paramétrées (Prisma). Les rares requêtes brutes utilisent des gabarits paramétrés.
- **Tri.** Liste blanche par route. Tout autre tri est refusé.
- **Validation.** Toutes les entrées passent par Zod, avec des chaînes bornées en longueur. Le corps JSON est limité à 1 Mo (200 Mo pour l'import).
- **CSV.** Une cellule qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot est préfixée par `'`.
- **En-têtes de sécurité** via `helmet`. CORS limité à `APP_ORIGIN`, avec identifiants.
- **Journaux applicatifs** au format JSON. Les clés sensibles sont masquées par motif (`pass`, `token`, `secret`, `cookie`, `csrf`, `contenu`, `body`, `note`, `codeSecours`, etc.). L'URL est journalisée sans paramètres de requête. Les erreurs non gérées ne renvoient au client que `ERREUR_INTERNE`.
- **Limites de débit** : voir [api-v1.md](api-v1.md).

### Audit (SEC-05)

Table `EvenementAudit`. Chaque événement enregistre l'acteur, le cabinet, l'action, l'objet, le résultat (`OK`, `REFUSE`, etc.), les détails expurgés, l'IP et l'horodatage.

Les déclencheurs PostgreSQL `audit_sans_modification` et `audit_sans_vidage` refusent `UPDATE`, `DELETE` et `TRUNCATE`, y compris depuis l'application. Seul l'associé consulte le journal, et uniquement pour son cabinet.

## Limites connues (à traiter avant production)

| Limite | Risque | Traitement proposé |
| --- | --- | --- |
| Pas d'anti-rejeu TOTP | Un code intercepté reste valable dans sa fenêtre de 30 s (±1). | Mémoriser le dernier pas accepté par utilisateur. |
| Le rôle base de l'application possède les tables | Un compte base compromis pourrait désactiver les déclencheurs d'audit. | En recette : rôle propriétaire distinct pour les migrations, et rôle applicatif avec uniquement `INSERT` et `SELECT` sur `EvenementAudit`. |
| Stockage des pièces sur disque local | Pas de redondance. | Adaptateur objet privé avec chiffrement côté serveur, et copie dans la sauvegarde. |
| Pas d'antivirus réel en dev/test | La quarantaine est testée avec un simulateur EICAR. | Exercice avec `clamd` en recette (démarrage refusé sans lui). |
| Limites de débit en mémoire | Non partagées entre plusieurs instances. | Stockage partagé (Redis ou PostgreSQL) si plusieurs instances. |

## Inventaire des paramètres

Toutes les valeurs viennent de l'environnement. En recette et en production, elles sont fournies par le gestionnaire de secrets. Elles sont validées au démarrage (`server/src/config.ts`), et le démarrage est refusé si la configuration est invalide.

| Paramètre | Secret | Défaut | Rôle | Contrainte |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | non | `development` | Environnement : `development`, `test`, `recette` ou `production` | En recette et en production, `CLAMAV_HOST` et un `APP_ORIGIN` en https sont obligatoires. |
| `PORT` | non | `3000` | Port HTTP de l'API | — |
| `DATABASE_URL` | **oui** | — | Connexion PostgreSQL | Obligatoire |
| `APP_ORIGIN` | non | `http://localhost:5173` | Origine du front (CORS, CSRF) | URL ; https hors développement |
| `APP_ENCRYPTION_KEY` | **oui** | — | Chiffrement des secrets MFA | 32 octets en base64, distincte des autres clés |
| `STORAGE_KEY` | **oui** | — | Chiffrement des pièces au repos | 32 octets en base64, distincte |
| `STORAGE_DIR` | non | `./storage` | Répertoire des pièces chiffrées | — |
| `BACKUP_KEY` | **oui** | — | Chiffrement des sauvegardes | 32 octets en base64, distincte. À conserver **hors** de l'hôte de la base. |
| `BACKUP_DIR` | non | `./backups` | Destination des sauvegardes | — |
| `UPLOAD_MAX_BYTES` | non | `20971520` (20 Mo) | Taille maximale d'une pièce | — |
| `CLAMAV_HOST` / `CLAMAV_PORT` | non | — / `3310` | Antivirus `clamd` | Obligatoire en recette et en production |
| `SESSION_IDLE_MINUTES` | non | `30` | Expiration après inactivité | — |
| `SESSION_ABSOLUTE_MINUTES` | non | `720` | Expiration absolue | — |
| `PGPORT_DEV` / `PGPORT_RESTORE` | non | `54329` / `54349` | Ports des PostgreSQL locaux (développement et exercice de restauration) | Développement uniquement |
| `THROTTLE_DISABLED`, `LOG_SILENT` | non | — | Tests automatisés uniquement | Ne jamais définir en recette ou en production |

Pour générer une clé :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Rotation des clés : `STORAGE_KEY` et `APP_ENCRYPTION_KEY` ne disposent pas encore de procédure de re-chiffrement (à prévoir avant production). `BACKUP_KEY` peut changer à tout moment : les anciennes sauvegardes restent lisibles avec l'ancienne clé, qu'il faut donc conserver.
