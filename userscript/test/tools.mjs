// Node test: a model reply's dc blocks -> parse -> tools -> results message, with the real engine.
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { parseBlock, resultsMessage, brief, foldSummary } from '../src/protocol.js';
import { makeTools, splitRefs } from '../src/tools.js';
import { Project } from '../src/store.js';

const [, , dylib, clangWasm, cxxfiltWasm, sysDir] = process.argv;
const sysFiles = {};
readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({
  iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)),
  clang: await WebAssembly.compile(fs.readFileSync(clangWasm)),
  cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles,
});
const t = await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
const project = new Project({ binary: { sha: 'test' } });
const tools = makeTools({ engine: eng, project, save: () => {}, onProgress: () => {} });
// kvGet/kvSet would hit IndexedDB; give xrefs a pre-built index instead.
const tx = Date.now(); t.buildXrefs(); console.log('xref index', Date.now() - tx, 'ms');

const reply = `Let me look.
\`\`\`dc
info
find GetBackerTierRank
disasm turbulenz::boundless::GetBackerTierRank
xrefs turbulenz::boundless::GetBackerTierRank
strings ^Backer
\`\`\``;
const blocks = [...reply.matchAll(/```dc\n([\s\S]*?)```/g)].map((m) => parseBlock(m[1]));
console.log('parsed', JSON.stringify(blocks.map((b) => b.cmds.map((c) => c.tool))), 'errors', blocks.flatMap((b) => b.errors));
const results = [];
for (const b of blocks) for (const c of b.cmds) {
  try { const r = await tools[c.tool](c); results.push({ tool: c.tool, args: c.args, ...r }); }
  catch (e) { results.push({ tool: c.tool, args: c.args, error: e.message }); }
}
const msg = resultsMessage(project.id, results, 14000);
console.log(msg.slice(0, 3500));
console.log('... results message length', msg.length, '| fold:', foldSummary(msg));

// A check round: deliberately imperfect first, then the model's corrected guess.
const dis = (await tools.disasm({ args: 'turbulenz::boundless::GetBackerTierRank' })).output;
fs.writeFileSync('/tmp/gbtr.txt', dis);
const chk = parseBlock(`check turbulenz::boundless::GetBackerTierRank(turbulenz::boundless::BackerTier)
=== source
namespace turbulenz { namespace boundless {
enum class BackerTier : int { None, A, B, C, D, E };
int GetBackerTierRank(BackerTier t) { return (int)t; }
} }`).cmds[0];
const r = await tools.check(chk);
console.log('\n' + r.output.slice(0, 1500));
console.log('summary', r.summary, 'project fn', JSON.stringify(project.fns[t.resolveFunction('turbulenz::boundless::GetBackerTierRank').name]).slice(0, 120));
console.log('splitRefs', JSON.stringify(splitRefs('foo(int, char) bar baz<int, 3>(x)')));
const b = brief({ projectId: project.id, info: t.info(), progress: project.progress(t.functions.length), headers: [] });
console.log('brief chars', b.length);
