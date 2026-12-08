// Render every workspace screen from the design with real data: the game dylib, the catalogues, sample entries.
// node <bundle of this file> <dylib> <cxxfilt.wasm> <kaitai-struct-compiler.js>   (run where jsdom is installed)
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://arena.ai/c/x' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement });
const { Engine } = await import('../../engine/src/engine.js');
const WS = await import('../src/ws.js');
const { KB, memoryBackend } = await import('../src/kb/store.js');
const { buildCatalogues } = await import('../src/kb/catalogue.js');
const { classifyAll } = await import('../src/libs.js');
const { buildClasses } = await import('../../engine/src/classes.js');
const [, , dylib, cxxfilt, kscPath] = process.argv;
const eng = await new Engine().init({ iced: fs.readFileSync(process.env.ICED || new URL('../../engine/vendor/iced_x86_bg.wasm', import.meta.url)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfilt)) });
const t = await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
const x = t.buildXrefs();
const tags = classifyAll(t.functions);
t.classDB = await buildClasses(t, (n) => eng.demangle(n));
const kb = new KB(memoryBackend()); await kb.load();
await buildCatalogues(kb, t, { strings: x.strings, isLibrary: (f) => { const l = tags.get(f.name); return !!l && l !== 'std' && l !== 'runtime'; } });
await kb.put({ kind: 'file', name: 'exchangescreen.cpp', data: { dir: '/build/game/client/scripts/gui', functions: 40 }, evidence: [{ type: 'fn', ref: 'x' }] }, { by: 'import' });
await kb.put({ kind: 'type', name: 'turbulenz::boundless::ProfileData', data: { kind: 'struct', size: 64, fields: [{ off: 0, size: 8, type: 'uint64_t', name: 'id' }, { off: 16, size: 4, type: 'uint32_t', name: 'calls' }, { off: 20, size: 4, type: 'uint32_t', name: 'longCalls', guess: true }] }, evidence: [{ type: 'fn', ref: 'y' }] }, { by: 'agent' });
const KSY = 'meta: {id: join_game, endian: le}\nseq:\n  - {id: msg_type, type: u1}\n  - {id: world_id, type: u4}\n  - {id: unk_5, size: 2}\n';
await kb.put({ kind: 'format', name: 'join_game', data: { ksy: KSY, samples: ['captures/join.bin'], tested: [{ asset: 'captures/join.bin', ok: true, coverage: 0.7, at: Date.now() }] }, evidence: [{ type: 'compile', ref: 'kaitai join_game' }] }, { by: 'agent' });
await kb.put({ kind: 'message', name: 'JOIN_GAME', data: { direction: 's2c', transport: 'websocket', payload: 'join_game', id: 30 }, evidence: [{ type: 'fn', ref: 'z' }] }, { by: 'agent' });
await kb.put({ kind: 'flow', name: 'join a world', data: { steps: [{ from: 'client', to: 'server', message: 'HANDSHAKE' }, { from: 'server', to: 'client', message: 'JOIN_GAME' }] }, evidence: [{ type: 'link', ref: 'x' }] }, { by: 'agent' });
await kb.put({ kind: 'states', name: 'connection', data: { states: ['closed', 'connecting', 'open'], transitions: [{ from: 'closed', to: 'connecting', on: 'connect' }] }, evidence: [{ type: 'fn', ref: 'q' }] }, { by: 'agent' }).catch(() => {});
await kb.put({ kind: 'schema', name: 'compileditems', data: { asset: 'assets/archetypes/compileditems.json', schema: { type: 'array', items: { title: 'Item record', type: 'object', properties: { id: { type: 'integer', description: 'item id' }, name: { type: 'string' } } } } }, evidence: [{ type: 'asset', ref: 'a' }] }, { by: 'agent' });
await kb.put({ kind: 'layout', name: 'buying_plinth', data: { asset: 'assets/gui/layouts/buying_plinth.json', screen: 'turbulenz::boundless::BuyingPlinthScreen' }, evidence: [{ type: 'asset', ref: 'b' }] }, { by: 'agent' });
await kb.logRejected({ cmd: 'ksy set compiledblocks', reason: 'Kaitai: unknown type' });
const assets = { 'assets/archetypes/compileditems.json': JSON.stringify([{ id: 1, name: 'GUI_ITEM_A' }, { id: 2, name: 'GUI_ITEM_B' }]), 'assets/gui/layouts/buying_plinth.json': JSON.stringify({ templates: { panel: {} }, objects: [{ name: 'plinth', template: 'panel', expressions: ['gunit.visible'] }, { name: 'title', parent: 'plinth', objectType: 'text' }, { name: 'items', parent: 'plinth', template: 'grid' }, { name: 'items_slot', parent: 'items' }] }), 'captures/join.bin': '\x1e\x2a\x01\x00\x00\x07\x00\xff\xff\xff' };
const ui = {}; let fails = 0, redraws = 0;
const S = { project: { binary: { name: 'boundless.dylib', size: 41e6 }, fns: {}, log: [{ at: Date.now(), cmds: [{ tool: 'kb', args: 'set message JOIN_GAME' }, { tool: 'ksy', args: 'test join_game' }] }], autoSteps: 214 }, engineState: 'ready', running: true, paused: false };
const env = {
  S, kb, target: () => t, kaitai: { fetchText: async () => fs.readFileSync(kscPath, 'utf8') }, steam: { S: { manifest: { files: [{ name: 'Boundless.app/Contents/Frameworks/boundless.dylib', size: 4e7 }, { name: 'shaders/macosx/hdr.tzfx.json', size: 2000 }] }, have: {}, asked: ['assets/gui/atlas.msgpack'] } },
  toast: () => {}, send: async () => ({ ok: true }), redraw: () => { redraws++; }, redrawAll: () => {}, go: () => {}, tabState: (k) => ui[k], setTabState: (k, v) => { ui[k] = v; },
  isGame: (f) => !tags.has(f.name), libOf: (f) => tags.get(f.name) || null, libName: (id) => id,
  openEntity: () => {}, openFunction: () => {}, openClass: () => {}, classDB: () => t.classDB, vtableSlotOf: () => 16, fileOfClass: () => 'exchangescreen.cpp',
  callersOf: (f) => (x.callers[f.name] || []).map((k) => t.functions[k]), indexCallers: () => {}, homeTodo: () => ['message JOIN_GAME (s2c): id and payload unknown → read', 'component Health: packed fields unknown', 'type turbulenz::boundless::Protocol: 250 methods'],
  buildCatalogues: () => {}, branch: () => 'public', sequence: (f) => document.createElement('svg'),
  parseState: () => null, runParse: () => {}, recordsState: (id) => rec[id], loadRecords: (e) => { rec[e.id] = WS.decodeRecords(new TextEncoder().encode(assets[e.data.asset]), e.data.asset); }, loadLayout: (e) => { rec['layout:' + e.id] = { root: JSON.parse(assets[e.data.asset]) }; },
  manifestFiles: (re) => env.steam.S.manifest.files.filter((f) => re.test(f.name)), isOnDevice: () => false, images: () => [{ name: 'boundless.dylib', file: 'main', functions: t.functions.length }], asked: () => env.steam.S.asked, storage: () => ({ usage: 3e8, quota: 2e9 }), classesTab: () => document.createElement('div'),
};
const rec = {};
const text = (els) => [els].flat(Infinity).filter(Boolean).map((e) => e.textContent || '').join(' | ');
const { CSS } = await import('../src/ui.js');
const snap = (name, out) => { if (!process.env.SNAP) return; const box = document.createElement('div'); for (const e of [out].flat(Infinity).filter(Boolean)) box.append(e instanceof dom.window.Node ? e.cloneNode(true) : document.createTextNode(String(e))); fs.mkdirSync(process.env.SNAP, { recursive: true }); fs.writeFileSync(`${process.env.SNAP}/${name.replace(/[^\w]+/g, '_')}.html`, `<!doctype html><meta charset=utf-8><style>${CSS.replace(/:host\b[^{]*\{[^}]*\}/g, '')}${WS.WS_CSS} body{margin:0;background:#0D1015} .ws{width:390px;min-height:844px}</style><div class="ws"><div class="body">${box.innerHTML}</div></div>`); };
const check = (name, fn, re) => { try { const out = fn(); snap(name, out); const tx = text(out); const ok = re.test(tx); if (!ok) { fails++; console.log('FAIL', name, '\n   ', tx.slice(0, 400)); } else console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.stack.split('\n').slice(0, 4).join(' | ')); } };
check('Home', () => WS.home(env), /Running[\s\S]*round 214[\s\S]*kb set message JOIN_GAME · ksy test join_game[\s\S]*Documented, by subsystem[\s\S]*ECS components[\s\S]*fn[\s\S]*Next up[\s\S]*MSG[\s\S]*Recent findings[\s\S]*to review/);
for (const m of ['all', 'review', 'rejected']) { ui.activity = m; check('Activity · ' + m, () => WS.activity(env), m === 'rejected' ? /failed check[\s\S]*ksy set compiledblocks/ : /needs review|verified/); }
for (const m of ['arch', 'runtime', 'files']) { ui.code = m; check('Code · ' + m, () => WS.code(env), m === 'arch' ? /by size[\s\S]*Game code[\s\S]*MB[\s\S]*Source directories/ : m === 'runtime' ? /One frame by thread[\s\S]*main[\s\S]*systems/ : /Source files[\s\S]*exchangescreen\.cpp/); }
ui.runtimeSys = '1'; ui.code = 'runtime'; check('Code · runtime systems', () => WS.code(env), /Systems in update order/);
const fnName = t.find('Protocol::_parse_HANDSHAKE', 1)[0].name;
for (const m of ['graph', 'dis', 'match']) { ui.fn = m; check('Function · ' + m, () => WS.functionPage(env, fnName), m === 'graph' ? /Protocol[\s\S]*_parse_HANDSHAKE[\s\S]*Called by[\s\S]*Calls/ : m === 'dis' ? /push|mov/ : /Ask the agent/); }
for (const m of ['doc', 'ecs']) { ui.types = m; ui.ecs = undefined; check('Types · ' + m, () => WS.types(env), m === 'doc' ? /Documented types[\s\S]*ProfileData/ : /components ·[\s\S]*Who touches what/); }
ui.types = 'ecs'; for (const m of ['comps', 'systems']) { ui.ecs = m; check('ECS · ' + m, () => WS.types(env), m === 'comps' ? /functions · \d+ systems/ : /reads \d+ · writes/); }
check('Class page (C++ with vtable)', () => WS.classPage(env, 'turbulenz::boundless::components::Attributes'), /Inheritance[\s\S]*Layout[\s\S]*Vtable · \d+ slots/);
check('Class page (documented struct)', () => WS.classPage(env, 'turbulenz::boundless::ProfileData'), /Layout[\s\S]*64 bytes[\s\S]*longCalls[\s\S]*guess[\s\S]*Header/);
check('Component page', () => WS.componentPage(env, kb.getKind('component', 'Position')), /components::Position[\s\S]*Serialize[\s\S]*Pack \/ Unpack[\s\S]*Fields[\s\S]*Sent in ENTITY_COMPONENT_DATA · persisted/);
for (const m of ['messages', 'flows', 'states']) { ui.net = m; check('Network · ' + m, () => WS.network(env), m === 'messages' ? /JOIN_GAME[\s\S]*server → client · id 30 · join_game\.ksy/ : m === 'flows' ? /[Jj]oin a world/ : /connection|No state machines/); }
check('Message page', () => WS.messagePage(env, kb.getKind('message', 'JOIN_GAME')), /Handler[\s\S]*Transport[\s\S]*WebSocket[\s\S]*Payload[\s\S]*join_game\.ksy · 1 fields unknown/);
check('Formats', () => WS.formats(env), /Binary formats \(Kaitai\)[\s\S]*join_game\.ksy[\s\S]*parses 70%[\s\S]*Game data[\s\S]*GUI layouts/);
check('Format page', () => WS.formatPage(env, kb.getKind('format', 'join_game')), /join_game\.ksy[\s\S]*compiles[\s\S]*parses[\s\S]*Payload of JOIN_GAME[\s\S]*Open in editor[\s\S]*Ask agent to fix/);
for (const m of ['schema', 'records', 'used']) { ui.schema = m; if (m === 'records') WS.schemaPage(env, kb.getKind('schema', 'compileditems')); check('Game data · ' + m, () => WS.schemaPage(env, kb.getKind('schema', 'compileditems')), m === 'schema' ? /Item record[\s\S]*id[\s\S]*integer[\s\S]*item id/ : m === 'records' ? /Records[\s\S]*2 items[\s\S]*GUI_ITEM_A/ : /Read by/); }
env.loadLayout(kb.getKind('layout', 'buying_plinth')); ui.layoutSel = '/1';
check('GUI layout', () => WS.layoutPage(env, kb.getKind('layout', 'buying_plinth')), /Wireframe[\s\S]*4 elements[\s\S]*Elements[\s\S]*items[\s\S]*gunit\.visible/);
for (const m of ['frame', 'tech', 'voxels']) { ui.render = m; check('Render · ' + m, () => WS.render(env), m === 'frame' ? /Passes × render targets/ : m === 'tech' ? /Effect files in the game[\s\S]*hdr\.tzfx\.json/ : /Voxel pipeline[\s\S]*Meshing workers/); }
check('Console', () => WS.consoleCatalogue(env), /Console commands[\s\S]*(6\d|5\d) groups[\s\S]*All[\s\S]*bind/);
check('More hub', () => WS.moreHub(env), /Explore[\s\S]*Formats[\s\S]*Game data[\s\S]*GUI layouts[\s\S]*Catalogues[\s\S]*Console commands[\s\S]*Settings/);
check('Assets summary', () => WS.assetsSummary(env), /Assets[\s\S]*Branch[\s\S]*Binaries[\s\S]*boundless\.dylib[\s\S]*loaded[\s\S]*agent asked[\s\S]*of 1\.9 GB on this device/);
// the redesigned screens (v2), on the real binary
const V2 = await import('../src/v2.js');
if (!t.xrefs) t.xrefs = x;
Object.assign(env, { push: () => {}, back: () => {}, backInfo: () => ({ label: 'Explore', go() {} }), saveSettings: () => {}, importGameData: () => {}, version: 'test', hark: { configured: () => false }, stringText: () => null });
S.settings = { autoRun: true, autoSend: false, nudge: true, maxAutoSteps: 1000, resultBudget: 40000, fold: true, hideTaskPrompt: true, keepAwake: true }; S.ui = ui; S.paused = false; S.project.images = [];
const BP = 'turbulenz::boundless::BuyingPlinthScreen';
check('v2 Now', () => V2.now(env), /Boundless[\s\S]*round 214[\s\S]*Give a task/);
ui.xq = 'plinth'; check('v2 Explore', () => V2.explore(env), /results[\s\S]*BuyingPlinthScreen[\s\S]*SellItemsInBuyingPlinth/);
ui.obj = 'overview'; check('v2 Object overview', () => V2.objectPage(env, BP), /SCREEN[\s\S]*BuyingPlinthScreen[\s\S]*Connected[\s\S]*buying_plinth[\s\S]*InteractionScreen[\s\S]*3 commands[\s\S]*ProcessBuyingButton sends SellItemsInBuyingPlinth \(0x33\)/);
ui.obj = 'layout'; check('v2 Object layout', () => V2.objectPage(env, BP), /named in code/);
ui.obj = 'memory'; check('v2 Object memory', () => V2.objectPage(env, BP), /\+0x1e8[\s\S]*consumerTabPanel[\s\S]*ScrollController\*[\s\S]*named[\s\S]*Vtable/);
const ps = t.functions.find((f) => (f.pretty || '').startsWith(BP + '::PreSetup('));
check('v2 Function', () => V2.functionPage(env, ps.name), /PreSetup\(\)[\s\S]*Annotated[\s\S]*"consumerTabPanel"[\s\S]*→ consumerTabPanel/);
check('v2 Command', () => V2.commandPage(env, 'SellItemsInBuyingPlinth'), /COMMAND[\s\S]*7 bytes · sent by ProcessBuyingButton[\s\S]*10[\s\S]*33[\s\S]*command 51[\s\S]*Timestamp/);
check('v2 Data', () => V2.dataPage(env, kb.getKind('schema', 'compileditems').id), /DATA[\s\S]*Fields[\s\S]*Read by/);
check('v2 Map', () => V2.mapPage(env), /Map[\s\S]*game functions documented[\s\S]*ECS[\s\S]*Network/);
check('v2 ECS', () => V2.ecsPage(env), /ECS[\s\S]*in SystemId order[\s\S]*1[\s\S]*BlockLink[\s\S]*2[\s\S]*TrapTrigger/);
check('v2 Review', () => V2.reviewPage(env), /Review[\s\S]*changes? from agents/);
check('v2 Settings', () => V2.settingsPage(env), /Target[\s\S]*Agent loop[\s\S]*Keep running[\s\S]*Game files[\s\S]*Chat[\s\S]*Knowledge/);
console.log(fails ? `\n${fails} FAILED` : '\nall screens render'); process.exit(fails ? 1 : 0);
