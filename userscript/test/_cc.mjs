import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';
import { extraCompilerAssets } from '../src/assets.js';
const d = '/home/claude/ef'; const sysFiles = {}; readDirInto(sysFiles, d + '/sys', '/sys');
const eng = await new Engine().init({ iced: fs.readFileSync('../engine/vendor/iced_x86_bg.wasm'), clang: await WebAssembly.compile(fs.readFileSync(d + '/raw/clang.wasm')), cxxfilt: await WebAssembly.compile(fs.readFileSync(d + '/raw/cxxfilt.wasm')), sysFiles, extraCompilers: extraCompilerAssets() });
await eng.loadTarget(new Uint8Array(fs.readFileSync('/home/claude/bin/target')));
const tools = makeTools({ engine: eng, project: new Project({ binary: { sha: 't' } }), save() {}, onProgress() {} });
for (const [n, a] of process.argv.slice(2).map((x) => x.split(':'))) { const r = await tools[n]({ args: a, sections: {} }); console.log(`### ${n} ${a}\n` + r.output.split("\n").slice(0, 40).join('\n')); }
