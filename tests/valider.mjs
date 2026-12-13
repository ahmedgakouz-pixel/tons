// Validation of the tone judge on native voices. Usage (from tests/): node valider.mjs [--ecrire]
//   --ecrire : writes the tables computed on ALL the native voices into engine.js (var VXT / var VXT1).
// Report: tests/rapport-local/rapport.md (local only: it is built from Tone Perfect voices and from Ahmed's recordings).
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';

const AVANT = process.env.AVANT || '326fa61';         // the judge before this work
const OUT = path.join(L.ROOT, 'tests', 'rapport-local'); fs.mkdirSync(OUT, { recursive: true });
const QUICK = !!process.env.QUICK;                   // QUICK=1 : only the chosen margins, no « avant », no shifts
const MARGES = QUICK ? [] : [[0, 0, null], [0.25, 0.25, null], [0.5, 0.25, null], [0.5, 0.5, null], [0.75, 0.5, null], [1, 0.5, null], [1, 0.75, null], [0.75, 0.5, 8], [0.75, 0.5, 4], [0.75, 0.5, 2]];              // margin (scale levels) between the native extreme and a ✗
const MARGE = +(process.env.MARGE ?? 0.75);           // margin on heights (s, e, m, mn…), which a calibration error shifts
const MARGE_D = +(process.env.MARGE_D ?? 0.5);       // margin on moves (d = rise/fall, r, dip, pre), which it does not
const VXL = process.env.VXL === undefined ? null : process.env.VXL === 'off' ? null : +process.env.VXL;   // likelihood-ratio threshold for « sounds like another tone »
const LEVEL = new Set(['s', 's0', 'e', 'm', 'mn', 'mx', 'h']);
/* pair cells (position + tone) judged with the threshold common to all neighbours ('*') instead of one per neighbour:
   chosen in section 7 quater, where the per-neighbour threshold raised the ✗ on the Lingua Libre test voices */
const COMMUN = new Set(process.env.COMMUN !== undefined ? process.env.COMMUN.split(',').filter(Boolean) : ['1-1', '1-4', '2-1', '2-2', '2-4']);   // COMMUN= (empty) gives the version-15 tables
const commun = (T, cells) => { const o = JSON.parse(JSON.stringify(T)); for (const c of cells) { const [p, t] = c.split('-'); if (o[p] && o[p][t]) o[p][t] = { n: o[p][t].n, '*': o[p][t]['*'] }; } return o; };
const NMIN = 100;                                    // a VXT cell needs at least this many examples
const log = (...a) => console.error(...a);
const R = []; const say = s => R.push(s);
const pc = (n, d) => d ? (100 * n / d).toFixed(1) : '–';

/* ---------- data ---------- */
const ctxA = L.loadEngine(AVANT), ctxN = L.loadEngine();
const SV = L.syllableVoices(), WV = L.wordVoices(ctxN);
const X = {};
for (const v of [...SV, ...WV]) { log('décodage', v.name); X[v.name] = await L.decodeAll(v.name, v.clips); }

/* ---------- calibrations (the real calCompute for syllable voices) ---------- */
const CAL = {};
for (const v of SV) CAL[v.name] = L.calSyl(ctxN, v, X[v.name]);
for (const v of WV) CAL[v.name] = L.calWord(ctxN, v, X[v.name]);
say('## 1. Étalonnage de chaque voix native\n');
say('Voix à syllabes : le vrai `calCompute` de app.js, avec 妈 麻 马 骂 = ses ma1..ma4 et les « glissés » = 10 de ses syllabes au ton 2 et 10 au ton 4, séparées par 1 s de silence.');
say('Voix de mots (pas de syllabe isolée) : t1 = médiane, sur ses mots 1-1, de la hauteur médiane du mot ; t3 = médiane, sur ses mots x-3 (x ≠ 3), du 10e centile de la 2e moitié du mot (là où le ton 3 final touche le fond, comme 马) ; lo/hi = médianes des 5e/95e centiles des mots ; slo/shi = 10e/90e centiles de toutes ses trames voisées.\n');
say('| Voix | t1 (Hz) | t3 (Hz) | lo (Hz) | hi (Hz) | écart t1−t3 (demi-tons) | échelle 1 → 5 (Hz) |'); say('|---|---|---|---|---|---|---|');
for (const v of [...SV, ...WV]) {
  const c = CAL[v.name]; if (c.err) { say(`| ${v.name} | erreur : ${c.err} ||||||`); continue; }
  const sc = ctxN.vxScale(c);
  say(`| ${v.name} | ${L.hzOf(c.t1)} | ${L.hzOf(c.t3)} | ${L.hzOf(c.lo)} | ${L.hzOf(c.hi)} | ${(c.t1 - c.t3).toFixed(1)} | ${L.hzOf(sc.lo)} → ${L.hzOf(sc.hi)} |`);
}

