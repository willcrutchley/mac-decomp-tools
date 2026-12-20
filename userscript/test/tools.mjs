// Node test: a model reply's dc blocks -> parse -> tools -> results message, with the real engine.
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { parseBlock as parseVerbs, resultsMessage, brief, foldSummary, INTERNAL_TOOLS } from '../src/protocol.js';
const parseBlock = (s) => parseVerbs(s, { tools: INTERNAL_TOOLS }); // these exercise the tools behind the verbs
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
// --- the agents' wishes: variants, file=/line=, disasm grep, globals
{
  const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
  const v = parseBlock(`check turbulenz::boundless::GetBackerTierRank(turbulenz::boundless::BackerTier)
=== variant
namespace turbulenz { namespace boundless {
enum class BackerTier : int { None, A, B, C, D, E };
int GetBackerTierRank(BackerTier t) { return (int)t; }
} }
=== variant
this is not C++
=== variant
namespace turbulenz { namespace boundless {
enum class BackerTier : int { None, A, B, C, D, E };
int GetBackerTierRank(BackerTier t) { return (int)t + 1; }
} }`).cmds[0];
  ok(v.sections.variants?.length === 3, 'three === variant sections parsed');
  const rv = await tools.check(v);
  ok(/3 variants compiled:\nvariant 1: [\d.]+%[^\n]*\nvariant 2: compile error\nvariant 3: [\d.]+%/.test(rv.output) && /← best/.test(rv.output) && /=== variant \d ===/.test(rv.output), 'variants: each scored, the best shown in full\n' + rv.output.slice(0, 300));
  // a thread_local defined in the image: the linker turned the descriptor load (mov) into a lea, and the differ follows
  const tlvSrc = `#include <memory>
namespace turbulenz { namespace boundless {
enum ItemType : unsigned short { kItemTypeNone = 0 };
class Item {
public:
  ~Item();
  const std::unique_ptr<Item>& GetConsumableAmmo() const;
  bool HasUnlimitedCount() const { return m_count == 0 && m_id != kItemTypeNone; }
  char m_unknown0[0x44]; ItemType m_id; unsigned char m_count; char m_unknown47[0x58 - 0x47];
  std::unique_ptr<Item> m_ammo; char m_unknown60[8];
};
const std::unique_ptr<Item>& Item::GetConsumableAmmo() const {
  if (HasUnlimitedCount()) { static thread_local const std::unique_ptr<Item> empty; return empty; }
  return m_ammo;
}
} }`;
  const rtlv = await tools.check({ args: '__ZNK9turbulenz9boundless4Item17GetConsumableAmmoEv', sections: { source: tlvSrc } });
  ok(/MATCH/.test(rtlv.output), 'check: a thread_local in the image matches through the relaxed descriptor load\n' + rtlv.output.slice(0, 600));
  const rf = await tools.check({ args: 'file=/Users/autobuild/x/macosxentry.mm line=40', sections: { source: 'const char* WhereFile() { return __FILE__; }\nint WhereLine() { return __LINE__; }' } });
  ok(/Compiled as \/Users\/autobuild\/x\/macosxentry\.mm, first line numbered 40/.test(rf.output), 'check file= line= reported');
  const c = await eng.compile('#line 40 "/Users/autobuild/x/macosxentry.mm"\nconst char* WhereFile() { return __FILE__; }\nint WhereLine() { return __LINE__; }', {});
  ok(c.ok && Buffer.from(c.objBytes).includes('/Users/autobuild/x/macosxentry.mm') && /mov\s+eax, 0x29/.test(c.obj.disasm(c.obj.functionByName('__Z9WhereLinev'), t).map((i) => i.text).join('\n')), '__FILE__ and __LINE__ follow file=/line=');
  const g = await tools.disasm({ args: 'EntityComponents::StaticInitialize grep Health::type' });
  if (process.env.SHOWG) console.log(g.output);
  ok(/1 instruction match[\s\S]*Health::type\]? <address>[\s\S]*call/.test(g.output) && g.output.split('\n').length < 20, 'disasm grep: only the match, its lead-up and its call');
  const gq = await tools.disasm({ args: 'turbulenz::boundless::components::Attributes::Deserialize grep "mpack"' });
  ok(/3 instructions match \/mpack\//.test(gq.output), 'a quoted grep pattern means the text inside');
  const g0 = await tools.disasm({ args: 'turbulenz::boundless::components::Attributes::Deserialize grep mpack::Value::find' });
  ok(/No instruction matches[\s\S]*What it calls[\s\S]*mpack::Value::operator\[\]/.test(g0.output), 'no match: it lists what the function does call');
  const d = await tools.xrefs({ args: 'Health::type' });
  ok(/initial bytes: 15 [\s\S]*referenced by \d+ functions; 0 write it[\s\S]*StaticInitialize/.test(d.output), 'xrefs on a global: its value and who uses it');
  const w = await tools.xrefs({ args: 'data:sComponentMap' });
  ok(/^WRITES .*__GLOBAL__sub_I_entitycomponents/m.test(w.output), 'xrefs on a global lists its writers first');
  // tools born from reversing sessions: parsers, threads, rendertargets
  const pa = await tools.parsers({ args: 'LATENCY_MEASURE' });
  ok(/LATENCY_MEASURE\s+128 B\s+slot 0x17c0\s+\+1:8 \+9:4 \+13:8/.test(pa.output) && /uint64_t f0; memcpy\(&f0, v\.data \+ 1, 8\)/.test(pa.output), 'parsers: payload reads, std::function slot and a draft body');
  const pj = await tools.parsers({ args: 'JOIN_GAME' });
  ok(/probably one 3- or 4-byte value/.test(pj.output), 'parsers: byte-wise combined reads are flagged');
  const th = await tools.threads({ args: '' });
  ok(/MeshWorker::PollTasks[\s\S]*Tasks::TaskThreadEntry[\s\S]*hands work back to the main run loop/.test(th.output) && th.data.rows.length >= 6, 'threads: entry points with what they wait on');
  // names built in registers: the six tab panels of the buying plinth screen, and the layout id its constructor passes up
  const inl = await tools.inline({ args: 'BuyingPlinthScreen inputsTabPanel,outputsTabPanel' });
  ok(/"inputsTabPanel"[\s\S]*"consumerPricesTabPanel"|"consumerPricesTabPanel"[\s\S]*"inputsTabPanel"/.test(inl.output) && /\* "inputsTabPanel"/.test(inl.output), 'inline: tab panel names recovered from short-string stores');
  const { screenIndex } = await import('../src/inlinestrings.js');
  ok(screenIndex(eng.images.get('main') || eng.target)('buying_plinth.json') === 'turbulenz::boundless::BuyingPlinthScreen', 'screenIndex: buying_plinth.json -> BuyingPlinthScreen');
  const ds = await tools.dossier({ args: 'BuyingPlinthScreen' });
  ok(/bases: .*InteractionScreen[\s\S]*\+0x1f8 8B .*inputsTabPanel: ScrollController\*[\s\S]*sends: .*SellItemsInBuyingPlinth \(0x33, 7 B\) from ProcessBuyingButton[\s\S]*methods: /.test(ds.output), 'dossier: a class in one round');
  const sy = await tools.study({ args: 'tb::BuyingPlinthScreen::PreSetup' });
  ok(/call ScrollController::ScrollController\(…\)/.test(sy.output) && /; "consumerTabPanel"/.test(sy.output) && /called by/.test(sy.output) && !/__ZN9turbulenz9boundless16ScrollController/.test(sy.output), 'study: named calls, inline strings, tb:: input');
  // documentation views
  const at = await tools.atlas({ args: '' }); ok(/662 source files[\s\S]*Screens\s+59/.test(at.output), 'atlas: families');
  const dp = await tools.deps({ args: 'buyingplinthscreen.cpp' }); ok(/out: scrollcontroller \d+ · localizedstrings 40[\s\S]*in:  screenmanager 1/.test(dp.output), 'deps: calls in and out of a file');
  const ctr = await tools.calltree({ args: 'BuyingPlinthScreen::UpdateScreenInteraction 3' }); ok(/no direct callers[\s\S]*ProcessBuyingButton 2208B  → cmd 0x33 SellItemsInBuyingPlinth/.test(ctr.output) && /calls ScrollController\{/.test(ctr.output), 'calltree: vtable root, commands marked, other files grouped');
  const fl = await tools.flow({ args: 'SellItemsInBuyingPlinth' }); ok(/command 0x33, 7 B[\s\S]*UpdateSelectedTab › ProcessBuyingButton[\s\S]*\+18a Inventory::CanAddInventory[\s\S]*\+4f2 SEND 0x33/.test(fl.output) && !/terminate/.test(fl.output), 'flow: caller chain and calls in code order');
  const hh = await tools.hot({ args: 'gui 4' }); ok(/909 GuiScope::SetValue/.test(hh.output), 'hot: most-called functions');
  const vm = await tools.vtables({ args: 'InteractionScreen' }); ok(/21 direct subclasses[\s\S]*BuyingPlinthScreen\s+OOO··O·O·····OOO[\s\S]*\[7\] OnTeardown: 11\/21 override/.test(vm.output), 'vtables: override matrix');
  const fmp = await tools.fieldmap({ args: 'BuyingPlinthScreen 20' }); ok(/\+0x1f8 .*inputsTabPanel/.test(fmp.output) && /\+0x160\s+8B\s+40r\s+0w/.test(fmp.output), 'fieldmap: offsets × methods with names');
  const cf = await tools.cfg({ args: 'BuyingPlinthScreen::ProcessBuyingButton' }); ok(/90 blocks, 459 instructions[\s\S]*SEND 0x33 SellItemsInBuyingPlinth/.test(cf.output), 'cfg: basic blocks, unique method resolved without the namespace');
  const wr = await tools.wire({ args: 'SetReferencedEntity' }); ok(/\[2\.\.6\] Timestamp  \[7\.\.10\] \? 4 B/.test(wr.output), 'wire: unpacked bytes shown');
  const md = await tools.mddoc({ args: 'buyingplinthscreen.cpp' }); ok(/^# buyingplinthscreen\.cpp[\s\S]*## Classes[\s\S]*```mermaid\nflowchart TD[\s\S]*sequenceDiagram[\s\S]*\+4f2 cmd 0x33 SellItemsInBuyingPlinth[\s\S]*## Open questions/.test(md.output) && md.data.file === 'buyingplinthscreen.md', 'mddoc: a markdown document for a file');
  // algorithms on the device: fingerprints, field types from call prototypes, diagnosis and the permuter
  const sm = await tools.similar({ args: 'BuyingPlinthScreen::UpdateScreenInteraction' }); ok(/100% SellingPlinthScreen::UpdateScreenInteraction/.test(sm.output), 'similar: the selling plinth twin is found');
  const ftp = await tools.fieldtypes({ args: 'BuyingPlinthScreen' }); ok(/\+0x1b0\s+GameWorld\*/.test(ftp.output) && /\+0x1f8\s+ScrollController\*/.test(ftp.output) && /\+0x2b0\s+Inventory \(embedded\)/.test(ftp.output) && /sizeof\(Inventory\) = 0x90/.test(ftp.output), 'fieldtypes: types from call prototypes, embedded objects, sizes from runs');
  const vi = `namespace turbulenz { namespace boundless {
struct GameWorld; struct Entity;
namespace shopplinthhelpers { bool CanModifyPlinth(GameWorld&, const Entity&, const Entity&); }
struct Ent8 { char pad[0x100]; unsigned short id; };
struct EntityLike { void* vt; Ent8* data; };
class Screen { public: virtual ~Screen(); char pad[0x1a8]; };
class InteractionScreen : public Screen { public: virtual bool ValidateInteraction() const = 0; };
class BuyingPlinthScreen : public InteractionScreen {
public:
  bool ValidateInteraction() const override;
  GameWorld* m_world; void* m_1b8; const Entity* m_player; char pad1c8[0x10]; const EntityLike* m_plinth;
};
bool BuyingPlinthScreen::ValidateInteraction() const {
  if (!m_plinth || m_plinth->data->id == 0xffff) return false;
  if (!reinterpret_cast<const char*>(m_world)[0x229]) return true;
  return shopplinthhelpers::CanModifyPlinth(*m_world, *reinterpret_cast<const Entity*>(m_plinth), *m_player);
}
}}
`;
  const ck = await tools.check({ args: 'BuyingPlinthScreen::ValidateInteraction', sections: { source: vi } });
  ok(/tailcall: The target calls shopplinthhelpers::CanModifyPlinth/.test(ck.output) && /harness tried \d+ rewrites: 78\.4% with callee-returns-uint8/.test(ck.output), 'check: diagnosis names the tail call; the permuter finds the callee return type');
  const hp = await tools.help({ args: 'dossier' }); ok(/one class in one round/.test(hp.output), 'help: a tool’s description');
  const sd = await tools.senders({ args: 'plinth' });
  ok(/SellItemsInBuyingPlinth\s+7 B\s+10 33\s+code 0x33\s+\+2 Timestamp[\s\S]*sent by BuyingPlinthScreen::ProcessBuyingButton/.test(sd.output), 'senders: command layout and sender');
  const so = await tools.systems({ args: '' });
  ok(/90 systems by SystemId[\s\S]*\n\s+1\s+BlockLinkSystem[\s\S]*\n\s+2\s+TrapTriggerSystem/.test(so.output), 'systems: update order from RegisterSystem<T>(SystemId)');
  const rt = await tools.rendertargets({ args: '' });
  ok(/renderer::HdrEffect\s+5× target/.test(rt.output), 'rendertargets: owners of render targets');
}
