import { slicer } from './yieldnow.js';
// C++ / Objective-C class model recovered from a Mach-O image:
//  * polymorphic classes from RTTI (typeinfo: bases, offsets, virtual/public) and vtables (slots);
//  * every class or namespace scope from the demangled function names (methods, ctors, dtors);
//  * template families (all instantiations of Foo<...>);
//  * field layout inferred from `this`-relative memory accesses in the class's own methods.
// Pure JS, no DOM. Built once per binary (see buildClasses), field inference is lazy (classFields).

import { sectionAt, parseBinds } from './macho.js';

// ---------- demangled-name parsing ----------

/** Split at top-level occurrences of `sep` (ignores text inside <>, (), []). */
export function splitTop(s, sep) {
  const out = []; let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<' || c === '(' || c === '[') {
      // "operator<", "operator<<", "operator()" are names, not nesting
      if (c === '<' && /operator\s*<?$/.test(s.slice(Math.max(0, i - 10), i))) continue;
      if (c === '(' && /operator$/.test(s.slice(Math.max(0, i - 8), i))) { i++; continue; }
      depth++;
    } else if (c === '>' || c === ')' || c === ']') {
      if (c === '>' && /operator\s*(-|>)?$/.test(s.slice(Math.max(0, i - 10), i))) continue;
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && s.startsWith(sep, i)) { out.push(s.slice(start, i)); start = i + sep.length; i += sep.length - 1; }
  }
  out.push(s.slice(start));
  return out;
}

/** Remove every top-level template argument list: "a::B<int, C<d>>::f" -> "a::B<>::f". */
export function stripTemplateArgs(s) {
  let out = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<' && !/operator\s*<?$/.test(s.slice(Math.max(0, i - 10), i))) { if (depth++ === 0) out += '<>'; continue; }
    if (c === '>' && depth > 0) { depth--; continue; }
    if (depth === 0) out += c;
  }
  return out;
}

/**
 * Parse a demangled function name.
 * "void ns::Foo<int>::bar(int, char const*) const" ->
 *   {scope: 'ns::Foo<int>', name: 'bar', params: 'int, char const*', cv: 'const', ret: 'void'}
 */
