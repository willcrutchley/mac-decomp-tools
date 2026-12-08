// Game data and GUI layouts as they really are in the files (checked against the Steam depot's assets):
//  * archetype tables are msgpack `[records, names]`: the records use small integer keys, `names` maps each key to its
//    field name, so the file has to be read through that table before it means anything;
//  * GUI layouts are JSON `{templates, objects}`: a declarative tree (`parent` is a name, often "<object>_<part>" of a
//    template's content), each object naming a template, scope variables and expressions.
import { decodeMsgpack } from '../steam/msgpack.js';

const isNamesTable = (v) => v && typeof v === 'object' && Object.keys(v).length > 0 && Object.entries(v).every(([k, x]) => /^\d+$/.test(k) && (typeof x === 'string' || x === null));
function unintern(v, names) {
  if (Array.isArray(v)) return v.map((x) => unintern(x, names));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[names[k] ?? k] = unintern(x, names); return o; }
  return v;
}
/** Decode a data file to a plain value (json parsed, msgpack read through its key table when it has one). */
export function decodeTable(bytes, path) {
  if (/\.json$/i.test(path)) return JSON.parse(new TextDecoder().decode(bytes));
  const v = decodeMsgpack(bytes);
  if (Array.isArray(v) && v.length === 2 && isNamesTable(v[1])) return { value: unintern(v[0], v[1]), interned: Object.keys(v[1]).length };
  return v;
}
export const decoded = (r) => (r && typeof r === 'object' && 'value' in r && 'interned' in r ? r : { value: r, interned: 0 });
/** Records of a table: array elements as they are, map entries as {_key, …fields}. */
export function rowsOf(value) {
  if (Array.isArray(value)) return value.map((x, i) => (x && typeof x === 'object' && !Array.isArray(x) ? x : { _key: i, value: x }));
  if (value && typeof value === 'object') return Object.entries(value).map(([k, x]) => (x && typeof x === 'object' && !Array.isArray(x) ? { _key: k, ...x } : { _key: k, value: x }));
  return [{ value }];
}
const ty = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'map' : typeof v === 'number' ? (Number.isInteger(v) ? (v < 0 ? 'int' : v < 256 ? 'uint8' : v < 65536 ? 'uint16' : 'uint32') : 'float') : typeof v);
const order = ['uint8', 'uint16', 'uint32', 'int', 'float'];
/** Fields seen across records: type (widest), how many records have it, number range, a sample, whether it behaves as a key. */
export function inferSchema(rows) {
  const f = new Map();
  for (const r of rows) for (const [k, v] of Object.entries(r)) {
    if (k === '_key') continue;
    const e = f.get(k) || { name: k, n: 0, types: new Set(), min: Infinity, max: -Infinity, sample: undefined, vals: new Set() };
    e.n++; e.types.add(ty(v));
    if (typeof v === 'number') { e.min = Math.min(e.min, v); e.max = Math.max(e.max, v); }
    if (e.sample === undefined && v !== '' && v !== null && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) e.sample = v;
    if (e.vals.size < 400 && (typeof v === 'string' || typeof v === 'number')) e.vals.add(v);
    f.set(k, e);
  }
  const total = rows.length || 1;
  return [...f.values()].map((e) => {
    const ts = [...e.types]; const nums = ts.filter((t) => order.includes(t));
    const type = nums.length === ts.length && nums.length ? order[Math.max(...nums.map((t) => order.indexOf(t)))] : ts.length === 1 ? ts[0] : ts.filter((t) => t !== 'null').join('|') || 'null';
    return { name: e.name, type, present: e.n, of: total, min: Number.isFinite(e.min) ? e.min : null, max: Number.isFinite(e.max) ? e.max : null, sample: e.sample, unique: e.vals.size === e.n && e.n === total && e.n > 3 };
  });
}
const nf = (v) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(3))));
export const fieldNote = (f) => [f.sample !== undefined && typeof f.sample === 'string' ? `e.g. ${f.sample.slice(0, 24)}` : '', f.min != null && f.min !== f.max ? `${nf(f.min)}–${nf(f.max)}` : f.min != null ? `always ${nf(f.min)}` : '', f.unique ? 'unique' : '', f.present < f.of ? `in ${Math.round((100 * f.present) / f.of)}% of records` : ''].filter(Boolean).join(' · ');

