import { makeZip, crc32 } from '../src/zip.js';
import fs from 'node:fs'; import { execSync } from 'node:child_process';
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
ok(crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'crc32 check value');
const z = makeZip([{ name: 'a/b.json', bytes: new TextEncoder().encode('{"x":1}') }, { name: 'empty', bytes: new Uint8Array(0) }, { name: 'big.bin', bytes: new Uint8Array(70000).map((_, i) => i * 7) }]);
fs.writeFileSync('/tmp/t.zip', z);
let out = ''; try { out = execSync('unzip -t /tmp/t.zip 2>&1').toString(); } catch (e) { out = String(e.stdout || e); }
ok(/No errors detected/.test(out) && /a\/b\.json/.test(out), 'unzip accepts the archive');
