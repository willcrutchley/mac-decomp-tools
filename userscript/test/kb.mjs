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
const KSC = process.env.KSC || '/tmp/ks/node_modules/kaitai-struct-compiler/kaitai-struct-compiler.js';
const kaitai = { fetchText: async () => fs.readFileSync(KSC, 'utf8') };
const sample = new Uint8Array([0x56, 0x5a, 2, 0, 3, 0x61, 0x62, 0x63, 2, 0x78, 0x79, 0xff]);
const getAsset = async (p) => ({ f: { name: p }, b: sample, fetched: '' });
const tools = makeTools({ engine: eng, project, kb, kaitai, getAsset, save() {}, onProgress() {} });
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
const tq = Date.now(); await run('todo', 'quick', {}, /Least documented/); console.log('todo quick', Date.now() - tq, 'ms');
await run('type', 'turbulenz::WebSocket', {}, /not documented yet|— /);
await run('vtable', 'turbulenz::boundless::components::Attributes', {}, /slots in/);
await run('type', 'set turbulenz::WebSocket', { json: '{"kind":"class","fields":[{"off":8,"size":8,"name":"mSocket","guess":true}]}' }, /unexplained access/);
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
const tc = Date.now(); await run('catalogue', '', {}, /\d+ ECS components, \d+ systems/); console.log('catalogue', Date.now() - tc, 'ms');
await run('kb', 'get component:Position', {}, /\*\*persisted\*\*: true/);
await run('kb', 'get system:AttributeSystem', {}, /uses/);
await run('kb', 'get message:HANDSHAKE', {}, /Created|both|websocket/);
await run('kb', 'get command:bind', {}, /bind --list/);
if (kb.getKind('command', 'forcing')) { fails++; console.log('!!! libpng string catalogued as a console command'); }
await run('kb', 'get command:bind', {}, /file → \[duicommand_bind\.cpp\]/);
// correcting catalogue estimates
await run('kb', 'set message HANDSHAKE', { json: '{"id": 3}' }, /Updated message:HANDSHAKE[\s\S]*changed id[\s\S]*Still open: payload layout/);
await run('kb', 'get message:HANDSHAKE', {}, /\*\*handler\*\*: __ZN/);
await run('kb', 'set component Position', { json: '{"packed": [{"name": "x", "bits": 32, "type": "float"}], "persistedFields": ["x"], "version": 2}' }, /changed packed, persistedFields, version\.\nStill open: type: type turbulenz::boundless::components::Position is not documented yet$/);
await run('catalogue', '', {}, /ECS components/);
await run('kb', 'get component:Position', {}, /"bits":32/);
await run('kb', 'set system AttributeSystem', { json: '{"remove": ["uses"], "order": 12}' }, /Updated system:AttributeSystem/);
await run('kb', 'get system:AttributeSystem', {}, /\*\*order\*\*: 12/);
await run('kb', 'mv command:bind bindings', {}, /Renamed command:bind to command:bindings/);
await run('kb', 'rm command:bindings', {}, /Removed command:bindings/);
// every kind can be created and then patched field by field
const { KINDS } = await import('../src/kb/model.js');
for (const k of Object.keys(KINDS)) {
  if (k === 'type' || k === 'page' || k === 'format') continue;
  const r1 = await tools.kb({ args: `set ${k} dc_patch_${k}`, sections: { json: '{"notes": "first", "evidence": ["test"]}' } });
  const r2 = await tools.kb({ args: `set ${k} dc_patch_${k}`, sections: { json: '{"extra": 1}' } });
  const e = kb.getKind(k, `dc_patch_${k}`);
  if (!/Created/.test(r1.output) || !/changed extra/.test(r2.output) || e.data.notes !== 'first' || e.data.extra !== 1) { fails++; console.log('!!! patch failed for kind', k, r1.output, r2.output); }
}
await run('kb', 'set format dc_nospec', { json: '{"readers": []}' }, /Not saved: a format is documented as a Kaitai spec/);
await run('kb', 'set schema dc_badschema', { json: '{"schema": 5}' }, /must be a JSON Schema/);
await run('kb', 'set technique dc_tech', { json: '{"asset": "notes.txt"}' }, /not a \.tzfx\.json effect file/);
await run('kb', 'kinds', {}, /technique — Render technique\n  use for: a RENDERING technique/);
await run('kb', 'set header dc_patch.h', { json: '{"path": "dc_patch.h", "text": "#define DC 1\\n"}' }, /Created header:dc_patch.h/);
if (project.headers['dc_patch.h'] !== '#define DC 1\n') { fails++; console.log('!!! header not synced to the project'); }
await run('type', 'set GameWindow', { json: '{"notes": "the launcher window controller"}' }, /Updated type GameWindow/);
await run('kb', 'set file engine_unity.cpp', { json: '{"layer": "engine", "notes": "unity build of native/src/engine"}' }, /Updated file:engine_unity.cpp/);
const KSY = 'meta: {id: hdr, endian: le}\nseq:\n  - {id: magic, contents: [0x56, 0x5a]}\n  - {id: count, type: u2}\n  - {id: items, type: item, repeat: expr, repeat-expr: count}\ntypes:\n  item:\n    seq:\n      - {id: len, type: u1}\n      - {id: name, type: str, size: len, encoding: ascii}\n';
await run('ksy', 'set hdr', { ksy: 'meta: {id: hdr}\nseq:\n  - {id: a, type: nosuchtype}\n' }, /Not saved: Kaitai/);
await run('ksy', 'set hdr', { ksy: KSY }, /Created format hdr/);
await run('ksy', 'test hdr assets/test.bin', {}, /parsed; 92% of bytes covered[\s\S]*name = "abc"/);
await run('ksy', '', {}, /hdr .*tested on 1 file/);
const files = exportFiles(kb);
if (!files['formats/hdr.ksy']) { fails++; console.log('!!! no formats/hdr.ksy'); }
console.log('\nexport:', Object.keys(files).length, 'files;', Object.keys(files).filter((p) => !p.startsWith('docs/file/')).slice(0, 12).join(', '));
if (!files['types/GameWindow.h'] || !files['protocol/messages.yaml'] || !files['docs/index.md']) { fails++; console.log('!!! export missing files'); }
const h = kb.history({ by: 'agent', id: 'page:launcher' }); await kb.revert(h[0].seq); if (kb.getKind('page', 'launcher')) { fails++; console.log('!!! revert failed'); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
