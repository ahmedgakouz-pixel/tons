// Shared tools for the validation harness: runs the REAL code of engine.js / asr.js / app.js in a vm context.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = path.join(ROOT, 'tests', '.cache');
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
export const json = f => JSON.parse(rd(f));

/* source of a file, either the working copy or a git revision (the « avant » measurement uses the code as it was) */
export function src(file, rev) { return rev ? execFileSync('git', ['show', `${rev}:${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }) : rd(file); }

/* text of a top-level `function name(` … up to its matching brace (or `const name=` … end of statement on that line) */
export function extractFn(code, name) {
  let i = code.search(new RegExp(`(^|\\n)(async )?function ${name}\\(`));
  if (i < 0) { const m = code.match(new RegExp(`(^|\\n)const ${name}=[^\\n]*`)); return m ? m[0].replace(/^\n/, '') : null; }
  if (code[i] === '\n') i++;
  let d = 0, j = code.indexOf('{', code.indexOf(')', i)), q = null;
  for (; j < code.length; j++) {
    const c = code[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return code.slice(i, j + 1);
  }
  return null;
}

/* the engine in a fresh context; rev = git revision for the « avant » run (null = working copy) */
export function loadEngine(rev = null) {
  const ctx = vm.createContext({ console, Math, JSON, Float32Array, Int16Array, Uint8Array, Map, Set, Array, Object, String, Number, isNaN, Date });
  vm.runInContext(src('engine.js', rev), ctx, { filename: 'engine.js' });
  vm.runInContext(src('asr.js', rev), ctx, { filename: 'asr.js' });
  const app = src('app.js', rev);
  const names = ['mkDown', 'hzS', 'rangeOf', 'scale', 'loudest', 'judgeSyl', 'judgeWord', 'calCompute', 'hz'];
  const code = 'const SR=8000;let CURCAL=null;const curCal=()=>CURCAL;const today=()=>"test";\n' + names.map(n => {
    const s = extractFn(app, n); if (!s) throw new Error('app.js: ' + n + ' introuvable'); return s;
  }).join('\n') + '\n;globalThis.setCal=c=>{CURCAL=c};globalThis.API={judgeSyl,judgeWord,calCompute,mkDown,rangeOf,scale};';
  vm.runInContext(code, ctx, { filename: 'app-extrait.js' });
  ctx.$ = n => vm.runInContext(n, ctx);
  // memo of vxTrack (callers mutate T.F / T.cl / T.gap, so each caller gets its own copy)
  const orig = ctx.vxTrack, memo = new WeakMap();
  ctx.vxTrack = (x, sr, R, gate = 10) => {
    let m = memo.get(x); if (!m) memo.set(x, m = new Map());
    const k = `${sr}|${R ? R.lo.toFixed(3) + ',' + R.hi.toFixed(3) : '-'}|${gate}`;
    let T = m.get(k); if (!T) m.set(k, T = orig(x, sr, R, gate));
    return { E: T.E, F: T.F.slice(), Z: T.Z, thr: T.thr, hop: T.hop };
  };
  return ctx;
}

/* ---------- audio ---------- */
const FF = process.env.FFMPEG || 'ffmpeg';
function ffDecode(buf) {
  return new Promise((res, rej) => {
    const p = spawn(FF, ['-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '8000', '-f', 'f32le', 'pipe:1']);
    const out = []; p.stdout.on('data', d => out.push(d)); p.on('error', rej);
    p.on('close', c => { if (c) return rej(new Error('ffmpeg ' + c)); const b = Buffer.concat(out); res(new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice()); });
    p.stdin.on('error', () => {}); p.stdin.end(buf);
  });
}
/* deterministic gaussian noise, so every run gives the same numbers */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export function prep(y, seed) {
  let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v));
  const g = pk ? 0.5 / pk : 1, pad = 3200, x = new Float32Array(y.length + 2 * pad), r = rng(seed);
  for (let i = 0; i < x.length; i++) { const u = r() || 1e-9, v = r(); x[i] = 0.001 * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  for (let i = 0; i < y.length; i++) x[pad + i] += y[i] * g;
  return x;
}
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/* clips: [{id, buf()}] → Map id → Float32Array (8 kHz, peak 0.5, 0.4 s of noise each side), cached on disk */
export async function decodeAll(voice, clips, par = 8) {
  const dir = path.join(CACHE, voice); fs.mkdirSync(dir, { recursive: true });
  const out = new Map(); let k = 0;
  const work = async () => {
    while (k < clips.length) {
      const c = clips[k++], f = path.join(dir, encodeURIComponent(c.id) + '.f32');
      if (fs.existsSync(f)) { const b = fs.readFileSync(f); out.set(c.id, new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice()); continue; }
      const x = prep(await ffDecode(c.buf()), hash(voice + c.id)); fs.writeFileSync(f, Buffer.from(x.buffer)); out.set(c.id, x);
    }
  };
  await Promise.all(Array.from({ length: par }, work));
  return out;
}

/* ---------- native data ---------- */
const TONES = { 1: '̄', 2: '́', 3: '̌', 4: '̀' };
export function syllableVoices() {
  const V = [], S = json('audio/syl.json');
  for (const [sp, f] of [['v1', 'syl1.mp3'], ['v2', 'syl2.mp3']]) {
    const mp3 = fs.readFileSync(path.join(ROOT, 'audio', f));
    V.push({ name: 'tw-' + sp.toUpperCase(), kind: 'syl', clips: Object.entries(S.off[sp]).map(([key, [o, l]]) => ({ id: key, s: key.slice(0, -1), t: +key.slice(-1), buf: () => mp3.subarray(o, o + l) })) });
  }
  const tpf = path.join(ROOT, 'voix-natives.mestons');
  if (fs.existsSync(tpf)) {
    const b = fs.readFileSync(tpf), hl = b.readUInt32LE(4), H = JSON.parse(b.subarray(8, 8 + hl).toString('utf8')), base = 8 + hl;
    for (const sp of H.idx.spk) {
      const [fo] = H.files[sp];
      V.push({ name: 'TP-' + sp, kind: 'syl', clips: Object.entries(H.idx.off[sp]).map(([key, [o, l]]) => ({ id: key, s: key.slice(0, -1), t: +key.slice(-1), buf: () => b.subarray(base + fo + o, base + fo + o + l) })) });
    }
  } else console.warn('voix-natives.mestons absent : seules les 2 voix data.gov.tw sont testées en syllabes.');
  return V;
}
/* the two word voices; each word gets its realized tones and a reason if it is left out */
const checker = (ctx, yibu = false) => (h, py, k) => {   // yibu: 一/不 allowed (their k already holds the sandhi)
  let sy; try { sy = ctx.$('ASR').parse(py); } catch (e) { sy = null; }
  if (!yibu && /[一不]/.test(h)) return '一/不 : ton changeant';
  if (!/^[1-4][0-4]$/.test(k)) return 'combinaison ' + k;
  if (!sy || sy.length !== 2) return 'pinyin non découpé en 2 syllabes';
  const pk = sy.map(a => a[1]).join('').replace(/5/g, '0');
  if (pk !== k) return `tons du pinyin (${pk}) ≠ k (${k})`;
  return null;
};
/* Lingua Libre speakers downloaded by lingualibre.mjs into .cache/ll/ : TEST voices only, never used to learn tables */
export function llVoices(ctx) {
  const base = path.join(CACHE, 'll'), check = checker(ctx);
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base).filter(s => fs.existsSync(path.join(base, s, 'list.json'))).map(s => ({
    name: 'LL-' + s, kind: 'word', clips: JSON.parse(fs.readFileSync(path.join(base, s, 'list.json'), 'utf8'))
      .map(w => ({ id: 'll:' + w.h, h: w.h, py: w.py, k: w.k, out: check(w.h, w.py, w.k), buf: () => fs.readFileSync(path.join(base, s, w.file)) }))
  }));
}
/* AISHELL-3 speakers cut by aishell3.mjs into .cache/aishell3/ : TEST voices only, never used to learn tables.
   clips = his 2-syllable words said alone (judged); cal = words cut from his sentences (calibration only, with clips, as calWord does) */
export function a3Voices(ctx) {
  const base = path.join(CACHE, 'aishell3'), check = checker(ctx, true), bf = path.join(base, 'bilan.json');
  if (!fs.existsSync(bf)) return [];
  const B = JSON.parse(fs.readFileSync(bf, 'utf8')), rd = (sub, s) => { const f = path.join(base, sub, s, 'list.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; };
  const mk = (sub, s) => w => ({ id: sub + ':' + w.utt + ':' + w.h, h: w.h, py: w.py, k: w.k, utt: w.utt, out: check(w.h, w.py, w.k), file: path.join(base, sub, s, w.file), buf: () => fs.readFileSync(path.join(base, sub, s, w.file)) });
  return Object.keys(B).filter(s => B[s].gardes).map(s => ({ name: 'A3-' + s, kind: 'word', sexe: B[s].sexe, clips: rd('mots', s).map(mk('mots', s)), cal: rd('cal', s).map(mk('cal', s)) }));
}
export function wordVoices(ctx) {
  const check = checker(ctx);
  const F = [], M = [];
  const mf = fs.readFileSync(path.join(ROOT, 'audio/mots.mp3')), mo = json('audio/mots.json').off;
  for (const w of json('audio/mots_list.json')) if (mo[w.h]) F.push({ id: 'm:' + w.h, h: w.h, py: w.py, k: w.k, out: check(w.h, w.py, w.k), buf: () => mf.subarray(mo[w.h][0], mo[w.h][0] + mo[w.h][1]) });
  const inf = fs.readFileSync(path.join(ROOT, 'audio/inconnus.mp3')), inm = fs.readFileSync(path.join(ROOT, 'audio/inconnus_m.mp3'));
  const I = json('audio/inconnus.json').w, Im = json('audio/inconnus_m.json').off;
  I.forEach(([h, py, k, , o, l], i) => {
    const out = check(h, py, k);
    F.push({ id: 'i:' + h, h, py, k, out, buf: () => inf.subarray(o, o + l) });
    M.push({ id: 'i:' + h, h, py, k, out, buf: () => inm.subarray(Im[i][0], Im[i][0] + Im[i][1]) });
  });
  return [{ name: 'mots-F', kind: 'word', clips: F }, { name: 'mots-M', kind: 'word', clips: M }];
}
export { TONES };

/* ---------- calibration of a native voice ---------- */
const cat = (xs, gap = 8000) => { let n = 0; for (const x of xs) n += x.length + gap; const o = new Float32Array(n); let p = 0; for (const x of xs) { o.set(x, p); p += x.length + gap; } return o; };
/* syllable voice: the REAL calCompute; 妈麻马骂 = its ma1..ma4, the glides = 10 of its 2nd and 10 of its 4th tones, 1 s apart */
export function calSyl(ctx, voice, X) {
  const g = id => X.get(id);
  const pick = t => voice.clips.filter(c => c.t === t && c.s !== 'ma').slice(0, 10).map(c => g(c.id));
  const gl = cat(pick(2).flatMap((x, i) => [x, pick(4)[i]]).filter(Boolean));
  const r = ctx.API.calCompute({ gl, 1: g('ma1'), 2: g('ma2'), 3: g('ma3'), 4: g('ma4') });
  return r;
}
/* word voice: no isolated 妈/马 and no glides. t1 = median, over its 1-1 words, of the word's median pitch;
   t3 = median, over its x-3 words (x≠3), of the 10th percentile of the 2nd half; lo/hi = medians of the words' P5/P95;
   slo/shi = P10/P90 of all its voiced frames (as calCompute does with the 4 syllables). Same tracker call as calCompute. */
export function calWord(ctx, voice, X) {
  const [vxTrack, vxSegs, vxClean, vVoiced, vMed, vPc] = ['vxTrack', 'vxSegs', 'vxClean', 'vVoiced', 'vMed', 'vPc'].map(ctx.$);
  const per = [];
  for (const c of voice.clips) {
    if (c.out) continue; const T = vxTrack(X.get(c.id), 8000), S = vxClean(T, vxSegs(T, 0.3)); if (!S.length) continue;
    const z = [S[0][0], S[S.length - 1][1]], v = vVoiced(T, z[0], z[1]).map(o => o.s); if (v.length < 10) continue;
    per.push({ k: c.k, v, h2: v.slice(v.length >> 1) });
  }
  const w11 = per.filter(p => p.k === '11').map(p => vMed(p.v)), w3 = per.filter(p => p.k[1] === '3' && p.k[0] !== '3').map(p => vPc(p.h2, 0.1));
  const all = per.flatMap(p => p.v);
  return { date: 'test', lo: vMed(per.map(p => vPc(p.v, 0.05))), hi: vMed(per.map(p => vPc(p.v, 0.95))), slo: vPc(all, 0.1), shi: vPc(all, 0.9), t1: vMed(w11), t3: vMed(w3), n11: w11.length, n3: w3.length };
}
/* pitch (semitones) of each syllable of a word, cut as the judge cuts it: medians of syllables 1 and 2, P10 of the 2nd half of syllable 2 */
export function sylPitch(ctx, x) {
  const [vxTrack, vxPick, vxCut, vVoiced, vMed, vPc] = ['vxTrack', 'vxPick', 'vxCut', 'vVoiced', 'vMed', 'vPc'].map(ctx.$);
  const T = vxTrack(x, 8000), z = vxPick(T); if (!z) return null;
  const c = vxCut(T, z), a = vVoiced(T, z[0], c - 1).map(o => o.s), b = vVoiced(T, c + 1, z[1]).map(o => o.s);
  if (a.length < 3 || b.length < 3) return null;
  return { a: vMed(a), b: vMed(b), b10: vPc(b.slice(b.length >> 1), 0.1) };
}
/* (a) word voice, t1/t3 from more words: t1 = median of ALL tone-1 syllables (either position), t3 = median P10 of every word-final 3rd tone */
export function calWordWide(ctx, voice, X) {
  const c = calWord(ctx, voice, X), t1 = [], t3 = [];
  for (const w of voice.clips) {
    if (w.out) continue; const p = sylPitch(ctx, X.get(w.id)); if (!p) continue;
    if (w.k[0] === '1') t1.push(p.a); if (w.k[1] === '1') t1.push(p.b); if (w.k[1] === '3') t3.push(p.b10);
  }
  const vMed = ctx.$('vMed');
  return { ...c, t1: vMed(t1), t3: vMed(t3), n11: t1.length, n3: t3.length };
}
export const shiftCal =(c, d) => ({ ...c, lo: c.lo + d, hi: c.hi + d, slo: c.slo + d, shi: c.shi + d, t1: c.t1 + d, t3: c.t3 + d });
export const hzOf = s => Math.round(100 * Math.pow(2, s / 12));

/* ---------- verdict classes ---------- */
export function cls(j) {
  if (!j) return 'nm';
  if (j.ok === true) return 'ok';
  if (j.ok === false) return 'ko';
  if (j.edge || /à la limite|mesure douteuse/.test(j.msg || '')) return 'lim';
  return 'nm';
}
