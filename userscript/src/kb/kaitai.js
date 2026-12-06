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
export function setCompiler(ksc) { compilerP = Promise.resolve(ksc); }

export function parseKsy(text) {
  let ksy;
  try { ksy = YAML.load(text); } catch (e) { throw new Error('YAML: ' + e.message.split('\n')[0]); }
  if (!ksy || typeof ksy !== 'object' || !ksy.meta?.id) throw new Error('a .ksy needs meta: {id: …}');
  return ksy;
}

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
  return { Parser, id: ksy.meta.id, files, exportsObj };
}

const SKIP = new Set(['_io', '_parent', '_root', '_debug', '_m_', '_raw']);
const short = (v) => {
  if (v == null) return String(v);
  if (v instanceof Uint8Array) return v.length <= 16 ? [...v].map((b) => b.toString(16).padStart(2, '0')).join(' ') : `${v.length} bytes`;
  if (typeof v === 'string') return JSON.stringify(v.length > 60 ? v.slice(0, 60) + '…' : v);
  if (typeof v === 'bigint') return v.toString();
  return String(v);
};

/**
 * Parse bytes. Returns {ok, fields:[{path, depth, start, end, value, leaf}], coverage (0..1), error, root}.
 * A failed parse still returns the fields read before the error.
 */
export function runParser(Parser, bytes) {
  const io = new KaitaiStream(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes);
  const root = new Parser(io);
  let error = null;
  try { root._read(); } catch (e) { error = e?.message || String(e); }
  const fields = [];
  const walk = (obj, path, depth, seen) => {
    if (!obj || typeof obj !== 'object' || seen.has(obj) || fields.length > 20000) return;
    seen.add(obj);
    const dbg = obj._debug || {};
    for (const k of Object.keys(dbg)) {
      if (SKIP.has(k)) continue;
      const d = dbg[k] || {}; const v = obj[k];
      const off = d.ioOffset || 0;
      const start = (d.start ?? null) == null ? null : d.start + off, end = (d.end ?? null) == null ? null : d.end + off;
      const isObj = v && typeof v === 'object' && !(v instanceof Uint8Array) && !Array.isArray(v);
      fields.push({ path: path + k, depth, start, end, value: isObj ? (v.constructor?.name || 'object') : Array.isArray(v) ? `[${v.length}]` : short(v), leaf: !isObj && !Array.isArray(v) });
      if (isObj) walk(v, path + k + '.', depth + 1, seen);
      else if (Array.isArray(v)) {
        const arr = d.arr || [];
        v.slice(0, 2000).forEach((x, i) => {
          const a = arr[i] || {}; const s = a.start == null ? null : a.start + (a.ioOffset ?? off), e = a.end == null ? null : a.end + (a.ioOffset ?? off);
          const o = x && typeof x === 'object' && !(x instanceof Uint8Array);
          fields.push({ path: `${path}${k}[${i}]`, depth: depth + 1, start: s, end: e, value: o ? (x.constructor?.name || 'object') : short(x), leaf: !o });
          if (o) walk(x, `${path}${k}[${i}].`, depth + 2, seen);
        });
      }
    }
  };
  walk(root, '', 0, new Set());
  const covered = new Uint8Array(Math.min(bytes.length, 1 << 26));
  for (const f of fields) if (f.leaf && f.start != null && f.end != null) covered.fill(1, Math.max(0, f.start), Math.min(covered.length, f.end));
  let n = 0; for (let i = 0; i < covered.length; i++) n += covered[i];
  return { ok: !error, error, fields, coverage: bytes.length ? n / bytes.length : 1, root };
}

/** Text parse tree for the agent. */
export function treeText(res, max = 160) {
  const L = res.fields.slice(0, max).map((f) => `${'  '.repeat(Math.min(f.depth, 8))}${f.path.split('.').pop()} = ${f.value}${f.start != null ? `  @${f.start}..${f.end}` : ''}`);
  if (res.fields.length > max) L.push(`… ${res.fields.length - max} more fields`);
  return L.join('\n');
}