/* ---------- running the judges ---------- */
const TN = [1, 2, 3, 4];
/* single syllables of a voice, judged as tone `claim` (default: its own tone) */
function runSyl(ctx, v, cal, claim = null) {
  ctx.setCal(cal); const out = [];
  let lastM = null; const f1 = ctx.vxFeat1; ctx.vxFeat1 = (p, lv) => (lastM = f1(p, lv));
  for (const c of v.clips) {
    const tt = claim ? claim(c.t) : [c.t];
    for (const t of tt) { lastM = null; const r = ctx.API.judgeSyl(X[v.name].get(c.id), t); out.push({ v: v.name, t: c.t, claim: t, c: r.err ? 'nm' : L.cls(r.j), M: lastM, msg: r.j && r.j.msg }); }
  }
  ctx.vxFeat1 = f1; return out;
}
/* realized tones of a word: [t1, t2] as shape(k) gives them (3-3 → 2-3), and the neighbour seen by each position */
const real = (ctx, k) => { const [[, a], [, b]] = ctx.$('shape')(k); return [String(a), String(b)]; };
function runWord(ctx, v, cal, detect = false) {
  ctx.setCal(cal); const out = [];
  for (const c of v.clips) {
    if (c.out) continue; const x = X[v.name].get(c.id), [a, b] = real(ctx, c.k);
    const claims = [[c.k, 0]];
    if (detect) for (const t of '1234') {
      if (t !== c.k[0] && c.k !== '33' && !(t === '3' && c.k[1] === '3')) claims.push([t + c.k[1], 1]);
      if (c.k[1] !== '0' && t !== c.k[1] && c.k !== '33' && !(t === '3' && c.k[0] === '3')) claims.push([c.k[0] + t, 2]);
    }
    for (const [k, which] of claims) {
      const r = ctx.API.judgeWord(x, { h: c.h, py: c.py, k }), row = r.row;
      const [ca, cb] = real(ctx, k);
      if (!which || which === 1) out.push({ v: v.name, h: c.h, k: c.k, pos: 1, t: a, nb: c.k[1], claim: ca, c: row ? L.cls(row.j1) : 'nm', f: row && row.j1 && row.j1.f, msg: row && row.j1 && row.j1.msg });
      if (c.k[1] !== '0' && (!which || which === 2)) out.push({ v: v.name, h: c.h, k: c.k, pos: 2, t: b, nb: a, claim: cb, c: row ? L.cls(row.j2) : 'nm', f: row && row.j2 && row.j2.f, msg: row && row.j2 && row.j2.msg, word: !which ? (row ? (row.ok === true ? 'ok' : row.ok === false ? 'ko' : 'lim') : 'nm') : null });
    }
  }
  return out;
}

/* ---------- tables ---------- */
const cnt = rows => { const o = { ok: 0, lim: 0, ko: 0, nm: 0, n: rows.length }; for (const r of rows) o[r.c]++; return o; };
const cells = o => `${pc(o.ok, o.n)} | ${pc(o.lim, o.n)} | ${pc(o.ko, o.n)} | ${pc(o.nm, o.n)} | ${o.n}`;
const H5 = '| ✓ % | limite % | ✗ % | non mesuré % | n |', S5 = '|---|---|---|---|---|';
function tabSyl(title, rows) {
  say(`\n### ${title}\n`); say('| Voix | Ton ' + H5); say('|---|---' + S5);
  const vs = [...new Set(rows.map(r => r.v))];
  for (const v of [...vs, 'TOUTES']) for (const t of TN) { const o = cnt(rows.filter(r => (v === 'TOUTES' || r.v === v) && r.t === t && r.claim === t)); say(`| ${v} | ${t} | ${cells(o)} |`); }
}
function tabWord(title, rows) {
  say(`\n### ${title}\n`); say('| Position | Ton | Voisin ' + H5); say('|---|---|---' + S5);
  for (const pos of [1, 2]) for (const t of '1234') {
    const R0 = rows.filter(r => r.pos === pos && r.t === t && r.claim === t); if (!R0.length) continue;
    for (const nb of [...new Set(R0.map(r => r.nb))].sort()) say(`| ${pos} | ${t} | ${nb === '0' ? 'neutre' : nb} | ${cells(cnt(R0.filter(r => r.nb === nb)))} |`);
    say(`| ${pos} | ${t} | **tous** | ${cells(cnt(R0))} |`);
  }
  const W = rows.filter(r => r.word); say(`\nMot entier (paire jugée ensemble, hors 2e syllabe neutre) : ${cells(cnt(W.map(r => ({ c: r.word }))))}`);
}
const worst = (rows, keyf) => { const g = {}; for (const r of rows) (g[keyf(r)] = g[keyf(r)] || []).push(r); let m = { ko: 0, ok: 100, key: '' }, mo = { ok: 100 }; for (const k in g) { const o = cnt(g[k]); const ko = 100 * o.ko / o.n, ok = 100 * o.ok / o.n; if (ko > m.ko) m = { ...m, ko, key: k }; if (ok < mo.ok) mo = { ok, key: k }; } return { ko: m.ko, kokey: m.key, ok: mo.ok, okkey: mo.key }; };

/* ---------- learning thresholds from native features ---------- */
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); if (!b.length) return NaN; const i = p * (b.length - 1), lo = Math.floor(i); return b[lo] + (b[Math.min(b.length - 1, lo + 1)] - b[lo]) * (i - lo); };
const r2 = v => Math.round(v * 100) / 100;
/* bounds for one feature: [à la limite, ✗]; '<' = too low is wrong, '>' = too high is wrong */
/* heights also get the calibration uncertainty on their « à la limite » bound (the pair tables come from one speaker, whose
   scale was built from her own words: her 1st tones sit at 5 by construction, a learner's at 4.7 is not doubtful) */
