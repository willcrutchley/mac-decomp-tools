// Regression: an agent's real block (four type set with JSON, then header and source) runs as six commands.
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';
import { parseBlock, INTERNAL_TOOLS } from '../src/protocol.js';
import { KB, memoryBackend } from '../src/kb/store.js';
const [, , dylib, clangWasm, cxxfiltWasm, sysDir] = process.argv;
const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({ iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles });
await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)), { sha: 'main' });
const project = new Project({ binary: { sha: 'main' }, headers: { 'boundless_types.h': '#pragma once\n#include <stdint.h>\n' } });
const kb = new KB(memoryBackend());
const tools = makeTools({ engine: eng, project, kb, save() {}, onProgress() {} });
const block = fs.readFileSync(new URL('./fixtures/profile-block.txt', import.meta.url), 'utf8');
const { cmds, errors } = parseBlock(block, { tools: INTERNAL_TOOLS }); // the machinery behind `write … struct` and headers
console.log('parsed', cmds.map((c) => c.tool + ' ' + c.args.slice(0, 40)), errors);
let fails = cmds.length === 6 ? 0 : 1;
for (const c of cmds) {
  const t0 = Date.now();
  try { const r = await tools[c.tool]({ args: c.args, sections: c.sections });
    if (c.tool === 'type' && (!/Created type turbulenz::boundless::Profile/.test(r.output) || /does not compile|past its/.test(r.output))) { fails++; console.log('!!! type set did not land cleanly'); } console.log(`\n### ${c.tool} ${c.args.slice(0, 60)} (${Date.now() - t0} ms)\n${r.output.split('\n').slice(0, +(process.env.L || 14)).join('\n')}`); }
  catch (e) { fails++; console.log(`\n### ${c.tool} ${c.args.slice(0, 60)} ERROR ${e.message}`); }
}
const tc = kb.resolve('turbulenz::boundless::ProfileThreadContext', 'type');
const th = await tools.type({ args: 'header turbulenz::boundless::ProfileScopedState', sections: {} });
if (!tc || !project.headers['types/turbulenz/boundless/ProfileScopedState.h']?.includes('#include "types/turbulenz/boundless/ProfileThreadContext.h"') || !project.headers['types/turbulenz/boundless/ProfileData.h']) { fails++; console.log('!!! header tree not written', th.output); }
const ck = await tools.check({ args: '', sections: { source: '#include "types/turbulenz/boundless/ProfileScopedState.h"\nint dc_touch(turbulenz::boundless::ProfileScopedState* s) { return (int)s->ctx->profiles.size(); }' } });
if (/Compile failed/.test(ck.output)) { fails++; console.log('!!! check cannot use the generated headers', ck.output.slice(0, 600)); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
