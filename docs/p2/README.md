# Lot P2 — procédures, délais, suivi externe, notifications, portail

Toutes les données utilisées en développement et en recette automatisée sont **fictives**. Les règles de délais livrées avec le code sont **inventées** et marquées comme telles : elles servent uniquement à vérifier le moteur.

## État

| Exigence | Livré | Ce qui reste à faire hors code |
| --- | --- | --- |
| JUD-01 · Procédures et exécution | Plusieurs instances par dossier, instance parente, nature, parties par instance. Faits datés (expertise, décision, notification, recours, exécution) avec source, auteur et date d'enregistrement. Un recours ouvre l'instance d'appel ou de cassation liée. Chronologie du dossier. | — |
| JUD-02 · Délais judiciaires | Moteur de règles versionné et explicable, avec validation humaine. Délai « à vérifier » attribué et rappelé quand la règle ou la date manque. | **Règles réelles à fournir et à valider par un juriste marocain.** Aucune règle de droit n'est codée. |
| JUD-03 · Mahakim | Import du résultat copié depuis mahakim.ma (analyse locale, aperçu, confirmation). Adaptateur désactivable avec un simulateur sur données fictives, vérification aux créneaux 09:00, 12:00, 15:00 et 18:00 (Casablanca), alerte au responsable. Déduplication, délai d'attente, reprises progressives, file de validation, âge des données. | **L'existence d'un accès autorisé n'est pas établie.** Aucun accès réel n'est implémenté (voir plus bas). |
| COM-01 · Notifications | File transactionnelle et dédupliquée, interne, courriel et WhatsApp selon la configuration, envoi manuel ou automatique. Préférences, modèles validés, heure de Casablanca, annulation, historique des statuts. Rappels de fournisseur signés et rejouables. | **Prestataire courriel/WhatsApp à contractualiser.** Sans lui, les messages externes passent en échec visible. |
| COM-02 · Portail client | Compte invité rattaché aux clients représentés, invitations expirables et révocables. Publication explicite d'une audience, d'un état ou d'une version de pièce. Dépôt du client en quarantaine. Révocation immédiate. Écran portail et acceptation de l'invitation. | — |

## Recette

`cd server && npm test` lance [test/p2.e2e.ts](../../server/test/p2.e2e.ts), qui contient un test par critère :

| Critère du cahier | Test |
| --- | --- |
| « depuis la première instance, retrouver le jugement, sa notification, l'appel et sa première audience » | JUD-01, premier test |
| Fins de mois, jours fériés, changement de règle et saisie rétroactive, avec des jeux de référence | [src/delais/moteur.spec.ts](../../server/src/delais/moteur.spec.ts) (jeux de [jeux-reference.fictifs.json](../../server/src/delais/jeux-reference.fictifs.json)) et JUD-02, quatrième test |
| « deux synchronisations identiques, un changement, une interruption et une reprise » | JUD-03 |
| « un renvoi annule le rappel précédent ; un échec fournisseur reste visible et relançable » | COM-01, premier test |
| « deux clients d'une même affaire peuvent recevoir des pièces différentes ; la révocation coupe la consultation et le téléchargement suivants » | COM-02, premier test |

## Interface (mode serveur)

Les écrans sont en arabe, avec le menu à droite. Toutes les saisies se font dans la page, sans fenêtre.

- **Fiche dossier, onglet « المساطر والآجال »** ([src/Judiciaire.jsx](../../src/Judiciaire.jsx)) : on y retrouve :
  - les instances en arbre (première instance, puis appel ou cassation liés), avec leurs audiences et leurs faits ;
  - sous chaque jugement : la notification, le recours, l'instance ouverte et sa première audience. C'est le parcours demandé par la recette JUD-01 ;
  - les délais avec leur statut, le motif d'un délai « à vérifier », le calcul expliqué étape par étape en arabe, la règle et le jeu utilisés, et un avertissement quand la règle est fictive ;
  - la validation d'un délai, ou sa correction avec justification obligatoire ;
  - le suivi externe : activation, synchronisation, fraîcheur et âge des données. Quand la source est désactivée, l'écran indique que la saisie manuelle reste disponible ;
  - les écarts à accepter ou rejeter ;
  - la chronologie, avec la source, l'auteur et la date d'enregistrement de chaque élément ;
  - le portail : publication d'un état, d'une audience ou d'une pièce par client, invitation (le jeton n'est affiché qu'une fois) et révocation.
