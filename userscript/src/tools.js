import { expandSweep, sweepEffects } from './wb/sweep.js';
// Execute dc commands against the engine and the project. Each returns {output, summary, data}.
import { inlineNamesOf, inlineStrings, fieldsFromInlineNames } from './inlinestrings.js';
import { disasmLine, expandArgs } from './compact.js';
import { INTERNAL_TOOLS as TOOLS } from './protocol.js';
import { senders, commandCode, systemOrder } from './protomap.js';
import { threadEntries } from './threadmap.js';
import { renderTargetOwners } from './rendermap.js';
import { FingerprintIndex, lastName } from '../../engine/src/fingerprint.js';
import { permute } from '../../engine/src/permute.js';
import { frameReport, layoutReport, irNameAll, climb, structure as structOf } from '../../engine/src/lab.js';
import { parseSweep } from './wb/sweep.js';
import { slicer } from '../../engine/src/yieldnow.js';
import { inferFieldTypes, inferFieldTypesAsync, fieldTypesOf, sizesFromRuns, prototype } from '../../engine/src/typeflow.js';
import { atlasText, depsText, callTreeText, flowText, hotText, glossaryText, tourText, familyOf, vtableMatrixText, fieldMapText, cfgText, wireText, mdDoc } from './doctools.js';
import { kvGet, kvSet, kvDel } from './store.js';
import { PAGER } from './protocol.js';
import { LIBS, libById, classifyAll, classify, CATEGORY, libManifest, libReproduced, LIB_INCLUDE, libHeaderIndex, COMPILERS } from './libs.js';
import { interfaceFor, protocolFor } from '../../engine/src/objc.js';
import { ClassDB, buildClasses, parseFunctionName, stripTemplateArgs } from '../../engine/src/classes.js';
import { fetchLibSource, libSourceGet, libSourceState } from './assets.js';
import { makeAssetTools } from './steam/assettools.js';
import { makeKbTools } from './kb/tools.js';

const hex = (n) => '0x' + n.toString(16);
const pct = (r) => (r * 100).toFixed(1) + '%';

