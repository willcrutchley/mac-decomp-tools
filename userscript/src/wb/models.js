// What the screens draw, computed from the facts and the store: the code view (source lines in bands matched to
// the instructions they produced, beside the aligned diff), the control-flow graph laid out, a type's bytes coloured
// by field, units coloured by how much is understood, and the agents' activity as tracks.
import { cfgOf } from '../doctools.js';
import { lineTable, linesFor } from '../../../engine/src/dwarfline.js';
import { fieldTypesOf } from '../../../engine/src/typeflow.js';
import { familyOf } from '../doctools.js';
import { slicer } from '../../../engine/src/yieldnow.js';

export const BANDS = ['#6AA2EE', '#C19BF0', '#F2A541', '#55C58A', '#E58AB8', '#79C6E6', '#E5C46B', '#EE8A6A'];
export const PAL = ['#6AA2EE', '#C19BF0', '#55C58A', '#F2A541', '#E58AB8', '#79C6E6', '#E5C46B', '#EE8A6A'];
const NS = /\bturbulenz::boundless::/g;

// ---------------------------------------------------------------- code: source bands + aligned diff
const codeCache = new Map();
/**
 * engine, target t, f, source, opts {lang, opt, headers}. → {lines:[{n, text, band|null}], rows:[{op, toff, t, ooff, o, band}],
 *  ratio, exact, aligned, total, diagnosis, ms}
 */
