// Node test: the ten verbs, claims, the harness, the translation memory, clang layout checks, SQL and the permuter,
// with the real engine and binary.  node test/verbs.mjs <dylib> <clang.wasm> <cxxfilt.wasm> <sysroot-dir>
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Engine } from '../../engine/src/engine.js';
import { readDirInto } from '../../engine/test/load-sys.mjs';
import { makeTools } from '../src/tools.js';
import { Project } from '../src/store.js';
import { makeVerbs } from '../src/wb/verbs.js';
import { ClaimLog, parseSay } from '../src/wb/claims.js';
import { parseRef } from '../src/wb/refs.js';
import { handoverNote } from '../src/wb/handover.js';
import { migrationClaims } from '../src/wb/migrate.js';
import { KB, memoryBackend } from '../src/kb/store.js';
import { parseBlock, brief } from '../src/protocol.js';

const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const [, , dylib, clangWasm, cxxfiltWasm, sysDir] = process.argv;
// pure parts first
ok(JSON.stringify(parseRef('type:BuyingPlinthScreen+0x1e0')) === JSON.stringify({ kind: 'type', name: 'BuyingPlinthScreen', pos: '+0x1e0' }), 'parseRef: a field');
ok(parseRef('unit:a.cpp:120').pos === ':120' && parseRef('cmd:X@2..6').pos === '@2..6' && parseRef('fn:0xf00530').name === '0xf00530', 'parseRef: line, byte range, address');
{ const p = parseSay('type:X+0x1b0 m_world :GameWorld* ~confirmed <- fn:X::f+0x2e'); ok(p.pairs.length === 2 && p.pairs[1][1] === 'GameWorld*' && p.conf === 'confirmed' && p.ev[0] === 'fn:X::f+0x2e', 'say: name and type in one line, confidence, evidence'); }
ok(parseSay('fn:X "does a thing"').pairs[0][0] === 'purpose' && parseSay('term:A means "b"').pairs[0][0] === 'means', 'say: purpose and predicates');
{ const b = parseBlock('say\ntype:X+0x8 a\ntype:X+0x10 b\nlook type:X\nsql select ref\n  from fns'); ok(b.cmds.length === 3 && b.cmds[0].sections.lines.length === 2 && /from fns/.test(b.cmds[2].args), 'parser: say lines and multi-line sql'); }
ok(parseBlock('disasm foo').errors.length === 1, 'parser: the old tool names are gone');
{ const L = new ClaimLog(); await L.load(); await L.say([{ subj: 'type:A+0x8', pred: 'name', value: 'x', by: 'a1' }]); const [r] = await L.say([{ subj: 'type:A+0x8', pred: 'name', value: 'y', by: 'a2' }]);
  ok(!!r.conflict && L.conflicts().length === 1, 'claims: two agents disagree → conflict');
  await L.say([{ subj: 'type:A+0x8', pred: 'name', value: 'z', by: 'user' }]); ok(L.value('type:A+0x8', 'name').value === 'z' && L.conflicts().length === 0, 'claims: the user outranks');
  await L.pin('fn:Q', 'user'); ok(L.userSince(0).some((l) => /pinned fn:Q/.test(l)), 'claims: user events go to the agent'); }

const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const eng = await new Engine().init({ iced: fs.readFileSync(new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles });
const t = await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib))); t.buildXrefs();
const project = new Project({ binary: { sha: 'test' } }); const kb = new KB(memoryBackend()); await kb.load();
const settings = { autoPermute: true, permuteBudget: 24, idlePermuteBudget: 40 };
const internal = makeTools({ engine: eng, project, kb, save: () => {}, onProgress: () => {}, settings, permuteWeights: () => project.permuteWeights });
const claims = new ClaimLog(); await claims.load(); const seen = new Map();
const agentTools = { agents: async () => ({ output: 'lead' }), task: async () => ({ output: 'No open tasks.' }), ask: async ({ args }) => ({ output: 'asked ' + args }), wish: async ({ args }) => ({ output: 'wish ' + args }), claim: async ({ args }) => ({ output: 'claimed ' + args }), tell: async ({ args }) => ({ output: 'told ' + args }) };
const require = createRequire(import.meta.url);
const V = makeVerbs({ internal, claims, kb, project, settings, engine: eng, actor: () => 'lead', round: () => 'round:lead/1', seen: () => seen, agentTools, sqlLoader: () => require('sql.js')(), save: () => {}, onProgress: () => {}, assets: () => [] });
const run = (line) => { const b = parseBlock(line); return Promise.all(b.cmds.map((c) => V[c.tool](c))); };
const VI = 'fn:BuyingPlinthScreen::ValidateInteraction';

