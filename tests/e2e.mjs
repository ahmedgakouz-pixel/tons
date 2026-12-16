// Non-regression in Chromium (Playwright): the app opens without JS error, and calibration, Tons seuls, Mots and pt.html#prod
// all give a verdict on a fake recording (synthetic voice: no real recording involved); « Copier le point rapide » gives its text. Usage (from tests/): node e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { chromium } from 'playwright';
import { ROOT } from './lib.mjs';

/* ---------- synthetic voice ---------- */
const SR = 16000;
/* a voiced sound whose pitch follows f(t) (Hz), 8 harmonics, soft attack and release */
function voice(dur, f) {
  const n = Math.round(dur * SR), x = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / n; ph += 2 * Math.PI * f(t) / SR; let v = 0; for (let k = 1; k <= 8; k++) v += Math.sin(k * ph) / k; x[i] = 0.25 * v * Math.min(1, i / 400, (n - i) / 400); }
  return x;
}
const sil = d => new Float32Array(Math.round(d * SR));
const cat = (...a) => { const o = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
function wav(x) {
  const b = Buffer.alloc(44 + 2 * x.length);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * x.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(2 * SR, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * x.length, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + 2 * i);
  return b;
}
const glide = (a, b, d) => voice(d, t => a * Math.pow(b / a, t));
// the fake microphone loops this: one glide 120 → 230 Hz, then silence (its median and its bottom are 4+ semitones apart)
const MIC = cat(sil(0.5), glide(120, 230, 0.7), sil(1.3));
// for pt.html: 3 long glides, then 妈 麻 马 骂 (vxCalib), and a word 1-2 with a consonant gap
const CALF = cat(sil(0.5), glide(110, 260, 1.4), sil(0.8), glide(110, 260, 1.4), sil(0.8), glide(110, 260, 1.4), sil(0.8),
  voice(0.5, () => 220), sil(0.8), glide(150, 220, 0.5), sil(0.8), voice(0.5, t => 140 - 25 * Math.sin(Math.PI * t)), sil(0.8), glide(230, 120, 0.5), sil(0.5));
const WORD = cat(sil(0.4), voice(0.35, () => 220), sil(0.07), glide(150, 225, 0.4), sil(0.4));

/* ---------- static server ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.onnx': 'application/octet-stream' };
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || /voix-natives|signalements-|[\\/]tests[\\/]/.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${server.address().port}/`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mestons-e2e-')), micf = path.join(tmp, 'micro.wav');
fs.writeFileSync(micf, wav(MIC));
const ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${micf}`, '--autoplay-policy=no-user-gesture-required'];
/* Playwright's own Chromium first; on Windows with Smart App Control (unsigned binary blocked), the installed Chrome or Edge,
   which are the same Chromium engine, signed */
let browser = null;
for (const channel of [undefined, 'chrome', 'msedge']) {
  try { browser = await chromium.launch({ channel, args: ARGS }); console.log('Navigateur : ' + (channel || 'Chromium de Playwright') + ' ' + browser.version()); break; }
  catch (e) { if (channel === 'msedge') throw e; }
}
const ctx = await browser.newContext({ permissions: ['microphone', 'clipboard-read', 'clipboard-write'], serviceWorkers: 'block' });
let fails = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const watch = p => { const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|404/.test(m.text())) errs.push(m.text()); }); return errs; };

