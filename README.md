# AVOCIUM — Gestion d’un cabinet d’avocat au Maroc

Application web en arabe et en français, avec un serveur pour l’équipe et les clients du cabinet.

## Fonctionnalités

- **Tribunal** : rôle du jour, audiences, calendrier, délais de recours calculés, carte judiciaire du décret 2.23.665, étapes et vérifications mahakim.ma notées à la main.
- **Cabinet** : dossiers avec parties et degrés, mémoires avec échéance, documents classés par degré, modèles en arabe et en français, tâches, rendez-vous, consultations, annuaire des professionnels judiciaires, droits par personne, messagerie liée aux dossiers, journal des actions.
- **Clients** : fiche avec dossiers et factures, pièce d’identité, alerte de conflit d’intérêts, rappel d’audience par WhatsApp, espace client protégé par lien et code, dépôt de pièces, signature électronique simple.
- **Gestion** : notes d’honoraires numérotées, TVA, montant en lettres (français et arabe), paiements, frais, statistiques, exports CSV, recherche rapide (Ctrl K), rappels.
- **Assistant** : questions, rédaction, résumé et traduction, si une clé d’API Anthropic est fournie.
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
| `ANTHROPIC_API_KEY` | Active l’assistant. Les textes saisis sont envoyés à Anthropic |
| `ASSISTANT_MODEL`, `ASSISTANT_QUOTA` | Modèle (`claude-sonnet-5-6`) et demandes par mois et par cabinet (200) |

Publié comme simple site statique, sans serveur, AVOCIUM passe en **mode démonstration** : les données restent dans le navigateur, sans comptes, messagerie, espace client ni assistant.

## Délais de recours

`src/deadlines.js` applique la loi 58-25 aux décisions rendues à partir du 24 août 2026 et les anciens délais aux décisions antérieures. Les règles viennent de commentaires publiés, pas d’une lecture du Bulletin officiel : **un avocat doit les valider**. Les rappels utilisent une date prudente, un jour avant la fin du délai franc. Le pénal et les cas inconnus demandent une saisie manuelle.

## Limites

- mahakim.ma : pas de récupération automatique, faute d’interface publique documentée.
- L’assistant n’a pas accès à une base de jurisprudence.
- La signature électronique est simple (nom, consentement, date, empreinte du fichier). Elle n’est pas qualifiée au sens de la loi 43-20.
- Les droits s’appliquent par rubrique, pas dossier par dossier.
- Les pièces jointes ne sont pas chiffrées par l’application ni analysées par un antivirus : chiffrez le disque du serveur.
- Avant d’y mettre de vrais dossiers : hébergement et sauvegardes, formalités de la loi 09-08 (CNDP), audit de sécurité.

## Technologie

React 19, Vite 7, Node.js (`node:http`, `node:sqlite`). Aucune dépendance côté serveur.
