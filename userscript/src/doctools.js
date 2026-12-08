// Documentation views as text: the agent-side twins of the Atlas, File story, Call tree, Flow, Read first,
// Glossary and Tour screens. Each takes the target, the cross-reference index and the source-file map, and
// returns short text with the evidence kept (offsets, call counts) so every line can be checked.
import { senders, commandCode } from './protomap.js';

const NS = /^turbulenz::boundless::|^turbulenz::/;
export const short = (p) => (p || '').replace(/\(.*$/, '').replace(NS, '');
const stem = (file) => file.replace(/\.(cpp|mm|cc|c)$/, '');

/** File families from source file names: a guide for grouping, not a fact about the original tree. */
export const FAMILIES = [
  ['Screens', /screen$/], ['ECS systems', /system/], ['Components', /component/], ['Helpers', /helpers?$/],
  ['Network', /protocol|websocket|http|network|discovery|udp|auth|steam|message/],
  ['Renderer', /render|shader|technique|texture|graphics|scene|camera|light|particle|decal|sky|atmos|effect|post/],
  ['World', /chunk|planet|world|voxel|block|region|biome|plot|terrain|mesh/],
  ['GUI', /gui|scroll|layout|scope|dui|footer|widget|hud|menu|items$|dialog|tooltip|font|text|window|chat|imgui/],
  ['Data', /data|types|settings|config|table|enums/], ['Audio', /audio|wwise|sound|music/],
];
export function familyOf(file) { const n = stem(file); for (const [k, re] of FAMILIES) if (re.test(n)) return k; return 'Core'; }

const kb = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB');

/** Which source file each game function is in, and the files that make up the game. */
function gameTus(tm) { return tm.tus.filter((u) => u.kind === 'game'); }
function tuOf(t, tm, f) { return tm.byFn.get(t.functions.indexOf(f)); }

/** atlas [family]: every family with its files, functions, size and matched count; a family lists its files. */
export function atlasText(t, tm, matched, fam) {
  const rows = gameTus(tm).map((u) => ({ u, fam: familyOf(u.file), bytes: u.end - u.start, fns: u.game.length, done: u.game.filter((f) => matched(f)).length }));
  if (fam) {
    const q = fam.toLowerCase();
    const sel = rows.filter((r) => r.fam.toLowerCase().startsWith(q) || r.u.file.toLowerCase().includes(q)).sort((a, b) => b.bytes - a.bytes);
    if (!sel.length) return `No family or file matches "${fam}". Families: ${FAMILIES.map((f) => f[0]).join(', ')}, Core.`;
    const head = `${sel.length} files${sel.every((r) => r.fam === sel[0].fam) ? ' in ' + sel[0].fam : ''} · ${sel.reduce((a, r) => a + r.fns, 0)} fns · ${kb(sel.reduce((a, r) => a + r.bytes, 0))}`;
    return [head, ...sel.slice(0, 60).map((r) => `${stem(r.u.file).padEnd(34)} ${String(r.fns).padStart(4)} fns ${kb(r.bytes).padStart(7)}  ${r.done ? r.done + ' matched' : ''}`.trimEnd()), sel.length > 60 ? `… ${sel.length - 60} more` : ''].filter(Boolean).join('\n');
  }
  const by = new Map();
  for (const r of rows) { const g = by.get(r.fam) || { files: 0, fns: 0, bytes: 0, done: 0 }; g.files++; g.fns += r.fns; g.bytes += r.bytes; g.done += r.done; by.set(r.fam, g); }
  const tot = rows.reduce((a, r) => a + r.fns, 0);
  return [`${rows.length} source files · ${tot} game functions · families from file names`, 'family        files   fns     size  matched',
    ...[...by].sort((a, b) => b[1].bytes - a[1].bytes).map(([k, g]) => `${k.padEnd(13)} ${String(g.files).padStart(5)} ${String(g.fns).padStart(5)} ${kb(g.bytes).padStart(8)}  ${g.done}`),
    '`atlas <family>` lists its files; `deps <file>` opens one.'].join('\n');
}

/** Calls from one file into other game files, and into it from them (counted per call site / per caller). */
export function fileDeps(t, x, tm, u) {
  const out = new Map(), inn = new Map();
  for (const f of u.game.concat(u.inline)) {
    for (const c of t.callees(f)) {
      const g = t.fnByName.get(c.name); if (!g) continue; const v = tuOf(t, tm, g);
      if (v && v !== u && v.kind === 'game') out.set(v.file, (out.get(v.file) || 0) + c.n);
    }
    for (const k of x.callers[f.name] || []) { const v = tm.byFn.get(k); if (v && v !== u && v.kind === 'game') inn.set(v.file, (inn.get(v.file) || 0) + 1); }
  }
  return { out, inn };
}

/** deps <file|function>: a file story in text: family, size, functions in source order, out and in dependencies. */
export function depsText(t, x, tm, u, { matched = () => false, purpose = '' } = {}) {
  const { out, inn } = fileDeps(t, x, tm, u);
  const list = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([f, k]) => `${stem(f)} ${k}`).join(' · ') + (m.size > n ? ` · +${m.size - n} files` : '');
  const fns = u.game.map((f) => `${short(f.pretty).split('::').pop()} ${f.size}${matched(f) ? '✓' : ''}`);
  return [`${u.file}  ${familyOf(u.file)}  ${u.game.length} fns  ${kb(u.end - u.start)}  0x${u.start.toString(16)}-0x${u.end.toString(16)}  ${u.game.filter(matched).length} matched`,
    purpose ? `purpose: ${purpose}` : 'purpose: (none yet: `kb set file ' + u.file + '` with {purpose})',
    `fns (source order, bytes): ${fns.join(', ')}`,
    `out: ${out.size ? list(out, 10) : 'none'}`,
    `in:  ${inn.size ? list(inn, 8) : 'none (reached through vtables or function pointers)'}`].join('\n');
}

