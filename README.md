# AVOCIUM — Gestion d’un cabinet d’avocat au Maroc

Application web en arabe et en français, avec un serveur pour l’équipe et les clients du cabinet.

## Fonctionnalités

- **Tribunal** : rôle du jour, audiences, calendrier, délais de recours calculés, carte judiciaire du décret 2.23.665, suivi mahakim.ma par copier-coller du résultat (analyse dans le navigateur) ou saisie à la main, procédures types qui créent les tâches.
- **Cabinet** : dossiers avec parties et degrés, mémoires avec échéance, documents classés par degré, modèles en arabe et en français, tâches, rendez-vous, consultations, annuaire des professionnels judiciaires, droits par personne, messagerie liée aux dossiers, journal des actions.
- **Clients** : fiche avec dossiers et factures, pièce d’identité, alerte de conflit d’intérêts, rappel d’audience par WhatsApp, espace client protégé par lien et code, dépôt de pièces, signature électronique simple.
- **Gestion** : notes d’honoraires numérotées, TVA, montant en lettres (français et arabe), paiements, frais, statistiques, exports CSV, recherche rapide (Ctrl K), rappels.
- **Assistant** : questions, rédaction, résumé et traduction, si une clé d’API Anthropic est fournie.
- **Plateforme** (facultatif) : page d’accueil, inscription de plusieurs cabinets, essai de 14 jours, forfaits, virement déclaré avec justificatif puis validé.
- **Sécurité** : double authentification avec codes de secours, pièces jointes chiffrées (AES-256-GCM), import CSV de dossiers.
- Mode clair ou sombre, menu à droite en arabe et à gauche en français, actions rapides, membres connectés.
- Installable sur téléphone et ordinateur depuis le navigateur.

## Lancer

Node.js 22.13 ou plus récent.

```bash
npm ci
npm run dev      # développement : serveur et interface, http://localhost:5173
npm test
```

En production :

```bash
npm ci && npm run build
COOKIE_SECURE=1 DATA_DIR=/chemin/prive npm start   # port 3001 par défaut
```

Placez un proxy HTTPS (Caddy, nginx) devant le serveur. Au premier lancement, **créez tout de suite le compte du cabinet** : le premier inscrit devient administrateur, puis les inscriptions se ferment.

| Variable | Rôle |
| --- | --- |
| `PORT` | Port du serveur (3001) |
| `DATA_DIR` | Base SQLite et pièces jointes (`./data`). À sauvegarder régulièrement, serveur arrêté |
| `COOKIE_SECURE=1` | Obligatoire en HTTPS |
| `TRUST_PROXY=1` | Uniquement derrière votre propre proxy : lit l’adresse du visiteur dans `X-Forwarded-For` |
| `OPEN_SIGNUP=1` | Laisse d’autres cabinets s’inscrire. Leurs données sont séparées |
| `APP_KEY` | Clé de chiffrement, 32 octets en base64. Sans elle, une clé est créée dans `DATA_DIR/secret.key`. **Clé perdue = pièces jointes et doubles authentifications perdues** : gardez-en une copie séparée |
| `BILLING_BANK`, `SUPPORT_EMAIL` | Coordonnées bancaires et adresse d’aide affichées |
| `PLANS_FILE` | Fichier des forfaits (`server/plans.json` par défaut) |
| `ANTHROPIC_API_KEY` | Active l’assistant. Les textes saisis sont envoyés à Anthropic |
| `ASSISTANT_MODEL`, `ASSISTANT_QUOTA` | Modèle (`claude-sonnet-5-6`) et demandes par mois et par cabinet (200) |

Publié comme simple site statique, sans serveur, AVOCIUM passe en **mode démonstration** : les données restent dans le navigateur, sans comptes, messagerie, espace client ni assistant.

## Vendre AVOCIUM à plusieurs cabinets

1. Créez d’abord **votre** compte : le premier cabinet inscrit exploite la plateforme et valide les paiements.
2. Activez la double authentification sur ce compte.
3. Fixez vos prix dans `server/plans.json` (`monthly`, `yearly`, en dirhams). `null` affiche « Tarif sur demande ».
4. Lancez avec `OPEN_SIGNUP=1`.

À la fin d’un abonnement, le cabinet peut toujours lire ses données, mais plus les modifier. Les adresses e-mail des inscrits ne sont pas vérifiées.

## Délais de recours

`src/deadlines.js` applique la loi 58-25 aux décisions rendues à partir du 24 août 2026 et les anciens délais aux décisions antérieures. Les règles viennent de commentaires publiés, pas d’une lecture du Bulletin officiel : **un avocat doit les valider**. Les rappels utilisent une date prudente, un jour avant la fin du délai franc. Le pénal et les cas inconnus demandent une saisie manuelle.

## Limites

- mahakim.ma : pas de récupération automatique, faute d’interface publique documentée. L’import par copier-coller a été testé sur des textes fictifs : à vérifier sur de vrais résultats.
- Les procédures types sont des listes de départ, à adapter et à faire valider par le cabinet.
- L’assistant n’a pas accès à une base de jurisprudence.
- La signature électronique est simple (nom, consentement, date, empreinte du fichier). Elle n’est pas qualifiée au sens de la loi 43-20.
- Les droits s’appliquent par rubrique, pas dossier par dossier.
- Les pièces jointes sont chiffrées mais pas analysées par un antivirus. La base de données elle-même n’est pas chiffrée : chiffrez le disque du serveur.
- Avant d’y mettre de vrais dossiers : hébergement et sauvegardes, formalités de la loi 09-08 (CNDP), audit de sécurité.

## Technologie

React 19, Vite 7, Node.js (`node:http`, `node:sqlite`). Aucune dépendance côté serveur. L’analyseur mahakim.ma vient de la branche `p1-branchement` (NaealApp).