/** A layout file as a tree of its objects. Parents are names; one that names no object is a part of a template ("<obj>_menu"). */
export function layoutModel(json) {
  const objs = Array.isArray(json?.objects) ? json.objects : [];
  const byName = new Map(objs.map((o, i) => [o.name, { ...o, i }]));
  const nodes = new Map(); const get = (name, real) => { if (!nodes.has(name)) nodes.set(name, { name, real: !!real, o: real || null, kids: [] }); return nodes.get(name); };
  for (const o of objs) get(o.name, byName.get(o.name));
  const roots = [];
  for (const o of objs) { const n = get(o.name); if (o.parent) get(o.parent).kids.push(n); else roots.push(n); }
  // a part nobody defines hangs under whichever object name it starts with
  for (const n of [...nodes.values()]) if (!n.real) { const base = [...byName.keys()].filter((b) => n.name.startsWith(b + '_')).sort((a, b) => b.length - a.length)[0]; if (base) nodes.get(base).kids.push(n); else roots.push(n); }
  const seen = new Set(); const prune = (n) => { if (seen.has(n)) return null; seen.add(n); n.kids = n.kids.map(prune).filter(Boolean); return n; };
  const tops = roots.map(prune).filter(Boolean);
  const exprs = new Set(objs.flatMap((o) => o.expressions || []));
  const tpls = new Set(objs.map((o) => o.template).filter(Boolean));
  const defined = Object.keys(json?.templates || {});
  return { roots: tops, count: objs.length, expressions: [...exprs].sort(), templates: [...tpls].sort(), defined, objects: objs };
}
const kindOf = (o) => (o ? (o.template || o.objectType || o.xtemplate || 'object') : 'part');
export { kindOf as layoutKind };

const TABLE_RE = /(^|\/)assets\/(archetypes|blocks|atlas|controls)\/[^/]+\.(json|msgpack)$/i;
const LAYOUT_RE = /(^|\/)assets\/gui\/layouts\/(common\/)?[^/]+\.json$/i;
const SHADER_RE = /(^|\/)assets\/shaders\/[^/]+\/[^/]+\.tzfx\.json$/i;
export const isShaderFile = (p) => SHADER_RE.test(p);
export const isTableFile = (p) => TABLE_RE.test(p);
export const isLayoutFile = (p) => LAYOUT_RE.test(p);
/**
 * Make catalogue entries from downloaded files: a `schema` per data table (fields inferred from its records) and a `layout`
 * per GUI layout. files: [{path, bytes}], readersOf(path) → function names whose code mentions the file by name.
 * Entries the agent wrote are left alone.
 */
export async function importGameData(kb, files, { readersOf = () => [], screenOf = () => null, onProgress = () => {} } = {}) {
  await kb.load(); const counts = { schemas: 0, layouts: 0, failed: [] };
  let i = 0;
  for (const f of files) {
    onProgress(`Reading ${f.path.split('/').pop()}…`, ++i / files.length);
    const name = /\/layouts\/common\//i.test(f.path) ? 'common/' + f.path.split('/').pop() : f.path.split('/').pop();
    try {
      if (TABLE_RE.test(f.path)) {
        const ex = kb.getKind('schema', name); if (ex && ex.by !== 'import') continue;
        const d = decoded(decodeTable(f.bytes, f.path)); const rows = rowsOf(d.value); const fields = inferSchema(rows);
        const properties = Object.fromEntries(fields.slice(0, 400).map((x) => [x.name, { type: x.type, description: fieldNote(x) }]));
        await kb.put({ kind: 'schema', name, data: { asset: f.path.replace(/^.*?(assets\/)/, '$1'), records: rows.length, fields: fields.length, interned: d.interned || 0, inferred: true, readers: readersOf(f.path), schema: { type: 'array', items: { title: 'Record', properties } } }, evidence: [], warnings: [] }, { by: 'import' });
        counts.schemas++;
      } else if (SHADER_RE.test(f.path)) {
        const tn = name.replace(/\.tzfx\.json$/, ''); const ex = kb.getKind('technique', tn); if (ex && ex.by !== 'import') continue;
        const j = JSON.parse(new TextDecoder().decode(f.bytes));
        const techniques = Object.entries(j.techniques || {}).map(([n, t]) => ({ name: n, programs: t.programs || [], parameters: (t.parameters || []).length, states: t.states || {} }));
        await kb.put({ kind: 'technique', name: tn, data: { asset: f.path.replace(/^.*?(assets\/)/, '$1'), techniques, samplers: Object.keys(j.samplers || {}), programs: Object.keys(j.programs || {}), parameters: Object.keys(j.parameters || {}).length, bytes: f.bytes.length }, evidence: [], warnings: [] }, { by: 'import' });
        counts.techniques = (counts.techniques || 0) + 1;
      } else if (LAYOUT_RE.test(f.path)) {
        const ex = kb.getKind('layout', name); if (ex && ex.by !== 'import') continue;
        const m = layoutModel(JSON.parse(new TextDecoder().decode(f.bytes)));
        await kb.put({ kind: 'layout', name, data: { asset: f.path.replace(/^.*?(assets\/)/, '$1'), elements: [], objects: m.count, templates: m.templates, expressions: m.expressions, screen: screenOf(name) }, evidence: [], warnings: [] }, { by: 'import' });
        counts.layouts++;
      }
    } catch (e) { counts.failed.push(`${name}: ${e.message}`); }
    if (i % 12 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return counts;
}