/** Commands each Protocol::SendCommand* sends: mangled name → "0x33 SellItemsInBuyingPlinth". */
function commandIndex(t) {
  if (t._cmdIndex) return t._cmdIndex;
  const m = new Map();
  for (const r of senders(t)) { const c = commandCode(r); m.set(r.fn.name, `cmd ${c != null ? '0x' + c.toString(16) : '?'} ${r.name}`); }
  return (t._cmdIndex = m);
}

/** calltree <fn> [depth] [up]: callees (or callers) as a tree; functions of other files are leaves. */
export function callTreeText(t, x, tm, root, { depth = 3, up = false, matched = () => false } = {}) {
  const home = tuOf(t, tm, root); const cmds = commandIndex(t); const out = []; const seen = new Set(); let n = 0;
  const label = (f) => {
    const own = tuOf(t, tm, f) === home;
    const nm = own ? tidy(f.pretty).split('::').slice(-1)[0] : tidy(f.pretty);
    const sends = up ? [] : t.callees(f).map((c) => cmds.get(c.name)).filter(Boolean);
    return `${nm}${own ? ' ' + f.size + 'B' : ''}${matched(f) ? ' ✓' : ''}${sends.length ? '  → ' + [...new Set(sends)].join(', ') : ''}`;
  };
  const kids = (f) => {
    if (up) return [...new Set(x.callers[f.name] || [])].map((k) => t.functions[k]).filter((g) => g && !/^std::/.test(g.pretty || ''));
    return t.callees(f).map((c) => t.fnByName.get(c.name)).filter((g) => g && g !== f && tuOf(t, tm, g)?.kind === 'game' && !/^(std::|operator )/.test(g.pretty || '') && !cmds.has(g.name));
  };
  const walk = (f, pre, last, d) => {
    if (n++ > 120) return;
    out.push(pre + (d ? (last ? '└ ' : '├ ') : '') + label(f) + (seen.has(f) && d ? ' (above)' : ''));
    if (seen.has(f) || d >= depth || (!up && d && tuOf(t, tm, f) !== home)) return; seen.add(f);
    const ks = kids(f); const mine = up ? ks : ks.filter((g) => tuOf(t, tm, g) === home); const ext = up ? [] : ks.filter((g) => tuOf(t, tm, g) !== home);
    const sub = pre + (d ? (last ? '  ' : '│ ') : '');
    if (ext.length) { const by = new Map(); for (const g of ext) { const p = tidy(g.pretty).split('::'); const k = p.length > 1 ? p.slice(0, -1).join('::') : '(free)'; (by.get(k) || by.set(k, new Set()).get(k)).add(p.pop()); }
      out.push(sub + (mine.length ? '├ ' : '└ ') + 'calls ' + [...by].map(([k, s]) => `${k}{${[...s].slice(0, 6).join(',')}${s.size > 6 ? ',…' : ''}}`).join(' ')); }
    mine.forEach((g, i) => walk(g, sub, i === mine.length - 1, d + 1));
  };
  walk(root, '', true, 0);
  if (!up && !(x.callers[root.name] || []).length) out[0] += '  [no direct callers: vtable or function pointer]';
  return out.join('\n') + (n > 120 ? '\n… cut at 120 nodes; lower the depth' : '');
}

