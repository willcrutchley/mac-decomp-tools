// Node test: game-data import (tables, layouts, effect files) on small synthetic fixtures — no real game data.
import 'fake-indexeddb/auto';
import { KB, memoryBackend } from '../src/kb/store.js';
import { decodeTable, rowsOf, inferSchema, layoutModel, importGameData, isTableFile, isLayoutFile, isShaderFile } from '../src/kb/gamedata.js';
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
// minimal msgpack writer: fixmap/fixarray/uint/str only (enough for the fixtures)
function mp(v) {
  const out = []; const w = (x) => {
    if (Array.isArray(v) && x === v) {}
    if (typeof x === 'number') { if (x < 128) out.push(x); else { out.push(0xcd, x >> 8, x & 255); } }
    else if (typeof x === 'string') { const b = new TextEncoder().encode(x); out.push(0xa0 | b.length, ...b); }
    else if (Array.isArray(x)) { out.push(0x90 | x.length); x.forEach(w); }
    else { const e = Object.entries(x); out.push(0x80 | e.length); for (const [k, y] of e) { w(/^\d+$/.test(k) ? Number(k) : k); w(y); } }
  }; w(v); return new Uint8Array(out);
}
// key-interned archetype table: [records, nameTable]; nameTable is an array id→name
const table = mp([[{ 0: 1, 1: 'stone', 2: 5 }, { 0: 2, 1: 'dirt', 2: 7 }], ['id', 'name', 'hardness']]);
const d = decodeTable(table, 'assets/archetypes/blocks.msgpack');
ok(d.interned === 3 && d.value[0].name === 'stone' && d.value[1].hardness === 7, 'interned msgpack is read through its name table');
const sc = inferSchema(rowsOf(d.value));
ok(sc.map((f) => f.name).join() === 'id,name,hardness', 'schema fields in record order');
const big = inferSchema(Array.from({ length: 6 }, (_, i) => ({ id: i, kind: 'x' })));
ok(big.find((f) => f.name === 'id').unique === true && big.find((f) => f.name === 'kind').unique === false, 'unique key detected (needs >3 records)');
ok(/^uint/.test(sc.find((f) => f.name === 'hardness').type), 'number type inferred');
// layout: parts hang under the object they are named after
const lay = { templates: { panel: {} }, objects: [{ name: 'menu', template: 'panel', expressions: ['visible'] }, { name: 'menu_title', parent: 'menu_body', objectType: 'text' }, { name: 'menu_body_x', parent: 'menu' }] };
const m = layoutModel(lay);
ok(m.count === 3 && m.roots.length === 1 && m.roots[0].name === 'menu', 'layout roots');
ok(m.expressions.join() === 'visible' && m.templates.join() === 'panel', 'layout expressions and templates');
let depth = 0; (function w(n, d) { depth = Math.max(depth, d); n.kids.forEach((k) => w(k, d + 1)); })(m.roots[0], 1);
ok(depth >= 2, 'undefined parent parts are attached, not dropped');
// paths
ok(isTableFile('x/assets/archetypes/a.msgpack') && !isTableFile('x/assets/gui/layouts/a.json'), 'table path match');
ok(isLayoutFile('assets/gui/layouts/hud.json') && isLayoutFile('assets/gui/layouts/common/lib.json'), 'layout path match incl. common/');
ok(isShaderFile('assets/shaders/macosx/hdr.tzfx.json') && !isShaderFile('assets/shaders/macosx/hdr.vs'), 'effect path match');
// import
const kb = new KB(memoryBackend());
const fx = { name: 'hdr', parameters: { a: { type: 'float' } }, programs: { vp: {}, fp: {} }, samplers: { s0: {}, s1: {} }, techniques: { go: { programs: ['vp', 'fp'], parameters: ['a'], states: { BlendEnable: false } } } };
const r = await importGameData(kb, [
  { path: 'assets/archetypes/blocks.msgpack', bytes: table },
  { path: 'assets/gui/layouts/hud.json', bytes: enc(lay) },
  { path: 'assets/gui/layouts/common/lib.json', bytes: enc(lay) },
  { path: 'assets/shaders/macosx/hdr.tzfx.json', bytes: enc(fx) },
  { path: 'assets/archetypes/bad.msgpack', bytes: new Uint8Array([0xc1, 0xc1]) },
]);
ok(r.schemas === 1 && r.layouts === 2 && r.techniques === 1, `imported ${r.schemas}/${r.layouts}/${r.techniques}`);
ok(!!kb.getKind('layout', 'common/lib.json') && !!kb.getKind('layout', 'hud.json'), 'common layouts keep a distinguishing name');
const t = kb.getKind('technique', 'hdr');
ok(t && t.data.techniques[0].name === 'go' && t.data.samplers.length === 2, 'effect file summarised');
const r2 = await importGameData(kb, [{ path: 'assets/archetypes/blocks.msgpack', bytes: table }]);
ok(r2.schemas === 1 && kb.list('schema').length === 1, 'importing twice does not duplicate');
process.exit(process.exitCode || 0);
