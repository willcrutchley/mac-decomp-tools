// Node test for the library tools against the real binary: libs, lib, find filter, libfetch, libcheck.
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';

const [, , dylib, clangWasm, cxxfiltWasm, sysDir, libId = 'lz4', file = 'lib/lz4.c'] = process.argv;
const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({
  iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)),
  clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles,
});
await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
const tools = makeTools({ engine: eng, project: new Project({ binary: { sha: 't' } }), save() {}, onProgress() {} });
const run = async (name, args) => { const r = await tools[name]({ args, sections: {} }); console.log(`\n### ${name} ${args}\n` + r.output.split('\n').slice(0, 30).join('\n')); return r; };
await run('libs', '');
await run('lib', 'lz4');
await run('find', 'Backer');
await run('find', 'lib:lz4 decompress_safe');
await run('info', '');
await run('libfetch', libId);
await run('libcheck', `${libId} ${file}`);
