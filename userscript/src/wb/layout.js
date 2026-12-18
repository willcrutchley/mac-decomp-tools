// C++ types: clang's record layout dump read back into fields, a check of a written layout against the facts from
// the binary, and a header synthesised from those facts for the agent to correct rather than write.
const NS = /\bturbulenz::boundless::/g;
const hex = (n) => '0x' + Number(n).toString(16);

/** Parse `-fdump-record-layouts` output → Map name → {name, size, align, fields:[{off, depth, type, name, base, vptr}]} */
export function parseLayoutDump(text) {
  const out = new Map();
  for (const block of String(text || '').split('*** Dumping AST Record Layout').slice(1)) {
    const lines = block.split('\n').filter((l) => /\|/.test(l));
    const head = /^\s*0 \| (?:struct|class|union) (.+?)\s*$/.exec(lines[0] || ''); if (!head) continue;
    const name = head[1].replace(NS, '');
    const rec = { name, size: 0, align: 0, fields: [] };
    for (const l of lines.slice(1)) {
      const m = /^\s*(\d+)(?::(\d+)-(\d+))? \|( +)(.*)$/.exec(l);
      if (!m) { const s = /sizeof=(\d+)/.exec(l); if (s) rec.size = +s[1]; const a = /\balign=(\d+)/.exec(l); if (a) rec.align = +a[1]; continue; }
      const depth = (m[4].length - 1) / 2; const body = m[5].trim();
      if (/vtable pointer\)$/.test(body)) { rec.fields.push({ off: +m[1], depth, vptr: true, type: 'vptr', name: '(vtable pointer)' }); continue; }
      const base = /^(.+?) \((primary |virtual )?base\)$/.exec(body);
      if (base) { rec.fields.push({ off: +m[1], depth, base: true, type: base[1].replace(/^(struct|class) /, '').replace(NS, ''), name: '' }); continue; }
      const f = /^(.*?)\s*(\w+)$/.exec(body); if (!f) continue;
      rec.fields.push({ off: +m[1], depth, type: f[1].replace(/^(struct|class|enum|union) /, '').replace(/\b(struct|class|enum) /g, '').replace(NS, '').trim(), name: f[2], bit: m[2] != null ? [+m[2], +m[3]] : null });
    }
    if (!out.has(name)) out.set(name, rec);
  }
  return out;
}

const typeSize = (t) => (/\*$|&$/.test(t) ? 8 : /\b(u?int64_t|long long|double|size_t|uintptr_t)\b|^long$|unsigned long$/.test(t) ? 8 : /\b(u?int32_t|int|unsigned|float)\b/.test(t) ? 4 : /\b(u?int16_t|short)\b/.test(t) ? 2 : /\b(u?int8_t|char|bool)\b/.test(t) ? 1 : null);
const sameType = (a, b) => { const n = (s) => String(s).replace(/\bconst\b|\s+/g, '').replace(NS, '').replace(/^(?:class|struct)/, ''); return n(a) === n(b) || n(a).split('::').pop() === n(b).split('::').pop(); };

/**
 * Compare a written layout with the facts. facts: {observed:[{off, sizes, reads, writes}], types:[{off, type, votes, others}],
 * size (implied), vtable (bool)}. Returns problems, each one line.
 */
