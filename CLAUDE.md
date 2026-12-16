# Mes tons : règles de travail

Appli web (PWA) d'entraînement aux tons du mandarin. Elle est publiée par GitHub Pages depuis la branche `main` : **tout push sur `main` arrive en ligne en une ou deux minutes, sur le téléphone d'Ahmed**. Ahmed travaille sur deux PC Windows. Réponds en français.

## Au début de chaque session

1. Lance `git status`, puis `git pull`, avant toute modification. Si le pull crée un conflit, ou si des modifications locales n'ont pas été envoyées, arrête-toi et explique la situation à Ahmed avant d'aller plus loin.
2. Travaille sur la branche `dev`. Crée-la à partir de `main` si elle n'existe pas, ou mets-la à jour avec `main`. Ne fais jamais de modification directement sur `main`.

## Avant de publier (fusion de `dev` dans `main`)

1. **Teste en local.** Sers le dossier en local (par exemple `npx serve .` ou `python -m http.server`) et ouvre `http://localhost:...`. Le micro y fonctionne. Demande à Ahmed de vérifier la modification à la main.
2. **Lance les tests automatiques.** Dans `tests/`, lance `npm test` (prérequis : voir `tests/LISEZMOI.md`). Si `engine.js` a changé, ses fonctions recopiées dans `pt.html` doivent rester identiques. `node copies.mjs --fix` les recopie.
3. **Change le numéro de version, à chaque publication** :
   - `sw.js` : `const V='mestons-vNN'` → NN + 1 ;
   - `index.html` : la ligne « Version de l'appli : **NN** (date, heure) ».
   Si tu oublies `sw.js`, les téléphones gardent en cache les anciens sons (`audio/`), modèles (`asr/`, `ort/`) et `pinyin-pro.js`.
4. **Protège les données d'Ahmed.** Sa progression est stockée sur le téléphone (localStorage et IndexedDB `mestons`). Si une modification change le format ou les clés de ces données, préviens Ahmed avant de publier pour qu'il exporte sa progression depuis l'appli. Prévois aussi la lecture des anciennes données.
5. **Demande l'accord explicite d'Ahmed** avant de fusionner dans `main` et de pousser.

## En fin de session

Pousse toujours le travail, au moins sur `dev`, pour que l'autre PC puisse le récupérer.

## Si une version publiée pose problème

Lance `git revert <commit>` sur `main`, puis push. Ne réécris jamais l'historique de `main` : pas de `reset --hard` suivi d'un push forcé.

## À ne jamais envoyer sur GitHub

Le dépôt est public. Ne committe jamais de clés ni de mots de passe, ni les fichiers exclus par `.gitignore` : voix `*.mestons`, `signalements-*`, caches et rapports de `tests/`.
