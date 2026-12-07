// Kaitai Struct in the browser: the official compiler (downloaded once, ~6 MB, cached on the device), .ksy
// specs compiled to JavaScript in debug mode, and parses turned into a flat list of fields with byte ranges
// for the parse tree and the hex overlay.
import * as YAML from 'js-yaml';
import KaitaiStream from 'kaitai-struct/KaitaiStream.js';
import { unzlibSync } from 'fflate';

// `process: zlib` in a spec: inflate with fflate instead of Node's zlib (the runtime's own path needs require()).
KaitaiStream.processZlib = (buf) => unzlibSync(buf);

export const KSC_VERSION = '0.11.0';
export const KSC_URL = `https://cdn.jsdelivr.net/npm/kaitai-struct-compiler@${KSC_VERSION}/kaitai-struct-compiler.js`;

/** Evaluate a UMD module that calls define(deps, factory); deps are resolved by `resolve(name)`. */
function amd(code, resolve) {
  let out = null;
  const define = (deps, factory) => {
    const exportsObj = {};
    const args = deps.map((d) => (d === 'exports' ? exportsObj : resolve(d)));
    const r = factory(...args);
    out = deps.includes('exports') ? exportsObj : r;
  };
  define.amd = true;
  // eslint-disable-next-line no-new-func
  new Function('define', 'self', code).call({}, define, {});
  return out;
}

let compilerP = null;
/** hooks.fetchText(url) and hooks.cache {get, set} come from the userscript (manager download, IndexedDB). */
export function loadCompiler(hooks) {
  return (compilerP ||= (async () => {
    let code = hooks.cache ? await hooks.cache.get() : null;
    if (!code) {
      code = await hooks.fetchText(KSC_URL);
      if (!code || code.length < 1e6) throw new Error('the Kaitai compiler download was incomplete');
      if (hooks.cache) await hooks.cache.set(code);
    }
    const ksc = amd(code, () => null);
    if (!ksc || typeof ksc.compile !== 'function') throw new Error('the Kaitai compiler did not load');
    return ksc;
  })().catch((e) => { compilerP = null; throw e; }));
}
export function parseKsy(text) {
  let ksy;
  try { ksy = YAML.load(text); } catch (e) { throw new Error('YAML: ' + e.message.split('\n')[0]); }
  if (!ksy || typeof ksy !== 'object' || !ksy.meta?.id) throw new Error('a .ksy needs meta: {id: …}');
  return ksy;
}

const camel = (id) => id.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const className = (id) => id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join('');

/**
 * Compile a spec (and the specs it imports, looked up by `lookup(name) -> ksy text`) into a parser class.
 * Returns {Parser, id, files}. Errors carry the compiler's message.
 */