/** flow <command|fn>: from the entry point down to one function, then that function's calls into other files in code order. */
export function flowText(t, x, tm, q) {
  const cmds = commandIndex(t);
  let target = null, cmd = null;
  const s = senders(t).find((r) => r.name.toLowerCase() === q.toLowerCase().replace(/^sendcommand/, ''));
  if (s) cmd = s; else target = t.resolveFunction(q);
  const out = [];
  let fns = [];
  if (cmd) {
    fns = [...new Set(x.callers[cmd.fn.name] || [])].map((k) => t.functions[k]).filter(Boolean);
    const c = commandCode(cmd);
    out.push(`${cmd.name}: command ${c != null ? '0x' + c.toString(16) : '?'}, ${cmd.size ?? '?'} B [${cmd.header.map((b) => b.val.toString(16).padStart(2, '0')).join(' ')}${cmd.fields.length ? ' + ' + cmd.fields.map((f) => f.type).join(', ') : ''}]; sent from ${fns.length} function${fns.length === 1 ? '' : 's'}`);
  } else fns = [target];
  for (const f of fns.slice(0, 4)) {
    // walk callers up while there is exactly one, to the entry point
    const chain = [f]; let cur = f;
    for (let i = 0; i < 8; i++) { const by = [...new Set(x.callers[cur.name] || [])]; if (by.length !== 1) { if (!by.length) chain.unshift(null); break; } cur = t.functions[by[0]]; if (chain.includes(cur)) break; chain.unshift(cur); }
    const path = chain.map((g) => (g ? short(g.pretty).split('::').slice(-1)[0] : '[vtable/pointer]')).join(' › ');
    out.push(`${short(chain.find(Boolean)?.pretty).split('::').slice(0, -1).join('::') || ''}: ${path}`);
    const home = tuOf(t, tm, f);
    for (const i of t.disasm(f)) {
      if (!/^(call|jmp)\b/.test(i.text) || !i.ref) continue;
      const g = t.fnByName.get(i.ref.norm); if (!g) continue;
      const v = tuOf(t, tm, g); const sent = cmds.get(g.name);
      if (!sent && (!v || v === home || v.kind !== 'game' || /^(std::|operator |Json::|turbulenz::boundless::LocalizedString::|_)/.test(g.pretty || g.name) || /GetScope|FindScope|SetValue|GetValue|HasOwnValue|RemoveValue|GetTabPanelScope/.test(g.pretty || ''))) continue;
      out.push(`  +${i.off.toString(16).padStart(3)} ${sent ? 'SEND ' + sent.replace(/^cmd /, '') : tidy(g.pretty)}`);
    }
  }
  if (fns.length > 4) out.push(`… ${fns.length - 4} more senders`);
  out.push('order = order of the call instructions; branches are not shown (use `disasm <fn> grep <name>`).');
  return out.join('\n');
}

