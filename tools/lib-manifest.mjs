// lib-manifest.mjs <binary> <out.json> <lib>=<objdir>[@<compiler label>] ...
// Scores each library's objects against the binary (engine normalisation) and writes, per library,
// which functions were reproduced byte-for-byte from the pinned upstream source and with what build.
// Only third-party (upstream) symbol names go into the manifest.
import fs from 'node:fs';
import path from 'node:path';
import { initX86 } from '../engine/src/x86.js';
import { Target } from '../engine/src/target.js';
import { ObjectFile } from '../engine/src/object.js';
import { report } from '../engine/src/diff.js';
import { classify } from '../userscript/src/libs.js';

const [, , bin, out, ...specs] = process.argv;
await initX86(fs.readFileSync(new URL('../engine/vendor/iced_x86_bg.wasm', import.meta.url)));
const T = new Target(new Uint8Array(fs.readFileSync(bin)));
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
for (const spec of specs) {
  const [lib, rest] = spec.split('=');
  const [dir, b0 = ''] = rest.split('@'); const build = decodeURIComponent(b0);
  const best = new Map(); // fn -> ratio
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.o'))) {
    const o = new ObjectFile(new Uint8Array(fs.readFileSync(path.join(dir, f))));
    for (const mf of o.functions) {
      const tf = T.fnByName.get(mf.name); if (!tf) continue;
      const k = classify(tf.name, '');
      if (k === 'std' || k === 'runtime') continue; // header code, not the library's own
      const r = report(T.disasm(tf), o.disasm(mf, T), { maxLines: 0 });
      if (r.targetCount < 2) continue;
      const v = r.exact ? 1 : r.ratio;
      if ((best.get(tf.name) ?? -1) < v) best.set(tf.name, v);
    }
  }
  const exact = [...best].filter(([, v]) => v === 1).map(([n]) => n).sort();
  const old = prev[lib];
  // a library is one build: keep the single build that reproduces the most functions
  const keepOld = old && old.exact.length >= exact.length;
  const members = new Set([...(old?.members || []), ...best.keys()]);
  const tried = [...new Set([...(old?.tried || []), `${build}: ${exact.length}`])];
  prev[lib] = { build: keepOld ? old.build : build, tried, members: [...members].sort(), exact: keepOld ? old.exact : exact };
  const merged = prev[lib].exact;
  console.log(lib, build, `${exact.length}/${best.size} exact; kept ${merged.length} of ${members.size}`);
}
fs.writeFileSync(out, JSON.stringify(prev));
