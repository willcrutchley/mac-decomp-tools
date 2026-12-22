// A compiled object file (.o): functions, relocations, and disassembly symbolised the same way as the target,
// including the linker's GOT-load relaxation so the two sides are comparable.
import { parseMachO, sectionBytes, sectionRelocs, sectionAt, literalName, RELOC, N_STAB, N_TYPE, N_SECT, N_EXT } from './macho.js';
import { disasm, trimPadding } from './x86.js';
import { reader, objcRef, annotateSends } from './objc.js';

const quote = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + '…' : s);

export class ObjectFile {
  constructor(u8) {
    this.m = parseMachO(u8);
    const m = this.m;
    this.relocs = new Map(); // section index -> sorted relocs
    for (const s of m.sections) if (s.nreloc) this.relocs.set(s.index, sectionRelocs(m, s).sort((a, b) => a.address - b.address));
    const defined = [];
    for (const s of m.symbols) {
      if (s.type & N_STAB) continue;
      if ((s.type & N_TYPE) !== N_SECT || !s.name) continue;
      defined.push({ name: s.name, addr: s.value, sect: s.sect, ext: !!(s.type & N_EXT) });
    }
    defined.sort((a, b) => a.addr - b.addr);
    this.defined = defined;
    // Functions: defined symbols in code sections (S_ATTR_PURE_INSTRUCTIONS / SOME_INSTRUCTIONS).
    this.functions = [];
    for (const sect of m.sections) {
      if (!(sect.flags & 0x80000400)) continue;
      const syms = defined.filter((d) => d.sect === sect.index && !/^(L|l)/.test(d.name));
      for (let i = 0; i < syms.length; i++) {
        const end = i + 1 < syms.length ? syms[i + 1].addr : sect.addr + sect.size;
        this.functions.push({ name: syms[i].name, addr: syms[i].addr, size: end - syms[i].addr, sect });
      }
    }
  }

  objc() { return this._objc || (this._objc = reader(this.m, { relocs: this.relocs })); }

  functionByName(name) {
    return this.functions.find((f) => f.name === name) || null;
  }

  stringAt(addr) {
    for (const s of this.m.sections) {
      if (s.sectname !== '__cstring' || addr < s.addr || addr >= s.addr + s.size) continue;
      const u8 = this.m.u8, start = s.offset + (addr - s.addr);
      let e = start;
      while (e < s.offset + s.size && u8[e]) e++;
      return new TextDecoder().decode(u8.subarray(start, e));
    }
    return null;
  }

  localSymbolAt(addr) {
    let best = null;
    for (const d of this.defined) {
      if (d.addr > addr) break;
      best = d;
    }
    if (!best) return null;
    const sect = this.m.sections[best.sect - 1];
    if (!sect || addr >= sect.addr + sect.size) return null;
    return { name: best.name, off: addr - best.addr };
  }

