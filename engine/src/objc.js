// Objective-C in a Mach-O image or object file: naming references (selectors, class refs, @"…" strings,
// protocol refs) identically on both sides of a diff, annotating objc_msgSend calls, and reading the
// runtime metadata (classes, ivars, properties, protocols, method type encodings).
import { sectionAt, parseBinds } from './macho.js';

const td = new TextDecoder();
const quote = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + '…' : s);
export const stripClassSym = (n) => n.replace(/^_OBJC_(?:METACLASS|CLASS)_\$_/, '');

/**
 * A reader over one image: pointer values (with dyld binds for an image, relocations for an object),
 * C strings anywhere, and the symbol a pointer field names.
 * relocs: Map(sectionIndex -> sorted relocs), only for object files.
 */
export function reader(m, { relocs = null } = {}) {
  const binds = relocs ? new Map() : parseBinds(m);
  const symAt = new Map();
  for (const s of m.symbols) if (s.name && (s.type & 0x0e) === 0x0e && !(s.type & 0xe0)) if (!symAt.has(s.value)) symAt.set(s.value, s.name);
  const off = (addr) => { const s = sectionAt(m, addr); return s && s.offset ? s.offset + (addr - s.addr) : -1; };
  const relocAt = (addr) => {
    if (!relocs) return null;
    const s = sectionAt(m, addr); if (!s) return null;
    const list = relocs.get(s.index); if (!list) return null;
    const o = addr - s.addr;
    for (const r of list) if (r.address === o) return r;
    return null;
  };
  const u64 = (addr) => { const o = off(addr); return o < 0 || o + 8 > m.u8.length ? 0 : Number(m.dv.getBigUint64(o, true)); };
  const u32 = (addr) => { const o = off(addr); return o < 0 ? 0 : m.dv.getUint32(o, true); };
  const cstr = (addr) => {
    const s = sectionAt(m, addr); if (!s || !s.offset) return null;
    const start = s.offset + (addr - s.addr), end = s.offset + s.size;
    let e = start; while (e < end && m.u8[e]) e++;
    return td.decode(m.u8.subarray(start, e));
  };
  /** What a pointer field holds: {sym} for a bound/relocated external symbol, else {addr}. */
  const field = (addr) => {
    const b = binds.get(addr); if (b) return { sym: b };
    const r = relocAt(addr);
    if (r && r.extern) { const s = m.symbols[r.symbolnum]; return { sym: s?.name || '?', add: u64(addr) }; }
    const v = u64(addr);
    return { addr: v, sym: symAt.get(v) || null };
  };
  const ptrStr = (addr) => { const f = field(addr); if (f.addr) return cstr(f.addr); if (f.sym) { const s = m.symbols.find((x) => x.name === f.sym && (x.type & 0x0e) === 0x0e); return s ? cstr(s.value + (f.add || 0)) : null; } return null; };
  return { m, binds, symAt, u64, u32, cstr, field, ptrStr, relocAt };
}

/**
 * Name a data address that code refers to, if it is an Objective-C reference:
 * selector refs -> sel:name, class refs -> cls:Name, super refs -> super:Name, @"…" -> cfstr:…, protocol refs -> proto:Name.
 * The same names come out of a linked image and of an object file.
 */
export function objcRef(R, addr) {
  const s = sectionAt(R.m, addr);
  if (!s) return null;
  const n = s.sectname;
  if (n === '__objc_selrefs') {
    const name = R.ptrStr(addr);
    return name == null ? null : { text: `@selector(${name})`, norm: 'sel:' + name, sel: name };
  }
  if (n === '__objc_classrefs' || n === '__objc_superrefs') {
    const f = R.field(addr);
    const cls = f.sym ? stripClassSym(f.sym) : null;
    if (!cls) return null;
    const sup = n === '__objc_superrefs';
    return { text: sup ? `super(${cls})` : `[${cls} class]`, norm: (sup ? 'super:' : 'cls:') + cls, cls };
  }
  if (n === '__cfstring') {
    const str = R.ptrStr(addr - ((addr - s.addr) % 32) + 16);
    return str == null ? null : { text: '@' + quote(str), norm: 'cfstr:' + str };
  }
  if (n === '__objc_protorefs') {
    const f = R.field(addr);
    const p = f.sym ? f.sym.replace(/^(?:l_)?_?OBJC_PROTOCOL_\$_/, '') : null;
    return p ? { text: `@protocol(${p})`, norm: 'proto:' + p } : null;
  }
  return null;
}

