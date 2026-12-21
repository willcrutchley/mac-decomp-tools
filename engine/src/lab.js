// The lab: tools for the last few percent of a match, where the instructions are right but the registers, the
// stack frame or the order of the blocks are not.
//   structure  a second score with registers, stack offsets and branch targets masked: what is left is the
//              shape of the code (which instructions, in which order), so a register-allocation difference
//              stops hiding a real one and the other way round
//   frame      the frame size, saved registers and every stack slot with its uses, side by side
//   layout     the basic blocks of the original in order, each matched to ours by what it does (calls,
//              strings, constants), so a block placed elsewhere shows as a move, not as a sea of differences
//   IR         the LLVM IR of one function, before or after the optimizer, and the way back: IR edited by
//              hand compiles alone and is diffed, to find the IR the original came from before its source
//   climb      a hill-climbing search over the choice points of a source, scored by structure then by score,
//              for spaces too large for a sweep

import { score } from './diff.js';

const REG = /\b(r(?:[abcd]x|[sd]i|[sb]p|[89]|1[0-5])[dwb]?|e(?:[abcd]x|[sd]i|[sb]p)|[abcd][lh]|[abcd]x|[sd]il?|[sb]pl?|xmm\d+)\b/g;

/** One instruction as its shape: registers → R, frame offsets → [S], branch targets → L. */
export function shapeOf(i) {
  return String(i.text || i.norm || '').replace(/\[rbp-0x[0-9a-f]+/g, '[S').replace(/\[rsp\+0x[0-9a-f]+/g, '[S').replace(REG, 'R').replace(/L\+0x[0-9a-f]+/g, 'L').replace(/\bshort /, '').replace(/ *;.*$/, '');
}

/** The structural score of ours against the target: {ratio, changed (lines only on one side), text (the first lines)}. */
export function structure(target, mine, { lines = 0 } = {}) {
  const A = target.map(shapeOf), B = mine.map(shapeOf);
  const { ratio, ops } = score(A, B);
  const changed = ops.filter((o) => o.op !== '=').length;
  const text = [];
  if (lines) for (const o of ops) { if (text.length >= lines) break; if (o.op === '-') text.push(`- ${target[o.a].off.toString(16).padStart(4)}  ${target[o.a].text}`); else if (o.op === '+') text.push(`+ ${mine[o.b].off.toString(16).padStart(4)}  ${mine[o.b].text}`); }
  return { ratio, changed, text: text.join('\n') };
}

/** The frame of a function: size (sub rsp), saved registers, and the stack slots with their use counts. */
export function frameOf(ins) {
  let size = 0; const saved = []; const slots = new Map();
  for (const [k, i] of ins.entries()) {
    const t = i.text || '';
    if (k < 12 && /^push (r\w+)$/.test(t) && t !== 'push rbp') saved.push(t.slice(5));
    const m = /^sub rsp, (0x[0-9a-f]+|\d+)$/.exec(t); if (m && !size) size = Number(m[1]);
    for (const s of t.matchAll(/\[rbp-(0x[0-9a-f]+)\]/g)) { const off = -Number(s[1]); const e = slots.get(off) || { off, uses: 0, first: i.off }; e.uses++; slots.set(off, e); }
  }
  return { size, saved, slots: [...slots.values()].sort((a, b) => a.off - b.off) };
}

const hx = (n) => (n < 0 ? '-0x' + (-n).toString(16) : '0x' + n.toString(16));

/** A side-by-side report of two frames. */
export function frameReport(target, mine) {
  const a = frameOf(target), b = frameOf(mine);
  const L = [`frame: original sub rsp ${hx(a.size)}, ours ${hx(b.size)}${a.size === b.size ? ' (same)' : ` (${b.size > a.size ? '+' : ''}${b.size - a.size})`}`];
  L.push(`saved registers: original ${a.saved.join(' ') || '-'}; ours ${b.saved.join(' ') || '-'}${a.saved.join() === b.saved.join() ? ' (same)' : ''}`);
  L.push(`stack slots (rbp-relative offset: uses):`);
  const all = [...new Set([...a.slots.map((s) => s.off), ...b.slots.map((s) => s.off)])].sort((x, y) => x - y);
  const ga = new Map(a.slots.map((s) => [s.off, s])), gb = new Map(b.slots.map((s) => [s.off, s]));
  for (const off of all) { const x = ga.get(off), y = gb.get(off); L.push(`  ${hx(off).padStart(7)}  original ${x ? String(x.uses).padStart(3) : '  -'}   ours ${y ? String(y.uses).padStart(3) : '  -'}${x && y && x.uses === y.uses ? '' : '   ←'}`); }
  // the best constant shift between the two slot maps: frames that differ by one object above the rest line up after it
  let best = { d: 0, n: -1 };
  for (let d = -0x80; d <= 0x80; d += 8) { let n = 0; for (const x of a.slots) { const y = gb.get(x.off + d); if (y && y.uses === x.uses) n++; } if (n > best.n) best = { d, n }; }
  if (best.d) L.push(`aligned with ours shifted by ${hx(best.d)}: ${best.n} of ${a.slots.length} original slots have the same uses (unshifted: ${a.slots.filter((x) => gb.get(x.off)?.uses === x.uses).length})`);
  // a slot set that is the same up to one shift: the frames differ by one object only
  const ua = a.slots.map((s) => s.uses).join(), ub = b.slots.map((s) => s.uses).join();
  if (ua !== ub && a.slots.length !== b.slots.length) L.push(`note: ${Math.abs(a.slots.length - b.slots.length)} slot${Math.abs(a.slots.length - b.slots.length) === 1 ? '' : 's'} ${a.slots.length > b.slots.length ? 'more in the original' : 'more in ours'}: an object kept apart (or merged) by stack colouring — a temporary whose lifetime differs.`);
  return { text: L.join('\n'), a, b, same: a.size === b.size && ua === ub };
}

/** Basic blocks: split at branch targets and after branches/returns. Each block: {start, end, ins, succ, sig}. */
export function blocksOf(ins) {
  const starts = new Set([0]); const byOff = new Map(ins.map((i, k) => [i.off, k]));
  const tgt = (i) => { const m = /L\+0x([0-9a-f]+)/.exec(i.text || ''); return m ? parseInt(m[1], 16) : null; };
  ins.forEach((i, k) => { if (/^(j\w+|ret)\b/.test(i.text || '')) { if (k + 1 < ins.length) starts.add(k + 1); const t = tgt(i); if (t != null && byOff.has(t)) starts.add(byOff.get(t)); } });
  const ks = [...starts].sort((a, b) => a - b); const out = [];
  ks.forEach((s, n) => {
    const e = n + 1 < ks.length ? ks[n + 1] : ins.length; const body = ins.slice(s, e);
    const last = body[body.length - 1]; const succ = [];
    if (last && /^j/.test(last.text)) { const t = tgt(last); if (t != null && byOff.has(t)) succ.push(t); }
    if (last && !/^(jmp|ret)\b/.test(last.text) && e < ins.length) succ.push(ins[e].off);
    // what the block does, independent of registers and placement: calls, strings, data and immediates
    const sig = body.map((i) => { const t = i.text || ''; const c = /^call (\S+)/.exec(t); if (c && !/^L\+/.test(c[1])) return 'call ' + c[1]; const s = /"[^"]*"/.exec(t); if (s) return s[0]; const d = /\[rip\+([^\]]+)\]/.exec(t); if (d) return d[1]; const im = /, (0x[0-9a-f]{2,})$/.exec(t); if (im && !/rbp|rsp/.test(t)) return im[1]; return null; }).filter(Boolean);
    out.push({ start: ins[s].off, end: last.off, n: body.length, ins: body, succ, sig: sig.join(' | '), shape: body.map(shapeOf).join(';') });
  });
  return out;
}

/**
 * The block order of the original against ours. Each original block gets a number in its order; ours are
 * matched to them by shape (exact), then by signature, then left unmatched. Ours are then listed by those
 * numbers: a run out of order is a block placed elsewhere.
 */
export function layoutReport(target, mine, { max = 80 } = {}) {
  const A = blocksOf(target), B = blocksOf(mine); const used = new Set(); const mapB = new Array(B.length).fill(null);
  for (const key of ['shape', 'sig']) B.forEach((b, j) => { if (mapB[j] != null || (key === 'sig' && !b.sig)) return; const k = A.findIndex((a, i) => !used.has(i) && a[key] === b[key]); if (k >= 0) { used.add(k); mapB[j] = k; } });
  const seq = mapB.map((k) => (k == null ? '?' : String(k + 1)));
  // longest increasing run of matched blocks: those are "in place"; the rest moved
  const idx = mapB.map((k, j) => [k, j]).filter(([k]) => k != null); const lis = []; const prev = new Array(idx.length).fill(-1); const tails = [];
  idx.forEach(([k], n) => { let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (idx[tails[m]][0] < k) lo = m + 1; else hi = m; } if (lo) prev[n] = tails[lo - 1]; tails[lo] = n; });
  for (let n = tails.length ? tails[tails.length - 1] : -1; n >= 0; n = prev[n]) lis.push(idx[n][1]); const inPlace = new Set(lis);
  const L = [`blocks: original ${A.length}, ours ${B.length}; ${idx.length} of ours matched to an original block, ${idx.length - inPlace.size} placed differently, ${B.length - idx.length} with no counterpart`];
  L.push('ours in order, by original block number (* moved, ? no counterpart):');
  L.push('  ' + seq.map((s, j) => (s === '?' ? '?' : inPlace.has(j) ? s : s + '*')).join(' '));
  const missing = A.map((a, i) => i).filter((i) => !used.has(i));
  if (missing.length) L.push(`original blocks with no counterpart in ours: ${missing.slice(0, 30).map((i) => `${i + 1}@${A[i].start.toString(16)}`).join(' ')}`);
  L.push('', 'original blocks:');
  for (const [i, a] of A.entries()) { if (i >= max) { L.push(`  … ${A.length - max} more`); break; } const j = mapB.indexOf(i); L.push(`  ${String(i + 1).padStart(3)} ${a.start.toString(16).padStart(5)} ${String(a.n).padStart(3)} ins → ${a.succ.map((s) => A.findIndex((x) => x.start === s) + 1).join(',') || 'exit'}${j < 0 ? '   (none of ours)' : !inPlace.has(j) ? `   (ours at ${B[j].start.toString(16)}, moved)` : ''}${a.sig ? '   ' + a.sig.slice(0, 90) : ''}`); }
  return { text: L.join('\n'), A, B, mapB, moved: idx.length - inPlace.size, unmatched: B.length - idx.length };
}

/** One function's definition out of a module's IR (by mangled name), or null. */
export function irFunction(ll, mangled) {
  const esc = mangled.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`\\ndefine [^\\n]*@"?${esc}"?\\(`).exec('\n' + ll); if (!m) return null;
  const i = m.index; const j = ll.indexOf('\n}\n', i); return ll.slice(i, j < 0 ? ll.length : j + 2);
}

/** The functions an IR module defines. */
export const irDefined = (ll) => [...ll.matchAll(/\ndefine [^\n]*@"?([^"(\s]+)"?\(/g)].map((m) => m[1]);

/** Give every numbered value and block a name (%5 → %v5) so blocks can be moved by hand without renumbering. */
export function irNameAll(f) {
  // unnamed parameters are numbered first (%0, %1 …): give them their names in the signature
  const open = f.indexOf('{\n'); let head = f.slice(0, open), body = f.slice(open);
  const lp = head.indexOf('('); let depth = 0, rp = -1;
  for (let i = lp; i < head.length; i++) { if (head[i] === '(') depth++; else if (head[i] === ')' && --depth === 0) { rp = i; break; } }
  let unnamed = 0;
  if (lp >= 0 && rp > lp + 1) {
    const ps = []; let d = 0, cur = '';
    for (const c of head.slice(lp + 1, rp)) { if ('([{<'.includes(c)) d++; if (')]}>'.includes(c)) d--; if (c === ',' && !d) { ps.push(cur); cur = ''; } else cur += c; }
    ps.push(cur);
    const named = ps.map((p) => (p.trim() === '...' || /%[\w.$"-]/.test(p) ? p : `${p} %${unnamed++}`));
    head = head.slice(0, lp + 1) + named.join(',') + head.slice(rp);
  }
  let s = (head + body).replace(/%(\d+)\b/g, '%v$1').replace(/\n; <label>:(\d+):/g, '\nv$1:').replace(/\n(\d+):/g, '\nv$1:');
  // an unlabelled entry block takes the next number after the unnamed parameters
  const o = s.indexOf('{\n');
  if (o >= 0 && !/^\s*[\w.\-]+:/.test(s.slice(o + 2).split('\n')[0])) s = s.slice(0, o + 2) + `v${unnamed}:\n` + s.slice(o + 2);
  return s;
}

/** Only the dumps of one pass from a -print-after-all stream (by name, e.g. "Merge disjoint stack slots"). */
export function passDump(stderr, pass) {
  const parts = String(stderr || '').split(/\n(?=# \*\*\* IR Dump |\*\*\* IR Dump )/);
  const want = parts.filter((p) => p.includes('IR Dump After ' + pass) || (p.includes('IR Dump After') && p.toLowerCase().includes(pass.toLowerCase())));
  return want.length ? want.join('\n') : null;
}

/** The pass names in a -print-after-all stream, in order. */
export const passNames = (stderr) => [...new Set([...String(stderr || '').matchAll(/IR Dump After ([^*\n]+?) \*\*\*/g)].map((m) => m[1].trim()))];

/**
 * Hill climbing over choice points. axes: [[option texts]…]; build(choice) → source; score(source) →
 * number (higher is better, 1 = match, < 0 = does not compile). Tries every single change of the current
 * best; when none helps, a random two-axis kick. Stops at a match, at `budget` compiles or when told to.
 */
export async function climb(axes, build, scoreFn, { budget = 60, onStep, shouldStop, seed = 1 } = {}) {
  let rs = seed; const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cache = new Map(); let tried = 0; const log = [];
  const sc = async (ch) => { const k = ch.join(','); if (cache.has(k)) return cache.get(k); if (tried >= budget) return -Infinity; tried++; onStep?.(tried, budget); const v = await scoreFn(build(ch)); cache.set(k, v); return v; };
  let best = axes.map(() => 0); let bs = await sc(best); log.push({ ch: best.join(','), s: bs });
  let stale = 0;
  while (bs < 1 && tried < budget && !shouldStop?.()) {
    let improved = false;
    for (let i = 0; i < axes.length && bs < 1 && tried < budget; i++) for (let o = 0; o < axes[i].length && tried < budget; o++) {
      if (o === best[i]) continue; const ch = best.slice(); ch[i] = o; const s = await sc(ch);
      if (s > bs + 1e-9) { bs = s; best = ch; improved = true; log.push({ ch: ch.join(','), s }); }
    }
    if (cache.size >= axes.reduce((n, a) => n * a.length, 1)) break; // every combination tried
    if (!improved) {
      if (++stale > 6) break;
      const ch = best.slice(); for (let k = 0; k < 2; k++) { const i = Math.floor(rnd() * axes.length); ch[i] = Math.floor(rnd() * axes[i].length); }
      const s = await sc(ch); if (s >= bs && ch.join(',') !== best.join(',')) { if (s > bs) stale = 0; bs = s; best = ch; log.push({ ch: ch.join(','), s, kick: true }); }
    } else stale = 0;
  }
  return { best, score: bs, tried, log, source: build(best) };
}