const LIMCAL = +(process.env.LIMCAL ?? 0.5);
const bound = (vals, dir, mg, k) => { const marge = LEVEL.has(k) ? mg[0] : mg[1], lc = LEVEL.has(k) ? LIMCAL : 0; return dir === '<' ? [r2(q(vals, 0.025) - lc), r2(Math.min(q(vals, 0.025) - lc, q(vals, 0.005) - marge))] : [r2(q(vals, 0.975) + lc), r2(Math.max(q(vals, 0.975) + lc, q(vals, 0.995) + marge))]; };
const GF = ['s', 'e', 'mn', 'mx'], GF1 = ['s', 'e', 'mn', 'mx', 'imn'];
const SCAL = +(process.env.SCAL ?? 0.5);  // calibration uncertainty (levels) added to the spread of heights: F vs M calibrations differ by ~1.5 semitones
const gauss = (vals, k) => { const m = q(vals, 0.5), sd = Math.max(0.15, 1.4826 * q(vals.map(v => Math.abs(v - m)), 0.5)); return [r2(m), r2(LEVEL.has(k) ? Math.hypot(sd, SCAL) : sd)]; };
const mkG = (rows, ks, get) => { const g = {}; for (const k of ks) g[k] = gauss(rows.map(r => get(r, k)), k); return g; };
const feat = (spec, M) => { const o = {}; for (const [k] of spec) o[k] = ctxN.$('vxF')(M, k); return o; };
/* pairs: one cell per position / tone / neighbour, with the neighbour grouped (then all neighbours) under NMIN examples */
function learnPairs(rows, marge, stats) {
  const VXC = ctxN.$('VXC'), VXG = ctxN.$('VXG'), T = {};
  for (const pos of [1, 2]) for (const t of '1234') {
    const spec = VXC[pos][t]; if (!spec) continue;
    const R0 = rows.filter(r => r.pos === pos && r.t === t && r.claim === t && r.f); if (!R0.length) continue;
    const mk = rs => { const o = { n: rs.length }; for (const [k, dir] of spec) o[k + dir] = bound(rs.map(r => r.f[k]), dir, marge, k); o.g = mkG(rs, GF, (r, k) => r.f[k]); return o; };
    const C = (T[pos] = T[pos] || {})[t] = { '*': mk(R0) };
    for (const nb of [...new Set(R0.map(r => r.nb))]) {
      const own = R0.filter(r => r.nb === nb), g = VXG[pos][nb], grp = R0.filter(r => VXG[pos][r.nb] === g);
      let how;
      if (own.length >= NMIN) { C[nb] = mk(own); how = 'propre'; }
      else if (grp.length >= NMIN) { if (!C[g]) C[g] = mk(grp); how = 'groupe'; }
      else how = 'position';
      if (stats) stats.push({ pos, t, nb, n: own.length, ng: grp.length, g, how });
    }
  }
  return T;
}
function learnSyl(rows, marge) {
  const VXC1 = ctxN.$('VXC1'), T = {};
  for (const t of TN) { const R0 = rows.filter(r => r.t === t && r.claim === t && r.M), o = { n: R0.length }; for (const [k, dir] of VXC1[t]) o[k + dir] = bound(R0.map(r => ctxN.$('vxF')(r.M, k)), dir, marge, k); o.g = mkG(R0, GF1, (r, k) => ctxN.$('vxF')(r.M, k)); T[t] = o; }
  return T;
}
const setTables = (ctx, T, T1, L = VXL) => { if (T) ctx.VXT = T; if (T1) ctx.VXT1 = T1; ctx.VXL = L; };

/* =================== AVANT =================== */
say('\n## 2. État actuel (juge du commit ' + AVANT + ')\n');
const A_syl = QUICK ? [] : SV.flatMap(v => runSyl(ctxA, v, CAL[v.name]));
tabSyl('Syllabe seule (judgeSyl), voix natives', A_syl);
const A_w = QUICK ? [] : WV.flatMap(v => runWord(ctxA, v, CAL[v.name]));
tabWord('Paires (judgeWord), voix natives, par position et ton voisin', A_w);
const topMsg = rows => { const g = {}; for (const r of rows) if (r.c === 'ko') { const m = (r.msg || '').replace(/-?\d+,\d/g, '#'); g[m] = (g[m] || 0) + 1; } return Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 8); };
say('\nMotifs de ✗ les plus fréquents chez les natifs (paires) :\n'); for (const [m, n] of topMsg(A_w)) say(`- ${n} × « ${m} »`);
say('\nMotifs de ✗ les plus fréquents chez les natifs (syllabes) :\n'); for (const [m, n] of topMsg(A_syl)) say(`- ${n} × « ${m} »`);

/* =================== APRÈS : features, then cross-validation =================== */
log('après : mesure des traits');
// tables do not change the features: measure once with the working copy, any table
const N_syl = SV.flatMap(v => runSyl(ctxN, v, CAL[v.name]));
const N_w = WV.flatMap(v => runWord(ctxN, v, CAL[v.name]));
/* leave one voice out */
function cvSyl(marge, shift = 0, detect = false) {
  const out = [];
  for (const v of SV) {
    setTables(ctxN, null, learnSyl(N_syl.filter(r => r.v !== v.name), marge), marge[2]);
    out.push(...runSyl(ctxN, v, shift ? L.shiftCal(CAL[v.name], shift) : CAL[v.name], detect ? t => TN : null));
  }
  return out;
}
function cvWord(marge, shift = 0, detect = false, tf = T => commun(T, COMMUN)) {
  const out = [];
  for (const v of WV) {
    setTables(ctxN, tf(learnPairs(N_w.filter(r => r.v !== v.name), marge)), null, marge[2]);
    out.push(...runWord(ctxN, v, shift ? L.shiftCal(CAL[v.name], shift) : CAL[v.name], detect));
  }
  return out;
}
say('\n## 3. Compromis selon la marge (validation croisée : chaque voix est jugée avec des seuils appris SANS elle)\n');
say('La marge est la distance (en niveaux de l\'échelle 1–5) entre le natif le plus extrême (0,5e ou 99,5e centile) et le début du ✗.\n');
say('Le seuil « autre ton » (VXL) : une courbe déjà « à la limite » devient ✗ si elle est nettement plus vraisemblable chez les natifs d\'un autre ton (rapport de log-vraisemblance > VXL) ; « non » = critère coupé.\n');
say('| Marges hauteurs / mouvements / VXL | syll. ✓ % | syll. ✗ % | pire case syll. ✗ % | paires ✓ % | paires ✗ % | pire case paires ✗ % | détection syll. (tons faciles) | détection paires (tons faciles) |'); say('|---|---|---|---|---|---|---|---|---|');
const EASY = new Set(['1>3', '3>1', '1>4', '4>1', '2>4', '4>2', '3>4', '4>3']);   // true>claimed; 1↔2 and 2↔3 are the hard ones
const detRate = rows => { const D = rows.filter(r => r.claim != r.t && EASY.has(r.t + '>' + r.claim)); return pc(D.filter(r => r.c === 'ko').length, D.length); };
const CV = {}, MK = [MARGE, MARGE_D, VXL], key = m => m.join('/');
for (const m of MARGES) {
  log('marge', m);
  const s = cvSyl(m, 0, true), w = cvWord(m, 0, true); CV[key(m)] = { s, w };
  const sT = s.filter(r => r.claim === r.t), wT = w.filter(r => r.claim === r.t);
  const ws = worst(sT, r => r.v + ' ton ' + r.t), ww = worst(wT, r => 'pos ' + r.pos + ' ton ' + r.t + ' (voix ' + r.v + ')');
  say(`| ${m[0]} / ${m[1]} / ${m[2] ?? 'non'} | ${pc(cnt(sT).ok, sT.length)} | ${pc(cnt(sT).ko, sT.length)} | ${ws.ko.toFixed(1)} (${ws.kokey}) | ${pc(cnt(wT).ok, wT.length)} | ${pc(cnt(wT).ko, wT.length)} | ${ww.ko.toFixed(1)} (${ww.kokey}) | ${detRate(s)} | ${detRate(w)} |`);
}
say(`\nRéglage retenu pour l'appli : **marge ${MARGE} niveau sur les hauteurs, ${MARGE_D} sur les mouvements, critère « autre ton » ${VXL ?? 'coupé'}**.`);
const { s: B_syl, w: B_w } = CV[key(MK)] || { s: cvSyl(MK, 0, true), w: cvWord(MK, 0, true) };
say('\n## 4. Après recalibrage — validation croisée (chiffres sur les voix de TEST uniquement)\n');
say('Syllabes : 8 voix, chacune jugée avec des seuils appris sur les 7 autres. Paires : voix F jugée avec les seuils appris sur M, et inversement. ATTENTION : la voix M est la voix F transformée (Praat, hauteur ×0,42) ; elle teste le suivi de hauteur sur une voix grave, pas un autre locuteur.');
tabSyl('Syllabe seule, voix de test', B_syl.filter(r => r.claim === r.t));
tabWord('Paires, voix de test', B_w.filter(r => r.claim === r.t));

