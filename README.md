# Portail d'assistance Novalia + agent IA (hackathon IAE × Orange Business)

Prototype pédagogique, non officiel. Données **SYNTHETIC** uniquement.

**Page d'accueil (`index.html`)** : le portail d'assistance Novalia conçu par l'équipe (rubriques, questions guidées, FAQ commerciale, chat), avec les 7 manuels de dépannage (86 fiches) de `orange-mvp/data/synthetic/base-connaissances`.
- **Les règles d'abord (0 token)** : les questions guidées et le chat répondent seuls quand une fiche correspond.
- **L'IA ensuite, seulement si les règles ne concluent pas** (« Autre problème » dans le formulaire, question hors règles dans le chat). Elle reçoit les fiches du manuel et doit en choisir une, ou répondre « aucune » : une fiche inventée est refusée. Le diagnostic affiché est le texte du manuel, avec la mention « choisie par l'IA, à valider ».
- **Bouton « Connecter l'IA »** dans l'en-tête : chacun saisit son fournisseur et sa clé (Groq par défaut). Sans clé, le portail fonctionne avec ses seules règles.
- **Mesures** : chaque parcours crée une `demande` et un `diagnostic_produit` dans Firestore (source règle / IA / aucun, tokens, coût, durée, résolu ou non), base du coût par diagnostic validé. Aucun nom ni e-mail n'y est enregistré.

**Tableau de bord (`pilotage.html`)** : indicateurs calculés en direct depuis Firestore (coût LLM par diagnostic validé, tokens, délai, part des parcours sans IA), sensibilité du ROI et limites. Hors connexion, il affiche la mesure figée du 23/11/2026.

**Labo de mesure (`labo.html`)** : comparaison agent initial / agent optimisé (jeu de test, Valider / Rejeter, coût par diagnostic validé). La connexion à l'IA est partagée avec le portail.

> Le webhook Make du portail d'origine est retiré de ce dépôt public (`HOOK` vide) : n'importe qui pourrait sinon l'appeler. Le remettre seulement dans une copie privée.

