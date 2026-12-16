// The text of « Copier le point rapide » (point.js) on invented data. Usage (from tests/): node point.mjs [--voir]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'point.js'), 'utf8') + '\n;globalThis.X={mtPoint,mtSerie,mtSerieEnd,mtPos,mtStats,mtReg,mtValid};', ctx);
const { mtPoint, mtSerie, mtSerieEnd, mtPos, mtStats, mtReg, mtValid } = ctx.X;

/* invented data: a Wednesday; today and yesterday in version 18, 3 days ago in version 17 (no series, no syllables) */
export const NOW = new Date(2026, 0, 14, 20, 5);
export function sample() {
  const S = { days: {}, checkins: {} }, day = id => S.days[id] || (S.days[id] = { perc: {}, prod: {} });
  const ear = (id, h, mi, l, m, v, list, end = true) => { // list: [tone or pair key, right, total, confused with]
    const d = day(id); let now = new Date(...id.split('-').map((x, i) => i === 1 ? x - 1 : +x), h, mi).getTime();
    for (const [key, ok, n, conf] of list) for (let i = 0; i < n; i++) {
      const c = d.perc[key] || (d.perc[key] = [0, 0]), good = i < ok; c[0] += good; c[1]++; now += 8000;
      const u = (d.voice = d.voice || {})[v] || (d.voice[v] = [0, 0]); u[0] += good; u[1]++;
      if (!good) { d.conf = d.conf || {}; const q = `${key}>${conf}`; d.conf[q] = (d.conf[q] || 0) + 1; }
      mtSerie(d, { l, m, ok: good, v, key, now });
    }
    if (end) mtSerieEnd(d);
  };
  ear('2026-01-14', 7, 42, 1, 'duel', 'nw', [['e1', 5, 10, 'e4'], ['e2', 8, 10, 'e3'], ['e3', 7, 10, 'e2'], ['e4', 9, 10, 'e1']]);
  ear('2026-01-14', 12, 30, 4, '', 'tp', [['s1', 4, 5, 's4'], ['s2', 5, 5], ['s3', 5, 5], ['s4', 5, 5]]);
  ear('2026-01-14', 18, 10, 4, '', 'sys', [['s1', 2, 5, 's4'], ['s2', 5, 5]], false);
  ear('2026-01-13', 7, 40, 1, 'duel', 'nwm', [['e1', 3, 10, 'e4'], ['e2', 10, 10]]);
  Object.assign(day('2026-01-11'), { perc: { s1: [6, 10], s2: [9, 10] }, voice: { tp: [15, 20] }, conf: { 's1>s4': 4, 's2>s3': 1 }, pchk: { 14: [1, 2], 33: [1, 1], 20: [0, 1] } });
  day('2026-01-01').perc = { a1: [0, 50] }; // out of the 7 days
  const ok = { ok: true }, ko = { ok: false }, edge = { ok: null, edge: true };
  const word = (k, j1, j2) => { const d = day('2026-01-14'), r = j1.ok === false || j2.ok === false ? false : j1.ok === null || (j2.ok === null && k[1] !== '0') ? null : true;
    if (r !== null) { const c = (d.pchk = d.pchk || {})[k] || (d.pchk[k] = [0, 0]); c[0] += r; c[1]++; } mtPos(d, k, { j1, j2 }, r !== null); };
  word('14', ok, ok); word('14', ok, ko); word('33', ok, ok); word('20', ko, edge); word('42', edge, ok);
  day('2026-01-14').prod = { 14: [2, 2], 20: [0, 1] };
  const M = { hist: { 1: [true, true, true], 2: [false, true, true, true], 3: [true, false, true], 4: [] }, phr: [{ h: '怕', sy: [['pa', 4]] }],
    days: { '2026-01-14': { phrases: { 怕: [3, 8] }, snd: { '知道 zhīdào': [0, 2] }, sons: { zhe: [7, 8], zhp: [1, 3] } }, '2026-01-12': { phrases: { 怕: [0, 4] } } } };
  return { S, M };
}

let fails = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const { S, M } = sample(), before = JSON.stringify([S, M]), txt = mtPoint(S, M, { now: NOW, ver: '18' });
if (process.argv.includes('--voir')) console.log(txt + '\n');
const [head, rest] = txt.split('== Aujourd\'hui =='), [auj, rest2] = rest.split('== 7 derniers jours'), [sem, etat] = rest2.split('== État ==');
const has = (t, s, m) => ok(t.includes(s), m + (t.includes(s) ? '' : ` (attendu : « ${s} »)`));

