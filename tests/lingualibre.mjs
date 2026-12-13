// Downloads Lingua Libre Mandarin (cmn) words of 2 syllables from Wikimedia Commons into tests/.cache/ll/<speaker>/ (local only).
// Usage (from tests/): node lingualibre.mjs   — the speakers are in SPK; their words are TEST voices only in valider.mjs.
// Tones from pinyin-pro; a word is left out if one of its characters has several readings, or holds 一/不.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, CACHE } from './lib.mjs';

export const SPK = ['Fake estate', 'CanonNi', 'Jouketou', 'Luilui6666'];
const P = createRequire(import.meta.url)(path.join(ROOT, 'pinyin-pro.js'));
const UA = { headers: { 'User-Agent': 'tons-harness/0.1 (https://github.com/ahmedgakouz-pixel/tons)' } };
// one request a second, and on 429 / 5xx wait as long as the server asks (upload.wikimedia.org throttles bulk downloads)
const get = async (url, as) => { for (let i = 0; ; i++) { await new Promise(s => setTimeout(s, 1000)); const r = await fetch(url, UA); if (r.ok) return as === 'buf' ? Buffer.from(await r.arrayBuffer()) : r.json(); if (i > 8) throw new Error(r.status + ' ' + url); await new Promise(s => setTimeout(s, 1000 * Math.max(+r.headers.get('retry-after') || 0, 10 * (i + 1)))); } };

const files = []; let cont = {};
do {
  const j = await get('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', action: 'query', generator: 'categorymembers', gcmtitle: 'Category:Lingua Libre pronunciation-cmn', gcmtype: 'file', gcmlimit: '500', prop: 'imageinfo', iiprop: 'url|extmetadata', iiextmetadatafilter: 'LicenseShortName', ...cont }));
  for (const p of Object.values(j.query?.pages || {})) files.push({ t: p.title, url: p.imageinfo?.[0]?.url, lic: p.imageinfo?.[0]?.extmetadata?.LicenseShortName?.value });
  cont = j.continue || null;
} while (cont);

const poly = c => new Set(P.polyphonic(c, { type: 'array', toneType: 'num' })[0]).size > 1;
for (const spk of SPK) {
  const dir = path.join(CACHE, 'll', spk); fs.mkdirSync(dir, { recursive: true });
  const list = [];
  for (const f of files) {
    const m = f.t.match(/^File:LL-Q\d+ \(cmn\)-(.+?)-(\p{Script=Han}{2})\.(wav|ogg|flac|mp3)$/u);
    if (!m || m[1] !== spk || /[一不]/.test(m[2]) || [...m[2]].some(poly)) continue;
    const py = P.pinyin(m[2], { type: 'array', toneType: 'num' }), k = py.map(p => p.slice(-1)).join('').replace(/5/g, '0');
    if (!/^[1-4][0-4]$/.test(k)) continue;
    list.push({ h: m[2], py: P.pinyin(m[2]), k, file: m[2] + '.' + m[3], src: f.t, lic: f.lic });
  }
  let n = 0;
  for (const w of list) { const f = path.join(dir, w.file); if (!fs.existsSync(f)) { fs.writeFileSync(f, await get(files.find(x => x.t === w.src).url, 'buf')); n++; } }
  fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify(list, null, 1));
  console.log(`${spk} : ${list.length} mots (${n} téléchargés)`);
}
