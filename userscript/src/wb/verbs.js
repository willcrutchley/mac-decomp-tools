import { makeKit } from '../../../engine/src/slice.js';
// The agent's ten verbs. Four read (look, find, sql, todo), one tests (check), three record (say, write, ask) and two
// support the rest (team, help). Every earlier tool is a lens of `look`, a filter of `find` or a table for `sql`;
// the old names are gone. Every line that names something starts with its reference, so it can be pasted back.
import { makeResolver, parseRef, refsIn, shortName, hexOff, posOffset, KINDS, scopeOf } from './refs.js';
import { parseSay, FORMS, PREDICATES, short, CONFIDENCE } from './claims.js';
import { parseLayoutDump, compareLayout, synthHeader } from './layout.js';
import { namesFromKeys, namesFromFormats, serialPairs, fieldOrder, returnTypeOf, cxxReturn } from './names.js';
import { makeHarness } from './harness.js';
import { makeSql, table, TABLES } from './sql.js';
import { TranslationMemory } from '../../../engine/src/tm.js';
import { lineTable } from '../../../engine/src/dwarfline.js';
import { fieldTypesOf, sizesFromRuns } from '../../../engine/src/typeflow.js';
import { permute } from '../../../engine/src/permute.js';
import { senders, commandCode, systemOrder } from '../protomap.js';
import { familyOf } from '../doctools.js';
import { LIBS, libById, libReproduced, libManifest, COMPILERS } from '../libs.js';
import { VERBS, LENSES } from './verbdefs.js';
export { VERBS, LENSES };

const hex = (n) => '0x' + Number(n).toString(16);
const pct = (r) => (r * 100).toFixed(1) + '%';
const NS = /\bturbulenz::boundless::/g;

/**
 * ctx: {internal (tools with ._x), claims, kb, project, settings, engine, actor(), round(), seen() (harness per chat),
 *       agentTools, sqlLoader(), save(), onProgress(), assets() → paths, tm (TranslationMemory holder {get, save}), outputs {get(hash)}}
 */
