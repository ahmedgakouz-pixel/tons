// AISHELL-3 (OpenSLR 93, Apache 2.0) speakers as TEST voices of the word judge: never used to learn the tables.
// Usage (from tests/): node aishell3.mjs   — needs .cache/aishell3/ (spk-info.txt, test/content.txt, test/wav/), see LISEZMOI.md.
// Writes .cache/aishell3/mots/<spk>/ (2-syllable words said alone, judged), .cache/aishell3/cal/<spk>/ (words cut from his sentences,
// for his calibration only), each with list.json, and .cache/aishell3/bilan.json (why each word was left out).
// Steps: forced alignment of each recording on its corpus pinyin with the model of asr/ (the REAL asr.js encoder), pauses from the
// energy, words from Intl.Segmenter, tones from pinyin-pro checked against the corpus pinyin (sandhi applied to both).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, CACHE } from './lib.mjs';

const A3 = path.join(CACHE, 'aishell3'), ALN = path.join(A3, 'align');
const PAUSE = 0.15, HOP = 0.01, EF = 0.04, PADS = 0.3;   // pause ≥ 150 ms; energy frames 10 ms; encoder frames 40 ms; 0.3 s of zeros each side, as ASR.check
const req = createRequire(import.meta.url), P = req(path.join(ROOT, 'pinyin-pro.js')), ort = req(path.join(ROOT, 'ort', 'ort.wasm.min.js'));
ort.env.wasm.numThreads = 1;

