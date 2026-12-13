// pt.html carries copies of the engine.js functions. This checks they are identical; --fix copies them over.
// Usage (from tests/): node copies.mjs [--fix]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';

/* the engine's top-level definitions that pt.html must carry, identical (shape, lab, TD, TDX are pt.html's own on purpose) */
const OWN_IN_PT = new Set(['shape', 'lab', 'TD', 'TDX', 'vHz']);

/* top-level statements of a script: name → {start, end, text, comment} (end excluded) */
export function defs(code) {
  const out = new Map(), re = /^(?:async )?function ([A-Za-z_$][\w$]*)\(|^(?:const|var|let) ([A-Za-z_$][\w$]*)=/gm;
  let m;
  while ((m = re.exec(code))) {
    const name = m[1] || m[2], start = m.index; let d = 0, q = null, j = start, end = -1, seenBrace = false;
    for (; j < code.length; j++) {
      const c = code[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '/' && code[j + 1] === '*') { j = code.indexOf('*/', j) + 1; continue; }
      if (c === '{' || c === '(' || c === '[') { d++; if (c === '{') seenBrace = true; }
      else if (c === '}' || c === ')' || c === ']') { d--; if (d === 0 && c === '}' && m[1]) { end = j + 1; break; } }
      else if (d === 0 && (c === ';' || (c === '\n' && !m[1] && /[)\]}'"`\w]$/.test(code.slice(start, j).trimEnd())))) { end = c === ';' ? j + 1 : j; break; }
    }
    if (end < 0) end = j;
    // a const list on one line (const a=…,b=…;) is one statement: keep its first name only
    if (!out.has(name)) {
      const before = code.slice(0, start), cm = before.match(/\/\*(?:(?!\*\/)[\s\S])*\*\/\n$/);
      out.set(name, { start, end, text: code.slice(start, end), comment: cm ? cm[0] : '' });
    }
    re.lastIndex = Math.max(re.lastIndex, end);
  }
  return out;
}

const eng = fs.readFileSync(path.join(ROOT, 'engine.js'), 'utf8');
const ptf = path.join(ROOT, 'pt.html');
let pt = fs.readFileSync(ptf, 'utf8');
const E = defs(eng), names = [...E.keys()].filter(n => !OWN_IN_PT.has(n));
const P = () => defs(pt);
const diff = [], miss = [];
for (const n of names) { const p = P().get(n); if (!p) miss.push(n); else if (p.text !== E.get(n).text) diff.push(n); }

if (process.argv.includes('--fix')) {
  for (const n of diff) { const p = P().get(n); pt = pt.slice(0, p.start) + E.get(n).text + pt.slice(p.end); }
  // a missing one goes just before the next engine definition that pt.html has (engine order), with its comment
  for (const n of miss) {
    const next = names.slice(names.indexOf(n) + 1).find(x => P().get(x));
    if (!next) { // the last ones: just after the previous engine definition that pt.html has
      const prev = names.slice(0, names.indexOf(n)).reverse().find(x => P().get(x)), at = P().get(prev);
      pt = pt.slice(0, at.end) + '\n' + E.get(n).comment + E.get(n).text + pt.slice(at.end); continue;
    }
    const at = P().get(next), pc = at.comment && pt.slice(at.start - at.comment.length, at.start) === at.comment ? at.start - at.comment.length : at.start;
    pt = pt.slice(0, pc) + E.get(n).comment + E.get(n).text + '\n' + pt.slice(pc);
  }
  fs.writeFileSync(ptf, pt);
  console.log(`pt.html : ${diff.length} copie(s) mise(s) à jour, ${miss.length} ajoutée(s).`);
  const again = names.filter(n => !P().get(n) || P().get(n).text !== E.get(n).text);
  if (again.length) { console.error('Toujours différentes : ' + again.join(', ')); process.exit(1); }
} else {
  if (diff.length || miss.length) {
    if (diff.length) console.error('Différentes dans pt.html : ' + diff.join(', '));
    if (process.argv.includes('--voir')) for (const n of diff) { const a = E.get(n).text, b = P().get(n).text; let i = 0; while (i < a.length && a[i] === b[i]) i++; console.error(`  ${n} @${i} engine: ${JSON.stringify(a.slice(Math.max(0, i - 30), i + 50))}\n  ${' '.repeat(n.length)}     pt.html: ${JSON.stringify(b.slice(Math.max(0, i - 30), i + 50))}`); }
    if (miss.length) console.error('Absentes de pt.html : ' + miss.join(', '));
    process.exit(1);
  }
  console.log(`Copies identiques (${names.length} définitions de engine.js vérifiées dans pt.html).`);
}