const LIBISH = /^(std::|operator |Json::|mpack::|_?OPENSSL|_?CRYPTO|_?ERR_|___|_ossl|serializeargs::|void std::)/;
/** hot [pattern] [n]: game functions by number of distinct callers. */
export function hotText(t, x, tm, pat = '', n = 25) {
  let re = null; if (pat) { try { re = new RegExp(pat, 'i'); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } }
  const rows = [];
  for (const [name, cs] of Object.entries(x.callers)) {
    const f = t.fnByName.get(name); if (!f) continue; const u = tuOf(t, tm, f); if (!u || u.kind !== 'game') continue;
    const s = short(f.pretty || f.name); if (LIBISH.test(s) || LIBISH.test(f.name)) continue;
    if (re && !re.test(s) && !re.test(u.file)) continue;
    rows.push([new Set(cs).size, tidy(f.pretty || f.name), u.file]);
  }
  rows.sort((a, b) => b[0] - a[0]);
  const top = rows.slice(0, n);
  const w = Math.min(46, Math.max(...top.map((r) => r[1].length), 10));
  return `${rows.length} game functions${pat ? ' matching ' + pat : ''}; by distinct callers:\n` + top.map(([c, s, f]) => `${String(c).padStart(5)} ${s.slice(0, w).padEnd(w)} ${stem(f)}`).join('\n');
}