/* detection matrix */
function detTab(title, rows, keyf) {
  say(`\n### ${title}\n`); say('Lignes : ton prononcé par le natif ; colonnes : ton demandé. Cellule : % de ✗ (et % de « à la limite »). Diagonale : ✗ chez les natifs.\n');
  say('| prononcé \\ demandé | 1 | 2 | 3 | 4 |'); say('|---|---|---|---|---|');
  for (const t of '1234') say(`| ${t} | ${'1234'.split('').map(c => { const o = cnt(rows.filter(r => String(r.t) === t && String(r.claim) === c && keyf(r))); return o.n ? `${pc(o.ko, o.n)} (${pc(o.lim, o.n)})` : '–'; }).join(' | ')} |`);
}
detTab('Détection, syllabe seule (voix de test)', B_syl, () => true);
detTab('Détection, paires, 1re syllabe (voix de test)', B_w, r => r.pos === 1);
detTab('Détection, paires, 2e syllabe (voix de test)', B_w, r => r.pos === 2);

/* calibration shifted by ±1 semitone */
say('\n## 5. Robustesse : étalonnage décalé de ±1 demi-ton (voix de test)\n');
say('| Décalage | syll. ✓ % | syll. ✗ % | pire case syll. ✗ % | paires ✓ % | paires ✗ % | pire case paires ✗ % |'); say('|---|---|---|---|---|---|---|');
for (const [name, rs, rw] of QUICK ? [] : [
  ['avant −1', SV.flatMap(v => runSyl(ctxA, v, L.shiftCal(CAL[v.name], -1))), WV.flatMap(v => runWord(ctxA, v, L.shiftCal(CAL[v.name], -1)))],
  ['avant +1', SV.flatMap(v => runSyl(ctxA, v, L.shiftCal(CAL[v.name], 1))), WV.flatMap(v => runWord(ctxA, v, L.shiftCal(CAL[v.name], 1)))],
  ['après −1', cvSyl(MK, -1), cvWord(MK, -1)], ['après +1', cvSyl(MK, 1), cvWord(MK, 1)]]) {
  const ws = worst(rs, r => r.v + ' ton ' + r.t), ww = worst(rw, r => 'pos ' + r.pos + ' ton ' + r.t + ' ' + r.v);
  say(`| ${name} | ${pc(cnt(rs).ok, rs.length)} | ${pc(cnt(rs).ko, rs.length)} | ${ws.ko.toFixed(1)} (${ws.kokey}) | ${pc(cnt(rw).ok, rw.length)} | ${pc(cnt(rw).ko, rw.length)} | ${ww.ko.toFixed(1)} (${ww.kokey}) |`);
}

/* acceptance */
say('\n## 6. Critères d\'acceptation (voix de test, réglage ' + MARGE + ' / ' + MARGE_D + ' / ' + (VXL ?? 'non') + ')\n');
const acc = [];
for (const v of [...new Set(B_syl.map(r => r.v))]) for (const t of TN) { const o = cnt(B_syl.filter(r => r.v === v && r.t === t && r.claim === t)); acc.push(['syllabe', v, 'ton ' + t, o]); }
for (const v of WV.map(v => v.name)) for (const pos of [1, 2]) for (const t of '1234') { const o = cnt(B_w.filter(r => r.v === v && r.pos === pos && r.t === t && r.claim === t)); if (o.n) acc.push(['paire pos ' + pos, v, 'ton ' + t, o]); }
const bad = acc.filter(([, , , o]) => o.ko / o.n > 0.02 || o.ok / o.n < 0.85);
say(`Cases (voix × ton × position) : ${acc.length}. Cases avec ✗ > 2 % : ${acc.filter(a => a[3].ko / a[3].n > 0.02).length}. Cases avec ✓ < 85 % : ${acc.filter(a => a[3].ok / a[3].n < 0.85).length}.\n`);
if (bad.length) { say('| Type | Voix | Ton ' + H5); say('|---|---|---' + S5); for (const [a, b, c, o] of bad) say(`| ${a} | ${b} | ${c} | ${cells(o)} |`); }

