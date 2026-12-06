// Minimal Mach-O 64-bit parser for x86-64 dylibs and object files.
// Reads segments/sections, the symbol table, indirect symbols and section relocations.

const MH_MAGIC_64 = 0xfeedfacf;
const LC_SEGMENT_64 = 0x19, LC_SYMTAB = 0x2, LC_DYSYMTAB = 0xb, LC_ID_DYLIB = 0xd;
const LC_LOAD_DYLIB = 0xc, LC_VERSION_MIN_MACOSX = 0x24, LC_BUILD_VERSION = 0x32;

export const N_STAB = 0xe0, N_TYPE = 0x0e, N_EXT = 0x01, N_SECT = 0x0e, N_UNDF = 0x0;

// x86-64 relocation types
export const RELOC = {
  UNSIGNED: 0, SIGNED: 1, BRANCH: 2, GOT_LOAD: 3, GOT: 4, SUBTRACTOR: 5,
  SIGNED_1: 6, SIGNED_2: 7, SIGNED_4: 8, TLV: 9,
};

const cstr = (u8, off, max = 16) => {
  let e = off;
  while (e < off + max && u8[e]) e++;
  return String.fromCharCode(...u8.subarray(off, e));
};

export function parseMachO(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const magic = dv.getUint32(0, true);
  if (magic !== MH_MAGIC_64) {
    if (magic === 0xbebafeca) { // universal binary (big-endian header): use its x86-64 slice
      const n = dv.getUint32(4, false), arches = [];
      for (let i = 0; i < n; i++) {
        const o = 8 + i * 20, cpu = dv.getUint32(o, false), off = dv.getUint32(o + 8, false), size = dv.getUint32(o + 12, false);
        arches.push(cpu === 7 ? 'i386' : cpu === 0x01000007 ? 'x86_64' : cpu === 0x0100000c ? 'arm64' : 'cpu ' + cpu);
        if (cpu === 0x01000007) { const m = parseMachO(u8.subarray(off, off + size)); m.fat = { arches, sliceOffset: off }; return m; }
      }
      throw new Error('This universal binary has no x86-64 slice (it has ' + arches.join(', ') + ').');
    }
    throw new Error('Not a 64-bit Mach-O file.');
  }
  const cputype = dv.getUint32(4, true);
  if (cputype !== 0x01000007) throw new Error('Not an x86-64 Mach-O file.');
  const filetype = dv.getUint32(12, true);
  const ncmds = dv.getUint32(16, true);
  const out = {
    filetype, // 1 = object, 6 = dylib, 2 = executable
    segments: [], sections: [], symbols: [], indirect: null, dylibs: [], id: null,
    minos: null, sdk: null, u8, dv,
  };
  let off = 32;
  let symtab = null, dysymtab = null;
  for (let i = 0; i < ncmds; i++) {
    const cmd = dv.getUint32(off, true), size = dv.getUint32(off + 4, true);
    if (cmd === LC_SEGMENT_64) {
      const seg = {
        name: cstr(u8, off + 8), vmaddr: Number(dv.getBigUint64(off + 24, true)),
        vmsize: Number(dv.getBigUint64(off + 32, true)), fileoff: Number(dv.getBigUint64(off + 40, true)),
        filesize: Number(dv.getBigUint64(off + 48, true)),
      };
      out.segments.push(seg);
      const nsects = dv.getUint32(off + 64, true);
      for (let s = 0; s < nsects; s++) {
        const so = off + 72 + s * 80;
        const sect = {
          index: out.sections.length + 1, // 1-based, as n_sect uses
          sectname: cstr(u8, so), segname: cstr(u8, so + 16),
          addr: Number(dv.getBigUint64(so + 32, true)), size: Number(dv.getBigUint64(so + 40, true)),
          offset: dv.getUint32(so + 48, true), align: dv.getUint32(so + 52, true),
          reloff: dv.getUint32(so + 56, true), nreloc: dv.getUint32(so + 60, true),
          flags: dv.getUint32(so + 64, true), reserved1: dv.getUint32(so + 68, true),
          reserved2: dv.getUint32(so + 72, true),
        };
        sect.type = sect.flags & 0xff;
        out.sections.push(sect);
      }
    } else if (cmd === LC_SYMTAB) {
      symtab = { symoff: dv.getUint32(off + 8, true), nsyms: dv.getUint32(off + 12, true), stroff: dv.getUint32(off + 16, true), strsize: dv.getUint32(off + 20, true) };
    } else if (cmd === LC_DYSYMTAB) {
      dysymtab = { indirectsymoff: dv.getUint32(off + 56, true), nindirectsyms: dv.getUint32(off + 60, true) };
    } else if (cmd === 0x22 || cmd === 0x80000022) { // LC_DYLD_INFO(_ONLY)
      out.dyldInfo = {
        bind: [dv.getUint32(off + 16, true), dv.getUint32(off + 20, true)],
        weak: [dv.getUint32(off + 24, true), dv.getUint32(off + 28, true)],
        lazy: [dv.getUint32(off + 32, true), dv.getUint32(off + 36, true)],
      };
    } else if (cmd === LC_LOAD_DYLIB || cmd === LC_ID_DYLIB) {
      const name = cstr(u8, off + dv.getUint32(off + 8, true), 400);
      if (cmd === LC_ID_DYLIB) out.id = name; else out.dylibs.push(name);
    } else if (cmd === LC_VERSION_MIN_MACOSX) {
      const v = dv.getUint32(off + 8, true), s = dv.getUint32(off + 12, true);
      out.minos = `${v >> 16}.${(v >> 8) & 0xff}`; out.sdk = `${s >> 16}.${(s >> 8) & 0xff}`;
    } else if (cmd === LC_BUILD_VERSION) {
      const v = dv.getUint32(off + 12, true), s = dv.getUint32(off + 16, true);
      out.minos = `${v >> 16}.${(v >> 8) & 0xff}`; out.sdk = `${s >> 16}.${(s >> 8) & 0xff}`;
    }
    off += size;
  }
  if (symtab) {
    const td = new TextDecoder();
    for (let i = 0; i < symtab.nsyms; i++) {
      const so = symtab.symoff + i * 16;
      const strx = dv.getUint32(so, true);
      let e = symtab.stroff + strx;
      const start = e;
      while (u8[e]) e++;
      out.symbols.push({
        name: td.decode(u8.subarray(start, e)),
        type: u8[so + 4], sect: u8[so + 5], desc: dv.getUint16(so + 6, true),
        value: Number(dv.getBigUint64(so + 8, true)),
      });
    }
  }
  if (dysymtab && dysymtab.nindirectsyms) {
    out.indirect = new Uint32Array(dysymtab.nindirectsyms);
    for (let i = 0; i < dysymtab.nindirectsyms; i++) out.indirect[i] = dv.getUint32(dysymtab.indirectsymoff + i * 4, true);
  }
  return out;
}