/** glossary [term]: terms from the store (kind "term"). */
export function glossaryText(kbase, q = '') {
  const all = (kbase?.list?.('term') || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  if (!all.length) return 'No terms yet. Add one: `kb set term <Name>` with === json {"definition": "...", "category": "class|idea|protocol|ecs|compiler", "seen": "where it shows up"} and evidence.';
  if (q) {
    const e = all.find((x) => x.name.toLowerCase() === q.toLowerCase()) || all.find((x) => x.name.toLowerCase().includes(q.toLowerCase()));
    if (!e) return `No term "${q}". Terms: ${all.map((x) => x.name).join(', ')}`;
    const d = e.data || {};
    return [`${e.name}${d.category ? '  (' + d.category + ')' : ''}  · ${e.confidence}`, d.definition || '', d.seen ? 'seen: ' + d.seen : '', (e.evidence || []).length ? 'evidence: ' + e.evidence.map((v) => `${v.type} ${v.ref}`).join('; ') : ''].filter(Boolean).join('\n');
  }
  return `${all.length} terms:\n` + all.map((e) => `${e.name}: ${(e.data?.definition || '').slice(0, 110)}`).join('\n');
}

/** tour [name]: ordered stops (files, classes, functions, flows) with a line each; a fresh chat can start here. */
export function tourText(kbase, q = '', describe = () => '') {
  const all = kbase?.list?.('tour') || [];
  if (!q) return all.length ? `${all.length} tours: ` + all.map((e) => `${e.name} (${(e.data?.stops || []).length} stops)`).join(', ') : 'No tours yet. Add one: `kb set tour <name>` with === json {"about": "...", "stops": [{"ref": "buyingplinthscreen.cpp", "note": "..."}]}.';
  const e = all.find((x) => x.name.toLowerCase() === q.toLowerCase()); if (!e) return `No tour "${q}". Tours: ${all.map((x) => x.name).join(', ') || 'none'}`;
  const stops = e.data?.stops || [];
  return [`tour ${e.name}: ${e.data?.about || ''} (${stops.length} stops)`, ...stops.map((s, i) => { const d = describe(s.ref); return `${i + 1}. ${s.ref}${d ? '  [' + d + ']' : ''}${s.note ? '\n   ' + s.note : ''}`; })].join('\n');
}

// ---------------------------------------------------------------- technical views
const STR = /std::__1::basic_string<char, std::__1::char_traits<char>, std::__1::allocator<char> >/g;
export const tidy = (p) => short(p).replace(STR, 'std::string').replace(/std::__1::/g, 'std::');
const lastName = (p) => tidy(p).split('::').pop();

/** vtables <Base>: which subclasses override which slot (O own, · inherited, P pure). */
export function vtableMatrixText(db, base) {
  const kids = [...db.classes.values()].filter((c) => c.bases?.some((b) => b.name === base.name)).sort((a, b) => a.name.localeCompare(b.name));
  const bs = db.slots(base);
  const name = (i) => { for (const k of kids) { const s = db.slots(k)[i]; if (s?.owner === 'own' && s.text) return lastName(s.text); } return lastName(bs[i]?.text || '') || '?'; };
  const rows = kids.map((k) => { const ss = db.slots(k); return `${short(k.name).padEnd(28)} ${bs.map((_, i) => (ss[i]?.owner === 'own' ? 'O' : ss[i]?.owner === 'pure' ? 'P' : '·')).join('')}`; });
  const counts = bs.map((_, i) => kids.filter((k) => db.slots(k)[i]?.owner === 'own').length);
  return [`${short(base.name)}: ${bs.length} slots, ${kids.length} direct subclasses (O overrides, · inherits, P pure)`,
    `${'slot'.padEnd(28)} ${bs.map((_, i) => (i % 10)).join('')}`,
    `${'(base)'.padEnd(28)} ${bs.map((s) => (s.owner === 'own' ? 'O' : s.owner === 'pure' ? 'P' : '·')).join('')}`, ...rows, '',
    ...bs.map((s, i) => `[${i}] ${name(i)}${s.owner === 'pure' ? ' (pure in base)' : ''}: ${counts[i]}/${kids.length} override`)].join('\n');
}

/** fieldmap <Class> [n]: the busiest field offsets × the methods that touch them. */
export function fieldMapText(db, t, c, named = new Map(), n = 30) {
  const fs = db.fields(c).filter((f) => !f.vptr).sort((a, b) => (b.reads + b.writes) - (a.reads + a.writes)).slice(0, n).sort((a, b) => a.off - b.off);
  const ms = new Map(); for (const f of fs) for (const m of f.by) ms.set(m, (ms.get(m) || 0) + 1);
  const cols = [...ms].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([m]) => m);
  const key = cols.map((m, i) => `${String.fromCharCode(97 + i)}=${lastName(t.pretty(m) || m)}`).join(' ');
  const rows = fs.map((f) => `+0x${f.off.toString(16).padEnd(4)} ${String(Math.max(1, ...f.sizes)).padStart(2)}B ${String(f.reads).padStart(3)}r${String(f.writes).padStart(3)}w  ${cols.map((m) => (f.by.has(m) ? 'x' : '.')).join('')}  ${named.get(f.off) || ''}`.trimEnd());
  return [`${short(c.name)}: ${fs.length} busiest of ${db.fields(c).length} offsets × ${cols.length} methods`, `columns: ${key}`, `${'off'.padEnd(6)} sz   reads/writes  ${cols.map((_, i) => String.fromCharCode(97 + i)).join('')}`, ...rows,
    'read-only fields set elsewhere are usually base-class or injected pointers; a 1-byte field with many writes is a flag.'].join('\n');
}