export async function codeModel(engine, t, f, source, { headers = {}, lang = 'objective-c++', opt = '-O3', include = [] } = {}) {
  const key = f.name + '|' + source.length + '|' + hash(source);
  if (codeCache.has(key)) return codeCache.get(key);
  // include: the libraries' -I paths (libHeadersFor), without which <json/json.h> and the like are not found
  const extra = [...include, ...(opt && opt !== '-O3' ? [opt] : [])];
  const chk = await engine.check(source, [f.name], { lang, headers, extra, report: { context: 1e6, maxLines: 1e6 } });
  if (!chk.ok) { const m = { error: chk.errors }; codeCache.set(key, m); return m; }
  const r = chk.results[0]; if (!r || r.missing) { const m = { error: 'the source does not define ' + (f.pretty || f.name) }; codeCache.set(key, m); return m; }
  // our instructions → source lines, from a -g compile of the same source
  const lineOf = new Map();
  try {
    const c = await engine.compile(source, { lang, headers, extra: [...extra, '-debug-info-kind=line-tables-only', '-dwarf-version=4'] });
    const mf = c.ok && (c.obj.functionByName(f.name) || (f.aliases || []).map((a) => c.obj.functionByName(a)).find(Boolean));
    if (mf) { const rows = lineTable(c.obj.m); for (const i of c.obj.disasm(mf, t)) { const x = linesFor(rows, mf.addr + i.off); if (x?.line) lineOf.set(i.off, x.line); } }
  } catch {}
  const srcLines = source.split('\n');
  const used = [...new Set([...lineOf.values()])].sort((a, b) => a - b);
  const bandOf = new Map(used.map((l, i) => [l, i % BANDS.length]));
  let lastBand = null;
  const rows = r.rows.map(([op, toff, tt0, ooff, ot0]) => { const tt = niceAsm(t, tt0), ot = niceAsm(t, ot0); let band = ooff != null && lineOf.has(ooff) ? bandOf.get(lineOf.get(ooff)) : null; if (band == null) band = lastBand; else lastBand = band; return { op, toff, t: tt, ooff, o: ot, band }; });
  // the function's own lines: from its first to its last line that produced code
  const lo = used.length ? Math.max(1, used[0] - 1) : 1, hi = used.length ? Math.min(srcLines.length, used[used.length - 1] + 1) : srcLines.length;
  const lines = []; for (let n = lo; n <= hi; n++) lines.push({ n, text: srcLines[n - 1], band: bandOf.has(n) ? bandOf.get(n) : null });
  const m = { lines, rows, ratio: r.ratio, exact: r.exact, aligned: r.equal, total: r.targetCount, mine: r.mineCount, diagnosis: r.diagnosis || [], ms: chk.ms };
  codeCache.set(key, m); if (codeCache.size > 40) codeCache.delete(codeCache.keys().next().value);
  return m;
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

// ---------------------------------------------------------------- the control-flow graph, laid out
/**
 * Blocks in address order down a main column; small exit blocks (ending in ret, reached by a forward branch) beside
 * it, as Binary Ninja draws early returns. Over `max` blocks, the rest are grouped. → {blocks, edges, w, h, more}
 */
export function cfgModel(t, f, { max = 25, colW = 240, sideW = 104, lineH = 15, gap = 16 } = {}) {
  const { blocks: bs, n } = cfgOf(t, f); const ins = t.disasm(f); const byOff = new Map(ins.map((i, k) => [i.off, k]));
  const list = bs.slice(0, max).map((b) => { const k0 = byOff.get(b.off); return { ...b, ins: ins.slice(k0, k0 + b.n).map((i) => ({ ...i, text: niceAsm(t, i.text) })) }; });
  const preds = new Map(); for (const b of list) for (const e of b.to) preds.set(e.off, (preds.get(e.off) || 0) + 1);
  const side = (b) => /^ret/.test(b.last?.mnemonic || '') && b.n <= 3 && b.off !== 0;
  let y = 8, ys = 8; const pos = new Map(); const hOf = (b) => 20 + b.ins.length * lineH + 8;
  // the main column first, in address order; then each exit block beside the first block that branches to it
  for (const b of list) if (!side(b)) { pos.set(b.off, { x: 8, y, w: colW, h: hOf(b) }); y += hOf(b) + gap + 10; }
  const predY = (b) => { const ps = list.filter((p) => !side(p) && p.to.some((e) => e.off === b.off)).map((p) => pos.get(p.off).y); return ps.length ? Math.min(...ps) : 0; };
  for (const b of list.filter(side).sort((a, c) => predY(a) - predY(c) || a.off - c.off)) { const want = Math.max(ys, predY(b)); pos.set(b.off, { x: 8 + colW + 22, y: want, w: sideW, h: hOf(b) }); ys = want + hOf(b) + 10; }
  const blocks = list.map((b) => ({ off: b.off, ins: b.ins, calls: b.calls, ...pos.get(b.off) }));
  const edges = [];
  for (const b of list) {
    const p = pos.get(b.off);
    for (const e of b.to) {
      const q = pos.get(e.off); if (!q) continue;
      const kind = e.kind === 'jmp' ? 'always' : e.kind === 'fall' ? 'false' : 'true';
      edges.push({ from: b.off, to: e.off, kind, back: e.off <= b.off, a: p, b: q });
    }
  }
  const W = Math.max(...blocks.map((b) => b.x + b.w)) + 8, H = Math.max(...blocks.map((b) => b.y + b.h)) + 8;
  return { blocks, edges, w: W, h: H, n, total: bs.length, more: Math.max(0, bs.length - max) };
}
/** SVG path for an edge: down the main column, or out to the side and in. */
export function edgePath(e) {
  const { a, b } = e;
  if (e.back) { const x = a.x - 6; return `M${a.x + 10} ${a.y + a.h} V${a.y + a.h + 6} H${x} V${b.y - 6} H${b.x + 10} V${b.y - 1}`; }
  if (b.x > a.x + a.w - 1) { const yy = a.y + a.h - 10; return `M${a.x + a.w} ${yy} H${a.x + a.w + 10} V${b.y + 14} H${b.x - 1}`; }
  if (b.x === a.x) {
    if (e.kind === 'false' || b.y - (a.y + a.h) < 40) return `M${a.x + a.w / 2} ${a.y + a.h} V${b.y - 1}`;
    return `M${a.x + a.w - 20} ${a.y + a.h} V${a.y + a.h + 8} H${a.x + a.w + 8} V${b.y - 8} H${b.x + b.w - 20} V${b.y - 1}`;
  }
  return `M${a.x + a.w} ${a.y + 14} H${b.x - 1}`;
}

// ---------------------------------------------------------------- a type's bytes, coloured by field
/** db: class model; votes: field votes; claims; cls (full name), ref ('type:X'). → {size, fields:[{off,size,type,name,color,votes,reads,writes,others}], colors} */
export function bytesModel(db, votes, claims, cls, ref) {
  const c = db.resolve(cls); const obs = db.fields(c); const ft = votes ? fieldTypesOf(votes, c.name) : [];
  const colorOf = new Map(); const col = (ty) => { if (!colorOf.has(ty)) colorOf.set(ty, PAL[colorOf.size % PAL.length]); return colorOf.get(ty); };
  const offs = [...new Set([...obs.map((a) => a.off), ...ft.map((x) => x.off)])].sort((a, b) => a - b);
  const fields = offs.map((off) => {
    const a = obs.find((x) => x.off === off); const v = ft.find((x) => x.off === off); const sref = `${ref}+0x${off.toString(16)}`;
    const nm = claims.value(sref, 'name'); const tyc = claims.value(sref, 'type');
    let size = a ? Math.max(1, ...a.sizes) : 8; const type = tyc?.value || v?.type?.replace(/ \(embedded\)$/, '') || null;
    if (v && / \(embedded\)$/.test(v.type)) { const nx = offs.find((o) => o > off); size = nx ? Math.min(nx - off, 0x200) : size; }
    return { off, size, type, name: nm?.value || null, conf: nm ? claims.confOf(nm) : null, color: type ? col(type) : null, votes: v?.n || 0, others: v?.others || [], reads: a?.reads || 0, writes: a?.writes || 0, users: a ? [...a.by] : [], vptr: !!a?.vptr };
  });
  const size = obs.length ? Math.max(...obs.map((a) => a.off + Math.max(1, ...a.sizes))) : 0;
  return { size, fields, colors: colorOf, slots: db.slots(c), bases: c.bases.map((b) => b.name), cls: c };
}

// ---------------------------------------------------------------- units coloured by understanding
/** units: [{file, game}], measure: 'typed' | 'matched'. → [{file, family, fns, bytes, matched, typed, obs, share}] */
export async function unitsModel(units, { db, votes, isMatched, family = null }) {
  const out = []; const step = slicer();
  for (const u of units) {
    { const p = step(); if (p) await p; }
    const fam = familyOf(u.file); if (family && fam !== family) continue;
    const bytes = u.game.reduce((n, f) => n + f.size, 0); const matched = u.game.filter(isMatched).length;
    let typed = 0, obs = 0;
    if (db && votes) {
      const classes = new Set(u.game.map((f) => String(f.pretty || '').replace(/\(.*$/, '').split('::').slice(0, -1).join('::')).filter(Boolean));
      for (const cn of classes) { const c = db.classes.get(cn); if (!c || /^std::/.test(cn)) continue; const o = new Set(db.fields(c).map((a) => a.off)); obs += o.size; typed += fieldTypesOf(votes, cn).filter((x) => o.has(x.off)).length; }
    }
    out.push({ file: u.file, family: fam, fns: u.game.length, bytes, matched, typed, obs, unit: u });
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

// ---------------------------------------------------------------- tracks of activity
/** rounds (claims.rounds), slices (harness work), now. → [{lane, slices:[{a, b, label, kind, data}]}] over the last `span` ms */
export function tracksModel(rounds, slices, { now = Date.now(), span = 90e3, waiting = {} } = {}) {
  const t0 = now - span; const lanes = new Map(); const lane = (n) => { if (!lanes.has(n)) lanes.set(n, []); return lanes.get(n); };
  const byAgent = new Map(); for (const r of rounds) { if (!byAgent.has(r.agent)) byAgent.set(r.agent, []); byAgent.get(r.agent).push(r); }
  for (const [agent, rs] of byAgent) {
    rs.sort((a, b) => a.at - b.at);
    rs.forEach((r, i) => {
      const start = r.at - (r.ms || 0);
      if (r.at > t0) lane(`${agent} · tools`).push({ a: Math.max(t0, start), b: r.at, label: r.cmds.map((c) => c.tool).join(' '), kind: 'tools', data: r });
      const next = rs[i + 1]; const thinkEnd = next ? next.at - (next.ms || 0) : now;
      if (thinkEnd > t0 && thinkEnd > r.at) lane(`${agent} · model`).push({ a: Math.max(t0, r.at), b: thinkEnd, label: waiting[agent] ? 'waiting on you' : `r${r.n + 1} thinking`, kind: waiting[agent] && !next ? 'waiting' : 'model', data: { round: r.n + 1, agent } });
    });
  }
  for (const s of slices) if (s.b > t0 || !s.b) lane('harness').push({ ...s, a: Math.max(t0, s.a), b: s.b || now });
  return { t0, now, span, lanes: [...lanes].map(([name, sl]) => ({ name, slices: sl })) };
}
export { NS };
/** Instruction text with mangled symbols demangled and shortened to Class::method. */
export function niceAsm(t, text) { return String(text || '').replace(/\b_?(__Z\w+)/g, (m) => { let p = t.pretty(m) || t.pretty(m.replace(/^_/, '')); if (!p || p === m || /^_/.test(p)) p = nested(m); return p === m ? m : p.replace(/\(.*$/, '').replace(NS, '').split('::').slice(-2).join('::'); }); }
/** The qualified name of a mangled nested name (_ZN…E), for names not demangled yet. */
function nested(m) { if (!/^_*ZN/.test(m)) return m; const out = []; let s = m.slice(m.indexOf('N') + 1).replace(/^K/, ''); while (/^\d/.test(s)) { const n = parseInt(s, 10); const d = String(n).length; out.push(s.slice(d, d + n)); s = s.slice(d + n); } return out.length ? out.join('::') : m; }
