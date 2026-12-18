import { slicer } from './yieldnow.js';
// Field types from call prototypes. Mangled names carry every parameter's type, so when a method loads
// this->field into an argument register and passes it to a function whose prototype is known, the
// field's type follows: `mov rdi, [rbx+0x1b0]; call CanModifyPlinth(GameWorld&, …)` makes +0x1b0 a
// GameWorld*. `lea rdi, [rbx+0x2b0]; call Inventory::Inventory()` makes +0x2b0 an embedded Inventory.
// Each call site is one vote; the type with most votes wins, and disagreement is reported, not hidden.

const R = {};
for (const [r64, r32, r16, r8] of [['rax', 'eax', 'ax', 'al'], ['rbx', 'ebx', 'bx', 'bl'], ['rcx', 'ecx', 'cx', 'cl'], ['rdx', 'edx', 'dx', 'dl'], ['rsi', 'esi', 'si', 'sil'], ['rdi', 'edi', 'di', 'dil']]) for (const n of [r64, r32, r16, r8]) R[n] = r64;
for (let n = 8; n <= 15; n++) for (const s of ['', 'd', 'w', 'b']) R['r' + n + s] = 'r' + n;
const ARGS = ['rdi', 'rsi', 'rdx', 'rcx', 'r8', 'r9'];
const SAVED = new Set(['rbx', 'r12', 'r13', 'r14', 'r15']);
const CLOBBER = ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11'];
const FLOAT = /^(float|double|long double)( const)?$/;
const SCALAR = /^(bool|char|signed char|unsigned char|short|unsigned short|int|unsigned int|long|unsigned long|long long|unsigned long long|wchar_t|char16_t|char32_t)( const)?$/;

