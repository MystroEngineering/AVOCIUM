# Matrice des permissions — SEC-02

Source de vérité : [server/src/access/policy.ts](../server/src/access/policy.ts). Ce tableau est généré depuis `MATRICE`. Si le code change, régénérer le tableau avec la commande en fin de page.

**Statut : proposition de conception, à valider par l'associé habilité du cabinet pilote avant production.**

## Principes

- **Refus par défaut.** Une action absente de la matrice pour un rôle est refusée (`403 REFUS`), et le refus est écrit dans le journal d'audit.
- **Cloisonnement par cabinet.** Chaque requête est limitée au cabinet de la session. Un objet d'un autre cabinet répond `404 INTROUVABLE`, pour ne pas révéler son existence.
- **Périmètres :**
  - `cabinet` : tous les dossiers du cabinet ;
  - `affecté` : dossiers où le membre a une affectation en cours. Le retrait de l'affectation coupe l'accès dès la requête suivante ;
  - `publié` : uniquement les éléments explicitement publiés pour les parties que représente le compte client (version de pièce, audience, état du dossier).
- **Où le contrôle s'applique.** Le même filtre de périmètre sert aux listes, compteurs, recherches, exports CSV, téléchargements (recontrôlés à chaque lecture), et aux traitements différés (worker, imports).
- **Objet hors périmètre.** Un objet d'un dossier du cabinet mais hors périmètre répond `404`. La différence entre 404 et 403 ne révèle donc rien.

## Matrice action × rôle × périmètre

| Action | ASSOCIE | AVOCAT | SECRETAIRE | COMPTABLE | CLIENT | ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| `dossier.lire` | cabinet | affecté | affecté | cabinet | publié | — |
| `dossier.creer` | cabinet | cabinet | cabinet | — | — | — |
| `dossier.modifier` | cabinet | affecté | affecté | — | — | — |
| `dossier.affecter` | cabinet | — | — | — | — | — |
| `dossier.exporter` | cabinet | affecté | — | — | — | — |
| `partie.lire` | cabinet | cabinet | cabinet | cabinet | — | — |
| `partie.ecrire` | cabinet | cabinet | cabinet | — | — | — |
| `audience.lire` | cabinet | affecté | affecté | — | publié | — |
| `audience.ecrire` | cabinet | affecté | affecté | — | — | — |
| `document.lire` | cabinet | affecté | affecté | cabinet¹ | publié | — |
| `document.deposer` | cabinet | affecté | affecté | cabinet¹ | — | — |
| `document.retirer` | cabinet | affecté | — | — | — | — |
| `document.publier` | cabinet | affecté | — | — | — | — |
| `finance.lire` | cabinet | affecté | — | cabinet | — | — |
| `finance.ecrire` | cabinet | — | — | cabinet | — | — |
| `finance.annuler` | cabinet | — | — | — | — | — |
| `finance.synthese` | cabinet | — | — | cabinet | — | — |
| `utilisateur.gerer` | cabinet | — | — | — | — | cabinet |
| `audit.lire` | cabinet | — | — | — | — | — |
| `import.executer` | cabinet | — | — | — | — | — |
| `judiciaire.lire` | cabinet | affecté | affecté | — | — | — |
| `judiciaire.ecrire` | cabinet | affecté | affecté | — | — | — |
| `delai.lire` | cabinet | affecté | affecté | — | — | — |
| `delai.valider` | cabinet | affecté | — | — | — | — |
| `regle.gerer` | cabinet | — | — | — | — | — |
| `suivi.gerer` | cabinet | affecté | affecté | — | — | — |
| `divergence.traiter` | cabinet | affecté | — | — | — | — |
| `notification.lire` | cabinet | affecté | affecté | — | — | — |
| `notification.gerer` | cabinet | affecté | affecté | — | — | — |
| `notification.configurer` | cabinet | — | — | — | — | — |
| `portail.publier` | cabinet | affecté | — | — | — | — |
| `portail.inviter` | cabinet | cabinet | — | — | — | — |

¹ La comptabilité ne voit et ne dépose que les pièces de catégorie `FINANCE` (justificatifs).

## Règles complémentaires

| Règle | Implémentation | Preuve |
| --- | --- | --- |
| La secrétaire qui ouvre un dossier doit désigner un avocat. Elle est affectée elle-même, avec l'avocat. | `dossiers.controller.ts` (création) | Parcours de référence |
| L'administration technique gère les comptes sans accès automatique au fond des affaires. | `ADMIN` n'a que `utilisateur.gerer` | `securite.e2e.ts` : « l'administration technique gère les comptes… » |
| La double authentification est obligatoire pour `ASSOCIE` et `ADMIN`. Aucun accès n'est possible avant vérification. | `ROLES_PRIVILEGIES`, `auth.guard.ts` | `securite.e2e.ts` : « MFA obligatoire pour l'associé » |
| La désactivation d'un membre révoque toutes ses sessions et termine ses affectations. | `users.controller.ts` | `securite.e2e.ts` : « désactivation… » |
| La réinitialisation de la MFA d'un tiers exige un motif et est journalisée. | `users.controller.ts` | revue de code |
| Un délai n'est tenu pour sûr qu'après validation par un avocat. Une date différente du calcul, ou un délai « à vérifier », exige une justification. | `delai.valider`, `delais.controller.ts` | `p2.e2e.ts` : « calcul explicable… validation humaine » |
| Le référentiel de délais est saisi et enregistré comme validé par l'associé, avec le nom du juriste et la référence de sa validation. Un jeu fictif ne peut pas être validé en recette ni en production. | `regle.gerer`, déclencheur SQL `regles_figees` | `p2.e2e.ts` : « référentiel versionné… » |
| Un écart avec la source externe n'est appliqué qu'après acceptation par un avocat ou un associé. | `divergence.traiter` | `p2.e2e.ts` : « deux synchronisations identiques… » |
| Configuration des canaux et validation des modèles de messages : associé seulement. Le modèle est validé par un autre associé que son auteur, sauf s'il n'y en a qu'un. | `notification.configurer` | `p2.e2e.ts` (COM-01) |
| Un client ne voit que les éléments publiés pour les parties qu'il représente : ni description ni étape internes, ni pièces d'un autre client de la même affaire. | `publie`, `portail.controller.ts` | `p2.e2e.ts` : « deux clients d'une même affaire… » |
| Un membre du cabinet invité au portail ne change pas de rôle. | `auth.controller.ts` (acceptation) | `p2.e2e.ts` |

## Vérification

La recette (`server/test/securite.e2e.ts`) construit :

- deux cabinets fictifs ;
- deux dossiers disjoints ;
- les six profils (les cinq du cahier, plus l'administrateur technique).

Pour chaque profil, elle contrôle lecture, modification, export, pièces et tableau de bord sur un dossier non affecté. Elle vérifie aussi que les listes et compteurs ne révèlent pas ce dossier. Voir [p0/recette.md](p0/recette.md).

Pour régénérer le tableau :

```bash
cd server && npm run build && node -e "const {MATRICE}=require('./dist/access/policy.js');const r=['ASSOCIE','AVOCAT','SECRETAIRE','COMPTABLE','CLIENT','ADMIN'];for(const[a,m]of Object.entries(MATRICE))console.log('| \`'+a+'\` | '+r.map(x=>m[x]||'—').join(' | ')+' |')"
```