let [r] = await run('look BuyingPlinthScreen::ValidateInteraction');
ok(r.output.startsWith(VI) && /vtable #13/.test(r.output) && /\+0x1b0 GameWorld\*/.test(r.output), 'look: a function card starts with its ref and shows fields typed');
ok(/harness:[\s\S]*returns bool[\s\S]*overridden by 20 siblings/.test(r.output), 'harness: return type and the same slot in 20 siblings, unasked');
[r] = await run('look BuyingPlinthScreen::ValidateInteraction'); ok(!/harness:/.test(r.output), 'harness: nothing repeated within a chat');
[r] = await run('look BuyingPlinthScreen'); ok(/^type:BuyingPlinthScreen/.test(r.output) && /42 typed from calls/.test(r.output) && /cmd:SellItemsInBuyingPlinth/.test(r.output), 'look: a type resolves before its file and shows typed fields and commands');
[r] = await run('look type:BuyingPlinthScreen+0x1f8'); ok(/inputsTabPanel|ScrollController|xref|0x1f8/i.test(r.output), 'look: a field by position');
[r] = await run('look BuyingPlinthScreen bytes at +0x1b0 n=2'); ok(/0x1b0  k k k k k k k k|0x1b0  [a-z]( [a-z]){7}/.test(r.output), 'look bytes: 8 per row, lettered by field');
[r] = await run('look BuyingPlinthScreen header'); ok(/virtual bool ValidateInteraction\(\) const; \/\/ slot 13/.test(r.output) && /ScrollController\* inputsTabPanel;/.test(r.output), 'header synthesis: vtable order, inferred types, names from strings');
[r] = await run('look unit:buyingplinthscreen.cpp'); ok(/Screens\s+25 functions/.test(r.output), 'look: a unit card');
{ let msg = ''; try { await run('look BuyingPlinthScren'); } catch (e) { msg = e.message; } ok(/Did you mean: .*BuyingPlinthScreen/.test(msg), 'look: a near miss suggests the right reference'); }
[r] = await run('find ValidateInteraction kind:fn'); ok(/functions \(22\)/.test(r.output) && /\n  fn:/.test(r.output), 'find: grouped, each line a ref');
[r] = await run('say\ntype:BuyingPlinthScreen+0x1b0 m_world :GameWorld* ~confirmed <- fn:BuyingPlinthScreen::ValidateInteraction+0x2e');
ok(/^ok type:BuyingPlinthScreen\+0x1b0 name m_world \(confirmed\)/m.test(r.output) && claims.value('type:BuyingPlinthScreen+0x1b0', 'type').value === 'GameWorld*', 'say: recorded with confidence');
[r] = await run('ask type:BuyingPlinthScreen+0x1e0 is this the selected tab?'); ok(/^q:1 /.test(r.output) && claims.open('type:BuyingPlinthScreen').length === 1, 'ask: a question on a reference');
[r] = await run('sql select ref, size from fns where cls = \'BuyingPlinthScreen\' order by size desc limit 2'); ok(/fn:BuyingPlinthScreen::UpdateSelectedTab\s+8848/.test(r.output), 'sql: facts as tables (only the tables a query names are built)');
[r] = await run('sql select subj, value from claims where pred = \'name\' save as names'); ok(/m_world/.test(r.output) && project.savedQueries.names, 'sql: claims, and save as');
await assertThrows(() => run('sql delete from fns'), 'sql: read-only');
// libraries: a table of them; the harness says a library function is library code, with how to reproduce it
[r] = await run('sql select ref, fns, reproduced from libs where ref = \'lib:zlib\''); ok(/lib:zlib\s+65\s+62/.test(r.output), 'sql: libs table with functions and reproduced counts');
[r] = await run('look _inflate'); ok(/library code from lib:zlib/.test(r.output) && /Already reproduced byte-for-byte/.test(r.output), 'harness: a library function is flagged as library code');
// tours: written on a unit, stored at tour:<name>; the stops parse
[r] = await run('write unit:buyingplinthscreen.cpp tour\n=== body\nHow a plinth sells.\n1. fn:BuyingPlinthScreen::ValidateInteraction checks the player may use it\n2. type:BuyingPlinthScreen its fields');
ok(/stored as tour:buyingplinthscreen/.test(r.output) && claims.value('tour:buyingplinthscreen', 'tour', 'tour'), 'write tour: on a unit, stored at tour:<name>');
{ const { tourStops } = await import('../src/wb/wbui.js'); const st = tourStops(claims.value('tour:buyingplinthscreen', 'tour', 'tour').value); ok(st.length === 2 && st[0].ref === 'fn:BuyingPlinthScreen::ValidateInteraction' && /checks/.test(st[0].note), 'tour stops parse'); }
// check: a close draft, the in-check permuter, the background permuter, then a match that is remembered block by block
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
}}`;
r = await V.check({ args: VI, sections: { source: vi } });
ok(/57\.7%/.test(r.output) && /tailcall:/.test(r.output) && /harness tried \d+ rewrites: 78\.4%/.test(r.output), 'check: score, diagnosis, permuter');
ok(claims.scores.length === 1 && V._wb.queue.length === 1, 'check: the score is recorded and the function queued for the background permuter');
await V._wb.idleWork(() => false); ok(V._wb.queue.length === 0 && project.permuteWeights['callee-returns-uint8']?.wins >= 1, 'background permuter ran and learned which rewrite pays off');
const gw = `namespace turbulenz { namespace boundless {
class Inventory { public: struct Item { virtual ~Item(); virtual void a(); virtual void b(); virtual void c(); virtual void d(); virtual void e(); virtual void f(); virtual void g(); virtual void h(); virtual void i(); virtual void j(); virtual void k(); virtual void l(); virtual int Wanted(); }; Item* GetInventoryItem(int); char pad[0x90]; };
class BuyingPlinthScreen { public: int GetWantedItem(); char pad[0x1e0]; bool m_isOwner; char pad2[0x15f]; Inventory m_wanted; };
int BuyingPlinthScreen::GetWantedItem() {
  if (!m_isOwner) return 0;
  Inventory::Item* item = m_wanted.GetInventoryItem(0);
  if (!item) return 0;
  return item->Wanted();
} } }`;
r = await V.check({ args: 'BuyingPlinthScreen::GetWantedItem', sections: { source: gw } });
{ const n = await V._wb.learnPending(); ok(/MATCHES/.test(r.output) && /translation memory: 1 matched function will be remembered/.test(r.output) && n === 3, 'check: a match records the source; the translation memory learns it afterwards (3 blocks)'); }
ok(claims.value('fn:BuyingPlinthScreen::GetWantedItem', 'source', 'source')?.conf === 'matched', 'check: matched source is a claim');
ok(V._wb.TMH.get().suggest(t.disasm(t.resolveFunction('turbulenz::boundless::BuyingPlinthScreen::GetWantedItem')), (n) => t.pretty(n) || n).some((x) => x.src.some((l) => /GetInventoryItem/.test(l))), 'translation memory: blocks map back to source lines');
// write struct: clang lays it out; contradictions with the binary are reported
r = await V.write({ args: 'type:BuyingPlinthScreen struct', sections: { body: `struct GameWorld; struct Entity;
class Screen { public: virtual ~Screen(); char m_pad8[0x1a8]; };
class InteractionScreen : public Screen { public: virtual bool ValidateInteraction() const; };
class BuyingPlinthScreen : public InteractionScreen { public: GameWorld* m_world; GameWorld* m_world2; Entity* m_player; int m_1c8; Entity* m_plinth; };` } });
ok(/sizeof 0x1d8/.test(r.output) && /inside padding m_pad8/.test(r.output) && /lie past sizeof = 0x1d8/.test(r.output) && /typed by calls have no field: 0x18 Globals\*/.test(r.output) && /^ok type:BuyingPlinthScreen write struct/m.test(r.output), 'write struct: clang layout checked against field uses and reach');
[r] = await run('todo unit:buyingplinthscreen.cpp'); ok(/^ 1\. fn:/m.test(r.output) && /q:1/.test(r.output), 'todo: ranked work with open questions');
{ // a function matched in the shared record only (a teammate's exact score), and one matched in this project: neither may rank
  const first = /^ 1\. (fn:\S+)/m.exec(r.output)?.[1]; const f1 = first && t.resolveFunction(first.slice(3));
  if (f1) { await claims.score(f1.name, 1, true, null, 'Network 2'); const [r2] = await run('todo unit:buyingplinthscreen.cpp'); ok(!r2.output.split('\n').some((l) => /^\s*\d+\. /.test(l) && l.includes(first + ' ')), 'todo: a function matched by anyone (shared record) no longer ranks'); }
  else ok(false, 'todo: no first entry to test with'); }
[r] = await run('help sql'); ok(/fns\(ref, name/.test(r.output), 'help: the tables');
const b = brief({ projectId: project.id, info: t.info(), progress: project.progress(12981), headers: [] });
ok(b.length < 7000 && !/\bdossier\b|\bkb set\b|\bdisasm\b/.test(b), `brief: ${b.length} characters, verbs only`);
ok(/Focus|Recorded|Scores in progress/.test(handoverNote(claims, { tasks: [] })) || claims.rounds.length === 0, 'handover from the log');
{ const k2 = new KB(memoryBackend()); await k2.load(); await k2.put({ kind: 'type', name: 'turbulenz::boundless::Foo', data: { fields: [{ off: 8, name: 'm_a', type: 'int' }], notes: 'a foo', odd: 1 } }, { by: 'agent' }); const m = migrationClaims(k2, { fns: { _f: { status: 'matched', source: 'x' } } }); ok(m.events.some((e) => e.subj === 'type:Foo+0x8' && e.value === 'm_a') && m.counts.sources === 1 && m.counts.notes >= 1, 'migration: fields become claims, unknown data notes'); }

async function assertThrows(fn, m) { try { await fn(); ok(false, m); } catch { ok(true, m); } }
{ let bad = 0, n = 0; for (const g of t.functions) { if (!g.pretty || !/^turbulenz::boundless::/.test(g.pretty)) continue; n++; const x = V._wb.R.resolve(V._wb.fnRefOf(g)); if (x.error || x.obj?.pretty !== g.pretty) bad++; }
  ok(bad === 0, `every game function's reference resolves back to it (${n} checked, ${bad} failed)`); }
