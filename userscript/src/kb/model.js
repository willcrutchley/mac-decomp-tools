// The knowledge store's entity model: kinds, their shape, links between them and how much they are trusted.
// Pure functions only; the store (store.js) persists, the tools (tools.js) validate against the binary.

/** Entity kinds. `fields` documents the data shape the agent writes as JSON; `refs` names data fields that point
 * at other entities (by kind) or at functions in the binary ('fn'), so links can be checked and shown both ways. */
export const KINDS = {
  file: { label: 'Source file', about: 'a .cpp/.mm of the original tree', fields: '{path, dir, layer, image, start, end, initialiser, includes:[header], notes}', refs: { includes: 'header' } },
  header: { label: 'Header', about: 'a reconstructed header (the text `check` compiles)', fields: '{path, text, types:[type]}', refs: { types: 'type' } },
  type: { label: 'Type', about: 'class, struct, union or enum (C++ or Objective-C)', fields: '{lang:"c++"|"objc", kind:"class"|"struct"|"union"|"enum", size, bases:[{name, offset}], fields:[{off, size, type, name, note, guess}], vtable:[{slot, fn, name}], values:[{name, value}], header}', refs: { bases: 'type', header: 'header' } },
  function: { label: 'Function', about: 'one function: what it does, signature, notes', fields: '{fn, signature, summary, notes}', refs: { fn: 'fn' } },
  component: { label: 'ECS component', about: 'a components:: type: packed fields, persistence, visibility', fields: '{type, packed:[{name, bits, type}], version, visibility, systems:[system], functions:[fn]}', refs: { type: 'type', systems: 'system', functions: 'fn' } },
  system: { label: 'ECS system', about: 'update order, components read/written, thread', fields: '{order, thread, reads:[component], writes:[component], update:fn}', refs: { reads: 'component', writes: 'component', update: 'fn' } },
  format: { label: 'Data format', about: 'a Kaitai spec (or JSON schema) and the files it parses', fields: '{ksy, schema, samples:[asset path], readers:[fn], tested}', refs: { readers: 'fn' } },
  message: { label: 'Network message', about: 'id, name, direction, transport, payload, handler', fields: '{id, direction:"c2s"|"s2c"|"both", transport:"websocket"|"udp"|"http", payload:format, handler:fn, sender:fn, compression, carries:[component]}', refs: { payload: 'format', handler: 'fn', sender: 'fn', carries: 'component' } },
  flow: { label: 'Flow', about: 'an ordered sequence of messages and states', fields: '{steps:[{from, to, message, state, note}]}', refs: {} },
  endpoint: { label: 'HTTP endpoint', about: 'method, path, request and response, caller', fields: '{method, path, host, request, response, callers:[fn]}', refs: { callers: 'fn' } },
  pass: { label: 'Render pass', about: 'order in the frame, inputs, outputs, technique', fields: '{order, inputs:[target], outputs:[target], technique, functions:[fn]}', refs: { functions: 'fn' } },
  thread: { label: 'Thread', about: 'a thread or worker pool and what runs on it', fields: '{create:fn, runs:[fn|system]}', refs: { create: 'fn' } },
  command: { label: 'Console command', about: 'a debug console command', fields: '{help, args, handler:fn, file, users:[fn]}', refs: { handler: 'fn', users: 'fn', file: 'file' } },
  layout: { label: 'GUI layout', about: 'a GUI layout (assets/gui/layouts/*.json) and the screen class that loads it', fields: '{asset, screen:type, loader:fn, elements:[{id, kind, binding}], notes}', refs: { screen: 'type', loader: 'fn' } },
  string: { label: 'Localised string', about: 'a GUI_ string id, its text and the code that shows it', fields: '{text, users:[fn], context}', refs: { users: 'fn' } },
  sound: { label: 'Audio event', about: 'a Wwise event, its bank and the code that posts it', fields: '{bank, rtpcs:[name], posters:[fn]}', refs: { posters: 'fn' } },
  schema: { label: 'Data schema', about: 'a JSON Schema over msgpack/JSON game data (archetypes, settings) and the code that reads it', fields: '{asset, schema, readers:[fn], references:[schema]}', refs: { readers: 'fn', references: 'schema' } },
  technique: { label: 'Render technique', about: 'a .tzfx.json effect: parameters, passes and the code that uses it', fields: '{asset, parameters:[{name, type}], passes:[pass], users:[fn]}', refs: { passes: 'pass', users: 'fn' } },
  setting: { label: 'Setting', about: 'a jsonsettings value: name, type, default, where it is read', fields: '{group, type, default, readers:[fn]}', refs: { readers: 'fn' } },
  library: { label: 'Library', about: 'third-party code linked into a binary', fields: '{version, source, functions}', refs: {} },
  page: { label: 'Page', about: 'prose that links entities with [[kind:name]]', fields: '{text}', refs: {} },
};

