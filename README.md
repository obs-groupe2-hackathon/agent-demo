# Agent de diagnostic Novalia (hackathon IAE × Orange Business)

Prototype pédagogique, non officiel. Données **SYNTHETIC** uniquement.

Page web de conversation avec un modèle de langage. Chaque utilisateur choisit son fournisseur (Groq, ChatGPT, Claude, Gemini ou un service compatible OpenAI) et colle **sa propre clé API**. Le modèle est facultatif : laissé vide, l'application en choisit un qui fonctionne. L'agent se souvient des 20 derniers messages. Son rôle (message système) se modifie dans la page. La session mesure les tokens, le délai et le coût estimé par échange.

| Fichier | Rôle | Où |
|---|---|---|
| `index.html` | Structure et apparence (connexion, conversation, mesures) | GitHub |
| `app.js` | Fournisseurs, appel au modèle, conversation, mesures, Firestore | GitHub |
| `firebase-config.js` | Configuration Firebase (publique), à remplir | GitHub |
| `firestore.rules` | Règles de sécurité de la base | Collé dans la console Firebase |
| `README.md` | Ce fichier | GitHub |

**Aucune clé de modèle n'est dans ces fichiers.** Ne jamais en ajouter une.

## Partie A · GitHub Pages
1. Dans le dépôt, déposer `index.html`, `app.js`, `firebase-config.js`, `README.md` (et `firestore.rules`) à la racine. Vérifier qu'aucun nom n'a de « (1) ».
2. **Settings → Pages → Deploy from a branch**, branche `main`, dossier `/ (root)`, **Save**.
3. Attendre 1 à 2 minutes, ouvrir l'adresse affichée (`https://<compte>.github.io/<dépôt>/`).
4. Choisir Groq, laisser Modèle vide, coller la clé, **Se connecter**, cliquer **Exemple 1**, **Envoyer**.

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
- **Firestore** : chaque échange porte `mode` et `isDiagnostic` ; chaque décision de l'expert crée un document dans `validations`. **Republiez `firestore.rules`** après cette version, sinon les enregistrements sont refusés.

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
