# Tests du juge de tons

Tout reste sur cet ordinateur : les voix Tone Perfect (`voix-natives.mestons`), les voix Lingua Libre, tes signalements, le cache audio (`.cache/`) et le rapport (`rapport-local/`) sont ignorés par git.

Prérequis : Node, ffmpeg (dans le PATH, ou variable `FFMPEG`), puis dans ce dossier `npm install` et `npx playwright install chromium`.

| Commande (dans `tests/`) | Ce qu'elle fait |
|---|---|
| `node valider.mjs` | Juge toutes les voix natives avec l'ancien juge (commit `326fa61`) et le nouveau, puis écrit `rapport-local/rapport.md` (environ 25 min la première fois, à cause du décodage). |
| `node valider.mjs --ecrire` | Fait la même chose, puis écrit dans `engine.js` les tables calculées sur toutes les voix natives. Après ça, lance `node copies.mjs --fix`. |
| `QUICK=1 node valider.mjs` | Ne teste que le réglage choisi, sans « avant » ni décalage d'étalonnage (environ 2 min). |
| `node lingualibre.mjs` | Télécharge dans `.cache/ll/` les mots de 2 syllabes de 4 locuteurs Lingua Libre (Wikimedia Commons, CC BY-SA 4.0 / CC0). `valider.mjs` les juge ensuite comme voix de TEST seulement (section 7 bis) : ils ne servent jamais à calculer les tables. |
| `node aishell3.mjs` | Prépare les voix AISHELL-3 (OpenSLR 93, Apache 2.0) à partir de `.cache/aishell3/` (téléchargement ci-dessous). Aligne chaque enregistrement sur son pinyin avec le modèle de `asr/`, garde les mots de 2 syllabes **dits seuls** et vérifie leurs tons (pinyin-pro contre le corpus, sandhi des deux côtés). Écrit `.cache/aishell3/mots/` (mots jugés), `cal/` (mots tirés de ses phrases, pour l'étalonner) et `bilan.json` (mots écartés et pourquoi). Environ 1 h 30 la première fois. `valider.mjs` les juge comme voix de TEST seulement (section 7 quinquies) : ils ne servent jamais à calculer les tables, même avec `--ecrire`. |
| `node copies.mjs` | Vérifie que les copies des fonctions de `engine.js` dans `pt.html` sont identiques. `--fix` les recopie. |
| `node e2e.mjs` | Lance les tests de non-régression dans le navigateur : ouverture sans erreur, puis étalonnage, Tons seuls, Mots et `pt.html#prod` sur une voix synthétique. |
| `node point.mjs` | Vérifie le texte de « Copier le point rapide » (`point.js`) avec des données inventées. `node point.mjs --voir` l'affiche. |
| `npm test` | Lance `copies.mjs`, `point.mjs` puis `e2e.mjs`. |

Réglages (variables d'environnement) :

- `MARGE` : marge des hauteurs, 0,75 par défaut.
- `MARGE_D` : marge des mouvements, 0,5 par défaut.
- `VXL` : seuil « autre ton ». Il est coupé par défaut ; mets un nombre pour l'activer.
- `LIMCAL` : élargit la limite des hauteurs, 0,5 par défaut.
- `SCAL` : incertitude d'étalonnage dans le critère « autre ton », 0,5 par défaut.

Sous Windows avec Smart App Control, le Chromium de Playwright est bloqué : `e2e.mjs` prend alors Chrome ou Edge, qui utilisent le même moteur.

## Voix AISHELL-3 : téléchargement

Seule la partie `test/` de l'archive (6,8 Go sur 19) est extraite. Elle est au début de l'archive, que l'on lit au fil de l'eau ; on coupe curl (Ctrl+C) quand `liste.txt` montre les premiers fichiers `train/`. Dans un terminal bash (Git Bash) :

```sh
mkdir -p tests/.cache/aishell3 && cd tests/.cache/aishell3
curl -sS https://www.openslr.org/resources/93/data_aishell3.tgz | gzip -dc | tee >(tar -t > liste.txt) | tar -x --wildcards 'spk-info.txt' 'test/*'
```

Les mots jugés sont des enregistrements où le locuteur ne dit qu'un mot : les phrases du corpus n'ont presque jamais de pause de 150 ms à l'intérieur d'une phrase. Les phrases de tous les locuteurs restent dans `test/wav/`, pour tester « Mes phrases » plus tard. `SPK=SSB0601,SSB0315 node aishell3.mjs` ne traite que ces locuteurs.