/**
 * Add "; [Class sel]" comments to objc_msgSend calls (display only: norms are untouched) and
 * return the selectors each call sends, for cross-references. Tracks rdi/rsi through straight-line
 * code and register copies; a register loaded from GOT(_objc_msgSend…) counts as the send function.
 */
export function annotateSends(insns) {
  const reg = new Map(); // register -> {sel}|{cls}|{send}|{self}
  const sends = [];
  const base = (r) => ({ eax: 'rax', ebx: 'rbx', ecx: 'rcx', edx: 'rdx', esi: 'rsi', edi: 'rdi' }[r] || r.replace(/d$/, ''));
  reg.set('rdi', { self: true });
  for (const i of insns) {
    const t = i.text;
    if (/^L|:$/.test(t)) { reg.clear(); continue; }
    let m = /^(?:mov|lea) (\w+), (?:qword ptr )?\[rip\+.*\]$/.exec(t);
    if (m && i.ref) {
      const d = base(m[1]), n = i.ref.norm || '';
      if (n.startsWith('sel:')) reg.set(d, { sel: n.slice(4) });
      else if (n.startsWith('cls:')) reg.set(d, { cls: n.slice(4) });
      else if (n.startsWith('super:')) reg.set(d, { sup: n.slice(6) });
      else if (n.startsWith('cfstr:')) reg.set(d, { str: n.slice(6) });
      else if (/^GOT\(_objc_msgSend/.test(n)) reg.set(d, { send: n.slice(4, -1) });
      else if (n.startsWith('_OBJC_IVAR_$_')) reg.set(d, { ivar: n.slice(n.indexOf('.') + 1) });
      else reg.delete(d);
      continue;
    }
    // an ivar read: mov reg, [obj+offsetReg] where offsetReg came from _OBJC_IVAR_$_Class.name
    m = /^mov (\w+), (?:qword ptr )?\[(\w+)\+(\w+)\]$/.exec(t);
    if (m) { const iv = reg.get(base(m[3]))?.ivar || reg.get(base(m[2]))?.ivar; if (iv) { reg.set(base(m[1]), { expr: iv }); continue; } }
    // spills to and reloads from the stack frame (selectors hoisted out of loops)
    m = /^mov (?:qword ptr )?(\[rbp[-+]0x[0-9a-f]+\]), (\w+)$/.exec(t);
    if (m) { const v = reg.get(base(m[2])); if (v) reg.set(m[1], v); else reg.delete(m[1]); continue; }
    m = /^mov (\w+), (?:qword ptr )?(\[rbp[-+]0x[0-9a-f]+\])$/.exec(t);
    if (m) { const v = reg.get(m[2]); if (v) reg.set(base(m[1]), v); else reg.delete(base(m[1])); continue; }
    m = /^mov (\w+), (\w+)$/.exec(t);
    if (m) { const v = reg.get(base(m[2])); if (v) reg.set(base(m[1]), v); else reg.delete(base(m[1])); continue; }
    m = /^(call|jmp) (.*)$/.exec(t);
    if (m) {
      const op = m[2];
      let fn = null;
      if (/_objc_msgSend/.test(op)) fn = (/(_objc_msgSend\w*)/.exec(op) || [])[1];
      else if (reg.get(base(op))?.send) fn = reg.get(base(op)).send;
      if (fn) {
        const sel = reg.get('rsi')?.sel || reg.get('rdx')?.sel;
        const rcv = reg.get('rdi');
        const who = rcv?.cls ? rcv.cls : rcv?.self ? 'self' : rcv?.str != null ? '@' + quote(rcv.str, 20) : rcv?.expr ? rcv.expr : /Super/.test(fn) ? 'super' : '?';
        // calls clobber the argument/return registers; keep callee-saved ones
        for (const r of ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']) reg.delete(r);
        if (sel) {
          const e = `[${who} ${sel}]`;
          i.comment = e; i.text += `   ; ${e}`; sends.push(sel);
          if (e.length < 90) reg.set('rax', { expr: e });
        }
        if (m[1] === 'jmp') { const keep = [...reg].filter(([k]) => k.startsWith('[')); reg.clear(); for (const [k, v] of keep) reg.set(k, v); }
        continue;
      }
      for (const r of ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']) reg.delete(r);
      if (m[1] === 'jmp') reg.clear();
      continue;
    }
    // any other write to a register forgets it
    m = /^\w+ (\w+),/.exec(t);
    if (m) reg.delete(base(m[1]));
  }
  return sends;
}

// ---- metadata ----

/** Every Objective-C class (and category) defined in the image, with ivars, properties, methods and protocols. */
export function parseObjC(m) {
  const R = reader(m);
  const sect = (n) => m.sections.find((s) => s.sectname === n);
  const list = (s) => { const out = []; if (!s) return out; for (let a = s.addr; a < s.addr + s.size; a += 8) out.push(a); return out; };
  const methods = (p, isMeta) => {
    if (!p) return [];
    const entsize = R.u32(p) & 0xfffc, count = R.u32(p + 4), out = [];
    for (let i = 0; i < count && i < 5000; i++) {
      const e = p + 8 + i * entsize;
      const imp = R.field(e + 16);
      out.push({ sel: R.ptrStr(e), types: R.ptrStr(e + 8), imp: imp.sym || null, impAddr: imp.addr || 0, cls: isMeta });
    }
    return out;
  };
  const ivars = (p) => {
    if (!p) return [];
    const entsize = R.u32(p), count = R.u32(p + 4), out = [];
    for (let i = 0; i < count && i < 5000; i++) {
      const e = p + 8 + i * entsize;
      const offPtr = R.field(e).addr;
      out.push({ name: R.ptrStr(e + 8), type: R.ptrStr(e + 16), offset: offPtr ? R.u32(offPtr) : null, align: 1 << R.u32(e + 24), size: R.u32(e + 28) });
    }
    return out;
  };
  const props = (p) => {
    if (!p) return [];
    const entsize = R.u32(p), count = R.u32(p + 4), out = [];
    for (let i = 0; i < count && i < 5000; i++) { const e = p + 8 + i * entsize; out.push({ name: R.ptrStr(e), attrs: R.ptrStr(e + 8) }); }
    return out;
  };
  const protoNames = (p) => {
    if (!p) return [];
    const n = R.u64(p), out = [];
    for (let i = 0; i < n && i < 500; i++) { const f = R.field(p + 8 + i * 8); out.push(f.addr ? R.ptrStr(f.addr + 8) : (f.sym || '?').replace(/^.*\$_/, '')); }
    return out;
  };
  const ro = (cls) => {
    const raw = R.u64(cls + 32), data = raw - (raw % 8); // (a 64-bit value: no bitwise ops)
    if (!data) return null;
    return {
      flags: R.u32(data), instanceStart: R.u32(data + 4), instanceSize: R.u32(data + 8),
      name: R.ptrStr(data + 24), methods: R.field(data + 32).addr, protocols: R.field(data + 40).addr,
      ivars: R.field(data + 48).addr, props: R.field(data + 64).addr,
    };
  };
  const classes = [];
  for (const a of list(sect('__objc_classlist'))) {
    const cls = R.field(a).addr; if (!cls) continue;
    const r = ro(cls); if (!r) continue;
    const sup = R.field(cls + 8);
    const meta = R.field(cls).addr; const mr = meta ? ro(meta) : null;
    classes.push({
      name: r.name, super: sup.sym ? stripClassSym(sup.sym) : null, root: !sup.sym && !sup.addr,
      instanceStart: r.instanceStart, instanceSize: r.instanceSize, cxxStructors: !!(r.flags & 4), arc: !!(r.flags & 0x80),
      ivars: ivars(r.ivars), properties: props(r.props), protocols: protoNames(r.protocols),
      methods: [...methods(r.methods, false), ...(mr ? methods(mr.methods, true) : [])],
    });
  }
  const categories = [];
  for (const a of list(sect('__objc_catlist'))) {
    const c = R.field(a).addr; if (!c) continue;
    const target = R.field(c + 8);
    categories.push({
      name: R.ptrStr(c), class: target.sym ? stripClassSym(target.sym) : (target.addr ? R.symAt.get(target.addr) : '?'),
      methods: [...methods(R.field(c + 16).addr, false), ...methods(R.field(c + 24).addr, true)],
      protocols: protoNames(R.field(c + 32).addr), properties: props(R.field(c + 40).addr),
    });
  }
  const protocols = [];
  for (const a of list(sect('__objc_protolist'))) {
    const p = R.field(a).addr; if (!p) continue;
    protocols.push({
      name: R.ptrStr(p + 8), protocols: protoNames(R.field(p + 16).addr),
      required: methods(R.field(p + 24).addr, false), requiredClass: methods(R.field(p + 32).addr, true),
      optional: methods(R.field(p + 40).addr, false), optionalClass: methods(R.field(p + 48).addr, true),
      properties: props(R.field(p + 56).addr),
    });
  }
  const info = sect('__objc_imageinfo');
  const flags = info ? R.u32(info.addr + 4) : 0;
  return { classes, categories, protocols, gc: !!(flags & 2), swift: (flags >> 8) & 0xff };
}

// ---- type encodings -> Objective-C declarations ----

const SIMPLE = { c: 'BOOL', C: 'unsigned char', s: 'short', S: 'unsigned short', i: 'int', I: 'unsigned int', l: 'long', L: 'unsigned long', q: 'long long', Q: 'unsigned long long', f: 'float', d: 'double', D: 'long double', B: 'bool', v: 'void', '*': 'char *', '#': 'Class', ':': 'SEL', '?': 'void *' };
const NAMED_LONG = { 'long long': 'NSInteger', 'unsigned long long': 'NSUInteger' };

/** Parse one type at s[i]; returns [ctype, next index]. */
export function decodeType(s, i = 0) {
  while ('rnNoORV'.includes(s[i])) i++; // qualifiers (const, in, out, bycopy…)
  const c = s[i];
  if (c === '@') {
    if (s[i + 1] === '"') { const e = s.indexOf('"', i + 2); const n = s.slice(i + 2, e); return [n.startsWith('<') ? `id${n}` : n + ' *', e + 1]; }
    if (s[i + 1] === '?') return ['id /* block */', i + 2];
    return ['id', i + 1];
  }
  if (c === '^') { const [t, j] = decodeType(s, i + 1); return [t.endsWith('*') ? t + '*' : t + ' *', j]; }
  if (c === '[') { let j = i + 1; while (/\d/.test(s[j])) j++; const n = s.slice(i + 1, j); const [t, k] = decodeType(s, j); return [`${t}[${n}]`, k + 1]; }
  if (c === '{' || c === '(') {
    const close = c === '{' ? '}' : ')';
    let depth = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === '{' || s[j] === '(') depth++; else if (s[j] === '}' || s[j] === ')') { depth--; if (!depth) break; } }
    const body = s.slice(i + 1, j), eq = body.indexOf('=');
    let name = eq < 0 ? body : body.slice(0, eq);
    if (name.startsWith('basic_string<char')) name = 'std::string';
    else if (/^(vector|map|unordered_map|basic_string|shared_ptr|unique_ptr)</.test(name)) name = 'std::' + name;
    return [name === '?' ? (c === '{' ? 'struct { … }' : 'union { … }') : (c === '(' ? 'union ' : '') + tidyType(name), j + 1];
  }
  if (c === 'b') { let j = i + 1; while (/\d/.test(s[j])) j++; return [`unsigned int /* :${s.slice(i + 1, j)} */`, j]; }
  const t = SIMPLE[c] || `/* ${c} */`;
  return [NAMED_LONG[t] || t, i + 1];
}

/** Readable C++ names inside encodings: std::__1::basic_string<char, …> -> std::string, allocator arguments dropped. */
export function tidyType(t) {
  let s = t.replace(/std::__1::/g, 'std::');
  s = s.replace(/std::basic_string<char(?:, std::char_traits<char>, std::allocator<char> )?>/g, 'std::string').replace(/basic_string<char(?:, std::char_traits<char>, std::allocator<char> )?>/g, 'std::string');
  for (let k = 0; k < 4; k++) s = s.replace(/, std::allocator<[^<>]*(?:<[^<>]*>)?[^<>]*> >/g, '>');
  return s;
}

/** Method encoding "v48@0:8{CGRect=…}16" -> {ret, args[]} (self and _cmd dropped). */
export function decodeMethodTypes(types) {
  const out = []; let i = 0;
  while (types && i < types.length) { const [t, j] = decodeType(types, i); out.push(t); i = j; while (/[-\d]/.test(types[i])) i++; }
  return { ret: out[0] || 'id', args: out.slice(3) };
}

export function methodDecl(m) {
  const { ret, args } = decodeMethodTypes(m.types || '');
  const parts = (m.sel || '').split(':');
  let s = `${m.cls ? '+' : '-'} (${ret})`;
  if (!args.length) s += parts[0];
  else s += parts.slice(0, args.length).map((p, k) => `${p}:(${args[k]})arg${k + 1}`).join(' ');
  return s + ';';
}

function propertyDecl(p) {
  const a = (p.attrs || '').split(','); let type = 'id'; const flags = [];
  for (const x of a) {
    if (x[0] === 'T') type = decodeType(x.slice(1))[0];
    else if (x === 'R') flags.push('readonly'); else if (x === 'C') flags.push('copy'); else if (x === '&') flags.push('retain');
    else if (x === 'N') flags.push('nonatomic'); else if (x === 'W') flags.push('weak');
    else if (x[0] === 'G') flags.push('getter=' + x.slice(1)); else if (x[0] === 'S') flags.push('setter=' + x.slice(1));
  }
  const sp = type.endsWith('*') ? '' : ' ';
  return `@property (${flags.join(', ') || 'assign'}) ${type}${sp}${p.name};`;
}

/** An @interface for one class, from the binary's metadata (ivars with their offsets as comments). */
export function interfaceFor(c) {
  const L = [];
  L.push(`@interface ${c.name}${c.super ? ' : ' + c.super : ''}${c.protocols.length ? ' <' + c.protocols.join(', ') + '>' : ''}`);
  if (c.ivars.length) {
    L.push('{');
    for (const v of c.ivars) { const t = decodeType(v.type || '?')[0]; L.push(`    ${t}${t.endsWith('*') ? '' : ' '}${v.name}; // offset ${v.offset}, size ${v.size}`); }
    L.push('}');
  }
  // hash/superclass/description/debugDescription come from <NSObject>, which every protocol adopts
  const fromNSObject = new Set(['hash', 'superclass', 'description', 'debugDescription']);
  const props = c.protocols.length ? c.properties.filter((p) => !fromNSObject.has(p.name)) : c.properties;
  const propNames = new Set(props.map((p) => p.name));
  for (const p of props) L.push(propertyDecl(p));
  const accessor = (sel) => propNames.has(sel) || (/^set[A-Z].*:$/.test(sel) && propNames.has(sel[3].toLowerCase() + sel.slice(4, -1)));
  for (const m of c.methods) if (!accessor(m.sel) && m.sel !== '.cxx_construct' && m.sel !== '.cxx_destruct') L.push(methodDecl(m));
  L.push('@end');
  return L.join('\n');
}

export function protocolFor(p) {
  const L = [`@protocol ${p.name}${p.protocols.length ? ' <' + p.protocols.join(', ') + '>' : ''}`];
  for (const x of p.properties) L.push(propertyDecl(x));
  for (const m of [...p.required, ...p.requiredClass]) L.push(methodDecl(m));
  if (p.optional.length || p.optionalClass.length) { L.push('@optional'); for (const m of [...p.optional, ...p.optionalClass]) L.push(methodDecl(m)); }
  L.push('@end');
  return L.join('\n');
}