  /**
   * Disassemble a function. `target` (a Target) decides how GOT loads are written: ld64 rewrites
   * `mov reg, [rip+sym@GOTPCREL]` to `lea reg, [rip+sym]` when sym is defined in the linked image.
   */
  disasm(fn, target = null) {
    const sect = fn.sect;
    const relocs = this.relocs.get(sect.index) || [];
    const fnOff = fn.addr - sect.addr;
    // Assembly sources define local labels as symbols, which split functions differently from the
    // linked image (where only some survive). When the target has this function, use its extent.
    let size = fn.size;
    const tf = target?.fnByName?.get(fn.name);
    if (tf && tf.size > size) {
      // …but never into the next global function: a shorter compile (a tail call where the target calls) is a real difference
      const nextExt = this.defined.find((d) => d.sect === sect.index && d.addr > fn.addr && d.ext);
      size = Math.min(tf.size, sect.size - fnOff, nextExt ? nextExt.addr - fn.addr : Infinity);
    }
    const bytes = this.m.u8.subarray(sect.offset + fnOff, sect.offset + fnOff + size);
    const relocFor = (off, len) => {
      const lo = fnOff + off, hi = lo + len;
      for (const r of relocs) {
        if (r.address >= hi) break;
        if (r.address >= lo && r.type !== RELOC.SUBTRACTOR) return r;
      }
      return null;
    };
    // Name an object symbol (+addend) the way the linked image names that address, so aliases,
    // nearer local labels and constant-pool rules come out identical on both sides.
    const viaTarget = (name, add, memSize) => {
      if (!target) return null;
      const d = target.byName.get(name);
      if (!d || target.importNames.has(name)) return null;
      return target.resolveAddr(d.addr + add, memSize);
    };
    const resolve = ({ kind, target: t, off, len, relocOnly, memSize }) => {
      const r = relocFor(off, len);
      if (relocOnly && !(r && r.extern)) return null;
      if (r && r.extern) {
        const sym = this.m.symbols[r.symbolnum];
        const name = sym?.name || '?';
        // Local string labels (L_.str12) referenced through a symbol (older clangs): compare the text.
        if (sym && (sym.type & N_TYPE) === N_SECT) {
          const str = this.stringAt(sym.value + (r.type === RELOC.SIGNED ? this.m.dv.getInt32(sect.offset + r.address, true) + ((fnOff + off + len) - (r.address + 4)) : 0));
          if (str != null) return { text: quote(str), norm: 'str:' + str };
        }
        // Objective-C data reached through a private symbol (l__unnamed_cfstring_, protocol refs).
        if (kind === 'mem' && sym && (sym.type & N_TYPE) === N_SECT) {
          const add = r.type === RELOC.SIGNED ? this.m.dv.getInt32(sect.offset + r.address, true) + ((fnOff + off + len) - (r.address + 4)) : 0;
          const oc = objcRef(this.objc(), sym.value + add); if (oc) return oc;
        }
        // Constant-pool labels (LCPI…) referenced by symbol: compare by value, like the linked image.
        if (kind === 'mem' && sym && (sym.type & N_TYPE) === N_SECT) {
          const ps = this.m.sections[sym.sect - 1];
          // A table used in pieces is one label plus an offset: read the piece, not the start of the table.
          const signed = r.type === RELOC.SIGNED || r.type === RELOC.SIGNED_1 || r.type === RELOC.SIGNED_2 || r.type === RELOC.SIGNED_4;
          const add = signed ? this.m.dv.getInt32(sect.offset + r.address, true) + ((fnOff + off + len) - (r.address + 4)) : 0;
          const lit = literalName(ps, this.m.u8, sym.value + add, memSize);
          if (lit) return lit;
          if (/^LCPI/.test(name) || /^__literal/.test(ps?.sectname || '')) return { text: name, norm: 'constpool' };
        }
        if (r.type === RELOC.GOT_LOAD || r.type === RELOC.GOT) {
          if (target && target._localSlotsPending) target._resolveLocalSlots();
          const definedInImage = target ? (target.byName.has(name) && !target.importNames.has(name) && !(target.weakNames?.has(name) && target.gotNames?.has(name))) : false;
          if (r.type === RELOC.GOT_LOAD && definedInImage) {
            const v = viaTarget(name, 0, 0); const cn = v?.norm || name;
            return { text: v?.text || name, norm: cn, got: name, rewrite: (norm) => norm.replace(/^mov (\w+), (?:qword ptr )?\[rip\+/, 'lea $1, [rip+') };
          }
          return { text: `GOT(${name})`, norm: `GOT(${name})` };
        }
        // A thread-local's descriptor: ld64 relaxes `mov reg, [rip+x@TLVP]` to `lea reg, [rip+x]` when x is in the image
        if (r.type === RELOC.TLV && target && target.byName.has(name) && !target.importNames.has(name)) {
          const v = viaTarget(name, 0, 0);
          return { text: v?.text || name, norm: v?.norm || name, rewrite: (norm) => norm.replace(/^mov (\w+), (?:qword ptr )?\[rip\+/, 'lea $1, [rip+') };
        }
        if (kind !== 'branch' && /^(l_|L_|___unnamed_|l\.)/.test(name)) return { text: name, norm: '{anon}' };
        // Branch into the middle of another function (hand-written asm): the addend is in the field.
        if (kind === 'branch' && r.type === RELOC.BRANCH) {
          const add = this.m.dv.getInt32(sect.offset + r.address, true) + ((fnOff + off + len) - (r.address + 4));
          if (add > 0) { const v = viaTarget(name, add, 0); if (v) return v; const n = `${name}+0x${add.toString(16)}`; return { text: n, norm: n }; }
        }
        // Data references with an addend (sym+4, array[i] with constant i): the addend sits in the field.
        if (kind === 'mem' && (r.type === RELOC.SIGNED || r.type === RELOC.SIGNED_1 || r.type === RELOC.SIGNED_2 || r.type === RELOC.SIGNED_4)) {
          // the field holds the addend minus the bytes that follow it (SIGNED_1/2/4: an imm8/16/32)
          const add = this.m.dv.getInt32(sect.offset + r.address, true) + (r.type === RELOC.SIGNED_1 ? 1 : r.type === RELOC.SIGNED_2 ? 2 : r.type === RELOC.SIGNED_4 ? 4 : (fnOff + off + len) - (r.address + 4));
          if (add > 0) { const v = viaTarget(name, add, memSize); if (v) return v; const n = `${name}+0x${add.toString(16)}`; return { text: n, norm: n }; }
        }
        // A call to a weak (inline or implicit) complete-object destructor: the image may call the
        // identical base-object one instead, and report() then accepts that name.
        const weakDtor = kind === 'branch' && /D1Ev$/.test(name) && sym && (sym.type & N_TYPE) === N_SECT && (sym.desc & 0x80) !== 0;
        { const v = viaTarget(name, 0, kind === 'mem' ? memSize : 0); if (v) return weakDtor ? { ...v, weakDtor } : v; }
        return { text: name, norm: name, ...(weakDtor ? { weakDtor } : {}) };
      }
      // Non-extern: the operand already points at a section address inside this object.
      const s = this.stringAt(t);
      if (s != null) return { text: quote(s), norm: 'str:' + s };
      if (kind === 'mem') { const oc = objcRef(this.objc(), t); if (oc) return oc; }
      const ps = sectionAt(this.m, t);
      const lit = literalName(ps, this.m.u8, t, memSize);
      if (lit) return lit;
      const sym = this.localSymbolAt(t);
      if (sym && !/^(l_|L_|LCPI|___unnamed_|l\.|L)/.test(sym.name)) { const v = viaTarget(sym.name, sym.off, kind === 'mem' ? memSize : 0); if (v) return v; }
      if (ps && ps.segname === '__TEXT' && /^(__literal(4|8|16)|__const)$/.test(ps.sectname) && (!sym || sym.off || /^LCPI/.test(sym.name))) {
        return { text: sym ? sym.name + (sym.off ? '+0x' + sym.off.toString(16) : '') : ps.sectname, norm: 'constpool' };
      }
      if (sym) {
        const n = sym.off ? `${sym.name}+0x${sym.off.toString(16)}` : sym.name;
        // Private data (switch tables, anonymous constants) loses its name when linked: the binary
        // shows whatever symbol precedes it. Mark it so the diff can pair it with the target operand.
        if (kind !== 'branch' && /^(l_|L_|___unnamed_|l\.)/.test(sym.name) && ps && ps.sectname !== '__text') return { text: n, norm: '{anon}' };
        return { text: n, norm: n };
      }
      return kind === 'branch' ? { text: '?', norm: '?' } : null;
    };
    const out = trimPadding(disasm(bytes, fn.addr, { fnStart: fn.addr, fnEnd: fn.addr + size, resolve }));
    out.sends = annotateSends(out);
    return out;
  }
}