export function compareLayout(rec, facts) {
  const out = []; const past = []; const missing = []; const leaf = rec.fields.filter((f) => !f.base);
  const at = (off) => { let best = null; for (const f of leaf) { const sz = f.vptr ? 8 : typeSize(f.type) || (f.type.match(/\[(\d+)\]/) ? +RegExp.$1 * (typeSize(f.type.replace(/\s*\[.*$/, '')) || 1) : 8); if (off >= f.off && off < f.off + sz) best = { ...f, size: sz }; } return best; };
  if (facts.vtable && !leaf.some((f) => f.vptr)) out.push('the binary has a vtable for this class but the layout has no virtual function: declare them (vtable slot order)');
  if (!facts.vtable && leaf.some((f) => f.vptr && f.depth === 1)) out.push('the layout has a vtable pointer but the binary shows no vtable for this class');
  for (const a of facts.observed || []) {
    if (a.vptr || a.off === 0 && facts.vtable) continue;
    const f = at(a.off); const want = Math.max(...a.sizes);
    if (!f) { if (a.off >= rec.size) past.push(a.off); continue; }
    if (/^pad|^_?unknown|^m_pad/i.test(f.name) || /\[\d+\]$/.test(f.type) && /pad|unk/i.test(f.name)) { if (a.writes || a.reads > 1) out.push(`${hex(a.off)} is used by the code (${want} B, ${a.reads} reads, ${a.writes} writes) but sits inside padding ${f.name}`); continue; }
    if (f.off !== a.off && !/\[|::|</.test(f.type) && typeSize(f.type) && f.off + typeSize(f.type) <= a.off + 0) out.push(`${hex(a.off)} falls in the middle of ${f.name} (${f.type} at ${hex(f.off)})`);
    else if (f.off === a.off && typeSize(f.type) && typeSize(f.type) < want) out.push(`${hex(a.off)} ${f.name}: the code accesses ${want} bytes, ${f.type} has ${typeSize(f.type)}`);
  }
  for (const v of facts.types || []) {
    const f = leaf.find((x) => x.off === v.off && !x.vptr);
    if (f && !/^pad/i.test(f.name) && !sameType(f.type, v.type.replace(/ \(embedded\)$/, '')) && v.n >= 2 && !v.others?.length) out.push(`${hex(v.off)} ${f.name} is ${f.type}, but ${v.n} calls pass it as ${v.type}`);
    if (!f && !leaf.some((x) => x.off < v.off && x.off + 8 > v.off) && v.off < rec.size) missing.push(`${hex(v.off)} ${v.type}`);
  }
  if (missing.length) out.unshift(`${missing.length} offset${missing.length === 1 ? '' : 's'} typed by calls have no field: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ', …' : ''}`);
  if (past.length) out.push(`${past.length} offset${past.length === 1 ? '' : 's'} the code uses lie past sizeof = ${hex(rec.size)} (${hex(past[0])}…${hex(past[past.length - 1])}): the class is at least ${hex(facts.size || past[past.length - 1] + 1)} bytes`);
  else if (facts.size && rec.size && rec.size < facts.size) out.push(`sizeof is ${hex(rec.size)}, but the code reaches ${hex(facts.size)}`);
  return out;
}

/**
 * A header for one class from the facts: bases, vtable order, field types inferred from call prototypes, names
 * from claims and inline strings, padding where nothing is known. f: {name, bases, slots, observed, types, names
 * (Map off → name), claimed (Map off → {name, type}), methods (pretty names), size}
 */
export function synthHeader(f) {
  const ns = f.name.split('::'); const cls = ns.pop();
  const lines = []; const open = ['turbulenz', 'boundless', ...ns.filter((x) => x !== 'turbulenz' && x !== 'boundless')];
  const fwd = new Set();
  const typeOf = (off, size) => {
    const c = f.claimed.get(off); if (c?.type) return c.type;
    const v = f.types.find((x) => x.off === off); if (v) return v.type.replace(/^const /, '');
    return size === 8 ? 'uint64_t' : size === 4 ? 'uint32_t' : size === 2 ? 'uint16_t' : 'uint8_t';
  };
  const base = f.bases?.[0]?.replace(NS, '');
  const startOff = f.baseSize ?? (f.slots?.length ? 8 : 0);
  const body = []; let cur = startOff;
  const seen = [...new Set([...(f.observed || []).map((a) => a.off), ...f.types.map((x) => x.off), ...f.claimed.keys()])].filter((o) => o >= startOff).sort((a, b) => a - b);
  for (const off of seen) {
    if (off < cur) continue;
    if (off > cur) body.push(`    uint8_t m_pad${cur.toString(16)}[${hex(off - cur)}]; // TODO unknown, ${hex(cur)}…${hex(off - 1)}`);
    const a = (f.observed || []).find((x) => x.off === off); const size = a ? Math.max(...a.sizes) : (f.types.find((x) => x.off === off) ? 8 : 8);
    let ty = typeOf(off, size); const emb = /\(embedded\)$/.test(ty); ty = ty.replace(/\s*\(embedded\)$/, '');
    const nm = f.claimed.get(off)?.name || f.names.get(off) || `m_${off.toString(16)}`;
    for (const m of ty.matchAll(/\b([A-Z]\w+)\b/g)) if (!/^(uint|int|std)/.test(m[1])) fwd.add(m[1]);
    const v = f.types.find((x) => x.off === off); const src = f.claimed.get(off)?.type ? 'claimed' : v ? `${v.n} call${v.n === 1 ? '' : 's'}${v.others?.length ? ', disputed' : ''}` : a ? `${a.reads}r ${a.writes}w` : '';
    body.push(`    ${ty} ${nm};${' '.repeat(Math.max(1, 34 - ty.length - nm.length))}// ${hex(off)}${src ? ' · ' + src : ''}${!f.claimed.get(off)?.name && !f.names.get(off) ? ' · name TODO' : ''}`);
    const sz = emb ? (f.embedSize?.get(ty) || size) : /\*$/.test(ty) ? 8 : typeSize(ty) || size;
    cur = off + sz;
  }
  if (f.size && f.size > cur) body.push(`    uint8_t m_pad${cur.toString(16)}[${hex(f.size - cur)}]; // TODO unknown, up to sizeof`);
  lines.push('#pragma once', '#include <stdint.h>', '');
  lines.push(open.map((n) => `namespace ${n} {`).join(' '));
  for (const x of [...fwd].filter((x) => x !== cls && x !== base)) lines.push(`class ${x};`);
  if (fwd.size) lines.push('');
  lines.push(`class ${cls}${base ? ' : public ' + base : ''} {`, 'public:');
  const done = new Set();
  for (const s of (f.slots || []).filter((x) => x.owner === 'own')) { const d = (s.decl || s.text).replace(/^\w[\w:<>*& ]* (~)/, '$1'); if (done.has(d)) continue; done.add(d); lines.push(`    virtual ${d};${s.slot != null ? ` // slot ${s.slot}` : ''}`); }
  for (const m of (f.methods || [])) { if ((f.slots || []).some((s) => s.fn === m.name) || done.has(m.decl)) continue; done.add(m.decl); lines.push(`    ${m.decl};`); if (done.size > 60) break; }
  if (body.length) lines.push('', ...body);
  lines.push('};', open.map(() => '}').join(' '));
  return lines.join('\n');
}