export function makeTools(ctx) {
  /** Headers of every bundled library the code #includes (downloading it on first use), with the
   *  include paths the game's own build used, e.g. <openssl/ssl.h>, "imgui.h", <json/json.h>. */
  async function libHeadersFor(texts) {
    const idx = libHeaderIndex(), want = new Set();
    for (const t of texts) for (const m of String(t || '').matchAll(/^\s*#\s*(?:include|import)\s*[<"]([^>"]+)[>"]/gm)) { const id = idx.get(m[1].trim()); if (id) want.add(id); }
    for (const id of [...want]) for (const d of libById(id)?.deps || []) if (LIB_INCLUDE[d]) want.add(d);
    const headers = {}, extra = [], used = [];
    for (const id of want) {
      let src = await libSourceGet(id);
      if (!src) { const l = libById(id); if (!l) continue; ctx.onProgress?.(`Downloading ${l.name} for its headers…`, 0.1); await fetchLibSource(l, ctx.onProgress); src = await libSourceGet(id); }
      if (!src) continue;
      used.push(id);
      for (const [p, text] of Object.entries(src)) if (/\.(h|hpp|inl|inc|def)$/i.test(p)) headers[`lib/${id}/${p}`] = text;
      for (const [to, from] of Object.entries(libById(id)?.aliases || {})) if (src[from] != null && !src[to]) headers[`lib/${id}/${to}`] = src[from];
      for (const d of LIB_INCLUDE[id]) extra.push('-I', `/proj/include/lib/${id}${d ? '/' + d : ''}`);
    }
    return { headers, extra, used };
  }

  // ctx: {engine, project, save(), onProgress(label, f)}
  const T = () => {
    if (!ctx.engine?.target) throw new Error('No binary loaded on the device yet (DC → More → Settings → Load binary).');
    return ctx.engine.target;
  };
  // Which library each function belongs to (computed once per loaded binary).
  const libTags = () => {
    const t = T();
    if (!t.libTags && /libsteam_api\.dylib$/.test(t.m.id || '')) t.libTags = new Map(t.functions.map((f) => [f.name, 'steamworks']));
    return (t.libTags ||= classifyAll(t.functions));
  };
  const libOf = (f) => libTags().get(f.name) || null;
  /** The name index find() uses, built in steps after the class model so the first lookup is instant. */
  const prewarmNames = async (t) => {
    if (t.shortMap) return; const step = slicer(); const m = new Map(); const add = (k, f) => { let a = m.get(k); if (!a) m.set(k, (a = [])); if (a[a.length - 1] !== f) a.push(f); };
    for (const f of t.functions) { if (f.pretty) { const s = f.pretty.replace(/\(.*$/, ''); add(s, f); const n = s.replace(/^turbulenz::boundless::/, ''); if (n !== s) add(n, f); const parts = n.split('::'); if (parts.length > 2) add(parts.slice(-2).join('::'), f); } const p = step(); if (p) await p; }
    if (!t.shortMap) t.shortMap = m;
  };
  const CDB = async () => {
    const t = T();
    if (t.classDB) return t.classDB;
    return (t.classBuilding ||= (async () => {
      // kept on the device once built (Maps and plain objects clone into IndexedDB as they are)
      const key = 'cdb1:' + (t.sha || ctx.project.binary?.sha);
      const stored = await kvGet(key).catch(() => null);
      if (stored?.classes instanceof Map) t.classDB = new ClassDB(t, stored.classes, stored.templates, stored.vmeth);
      else {
        ctx.onProgress?.('Building the class model…', 0.1);
        t.classDB = await buildClasses(t, (names) => ctx.engine.demangle(names), (l, f) => ctx.onProgress?.(l, f));
        ctx.onProgress?.('', 1);
        kvSet(key, { classes: t.classDB.classes, templates: t.classDB.templates, vmeth: t.classDB.vmeth }).catch((e) => console.warn('[DC] class model not kept', e));
      }
      await prewarmNames(t);
      return t.classDB;
    })());
  };
  /** How an image was built. The game dylib: -O3 Objective-C++. The launcher executable: Xcode's Release default -Os
   * (found by matching SolidView: 10 of 10 methods identical at -Os, none at -O3). The project can override it (`image <name> opt=…`). */
  const imageProfile = (t) => {
    const saved = (ctx.project.imageFlags || {})[t.imageName || 'main'] || {};
    const dflt = t.m.filetype === 2 ? { opt: '-Os', lang: 'objective-c++' } : { opt: '-O3', lang: 'objective-c++' };
    return { ...dflt, ...saved };
  };
  const isGame = (f) => !libOf(f);
  const gameTotal = () => T().functions.filter(isGame).length;
  const statusOf = (f) => {
    const s = ctx.project.fns[f.name];
    return s?.status === 'matched' ? 'MATCHED' : s?.status === 'attempted' ? `attempted ${pct(s.best || 0)}` : '';
  };
  const line = (f) => `${hex(f.addr)}  ${String(f.size).padStart(5)} B  ${f.pretty || f.name}${libOf(f) ? '  {' + libOf(f) + '}' : ''}${statusOf(f) ? '  [' + statusOf(f) + ']' : ''}`;


  // ---- translation units: the linker lays each .o out contiguously in link order, and clang emits a
  // file's static initialiser (__GLOBAL__sub_I_<file>) after all of that file's functions ----
  function sourcePaths() {
    const t = T(), c = t.cstring; if (!c) return [];
    const u8 = t.m.u8, out = [], dec = new TextDecoder();
    for (let i = c.offset, s = i; i < c.offset + c.size; i++) {
      if (u8[i]) continue;
      if (i - s > 3) { const str = dec.decode(u8.subarray(s, i)); if (/[\w.-]+\.(cpp|cc|mm|m|c|h|hpp|inl)\b/.test(str) && str.length < 400) out.push(str); }
      s = i + 1;
    }
    return out;
  }
  function tuMap() {
    const t = T();
    if (t.tuCache) return t.tuCache;
    const order = t.functions.map((f, k) => k).sort((a, b) => t.functions[a].addr - t.functions[b].addr);
    const tus = []; let cur = [];
    for (const k of order) {
      cur.push(k);
      const m = /^__GLOBAL__sub_I_(.+)$/.exec(t.functions[k].name);
      if (m) { tus.push({ file: m[1], fns: cur }); cur = []; }
    }
    if (cur.length) tus.push({ file: '(after the last static initialiser)', fns: cur });
    const paths = sourcePaths(), byFn = new Map();
    for (const tu of tus) {
      const fs = tu.fns.map((k) => t.functions[k]);
      tu.game = fs.filter((f) => isGame(f) && !t.weakNames.has(f.name) && !/^__GLOBAL__sub_I_/.test(f.name));
      tu.inline = fs.filter((f) => isGame(f) && t.weakNames.has(f.name));
      tu.kind = tu.game.length ? 'game' : (libOf(fs[fs.length - 1]) || 'other');
      tu.start = fs[0].addr; tu.end = fs[fs.length - 1].addr + fs[fs.length - 1].size;
      tu.path = paths.find((p) => p.endsWith('/' + tu.file)) || null;
      for (const k of tu.fns) byFn.set(k, tu);
    }
    return (t.tuCache = { tus, byFn, paths });
  }

  // ---- algorithms that run on the device and feed the agent without being asked
  const gameFns = () => { const tm = tuMap(); return tm.tus.filter((u) => u.kind === 'game').flatMap((u) => u.game); };
  const prettyOf = (n) => T().pretty(n) || n;
  // built once, in chunks so the page stays responsive; concurrent callers share the build
  const FPX = async () => {
    const t = T(); if (t.fpIndex) return t.fpIndex;
    return (t.fpBuilding ||= (async () => {
      // kept on the device once built: a later session loads it in a moment
      const key = 'fpx2:' + (t.sha || ctx.project.binary?.sha); const fns = gameFns(); kvDel('fpx1:' + (t.sha || ctx.project.binary?.sha)).catch(() => {}); // the old, larger format
      const stored = await kvGet(key).catch(() => null); const ix = stored && FingerprintIndex.fromStore(fns, stored);
      if (ix) { t.fpIndex = ix; return ix; }
      ctx.onProgress?.('Fingerprinting game functions…', 0.05);
      t.fpIndex = await new FingerprintIndex().buildAsync(fns, (f) => t.disasm(f), prettyOf, (x) => ctx.onProgress?.('Fingerprinting game functions…', x));
      kvSet(key, t.fpIndex.toStore()).catch(() => {});
      ctx.onProgress?.('', 1); return t.fpIndex;
    })());
  };
  /** Field types for one class: the whole binary's votes when they exist, else from that class's own methods (fast). */
  const TYPES_FOR = async (cls) => {
    const t = T(); if (t.fieldVotes) return t.fieldVotes;
    const db = await CDB(); const c = db.classes.get(cls); if (!c) return new Map();
    const key = 'votesFor:' + cls; (t.votesFor ||= new Map());
    if (!t.votesFor.has(key)) { const fns = c.methods.map((m) => t.fnByName.get(m.fn)).filter(Boolean); t.votesFor.set(key, inferFieldTypes(fns, (f) => t.disasm(f), prettyOf, isClassOf(db))); if (t.votesFor.size > 60) t.votesFor.delete(t.votesFor.keys().next().value); }
    return t.votesFor.get(key);
  };
  const isClassOf = (db) => (q) => { if (!q || !db.classes.has(q)) return false; const parts = q.split('::'); const last = parts[parts.length - 1] || ''; return /^[A-Z~]/.test(last) || last.includes('<'); };
  const TYPES = async () => {
    const t = T(); if (t.fieldVotes) return t.fieldVotes;
    const db = await CDB();
    const isClass = (q) => { if (!q || !db.classes.has(q)) return false; const parts = q.split('::'); const last = parts[parts.length - 1] || ''; return /^[A-Z~]/.test(last) || last.includes('<'); };
    if (t.typesBuilding) { await t.typesBuilding; return t.fieldVotes; }
    // computed once per binary and kept on the device
    const key = 'fieldVotes1:' + (t.sha || ctx.project.binary?.sha);
    t.typesBuilding = (async () => {
      const cached = await kvGet(key).catch(() => null);
      if (cached) { t.fieldVotes = new Map(cached.map(([k, m]) => [k, new Map(m.map(([ty, n, where]) => [ty, { n, where }]))])); return; }
      ctx.onProgress?.('Reading field types from call prototypes…', 0.3);
      t.fieldVotes = await inferFieldTypesAsync(gameFns(), (f) => t.disasm(f), prettyOf, isClass);
      kvSet(key, [...t.fieldVotes].map(([k, m]) => [k, [...m].map(([ty, e]) => [ty, e.n, e.where])])).catch(() => {});
    })();
    await t.typesBuilding; t.typesBuilding = null;
    ctx.onProgress?.('', 1);
    return t.fieldVotes;
  };
  const isMatched = (f) => ctx.project.fns[f.name]?.status === 'matched';
  const shortName = (p) => (p || '').replace(/\(.*$/, '').replace(/turbulenz::boundless::/g, '');
  /** What the harness found about one function: identical twins, lookalikes (matched ones with their source), idioms, field types. */
  async function harnessNotes(f, { brief = false } = {}) {
    const t = T(), out = [];
    let ix; try { ix = await FPX(); } catch { return out; }
    const tw = ix.twins(f);
    if (tw.length) out.push(`same code as ${tw.length} other function${tw.length === 1 ? '' : 's'}: ${tw.slice(0, 4).map((g) => shortName(g.pretty) + (isMatched(g) ? ' ✓' : '')).join(', ')}${tw.length > 4 ? ', …' : ''}`);
    const nn = ix.near(f, { min: 0.6, limit: 6 }).filter((r) => !tw.includes(r.fn));
    if (nn.length) out.push('looks like: ' + nn.map((r) => `${shortName(r.fn.pretty)} ${Math.round(r.sim * 100)}%${isMatched(r.fn) ? ' ✓' : ''}`).join(', '));
    const src = [...tw, ...nn.map((r) => r.fn)].find(isMatched);
    if (src && !brief) { const s = (ctx.project.fns[src.name].source || '').split('\n'); out.push(`matched source of ${shortName(src.pretty)} (start here):\n` + s.slice(0, 14).map((l) => '  ' + l).join('\n') + (s.length > 14 ? `\n  … ${s.length - 14} more lines (\`source ${src.name}\`)` : '')); }
    const id = ix.idiomsIn(f, (g) => t.disasm(g), prettyOf).slice(0, brief ? 2 : 4);
    if (id.length) out.push('common blocks here: ' + id.map((x) => `${x.key.split(' ; ').slice(-1)[0].replace(/^call /, '→ ')} (${x.len} ins at +0x${x.at[0].toString(16)}, seen in ${x.fns} functions)`).join('; '));
    const me = prototype(f.pretty);
    if (me) { try { const v = await TYPES(); const ft = fieldTypesOf(v, me.qual); if (ft.length) {
      const used = new Set(t.disasm(f).flatMap((i) => [...(i.text.matchAll(/\[\w+\+0x([0-9a-f]+)\]/g))].map((m) => parseInt(m[1], 16))));
      const mine = ft.filter((x) => used.has(x.off)); if (mine.length) out.push('field types (from call prototypes): ' + mine.slice(0, 10).map((x) => `+0x${x.off.toString(16)} ${x.type}`).join(', '));
    } } catch {} }
    return out;
  }

  function ensureXrefs() { const t = T(); if (t.xrefs?.data && t.xrefs.taken) return Promise.resolve(t.xrefs); return (t.xrefsBuilding ||= ensureXrefs0().finally(() => { t.xrefsBuilding = null; })); }
  async function ensureXrefs0() {
    const t = T();
    if (t.xrefs?.data && t.xrefs.taken) return t.xrefs; // (an index without globals is from an older build: redo it)
    const key = "xrefs4:" + (t.sha || ctx.project.binary?.sha);
    const cached = await kvGet(key);
    if (cached) { t.xrefs = cached; return cached; }
    ctx.onProgress?.('Indexing calls and strings (once)…', 0);
    // Yield between chunks so the page stays responsive.
    const fns = t.functions, callers = new Map(), strings = new Map(), data = new Map(), taken = new Map(); const xstep = slicer();
    for (let k = 0; k < fns.length; k++) {
      for (const i of t.disasm(fns[k])) {
        if (!i.ref) continue;
        const n = i.ref.norm;
        if (n.startsWith('str:')) { const s = n.slice(4); if (!strings.has(s)) strings.set(s, new Set()); strings.get(s).add(k); }
        else if (n.startsWith('sel:') || /^(call|jmp)\b/.test(i.text)) { if (!callers.has(n)) callers.set(n, new Set()); callers.get(n).add(k); }
        else if (t.fnByName.has(n)) { if (!taken.has(n)) taken.set(n, new Set()); taken.get(n).add(k); } // a function's address used, not called: a handler registered, a table, a callback
        else if (!i.ref.import && !n.startsWith('cls:')) { if (!data.has(n)) data.set(n, new Set()); data.get(n).add(k); } // globals: who reads, writes or takes their address
      }
      { const p = xstep(); if (p) { ctx.onProgress?.('Indexing calls and strings (once)…', k / fns.length); await p; } }
    }
    const x = { callers: {}, strings: {}, data: {}, taken: {} };
    for (const [n, s] of callers) x.callers[n] = [...s];
    for (const [n, s] of data) x.data[n] = [...s];
    for (const [n, s] of taken) x.taken[n] = [...s];
    for (const [n, s] of strings) x.strings[n] = [...s];
    t.xrefs = x;
    await kvSet(key, x);
    ctx.onProgress?.('', 1);
    return x;
  }

  /** Demangled names of symbols (data or code), cached per image. */
  async function demangleSyms(names) {
    const t = T(); const c = (t.symPretty ||= new Map());
    const need = [...new Set(names)].filter((n) => !c.has(n));
    for (let i = 0; i < need.length; i += 4000) {
      const part = need.slice(i, i + 4000); const out = await ctx.engine.demangle(part);
      part.forEach((n, j) => c.set(n, out[j] && out[j] !== n ? out[j] : n.replace(/^_/, '')));
    }
    return c;
  }
  const short = (s, n = 140) => (s.length > n ? s.slice(0, n) + '…' : s);
  /** How an instruction uses a symbol: 'write' (it is the memory destination), 'address' (lea), or 'read'. */
  const useOf = (text, sym) => {
    const m = /^(\S+)\s+(.*)$/.exec(text); if (!m) return 'read';
    const [, mn, ops] = m; if (/^lea$/.test(mn)) return 'address';
    const first = ops.split(/,(?![^[]*\])/)[0];
    return first.includes('[') && first.includes(sym) && !/^(cmp|test|push|call|jmp|bt|ucomis|comis)/.test(mn) ? 'write' : 'read';
  };
  /** A global (data symbol) by mangled or demangled name: exact first, then a substring. */
  async function findData(q) {
    const x = await ensureXrefs(); const keys = Object.keys(x.data || {});
    if (!keys.length) return { exact: null, hits: [] };
    const pm = await demangleSyms(keys); q = q.replace(/^data:/, '').trim();
    const exact = keys.find((k) => k === q || k === '_' + q || k === '__' + q || pm.get(k) === q) || keys.filter((k) => (pm.get(k) || '').endsWith('::' + q)).sort((a, b) => pm.get(a).length - pm.get(b).length)[0] || null;
    const hits = exact ? [exact] : keys.filter((k) => (pm.get(k) || k).includes(q)).slice(0, 30);
    return { exact, hits, pm, x };
  }

  async function disasmGrep(t, f, ins, pattern, around) {
    const pm = await demangleSyms(ins.filter((i) => i.ref && !i.ref.norm.startsWith('str:')).map((i) => i.ref.norm));
    const pretty = (i) => (i.ref && pm.get(i.ref.norm) && pm.get(i.ref.norm) !== i.ref.norm.replace(/^_/, '') ? '   ; ' + short(pm.get(i.ref.norm)) : '');
    // a pattern written "quoted" or /slashed/ means the text inside
    pattern = pattern.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').replace(/^\/(.*)\/i?$/, '$1');
    let re; try { re = new RegExp(pattern, 'i'); } catch { re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
    const hits = []; ins.forEach((i, k) => { if (re.test(i.text) || re.test(pretty(i))) hits.push(k); });
    const hit = new Set(hits);
    const show = new Set();
    for (const k of hits.slice(0, 80)) {
      for (let j = Math.max(0, k - around); j <= k; j++) show.add(j);
      // after a call, two lines (where its result goes); after anything else, up to the call it feeds (5 at most)
      const after = /^(call|jmp)\b/.test(ins[k].text) ? 2 : 5;
      for (let j = k + 1; j < ins.length && j <= k + after; j++) { show.add(j); if (/^(call|jmp|ret)\b/.test(ins[j].text)) break; }
    }
    const out = []; let last = -2;
    for (const k of [...show].sort((a, b) => a - b)) {
      if (k !== last + 1 && last !== -2) out.push('   …');
      const i = ins[k];
      // names demangled in place (calls as Class::method, globals by name); a data reference says how it is used
      const line = disasmLine(t, i.text, pm);
      const tag = hit.has(k) && i.ref && !/^(call|jmp)\b/.test(i.text) && !i.ref.norm.startsWith('str:') ? ' <' + useOf(i.text, i.ref.norm) + '>' : '';
      const note = line === i.text ? pretty(i) : '';
      out.push(`${('+' + i.off.toString(16)).padStart(6)}${hit.has(k) ? '*' : ' '} ${line}${note}${tag}`); last = k;
    }
    if (!hits.length) {
      // say what it does call, so the next pattern can be one that is there
      const calls = new Map(); for (const i of ins) if (/^(call|jmp)\b/.test(i.text) && i.ref) { const n = pm.get(i.ref.norm) || i.ref.norm; calls.set(n, (calls.get(n) || 0) + 1); }
      const list = [...calls].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([n, k]) => `  ${k}× ${short(n, 160)}`);
      return { output: `${f.pretty || f.name}  (${ins.length} instructions)\nNo instruction matches /${pattern}/ (tested against each instruction and the demangled name of what it calls or references; case-insensitive regex, written without quotes).${list.length ? `\nWhat it calls (${calls.size} distinct):\n${list.join('\n')}` : ''}`, summary: '0 matches', data: { fn: f.name } };
    }
    return { output: `${f.pretty || f.name}  (${ins.length} instructions)\n${hits.length} instruction${hits.length === 1 ? '' : 's'} match /${pattern}/ (* marks them; ${around} before each, and after it up to the call it feeds or 2 after a call${hits.length > 80 ? '; first 80' : ''}):\n` + (out.join('\n') || '   (none)'), summary: `${hits.length} matches`, data: { fn: f.name } };
  }
  /** Where a global lives and, if the binary holds its initial bytes, what they are. */
  function dataValue(t, key) {
    const d = t.byName?.get(key); if (!d) return 'not defined in this image (imported)';
    const sect = t.m.sections.find((x) => d.addr >= x.addr && d.addr < x.addr + x.size);
    const i = t.defined.indexOf(d); const next = t.defined.slice(i + 1).find((x) => x.addr > d.addr);
    const size = Math.min(32, (next && sect && next.addr <= sect.addr + sect.size ? next.addr : (sect ? sect.addr + sect.size : d.addr + 8)) - d.addr);
    const where = `at ${hex(d.addr)} in ${sect ? sect.segname + ',' + sect.sectname : '?'}${size > 0 ? `, ${size} byte${size === 1 ? '' : 's'} before the next symbol` : ''}`;
    if (!sect || [0x1, 0xc, 0x12].includes(sect.type)) return where + '; zero-filled at load (its value is set at run time: see the writers below)';
    const off = sect.offset + (d.addr - sect.addr), b = t.m.u8.subarray(off, off + Math.max(1, size));
    const dv = new DataView(b.buffer, b.byteOffset, b.length);
    const as = [b.length >= 4 ? 'int32 ' + dv.getInt32(0, true) : null, b.length >= 2 ? 'uint16 ' + dv.getUint16(0, true) : null, 'uint8 ' + b[0], b.length >= 8 ? 'int64 ' + dv.getBigInt64(0, true) : null, b.length >= 4 ? 'float ' + +dv.getFloat32(0, true).toPrecision(7) : null].filter(Boolean);
    return `${where}\ninitial bytes: ${[...b].map((x) => x.toString(16).padStart(2, '0')).join(' ')}   (as ${as.join(', ')})`;
  }
  function dataXrefs(t, key, pm, x) {
    const users = (x.data[key] || []).map((k) => t.functions[k]);
    const rows = users.map((f) => {
      const ins = t.disasm(f); const uses = [];
      ins.forEach((i, k) => { if (i.ref?.norm === key) uses.push({ k, use: useOf(i.text, key) }); });
      return { f, ins, uses, writes: uses.filter((u) => u.use === 'write').length };
    }).sort((a, b) => b.writes - a.writes);
    const name = pm.get(key) || key;
    const out = [`${name}${name !== key ? '  (' + key + ')' : ''}`, dataValue(t, key), `referenced by ${users.length} function${users.length === 1 ? '' : 's'}; ${rows.filter((r) => r.writes).length} write it.`, ''];
    for (const r of rows.slice(0, 30)) {
      out.push(`${r.writes ? 'WRITES ' : ''}${line(r.f)}`);
      for (const u of r.uses.slice(0, 6)) {
        const from = u.use === 'write' ? Math.max(0, u.k - 2) : u.k;
        for (let j = from; j <= u.k; j++) out.push(`    ${('+' + r.ins[j].off.toString(16)).padStart(6)}  ${r.ins[j].text}${j === u.k ? '   <' + u.use + '>' : ''}`);
        if (u.use === 'address') { const c = r.ins.slice(u.k + 1, u.k + 6).find((i) => /^call\b/.test(i.text)); if (c) out.push(`    ${('+' + c.off.toString(16)).padStart(6)}  ${short(pm.get(c.ref?.norm) || c.text)}   <passed to>`); }
      }
      if (r.uses.length > 6) out.push(`    … ${r.uses.length - 6} more uses`);
    }
    if (rows.length > 30) out.push(`… ${rows.length - 30} more functions`);
    return { output: out.join('\n'), summary: `${users.length} functions, ${rows.filter((r) => r.writes).length} write it` };
  }

  /** `<fn> [words…] [n=…]` and a source (`=== source`, else our saved best) with the image's build settings. */
  async function labArgs(args, sections = {}) {
    const ws = String(args || '').replace(/\bgrep .+$/, '').trim().split(/\s+/).filter(Boolean); const nw = ws.find((w) => /^n=\d+$/.test(w));
    const t = T(); let f = null, k = 0;
    for (k = ws.length; k > 0 && !f; k--) { try { f = t.resolveFunction(ws.slice(0, k).join(' ')); } catch {} }
    if (!f) throw new Error(`no function ${ws[0] || ''}`);
    const source = sections.source || ctx.project.fns[f.name]?.source; if (!source) throw new Error(`${f.pretty || f.name}: no saved source yet: give one with \`=== source\`.`);
    const prof = imageProfile(t); const lh = await libHeadersFor([source, ...Object.values(ctx.project.headers || {})]);
    return { f, source, words: ws.slice(k + 1).filter((w) => w !== nw), n: nw ? +nw.slice(2) : 0, opts: { lang: prof.lang, headers: { ...lh.headers, ...ctx.project.headers }, extra: [...lh.extra, ...(prof.opt && prof.opt !== '-O3' ? [prof.opt] : [])] } };
  }
  /** check … search=N: hill climbing over the {{ }} choices of a source; scored by structure, then by the plain score. */
  async function searchCheck(args, src, budget) {
    const sw = parseSweep(src); const fnArg = splitRefs(args.split(/\s+/).filter((w) => !/=/.test(w)).join(' '))[0];
    if (!fnArg) throw new Error('check … search=N needs the function to score.');
    const t = T(); const f = t.resolveFunction(fnArg);
    const axes = sw.axes.map((a) => a.options.map((o) => o.text));
    const build = (ch) => sw.parts.map((p) => (typeof p === 'string' ? p : sw.axes[p.axis].options[ch[p.axis]].text)).join('');
    const L = await labArgs(f.name, { source: build(axes.map(() => 0)) });
    const scoreFn = async (code) => { const c = await ctx.engine.check(code, [f.name], L.opts); if (!c.ok) return -1; const x = c.results[0]; if (!x || x.missing) return -1; return x.exact ? 1 : x.structure.ratio * 0.999 + x.ratio * 0.001; };
    const t0 = Date.now();
    const r = await climb(axes, build, scoreFn, { budget, onStep: (n, b) => ctx.onProgress?.(`Search ${n}/${b}…`, n / b) });
    const label = r.best.map((o, i) => `${sw.axes[i].name}${o + 1}`).join(' ');
    const shown = await tools.check({ args, sections: { source: r.source, noPermute: true } });
    return { output: `search: ${r.tried} combinations of ${axes.reduce((n, a) => n * a.length, 1)} compiled in ${((Date.now() - t0) / 1000).toFixed(0)} s, climbing by structure; best ${label} (${r.score >= 1 ? 'MATCH' : 'structure ' + pct(r.score)})\nsteps: ${r.log.map((x) => `${x.ch.split(',').map((o, i) => sw.axes[i].name + (+o + 1)).join(' ')} ${x.s >= 1 ? '✓' : pct(Math.max(0, x.s))}${x.kick ? ' (kick)' : ''}`).join(' → ')}\n\n=== the best combination ===\n${r.source.trim()}\n\n${shown.output}`, summary: `search ${r.tried}, ${r.score >= 1 ? '✓' : pct(Math.max(0, r.score))}`, data: { ...shown.data, search: { label, source: r.source } } };
  }
  const tools = {
    async info() {
      const t = T(), i = t.info(), p = ctx.project.progress(gameTotal());
      return {
        output: [
          `${i.id || t.imageName || 'binary'} (${i.kind}), min macOS ${i.minos}, SDK ${i.sdk}${ctx.engine.images?.size > 1 ? `  — image "${t.imageName}" of ${ctx.engine.images.size} (\`image\` lists them)` : ''}`,
          `code: ${(i.textSize / 1048576).toFixed(1)} MB, ${i.functions} functions, ${i.imports} imports`,
          `links: ${i.dylibs.map((d) => d.split('/').pop()).join(', ')}`,
          `compiler: Apple clang 10.0.0, -O3 objective-c++ c++14 (see brief)`,
          `game code: ${p.total.toLocaleString('en')} functions (the rest is third-party library code; run \`libs\`)`,
          `progress: ${p.matched} matched, ${p.attempted} attempted`,
          `headers: ${Object.keys(ctx.project.headers).join(', ') || 'none'}`,
        ].join('\n'),
        summary: `${i.functions} functions`,
      };
    },

    async find({ args }) {
      if (!args) throw new Error('find needs a pattern.');
      // find [all] [lib:<id>] <pattern>   (library code is hidden unless asked for)
      let all = false, only = null;
      const pattern = args.split(/\s+/).filter((w) => { if (w === 'all') { all = true; return false; } const m = /^lib:(\w+)$/.exec(w); if (m) { only = m[1]; return false; } return true; }).join(' ');
      if (!pattern) throw new Error('find needs a pattern after the options.');
      let hits = T().find(pattern, only || all ? 4000 : 800);
      if (only) hits = hits.filter((f) => libOf(f) === only);
      else if (!all) hits = hits.filter(isGame);
      const shown = hits.slice(0, 60);
      return { output: shown.length ? shown.map(line).join('\n') + (hits.length > 60 ? `\n… (first 60 of ${hits.length}; narrow the pattern)` : '') + (!only && !all ? '\n(std::, compiler-generated and library code hidden; use `find all <pattern>` or `find lib:<id> <pattern>`)' : '') : 'No matches' + (!only && !all ? ' in game code (try `find all <pattern>`)' : '') + '.', summary: `${hits.length} hits` };
    },

    async image({ args }) {
      const e = ctx.engine; if (!e?.target) throw new Error('No binary loaded on the device yet (DC → More → Settings → Load binary).');
      const words = (args || '').trim().split(/\s+/).filter(Boolean);
      const flags = {}; const q = words.filter((w) => { const m = /^(opt|lang)=(\S+)$/.exec(w); if (m) { flags[m[1]] = m[2]; return false; } return true; }).join(' ');
      if (q) e.useImage(q);
      if (Object.keys(flags).length) { const n = e.target.imageName || 'main'; ctx.project.imageFlags = { ...(ctx.project.imageFlags || {}), [n]: { ...((ctx.project.imageFlags || {})[n] || {}), ...flags } }; ctx.save?.(); }
      const rows = [...e.images].map(([n, t]) => {
        const i = t.info(); const lib = /libsteam_api/.test(i.id || '') ? '  (Valve\'s prebuilt Steamworks library: read only, nothing to decompile)' : '';
        const pf = imageProfile(t);
        return `${e.target === t ? '* ' : '  '}${n.padEnd(22)} ${i.kind.padEnd(10)} ${String(i.functions).padStart(7)} functions  built ${pf.opt} ${pf.lang}  ${i.id || ''}${t.m.fat ? '  [universal: ' + t.m.fat.arches.join('/') + ', using x86_64]' : ''}${lib}`;
      });
      return { output: (q ? `Now working on ${q}. Every tool you run (find, disasm, xrefs, check, objc, classes…) uses it until you switch back with \`image main\`; other agents keep their own image.\n\n` : '') + rows.join('\n') + (e.images.size < 2 ? '\n\nOnly the main binary is loaded. The user can add the launcher (Contents/MacOS/boundless) and other binaries in DC → More → Settings or from More → Assets.' : ''), summary: q ? 'switched to ' + q : `${e.images.size} images` };
    },

    async more() {
      const p = PAGER.shift();
      if (!p) return { output: 'Nothing more is waiting.', summary: 'nothing pending' };
      return { output: `(continued from: ${p.tool})\n` + p.rest, summary: 'next part' };
    },

    async disasm({ args }) {
      // disasm <fn> grep <pattern> [ctx=N]: only the matching instructions, with what leads up to them and the next call
      let fnRef = args, grep = null, around = 3;
      const gm = /^(.*?)\s+grep\s+(.+)$/.exec(args || '');
      if (gm) { fnRef = gm[1]; grep = gm[2].replace(/\s+ctx=(\d+)\s*$/, (_, n) => { around = Math.min(12, +n); return ''; }).trim(); }
      const t = T(), f = t.resolveFunction(fnRef);
      const ins = t.disasm(f);
      if (grep) return disasmGrep(t, f, ins, grep, around);
      const st = ctx.project.fns[f.name];
      const head = [`${f.pretty || f.name}`, `mangled ${f.name}  at ${hex(f.addr)}  ${f.size} bytes  ${ins.length} instructions${st?.status ? '  [' + statusOf(f) + ']' : ''}`];
      { const lid = libOf(f); if (lid === 'std' || lid === 'runtime') head.push(`NOT GAME CODE (${CATEGORY(lid)}): it is produced by the compiler from the game's source and headers, so it is never decompiled or checked on its own. Work on the game function that uses it instead.`); else if (lid) { const L = libById(lid); const rep = libReproduced(f.name); head.push(`LIBRARY CODE: ${L.name} ${L.version}. ${rep ? `Already reproduced byte-for-byte from the upstream source (${libManifest()[lid]?.build || 'offline build'}).` : 'Not reproduced exactly yet (its build options differ from what was tried).'} Do not hand-decompile it${L.archive ? `: its upstream source is public (run \`libfetch ${lid}\` then \`libcheck ${lid} <file>\`)` : '; its source is not public'}. Run \`lib ${lid}\` for details.`); } }
      if (f.aliases?.length) head.push('aliases: ' + f.aliases.join(', '));
      if (st?.note) head.push('note: ' + st.note);
      // calls by name, and the short strings the compiler builds in registers spelled out where they are used
      let strs = []; try { strs = inlineStrings(ins); } catch {}
      const sAt = new Map(strs.map((x) => [x.off, x.text]));
      let pm = null; try { pm = await demangleSyms(ins.filter((i) => i.ref && /^_{1,3}Z/.test(i.ref.norm)).map((i) => i.ref.norm)); } catch {}
      const body = ins.map((i) => `+${i.off.toString(16)} ${disasmLine(t, i.text, pm)}${sAt.has(i.off) ? `   ; "${sAt.get(i.off)}"` : ''}`);
      return { output: head.join('\n') + '\n\n' + body.join('\n'), summary: `${ins.length} instructions`, data: { fn: f.name } };
    },

    async xrefs({ args }) {
      const t = T();
      const x = await ensureXrefs();
      // a global (data:<name>, or a name that is a global rather than a function): who writes, reads and takes its address
      { const q = (args || '').trim(); let fnErr = null;
        const isSel = /^(sel:|@selector\()/.test(q);
        if (!isSel && !/^data:/.test(q)) { try { t.resolveFunction(q); } catch (e) { fnErr = e; } }
        if (!isSel && (/^data:/.test(q) || fnErr)) {
          const d = await findData(q);
          if (d.exact) return dataXrefs(t, d.exact, d.pm, d.x);
          if (d.hits.length) return { output: `"${q.replace(/^data:/, '')}" matches ${d.hits.length} globals; name one exactly (\`xrefs data:<name>\`):\n` + d.hits.map((k) => '  ' + d.pm.get(k)).join('\n'), summary: `${d.hits.length} globals` };
          if (fnErr) throw new Error(fnErr.message + ' No global of that name is referenced from code either.');
        } }
      // Objective-C: senders of a selector (`xrefs sel:drawRect:` or `xrefs @selector(drawRect:)`), and every method implementing it.
      const selQ = /^(?:sel:|@selector\()([^)\s]+)\)?$/.exec((args || '').trim());
      if (selQ) {
        const sel = selQ[1], senders = (x.callers['sel:' + sel] || []).map((k) => t.functions[k]);
        const impls = t.functions.filter((f) => new RegExp('^[-+]\\[\\S+ ' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]$').test(f.name));
        return { output: `@selector(${sel})\n\nimplemented by (${impls.length}):\n${impls.map((f) => '  ' + line(f)).join('\n') || '  (none in this image: a framework method)'}\n\nsent from (${senders.length}):\n${senders.slice(0, 60).map((f) => '  ' + line(f)).join('\n') || '  (none found)'}`, summary: `${impls.length} implementations, ${senders.length} senders` };
      }
      const f = t.resolveFunction(args);
      const callerIdx = new Set([...(x.callers[f.name] || []), ...((f.aliases || []).flatMap((a) => x.callers[a] || []))]);
      const callees = t.callees(f).slice(0, 60);
      // An Objective-C method is reached by message sends, not calls: list who sends its selector.
      const om = /^[-+]\[\S+ (\S+)\]$/.exec(f.name);
      if (om) for (const k of x.callers['sel:' + om[1]] || []) callerIdx.add(k);
      const sent = [...new Set(t.disasm(f).sends || [])];
      return {
        output: `${f.pretty || f.name}\n\n${om ? 'called by, or sending its selector (any receiver) (' : 'called by ('}${callerIdx.size}):\n${[...callerIdx].map((k) => t.functions[k]).slice(0, 40).map((c) => '  ' + line(c)).join('\n') || '  (none found — maybe only via pointers/vtables)'}${callerIdx.size > 40 ? '\n  …' : ''}${(() => { const tk = [...new Set([f.name, ...(f.aliases || [])].flatMap((n) => x.taken?.[n] || []))]; return tk.length ? `\n\naddress taken by (${tk.length}), so it is called through a pointer (registered handler, table, callback):\n${tk.slice(0, 12).map((k) => '  ' + line(t.functions[k])).join('\n')}` : ''; })()}\n\ncalls (${callees.length}):\n${callees.map((c) => `  ${c.n > 1 ? c.n + '× ' : ''}${t.pretty(c.name)}`).join('\n') || '  (none)'}${sent.length ? `\n\nsends (${sent.length}):\n${sent.map((s) => '  ' + s).join('\n')}` : ''}`,
        summary: `${callerIdx.size} callers, ${callees.length} callees${sent.length ? ', ' + sent.length + ' selectors' : ''}`,
      };
    },

    async inline({ args }) {
      // Names a class builds in registers (std::string short-string stores) that `strings` cannot see: layout object
      // and scope names, ids, keys. Optional second word: a layout file's object names to mark the ones that match.
      const t = T(); const [cls, ...rest] = (args || '').trim().split(/\s+/); if (!cls) return { output: 'Usage: inline <Class> [name1,name2,...]' };
      const full = t.functions.find((f) => (f.pretty || '').includes(cls + '::'))?.pretty?.replace(new RegExp('^(.*?' + cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')::.*$'), '$1');
      if (!full) return { output: `No class "${cls}" here.` };
      const pretty = new Map(t.functions.map((f) => [f.name, f.pretty])); const names = inlineNamesOf(t, full); const want = new Set((rest.join('').split(',')).filter(Boolean));
      const rows = [...names.entries()].map(([text, at]) => ({ text, at })).sort((a, b) => a.text.localeCompare(b.text));
      const lines = rows.map((r) => `  ${want.has(r.text) ? '* ' : '  '}"${r.text}"  in ${[...new Set(r.at.map((x) => x.fn))].join(', ')}${r.at[0].call ? '  → ' + (pretty.get(r.at[0].call) || r.at[0].call).replace(/^turbulenz::boundless::/, '').replace(/\(.*$/, '') : ''}`);
      return { output: `${rows.length} names built inline in ${full}${want.size ? ` (* = names an element of the layout)` : ''}:\n` + lines.join('\n'), summary: `${rows.length} inline names in ${full.split('::').pop()}`, data: { class: full, rows: rows.map((r) => ({ text: r.text, fns: [...new Set(r.at.map((x) => x.fn))] })) } };
    },
    async parsers({ args }) {
      // Payload layout of every network message parser, read from the code: the DataView's data pointer is
      // loaded from [rsi]; each load through it is a field read at (offset, width); the final indirect call goes
      // through a std::function slot in the Protocol object.
      const t = T();
      const pat = (args || '').trim().toLowerCase();
      const widthOf = (txt) => {
        let m = /(byte|word|dword|qword|xmmword) ptr/.exec(txt);
        if (m) return { byte: 1, word: 2, dword: 4, qword: 8, xmmword: 16 }[m[1]];
        m = /^\w+ (\w+),/.exec(txt);
        const r = m?.[1] || '';
        if (/^(r[a-d]x|r[sd]i|r\d+|xmm\d+)$/.test(r)) return /^xmm/.test(r) ? (/^movs[sd]/.test(txt) ? (txt.startsWith('movsd') ? 8 : 4) : 16) : 8;
        if (/^(e[a-d]x|e[sd]i|r\d+d)$/.test(r)) return 4;
        if (/^([a-d]x|[sd]i|r\d+w)$/.test(r)) return 2;
        if (/^([a-d][lh]|[sd]il|r\d+b)$/.test(r)) return 1;
        return null;
      };
      const rows = [];
      for (const f of t.functions) {
        const m = /Protocol::_parse_(\w+)\(/.exec(f.pretty || '');
        if (!m) continue;
        if (pat && !m[1].toLowerCase().includes(pat)) continue;
        const ins = t.disasm(f);
        const bases = new Set(); const reads = new Map(); let slot = null, calls = 0, loops = 0;
        for (const i of ins) {
          const x = i.text;
          let k;
          if ((k = /^mov (\w+), \[rsi\]$/.exec(x))) { bases.add(k[1]); continue; }
          if ((k = /^mov (\w+), (\w+)$/.exec(x)) && bases.has(k[2])) { bases.add(k[1]); continue; }
          if ((k = /^(?:mov|movzx|movsx|movsxd|movss|movsd|movups|movdqu|movaps|lea|add|cmp|test|imul|and|or|xor|sub) .*?\[(\w+)\+?(-?0x[0-9a-f]+|\d+)?\]/.exec(x)) && bases.has(k[1]) && !/^lea/.test(x) && /^(?:mov|movzx|movsx|movsxd|movss|movsd|movups|movdqu|movaps)\b/.test(x)) {
            const off = k[2] ? Number(k[2]) : 0; const w = /^mov\w* \w+, /.test(x) ? widthOf(x) : null;
            if (w) { const key = off; if (!reads.has(key) || reads.get(key) < w) reads.set(key, w); }
            continue;
          }
          if ((k = /^(?:mov|movzx|movsx|movsxd|movss|movsd) (\w+), .*\[rdi\+(0x[0-9a-f]+)\]$/.exec(x)) && k[1] === 'rdi' && !slot) { slot = Number(k[2]); continue; }
          if ((k = /^lea (\w+), \[(\w+)\+(-?0x[0-9a-f]+|\d+)\]$/.exec(x)) && bases.has(k[2])) { const off = Number(k[3]); if (!reads.has(off)) reads.set(off, 0); continue; }
          if (/^call/.test(x)) calls++;
          if (/^j(?!mp)/.test(x) && /L\+0x[0-9a-f]+/.test(x)) { const to = parseInt(/L\+0x([0-9a-f]+)/.exec(x)[1], 16); if (to < i.off) loops++; }
        }
        const sorted = [...reads.entries()].sort((a, b) => a[0] - b[0]);
        rows.push({ name: m[1], fn: f, size: f.size, slot, reads: sorted, calls, loops });
      }
      if (!rows.length) return { output: pat ? `No Protocol::_parse_* function matches "${pat}".` : 'No Protocol::_parse_* functions in this image.' };
      const fmt = (r) => {
        const fields = r.reads.map(([o, w]) => `+${o}:${w || '?'}`).join(' ');
        const simple = !r.loops && r.calls <= 3;
        return `${r.name.padEnd(34)} ${String(r.size).padStart(5)} B  ${r.slot ? 'slot ' + hex(r.slot - 0x20) : 'no slot  '}  ${fields || (r.slot && r.calls === 0 ? '(passes the DataView on unread)' : '(no direct reads)')}${simple ? '' : `   [${r.loops ? 'loop, ' : ''}${r.calls} calls: variable length]`}`;
      };
      const lines = rows.map(fmt);
      // one parser asked for by name and its reads are plain: draft the spec and the source to start matching from
      if (rows.length === 1 && rows[0].reads.length && !rows[0].loops && rows[0].reads.every(([, w]) => w)) {
        const r = rows[0], ty = { 1: 'u1', 2: 'u2le', 4: 'u4le', 8: 'u8le' }, ct = { 1: 'uint8_t', 2: 'uint16_t', 4: 'uint32_t', 8: 'uint64_t' };
        const rs = r.reads.filter(([o]) => o >= 1);
        const odd = rs.some(([o, w], i) => rs[i + 1] && rs[i + 1][0] === o + w && w < 4 && t.disasm(r.fn).some((i2) => /^shl \w+, 0x(8|10|18)$/.test(i2.text)));
        if (odd) lines.push('\nNote: neighbouring narrow reads are combined with a shift in the code, so they are probably one 3- or 4-byte value read byte-wise (e.g. a 24-bit id: `p[1] | p[2] << 8 | p[3] << 16`), not separate fields.');
        const ksy = ['seq:', ...rs.map(([o, w], i) => `  - id: f${i}   # +${o}\n    type: ${ty[w] || 'u1'}`)].join('\n');
        const ds = rs.map(([o, w], i) => `${ct[w] || 'uint8_t'} f${i}; memcpy(&f${i}, v.data + ${o}, ${w});`).join('\n  ');
        lines.push(`\nDraft spec (bytes after the id; rename the fields):\n${ksy}\n\nDraft parser body (memcpy through a packed struct often matches loads-then-stores order; try variants):\n  ${ds}\n  <slot>(${rs.map((_, i) => 'f' + i).join(', ')});`);
      }
      const header = `${rows.length} message parsers. "+off:width" are payload reads relative to the message start (byte 0 is the id); "slot" is the start of the std::function member the parser hands the decoded values to (the call reads its pointer at slot+0x20 in this libc++).\n`;
      return { output: header + '\n' + lines.join('\n'), summary: `${rows.length} parsers`, data: { rows: rows.map((r) => ({ name: r.name, slot: r.slot && r.slot - 0x20, reads: r.reads, calls: r.calls, loops: r.loops })) } };
    },

    async help({ args }) {
      // full descriptions on demand, so the brief can list tools by name only
      const n = (args || '').trim().split(/\s+/)[0];
      if (!n) return { output: Object.entries(TOOLS).map(([k, v]) => `${k}${v.args ? ' ' + v.args : ''}\n    ${v.about}`).join('\n'), summary: 'all tools' };
      const v = TOOLS[n]; if (!v) return { output: `No tool "${n}". Tools: ${Object.keys(TOOLS).join(', ')}` };
      return { output: `${n}${v.args ? ' ' + v.args : ''}\n${v.about}`, summary: n };
    },
    async dossier({ args }) {
      // one class, everything the tools can say about it in one round: bases, vtable, fields (named from constructor
      // strings, documented, or only observed), names it builds, layout file, commands it sends, GUI strings, methods
      const t = T(); const q = (args || '').trim(); if (!q) return { output: 'Usage: dossier <Class>' };
      const db = await CDB(); let c = null; try { c = db.resolve(q); } catch {}
      const cls = c?.name || t.functions.find((f) => (f.pretty || '').includes(q + '::'))?.pretty?.replace(/::[^:]*\(.*$/, '') || q;
      const methods = t.functions.filter((f) => (f.pretty || '').startsWith(cls + '::'));
      if (!methods.length && !c) return { output: `No class "${q}" here (try \`classes ${q}\`).` };
      const set = new Set(methods.map((f) => f.name)); const out = [`${cls}  (${methods.length} methods, ${methods.reduce((a, f) => a + f.size, 0)} B of code)`];
      const chain = []; { let cur = c; const seen = new Set(); while (cur?.bases?.length && chain.length < 6) { const b = cur.bases[0].name; if (seen.has(b)) break; seen.add(b); chain.push(b); cur = db.classes.get(b); } }
      if (chain.length) out.push('bases: ' + chain.join(' › '));
      const slots = c ? db.slots(c) : []; const own = slots.filter((x) => x.owner === 'own' && !/~/.test(x.text));
      if (slots.length) out.push(`vtable: ${slots.length} slots; own: ${own.map((x) => `[${x.i}] ${x.text.replace(/^.*::/, '').replace(/\(.*$/, '')}`).join(', ') || 'none'}`);
      let named = []; try { named = fieldsFromInlineNames(t, cls); } catch {}
      const docF = (ctx.kb?.resolve?.(cls, 'type')?.data?.fields) || [];
      const obs = c ? db.fields(c).filter((a) => !a.vptr) : [];
      const nm = new Map(named.map((f) => [f.off, f])); const dm = new Map(docF.map((f) => [f.off, f]));
      const fl = obs.slice().sort((a, b) => a.off - b.off).map((a) => { const n = nm.get(a.off), d = dm.get(a.off); return `  +0x${a.off.toString(16)} ${Math.max(1, ...a.sizes)}B ${a.reads}r${a.writes}w${n ? `  ${n.name}: ${n.type} (ctor string in ${n.fn})` : d ? `  ${d.name}: ${d.type || ''} (documented)` : ''}`; });
      out.push(`fields: ${obs.length} offsets used, ${named.length} named from constructor strings, ${docF.length} documented`);
      const keep = fl.filter((l) => /\(/.test(l)); const rest = fl.filter((l) => !/\(/.test(l));
      out.push(...keep, ...rest.slice(0, 24)); if (rest.length > 24) out.push(`  … ${rest.length - 24} more unnamed offsets (\`class ${cls.replace(/^.*::/, '')}\` lists them all)`);
      let names = new Map(); try { names = inlineNamesOf(t, cls); } catch {}
      if (names.size) out.push(`names built in registers (${names.size}): ` + [...names.keys()].sort().join(', '));
      const lay = ctx.kb?.list?.('layout')?.find((l) => l.data?.screen === cls);
      if (lay) out.push(`layout: ${lay.name} (${lay.data.objects ?? '?'} objects; ${[...names.keys()].length ? 'names above that are object names are looked up by the code' : ''})`);
      const sends = new Map(); const helpers = new Map();
      for (const f of methods) for (const k of t.callees(f)) { const p = t.pretty(k.name) || ''; const m = /Protocol::SendCommand(\w+)\(/.exec(p); if (m) sends.set(m[1], [...(sends.get(m[1]) || []), f.pretty.replace(/\(.*$/, '').replace(/^.*::/, '')]); const hp = /boundless::(\w+helpers)::/.exec(p); if (hp) helpers.set(hp[1], (helpers.get(hp[1]) || 0) + 1); }
      if (sends.size) { const sl = senders(t); out.push('sends: ' + [...sends].map(([n, by]) => { const r = sl.find((x) => x.name === n); const cc = r ? commandCode(r) : null; return `${n}${cc != null ? ' (0x' + cc.toString(16) + ', ' + r.size + ' B)' : ''} from ${[...new Set(by)].join('/')}`; }).join('; ')); }
      if (helpers.size) out.push('uses: ' + [...helpers].sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n}×${k}`).join(', '));
      const strs = t.xrefs?.strings; if (strs) { const idx = new Set(methods.map((f) => t.functions.indexOf(f))); const g = Object.entries(strs).filter(([k, v]) => v.some((i) => idx.has(i))).map(([k]) => k); if (g.length) out.push(`strings (${g.length}): ` + g.slice(0, 20).map((x) => JSON.stringify(x.slice(0, 50))).join(', ')); }
      try { const ft = fieldTypesOf(await TYPES(), cls); if (ft.length) { const sz = sizesFromRuns(ft); out.push(`field types from call prototypes (${ft.length}): ` + ft.slice(0, 30).map((x) => `+0x${x.off.toString(16)} ${x.type}${x.others.length ? ' (?)' : ''}`).join(', ') + (sz.size ? `; sizes implied: ${[...sz].map(([k, v]) => `sizeof(${k}) = 0x${v.toString(16)}`).join(', ')}` : '')); } } catch {}
      out.push('methods: ' + methods.slice().sort((a, b) => a.addr - b.addr).map((f) => `${f.pretty.replace(/\(.*$/, '').replace(/^.*::/, '')} ${f.size}B${ctx.project.fns[f.name]?.status === 'matched' ? ' ✓' : ''}`).join(', '));
      return { output: out.join('\n'), summary: `${cls.replace(/^.*::/, '')}: ${methods.length} methods, ${named.length} fields named` };
    },
    async study({ args }) {
      // everything needed before writing one function, in one round: its code (calls named, inline strings spelled
      // out), who calls it, its class's fields, what the store already says, and its neighbours in the source file
      const t = T(); const f = t.resolveFunction((args || '').trim());
      const out = [];
      const d = await tools.disasm({ args: f.name }); const lines = d.output.split('\n');
      out.push(lines.length > 320 ? lines.slice(0, 300).join('\n') + `\n… ${lines.length - 300} more lines (\`disasm ${f.name} grep <pattern>\` for the rest)` : d.output);
      try { const x = await ensureXrefs(); const by = (x.callers[f.name] || []).map((k) => t.functions[k]?.pretty?.replace(/\(.*$/, '')).filter(Boolean); out.push(`\ncalled by (${by.length}): ${by.slice(0, 12).join(', ') || 'none direct (virtual or a callback)'}`); } catch {}
      const cls = (f.pretty || '').replace(/\(.*$/, '').split('::').slice(0, -1).join('::');
      if (cls) { try { const ty = await tools.type({ args: cls }); const tl = ty.output.split('\n'); const cut = tl.findIndex((l) => /^=== json/.test(l)); out.push('\n' + tl.slice(0, Math.min(cut > 0 ? cut : 28, 28)).join('\n')); } catch {} }
      const notes = ctx.project.fns[f.name]?.note; if (notes) out.push('\nnote: ' + notes);
      try { const h = await harnessNotes(f); if (!(ctx.project.harnessSeen ||= []).includes(f.name)) ctx.project.harnessSeen.push(f.name); if (h.length) out.push('\nharness found:\n' + h.map((l) => '  ' + l).join('\n')); } catch {}
      try { const { byFn } = tuMap(); const tu = byFn.get(t.functions.indexOf(f)); if (tu) { const g = tu.game; const i = g.indexOf(f); const near = g.slice(Math.max(0, i - 3), i + 4).map((x) => (x === f ? '» ' : '') + x.pretty.replace(/\(.*$/, '').split('::').slice(-2).join('::') + (ctx.project.fns[x.name]?.status === 'matched' ? ' ✓' : '')); out.push(`\nfile: ${tu.path || tu.file} (${g.length} game functions); around it: ${near.join(', ')}`); } } catch {}
      return { output: out.join('\n'), summary: `${f.pretty?.replace(/\(.*$/, '').split('::').pop()}: code, callers, class` };
    },
    // ---- documentation views (text twins of the Atlas, File story, Call tree, Flow, Read first, Glossary, Tour screens)
    async atlas({ args }) {
      const isM = (f) => ctx.project.fns[f.name]?.status === 'matched';
      return { output: atlasText(T(), tuMap(), isM, (args || '').trim()), summary: 'atlas' };
    },
    async deps({ args }) {
      const t = T(), tm = tuMap(), q = (args || '').trim(); if (!q) throw new Error('usage: deps <file.cpp | function>');
      let u = tm.tus.find((x) => x.file.toLowerCase() === q.toLowerCase() || x.file.toLowerCase() === q.toLowerCase() + '.cpp');
      if (!u) u = tm.byFn.get(t.functions.indexOf(t.resolveFunction(q)));
      if (!u) throw new Error(`No source file for "${q}".`);
      const x = await ensureXrefs(); const e = ctx.kb?.resolve?.(u.file, 'file');
      return { output: depsText(t, x, tm, u, { matched: (f) => ctx.project.fns[f.name]?.status === 'matched', purpose: e?.data?.purpose || e?.data?.about || '' }), summary: u.file };
    },
    async calltree({ args }) {
      const parts = (args || '').trim().split(/\s+/); const up = parts.includes('up'); const d = parts.find((p) => /^\d+$/.test(p));
      const q = parts.filter((p) => p !== 'up' && p !== d).join(' '); if (!q) throw new Error('usage: calltree <function> [depth] [up]');
      const t = T(); const f = t.resolveFunction(q); const x = await ensureXrefs();
      return { output: callTreeText(t, x, tuMap(), f, { depth: Math.min(6, +d || 3), up, matched: (g) => ctx.project.fns[g.name]?.status === 'matched' }), summary: `${up ? 'callers' : 'callees'} of ${f.pretty?.replace(/\(.*$/, '').split('::').pop()}` };
    },
    async flow({ args }) {
      const q = (args || '').trim(); if (!q) throw new Error('usage: flow <CommandName | function>');
      const x = await ensureXrefs(); return { output: flowText(T(), x, tuMap(), q), summary: 'flow ' + q };
    },
    async hot({ args }) {
      const parts = (args || '').trim().split(/\s+/).filter(Boolean); const n = parts.find((p) => /^\d+$/.test(p));
      const x = await ensureXrefs(); return { output: hotText(T(), x, tuMap(), parts.filter((p) => p !== n).join(' '), Math.min(80, +n || 25)), summary: 'most-called functions' };
    },
    async vtables({ args }) {
      const q = (args || '').trim(); if (!q) throw new Error('usage: vtables <BaseClass>');
      const db = await CDB(); const c = db.resolve(q); if (!c) throw new Error(`No class "${q}".`);
      return { output: vtableMatrixText(db, c), summary: 'overrides under ' + q };
    },
    async fieldmap({ args }) {
      const [q, n] = (args || '').trim().split(/\s+/); if (!q) throw new Error('usage: fieldmap <Class> [n]');
      const db = await CDB(); const c = db.resolve(q); if (!c) throw new Error(`No class "${q}".`);
      let named = []; try { named = fieldsFromInlineNames(T(), c.name); } catch {}
      const doc = ctx.kb?.resolve?.(c.name, 'type')?.data?.fields || [];
      const m = new Map([...doc.map((f) => [f.off, f.name]), ...named.map((f) => [f.off, f.name])]);
      return { output: fieldMapText(db, T(), c, m, Math.min(60, +n || 30)), summary: 'field map ' + q };
    },
    async cfg({ args }) {
      const t = T(); const f = t.resolveFunction((args || '').trim()); return { output: cfgText(t, f), summary: 'blocks of ' + f.pretty?.replace(/\(.*$/, '').split('::').pop() };
    },
    async wire({ args }) {
      const q = (args || '').trim().toLowerCase(); const rows = senders(T()).filter((r) => !q || r.name.toLowerCase().includes(q));
      if (!rows.length) return { output: `No command matches "${q}".` };
      return { output: rows.slice(0, 40).map(wireText).join('\n') + (rows.length > 40 ? `\n… ${rows.length - 40} more` : ''), summary: `${rows.length} layouts` };
    },
    async mddoc({ args }) {
      const t = T(), tm = tuMap(), q = (args || '').trim(); if (!q) throw new Error('usage: mddoc <file.cpp | Class | function>');
      let u = tm.tus.find((x) => x.file.toLowerCase() === q.toLowerCase() || x.file.toLowerCase() === q.toLowerCase() + '.cpp');
      if (!u) { const f = t.functions.find((g) => (g.pretty || '').includes(q + '::')) || t.resolveFunction(q); u = tm.byFn.get(t.functions.indexOf(f)); }
      if (!u) throw new Error(`No source file for "${q}".`);
      const x = await ensureXrefs(); const db = await CDB(); const e = ctx.kb?.resolve?.(u.file, 'file');
      const named = (c) => { const m = new Map(); for (const f of ctx.kb?.resolve?.(c.name, 'type')?.data?.fields || []) m.set(f.off, f.name); try { for (const f of fieldsFromInlineNames(t, c.name)) m.set(f.off, f.name); } catch {} return m; };
      const md = mdDoc({ t, x, tm, db, u, matched: (f) => ctx.project.fns[f.name]?.status === 'matched', purpose: e?.data?.purpose || '', named });
      return { output: md, summary: `${u.file}.md, ${md.length} chars`, data: { file: u.file.replace(/\.\w+$/, '') + '.md', markdown: md } };
    },
    async similar({ args }) {
      const t = T(); const q = (args || '').trim(); if (!q) throw new Error('usage: similar <function>');
      const f = t.resolveFunction(q); const ix = await FPX();
      const tw = ix.twins(f), nn = ix.near(f, { min: 0.4, limit: 15 }).filter((r) => !tw.includes(r.fn));
      const out = [`${shortName(f.pretty)} ${f.size} B`];
      out.push(tw.length ? `identical code (${tw.length}): ` + tw.slice(0, 12).map((g) => shortName(g.pretty) + (isMatched(g) ? ' ✓' : '')).join(', ') : 'identical code: none');
      out.push(nn.length ? 'lookalikes (shape, ignoring registers and offsets):\n' + nn.map((r) => `  ${String(Math.round(r.sim * 100)).padStart(3)}% ${shortName(r.fn.pretty)} ${r.fn.size} B${isMatched(r.fn) ? ' ✓ matched' : ''}`).join('\n') : 'lookalikes: none above 40%');
      const id = ix.idiomsIn(f, (g) => t.disasm(g), prettyOf);
      if (id.length) out.push('common blocks:\n' + id.slice(0, 6).map((x) => `  +0x${x.at[0].toString(16)} ${x.len} ins, in ${x.fns} functions: ${x.key.slice(0, 140)}`).join('\n'));
      return { output: out.join('\n'), summary: `${tw.length} twins, ${nn.length} lookalikes` };
    },
    async fieldtypes({ args }) {
      const q = (args || '').trim(); if (!q) throw new Error('usage: fieldtypes <Class>');
      const db = await CDB(); const c = db.resolve(q); if (!c) throw new Error(`No class "${q}".`);
      const ft = fieldTypesOf(await TYPES(), c.name); const sz = sizesFromRuns(ft);
      if (!ft.length) return { output: `${shortName(c.name)}: no field is passed to a function with a known prototype.` };
      const out = [`${shortName(c.name)}: ${ft.length} field types from call prototypes (votes = call sites)`];
      for (const x of ft) out.push(`  +0x${x.off.toString(16).padEnd(4)} ${x.type}  ×${x.n}${x.others.length ? '  also: ' + x.others.slice(0, 3).join(', ') : ''}  e.g. ${x.where[0]}`);
      if (sz.size) out.push('sizes implied by runs of the same embedded type: ' + [...sz].map(([k, v]) => `sizeof(${k}) = 0x${v.toString(16)}`).join(', '));
      return { output: out.join('\n'), summary: `${ft.length} field types` };
    },
    async glossary({ args }) { return { output: glossaryText(ctx.kb, (args || '').trim()), summary: 'glossary' }; },
    async tour({ args }) {
      const tm = tuMap();
      const describe = (ref) => { const u = tm.tus.find((x) => x.file === ref); if (u) { const m = u.game.filter((f) => ctx.project.fns[f.name]?.status === 'matched').length; return `${familyOf(u.file)}, ${u.game.length} fns, ${m} matched`; } const e = ctx.kb?.resolve?.(ref); return e ? `${e.kind}, ${e.confidence}` : ''; };
      return { output: tourText(ctx.kb, (args || '').trim(), describe), summary: 'tour' };
    },
    async senders({ args }) {
      // client → server commands: size, header bytes (0x10 + command code) and packed fields, from each SendCommand*
      const t = T(); const pat = (args || '').trim().toLowerCase(); const x = await ensureXrefs();
      const rows = senders(t).filter((r) => !pat || r.name.toLowerCase().includes(pat));
      if (!rows.length) return { output: 'No Protocol::SendCommand* matches.' };
      const hx = (v) => v.toString(16).padStart(2, '0');
      const lines = rows.slice(0, pat ? 40 : 200).map((r) => { const c = commandCode(r); const by = (x.callers?.[r.fn.name] || []).map((k) => t.functions[k]?.pretty?.replace(/\(.*$/, '').replace(/^turbulenz::boundless::/, '')).filter(Boolean);
        return `${r.name.padEnd(34)} ${r.size ?? '?'} B  ${r.header.map((b) => hx(b.val)).join(' ') || '-'}${c != null ? `  code 0x${hx(c)}` : ''}${r.fields.length ? '  ' + r.fields.map((f) => `+${f.off} ${f.type}`).join(', ') : ''}${pat && by.length ? '\n    sent by ' + by.slice(0, 4).join(', ') : ''}`; });
      const same = rows.filter((r) => commandCode(r) != null && r.size === 7).length;
      return { output: `${rows.length} client → server commands (header 0x10 = COMMAND, then a one-byte code; fields are Pack<T> at the offset shown). ${same} are 7 bytes: header plus a timestamp.\n` + lines.join('\n'), summary: `${rows.length} commands`, data: { rows: rows.map((r) => ({ name: r.name, size: r.size, header: r.header, fields: r.fields, code: commandCode(r) })) } };
    },
    async systems() {
      // ECS update order: SystemId passed to RegisterSystem<T> in each system file's static initialiser
      const t = T(); const x = await ensureXrefs(); const rows = systemOrder(t, x);
      if (!rows.length) return { output: 'No EntitySystems::RegisterSystem<T> in this image.' };
      return { output: `${rows.length} systems by SystemId (the slot each registers in; the world runs them in this order unless a system says otherwise):\n` + rows.map((r) => `${String(r.id ?? '?').padStart(3)}  ${r.name}  (${r.file})`).join('\n'), summary: `${rows.length} systems in order`, data: { rows } };
    },
    async threads() {
      const t = T(); const x = await ensureXrefs();
      const rows = threadEntries(t, x);
      const names = [...new Set(t.functions.filter((f) => /Process::SetThreadName/.test(f.pretty || '')).map((f) => f.pretty))];
      if (!rows.length) return { output: 'No thread start found (std::thread, pthread_create) in this image.' };
      const out = [`${rows.length} thread entry points:\n`];
      for (const r of rows) out.push(`${r.short}  (${r.size} B)\n  started by: ${[...new Set(r.by.map((s) => s.replace(/^void\* std::.*$/, 'a std::thread')))].join(', ') || '?'}\n  does: ${r.does.join(', ') || 'nothing recognised in its direct calls'}`);
      out.push(`\nThreads are named with ${names.length ? names.join(', ') : 'no SetThreadName in this image'}. The main thread is not listed (it is whatever runs the frame update); record what you learn with \`kb set thread <name>\`.`);
      return { output: out.join('\n'), summary: `${rows.length} thread entry points`, data: { rows } };
    },

    async rendertargets() {
      const t = T(); const x = await ensureXrefs();
      const rows = renderTargetOwners(t, x);
      if (!rows.length) return { output: 'No GraphicsDevice::CreateRenderTarget in this image.' };
      const out = [`${rows.reduce((a, r) => a + r.targets, 0)} render-target creation sites in ${rows.length} owners (each site may run more than once, per size or eye):\n`];
      for (const r of rows) out.push(`${r.owner.padEnd(34)} ${r.targets}× target${r.textures ? `, ${r.textures}× texture` : ''}${r.buffers ? `, ${r.buffers}× depth buffer` : ''}   in ${r.fns.map((f) => f.name).join(', ')}`);
      out.push('\nNext: `disasm` one of these to see the sizes and formats it passes; the pass that draws into each target is whatever calls BeginRenderTarget with it (`xrefs turbulenz::GraphicsDevice::BeginRenderTarget`).');
      return { output: out.join('\n'), summary: `${rows.length} owners`, data: { rows } };
    },

    async tus({ args }) {
      const { tus } = tuMap();
      let re = null; if (args?.trim()) { try { re = new RegExp(args.trim(), 'i'); } catch { re = new RegExp(args.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } }
      const list = tus.filter((u) => u.kind === 'game' && (!re || re.test(u.file) || re.test(u.path || '')));
      const done = (u) => u.game.filter((f) => ctx.project.fns[f.name]?.status === 'matched').length;
      const out = list.slice(0, 120).map((u) => `${u.file.padEnd(36)} ${hex(u.start)}-${hex(u.end)}  ${String(u.game.length).padStart(4)} fns${u.inline.length ? ` +${u.inline.length} inline/template` : ''}  matched ${done(u)}${u.path ? '\n    ' + u.path : ''}`);
      return { output: `${list.length} game source files recovered from static initialisers (link order; a file without static data is folded into the next one listed)\n` + out.join('\n') + (list.length > 120 ? `\n… ${list.length - 120} more: narrow with a pattern` : ''), summary: `${list.length} files` };
    },

    async tu({ args }) {
      const q = (args || '').trim(); if (!q) throw new Error('usage: tu <file.cpp | function>');
      const t = T(), { tus, byFn } = tuMap();
      let u = tus.find((x) => x.file.toLowerCase() === q.toLowerCase()) || tus.find((x) => x.file.toLowerCase().startsWith(q.toLowerCase().replace(/\.(cpp|mm|cc)$/, '') + '.'));
      if (!u) { const f = t.resolveFunction(q); u = byFn.get(t.functions.indexOf(f)); }
      if (!u) throw new Error(`No source file found for "${q}".`);
      const x = await ensureXrefs();
      const ks = new Set(u.fns), hdrs = new Map();
      for (const [str, users] of Object.entries(x.strings)) {
        if (!users.some((k) => ks.has(k))) continue;
        for (const m of str.matchAll(/([\w./-]+\.(?:h|hpp|inl))(?::(\d+))?/g)) hdrs.set(m[1], (hdrs.get(m[1]) || new Set()).add(m[2] || ''));
      }
      const scopes = new Map();
      for (const f of u.inline) { const p = parseFunctionName(f.pretty || f.name); const sc = p?.scope ? stripTemplateArgs(p.scope) : ''; if (sc) scopes.set(sc, (scopes.get(sc) || 0) + 1); }
      const rows = u.fns.map((k) => t.functions[k]).map((f) => {
        const tag = /^__GLOBAL__sub_I_/.test(f.name) ? 'static init' : !isGame(f) ? libOf(f) : t.weakNames.has(f.name) ? 'inline/template (from a header)' : 'defined here';
        return `${hex(f.addr)} ${String(f.size).padStart(5)} B  ${f.pretty || f.name}  (${tag})${statusOf(f) ? '  [' + statusOf(f) + ']' : ''}`;
      });
      const n = rows.length, show = rows.length > 160 ? [...rows.slice(0, 150), `… ${rows.length - 150} more`] : rows;
      return { output: [
        `${u.file}${u.path ? '  —  ' + u.path : ''}`,
        `${hex(u.start)}-${hex(u.end)}: ${u.game.length} functions defined here, ${u.inline.length} inline/template functions from headers, ${n} in all (address order = source order within the file, roughly)`,
        hdrs.size ? `headers named in its strings (asserts, __FILE__): ${[...hdrs].map(([h, ls]) => h + ([...ls].filter(Boolean).length ? ':' + [...ls].filter(Boolean).join(',') : '')).join('  ')}` : '',
        scopes.size ? `classes whose inline/template code it instantiates (their headers are #included here): ${[...scopes].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([c, k]) => `${c} (${k})`).join(', ')}` : '',
        '', ...show,
      ].filter((l) => l !== null).join('\n'), summary: `${u.game.length} functions` };
    },

    async strings({ args }) {
      if (!args) throw new Error('strings needs a pattern.');
      const t = T(), x = await ensureXrefs();
      let re;
      try { re = new RegExp(args, 'i'); } catch { re = new RegExp(args.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const out = [];
      for (const [s, users] of Object.entries(x.strings)) {
        if (!re.test(s)) continue;
        out.push(`${JSON.stringify(s.length > 120 ? s.slice(0, 120) + '…' : s)}\n    used by: ${users.slice(0, 6).map((k) => t.functions[k].pretty || t.functions[k].name).join('; ')}${users.length > 6 ? ` (+${users.length - 6})` : ''}`);
        if (out.length >= 40) break;
      }
      return { output: out.join('\n') || 'No matching strings referenced from code.', summary: `${out.length} strings` };
    },

    // ---- the lab: IR, frame, block layout and pass dumps for one function (our saved source unless `=== source`)
    async irview({ args, sections }) {
      const L = await labArgs(args, sections); const raw = L.words.includes('raw');
      const g = /\bgrep (.+)$/.exec(args || ''); ctx.onProgress?.('Emitting IR…', 0.3);
      const r = await ctx.engine.emitIR(L.source, { ...L.opts, raw, fn: L.f.name }); ctx.onProgress?.('', 1);
      if (!r.ok) return { output: `IR failed:\n${String(r.errors).slice(0, 3000)}`, summary: 'error' };
      let text = irNameAll(r.text);
      if (g) { const re = new RegExp(g[1]); text = text.split('\n').filter((l) => re.test(l) || /^[\w.\-]+:/.test(l)).join('\n'); }
      const lines = text.split('\n');
      return { output: `${L.f.pretty || L.f.name}: LLVM IR ${raw ? 'as clang emits it (before any pass)' : 'after the -O3 pipeline (what codegen sees)'}, ${lines.length} lines; values and blocks named so blocks can be moved by hand. Edit it and compile it with check … \`=== ir\`.\n${lines.slice(0, L.n || 400).join('\n')}${lines.length > (L.n || 400) ? `\n… ${lines.length - (L.n || 400)} more lines (n=… or grep <re>)` : ''}`, summary: `${lines.length} IR lines`, data: { ir: text } };
    },
    async ircheck({ args, sections }) {
      const words = String(args || '').split(/\s+/).filter(Boolean); const opt = words.includes('ir=opt');
      const f = T().resolveFunction(words.find((w) => !/=/.test(w)) || ''); const ir = sections.ir || sections.source;
      if (!ir?.trim()) throw new Error('check … `=== ir` needs the IR to compile (start from `look <fn> ir`).');
      // a single function's IR needs the module around it: splice it into our saved source's module
      let mod = ir;
      if (!/^target triple/m.test(ir)) {
        const L = await labArgs(f.name, { source: sections.source }); const m = await ctx.engine.emitIR(L.source, { ...L.opts, raw: !opt ? false : true, fn: f.name });
        if (!m.ok) throw new Error('could not build the module around the IR: ' + String(m.errors).slice(0, 400));
        mod = m.module.replace(m.text, ir.trim() + '\n');
      }
      const L = await labArgs(f.name, { source: sections.source }); ctx.onProgress?.('Compiling IR…', 0.3);
      const r = await ctx.engine.checkIR(mod, [f.name], { ...L.opts, opt, report: { context: 3, maxLines: 80, hunks: 2 } }); ctx.onProgress?.('', 1);
      if (!r.ok) return { output: `IR compile failed:\n${String(r.errors).slice(0, 3000)}`, summary: 'error', data: { ok: false } };
      const x = r.results[0]; if (!x || x.missing) return { output: `${f.name} is not defined by that IR.`, summary: 'missing' };
      return { output: `IR ${opt ? 'through the -O3 pipeline' : 'codegen only'}: ${x.exact ? 'MATCHES — now find the C++ that gives this IR' : `${pct(x.ratio)}, structure ${pct(x.structure.ratio)} (${x.structure.changed} lines differ in shape)\n${x.text}`}`, summary: x.exact ? '✓ IR' : pct(x.ratio), data: { results: [{ name: f.name, exact: x.exact, ratio: x.ratio, structure: x.structure }] } };
    },
    async frame({ args, sections }) {
      const L = await labArgs(args, sections); const p = await ctx.engine.pair(L.source, L.f.name, L.opts);
      if (!p.ok) return { output: String(p.errors).slice(0, 2000), summary: 'error' };
      const r = frameReport(p.target, p.mine); return { output: `${L.f.pretty || L.f.name}\n${r.text}`, summary: r.same ? 'same frame' : `frame ${r.a.size.toString(16)}/${r.b.size.toString(16)}` };
    },
    async layout({ args, sections }) {
      const L = await labArgs(args, sections); const p = await ctx.engine.pair(L.source, L.f.name, L.opts);
      if (!p.ok) return { output: String(p.errors).slice(0, 2000), summary: 'error' };
      const r = layoutReport(p.target, p.mine, { max: L.n || 80 }); const s = structOf(p.target, p.mine);
      return { output: `${L.f.pretty || L.f.name}: structure ${pct(s.ratio)}\n${r.text}`, summary: `${r.moved} moved, ${r.unmatched} unmatched` };
    },
    async afterpass({ args, sections }) {
      const L = await labArgs(args, sections); const pass = L.words.filter((w) => !/^n=\d+$/.test(w)).join(' ').trim();
      ctx.onProgress?.('Compiling with pass dumps…', 0.3); const r = await ctx.engine.afterPass(L.source, L.f.name, pass, L.opts); ctx.onProgress?.('', 1);
      if (!pass) return { output: `passes that ran on ${L.f.pretty || L.f.name}, in order:\n${(r.passes || []).join('\n')}`, summary: `${(r.passes || []).length} passes` };
      if (!r.ok) return { output: String(r.errors).slice(0, 3000), summary: 'no dump' };
      const lines = r.text.split('\n'); const n = L.n || 300;
      return { output: lines.slice(0, n).join('\n') + (lines.length > n ? `\n… ${lines.length - n} more lines (n=…)` : ''), summary: `after ${pass}` };
    },
    async check({ args, sections }) {
      if (sections.ir) return tools.ircheck({ args, sections });
      // a search: too many combinations for a sweep: hill-climb over the choices, by the shape of the code first
      const sm = /\bsearch=(\d+)/.exec(args || '');
      if (sm && sections.source?.includes('{{') && !sections.noPermute) return searchCheck(String(args).replace(/\bsearch=\d+/, '').trim(), sections.source, Math.min(400, +sm[1]));
      // a sweep: choices written into the source ({{a || b}}, {{perm: s1 ;; s2}}) compile in every combination
      const sw = sections.source && !sections.noPermute && sections.source.includes('{{') ? expandSweep(sections.source, Math.min(64, +(/\bsweep=(\d+)/.exec(args || '')?.[1] || 24))) : null;
      if (sw) {
        const a2 = String(args || '').replace(/\bsweep=\d+/, '').trim(); const runs = []; const t0 = Date.now();
        for (const [i, v] of sw.variants.entries()) {
          ctx.onProgress?.(`Sweep ${i + 1} of ${sw.variants.length}: ${v.label}`, i / sw.variants.length);
          let r; try { r = await tools.check({ args: a2, sections: { source: v.source, noPermute: true } }); } catch (e) { r = { output: e.message, data: { ok: false } }; }
          const res = r.data?.results?.filter((x) => !x.missing) || [];
          const score = r.data?.ok === false ? -1 : res.length ? res.reduce((n, x) => n + (x.exact ? 1 : x.ratio || 0), 0) / res.length : 0;
          runs.push({ ...v, r, score, exact: res.length > 0 && res.every((x) => x.exact) });
          if (runs[runs.length - 1].exact) break; // a match ends the sweep
        }
        const ranked = [...runs].sort((a, b) => b.score - a.score); const best = ranked[0]; const fx = sweepEffects(sw.axes, runs);
                const lines = [`sweep: ${runs.length} of ${sw.total} combinations compiled in ${((Date.now() - t0) / 1000).toFixed(0)} s${best.exact ? ' — a combination MATCHES' : ''}`, '', 'best first:'];
        for (const x of ranked.slice(0, 8)) lines.push(`  ${x.score < 0 ? 'error ' : x.exact ? 'MATCH ' : pct(x.score).padStart(6)}  ${x.label}${x.score < 0 ? '  ' + (String(x.r.output).split('\n').find((l) => /error/.test(l)) || '').trim().slice(0, 120) : ''}`);
        lines.push('', 'what each choice does (mean score over the combinations that used it):');
        for (const a of [...fx].sort((p, q) => q.spread - p.spread)) lines.push(`  ${a.name} (${a.perm ? 'order' : 'choice'}, spread ${pct(a.spread)}): ` + a.per.filter((p) => p.mean != null).map((p) => `${a.perm ? '=' : ''}${p.label} ${pct(p.mean)}`).join(', '));
        lines.push('', `the best combination is ${best.label}; its source and diff follow.`);
        if (!best.exact && runs.length < sw.total) lines.push(`  (${sw.total - runs.length} combinations not tried: raise sweep=N up to 64, or fix the axes that don't matter)`);
        lines.push('', '=== the best combination ===', best.source.trim(), '', best.r.output);
        return { output: lines.join('\n'), summary: `sweep ${runs.length}, best ${best.exact ? '✓' : pct(Math.max(0, best.score))}`, data: { ...best.r.data, sweep: { label: best.label, source: best.source } } };
      }
      // several shapes of the same code: compile each, report the best in full and a line for each
      const vs = [sections.source, ...(sections.variants || [])].filter((x) => x?.trim());
      if (vs.length > 1) {
        const runs = [];
        for (let i = 0; i < vs.length && i < 8; i++) {
          ctx.onProgress?.(`Compiling variant ${i + 1} of ${vs.length}…`, i / vs.length);
          const r = await tools.check({ args, sections: { source: vs[i], noPermute: true } });
          const res = r.data?.results?.filter((x) => !x.missing) || [];
          const score = r.data?.ok === false ? -1 : res.length ? res.reduce((n, x) => n + (x.exact ? 1 : x.ratio || 0), 0) / res.length : 0;
          runs.push({ i, r, score, exact: res.length > 0 && res.every((x) => x.exact) });
        }
        const best = [...runs].sort((a, b) => b.score - a.score)[0];
        const head = runs.map((x) => `variant ${x.i + 1}: ${x.score < 0 ? 'compile error' : x.exact ? 'MATCHES' : pct(Math.max(0, x.score))}${x === best ? '   ← best, shown below' : ''}`);
        return { output: `${runs.length} variants compiled:\n${head.join('\n')}\n\n=== variant ${best.i + 1} ===\n${best.r.output}`, summary: `${runs.length} variants, best ${best.exact ? '✓' : pct(Math.max(0, best.score))}`, data: { ...best.r.data, variant: best.i + 1 } };
      }
      const source = sections.source || vs[0];
      if (!source?.trim()) throw new Error('check needs `=== source` (or `=== variant` sections) with the C++ to compile.');
      const t = T();
      // per-check overrides: opt=-Os lang=objective-c; otherwise the image's build profile
      let optArg = null, langArg = null, fileArg = null, lineArg = null;
      const rest = (args || '').split(/\s+/).filter((w) => { if (/^(search|sweep)=\d+$|^ir=opt$/.test(w)) return false; let m = /^opt=(-O[0-3sz])$/.exec(w); if (m) { optArg = m[1]; return false; } m = /^lang=(c|objective-c|objective-c\+\+)$/.exec(w); if (m) { langArg = m[1]; return false; } m = /^file=(\S+)$/.exec(w); if (m) { fileArg = m[1].replace(/^["']|["']$/g, ''); return false; } m = /^line=(\d+)$/.exec(w); if (m) { lineArg = +m[1]; return false; } return true; }).join(' ');
      // __FILE__ and __LINE__ as in the original build: the unit compiles as if it were that file, its first line numbered line=
      const unit = fileArg || lineArg ? `#line ${lineArg || 1} "${fileArg || 'unit.cpp'}"\n` + source : source;
      const prof = imageProfile(t);
      const opt = optArg || prof.opt, lang = langArg || prof.lang;
      const refs = rest.trim() ? splitRefs(rest) : [];
      ctx.onProgress?.('Compiling…', 0.2);
      const lh = await libHeadersFor([source, ...Object.values(ctx.project.headers || {})]);
      const r = await ctx.engine.check(unit, refs, { lang, headers: { ...lh.headers, ...ctx.project.headers }, extra: [...lh.extra, ...(opt && opt !== '-O3' ? [opt] : [])], report: sections.report || { context: 2, maxLines: 140 } });
      ctx.onProgress?.('', 1);
      if (!r.ok) return { output: `Compile failed (${r.ms} ms)${lh.used.length ? ` [library headers: ${lh.used.join(', ')}]` : ''}:\n${r.errors.slice(0, 6000)}`, summary: 'compile error', data: { ok: false } };
      const lines = [];
      if (lh.used.length) lines.push(`Library headers in use: ${lh.used.join(', ')} (from their pinned upstream source)`);
      if (fileArg || lineArg) lines.push(`Compiled as ${fileArg || 'unit.cpp'}${lineArg ? `, first line numbered ${lineArg}` : ''} (__FILE__ and __LINE__ follow it).`);
      if (opt !== '-O3' || lang !== 'objective-c++') lines.push(`Built as ${lang} at ${opt}${optArg || langArg ? ' (from this check\'s options)' : ` (the ${t.imageName || 'binary'} image's build settings)`}.`);
      if (r.errors) lines.push('Compiler warnings:\n' + r.errors.slice(0, 1500) + '\n');
      if (!r.results.length) lines.push(`Compiled, but none of its functions exist in the binary under these names. Your object defines:\n${r.objFunctions.slice(0, 30).map((n) => '  ' + n).join('\n')}\nCheck the namespaces, parameter types and const-ness: the mangled name must be identical.`);
      const sums = [];
      // Code that comes from headers (std::, compiler-generated, third-party) is not the user's work:
      // skip it unless it was named explicitly.
      const named = new Set(refs.map((x) => { try { return t.resolveFunction(x).name; } catch { return x; } }));
      const skipped = { std: 0, runtime: 0, lib: 0 };
      r.results = r.results.filter((x) => {
        if (named.has(x.fn.name)) return true;
        const k = classify(x.fn.name, x.fn.pretty);
        if (!k) return true;
        skipped[k === 'std' || k === 'runtime' ? k : 'lib']++;
        return false;
      });
      if (!r.results.length && (skipped.std + skipped.runtime + skipped.lib)) lines.push('Only header-generated code (std::, compiler-generated or library functions) from your source exists in the binary; those are not scored. Make sure your game functions have the exact names from `disasm`.');
      for (const x of r.results) {
        const name = x.fn.pretty || x.fn.name;
        if (x.missing) {
          lines.push(`✗ ${name}: not in your object. Expected mangled name ${x.fn.name}. Your object has:\n${x.have.slice(0, 20).map((n) => '  ' + n).join('\n')}`);
          sums.push('missing');
          continue;
        }
        ctx.project.recordCheck(x.fn.name, x.ratio, x.exact, source);
        if (x.exact) { lines.push(`✓ ${name}: MATCHES (${x.targetCount} instructions)`); sums.push('✓'); }
        else {
          lines.push(`≈ ${name}: ${pct(x.ratio)} (${x.equal} of ${x.targetCount} target instructions line up; yours has ${x.mineCount})${x.structure ? `; structure ${pct(x.structure.ratio)}, ${x.structure.changed} line${x.structure.changed === 1 ? '' : 's'} differ in shape${x.structure.changed <= 12 ? ' — registers, stack slots or block order: see look … frame / layout' : ''}` : ''}\n-  only in the original   +  only in yours\n${x.text}`);
          if (x.diagnosis?.length) lines.push('diagnosis:\n' + x.diagnosis.map((d) => `  ${d.kind}: ${d.say}`).join('\n'));
          // the original embeds a source path (a log or assert's __FILE__): say how to compile under it
          const paths = [...new Set(t.disasm(x.fn).filter((i) => i.ref?.norm.startsWith('str:') && /^\/.*\.(mm|m|cpp|cc|c|h|hpp)$/.test(i.ref.norm.slice(4))).map((i) => i.ref.norm.slice(4)))];
          if (paths.length && !fileArg) lines.push(`   (the original uses the source path "${paths[0]}"${paths.length > 1 ? ` and ${paths.length - 1} more` : ''}: its __FILE__. Compile with \`check file=${paths[0]} line=<number of your first line>\` so __FILE__ and __LINE__ come out the same, or put \`#line <n>\` lines in the source to set the line numbers of particular functions.)`);
          sums.push(pct(x.ratio));
        }
      }
      // The harness tries source rewrites on its own when one function is close but not matching (a permuter):
      // compiles are cheap on the device, rounds with the agent are not.
      const near1 = r.results.filter((x) => !x.missing && !x.exact); let permuted = null;
      if (near1.length === 1 && near1[0].ratio >= 0.5 && (ctx.settings?.autoPermute ?? true) && !sections.noPermute) {
        const fnName = near1[0].fn.name, budget = ctx.settings?.permuteBudget || 24;
        const opts = { lang, headers: { ...lh.headers, ...ctx.project.headers }, extra: [...lh.extra, ...(opt && opt !== '-O3' ? [opt] : [])] };
        const score = async (src) => { const c = await ctx.engine.check(fileArg || lineArg ? `#line ${lineArg || 1} "${fileArg || 'unit.cpp'}"\n` + src : src, [fnName], opts); if (!c.ok) return -1; const x = c.results[0]; return !x || x.missing ? -1 : x.exact ? 1 : x.ratio; };
        try {
          const p = await permute(source, score, { budget, weights: ctx.permuteWeights?.(), onStep: (n, b) => ctx.onProgress?.(`Trying rewrites ${n}/${b}…`, n / b) });
          if (p.score > near1[0].ratio + 1e-9) {
            const a = source.split('\n'), b = p.best.split('\n'); const ch = [];
            for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) { if (a[k] != null) ch.push('-  ' + a[k]); if (b[k] != null) ch.push('+  ' + b[k]); }
            lines.push(`harness tried ${p.tried} rewrites: ${p.score >= 1 ? 'MATCH' : pct(p.score)} with ${p.steps.map((x) => x.name.replace(/#\d+$/, '')).join(' + ')}:\n${ch.slice(0, 16).join('\n')}`);
            if (p.score >= 1) ctx.project.recordCheck(fnName, 1, true, p.best);
          } else lines.push(`harness tried ${p.tried} rewrites; none scored better.`);
          permuted = { fn: fnName, from: near1[0].ratio, score: p.score, tried: p.tried, steps: p.steps.map((x) => x.name.replace(/#\d+$/, '')), best: p.best, log: p.log || [] };
        } catch {}
        ctx.onProgress?.('', 1);
      }
      ctx.save();
      const sk = Object.entries(skipped).filter(([, n]) => n).map(([k, n]) => `${n} ${k === 'std' ? 'std::' : k === 'runtime' ? 'compiler-generated' : 'library'}`);
      lines.push(`\n(compiled in ${(r.ms / 1000).toFixed(1)} s${sk.length ? `; not scored: ${sk.join(', ')} functions from headers` : ''})`);
      return { output: lines.join('\n'), summary: sums.join(' ') || 'no functions', data: { source, opts: { lang, opt, fileArg, lineArg }, permuted, results: r.results.map((x) => ({ name: x.fn.name, pretty: x.fn.pretty, exact: x.exact, ratio: x.ratio, structure: x.structure, text: x.text, missing: x.missing, rows: x.rows, regions: x.regions, diagnosis: x.diagnosis })) } };
    },

    async header({ args, sections }) {
      const name = (args || '').trim().replace(/^["<]|[">]$/g, '');
      if (!/^[\w./-]+\.(h|hpp|hh|inc)$/.test(name)) throw new Error('header needs a file name like boundless_types.h');
      if (sections.content != null) {
        const was = ctx.project.headers[name];
        ctx.project.headers[name] = sections.content + '\n';
        ctx.save();
        if (ctx.kb) await ctx.kb.put({ kind: 'header', name, data: { path: name, text: ctx.project.headers[name] }, evidence: [{ type: 'compile', ref: name, note: 'used by check' }] }, { by: 'agent', merge: true }).catch(() => {}); // the store mirrors the project headers
        return { output: `${was == null ? 'Created' : 'Replaced'} ${name} (${sections.content.split('\n').length} lines). #include "${name}" to use it.`, summary: was == null ? 'created' : 'replaced' };
      }
      const h = ctx.project.headers[name];
      if (h == null) throw new Error(`No header ${name}. Existing: ${Object.keys(ctx.project.headers).join(', ') || 'none'}`);
      return { output: h, summary: `${h.split('\n').length} lines` };
    },

    async headers() {
      const hs = Object.entries(ctx.project.headers);
      return { output: hs.map(([n, t]) => `${n}  (${t.split('\n').length} lines)`).join('\n') || 'No headers yet.', summary: `${hs.length} headers` };
    },

    async source({ args }) {
      const f = T().resolveFunction(args);
      const s = ctx.project.fns[f.name];
      if (!s?.source) return { output: `No source saved for ${f.pretty || f.name} yet.`, summary: 'none' };
      return { output: `// best: ${pct(s.best || 0)}${s.status === 'matched' ? ' (MATCHED)' : ''}\n${s.source}`, summary: s.status === 'matched' ? 'matched' : pct(s.best || 0) };
    },

    async note({ args, sections }) {
      const f = T().resolveFunction(args);
      if (!sections.text?.trim()) throw new Error('note needs `=== text`.');
      ctx.project.fn(f.name).note = sections.text.trim();
      ctx.save();
      return { output: `Noted on ${f.pretty || f.name}.`, summary: 'saved' };
    },

    async libs() {
      const t = T(), tags = libTags(), cnt = {}, bytes = {};
      for (const f of t.functions) { const id = tags.get(f.name) || 'game'; cnt[id] = (cnt[id] || 0) + 1; bytes[id] = (bytes[id] || 0) + f.size; }
      const man = libManifest();
      const rows = LIBS.map((l) => `${l.id.padEnd(8)} ${String(cnt[l.id] || 0).padStart(6)} fns ${(((bytes[l.id] || 0) / 1024) | 0).toString().padStart(6)} KB  ${l.name} ${l.version}  [${l.kind}${l.archive ? ', source fetchable' : ''}${man[l.id] ? `, ${man[l.id].exact.length} reproduced exactly` : ''}]`);
      const src = await Promise.all(LIBS.filter((l) => l.archive).map(async (l) => ((await libSourceGet(l.id)) ? l.id : null)));
      return { output: `game code: ${cnt.game || 0} fns, ${(((bytes.game || 0) / 1024) | 0)} KB\n${rows.join('\n')}\n\nsource already on this device: ${src.filter(Boolean).join(', ') || 'none'}\nRun \`lib <id>\` for the version evidence, flags and match rate.`, summary: `${LIBS.length} libraries` };
    },

    async lib({ args }) {
      const id = (args || '').trim().toLowerCase();
      const l = libById(id);
      if (!l) throw new Error(`Unknown library "${args}". Known: ${LIBS.map((x) => x.id).join(', ')}.`);
      const t = T(), tags = libTags();
      const fns = t.functions.filter((f) => tags.get(f.name) === id);
      const state = l.archive ? await libSourceState(id) : 'none';
      return { output: [
        `${l.name}  ${l.version}  [${l.kind}]`,
        `source: ${l.source}`,
        l.archive ? `fetch with: look lib:${id} fetch   (${state === 'ok' ? 'on this device, verified against the expected hashes' : state === 'stale' ? 'stored copy is an older version; it is downloaded again on next use' : 'not downloaded yet'})` : 'no public source to fetch',
        `how it was built: ${l.flags}${l.lang ? `  (language ${l.lang}, ${l.opt})` : ''}`,
        `check lib:${id} <file> compiles it with: ${l.compiler ? COMPILERS[l.compiler].label + ' (downloaded on first use)' : 'the game compiler (Apple clang 10)'}${l.visibility === 'default' ? ', default symbol visibility' : ''}`,
        `match against this binary: ${l.match}`,
        (() => { const m = libManifest()[id]; return m ? `reproduced byte-for-byte from upstream source (measured offline): ${m.exact.length} of ${m.members.length} functions; build: ${m.build}; tried: ${(m.tried || []).join('; ')}` : ''; })(),
        l.changes ? `what Turbulenz changed: ${l.changes}` : (l.archive ? 'what Turbulenz changed: nothing found (stock upstream source)' : ''),
        l.notes ? `notes: ${l.notes}` : '',
        `in the binary: ${fns.length} functions, ${fns.reduce((n, f) => n + f.size, 0)} bytes`,
        l.deps ? `needs headers from: ${l.deps.join(', ')}` : '',
        fns.length ? `largest:\n${fns.sort((a, b) => b.size - a.size).slice(0, 8).map((f) => '  ' + line(f)).join('\n')}` : '',
      ].filter(Boolean).join('\n'), summary: `${fns.length} functions` };
    },

    async libfetch({ args }) {
      const id = (args || '').trim().toLowerCase(), l = libById(id);
      if (!l) throw new Error(`Unknown library "${args}".`);
      const n = await fetchLibSource(l, ctx.onProgress);
      return { output: `Downloaded ${l.name} source: ${n} files, each checked against its expected git hash, stored on this device. Compile one with \`libcheck ${id} <path>\`.`, summary: `${n} files` };
    },

    async libcheck({ args }) {
      const [id, file, ...rest] = (args || '').trim().split(/\s+/);
      const l = libById((id || '').toLowerCase());
      if (!l || !file) throw new Error('usage: libcheck <library> <file|all> [opt=-O0] [lang=c] [compiler=xcode63|xcode7|xcode73|xcode82|xcode92|default]  (a file path from `libfetch`; `all` compiles the library as one unit where supported)');
      let own = await libSourceGet(l.id);
      if (!own && (await libSourceState(l.id)) === 'stale') { ctx.onProgress?.(`${l.name}: stored source is not the expected version, downloading it again…`, 0.05); await fetchLibSource(l, ctx.onProgress); own = await libSourceGet(l.id); }
      if (!own) throw new Error(`No ${l.name} source on this device yet. Run \`libfetch ${l.id}\` first.`);
      const headers = {};
      for (const [p, text] of Object.entries(own)) headers[`lib/${l.id}/${p}`] = text;
      for (const [to, from] of Object.entries(l.aliases || {})) if (own[from] && !own[to]) headers[`lib/${l.id}/${to}`] = own[from];
      for (const d of l.deps || []) { let ds = await libSourceGet(d); if (!ds && libById(d)?.archive) { await fetchLibSource(libById(d), ctx.onProgress); ds = await libSourceGet(d); } if (ds) for (const [p, text] of Object.entries(ds)) headers[`lib/${d}/${p}`] = text; }
      const isCxx = /\.(cc|cpp|cxx)$/.test(file);
      const prof = isCxx && l.cxx ? { ...l, ...l.cxx, cflags: [...(l.cflags || []), ...(l.cxx.cflags || [])] } : l;
      const opt = (rest.find((x) => x.startsWith('opt=')) || '').slice(4) || prof.opt || '-O3';
      const lang = (rest.find((x) => x.startsWith('lang=')) || '').slice(5) || prof.lang || (/\.c$/.test(file) ? 'c' : 'objective-c++');
      const wantComp = (rest.find((x) => x.startsWith('compiler=')) || '').slice(9) || prof.compiler || 'default';
      const dirs = new Set(['']); for (const id2 of [l.id, ...(l.deps || [])]) for (const sub of ['', '/include', '/lib', '/src', '/crypto/include', '/lib/vtls']) dirs.add(`/proj/include/lib/${id2}${sub}`);
      const extra = [opt, ...[...dirs].filter(Boolean).flatMap((d) => ['-I', d])];
      const unity = file === 'all' && l.unity;
      const path = `lib/${l.id}/${file.replace(/^\/+/, '')}`;
      if (!unity && !headers[path]) throw new Error(`${file} is not in the stored ${l.name} source. Some paths: ${Object.keys(own).filter((p) => /\.c$/.test(p)).slice(0, 12).join(', ')}`);
      const src = unity ? l.unity.split(/\s+/).map((f) => `#include "lib/${l.id}/${f}"`).join('\n') + '\n' : `#include "${path}"\n`;
      const opts = { headers, lang, extra: [...extra, ...(prof.cflags || [])], visibility: prof.visibility, stackProtector: prof.stackProtector, report: { context: 1, maxLines: 40 } };
      let used = wantComp, note = '';
      ctx.onProgress?.('Compiling ' + file + '…', 0.2);
      let r;
      try { r = await ctx.engine.check(src, [], { ...opts, compiler: wantComp }); }
      catch (e) {
        if (wantComp === 'default') throw e;
        note = `(${COMPILERS[wantComp]?.label || wantComp} is not available: ${String(e.message).split('\n')[0]}. Used the game's compiler instead, so expect fewer exact matches.)\n`;
        used = 'default';
        r = await ctx.engine.check(src, [], { ...opts, compiler: 'default' });
      }
      ctx.onProgress?.('', 1);
      if (!r.ok) return { output: `Compile failed:\n${r.errors.slice(0, 5000)}`, summary: 'compile error' };
      const done = r.results.filter((x) => !x.missing && x.targetCount >= 3);
      { // what this device has reproduced, per function (kept: the best result for each)
        const lc = ctx.project.libChecked || (ctx.project.libChecked = {}); const at = Date.now();
        for (const x of done) { const prev = lc[x.fn.name]; if (!prev || (x.exact && !prev.exact) || x.ratio > prev.ratio) lc[x.fn.name] = { lib: l.id, exact: !!x.exact, ratio: +x.ratio.toFixed(4), file, compiler: used, opt, at }; }
        ctx.save?.();
      }
      const exact = done.filter((x) => x.exact).length;
      const worst = done.filter((x) => !x.exact).sort((a, b) => a.ratio - b.ratio).slice(0, 5);
      return { output: note + `${file} with ${used === 'default' ? 'the game compiler (Apple clang 10)' : COMPILERS[used]?.label || used} at ${opt} (${lang}): ${exact} of ${done.length} functions byte-identical (${r.results.filter((x) => x.missing).length} named functions not found in your object).\n` + worst.map((x) => `≈ ${x.fn.pretty || x.fn.name}: ${pct(x.ratio)}\n${x.text}`).join('\n\n'), summary: `${exact}/${done.length} exact`, data: { lib: l.id, file, compiler: used, opt, results: done.map((x) => ({ name: x.fn.name, exact: !!x.exact, ratio: x.ratio })) } };
    },

    async classes({ args }) {
      const db = await CDB();
      const q = (args || '').trim();
      const hits = db.find(q || '', { limit: 80, filter: (c) => !/^std::|^__cxxabiv1|^__gnu_cxx/.test(c.name) });
      const ln = (c) => `${c.name}${c.bases.length ? ' : ' + c.bases.map((b) => b.name.split('::').pop()).join(', ') : ''}  (${c.methods.length} methods${c.polymorphic ? `, ${db.slots(c).length} virtual slots` : ''}${c.derived.length ? `, ${c.derived.length} derived` : ''})`;
      return { output: hits.length ? hits.map(ln).join('\n') + (hits.length === 80 ? '\n… (narrow the pattern)' : '') : 'No classes match.', summary: `${hits.length} classes` };
    },

    async class({ args }) {
      const db = await CDB(); const t = T();
      // `class X header` adds the header skeleton (it repeats the fields as C++, so only on request)
      const wantHeader = /\s+header\s*$/.test(args || ''); args = (args || '').replace(/\s+header\s*$/, '');
      if (t.objc().classes.some((x) => x.name === (args || '').trim())) return tools.objc({ args });
      const c = db.resolve(args || '');
      const anc = db.ancestors(c), desc = db.descendants(c);
      const out = [`${c.kind} ${c.name}${c.polymorphic ? ' (polymorphic)' : ''}${c.objc ? ' (Objective-C)' : ''}`];
      out.push(anc.length ? 'bases:\n' + anc.map((b) => `  ${'  '.repeat(b.depth)}${b.virtual ? 'virtual ' : ''}${b.name}${b.offset ? ` at +0x${b.offset.toString(16)}` : ''}${b.inferred ? `  (inferred from ${b.inferred})` : ''}`).join('\n') : 'bases: none found');
      if (desc.length) out.push(`derived (${desc.length}):\n` + desc.slice(0, 40).map((d) => `  ${'  '.repeat(d.depth)}${d.name}`).join('\n') + (desc.length > 40 ? `\n  … ${desc.length - 40} more (use \`hierarchy\`)` : ''));
      const sl = db.slots(c);
      if (sl.length) out.push(`vtable ${c.vtable.symbol} (${sl.length} slots):\n` + sl.map((x) => `  [${x.i}] ${x.text}${x.owner && x.owner !== 'own' ? '  — ' + x.owner : ''}`).join('\n'));
      const fs = db.fields(c);
      if (fs.length) out.push('fields (this-relative accesses in its methods; offset size reads/writes):\n' + fs.map((f) => `  +0x${f.off.toString(16).padStart(2, '0')}  ${[...f.sizes].sort().join('/') || '?'} B  ${f.vptr ? 'vtable pointer' : (f.reads || f.writes ? `${f.reads}r ${f.writes}w` : '') + (f.sub ? (f.reads || f.writes ? ', ' : '') + 'address taken (sub-object, array or member object)' : '')}`).join('\n'));
      const roles = { ctor: 'constructors', dtor: 'destructors', method: 'methods', instance: 'instance methods', class: 'class methods' };
      for (const [role, label] of Object.entries(roles)) {
        const ms = c.methods.filter((m) => m.role === role);
        if (!ms.length) continue;
        out.push(`${label} (${ms.length}):\n` + ms.slice(0, 80).map((m) => { const f = t.fnByName.get(m.fn); return `  ${f ? hex(f.addr) : ''} ${String(m.size).padStart(5)} B  ${m.virtual ? 'virtual ' : ''}${m.name}(${m.params})${m.cv ? ' ' + m.cv : ''}${statusOf(f || {}) ? '  [' + statusOf(f) + ']' : ''}`; }).join('\n') + (ms.length > 80 ? `\n  … ${ms.length - 80} more` : ''));
      }
      out.push(wantHeader ? 'starting point for a header:\n' + db.skeleton(c) : `(a header skeleton: \`class ${c.name.replace(/^turbulenz::boundless::/, 'tb::')} header\`; to document it, \`type set\`)`);
      return { output: out.join('\n\n'), summary: `${c.methods.length} methods` };
    },

    async objc({ args }) {
      const t = T(), o = t.objc(), q = (args || '').trim();
      const all = [...o.classes.map((c) => ({ k: 'class', n: c.name, c })), ...o.categories.map((c) => ({ k: 'category', n: `${c.class} (${c.name})`, c })), ...o.protocols.map((p) => ({ k: 'protocol', n: p.name, c: p }))];
      if (!all.length) return { output: 'No Objective-C classes, categories or protocols are defined in this binary.', summary: 'none' };
      const exact = all.filter((x) => x.n === q || (x.k === 'category' && x.c.name === q));
      if (!q || !exact.length) {
        let re = null; if (q) { try { re = new RegExp(q, 'i'); } catch { re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } }
        const hits = all.filter((x) => !re || re.test(x.n));
        if (hits.length === 1) return tools.objc({ args: hits[0].k === 'category' ? hits[0].c.name : hits[0].n });
        const ln = (x) => x.k === 'class' ? `class ${x.n} : ${x.c.super || '(root)'}  ${x.c.methods.length} methods, ${x.c.ivars.length} ivars, ${x.c.instanceSize} bytes${x.c.protocols.length ? ' <' + x.c.protocols.join(', ') + '>' : ''}`
          : x.k === 'category' ? `category ${x.n}  ${x.c.methods.length} methods` : `protocol ${x.n}  ${x.c.required.length + x.c.requiredClass.length} required, ${x.c.optional.length + x.c.optionalClass.length} optional`;
        return { output: hits.map(ln).join('\n') + '\n\n(`objc <name>` for the @interface, ivar offsets and each method\'s status)', summary: `${hits.length} entries` };
      }
      const x = exact[0];
      if (x.k === 'protocol') return { output: protocolFor(x.c), summary: 'protocol' };
      const c = x.c, out = [];
      if (x.k === 'class') {
        out.push(`${c.name} : ${c.super || '(root class)'} — instance size ${c.instanceSize} bytes, its ivars start at ${c.instanceStart}${c.cxxStructors ? '; has C++ ivars (the compiler emits .cxx_construct/.cxx_destruct)' : ''}${c.arc || t.importNames.has('_objc_storeStrong') || t.importNames.has('_objc_release') ? '; built with ARC' : '; manual retain/release (no ARC)'}`);
        out.push('@interface recovered from the runtime metadata (exact: names, types, ivar order and offsets):\n' + interfaceFor(c));
        const used = o.protocols.filter((p) => c.protocols.includes(p.name));
        if (used.length) out.push('its own protocols:\n' + used.map(protocolFor).join('\n\n'));
      } else out.push(`@interface ${c.class} (${c.name})\n` + c.methods.map((m) => `${m.cls ? '+' : '-'} ${m.sel}  ${m.types}`).join('\n') + '\n@end');
      out.push('implementations:\n' + c.methods.map((m) => { const f = m.imp && t.fnByName.get(m.imp); return `  ${f ? hex(f.addr) + ' ' + String(f.size).padStart(5) + ' B' : '            '}  ${m.cls ? '+' : '-'}[${x.k === 'class' ? c.name : c.class + '(' + c.name + ')'} ${m.sel}]${f && statusOf(f) ? '  [' + statusOf(f) + ']' : ''}`; }).join('\n'));
      return { output: out.join('\n\n'), summary: `${c.methods.length} methods` };
    },

    async hierarchy({ args }) {
      const db = await CDB();
      const c = db.resolve(args || '');
      const root = (() => { let x = c; const seen = new Set(); while (x.bases[0] && !seen.has(x.name)) { seen.add(x.name); const b = db.classes.get(x.bases[0].name); if (!b) break; x = b; } return x; })();
      const lines = []; let n = 0;
      const walk = (x, d) => { if (n++ > 400) return; lines.push(`${'  '.repeat(d)}${x.name === c.name ? '▶ ' : ''}${x.name}${x.polymorphic ? '' : ' (no vtable)'}`); for (const k of x.derived) { const kc = db.classes.get(k); if (kc) walk(kc, d + 1); } };
      walk(root, 0);
      return { output: lines.join('\n') + (n > 400 ? '\n… (truncated tree; ask about a subclass)' : ''), summary: `${n} classes` };
    },

    async templates({ args }) {
      const db = await CDB();
      const q = (args || '').trim().toLowerCase();
      const fams = [...db.templates.entries()].filter(([f]) => !/^std::/.test(f) && f.toLowerCase().includes(q)).sort((a, b) => b[1].length - a[1].length).slice(0, 40);
      return { output: fams.map(([f, inst]) => `${f}  ×${inst.length}\n${inst.slice(0, 8).map((i) => '    ' + i).join('\n')}${inst.length > 8 ? '\n    …' : ''}`).join('\n') || 'No template families match.', summary: `${fams.length} families` };
    },

    async status() {
      const t = T(), p = ctx.project.progress(gameTotal());
      const recent = Object.entries(ctx.project.fns).filter(([, v]) => v.status).sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0)).slice(0, 15);
      return {
        output: `${p.matched} matched, ${p.attempted} attempted, of ${p.total.toLocaleString('en')} game-code functions (library code excluded).\n\nRecent:\n${recent.map(([n, v]) => `  ${v.status === 'matched' ? '✓' : pct(v.best || 0).padStart(6)}  ${t.pretty(n)}`).join('\n') || '  (none)'}`,
        summary: `${p.matched} matched`,
      };
    },
  };
  Object.assign(tools, makeAssetTools());
  if (ctx.kb) Object.assign(tools, makeKbTools({ ctx, T, CDB, tuMap, isGame, libOf, line, statusOf, tools, xrefIndex: ensureXrefs, libHeadersFor }).tools);
  // Internal tools: the agent reaches them only through the verbs (wb/verbs.js), which add the harness's context.
  for (const [k, fn] of Object.entries(tools)) if (typeof fn === 'function') tools[k] = async (o = {}) => fn.call(tools, { ...o, args: expandArgs(o.args) });
  Object.defineProperty(tools, '_x', { enumerable: false, value: { T, tuMap, FPX, TYPES, TYPES_FOR, typesReady: () => !!T().fieldVotes, CDB, libOf, isGame, gameFns, harnessNotes, ensureXrefs, statusOf, gameTotal, libHeadersFor, imageProfile, shortName } });
  return tools;
}

/** Split "a(int, b) c" style lists: commas inside parentheses/templates don't split. */
export function splitRefs(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if ('(<['.includes(ch)) depth++;
    if (')>]'.includes(ch)) depth--;
    if (depth === 0 && (ch === ';' || ch === '\n')) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  // Space-separated plain names (no parentheses) are several refs.
  return out.flatMap((r) => (/[(<]/.test(r) ? [r] : r.split(/\s+/)));
}
