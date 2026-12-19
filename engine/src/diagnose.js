// Why does a compiled function differ from the target? Compares the two instruction lists at several
// levels of abstraction and names the kind of difference, with the usual source-level fix, so the
// agent gets a diagnosis instead of only a diff.
import { token } from './fingerprint.js';

const count = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return m; };
const sameBag = (a, b) => { if (a.length !== b.length) return false; const m = count(a); for (const x of b) { const n = m.get(x); if (!n) return false; m.set(x, n - 1); } return true; };
const calls = (ins) => ins.filter((i) => /^(call|jmp) /.test(i.text) && i.ref).map((i) => (i.text.startsWith('call') ? 'call ' : 'jmp ') + i.ref.norm);
const disps = (ins) => ins.flatMap((i) => [...(i.norm || i.text).matchAll(/\[(\w+)\+0x([0-9a-f]+)\]/g)].map((m) => parseInt(m[2], 16)));

/** target, mine: instruction lists. Returns [{kind, say}] from most to least telling. */
export function diagnose(target, mine, fullName = (n) => n) {
  const name = (n) => (fullName(n) || n).replace(/\(.*$/, '').replace(/turbulenz::boundless::/g, '').replace(/std::__1::/g, 'std::');
  const out = [];
  const tx = target.map((i) => token(i, 'exact', name)), mx = mine.map((i) => token(i, 'exact', name));
  if (tx.join('\n') === mx.join('\n')) return [{ kind: 'regs', say: 'Same instructions apart from register choice: reorder local variables or the operands of a commutative operation.' }];
  if (sameBag(tx, mx)) out.push({ kind: 'order', say: 'Same instructions in a different order: the statements or the evaluation order of arguments differ. Try reordering statements, or reading a value into a local before the call.' });
  // a global only declared in the source is reached through the GOT: its address is loaded, then the value
  const gotVars = [...new Set(mine.filter((i) => i.ref?.got && /^mov /.test(i.norm || '') === false && /^lea /.test(i.norm || '')).map((i) => i.ref.got))]
    .filter((g) => target.some((i) => i.ref && (i.ref.norm === mine.find((m) => m.ref?.got === g).ref.norm) && /^(mov|movzx|movsx|movsxd|cmp|add|sub|movss|movsd|movups|movaps|test|inc|dec|and|or|xor)\b/.test(i.norm || i.text)));
  if (gotVars.length) out.push({ kind: 'declared-only', say: `${gotVars.map((g) => { const n = name(g); const m = /^__?ZN((?:\d+\w+?)+)E$/.exec(n); if (!m) return n; const parts = []; let r = m[1]; while (r) { const k = /^(\d+)/.exec(r); if (!k) break; const len = +k[1]; parts.push(r.slice(k[1].length, k[1].length + len)); r = r.slice(k[1].length + len); } return parts.join('::').replace(/^turbulenz::boundless::/, ''); }).join(', ')} is only declared in your source, so the compiler loads its address from the GOT and then reads through it (one extra instruction); the target reads it directly because the original file defines it. Define it in your source too (for a static member: \`Type Class::member;\` at namespace scope; give a std container no initialiser). This is not a compiler difference.` });
  const tc = calls(target), mc = calls(mine);
  const tcall = new Set(tc.filter((c) => c.startsWith('call')).map((c) => c.slice(5))), mjmp = new Set(mc.filter((c) => c.startsWith('jmp')).map((c) => c.slice(4)));
  const tjmp = new Set(tc.filter((c) => c.startsWith('jmp')).map((c) => c.slice(4))), mcall = new Set(mc.filter((c) => c.startsWith('call')).map((c) => c.slice(5)));
  const lostTail = [...mjmp].filter((c) => tcall.has(c) && !tjmp.has(c)), gainTail = [...tjmp].filter((c) => mcall.has(c) && !mjmp.has(c));
  if (lostTail.length) out.push({ kind: 'tailcall', say: `The target calls ${lostTail.map(name).join(', ')} and then uses the result; yours tail-calls it. The target does something after the call: tests or converts the result, or runs a destructor.` });
  if (gainTail.length) out.push({ kind: 'tailcall', say: `The target tail-calls ${gainTail.map(name).join(', ')}; yours calls it and continues. Return the call's result directly, with nothing alive afterwards.` });
  const ta = count(tc.map((c) => c.replace(/^\w+ /, ''))), ma = count(mc.map((c) => c.replace(/^\w+ /, '')));
  const missing = [...ta].filter(([c, n]) => (ma.get(c) || 0) < n).map(([c]) => name(c)), extra = [...ma].filter(([c, n]) => (ta.get(c) || 0) < n).map(([c]) => name(c));
  if (missing.length || extra.length) out.push({ kind: 'calls', say: `Different calls: ${missing.length ? 'missing ' + missing.slice(0, 4).join(', ') : ''}${missing.length && extra.length ? '; ' : ''}${extra.length ? 'extra ' + extra.slice(0, 4).join(', ') : ''}. This is a difference in logic or in what was inlined, not in style.` });
  const td = count(disps(target)), md = count(disps(mine));
  const onlyT = [...td.keys()].filter((d) => !md.has(d)), onlyM = [...md.keys()].filter((d) => !td.has(d));
  if (onlyT.length && onlyM.length) out.push({ kind: 'offsets', say: `Field offsets differ: the target uses ${onlyT.slice(0, 5).map((d) => '+0x' + d.toString(16)).join(' ')}, yours ${onlyM.slice(0, 5).map((d) => '+0x' + d.toString(16)).join(' ')}. Check the type's layout before the code.` });
  const push = (ins) => ins.findIndex((i) => i.text === 'push rbp');
  if (push(target) > 0 && push(mine) === 0) out.push({ kind: 'frame', say: 'The target sets up its stack frame only on the path that needs it (shrink-wrapping); yours does it at entry. Usually an early return written differently, or a call your version makes on every path.' });
  const sc = (ins) => ins.map((i) => token(i, 'coarse', name));
  if (!out.length && sameBag(sc(target), sc(mine))) out.push({ kind: 'constants', say: 'Same shape, different constants or offsets: check literal values, field offsets and enum values.' });
  if (!out.length) out.push({ kind: 'structure', say: `Different structure (${target.length} instructions against ${mine.length}): compare branches first, the conditions and early returns.` });
  return out;
}
