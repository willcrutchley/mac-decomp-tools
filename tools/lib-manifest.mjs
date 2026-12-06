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
  const [dir, build = ''] = rest.split('@');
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
  // keep the better of the old and the new build for each function
  const merged = new Set([...(old?.exact || []), ...exact]);
  const members = new Set([...(old?.members || []), ...best.keys()]);
  prev[lib] = { build: old && old.exact.length > exact.length ? old.build : build, builds: [...new Set([...(old?.builds || []), build])], members: [...members].sort(), exact: [...merged].sort() };
  console.log(lib, build, `${exact.length}/${best.size} exact; merged ${merged.size} of ${members.size}`);
}
fs.writeFileSync(out, JSON.stringify(prev));