- **Carte « آجال الطعن »** dans le résumé de la fiche : elle liste les délais de recours ouverts.
- **Page « الآجال والتنبيهات »** ([src/Delais.jsx](../../src/Delais.jsx)) : on y retrouve :
  - les délais du cabinet, filtrés : à vérifier, à valider, dépassés, validés ;
  - la file des écarts ;
  - les envois en échec (relancer ou annuler) et ceux qui attendent un envoi manuel ;
  - la boîte interne.
- **Portail client** ([src/Portail.jsx](../../src/Portail.jsx)) : un compte CLIENT n'accède qu'à cet écran. Il y voit les dossiers où quelque chose lui a été publié, les états, les audiences et les pièces publiés, et il peut déposer une pièce, qui passe en quarantaine. L'écran de connexion permet d'accepter une invitation (« لدي رمز دعوة »).

Une base de développement créée avant ce lot reçoit le référentiel fictif avec `npm run db:seed`. Le seed ne recrée pas les cabinets existants.

Vérification locale de l'interface, le 9 décembre 2026, avec un navigateur sans affichage, sur des données fictives. La source externe et le fournisseur étaient les simulateurs. 21 contrôles sur 21 sont passés :
- la décision sans notification donne un délai « à vérifier » ;
- la notification donne un délai calculé et expliqué, qui est ensuite validé ;
- une correction avec justification est acceptée ;
- l'appel est formé, puis sa première audience est retrouvée depuis la première instance ;
- la chronologie est complète ;
- la synchronisation simulée fonctionne ;
- une publication est faite, l'invitation est acceptée et le client consulte puis dépose une pièce ;
- après révocation, la consultation est coupée ;
- aucune fenêtre ne s'est ouverte.

Le scénario de démonstration locale passe toujours (19 contrôles sur 19).

## JUD-02 · Comment fonctionne le moteur de délais

Une **règle** donne :

- la voie de recours (`APPEL`, `CASSATION`…, codes libres du référentiel) ;
- le niveau et la nature d'instance concernés ;
- le fait déclencheur (notification, décision…) ;
- la durée et son unité (jours, mois) ;
- le mode de comptage (calendaire ou jours ouvrés) ;
- les jours de semaine non ouvrés ;
- le comptage ou non du premier jour, et le délai franc ;
- le report au premier jour ouvré ;
- la période d'effet et la source.

Les jours non ouvrés (fériés) sont portés par le jeu de règles.

**Cycle de vie du référentiel :**

1. L'associé saisit un jeu de règles (`POST /delais/jeux`). Il est en **brouillon**, donc inutilisé.
2. Il l'enregistre comme **validé** (`POST /delais/jeux/:id/validation`) avec le nom du juriste et la référence de sa validation.
3. Le jeu est alors figé : un déclencheur SQL refuse toute modification. Une correction passe par une nouvelle version. Les délais déjà calculés gardent leur explication.
4. Un jeu marqué `fictif` ne peut pas être validé en recette ni en production.

**Choix de la règle.** La règle retenue est celle en vigueur **à la date du fait déclencheur**. Une notification saisie aujourd'hui pour une date passée suit donc la règle de l'époque. Si plusieurs règles conviennent, la plus spécifique l'emporte, puis la plus récente.

**Cycle de vie d'un délai :**

- **À vérifier.** Le délai n'a pas de date. Le motif est l'un de : règle manquante, règle non en vigueur, date de notification manquante, date de décision manquante. Il est attribué au responsable du dossier (sinon à un associé) et un rappel interne est mis en file.
- **Calculé.** L'explication est enregistrée étape par étape : point de départ, premier jour exclu, ajout, fin de mois, délai franc, reports avec leur motif. La règle, le jeu, la source et le juriste sont cités. Un rappel « à valider » est envoyé.
- **Validé.** Seul un avocat ou un associé valide. Une date différente du calcul, ou un délai « à vérifier », exige une justification.
- **Recalculé.** Corriger la date d'une notification ou d'une décision, ou l'annuler, recalcule le délai. Un délai déjà validé repasse alors en « calculé », à revalider, avec un rappel.
- **Fait.** Former le recours (`POST /evenements/:id/recours`) marque le délai correspondant comme fait.

