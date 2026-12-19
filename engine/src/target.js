// The original binary: functions, symbols, imports, strings, and symbolised disassembly.
import { parseMachO, sectionByName, sectionAt, sectionBytes, importSlots, literalName, N_STAB, N_TYPE, N_SECT, N_EXT } from './macho.js';
import { disasm, trimPadding } from './x86.js';
import { reader, objcRef, annotateSends, parseObjC } from './objc.js';

const quote = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + '…' : s);

export class Target {
  constructor(u8) {
    this.m = parseMachO(u8);
    const m = this.m;
    this.text = sectionByName(m, '__TEXT', '__text');
    if (!this.text) throw new Error('No __TEXT,__text section.');
    this.cstring = sectionByName(m, '__TEXT', '__cstring');
    this.slots = importSlots(m);
    this._localSlotsPending = true;

    // Defined symbols, sorted by address (functions and data).
    const defined = [];
    for (const s of m.symbols) {
      if (s.type & N_STAB) continue;
      if ((s.type & N_TYPE) !== N_SECT || !s.name) continue;
      defined.push({ name: s.name, addr: s.value, sect: s.sect, ext: !!(s.type & N_EXT), weak: !!(s.desc & 0x80) });
    }
    defined.sort((a, b) => a.addr - b.addr || (b.ext - a.ext));
    this.defined = defined;
    this.weakNames = new Set(defined.filter((d) => d.weak).map((d) => d.name));
    this.byName = new Map();
    for (const d of defined) if (!this.byName.has(d.name)) this.byName.set(d.name, d);

    // Functions = defined symbols in __text, de-duplicated by address (aliases kept).
    const tIdx = this.text.index, tEnd = this.text.addr + this.text.size;
    const fns = [];
    for (const d of defined) {
      if (d.sect !== tIdx) continue;
      const last = fns[fns.length - 1];
      if (last && last.addr === d.addr) { (last.aliases ||= []).push(d.name); continue; }
      fns.push({ name: d.name, addr: d.addr, size: 0, ext: d.ext });
    }
    for (let i = 0; i < fns.length; i++) fns[i].size = (i + 1 < fns.length ? fns[i + 1].addr : tEnd) - fns[i].addr;
    this.functions = fns;
    this.fnByName = new Map();
    fns.forEach((f, i) => {
      f.index = i;
      this.fnByName.set(f.name, f);
      for (const a of f.aliases || []) this.fnByName.set(a, f);
    });
    this.importNames = new Set([...this.slots.values()].map((s) => s.name));
    this.demangled = null; // filled by setDemangled()
  }

  info() {
    const m = this.m;
    return {
      kind: m.filetype === 6 ? 'dylib' : m.filetype === 2 ? 'executable' : 'Mach-O ' + m.filetype,
      id: m.id, minos: m.minos, sdk: m.sdk, dylibs: m.dylibs,
      textSize: this.text.size, functions: this.functions.length, imports: this.importNames.size,
    };
  }

  setDemangled(list) {
    this.demangled = list;
    this.functions.forEach((f, i) => { f.pretty = list[i] || f.name; });
  }

  pretty(name) {
    const f = this.fnByName.get(name);
    return f?.pretty || this.importPretty?.get(name) || name;
  }