export function parseFunctionName(pretty) {
  if (!pretty) return null;
  let s = pretty.trim();
  if (/^[-+]\[/.test(s)) { // Objective-C
    const m = /^([-+])\[(\S+?)(?:\((\w+)\))? (.+)\]$/.exec(s);
    return m ? { objc: true, scope: m[2], name: m[4], params: '', cv: '', ret: '', instance: m[1] === '-', category: m[3] || null } : null;
  }
  // strip clone/block suffixes: "foo(int) (.cold.1)", "invocation function for block in ..."
  if (/^(invocation function|copy helper|destroy helper) for block in /.test(s)) return null;
  s = s.replace(/ \(\.[\w.]+\)$/, '');
  let cv = '';
  for (;;) {
    const m = / (const|volatile|&&|&)$/.exec(s);
    if (!m) break;
    cv = (m[1] + ' ' + cv).trim(); s = s.slice(0, m.index);
  }
  if (!s.endsWith(')')) return null; // data or something odd
  // find the "(" that opens the parameter list (matching the final ")")
  let depth = 0, open = -1;
  for (let i = s.length - 1; i >= 0; i--) {
    const c = s[i];
    if (c === ')') depth++;
    else if (c === '(') { depth--; if (depth === 0) { open = i; break; } }
  }
  if (open <= 0) return null;
  const params = s.slice(open + 1, -1);
  let qual = s.slice(0, open);
  // a return type exists only for template functions: take what follows the last top-level space
  let ret = '';
  const sp = splitTop(qual, ' ');
  if (sp.length > 1) {
    // keep "operator new", "operator delete[]", conversion operators together
    let k = sp.length - 1;
    while (k > 0 && (/^operator/.test(sp[k - 1].split('::').pop()) || /^(new|delete|new\[\]|delete\[\])$/.test(sp[k]))) k--;
    const opIdx = sp.findIndex((x) => /(^|::)operator$/.test(x));
    if (opIdx > 0) k = opIdx;
    ret = sp.slice(0, k).join(' '); qual = sp.slice(k).join(' ');
  }
  const parts = splitTop(qual, '::');
  const name = parts.pop();
  return { scope: parts.join('::'), name, params, cv, ret };
}

const baseName = (scopeLast) => stripTemplateArgs(scopeLast).replace(/<>$/, '');

// ---------- binary reading ----------

function makeReader(target) {
  const m = target.m;
  const binds = parseBinds(m);
  const ptr = (addr) => {
    const b = binds.get(addr);
    if (b) return { ext: b };
    const s = sectionAt(m, addr);
    if (!s || !s.offset) return null;
    const o = s.offset + (addr - s.addr);
    if (o + 8 > m.u8.length) return null;
    return { value: Number(m.dv.getBigUint64(o, true)) };
  };
  const u32 = (addr) => { const s = sectionAt(m, addr); if (!s || !s.offset) return null; return m.dv.getUint32(s.offset + (addr - s.addr), true); };
  return { ptr, u32, binds };
}

// ---------- model ----------

/**
 * Build the class model. demangle(names[]) -> Promise<names[]> (llvm-cxxfilt).
 * Returns ClassDB { classes: Map(name -> Cls), templates: Map(family -> [names]), find(), get() }.
 */
export async function buildClasses(target, demangle, onProgress = () => {}) {
  const step = slicer();
  const R = makeReader(target);
  const textSect = target.text;
  const isText = (a) => a >= textSect.addr && a < textSect.addr + textSect.size;

  // all defined symbols sorted; next-symbol lookup for sizes
  const D = target.defined;
  const nextAddr = new Map();
  for (let i = 0; i < D.length; i++) { { const p = step(); if (p) await p; }
    let j = i + 1; while (j < D.length && D[j].addr === D[i].addr) j++;
    nextAddr.set(D[i].addr, j < D.length && D[j].sect === D[i].sect ? D[j].addr : null);
  }
  const symAtExact = new Map(); for (const d of D) if (!symAtExact.has(d.addr)) symAtExact.set(d.addr, d.name);

  const vt = D.filter((d) => d.name.startsWith('__ZTV'));
  const ti = D.filter((d) => d.name.startsWith('__ZTI'));
  // external typeinfo referenced by binds (e.g. std::exception bases)
  const extTi = [...new Set([...R.binds.values()].filter((n) => n.startsWith('__ZTI')))];
  await new Promise((r) => setTimeout(r, 0)); onProgress('Demangling class names…', 0.1);
  const names = [...vt.map((d) => d.name), ...ti.map((d) => d.name), ...extTi];
  const dem = await demangle(names);
  const nameOf = new Map(names.map((n, i) => [n, (dem[i] || n).replace(/^(vtable|typeinfo) for /, '')]));
  const classes = new Map();
  const get = (n) => { let c = classes.get(n); if (!c) { c = { name: n, bases: [], derived: [], methods: [], vtable: null, typeinfo: null, polymorphic: false, kind: 'unknown', objc: false }; classes.set(n, c); } return c; };

  // typeinfo -> bases
  await new Promise((r) => setTimeout(r, 0)); onProgress('Reading RTTI…', 0.3);
  const tiByAddr = new Map(ti.map((d) => [d.addr, nameOf.get(d.name)]));
  const tiName = (p) => !p ? null : p.ext ? (nameOf.get(p.ext) || p.ext) : tiByAddr.get(p.value) || null;
  for (const d of ti) { { const p = step(); if (p) await p; }
    const cname = nameOf.get(d.name);
    const c = get(cname); c.typeinfo = d.name; c.kind = 'class'; c.polymorphic = true;
    const k = R.ptr(d.addr); const kind = k?.ext || '';
    if (/si_class_type_info/.test(kind)) {
      const b = tiName(R.ptr(d.addr + 16));
      if (b) c.bases.push({ name: b, offset: 0, virtual: false, public: true });
    } else if (/vmi_class_type_info/.test(kind)) {
      const n = R.u32(d.addr + 20) || 0;
      for (let i = 0; i < Math.min(n, 64); i++) {
        const b = tiName(R.ptr(d.addr + 24 + i * 16));
        const of = R.ptr(d.addr + 32 + i * 16)?.value ?? 0;
        const sOf = of >= 2 ** 63 ? of - 2 ** 64 : of;
        if (b) c.bases.push({ name: b, offset: Math.trunc(sOf / 256), virtual: !!(of & 1), public: !!(of & 2) });
      }
    } else if (!/class_type_info/.test(kind) && kind) c.kind = 'type';
  }

  // vtables -> slots
  await new Promise((r) => setTimeout(r, 0)); onProgress('Reading vtables…', 0.5);
  const fnName = (a) => target.functionAt(a)?.name;
  for (const d of vt) { { const p = step(); if (p) await p; }
    const cname = nameOf.get(d.name);
    const c = get(cname); c.polymorphic = true; if (c.kind === 'unknown') c.kind = 'class';
    const end = nextAddr.get(d.addr) ?? d.addr + 8 * 64;
    const groups = []; let g = null; const hdr = [];
    for (let a = d.addr; a + 8 <= end && a < d.addr + 8 * 2000; a += 8) {
      const p = R.ptr(a);
      if (!p) break;
      const isFn = p.ext ? !p.ext.startsWith('__ZTI') && !p.ext.startsWith('__ZTV') : isText(p.value);
      if (isFn) {
        if (!g) {
          if (hdr.length < 2) break; // not a vtable layout we understand
          const tiw = hdr[hdr.length - 1], ott = hdr[hdr.length - 2]?.value ?? 0;
          g = { offsetToTop: ott >= 2 ** 63 ? ott - 2 ** 64 : ott, typeinfo: tiw.ext?.startsWith('__ZTI') ? tiName(tiw) : tiByAddr.get(tiw.value) || null, slots: [] };
          groups.push(g); hdr.length = 0;
        }
        g.slots.push(p.ext ? { ext: p.ext, pure: p.ext === '___cxa_pure_virtual' } : { name: fnName(p.value) || symAtExact.get(p.value) || '0x' + p.value.toString(16), addr: p.value });
        continue;
      }
      g = null; hdr.push(p);
    }
    c.vtable = { symbol: d.name, addr: d.addr, groups };
  }

  // methods from function names
  await new Promise((r) => setTimeout(r, 0)); onProgress('Grouping methods…', 0.7);
  const scopes = new Map(); // scope string -> class record (created lazily)
  for (const f of target.functions) { { const p = step(); if (p) await p; }
    const p = parseFunctionName(f.pretty);
    if (!p || !p.scope) continue;
    const c = scopes.get(p.scope) || get(p.scope); scopes.set(p.scope, c);
    if (p.objc) { c.objc = true; c.kind = 'objc class'; }
    const last = splitTop(p.scope, '::').pop();
    const role = p.objc ? (p.instance ? 'instance' : 'class') :
      p.name === last || p.name === baseName(last) ? 'ctor' : p.name === '~' + last || p.name === '~' + baseName(last) ? 'dtor' : 'method';
    c.methods.push({ fn: f.name, name: p.name, params: p.params, cv: p.cv, role, size: f.size });
  }
  // decide class vs namespace
  for (const c of classes.values()) { { const p = step(); if (p) await p; }
    if (c.kind !== 'unknown') continue;
    if (c.methods.some((m) => m.role === 'ctor' || m.role === 'dtor' || m.cv)) c.kind = 'class';
    else if (/<.*>$/.test(c.name)) c.kind = 'class';
    else c.kind = 'namespace or class';
  }
  // Bases when there is no RTTI (most of this binary is built with -fno-rtti):
  //  1. constructors: base-class constructors run on `this` (or this+offset) BEFORE the class stores its
  //     own vtable pointer; member constructors run after it.
  //  2. otherwise the vtable: inherited (not overridden) slots name the class they come from.
  await new Promise((r) => setTimeout(r, 0)); onProgress('Inferring inheritance…', 0.8);
  const ctorClass = new Map();
  for (const c of classes.values()) for (const m of c.methods) if (m.role === 'ctor') ctorClass.set(m.fn, c.name);
  for (const c of classes.values()) { { const p = step(); if (p) await p; }
    if (c.bases.length || !c.polymorphic || c.objc) continue;
    const vtSym = c.vtable?.symbol;
    const found = new Map();
    for (const m of c.methods) {
      if (m.role !== 'ctor') continue;
      const f = target.fnByName.get(m.fn); if (!f || f.size > 6000) continue;
      const ins = target.disasm(f);
      const ths = new Map([['rdi', 0]]); // reg -> offset from this
      for (let i = 0; i < ins.length; i++) {
        const t = ins[i].text;
        if (vtSym && t.includes(vtSym)) break; // own vptr store reached: the rest are members
        let mm;
        if ((mm = /^mov (r\w+), (r\w+)$/.exec(t)) && ths.has(mm[2])) { ths.set(mm[1], ths.get(mm[2])); continue; }
        if ((mm = /^lea (r\w+), \[(r\w+)\+(0x[0-9a-f]+|\d+)\]$/.exec(t)) && ths.has(mm[2])) { ths.set(mm[1], ths.get(mm[2]) + parseInt(mm[3])); continue; }
        if ((mm = /^(?:call|jmp) (\S+)$/.exec(t))) {
          const callee = ins[i].ref?.norm || mm[1];
          const bc = ctorClass.get(callee);
          if (bc && bc !== c.name && ths.has('rdi') && !found.has(bc)) found.set(bc, ths.get('rdi'));
          for (const r of ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']) ths.delete(r);
          continue;
        }
        const dst = /^\w+ (\w+)(,|$)/.exec(t);
        if (dst && !/^(cmp|test|push)/.test(t)) ths.delete(dst[1]);
      }
      if (found.size) break;
    }
    for (const [b, off] of found) c.bases.push({ name: b, offset: off, virtual: false, public: true, inferred: 'constructor' });
  }
  const vowner = (fn) => parseFunctionName(target.pretty(fn))?.scope;
  for (const c of classes.values()) { { const p = step(); if (p) await p; }
    if (c.bases.length || !c.vtable?.groups?.length) continue;
    const owners = new Map();
    for (const s of c.vtable.groups[0].slots) if (s.name) { const o = vowner(s.name); if (o && o !== c.name && classes.has(o) && !c.name.startsWith(o + "::")) owners.set(o, (owners.get(o) || 0) + 1); }
    if (!owners.size) continue;
    // the most derived owner: the one whose own vtable is longest
    const best = [...owners.keys()].sort((a, b) => ((classes.get(b).vtable?.groups?.[0]?.slots.length || 0) - (classes.get(a).vtable?.groups?.[0]?.slots.length || 0)) || (owners.get(b) - owners.get(a)))[0];
    c.bases.push({ name: best, offset: 0, virtual: false, public: true, inferred: 'vtable' });
  }

  // derived links + virtual slot ownership
  for (const c of classes.values()) for (const b of c.bases) get(b.name).derived.push(c.name);
  const vmeth = new Map(); // fn -> [class names whose vtable has it]
  for (const c of classes.values()) for (const g of c.vtable?.groups || []) for (const s of g.slots) if (s.name) { const a = vmeth.get(s.name) || []; a.push(c.name); vmeth.set(s.name, a); }
  for (const c of classes.values()) for (const m of c.methods) if (vmeth.has(m.fn)) m.virtual = true;

  // template families
  const templates = new Map();
  for (const c of classes.values()) { { const p = step(); if (p) await p; }
    if (!c.name.includes('<') || c.name.includes('(') || c.name.includes('$_')) continue;
    const fam = stripTemplateArgs(c.name);
    (templates.get(fam) || templates.set(fam, []).get(fam)).push(c.name);
  }
  await new Promise((r) => setTimeout(r, 0)); onProgress('', 1);
  return new ClassDB(target, classes, templates, vmeth);
}

export class ClassDB {
  constructor(target, classes, templates, vmeth) {
    this.target = target; this.classes = classes; this.templates = templates; this.vmeth = vmeth;
    this._fields = new Map();
  }

  /** Classes (not namespaces) matching a substring or /regex/, best first. */
  find(q, { limit = 60, includeNamespaces = false, filter = null } = {}) {
    let re = null;
    if (/^\/.+\/$/.test(q)) re = new RegExp(q.slice(1, -1), 'i');
    const ql = q.toLowerCase();
    const out = [];
    for (const c of this.classes.values()) {
      if (!includeNamespaces && c.kind === 'namespace or class' && !c.methods.some((m) => m.role === 'method' && m.cv)) continue;
      if (filter && !filter(c)) continue;
      const n = c.name;
      if (re ? re.test(n) : n.toLowerCase().includes(ql)) out.push(c);
    }
    const last = (n) => splitTop(n, '::').pop().toLowerCase();
    out.sort((a, b) => (last(b.name) === ql) - (last(a.name) === ql) || (b.polymorphic - a.polymorphic) || b.methods.length - a.methods.length || a.name.length - b.name.length);
    return out.slice(0, limit);
  }

  /** Resolve a user-typed class name: exact, then unique suffix match ("Entity" -> "turbulenz::Entity"). */
  resolve(q) {
    q = q.trim();
    if (this.classes.has(q)) return this.classes.get(q);
    const hits = [...this.classes.values()].filter((c) => c.name === q || c.name.endsWith('::' + q));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) { hits.sort((a, b) => (b.polymorphic - a.polymorphic) || b.methods.length - a.methods.length); return hits[0]; }
    const f = this.find(q, { limit: 1, includeNamespaces: true });
    if (f.length) return f[0];
    throw new Error(`No class matches "${q}".`);
  }

  ancestors(c, depth = 0, seen = new Set()) {
    const out = [];
    for (const b of c.bases) {
      if (seen.has(b.name)) continue; seen.add(b.name);
      out.push({ ...b, depth });
      const bc = this.classes.get(b.name);
      if (bc) out.push(...this.ancestors(bc, depth + 1, seen));
    }
    return out;
  }

  descendants(c, depth = 0, seen = new Set(), max = 400) {
    const out = [];
    for (const d of c.derived) {
      if (seen.has(d) || seen.size > max) continue; seen.add(d);
      out.push({ name: d, depth });
      const dc = this.classes.get(d);
      if (dc) out.push(...this.descendants(dc, depth + 1, seen, max));
    }
    return out;
  }

  /** Primary vtable slots with where each implementation comes from. */
  slots(c) {
    const g = c.vtable?.groups?.[0];
    if (!g) return [];
    const T = this.target;
    return g.slots.map((s, i) => {
      if (s.ext) return { i, text: s.pure ? '(pure virtual)' : s.ext, owner: s.pure ? 'pure' : 'external', fn: null };
      const owner = this.ownerOf(s.name);
      return { i, text: T.pretty(s.name), fn: s.name, owner: owner === c.name ? 'own' : owner ? 'inherited from ' + owner : '' };
    });
  }

  ownerOf(fnName) {
    const p = parseFunctionName(this.target.pretty(fnName));
    return p?.scope || null;
  }

  /**
   * Infer fields: this-relative accesses in the class's methods (non-static guess: all C++ methods).
   * Returns [{off, sizes:Set, reads, writes, by:Set(fn), vptr?, sub?}] sorted by offset.
   */
  fields(c) {
    if (this._fields.has(c.name)) return this._fields.get(c.name);
    const T = this.target;
    const acc = new Map();
    const note = (off, size, write, fn, extra = {}) => {
      let e = acc.get(off); if (!e) { e = { off, sizes: new Set(), reads: 0, writes: 0, by: new Set() }; acc.set(off, e); }
      if (size) e.sizes.add(size); if (write) e.writes++; else e.reads++; e.by.add(fn); Object.assign(e, extra);
    };
    const SZ = { byte: 1, word: 2, dword: 4, qword: 8, xmmword: 16, ymmword: 32 };
    const regSize = (r) => /^[re]?[abcd]x$|^[re]?[sd]i$|^r\d+[dwb]?$|^[abcd]l$|^xmm/.test(r) ? (r.startsWith('xmm') ? 0 : r.startsWith('r') && !/[dwb]$/.test(r) ? 8 : /^e|d$/.test(r) ? 4 : /w$|^[abcd]x$|^[sd]i$/.test(r) ? 2 : 1) : 0;
    const CALLER_SAVED = new Set(['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']);
    const full = (r) => ({ eax: 'rax', ebx: 'rbx', ecx: 'rcx', edx: 'rdx', esi: 'rsi', edi: 'rdi', ebp: 'rbp' }[r] || r.replace(/^(r\d+)[dwb]$/, '$1'));
    let n = 0;
    for (const m of c.methods) {
      if (c.objc || m.role === 'class' || n > 120) continue;
      const f = T.fnByName.get(m.fn); if (!f || f.size > 20000) continue;
      n++;
      const ins = T.disasm(f);
      const ths = new Set(['rdi']);
      for (const x of ins) {
        const t = x.text;
        const mm = /\[(r\w+)(?:\+(0x[0-9a-f]+|\d+))?\]/.exec(t);
        if (mm && ths.has(mm[1]) && !/^(lea|nop)/.test(t)) {
          const off = mm[2] ? parseInt(mm[2]) : 0;
          const ops = t.slice(t.indexOf(' ') + 1);
          const write = ops.indexOf('[') < ops.indexOf(',') || !ops.includes(',');
          let size = SZ[(/(byte|word|dword|qword|xmmword|ymmword) ptr/.exec(t) || [])[1]] || 0;
          if (!size) { const r = ops.split(',').map((y) => y.trim()).find((y) => !y.includes('[')); if (r) size = regSize(r) || (/^xmm/.test(r) ? (/ss$|^movd /.test(x.mnemonic) ? 4 : /sd$|^movq /.test(x.mnemonic) ? 8 : 16) : 0); }
          if (/(movss|addss|mulss|subss|divss|ucomiss|comiss|cvtss2sd)/.test(x.mnemonic)) size = 4;
          if (/(movsd|addsd|mulsd|subsd|divsd|ucomisd)/.test(x.mnemonic)) size = 8;
          const vptr = off === 0 && write && /__ZTV/.test(ins[Math.max(0, ins.indexOf(x) - 1)].text);
          note(off, size, write, m.fn, vptr ? { vptr: true } : {});
        }
        const lm = /^lea (r\w+), \[(r\w+)\+(0x[0-9a-f]+|\d+)\]$/.exec(t);
        if (lm && ths.has(lm[2])) note(parseInt(lm[3]), 0, false, m.fn, { sub: true });
        // register tracking
        const mv = /^mov (r\w+), (r\w+)$/.exec(t);
        if (mv && ths.has(mv[2])) { ths.add(mv[1]); continue; }
        if (/^call /.test(t)) { for (const r of CALLER_SAVED) ths.delete(r); continue; }
        const dst = /^\w+ (\w+)(,|$)/.exec(t);
        if (dst && !/^(cmp|test|push|ucomis|comis|bt)/.test(x.mnemonic)) ths.delete(full(dst[1]));
        if (/^(ret|jmp)/.test(t) && !ths.size) break;
      }
    }
    const out = [...acc.values()].sort((a, b) => a.off - b.off);
    this._fields.set(c.name, out);
    return out;
  }

  /** A C++ skeleton the model (or a person) can start from. */
  skeleton(c) {
    const T = this.target;
    const last = splitTop(c.name, '::').pop();
    const lines = [];
    const bases = c.bases.map((b) => `${b.virtual ? 'virtual ' : ''}${b.public ? 'public' : 'private'} ${b.name}`);
    lines.push(`// reconstructed from the binary; field names are placeholders`);
    lines.push(`${c.kind === 'type' ? 'struct' : 'class'} ${last}${bases.length ? ' : ' + bases.join(', ') : ''} {`);
    lines.push('public:');
    const own = this.slots(c).filter((s) => s.owner === 'own' || s.owner === 'pure');
    const ctor = c.methods.filter((m) => m.role === 'ctor');
    const seen = new Set();
    for (const m of [...ctor, ...c.methods.filter((m) => m.role === 'dtor')]) {
      const sig = `${m.name}(${m.params})`; if (seen.has(sig)) continue; seen.add(sig);
      lines.push(`  ${m.role === 'dtor' && c.polymorphic ? 'virtual ' : ''}${sig};`);
    }
    for (const s of own) {
      if (!s.fn) { lines.push(`  virtual void slot${s.i}() = 0;`); continue; }
      const p = parseFunctionName(T.pretty(s.fn)); if (!p || p.name.startsWith('~')) continue;
      const sig = `${p.name}(${p.params})${p.cv ? ' ' + p.cv : ''}`; if (seen.has(sig)) continue; seen.add(sig);
      lines.push(`  virtual ??? ${sig};`);
    }
    for (const m of c.methods.filter((m) => m.role === 'method' && !m.virtual)) {
      const sig = `${m.name}(${m.params})${m.cv ? ' ' + m.cv : ''}`; if (seen.has(sig)) continue; seen.add(sig);
      lines.push(`  ??? ${sig};`);
    }
    const fs = this.fields(c).filter((f) => !f.sub && !f.vptr && !(f.off === 0 && c.polymorphic));
    if (fs.length) {
      lines.push('  // fields seen in this class\'s methods (offset: size)');
      for (const f of fs) {
        const sz = Math.max(0, ...f.sizes);
        const ty = { 1: 'uint8_t', 2: 'uint16_t', 4: 'uint32_t', 8: 'uint64_t', 16: 'uint8_t /*[16]*/' }[sz] || 'uint8_t /*?*/';
        lines.push(`  ${ty} field_0x${f.off.toString(16)}; // ${f.reads}r ${f.writes}w`);
      }
    }
    lines.push('};');
    return lines.join('\n');
  }
}
