# Novalia Assist · portail d'assistance, back-office technicien et agent IA (hackathon IAE × Orange Business)

Prototype pédagogique, non officiel. Données **SYNTHETIC** uniquement. Site : https://obs-groupe2-hackathon.github.io/agent-demo/

## Les pages

| Page | Fichiers | Rôle |
|---|---|---|
| Portail client | `index.html`, `espace-client.js`, `manuels.js` | Rubriques, questions guidées, chat, 7 manuels (86 fiches). Les règles d'abord (0 token), l'IA seulement quand elles ne concluent pas. Connexion fictive (bouton D), espace client, tickets, chat, note de satisfaction de 1 à 5 en fin de ticket (une seule question). Interrupteur **Mode démo / Cas réel**. |
| Mes demandes | `mes-demandes.html` | Historique complet des demandes du client : filtres, recherche, chat, chronologie. |
| Back-office technicien | `technicien.html` | File des tickets (filtres, filtre par technicien, recherche plein texte dans les tickets et le chat), chat en direct, processus en 7 étapes, assistance IA activable, tableau opérationnel en bandeau. Deux niveaux : N1 prend les nouveaux tickets et peut escalader ; le ticket passe dans la file « Niveau 2 », qu'un technicien N2 reprend avec l'historique, puis résout ou transmet au service expert. Niveaux définis dans les paramètres de l'Excellence opérationnelle. Mode démo : prompteur, réponses du client simulées, tickets de démo. Cas réel : aucune aide. |
| Excellence opérationnelle | `performance.html`, `perf.js`, `mode-switch.js` | Tableau du directeur : paramètres (équipe, coûts, tarifs IA, leviers ; enregistrés dans Firebase), création de valeur et ROI, comparatif sans / avec IA, DMAIC dynamique, satisfaction, optimisation de l'agent (mesures figées du labo), performance SLA. |
| Simulateur | `simulateur.html`, `scenarios.js` | Les vraies pages côte à côte (portail à gauche, back-office à droite). **Automatique** : les 15 scénarios rejoués sur une horloge virtuelle (temps humains = hypothèses). **Technicien humain** : un coéquipier traite le ticket à la main, le client répond selon sa persona ; temps réel, verdict juste / faux, export CSV, ticket et verdict enregistrés dans Firebase. Remplace l'ancien jeu de test et le labo de mesure. |
| Espace projet | `projet.html` | Livrables (Drive), tâches et relais jusqu'au 28/11, échéances, vidéo de démonstration. |
| Tableau de bord | `pilotage.html` | KPI du portail et de l'agent depuis Firestore (coût par diagnostic validé, tokens, délai), mesure figée hors connexion. |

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

## Vidéo

`projet.html` lit `media/novalia-demo-v2.mp4` (1 min 44, sous-titrée, filmée sur l'application le 25/11). Pour la lire depuis le Drive, renseigner `videoDrive` dans le tableau `DATA`.

## Mise à jour et cache

Les scripts et modules portent un numéro de version (`?v=AAAAMMJJNN`) : l'augmenter à chaque publication pour que les navigateurs rechargent tout. Si une page ne se charge pas complètement, elle affiche un message proposant Ctrl+F5.

## Sécurité

- Aucune clé de modèle dans le dépôt. Ne jamais en ajouter une.
- Base Firestore lisible par tous, sans authentification : identités et tickets fictifs uniquement, aucune donnée personnelle ou confidentielle.
- Tarifs, coûts horaires et durées de référence : hypothèses à valider par l'équipe.
- Le webhook Make du portail d'origine est retiré de ce dépôt public.
