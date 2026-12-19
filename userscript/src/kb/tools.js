// Agent tools over the knowledge store. Every write is checked against the binary before it lands:
// layouts against the field accesses seen in code (and the Objective-C metadata), headers by compiling them,
// function references against the loaded images, prose links against the store.
import { KINDS, entityId, refsOf, checkTypeShape, typeHeader, specialMembers, typeLayout, openQuestions, typeDeps, typeHeaderPath } from './model.js';
import { entityMarkdown, exportFiles } from './export.js';
import { interfaceFor, decodeType } from '../../../engine/src/objc.js';
import { loadCompiler, compileKsy, runParser, treeText } from './kaitai.js';
import { inlineSample, sampleLabel, derefOf } from './samples.js';
import { getAsset } from '../steam/assettools.js';
import { buildCatalogues } from './catalogue.js';

const short = (n) => String(n).split('::').pop();
const hex = (n) => '0x' + Number(n).toString(16);
const parseJSON = (s, what) => { try { return JSON.parse(s); } catch (e) { throw new Error(`${what} is not valid JSON: ${e.message}`); } };

/** env: {ctx, T, CDB, tuMap, isGame, line, statusOf, xrefIndex} from tools.js. */
export function makeKbTools(env) {
  const { ctx, T, CDB, tuMap, isGame, line } = env;
  const KB = () => { if (!ctx.kb) throw new Error('The knowledge store is not available.'); return ctx.kb; };
  const images = () => (ctx.engine?.images?.size ? [...ctx.engine.images.entries()] : [['main', T()]]);

  /** A function in any loaded image, by mangled name, demangled name or address. */
  function findFn(ref) {
    for (const [name, t] of images()) {
      try { const f = t.resolveFunction(ref); if (f) return { f, image: name, t }; } catch {}
    }
    return null;
  }

  // ---- import what the harness already knows (once per binary) ----
  async function ensureImported() {
    const kb = KB(); await kb.load();
    const key = 'kbImported:' + (T().sha || ctx.project.binary?.sha || 'x') + ':' + [...images()].map(([n]) => n).join(',');
    if (ctx.project.kbImported === key) return;
    let n = 0;
    const breathe = () => (n % 25 === 0 ? new Promise((r) => setTimeout(r, 0)) : null);
    // source files from static initialisers (main image)
    try {
      const t0 = ctx.engine.images?.get('main') || T();
      const prev = ctx.engine.target; ctx.engine.target = t0;
      try {
        for (const u of tuMap().tus) {
          if (u.kind !== 'game' || kb.getKind('file', u.file)) continue;
          const dir = u.path ? u.path.replace(/\/[^/]*$/, '') : null;
          await kb.put({ kind: 'file', name: u.file, image: 'main', data: { path: u.path, dir, start: u.start, end: u.end, functions: u.game.length, inline: u.inline.length }, evidence: [{ type: 'fn', ref: `__GLOBAL__sub_I_${u.file}`, note: 'static initialiser (end of the file in link order)' }] }, { by: 'import' });
          n++; await breathe();
        }
      } finally { ctx.engine.target = prev; }
    } catch (e) { console.warn('[DC] kb import files', e); }
    // Objective-C classes and protocols from every image: exact, from the runtime metadata
    for (const [img, t] of images()) {
      let o; try { o = t.objc(); } catch { continue; }
      for (const c of o.classes) {
        if (kb.getKind('type', c.name)) continue;
        await kb.put({ kind: 'type', name: c.name, image: img, data: {
          lang: 'objc', kind: 'class', size: c.instanceSize, start: c.instanceStart, bases: c.super ? [{ name: c.super }] : [], protocols: c.protocols,
          fields: c.ivars.map((v) => ({ off: v.offset, size: v.size, type: decodeType(v.type || '?')[0], name: v.name })),
          methods: c.methods.map((m) => `${m.cls ? '+' : '-'}${m.sel}`), interface: interfaceFor(c),
        }, evidence: [{ type: 'objc', ref: `_OBJC_CLASS_$_${c.name}`, note: `runtime metadata in ${img}` }] }, { by: 'import' });
        n++;
      }
    }
    // project headers and function notes
    for (const [p, text] of Object.entries(ctx.project.headers || {})) if (!kb.getKind('header', p)) { await kb.put({ kind: 'header', name: p, data: { path: p, text }, evidence: [{ type: 'compile', ref: p, note: 'used by check' }] }, { by: 'import' }); n++; }
    for (const [fn, st] of Object.entries(ctx.project.fns || {})) if (st.note && !kb.getKind('function', fn)) { await kb.put({ kind: 'function', name: fn, data: { fn, notes: st.note }, evidence: [{ type: 'fn', ref: fn }] }, { by: 'import' }); n++; }
    ctx.project.kbImported = key; ctx.save?.();
    return n;
  }

  // ---- validation ----
  /** Check references: functions must exist (error), entities may be missing (warning: not documented yet). */
  function checkRefs(e) {
    const errors = [], warnings = [], evidence = [];
    for (const r of refsOf(e)) {
      if (r.kind === 'fn') { const hit = findFn(r.target); if (!hit) errors.push(`${r.field}: no function "${r.target}" in the loaded binaries`); else evidence.push({ type: 'fn', ref: hit.f.name, note: r.field + (hit.image !== 'main' ? ` (${hit.image})` : '') }); continue; }
      const id = r.kind === '*' ? r.target : entityId(r.kind, r.target);
      if (!KB().resolve(id) && !KB().resolve(r.target, r.kind === '*' ? null : r.kind)) warnings.push(`${r.field}: ${r.kind === '*' ? r.target : r.kind + ' ' + r.target} is not documented yet`);
    }
    return { errors, warnings, evidence };
  }

  /** Type checks against the binary. Returns {errors, warnings, evidence}. */
  async function checkTypeAgainstBinary(name, d) {
    const errors = [], warnings = [], evidence = [];
    const t = T();
    // Objective-C: the metadata is exact
    const oc = images().flatMap(([img, ti]) => { try { return ti.objc().classes.map((c) => ({ c, img })); } catch { return []; } }).find((x) => x.c.name === name);
    if (oc) {
      for (const v of oc.c.ivars) {
        const f = (d.fields || []).find((x) => x.name === v.name);
        if (!f) warnings.push(`ivar ${v.name} (+${v.offset}) is not listed`);
        else if (f.off !== v.offset) errors.push(`${v.name} is at offset ${v.offset} in the runtime metadata, not ${f.off}`);
      }
      if (d.size && d.size !== oc.c.instanceSize) errors.push(`instance size is ${oc.c.instanceSize} in the runtime metadata, not ${d.size}`);
      evidence.push({ type: 'objc', ref: `_OBJC_CLASS_$_${name}`, note: `runtime metadata in ${oc.img}` });
      return { errors, warnings, evidence };
    }
    // C++: compare with the this-relative accesses seen in its methods
    let c = null; try { c = (await CDB()).resolve(name); if (c && c.name !== name && !c.name.endsWith('::' + name)) c = null; } catch { c = null; }
    if (!c) { warnings.push('no class with this name was recovered from the binary, so the layout is unchecked'); return { errors, warnings, evidence }; }
    const db = await CDB();
    const acc = db.fields(c).filter((a) => !a.vptr && !(a.off === 0 && c.polymorphic));
    const fs = d.fields || [];
    const byFns = new Set();
    for (const a of acc) {
      const f = fs.find((x) => a.off >= x.off && a.off < x.off + (x.size || 1));
      const sz = Math.max(0, ...a.sizes);
      if (!f) warnings.push(`unexplained access at +${hex(a.off)}${sz ? ` (${sz} B)` : ''}: ${a.reads}r ${a.writes}w in ${[...a.by].slice(0, 2).map((n) => t.pretty(n)).join(', ')}`);
      else if (sz && f.size && a.off + sz > f.off + f.size && !a.sub) {
        // one wide load or store over several adjacent fields (e.g. two 4-byte counters zeroed with one 8-byte move) is fine
        let at = a.off, ok = true;
        while (at < a.off + sz) { const g = fs.find((x) => at >= x.off && at < x.off + (x.size || 1)); if (!g) { ok = false; break; } at = g.off + (g.size || 1); }
        if (!ok || at !== a.off + sz) warnings.push(`${f.name}: code accesses ${sz} B at +${hex(a.off)}, past its ${f.size} B`);
      }
      for (const b of a.by) byFns.add(b);
    }
    for (const f of fs) if (!acc.some((a) => a.off >= f.off && a.off < f.off + (f.size || 1))) warnings.push(`${f.name} (+${hex(f.off)}) is never accessed in the class's own methods (inherited, used elsewhere, or a guess)`);
    if (c.vtable) evidence.push({ type: 'vtable', ref: c.vtable.symbol });
    // facts from the binary kept with the entry, so pages and exports show them without the class model
    if (!d.vtable && c.vtable) d.vtable = db.slots(c).map((x) => ({ slot: x.i, fn: x.fn || null, name: x.text, owner: x.owner }));
    if (!(d.bases || []).length && c.bases.length) d.bases = c.bases.map((b) => ({ name: b.name, offset: b.offset || 0, inferred: b.inferred || undefined }));
    d.derived = c.derived.slice(0, 200);
    d.observed = acc.map((a) => ({ off: a.off, size: Math.max(0, ...a.sizes), r: a.reads, w: a.writes }));
    for (const fn of [...byFns].slice(0, 12)) evidence.push({ type: 'fn', ref: fn, note: 'accesses its fields' });
    return { errors, warnings, evidence };
  }

  /** Hard rules per kind (null = fine). */
  function kindRule(kind, data, before) {
    if (kind === 'format' && !data.ksy) return 'a format is documented as a Kaitai spec. Write it with `ksy set <name>` and `=== ksy` (YAML), test it with `ksy test <name> <asset path>`, then add readers and notes here with `kb set format`.';
    if (kind === 'format' && before?.data?.ksy && data.ksy !== before.data.ksy) return 'change the spec with `ksy set`, which compiles it; `kb set format` is for the other fields (readers, samples, notes).';
    if (kind === 'schema' && data.schema != null) {
      let sc = data.schema; if (typeof sc === 'string') { try { sc = JSON.parse(sc); } catch { return '"schema" must be a JSON Schema (an object, or a string of JSON).'; } }
      if (!sc || typeof sc !== 'object' || (!sc.type && !sc.properties && !sc.$ref && !sc.oneOf && !sc.anyOf)) return '"schema" must be a JSON Schema object (with "type", "properties", "$ref" or "oneOf").';
    }
    if (kind === 'type') return 'types are written with `type set <name>` (it checks the layout against the binary).';
    return null;
  }

  /** The constructors and destructor the binary defines for a class (cached per name). */
  const memberCache = new Map();
  function membersOf(name) {
    const t = ctx.engine?.target; if (!t?.functions) return null;
    if (!memberCache.has(name)) memberCache.set(name, specialMembers(name, t.functions.map((f) => f.pretty)));
    return memberCache.get(name);
  }
  /** A type's header and those of the documented types it uses, recursively: {path: text}. */
  function headerTree(name, d, out = {}) {
    const deps = typeDeps(d, name, (id) => KB().resolve(id, 'type'));
    const path = typeHeaderPath(name);
    out[path] = typeHeader(d, name, { includes: deps.filter((x) => x.data.lang !== 'objc').map((x) => typeHeaderPath(x.name)), members: membersOf(name) });
    for (const x of deps) if (x.data.lang !== 'objc' && !out[typeHeaderPath(x.name)]) headerTree(x.name, x.data, out);
    return out;
  }

  /** Compile the generated header (with the documented types it uses) and its offset asserts. */
  async function compileHeader(name, d) {
    if (d.lang === 'objc' || !ctx.engine?.hasCompiler) return null;
    const tree = headerTree(name, d);
    // bundled libraries' headers the generated headers include (<mpack/mpack.h>, <json/json.h>, …), as check finds them
    const lh = env.libHeadersFor ? await env.libHeadersFor([...Object.values(tree), ...Object.values(ctx.project.headers || {})]) : { headers: {}, extra: [] };
    const r = await ctx.engine.compile(`#include "${typeHeaderPath(name)}"\n`, { headers: { ...lh.headers, ...(ctx.project.headers || {}), ...tree }, extra: lh.extra });
    return r.ok ? { ok: true } : { ok: false, error: r.errors.split('\n').filter((l) => /error/.test(l)).slice(0, 3).join('\n') };
  }

  /** The binary's full name for a type typed short ("ProfileData" -> "turbulenz::boundless::ProfileData"), from classes and demangled names. */
  async function qualify(name) {
    if (name.includes('::')) return name;
    const known = KB().list('type').filter((e) => e.name.endsWith('::' + name));
    if (known.length === 1) return known[0].name;
    try { const c = (await CDB()).resolve(name); if (c && c.name.endsWith('::' + name)) return c.name; } catch {}
    const counts = new Map(); const re = new RegExp(`((?:[A-Za-z_]\\w*::)+)${name}\\b`, 'g');
    for (const f of T().functions) { const p = f.pretty || ''; if (!p.includes(name)) continue; for (const m of p.matchAll(re)) { if (/^std::|::(\$_|'lambda)/.test(m[1])) continue; const q = m[1] + name; counts.set(q, (counts.get(q) || 0) + 1); } }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : name;
  }

  function ruler(d) {
    return typeLayout(d).map((s) => !s.field && s.off === 0 && !(d.bases || []).length && (d.vtable || []).length ? `  +0x0     ${String(s.size).padStart(4)} B  (vtable pointer${s.size > 8 ? ', then unknown' : ''})` : !s.field && s.off === 0 && (d.bases || []).length ? `  +0x0     ${String(s.size).padStart(4)} B  (inherited from ${d.bases[0].name})` : s.field ? `  +${hex(s.off).padEnd(7)} ${String(s.size || '?').padStart(4)} B  ${(s.field.type || '').padEnd(22)} ${s.field.name || '?'}${s.field.guess ? '  (guess)' : ''}${s.field.note ? '  // ' + s.field.note : ''}` : `  +${hex(s.off).padEnd(7)} ${String(s.size).padStart(4)} B  (padding or unknown)`).join('\n');
  }

  const tools = {
    async kb({ args, sections }) {
      await ensureImported();
      const kb = KB(); const a = (args || '').trim();
      const [verb, ...rest] = a.split(/\s+/);
      if (!a) {
        const st = kb.stats(); const recent = kb.history({ by: 'agent', limit: 8 });
        return { output: [`Knowledge store: ${st.total} entries (${Object.entries(st.kinds).map(([k, n]) => `${n} ${k}`).join(', ') || 'empty'}); ${st.confidence.verified} verified, ${st.confidence.partial} partial, ${st.confidence.unverified} unverified.`,
          recent.length ? 'Your recent changes:\n' + recent.map((l) => `  #${l.seq} ${l.after ? (l.before ? 'updated' : 'created') : 'removed'} ${l.id}${l.reverted ? ' (reverted by the user)' : ''}`).join('\n') : '',
          `Kinds: ${Object.entries(KINDS).map(([k, v]) => `${k} (${v.about})`).join('; ')}.`,
          '`kb <search>`, `kb get <id>`, `kb set <kind> <name>` + `=== json` (merges into an existing entry; "replace": true starts over, "remove": [fields] deletes), `kb mv <id> <new name>`, `kb rm <id>`, `kb kinds` (data shapes), `type`, `xref`, `doc`, `todo`, `export`, `catalogue`.'].filter(Boolean).join('\n\n'), summary: `${st.total} entries` };
      }
      if (verb === 'kinds') return { output: Object.entries(KINDS).map(([k, v]) => `${k} — ${v.label}\n  use for: ${v.use}\n  not for: ${v.notFor}\n  data: ${v.fields}`).join('\n\n'), summary: 'kinds' };
      if (verb === 'get') {
        const e = kb.resolve(rest.join(' ')); if (!e) throw new Error(`Nothing in the store matches "${rest.join(' ')}" (try \`kb <search>\`).`);
        return { output: entityMarkdown(kb, e), summary: `${e.kind} ${e.confidence}` };
      }
      if (verb === 'rm') { const e = kb.resolve(rest.join(' ')); if (!e) throw new Error('No such entry.'); await kb.remove(e.id, { by: 'agent' }); return { output: `Removed ${e.id}.`, summary: 'removed' }; }
      if (verb === 'set') {
        const kind = rest[0], name = rest.slice(1).join(' ');
        if (!KINDS[kind]) throw new Error(`Unknown kind "${kind}". Kinds: ${Object.keys(KINDS).join(', ')}`);
        if (!name) throw new Error('usage: kb set <kind> <name>  + === json');
        if (kind === 'type') return tools.type({ args: 'set ' + name, sections });
        if (kind === 'page') return tools.doc({ args: 'set ' + name, sections });
        const body = parseJSON(sections.json || sections.data || '{}', '`=== json`');
        // Updates merge into the existing entry by default (catalogue entries are estimates to correct field by
        // field); "replace": true starts the data over; "remove": ["field"] deletes fields.
        const before = kb.getKind(kind, name);
        const given = body.data || Object.fromEntries(Object.entries(body).filter(([k]) => !['title', 'evidence', 'replace', 'remove', 'note', 'merge'].includes(k)));
        const data = body.replace || !before ? { ...given } : { ...before.data, ...given };
        for (const k of [].concat(body.remove || [])) delete data[k];
        const title = body.title ?? before?.title ?? null;
        const e = { kind, name, data };
        // kind rules: each kind documents one thing, in its proper form
        const rule = kindRule(kind, data, before);
        if (rule) return { output: `Not saved: ${rule}`, summary: 'rejected' };
        const r = checkRefs(e);
        if (r.errors.length) return { output: `Not saved: ${r.errors.join('; ')}.`, summary: 'rejected' };
        if (kind === 'message' && data.payload && !kb.getKind('format', data.payload)) r.warnings.push(`payload: no format "${data.payload}" yet (document it with \`ksy set ${data.payload}\`)`);
        if (kind === 'technique' && data.asset && !/\.tzfx(\.json)?$/i.test(data.asset)) r.warnings.push(`asset ${data.asset} is not a .tzfx.json effect file: a technique is a rendering effect; is this the right kind?`);
        const own = (body.evidence || []).map((x) => (typeof x === 'string' ? { type: 'note', ref: x } : x));
        const kept = before && !body.replace ? (before.evidence || []).filter((x) => !r.evidence.some((y) => y.ref === x.ref)) : [];
        const ev = [...r.evidence, ...kept, ...own];
        const warnings = [...openQuestions(kind, data), ...r.warnings];
        const { entity, created } = await kb.put({ kind, name, title, data, evidence: ev, warnings }, { by: 'agent', note: body.note || (before?.by === 'import' ? 'corrected a catalogue entry' : '') });
        if (kind === 'header' && typeof data.text === 'string') { ctx.project.headers[data.path || name] = data.text; ctx.save?.(); } // the header check compiles
        const changed = before ? Object.keys(given).filter((k) => JSON.stringify(before.data[k]) !== JSON.stringify(data[k])) : [];
        return { output: `${created ? 'Created' : 'Updated'} ${entity.id} (${entity.confidence})${changed.length ? ': changed ' + changed.join(', ') : ''}.${warnings.length ? '\nStill open: ' + warnings.join('; ') : ''}${!ev.length ? '\nNo evidence: cite functions (fields that take a function) or add "evidence": ["…"] so it is not left unverified.' : ''}`, summary: `${created ? 'created' : 'updated'} ${entity.confidence}` };
      }
      if (verb === 'mv') {
        const e = kb.resolve(rest[0]); const to = rest.slice(1).join(' ');
        if (!e || !to) throw new Error('usage: kb mv <id> <new name>');
        if (kb.getKind(e.kind, to)) throw new Error(`${e.kind}:${to} already exists.`);
        await kb.put({ ...e, name: to }, { by: 'agent', note: `renamed from ${e.name}` });
        await kb.remove(e.id, { by: 'agent', note: `renamed to ${to}` });
        return { output: `Renamed ${e.id} to ${e.kind}:${to}.`, summary: 'renamed' };
      }
      const hits = kb.search(a);
      return { output: hits.length ? hits.map((e) => `${e.id}  ${e.confidence}${e.title ? '  ' + e.title : ''}`).join('\n') : 'Nothing in the store matches.', summary: `${hits.length} hits` };
    },

    async type({ args, sections }) {
      await ensureImported();
      const kb = KB(); const a = (args || '').trim();
      const m = /^(set|header)\s+(.+)$/.exec(a);
      if (m && m[1] === 'set') {
        const typed = m[2].trim();
        const name = await qualify(typed);
        const body = parseJSON(sections.json || sections.data || '', '`=== json` (the type)');
        const prev = kb.resolve(name, 'type');
        const { replace, ...given } = body;
        // like kb set: given keys replace the stored ones (send "fields" whole), the rest are kept
        const d = prev && !replace ? { ...prev.data, ...given } : { lang: 'c++', kind: 'struct', ...given };
        for (const f of d.fields || []) { if (typeof f.off === 'string') f.off = parseInt(f.off); if (typeof f.size === 'string') f.size = parseInt(f.size); }
        const shape = checkTypeShape(d);
        if (shape.errors.length) return { output: `Not saved: ${shape.errors.join('; ')}.`, summary: 'rejected' };
        const bin = await checkTypeAgainstBinary(name, d);
        if (bin.errors.length) return { output: `Not saved, it contradicts the binary: ${bin.errors.join('; ')}.`, summary: 'rejected' };
        const comp = await compileHeader(name, d);
        const warnings = [...shape.warnings, ...bin.warnings, ...(comp && !comp.ok ? [`the generated header does not compile yet: ${comp.error}`] : [])];
        const evidence = [...bin.evidence, ...(comp?.ok ? [{ type: 'compile', ref: 'offsets asserted', note: 'the generated header compiles with static_asserts on every offset' }] : [])];
        const { entity, created } = await kb.put({ kind: 'type', name, data: d, evidence, warnings }, { by: 'agent' });
        return { output: `${created ? 'Created' : 'Updated'} type ${name}${name !== typed ? ` (the binary's name for ${typed})` : ''} (${entity.confidence}).\n${ruler(d)}${warnings.length ? '\n\nOpen:\n' + warnings.map((w) => '  - ' + w).join('\n') : ''}\n\n\`type header ${name}\` puts its header into the project for \`check\`.`, summary: `${created ? 'created' : 'updated'} ${entity.confidence}` };
      }
      if (m && m[1] === 'header') {
        const e = kb.resolve(m[2], 'type'); if (!e) throw new Error(`No documented type "${m[2]}".`);
        const tree = headerTree(e.name, e.data);
        for (const [p, text] of Object.entries(tree)) { ctx.project.headers[p] = text; await kb.put({ kind: 'header', name: p, data: { path: p, text }, evidence: [{ type: 'compile', ref: p, note: 'generated from the store' }] }, { by: 'agent', merge: true }); }
        ctx.save?.();
        const path = typeHeaderPath(e.name);
        return { output: `Wrote ${Object.keys(tree).join(', ')}; include it with #include "${path}" (it includes the documented types it uses).`, summary: 'header written' };
      }
      if (!a) {
        const ts = kb.list('type');
        return { output: ts.length ? ts.map((e) => `${e.name}  ${e.data.lang === 'objc' ? 'Objective-C ' : ''}${e.data.kind}${e.data.size ? ', ' + e.data.size + ' B' : ''}, ${(e.data.fields || []).length} fields  ${e.confidence}`).join('\n') : 'No types documented yet. `todo` suggests where to start.', summary: `${ts.length} types` };
      }
      const e = kb.resolve(a, 'type') || kb.resolve(await qualify(a), 'type');
      if (e) return { output: `${e.name} — ${e.data.lang === 'objc' ? 'Objective-C ' : ''}${e.data.kind}${e.data.size ? `, ${e.data.size} bytes` : ''} — ${e.confidence}\n${(e.data.bases || []).length ? 'bases: ' + e.data.bases.map((b) => b.name + (b.offset ? ' at +' + b.offset : '')).join(', ') + '\n' : ''}${ruler(e.data)}${(e.warnings || []).length ? '\n\nOpen:\n' + e.warnings.map((w) => '  - ' + w).join('\n') : ''}\n\n${headerTree(e.name, e.data)[typeHeaderPath(e.name)]}`, summary: `${e.confidence}` };
      // not documented: show what the binary says, as a starting point for `type set`
      const db = await CDB(); let c = null; try { c = db.resolve(a); } catch {}
      // only the class itself or an instantiation of it, never a type that merely mentions it
      const base = (n) => String(n || '').replace(/<.*$/, '');
      const full = await qualify(a);
      if (!c || !(base(c.name) === base(a) || base(c.name) === base(full) || base(c.name).endsWith('::' + base(a)))) {
        const re = new RegExp(full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '<', 'g'); const inst = new Map();
        for (const f of T().functions) { const p = f.pretty || ''; if (!p.includes(full + '<')) continue; for (const m of p.matchAll(re)) { let d = 0, i = m.index + full.length; for (; i < p.length; i++) { if (p[i] === '<') d++; else if (p[i] === '>' && --d === 0) break; } const n = p.slice(m.index, i + 1); inst.set(n, (inst.get(n) || 0) + 1); } }
        const top = [...inst.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8);
        return { output: `No class named ${full} was recovered from the binary${top.length ? `. It is a template; these instantiations appear in function names:\n${top.map(([n, k]) => `  ${n}  (${k})`).join('\n')}` : ''}.\nTo document it once for every header that uses it: \`type set ${full}\` with \`"template": "template <typename T, int N, …>"\` and fields written in terms of the parameters, or \`"definition"\` holding the C++ verbatim (with \`"includes"\` for what it needs). An instantiation's layout can then be checked with \`type ${top[0]?.[0] || full + '<…>'}\`.`, summary: top.length ? 'template' : 'not found' };
      }
      const acc = db.fields(c).filter((x) => !x.vptr && !(x.off === 0 && c.polymorphic) && !x.sub);
      const proposal = { kind: c.polymorphic ? 'class' : 'struct', bases: c.bases.map((b) => ({ name: b.name, offset: b.offset || 0 })), fields: acc.map((x) => { const sz = Math.max(0, ...x.sizes) || 8; return { off: x.off, size: sz, name: `field_0x${x.off.toString(16)}`, guess: true }; }) };
      return { output: `${c.name} is not documented yet. From the binary: ${c.methods.length} methods, ${acc.length} field offsets accessed${c.polymorphic ? ', polymorphic' : ''}. A starting point for \`type set ${c.name}\` (name and type the fields; drop "guess" once sure):\n=== json\n${JSON.stringify(proposal, null, 1)}`, summary: 'not documented' };
    },

    async ksy({ args, sections }) {
      await ensureImported();
      const kb = KB(); const a = (args || '').trim();
      const [verb, name, ...rest] = a.split(/\s+/);
      const lookup = (n) => kb.getKind('format', n)?.data?.ksy || null;
      const compiler = () => { if (!ctx.kaitai) throw new Error('Kaitai is not available here.'); ctx.onProgress?.('Loading the Kaitai compiler (first use downloads ~6 MB)…', 0.3); return loadCompiler(ctx.kaitai).finally(() => ctx.onProgress?.('', 1)); };
      if (!verb) { const fs = kb.list('format'); return { output: fs.length ? fs.map((f) => `${f.name}  ${f.confidence}${(f.data.tested || []).length ? `  tested on ${f.data.tested.length} file(s), last ${f.data.tested[0].ok ? 'parsed ' + Math.round(100 * f.data.tested[0].coverage) + '%' : 'failed'}` : '  untested'}`).join('\n') : 'No formats yet. `ksy set <name>` with `=== ksy` (a Kaitai Struct spec), then `ksy test <name> <asset path>`.', summary: `${fs.length} formats` }; }
      if (verb === 'set') {
        if (!name) throw new Error('usage: ksy set <name>  + === ksy');
        const text = sections.ksy || sections.content || '';
        if (!text.trim()) throw new Error('ksy set needs `=== ksy` with the Kaitai Struct spec (YAML).');
        const before = kb.getKind('format', name);
        const warnings = []; const evidence = [];
        try { const ksc = await compiler(); await compileKsy(ksc, text, lookup); evidence.push({ type: 'compile', ref: 'kaitai ' + name, note: 'compiles with the Kaitai compiler' }); }
        catch (e) { if (/^(Kaitai|YAML|a \.ksy|import)/.test(e.message)) return { output: `Not saved: ${e.message}`, summary: 'rejected' }; warnings.push('not compiled: ' + e.message); }
        const data = { ...(before?.data || {}), ksy: text };
        const readers = (sections.json ? parseJSON(sections.json, '`=== json`').readers : null) || data.readers || [];
        data.readers = readers;
        const r = checkRefs({ kind: 'format', name, data });
        if (r.errors.length) return { output: `Not saved: ${r.errors.join('; ')}.`, summary: 'rejected' };
        for (const t of (data.tested || []).filter((x) => x.ok)) evidence.push({ type: 'asset', ref: t.asset, note: `parsed ${Math.round(100 * t.coverage)}% (earlier version of the spec)` });
        const { entity, created } = await kb.put({ kind: 'format', name, data, evidence: [...evidence, ...r.evidence], warnings: [...warnings, ...r.warnings] }, { by: 'agent' });
        return { output: `${created ? 'Created' : 'Updated'} format ${name} (${entity.confidence}). Test it: \`ksy test ${name} <asset path>\`.`, summary: created ? 'created' : 'updated' };
      }
      if (verb === 'test') {
        const e = kb.getKind('format', name); if (!e) throw new Error(`No format "${name}" (\`ksy set ${name}\` first).`);
        // a sample is an asset path, `hex <bytes>` (typed in), or `bin <address|symbol> [length]` (read from the loaded binary)
        const path = (rest[0] === 'hex' ? 'hex:' + rest.slice(1).join(' ') : rest[0] === 'bin' ? 'bin:' + rest[1] + (rest[2] ? ',' + rest[2] : '') : rest.join(' ')) || (e.data.samples || [])[0];
        if (!path) throw new Error(`usage: ksy test ${name} <asset path> | hex <bytes> | bin <address or symbol[+off]> [length]`);
        const inl = inlineSample(path, T());
        const { f, b, fetched, where } = inl || await (ctx.getAsset || getAsset)(path);
        const ksc = await compiler(); const { Parser, ksy } = await compileKsy(ksc, e.data.ksy, lookup);
        const res = runParser(Parser, b, { ksy, deref: inl ? derefOf(T()) : null });
        const label = inl ? sampleLabel(f.name) : f.name;
        const test = { asset: f.name, ok: res.ok, coverage: res.coverage, error: res.error, fields: res.fields.length, at: Date.now() };
        const tested = [test, ...(e.data.tested || []).filter((x) => x.asset !== f.name)].slice(0, 10);
        const samples = [...new Set([f.name, ...(e.data.samples || [])])].slice(0, 20);
        const evidence = [...(e.evidence || []).filter((x) => !(x.type === 'asset' && x.ref === f.name)), ...(res.ok ? [{ type: 'asset', ref: f.name, note: `parses ${Math.round(100 * res.coverage)}% of ${b.length} bytes` }] : [])];
        const warnings = [...(e.warnings || []).filter((w) => !w.startsWith(f.name + ':')), ...(!res.ok ? [`${f.name}: ${res.error}`] : res.coverage < 0.98 ? [`${f.name}: ${Math.round(100 * (1 - res.coverage))}% of the bytes are not covered by any field`] : [])];
        await kb.put({ kind: 'format', name, data: { ...e.data, tested, samples }, evidence, warnings }, { by: 'agent', note: 'tested on ' + label });
        return { output: `${fetched || ''}${name} on ${label} (${b.length} bytes${where ? ', from ' + where : ''}): ${res.ok ? 'parsed' : 'FAILED: ' + res.error}; ${Math.round(100 * res.coverage)}% of bytes covered, ${res.fields.length} fields.\n${treeText(res, 160, b)}`, summary: res.ok ? `parsed ${Math.round(100 * res.coverage)}%` : 'parse error' };
      }
      if (verb === 'enum') {
        // ksy enum <enum name> bin <address|symbol[+off]> count=N stride=S [key=0:u1] [name=8]  -> the `enums:` block for a table of {value, char* name}
        const [ename, src, expr, ...opt] = [name, ...rest]; if (!ename || src !== 'bin' || !expr) throw new Error('usage: ksy enum <name> bin <address or symbol[+off]> count=N stride=S [key=<offset>:<u1|u2|u4>] [name=<offset of the char* pointer>] [apply=message]');
        const o = Object.fromEntries(opt.map((x) => x.split('=')).filter((p) => p.length === 2));
        const count = Number(o.count), stride = Number(o.stride); if (!(count > 0 && count <= 4096) || !(stride >= 1 && stride <= 256)) throw new Error('count=N (1..4096) and stride=S (bytes per entry) are needed');
        const [koff, kty = 'u1'] = String(o.key || '0:u1').split(':'); const noff = Number(o.name ?? 8); const ksz = { u1: 1, u2: 2, u4: 4 }[kty]; if (!ksz) throw new Error('key type must be u1, u2 or u4');
        const t = T(); const { b } = inlineSample(`bin:${expr},${count * stride}`, t); const deref = derefOf(t);
        const dv = new DataView(b.buffer, b.byteOffset, b.length); const rows = [];
        for (let i = 0; i < count; i++) {
          const v = ksz === 1 ? dv.getUint8(i * stride + Number(koff)) : ksz === 2 ? dv.getUint16(i * stride + Number(koff), true) : dv.getUint32(i * stride + Number(koff), true);
          const s = deref(dv.getBigUint64(i * stride + noff, true)); rows.push([v, s ? JSON.parse(s) : null]);
        }
        const named = rows.filter((r) => r[1]);
        // names lose their shared prefix (ProtocolCommand_) and become the lower-case identifiers Kaitai wants
        let pre = named.length ? named[0][1] : ''; for (const r of named) while (pre && !r[1].startsWith(pre)) pre = pre.slice(0, -1);
        pre = pre.replace(/[A-Za-z0-9]*$/, '');
        const id = (s) => s.slice(pre.length).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase().replace(/^(\d)/, '_$1');
        const seen = new Set(); const lines = [];
        for (const [v, s] of rows.sort((a, b) => a[0] - b[0])) { if (!s) continue; let n = id(s); while (seen.has(n)) n += '_'; seen.add(n); lines.push(`    ${v}: ${n}`); }
        let applied = '';
        if (o.apply === 'message') {
          let n = 0; for (const [v, s] of rows) { const nm = s && s.slice(pre.length).toUpperCase(); const m = nm && kb.getKind('message', nm); if (m && m.data.id !== v) { await kb.put({ ...m, data: { ...m.data, id: v } }, { by: 'agent', note: `id ${v} from the ${ename} table` }); n++; } }
          applied = ` Set the id of ${n} catalogued message${n === 1 ? '' : 's'} from it.`;
        }
        return { output: `enums:\n  ${ename}:\n${lines.join('\n')}\n\n(${lines.length} of ${count} entries have a name${pre ? `; "${pre}" removed from the front` : ''}.${applied} Paste it into the spec, use \`enum: ${ename}\` on the field, then \`ksy set\`.)`, summary: `${lines.length} enum values` };
      }
      throw new Error('usage: ksy | ksy set <name> (+ === ksy) | ksy enum <name> bin … | ksy test <name> <asset path | hex <bytes> | bin <address or symbol[+off]> [length]>');
    },

    async catalogue() {
      await ensureImported();
      const t = ctx.engine.images?.get('main') || T();
      const x = env.xrefIndex ? await env.xrefIndex() : t.xrefs;
      const n = await buildCatalogues(KB(), t, { onProgress: (l, f) => ctx.onProgress?.(l, f), strings: x?.strings, isLibrary: (f) => { const l = env.libOf ? env.libOf(f) : (isGame(f) ? null : 'lib'); return !!l && l !== 'std' && l !== 'runtime'; } }); // std::function wrappers of the game's own lambdas are not library code
      ctx.project.kbCatalogues = Date.now(); ctx.save?.();
      return { output: `Catalogues built from the binary's names: ${n.components} ECS components, ${n.systems} systems (with the components their methods touch), ${n.messages} network messages (handlers and senders), ${n.endpoints} HTTP endpoints, ${n.passes} render passes, ${n.commands} console commands. Each has open questions (packed fields, message ids and payloads, read vs write, update order): fill them with \`kb set\`. Entries you have edited are never overwritten.`, summary: `${n.components} components, ${n.systems} systems, ${n.messages} messages` };
    },

    async vtable({ args }) {
      const a = (args || '').trim(); if (!a) throw new Error('usage: vtable <class>');
      const db = await CDB(); const c = db.resolve(a);
      const sl = db.slots(c);
      if (!sl.length) return { output: `${c.name} has no vtable in this binary${c.polymorphic ? ' (polymorphic, but its vtable was not found)' : ' (not polymorphic)'}.`, summary: 'no vtable' };
      const desc = db.descendants(c).slice(0, 30).map((d) => db.classes.get(d.name)).filter(Boolean);
      const L = [`${c.name}: ${sl.length} slots in ${c.vtable.symbol}${desc.length ? `; overrides in ${desc.length} derived classes` : ''}`];
      for (const x of sl) {
        const over = desc.map((d) => { const ds = db.slots(d)[x.i]; return ds && ds.fn && ds.fn !== x.fn && ds.owner === 'own' ? short(d.name) : null; }).filter(Boolean);
        L.push(`  [${String(x.i).padStart(2)}] ${x.text}${x.owner && x.owner !== 'own' ? '  — ' + x.owner : ''}${over.length ? `\n        overridden in ${over.slice(0, 8).join(', ')}${over.length > 8 ? ` +${over.length - 8}` : ''}` : ''}`);
      }
      return { output: L.join('\n'), summary: `${sl.length} slots` };
    },

    async xref({ args }) {
      const a = (args || '').trim(); if (!a) throw new Error('usage: xref <Type.field | function | 0xaddr>');
      const fm = /^(.+)\.([A-Za-z_]\w*)$/.exec(a);
      if (fm && !/^[-+]\[/.test(a)) {
        const [, tname, field] = fm;
        const e = KB().resolve(tname, 'type');
        const f = e?.data?.fields?.find((x) => x.name === field);
        // Objective-C ivar: code reads _OBJC_IVAR_$_Class.ivar
        for (const [img, t] of images()) {
          let cls; try { cls = t.objc().classes.find((c) => c.name === tname); } catch {}
          if (!cls) continue;
          const sym = `_OBJC_IVAR_$_${tname}.${field}`; const users = [];
          for (const fn of t.functions) { if (!/^[-+]\[/.test(fn.name) && !fn.name.includes(tname)) continue; if (t.disasm(fn).some((i) => i.ref?.norm === sym)) users.push(fn); }
          return { output: `${tname}.${field} (ivar in ${img}) is used by ${users.length} functions:\n${users.map((u) => '  ' + line(u)).join('\n')}`, summary: `${users.length} users` };
        }
        const db = await CDB(); const c = db.resolve(tname);
        const fx = /^field_0x([0-9a-f]+)$/.exec(field); const off = f ? f.off : fx ? parseInt(fx[1], 16) : null;
        if (off == null) throw new Error(`${tname} has no documented field "${field}" (\`type ${tname}\`).`);
        const acc = db.fields(c).filter((x) => x.off >= off && x.off < off + (f?.size || 1));
        const t = T(); const fns = [...new Set(acc.flatMap((x) => [...x.by]))].map((n) => t.fnByName.get(n)).filter(Boolean);
        return { output: `${c.name}.${field} (+${hex(off)}${f?.size ? ', ' + f.size + ' B' : ''}): ${acc.reduce((s, x) => s + x.reads, 0)} reads, ${acc.reduce((s, x) => s + x.writes, 0)} writes in its own methods:\n${fns.map((u) => '  ' + line(u)).join('\n') || '  (none seen)'}\n(Accesses through pointers from other classes are not tracked yet.)`, summary: `${fns.length} functions` };
      }
      return env.tools.xrefs({ args: a });
    },

    async doc({ args, sections }) {
      await ensureImported();
      const kb = KB(); const a = (args || '').trim();
      const m = /^set\s+(.+)$/.exec(a);
      if (m) {
        const name = m[1].trim(), text = sections.text || sections.content || '';
        if (!text.trim()) throw new Error('doc set needs `=== text` (Markdown; link entries with [[kind:name]]).');
        const e = { kind: 'page', name, data: { text } };
        const bad = [];
        for (const l of refsOf(e)) {
          const id = l.kind === '*' ? l.target : `${l.kind}:${l.target}`;
          if (kb.resolve(id) || kb.resolve(l.target)) continue;
          if (findFn(l.target)) continue;
          try { const c = (await CDB()).resolve(l.target); if (c && (c.name === l.target || c.name.endsWith('::' + l.target))) continue; } catch {}
          bad.push(l.target);
        }
        if (bad.length) return { output: `Not saved: these links do not resolve to an entry, function or class: ${bad.map((b) => `[[${b}]]`).join(', ')}.`, summary: 'rejected' };
        const evidence = refsOf(e).map((l) => ({ type: 'link', ref: l.target }));
        const { entity, created } = await kb.put({ kind: 'page', name, title: (/^#\s+(.+)$/m.exec(text) || [])[1] || name, data: { text }, evidence }, { by: 'agent' });
        return { output: `${created ? 'Created' : 'Updated'} page ${name} (${entity.confidence}, ${evidence.length} links).`, summary: created ? 'created' : 'updated' };
      }
      if (!a) { const ps = kb.list('page'); return { output: ps.map((p) => `${p.name}  ${p.title || ''}`).join('\n') || 'No pages yet.', summary: `${ps.length} pages` }; }
      const e = kb.resolve(a, 'page') || kb.resolve(a); if (!e) throw new Error(`No page "${a}".`);
      return { output: entityMarkdown(kb, e), summary: e.kind };
    },

    async todo({ args } = {}) {
      await ensureImported();
      const quick = /quick/.test(args || ''); // from the Home screen: store only, never builds the class model
      const kb = KB(); const t = T(); const items = [];
      // Objective-C classes (exact layouts): document what they do
      for (const e of kb.list('type')) if (e.data.lang === 'objc' && !kb.backlinks(e.id).length && !kb.list('page').some((p) => (p.data.text || '').includes(e.name))) items.push({ score: 300 + (e.data.methods || []).length, text: `page for Objective-C class ${e.name} (${(e.data.methods || []).length} methods): what it does, how the launcher and engine use it → \`doc set\`` });
      // biggest undocumented classes
      if (!quick) try {
        const db = await CDB();
        const cands = db.find('', { limit: 4000, filter: (c) => !/^std::|^__cxxabiv1|^__gnu_cxx/.test(c.name) && !c.objc && c.methods.some((m) => { const f = t.fnByName.get(m.fn); return f && isGame(f); }) });
        for (const c of cands) if (!kb.resolve(c.name, 'type')) items.push({ score: c.methods.length * (c.polymorphic ? 2 : 1) + (/components::/.test(c.name) ? 120 : 0), text: `type ${c.name}: ${c.methods.length} methods${c.polymorphic ? ', polymorphic' : ''}${/components::/.test(c.name) ? ' (an ECS component)' : ''} → \`type ${c.name}\`` });
      } catch {}
      // catalogue entries still missing their structure
      for (const e of kb.list('component')) if (e.by === 'import' && e.data.networked) items.push({ score: 90 + (e.data.systems || []).length * 5, text: `component ${e.name}: packed fields unknown (${(e.data.systems || []).length} systems use it) → \`disasm\` its Pack, then \`kb set component ${e.name}\`` });
      for (const e of kb.list('message')) if (e.by === 'import') items.push({ score: 80 + (e.data.direction === 'both' ? 10 : 0), text: `message ${e.name} (${e.data.direction}): id and payload unknown → read its ${e.data.handler ? 'handler' : 'sender'}, then a Kaitai payload (\`ksy set\`) and \`kb set message ${e.name}\`` });
      if (!kb.list('component').length) items.push({ score: 1000, text: 'run `catalogue` once: it lists every ECS component, system and network message from the binary' });
      // files with the most game code and no notes
      for (const e of kb.list('file')) if (!e.data.notes && !e.data.layer) items.push({ score: (e.data.functions || 0) / 2, text: `file ${e.name}: ${e.data.functions} game functions, no notes → \`tu ${e.name}\`, then \`kb set file ${e.name}\` with {"layer", "notes"}` });
      items.sort((a, b) => b.score - a.score);
      const st = kb.stats();
      return { output: `Least documented, most central first (store: ${st.total} entries):\n` + items.slice(0, 20).map((x, i) => `${String(i + 1).padStart(2)}. ${x.text}`).join('\n'), summary: `${items.length} open items` };
    },

    async export() {
      await ensureImported();
      const files = exportFiles(KB());
      const paths = Object.keys(files).sort();
      const bytes = paths.reduce((n, p) => n + files[p].length, 0);
      return { output: `${paths.length} files, ${(bytes / 1024).toFixed(0)} KB (the user saves them as a zip from DC → Knowledge → Export):\n${paths.slice(0, 40).map((p) => '  ' + p).join('\n')}${paths.length > 40 ? `\n  … ${paths.length - 40} more` : ''}`, summary: `${paths.length} files` };
    },
  };
  // record refused writes so the user sees them under Activity → Rejected
  for (const [name, fn] of Object.entries(tools)) {
    tools[name] = async (a) => {
      const r = await fn(a);
      if (r && r.summary === 'rejected' && ctx.kb) await ctx.kb.logRejected({ cmd: `${name} ${(a?.args || '').trim()}`.slice(0, 120), id: null, reason: r.output.replace(/^Not saved(, it contradicts the binary)?: /, '') }).catch(() => {});
      return r;
    };
  }
  return { tools, ensureImported };
}