export function sectionByName(m, segname, sectname) {
  return m.sections.find((s) => s.segname === segname && s.sectname === sectname) || null;
}

export function sectionAt(m, addr) {
  return m.sections.find((s) => addr >= s.addr && addr < s.addr + s.size) || null;
}

/** Bytes of a section (zero-fill sections return null). */
export function sectionBytes(m, s) {
  if (s.type === 0x1 /* S_ZEROFILL */ || s.type === 0xc || s.type === 0x12) return null;
  return m.u8.subarray(s.offset, s.offset + s.size);
}

/** Relocations of a section in an object file. */
export function sectionRelocs(m, s) {
  const out = [];
  for (let i = 0; i < s.nreloc; i++) {
    const o = s.reloff + i * 8;
    const address = m.dv.getInt32(o, true);
    const info = m.dv.getUint32(o + 4, true);
    out.push({
      address, // offset within the section
      symbolnum: info & 0x00ffffff,
      pcrel: (info >>> 24) & 1,
      length: (info >>> 25) & 3,
      extern: (info >>> 27) & 1,
      type: (info >>> 28) & 0xf,
    });
  }
  return out;
}

/**
 * Map of import slots (stubs, GOT, lazy pointers) -> imported symbol name, built from the
 * indirect symbol table. Each entry is {addr, size, name, kind}.
 */