/** Internal outputs name the earlier tools in their hints; say the same thing with the verbs. */
const OLD = {
  disasm: (a) => `look ${a.split(/\s+grep\s+/)[0]} code${/grep/.test(a) ? ' grep ' + a.split(/\s+grep\s+/)[1] : ''}`, study: (a) => `look ${a}`, dossier: (a) => `look type:${a}`, class: (a) => `look type:${a.replace(/\s*header$/, '')}${/header$/.test(a) ? ' header' : ''}`,
  xrefs: (a) => `look ${a} callers`, xref: (a) => `look ${a} users`, tu: (a) => `look unit:${a} functions`, tus: (a) => `find ${a} kind:unit`, strings: (a) => `find ${a} kind:str`,
  vtable: (a) => `look type:${a} vtable`, vtables: (a) => `look type:${a} family`, fieldmap: (a) => `look type:${a} fieldmap`, fieldtypes: (a) => `look type:${a} fields`, inline: (a) => `look type:${a.split(' ')[0]} fields`,
  cfg: (a) => `look ${a} cfg`, calltree: (a) => `look ${a.replace(/\s*up\b/, '')} ${/\bup\b/.test(a) ? 'callers' : 'calls'}`, similar: (a) => `look ${a} similar`, flow: (a) => `look ${/\(|::/.test(a) ? a : 'cmd:' + a} flow`, deps: (a) => `look unit:${a} deps`, mddoc: (a) => `look unit:${a} doc`,
  senders: (a) => (a ? `look cmd:${a} senders` : 'find kind:cmd'), wire: (a) => `look cmd:${a} bytes`, parsers: (a) => `look msg:${a}`, systems: () => 'look sys:<name> order', hierarchy: (a) => `look type:${a} users`, objc: (a) => `look type:${a} objc`,
  source: (a) => `look ${a} code`, note: (a) => `say ${a} note "…"`, header: (a) => `write unit:${a} header`, headers: () => 'find kind:unit', more: () => 'look more', status: () => 'look', info: () => 'look', image: (a) => (a ? `look image:${a} use` : 'look image:main'),
  lib: (a) => `look lib:${a}`, libs: () => 'sql select * from libs', libfetch: (a) => `look lib:${a} fetch`, libcheck: (a) => `check lib:${a}`, asset: (a) => `look asset:${a.split(' ')[0]}${/\bhex\b/.test(a) ? ' bytes' : /\bjson|msgpack\b/.test(a) ? ' tree' : ''}`, assets: (a) => `find ${a} kind:asset`, assetfetch: (a) => `look asset:${a} fetch`, steam: () => 'look asset:<path>',
  kb: (a) => (/^set\s+(\w+)\s+(\S+)/.test(a) ? `say ${a.replace(/^set\s+(\w+)\s+(\S+).*/, '$1:$2')} …` : /^get\s+/.test(a) ? `look ${a.replace(/^get\s+/, '')}` : `find ${a}`), type: (a) => (/^set\s+/.test(a) ? `write type:${a.replace(/^set\s+/, '')} struct` : /^header\s+/.test(a) ? `look type:${a.replace(/^header\s+/, '')} header` : `look type:${a}`),
  ksy: (a) => (/^set\s+/.test(a) ? `write ${a.replace(/^set\s+/, '')} ksy` : /^test\s+(\S+)\s+(\S+)/.test(a) ? a.replace(/^test\s+(\S+)\s+(\S+).*/, 'look asset:$2 bytes ksy=$1') : `look ${a} card`), doc: (a) => (/^set\s+/.test(a) ? `write page:${a.replace(/^set\s+/, '')} page` : `look page:${a}`),
  glossary: (a) => `find ${a} kind:term`, tour: (a) => `look tour:${a}`, catalogue: () => 'find kind:comp', atlas: (a) => `sql select family, count(*), sum(matched) from units group by family`, hot: () => 'sql select ref, callers from fns where lib is null order by callers desc',
  task: (a) => `team task ${a}`.trim(), tell: (a) => `team tell ${a}`, claim: (a) => `team claim ${a}`.trim(), agents: () => 'team', wish: (a) => `ask tools ${a}`, templates: (a) => `find ${a} kind:type`, classes: (a) => `find ${a} kind:type`, threads: () => 'find thread', rendertargets: () => 'find CreateRenderTarget', export: () => 'look',
};
export function inVerbs(text) {
  return String(text).replace(/`([a-z]+)((?: [^`\n]*)?)`/g, (m, tool, rest) => { const f = OLD[tool]; if (!f || VERBS[tool] && !['find', 'check', 'todo', 'help', 'ask'].includes(tool)) return m; if (VERBS[tool]) return m; try { return '`' + f(rest.trim()).trim() + '`'; } catch { return m; } });
}

export function makeVerbs(ctx) {
  const I = ctx.internal; const X = I._x; const { claims } = ctx;
  const T = () => X.T();
  const callName = (n) => T().pretty(n) || n;
  // matched: the project record, or the shared record (exact scores and matched sources from anyone): one notion, so a ✓ never ranks as open work
  const isMatched = (f) => ctx.project.fns[f.name]?.status === 'matched' || !!claims?.matched?.(f.name, fnRefOf(f));
  const scoreOf = (f) => ctx.project.fns[f.name]?.best || 0;
  const sourceOf = (f) => claims.value(fnRefOf(f), 'source', 'source')?.value || ctx.project.fns[f.name]?.source || '';
  const actor = () => ctx.actor?.() || 'lead';
  const roundRef = () => ctx.round?.() || null;
  const units = () => { try { return X.tuMap().tus.filter((u) => u.kind === 'game'); } catch { return []; } };
  let cmdCache = null; const cmds = () => (cmdCache ||= (() => { try { return senders(T()); } catch { return []; } })());
  let classesMap = null;
  const R = makeResolver({
    t: T, units, cmds, msgs: () => T().functions.filter((f) => /Protocol::_parse_(\w+)/.test(f.pretty || '')).map((f) => /_parse_(\w+)/.exec(f.pretty)[1]),
    systems: () => { try { return systemOrder(T(), T().xrefs).map((s) => s.name || s); } catch { return []; } },
    classes: () => T().classDB?.classes || classesMap, strings: () => Object.keys(T().xrefs?.strings || {}).filter((s) => s.length < 80),
    kb: ctx.kb, claims, assets: () => ctx.assets?.() || [], libs: () => LIBS.map((l) => l.id),
    images: () => [...(ctx.engine.images?.keys() || [])], agents: () => (ctx.agentNames?.() || []),
  });
  const fnRefOf = (f) => R.fnRef(f);
  const TMH = ctx.tm || { tm: new TranslationMemory(), get() { return this.tm; }, save() {} };
  const background = new Map(); // fn name → permuter result found between rounds
  // libraries: what each is, how it was built, and what has been reproduced (offline manifest + this device's checks)
  const libDone = (name) => { const d = ctx.project.libChecked?.[name]; return d?.exact ? 'device' : libReproduced(name) ? 'offline' : null; };
  let libFnsCache = null;
  const libFns = () => { const t = T(); if (libFnsCache?.sha === t.sha) return libFnsCache.m; const m = new Map(); for (const f of t.functions) { const id = X.libOf(f); if (id) { if (!m.has(id)) m.set(id, []); m.get(id).push(f); } } libFnsCache = { sha: t.sha, m }; return m; };
  const compilerOf = (l) => (l.compiler ? COMPILERS[l.compiler]?.label || l.compiler : 'the game compiler (Apple clang 10)');
  const libSummary = (id) => {
    const l = libById(id); if (!l) return null; const fs = libFns().get(id) || []; const done = fs.filter((f) => libDone(f.name)).length;
    if (l.kind === 'runtime') return `lib:${id} is ${l.name}: compiler output from the game's own source, never checked on its own.`;
    return `lib:${id} = ${l.name} ${l.version}; ${fs.length} functions in the binary, ${done} reproduced byte-for-byte${l.kind === 'closed' ? '; closed source, nothing to compile' : `; built with ${compilerOf(l)}${l.visibility === 'default' ? ', default visibility' : ''}${l.stackProtector ? ', -fstack-protector' : ''}; \`look lib:${id} fetch\` downloads its pinned source, \`check lib:${id} <file>\` compiles a file and scores every function in it`}.`;
  };
  const libNote = (f) => {
    const id = X.libOf(f); if (!id) return null; const l = libById(id); if (!l) return null;
    if (l.kind === 'runtime') return `${fnRefOf(f)} is not game code (${l.name}): the compiler made it from the game's source and headers. Work on the game function that uses it.`;
    const d = libDone(f.name); const dc = ctx.project.libChecked?.[f.name];
    return `${fnRefOf(f)} is library code from lib:${id} (${l.name} ${l.version}), not game code: never hand-decompile it. ` + (d === 'device' ? `Reproduced byte-for-byte on this device from ${dc.file}.` : d === 'offline' ? 'Already reproduced byte-for-byte from the upstream source.' : dc ? `Best so far ${Math.round(dc.ratio * 100)}% from ${dc.file}.` : l.kind === 'closed' ? 'Its source is not public.' : `Compile its upstream source instead: \`check lib:${id} <file>\` (${compilerOf(l)}).`);
  };
  // the harness never waits for the fingerprint index to be built: it uses it once ready (a stored one loads in a moment)
  const fpxSoon = () => { const t = T(); if (t.fpIndex) return Promise.resolve(t.fpIndex); const p = X.FPX(); p.catch(() => {}); return Promise.race([p, new Promise((r) => setTimeout(() => r(null), 400))]); };
  const H = makeHarness({ libNote, libSummary, libOf: X.libOf, T, FPX: fpxSoon, TYPES: X.TYPES, TYPES_FOR: X.TYPES_FOR, CDB: X.CDB, tm: () => TMH.get(), claims, fnRef: fnRefOf, isMatched, scoreOf, sourceOf, actor, seen: () => ctx.seen(), permuted: (n) => background.get(n), isGame: X.isGame, fieldTypesOf });
  claims.factVersion = (ref) => { try { const p = parseRef(ref); if (p.kind !== 'fn') return null; const f = T().resolveFunction(p.name); return f ? `${f.size}` : null; } catch { return null; } };

  const need = (r) => { if (r.error) throw new Error(`${r.error}.${r.near?.length ? ' Did you mean: ' + r.near.join(', ') + '?' : ''}`); return r; };
  const resolve = (s, o) => need(R.resolve(s, o));
  const run = async (tool, args, sections = {}) => { const r = await I[tool]({ args, sections }); if (r && typeof r.output === 'string') r.output = inVerbs(r.output); return r; };
  const out = (output, summary, refs = [], data) => ({ output, summary, refs, data });
  const clsOfFn = (f) => scopeOf(f.pretty);
  const typeRef = (cls) => 'type:' + shortName(cls);
  const fullType = (name) => { const db = T().classDB; if (!db) return name; if (db.classes.has(name)) return name; if (db.classes.has('turbulenz::boundless::' + name)) return 'turbulenz::boundless::' + name; try { return db.resolve(name).name; } catch { return name; } };
  const claimLines = (subj, deep = true, n = 10) => {
    const cs = claims.current(subj, { deep }); if (!cs.length) return [];
    return cs.slice(-n).map((c) => `${c.subj} ${c.form ? 'write ' + c.form : c.pred} ${c.form ? `(${String(c.value).split('\n').length} lines)` : short(c.value, 70)}  [${claims.confOf(c)}${claims.stateOf(c) !== 'current' ? ', ' + claims.stateOf(c) : ''} · ${c.by}${c.round ? ' · ' + c.round : ''}${c.ev?.length ? ' · ' + c.ev.length + ' ev' : ''}]`);
  };
  const qLines = (subj) => claims.open(subj).slice(0, 5).map((q) => `q:${q.q} ${q.subj} ${q.text}`);
  const more = (cmd) => `more: ${cmd}`;

  // ---------------------------------------------------------------- look: cards
  async function fnCard(f, ref) {
    const t = T(); const st = ctx.project.fns[f.name]; const L = [];
    let unit = null; try { unit = X.tuMap().byFn.get(t.functions.indexOf(f)); } catch {}
    const cls = clsOfFn(f); let slot = null;
    try { const db = await X.CDB(); const c = db.classes.get(cls); if (c) { const i = db.slots(c).findIndex((s) => s.fn === f.name); if (i >= 0) slot = i; } } catch {}
    L.push(`${ref}  ${hex(f.addr)}  ${f.size} B${unit ? '  unit:' + unit.file : ''}${cls ? '  ' + typeRef(cls) : ''}${slot != null ? '  vtable #' + slot : ''}`);
    L.push(`  ${(f.pretty || f.name).replace(NS, '')}`);
    L.push(`  state: ${st?.status === 'matched' ? 'matched ✓' : st?.best ? `attempted, best ${pct(st.best)}` : 'not started'}${X.libOf(f) ? `  (library: ${X.libOf(f)}, not game code)` : ''}`);
    const callees = t.callees(f).map((c) => ({ ...c, f: t.fnByName.get(c.name) }));
    const game = callees.filter((c) => c.f && X.isGame(c.f));
    if (callees.length) L.push(`  calls ${callees.length}: ${game.slice(0, 6).map((c) => fnRefOf(c.f) + (isMatched(c.f) ? ' ✓' : '')).join(', ')}${callees.length > game.length ? `; ${callees.length - game.length} library/std` : ''}`);
    const x = t.xrefs; if (x?.callers) { const cs = [...new Set([...(x.callers[f.name] || [])])].map((k) => t.functions[k]).filter(Boolean); L.push(`  called by ${cs.length}${cs.length ? ': ' + cs.slice(0, 4).map(fnRefOf).join(', ') : slot != null ? ' (through the vtable)' : ''}`); }
    const ins = t.disasm(f); const strs = [...new Set(ins.filter((i) => i.ref?.norm?.startsWith('str:')).map((i) => i.ref.norm.slice(4)))];
    if (strs.length) L.push(`  strings: ${strs.slice(0, 4).map((s) => JSON.stringify(s.slice(0, 40))).join(', ')}`);
    const offs = [...new Set(ins.flatMap((i) => [...i.text.matchAll(/\[rdi\+0x([0-9a-f]+)\]|\[rbx\+0x([0-9a-f]+)\]/g)].map((m) => parseInt(m[1] || m[2], 16))))].sort((a, b) => a - b);
    if (cls && offs.length) { let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(cls), cls); } catch {} L.push(`  fields: ${offs.slice(0, 8).map((o) => { const n = claims.value(`${typeRef(cls)}${hexOff(o)}`, 'name')?.value; const ty = claims.value(`${typeRef(cls)}${hexOff(o)}`, 'type')?.value || ft.find((x) => x.off === o)?.type; return `${hexOff(o)}${n ? ' ' + n : ''}${ty ? ' ' + ty : ''}`; }).join(', ')}${offs.length > 8 ? ` … ${offs.length - 8} more` : ''}`); }
    const cl = claimLines(ref, true, 6); if (cl.length) L.push('claims:', ...cl.map((l) => '  ' + l));
    const q = qLines(ref); if (q.length) L.push('questions:', ...q.map((l) => '  ' + l));
    const last = claims.touching(ref, 3).find((x) => x.kind === 'score' || x.kind === 'claim'); if (last) L.push(`last: ${last.kind === 'score' ? `check ${pct(last.s.ratio)}${last.s.round ? ' in ' + last.s.round : ''}` : `${last.c.by} said ${last.c.pred}${last.c.round ? ' in ' + last.c.round : ''}`}`);
    L.push(more(`look ${ref} code | cfg | calls | callers | similar | diff | draft | history`));
    return L.join('\n');
  }
  async function typeCard(name, ref) {
    const db = await X.CDB(); let c = null; try { c = db.resolve(fullType(name)); } catch {}
    const L = [];
    if (!c) { const e = ctx.kb?.resolve(name, 'type'); L.push(`${ref}${e ? '  (documented, not seen as a C++ class in the binary)' : ''}`); if (e?.data?.fields) L.push(`  ${e.data.fields.length} fields, size ${e.data.size ?? '?'}`); }
    else {
      const slots = db.slots(c); const own = slots.filter((s) => s.owner === 'own'); const obs = db.fields(c);
      let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(c.name), c.name); } catch {}
      const size = obs.length ? Math.max(...obs.map((a) => a.off + Math.max(1, ...a.sizes))) : 0;
      const methods = c.methods.map((m) => T().fnByName.get(m.fn)).filter(Boolean);
      const chain = db.ancestors(c).filter((b) => b.depth === 0 || true).slice(0, 5).map((b) => typeRef(b.name));
      L.push(`${ref}  ${c.kind || 'class'}${c.polymorphic ? ', polymorphic' : ''}${size ? `  reaches ${hex(size)}` : ''}${chain.length ? '  bases: ' + chain.join(' › ') : ''}`);
      L.push(`  methods ${methods.length} (${methods.filter(isMatched).length} matched)${slots.length ? `  vtable ${slots.length} slots, ${own.length} own` : ''}  derived ${c.derived.length}`);
      const named = obs.filter((a) => claims.value(`${ref}${hexOff(a.off)}`, 'name')).length;
      L.push(`  fields: ${new Set(obs.map((a) => a.off)).size} offsets used, ${ft.length} typed from calls, ${named} named`);
      const sz = [...sizesFromRuns(ft)]; if (sz.length) L.push(`  implied sizes: ${sz.slice(0, 3).map(([ty, n]) => `sizeof(${shortName(ty)}) = ${hex(n)}`).join(', ')}`);
      const sends = [...new Set(methods.flatMap((f) => T().callees(f).map((x) => /Protocol::SendCommand(\w+)\(/.exec(T().pretty(x.name) || '')?.[1]).filter(Boolean)))];
      if (sends.length) L.push(`  sends: ${sends.map((s) => 'cmd:' + s).join(', ')}`);
      const lay = ctx.kb?.ready ? ctx.kb.list('layout').find((l) => l.data?.screen === c.name || l.data?.screen === shortName(c.name)) : null; if (lay) L.push(`  layout: asset:${lay.data.asset || lay.name}`);
      const st = claims.value(ref, 'struct', 'struct'); L.push(`  layout written: ${st ? `yes (${st.by}, ${claims.confOf(st)})` : 'no: look ' + ref + ' header gives a start'}`);
    }
    const cl = claimLines(ref, true, 8); if (cl.length) L.push('claims:', ...cl.map((l) => '  ' + l));
    const q = qLines(ref); if (q.length) L.push('questions:', ...q.map((l) => '  ' + l));
    L.push(more(`look ${ref} fields | bytes | fieldmap | vtable | family | users | header | history`));
    return L.join('\n');
  }
  function unitCard(u, ref) {
    const done = u.game.filter(isMatched); const bytes = u.game.reduce((n, f) => n + f.size, 0);
    const classes = new Map(); for (const f of u.game) { const c = clsOfFn(f); if (c) classes.set(c, (classes.get(c) || 0) + 1); }
    const sends = [...new Set(u.game.flatMap((f) => T().callees(f).map((x) => /Protocol::SendCommand(\w+)\(/.exec(T().pretty(x.name) || '')?.[1]).filter(Boolean)))];
    const L = [`${ref}  ${familyOf(u.file)}  ${u.game.length} functions, ${(bytes / 1024).toFixed(1)} KB, ${done.length} matched (${pct(done.length / Math.max(1, u.game.length))})${u.path ? '\n  path: ' + u.path : ''}`];
    if (classes.size) L.push(`  classes: ${[...classes].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => `${typeRef(c)} (${n})`).join(', ')}`);
    if (sends.length) L.push(`  sends: ${sends.slice(0, 8).map((s) => 'cmd:' + s).join(', ')}`);
    const p = claims.value(ref, 'purpose'); if (p) L.push(`  purpose: ${p.value}`);
    const cl = claimLines(ref, true, 6); if (cl.length) L.push('claims:', ...cl.map((l) => '  ' + l));
    L.push(more(`look ${ref} functions | deps | doc | progress`));
    return L.join('\n');
  }
  function kbCard(kind, name, ref) {
    const kmap = { comp: 'component', sys: 'system', msg: 'message', cmd: 'command', tab: 'schema', fx: 'technique', pass: 'pass', term: 'term', page: 'doc', tour: 'tour', str: 'string' };
    const e = ctx.kb?.ready ? ctx.kb.resolve(name, kmap[kind]) : null; const L = [ref];
    if (e) { const d = e.data || {}; for (const k of ['summary', 'about', 'definition', 'purpose', 'notes']) if (d[k]) L.push(`  ${k}: ${short(d[k], 300)}`); const keys = Object.keys(d).filter((k) => !['summary', 'about', 'definition', 'purpose', 'notes', 'ksy', 'schema', 'text'].includes(k)); if (keys.length) L.push(`  ${keys.slice(0, 10).map((k) => `${k}: ${short(d[k], 60)}`).join('\n  ')}`); if (d.text) L.push('', d.text.slice(0, 1200)); }
    for (const f of FORMS) { const a = claims.value(ref, f, f); if (a) L.push(`${f} (${a.by}, ${claims.confOf(a)}):`, String(a.value).slice(0, 1200)); }
    const cl = claimLines(ref, true, 8).filter((l) => !/ write /.test(l)); if (cl.length) L.push('claims:', ...cl.map((l) => '  ' + l));
    const q = qLines(ref); if (q.length) L.push('questions:', ...q.map((l) => '  ' + l));
    if (L.length === 1) L.push('  nothing recorded yet');
    return L.join('\n');
  }

  // ---------------------------------------------------------------- look: lenses
  function opts(words) {
    const o = { lens: null, grep: null, at: null, depth: null, n: null, rest: [] };
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w === 'grep') { o.grep = words.slice(i + 1).join(' '); break; }
      if (w === 'at' && words[i + 1]) { o.at = posOffset(words[++i]); continue; }
      if (w === 'depth' && words[i + 1]) { o.depth = +words[++i]; continue; }
      if (/^\d+$/.test(w) && words[i + 1] === 'rows') { o.n = +w; i++; continue; }
      if (/^n=\d+$/.test(w)) { o.n = +w.slice(2); continue; }
      if (!o.lens && /^[a-z]+$/.test(w)) { o.lens = w; continue; }
      o.rest.push(w);
    }
    return o;
  }
  /** Split `<ref> [options]`: a ref may contain spaces only inside parentheses. */
  function splitRef(args) {
    const s = String(args || '').trim(); let depth = 0, i = 0;
    for (; i < s.length; i++) { const ch = s[i]; if (ch === '(' || ch === '<') depth++; else if (ch === ')' || ch === '>') depth--; else if (/\s/.test(ch) && depth <= 0) break; }
    return [s.slice(0, i), s.slice(i).trim().split(/\s+/).filter(Boolean)];
  }

  async function lookFn(f, ref, o) {
    const name = f.name;
    switch (o.lens || 'card') {
      case 'card': return out(await fnCard(f, ref), (f.pretty || f.name).replace(NS, '').replace(/\(.*$/, ''));
      case 'code': {
        const d = await run('disasm', name + (o.grep ? ` grep ${o.grep}` : ''));
        const src = sourceOf(f); const st = ctx.project.fns[name];
        return out(`${ref}  ${f.size} B\n${d.output}${src ? `\n\nour source (${st?.status === 'matched' ? 'matched ✓' : 'best ' + pct(st?.best || 0)}):\n${src}` : '\n\nno source yet: look ' + ref + ' draft'}`, d.summary);
      }
      case 'cfg': return run('cfg', name);
      case 'calls': return run('calltree', `${name} ${o.depth || 3}`);
      case 'callers': return run('calltree', `${name} ${o.depth || 3} up`);
      case 'flow': return run('flow', name);
      case 'similar': {
        const r = await run('similar', name); const tm = TMH.get().suggest(T().disasm(f), callName);
        return out(r.output + (tm.length ? `\nremembered blocks (translation memory, ${tm.length}):\n` + tm.map((x) => `  ${ref}${hexOff(x.at)} ${x.len} ins ← ${x.src.join(' ⏎ ')}  (from ${x.from.map((n) => fnRefOf(T().fnByName.get(n) || { name: n })).join(', ')})`).join('\n') : ''), r.summary);
      }
      case 'diff': {
        const src = sourceOf(f); if (!src) return out(`${ref}: no source saved yet.`, 'none');
        const r = await run('check', name, { source: src, noPermute: true, report: { context: 3, maxLines: 400 } }); return out(r.output, r.summary, [], r.data);
      }
      case 'permuted': { const p = background.get(name) || ctx.project.fns[name]?.permuted; if (!p) return out(`${ref}: the harness has not permuted this function yet (it does so between rounds after a close check).`, 'none'); return out(`${ref}: ${p.tried} rewrites tried, ${pct(p.score)} (from ${pct(p.from)}) with ${p.steps.join(' + ') || 'nothing better'}\n${p.best}`, pct(p.score)); }
      case 'ir': return run('irview', `${name} ${o.rest.join(' ')}${o.n ? ' n=' + o.n : ''}${o.grep ? ' grep ' + o.grep : ''}`);
      case 'frame': return run('frame', name);
      case 'layout': return run('layout', `${name}${o.n ? ' n=' + o.n : ''}`);
      case 'passes': return run('afterpass', `${name} ${o.rest.join(' ')}${o.n ? ' n=' + o.n : ''}`);
      case 'draft': return out(await draftOf(f, ref), 'draft');
      case 'history': return out(historyText(ref), 'history');
      default: throw new Error(`no lens "${o.lens}" for a function. Lenses: ${Object.keys(LENSES.fn).join(', ')}`);
    }
  }
  /** A first draft from the facts: the signature with an inferred return type, the fields it touches with names and
   *  types, and its calls in order. Not decompiled logic: a scaffold the agent fills. */
  async function draftOf(f, ref) {
    const t = T(); const ins = t.disasm(f); const cls = clsOfFn(f); const p = (f.pretty || f.name).replace(NS, '');
    const rt = claims.value(ref, 'type')?.value || cxxReturn[returnTypeOf(ins)] || 'void';
    let ft = []; try { ft = cls ? fieldTypesOf(await X.TYPES_FOR(cls), cls) : []; } catch {}
    const offs = [...new Set(ins.flatMap((i) => [...i.text.matchAll(/\[rdi\+0x([0-9a-f]+)\]/g)].map((m) => parseInt(m[1], 16))))];
    const fld = (o) => claims.value(`${typeRef(cls)}${hexOff(o)}`, 'name')?.value || `m_${o.toString(16)}`;
    const L = [`// ${ref}: a scaffold from the facts (return type from register use; fields from call prototypes and claims)`];
    for (const o of offs) { const ty = claims.value(`${typeRef(cls)}${hexOff(o)}`, 'type')?.value || ft.find((x) => x.off === o)?.type; L.push(`//   ${hexOff(o)} ${fld(o)}${ty ? ' : ' + ty : ''}`); }
    L.push(`${rt} ${p.replace(/^(.*?)\(/, '$1(')} {`);
    for (const i of ins) if (/^call/.test(i.text) && i.ref) L.push(`    ${(callName(i.ref.norm) || '').replace(NS, '').replace(/\(.*$/, '')}(…); // ${hexOff(i.off)}`);
    for (const i of ins) if (/^jmp/.test(i.text) && i.ref && !/^L/.test(i.ref.norm)) L.push(`    return ${(callName(i.ref.norm) || '').replace(NS, '').replace(/\(.*$/, '')}(…); // tail call ${hexOff(i.off)}`);
    L.push('}');
    const tm = TMH.get().suggest(ins, callName); if (tm.length) L.push('', '// remembered blocks:', ...tm.map((x) => `//   ${hexOff(x.at)}: ${x.src.join(' ')}`));
    return L.join('\n');
  }
  function historyText(ref) {
    const h = claims.touching(ref, 30); if (!h.length) return `${ref}: no history yet.`;
    const d = (at) => new Date(at).toISOString().slice(5, 16).replace('T', ' ');
    return [`${ref}: history, newest first`, ...h.map((x) => `${d(x.at)}  ${x.kind === 'claim' ? `${x.c.by} said ${x.c.subj} ${x.c.form ? 'write ' + x.c.form : x.c.pred} ${x.c.form ? '' : short(x.c.value, 50)} (${claims.confOf(x.c)}, ${claims.stateOf(x.c)})${x.c.round ? ' ' + x.c.round : ''}` : x.kind === 'score' ? `check ${x.s.exact ? 'MATCHED' : pct(x.s.ratio)}${x.s.round ? ' ' + x.s.round : ''}` : x.kind === 'visit' ? `${x.v.by || 'agent'} looked${x.v.round ? ' in ' + x.v.round : ''}` : x.kind === 'ask' ? `q:${x.q.q} asked: ${short(x.q.text, 60)}` : `you ${x.kind} ${x.u.text || ''}`}`)].join('\n');
  }

  async function typeFields(name, ref, o) {
    const db = await X.CDB(); const c = db.resolve(fullType(name)); const obs = db.fields(c);
    let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(c.name), c.name); } catch {}
    const offs = [...new Set([...obs.map((a) => a.off), ...ft.map((x) => x.off), ...claims.current(ref, { deep: true }).map((x) => posOffset(x.subj.slice(ref.length))).filter((x) => x != null)])].sort((a, b) => a - b);
    const L = [`${ref}: ${offs.length} fields (offset, size, uses, type, name, source)`];
    for (const off of offs.slice(0, o.n || 60)) {
      const a = obs.find((x) => x.off === off); const v = ft.find((x) => x.off === off); const sref = `${ref}${hexOff(off)}`;
      const nm = claims.value(sref, 'name'); const ty = claims.value(sref, 'type');
      L.push(`${sref}  ${a ? Math.max(1, ...a.sizes) + ' B' : '?'}  ${a ? `${a.reads}r ${a.writes}w` : ''}  ${ty ? ty.value : v ? v.type + ` (${v.n} call${v.n === 1 ? '' : 's'}${v.others?.length ? ', disputed: ' + v.others.join(' ') : ''})` : ''}  ${nm ? nm.value + ` [${claims.confOf(nm)} · ${nm.by}]` : ''}`.replace(/ {3,}/g, '  '));
    }
    if (offs.length > (o.n || 60)) L.push(more(`look ${ref} fields n=${offs.length}`));
    return out(L.join('\n'), `${offs.length} fields`);
  }
  async function typeBytes(name, ref, o) {
    const db = await X.CDB(); const c = db.resolve(fullType(name)); const obs = db.fields(c); let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(c.name), c.name); } catch {}
    const end = obs.length ? Math.max(...obs.map((a) => a.off + Math.max(1, ...a.sizes))) : 8;
    const start = o.at != null ? o.at & ~7 : 0; const rows = o.n || 16; const L = [`${ref}: bytes ${hex(start)}…${hex(Math.min(end, start + rows * 8))} of ${hex(end)} (8 per row; letters mark fields, · unused)`];
    const owner = new Map(); let k = 0; const key = []; for (const a of obs) { const sz = Math.max(1, ...a.sizes); const ch = String.fromCharCode(97 + (k++ % 26)); for (let i = 0; i < sz; i++) owner.set(a.off + i, ch); const nm = claims.value(`${ref}${hexOff(a.off)}`, 'name')?.value; key.push(`${ch} ${ref}${hexOff(a.off)} ${sz} B${nm ? ' ' + nm : ''}${ft.find((x) => x.off === a.off) ? ' ' + ft.find((x) => x.off === a.off).type : ''}`); }
    for (let r = 0; r < rows && start + r * 8 < end; r++) { const b = start + r * 8; L.push(`${hex(b).padStart(7)}  ${[...Array(8)].map((_, i) => owner.get(b + i) || '·').join(' ')}`); }
    const shown = key.filter((x) => { const off = posOffset(x.split(' ')[1].slice(ref.length)); return off >= start && off < start + rows * 8; });
    L.push(...shown.slice(0, 30));
    if (start + rows * 8 < end) L.push(more(`look ${ref} bytes at ${hexOff(start + rows * 8)}`));
    return out(L.join('\n'), `${obs.length} fields`);
  }
  async function typeHeader(name, ref) {
    const st = claims.value(ref, 'struct', 'struct'); const db = await X.CDB(); const c = db.resolve(fullType(name));
    const obs = db.fields(c); let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(c.name), c.name); } catch {}
    const claimed = new Map(); for (const cl of claims.current(ref, { deep: true })) { const off = posOffset(cl.subj.slice(ref.length)); if (off == null) continue; const e = claimed.get(off) || {}; if (cl.pred === 'name') e.name = claims.value(cl.subj, 'name')?.value; if (cl.pred === 'type') e.type = claims.value(cl.subj, 'type')?.value; claimed.set(off, e); }
    const names = new Map(); try { for (const fl of (await import('../inlinestrings.js')).fieldsFromInlineNames(T(), c.name)) names.set(fl.off, fl.name); } catch {}
    const methods = c.methods.map((m) => T().fnByName.get(m.fn)).filter(Boolean).map((f) => { const p = (f.pretty || f.name).replace(NS, ''); const k = p.indexOf('('); const head = k < 0 ? p : p.slice(0, k); const tail = k < 0 ? '()' : p.slice(k); const meth = head.split('::').pop(); const ctor = meth.replace(/^~/, '') === shortName(c.name).split('::').pop(); const rt = ctor ? '' : (claims.value(fnRefOf(f), 'type')?.value || cxxReturn[returnTypeOf(T().disasm(f))] || 'void') + ' '; return { name: f.name, decl: rt + meth + tail }; });
    const slots = db.slots(c).map((s, i) => ({ ...s, slot: i, decl: s.fn ? methods.find((m) => m.name === s.fn)?.decl : null })).map((s) => ({ ...s, text: s.decl || (s.text || '').replace(NS, '').split('::').pop() }));
    const embedSize = new Map([...sizesFromRuns(ft)].map(([ty, n]) => [shortName(ty), n]));
    const baseSize = c.bases?.[0] ? (() => { const bc = db.classes.get(c.bases[0].name); const bo = bc ? db.fields(bc) : []; return bo.length ? Math.max(8, ...bo.map((a) => a.off + Math.max(1, ...a.sizes))) : null; })() : null;
    const synth = synthHeader({ name: shortName(c.name), bases: c.bases.map((b) => b.name), slots, observed: obs.filter((a) => baseSize == null || a.off >= baseSize), types: ft, names, claimed, methods, size: obs.length ? Math.max(...obs.map((a) => a.off + Math.max(1, ...a.sizes))) : 0, baseSize, embedSize });
    return out(st ? `${ref}: the struct written by ${st.by} (${claims.confOf(st)}):\n${st.value}\n\nfrom the facts (for comparison):\n${synth}` : `${ref}: a header synthesised from the facts. Correct it and store it with \`write ${ref} struct\`; clang checks it against the binary.\n${synth}`, 'header');
  }

  /** A kit for the agent's sandbox: these functions' target instructions and every lookup a check of them takes,
   *  the project headers, and the best source so far for each unit. Sent as an attachment with the results. */
  async function kitFor(rs) {
    const t = T(); const fns = [];
    for (const r of rs) {
      if (r.kind === 'fn') fns.push(r.obj);
      else if (r.kind === 'unit') { const u = units().find((x) => x.file === r.name); if (u) fns.push(...u.game); }
      else throw new Error(`a kit takes functions and units (${r.ref} is a ${r.kind})`);
    }
    const uniq = [...new Set(fns)].slice(0, 120);
    if (!uniq.length) throw new Error('nothing to put in the kit');
    // the newest source that was checked for each of them: the sandbox starts where the device is
    const sources = {}; for (const f of uniq) { const s = ctx.project.fns[f.name]?.source; if (s) { const u = units().find((x) => x.game.includes(f)); const k = `${(u?.file || 'unit').replace(/\.\w+$/, '')}.cpp`; if (!sources[k] || s.length > sources[k].length) sources[k] = s; } }
    // the libraries' headers and their -I paths: without the paths, <json/json.h> is not found in the sandbox
    let lh = { headers: {}, extra: [] }; try { lh = await X.libHeadersFor([...Object.values(sources), ...Object.values(ctx.project.headers || {})]); } catch {}
    const headers = { ...lh.headers, ...(ctx.project.headers || {}) };
    const kit = await makeKit(ctx.engine, uniq, { headers, include: lh.extra || [], probes: Object.values(sources), extra: { sources, project: ctx.project.binary?.sha || '' } });
    const name = `mdt-kit-${new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '')}.json`; const text = JSON.stringify(kit);
    const list = uniq.slice(0, 8).map((f) => fnRefOf(f)).join(', ') + (uniq.length > 8 ? ` and ${uniq.length - 8} more` : '');
    return { output: `kit ${name} (${Math.round(text.length / 1024)} KB) is attached to this message: ${list}; ${Object.keys(headers).length} headers; ${Object.keys(sources).length} sources so far.\nIn your sandbox (bash): curl -sLO https://raw.githubusercontent.com/willcrutchley/mac-decomp-tools/main/cli/mdt.mjs && node mdt.mjs setup && node mdt.mjs kit`, summary: `kit, ${uniq.length} functions`, files: [{ name, type: 'application/json', text }], refs: uniq.map((f) => ({ ref: fnRefOf(f), kind: 'fn', obj: f })) };
  }
  async function look({ args }) {
    const a = String(args || '').trim();
    if (!a) { const r = await run('info', ''); const st = await run('status', ''); return out(`${r.output}\n\n${st.output}\nstore: ${claims.claims.length} claims, ${claims.questions.filter((q) => !q.answer).length} open questions, round ${claims.roundNo}`, r.summary); }
    if (a === 'more') return run('more', '');
    const [refText, words] = splitRef(a); const o = opts(words);
    // kinds that are not in the binary
    const p = parseRef(refText);
    if (p.kind === 'round') return out(roundText(p.name), 'round');
    if (p.kind === 'q') { const q = claims.questions.find((x) => String(x.q) === p.name); if (!q) throw new Error(`no question q:${p.name}`); return out(`q:${q.q} ${q.subj}  asked by ${q.by}${q.round ? ' in ' + q.round : ''}\n  ${q.text}\n${q.answer ? `answer (${q.answer.by}): ${q.answer.value}` : 'open'}`, q.answer ? 'answered' : 'open'); }
    if (p.kind === 'agent') return ctx.agentTools?.agents ? ctx.agentTools.agents({ args: '' }) : out('one agent', '');
    if (p.kind === 'task') return ctx.agentTools.task({ args: 'list', sections: {} });
    if (p.kind === 'lib') { if ((o.lens || words[0]) === 'fetch') return run('libfetch', p.name); return run('lib', p.name); }
    if (p.kind === 'image') { if ((o.lens || words[0]) === 'use') return run('image', [p.name, ...o.rest].join(' ')); return run('image', ''); }
    if (p.kind === 'data') return run('xrefs', 'data:' + p.name);
    if (p.kind === 'asset') return lookAsset(p, o);
    const r = resolve(refText); const ref = r.ref;
    if (o.lens === 'kit') return kitFor([r, ...o.rest.map((w) => resolve(w))]);
    switch (r.kind) {
      case 'fn': return lookFn(r.obj, ref, o);
      case 'type': {
        const name = r.name; const pos = r.pos ? posOffset(r.pos) : null;
        if (pos != null && (!o.lens || o.lens === 'card' || o.lens === 'users')) {
          let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(fullType(name)), fullType(name)); } catch {} const v = ft.find((x) => x.off === pos);
          const x = await run('xref', `${fullType(name)}.field_0x${pos.toString(16)}`).catch((e) => ({ output: e.message, summary: '' }));
          const cl = claimLines(ref, false); const qs = qLines(ref);
          return out([`${ref}${v ? `  ${v.type} (${v.n} call${v.n === 1 ? '' : 's'}${v.others?.length ? ', also ' + v.others.join(' ') : ''})` : ''}`, ...(cl.length ? ['claims:', ...cl.map((l) => '  ' + l)] : []), ...(qs.length ? ['questions:', ...qs.map((l) => '  ' + l)] : []), x.output].join('\n'), x.summary);
        }
        if (r.pos && /^#\d+$/.test(r.pos)) { const v = await run('vtable', fullType(name)); const i = +r.pos.slice(1); return out(v.output.split('\n').filter((l, k) => k === 0 || new RegExp(`^\\s*#?${i}\\b`).test(l)).join('\n') || v.output, v.summary); }
        switch (o.lens || 'card') {
          case 'card': return out(await typeCard(name, ref), name);
          case 'fields': return typeFields(name, ref, o);
          case 'bytes': return typeBytes(name, ref, o);
          case 'fieldmap': return run('fieldmap', `${fullType(name)}${o.n ? ' ' + o.n : ''}`);
          case 'vtable': return run('vtable', fullType(name));
          case 'family': return run('vtables', fullType(name));
          case 'users': return run('hierarchy', fullType(name));
          case 'header': return typeHeader(name, ref);
          case 'objc': return run('objc', name);
          case 'history': return out(historyText(ref), 'history');
          default: throw new Error(`no lens "${o.lens}" for a type. Lenses: ${Object.keys(LENSES.type).join(', ')}`);
        }
      }
      case 'unit': {
        const u = units().find((x) => x.file === r.name);
        switch (o.lens || 'card') {
          case 'card': return out(unitCard(u, ref), u.file);
          case 'functions': return run('tu', u.file);
          case 'deps': return run('deps', u.file);
          case 'doc': return run('mddoc', u.file);
          case 'progress': return out([`${ref}: ${u.game.filter(isMatched).length} of ${u.game.length} matched`, ...u.game.map((f) => `${fnRefOf(f)}  ${f.size} B  ${isMatched(f) ? '✓' : scoreOf(f) ? pct(scoreOf(f)) : '·'}`)].slice(0, (o.n || 60) + 1).join('\n'), 'progress');
          case 'history': return out(historyText(ref), 'history');
          default: throw new Error(`no lens "${o.lens}" for a unit. Lenses: ${Object.keys(LENSES.unit).join(', ')}`);
        }
      }
      case 'cmd': {
        switch (o.lens || 'card') {
          case 'card': { const c = cmds().find((x) => x.name === r.name); const w = await run('wire', r.name); const by = await run('senders', r.name); return out(`${ref}${c ? `  code ${commandCode(c) != null ? hex(commandCode(c)) : '?'}  ${c.size} B` : ''}\n${w.output}\n${by.output}${claimLines(ref).length ? '\nclaims:\n  ' + claimLines(ref).join('\n  ') : ''}`, r.name); }
          case 'bytes': return run('wire', r.name);
          case 'senders': return run('senders', r.name);
          case 'flow': return run('flow', r.name);
          default: throw new Error(`no lens "${o.lens}" for a command. Lenses: ${Object.keys(LENSES.cmd).join(', ')}`);
        }
      }
      case 'msg': return run('parsers', r.name);
      case 'sys': if (o.lens === 'order') return run('systems', ''); return out(kbCard('sys', r.name, ref), r.name);
      case 'str': { const s = await run('strings', '^' + r.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'); return out(`${ref}\n${s.output}`, s.summary); }
      case 'lib': return run('lib', r.name);
      case 'image': return run('image', o.lens === 'use' ? r.name : '');
      case 'tab': if (o.lens === 'rows') { const e = ctx.kb.resolve(r.name, 'schema'); if (!e?.data?.asset) throw new Error(`${ref} has no game file linked`); return run('asset', `${e.data.asset} ${/msgpack$/.test(e.data.asset) ? 'msgpack' : 'json'}`); } return out(kbCard('tab', r.name, ref), r.name);
      default: return out(kbCard(r.kind, r.name, ref), r.name);
    }
  }
  async function lookAsset(p, o) {
    const path = p.name.replace(/^\/+/, ''); const lens = o.lens || 'card';
    if (lens === 'fetch') return run('assetfetch', path);
    if (/[*^$|\[]/.test(path) && lens === 'card') return run('assets', path);
    if (lens === 'card') return run('asset', `${path} info`);
    if (lens === 'tree') return run('asset', `${path} ${/msgpack$/.test(path) ? 'msgpack' : 'json'}`);
    if (lens === 'text') return run('asset', `${path} text ${o.at || 1} ${o.n || 60}`);
    if (lens === 'strings') return run('asset', `${path} strings 6`);
    if (lens === 'bytes') { const ksy = o.rest.find((w) => /^ksy=/.test(w)); if (ksy) return run('ksy', `test ${ksy.slice(4)} ${path}`); return run('asset', `${path} hex ${o.at || (p.pos ? posOffset(p.pos) : 0)} ${(o.n || 16) * 16}`); }
    throw new Error(`no lens "${lens}" for an asset. Lenses: ${Object.keys(LENSES.asset).join(', ')}`);
  }
  function roundText(id) {
    const n = +String(id).replace(/^.*\//, ''); const r = claims.rounds.find((x) => x.n === n || `${x.agent}/${x.n}` === id); if (!r) throw new Error(`no round ${id}`);
    const made = claims.claims.filter((c) => c.round === `round:${r.agent}/${r.n}`);
    return [`round:${r.agent}/${r.n}  ${new Date(r.at).toISOString().slice(0, 16).replace('T', ' ')}  ${r.cmds.length} commands, ${(r.chars / 1000).toFixed(1)}k characters, ${(r.ms / 1000).toFixed(1)} s`, ...r.cmds.map((c) => `  ${c.tool} ${c.args}  → ${c.error ? 'error: ' + c.error : c.summary || ''}`), made.length ? 'claims made:' : '', ...made.map((c) => `  ${c.subj} ${c.form ? 'write ' + c.form : c.pred} ${c.form ? '' : short(c.value, 60)}`)].filter(Boolean).join('\n');
  }

  // ---------------------------------------------------------------- find
  async function find({ args }) {
    const words = String(args || '').trim().split(/\s+/).filter(Boolean); if (!words.length) throw new Error('find needs words.');
    const f = { kind: null, unit: null, calls: null, unmatched: false, size: null, lib: null, fetch: false }; const terms = [];
    for (const w of words) {
      let m;
      if ((m = /^kind:(\w+)$/.exec(w))) f.kind = m[1]; else if ((m = /^unit:(.+)$/.exec(w))) f.unit = m[1]; else if ((m = /^calls:(.+)$/.exec(w))) f.calls = m[1];
      else if (w === 'unmatched') f.unmatched = true; else if ((m = /^size:([<>]=?)(\d+)$/.exec(w))) f.size = [m[1], +m[2]]; else if ((m = /^lib:(\w+)$/.exec(w))) f.lib = m[1];
      else terms.push(w);
    }
    const q = terms.join(' '); let re; try { re = new RegExp(q || '.', 'i'); } catch { re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
    const groups = []; const want = (k) => !f.kind || f.kind === k; const N = 12;
    const t = T();
    if (want('fn')) {
      let hits = q ? t.find(q, 3000) : t.functions;
      if (!f.lib) hits = hits.filter(X.isGame); else hits = hits.filter((x) => X.libOf(x) === f.lib);
      if (f.unmatched) hits = hits.filter((x) => !isMatched(x));
      if (f.size) hits = hits.filter((x) => (f.size[0][0] === '>' ? x.size > f.size[1] : x.size < f.size[1]));
      if (f.unit) { const u = units().find((x) => x.file.toLowerCase().startsWith(f.unit.toLowerCase().replace(/\.(cpp|mm)$/, ''))); const set = new Set(u?.game || []); hits = hits.filter((x) => set.has(x)); }
      if (f.calls) { let callee = null; try { callee = t.resolveFunction(f.calls); } catch {} const x = callee && await X.ensureXrefs(); const ks = new Set(x ? x.callers[callee.name] || [] : []); hits = hits.filter((h) => ks.has(t.functions.indexOf(h)) || (!callee && t.callees(h).some((c) => (t.pretty(c.name) || c.name).includes(f.calls)))); }
      if (hits.length) groups.push([`functions (${hits.length})`, hits.slice(0, f.kind ? 40 : N).map((x) => `${fnRefOf(x)}  ${hex(x.addr)}  ${x.size} B${isMatched(x) ? '  ✓' : scoreOf(x) ? '  ' + pct(scoreOf(x)) : ''}`), hits.length]);
    }
    if (q && want('type') && T().classDB) { const hits = [...T().classDB.classes.keys()].filter((n) => re.test(n) && !/^std::/.test(n)); if (hits.length) groups.push([`types (${hits.length})`, hits.slice(0, N).map((n) => typeRef(n)), hits.length]); }
    if (q && want('unit')) { const hits = units().filter((u) => re.test(u.file)); if (hits.length) groups.push([`units (${hits.length})`, hits.slice(0, N).map((u) => `unit:${u.file}  ${u.game.length} fns`), hits.length]); }
    if (q && want('cmd')) { const hits = cmds().filter((c) => re.test(c.name)); if (hits.length) groups.push([`commands (${hits.length})`, hits.slice(0, N).map((c) => `cmd:${c.name}${commandCode(c) != null ? '  ' + hex(commandCode(c)) : ''}`), hits.length]); }
    if (q && want('str')) { const x = await X.ensureXrefs().catch(() => null); if (x) { const hits = Object.entries(x.strings).filter(([s]) => re.test(s)); if (hits.length) groups.push([`strings (${hits.length})`, hits.slice(0, N).map(([s, us]) => `str:${JSON.stringify(s.slice(0, 70))}  used by ${us.slice(0, 2).map((k) => fnRefOf(t.functions[k])).join(', ')}${us.length > 2 ? ` +${us.length - 2}` : ''}`), hits.length]); } }
    if (q && (want('claim') || !f.kind)) { const hits = claims.claims.filter((c) => (re.test(String(c.value)) || re.test(c.subj)) && claims.stateOf(c) !== 'superseded' && claims.stateOf(c) !== 'rejected'); if (hits.length) groups.push([`claims (${hits.length})`, hits.slice(0, N).map((c) => `${c.subj} ${c.form ? 'write ' + c.form : c.pred} ${c.form ? '' : short(c.value, 60)} (${c.by})`), hits.length]); }
    if (q && !f.kind && ctx.kb?.ready) { const hits = ctx.kb.search(q, { limit: 40 }).filter((e) => !['type', 'file', 'header', 'function'].includes(e.kind)); const km = { component: 'comp', system: 'sys', message: 'msg', schema: 'tab', technique: 'fx', doc: 'page', string: 'str', command: 'cmd', layout: 'asset' }; if (hits.length) groups.push([`knowledge (${hits.length})`, hits.slice(0, N).map((e) => `${km[e.kind] || e.kind}:${e.kind === 'layout' ? e.data?.asset || e.name : e.name}${e.title ? '  ' + short(e.title, 50) : ''}`), hits.length]); }
    if (q && want('asset')) { const hits = (ctx.assets?.() || []).filter((p) => re.test(p)); if (hits.length) groups.push([`assets (${hits.length})`, hits.slice(0, N).map((p) => `asset:${p}`), hits.length]); }
    if (!groups.length) return out(`nothing matches "${q}"${f.kind ? ` (kind:${f.kind})` : ''}.`, '0');
    const total = groups.reduce((n, g) => n + g[2], 0);
    return out(groups.map(([h, ls, n]) => `${h}\n${ls.map((l) => '  ' + l).join('\n')}${n > ls.length ? `\n  … ${more(`find ${q} kind:${h.split(' ')[0].replace(/s$/, '').replace('function', 'fn').replace('command', 'cmd').replace('string', 'str').replace('knowledge', 'term').replace('claim', 'claim')}`)}` : ''}`).join('\n'), `${total} hits`);
  }

  // ---------------------------------------------------------------- sql
  const SQL = makeSql({
    loader: () => ctx.sqlLoader(),
    version: () => `${claims.seq}|${Object.keys(ctx.project.fns).length}|${T().sha || ''}|${!!T().classDB}|${!!T().fieldVotes}`,
    sources: sqlSources(),
  });
  function sqlSources() {
    return {
      libs: () => { const m = libFns(); return LIBS.map((l) => { const fs = m.get(l.id) || []; return { ref: 'lib:' + l.id, name: l.name, version: l.version, kind: l.kind, compiler: l.kind === 'source' ? compilerOf(l) : null, fns: fs.length, reproduced: fs.filter((f) => libDone(f.name)).length, on_device: fs.filter((f) => libDone(f.name) === 'device').length, best_open: fs.filter((f) => !libDone(f.name) && ctx.project.libChecked?.[f.name]).length }; }); },
      fns: () => { const t = T(); const tm = X.tuMap(); const x = t.xrefs; return t.functions.map((f, k) => { const st = ctx.project.fns[f.name]; return { ref: fnRefOf(f), name: f.pretty || f.name, addr: f.addr, size: f.size, unit: tm.byFn.get(k)?.file || null, cls: shortName(clsOfFn(f)) || null, status: st?.status || '', score: st?.best || 0, lib: X.libOf(f), callers: x?.callers ? (x.callers[f.name] || []).length : null, callees: null }; }); },
      calls: () => { const t = T(); const out2 = []; for (const f of X.gameFns()) for (const c of t.callees(f)) { const g = t.fnByName.get(c.name); out2.push({ caller: fnRefOf(f), callee: g ? fnRefOf(g) : c.name, n: c.n }); } return out2; },
      fields: () => { const db = T().classDB; if (!db) return []; const rows = []; for (const c of db.classes.values()) { if (/^std::/.test(c.name) || !c.methods.length) continue; for (const a of db._fields.get(c.name) || []) rows.push({ type: typeRef(c.name), off: a.off, size: Math.max(0, ...a.sizes), reads: a.reads, writes: a.writes, users: a.by.size }); } return rows; },
      fieldtypes: () => { const v = T().fieldVotes; if (!v) return []; const rows = []; for (const [k, m] of v) { const i = k.lastIndexOf('+'); const types = [...m.entries()].sort((a, b) => b[1].n - a[1].n); const n = types.reduce((s, x) => s + x[1].n, 0); rows.push({ type: typeRef(k.slice(0, i)), off: +k.slice(i + 1), ctype: types[0][0], votes: n, agree: types[0][1].n / n }); } return rows; },
      types: () => { const db = T().classDB; if (!db) return []; return [...db.classes.values()].filter((c) => !/^std::/.test(c.name) && c.methods.length).map((c) => { const s = db.slots(c); const ms = c.methods.map((m) => T().fnByName.get(m.fn)).filter(Boolean); return { ref: typeRef(c.name), name: c.name, size: null, base: c.bases[0] ? typeRef(c.bases[0].name) : null, vtable_slots: s.length, own_slots: s.filter((x) => x.owner === 'own').length, methods: ms.length, matched: ms.filter(isMatched).length }; }); },
      units: () => units().map((u) => ({ ref: 'unit:' + u.file, file: u.file, name: u.file, family: familyOf(u.file), fns: u.game.length, matched: u.game.filter(isMatched).length, bytes: u.game.reduce((n, f) => n + f.size, 0) })),
      cmds: () => cmds().map((c) => ({ ref: 'cmd:' + c.name, name: c.name, code: commandCode(c), size: c.size, sender: c.fn ? fnRefOf(c.fn) : null })),
      strings: async () => { const x = await X.ensureXrefs().catch(() => null); if (!x) return []; const rows = []; for (const [s, us] of Object.entries(x.strings)) for (const k of us.slice(0, 20)) rows.push({ text: s, fn: fnRefOf(T().functions[k]) }); return rows; },
      claims: () => claims.rows().map((r) => ({ ...r, ref: r.subj, body: r.value })), // ref/body: the names agents reach for
      questions: () => claims.questions.map((q) => ({ q: q.q, subj: q.subj, text: q.text, by: q.by, round: q.round, answered: q.answer ? 1 : 0 })),
      rounds: () => claims.rounds.map((r) => ({ n: r.n, agent: r.agent, chat: r.chat, at: r.at, ms: r.ms, chars: r.chars, cmds: r.cmds.length })),
      visits: () => claims.visits.flatMap((v) => v.refs.map((ref) => ({ round: v.round, ref }))),
      scores: () => claims.scores.map((s) => ({ fn: 'fn:' + s.fn, ratio: s.ratio, exact: s.exact ? 1 : 0, round: s.round, at: s.at })),
    };
  }
  async function sql({ args, sections }) {
    let q = String(sections?.text || args || '').trim();
    const saved = (ctx.project.savedQueries ||= {});
    if (/^\w+$/.test(q)) { if (!saved[q]) throw new Error(`no saved query "${q}". Saved: ${Object.keys(saved).join(', ') || 'none'}`); q = saved[q]; }
    let saveAs = null; const sm = /\s+save as (\w+)\s*$/i.exec(q); if (sm) { saveAs = sm[1]; q = q.slice(0, sm.index); }
    ctx.onProgress?.('Building the SQL tables…', 0.3);
    const r = await SQL.query(q).finally(() => ctx.onProgress?.('', 1));
    if (saveAs) { saved[saveAs] = q; ctx.save(); }
    return out(table(r) + (saveAs ? `\nsaved as "${saveAs}" (\`sql ${saveAs}\`; the user sees it as a live tile)` : ''), `${r.rows.length + r.more} rows`, [], { cols: r.cols, rows: r.rows });
  }

  // ---------------------------------------------------------------- check
  async function check({ args, sections }) {
    const words = String(args || '').trim(); const optRe = /^(opt|lang|file|line|search|sweep|ir)=/;
    const parts = []; let depth = 0, cur = '';
    for (const ch of words) { if ('(<'.includes(ch)) depth++; if (')>'.includes(ch)) depth--; if (/\s/.test(ch) && depth <= 0) { if (cur) parts.push(cur); cur = ''; } else cur += ch; }
    if (cur) parts.push(cur);
    const optsW = parts.filter((w) => optRe.test(w)); const refs = parts.filter((w) => !optRe.test(w));
    const names = [];
    for (const r of refs) {
      const p = parseRef(r);
      if (p.kind === 'lib') {
        const [id, file] = [p.name, refs[refs.indexOf(r) + 1]]; const lr = await run('libcheck', `${id} ${file || ''} ${optsW.join(' ')}`.trim());
        const t = T(); const rows = (lr.data?.results || []).map((x) => ({ ...x, f: t.fnByName.get(x.name) })).filter((x) => x.f);
        for (const x of rows) await claims.score(fnRefOf(x.f), x.ratio, x.exact, roundRef(), actor());
        if (rows.length) await claims.say([{ subj: `lib:${id}`, pred: 'checked', value: `${file}: ${rows.filter((x) => x.exact).length}/${rows.length} byte-identical with ${lr.data.compiler === 'default' ? 'Apple clang 10' : COMPILERS[lr.data.compiler]?.label || lr.data.compiler} ${lr.data.opt}`, conf: 'confirmed', by: actor(), round: roundRef(), ev: [] }]);
        return { ...lr, refs: [{ ref: `lib:${id}`, kind: 'lib', name: id }] };
      }
      if (p.kind === 'unit') continue; // every function of the source that exists in the binary
      const x = resolve(r); if (x.kind !== 'fn') throw new Error(`check takes functions or a unit; ${x.ref} is a ${KINDS[x.kind]}.`);
      names.push(x.obj.name);
    }
    if (sections.ir) { const r = await I.check({ args: [...names, ...parts.filter((w) => /^ir=/.test(w))].join(' '), sections }); return { output: r.output, summary: r.summary, data: r.data, refs: [] }; } // IR is an experiment: nothing is recorded
    if (!sections.source && !sections.variants?.length) throw new Error('check needs `=== source` (or `=== variant` sections, or `=== ir`) with the C++ to compile.');
    const r = await I.check({ args: [...names, ...optsW].join(' '), sections: { ...sections, report: { context: 3, maxLines: 60, hunks: 1 } } });
    const res = r.data?.results || []; const lines = [r.output]; const round = roundRef(); const touched = [];
    const evs = [], says = [], learn = [];
    for (const x of res) {
      if (x.missing) continue;
      const f = T().fnByName.get(x.name); const ref = fnRefOf(f); touched.push({ kind: 'fn', ref, obj: f });
      evs.push({ t: 'score', fn: x.name, ratio: x.ratio, exact: x.exact, round, by: actor() });
      const src = r.data.permuted?.score >= 1 && r.data.permuted.fn === x.name ? r.data.permuted.best : r.data.source;
      if (x.exact || (r.data.permuted?.score >= 1 && r.data.permuted.fn === x.name)) {
        const was = claims.value(ref, 'source', 'source');
        if (!was || was.value !== src) says.push({ subj: ref, pred: 'source', form: 'source', value: src, conf: 'matched', by: actor(), round, ev: [ref] });
        learn.push({ f, src });
      } else {
        // idioms whose pattern fits the differing region, and remembered blocks for it
        const diffText = (x.rows || []).filter((row) => row[0] === '-').map((row) => row[2]).join('\n');
        const idioms = claims.claims.filter((c) => c.form === 'idiom' && claims.stateOf(c) === 'current').filter((c) => { const pat = (c.pattern || '').split('\n').map((l) => l.trim()).filter(Boolean); return pat.length && pat.every((l) => diffText.includes(l.replace(/\s+/g, ' '))); });
        if (idioms.length) lines.push('idioms that fit the difference:\n' + idioms.slice(0, 3).map((c) => `  ${c.subj}:\n${String(c.value).split('\n').map((l) => '    ' + l).join('\n')}`).join('\n'));
        const tm = TMH.get().suggest(T().disasm(f), callName); if (tm.length) lines.push(`remembered blocks for ${ref}: ` + tm.slice(0, 4).map((s) => `${hexOff(s.at)} ← ${s.src.join(' ⏎ ').slice(0, 100)}`).join('; '));
        const pm = r.data.permuted?.fn === x.name ? r.data.permuted : null;
        if (x.ratio >= 0.5) queuePermute(f, pm && pm.score > x.ratio ? pm.best : r.data.source, Math.max(x.ratio, pm?.score || 0), r.data.opts);
      }
    }
    if (r.data?.permuted) learnWeights(r.data.permuted.log);
    // one write for every score and source, whatever the number of functions
    if (evs.length) await claims._add(evs); if (says.length) await claims.say(says);
    // the translation memory learns after the reply goes out: one line-table compile per source, not per function
    if (learn.length) { tmPending.push({ items: learn, opts: r.data.opts }); lines.push(`translation memory: ${learn.length} matched function${learn.length === 1 ? '' : 's'} will be remembered block by block (in the background).`); }
    return { output: lines.join('\n'), summary: r.summary, data: r.data, refs: touched };
  }
  /** Compile matched source with line tables and remember each block with its lines. */
  const tmPending = [];
  /** Learn every matched function of one source from a single compile with line tables. */
  async function learnTMBatch(items, o = {}) {
    const bySrc = new Map(); for (const it of items) { if (!bySrc.has(it.src)) bySrc.set(it.src, []); bySrc.get(it.src).push(it.f); }
    let total = 0;
    for (const [src, fs] of bySrc) {
      let lh = { headers: {}, extra: [] }; try { lh = await X.libHeadersFor([src, ...Object.values(ctx.project.headers || {})]); } catch {}
      const c = await ctx.engine.compile(o?.fileArg || o?.lineArg ? `#line ${o.lineArg || 1} "${o.fileArg || 'unit.cpp'}"\n` + src : src, { lang: o?.lang || 'objective-c++', headers: { ...lh.headers, ...(ctx.project.headers || {}) }, extra: [...lh.extra, '-debug-info-kind=line-tables-only', '-dwarf-version=4', ...(o?.opt && o.opt !== '-O3' ? [o.opt] : [])] });
      if (!c.ok) continue;
      const rows = lineTable(c.obj.m); const tm = TMH.get(); const text = (o?.fileArg || o?.lineArg ? `\n` : '') + src;
      for (const f of fs) { const mf = c.obj.functionByName(f.name) || (f.aliases || []).map((a) => c.obj.functionByName(a)).find(Boolean); if (mf) total += tm.learn(c.obj.disasm(mf, T()), { fnAddr: mf.addr, rows, source: text, fn: f.name, callName }); }
    }
    TMH.save(); return total;
  }
  async function learnPending() { let n = 0; while (tmPending.length) { const j = tmPending.shift(); n += await learnTMBatch(j.items, j.opts).catch(() => 0); } return n; }
  async function learnTM(f, src, o = {}) {
    let lh = { headers: {}, extra: [] }; try { lh = await X.libHeadersFor([src, ...Object.values(ctx.project.headers || {})]); } catch {}
    const c = await ctx.engine.compile(o?.fileArg || o?.lineArg ? `#line ${o.lineArg || 1} "${o.fileArg || 'unit.cpp'}"\n` + src : src, { lang: o?.lang || 'objective-c++', headers: { ...lh.headers, ...(ctx.project.headers || {}) }, extra: [...(lh.extra || []), '-debug-info-kind=line-tables-only', '-dwarf-version=4', ...(o?.opt && o.opt !== '-O3' ? [o.opt] : [])] });
    if (!c.ok) return 0;
    const mf = c.obj.functionByName(f.name) || (f.aliases || []).map((a) => c.obj.functionByName(a)).find(Boolean); if (!mf) return 0;
    const rows = lineTable(c.obj.m); const tm = TMH.get();
    const text = (o?.fileArg || o?.lineArg ? `\n` : '') + src;
    const n = tm.learn(c.obj.disasm(mf, T()), { fnAddr: mf.addr, rows, source: text, fn: f.name, callName });
    TMH.save(); return n;
  }
  // ---- the broader permuter, run between rounds while the agent is thinking
  const queue = []; let busy = false;
  function queuePermute(f, source, ratio, o) {
    if (!(ctx.settings?.autoPermute ?? true)) return;
    const i = queue.findIndex((q) => q.f === f); if (i >= 0) queue.splice(i, 1);
    queue.push({ f, source, ratio, o }); if (queue.length > 4) queue.shift();
  }
  function learnWeights(log = []) { const w = (ctx.project.permuteWeights ||= {}); for (const x of log) { const e = (w[x.name] ||= { tries: 0, wins: 0 }); e.tries++; if (x.gain > 1e-9) e.wins++; } }
  /** Called by the harness when the agent is thinking (results sent, no reply yet). shouldStop() ends it early. */
  async function idleWork(shouldStop = () => false) {
    if (busy) return null; busy = true;
    try {
      if (tmPending.length && !shouldStop()) await learnPending();
      while (queue.length && !shouldStop()) {
        const { f, source, ratio, o } = queue.shift(); if (isMatched(f)) continue;
        const lh = await X.libHeadersFor([source, ...Object.values(ctx.project.headers || {})]);
        const opts2 = { lang: o?.lang || 'objective-c++', headers: { ...lh.headers, ...ctx.project.headers }, extra: [...lh.extra, ...(o?.opt && o.opt !== '-O3' ? [o.opt] : [])] };
        const score = async (src) => { const c = await ctx.engine.check(o?.fileArg || o?.lineArg ? `#line ${o.lineArg || 1} "${o.fileArg || 'unit.cpp'}"\n` + src : src, [f.name], opts2); if (!c.ok) return -1; const x = c.results[0]; return !x || x.missing ? -1 : x.exact ? 1 : x.ratio; };
        const a0 = Date.now();
        const p = await permute(source, score, { budget: ctx.settings?.idlePermuteBudget || 120, rounds: 8, weights: ctx.project.permuteWeights, shouldStop });
        ctx.onSlice?.({ a: a0, b: Date.now(), kind: 'permuter', label: 'permuter', data: { fn: fnRefOf(f), tried: p.tried, from: ratio, score: p.score, steps: p.steps.map((s) => s.name.replace(/#\d+$/, '')) } });
        learnWeights(p.log);
        const res = { fn: f.name, from: ratio, score: p.score, tried: p.tried, steps: p.steps.map((s) => s.name.replace(/#\d+$/, '')), best: p.best, at: Date.now() };
        background.set(f.name, res); ctx.project.fn(f.name).permuted = res;
        if (p.score > ratio + 1e-9) { ctx.project.recordCheck(f.name, p.score, p.score >= 1, p.best); await claims.score(f.name, p.score, p.score >= 1, null, 'harness'); if (p.score >= 1) { await claims.say([{ subj: fnRefOf(f), pred: 'source', form: 'source', value: p.best, conf: 'matched', by: 'harness', ev: [fnRefOf(f)] }]); await learnTM(f, p.best, o).catch(() => 0); } }
        ctx.save();
      }
    } finally { busy = false; }
    return true;
  }

  // ---------------------------------------------------------------- say
  async function say({ args, sections }) {
    const lines = [args, ...(sections.lines || []), ...(sections.text ? sections.text.split('\n') : [])].map((l) => String(l || '').trim()).filter(Boolean);
    if (!lines.length) throw new Error('say needs claims: `<ref> [predicate] <value> [~confidence] [<- evidence]`, one per line.');
    const res = []; const touched = [];
    for (const l of lines) {
      const p = parseSay(l); if (!p) continue;
      if (p.error) { res.push(`? ${l}: ${p.error}`); continue; }
      let subj = p.subj;
      if (!/^q:\d+$/.test(subj)) { const r = R.resolve(subj); if (r.error) { res.push(`? ${l}: ${r.error}${r.near?.length ? ' (did you mean ' + r.near.join(', ') + '?)' : ''}`); continue; } subj = r.ref; touched.push(r); }
      if (p.ok) { // accept a proposed claim: the harness's proposal for this subject
        const prop = claims.current(subj).filter((c) => c.by === 'harness');
        if (!p.pairs[0]?.[1] && !prop.length) { res.push(`? ${l}: nothing proposed for ${subj}`); continue; }
      }
      const ev = p.ev.map((e) => { const r = R.resolve(e); return r.error ? e : r.ref; });
      for (const [pred, value] of p.pairs) {
        if (pred === 'answers' && /^q:\d+$/.test(subj)) { /* answering a question */ }
        const [x] = await claims.say([{ subj, pred, value, conf: p.conf || 'likely', ev, by: actor(), round: roundRef() }]);
        res.push(x.conflict ? `conflict: ${subj} ${pred} ${short(value, 50)} — ${x.conflict.by} said ${short(x.conflict.value, 50)} (${claims.confOf(x.conflict)}${x.conflict.round ? ', ' + x.conflict.round : ''})` : `ok ${subj} ${pred} ${short(value, 60)} (${p.conf || 'likely'})`);
        // a name or type of a field also goes into the documented layout, so headers and checks use it
        if (/^type:/.test(subj) && /\+0x/.test(subj) && (pred === 'name' || pred === 'type') && ctx.kb) await mirrorField(subj).catch(() => {});
        if (/^fn:/.test(subj) && pred === 'note') { const f = touched[touched.length - 1]?.obj; if (f) { ctx.project.fn(f.name).note = value; ctx.save(); } }
      }
    }
    return { output: res.join('\n'), summary: `${res.filter((x) => x.startsWith('ok')).length} recorded`, refs: touched };
  }
  async function mirrorField(subj) {
    const p = parseRef(subj); const off = posOffset(p.pos); const cls = fullType(p.name);
    const e = ctx.kb.resolve(cls, 'type'); const fields = (e?.data?.fields || []).filter((f) => f.off !== off);
    const nm = claims.value(subj, 'name')?.value; const ty = claims.value(subj, 'type')?.value;
    fields.push({ off, name: nm || undefined, type: ty || undefined, guess: claims.value(subj, 'name')?.conf === 'guess' || undefined });
    await ctx.kb.put({ kind: 'type', name: cls, data: { ...(e?.data || {}), fields: fields.sort((a, b) => a.off - b.off) } }, { by: actor() === 'user' ? 'user' : 'agent', merge: true });
  }

  // ---------------------------------------------------------------- write
  async function write({ args, sections }) {
    const m = /^(\S+)\s+(\w+)\s*$/.exec(String(args || '').trim()); if (!m) throw new Error('usage: write <ref> struct|ksy|schema|page|tour|idiom|header, then `=== body`.');
    let [, refText, form] = m; form = form.toLowerCase(); if (!FORMS.includes(form)) throw new Error(`no form "${form}". Forms: ${FORMS.filter((x) => x !== 'source').join(', ')}`);
    const body = sections.body ?? sections.text ?? sections.source ?? sections.ksy ?? sections.json ?? sections.content; if (!body?.trim()) throw new Error(`write ${form} needs \`=== body\`.`);
    const kindFor = { struct: 'type', ksy: null, schema: 'tab', page: 'page', tour: 'tour', idiom: 'idiom', header: 'unit' };
    const p = parseRef(refText); const want = p.kind || kindFor[form];
    let r = form === 'header' ? { ref: `unit:${p.name}`, kind: 'unit', name: p.name } : R.resolve(refText, { kind: want }); // a header is its own file, never the source file it declares
    if (r.error && ['page', 'tour', 'idiom', 'tab', 'cmd', 'msg', 'unit'].includes(want)) r = { ref: `${want}:${p.name}`, kind: want, name: p.name };
    let about = null;
    if (form === 'tour' && r.kind !== 'tour') { about = r.error ? null : r.ref; const nm = shortName(p.name).split(/::|\//).pop().replace(/\.\w+$/, ''); r = { ref: `tour:${nm}`, kind: 'tour', name: nm }; }
    need(r);
    const report = []; let ok = true;
    if (form === 'struct') { const x = await writeStruct(r, body); report.push(...x.lines); ok = x.ok; }
    else if (form === 'ksy') { const x = await run('ksy', `set ${r.name}`, { ksy: body }); report.push(x.output); ok = x.summary !== 'rejected' && !/^Not saved/.test(x.output);
      if (ok) { const samples = (ctx.assets?.() || []).filter((a) => r.kind === 'asset' ? a === r.name : false).slice(0, 1); for (const s of samples) report.push((await run('ksy', `test ${r.name} ${s}`)).output); } }
    else if (form === 'schema') { const x = await run('kb', `set schema ${r.name}`, { json: JSON.stringify({ schema: JSON.parse(body) }) }); report.push(x.output); ok = !/^Not saved/.test(x.output); }
    else if (form === 'page') { const x = await run('doc', `set ${r.name}`, { text: body }); report.push(x.output); ok = !/^Not saved|does not resolve/.test(x.output); }
    else if (form === 'tour') { const stops = body.split('\n').map((l) => /^\s*[-*\d.]*\s*(\S+)\s*(.*)$/.exec(l)).filter(Boolean).map((mm) => ({ ref: mm[1], note: mm[2] })); const bad = stops.filter((s) => R.resolve(s.ref).error); report.push(`${r.ref}: ${stops.length} stops${bad.length ? `; not found: ${bad.map((s) => s.ref).join(', ')}` : ''}`); await run('kb', `set tour ${r.name}`, { json: JSON.stringify({ about: about || '', stops }) }).catch(() => {}); if (about) report.push(`stored as ${r.ref} (about ${about})`); }
    else if (form === 'idiom') { if (!sections.pattern) report.push('note: without `=== pattern` (asm lines, as disasm prints them) check cannot quote this idiom.'); report.push(`${r.ref}: idiom stored (${body.split('\n').length} source lines${sections.pattern ? `, ${sections.pattern.split('\n').filter(Boolean).length} pattern lines` : ''}).`); }
    else if (form === 'header') { const path = r.name.replace(/^unit:/, ''); const x = await run('header', path, { content: body }); report.push(x.output); }
    if (ok) { await claims.say([{ subj: r.ref, pred: form, form, value: body, conf: 'likely', by: actor(), round: roundRef(), ev: about ? [about] : [], pattern: form === 'idiom' ? sections.pattern : undefined }]); report.push(`ok ${r.ref} write ${form}`); }
    return { output: report.join('\n'), summary: ok ? 'stored' : 'rejected', refs: [r] };
  }
  /** C++ struct: clang dumps the record layout; it is compared with the facts, then stored (header + layout). */
  async function writeStruct(r, body) {
    const lines = []; const cls = fullType(r.name); const short2 = shortName(cls); const last = short2.split('::').pop();
    const wrapped = /\bnamespace\b/.test(body) ? body : `namespace turbulenz { namespace boundless {\n${body}\n} }`;
    const src = `#include <stdint.h>\n#include <stddef.h>\n${wrapped}\nstatic int __wb_size = sizeof(::${cls.includes('::') ? cls : 'turbulenz::boundless::' + cls});\n`;
    let lh = { headers: {}, extra: [] }; try { lh = await X.libHeadersFor([body, ...Object.values(ctx.project.headers || {})]); } catch {}
    const c = await ctx.engine.compile(src, { headers: { ...lh.headers, ...(ctx.project.headers || {}) }, extra: [...(lh.extra || []), '-fdump-record-layouts', '-fsyntax-only'] });
    const dump = parseLayoutDump(c.stdout || ''); const rec = dump.get(short2) || [...dump.values()].find((x) => x.name.split('::').pop() === last);
    if (!rec) return { ok: false, lines: [`${r.ref}: clang could not lay it out:\n${(c.errors || '').slice(0, 1500)}`] };
    lines.push(`${r.ref}: sizeof ${hex(rec.size)}, ${rec.fields.filter((f) => f.depth === 1 && !f.base && !f.vptr).length} members (clang's layout)`);
    let problems = [];
    try {
      const db = await X.CDB(); const k = db.resolve(cls); let ft = []; try { ft = fieldTypesOf(await X.TYPES_FOR(k.name), k.name); } catch {}
      const obs = db.fields(k); problems = compareLayout(rec, { observed: obs, types: ft, size: obs.length ? Math.max(...obs.map((a) => a.off + Math.max(1, ...a.sizes))) : 0, vtable: db.slots(k).length > 0 });
    } catch {}
    if (problems.length) lines.push('against the binary:', ...problems.slice(0, 12).map((x) => '  ' + x));
    else lines.push('against the binary: no contradictions (field uses, call-prototype types, vtable, reach).');
    // the documented layout, from clang's offsets, so headers and other checks use it
    const fields = rec.fields.filter((f) => f.depth === 1 && !f.vptr && !f.base && !/^m_pad|^pad|^_pad/.test(f.name)).map((f) => ({ off: f.off, name: f.name, type: f.type, size: undefined }));
    const bases = rec.fields.filter((f) => f.depth === 1 && f.base).map((f) => f.type);
    if (ctx.kb) { try { await ctx.kb.put({ kind: 'type', name: cls, data: { ...(ctx.kb.resolve(cls, 'type')?.data || {}), size: rec.size, bases, fields, cxx: body } }, { by: 'agent', merge: true }); } catch (e) { lines.push('not mirrored to the store: ' + e.message); } }
    for (const f of fields) { const sref = `${r.ref.replace(/[+#].*$/, '')}${hexOff(f.off)}`; if (!claims.value(sref, 'name') || claims.value(sref, 'name').value !== f.name) await claims.say([{ subj: sref, pred: 'name', value: f.name, conf: 'likely', by: actor(), round: roundRef(), ev: [r.ref] }]); }
    return { ok: true, lines };
  }

  // ---------------------------------------------------------------- ask
  async function ask({ args, sections }) {
    const s = String(args || '').trim();
    if (/^user\b/.test(s)) return ctx.agentTools.ask({ args: s.replace(/^user\s*/, '').replace(/^(?!yes |text |approve )/, 'text '), sections });
    if (/^tools\b/.test(s)) return ctx.agentTools.wish({ args: s.replace(/^tools\s*/, ''), sections });
    const [refText, ...rest] = s.split(/\s+/); const text = (rest.join(' ') + (sections.text ? '\n' + sections.text : '')).trim(); if (!text) throw new Error('usage: ask <ref> <question> | ask user [yes|text|approve] <question> | ask tools <title>');
    const r = resolve(refText); const q = await claims.ask(r.ref, text, actor(), roundRef());
    return { output: `q:${q} ${r.ref} ${text}\n(answer with \`say q:${q} answers …\`)`, summary: 'q:' + q, refs: [r] };
  }

  // ---------------------------------------------------------------- todo: the work order
  async function todo({ args } = {}) {
    const a = String(args || '').trim();
    if (a === 'quick') return I.todo({ args: 'quick' });
    const t = T(); const x = await X.ensureXrefs().catch(() => null); let ix = null; try { ix = await X.FPX(); } catch {}
    let scope = null; if (a) { const r = resolve(a); scope = r; }
    let pool = X.gameFns().filter((f) => !isMatched(f) && f.size >= 8 && f.size <= 4000);
    if (scope?.kind === 'unit') { const u = units().find((y) => y.file === scope.name); pool = pool.filter((f) => u.game.includes(f)); }
    if (scope?.kind === 'type') { const pre = fullType(scope.name) + '::'; pool = pool.filter((f) => (f.pretty || '').startsWith(pre)); }
    // a function: what it calls that is still open, and its own unit's functions (siblings carry its shapes)
    if (scope?.kind === 'fn' && scope.obj) { const near = new Set(t.callees(scope.obj).map((c) => c.name)); const u = units().find((y) => y.game.includes(scope.obj)); for (const g of u?.game || []) near.add(g.name); near.delete(scope.obj.name); pool = pool.filter((f) => near.has(f.name)); }
    const callers = (f) => (x?.callers?.[f.name] || []).length;
    // cheap score for all, refined for the best 300
    const quick = pool.map((f) => ({ f, s: Math.log2(2 + callers(f)) / Math.sqrt(1 + f.size / 64) }));
    quick.sort((p, q) => q.s - p.s);
    const db = t.classDB; const tm = TMH.get();
    const rows = quick.slice(0, 300).map(({ f }) => {
      let lookalike = 0, src = null; if (ix) { for (const g of ix.twins(f)) if (isMatched(g)) { lookalike = 1; src = g; break; } if (!src) for (const n of ix.near(f, { min: 0.6, limit: 8 })) if (isMatched(n.fn) && n.sim > lookalike) { lookalike = n.sim; src = n.fn; } }
      const cov = tm.size ? tm.coverage(t.disasm(f), callName) : 0;
      const calls = t.callees(f).map((c) => t.fnByName.get(c.name)).filter((g) => g && X.isGame(g));
      const declared = calls.length ? calls.filter((g) => isMatched(g) || claims.value(fnRefOf(g), 'type')).length / calls.length : 1;
      let siblings = 0; if (db) { const c = db.classes.get(clsOfFn(f)); if (c?.bases?.[0] && db.slots(c).some((s) => s.fn === f.name && s.owner === 'own')) siblings = (db.classes.get(c.bases[0].name)?.derived.length || 1) - 1; }
      const unlock = Math.log2(2 + callers(f)) + Math.log2(1 + siblings) * 0.7;
      const ease = 0.25 + lookalike * 1.5 + cov + declared * 0.3 + (scoreOf(f) > 0.5 ? 0.3 : 0);
      return { f, v: unlock * ease / Math.sqrt(1 + f.size / 96), lookalike, src, cov, declared, siblings, callers: callers(f) };
    }).sort((p, q) => q.v - p.v);
    const L = [`next work${scope ? ' in ' + scope.ref : ''}, by value (code it unlocks × how close a start exists ÷ size):`];
    rows.slice(0, 12).forEach((r, i) => L.push(`${String(i + 1).padStart(2)}. ${fnRefOf(r.f)}  ${r.f.size} B  ${[r.callers ? `${r.callers} callers` : null, r.siblings ? `${r.siblings} sibling overrides` : null, r.src ? `${Math.round(r.lookalike * 100)}% like ${fnRefOf(r.src)} ✓` : null, r.cov ? `${Math.round(r.cov * 100)}% remembered` : null, scoreOf(r.f) ? `best ${pct(scoreOf(r.f))}` : null].filter(Boolean).join(', ')}`));
    const qs = claims.open().slice(0, 5); if (qs.length) L.push('open questions:', ...qs.map((q) => `  q:${q.q} ${q.subj} ${short(q.text, 70)}`));
    const cf = claims.conflicts().slice(0, 3); if (cf.length) L.push('conflicts to settle:', ...cf.map((cs) => `  ${cs[0].subj} ${cs[0].pred}: ${cs.map((c) => `${short(c.value, 30)} (${c.by})`).join(' vs ')}`));
    try {
      const tk = await ctx.agentTools.task({ args: 'list', sections: {} });
      // a task about a function that is matched by now is finished work, whatever its state says: leave it out
      const live = (tk?.output || '').split('\n').filter((l) => { const m = / → (fn:\S+)/.exec(l); if (!m) return true; const r = resolve(m[1]); return !(r?.obj && isMatched(r.obj)); });
      if (live.length && !/no (open )?tasks/i.test(live.join('\n'))) L.push('tasks:', ...live.slice(0, 6).map((l) => '  ' + l));
    } catch {}
    return out(L.join('\n'), `${rows.length} ranked`, rows.slice(0, 3).map((r) => ({ kind: 'fn', ref: fnRefOf(r.f), obj: r.f })));
  }

  // ---------------------------------------------------------------- team, help
  async function team({ args, sections }) {
    const s = String(args || '').trim(); const [sub, ...rest] = s.split(/\s+/); const A = ctx.agentTools;
    if (!s) return A.agents({ args: '' });
    if (sub === 'claim') { const [ref, ...r2] = rest; const r = resolve(ref); return A.claim({ args: [r.ref, ...r2].join(' ') }); }
    if (sub === 'release') return A.claim({ args: 'release ' + rest.map((x) => R.resolve(x).ref || x).join(' ') });
    if (sub === 'tell') return A.tell({ args: rest.join(' '), sections });
    if (sub === 'task') return A.task({ args: rest.join(' '), sections });
    throw new Error('usage: team | team claim <ref> [minutes] [note] | team release <ref> | team tell @agent <message> | team task …');
  }
  async function help({ args }) {
    const a = String(args || '').trim();
    if (!a) return out(Object.entries(VERBS).map(([k, v]) => `${k} ${v.args}\n    ${v.about}`).join('\n') + '\n\n`help look` lists the lenses, `help kinds` the references, `help sql` the tables.', 'verbs');
    if (a === 'sql') return out(`read-only SQLite; results stop at 30 rows.\n${Object.entries(TABLES).map(([k, v]) => `${k}(${v})`).join('\n')}\nsaved: ${Object.keys(ctx.project.savedQueries || {}).join(', ') || 'none'}`, 'tables');
    if (a === 'kinds' || a === 'refs') return out(`references are kind:name[position]; the kind can be dropped when unambiguous.\n${Object.entries(KINDS).map(([k, v]) => `${k}: ${v}`).join('\n')}\npositions: +0x4f2 (an instruction or a field), #7 (a vtable slot), :120 (a line), @2..6 (bytes), #/json/path, .field`, 'kinds');
    if (a === 'look' || a === 'lens' || a === 'lenses') return out(Object.entries(LENSES).map(([k, ls]) => `${k}: ${Object.keys(ls).join(', ')}`).join('\n'), 'lenses');
    if (LENSES[a]) return out(Object.entries(LENSES[a]).map(([k, v]) => `look ${a}:<name> ${k}: ${v}`).join('\n'), a);
    if (VERBS[a]) return out(`${a} ${VERBS[a].args}\n${VERBS[a].about}${VERBS[a].sections ? `\nsections: ${VERBS[a].sections.map((x) => '=== ' + x).join(', ')}` : ''}`, a);
    throw new Error(`nothing called "${a}" to describe. Try: help, help look, help kinds, help sql, or a verb.`);
  }

  const verbs = { look, find, sql, check, say, write, ask, todo, team, help };
  // the harness: visits, then context on every command
  for (const [k, fn] of Object.entries(verbs)) {
    verbs[k] = async (o = {}) => {
      if (k !== 'help' && k !== 'team' && ctx.engine?.target) await X.CDB().catch(() => null); // types resolve by name
      const r = await fn(o);
      const refs = [...(r.refs || [])];
      if (!refs.length && (k === 'look')) { try { const [rt] = splitRef(o.args || ''); const x = rt && R.resolve(rt); if (x && !x.error) refs.push(x); } catch {} }
      if (o.quiet) return { output: r.output, summary: r.summary, data: r.data, files: r.files }; // the user's screens: no visits, no harness
      const visited = [...new Set([...refs.map((x) => x.ref), ...refsIn(r.output).slice(0, 20)])];
      claims.visit(visited, roundRef(), actor())?.catch?.(() => {});
      if (ctx.harnessOn?.() !== false && refs.length && !r.files && ['look', 'check', 'todo', 'say'].includes(k)) { const h = await H.context(refs.map((x) => x.obj || x.kind !== 'fn' ? x : { ...x, obj: (() => { try { return T().resolveFunction(x.name); } catch { return null; } })() }).filter((x) => x.kind !== 'fn' || x.obj), { verb: k }).catch(() => ''); if (h) r.output = (r.output || '') + '\n\n' + h; }
      return { output: r.output, summary: r.summary, data: r.data, files: r.files };
    };
  }
  Object.defineProperty(verbs, '_wb', { enumerable: false, value: { learnPending, libRows: () => sqlSources().libs(), R, H, SQL, idleWork, learnTM, queue, background, fnRefOf, typeRef, units, cmds, TMH } });
  return verbs;
}