`POST /delais/simulation` calcule sans rien écrire. Le juriste s'en sert pour contrôler le référentiel sur ses propres jeux de référence.

## JUD-03 · Source externe (Mahakim)

- **Aucun accès automatique réel n'est implémenté.** Nous n'avons trouvé ni API ouverte aux cabinets, ni convention d'accès. Interroger le portail public de façon automatisée sans autorisation écrite n'est pas acceptable. De plus, le portail bloque les requêtes automatiques (page « لقد رصدنا نشاطًا غير معتاد »), et ce blocage n'est pas contourné.
- **Import du résultat copié (disponible sans autorisation).** L'avocat ouvre lui-même le suivi du dossier sur mahakim.ma, copie le texte du résultat (Ctrl+A, Ctrl+C) et le colle dans la fiche dossier, onglet « المساطر والآجال », bloc « تتبع محاكم ».
  - `POST /procedures/:id/suivi/import/apercu` analyse le texte **sur le serveur du cabinet** ([src/mahakim/import-texte.ts](../../server/src/mahakim/import-texte.ts)) et n'écrit rien. Aucune donnée n'est envoyée à un service externe, et le texte n'est pas conservé.
  - L'analyse lit les dates, l'heure et des mots-clés (جلسة، حكم، تبليغ، خبرة…), que le tableau ait été copié une rangée par ligne ou une cellule par ligne. Le numéro du dossier est reconnu dans les deux ordres (`69902/8221/2026` ou `2026/8221/69902`).
  - `POST /procedures/:id/suivi/import` exige `confirme: true`. Il refuse un texte dont le numéro ne correspond pas à l'instance (`409 REFERENCE_DIFFERENTE`), puis passe par le même circuit qu'une synchronisation : clés stables `TYPE:AAAA-MM-JJ:n`, aucun doublon si le même résultat est collé deux fois, écarts en file de validation.
  - Le journal indique l'origine (`IMPORT_MANUEL` ou `AUTOMATIQUE`) et l'auteur. Un premier import rattache l'instance au portail sans activer la vérification automatique.
  - **À confirmer sur de vrais résultats :** l'analyse a été écrite et testée sur des textes fictifs. Elle doit être vérifiée sur quelques résultats réels copiés depuis le portail (anonymisés), puis ajustée au besoin dans les tests de [import-texte.spec.ts](../../server/src/mahakim/import-texte.spec.ts).