// export: claims, activity, matched sources and pages, and it finishes promptly
{ const { buildExport } = await import('../src/wb/export.js'); const { familyOf } = await import('../src/doctools.js'); const t0 = Date.now();
  const quick = await buildExport({ claims, verbs: V, units: V._wb.units, familyOf, fnRefOf: V._wb.fnRefOf, project }); const tq = Date.now() - t0;
  ok(/claims\.jsonl/.test(new TextDecoder('latin1').decode(quick)) && tq < 1000, `export (data only): ${quick.length} bytes in ${tq} ms`);
  const zip = await buildExport({ claims, verbs: V, units: V._wb.units, familyOf, fnRefOf: V._wb.fnRefOf, project, pages: true });
  const names = new TextDecoder('latin1').decode(zip); ok(/claims\.jsonl/.test(names) && /sources\/.*GetWantedItem\.cpp/.test(names) && /types\/BuyingPlinthScreen\.md/.test(names) && Date.now() - t0 < 30000, `export: claims, matched sources and type pages (${zip.length} bytes, ${Date.now() - t0} ms)`); }
// names as agents write them: std::string and const T&, a header for its source file; sql column names they reach for
{ const g = t.functions.find((f) => /^turbulenz::boundless::\w+::\w+\(std::__1::basic_string<char, std::__1::char_traits<char>, std::__1::allocator<char> > const&\)$/.test(f.pretty || ''));
  const nm = g.pretty.replace('turbulenz::boundless::', '').replace(/\(.*$/, '(const std::string&)'); const x = V._wb.R.resolve('fn:' + nm); ok(x.obj === g, `resolve: ${nm} → its libc++ spelling`); }
ok(V._wb.R.resolve('unit:buyingplinthscreen.h').ref === 'unit:buyingplinthscreen.cpp', 'resolve: a header names its source file');
[r] = await run("sql select ref, body from claims where ref like 'type:%' limit 1"); ok(!/no such column/.test(r.output), 'sql: claims.ref and claims.body');
{ const b = parseBlock('write type:N struct\n=== class N {\npublic:\n  List a;\n};\n===\nwrite page:x page\n=== # Title\ntext\n===\nlook fn:X'); ok(b.errors.length === 0 && b.cmds.length === 3 && /^class N \{/.test(b.cmds[0].sections.body) && /^# Title/.test(b.cmds[1].sections.body), 'parser: a body may start on the === line'); }
// sweeps: choices and orders in one source compile in every combination, ranked, and a match ends the sweep
{ const { expandSweep } = await import('../src/wb/sweep.js');
  { const m = expandSweep('f();\n{{if (a || b)\n  g();\n|| h();}}', 24); ok(m?.total === 2 && m.axes[0].options[0].text === 'if (a || b)\n  g();', 'sweep: multi-line choices, and C++ || inside an alternative stays in it'); }
  { const e = expandSweep('\\{\\{x(); \\|\\| y();\\}\\}', 24); ok(e?.total === 2, 'sweep: markdown-escaped braces and bars still parse'); }
  { const b = expandSweep('{{a(); || if (x) { b(); }}}', 24); ok(b?.total === 2 && b.axes[0].options[1].text === 'if (x) { b(); }', 'sweep: in a run of closing braces the block closes first, then the choice'); }
  const x = expandSweep('a {{1 || 2}} b {{perm: p; ;; q; ;; r;}} c {{x || {{y || z}}}}', 64);
  ok(x.variants.length === 2 * 6 * 3 && new Set(x.variants.map((v) => v.source)).size === 36 && x.variants[0].label === 'A1 B=123 C1', `sweep: expands choices, orders and nested choices (${x.variants.length})`);
  const sw = gw.replace(/return/, '{{return42 || return}}');
  [r] = await run('check BuyingPlinthScreen::GetWantedItem\n=== source\n' + sw + '\n===');
  ok(/sweep: \d+ of 2 combinations/.test(r.output) && /MATCH\s+A2/.test(r.output) && /error\s+A1/.test(r.output), 'sweep: check ranks the combinations; the matching one wins'); }
// a kit for an agent's sandbox: the same scores from the kit as from the binary
{ const { SliceTarget } = await import('../../engine/src/slice.js');
  const [k] = await run('look fn:BuyingPlinthScreen::GetWantedItem kit fn:BuyingPlinthScreen::ValidateInteraction');
  const kit = JSON.parse(k.files[0].text); ok(/attached/.test(k.output) && kit.fns.length === 2 && /^mdt-kit-\d+\.json$/.test(k.files[0].name), `kit: ${kit.fns.length} functions, ${Math.round(k.files[0].text.length / 1024)} KB`);
  { // the sandbox CLI on this kit: the engine from the release files next to the compiler, if they are there
    const { execFileSync } = await import('node:child_process'); const path = await import('node:path'); const os = await import('node:os');
    const efDir = path.dirname(path.resolve(clangWasm)); const mdt = path.resolve('../cli/mdt.mjs');
    if (fs.existsSync(path.join(efDir, 'clang.wasm.gz')) && fs.existsSync(path.join(efDir, 'manifest.json'))) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdt-')); const env = { ...process.env, MDT_HOME: path.join(dir, 'home'), MDT_KIT: path.join(dir, k.files[0].name) };
      fs.writeFileSync(env.MDT_KIT, k.files[0].text); fs.writeFileSync(path.join(dir, 'gw.cpp'), gw);
      const sh = (...a) => execFileSync('node', [mdt, ...a], { cwd: dir, env, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 600e3 });
      sh('setup', efDir); const fn = 'BuyingPlinthScreen::GetWantedItem';
      ok(/MATCHES/.test(sh('check', 'gw.cpp', fn)), 'mdt check: the kit scores the match');
      const irOut = sh('ir', 'gw.cpp', fn, '--out', 'gw.ll'); ok(/written to gw\.ll/.test(irOut) && /define .*GetWantedItem/.test(fs.readFileSync(path.join(dir, 'gw.ll'), 'utf8')), 'mdt ir: the optimized IR of one function');
      ok(/MATCHES/.test(sh('check-ir', 'gw.ll', fn, '--src', 'gw.cpp')), 'mdt check-ir: the IR round-trips to the match');
      sh('ir', 'gw.cpp', fn, '--raw', '--out', 'gwr.ll'); ok(/MATCHES/.test(sh('check-ir', 'gwr.ll', fn, '--src', 'gw.cpp', '--opt')), 'mdt check-ir --opt: raw IR through -O3 matches');
      ok(/frame: original sub rsp/.test(sh('frame', 'gw.cpp', fn)) && /blocks: original \d+, ours \d+/.test(sh('layout', 'gw.cpp', fn)), 'mdt frame and layout');
      ok(/SROA/.test(sh('passes', 'gw.cpp', fn)), 'mdt passes: the passes that ran');
      fs.writeFileSync(path.join(dir, 'sw.cpp'), gw.replace(/return /, '{{ return || return }} '));
      ok(/search: \d+ of 2 combinations/.test(sh('check', 'sw.cpp', fn, '--search', '4')), 'mdt check --search: climbs over the choices');
    } else console.log('skip mdt: no release files next to the compiler');
  }
  const real = eng.target; const a = await eng.check(gw, ['BuyingPlinthScreen::GetWantedItem'], { headers: project.headers || {} }); const b2 = await eng.check(vi, ['BuyingPlinthScreen::ValidateInteraction'], { headers: project.headers || {} });
  eng.target = new SliceTarget(kit); let c, d; try { c = await eng.check(gw, ['BuyingPlinthScreen::GetWantedItem'], { headers: project.headers || {} }); d = await eng.check(vi, ['BuyingPlinthScreen::ValidateInteraction'], { headers: project.headers || {} }); } finally { eng.target = real; }
  ok(a.results[0].ratio === c.results[0].ratio && b2.results[0].ratio === d.results[0].ratio && c.results[0].exact, `kit: scores match the binary's (${a.results[0].ratio}, ${b2.results[0].ratio.toFixed(3)})`); }
{ // library includes reach every compile: the code lens's diff (codeModel) and a kit for the sandbox
  const { codeModel } = await import('../src/wb/models.js'); const { SliceTarget } = await import('../../engine/src/slice.js');
  const src = '#include <json/json.h>\nnamespace turbulenz { namespace boundless { int JsonProbe(const Json::Value& v) { return v.asInt(); } } }\n';
  const lh = await internal._x.libHeadersFor([src]);
  const f = eng.target.resolveFunction('BuyingPlinthScreen::GetWantedItem');
  const m = await codeModel(eng, eng.target, f, src, { headers: lh.headers, include: lh.extra });
  ok(!/file not found/.test(m.error || ''), 'code lens: <json/json.h> is found (' + String(m.error || 'compiled').split('\n')[0].slice(0, 80) + ')');
  const p0 = project.fns[f.name]; project.fns[f.name] = { ...(p0 || {}), source: src };
  const [k] = await run('look fn:BuyingPlinthScreen::GetWantedItem kit'); project.fns[f.name] = p0;
  const kit = JSON.parse(k.files[0].text);
  ok(kit.include?.length > 0 && Object.keys(kit.headers).some((h) => /json\/json\.h$/.test(h)), 'kit: carries the library headers and their -I paths');
  const real = eng.target; eng.target = new SliceTarget(kit); let c; try { c = await eng.compile(src, { headers: kit.headers, extra: kit.include }); } finally { eng.target = real; }
  ok(c.ok, 'kit: a source including <json/json.h> compiles with the kit alone');
}