/** cfg <fn>: basic blocks in address order with their branches and the calls in each. */
export function cfgOf(t, f) {
  const ins = t.disasm(f); const tgt = (i) => { const m = /\bL\+0x([0-9a-f]+)/.exec(i.text); return m ? parseInt(m[1], 16) : null; };
  const starts = new Set([0]);
  ins.forEach((i, k) => { if (/^(j|ret)/.test(i.mnemonic)) { const x = tgt(i); if (x != null) starts.add(x); if (ins[k + 1]) starts.add(ins[k + 1].off); } });
  const blocks = []; let cur = null;
  for (const i of ins) { if (starts.has(i.off) || !cur) { cur = { off: i.off, n: 0, calls: [], last: null }; blocks.push(cur); } cur.n++; if (/^call/.test(i.mnemonic) && i.ref) cur.calls.push(tidy(t.pretty(i.ref.norm) || i.ref.norm)); cur.last = i; }
  for (let k = 0; k < blocks.length; k++) { const b = blocks[k], i = b.last; const x = tgt(i); b.to = []; if (/^j/.test(i.mnemonic) && x != null) b.to.push({ off: x, kind: i.mnemonic === 'jmp' ? 'jmp' : i.mnemonic }); if (!/^(jmp|ret)/.test(i.mnemonic) && blocks[k + 1]) b.to.push({ off: blocks[k + 1].off, kind: 'fall' }); }
  return { blocks, n: ins.length };
}
export function cfgText(t, f) {
  const { blocks, n } = cfgOf(t, f); const cmds = commandIndex(t);
  const noise = /^(operator delete|operator new|std::|Json::Value::~?Value|___clang_call_terminate|__Unwind_Resume|___stack_chk_fail)/;
  const back = blocks.reduce((a, b) => a + b.to.filter((e) => e.kind !== 'fall' && e.off < b.off).length, 0);
  const lines = blocks.map((b) => {
    const calls = b.calls.filter((c) => !noise.test(c));
    const sent = b.calls.map((c) => [...cmds.entries()].find(([k]) => tidy(t.pretty(k) || k) === c)?.[1]).filter(Boolean);
    const term = b.calls.some((c) => /clang_call_terminate|Unwind_Resume/.test(c)) ? '  [cleanup]' : '';
    const to = b.to.filter((e) => e.kind !== 'fall').map((e) => `${e.kind}→${e.off.toString(16)}${e.off < b.off ? '↺' : ''}`).join(' ');
    return `${b.off.toString(16).padStart(4)} ${String(b.n).padStart(3)}i ${to.padEnd(14)} ${[...sent.map((s) => 'SEND ' + s.replace(/^cmd /, '')), ...calls.filter((c) => !/SendCommand/.test(c))].join(', ')}${term}`.trimEnd();
  });
  return [`${tidy(f.pretty)}: ${blocks.length} blocks, ${n} instructions, ${back} back edges (loops)`, 'off   size  branch         calls (library noise left out)', ...lines].join('\n');
}

/** Byte diagram of one client command: header, Pack<T> fields and the bytes no Pack<T> covers. */
export function wireText(r) {
  const c = commandCode(r); const spans = [];
  r.header.forEach((b, i) => spans.push([i, 1, b.val.toString(16).padStart(2, '0')]));
  const fl = r.fields.slice().sort((a, b) => a.off - b.off);
  const PACKSZ = { Timestamp: 5 }; // Pack<Timestamp> writes 5 bytes: every 7-byte command is header + timestamp
  fl.forEach((f, i) => { const end = fl[i + 1]?.off ?? r.size ?? f.off; const n = PACKSZ[f.type] ? Math.min(PACKSZ[f.type], end - f.off) : end - f.off; spans.push([f.off, Math.max(1, n), f.type]); });
  let at = 0; const out = [];
  for (const [o, l, lab] of spans.sort((a, b) => a[0] - b[0])) { if (o > at) out.push(`[${at}..${o - 1}] ? ${o - at} B`); out.push(`[${o}${l > 1 ? '..' + (o + l - 1) : ''}] ${lab}`); at = Math.max(at, o + l); }
  if (r.size && at < r.size) out.push(`[${at}..${r.size - 1}] ? ${r.size - at} B (not written by Pack<T>: read the sender)`);
  return `${r.name}  code ${c != null ? '0x' + c.toString(16) : '?'}  ${r.size ?? '?'} B\n  ` + out.join('  ');
}

