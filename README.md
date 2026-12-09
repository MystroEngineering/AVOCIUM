# AVOCIUM — Application React de gestion d'un cabinet d'avocat

Prototype de logiciel de gestion juridique pour un cabinet au Maroc.

## Fonctionnalités disponibles

- Frais liés aux dossiers, avec totaux filtrés, vues tableau/cartes, impression, export CSV et préparation d’un courriel.
- Modèles de contrats, d’honoraires et de correspondance en arabe, français ou anglais, avec variables issues du dossier, aperçu, export texte et impression.

- Interface en arabe, contenu de droite à gauche et menu à gauche. L’accueil ouvre le tableau de bord analytique.
- Périodes, graphiques, alertes, export CSV compatible Excel et impression PDF via le navigateur. Les montants encaissés sont regroupés selon la date de la facture correspondante.
- Dossiers avec vue cartes ou tableau, recherche, compteurs et filtre des archives.

- Tableau de bord des dossiers, audiences, clients et honoraires
- Création, modification et suppression des dossiers judiciaires
- Fichier clients (personnes physiques et morales)
- Suivi et calendrier sous forme de liste des audiences
- Documents et mémoires avec pièces jointes locales, recherche, téléchargement et impression des fiches.
- Répertoire des tribunaux et suivi des tâches avec calendrier et Kanban.
- Audiences en liste, semaine, mois ou Kanban.
- Facturation par client ou facture, lignes détaillées, TVA paramétrable et suivi des retards.
- Factures, règlements partiels et calcul du solde
- Recherche, filtres, exports CSV, interface responsive
- Données de démonstration fictives, sauvegardées dans le `localStorage` du navigateur

## Installation

Pré-requis : Node.js 20.19+ ou 22.12+ et npm.

```bash
npm ci
npm run dev
```

Ouvrir l'URL locale affichée par Vite (habituellement `http://localhost:5173`).

Compilation de production :

```bash
npm run build
npm run preview
```

## IMPORTANT : limites de cette version

Cette version est destinée aux essais avec des données fictives. Les données sont enregistrées uniquement dans le navigateur (non chiffrées, non synchronisées, sans sauvegardes serveur). Les pièces jointes sont conservées dans IndexedDB sur le navigateur utilisé. Le marquage de confidentialité sert au classement et ne contrôle pas les accès. Les utilisateurs, autorisations, authentification et notifications restent à implémenter.

Ne pas importer de dossiers réels, données personnelles sensibles ou pièces confidentielles.

## Serveur partagé (lot P0, en cours)

Le dossier [server/](server/) contient l'API partagée : NestJS, PostgreSQL et migrations Prisma. Elle couvre le socle et la sécurité du cahier des charges v1.0 (SOC-01 à SOC-04, SEC-01 à SEC-06) :

- comptes, MFA, sessions et droits par dossier ;
- pièces en quarantaine et chiffrées ;
- journal d'audit non modifiable ;
- sauvegarde et restauration vérifiées ;
- reprise des données des navigateurs.

L'interface n'est pas encore branchée sur cette API : elle fonctionne toujours en local, comme décrit ci-dessus. Le bouton « تصدير البيانات للترحيل » (Paramètres) exporte les données de ce navigateur pour la reprise.

- Démarrage, sauvegarde, reprise, retour arrière : [docs/p0/exploitation.md](docs/p0/exploitation.md)
- Statut par exigence : [docs/p0/README.md](docs/p0/README.md)
- Résultats de recette : [docs/p0/recette.md](docs/p0/recette.md)
- API : [docs/p0/api-v1.md](docs/p0/api-v1.md)
- Permissions : [docs/matrice-permissions.md](docs/matrice-permissions.md)
- Sécurité et paramètres : [docs/p0/securite.md](docs/p0/securite.md)
- Données personnelles : [docs/p0/donnees-personnelles.md](docs/p0/donnees-personnelles.md)

## Évolutions nécessaires avant production

1. API Node.js (NestJS/Express) + PostgreSQL (Prisma), migrations, validation et transactions.
2. Authentification MFA, sessions sécurisées, gestion des rôles (administrateur, avocat, assistant, comptabilité), contrôles d'accès **par dossier** côté API.
3. Gestion documentaire sécurisée (stockage objet privé, antivirus, versionnement, permissions, historique d'accès).
4. Audit d'accès et des modifications, sauvegardes chiffrées et procédures de restauration.
5. Agenda et rappels d'audience avec fuseau horaire `Africa/Casablanca`, calendrier judiciaire et notifications.
6. Facturation avec numérotation, reçus, taxes et mentions légales adaptées au contexte marocain.
7. Conformité à la législation marocaine applicable (notamment loi 09-08 et obligations de confidentialité professionnelle), revue juridique et tests de sécurité avant mise en service.

## Technologie

React 19, Vite 7, lucide-react, CSS responsive. Aucune dépendance à un service externe côté données.
