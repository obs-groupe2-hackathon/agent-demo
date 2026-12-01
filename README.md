# Novalia Assist · portail d'assistance, back-office technicien et agent IA (hackathon IAE × Orange Business)

Prototype pédagogique, non officiel. Données **SYNTHETIC** uniquement. Site : https://obs-groupe2-hackathon.github.io/agent-demo/

## Les pages (solution B2B industrielle)

| Page | Fichiers | Rôle |
|---|---|---|
| Portail client entreprises | `index.html` | Connexion d'un contact d'entreprise (bouton D : contact fictif) avec aperçu du contrat et des équipements couverts ; contrat (formule, validité, délais P1 à P4, plage de service) ; équipements (couverture, dernière intervention, alarmes de télésurveillance) ; demande d'intervention qualifiée (site, équipement, code défaut, impact, risque) ; suivi des demandes de la société tous canaux confondus, intervention planifiée, note de satisfaction. |
| Centre de service | `console.html`, `fs-b2b.js` | Console omnicanale dans l'esprit d'un CRM Field Service : file des cas (e-mail, téléphone, portail, appli technicien) triée par SLA, vues et recherche ; fiche du cas (compte, contact et habilitation, actif, contrat et droits, historique et alarmes, chronologie unique) ; création rapide d'appel téléphonique ; réponse sur le canal choisi ; copilote (règles PROC-GEN-00, modèle seulement si besoin, rédaction de réponse par l'IA) ; ordre de travail (technicien proposé selon spécialité, région et charge ; créneau dans le SLA ; sur site ; clôture) ; niveaux N1 et N2. |
| Cas et ordres de travail | `liste.html` | Vues façon Field Service (cas, OT, réservations, comptes, contacts, contrats, actifs, alertes, historique) : filtres par colonne, graphiques, export, phase du processus. |
| Planning | `planning.html` | Tableau de planification : ressources × heures, réservations par état, exigences non planifiées à glisser-déposer, contrôle SLA, planification automatique. |
| Appli technicien | `appli.html` | Appli mobile : interventions du jour, site et accès, actif, article de connaissance, pièces, en route → sur site → compte rendu et clôture. |
| Téléphone client | `telephone.html` | Téléphone à touches, serveur vocal, conversation en direct qui crée un cas « en ligne ». |
| Simulateur | `simulateur.html` | Les vraies pages (portail et console) pilotées sur une horloge virtuelle : tickets du cas rejoués sans IA (temps et actions du journal) puis avec copilote ; SLA, temps, coût, export CSV. Mode coéquipier en direct. |
| Excellence opérationnelle | `performance.html`, `perf.js` | Section 0 : SLA du centre de service (intervention, 1re réponse, backlog à risque, 1re intervention réussie, escalade N2, délai de résolution, opportunités de devis, satisfaction), par canal et par priorité ; référence humaine du journal ; dernier rejeu du simulateur. Puis paramètres, création de valeur, ROI du cas, DMAIC, satisfaction, temps de traitement. |
| Banc d'essai du cas Orange | `banc.html`, `agent-b2b.js`, `data/orange/orange.json` | Humain / agent initial / agent optimisé sur les 248 tickets du cas, CpBT, seuil de rentabilité, traçabilité, CSV. |
| Espace projet | `projet.html` | Livrables, évolutions, relais, échéances. |

Les anciennes pages grand public sont archivées (`grand-public.html`, `archive-technicien-b2c.html`) et retirées de la navigation ; `technicien.html` et `mes-demandes.html` redirigent vers la nouvelle solution.

`jeu.html` et `labo.html` redirigent vers le simulateur (anciens liens partagés).

## L'IA : relais de l'équipe ou clé personnelle

- **Relais de l'équipe (recommandé)** : `worker/novalia-ia.js` est un Cloudflare Worker qui garde la clé Groq de l'équipe dans un **secret Cloudflare** (`GROQ_API_KEY`) et transmet les appels du site. Personne n'a besoin de saisir de clé. Protections : origine autorisée (le site GitHub Pages), un seul modèle (`openai/gpt-oss-20b`), messages et réponses plafonnés, 20 appels par minute et 400 par jour et par adresse IP.
  1. Cloudflare → Workers & Pages → Create → Worker « novalia-ia » → coller `worker/novalia-ia.js` → Deploy (ou `npx wrangler deploy` dans `worker/`).
  2. Worker → Settings → Variables and Secrets → **Add → Secret** `GROQ_API_KEY` = la clé Groq de l'équipe. La clé ne va jamais dans le code, GitHub ou Teams.
  3. Coller l'adresse du Worker (`https://novalia-ia.<compte>.workers.dev`) dans `relay-config.js` (`RELAY_URL`) : ce n'est pas un secret.
  4. Vérifier : `https://novalia-ia.<compte>.workers.dev/v1/sante` doit répondre `"cle_configuree": true`.
