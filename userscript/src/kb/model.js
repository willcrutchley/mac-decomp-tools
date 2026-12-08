// The knowledge store's entity model: kinds, their shape, links between them and how much they are trusted.
// Pure functions only; the store (store.js) persists, the tools (tools.js) validate against the binary.

/** Entity kinds. `fields` documents the data shape the agent writes as JSON; `refs` names data fields that point
 * at other entities (by kind) or at functions in the binary ('fn'), so links can be checked and shown both ways. */
export const KINDS = {
  file: { use: 'one source file of the original tree (.cpp/.mm): its layer, purpose, includes', notFor: 'a game data file or asset: that is a format, schema or layout', label: 'Source file', about: 'a .cpp/.mm of the original tree', fields: '{path, dir, layer, image, start, end, initialiser, includes:[header], notes}', refs: { includes: 'header' } },
  header: { use: "a reconstructed header's text (what check compiles)", notFor: 'type layouts: write those with type set; it generates the header', label: 'Header', about: 'a reconstructed header (the text `check` compiles)', fields: '{path, text, types:[type]}', refs: { types: 'type' } },
  type: { use: "a C, C++ or Objective-C type's memory layout: fields with offsets, bases, vtable, enum values", notFor: 'a file or packet byte layout (format) or JSON data (schema)', label: 'Type', about: 'class, struct, union or enum (C++ or Objective-C)', fields: '{lang:"c++"|"objc", kind:"class"|"struct"|"union"|"enum", size, bases:[{name, offset}], fields:[{off, size, type, name, note, guess}], vtable:[{slot, fn, name}], methods:["NetworkDevice() noexcept", "void send(const Packet& p)"], includes:["string", "turbulenz/Foo.h"], template:"template <typename T, int N>", definition:"(verbatim C++ for an engine template)", values:[{name, value}], header}', refs: { bases: 'type', header: 'header' } },
  function: { use: 'what one function does, its role and caveats, when that does not fit a note', notFor: 'anything a type, message or component entry can hold', label: 'Function', about: 'one function: what it does, signature, notes', fields: '{fn, signature, summary, notes}', refs: { fn: 'fn' } },
  component: { use: 'one ECS component (turbulenz::boundless::components::X): its packed (network) and persisted fields, versions, which systems use it', notFor: 'the C++ layout of the class (that is its type entry, linked by "type")', label: 'ECS component', about: 'a components:: type: packed fields, persistence, visibility', fields: '{type, packed:[{name, bits, type}], version, visibility, systems:[system], functions:[fn]}', refs: { type: 'type', systems: 'system', functions: 'fn' } },
  system: { use: 'one ECS system (a class registered with EntitySystems): update order, thread, the components it reads and writes', notFor: 'free functions or managers that are not systems', label: 'ECS system', about: 'update order, components read/written, thread', fields: '{order, thread, reads:[component], writes:[component], update:fn}', refs: { reads: 'component', writes: 'component', update: 'fn' } },
  format: { use: 'a binary byte layout: a game file format or a network payload. MUST carry a Kaitai spec (ksy set) tested on a real file (ksy test)', notFor: 'JSON or msgpack data with known framing (that is a schema), or a C++ struct in memory (that is a type)', label: 'Data format', about: 'a Kaitai spec (or JSON schema) and the files it parses', fields: '{ksy, schema, samples:[asset path], readers:[fn], tested}', refs: { readers: 'fn' } },
  message: { use: 'one network message: id, direction, transport, handler and sender, payload (the name of a format with its KSY)', notFor: 'HTTP calls (endpoint)', label: 'Network message', about: 'id, name, direction, transport, payload, handler', fields: '{id, direction:"c2s"|"s2c"|"both", transport:"websocket"|"udp"|"http", payload:format, handler:fn, sender:fn, compression, carries:[component]}', refs: { payload: 'format', handler: 'fn', sender: 'fn', carries: 'component' } },
  flow: { use: 'an ordered exchange of messages and states between participants: login, join, chunk streaming', notFor: 'a single message', label: 'Flow', about: 'an ordered sequence of messages and states', fields: '{steps:[{from, to, message, state, note}]}', refs: {} },
  states: { use: 'a state machine: the client connection, a screen, Cuboy movement; its states and the transitions between them', notFor: 'an ordered exchange of messages (flow)', label: 'State machine', about: 'states and transitions (connection, screens, movement)', fields: '{states:[name], transitions:[{from, to, on}], owner:type, functions:[fn]}', refs: { owner: 'type', functions: 'fn' } },
  endpoint: { use: 'one HTTP endpoint: method, host, path, request and response, the code that calls it', notFor: 'WebSocket messages (message)', label: 'HTTP endpoint', about: 'method, path, request and response, caller', fields: '{method, path, host, request, response, callers:[fn]}', refs: { callers: 'fn' } },
  pass: { use: 'one render pass in the frame: its order, the render targets it reads and writes, the technique it draws with', notFor: 'a technique (the effect file) or a C++ class (type)', label: 'Render pass', about: 'order in the frame, inputs, outputs, technique', fields: '{order, inputs:[target], outputs:[target], technique, functions:[fn]}', refs: { functions: 'fn' } },
  thread: { use: 'a thread or worker pool: who creates it, what runs on it', notFor: 'a system or a job type', label: 'Thread', about: 'a thread or worker pool and what runs on it', fields: '{create:fn, runs:[fn|system]}', refs: { create: 'fn' } },
  command: { use: 'one debug console command: help text, arguments, handler, source file', notFor: 'client commands sent to the server (those are messages)', label: 'Console command', about: 'a debug console command', fields: '{help, args, handler:fn, file, users:[fn]}', refs: { handler: 'fn', users: 'fn', file: 'file' } },
  layout: { use: 'one GUI layout JSON file and the screen class that loads it', notFor: 'a byte layout (format) or memory layout (type)', label: 'GUI layout', about: 'a GUI layout (assets/gui/layouts/*.json) and the screen class that loads it', fields: '{asset, screen:type, loader:fn, elements:[{id, kind, binding}], notes}', refs: { screen: 'type', loader: 'fn' } },
  string: { use: 'one localised string id (GUI_…), its text and the code that shows it', notFor: 'C string literals in general', label: 'Localised string', about: 'a GUI_ string id, its text and the code that shows it', fields: '{text, users:[fn], context}', refs: { users: 'fn' } },
  sound: { use: 'one Wwise audio event: bank, RTPCs, the code that posts it', notFor: 'the Wwise engine itself (closed library, excluded)', label: 'Audio event', about: 'a Wwise event, its bank and the code that posts it', fields: '{bank, rtpcs:[name], posters:[fn]}', refs: { posters: 'fn' } },
  schema: { use: 'the structure of JSON or msgpack game data (archetypes, settings, GUI): a JSON Schema in "schema", validated against an asset', notFor: 'binary layouts (format)', label: 'Data schema', about: 'a JSON Schema over msgpack/JSON game data (archetypes, settings) and the code that reads it', fields: '{asset, schema, readers:[fn], references:[schema]}', refs: { readers: 'fn', references: 'schema' } },
  technique: { use: 'a RENDERING technique: one .tzfx.json effect (shader programs plus render states): its parameters and the passes that use it', notFor: 'a general method or approach: this word is a rendering term here', label: 'Render technique', about: 'a .tzfx.json effect: parameters, passes and the code that uses it', fields: '{asset, parameters:[{name, type}], passes:[pass], users:[fn]}', refs: { passes: 'pass', users: 'fn' } },
  setting: { use: 'one jsonsettings value: group, type, default, where it is read', notFor: 'game data records (schema)', label: 'Setting', about: 'a jsonsettings value: name, type, default, where it is read', fields: '{group, type, default, readers:[fn]}', refs: { readers: 'fn' } },
  library: { use: 'a third-party library linked in', notFor: 'game code', label: 'Library', about: 'third-party code linked into a binary', fields: '{version, source, functions}', refs: {} },
  term: { use: "one word of the game's own vocabulary (InteractionScreen, GuiScope, SystemId): what it means here", notFor: 'a full type layout (type) or prose (page)', label: 'Term', about: 'a word of the game vocabulary and what it means', fields: '{definition, category, seen}', refs: {} },
  tour: { use: 'an ordered walk through one feature for a newcomer or a fresh chat: stops are files, classes, functions or flows', notFor: 'an exchange of messages (flow)', label: 'Tour', about: 'an ordered walk through a feature', fields: '{about, stops:[{ref, note}]}', refs: {} },
  page: { use: 'prose that explains behaviour and ties entries together with [[kind:name]] links', notFor: 'facts that fit a structured entry: put those in the entry and link it', label: 'Page', about: 'prose that links entities with [[kind:name]]', fields: '{text}', refs: {} },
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

/** Bytes of "float[3]"-style types of a primitive element (null when not known). */
const arraySize = (ty) => { const m = /^(.*?)\s*((?:\[\s*\d+\s*\])+)$/.exec(String(ty || '').trim()); if (!m || !PRIM[m[1].trim()]) return null; return [...m[2].matchAll(/\d+/g)].reduce((n, x) => n * +x[0], PRIM[m[1].trim()]); };
/** Fill a type's padding: [{off, size, field|null}] covering 0..size. */
export function typeLayout(t) {
  const fs = [...(t.fields || [])].sort((a, b) => a.off - b.off);
  const out = []; let at = 0;
  for (const f of fs) {
    if (f.off > at) out.push({ off: at, size: f.off - at, field: null });
    const sz = f.size || arraySize(f.type) || 0;
    out.push({ off: f.off, size: sz, field: f });
    at = Math.max(at, f.off + sz);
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
  for (const s of [...(t.fields || []).map((f) => f.type || ''), ...(t.bases || []).map((b) => b.name), ...(t.methods || []).map((m) => String(typeof m === 'string' ? m : m.decl || ''))]) {
    for (const m of s.matchAll(/(?:[A-Za-z_]\w*::)*[A-Za-z_]\w*/g)) { const id = m[0]; if (!/^(std|const|unsigned|signed|struct|class|enum|union|char|short|int|long|float|double|bool|void|size_t|u?int\d+_t)\b/.test(id)) ids.add(id); }
  }
  const out = [];
  for (const id of ids) { const e = resolve(id); if (e && e.name !== name && !out.includes(e)) out.push(e); }
  return out;
}

const CTYPE = { 1: 'uint8_t', 2: 'uint16_t', 4: 'uint32_t', 8: 'uint64_t' };
const PRIM = { bool: 1, char: 1, 'signed char': 1, 'unsigned char': 1, int8_t: 1, uint8_t: 1, short: 2, 'unsigned short': 2, int16_t: 2, uint16_t: 2, char16_t: 2, int: 4, unsigned: 4, 'unsigned int': 4, int32_t: 4, uint32_t: 4, float: 4, char32_t: 4, long: 8, 'unsigned long': 8, 'long long': 8, 'unsigned long long': 8, int64_t: 8, uint64_t: 8, size_t: 8, double: 8, intptr_t: 8, uintptr_t: 8 };
/**
 * A field's declaration: arrays go after the name. "float[3]" (or "float [3][2]"), "count": 3, or a primitive
 * type whose size is a multiple of its element size ("uint8_t" with "size": 3) all become `T name[n]`.
 */
export function fieldDecl(f) {
  const name = ident(f.name);
  let ty = String(f.type || '').trim(), dims = '';
  const m = /^(.*?)\s*((?:\[\s*\d+\s*\])+)$/.exec(ty);
  if (m) { ty = m[1].trim(); dims = m[2].replace(/\s+/g, ''); }
  else if (ty && Number.isInteger(f.count) && f.count > 1) dims = `[${f.count}]`;
  else if (ty && f.size && PRIM[ty] && f.size > PRIM[ty] && f.size % PRIM[ty] === 0) dims = `[${f.size / PRIM[ty]}]`;
  if (!ty) { ty = CTYPE[f.size] || 'uint8_t'; if (f.size && !CTYPE[f.size]) dims = `[${f.size}]`; }
  return `${ty} ${name}${dims}`;
}
/** Qualified names (ns::Name) a type uses only by pointer, by reference or in method declarations: forward-declarable. */
function forwardable(t, name, includes) {
  const out = new Set(); const own = name;
  const scan = (s, byValueOk) => { for (const m of String(s).matchAll(/((?:[A-Za-z_]\w*::)+[A-Z]\w*)(\s*(?:const\s*)?[*&])?/g)) { const q = m[1]; if (/^std::/.test(q) || q === own || includes.includes(typeHeaderPath(q))) continue; if (byValueOk || m[2]) out.add(q); } };
  for (const f of t.fields || []) scan(f.type || '', false);
  for (const mm of t.methods || []) scan(typeof mm === 'string' ? mm : mm.decl || '', true);
  return [...out];
}
const ident = (s) => String(s || '').replace(/[^A-Za-z0-9_]/g, '_');

/**
 * A compilable C++ header for a C++ type: padding made explicit and every documented offset asserted, so
 * compiling it proves the layout (`static_assert(offsetof(...))`). Objective-C types return their @interface.
 */
/**
 * Constructors and the destructor a class has in the binary, from its demangled symbols (the complete- and
 * base-object variants demangle the same and count once): {ctors: ["", "int, float"], dtor: bool}.
 * Itanium names carry no return types, so other methods can't be declared from symbols alone; agents record
 * them in the type's "methods".
 */
export function specialMembers(name, prettyNames) {
  const last = name.split('::').pop().replace(/<.*$/, '');
  const ctor = name + '::' + last + '(', dtor = name + '::~' + last + '(';
  const ctors = new Set(); let has = false;
  for (const p of prettyNames) {
    if (!p) continue;
    if (p.startsWith(ctor)) { const args = p.slice(ctor.length).replace(/\)\s*(const)?\s*$/, ''); ctors.add(args === 'void' ? '' : args); }
    else if (p.startsWith(dtor)) has = true;
  }
  return { ctors: [...ctors], dtor: has };
}

export function typeHeader(t, name, { includes = [], members = null } = {}) {
  if (t.lang === 'objc' && t.interface) return t.interface;
  const parts = name.split('::'); const last = parts.pop();
  const L = ['#pragma once', '#include <stdint.h>', '#include <stddef.h>'];
  const methodText = (t.methods || []).map((m) => String(typeof m === 'string' ? m : m.decl || '')).join(' ');
  const used = (t.fields || []).map((f) => f.type || '').join(' ') + ' ' + (t.bases || []).map((b) => b.name).join(' ') + ' ' + methodText + ' ' + (t.definition || '');
  const extra = (t.includes || []).map((x) => String(x).trim()).filter(Boolean).map((x) => (/^[<"]/.test(x) ? x : /\.h(pp)?$/.test(x) && x.includes('/') ? `"${x}"` : `<${x}>`));
  for (const [re, hdr] of STD_HEADERS) if (re.test(used) && !extra.includes(`<${hdr}>`)) L.push(`#include <${hdr}>`);
  for (const x of extra) L.push(`#include ${x}`);
  for (const inc of includes) L.push(`#include "${inc}"`);
  L.push('');
  // types from elsewhere (mpack::Value, …) that are only pointed to or named in method declarations
  const fwd = t.definition ? [] : forwardable(t, name, includes);
  if (fwd.length) { L.push('// declared elsewhere; only pointers, references and method declarations here need them'); for (const q of fwd) { const p = q.split('::'); const n = p.pop(); L.push(`${p.map((x) => `namespace ${x} { `).join('')}class ${n};${' }'.repeat(p.length)}`); } L.push(''); }
  for (const ns of parts) L.push(`namespace ${ns} {`);
  if (t.definition) {
    // an engine template or anything the layout fields can't express, written once by hand and kept with the type
    L.push(String(t.definition).trim());
  } else if (t.kind === 'enum') {
    L.push(`enum ${last}${t.underlying ? ' : ' + t.underlying : ''} {`);
    for (const v of t.values || []) L.push(`  ${ident(v.name)} = ${v.value},`);
    L.push('};');
  } else {
    const kw = t.kind === 'union' ? 'union' : t.kind === 'class' ? 'class' : 'struct';
    const bases = (t.bases || []).map((b) => `public ${b.name}`);
    if (t.template) { const tp = String(t.template).trim(); L.push(/^template\s*</.test(tp) ? tp : `template <${tp.replace(/^<|>$/g, '')}>`); }
    L.push(`${kw} ${last}${bases.length ? ' : ' + bases.join(', ') : ''} {`);
    if (kw === 'class') L.push('public:');
    let at = (t.bases || []).length ? null : 0; // with bases the first own field's offset is not ours to pad to
    for (const seg of typeLayout(t)) {
      if (!seg.field) { if (at !== null && t.kind !== 'union') L.push(`  uint8_t _pad_0x${seg.off.toString(16)}[${seg.size}];`); continue; }
      const f = seg.field;
      L.push(`  ${fieldDecl(f)};${f.note || f.guess ? ' // ' + [f.guess ? 'guess' : '', f.note || ''].filter(Boolean).join(': ') : ''}`);
      at = f.off + (f.size || 0);
    }
    const virt = (t.vtable || []).length > 0;
    const declared = (t.methods || []).map((m) => String(typeof m === 'string' ? m : m.decl || '').trim()).filter(Boolean);
    const has = (re) => declared.some((d) => re.test(d));
    const esc = last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const auto = [];
    if (members) {
      const builtin = (args) => args.split(',').every((x) => /^\s*((const|unsigned|signed|long|short|int|char|bool|float|double|void|wchar_t|size_t|u?int(8|16|32|64)_t)\s*)+[*&\s]*(const\s*)?[*&\s]*$/.test(x));
      for (const args of members.ctors) {
        // already recorded in "methods" (same number of parameters; recorded ones may name them)
        const nArgs = (x) => (x.trim() ? x.split(',').length : 0);
        if (declared.some((d) => { const m = new RegExp('^(explicit\\s+)?' + esc + '\\s*\\(([^)]*)\\)').exec(d); return m && nArgs(m[2]) === nArgs(args); })) continue;
        // a constructor taking types the header may not declare stays a comment until recorded in "methods"
        auto.push(!args || builtin(args) ? `  ${last}(${args});` : `  // ${last}(${args});  (record it in "methods" once its parameter types are declared)`);
      }
      if (members.dtor && !has(new RegExp('~' + esc + '\\s*\\('))) auto.push(`  ${virt ? 'virtual ' : ''}~${last}();`);
    }
    if (auto.length) L.push('', '  // constructors and destructor defined in the binary', ...auto);
    if (declared.length) L.push('', '  // methods', ...declared.map((d) => '  ' + d.replace(/;?$/, ';')));
    L.push('};');
    const asserts = (t.fields || []).filter((f) => f.name && t.kind !== 'union' && !t.template);
    if (!(t.bases || []).length) for (const f of asserts) L.push(`static_assert(offsetof(${last}, ${ident(f.name)}) == ${f.off}, "${last}::${f.name} offset");`);
    if (t.size && !t.template) L.push(`static_assert(sizeof(${last}) == ${t.size}, "${last} size");`);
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
  } else if (kind === 'format') {
    if (empty(d.ksy)) q.push('no Kaitai spec: `ksy set <name>` with `=== ksy`');
    else if (empty(d.tested)) q.push('not tested on a real file yet: `ksy test <name> <asset path>`');
    if (empty(d.readers)) q.push('readers: the functions that parse it are not linked yet');
  } else if (kind === 'schema') {
    if (empty(d.schema)) q.push('no JSON Schema yet ("schema")');
    if (empty(d.asset)) q.push('asset: the file(s) it describes are not named yet');
  } else if (kind === 'technique') {
    if (empty(d.asset)) q.push('asset: the .tzfx.json effect file is not named yet');
    if (empty(d.passes)) q.push('passes: which render passes use it is not documented yet');
  } else if (kind === 'layout') {
    if (empty(d.screen)) q.push('screen: the class that loads this layout is not identified yet');
  }
  return q;
}