export const entityId = (kind, name) => `${kind}:${name}`;
export const parseId = (id) => { const i = id.indexOf(':'); return i < 0 ? { kind: null, name: id } : { kind: id.slice(0, i), name: id.slice(i + 1) }; };

/** [[kind:name]] and [[name]] links in prose. */
export function proseLinks(text) {
  const out = []; const re = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g; let m;
  while ((m = re.exec(text || ''))) out.push(m[1].trim());
  return out;
}

/** Every reference an entity makes: [{field, kind, target}] (kind 'fn' = a function in the binary). */
export function refsOf(e) {
  const out = [];
  const spec = KINDS[e.kind]?.refs || {};
  for (const [field, kind] of Object.entries(spec)) {
    const v = e.data?.[field];
    const list = Array.isArray(v) ? v : v == null || v === '' ? [] : [v];
    for (const x of list) {
      const target = typeof x === 'object' ? (x.name || x.fn || x.id) : x;
      if (target) out.push({ field, kind, target: String(target) });
    }
  }
  if (e.kind === 'flow') for (const s of e.data?.steps || []) if (s.message) out.push({ field: 'steps', kind: 'message', target: s.message });
  for (const l of proseLinks(e.data?.text || e.data?.notes || e.data?.summary || '')) { const p = parseId(l); out.push({ field: 'text', kind: p.kind || '*', target: p.name }); }
  return out;
}

/**
 * Confidence from evidence and checks: 'verified' (backed by the binary and every check passed), 'partial'
 * (evidence, but warnings or guesses), 'unverified' (a claim with nothing behind it).
 */
export function confidence(e) {
  const ev = (e.evidence || []).length;
  if (!ev) return 'unverified';
  if ((e.warnings || []).length || (e.data?.fields || []).some((f) => f.guess)) return 'partial';
  return 'verified';
}

/** Fill a type's padding: [{off, size, field|null}] covering 0..size. */
export function typeLayout(t) {
  const fs = [...(t.fields || [])].sort((a, b) => a.off - b.off);
  const out = []; let at = 0;
  for (const f of fs) {
    if (f.off > at) out.push({ off: at, size: f.off - at, field: null });
    out.push({ off: f.off, size: f.size || 0, field: f });
    at = Math.max(at, f.off + (f.size || 0));
  }
  if (t.size && t.size > at) out.push({ off: at, size: t.size - at, field: null });
  return out;
}

/** Structural checks on a type that need no binary: overlaps, bounds, names. Returns {errors, warnings}. */
export function checkTypeShape(t) {
  const errors = [], warnings = [];
  const fs = [...(t.fields || [])].sort((a, b) => a.off - b.off);
  const names = new Set();
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (!Number.isInteger(f.off) || f.off < 0) errors.push(`field ${f.name || i}: offset must be a non-negative integer`);
    if (f.size != null && (!Number.isInteger(f.size) || f.size <= 0)) errors.push(`field ${f.name || i}: size must be a positive integer`);
    if (!f.name) warnings.push(`field at +0x${(f.off || 0).toString(16)} has no name`);
    else if (names.has(f.name)) errors.push(`field name ${f.name} is used twice`); else names.add(f.name);
    const n = fs[i + 1];
    if (t.kind !== 'union' && n && f.size && f.off + f.size > n.off) errors.push(`${f.name} (+0x${f.off.toString(16)}, ${f.size} B) overlaps ${n.name} at +0x${n.off.toString(16)}`);
    if (t.size && f.size && f.off + f.size > t.size) errors.push(`${f.name} ends at ${f.off + f.size}, past the type's size ${t.size}`);
  }
  return { errors, warnings };
}

const STD_HEADERS = [[/std::(basic_)?string\b/, 'string'], [/std::vector\b/, 'vector'], [/std::(unique_ptr|shared_ptr|weak_ptr)\b/, 'memory'], [/std::map\b/, 'map'], [/std::unordered_map\b/, 'unordered_map'], [/std::(set|multiset)\b/, 'set'], [/std::unordered_set\b/, 'unordered_set'], [/std::(array)\b/, 'array'], [/std::(function)\b/, 'functional'], [/std::(atomic)\b/, 'atomic'], [/std::(mutex)\b/, 'mutex'], [/std::(pair)\b/, 'utility'], [/std::(deque)\b/, 'deque'], [/std::(list)\b/, 'list']];

/** Where a type's generated header lives: types/turbulenz/boundless/ProfileData.h */
export const typeHeaderPath = (name) => `types/${name.replace(/::/g, '/').replace(/[^\w./-]/g, '_')}.h`;

/** Documented types a type's fields and bases name (resolve(name) -> entity|null), excluding itself. */
export function typeDeps(t, name, resolve) {
  const ids = new Set();
  for (const s of [...(t.fields || []).map((f) => f.type || ''), ...(t.bases || []).map((b) => b.name)]) {
    for (const m of s.matchAll(/(?:[A-Za-z_]\w*::)*[A-Za-z_]\w*/g)) { const id = m[0]; if (!/^(std|const|unsigned|signed|struct|class|enum|union|char|short|int|long|float|double|bool|void|size_t|u?int\d+_t)\b/.test(id)) ids.add(id); }
  }
  const out = [];
  for (const id of ids) { const e = resolve(id); if (e && e.name !== name && !out.includes(e)) out.push(e); }
  return out;
}