say('\nCe qui fait les ✗ restants chez les natifs (voix de test) :\n');
for (const [m, n] of topMsg([...B_syl, ...B_w].filter(r => r.claim === r.t)).slice(0, 12)) say(`- ${n} × « ${m} »`);
if (process.env.DIAG) for (const r of [...B_syl, ...B_w].filter(r => r.claim === r.t && r.c === 'ko')) log('DIAG', r.v, r.pos || '', r.k || '', r.h || '', r.t, '|', r.msg, '|', JSON.stringify(r.f || (r.M && { s: r.M.s, e: r.M.e, m: r.M.m, mn: r.M.mn, mx: r.M.mx })));

/* =================== the tables for the app: all voices together =================== */
const stats = [];
const TAB = commun(learnPairs(N_w, MK, stats), COMMUN), TAB1 = learnSyl(N_syl, MK);
say('\n## 7. Tables de l\'appli\n');
say('Les tables mises dans engine.js sont calculées sur TOUTES les voix réunies (8 voix de syllabes ; voix de mots F + M). La validation croisée ci-dessus ne sert qu\'à mesurer.\n');
const own = stats.filter(s => s.how === 'propre').length, grp = stats.filter(s => s.how === 'groupe').length, all = stats.filter(s => s.how === 'position').length;
say(`Cases position × ton × voisin : ${stats.length}. Assez d'exemples (≥ ${NMIN}) : ${own}. Regroupées avec les voisins de même famille : ${grp}. Regroupées sur tous les voisins de la position : ${all}.\n`);
say('| Position | Ton | Voisin | n | n du groupe | Table utilisée |'); say('|---|---|---|---|---|---|');
for (const s of stats.sort((a, b) => a.pos - b.pos || a.t.localeCompare(b.t) || a.nb.localeCompare(b.nb))) say(`| ${s.pos} | ${s.t} | ${s.nb === '0' ? 'neutre' : s.nb} | ${s.n} | ${s.ng} (${s.g}) | ${{ propre: 'sa case', groupe: 'groupe ' + s.g, position: 'toute la position' }[s.how]} |`);
fs.writeFileSync(path.join(OUT, 'tables.json'), JSON.stringify({ VXT: TAB, VXT1: TAB1 }, null, 1));
if (process.argv.includes('--ecrire')) {
  const strip = T => JSON.parse(JSON.stringify(T, (k, v) => k === 'n' ? undefined : v));
  const f = path.join(L.ROOT, 'engine.js'); let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/^var VXT=.*$/m, 'var VXT=' + JSON.stringify(strip(TAB)) + ';').replace(/^var VXT1=.*$/m, 'var VXT1=' + JSON.stringify(strip(TAB1)) + ';').replace(/^var VXL=.*$/m, 'var VXL=' + JSON.stringify(VXL) + ';');
  fs.writeFileSync(f, s); log('engine.js : tables écrites');
}