/* ---------- the real asr.js in a vm (files instead of fetch), plus our own decoder / joiner sessions for alignment ---------- */
const mk = p => ort.InferenceSession.create(fs.readFileSync(path.join(ROOT, p)), { executionProviders: ['wasm'] });
const ctx = vm.createContext({ console, Math, Float32Array, Float64Array, BigInt64Array, BigInt, Map, Set, Array, Object, Promise, URL,
  ort: { ...ort, env: ort.env, Tensor: ort.Tensor, InferenceSession: { create: (p, o) => mk(p) } }, location: { href: pathToFileURL(ROOT + '/').href },
  fetch: async p => ({ text: async () => fs.readFileSync(path.join(ROOT, p), 'utf8') }) });
ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'asr.js'), 'utf8') + ';globalThis.ASR=ASR', ctx);
const ASR = ctx.ASR; await ASR.load('');
const [DEC, JOI] = await Promise.all([mk('asr/dec.onnx'), mk('asr/joi.onnx')]);
const ID = {}; for (const l of fs.readFileSync(path.join(ROOT, 'asr/tokens.txt'), 'utf8').split('\n')) { const p = l.trim().split(/\s+/); if (p.length === 2) ID[p[0]] = +p[1]; }
const TOK = Object.fromEntries(Object.entries(ID).map(([k, v]) => [v, k]));
const dec = async hs => { const y = new BigInt64Array(hs.length * 2); hs.forEach((h, i) => { y[2 * i] = BigInt(h[0]); y[2 * i + 1] = BigInt(h[1]); }); const d = (await DEC.run({ y: new ort.Tensor('int64', y, [hs.length, 2]) })).decoder_out.data; return hs.map((_, i) => d.slice(i * 320, (i + 1) * 320)); };
const joi = async (ea, da, n) => (await JOI.run({ encoder_out: new ort.Tensor('float32', ea, [n, 320]), decoder_out: new ort.Tensor('float32', da, [n, 320]) })).logit.data;
const lsm = (L, o, V) => { let m = -Infinity; for (let k = 0; k < V; k++) if (L[o + k] > m) m = L[o + k]; let s = 0; for (let k = 0; k < V; k++) s += Math.exp(L[o + k] - m); return m + Math.log(s); };
/* Viterbi path through the transducer lattice (same lattice as asr.js seqLL, max instead of sum): encoder frame where each token is emitted */
async function align({ E, T }, ids) {
  const U = ids.length, hyp = [0, 0, ...ids], D = await dec(Array.from({ length: U + 1 }, (_, u) => [hyp[u], hyp[u + 1]])), N = T * (U + 1);
  const ea = new Float32Array(N * 320), da = new Float32Array(N * 320);
  for (let t = 0; t < T; t++) for (let u = 0; u <= U; u++) { const r = t * (U + 1) + u; ea.set(E.subarray(t * 320, (t + 1) * 320), r * 320); da.set(D[u], r * 320); }
  const L = await joi(ea, da, N), V = L.length / N, lb = new Float64Array(N), le = new Float64Array(N);
  for (let r = 0; r < N; r++) { const z = lsm(L, r * V, V), u = r % (U + 1); lb[r] = L[r * V] - z; le[r] = u < U ? L[r * V + ids[u]] - z : -Infinity; }
  const a = new Float64Array(N).fill(-Infinity), from = new Uint8Array(N); a[0] = 0;
  for (let t = 0; t < T; t++) for (let u = 0; u <= U; u++) {
    if (!t && !u) continue; const r = t * (U + 1) + u;
    const b = t > 0 ? a[r - (U + 1)] + lb[r - (U + 1)] : -Infinity, e = u > 0 ? a[r - 1] + le[r - 1] : -Infinity;
    if (e > b) { a[r] = e; from[r] = 1; } else a[r] = b;
  }
  const em = new Array(U); for (let t = T - 1, u = U; t > 0 || u > 0;) { const r = t * (U + 1) + u; if (from[r]) { em[--u] = t; } else t--; }
  return em;
}
/* what the model hears with no target (greedy, one symbol a frame, as asr.js greedy) */
async function greedy({ E, T }) {
  let h = [0, 0], d = (await dec([h]))[0]; const out = [];
  for (let t = 0; t < T; t++) { const L = await joi(E.slice(t * 320, (t + 1) * 320), d, 1); let y = 0; for (let k = 1; k < L.length; k++) if (L[k] > L[y]) y = k; if (y) { out.push(y); h = [h[1], y]; d = (await dec([h]))[0]; } }
  return out;
}
/* toneless syllables from token ids (an initial token joins the final that follows it) */
const NOTONE = s => s.normalize('NFD').replace(/[̀-̏]/g, '').normalize('NFC');
function syls(ids) { const o = []; let cur = ''; for (const id of ids) { const t = TOK[id]; if (/^[bpmfdtnlgkhjqxrzcsyw]h?$/.test(t)) { if (cur) o.push(cur); cur = t; } else { o.push(NOTONE(cur + t)); cur = ''; } } if (cur) o.push(cur); return o; }
/* edit-distance alignment: for each expected syllable, true when matched exactly by the greedy output */
function matched(exp, got) {
  const n = exp.length, m = got.length, d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i + j));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (exp[i - 1] === got[j - 1] ? 0 : 1));
  const ok = new Array(n).fill(false);
  for (let i = n, j = m; i > 0 && j > 0;) { if (d[i][j] === d[i - 1][j - 1] + (exp[i - 1] === got[j - 1] ? 0 : 1)) { ok[i - 1] = exp[i - 1] === got[j - 1]; i--; j--; } else if (d[i][j] === d[i - 1][j] + 1) i--; else j--; }
  return ok;
}

