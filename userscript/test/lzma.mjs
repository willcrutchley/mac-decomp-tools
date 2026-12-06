// VZip/LZMA decoder against streams made by Python's lzma (raw LZMA1, lc=3 lp=0 pb=2) wrapped in Steam's VZ container.
import fs from 'node:fs';
import { vzipDecode } from '../src/steam/lzma.js';
const fx = new URL('./fixtures/', import.meta.url).pathname;
let bad = 0;
for (const k of ['mid', 'zeros']) {
  const out = vzipDecode(new Uint8Array(fs.readFileSync(fx + k + '.vz')));
  const same = Buffer.compare(Buffer.from(out), fs.readFileSync(fx + k + '.raw')) === 0;
  console.log(same ? 'ok  ' : 'FAIL', 'lzma ' + k, out.length); if (!same) bad++;
}
process.exit(bad ? 1 : 0);