/* =================== Lingua Libre speakers: TEST voices only (judged with the app tables, never learned from) =================== */
const LV = L.llVoices(ctxN);
if (LV.length) {
  say('\n## 7 bis. Voix Lingua Libre (test seulement)\n');
  say('Mots de 2 syllabes de Wikimedia Commons (Lingua Libre, mandarin), téléchargés par `lingualibre.mjs`. Jugés avec les tables de la section 7, qui ne les ont jamais vus. Étalonnage : comme les voix de mots (section 1).\n');
  /* three calibrations: as the other word voices; (a) t1/t3 over more words; (b) the app's fallback scale (vxScale with lo/hi, as when t1−t3 < 4) */
  const VAR = [['actuel', (v, x) => L.calWord(ctxN, v, x)], ['(a) plus de mots', (v, x) => L.calWordWide(ctxN, v, x)], ['(b) repli lo/hi', (v, x) => ({ ...L.calWord(ctxN, v, x), t1: null, t3: null })]];
  say('| Étalonnage | Voix | t1 (Hz) | t3 (Hz) | n t1 | n t3 | écart t1−t3 (demi-tons) | échelle utilisée 1 → 5 (Hz) |'); say('|---|---|---|---|---|---|---|---|');
  const LWV = {};
  for (const v of LV) { log('décodage', v.name); X[v.name] = await L.decodeAll(v.name, v.clips.filter(c => !c.out)); }
  for (const [vn, f] of VAR) {
    LWV[vn] = [];
    for (const v of LV) {
      const c = f(v, X[v.name]), sc = ctxN.vxScale(c), fb = !(c.t1 != null && c.t3 != null && c.t1 - c.t3 >= 4);
      say(`| ${vn} | ${v.name} | ${c.t1 != null ? L.hzOf(c.t1) : '–'} | ${c.t3 != null ? L.hzOf(c.t3) : '–'} | ${c.t1 != null ? c.n11 : '–'} | ${c.t3 != null ? c.n3 : '–'} | ${c.t1 != null ? (c.t1 - c.t3).toFixed(1) : '–'} | ${L.hzOf(sc.lo)} → ${L.hzOf(sc.hi)}${fb ? ' (repli)' : ''} |`);
      setTables(ctxN, TAB, TAB1, VXL); LWV[vn].push(...runWord(ctxN, v, c));
    }
  }
  say('\n### Effet de l\'étalonnage : % de ✗ par position et ton, toutes voix LL (n entre parenthèses)\n');
  say('| Position | Ton | ' + VAR.map(([vn]) => vn).join(' | ') + ' |'); say('|---|---|' + VAR.map(() => '---').join('|') + '|');
  for (const pos of [1, 2]) for (const t of '1234') say(`| ${pos} | ${t} | ${VAR.map(([vn]) => { const o = cnt(LWV[vn].filter(r => r.pos === pos && r.t === t && r.claim === t)); return `${pc(o.ko, o.n)} (${o.n})`; }).join(' | ')} |`);
  say('\nTon 1 en 1re syllabe, % de ✗ par voix :\n'); say('| Voix | ' + VAR.map(([vn]) => vn).join(' | ') + ' |'); say('|---|' + VAR.map(() => '---').join('|') + '|');
  for (const v of LV) say(`| ${v.name} | ${VAR.map(([vn]) => { const o = cnt(LWV[vn].filter(r => r.v === v.name && r.pos === 1 && r.t === '1' && r.claim === '1')); return pc(o.ko, o.n); }).join(' | ')} |`);
  const LOW = new Set(LV.filter(v => { const c = L.calWord(ctxN, v, X[v.name]); return !(c.t1 - c.t3 >= 4); }).map(v => v.name));
  say(`\nVoix LL dont l'écart t1−t3 est sous 4 demi-tons (l'appli leur donne l'échelle de repli ; un apprenant étalonné n'est pas dans ce cas) : **${[...LOW].join(', ') || 'aucune'}**. Leurs chiffres sont donnés à part en 7 quater.`);
  const LW = LWV['actuel'];
  say('\nLe reste de la section : étalonnage « actuel ».');
  /* % ✗ per tone and position, one column per voice */
  say('\n### % de ✗ par position et ton (n entre parenthèses)\n');
  const vs = [...LV.map(v => v.name), 'TOUTES'];
  say('| Position | Ton | ' + vs.join(' | ') + ' |'); say('|---|---|' + vs.map(() => '---').join('|') + '|');
  for (const pos of [1, 2]) for (const t of '1234') {
    const R0 = LW.filter(r => r.pos === pos && r.t === t && r.claim === t); if (!R0.length) continue;
    say(`| ${pos} | ${t} | ${vs.map(v => { const o = cnt(R0.filter(r => v === 'TOUTES' || r.v === v)); return `${pc(o.ko, o.n)} (${o.n})`; }).join(' | ')} |`);
  }
  for (const v of vs) tabWord('Paires, ' + v, LW.filter(r => v === 'TOUTES' || r.v === v));
  say('\nCe qui fait les ✗ (voix Lingua Libre) :\n'); for (const [m, n] of topMsg(LW)) say(`- ${n} × « ${m} »`);
  const outs = LV.flatMap(v => v.clips.filter(c => c.out).map(c => `${v.name} ${c.h} : ${c.out}`)); if (outs.length) say(`\nMots écartés par le harnais : ${outs.length} (${outs.slice(0, 10).join(' ; ')}${outs.length > 10 ? ' ; …' : ''}).`);

  /* per-neighbour thresholds vs one threshold common to all neighbours, cell by cell (tables always learned on Yue Tan F + M) */
  say('\n## 7 quater. Seuil par voisin ou seuil commun, case par case\n');
  say('Tables apprises sur Yue Tan (F + M). « LL ≥ 4 » : voix LL avec t1 et t3 (écart ≥ 4 demi-tons) ; « LL < 4 » : à part (échelle de repli). Yue Tan : validation croisée F ↔ M. Détection : % de ✗ quand le ton demandé n\'est pas celui prononcé (toutes les paires de tons échangés), rangé par case du ton demandé. Décision : on garde le seuil par voisin si les ✗ sur LL ≥ 4 ne montent pas, sinon seuil commun.\n');
  const CELLS = []; for (const p of [1, 2]) for (const t of '1234') if (TAB[p] && TAB[p][t]) CELLS.push(p + '-' + t);
  const P0 = learnPairs(N_w, MK), runLL = tf => LV.flatMap(v => { setTables(ctxN, tf(P0), TAB1, VXL); return runWord(ctxN, v, L.calWord(ctxN, v, X[v.name]), true); });
  const VV = { voisin: T => T, commun: T => commun(T, CELLS), retenu: T => commun(T, COMMUN) }, RES = {};
  for (const [k, tf] of Object.entries(VV)) { log('7 quater', k); RES[k] = { ll: runLL(tf), yt: cvWord(MK, 0, true, tf) }; }
  const inCell = (r, c) => r.pos + '-' + r.claim === c;
  const nat = (rs, c, f = () => true) => { const o = cnt(rs.filter(r => r.claim === r.t && f(r) && (!c || inCell(r, c)))); return { s: `${pc(o.ko, o.n)} (${o.n})`, v: o.n ? o.ko / o.n : 0 }; };
  const det = (rs, c) => { const o = cnt(rs.filter(r => r.claim !== r.t && (!c || inCell(r, c)))); return pc(o.ko, o.n); };
  const hi = r => !LOW.has(r.v), lo = r => LOW.has(r.v);
  say('| Case (pos-ton) | ✗ LL ≥ 4 voisin → commun | ✗ LL < 4 voisin → commun | ✗ Yue Tan voisin → commun | détection LL voisin → commun | détection Yue Tan voisin → commun | décision |'); say('|---|---|---|---|---|---|---|');
  const pick = [];
  for (const c of CELLS) {
    const V = RES.voisin, C = RES.commun, a = nat(V.ll, c, hi), b = nat(C.ll, c, hi);
    if (a.v > b.v) pick.push(c);
    say(`| ${c} | ${a.s} → ${b.s} | ${nat(V.ll, c, lo).s} → ${nat(C.ll, c, lo).s} | ${nat(V.yt, c).s} → ${nat(C.yt, c).s} | ${det(V.ll, c)} → ${det(C.ll, c)} | ${det(V.yt, c)} → ${det(C.yt, c)} | ${a.v > b.v ? 'commun' : 'par voisin'} |`);
  }
  say(`\nCases où le seuil commun fait baisser les ✗ sur LL ≥ 4 : ${pick.join(', ') || 'aucune'}. Cases mises en seuil commun dans l'appli (COMMUN) : ${[...COMMUN].join(', ') || 'aucune'}${[...COMMUN].sort().join() === pick.sort().join() ? '' : ' — DIFFÉRENT de la décision ci-dessus : mettre à jour COMMUN'}.\n`);
  say('| Tables | ✗ LL ≥ 4 | ✗ LL < 4 | ✗ Yue Tan (validation croisée) | détection LL | détection Yue Tan |'); say('|---|---|---|---|---|---|');
  for (const [k, lab] of [['voisin', 'avant : seuils par voisin partout'], ['commun', 'seuil commun partout'], ['retenu', 'après : COMMUN']]) say(`| ${lab} | ${nat(RES[k].ll, null, hi).s} | ${nat(RES[k].ll, null, lo).s} | ${nat(RES[k].yt).s} | ${det(RES[k].ll)} | ${det(RES[k].yt)} |`);

  /* ton 1 in 1st syllable vs the following tone, in semitones, relative to the same voice's 1-1 words */
  setTables(ctxN, TAB, TAB1, VXL); const m1 = nb => ctxN.$('vxCell')(1, '1', nb)['m<'][1];
  say('\n## 7 ter. Hauteur du ton 1 en 1re syllabe selon le ton suivant (demi-tons)\n');
  say('Hauteur médiane de la 1re syllabe (coupée comme le juge la coupe), moins la médiane de ses mots 1-1. Entre crochets : 10e centile. Deux dernières colonnes : le seuil ✗ « trop bas » (trait m) de la table devant un ton 1 (niveau ' + m1('1') + ') et devant un ton 4 (niveau ' + m1('4') + '), traduits en demi-tons par rapport à ses mots 1-1 avec l\'échelle actuelle de la voix.\n');
  const vMed = ctxN.$('vMed'), vPc = ctxN.$('vPc'), f1 = v => (v >= 0 ? '+' : '') + v.toFixed(1);
  say('| Voix | 1-1 (n) | 1-0 | 1-2 | 1-3 | 1-4 | seuil ✗ devant 1 | seuil ✗ devant 4 |'); say('|---|---|---|---|---|---|---|---|');
  for (const v of [WV[0], ...LV]) {
    const by = {};
    for (const c of v.clips) { if (c.out || c.k[0] !== '1') continue; const p = L.sylPitch(ctxN, X[v.name].get(c.id)); if (p) (by[c.k[1]] = by[c.k[1]] || []).push(p.a); }
    if (!by['1']) continue; const ref = vMed(by['1']), sc = ctxN.vxScale(CAL[v.name] || L.calWord(ctxN, v, X[v.name]));
    const cell = k => by[k] ? `${f1(vMed(by[k]) - ref)} [${f1(vPc(by[k], 0.1) - ref)}] (${by[k].length})` : '–';
    say(`| ${v.name === 'mots-F' ? 'mots-F (Yue Tan)' : v.name} | 0 (${by['1'].length}) | ${cell('0')} | ${cell('2')} | ${cell('3')} | ${cell('4')} | ${['1', '4'].map(nb => f1(sc.lo + (m1(nb) - 1) * (sc.hi - sc.lo) / 4 - ref)).join(' | ')} |`);
  }
}