/* ---------- audio ---------- */
const FF = process.env.FFMPEG || 'ffmpeg';
const dec16 = f => new Promise((res, rej) => { const p = spawn(FF, ['-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1']), o = []; p.stdout.on('data', d => o.push(d)); p.on('error', rej); p.on('close', c => { if (c) return rej(new Error('ffmpeg ' + c)); const b = Buffer.concat(o); res(new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice()); }); });
/* speech islands: runs of frames above the silence threshold, split by silences ≥ PAUSE (times in s) */
function islands(x) {
  const n = Math.floor(x.length / 160), db = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = i * 160; k < i * 160 + 160; k++) s += x[k] * x[k]; db[i] = 10 * Math.log10(s / 160 + 1e-12); }
  const srt = [...db].sort((a, b) => a - b), floor = srt[Math.floor(0.05 * n)], ref = srt[Math.floor(0.95 * n)], thr = Math.min(ref - 30, floor + 0.3 * (ref - floor));
  const isl = []; let s = -1, lastV = -1;
  for (let i = 0; i < n; i++) if (db[i] >= thr) { if (s < 0) s = i; else if ((i - lastV - 1) * HOP >= PAUSE) { isl.push([s * HOP, (lastV + 1) * HOP]); s = i; } lastV = i; }
  if (s >= 0) isl.push([s * HOP, (lastV + 1) * HOP]);
  return isl.filter(([a, b]) => b - a >= 0.05);   // shorter bursts are clicks
}
/* WAV cut (16-bit PCM of the original file, any 'data' chunk position) */
function wavCut(file, t0, t1) {
  const b = fs.readFileSync(file); let o = 12, fmt = null;
  while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) }; if (id === 'data') break; o += 8 + sz + (sz & 1); }
  if (!fmt || fmt.bits !== 16) throw new Error('WAV 16 bits attendu : ' + file);
  const bl = 2 * fmt.ch, s0 = Math.max(0, Math.round(t0 * fmt.sr)), s1 = Math.round(t1 * fmt.sr), data = b.subarray(o + 8 + s0 * bl, Math.min(b.length, o + 8 + s1 * bl));
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(fmt.ch, 22);
  h.writeUInt32LE(fmt.sr, 24); h.writeUInt32LE(fmt.sr * bl, 28); h.writeUInt16LE(bl, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/* ---------- tones ---------- */
/* sandhi on [syllable, tone] pairs of one word: 一 / 不 before the next syllable, then 3-3 → 2-3 (applied the same way to both sides) */
function sandhi(h, sy, three = true) {
  const o = sy.map(a => a.slice());
  for (let i = 0; i + 1 < o.length; i++) {
    const nx = o[i + 1][1];
    if (h[i] === '一' && o[i][1] === 1) o[i][1] = nx === 4 ? 2 : nx >= 1 && nx <= 3 ? 4 : 1;
    if (h[i] === '不' && o[i][1] === 4 && nx === 4) o[i][1] = 2;
  }
  if (three) for (let i = 0; i + 1 < o.length; i++) if (o[i][1] === 3 && o[i + 1][1] === 3) o[i][1] = 2;
  return o;
}
const num = s => { const m = s.match(/^([a-zü]+?)([0-5])$/); return m ? [m[1].replace('v', 'ü'), +m[2] % 5] : null; };   // tone 5 (neutral) → 0
/* reason a word's tones are not trusted, or null; kc = tones for the judge (一/不 applied, 3-3 kept as 33, as the app gives k) */
function toneCheck(h, pp, co) {
  if (pp.some(x => !x) || co.some(x => !x)) return { why: 'pinyin illisible' };
  if (pp[0][0] !== co[0][0] || pp[1][0] !== co[1][0]) return { why: 'lecture différente (caractère à plusieurs lectures)' };
  const a = sandhi(h, pp), b = sandhi(h, co);
  if ((a[1][1] === 0) !== (b[1][1] === 0)) return { why: 'ton neutre ambigu (neutre d’un seul côté)' };
  if (a[0][1] !== b[0][1] || a[1][1] !== b[1][1]) return { why: 'ton différent après sandhi' };
  if (b.some((x, i) => x[1] !== co[i][1])) return { why: 'le corpus note une prononciation hors règle de sandhi' };
  if (a[0][1] === 0) return { why: 'ton neutre en 1re syllabe' };
  const kc = sandhi(h, pp, false);
  return { k: kc.map(x => x[1]).join(''), py: P.convert(kc.map(([s, t]) => s.replace('ü', 'v') + (t || 5)).join(' '), { format: 'numToSymbol' }) };
}

/* self-check of the tone rules */
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`auto-test ${m} : ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
eq(sandhi('一项', [['yi', 1], ['xiang', 4]]), [['yi', 2], ['xiang', 4]], '一');
eq(sandhi('不是', [['bu', 4], ['shi', 4]]), [['bu', 2], ['shi', 4]], '不');
eq(sandhi('碗碗', [['wan', 3], ['wan', 3]]), [['wan', 2], ['wan', 3]], '3-3');
eq(toneCheck('展览', [['zhan', 3], ['lan', 3]], [['zhan', 2], ['lan', 3]]).k, '33', 'k 3-3');
eq(toneCheck('东西', [['dong', 1], ['xi', 0]], [['dong', 1], ['xi', 1]]).why, 'ton neutre ambigu (neutre d’un seul côté)', 'neutre');


/* ---------- main ---------- */
/* TEST words = recordings that are one 2-syllable word said alone (sentences hardly ever pause inside a phrase in this corpus);
   calibration words = the speaker's 2-syllable words cut out of his first NCAL sentences, judged nowhere, used only for t1 / t3 / lo / hi */
const NCAL = 150, NOTHER = 60;   // calibration: every 1-1 and x-3 word of NCAL sentences, plus NOTHER other words for lo / hi
const info = Object.fromEntries(fs.readFileSync(path.join(A3, 'spk-info.txt'), 'utf8').split('\n').filter(l => /^SSB/.test(l)).map(l => { const [s, age, g, acc] = l.trim().split(/\s+/); return [s, { age, g, acc }]; }));
const content = fs.readFileSync(path.join(A3, 'test', 'content.txt'), 'utf8').split('\n').filter(Boolean).map(l => { const [f, ...r] = l.trim().split(/\s+/); return { utt: f.replace('.wav', ''), spk: f.slice(0, 7), h: r.filter((_, i) => i % 2 === 0), py: r.filter((_, i) => i % 2 === 1) }; });
const SPK = [...new Set(content.filter(u => u.h.length === 2).map(u => u.spk))].filter(s => info[s] && (!process.env.SPK || process.env.SPK.split(',').includes(s))).sort();   // SPK=a,b : only these speakers
const seg = new Intl.Segmenter('zh', { granularity: 'word' });
fs.mkdirSync(ALN, { recursive: true });
async function aligned(u) {
  const af = path.join(ALN, u.utt + '.json'), wav = path.join(A3, 'test', 'wav', u.spk, u.utt + '.wav');
  if (fs.existsSync(af)) { const al = JSON.parse(fs.readFileSync(af, 'utf8')); if (al.err || al.gap !== undefined) return al; }
  if (!fs.existsSync(wav)) return { err: 'fichier absent' };
  const co = u.py.map(num), tk = co.flatMap(x => x ? ASR.toks(x[0], x[1] || 5) : ['?']); let al;
  if (u.h.length !== u.py.length || tk.some(t => !(t in ID)) || u.h.some(c => !/\p{Script=Han}/u.test(c))) al = { err: 'phrase non alignable (jeton hors du modèle)' };
  else {
    const x = await dec16(wav), z = new Float32Array(x.length + 9600); z.set(x, 4800);
    const enc = await ASR._encode(z), ids = tk.map(t => ID[t]), em = await align(enc, ids), gi = await greedy(enc), g = syls(gi);
    let k = 0; const st = co.map(c => { k += ASR.toks(c[0], c[1] || 5).length; return em[k - 1] * EF - PADS; });   // time of a syllable = emission of its last token
    /* gap = log P(what the model hears freely) − log P(the corpus syllables): asr.js check() calls the word unrecognised above 8 */
    al = { isl: islands(x), st, ok: matched(co.map(c => c[0]), g), heard: g.join(' '), gap: +((await ASR._seqLL(enc, gi)) - (await ASR._seqLL(enc, ids))).toFixed(2), len: x.length / 16000 };
  }
  fs.writeFileSync(af, JSON.stringify(al)); return al;
}
/* smallest lag δ (0–600 ms) that puts every syllable time inside the speech; null when none does (alignment doubtful) */
const lag = ({ isl, st }) => { for (let d = 0; d <= 0.6; d += 0.01) if (st.every(t => isl.some(([a, b]) => t - d >= a - 0.03 && t - d <= b + 0.03))) return d; return null; };
const bilan = {};
for (const spk of SPK) {
  const B = bilan[spk] = { sexe: info[spk].g, seuls: 0, why: {}, ex: {} }, no = (why, ex) => { B.why[why] = (B.why[why] || 0) + 1; if (ex) (B.ex[why] = B.ex[why] || []).push(ex); };
  const mine = content.filter(u => u.spk === spk), cand = [], cal = [];
  for (const u of mine.filter(u => u.h.length === 2)) {
    B.seuls++; const al = await aligned(u);
    if (al.err) { no(al.err); continue; }
    if (lag(al) === null) { no('alignement douteux (syllabes hors de la parole)'); continue; }
    if (al.gap > 8) { no('alignement douteux (le modèle entend un autre mot : écart > 8, comme asr.js)'); continue; }
    const t0 = al.isl[0][0], t1 = al.isl[al.isl.length - 1][1];
    /* no pause rule here: the word is the whole recording, there is nothing to separate it from (the corpus trims files tightly) */
    const h = u.h.join(''), pw = P.pinyin(h, { type: 'array', toneType: 'num', toneSandhi: false }), tc = toneCheck(h, pw.map(num), u.py.map(num));
    if (tc.why) { no(tc.why, `${h} ${u.utt} : corpus ${u.py.join(' ')}, pinyin-pro ${pw.join(' ')}`); continue; }
    cand.push({ h, k: tc.k, py: tc.py, utt: u.utt, dur: +(t1 - t0).toFixed(3), t0, t1 });
  }
  /* faster than the speaker's own 25th percentile of these words' durations: left out */
  const d25 = cand.map(c => c.dur).sort((a, b) => a - b)[Math.floor(0.25 * (cand.length - 1))];
  const keep = cand.filter(c => c.dur >= d25); B.why['plus rapide que son 25e centile de durée'] = cand.length - keep.length; B.gardes = keep.length; B.p25 = d25;
  if (keep.length) for (const u of mine.filter(u => u.h.length > 2).slice(0, NCAL)) {
    const al = await aligned(u); if (al.err) continue; const d = lag(al); if (d === null) continue;
    const pp = P.pinyin(u.h.join(''), { type: 'array', toneType: 'num', toneSandhi: false }).map(num), st = al.st.map(t => t - d), n = st.length;
    let i = 0;
    for (const s of seg.segment(u.h.join(''))) {
      const w = s.segment, m = [...w].length; i += m; const a = i - m;
      if (m !== 2 || !al.ok[a] || !al.ok[a + 1]) continue;
      const tc = toneCheck(w, pp.slice(a, a + 2), u.py.slice(a, a + 2).map(num)); if (tc.why) continue;
      /* a syllable is centred on its emission: the word runs from midway after the previous syllable to midway before the next */
      const t0 = a ? (st[a - 1] + st[a]) / 2 : al.isl[0][0], t1 = a + 2 < n ? (st[a + 1] + st[a + 2]) / 2 : al.isl[al.isl.length - 1][1];
      cal.push({ h: w, k: tc.k, py: tc.py, utt: u.utt, t0, t1 });
    }
  }
  const main = c => c.k === '11' || (c.k[1] === '3' && c.k[0] !== '3'), calK = [...cal.filter(main), ...cal.filter(c => !main(c)).slice(0, NOTHER)];
  B.cal = calK.length;
  for (const [sub, L, pad] of [['mots', keep, 0.1], ['cal', calK, 0]]) {   // calibration cuts: no margin, it would hold the neighbouring syllables
    const dir = path.join(A3, sub, spk); fs.rmSync(dir, { recursive: true, force: true }); if (!L.length) continue; fs.mkdirSync(dir, { recursive: true });
    const list = L.map(c => { const file = `${c.utt}_${c.h}.wav`; fs.writeFileSync(path.join(dir, file), wavCut(path.join(A3, 'test', 'wav', spk, c.utt + '.wav'), c.t0 - pad, c.t1 + pad)); const { t0, t1, ...r } = c; return { ...r, file }; });
    fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify(list, null, 1));
  }
  console.log(`${spk} (${B.sexe}) : ${B.seuls} mots dits seuls, ${B.gardes} gardés, ${B.cal} mots d'étalonnage`);
}
fs.writeFileSync(path.join(A3, 'bilan.json'), JSON.stringify(bilan, null, 1));