try {
  /* the app opens without error */
  const p = await ctx.newPage(), errs = watch(p);
  await p.goto(BASE); await p.waitForTimeout(1500);
  ok(errs.length === 0, 'index.html s\'ouvre sans erreur JS' + (errs.length ? ' : ' + errs.join(' | ') : ''));

  /* calibration through the (fake) microphone */
  await p.click('[data-go="cal"]'); await p.click('#calgo');
  await p.waitForSelector('#calstop:not([hidden])', { timeout: 10000 }); await p.waitForTimeout(4000); await p.click('#calstop');
  await p.waitForFunction(() => /Étalonnage enregistré|recommence|trop proches|pas pu/.test(document.getElementById('calstat').textContent), null, { timeout: 90000 });
  const cs = await p.textContent('#calstat');
  ok(/Étalonnage enregistré/.test(cs), 'Étalonnage : ' + cs);

  /* Tons seuls */
  await p.click('#back'); await p.click('[data-go="seuls"]');
  await p.waitForSelector('[data-rec="2"]', { timeout: 20000 }); await p.click('[data-rec="2"]');
  await p.waitForFunction(() => { const r = document.getElementById('tr2'); return r && /✓|✗|limite|douteuse|\?/.test(r.querySelector('.res').textContent + '') && !r.querySelector('button').disabled; }, null, { timeout: 30000 });
  ok(true, 'Tons seuls : ' + (await p.textContent('#tr2 .res')).replace(/\s+/g, ' ').slice(0, 140));

  /* Mots */
  await p.click('#back'); await p.click('[data-go="mots"]'); await p.selectOption('#delay', '0');
  await p.waitForFunction(() => document.getElementById('mh').textContent.trim().length > 0, null, { timeout: 20000 });
  await p.click('#mgo');
  await p.waitForFunction(() => /juste|revoir|limite|\?/.test(document.getElementById('mres').textContent) || /entendu|faible|saturé/.test(document.getElementById('mstat').textContent), null, { timeout: 40000 });
  const mr = (await p.textContent('#mres')).replace(/\s+/g, ' ').slice(0, 160) || await p.textContent('#mstat');
  ok(/1re syllabe/.test(mr), 'Mots : ' + mr);
  ok(errs.length === 0, 'aucune erreur JS pendant étalonnage, Tons seuls et Mots' + (errs.length ? ' : ' + errs.join(' | ') : ''));

  /* pt.html#prod: calibration file through its own input, then a word through vxCheckOne (the copied engine) */
  const q = await ctx.newPage(), e2 = watch(q);
  await q.goto(BASE + 'pt.html#prod'); await q.waitForTimeout(1500);
  ok(e2.length === 0, 'pt.html#prod s\'ouvre sans erreur JS' + (e2.length ? ' : ' + e2.join(' | ') : ''));
  await q.evaluate(() => { const d = document.getElementById('vbox'); if (d) d.open = true; });
  await q.setInputFiles('#vcalf', { name: 'etalonnage.wav', mimeType: 'audio/wav', buffer: wav(CALF) });
  await q.waitForFunction(() => /trouvées|glissade|assez de voix|illisible/.test(document.getElementById('vcalmsg').textContent), null, { timeout: 30000 });
  const vc = await q.textContent('#vcalmsg');
  ok(/trouvées/.test(vc), 'pt.html étalonnage : ' + vc);
  /* the series shows a word with « Vérifier à la voix : chaque mot »: answer it with the fake word */
  await q.waitForSelector('#v1box:not([hidden])', { timeout: 15000 });
  const target = (await q.textContent('#rw')) + ' ' + (await q.textContent('#rpy'));
  await q.setInputFiles('#v1f', { name: 'mot.wav', mimeType: 'audio/wav', buffer: wav(WORD) });
  await q.waitForFunction(() => /1re :|Fais d'abord|pas entendu|illisible/.test(document.getElementById('v1res').textContent), null, { timeout: 30000 });
  const r = target + ' → ' + (await q.textContent('#v1res')).replace(/\s+/g, ' ').slice(0, 200);
  ok(/1re :/.test(r), 'pt.html#prod, verdict de paire : ' + r);
  ok(e2.length === 0, 'aucune erreur JS dans pt.html' + (e2.length ? ' : ' + e2.join(' | ') : ''));

  /* « Copier le point rapide »: no data at all, then an Ear series answered for real, from the Accueil and from the Suivi */
  const c2 = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const a = await c2.newPage(), e3 = watch(a), clip = () => a.evaluate(() => navigator.clipboard.readText()).then(t => t.replace(/\r\n/g, '\n'));
  const point = async (f, msg) => { await f.locator('#ppgo').click(); await f.locator(msg, { hasText: 'Point copié' }).waitFor({ timeout: 5000 }); return clip(); };
  await a.goto(BASE); const t0 = await point(a, '#ppmsg');
  ok(/rien aujourd'hui/.test(t0) && /Oreille : rien cette semaine/.test(t0) && !/NaN|undefined/.test(t0), 'point rapide sans aucune donnée : « rien cette semaine »');
  const ver = await a.textContent('#appv'), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/mestons-v(\d+)/)[1];
  ok(ver === sw && t0.includes(`(version ${sw})`), `même version dans index.html (${ver}), sw.js (${sw}) et le point rapide`);
  await a.click('#bnav [data-go="pt:ecoute"]'); const fr = a.frameLocator('#ptf'), W = () => a.frames().find(x => x.url().includes('pt.html'));
  await fr.locator('#play').waitFor(); await a.waitForTimeout(1000);
  await fr.locator('#play').click(); let right = 0;
  for (let i = 0; i < 6; i++) { // answers through the buttons, always the first choice: the page says whether it was right
    await fr.locator('#agrid .cell[data-k]:enabled').first().waitFor(); await a.waitForTimeout(2500);
    await fr.locator('#agrid .cell[data-k]').first().click(); if (/Juste/.test(await fr.locator('#fb').textContent())) right++;
    if (i < 5) { await fr.locator('#agrid .cell[data-k]:enabled').first().waitFor({ timeout: 1500 }).catch(() => fr.locator('#next').click()); }
  }
  const score = `${right}/6 (${Math.round(100 * right / 6)} %)`;
  await a.click('#bnav [data-go="home"]'); const t1 = await point(a, '#ppmsg');
  ok(t1.includes('Oreille : ' + score) && /- \d\d\/\d\d \d+ h \d\d, Niveau .*, voix natives : .*, pas terminée/.test(t1) && (right === 6 || / entendu \d : \d fois/.test(t1)), 'point rapide de l\'Accueil après une série : ' + (t1.match(/^- .*$/m) || [t1])[0]);
  await a.click('#bnav [data-go="pt:suivi"]'); await fr.locator('#ppgo').waitFor();
  const t2 = await point(fr, '#cimsg'), body = t => t.split('\n').slice(1).join('\n');
  ok(body(t2) === body(t1) && t2.includes(`(version ${sw})`), 'point rapide du Suivi : même texte que sur l\'Accueil');
  await fr.locator('#copy').click(); await fr.locator('#cimsg', { hasText: 'Résumé copié' }).waitFor(); const sum = await clip();
  const line = sum.match(/Oreille 7 j : (.*)/)[1], tones = [...line.matchAll(/ton (\d)(\d+)% \((\d+)\)/g)], th = t2.split('7 derniers jours')[1];
  ok(tones.reduce((x, m) => x + +m[3], 0) === 6 && tones.every(m => new RegExp(`ton ${m[1]} \\d+/${m[3]} \\(${m[2]} %\\)`).test(th)) && /série Oreille 1\/7 jours/.test(sum) && /Oreille faite 1 jour sur 7/.test(t2), 'mêmes chiffres que « Copier le résumé pour Claude » : ' + line);
  /* clipboard refused: the text is shown, selected */
  for (const [f, w, msg, go] of [[a, a.mainFrame(), '#ppmsg', 'home'], [fr, null, '#cimsg', 'pt:suivi']]) {
    await a.click(`#bnav [data-go="${go}"]`); await f.locator('#ppgo').waitFor(); const g = w || W();
    await g.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('refus')); }); await f.locator('#ppgo').click(); await f.locator('#ppbox').waitFor({ state: 'visible' });
    const s = await g.evaluate(m => { const b = document.getElementById('ppbox'); return { sel: b.value.slice(b.selectionStart, b.selectionEnd), m: document.querySelector(m).textContent }; }, msg);
    ok(body(s.sel) === body(t1) && /refusée/.test(s.m), `presse-papiers refusé (${go}) : texte affiché et sélectionné, avec un message`);
  }
  ok(e3.length === 0, 'aucune erreur JS pendant le point rapide' + (e3.length ? ' : ' + e3.join(' | ') : ''));
} catch (e) { ok(false, 'exception : ' + e.message); }
finally { await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(fails ? `${fails} échec(s)` : 'Tous les tests de bout en bout passent.');
process.exit(fails ? 1 : 0);
