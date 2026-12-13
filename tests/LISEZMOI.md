# Tests du juge de tons

Tout reste sur cet ordinateur : les voix Tone Perfect (`voix-natives.mestons`), les voix Lingua Libre, tes signalements, le cache audio (`.cache/`) et le rapport (`rapport-local/`) sont ignorés par git.

Prérequis : Node, ffmpeg (dans le PATH, ou variable `FFMPEG`), puis dans ce dossier `npm install` et `npx playwright install chromium`.

| Commande (dans `tests/`) | Ce qu'elle fait |
|---|---|
| `node valider.mjs` | Juge toutes les voix natives avec l'ancien juge (commit `326fa61`) et le nouveau, puis écrit `rapport-local/rapport.md` (environ 25 min la première fois, à cause du décodage). |
| `node valider.mjs --ecrire` | Fait la même chose, puis écrit dans `engine.js` les tables calculées sur toutes les voix natives. Après ça, lance `node copies.mjs --fix`. |
| `QUICK=1 node valider.mjs` | Ne teste que le réglage choisi, sans « avant » ni décalage d'étalonnage (environ 2 min). |
| `node lingualibre.mjs` | Télécharge dans `.cache/ll/` les mots de 2 syllabes de 4 locuteurs Lingua Libre (Wikimedia Commons, CC BY-SA 4.0 / CC0). `valider.mjs` les juge ensuite comme voix de TEST seulement (section 7 bis) : ils ne servent jamais à calculer les tables. |
| `node copies.mjs` | Vérifie que les copies des fonctions de `engine.js` dans `pt.html` sont identiques. `--fix` les recopie. |
| `node e2e.mjs` | Lance les tests de non-régression dans le navigateur : ouverture sans erreur, puis étalonnage, Tons seuls, Mots et `pt.html#prod` sur une voix synthétique. |
| `npm test` | Lance `copies.mjs` puis `e2e.mjs`. |

Réglages (variables d'environnement) :

- `MARGE` : marge des hauteurs, 0,75 par défaut.
- `MARGE_D` : marge des mouvements, 0,5 par défaut.
- `VXL` : seuil « autre ton ». Il est coupé par défaut ; mets un nombre pour l'activer.
- `LIMCAL` : élargit la limite des hauteurs, 0,5 par défaut.
- `SCAL` : incertitude d'étalonnage dans le critère « autre ton », 0,5 par défaut.

Sous Windows avec Smart App Control, le Chromium de Playwright est bloqué : `e2e.mjs` prend alors Chrome ou Edge, qui utilisent le même moteur.
