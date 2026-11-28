# Contre-épreuve indépendante du moteur PROC-GEN-00

Un second moteur de règles, écrit séparément de `agent-b2b.js`, pour obtenir une mesure **non contaminée** sur le jeu de validation du cas Orange.

- Protocole : règles de lecture réglées sur les **174 tickets dev uniquement**. Le jeu **validation (74 tickets)** n'a servi qu'à mesurer, une seule fois, le 28/11/2026, sans retouche après.
- Résultat (règles seules, 0 token) : **dev 174/174, validation 71/74**, contre 70/74 pour les humains (synthèse du jeu Orange).
- Les 3 écarts sont des constats formulés autrement que dans le jeu dev (TCK-26030 « autres appareils au gaz ont du mal », TCK-26094 « la porte est tombée d'un coup », TCK-26151 « on entend de l'air qui fuit ») : ce sont les cas prévus pour l'IA ciblée.
- Hypothèse : période de chauffe du 15/10 au 15/04 (non définie dans les données).

Ne pas ajuster `moteur.js` en regardant ces 3 tickets : la mesure de validation perdrait son indépendance.

```
node tools/contre-epreuve/banc.js validation v
node tools/contre-epreuve/banc.js dev
```

`adaptateur.js` lit `data/orange/orange.json` (le même fichier que le banc d'essai) ; aucune page du site n'est modifiée.