/* =================== AISHELL-3 speakers: TEST voices only (judged with the app tables, never learned from) =================== */
const AV = L.a3Voices(ctxN);
if (AV.length) {
  const B = JSON.parse(fs.readFileSync(path.join(L.CACHE, 'aishell3', 'bilan.json'), 'utf8')), all = Object.values(B);
  const H = AV.filter(v => v.sexe === 'male'), F = AV.filter(v => v.sexe === 'female');
  say('\n## 7 quinquies. Voix AISHELL-3 (test seulement)\n');
  say('AISHELL-3 (OpenSLR 93, Apache 2.0), partie test, préparée par `aishell3.mjs`. Les phrases du corpus n\'ont presque jamais de pause de 150 ms à l\'intérieur : on juge donc les enregistrements qui sont **un mot de 2 syllabes dit seul**. Jugés avec les tables de la section 7, qui ne les ont jamais vus. Étalonnage : `calWord` comme les voix de mots, sur ses mots dits seuls et sur des mots de 2 syllabes découpés dans ses phrases (150 phrases au plus).\n');
  say(`Locuteurs ayant au moins un mot dit seul : ${all.length} (${all.filter(b => b.sexe === 'male').length} hommes, ${all.filter(b => b.sexe === 'female').length} femmes). Mots dits seuls : ${all.reduce((a, b) => a + b.seuls, 0)}. **Retenus : ${AV.length} locuteurs (${H.length} hommes, ${F.length} femmes), ${AV.reduce((a, v) => a + v.clips.length, 0)} mots.**\n`);
  const why = {}, ex = {}; for (const b of all) for (const [k, n] of Object.entries(b.why)) { why[k] = (why[k] || 0) + n; (ex[k] = ex[k] || []).push(...(b.ex[k] || [])); }
  say('Mots écartés, par raison (dans cet ordre de contrôle) :\n'); for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) if (n) say(`- ${n} × ${k}${ex[k].length ? ' — ex. : ' + ex[k].slice(0, 4).join(' ; ') : ''}`);
  for (const v of AV) { log('décodage', v.name); X[v.name] = await L.decodeAll(v.name, [...v.clips, ...v.cal].filter(c => !c.out)); }
  say('\n| Voix | sexe | mots jugés | mots d\'étalonnage | t1 (Hz) | t3 (Hz) | n t1 | n t3 | écart t1−t3 (demi-tons) | échelle 1 → 5 (Hz) |'); say('|---|---|---|---|---|---|---|---|---|---|');
  const AW = [], LOW = new Set();
  for (const v of AV) {
    const c = L.calWord(ctxN, { clips: [...v.clips, ...v.cal] }, X[v.name]), sc = ctxN.vxScale(c), fb = !(c.t1 - c.t3 >= 4); if (fb) LOW.add(v.name);
    say(`| ${v.name} | ${v.sexe === 'male' ? 'H' : 'F'} | ${v.clips.filter(x => !x.out).length} | ${v.cal.filter(x => !x.out).length} | ${isFinite(c.t1) ? L.hzOf(c.t1) : '–'} | ${isFinite(c.t3) ? L.hzOf(c.t3) : '–'} | ${c.n11} | ${c.n3} | ${isFinite(c.t1 - c.t3) ? (c.t1 - c.t3).toFixed(1) : '–'} | ${L.hzOf(sc.lo)} → ${L.hzOf(sc.hi)}${fb ? ' (repli)' : ''} |`);
    setTables(ctxN, TAB, TAB1, VXL); AW.push(...runWord(ctxN, v, c).map(r => ({ ...r, sexe: v.sexe, utt: v.clips.find(x => x.h === r.h)?.utt })));
  }
  say(`\nVoix dont l'écart t1−t3 est sous 4 demi-tons (ou sans t1 / t3 : l'appli leur donne l'échelle de repli) : **${[...LOW].join(', ') || 'aucune'}**. Les tableaux ci-dessous les mettent à part.\n`);
  const tabPT = (title, rows) => {
    say(`\n### ${title}\n`); say('| Position | Ton ' + H5); say('|---|---' + S5);
    for (const pos of [1, 2]) for (const t of '1234') { const R0 = rows.filter(r => r.pos === pos && r.t === t && r.claim === t); if (R0.length) say(`| ${pos} | ${t} | ${cells(cnt(R0))} |`); }
    say(`| toutes | tous | ${cells(cnt(rows))} |`);
  };
  const hi = AW.filter(r => !LOW.has(r.v));
  tabPT('Total (écart ≥ 4)', hi); tabPT('Hommes (écart ≥ 4)', hi.filter(r => r.sexe === 'male')); tabPT('Femmes (écart ≥ 4)', hi.filter(r => r.sexe === 'female'));
  tabPT('À part : voix dont l\'écart est sous 4 (échelle de repli)', AW.filter(r => LOW.has(r.v)));
  say('\n### Par locuteur (toutes positions et tous tons)\n'); say('| Voix | sexe | ' + H5.slice(2)); say('|---|---' + S5);
  for (const v of AV) say(`| ${v.name}${LOW.has(v.name) ? ' (repli)' : ''} | ${v.sexe === 'male' ? 'H' : 'F'} | ${cells(cnt(AW.filter(r => r.v === v.name)))} |`);
  say('\nCe qui fait les ✗ (voix AISHELL-3, écart ≥ 4) :\n'); for (const [m, n] of topMsg(hi)) say(`- ${n} × « ${m} »`);
  say('\nCe qui fait les « à la limite » (écart ≥ 4) :\n'); for (const [m, n] of topMsg(hi.filter(r => r.c === 'lim').map(r => ({ ...r, c: 'ko' })))) say(`- ${n} × « ${m} »`);
  say('\nExemples de ✗ à écouter, voix à écart ≥ 4 d\'abord, puis voix en repli (fichiers dans `tests/.cache/aishell3/mots/<locuteur>/`) :\n'); say('| Locuteur | Enregistrement | Mot | k | Position | Message |'); say('|---|---|---|---|---|---|');
  const seen = new Set(); for (const r of [...hi, ...AW.filter(r => LOW.has(r.v))].filter(r => r.c === 'ko')) {  if (seen.size >= 10 || seen.has(r.v + r.h)) continue; seen.add(r.v + r.h); say(`| ${r.v} | ${r.utt}_${r.h}.wav | ${r.h} | ${r.k} | ${r.pos} | ${(r.msg || '').replace(/\|/g, '/')} |`); }   // voices with gap ≥ 4 first, then the others
}

