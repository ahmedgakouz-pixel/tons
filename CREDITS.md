# Crédits des sons

**Syllabes (onglet Tons seuls, deux voix, une femme et un homme).**
Ministère de l'Éducation de Taïwan, jeu de données n° 5961 de la plateforme de données ouvertes
du gouvernement de Taïwan, <https://data.gov.tw/dataset/5961>. Licence : Open Government Data License,
version 1.0 (compatible CC BY 4.0), <https://data.gov.tw/license>. Fichiers obtenus via
[Punpuf/shenzhen-mandarin-audio](https://github.com/Punpuf/shenzhen-mandarin-audio), convertis en MP3
et regroupés (`audio/syl1.mp3`, `audio/syl2.mp3`).

**Mots (onglet Mots).**
Enregistrements de Yue Tan (Shtooka, `cmn-caen-tan`), réunis par Hugo Lopez dans
[hugolpz/audio-cmn](https://github.com/hugolpz/audio-cmn). Licence : CC BY-SA. Fichiers convertis en MP3
et regroupés (`audio/mots.mp3`) : ce regroupement est diffusé sous la même licence, CC BY-SA.

Le moteur d'analyse de la hauteur (`engine.js`) a été écrit pour cette appli.

**Syllabes de l'écran Consonnes et voyelles (`audio/son.mp3`).**
Même source que les syllabes ci-dessus (data.gov.tw, jeu n° 5961, Open Government Data License 1.0),
326 syllabes, une voix par syllabe et par ton. N'ont été gardés que les enregistrements que la reconnaissance
classe sans hésiter (1 049 sur 1 137), pour que l'exercice d'écoute ne repose pas sur un son ambigu.

**Reconnaissance des consonnes et voyelles (`asr/`).**
Modèle `sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01` (k2-fsa / Next-gen Kaldi, entraîné sur
WenetSpeech, unités pinyin initiale + finale), licence Apache 2.0 (texte dans `asr/LICENSE-Apache-2.0.txt`).
Fichiers int8 renommés `enc.onnx`, `dec.onnx`, `joi.onnx`, non modifiés. Le décodage (`asr.js`) a été écrit
pour cette appli : on compare la syllabe attendue à ses voisines confusables.

**Exécution du modèle (`ort/`).** onnxruntime-web 1.20.1, Microsoft, licence MIT (`ort/LICENSE-MIT.txt`).

**Pinyin des phrases (`pinyin-pro.js`).** pinyin-pro 3.29.5, licence MIT (`LICENSE-pinyin-pro.txt`).

**Séries (`pt.html`).** Reprise de « Paires de tons », l'outil précédent d'Ahmed, avec ses mêmes données sur le téléphone.
Les syllabes natives des niveaux 0 et 0+ y viennent de data.gov.tw (ci-dessus) au lieu de Tone Perfect, dont la licence
ne permet pas de les republier ici.

**Mots inconnus de l'Oreille (`audio/inconnus.*`).** 1 620 mots de deux syllabes lus par Yue Tan (audio-cmn, enregistrements
Shtooka), CC BY-SA ; tons d'après CC-CEDICT (CC BY-SA). `audio/inconnus_m.*` : version à voix masculine fabriquée à partir
des mêmes enregistrements (Praat, Change gender : hauteur × 0,42, formants × 0,82), partagée sous la même licence CC BY-SA.
