// Node test: the knowledge store and its tools against the real binaries.
// node test/kb.mjs <dylib> <launcher> <clang.wasm> <cxxfilt.wasm> <sysroot-dir>
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';
import { KB, memoryBackend } from '../src/kb/store.js';
import { exportFiles } from '../src/kb/export.js';
const [, , dylib, launcher, clangWasm, cxxfiltWasm, sysDir] = process.argv;
const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({ iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles });
await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)), { sha: 'main' });
await eng.addImage('boundless', new Uint8Array(fs.readFileSync(launcher)), { sha: 'launcher' });
const project = new Project({ binary: { sha: 'main' } });
const kb = new KB(memoryBackend());
const tools = makeTools({ engine: eng, project, kb, save() {}, onProgress() {} });
eng.target.buildXrefs();
let fails = 0;
const run = async (name, args, sections = {}, expect = null) => {
  const t0 = Date.now(); const r = await tools[name]({ args, sections });
  console.log(`\n### ${name} ${args} (${Date.now() - t0} ms)\n` + r.output.split('\n').slice(0, +(process.env.L || 16)).join('\n'));
  if (expect && !expect.test(r.output)) { fails++; console.log(`!!! expected ${expect}`); }
  return r;
};
await run('kb', '', {}, /Knowledge store: \d+ entries/);
await run('type', 'GameWindow', {}, /Objective-C class, 152 bytes[\s\S]*mGameView/);
await run('xref', 'SolidView.hovering', {}, /mouseEntered/);
await run('todo', '', {}, /Least documented/);
await run('type', 'turbulenz::WebSocket', {}, /not documented yet|— /);
// a wrong Objective-C layout is refused
await run('type', 'set SolidView', { json: '{"lang":"objc","kind":"class","size":176,"fields":[{"off":150,"size":1,"type":"BOOL","name":"hovering"}]}' }, /contradicts the binary/);
// overlapping fields are refused
await run('type', 'set Foo', { json: '{"fields":[{"off":0,"size":8,"name":"a"},{"off":4,"size":4,"name":"b"}]}' }, /overlaps/);
// a plain struct compiles with offset asserts
await run('type', 'set DcTestPoint', { json: '{"kind":"struct","size":12,"fields":[{"off":0,"size":4,"type":"float","name":"x"},{"off":4,"size":4,"type":"float","name":"y"},{"off":8,"size":4,"type":"float","name":"z"}]}' }, /Created type DcTestPoint/);
await run('type', 'DcTestPoint', {}, /static_assert\(offsetof\(DcTestPoint, y\) == 4/);
// a bad header is caught by compiling it (wrong size)
await run('type', 'set DcBad', { json: '{"kind":"struct","size":8,"fields":[{"off":0,"size":4,"type":"double","name":"x"}]}' }, /does not compile/);
await run('kb', 'set message HANDSHAKE', { json: '{"data":{"direction":"both","transport":"websocket","handler":"NoSuchFunction123"}}' }, /Not saved: handler: no function/);
const parse = eng.target.find('_parse_HANDSHAKE', 3)[0];
await run('kb', `set message HANDSHAKE`, { json: JSON.stringify({ data: { direction: 'both', transport: 'websocket', handler: parse ? parse.name : '_main' } }) }, /Created message:HANDSHAKE/);
await run('doc', 'set launcher', { text: '# The launcher\n[[type:GameWindow]] hosts the engine view; [[NoSuchThing]] is bogus.' }, /do not resolve[\s\S]*NoSuchThing/);
await run('doc', 'set launcher', { text: '# The launcher\n[[type:GameWindow]] hosts the engine view and sends [[message:HANDSHAKE]].' }, /Created page launcher/);
await run('kb', 'get type:GameWindow', {}, /linked from \[launcher\]/);
await run('kb', '', {}, /Your recent changes/);
const files = exportFiles(kb);
console.log('\nexport:', Object.keys(files).length, 'files;', Object.keys(files).filter((p) => !p.startsWith('docs/file/')).slice(0, 12).join(', '));
if (!files['types/GameWindow.h'] || !files['protocol/messages.yaml'] || !files['docs/index.md']) { fails++; console.log('!!! export missing files'); }
const h = kb.history({ by: 'agent' }); await kb.revert(h[0].seq); if (kb.getKind('page', 'launcher')) { fails++; console.log('!!! revert failed'); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