/* =================== Ahmed's recordings =================== */
const SIG = fs.readdirSync(L.ROOT).filter(f => /^signalements-.*\.(txt|json)$/.test(f));
if (SIG.length) {
  say('\n## 8. Tes signalements\n');
  for (const ctx of [ctxA, ctxN]) {
    if (ctx === ctxN) setTables(ctxN, TAB, TAB1);
    say(`\n### ${ctx === ctxA ? 'Avant' : 'Après'}\n`); say('| Où | Cible | Verdict |'); say('|---|---|---|');
    for (const f of SIG) {
      const S = JSON.parse(fs.readFileSync(path.join(L.ROOT, f), 'utf8')); ctx.setCal(S.cal);
      for (const it of S.items) {
        const b = Buffer.from(it.pcm16, 'base64'), p = new Int16Array(b.buffer, b.byteOffset, b.length >> 1), x16 = Float32Array.from(p, v => v / 32767);
        const x = Float32Array.from(ctx.API.mkDown(16000)(x16));
        const m = it.target.match(/^(\S+) (\S+) ([0-4]{2})$/); let v;
        if (m) { const r = ctx.API.judgeWord(x, { h: m[1], py: m[2], k: m[3] }); v = r.err ? 'erreur ' + r.err : `${r.row.ok === true ? '✓' : r.row.ok === false ? '✗' : '≈'} · 1re : ${r.row.j1.msg} · 2e : ${r.row.j2.msg}`; }
        else { const sy = ctx.$('ASR').parse(it.target), t = sy && sy[0][1]; const r = ctx.API.judgeSyl(x, t); v = r.err ? 'erreur ' + r.err : `${r.j.ok === true ? '✓' : r.j.ok === false ? '✗' : '≈'} ${r.j.msg}`; }
        say(`| ${it.where} | ${it.target} | ${v.replace(/\|/g, '/')} |`);
      }
    }
  }
}

fs.writeFileSync(path.join(OUT, 'rapport.md'), '# Validation du juge de tons\n\n' + R.join('\n') + '\n');
log('rapport : ' + path.join(OUT, 'rapport.md'));