- **Clé personnelle** : sans relais (`RELAY_URL` vide), ou en choisissant un autre fournisseur, chacun colle sa clé dans « Connecter l'IA » ; elle reste dans son navigateur.
- **Sans IA** : le mode démo simule l'IA à partir des scénarios ; le portail fonctionne avec ses seules règles.

## Données : une seule base Firebase pour toute l'équipe

`firebase-config.js` (public) pointe vers le projet `agent-demo-iae`. Collections en création seule (`firestore.rules`) : `tickets`, `ticket_events` (messages, étapes, statuts, appels IA, avis, verdicts), `parametres_direction` (paramètres du tableau de l'excellence opérationnelle, la version la plus récente fait foi), `demandes`, `diagnostics_produits`, `conversations`, `validations`, `essais`. **Republier `firestore.rules` dans la console Firebase après chaque version qui le modifie**, sinon les enregistrements sont refusés. Sans Firestore, repli automatique en local (même navigateur).

### Résultat de l'agent optimisé sur le cas, à lire avec prudence

Règles seules (0 token) : 248 actions conformes sur 248. Au premier passage, avant ajustement, 166 sur 174 en développement et 70 sur 74 en validation. Les ajustements ont aussi regardé les tickets de validation en échec : le score de validation n'est donc pas une mesure indépendante. Il faut un jeu de tickets neuf pour mesurer la généralisation. Référence humaine du journal : 224 actions conformes sur 248 (90,3 %).

Au volume du cas (environ 146 tickets par mois), le socle (3 000 € par mois et 30 000 € amortis sur 12 mois) rend le CpBT de l'agent supérieur au CpBT humain ; hors socle, il est d'environ 2,5 €. Le banc d'essai affiche le volume à partir duquel l'agent devient rentable.

Les données du cas (`data/orange/`) sont fictives, fournies par Orange Business pour le hackathon. Le dépôt étant public, l'équipe confirme qu'elle peut les publier, sinon elle n'en garde qu'un échantillon.

## Vidéo

`projet.html` lit `media/novalia-demo-v2.mp4` (1 min 44, sous-titrée, filmée sur l'application le 25/11). Pour la lire depuis le Drive, renseigner `videoDrive` dans le tableau `DATA`.

Film de présentation par Guillaume, technicien terrain virtuel (2 min 07, réalisé le 29/11 avec HeyGen et HyperFrames) :

- page web : `film.html` (https://obs-groupe2-hackathon.github.io/agent-demo/film.html), qui lit `media/novalia-assist-guillaume.mp4` et son affiche ;
- fichier original en 1080p : Release `film-guillaume-v1` ;
- import automatique : `.github/workflows/import-film.yml` (liens HeyGen valables jusque vers le 6/12/2026).

Le film suit le banc d'essai avec l'hypothèse d'un investissement amorti sur **6 mois** (et non 12) : 57,31 € par diagnostic validé pour l'agent au volume du cas, contre 20,73 € pour l'humain, et un seuil de rentabilité vers 440 tickets par mois.

## Mise à jour et cache

Les scripts et modules portent un numéro de version (`?v=AAAAMMJJNN`) : l'augmenter à chaque publication pour que les navigateurs rechargent tout. Si une page ne se charge pas complètement, elle affiche un message proposant Ctrl+F5.

## Sécurité

- Aucune clé de modèle dans le dépôt. Ne jamais en ajouter une.
- Base Firestore lisible par tous, sans authentification : identités et tickets fictifs uniquement, aucune donnée personnelle ou confidentielle.
- Tarifs, coûts horaires et durées de référence : hypothèses à valider par l'équipe.
- Le webhook Make du portail d'origine est retiré de ce dépôt public.