export async function compileKsy(ksc, text, lookup = () => null) {
  const ksy = parseKsy(text);
  const importer = { importYaml: (name) => { const t = lookup(name.replace(/^.*\//, '').replace(/\.ksy$/, '')); return t ? Promise.resolve(parseKsy(t)) : Promise.reject(new Error(`import "${name}": no format with that name`)); } };
  let files;
  try { files = await ksc.compile('javascript', ksy, importer, true); } catch (e) { throw new Error('Kaitai: ' + String(e?.message || e?.s$1 || e).split('\n').slice(0, 4).join(' ').trim()); }
  // imported specs are compiled separately and linked by module name
  const modules = {};
  const resolve = (dep) => {
    if (dep === 'kaitai-struct/KaitaiStream') return KaitaiStream;
    const name = dep.replace(/^\.\//, '');
    if (modules[name]) return modules[name];
    throw new Error(`unresolved import ${dep}`);
  };
  for (const imp of [].concat(ksy.meta.imports || [])) {
    const base = imp.replace(/^.*\//, '');
    const sub = await compileKsy(ksc, lookup(base) || '', lookup);
    modules[className(base)] = sub.exportsObj;
  }
  const main = files[className(ksy.meta.id) + '.js'] || Object.values(files)[0];
  const exportsObj = amd(main, resolve);
  const Parser = exportsObj[className(ksy.meta.id)];
  if (!Parser) throw new Error('the compiled parser has no class ' + className(ksy.meta.id));
  return { Parser, id: ksy.meta.id, files, exportsObj, ksy };
}

const SKIP = new Set(['_io', '_parent', '_root', '_debug', '_m_', '_raw']);
const hx = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const short = (v) => {
  if (v == null) return String(v);
  if (v instanceof Uint8Array) return v.length <= 16 ? hx(v) : `${v.length} bytes`;
  if (typeof v === 'string') return JSON.stringify(v.length > 60 ? v.slice(0, 60) + '…' : v);
  if (typeof v === 'bigint') return v.toString();
  return String(v);
};

/** The declared type of every field, by class: {ClassName: {fieldId: seq item}}, so floats, enums and sizes can be told apart from plain numbers. */
function defsOf(ksy) {
  const defs = {};
  if (!ksy?.meta?.id) return defs;
  const add = (name, def) => { const m = {}; for (const it of [].concat(def?.seq || [])) if (it?.id) m[camel(it.id)] = { ...it, _id: it.id }; for (const [k, it] of Object.entries(def?.instances || {})) m[camel(k)] = { ...it, _id: k }; defs[className(name)] = m; for (const [n, sub] of Object.entries(def?.types || {})) add(n, sub); };
  add(ksy.meta.id, ksy);
  return defs;
}
const HEXISH = /(^|_)(type|kind|flags?|mask|magic|tag|op|opcode|cmd|command|msg|bits|crc|hash|sig|signature|version)(_|$)/i;
export const UNKNOWN = /^(unk|_unk|unknown|_unknown|reserved|_reserved|rsvd|_rsvd|pad|_pad|padding|_padding|skip|_skip|unused|_unused)/i;

/** How a leaf value is shown in the parse tree: {text, num?, float?, enumName?}. */
export function display(f) {
  const v = f.raw;
  if (f.deref) return `0x${BigInt(v).toString(16)} → ${f.deref}`;
  if (f.enumLabel) return `${f.enumLabel} (${v})`;
  if (typeof v === 'number') {
    if (f.float) return Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7));
    if (Number.isInteger(v) && v >= 0 && HEXISH.test(f.key)) return '0x' + v.toString(16).toUpperCase().padStart(v > 0xffff ? 8 : v > 0xff ? 4 : 2, '0');
    return String(v);
  }
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Uint8Array) return v.length ? (v.length <= 12 ? hx(v).toUpperCase() : hx(v.subarray(0, 12)).toUpperCase() + ` … (${v.length} B)`) : '(empty)';
  return f.value;
}

/**
 * Parse bytes. Returns {ok, fields, coverage (0..1), gaps, error, root}. Each field is {path, key, depth, parent, top, start, end,
 * value, raw, decl, float, enumLabel, leaf, kids}; `top` is the index of the top-level field it belongs to (for colours), `parent`
 * the index of the field that holds it. A failed parse still returns the fields read before the error.
 * `meta.ksy` (from compileKsy) lets floats and enums show as such.
 */
export function runParser(Parser, bytes, meta = {}) {
  const io = new KaitaiStream(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes);
  const root = new Parser(io);
  let error = null;
  try { root._read(); } catch (e) { error = e?.message || String(e); }
  const defs = defsOf(meta.ksy);
  const fields = [];
  const enumOf = (name, v) => { if (!name || typeof v !== 'number') return null; let o = Parser; for (const p of String(name).split('.').slice(1)) o = o?.[p]; const l = o && o[v]; return typeof l === 'string' ? l.toLowerCase() : null; };
  const push = (o) => { fields.push(o); return fields.length - 1; };
  const walk = (obj, path, depth, seen, parent, top) => {
    if (!obj || typeof obj !== 'object' || seen.has(obj) || fields.length > 20000) return;
    seen.add(obj);
    const dbg = obj._debug || {}; const owner = defs[obj.constructor?.name] || {};
    for (const k of Object.keys(dbg)) {
      if (SKIP.has(k)) continue;
      const d = dbg[k] || {}; const v = obj[k]; const it = owner[k] || {}; const id = it._id || k;
      const off = d.ioOffset || 0;
      const start = (d.start ?? null) == null ? null : d.start + off, end = (d.end ?? null) == null ? null : d.end + off;
      const isObj = v && typeof v === 'object' && !(v instanceof Uint8Array) && !Array.isArray(v);
      const decl = typeof it.type === 'string' ? it.type : it.type ? 'switch' : it.size != null || it['size-eos'] ? 'bytes' : null;
      const float = /^f[48]/.test(decl || '');
      const here = depth === 0 ? fields.filter((x) => x.depth === 0).length : top;
      const i = push({ path: path + id, key: id, depth, parent, top: here, start, end, value: isObj ? (v.constructor?.name || 'object') : Array.isArray(v) ? `[${v.length}]` : short(v), raw: isObj || Array.isArray(v) ? undefined : v, decl, float, deref: meta.deref && /^[us]8/.test(decl || '') && !isObj && !Array.isArray(v) ? meta.deref(v) : null, enumLabel: it.enum ? enumOf(d.enumName, v) : null, leaf: !isObj && !Array.isArray(v), kids: 0 });
      if (isObj) walk(v, path + id + '.', depth + 1, seen, i, here);
      else if (Array.isArray(v)) {
        const arr = d.arr || [];
        v.slice(0, 2000).forEach((x, n) => {
          const a = arr[n] || {}; const s = a.start == null ? null : a.start + (a.ioOffset ?? off), e = a.end == null ? null : a.end + (a.ioOffset ?? off);
          const o = x && typeof x === 'object' && !(x instanceof Uint8Array);
          const j = push({ path: `${path}${id}[${n}]`, key: `${id}[${n}]`, depth: depth + 1, parent: i, top: here, start: s, end: e, value: o ? (x.constructor?.name || 'object') : short(x), raw: o ? undefined : x, decl, float, deref: meta.deref && /^[us]8/.test(decl || '') && !o ? meta.deref(x) : null, enumLabel: it.enum && !o ? enumOf(d.enumName, x) : null, leaf: !o, kids: 0 });
          if (o) walk(x, `${path}${id}[${n}].`, depth + 2, seen, j, here);
        });
      }
    }
  };
  walk(root, '', 0, new Set(), -1, -1);
  for (const f of fields) if (f.parent >= 0) fields[f.parent].kids++;
  const covered = new Uint8Array(Math.min(bytes.length, 1 << 26));
  for (const f of fields) if (f.leaf && f.start != null && f.end != null) covered.fill(1, Math.max(0, f.start), Math.min(covered.length, f.end));
  let n = 0; for (let i = 0; i < covered.length; i++) n += covered[i];
  const gaps = []; for (let i = 0; i < covered.length && gaps.length < 64;) { if (covered[i]) { i++; continue; } let j = i; while (j < covered.length && !covered[j]) j++; gaps.push({ start: i, end: j }); i = j; }
  return { ok: !error, error, fields, coverage: bytes.length ? n / bytes.length : 1, gaps, root };
}

/** Text parse tree for the agent, with the bytes nothing explains. Long arrays show their first elements. */
export function treeText(res, max = 160, bytes = null) {
  const L = []; const seen = new Map(); let skipped = 0;
  for (const f of res.fields) {
    const el = /\[(\d+)\]$/.exec(f.key);
    if (el && +el[1] >= 3) { skipped++; continue; }
    // children of a skipped element are skipped too
    let p = f.parent, drop = false; while (p >= 0) { const q = res.fields[p]; const m = /\[(\d+)\]$/.exec(q.key); if (m && +m[1] >= 3) { drop = true; break; } p = q.parent; }
    if (drop) { skipped++; continue; }
    if (L.length >= max) { skipped++; continue; }
    L.push(`${'  '.repeat(Math.min(f.depth, 8))}${f.key} = ${f.leaf ? display(f) : f.value}${f.start != null ? `  @${f.start}..${f.end}` : ''}`);
    if (!f.leaf && f.value.startsWith('[') && f.kids > 3) seen.set(f.path, f.kids);
  }
  if (skipped) L.push(`… ${skipped} more fields (later array elements are not listed)`);
  if (res.gaps?.length) L.push(`not covered by any field: ${res.gaps.slice(0, 6).map((g) => `${g.start}..${g.end} (${g.end - g.start} B${bytes ? ': ' + hx(bytes.subarray(g.start, Math.min(g.end, g.start + 12))) + (g.end - g.start > 12 ? ' …' : '') : ''})`).join(', ')}${res.gaps.length > 6 ? ', …' : ''}`);
  return L.join('\n');
}