  /** Function containing addr (binary search). */
  functionAt(addr) {
    const a = this.functions;
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].addr <= addr) lo = mid + 1; else hi = mid - 1;
    }
    const f = a[hi];
    return f && addr < f.addr + f.size ? f : null;
  }

  /** Closest defined symbol at or before addr within its section. */
  symbolAt(addr) {
    const a = this.defined;
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].addr <= addr) lo = mid + 1; else hi = mid - 1;
    }
    const s = a[hi];
    if (!s) return null;
    const sect = sectionAt(this.m, addr);
    if (!sect || sect.index !== s.sect) return null;
    return { name: s.name, off: addr - s.addr };
  }

  cstringAt(addr) {
    const c = this.cstring;
    if (!c || addr < c.addr || addr >= c.addr + c.size) return null;
    const u8 = this.m.u8, start = c.offset + (addr - c.addr);
    let e = start;
    while (e < c.offset + c.size && u8[e]) e++;
    return new TextDecoder().decode(u8.subarray(start, e));
  }

  /** Name the GOT slots that point inside this image (weak definitions such as libc++ vtables). */
  _resolveLocalSlots() {
    this._localSlotsPending = false;
    this.gotNames = new Set();
    for (const [a, sl] of this.slots) {
      if (sl.local === undefined) { if (sl.kind === 'got') this.gotNames.add(sl.name); continue; }
      const sym = this.symbolAt(sl.local);
      if (sym && !sym.off) { sl.name = sym.name; this.gotNames.add(sym.name); } else this.slots.delete(a);
    }
  }

  /** Name an address for display ({text}) and for comparison ({norm}). */
  resolveAddr(t, memSize = 0) {
    const textSeg = this.m.segments.find((g) => g.name === '__TEXT');
    if (textSeg && t === textSeg.vmaddr && this.m.filetype === 6) return { text: '___dso_handle', norm: '___dso_handle' };
    if (this._localSlotsPending) this._resolveLocalSlots();
    const slot = this.slots.get(t);
    if (slot) return slot.kind === 'stub' ? { text: slot.name, norm: slot.name, import: true } : { text: `GOT(${slot.name})`, norm: `GOT(${slot.name})`, import: true };
    const s = this.cstringAt(t);
    if (s != null) return { text: quote(s), norm: 'str:' + s };
    const oc = objcRef(this.objcReader || (this.objcReader = reader(this.m)), t);
    if (oc) return oc;
    const lit = literalName(sectionAt(this.m, t), this.m.u8, t, memSize);
    if (lit) return lit;
    const sect = sectionAt(this.m, t);
    const sym = this.symbolAt(t);
    // Unnamed constant-pool data (a table addressed with lea): only "some constant" is comparable.
    if (sect && sect.segname === '__TEXT' && sect.sectname === '__const' && (!sym || sym.off)) {
      return { text: sym ? `${sym.name}+0x${sym.off.toString(16)}` : `__const+0x${(t - sect.addr).toString(16)}`, norm: 'constpool' };
    }
    if (sym) {
      const n = sym.off ? `${sym.name}+0x${sym.off.toString(16)}` : sym.name;
      return { text: n, norm: n };
    }
    if (sect) {
      const n = `${sect.sectname}+0x${(t - sect.addr).toString(16)}`;
      return { text: n, norm: n };
    }
    return null;
  }

  /** Objective-C classes, categories and protocols defined in this image (parsed once). */
  objc() { return this._objcMeta || (this._objcMeta = parseObjC(this.m)); }

  /** Functions that send a selector (from the cross-reference index). */
  senders(sel) { return (this.xrefs?.callers?.['sel:' + sel] || []).map((k) => this.functions[k]); }

  bytesOf(fn) {
    const off = this.text.offset + (fn.addr - this.text.addr);
    return this.m.u8.subarray(off, off + fn.size);
  }

  disasm(fn) {
    // a small cache: screens and the harness look at the same few functions again and again
    const c = (this._dcache ||= new Map()); const hit = c.get(fn);
    if (hit) { c.delete(fn); c.set(fn, hit); return hit; }
    const out = this._disasm(fn); c.set(fn, out); if (c.size > 256) c.delete(c.keys().next().value);
    return out;
  }
  _disasm(fn) {
    const ins = disasm(this.bytesOf(fn), fn.addr, {
      fnStart: fn.addr, fnEnd: fn.addr + fn.size,
      resolve: ({ target, relocOnly, memSize }) => (relocOnly ? null : this.resolveAddr(target, memSize)),
    });
    const out = trimPadding(ins);
    out.sends = annotateSends(out);
    return out;
  }

  /** Find functions by exact name, address, or a case-insensitive regex over demangled names. */
  find(query, limit = 40) {
    const q = String(query).trim();
    if (/^0x[0-9a-f]+$/i.test(q)) {
      const f = this.functionAt(parseInt(q, 16));
      return f ? [f] : [];
    }
    if (this.fnByName.has(q)) return [this.fnByName.get(q)];
    if (this.fnByName.has('_' + q)) return [this.fnByName.get('_' + q)];
    if (!this.prettyMap) {
      this.prettyMap = new Map();
      for (const f of this.functions) if (f.pretty && !this.prettyMap.has(f.pretty)) this.prettyMap.set(f.pretty, f);
    }
    if (this.prettyMap.has(q)) return [this.prettyMap.get(q)];
    // names without parameters, without the game namespace, and their last two parts: one map, built once
    if (!this.shortMap) {
      this.shortMap = new Map(); const add = (k, f) => { let a = this.shortMap.get(k); if (!a) this.shortMap.set(k, (a = [])); if (a[a.length - 1] !== f) a.push(f); };
      for (const f of this.functions) { if (!f.pretty) continue; const s = f.pretty.replace(/\(.*$/, ''); add(s, f); const n = s.replace(/^turbulenz::boundless::/, ''); if (n !== s) add(n, f); const parts = n.split('::'); if (parts.length > 2) add(parts.slice(-2).join('::'), f); }
    }
    if (!/[*?[\]()|^$\\]/.test(q) && this.shortMap.has(q)) return this.shortMap.get(q).slice(0, limit);
    // Signatures contain regex metacharacters; treat anything with ( or :: as literal text.
    const literal = /[()]|::|[<>]/.test(q);
    let re;
    try { re = literal ? null : new RegExp(q, 'i'); } catch { re = null; }
    if (!re) re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const out = [];
    for (const f of this.functions) {
      if (re.test(f.pretty || f.name) || re.test(f.name)) { out.push(f); if (out.length >= limit) break; }
    }
    return out;
  }

  /** Resolve one function from a user/model reference; throws a helpful error otherwise. */
  resolveFunction(ref) {
    const hits = this.find(ref, 40);
    if (hits.length === 1) return hits[0];
    const exact = hits.find((f) => f.pretty === ref || f.name === ref || f.pretty?.startsWith(ref + '('));
    if (exact) return exact;
    // "Class::method" without the namespace: the one function whose name ends with it, not its lambdas
    const tail = hits.filter((f) => f.pretty && (f.pretty.includes('::' + ref + '(') || f.pretty.replace(/\(.*$/, '').endsWith('::' + ref)) && !/^std::/.test(f.pretty));
    if (tail.length === 1) return tail[0];
    if (!hits.length) throw new Error(`No function matches "${ref}".`);
    throw new Error(`"${ref}" matches several functions; use the mangled name or address:\n` + hits.slice(0, 6).map((f) => `  ${f.name}  0x${f.addr.toString(16)}  ${f.pretty || ''}`).join('\n') + (hits.length > 6 ? `\n  … ${hits.length - 6} more` : ''));
  }

  /** Callers (from a full scan, built lazily) and callees of a function. */
  callees(fn) {
    const out = new Map();
    for (const i of this.disasm(fn)) {
      if (/^(call|jmp)\b/.test(i.text) && i.ref) out.set(i.ref.norm, (out.get(i.ref.norm) || 0) + 1);
    }
    return [...out.entries()].map(([name, n]) => ({ name, n }));
  }

  /** Scan every function once and index call sites and string references (slow: run once, then cache). */
  buildXrefs(onProgress) {
    const callers = new Map(), strings = new Map();
    const fns = this.functions;
    for (let k = 0; k < fns.length; k++) {
      const fn = fns[k];
      for (const i of this.disasm(fn)) {
        if (!i.ref) continue;
        const n = i.ref.norm;
        if (n.startsWith('str:')) {
          const s = n.slice(4);
          if (!strings.has(s)) strings.set(s, []);
          strings.get(s).push(k);
        } else if (n.startsWith('sel:') || /^(call|jmp)\b/.test(i.text)) {
          if (!callers.has(n)) callers.set(n, new Set());
          callers.get(n).add(k);
        }
      }
      if (onProgress && k % 2000 === 0) onProgress(k / fns.length);
    }
    const c = {};
    for (const [n, s] of callers) c[n] = [...s];
    const st = {};
    for (const [n, s] of strings) st[n] = [...new Set(s)];
    this.xrefs = { callers: c, strings: st };
    return this.xrefs;
  }
}