has(head, 'mercredi 14 janvier 2026, 20 h 05 (version 18)', 'en-tête : date, heure, version');
has(auj, '- 14/01 7 h 42, Niveau 1, 1re syllabe, duel, voix natives : 29/40 (73 %)', 'série datée : heure, niveau, mode, voix, score');
has(auj, 'Niveau 0+, syllabe isolée, voix de synthèse : 7/10 (70 %), pas terminée', 'série en synthèse, pas terminée');
has(auj, 'par ton : ton 1 5/10 (50 %) · ton 2 8/10 (80 %)', 'précision par ton');
has(auj, '1 entendu 4 : 5 fois', 'confusions du jour');
has(auj, 'Syllabes isolées (0+, toutes voix) : 26/30 (87 %)', 'syllabes isolées');
has(auj, 'Thermomètre 0+, voix natives : 19/20 (95 %)', 'thermomètre 0+ en voix natives à part');
has(auj, '1re syllabe : ton 1 2/2 (100 %) · ton 2 1/2 (50 %)', 'production, 1re syllabe (3-3 compté comme 2-3)');
has(auj, '2e syllabe : ton 2 1/1 (100 %) · ton 3 1/1 (100 %) · ton 4 1/2 (50 %)', 'production, 2e syllabe, neutre non jugé');
has(auj, 'à la limite (non tranché) : 1', 'nombre de « à la limite » (2e syllabe neutre non jugée)');
has(auj, '- 知道 zhīdào : 2 essais, 0 juste (0 %), dernier essai : faux', 'consonnes et voyelles par mot');
has(auj, '- 怕 : 8 essais, 3 justes (38 %), dernier essai : non noté avant la version 18', 'mot d\'avant la version 18 : dernier essai inconnu, et le texte le dit');
has(sem, '1 entendu 4 : 12 fois', 'confusions sur 7 jours');
has(sem, 'sans l\'heure : Niveau 0+, syllabe isolée 15/20 (75 %)', 'jour d\'avant la version 18 : total sans l\'heure');
has(sem, 'Thermomètre 0+, voix natives : 34/40 (85 %)', 'thermomètre : le jour tout natif d\'avant la version 18 compte');
has(sem, '1re syllabe (mot entier juste)', 'production : mot entier tant que la semaine contient d\'anciens jours');
has(sem, 'compté depuis la version 18 seulement', '« à la limite » : la limite des anciennes données est dite');
has(sem, '- 怕 : 12 essais, 3 justes (25 %)', 'mot travaillé, plusieurs jours additionnés');
{ const s = sample(), d = s.M.days['2026-01-14'], last = () => mtPoint(s.S, s.M, { now: NOW, ver: '18' });
  d.last = { 'phrases:怕': [5, 1] }; has(last(), '怕 : 12 essais, 3 justes (25 %), dernier essai : juste', 'dernier essai juste');
  d.last = { 'phrases:怕': [6, 0] }; has(last(), '怕 : 12 essais, 3 justes (25 %), dernier essai : faux', 'dernier essai faux'); }
ok(!/4 choix/.test(sem), 'les jours plus vieux que 7 jours ne comptent pas');
has(etat, 'Tons seuls validés : 1, 2 (ton 3 : 1/3 de suite, ton 4 : 0/3 de suite)', 'tons seuls validés');
has(etat, 'Oreille faite 3 jours sur 7', 'régularité');
ok(JSON.stringify([S, M]) === before, 'le texte ne modifie pas les données');
ok(mtSerieCut(), 'une pause de plus de 20 minutes ouvre une nouvelle série');
function mtSerieCut() { const d = {}; for (const now of [0, 6e4, 30 * 6e4]) mtSerie(d, { l: 1, m: '', ok: true, v: 'nw', key: 'a1', now }); return d.ser.length === 2 && d.ser[0].n === 2; }

{ const s = sample(); s.S.days['2026-01-11'].voice = { tp: [8, 10], sys: [7, 10] }; has(mtPoint(s.S, s.M, { now: NOW, ver: '18' }), 'voix natives : 19/20 (95 %), sans 1 jour où les voix étaient mélangées', 'thermomètre : un ancien jour aux voix mélangées est écarté, et le texte le dit'); }

/* nothing recorded, or one category only: no crash, no NaN */
const bad = /NaN|undefined|null|Infinity/;
for (const [n, s, m] of [['vides', {}, {}], ['absentes', null, null], ['jour sans réponse', { days: { '2026-01-14': {} } }, { days: { '2026-01-14': {} } }], ['Production notée seulement', { days: { '2026-01-14': { prod: { 11: [1, 1] } } } }, {}]]) {
  let t = ''; try { t = mtPoint(s, m, { now: NOW, ver: '18' }); } catch (e) { t = 'undefined ' + e.message; }
  ok(!bad.test(t) && /Oreille : rien cette semaine/.test(t) && /Consonnes et voyelles : rien cette semaine/.test(t), 'données ' + n + ' : « rien cette semaine »' + (bad.test(t) ? ' : ' + t : ''));
}
ok(!bad.test(txt), 'aucun NaN ni undefined dans le texte complet');
ok(mtReg({ days: {} }, ['perc'], '2026-01-14') === 0 && mtValid() === false && Object.keys(mtStats({ days: {} }, 'perc', 7)).length === 0, 'compteurs sur données vides');
console.log(fails ? `${fails} échec(s)` : 'Le texte du point rapide est correct.');
process.exit(fails ? 1 : 0);
