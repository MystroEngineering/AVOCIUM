# Inventaire des données personnelles (SEC-06)

> **Statut : proposition à faire valider par le cabinet et son conseil avant toute mise en production.** Cadre marocain à vérifier : loi 09-08 et formalités auprès de la CNDP, secret professionnel de l'avocat, règles de conservation des archives. Les durées ci-dessous sont des hypothèses de travail, pas des choix arrêtés.

## Traitements et données

| Donnée (table) | Personnes concernées | Finalité | Destinataires | Durée proposée (à valider) |
| --- | --- | --- | --- | --- |
| Nom, courriel, empreinte du mot de passe, secret MFA chiffré (`Utilisateur`) | Membres du cabinet, clients ayant un accès au portail | Authentification, traçabilité | Administration du cabinet | Durée du compte, puis désactivation. Conservation tant que le journal d'audit y fait référence. |
| Invitation : courriel, rôle (`Invitation`) | Futurs membres ou clients | Création de compte | Administration du cabinet | 72 h par défaut (validité). Purge à définir. |
| Sessions : empreinte du jeton, dates (`Session`) | Utilisateurs | Sécurité des sessions | Aucun | 12 h au plus en usage. Purge des sessions expirées à planifier. |
| Parties : nom, alias, identifiant (CIN, RC), téléphone, courriel, adresse (`Partie`) | Clients, adversaires, tiers, experts | Gestion des affaires, contrôle des conflits | Avocats et secrétariat affectés, associé | Durée de l'affaire, puis archivage selon la règle du cabinet |
| Contenu des dossiers, audiences, tâches (`Dossier`, `Audience`, `Tache`) | Parties | Suivi des affaires | Membres affectés. Le client ne voit que ce qui est publié pour lui. | Idem |
| Pièces (`Document`, `DocumentVersion`, fichiers chiffrés) | Parties, tiers | Constitution du dossier | Membres affectés, client si publication | Idem. Le retrait d'une pièce conserve la trace mais coupe l'accès. |
| Factures, paiements (`Facture`, `Paiement`) | Clients | Facturation, comptabilité | Comptabilité, associé, avocat affecté (lecture) | Durée légale comptable, à confirmer |
| Notifications : destinataire, contenu minimal (`Notification`) | Clients, membres | Rappels | Prestataire d'envoi, quand il sera activé | À définir (proposition : 1 an) |
| Journal d'audit : acteur, action, objet, IP (`EvenementAudit`) | Utilisateurs | Sécurité, preuve | Associé | À définir. Non modifiable par l'application. |
| Journaux applicatifs (sortie standard) | Utilisateurs (IP, route) | Exploitation | Exploitant | Proposition : 30 jours. Contenu sensible exclu par masquage. |
| Sauvegardes chiffrées | Toutes les données ci-dessus | Continuité | Exploitant (clé détenue séparément) | Rotation à définir. Proposition : 30 copies quotidiennes et 12 mensuelles. |

## Prestataires et hébergement

| Prestataire | Usage | Pays | État |
| --- | --- | --- | --- |
| Hébergeur de la recette et de la production | Base, pièces, API | **À choisir** : hébergement au Maroc à examiner avec le cabinet | Non décidé |
| Antivirus (ClamAV) | Analyse des pièces | Même hôte (aucune donnée ne sort) | Prévu |
| Courriel, WhatsApp | Rappels (COM-01) | Selon le prestataire | **Non activé** : aucun envoi externe |

## Droits des personnes et minimisation

- **Messages externes.** Aucun envoi n'est activé. Le contenu qui sera envoyé, par exemple « audience le JJ/MM à HH:MM, tribunal X », sera convenu avec le cabinet. Il ne contiendra pas l'objet de l'affaire.
- **Ce qui existe déjà :**
  - rectification d'une partie (`PATCH /parties/:id`) ;
  - désactivation d'un compte, qui révoque ses sessions ;
  - export CSV des dossiers selon les droits.
- **À créer après validation** : export de toutes les données d'une personne, registre des demandes, purge planifiée avec suspension lorsqu'une conservation est requise (contentieux en cours, obligation légale).
- **Développement.** Seules des données fictives sont utilisées (`@exemple.test`, noms « fictif »). Aucun dossier réel n'est présent dans le dépôt.