- **Ouverture du suivi depuis AVOCIUM (mode démo et mode serveur).** Le bouton « تتبع على mahakim.ma » (à côté du numéro dans la fiche, onglet « الجلسات », bloc « تتبع محاكم ») copie le numéro complet attendu par le portail, puis ouvre la page publique https://www.mahakim.ma/suivi/dossier-suivi dans une fenêtre nommée, placée à gauche de l'écran. Le numéro complet s'écrit année + code + numéro, sans séparateur (2025 + 1201 + 123 → `20251201123`). Le numéro, le code et l'année se copient aussi séparément. Le découpage est fait par [src/mahakim.js](../../src/mahakim.js) : un numéro incomplet ou ambigu n'est pas deviné. L'import accepte aussi cette forme complète dans le texte collé.
- **API interne du portail non utilisée.** Le site appelle en GET une API REST interne (`/middleware/api/SuiviDossiers/` : `ListeJuridictions2Instance`, `Juridictions1Instance`, `CarteDossier`, `ListeDicisions`, `ListeParties`, `ListeAvocats`). Elle n'est ni documentée ni ouverte : paramètres et réponses chiffrés, protection anti-robot avec jeton. AVOCIUM ne l'appelle pas et ne reproduit ni le chiffrement ni le jeton. L'adaptateur automatique ne sera écrit qu'après un accès officiel accordé par le ministère de la Justice (demande via https://www.mahakim.ma/contact).
- **Prérequis avant d'activer une source réelle :** obtenir l'autorisation, écrire l'adaptateur derrière l'interface `SourceJudiciaire` ([src/mahakim/source.ts](../../server/src/mahakim/source.ts)), puis le recetter avec le même test que le simulateur.
- **Modes (`MAHAKIM_MODE`) :**
  - `desactive` (par défaut) : la synchronisation est tracée comme indisponible et la saisie manuelle reste entière ;
  - `simulateur` : données fictives, interdit en production.
- **Synchronisation.** Les vérifications automatiques ont lieu aux créneaux `MAHAKIM_CRENEAUX` (par défaut 09:00, 12:00, 15:00 et 18:00, heure de Casablanca). L'appel à la source est borné par `MAHAKIM_DELAI_MS`. Après un échec, les reprises s'espacent : 1 min, 2, 4… jusqu'à 6 h au plus. Les données déjà importées sont conservées. Une actualisation demandée à l'écran est limitée à une par minute et par instance (`MAHAKIM_ATTENTE_SECONDES`, `429 PATIENTER`).
- **Alerte.** Quand une vérification du worker trouve du nouveau, le responsable du dossier reçoit un message `nouveaute_mahakim` (interne, et courriel ou WhatsApp si le cabinet a validé un modèle de ce code). Les variables `{{suivi.nouveautes}}` et `{{suivi.ecarts}}` donnent le nombre d'éléments nouveaux et d'écarts. Une actualisation ou un import fait à l'écran ne déclenche pas d'alerte.
- **Déduplication.** Chaque élément devient un fait de source `MAHAKIM`, dédupliqué par sa clé externe (contrainte unique).
- **File de validation.** Deux cas y mènent :
  - un élément modifié côté source ;
  - une audience future inconnue du cabinet.

  L'avocat accepte ou rejette chaque écart. Une acceptation déplace ou crée l'audience, replanifie les rappels et recalcule les délais. Rien n'est écrasé sans validation.
- **Âge des données.** `GET /procedures/:id/suivi` renvoie le dernier succès, l'âge en minutes, la fraîcheur (`A_JOUR`, `ANCIENNE`, `EN_ECHEC`, `JAMAIS`) et le journal des passages.

## COM-01 · Notifications

- **Canaux.** Le canal interne est toujours actif. Le courriel et WhatsApp s'ouvrent par la configuration du cabinet (`PUT /notifications/configuration`, associé). Un client n'est contacté que sur les canaux qu'il a acceptés (`PUT /parties/:id/preference-contact`).
- **Mode d'envoi** par modèle : automatique, ou manuel. En manuel, le message attend `POST /notifications/:id/envoi`.
- **Rappels d'audience.** Ils partent la veille à 09:00 (réglable), à l'heure de **Casablanca**. Le décalage, y compris pendant Ramadan, vient de la base de fuseaux, sans valeur codée en dur.
  - La clé de chaque rappel contient la date de l'audience. Un renvoi ou un déplacement annule les anciens rappels et en planifie de nouveaux.
- **Modèles.** Ils sont versionnés et n'utilisent que des variables d'une liste blanche. Un autre associé que l'auteur les valide, sauf dans un cabinet à un seul associé. Seul un modèle validé part vers un canal externe.
- **File.**
  - Les messages sont écrits dans la transaction de l'événement.
  - Ils sont dédupliqués par événement, destinataire et canal.
  - Le worker les envoie avec un bail de 5 minutes et une clé d'idempotence chez le fournisseur.
  - Il fait trois tentatives espacées, puis passe le message en **échec visible** (`GET /notifications?statut=ECHEC`) et relançable (`POST /notifications/:id/relance`).
  - Chaque changement de statut est inscrit dans un historique en insertion seule.
- **Rappels du fournisseur.**
  - Ils arrivent sur `POST /notifications/rappels/:fournisseur`, une route publique. L'en-tête `X-Avocium-Signature: t=<unix>,v1=<HMAC-SHA256("t.corps")>` est vérifié avec `NOTIF_RAPPEL_SECRET`, sur 5 minutes au plus.
  - Un identifiant d'événement déjà reçu est ignoré : le rejeu ne crée pas de doublon.
  - Un statut plus ancien n'écrase jamais un statut plus avancé.
- **Fournisseur.** Le fournisseur `simule` sert au développement et aux tests, et il est interdit en production. Aucun prestataire réel n'est branché.

## COM-02 · Portail client

- **Invitation.** L'invitation (`POST /portail/invitations`, associé ou avocat) porte les parties représentées. À l'acceptation, le compte invité est rattaché à ces clients. Elle expire et se révoque. Un membre du cabinet qui accepte une invitation au portail ne change pas de rôle.
- **Publication explicite.** On peut publier :
  - une version de pièce (`POST /documents/versions/:vid/publications`) ;
  - une audience (`POST /dossiers/:id/publications`, type `AUDIENCE`). Le client reçoit alors les rappels ;
  - l'état du dossier, avec un message (type `STATUT`).

  Le retrait se fait par `DELETE /publications/:id`. Lors d'un renvoi, la publication suit la nouvelle audience.
- **Côté client.**
  - `GET /portail/dossiers` et `GET /portail/dossiers/:id` montrent uniquement les éléments publiés pour ses parties. Ni description ni étape interne n'apparaissent.
  - `POST /portail/dossiers/:id/documents` dépose une pièce en quarantaine. Le cabinet la voit ; les autres clients ne la voient pas.
- **Révocation.**
  - Retirer un client représenté (`DELETE /portail/acces/:appartenanceId/parties/:partieId`) coupe la consultation et le téléchargement dès la requête suivante.
  - La révocation complète (`POST /portail/acces/:appartenanceId/revocation`) ferme aussi les sessions.

## Routes ajoutées

| Méthode et route | Droit |
| --- | --- |
| `GET /dossiers/:id/procedures` · `POST /dossiers/:id/procedures` | `judiciaire.lire` / `judiciaire.ecrire` |
| `POST /procedures/:id/evenements` · `GET /evenements/:id` · `PATCH /evenements/:id` · `POST /evenements/:id/annulation` | `judiciaire.*` |
| `POST /evenements/:id/recours` · `POST /evenements/:id/rattachement` | `judiciaire.ecrire` |
| `GET /dossiers/:id/chronologie` | `judiciaire.lire` |
| `GET /delais/jeux` · `POST /delais/simulation` | `delai.lire` |
| `POST /delais/jeux` · `POST /delais/jeux/:id/validation` · `POST /delais/jeux/:id/retrait` | `regle.gerer` |
| `GET /dossiers/:id/echeances` · `GET /echeances?statut=&du=&au=&miennes=` | `delai.lire` |
| `POST /echeances/:id/validation` · `PATCH /echeances/:id` (attribution) | `delai.valider` |
| `GET /suivi/source` · `GET /procedures/:id/suivi` | `judiciaire.lire` |
| `POST /procedures/:id/suivi` · `DELETE /procedures/:id/suivi` · `POST /procedures/:id/suivi/synchronisation` | `suivi.gerer` |
| `GET /divergences` · `POST /divergences/:id/acceptation` · `POST /divergences/:id/rejet` | `judiciaire.lire` / `divergence.traiter` |
| `GET /notifications` · `GET /notifications/:id` · `GET /notifications/miennes` · `GET /notifications/configuration` | `notification.lire` |
| `POST /notifications/:id/envoi` · `…/relance` · `…/annulation` | `notification.gerer` |
| `PUT /notifications/configuration` · `POST /modeles-messages` · `POST /modeles-messages/:id/validation` | `notification.configurer` |
| `PUT /parties/:id/preference-contact` · `PUT /moi/preference-contact` | `partie.ecrire` / utilisateur |
| `POST /notifications/rappels/:fournisseur` | public, signature HMAC |
| `POST /portail/invitations` · `DELETE /portail/invitations/:id` · `GET /portail/acces` · `DELETE /portail/acces/:a/parties/:p` · `POST /portail/acces/:a/revocation` | `portail.inviter` |
| `POST /dossiers/:id/publications` · `GET /dossiers/:id/publications` · `DELETE /publications/:id` | `portail.publier` |
| `GET /portail/dossiers` · `GET /portail/dossiers/:id` · `POST /portail/dossiers/:id/documents` | compte client |

## Configuration

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NOTIF_FOURNISSEUR` | `aucun` | `simule` en développement (interdit en production) |
| `NOTIF_RAPPEL_SECRET` | — | Secret HMAC des rappels du fournisseur (32 caractères au moins) |
| `MAHAKIM_MODE` | `desactive` | `simulateur` : données fictives (interdit en production) |
| `MAHAKIM_DELAI_MS` | `10000` | Délai d'attente d'un appel à la source |
| `MAHAKIM_CRENEAUX` | `09:00,12:00,15:00,18:00` | Créneaux quotidiens de vérification automatique (heure de Casablanca) |
| `MAHAKIM_ATTENTE_SECONDES` | `60` | Attente minimale entre deux actualisations demandées à l'écran |

Le worker (`npm run worker`) traite les pièces en quarantaine, la file des notifications et les suivis arrivés à échéance.
