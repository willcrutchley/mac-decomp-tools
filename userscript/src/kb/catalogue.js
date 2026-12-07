// Catalogues generated from the binary's names: ECS components (their generated pack/persist functions),
// systems (registered with EntitySystems, and the components their methods touch), network messages
// (Protocol::_parse_X handlers and Protocol::SendX senders) and HTTP endpoints (path strings and their users).
// Entries are imported with evidence; what names cannot tell (packed fields, message ids, read vs write)
// is left as an open question for the agent.

import { openQuestions } from './model.js';
const NS = 'turbulenz::boundless::';
const upperSnake = (camel) => camel.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toUpperCase();
const GENERATED = ['Allocate', 'Clone', 'GetType', 'Deserialize', 'Serialize', 'ValidateData', 'Unpack', 'Pack', 'DeltaPack', 'CopyPackedFields', 'EqualPackedFields', 'DiffPackedFields', 'UnpersistPersistantFields', 'PersistPersistantFields', 'SerializePersistantFields', 'DeserializePersistantFields', 'CompactEntityIds', 'MigratePersistentFields', 'ComparePersistentFields', 'DiffPersistedFields', 'MigrateComponent', 'SanitizePersistentFields', 'SnapshotInterpolate'];

/** Scan names only (fast). */
export function scanNames(t) {
  const comps = new Map(), systems = new Map(), parse = new Map(), send = new Map(), sysMethods = new Map();
  for (const f of t.functions) {
    const p = f.pretty || f.name;
    let m = /^turbulenz::boundless::components::(\w+)::(\w+)\(/.exec(p);
    if (m) { const c = comps.get(m[1]) || comps.set(m[1], { fns: {} }).get(m[1]); if (!c.fns[m[2]]) c.fns[m[2]] = f.name; continue; }
    m = /RegisterSystem<turbulenz::boundless::(\w+)>::RegisterSystem/.exec(p);
    if (m) { systems.set(m[1], { reg: f.name }); continue; }
    m = /^turbulenz::boundless::Protocol::_parse_(\w+)\(/.exec(p);
    if (m) { parse.set(m[1], f.name); continue; }
    m = /^turbulenz::boundless::Protocol::Send(\w+)\(/.exec(p);
    if (m && !/^(Msg|MsgImpl|UTF8|UTF8WithBlob|ClientCommandSimple)$/.test(m[1])) { if (!send.has(m[1])) send.set(m[1], f.name); continue; }
    m = /^turbulenz::boundless::(\w+System)::(\w+)\(/.exec(p);
    if (m) { (sysMethods.get(m[1]) || sysMethods.set(m[1], []).get(m[1])).push({ name: m[2], fn: f }); }
  }
  return { comps, systems, parse, send, sysMethods };
}

/** Components a function touches: callees and references whose names mention components::X (one level). */
function touched(t, fns, compNames) {
  const out = new Set();
  for (const f of fns.slice(0, 40)) {
    if (f.size > 40000) continue;
    for (const i of t.disasm(f)) {
      const n = i.ref?.norm; if (!n) continue;
      const pretty = t.pretty(n.replace(/^GOT\(|\)$/g, ''));
      const m = /components::(\w+)/.exec(pretty) || /10components(\d+)(\w+)/.exec(n);
      if (m) {
        let name = m[1];
        if (/^\d+$/.test(name)) name = m[2].slice(0, parseInt(m[1]));
        if (compNames.has(name)) out.add(name);
      }
    }
  }
  return [...out].sort();
}

/** Component type ids: GetType() returns the byte of a static `<Component>::type`, whose initial value in the binary is the id. */
function typeIds(t, comps) {
  const ids = new Map();
  for (const [name, c] of comps) {
    const f = c.fns.GetType && t.fnByName.get(c.fns.GetType); if (!f || f.size > 64) continue;
    const lea = t.disasm(f).find((i) => /^lea r\w+, \[rip\+/.test(i.text) && i.ref);
    const d = lea && t.byName?.get(lea.ref.norm); if (!d) continue;
    const sect = t.m.sections.find((x) => d.addr >= x.addr && d.addr < x.addr + x.size);
    if (!sect || [0x1, 0xc, 0x12].includes(sect.type)) continue;
    ids.set(t.m.u8[sect.offset + (d.addr - sect.addr)], name);
  }
  return ids;
}
/** Components a system marks dirty: the ComponentType immediate passed to GameWorld::SetEntityComponentDirty (a write). */
function written(t, fns, ids) {
  const out = new Set();
  for (const f of fns.slice(0, 40)) {
    if (f.size > 40000) continue;
    let imm = null;
    for (const i of t.disasm(f)) {
      let m = /^mov (?:edx|r8d|r9d|ecx|esi), (0x[0-9a-f]+|\d+)$/.exec(i.text);
      if (/^mov edx, /.test(i.text) && m) imm = Number(m[1]);
      else if (/^call/.test(i.text) && i.ref && /SetEntityComponentDirty/.test(t.pretty(i.ref.norm)) && imm != null && ids.has(imm)) out.add(ids.get(imm));
      else if (/^call/.test(i.text)) imm = null;
    }
  }
  return out;
}

/**
 * Build the catalogues into the store. onProgress(label, f). Returns counts.
 * Existing entries written by the agent are left alone; imported ones are refreshed.
 */
export async function buildCatalogues(kb, t, { onProgress = () => {}, strings = null, isLibrary = (f) => !/^(__Z|-\[|\+\[|_main$)/.test(f.name) && !/turbulenz/.test(f.pretty || '') } = {}) {
  await kb.load();
  const { comps, systems, parse, send, sysMethods } = scanNames(t);
  const keep = (kind, name) => { const e = kb.getKind(kind, name); return e && e.by !== 'import'; };
  const counts = { components: 0, systems: 0, messages: 0, endpoints: 0 };
  const compNames = new Set(comps.keys());
  const ids = typeIds(t, comps);

  let i = 0;
  for (const [name, c] of comps) {
    if (++i % 20 === 0) { onProgress('Components…', i / comps.size / 3); await new Promise((r) => setTimeout(r, 0)); }
    if (keep('component', name)) continue;
    const has = (n) => !!c.fns[n];
    const data = {
      type: NS + 'components::' + name,
      persisted: has('PersistPersistantFields'), networked: has('Pack'), interpolated: has('SnapshotInterpolate'), migrations: has('MigrateComponent') || has('MigratePersistentFields'),
      functions: GENERATED.filter(has).map((n) => c.fns[n]), packed: [], systems: [],
    };
    const warnings = openQuestions('component', data);
    await kb.put({ kind: 'component', name, data, evidence: data.functions.slice(0, 4).map((fn) => ({ type: 'fn', ref: fn, note: 'generated' })), warnings }, { by: 'import' });
    counts.components++;
  }

  i = 0;
  const usesBy = new Map();
  for (const [name, s] of systems) {
    if (++i % 5 === 0) { onProgress('Systems and the components they touch…', 1 / 3 + i / systems.size / 3); await new Promise((r) => setTimeout(r, 0)); }
    const methods = sysMethods.get(name) || [];
    const update = methods.find((m) => m.name === 'Update');
    const uses = touched(t, methods.map((m) => m.fn), compNames);
    const wr = [...written(t, methods.map((m) => m.fn), ids)].filter((c) => uses.includes(c) || true).sort();
    for (const u of uses) (usesBy.get(u) || usesBy.set(u, []).get(u)).push(name);
    if (keep('system', name)) continue;
    await kb.put({ kind: 'system', name, data: { update: update?.fn.name || null, uses, reads: wr.length ? uses.filter((c) => !wr.includes(c)) : [], writes: wr, methods: methods.length },
      evidence: [{ type: 'fn', ref: s.reg, note: 'registered with EntitySystems' }, ...(update ? [{ type: 'fn', ref: update.fn.name, note: 'update' }] : [])],
      warnings: openQuestions('system', { uses }) }, { by: 'import' });
    counts.systems++;
  }
  // components learn their systems
  for (const [cname, sys] of usesBy) { const e = kb.getKind('component', cname); if (e && e.by === 'import') await kb.put({ ...e, data: { ...e.data, systems: sys.sort() } }, { by: 'import' }); }

  const names = new Set([...parse.keys(), ...[...send.keys()].map(upperSnake)]);
  i = 0;
  for (const name of [...names].sort()) {
    if (++i % 40 === 0) { onProgress('Network messages…', 2 / 3 + i / names.size / 3); await new Promise((r) => setTimeout(r, 0)); }
    if (keep('message', name)) continue;
    const handler = parse.get(name) || null;
    const senderKey = [...send.keys()].find((k) => upperSnake(k) === name);
    const sender = senderKey ? send.get(senderKey) : null;
    const command = senderKey && /^Command/.test(senderKey);
    const data = { direction: handler && sender ? 'both' : handler ? 's2c' : 'c2s', transport: 'websocket', handler, sender, kind: command ? 'client command' : 'message', id: null, payload: null, carries: [] };
    await kb.put({ kind: 'message', name, data, evidence: [handler && { type: 'fn', ref: handler, note: 'parses it' }, sender && { type: 'fn', ref: sender, note: 'sends it' }].filter(Boolean), warnings: openQuestions('message', data) }, { by: 'import' });
    counts.messages++;
  }

  // render passes: renderer:: classes with Draw/Render/Apply methods
  const passes = new Map();
  for (const f of t.functions) {
    const m = /^turbulenz::boundless::renderer::(\w+)::(Draw|Render|Apply|Execute|Update)\w*\(/.exec(f.pretty || '');
    if (m) (passes.get(m[1]) || passes.set(m[1], []).get(m[1])).push(f.name);
  }
  counts.passes = 0;
  for (const [name, fns] of passes) {
    if (keep('pass', name)) continue;
    await kb.put({ kind: 'pass', name, data: { order: null, inputs: [], outputs: [], technique: null, functions: fns.slice(0, 12) }, evidence: fns.slice(0, 3).map((fn) => ({ type: 'fn', ref: fn, note: 'draws' })), warnings: openQuestions('pass', {}) }, { by: 'import' });
    counts.passes++;
  }

  // console commands from their help text ("cmd args ; what it does" / "cmd args - what it does")
  counts.commands = 0;
  if (strings) {
    const cmds = new Map();
    for (const [s, users] of Object.entries(strings)) {
      const m = /^([a-z][\w]{2,30})((?: +(?:--[\w=.\[\]|-]+|\[[^\]]+\]|[\w|.]+))*) *(?:;|\s-\s) *(.{6,})$/.exec(s);
      if (!m || s.length > 300) continue;
      // only help text that the debug console's code uses (DUIConsole handlers, Help()); library strings such as
      // libpng's "forcing save of an unhandled chunk; …" match the pattern but are not commands
      const fns = users.map((k) => t.functions[k]).filter(Boolean);
      if (!fns.some((f) => /DUIConsole|DuiCommand/.test(f.pretty || '')) || fns.some((f) => isLibrary(f))) continue;
      const c = cmds.get(m[1]) || cmds.set(m[1], { help: [], users: new Set() }).get(m[1]);
      c.help.push(s.trim()); for (const u of users) c.users.add(u);
    }
    // a first-scan entry that a later (stricter) scan no longer finds is removed; the agent's own entries stay
    for (const e of kb.list('command')) if (e.by === 'import' && !cmds.has(e.name)) await kb.remove(e.id, { by: 'import', note: 'not a console command (rescan)' });
    for (const [name, c] of cmds) {
      if (keep('command', name)) continue;
      const users = [...c.users].slice(0, 4).map((k) => t.functions[k]?.name).filter(Boolean);
      const file = kb.list('file').find((f) => f.name.toLowerCase() === `duicommand_${name.toLowerCase()}.cpp`)?.name || null;
      // Every command is a lambda registered inside one big DUIConsole setup function; the lambda that uses the help text
      // is the command's handler (the biggest user: its std::function bookkeeping methods are 16-48 bytes)
      let args = null, handler = null, registeredIn = null;
      const us = [...c.users].map((k) => t.functions[k]).filter((f) => f && f.size > 64 && !/~|clone|destroy|__value_func/.test(f.pretty || '')).sort((a, b) => b.size - a.size);
      if (us[0]) { const shared = [...cmds.values()].filter((o) => o.users.has(t.fnByName.get(us[0].name) ? t.functions.indexOf(us[0]) : -1)).length; if (shared <= 2) handler = us[0].name; else registeredIn = us[0].name; }
      await kb.put({ kind: 'command', name, data: { help: c.help.slice(0, 20).join('\n'), args, handler, registeredIn, file, users }, evidence: users.map((fn) => ({ type: 'fn', ref: fn, note: 'uses its help text' })), warnings: openQuestions('command', {}) }, { by: 'import' });
      counts.commands++;
    }
  }

  // HTTP endpoints: path strings used by code
  if (strings) {
    for (const [s, users] of Object.entries(strings)) {
      if (!/^\/(api|dynamic|websocket|sandbox)[\w\-/{}%.]*$/.test(s) || s.length > 120) continue;
      if (keep('endpoint', s)) continue;
      const callers = users.slice(0, 6).map((k) => t.functions[k]?.name).filter(Boolean);
      await kb.put({ kind: 'endpoint', name: s, data: { path: s, method: null, host: null, callers }, evidence: callers.map((fn) => ({ type: 'fn', ref: fn, note: 'uses the path string' })), warnings: openQuestions('endpoint', {}) }, { by: 'import' });
      counts.endpoints++;
    }
  }
  onProgress('', 1);
  return counts;
}

/** Systems × components, for the matrix view. */
export function ecsMatrix(kb) {
  const systems = kb.list('system').sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9) || a.name.localeCompare(b.name));
  const comps = new Set();
  for (const s of systems) for (const c of [...(s.data.uses || []), ...(s.data.reads || []), ...(s.data.writes || [])]) comps.add(c);
  const cols = [...comps].sort();
  const cell = (s, c) => ((s.data.writes || []).includes(c) ? 'w' : (s.data.reads || []).includes(c) ? 'r' : (s.data.uses || []).includes(c) ? 'u' : '');
  return { systems, cols, cell };
}