const CTYPE = { 1: 'uint8_t', 2: 'uint16_t', 4: 'uint32_t', 8: 'uint64_t' };
const ident = (s) => String(s || '').replace(/[^A-Za-z0-9_]/g, '_');

/**
 * A compilable C++ header for a C++ type: padding made explicit and every documented offset asserted, so
 * compiling it proves the layout (`static_assert(offsetof(...))`). Objective-C types return their @interface.
 */
export function typeHeader(t, name, { includes = [] } = {}) {
  if (t.lang === 'objc' && t.interface) return t.interface;
  const parts = name.split('::'); const last = parts.pop();
  const L = ['#pragma once', '#include <stdint.h>', '#include <stddef.h>'];
  const used = (t.fields || []).map((f) => f.type || '').join(' ') + ' ' + (t.bases || []).map((b) => b.name).join(' ');
  for (const [re, hdr] of STD_HEADERS) if (re.test(used)) L.push(`#include <${hdr}>`);
  for (const inc of includes) L.push(`#include "${inc}"`);
  L.push('');
  for (const ns of parts) L.push(`namespace ${ns} {`);
  if (t.kind === 'enum') {
    L.push(`enum ${last}${t.underlying ? ' : ' + t.underlying : ''} {`);
    for (const v of t.values || []) L.push(`  ${ident(v.name)} = ${v.value},`);
    L.push('};');
  } else {
    const kw = t.kind === 'union' ? 'union' : t.kind === 'class' ? 'class' : 'struct';
    const bases = (t.bases || []).map((b) => `public ${b.name}`);
    L.push(`${kw} ${last}${bases.length ? ' : ' + bases.join(', ') : ''} {`);
    if (kw === 'class') L.push('public:');
    let at = (t.bases || []).length ? null : 0; // with bases the first own field's offset is not ours to pad to
    for (const seg of typeLayout(t)) {
      if (!seg.field) { if (at !== null && t.kind !== 'union') L.push(`  uint8_t _pad_0x${seg.off.toString(16)}[${seg.size}];`); continue; }
      const f = seg.field;
      const ty = f.type || CTYPE[f.size] || `uint8_t /*${f.size || '?'} B*/`;
      const arr = !f.type && f.size && !CTYPE[f.size] ? `[${f.size}]` : '';
      L.push(`  ${ty} ${ident(f.name)}${arr};${f.note || f.guess ? ' // ' + [f.guess ? 'guess' : '', f.note || ''].filter(Boolean).join(': ') : ''}`);
      at = f.off + (f.size || 0);
    }
    L.push('};');
    const asserts = (t.fields || []).filter((f) => f.name && t.kind !== 'union');
    if (!(t.bases || []).length) for (const f of asserts) L.push(`static_assert(offsetof(${last}, ${ident(f.name)}) == ${f.off}, "${last}::${f.name} offset");`);
    if (t.size) L.push(`static_assert(sizeof(${last}) == ${t.size}, "${last} size");`);
  }
  for (let i = parts.length - 1; i >= 0; i--) L.push(`} // namespace ${parts[i]}`);
  return L.join('\n') + '\n';
}

/**
 * What an entry still lacks, computed from its data (so a question disappears once the agent fills it in).
 * Catalogue entries start as estimates; these are their open questions.
 */
export function openQuestions(kind, d = {}) {
  const q = [];
  const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
  if (kind === 'component') {
    if (d.networked && empty(d.packed)) q.push('packed fields and bit widths: not documented yet (read Pack/Unpack)');
    if (d.persisted && empty(d.persistedFields) && empty(d.version)) q.push('persisted fields and version: not documented yet (read PersistPersistantFields / MigratePersistentFields)');
  } else if (kind === 'system') {
    if (d.order == null) q.push('update order: not documented yet');
    if (!empty(d.uses) && empty(d.reads) && empty(d.writes)) q.push('which components it reads and which it writes: not split yet');
  } else if (kind === 'message') {
    if (d.id == null) q.push('message id: not documented yet');
    if (empty(d.payload)) q.push('payload layout: not documented yet (a Kaitai format via `ksy set`, then "payload": "<format>")');
  } else if (kind === 'endpoint') {
    if (empty(d.method)) q.push('method, request and response: not documented yet');
  } else if (kind === 'pass') {
    if (d.order == null) q.push('order in the frame: not documented yet');
    if (empty(d.inputs) && empty(d.outputs)) q.push('render targets: not documented yet');
  } else if (kind === 'command') {
    if (empty(d.handler)) q.push('handler: not identified yet');
  }
  return q;
}