| Fichier | Rôle | Où |
|---|---|---|
| `index.html` | Portail Novalia (interface de l'équipe, manuels intégrés) | GitHub |
| `ia.js` | Couche IA du portail : connexion, choix de fiche par l'IA, enregistrement Firestore | GitHub |
| `llm.js` | Appel aux fournisseurs d'IA (partagé portail / labo) | GitHub |
| `labo.html` | Labo de mesure agent initial / optimisé | GitHub |
| `app.js` | Logique du labo | GitHub |
| `firebase-config.js` | Configuration Firebase (publique), à remplir | GitHub |
| `firestore.rules` | Règles de sécurité de la base | Collé dans la console Firebase |
| `README.md` | Ce fichier | GitHub |

**Aucune clé de modèle n'est dans ces fichiers.** Ne jamais en ajouter une.

## Partie A · GitHub Pages
1. Dans le dépôt, déposer `index.html`, `app.js`, `firebase-config.js`, `README.md` (et `firestore.rules`) à la racine. Vérifier qu'aucun nom n'a de « (1) ».
2. **Settings → Pages → Deploy from a branch**, branche `main`, dossier `/ (root)`, **Save**.
3. Attendre 1 à 2 minutes, ouvrir l'adresse affichée (`https://<compte>.github.io/<dépôt>/`).
4. Cliquer **Connecter l'IA**, laisser Groq et Modèle vide, coller la clé, **Se connecter**. Ouvrir une rubrique, répondre **Autre problème**, puis **Analyser avec l'IA**.

> Dans notre workflow, `main` est la version DEMO. Pendant le BUILD, publier Pages depuis `develop` ou tester en local (`python -m http.server` dans le dossier, puis http://localhost:8000).

## Partie B · Firestore (facultatif)
1. console.firebase.google.com → créer un projet → **Add app** → **Web (</>)**, sans Firebase Hosting → copier l'objet `firebaseConfig` et noter la version du SDK.
2. **Databases and storage → Firestore → Create database**, édition Standard, région Europe, **mode production**.
3. Onglet **Rules** : coller `firestore.rules`, **Publish**.
4. Dans `firebase-config.js`, remplacer les valeurs d'exemple. Si le SDK n'est pas en `12.0.0`, modifier `FIREBASE_VERSION` dans `app.js`.
5. Recharger avec Ctrl+F5 : la case « Enregistrer mes échanges dans Firestore » apparaît. Chaque échange crée un document dans `conversations` (question, réponse, date, fournisseur, modèle, mode, diagnostic ou relance, tokens, délai, `source: "SYNTHETIC"`), et chaque validation un document dans `validations`.

## Mesurer la valeur : agent initial vs agent optimisé
- **Deux versions de l'agent**, même modèle et mêmes cas :
  - *Agent initial* : prompt de base, mémoire de 20 messages.
  - *Agent optimisé* : prompt strict (aucune invention, 20 mots par ligne), mémoire de 6 messages, effort de raisonnement « low » pour les modèles gpt-oss sur Groq.
- **Jeu de test** : le bouton « Lancer le jeu de test (3 cas) » joue chaque cas dans une conversation neuve. Lancez-le dans un mode, puis dans l'autre.
- **Validation par l'expert** : sous chaque diagnostic, « Valider » ou « Rejeter ». Une réponse sans ligne « Diagnostic : » est comptée comme question de relance, pas comme diagnostic.
- **Comparatif** (panneau de droite) : réponses, diagnostics, validés, taux de validation, tokens moyens, délai, coût LLM et **coût LLM par diagnostic validé**. « Copier les mesures (CSV) » colle les données dans Excel.
- Le coût affiché est la part LLM seulement. Le coût complet par diagnostic validé ajoute le socle et le temps de contrôle humain (hypothèses à documenter).
- **Firestore** : chaque échange porte `mode` et `isDiagnostic` ; chaque décision de l'expert crée un document dans `validations`. **Republiez `firestore.rules`** après chaque nouvelle version (collections `demandes` et `diagnostics_produits` ajoutées pour le portail), sinon les enregistrements sont refusés.

## Dépannage
| Symptôme | Que faire |
|---|---|
| Page blanche ou 404 | Attendre 2 min ; le fichier doit s'appeler exactement `index.html` |
| « Clé refusée (401) » | Recoller la clé entière ; vérifier le fournisseur |
| « Adresse ou modèle introuvable (404) » | Vider le champ Modèle |
| « Trop de requêtes (429) » | Attendre une minute ; changer de modèle |
| « Impossible de joindre le fournisseur » | Autre réseau ; essayer Groq ; console F12 (CORS) |
| Case Firestore absente | `firebase-config.js` encore avec les valeurs d'exemple |
| « Firestore n'a pas enregistré » | Republier les règles ; aligner `FIREBASE_VERSION` |

## Sécurité
- La clé reste dans le navigateur (`localStorage`, ou `sessionStorage` si « Mémoriser » est décoché). Clé personnelle et gratuite uniquement, révoquée après la démo. Une clé d'organisation exige un relais serveur.
- Historique Firestore lisible par tous, sans authentification : aucune donnée personnelle ou confidentielle.
- Tarifs saisis dans la page : à vérifier sur le site du fournisseur et à dater (HYPOTHÈSE).

Testé avec des réponses simulées (Groq, Claude, Gemini, OpenAI, repli de modèle, erreurs 401/404/429/réseau, oubli de la clé). **Non testé** : appels réels aux fournisseurs, SDK Firebase réel, règles dans la console. À rejouer en entier avant la démo.

## Jeu de test (`jeu.html`)

Assistant étape par étape qui suit le processus de diagnostic : lire la demande, cas sensible ?, demande claire ?, causes probables, question qui tranche, diagnostic. Chaque étape est chronométrée, à la main ou avec l'IA (l'IA pré-remplit chaque étape, l'humain décide).
15 cas SYNTHETIC dans le tableau `CASES` de `jeu.html` (causes plausibles, questions qui tranchent, réponses du client). Les fiches viennent de `manuels.js`.
Côté IA : `assistTree` dans `ia.js` (consigne `SYSTEM_ASSIST`) renvoie cas sensible, demande claire, 1 à 3 causes candidates et la question qui tranche ; un 2e appel réévalue après la réponse du client. Un filtre de mots-clés détecte les cas sensibles sans IA (0 token).
Mesures enregistrées par essai : temps par étape, nombre de questions, appels IA, tokens d'entrée et de sortie, coût. Compteur d'équipe partagé via la collection Firestore `essais` (`firestore.rules`, à republier dans la console Firebase). Export CSV pour la référence humaine.

## Vidéo de l'espace projet

`projet.html` lit `media/novalia-demo-sous-titree.mp4`. Pour lire la vidéo depuis le Drive, renseigner `videoDrive` (identifiant du fichier) dans le tableau `DATA`.

## Parcours client, back-office technicien et simulateur

- **Portail client** (`index.html` + `espace-client.js`) : interrupteur **Mode démo / Cas réel** à côté du profil (démo : bouton D, scénarios de démo, réponses du client proposées ; cas réel : aucune aide). Client connecté : plus de fenêtre d'identification. Page **Mes demandes** (`mes-demandes.html`) : historique complet, filtres, recherche, chronologie.
  Connexion : bouton « Se connecter » ou étape « Vos informations », avec le bouton **D** qui remplit une identité fictive. L'espace client liste les demandes et ouvre le chat du ticket. Un parcours guidé non résolu ouvre automatiquement un ticket.
- **Back-office technicien** (`technicien.html`) : file des tickets, chat en direct, processus en 7 étapes (lecture, sécurité, cadrage, causes, question qui tranche, diagnostic, clôture), assistance IA activable (`assistTree`), interrupteur « Mode démo / Cas réel » (mode démo : prompteur des répliques, réponses du client simulées, tickets de démo ; cas réel : aucune aide), tableau opérationnel (tickets par statut, délai de prise en charge, durée de résolution, résolution au 1er contact, temps moyen par phase avec et sans IA).
- **Excellence opérationnelle** (`performance.html`, `perf.js`) : tableau du directeur de l'excellence opérationnelle. 1) Paramètres : équipe (horaires, coût horaire chargé), lignes de coûts (mensuel, par ticket, ponctuel ; liées ou non à l'IA), coût des tokens calculé sur la consommation du mois, tarifs de l'IA, leviers (volume, adoption, gain prévu, satisfaction cible, horizon). 2) Création de valeur : gain net mensuel, retour sur investissement, heures libérées, coût complet d'un ticket, capacité de l'équipe, comparatif sans IA / avec IA. 3) Tableau DMAIC dynamique (prévu / réalisé). 4) Satisfaction client (note de 1 à 5 en fin de ticket + une question). 5) Performance SLA : temps de traitement avec et sans IA par technicien, par catégorie, par phase et dans le temps, répartition des durées, respect des objectifs SLA (modifiables), tableau de l'équipe. En mode démo, historique fictif de 4 semaines généré dans le navigateur (jamais enregistré).
- **Simulateur** (`simulateur.html`) : les vraies pages (même version qu'en usage réel), affichées à une largeur d'ordinateur puis réduites ; portail à gauche, back-office à droite ; lecture automatique des 15 scénarios (`scenarios.js`), sans IA, avec IA ou les deux, sur une horloge virtuelle commune. Temps humains = hypothèses affichées ; sans clé, une « IA simulée » tirée du scénario remplace l'IA réelle.
- **Temps réel** (`tickets.js`) : collections Firestore `tickets` et `ticket_events` (création seule ; règles dans `firestore.rules`, à republier). Sans Firestore, repli automatique en local (même navigateur).

## Notifications client / technicien et clôture
- **Client** : une pastille rouge apparaît sur la bulle « Une question ? » à chaque réponse du technicien. Le chat a un onglet **Mon technicien** : liste des demandes, fil de discussion, réponse directe et boutons « Ça marche, merci » / « Ça ne marche toujours pas » quand une solution attend confirmation.
- **Technicien** : pastille rouge (nombre de messages du client non lus) sur chaque ticket de la file, sur le titre « File des tickets » et dans l'onglet du navigateur. Elle disparaît à l'ouverture du ticket.
- **Clôture** : « Ça marche, merci » clôture la demande (statut Résolu) sans attendre le technicien ; un avis client sur une solution en attente de confirmation vaut aussi confirmation.
- Le « lu / non lu » est mémorisé par navigateur (`localStorage`). Aucune nouvelle collection Firestore : les règles existantes suffisent.