/** Split at top-level "::" (outside template arguments and parentheses). */
export function splitTop(s) {
  const out = []; let d = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<' || c === '(') d++; else if (c === '>' || c === ')') d--;
    if (!d && c === ':' && s[i + 1] === ':') { out.push(cur); cur = ''; i++; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** "ns::C::f(A&, B const*) const" -> {qual: "ns::C", name: "f", params: ["A&", "B const*"], isConst}. */
export function prototype(pretty) {
  if (!pretty) return null;
  let d = 0, open = -1;
  for (let i = 0; i < pretty.length; i++) { const c = pretty[i]; if (c === '<') d++; else if (c === '>') d--; else if (c === '(' && !d) { open = i; break; } }
  if (open < 0) return null;
  const close = pretty.lastIndexOf(')');
  const head = pretty.slice(0, open), body = pretty.slice(open + 1, close);
  const params = []; let cur = ''; d = 0;
  for (const c of body) { if (c === '<' || c === '(') d++; if (c === '>' || c === ')') d--; if (c === ',' && !d) { params.push(cur.trim()); cur = ''; } else cur += c; }
  if (cur.trim()) params.push(cur.trim());
  const parts = splitTop(head);
  return { qual: parts.slice(0, -1).join('::'), name: parts[parts.length - 1], params: params.filter((p) => p && p !== 'void'), isConst: /\)\s*const$/.test(pretty) };
}

/** Does this method return its result through a hidden pointer (rdi), putting `this` in rsi? */
function returnsInMemory(ins) {
  const entry = new Set(['rdi']);
  for (const i of ins) {
    const m = /^mov (\w+), (\w+)$/.exec(i.text);
    if (m && R[m[1]] && entry.has(R[m[2]])) entry.add(R[m[1]]);
    if (/^ret/.test(i.text)) break;
  }
  for (let k = 0; k < ins.length; k++) {
    if (!/^ret/.test(ins[k].text)) continue;
    for (let j = k - 1; j >= Math.max(0, k - 5); j--) {
      const m = /^mov rax, (\w+)$/.exec(ins[j].text);
      if (m) return entry.has(R[m[1]]) && R[m[1]] !== 'rdi';
    }
  }
  return false;
}

/**
 * fns: methods to read. disasm(fn) -> instructions. pretty(norm) -> demangled callee name.
 * isClass(qualifier) -> whether a qualifier names a class (its functions take `this` in rdi).
 * Returns Map "<class>+<off>" -> Map(type -> {n, where: [ "Class::fn+0xoff" ]}).
 */
/** inferFieldTypes in chunks, giving the page a turn between them; the votes add up across chunks. */
export async function inferFieldTypesAsync(fns, disasm, pretty, isClass, chunk = 8) {
  const all = new Map(); const step = slicer();
  for (let i = 0; i < fns.length; i += chunk) {
    for (const [key, v] of inferFieldTypes(fns.slice(i, i + chunk), disasm, pretty, isClass)) {
      let m = all.get(key); if (!m) all.set(key, (m = new Map()));
      for (const [type, e] of v) { const x = m.get(type); if (!x) m.set(type, { n: e.n, where: e.where.slice() }); else { x.n += e.n; for (const w of e.where) if (x.where.length < 4) x.where.push(w); } }
    }
    const p = step(); if (p) await p;
  }
  return all;
}
export function inferFieldTypes(fns, disasm, pretty, isClass) {
  const votes = new Map();
  const vote = (cls, off, type, where) => {
    const key = cls + '+' + off; let v = votes.get(key); if (!v) votes.set(key, (v = new Map()));
    let e = v.get(type); if (!e) v.set(type, (e = { n: 0, where: [] })); e.n++; if (e.where.length < 4) e.where.push(where);
  };
  const clean = (s) => s.replace(/turbulenz::boundless::/g, '').replace(/std::__1::/g, 'std::');
  for (const f of fns) {
    const me = prototype(f.pretty);
    if (!me || !isClass(me.qual)) continue;
    const ins = disasm(f);
    const targets = new Set(); for (const i of ins) { const m = /#(\d+)/.exec(i.norm || ''); if (m) targets.add(+m[1]); }
    let st = new Map([[returnsInMemory(ins) ? 'rsi' : 'rdi', { k: 'this' }]]);
    const here = (i) => `${clean(f.pretty.replace(/\(.*$/, ''))}+0x${i.off.toString(16)}`;
    ins.forEach((i, idx) => {
      if (targets.has(idx)) { const keep = new Map(); for (const [r, v] of st) if (SAVED.has(r) && v.k === 'this') keep.set(r, v); st = keep; }
      const x = i.text; let m;
      if (/^call /.test(x)) {
        const sig = i.ref ? prototype(pretty(i.ref.norm)) : null;
        if (sig) {
          const regs = [...ARGS], list = [];
          if (isClass(sig.qual) && !/^operator (new|delete)/.test(sig.name)) list.push({ reg: regs.shift(), type: sig.qual + '*' });
          for (const p of sig.params) {
            if (FLOAT.test(p)) continue;
            if (!regs.length) break;
            if (!/[&*]$/.test(p) && !SCALAR.test(p)) break; // a class passed by value: register use unknown, stop
            list.push({ reg: regs.shift(), type: p });
          }
          for (const a of list) {
            const v = st.get(a.reg); if (!v || v.k === 'this') continue;
            const T = clean(a.type).replace(/&$/, '*');
            if (v.k === 'field' && /\*$/.test(T) && T !== 'void*' && T !== 'void const*') vote(me.qual, v.off, T.replace(/ const\*$/, '*').replace(/^(.*) const\*$/, '$1*'), here(i));
            if (v.k === 'addr' && /[&*]$/.test(a.type)) vote(me.qual, v.off, T.replace(/\*$/, '').replace(/ const$/, '') + ' (embedded)', here(i));
          }
        }
        for (const r of CLOBBER) st.delete(r);
        return;
      }
      if ((m = /^mov (\w+), (\w+)$/.exec(x)) && R[m[1]] && R[m[2]] && /^r/.test(m[1])) { const v = st.get(R[m[2]]); if (v) st.set(R[m[1]], v); else st.delete(R[m[1]]); return; }
      if ((m = /^mov (r\w+), \[(\w+)\+0x([0-9a-f]+)\]$/.exec(x)) && R[m[1]] && st.get(R[m[2]])?.k === 'this') { st.set(R[m[1]], { k: 'field', off: parseInt(m[3], 16) }); return; }
      if ((m = /^lea (r\w+), \[(\w+)\+0x([0-9a-f]+)\]$/.exec(x)) && R[m[1]] && st.get(R[m[2]])?.k === 'this') { st.set(R[m[1]], { k: 'addr', off: parseInt(m[3], 16) }); return; }
      if ((m = /^lea (r\w+), \[(\w+)\]$/.exec(x)) && R[m[1]] && st.get(R[m[2]])?.k === 'this') { st.set(R[m[1]], { k: 'this' }); return; }
      if ((m = /^(\w+) (\w+)/.exec(x)) && R[m[2]] && !/^(cmp|test|push|j)/.test(m[1])) st.delete(R[m[2]]);
    });
  }
  return votes;
}

/** One class's fields: [{off, type, n, total, others, where}] by offset. */
export function fieldTypesOf(votes, cls) {
  const out = [];
  for (const [key, v] of votes) {
    const i = key.lastIndexOf('+'); if (key.slice(0, i) !== cls) continue;
    const ranked = [...v].sort((a, b) => b[1].n - a[1].n);
    const total = ranked.reduce((a, [, e]) => a + e.n, 0);
    out.push({ off: +key.slice(i + 1), type: ranked[0][0], n: ranked[0][1].n, total, where: ranked[0][1].where, others: ranked.slice(1).map(([t, e]) => `${t}×${e.n}`) });
  }
  return out.sort((a, b) => a.off - b.off);
}

/** Sizes implied by runs of the same embedded type at a fixed stride (4 Inventory objects 0x90 apart -> sizeof 0x90). */
export function sizesFromRuns(fields) {
  const out = new Map();
  const emb = fields.filter((f) => / \(embedded\)$/.test(f.type));
  for (let k = 0; k + 2 < emb.length; k++) {
    const a = emb[k], b = emb[k + 1], c = emb[k + 2];
    if (a.type === b.type && b.type === c.type && b.off - a.off === c.off - b.off) out.set(a.type.replace(/ \(embedded\)$/, ''), b.off - a.off);
  }
  return out;
}