/** A markdown document for one source file: classes, functions, call graph, flows, fields, wire layouts, open questions. */
export function mdDoc({ t, x, tm, db, u, matched = () => false, purpose = '', named = () => new Map() }) {
  const L = []; const cmds = commandIndex(t); const { out, inn } = fileDeps(t, x, tm, u);
  const esc = (s) => String(s).replace(/\|/g, '\\|');
  const mid = (s) => s.replace(/[^A-Za-z0-9_]/g, '_');
  L.push(`# ${u.file}`, '', `*${familyOf(u.file)} · ${u.game.length} functions · ${kb(u.end - u.start)} · 0x${u.start.toString(16)}–0x${u.end.toString(16)} · ${u.game.filter(matched).length} matched*${u.path ? `  \nBuild path: \`${u.path}\`` : ''}`, '');
  L.push('## Purpose', '', purpose || '_Not written yet. Agents: `kb set file ' + u.file + '` with {purpose}._', '');
  // classes defined here
  const clsNames = [...new Set(u.game.map((f) => (f.pretty || '').replace(/\(.*$/, '').split('::').slice(0, -1).join('::')).filter(Boolean))];
  const classes = clsNames.map((n) => db.classes.get(n)).filter(Boolean);
  if (classes.length) {
    L.push('## Classes', '');
    for (const c of classes) {
      const chain = []; let cur = c; const seen = new Set(); while (cur?.bases?.length && chain.length < 6) { const b = cur.bases[0].name; if (seen.has(b)) break; seen.add(b); chain.push(short(b)); cur = db.classes.get(b); }
      const ss = db.slots(c); const own = ss.filter((s) => s.owner === 'own' && !/~/.test(s.text));
      L.push(`### ${short(c.name)}`, '', `Bases: ${chain.join(' › ') || 'none'}. Vtable: ${ss.length} slots, overrides ${own.map((s) => `\`[${s.i}] ${lastName(s.text)}\``).join(', ') || 'none'}.`, '');
      const nm = named(c);
      const fs = db.fields(c).filter((f) => !f.vptr).sort((a, b) => (b.reads + b.writes) - (a.reads + a.writes)).slice(0, 24).sort((a, b) => a.off - b.off);
      if (fs.length) {
        L.push(`Fields (${fs.length} busiest of ${db.fields(c).length} offsets):`, '', '| Offset | Size | Reads | Writes | Name | Used by |', '|---|---|---|---|---|---|');
        for (const f of fs) L.push(`| +0x${f.off.toString(16)} | ${Math.max(1, ...f.sizes)} | ${f.reads} | ${f.writes} | ${nm.get(f.off) ? '`' + nm.get(f.off) + '`' : ''} | ${[...f.by].slice(0, 4).map((m) => lastName(t.pretty(m) || m)).join(', ')}${f.by.size > 4 ? ` +${f.by.size - 4}` : ''} |`);
        L.push('');
      }
    }
  }
  // functions
  L.push('## Functions', '', 'In address order, which is roughly source order.', '', '| Address | Size | Function | Status |', '|---|---|---|---|');
  for (const f of u.game) L.push(`| 0x${f.addr.toString(16)} | ${f.size} | \`${esc(tidy(f.pretty || f.name))}\` | ${matched(f) ? 'matched' : ''} |`);
  L.push('');
  // call graph inside the file
  const own = new Set(u.game); const edges = [];
  for (const f of u.game) for (const c of t.callees(f)) { const g = t.fnByName.get(c.name); if (g && own.has(g) && g !== f && lastName(g.pretty) !== lastName(f.pretty) && !edges.some(([a, b]) => a === f && b === g)) edges.push([f, g]); const s = cmds.get(c.name); if (s) edges.push([f, s]); }
  if (edges.length) {
    L.push('## Call graph', '', 'Calls between this file\'s functions; commands sent to the server are shown as their own nodes.', '', '```mermaid', 'flowchart TD');
    for (const [a, b] of edges) { const bn = typeof b === 'string' ? b : lastName(b.pretty); L.push(`  ${mid(lastName(a.pretty))}["${lastName(a.pretty)}"] --> ${mid(bn)}${typeof b === 'string' ? `[/"${b}"/]` : `["${bn}"]`}`); }
    L.push('```', '');
  }
  // flows for each command sent from here
  const sentHere = u.game.filter((f) => t.callees(f).some((c) => cmds.has(c.name)));
  if (sentHere.length) {
    L.push('## Flows', '');
    for (const f of sentHere) {
      const chain = [f]; let cur = f; for (let i = 0; i < 6; i++) { const by = [...new Set(x.callers[cur.name] || [])]; if (by.length !== 1) break; cur = t.functions[by[0]]; if (chain.includes(cur)) break; chain.unshift(cur); }
      const nby = new Set(x.callers[f.name] || []).size;
      L.push(`### ${lastName(f.pretty)}`, '', nby > 1 ? `Called from ${nby} functions. Calls into other files, in code order:` : `Reached by ${chain.map((g) => '`' + lastName(g.pretty) + '`').join(' › ')}${(x.callers[chain[0].name] || []).length ? '' : ' (the first is only called through a vtable or a pointer)'}. Calls into other files, in code order:`, '', '```mermaid', 'sequenceDiagram', `  participant S as ${lastName(f.pretty)}`);
      const parts = new Map(); const steps = [];
      for (const i of t.disasm(f)) {
        if (!/^call\b/.test(i.text) || !i.ref) continue; const g = t.fnByName.get(i.ref.norm); if (!g) continue;
        const sent = cmds.get(g.name); const v = tm.byFn.get(t.functions.indexOf(g));
        if (!sent && (!v || v === u || v.kind !== 'game' || /^_/.test(g.name.replace(/^__Z/, 'Z')) && !g.pretty || /^(std::|operator |Json::|turbulenz::boundless::LocalizedString::|_)|GetScope|FindScope|SetValue|GetValue|HasOwnValue|RemoveValue|GetTabPanelScope/.test(g.pretty || g.name))) continue;
        const who = sent ? 'Server' : tidy(g.pretty).split('::').slice(0, -1).join('::') || stem(v.file);
        if (!parts.has(who)) parts.set(who, 'P' + parts.size);
        const what = sent ? sent : lastName(g.pretty); const prev = steps[steps.length - 1];
        if (prev && prev.who === who && prev.what === what) prev.n++; else steps.push({ who, what, off: i.off, n: 1 });
      }
      for (const [n, id] of parts) L.push(`  participant ${id} as ${n}`);
      L.push(...steps.map((x) => `  S->>${parts.get(x.who)}: +${x.off.toString(16)} ${x.what}${x.n > 1 ? ' ×' + x.n : ''}`), '```', '');
    }
  }
  // wire layouts
  const sl = senders(t).filter((r) => u.game.some((f) => t.callees(f).some((c) => c.name === r.fn.name)));
  if (sl.length) {
    L.push('## Commands sent', '', '| Command | Code | Bytes | Layout |', '|---|---|---|---|');
    for (const r of sl) { const w = wireText(r).split('\n')[1].trim(); L.push(`| ${r.name} | 0x${(commandCode(r) ?? 0).toString(16)} | ${r.size ?? '?'} | ${esc(w)} |`); }
    L.push('');
  }
  // dependencies
  const dl = (m) => [...m].sort((a, b) => b[1] - a[1]);
  L.push('## Dependencies', '', '| Calls into | Calls |', '|---|---|', ...dl(out).slice(0, 15).map(([f, n]) => `| ${f} | ${n} |`), '', `Called from: ${dl(inn).map(([f, n]) => `${f} (${n})`).join(', ') || 'no direct calls (vtables or function pointers)'}.`, '');
  // open questions
  const q = [];
  for (const c of classes) { const nm = named(c); for (const f of db.fields(c)) if (!f.vptr && !nm.get(f.off) && f.reads + f.writes >= 14) q.push(`What is \`${short(c.name)}\` +0x${f.off.toString(16)}? ${f.reads} reads, ${f.writes} writes in ${f.by.size} methods.`); }
  for (const r of sl) { const w = wireText(r); if (/\?/.test(w.split('\n')[1])) q.push(`${r.name}: some bytes are not written by Pack<T> (${w.split('\n')[1].trim().match(/\[[^\]]+\] \? \d+ B/)?.[0]}).`); }
  if (q.length) L.push('## Open questions', '', ...q.slice(0, 12).map((s) => '- ' + s), '');
  L.push('---', '', '_Generated from boundless.dylib by mac-decomp. Facts come from the binary; the purpose and names come from the knowledge store._');
  return L.join('\n');
}