export function importSlots(m) {
  const slots = new Map();
  if (!m.indirect) return slots;
  for (const s of m.sections) {
    const t = s.type;
    // S_SYMBOL_STUBS=8, S_NON_LAZY_SYMBOL_POINTERS=6, S_LAZY_SYMBOL_POINTERS=7
    if (t !== 8 && t !== 6 && t !== 7) continue;
    const entry = t === 8 ? s.reserved2 : 8;
    if (!entry) continue;
    const n = Math.floor(s.size / entry);
    for (let i = 0; i < n; i++) {
      const idx = m.indirect[s.reserved1 + i];
      if (idx === undefined) continue;
      if (idx & 0xc0000000) {
        // INDIRECT_SYMBOL_LOCAL: a GOT slot for a symbol defined in this image (e.g. a weak vtable,
        // which ld64 will not relax to lea). The slot holds the symbol's address.
        if (t === 6 && (idx & 0x80000000) && !(idx & 0x40000000)) {
          const off = s.offset + i * 8;
          if (s.offset && off + 8 <= m.u8.length) {
            const dv = new DataView(m.u8.buffer, m.u8.byteOffset + off, 8);
            slots.set(s.addr + i * entry, { local: Number(dv.getBigUint64(0, true)), kind: 'got' });
          }
        }
        continue;
      }
      const sym = m.symbols[idx];
      if (!sym) continue;
      slots.set(s.addr + i * entry, { name: sym.name, kind: t === 8 ? 'stub' : 'got' });
    }
  }
  return slots;
}

/**
 * Value-based name for a constant-pool load (movss/movsd/movaps… from read-only data), so merged
 * literals compare equal. `size` is the memory operand's size in bytes.
 */
export function literalName(sect, u8, addr, size) {
  if (!sect || sect.segname !== '__TEXT' || !/^(__literal(4|8|16)|__const)$/.test(sect.sectname)) return null;
  if (size !== 4 && size !== 8 && size !== 16) return null;
  const start = sect.offset + (addr - sect.addr);
  if (addr + size > sect.addr + sect.size) return null;
  const bytes = u8.subarray(start, start + size);
  const hexs = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pretty;
  if (size === 4) pretty = String(dv.getFloat32(0, true)) + 'f';
  else if (size === 8) pretty = String(dv.getFloat64(0, true));
  else pretty = '{' + [0, 4, 8, 12].map((o) => dv.getFloat32(o, true)).join(', ') + '}';
  return { text: 'const ' + pretty, norm: 'lit:' + hexs };
}

/**
 * Pointers dyld binds at load time (vtable slots of external base classes, typeinfo vptrs, GOT):
 * Map(address -> symbol name). Covers bind, weak-bind and lazy-bind streams.
 */
export function parseBinds(m) {
  const out = new Map();
  if (!m.dyldInfo) return out;
  const u8 = m.u8, segs = m.segments;
  for (const [kind, [off, size]] of Object.entries(m.dyldInfo)) {
    if (!size) continue;
    let p = off; const end = off + size;
    let sym = null, seg = 0, addr = 0;
    const uleb = () => { let r = 0, sh = 0, b; do { b = u8[p++]; r += (b & 0x7f) * 2 ** sh; sh += 7; } while (b & 0x80); return r; };
    const sleb = () => { let r = 0, sh = 0, b; do { b = u8[p++]; r += (b & 0x7f) * 2 ** sh; sh += 7; } while (b & 0x80); if (b & 0x40) r -= 2 ** sh; return r; };
    const bind = () => { if (sym != null) out.set(addr, sym); };
    // ADD_ADDR_ULEB is a uint64 that wraps: ld64 moves backwards by adding 2^64 - n.
    const ulebAdd = () => { let r = 0n, sh = 0n, b; do { b = u8[p++]; r |= BigInt(b & 0x7f) << sh; sh += 7n; } while (b & 0x80); r &= 0xffffffffffffffffn; return Number(r >= 0x8000000000000000n ? r - 0x10000000000000000n : r); };
    while (p < end) {
      const b = u8[p++], op = b & 0xf0, imm = b & 0x0f;
      switch (op) {
        case 0x00: if (kind !== 'lazy') p = end; break;
        case 0x10: case 0x30: break;
        case 0x20: uleb(); break;
        case 0x40: { const s0 = p; while (u8[p]) p++; sym = new TextDecoder().decode(u8.subarray(s0, p)); p++; break; }
        case 0x50: break;
        case 0x60: sleb(); break;
        case 0x70: addr = (segs[imm]?.vmaddr || 0) + uleb(); break;
        case 0x80: addr += ulebAdd(); break;
        case 0x90: bind(); addr += 8; break;
        case 0xa0: bind(); addr += 8 + ulebAdd(); break;
        case 0xb0: bind(); addr += 8 + imm * 8; break;
        case 0xc0: { const n = uleb(), skip = uleb(); for (let i = 0; i < n; i++) { bind(); addr += 8 + skip; } break; }
        default: p = end;
      }
    }
  }
  return out;
}
