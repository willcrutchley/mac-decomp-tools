#!/usr/bin/env node
// Built from cli/mdt.src.mjs by esbuild: one file, no dependencies. node mdt.mjs help

// ../cli/mdt.src.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto2 from "node:crypto";
import zlib from "node:zlib";

// ../engine/src/macho.js
var MH_MAGIC_64 = 4277009103;
var LC_SEGMENT_64 = 25;
var LC_SYMTAB = 2;
var LC_DYSYMTAB = 11;
var LC_ID_DYLIB = 13;
var LC_LOAD_DYLIB = 12;
var LC_VERSION_MIN_MACOSX = 36;
var LC_BUILD_VERSION = 50;
var N_STAB = 224;
var N_TYPE = 14;
var N_EXT = 1;
var N_SECT = 14;
var RELOC = {
  UNSIGNED: 0,
  SIGNED: 1,
  BRANCH: 2,
  GOT_LOAD: 3,
  GOT: 4,
  SUBTRACTOR: 5,
  SIGNED_1: 6,
  SIGNED_2: 7,
  SIGNED_4: 8,
  TLV: 9
};
var cstr = (u8, off, max = 16) => {
  let e = off;
  while (e < off + max && u8[e]) e++;
  return String.fromCharCode(...u8.subarray(off, e));
};
function parseMachO(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const magic = dv.getUint32(0, true);
  if (magic !== MH_MAGIC_64) {
    if (magic === 3199925962) {
      const n = dv.getUint32(4, false), arches = [];
      for (let i = 0; i < n; i++) {
        const o = 8 + i * 20, cpu = dv.getUint32(o, false), off2 = dv.getUint32(o + 8, false), size = dv.getUint32(o + 12, false);
        arches.push(cpu === 7 ? "i386" : cpu === 16777223 ? "x86_64" : cpu === 16777228 ? "arm64" : "cpu " + cpu);
        if (cpu === 16777223) {
          const m = parseMachO(u8.subarray(off2, off2 + size));
          m.fat = { arches, sliceOffset: off2 };
          return m;
        }
      }
      throw new Error("This universal binary has no x86-64 slice (it has " + arches.join(", ") + ").");
    }
    throw new Error("Not a 64-bit Mach-O file.");
  }
  const cputype = dv.getUint32(4, true);
  if (cputype !== 16777223) throw new Error("Not an x86-64 Mach-O file.");
  const filetype = dv.getUint32(12, true);
  const ncmds = dv.getUint32(16, true);
  const out = {
    filetype,
    // 1 = object, 6 = dylib, 2 = executable
    segments: [],
    sections: [],
    symbols: [],
    indirect: null,
    dylibs: [],
    id: null,
    minos: null,
    sdk: null,
    u8,
    dv
  };
  let off = 32;
  let symtab = null, dysymtab = null;
  for (let i = 0; i < ncmds; i++) {
    const cmd2 = dv.getUint32(off, true), size = dv.getUint32(off + 4, true);
    if (cmd2 === LC_SEGMENT_64) {
      const seg = {
        name: cstr(u8, off + 8),
        vmaddr: Number(dv.getBigUint64(off + 24, true)),
        vmsize: Number(dv.getBigUint64(off + 32, true)),
        fileoff: Number(dv.getBigUint64(off + 40, true)),
        filesize: Number(dv.getBigUint64(off + 48, true))
      };
      out.segments.push(seg);
      const nsects = dv.getUint32(off + 64, true);
      for (let s = 0; s < nsects; s++) {
        const so = off + 72 + s * 80;
        const sect = {
          index: out.sections.length + 1,
          // 1-based, as n_sect uses
          sectname: cstr(u8, so),
          segname: cstr(u8, so + 16),
          addr: Number(dv.getBigUint64(so + 32, true)),
          size: Number(dv.getBigUint64(so + 40, true)),
          offset: dv.getUint32(so + 48, true),
          align: dv.getUint32(so + 52, true),
          reloff: dv.getUint32(so + 56, true),
          nreloc: dv.getUint32(so + 60, true),
          flags: dv.getUint32(so + 64, true),
          reserved1: dv.getUint32(so + 68, true),
          reserved2: dv.getUint32(so + 72, true)
        };
        sect.type = sect.flags & 255;
        out.sections.push(sect);
      }
    } else if (cmd2 === LC_SYMTAB) {
      symtab = { symoff: dv.getUint32(off + 8, true), nsyms: dv.getUint32(off + 12, true), stroff: dv.getUint32(off + 16, true), strsize: dv.getUint32(off + 20, true) };
    } else if (cmd2 === LC_DYSYMTAB) {
      dysymtab = { indirectsymoff: dv.getUint32(off + 56, true), nindirectsyms: dv.getUint32(off + 60, true) };
    } else if (cmd2 === 34 || cmd2 === 2147483682) {
      out.dyldInfo = {
        bind: [dv.getUint32(off + 16, true), dv.getUint32(off + 20, true)],
        weak: [dv.getUint32(off + 24, true), dv.getUint32(off + 28, true)],
        lazy: [dv.getUint32(off + 32, true), dv.getUint32(off + 36, true)]
      };
    } else if (cmd2 === LC_LOAD_DYLIB || cmd2 === LC_ID_DYLIB) {
      const name = cstr(u8, off + dv.getUint32(off + 8, true), 400);
      if (cmd2 === LC_ID_DYLIB) out.id = name;
      else out.dylibs.push(name);
    } else if (cmd2 === LC_VERSION_MIN_MACOSX) {
      const v = dv.getUint32(off + 8, true), s = dv.getUint32(off + 12, true);
      out.minos = `${v >> 16}.${v >> 8 & 255}`;
      out.sdk = `${s >> 16}.${s >> 8 & 255}`;
    } else if (cmd2 === LC_BUILD_VERSION) {
      const v = dv.getUint32(off + 12, true), s = dv.getUint32(off + 16, true);
      out.minos = `${v >> 16}.${v >> 8 & 255}`;
      out.sdk = `${s >> 16}.${s >> 8 & 255}`;
    }
    off += size;
  }
  if (symtab) {
    const td2 = new TextDecoder();
    for (let i = 0; i < symtab.nsyms; i++) {
      const so = symtab.symoff + i * 16;
      const strx = dv.getUint32(so, true);
      let e = symtab.stroff + strx;
      const start = e;
      while (u8[e]) e++;
      out.symbols.push({
        name: td2.decode(u8.subarray(start, e)),
        type: u8[so + 4],
        sect: u8[so + 5],
        desc: dv.getUint16(so + 6, true),
        value: Number(dv.getBigUint64(so + 8, true))
      });
    }
  }
  if (dysymtab && dysymtab.nindirectsyms) {
    out.indirect = new Uint32Array(dysymtab.nindirectsyms);
    for (let i = 0; i < dysymtab.nindirectsyms; i++) out.indirect[i] = dv.getUint32(dysymtab.indirectsymoff + i * 4, true);
  }
  return out;
}
function sectionByName(m, segname, sectname) {
  return m.sections.find((s) => s.segname === segname && s.sectname === sectname) || null;
}
function sectionAt(m, addr) {
  return m.sections.find((s) => addr >= s.addr && addr < s.addr + s.size) || null;
}
function sectionRelocs(m, s) {
  const out = [];
  for (let i = 0; i < s.nreloc; i++) {
    const o = s.reloff + i * 8;
    const address = m.dv.getInt32(o, true);
    const info = m.dv.getUint32(o + 4, true);
    out.push({
      address,
      // offset within the section
      symbolnum: info & 16777215,
      pcrel: info >>> 24 & 1,
      length: info >>> 25 & 3,
      extern: info >>> 27 & 1,
      type: info >>> 28 & 15
    });
  }
  return out;
}
function importSlots(m) {
  const slots = /* @__PURE__ */ new Map();
  if (!m.indirect) return slots;
  for (const s of m.sections) {
    const t = s.type;
    if (t !== 8 && t !== 6 && t !== 7) continue;
    const entry = t === 8 ? s.reserved2 : 8;
    if (!entry) continue;
    const n = Math.floor(s.size / entry);
    for (let i = 0; i < n; i++) {
      const idx = m.indirect[s.reserved1 + i];
      if (idx === void 0) continue;
      if (idx & 3221225472) {
        if (t === 6 && idx & 2147483648 && !(idx & 1073741824)) {
          const off = s.offset + i * 8;
          if (s.offset && off + 8 <= m.u8.length) {
            const dv = new DataView(m.u8.buffer, m.u8.byteOffset + off, 8);
            slots.set(s.addr + i * entry, { local: Number(dv.getBigUint64(0, true)), kind: "got" });
          }
        }
        continue;
      }
      const sym = m.symbols[idx];
      if (!sym) continue;
      slots.set(s.addr + i * entry, { name: sym.name, kind: t === 8 ? "stub" : "got" });
    }
  }
  return slots;
}
function literalName(sect, u8, addr, size) {
  if (!sect || sect.segname !== "__TEXT" || !/^(__literal(4|8|16)|__const)$/.test(sect.sectname)) return null;
  if (size !== 4 && size !== 8 && size !== 16) return null;
  const start = sect.offset + (addr - sect.addr);
  if (addr + size > sect.addr + sect.size) return null;
  const bytes = u8.subarray(start, start + size);
  const hexs = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pretty;
  if (size === 4) pretty = String(dv.getFloat32(0, true)) + "f";
  else if (size === 8) pretty = String(dv.getFloat64(0, true));
  else pretty = "{" + [0, 4, 8, 12].map((o) => dv.getFloat32(o, true)).join(", ") + "}";
  return { text: "const " + pretty, norm: "lit:" + hexs };
}
function parseBinds(m) {
  const out = /* @__PURE__ */ new Map();
  if (!m.dyldInfo) return out;
  const u8 = m.u8, segs = m.segments;
  for (const [kind, [off, size]] of Object.entries(m.dyldInfo)) {
    if (!size) continue;
    let p = off;
    const end = off + size;
    let sym = null, seg = 0, addr = 0;
    const uleb = () => {
      let r = 0, sh = 0, b;
      do {
        b = u8[p++];
        r += (b & 127) * 2 ** sh;
        sh += 7;
      } while (b & 128);
      return r;
    };
    const sleb = () => {
      let r = 0, sh = 0, b;
      do {
        b = u8[p++];
        r += (b & 127) * 2 ** sh;
        sh += 7;
      } while (b & 128);
      if (b & 64) r -= 2 ** sh;
      return r;
    };
    const bind = () => {
      if (sym != null) out.set(addr, sym);
    };
    const ulebAdd = () => {
      let r = 0n, sh = 0n, b;
      do {
        b = u8[p++];
        r |= BigInt(b & 127) << sh;
        sh += 7n;
      } while (b & 128);
      r &= 0xffffffffffffffffn;
      return Number(r >= 0x8000000000000000n ? r - 0x10000000000000000n : r);
    };
    while (p < end) {
      const b = u8[p++], op = b & 240, imm = b & 15;
      switch (op) {
        case 0:
          if (kind !== "lazy") p = end;
          break;
        case 16:
        case 48:
          break;
        case 32:
          uleb();
          break;
        case 64: {
          const s0 = p;
          while (u8[p]) p++;
          sym = new TextDecoder().decode(u8.subarray(s0, p));
          p++;
          break;
        }
        case 80:
          break;
        case 96:
          sleb();
          break;
        case 112:
          addr = (segs[imm]?.vmaddr || 0) + uleb();
          break;
        case 128:
          addr += ulebAdd();
          break;
        case 144:
          bind();
          addr += 8;
          break;
        case 160:
          bind();
          addr += 8 + ulebAdd();
          break;
        case 176:
          bind();
          addr += 8 + imm * 8;
          break;
        case 192: {
          const n = uleb(), skip = uleb();
          for (let i = 0; i < n; i++) {
            bind();
            addr += 8 + skip;
          }
          break;
        }
        default:
          p = end;
      }
    }
  }
  return out;
}

// ../engine/vendor/iced_x86.mjs
var BlockEncoder = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    BlockEncoderFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_blockencoder_free(ptr, 0);
  }
  /**
   * Adds an instruction that will be encoded when [`encode()`] is called.
   * The input `instruction` can be a decoded instruction or an instruction
   * created by the user, eg. `Instruction.with*()` constructor methods.
   *
   * [`encode()`]: #method.encode
   *
   * # Arguments
   *
   * * `instruction`: Next instruction to encode
   * @param {Instruction} instruction
   */
  add(instruction) {
    _assertClass(instruction, Instruction);
    wasm.blockencoder_add(this.__wbg_ptr, instruction.__wbg_ptr);
  }
  /**
   * Encodes all instructions added by [`add()`] and returns the encoded bytes
   *
   * [`add()`]: #method.add
   *
   * # Arguments
   *
   * * `rip`: Base IP of all encoded instructions
   * @param {bigint} rip
   * @returns {Uint8Array}
   */
  encode(rip) {
    const ret = wasm.blockencoder_encode(this.__wbg_ptr, rip);
    if (ret[3]) {
      throw takeFromExternrefTable0(ret[2]);
    }
    var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v1;
  }
  /**
   * Constructor
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32, or 64
   * * `options`: Encoder options ([`BlockEncoderOptions`])
   *
   * [`BlockEncoderOptions`]: enum.BlockEncoderOptions.html
   * @param {number} bitness
   * @param {number} options
   */
  constructor(bitness, options) {
    const ret = wasm.blockencoder_new(bitness, options);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    this.__wbg_ptr = ret[0];
    BlockEncoderFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
};
if (Symbol.dispose) BlockEncoder.prototype[Symbol.dispose] = BlockEncoder.prototype.free;
var CodeExt = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    CodeExtFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_codeext_free(ptr, 0);
  }
  /**
   * Gets a [`OpCodeInfo`]
   *
   * [`OpCodeInfo`]: struct.OpCodeInfo.html
   * @param {Code} code
   * @returns {OpCodeInfo}
   */
  static opCode(code) {
    const ret = wasm.codeext_opCode(code);
    return OpCodeInfo.__wrap(ret);
  }
};
if (Symbol.dispose) CodeExt.prototype[Symbol.dispose] = CodeExt.prototype.free;
var ConstantOffsets = class _ConstantOffsets {
  static __wrap(ptr) {
    const obj = Object.create(_ConstantOffsets.prototype);
    obj.__wbg_ptr = ptr;
    ConstantOffsetsFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    ConstantOffsetsFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_constantoffsets_free(ptr, 0);
  }
  /**
   * The offset of the displacement, if any
   * @returns {number}
   */
  get displacementOffset() {
    const ret = wasm.constantoffsets_displacementOffset(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Size in bytes of the displacement, or 0 if there's no displacement
   * @returns {number}
   */
  get displacementSize() {
    const ret = wasm.constantoffsets_displacementSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * `true` if [`displacementOffset`] and [`displacementSize`] are valid
   *
   * [`displacementOffset`]: #method.displacement_offset
   * [`displacementSize`]: #method.displacement_size
   * @returns {boolean}
   */
  get hasDisplacement() {
    const ret = wasm.constantoffsets_hasDisplacement(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if [`immediateOffset2`] and [`immediateSize2`] are valid
   *
   * [`immediateOffset2`]: #method.immediate_offset2
   * [`immediateSize2`]: #method.immediate_size2
   * @returns {boolean}
   */
  get hasImmediate2() {
    const ret = wasm.constantoffsets_hasImmediate2(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if [`immediateOffset`] and [`immediateSize`] are valid
   *
   * [`immediateOffset`]: #method.immediate_offset
   * [`immediateSize`]: #method.immediate_size
   * @returns {boolean}
   */
  get hasImmediate() {
    const ret = wasm.constantoffsets_hasImmediate(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * The offset of the second immediate, if any.
   * @returns {number}
   */
  get immediateOffset2() {
    const ret = wasm.constantoffsets_immediateOffset2(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * The offset of the first immediate, if any.
   *
   * This field can be invalid even if the operand has an immediate if it's an immediate that isn't part
   * of the instruction stream, eg. `SHL AL,1`.
   * @returns {number}
   */
  get immediateOffset() {
    const ret = wasm.constantoffsets_immediateOffset(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Size in bytes of the second immediate, or 0 if there's no second immediate
   * @returns {number}
   */
  get immediateSize2() {
    const ret = wasm.constantoffsets_immediateSize2(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Size in bytes of the first immediate, or 0 if there's no immediate
   * @returns {number}
   */
  get immediateSize() {
    const ret = wasm.constantoffsets_immediateSize(this.__wbg_ptr);
    return ret >>> 0;
  }
};
if (Symbol.dispose) ConstantOffsets.prototype[Symbol.dispose] = ConstantOffsets.prototype.free;
var Decoder = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    DecoderFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_decoder_free(ptr, 0);
  }
  /**
   * Gets the bitness (16, 32 or 64)
   * @returns {number}
   */
  get bitness() {
    const ret = wasm.decoder_bitness(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Returns `true` if there's at least one more byte to decode. It doesn't verify that the
   * next instruction is valid, it only checks if there's at least one more byte to read.
   * See also [`position`] and [`maxPosition`]
   *
   * It's not required to call this method. If this method returns `false`, then [`decodeOut()`]
   * and [`decode()`] will return an instruction whose [`code`] == [`Code.INVALID`].
   *
   * [`position`]: #method.position
   * [`maxPosition`]: #method.max_position
   * [`decodeOut()`]: #method.decode_out
   * [`decode()`]: #method.decode
   * [`code`]: struct.Instruction.html#method.code
   * [`Code.INVALID`]: enum.Code.html#variant.INVALID
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // nop and an incomplete instruction
   * const bytes = new Uint8Array([0x90, 0xF3, 0x0F]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   *
   * // 3 bytes left to read
   * assert.ok(decoder.canDecode);
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Nopd);
   *
   * // 2 bytes left to read
   * assert.ok(decoder.canDecode);
   * decoder.decodeOut(instr);
   * // Not enough bytes left to decode a full instruction
   * assert.equal(instr.code, Code.INVALID);
   *
   * // 0 bytes left to read
   * assert.ok(!decoder.canDecode);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {boolean}
   */
  get canDecode() {
    const ret = wasm.decoder_canDecode(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Decodes all instructions and returns an array of [`Instruction`]s
   *
   * [`Instruction`]: struct.Instruction.html
   * @returns {Array<any>}
   */
  decodeAll() {
    const ret = wasm.decoder_decodeAll(this.__wbg_ptr);
    return ret;
  }
  /**
   * Decodes at most `count` instructions and returns an array of [`Instruction`]s.
   * It returns less than `count` instructions if there's not enough data left to decode.
   *
   * [`Instruction`]: struct.Instruction.html
   *
   * # Arguments
   *
   * - `count`: Max number of instructions to decode
   * @param {number} count
   * @returns {Array<any>}
   */
  decodeInstructions(count2) {
    const ret = wasm.decoder_decodeInstructions(this.__wbg_ptr, count2);
    return ret;
  }
  /**
   * Decodes the next instruction. The difference between this method and [`decode()`] is that this
   * method doesn't need to allocate a new instruction.
   * See also [`lastError`].
   *
   * [`decode()`]: #method.decode
   * [`lastError`]: #method.last_error
   *
   * # Arguments
   *
   * * `instruction`: Updated with the decoded instruction. All fields are initialized (it's an `out` argument)
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions, Instruction, MemorySize, Mnemonic, OpKind, Register } = require("iced-x86");
   *
   * // xrelease lock add [rax],ebx
   * const bytes = new Uint8Array([0xF0, 0xF3, 0x01, 0x18]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   * const instr = new Instruction();
   * decoder.decodeOut(instr);
   *
   * assert.equal(instr.code, Code.Add_rm32_r32);
   * assert.equal(instr.mnemonic, Mnemonic.Add);
   * assert.equal(instr.length, 4);
   * assert.equal(instr.opCount, 2);
   *
   * assert.equal(instr.op0Kind, OpKind.Memory);
   * assert.equal(instr.memoryBase, Register.RAX);
   * assert.equal(instr.memoryIndex, Register.None);
   * assert.equal(instr.memoryIndexScale, 1);
   * assert.equal(instr.memoryDisplacement, 0);
   * assert.equal(instr.memorySegment, Register.DS);
   * assert.equal(instr.segmentPrefix, Register.None);
   * assert.equal(instr.memorySize, MemorySize.UInt32);
   *
   * assert.equal(instr.op1Kind, OpKind.Register);
   * assert.equal(instr.op1Register, Register.EBX);
   *
   * assert.ok(instr.hasLockPrefix);
   * assert.ok(instr.hasXreleasePrefix);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @param {Instruction} instruction
   */
  decodeOut(instruction) {
    _assertClass(instruction, Instruction);
    wasm.decoder_decodeOut(this.__wbg_ptr, instruction.__wbg_ptr);
  }
  /**
   * Decodes and returns the next instruction, see also [`decodeOut()`]
   * which avoids allocating a new instruction.
   * See also [`lastError`].
   *
   * [`decodeOut()`]: #method.decode_out
   * [`lastError`]: #method.last_error
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions, MemorySize, Mnemonic, OpKind, Register } = require("iced-x86");
   *
   * // xrelease lock add [rax],ebx
   * const bytes = new Uint8Array([0xF0, 0xF3, 0x01, 0x18]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   * const instr = decoder.decode();
   *
   * assert.equal(instr.code, Code.Add_rm32_r32);
   * assert.equal(instr.mnemonic, Mnemonic.Add);
   * assert.equal(instr.length, 4);
   * assert.equal(instr.opCount, 2);
   *
   * assert.equal(instr.op0Kind, OpKind.Memory);
   * assert.equal(instr.memoryBase, Register.RAX);
   * assert.equal(instr.memoryIndex, Register.None);
   * assert.equal(instr.memoryIndexScale, 1);
   * assert.equal(instr.memoryDisplacement, 0);
   * assert.equal(instr.memorySegment, Register.DS);
   * assert.equal(instr.segmentPrefix, Register.None);
   * assert.equal(instr.memorySize, MemorySize.UInt32);
   *
   * assert.equal(instr.op1Kind, OpKind.Register);
   * assert.equal(instr.op1Register, Register.EBX);
   *
   * assert.ok(instr.hasLockPrefix);
   * assert.ok(instr.hasXreleasePrefix);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {Instruction}
   */
  decode() {
    const ret = wasm.decoder_decode(this.__wbg_ptr);
    return Instruction.__wrap(ret);
  }
  /**
   * Gets the offsets of the constants (memory displacement and immediate) in the decoded instruction.
   * The caller can check if there are any relocations at those addresses.
   *
   * # Arguments
   *
   * * `instruction`: The latest instruction that was decoded by this decoder
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // nop
   * // xor dword ptr [rax-5AA5EDCCh],5Ah
   * const bytes = new Uint8Array(
   *     //     00    01    02    03    04    05    06
   *     //     opc   modrm displacement__________  imm
   *     [0x90, 0x83, 0xB3, 0x34, 0x12, 0x5A, 0xA5, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Nopd);
   * decoder.decodeOut(instr);
   * const co = decoder.getConstantOffsets(instr);
   *
   * assert.ok(co.hasDisplacement);
   * assert.equal(co.displacementOffset, 2);
   * assert.equal(co.displacementSize, 4);
   * assert.ok(co.hasImmediate);
   * assert.equal(co.immediateOffset, 6);
   * assert.equal(co.immediateSize, 1);
   * // It's not an instruction with two immediates (e.g. enter)
   * assert.ok(!co.hasImmediate2);
   * assert.equal(co.immediateOffset2, 0);
   * assert.equal(co.immediateSize2, 0);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * co.free();
   * ```
   * @param {Instruction} instruction
   * @returns {ConstantOffsets}
   */
  getConstantOffsets(instruction) {
    _assertClass(instruction, Instruction);
    const ret = wasm.decoder_getConstantOffsets(this.__wbg_ptr, instruction.__wbg_ptr);
    return ConstantOffsets.__wrap(ret);
  }
  /**
   * Gets the current `IP`/`EIP`/`RIP` value, see also [`position`]
   *
   * [`position`]: #method.position
   * @returns {bigint}
   */
  get ip() {
    const ret = wasm.decoder_ip(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets the last decoder error. Unless you need to know the reason it failed,
   * it's better to check [`instruction.isInvalid()`].
   *
   * It returns a [`DecoderError`] enum value.
   *
   * [`instruction.isInvalid()`]: struct.Instruction.html#method.is_invalid
   * [`DecoderError`]: enum.DecoderError.html
   * @returns {DecoderError}
   */
  get lastError() {
    const ret = wasm.decoder_lastError(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the max value that can be written to [`position`]. This is the size of the data that gets
   * decoded to instructions and it's the length of the array that was passed to the constructor.
   *
   * [`position`]: #method.set_position
   * @returns {number}
   */
  get maxPosition() {
    const ret = wasm.decoder_maxPosition(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Creates a decoder
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32 or 64
   * * `data`: Data to decode
   * * `options`: Decoder options (a [`DecoderOptions`] flags value), `0` or eg. `DecoderOptions.NoInvalidCheck | DecoderOptions.AMD`
   *
   * [`DecoderOptions`]: enum.DecoderOptions.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions, Mnemonic } = require("iced-x86");
   *
   * // xchg ah,[rdx+rsi+16h]
   * // xacquire lock add dword ptr [rax],5Ah
   * // vmovdqu64 zmm18{k3}{z},zmm11
   * const bytes = new Uint8Array([0x86, 0x64, 0x32, 0x16, 0xF0, 0xF2, 0x83, 0x00, 0x5A, 0x62, 0xC1, 0xFE, 0xCB, 0x6F, 0xD3]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   *
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Xchg_rm8_r8);
   * assert.equal(instr.mnemonic, Mnemonic.Xchg);
   * assert.equal(instr.length, 4);
   *
   * decoder.decodeOut(instr);
   * assert.equal(instr.code, Code.Add_rm32_imm8);
   * assert.equal(instr.mnemonic, Mnemonic.Add);
   * assert.equal(instr.length, 5);
   *
   * decoder.decodeOut(instr);
   * assert.equal(instr.code, Code.EVEX_Vmovdqu64_zmm_k1z_zmmm512);
   * assert.equal(instr.mnemonic, Mnemonic.Vmovdqu64);
   * assert.equal(instr.length, 6);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   *
   * It's sometimes useful to decode some invalid instructions, eg. `lock add esi,ecx`.
   * Pass in [`DecoderOptions.NoInvalidCheck`] to the constructor and the decoder
   * will decode some invalid encodings.
   *
   * [`DecoderOptions.NoInvalidCheck`]: enum.DecoderOptions.html#variant.NoInvalidCheck
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // lock add esi,ecx   ; lock not allowed
   * const bytes = new Uint8Array([0xF0, 0x01, 0xCE]);
   * const decoder1 = new Decoder(64, bytes, DecoderOptions.None);
   * decoder1.ip = 0x12345678n;
   * const instr1 = decoder1.decode();
   * assert.equal(instr1.code, Code.INVALID);
   *
   * // We want to decode some instructions with invalid encodings
   * const decoder2 = new Decoder(64, bytes, DecoderOptions.NoInvalidCheck);
   * decoder2.ip = 0x12345678n;
   * const instr2 = decoder2.decode();
   * assert.equal(instr2.code, Code.Add_rm32_r32);
   * assert.ok(instr2.hasLockPrefix);
   *
   * // Free wasm memory
   * decoder1.free();
   * decoder2.free();
   * instr1.free();
   * instr2.free();
   * ```
   * @param {number} bitness
   * @param {Uint8Array | number[]} data
   * @param {number} options
   */
  constructor(bitness, data, options) {
    const val2 = +bitness;
    const val3 = +options;
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.decoder_new(val2, ptr0, len0, val3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    this.__wbg_ptr = ret[0];
    DecoderFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Gets the current data position. This value is always <= [`maxPosition`].
   * When [`position`] == [`maxPosition`], it's not possible to decode more
   * instructions and [`canDecode`] returns `false`.
   *
   * [`maxPosition`]: #method.max_position
   * [`position`]: #method.position
   * [`canDecode`]: #method.can_decode
   * @returns {number}
   */
  get position() {
    const ret = wasm.decoder_position(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Sets the current `IP`/`EIP`/`RIP` value, see also [`position`]
   *
   * Writing to this property only updates the IP value, it does not change the data position, use [`position`] to change the position.
   *
   * [`position`]: #method.set_position
   *
   * # Arguments
   *
   * * `new_value`: New IP
   * @param {bigint} new_value
   */
  set ip(new_value) {
    wasm.decoder_set_ip(this.__wbg_ptr, new_value);
  }
  /**
   * Sets the current data position, which is the index into the data passed to the constructor.
   * This value is always <= [`maxPosition`]
   *
   * [`maxPosition`]: #method.max_position
   *
   * # Throws
   *
   * Throws if the new position is invalid.
   *
   * # Arguments
   *
   * * `new_pos`: New position and must be <= [`maxPosition`]
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // nop and pause
   * const bytes = new Uint8Array([0x90, 0xF3, 0x90]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   *
   * assert.equal(decoder.position, 0);
   * assert.equal(decoder.maxPosition, 3);
   * const instr = decoder.decode();
   * assert.equal(decoder.position, 1);
   * assert.equal(instr.code, Code.Nopd);
   *
   * decoder.decodeOut(instr);
   * assert.equal(decoder.position, 3);
   * assert.equal(instr.code, Code.Pause);
   *
   * // Start all over again
   * decoder.position = 0;
   * assert.equal(decoder.position, 0);
   * decoder.decodeOut(instr);
   * assert.equal(instr.code, Code.Nopd);
   * decoder.decodeOut(instr);
   * assert.equal(instr.code, Code.Pause);
   * assert.equal(decoder.position, 3);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @param {number} new_pos
   */
  set position(new_pos) {
    const ret = wasm.decoder_set_position(this.__wbg_ptr, new_pos);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
};
if (Symbol.dispose) Decoder.prototype[Symbol.dispose] = Decoder.prototype.free;
var DecoderOptions = /* @__PURE__ */ Object.freeze({
  /**
   * No option is enabled
   */
  None: 0,
  "0": "None",
  /**
   * Disable some checks for invalid encodings of instructions, eg. most instructions can't use a `LOCK` prefix so if one is found, they're decoded as [`Code.INVALID`] unless this option is enabled.
   *
   * [`Code.INVALID`]: enum.Code.html#variant.INVALID
   */
  NoInvalidCheck: 1,
  "1": "NoInvalidCheck",
  /**
   * AMD decoder: allow 16-bit branch/ret instructions in 64-bit mode, no `o64 CALL/JMP FAR [mem], o64 LSS/LFS/LGS`, `UD0` has no modr/m byte, decode `LOCK MOV CR`. The AMD decoder can still decode Intel instructions.
   */
  AMD: 2,
  "2": "AMD",
  /**
   * Decode opcodes `0F0D` and `0F18-0F1F` as reserved-nop instructions (eg. [`Code.Reservednop_rm32_r32_0F1D`])
   *
   * [`Code.Reservednop_rm32_r32_0F1D`]: enum.Code.html#variant.Reservednop_rm32_r32_0F1D
   */
  ForceReservedNop: 4,
  "4": "ForceReservedNop",
  /**
   * Decode `UMOV` instructions
   */
  Umov: 8,
  "8": "Umov",
  /**
   * Decode `XBTS`/`IBTS`
   */
  Xbts: 16,
  "16": "Xbts",
  /**
   * Decode `0FA6`/`0FA7` as `CMPXCHG`
   */
  Cmpxchg486A: 32,
  "32": "Cmpxchg486A",
  /**
   * Decode some old removed FPU instructions (eg. `FRSTPM`)
   */
  OldFpu: 64,
  "64": "OldFpu",
  /**
   * Decode `PCOMMIT`
   */
  Pcommit: 128,
  "128": "Pcommit",
  /**
   * Decode 286 `STOREALL`/`LOADALL` (`0F04` and `0F05`)
   */
  Loadall286: 256,
  "256": "Loadall286",
  /**
   * Decode 386 `LOADALL`
   */
  Loadall386: 512,
  "512": "Loadall386",
  /**
   * Decode `CL1INVMB`
   */
  Cl1invmb: 1024,
  "1024": "Cl1invmb",
  /**
   * Decode `MOV r32,tr` and `MOV tr,r32`
   */
  MovTr: 2048,
  "2048": "MovTr",
  /**
   * Decode `JMPE` instructions
   */
  Jmpe: 4096,
  "4096": "Jmpe",
  /**
   * Don't decode `PAUSE`, decode `NOP` instead
   */
  NoPause: 8192,
  "8192": "NoPause",
  /**
   * Don't decode `WBNOINVD`, decode `WBINVD` instead
   */
  NoWbnoinvd: 16384,
  "16384": "NoWbnoinvd",
  /**
   * Decode undocumented Intel `RDUDBG` and `WRUDBG` instructions
   */
  Udbg: 32768,
  "32768": "Udbg",
  /**
   * Don't decode `TZCNT`, decode `BSF` instead
   */
  NoMPFX_0FBC: 65536,
  "65536": "NoMPFX_0FBC",
  /**
   * Don't decode `LZCNT`, decode `BSR` instead
   */
  NoMPFX_0FBD: 131072,
  "131072": "NoMPFX_0FBD",
  /**
   * Don't decode `LAHF` and `SAHF` in 64-bit mode
   */
  NoLahfSahf64: 262144,
  "262144": "NoLahfSahf64",
  /**
   * Decode `MPX` instructions
   */
  MPX: 524288,
  "524288": "MPX",
  /**
   * Decode most Cyrix instructions: `FPU`, `EMMI`, `SMM`, `DDI`
   */
  Cyrix: 1048576,
  "1048576": "Cyrix",
  /**
   * Decode Cyrix `SMINT 0F7E` (Cyrix 6x86 or earlier)
   */
  Cyrix_SMINT_0F7E: 2097152,
  "2097152": "Cyrix_SMINT_0F7E",
  /**
   * Decode Cyrix `DMI` instructions (AMD Geode GX/LX)
   */
  Cyrix_DMI: 4194304,
  "4194304": "Cyrix_DMI",
  /**
   * Decode Centaur `ALTINST`
   */
  ALTINST: 8388608,
  "8388608": "ALTINST",
  /**
   * Decode Intel Knights Corner instructions (requires the `mvex` feature)
   */
  KNC: 16777216,
  "16777216": "KNC"
});
var Encoder = class _Encoder {
  static __wrap(ptr) {
    const obj = Object.create(_Encoder.prototype);
    obj.__wbg_ptr = ptr;
    EncoderFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    EncoderFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_encoder_free(ptr, 0);
  }
  /**
   * Value of the `EVEX.L'L` bits to use if it's an instruction that ignores the bits. Default is 0.
   * @returns {number}
   */
  get EVEX_LIG() {
    const ret = wasm.encoder_EVEX_LIG(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Value of the `EVEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   * @returns {number}
   */
  get EVEX_WIG() {
    const ret = wasm.encoder_EVEX_WIG(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Value of the `MVEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   * @returns {number}
   */
  get MVEX_WIG() {
    const ret = wasm.encoder_MVEX_WIG(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Value of the `VEX.L` bit to use if it's an instruction that ignores the bit. Default is 0.
   * @returns {number}
   */
  get VEX_LIG() {
    const ret = wasm.encoder_VEX_LIG(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Value of the `VEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   * @returns {number}
   */
  get VEX_WIG() {
    const ret = wasm.encoder_VEX_WIG(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the bitness (16, 32 or 64)
   * @returns {number}
   */
  get bitness() {
    const ret = wasm.encoder_bitness(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Encodes an instruction and returns the size of the encoded instruction
   *
   * # Throws
   *
   * Throws an error on failure.
   *
   * # Arguments
   *
   * * `instruction`: Instruction to encode
   * * `rip`: `RIP` of the encoded instruction
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, Encoder } = require("iced-x86");
   *
   * // je short $+4
   * const bytes = new Uint8Array([0x75, 0x02]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * decoder.ip = 0x12345678n;
   * const instr = decoder.decode();
   *
   * const encoder = new Encoder(64);
   * // Use a different IP (orig rip + 0x10)
   * const len = encoder.encode(instr, 0x12345688n);
   * assert.equal(len, 2);
   * // We're done, take ownership of the buffer
   * const buffer = encoder.takeBuffer();
   * assert.equal(buffer.length, 2);
   * assert.equal(buffer[0], 0x75);
   * assert.equal(buffer[1], 0xF2);
   *
   * // Free wasm memory
   * decoder.free();
   * encoder.free();
   * instr.free();
   * ```
   * @param {Instruction} instruction
   * @param {bigint} rip
   * @returns {number}
   */
  encode(instruction, rip) {
    _assertClass(instruction, Instruction);
    const ret = wasm.encoder_encode(this.__wbg_ptr, instruction.__wbg_ptr, rip);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] >>> 0;
  }
  /**
   * Gets the offsets of the constants (memory displacement and immediate) in the encoded instruction.
   * The caller can use this information to add relocations if needed.
   * @returns {ConstantOffsets}
   */
  getConstantOffsets() {
    const ret = wasm.encoder_getConstantOffsets(this.__wbg_ptr);
    return ConstantOffsets.__wrap(ret);
  }
  /**
   * Creates an encoder
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32 or 64
   * @param {number} bitness
   */
  constructor(bitness) {
    const ret = wasm.encoder_new(bitness);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    this.__wbg_ptr = ret[0];
    EncoderFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Disables 2-byte VEX encoding and encodes all VEX instructions with the 3-byte VEX encoding
   * @returns {boolean}
   */
  get preventVEX2() {
    const ret = wasm.encoder_preventVEX2(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Overwrites the buffer with a new vector. The old buffer is dropped. See also [`takeBuffer()`].
   *
   * [`takeBuffer()`]: #method.take_buffer
   * @param {Uint8Array | number[]} buffer
   */
  setBuffer(buffer) {
    const ptr0 = passArray8ToWasm0(buffer, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.encoder_setBuffer(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Value of the `EVEX.L'L` bits to use if it's an instruction that ignores the bits. Default is 0.
   *
   * # Arguments
   *
   * * `new_value`: new value (0 or 3)
   * @param {number} new_value
   */
  set EVEX_LIG(new_value) {
    wasm.encoder_set_EVEX_LIG(this.__wbg_ptr, new_value);
  }
  /**
   * Value of the `EVEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   *
   * # Arguments
   *
   * * `new_value`: new value (0 or 1)
   * @param {number} new_value
   */
  set EVEX_WIG(new_value) {
    wasm.encoder_set_EVEX_WIG(this.__wbg_ptr, new_value);
  }
  /**
   * Value of the `MVEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   *
   * # Arguments
   *
   * * `new_value`: new value (0 or 1)
   * @param {number} new_value
   */
  set MVEX_WIG(new_value) {
    wasm.encoder_set_MVEX_WIG(this.__wbg_ptr, new_value);
  }
  /**
   * Value of the `VEX.L` bit to use if it's an instruction that ignores the bit. Default is 0.
   *
   * # Arguments
   *
   * * `new_value`: new value (0 or 1)
   * @param {number} new_value
   */
  set VEX_LIG(new_value) {
    wasm.encoder_set_VEX_LIG(this.__wbg_ptr, new_value);
  }
  /**
   * Value of the `VEX.W` bit to use if it's an instruction that ignores the bit. Default is 0.
   *
   * # Arguments
   *
   * * `new_value`: new value (0 or 1)
   * @param {number} new_value
   */
  set VEX_WIG(new_value) {
    wasm.encoder_set_VEX_WIG(this.__wbg_ptr, new_value);
  }
  /**
   * Disables 2-byte VEX encoding and encodes all VEX instructions with the 3-byte VEX encoding
   *
   * # Arguments
   *
   * * `new_value`: new value
   * @param {boolean} new_value
   */
  set preventVEX2(new_value) {
    wasm.encoder_set_preventVEX2(this.__wbg_ptr, new_value);
  }
  /**
   * Returns the buffer and initializes the internal buffer to an empty vector. Should be called when
   * you've encoded all instructions and need the raw instruction bytes. See also [`setBuffer()`].
   *
   * [`setBuffer()`]: #method.set_buffer
   * @returns {Uint8Array}
   */
  takeBuffer() {
    const ret = wasm.encoder_takeBuffer(this.__wbg_ptr);
    var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v1;
  }
  /**
   * Creates an encoder with an initial buffer capacity
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32 or 64
   * * `capacity`: Initial capacity of the `u8` buffer
   * @param {number} bitness
   * @param {number} capacity
   * @returns {Encoder}
   */
  static withCapacity(bitness, capacity) {
    const ret = wasm.encoder_withCapacity(bitness, capacity);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Encoder.__wrap(ret[0]);
  }
  /**
   * Writes a byte to the output buffer
   *
   * # Arguments
   *
   * `value`: Value to write
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Encoder, Instruction, Register } = require("iced-x86");
   *
   * const encoder = new Encoder(64);
   * const instr = Instruction.createRegReg(Code.Add_r64_rm64, Register.R8, Register.RBP);
   * encoder.writeU8(0x90);
   * const len = encoder.encode(instr, 0x55555555n);
   * assert.equal(len, 3);
   * encoder.writeU8(0xCC);
   * // We're done, take ownership of the buffer
   * const buffer = encoder.takeBuffer();
   * assert.equal(buffer.length, 5);
   * assert.equal(buffer[0], 0x90);
   * assert.equal(buffer[1], 0x4C);
   * assert.equal(buffer[2], 0x03);
   * assert.equal(buffer[3], 0xC5);
   * assert.equal(buffer[4], 0xCC);
   *
   * // Free wasm memory
   * encoder.free();
   * instr.free();
   * ```
   * @param {number} value
   */
  writeU8(value) {
    wasm.encoder_writeU8(this.__wbg_ptr, value);
  }
};
if (Symbol.dispose) Encoder.prototype[Symbol.dispose] = Encoder.prototype.free;
var FastFormatter = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    FastFormatterFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_fastformatter_free(ptr, 0);
  }
  /**
   * Always show the size of memory operands
   *
   * Default | Value | Example | Example
   * --------|-------|---------|--------
   * _ | `true` | `mov eax,dword ptr [ebx]` | `add byte ptr [eax],0x12`
   * 👍 | `false` | `mov eax,[ebx]` | `add byte ptr [eax],0x12`
   * @returns {boolean}
   */
  get alwaysShowMemorySize() {
    const ret = wasm.fastformatter_alwaysShowMemorySize(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Always show the effective segment register. If the option is `false`, only show the segment register if
   * there's a segment override prefix.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ds:[ecx]`
   * 👍 | `false` | `mov eax,[ecx]`
   * @returns {boolean}
   */
  get alwaysShowSegmentRegister() {
    const ret = wasm.fastformatter_alwaysShowSegmentRegister(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Formats the whole instruction: prefixes, mnemonic, operands
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {string}
   */
  format(instruction) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.fastformatter_format(this.__wbg_ptr, instruction.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Creates an x86 formatter
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, FastFormatter } = require("iced-x86");
   *
   * const bytes = new Uint8Array([0x62, 0xF2, 0x4F, 0xDD, 0x72, 0x50, 0x01]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * const formatter = new FastFormatter();
   * formatter.spaceAfterOperandSeparator = true;
   * const disasm = formatter.format(instr);
   * assert.equal(disasm, "vcvtne2ps2bf16 zmm2{k5}{z}, zmm6, dword bcst [rax+4h]");
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * formatter.free();
   * ```
   *
   * [`FormatterSyntax`]: enum.FormatterSyntax.html
   */
  constructor() {
    const ret = wasm.fastformatter_new();
    this.__wbg_ptr = ret;
    FastFormatterFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Show `RIP+displ` or the virtual address
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rip+12345678h]`
   * 👍 | `false` | `mov eax,[1029384756AFBECDh]`
   * @returns {boolean}
   */
  get ripRelativeAddresses() {
    const ret = wasm.fastformatter_ripRelativeAddresses(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Always show the size of memory operands
   *
   * Default | Value | Example | Example
   * --------|-------|---------|--------
   * _ | `true` | `mov eax,dword ptr [ebx]` | `add byte ptr [eax],0x12`
   * 👍 | `false` | `mov eax,[ebx]` | `add byte ptr [eax],0x12`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set alwaysShowMemorySize(value) {
    wasm.fastformatter_set_alwaysShowMemorySize(this.__wbg_ptr, value);
  }
  /**
   * Always show the effective segment register. If the option is `false`, only show the segment register if
   * there's a segment override prefix.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ds:[ecx]`
   * 👍 | `false` | `mov eax,[ecx]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set alwaysShowSegmentRegister(value) {
    wasm.fastformatter_set_alwaysShowSegmentRegister(this.__wbg_ptr, value);
  }
  /**
   * Show `RIP+displ` or the virtual address
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rip+12345678h]`
   * 👍 | `false` | `mov eax,[1029384756AFBECDh]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set ripRelativeAddresses(value) {
    wasm.fastformatter_set_ripRelativeAddresses(this.__wbg_ptr, value);
  }
  /**
   * Show the original value after the symbol name
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[myfield (12345678)]`
   * 👍 | `false` | `mov eax,[myfield]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set showSymbolAddress(value) {
    wasm.fastformatter_set_showSymbolAddress(this.__wbg_ptr, value);
  }
  /**
   * Add a space after the operand separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov rax, rcx`
   * 👍 | `false` | `mov rax,rcx`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set spaceAfterOperandSeparator(value) {
    wasm.fastformatter_set_spaceAfterOperandSeparator(this.__wbg_ptr, value);
  }
  /**
   * Use uppercase hex digits
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0xFF`
   * _ | `false` | `0xff`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseHex(value) {
    wasm.fastformatter_set_uppercaseHex(this.__wbg_ptr, value);
  }
  /**
   * Use a hex prefix (`0x`) or a hex suffix (`h`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `0x5A`
   * 👍 | `false` | `5Ah`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set useHexPrefix(value) {
    wasm.fastformatter_set_useHexPrefix(this.__wbg_ptr, value);
  }
  /**
   * Use pseudo instructions
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `vcmpnltsd xmm2,xmm6,xmm3`
   * _ | `false` | `vcmpsd xmm2,xmm6,xmm3,5`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set usePseudoOps(value) {
    wasm.fastformatter_set_usePseudoOps(this.__wbg_ptr, value);
  }
  /**
   * Show the original value after the symbol name
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[myfield (12345678)]`
   * 👍 | `false` | `mov eax,[myfield]`
   * @returns {boolean}
   */
  get showSymbolAddress() {
    const ret = wasm.fastformatter_showSymbolAddress(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add a space after the operand separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov rax, rcx`
   * 👍 | `false` | `mov rax,rcx`
   * @returns {boolean}
   */
  get spaceAfterOperandSeparator() {
    const ret = wasm.fastformatter_spaceAfterOperandSeparator(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Use uppercase hex digits
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0xFF`
   * _ | `false` | `0xff`
   * @returns {boolean}
   */
  get uppercaseHex() {
    const ret = wasm.fastformatter_uppercaseHex(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Use a hex prefix (`0x`) or a hex suffix (`h`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `0x5A`
   * 👍 | `false` | `5Ah`
   * @returns {boolean}
   */
  get useHexPrefix() {
    const ret = wasm.fastformatter_useHexPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Use pseudo instructions
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `vcmpnltsd xmm2,xmm6,xmm3`
   * _ | `false` | `vcmpsd xmm2,xmm6,xmm3,5`
   * @returns {boolean}
   */
  get usePseudoOps() {
    const ret = wasm.fastformatter_usePseudoOps(this.__wbg_ptr);
    return ret !== 0;
  }
};
if (Symbol.dispose) FastFormatter.prototype[Symbol.dispose] = FastFormatter.prototype.free;
var FlowControl = /* @__PURE__ */ Object.freeze({
  /**
   * The next instruction that will be executed is the next instruction in the instruction stream
   */
  Next: 0,
  "0": "Next",
  /**
   * It's an unconditional branch instruction: `JMP NEAR`, `JMP FAR`
   */
  UnconditionalBranch: 1,
  "1": "UnconditionalBranch",
  /**
   * It's an unconditional indirect branch: `JMP NEAR reg`, `JMP NEAR [mem]`, `JMP FAR [mem]`
   */
  IndirectBranch: 2,
  "2": "IndirectBranch",
  /**
   * It's a conditional branch instruction: `Jcc SHORT`, `Jcc NEAR`, `LOOP`, `LOOPcc`, `JRCXZ`, `JKccD SHORT`, `JKccD NEAR`
   */
  ConditionalBranch: 3,
  "3": "ConditionalBranch",
  /**
   * It's a return instruction: `RET NEAR`, `RET FAR`, `IRET`, `SYSRET`, `SYSEXIT`, `RSM`, `SKINIT`, `RDM`, `UIRET`
   */
  Return: 4,
  "4": "Return",
  /**
   * It's a call instruction: `CALL NEAR`, `CALL FAR`, `SYSCALL`, `SYSENTER`, `VMLAUNCH`, `VMRESUME`, `VMCALL`, `VMMCALL`, `VMGEXIT`, `VMRUN`, `TDCALL`, `SEAMCALL`, `SEAMRET`
   */
  Call: 5,
  "5": "Call",
  /**
   * It's an indirect call instruction: `CALL NEAR reg`, `CALL NEAR [mem]`, `CALL FAR [mem]`
   */
  IndirectCall: 6,
  "6": "IndirectCall",
  /**
   * It's an interrupt instruction: `INT n`, `INT3`, `INT1`, `INTO`, `SMINT`, `DMINT`
   */
  Interrupt: 7,
  "7": "Interrupt",
  /**
   * It's `XBEGIN`
   */
  XbeginXabortXend: 8,
  "8": "XbeginXabortXend",
  /**
   * It's an invalid instruction, eg. [`Code.INVALID`], `UD0`, `UD1`, `UD2`
   *
   * [`Code.INVALID`]: enum.Code.html#variant.INVALID
   */
  Exception: 9,
  "9": "Exception"
});
var Formatter = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    FormatterFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_formatter_free(ptr, 0);
  }
  /**
   * Add a leading zero to hex numbers if there's no prefix and the number starts with hex digits `A-F`
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0FFh`
   * _ | `false` | `FFh`
   * @returns {boolean}
   */
  get addLeadingZeroToHexNumbers() {
    const ret = wasm.formatter_addLeadingZeroToHexNumbers(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Always show the scale value even if it's `*1`
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rbx+rcx*1]`
   * 👍 | `false` | `mov eax,[rbx+rcx]`
   *
   * The scale is always shown if there's an index register but no base register (Intel, MASM and NASM syntax), eg. `mov eax,[rcx*1+10h]` since `[rcx+10h]` uses `rcx` as the base register.
   * @returns {boolean}
   */
  get alwaysShowScale() {
    const ret = wasm.formatter_alwaysShowScale(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Always show the effective segment register. If the option is `false`, only show the segment register if
   * there's a segment override prefix.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ds:[ecx]`
   * 👍 | `false` | `mov eax,[ecx]`
   * @returns {boolean}
   */
  get alwaysShowSegmentRegister() {
    const ret = wasm.formatter_alwaysShowSegmentRegister(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `11010111`
   * 👍 | `4` | `1101_0111`
   * @returns {number}
   */
  get binaryDigitGroupSize() {
    const ret = wasm.formatter_binaryDigitGroupSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Binary number prefix or an empty string
   *
   * - Default: `""` (masm/nasm/intel), `"0b"` (gas)
   * @returns {string}
   */
  get binaryPrefix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_binaryPrefix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Binary number suffix or an empty string
   *
   * - Default: `"b"` (masm/nasm/intel), `""` (gas)
   * @returns {string}
   */
  get binarySuffix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_binarySuffix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Add leading zeros to branch offsets. Used by `CALL NEAR`, `CALL FAR`, `JMP NEAR`, `JMP FAR`, `Jcc`, `LOOP`, `LOOPcc`, `XBEGIN`
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `je 00000123h`
   * _ | `false` | `je 123h`
   * @returns {boolean}
   */
  get branchLeadingZeros() {
    const ret = wasm.formatter_branchLeadingZeros(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Mnemonic condition code selector (eg. `JA` / `JNBE`)
   *
   * The value is a [`CC_a`] enum value.
   *
   * [`CC_a`]: enum.CC_a.html
   *
   * Default: `JA`, `CMOVA`, `SETA`
   * @returns {CC_a}
   */
  get cc_a() {
    const ret = wasm.formatter_cc_a(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JAE` / `JNB` / `JNC`)
   *
   * The value is a [`CC_ae`] enum value.
   *
   * [`CC_ae`]: enum.CC_ae.html
   *
   * Default: `JAE`, `CMOVAE`, `SETAE`
   * @returns {CC_ae}
   */
  get cc_ae() {
    const ret = wasm.formatter_cc_ae(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JB` / `JC` / `JNAE`)
   *
   * The value is a [`CC_b`] enum value.
   *
   * [`CC_b`]: enum.CC_b.html
   *
   * Default: `JB`, `CMOVB`, `SETB`
   * @returns {CC_b}
   */
  get cc_b() {
    const ret = wasm.formatter_cc_b(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JBE` / `JNA`)
   *
   * The value is a [`CC_be`] enum value.
   *
   * [`CC_be`]: enum.CC_be.html
   *
   * Default: `JBE`, `CMOVBE`, `SETBE`
   * @returns {CC_be}
   */
  get cc_be() {
    const ret = wasm.formatter_cc_be(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JE` / `JZ`)
   *
   * The value is a [`CC_e`] enum value.
   *
   * [`CC_e`]: enum.CC_e.html
   *
   * Default: `JE`, `CMOVE`, `SETE`, `LOOPE`, `REPE`
   * @returns {CC_e}
   */
  get cc_e() {
    const ret = wasm.formatter_cc_e(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JG` / `JNLE`)
   *
   * The value is a [`CC_g`] enum value.
   *
   * [`CC_g`]: enum.CC_g.html
   *
   * Default: `JG`, `CMOVG`, `SETG`
   * @returns {CC_g}
   */
  get cc_g() {
    const ret = wasm.formatter_cc_g(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JGE` / `JNL`)
   *
   * The value is a [`CC_ge`] enum value.
   *
   * [`CC_ge`]: enum.CC_ge.html
   *
   * Default: `JGE`, `CMOVGE`, `SETGE`
   * @returns {CC_ge}
   */
  get cc_ge() {
    const ret = wasm.formatter_cc_ge(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JL` / `JNGE`)
   *
   * The value is a [`CC_l`] enum value.
   *
   * [`CC_l`]: enum.CC_l.html
   *
   * Default: `JL`, `CMOVL`, `SETL`
   * @returns {CC_l}
   */
  get cc_l() {
    const ret = wasm.formatter_cc_l(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JLE` / `JNG`)
   *
   * The value is a [`CC_le`] enum value.
   *
   * [`CC_le`]: enum.CC_le.html
   *
   * Default: `JLE`, `CMOVLE`, `SETLE`
   * @returns {CC_le}
   */
  get cc_le() {
    const ret = wasm.formatter_cc_le(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JNE` / `JNZ`)
   *
   * The value is a [`CC_ne`] enum value.
   *
   * [`CC_ne`]: enum.CC_ne.html
   *
   * Default: `JNE`, `CMOVNE`, `SETNE`, `LOOPNE`, `REPNE`
   * @returns {CC_ne}
   */
  get cc_ne() {
    const ret = wasm.formatter_cc_ne(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JNP` / `JPO`)
   *
   * The value is a [`CC_np`] enum value.
   *
   * [`CC_np`]: enum.CC_np.html
   *
   * Default: `JNP`, `CMOVNP`, `SETNP`
   * @returns {CC_np}
   */
  get cc_np() {
    const ret = wasm.formatter_cc_np(this.__wbg_ptr);
    return ret;
  }
  /**
   * Mnemonic condition code selector (eg. `JP` / `JPE`)
   *
   * The value is a [`CC_p`] enum value.
   *
   * [`CC_p`]: enum.CC_p.html
   *
   * Default: `JP`, `CMOVP`, `SETP`
   * @returns {CC_p}
   */
  get cc_p() {
    const ret = wasm.formatter_cc_p(this.__wbg_ptr);
    return ret;
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `12345678`
   * 👍 | `3` | `12_345_678`
   * @returns {number}
   */
  get decimalDigitGroupSize() {
    const ret = wasm.formatter_decimalDigitGroupSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Decimal number prefix or an empty string
   *
   * - Default: `""`
   * @returns {string}
   */
  get decimalPrefix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_decimalPrefix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Decimal number suffix or an empty string
   *
   * - Default: `""`
   * @returns {string}
   */
  get decimalSuffix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_decimalSuffix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Digit separator or an empty string. See also eg. [`hexDigitGroupSize`]
   *
   * [`hexDigitGroupSize`]: #method.hex_digit_group_size
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `""` | `0x12345678`
   * _ | `"_"` | `0x1234_5678`
   * @returns {string}
   */
  get digitSeparator() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_digitSeparator(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Add leading zeros to displacements
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov al,[eax+00000012h]`
   * 👍 | `false` | `mov al,[eax+12h]`
   * @returns {boolean}
   */
  get displacementLeadingZeros() {
    const ret = wasm.formatter_displacementLeadingZeros(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Character index (0-based) where the first operand is formatted. Can be set to 0 to format it immediately after the mnemonic.
   * At least one space or tab is always added between the mnemonic and the first operand.
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `0` | `mov•rcx,rbp`
   * _ | `8` | `mov•••••rcx,rbp`
   * @returns {number}
   */
  get firstOperandCharIndex() {
    const ret = wasm.formatter_firstOperandCharIndex(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Formats all operands
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {string}
   */
  formatAllOperands(instruction) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_formatAllOperands(this.__wbg_ptr, instruction.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `i16`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatI16(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatI16(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `i32`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatI32(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatI32(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `i64`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {bigint} value
   * @returns {string}
   */
  formatI64(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatI64(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `i8`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatI8(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatI8(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats the mnemonic and/or any prefixes
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * - `options`: Options, see [`FormatMnemonicOptions`]
   *
   * [`FormatMnemonicOptions`]: enum.FormatMnemonicOptions.html
   * @param {Instruction} instruction
   * @param {number} options
   * @returns {string}
   */
  formatMnemonicOptions(instruction, options) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_formatMnemonicOptions(this.__wbg_ptr, instruction.__wbg_ptr, options);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats the mnemonic and any prefixes
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {string}
   */
  formatMnemonic(instruction) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_formatMnemonic(this.__wbg_ptr, instruction.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats an operand separator
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {string}
   */
  formatOperandSeparator(instruction) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_formatOperandSeparator(this.__wbg_ptr, instruction.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats an operand. This is a formatter operand and not necessarily a real instruction operand.
   * A formatter can add and remove operands.
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * - `operand`: Operand number, 0-based. This is a formatter operand and isn't necessarily the same as an instruction operand. See [`operandCount`]
   *
   * [`operandCount`]: #method.operand_count
   * @param {Instruction} instruction
   * @param {number} operand
   * @returns {string}
   */
  formatOperand(instruction, operand) {
    let deferred2_0;
    let deferred2_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_formatOperand(this.__wbg_ptr, instruction.__wbg_ptr, operand);
      var ptr1 = ret[0];
      var len1 = ret[1];
      if (ret[3]) {
        ptr1 = 0;
        len1 = 0;
        throw takeFromExternrefTable0(ret[2]);
      }
      deferred2_0 = ptr1;
      deferred2_1 = len1;
      return getStringFromWasm0(ptr1, len1);
    } finally {
      wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
    }
  }
  /**
   * Formats a register
   *
   * # Arguments
   *
   * - `register`: Register (a [`Register`] enum value)
   *
   * [`Register`]: enum.Register.html
   * @param {Register} register
   * @returns {string}
   */
  formatRegister(register) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatRegister(this.__wbg_ptr, register);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `u16`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatU16(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatU16(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `u32`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatU32(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatU32(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `u64`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {bigint} value
   * @returns {string}
   */
  formatU64(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatU64(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats a `u8`
   *
   * # Arguments
   *
   * - `value`: Value
   * @param {number} value
   * @returns {string}
   */
  formatU8(value) {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_formatU8(this.__wbg_ptr, value);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Formats the whole instruction: prefixes, mnemonic, operands
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {string}
   */
  format(instruction) {
    let deferred1_0;
    let deferred1_1;
    try {
      _assertClass(instruction, Instruction);
      const ret = wasm.formatter_format(this.__wbg_ptr, instruction.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * (gas only): If `true`, the formatter doesn't add `%` to registers
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ecx`
   * 👍 | `false` | `mov %eax,%ecx`
   * @returns {boolean}
   */
  get gasNakedRegisters() {
    const ret = wasm.formatter_gasNakedRegisters(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (gas only): Shows the mnemonic size suffix even when not needed
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `movl %eax,%ecx`
   * 👍 | `false` | `mov %eax,%ecx`
   * @returns {boolean}
   */
  get gasShowMnemonicSizeSuffix() {
    const ret = wasm.formatter_gasShowMnemonicSizeSuffix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (gas only): Add a space after the comma if it's a memory operand
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `(%eax, %ecx, 2)`
   * 👍 | `false` | `(%eax,%ecx,2)`
   * @returns {boolean}
   */
  get gasSpaceAfterMemoryOperandComma() {
    const ret = wasm.formatter_gasSpaceAfterMemoryOperandComma(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Converts an instruction operand index to a formatter operand index. Returns `undefined` if the instruction operand isn't used by the formatter
   *
   * # Throws
   *
   * Throws if `instructionOperand` is invalid
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * - `instructionOperand`: Instruction operand
   * @param {Instruction} instruction
   * @param {number} instructionOperand
   * @returns {number | undefined}
   */
  getFormatterOperand(instruction, instructionOperand) {
    _assertClass(instruction, Instruction);
    const ret = wasm.formatter_getFormatterOperand(this.__wbg_ptr, instruction.__wbg_ptr, instructionOperand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] === Number.MAX_SAFE_INTEGER ? void 0 : ret[0];
  }
  /**
   * Converts a formatter operand index to an instruction operand index. Returns `undefined` if it's an operand added by the formatter
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * - `operand`: Operand number, 0-based. This is a formatter operand and isn't necessarily the same as an instruction operand. See [`operandCount`]
   *
   * [`operandCount`]: #method.operand_count
   * @param {Instruction} instruction
   * @param {number} operand
   * @returns {number | undefined}
   */
  getInstructionOperand(instruction, operand) {
    _assertClass(instruction, Instruction);
    const ret = wasm.formatter_getInstructionOperand(this.__wbg_ptr, instruction.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] === Number.MAX_SAFE_INTEGER ? void 0 : ret[0];
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `0x12345678`
   * 👍 | `4` | `0x1234_5678`
   * @returns {number}
   */
  get hexDigitGroupSize() {
    const ret = wasm.formatter_hexDigitGroupSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Hex number prefix or an empty string, eg. `"0x"`
   *
   * - Default: `""` (masm/nasm/intel), `"0x"` (gas)
   * @returns {string}
   */
  get hexPrefix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_hexPrefix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Hex number suffix or an empty string, eg. `"h"`
   *
   * - Default: `"h"` (masm/nasm/intel), `""` (gas)
   * @returns {string}
   */
  get hexSuffix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_hexSuffix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Add leading zeros to hexadecimal/octal/binary numbers.
   * This option has no effect on branch targets and displacements, use [`branchLeadingZeros`]
   * and [`displacementLeadingZeros`].
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `0x0000000A`/`0000000Ah`
   * 👍 | `false` | `0xA`/`0Ah`
   *
   * [`branchLeadingZeros`]: #method.branch_leading_zeros
   * [`displacementLeadingZeros`]: #method.displacement_leading_zeros
   * @returns {boolean}
   */
  get leadingZeros() {
    const ret = wasm.formatter_leadingZeros(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (masm only): Add a `DS` segment override even if it's not present. Used if it's 16/32-bit code and mem op is a displ
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `mov eax,ds:[12345678]`
   * _ | `false` | `mov eax,[12345678]`
   * @returns {boolean}
   */
  get masmAddDsPrefix32() {
    const ret = wasm.formatter_masmAddDsPrefix32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (masm only): Show displacements in brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `[ecx+1234h]`
   * _ | `false` | `1234h[ecx]`
   * @returns {boolean}
   */
  get masmDisplInBrackets() {
    const ret = wasm.formatter_masmDisplInBrackets(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (masm only): Show symbols in brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `[ecx+symbol]` / `[symbol]`
   * _ | `false` | `symbol[ecx]` / `symbol`
   * @returns {boolean}
   */
  get masmSymbolDisplInBrackets() {
    const ret = wasm.formatter_masmSymbolDisplInBrackets(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Options (a [`MemorySizeOptions`] flags value) that control if the memory size (eg. `DWORD PTR`) is shown or not.
   * This is ignored by the gas (AT&T) formatter.
   *
   * - Default: [`Default`]
   *
   * [`MemorySizeOptions`]: enum.MemorySizeOptions.html
   * [`Default`]: enum.MemorySizeOptions.html#variant.Default
   * @returns {MemorySizeOptions}
   */
  get memorySizeOptions() {
    const ret = wasm.formatter_memorySizeOptions(this.__wbg_ptr);
    return ret;
  }
  /**
   * (nasm only): Shows `BYTE`, `WORD`, `DWORD` or `QWORD` if it's a sign extended immediate operand value
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `or rcx,byte -1`
   * 👍 | `false` | `or rcx,-1`
   * @returns {boolean}
   */
  get nasmShowSignExtendedImmediateSize() {
    const ret = wasm.formatter_nasmShowSignExtendedImmediateSize(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Creates an x86 formatter
   *
   * # Arguments
   *
   * * `syntax`: Formatter syntax, see [`FormatterSyntax`]
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, Formatter, FormatterSyntax } = require("iced-x86");
   *
   * const bytes = new Uint8Array([0x62, 0xF2, 0x4F, 0xDD, 0x72, 0x50, 0x01]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * const formatter = new Formatter(FormatterSyntax.Masm);
   * formatter.uppercaseMnemonics = true;
   * const disasm = formatter.format(instr);
   * assert.equal(disasm, "VCVTNE2PS2BF16 zmm2{k5}{z},zmm6,dword bcst [rax+4]");
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * formatter.free();
   * ```
   *
   * [`FormatterSyntax`]: enum.FormatterSyntax.html
   * @param {FormatterSyntax} syntax
   */
  constructor(syntax) {
    const ret = wasm.formatter_new(syntax);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    this.__wbg_ptr = ret[0];
    FormatterFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Number base (`2`, `8`, `10`, `16`)
   *
   * - Default: `16`
   * @returns {number}
   */
  get numberBase() {
    const ret = wasm.formatter_numberBase(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `12345670`
   * 👍 | `4` | `1234_5670`
   * @returns {number}
   */
  get octalDigitGroupSize() {
    const ret = wasm.formatter_octalDigitGroupSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Octal number prefix or an empty string
   *
   * - Default: `""` (masm/nasm/intel), `"0"` (gas)
   * @returns {string}
   */
  get octalPrefix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_octalPrefix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Octal number suffix or an empty string
   *
   * - Default: `"o"` (masm/nasm/intel), `""` (gas)
   * @returns {string}
   */
  get octalSuffix() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.formatter_octalSuffix(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Returns the operand access ([`OpAccess`]) but only if it's an operand added by the formatter. If it's an
   * operand that is part of [`Instruction`], you should call eg. [`InstructionInfoFactory.info()`].
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * - `operand`: Operand number, 0-based. This is a formatter operand and isn't necessarily the same as an instruction operand. See [`operandCount`]
   *
   * [`OpAccess`]: enum.OpAccess.html
   * [`Instruction`]: struct.Instruction.html
   * [`InstructionInfoFactory.info()`]: struct.InstructionInfoFactory.html#method.info
   * [`operandCount`]: #method.operand_count
   * @param {Instruction} instruction
   * @param {number} operand
   * @returns {OpAccess | undefined}
   */
  opAccess(instruction, operand) {
    _assertClass(instruction, Instruction);
    const ret = wasm.formatter_opAccess(this.__wbg_ptr, instruction.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] === 8 ? void 0 : ret[0];
  }
  /**
   * Gets the number of operands that will be formatted. A formatter can add and remove operands
   *
   * # Arguments
   *
   * - `instruction`: Instruction
   * @param {Instruction} instruction
   * @returns {number}
   */
  operandCount(instruction) {
    _assertClass(instruction, Instruction);
    const ret = wasm.formatter_operandCount(this.__wbg_ptr, instruction.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Use `st(0)` instead of `st` if `st` can be used. Ignored by the nasm formatter.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `fadd st(0),st(3)`
   * 👍 | `false` | `fadd st,st(3)`
   * @returns {boolean}
   */
  get preferSt0() {
    const ret = wasm.formatter_preferSt0(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show `RIP+displ` or the virtual address
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rip+12345678h]`
   * 👍 | `false` | `mov eax,[1029384756AFBECDh]`
   * @returns {boolean}
   */
  get ripRelativeAddresses() {
    const ret = wasm.formatter_ripRelativeAddresses(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show memory operand scale value before the index register
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[8*rdx]`
   * 👍 | `false` | `mov eax,[rdx*8]`
   * @returns {boolean}
   */
  get scaleBeforeIndex() {
    const ret = wasm.formatter_scaleBeforeIndex(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add a leading zero to hex numbers if there's no prefix and the number starts with hex digits `A-F`
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0FFh`
   * _ | `false` | `FFh`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set addLeadingZeroToHexNumbers(value) {
    wasm.formatter_set_addLeadingZeroToHexNumbers(this.__wbg_ptr, value);
  }
  /**
   * Always show the scale value even if it's `*1`
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rbx+rcx*1]`
   * 👍 | `false` | `mov eax,[rbx+rcx]`
   *
   * The scale is always shown if there's an index register but no base register (Intel, MASM and NASM syntax), eg. `mov eax,[rcx*1+10h]` since `[rcx+10h]` uses `rcx` as the base register.
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set alwaysShowScale(value) {
    wasm.formatter_set_alwaysShowScale(this.__wbg_ptr, value);
  }
  /**
   * Always show the effective segment register. If the option is `false`, only show the segment register if
   * there's a segment override prefix.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ds:[ecx]`
   * 👍 | `false` | `mov eax,[ecx]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set alwaysShowSegmentRegister(value) {
    wasm.formatter_set_alwaysShowSegmentRegister(this.__wbg_ptr, value);
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `11010111`
   * 👍 | `4` | `1101_0111`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set binaryDigitGroupSize(value) {
    wasm.formatter_set_binaryDigitGroupSize(this.__wbg_ptr, value);
  }
  /**
   * Binary number prefix or an empty string
   *
   * - Default: `""` (masm/nasm/intel), `"0b"` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set binaryPrefix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_binaryPrefix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Binary number suffix or an empty string
   *
   * - Default: `"b"` (masm/nasm/intel), `""` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set binarySuffix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_binarySuffix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Add leading zeros to branch offsets. Used by `CALL NEAR`, `CALL FAR`, `JMP NEAR`, `JMP FAR`, `Jcc`, `LOOP`, `LOOPcc`, `XBEGIN`
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `je 00000123h`
   * _ | `false` | `je 123h`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set branchLeadingZeros(value) {
    wasm.formatter_set_branchLeadingZeros(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JA` / `JNBE`)
   *
   * The value is a [`CC_a`] enum value.
   *
   * [`CC_a`]: enum.CC_a.html
   *
   * Default: `JA`, `CMOVA`, `SETA`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_a} value
   */
  set cc_a(value) {
    wasm.formatter_set_cc_a(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JAE` / `JNB` / `JNC`)
   *
   * The value is a [`CC_ae`] enum value.
   *
   * [`CC_ae`]: enum.CC_ae.html
   *
   * Default: `JAE`, `CMOVAE`, `SETAE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_ae} value
   */
  set cc_ae(value) {
    wasm.formatter_set_cc_ae(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JB` / `JC` / `JNAE`)
   *
   * The value is a [`CC_b`] enum value.
   *
   * [`CC_b`]: enum.CC_b.html
   *
   * Default: `JB`, `CMOVB`, `SETB`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_b} value
   */
  set cc_b(value) {
    wasm.formatter_set_cc_b(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JBE` / `JNA`)
   *
   * The value is a [`CC_be`] enum value.
   *
   * [`CC_be`]: enum.CC_be.html
   *
   * Default: `JBE`, `CMOVBE`, `SETBE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_be} value
   */
  set cc_be(value) {
    wasm.formatter_set_cc_be(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JE` / `JZ`)
   *
   * The value is a [`CC_e`] enum value.
   *
   * [`CC_e`]: enum.CC_e.html
   *
   * Default: `JE`, `CMOVE`, `SETE`, `LOOPE`, `REPE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_e} value
   */
  set cc_e(value) {
    wasm.formatter_set_cc_e(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JG` / `JNLE`)
   *
   * The value is a [`CC_g`] enum value.
   *
   * [`CC_g`]: enum.CC_g.html
   *
   * Default: `JG`, `CMOVG`, `SETG`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_g} value
   */
  set cc_g(value) {
    wasm.formatter_set_cc_g(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JGE` / `JNL`)
   *
   * The value is a [`CC_ge`] enum value.
   *
   * [`CC_ge`]: enum.CC_ge.html
   *
   * Default: `JGE`, `CMOVGE`, `SETGE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_ge} value
   */
  set cc_ge(value) {
    wasm.formatter_set_cc_ge(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JL` / `JNGE`)
   *
   * The value is a [`CC_l`] enum value.
   *
   * [`CC_l`]: enum.CC_l.html
   *
   * Default: `JL`, `CMOVL`, `SETL`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_l} value
   */
  set cc_l(value) {
    wasm.formatter_set_cc_l(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JLE` / `JNG`)
   *
   * The value is a [`CC_le`] enum value.
   *
   * [`CC_le`]: enum.CC_le.html
   *
   * Default: `JLE`, `CMOVLE`, `SETLE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_le} value
   */
  set cc_le(value) {
    wasm.formatter_set_cc_le(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JNE` / `JNZ`)
   *
   * The value is a [`CC_ne`] enum value.
   *
   * [`CC_ne`]: enum.CC_ne.html
   *
   * Default: `JNE`, `CMOVNE`, `SETNE`, `LOOPNE`, `REPNE`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_ne} value
   */
  set cc_ne(value) {
    wasm.formatter_set_cc_ne(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JNP` / `JPO`)
   *
   * The value is a [`CC_np`] enum value.
   *
   * [`CC_np`]: enum.CC_np.html
   *
   * Default: `JNP`, `CMOVNP`, `SETNP`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_np} value
   */
  set cc_np(value) {
    wasm.formatter_set_cc_np(this.__wbg_ptr, value);
  }
  /**
   * Mnemonic condition code selector (eg. `JP` / `JPE`)
   *
   * The value is a [`CC_p`] enum value.
   *
   * [`CC_p`]: enum.CC_p.html
   *
   * Default: `JP`, `CMOVP`, `SETP`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {CC_p} value
   */
  set cc_p(value) {
    wasm.formatter_set_cc_p(this.__wbg_ptr, value);
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `12345678`
   * 👍 | `3` | `12_345_678`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set decimalDigitGroupSize(value) {
    wasm.formatter_set_decimalDigitGroupSize(this.__wbg_ptr, value);
  }
  /**
   * Decimal number prefix or an empty string
   *
   * - Default: `""`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set decimalPrefix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_decimalPrefix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Decimal number suffix or an empty string
   *
   * - Default: `""`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set decimalSuffix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_decimalSuffix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Digit separator or an empty string. See also eg. [`hexDigitGroupSize`]
   *
   * [`hexDigitGroupSize`]: #method.hex_digit_group_size
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `""` | `0x12345678`
   * _ | `"_"` | `0x1234_5678`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set digitSeparator(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_digitSeparator(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Add leading zeros to displacements
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov al,[eax+00000012h]`
   * 👍 | `false` | `mov al,[eax+12h]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set displacementLeadingZeros(value) {
    wasm.formatter_set_displacementLeadingZeros(this.__wbg_ptr, value);
  }
  /**
   * Character index (0-based) where the first operand is formatted. Can be set to 0 to format it immediately after the mnemonic.
   * At least one space or tab is always added between the mnemonic and the first operand.
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `0` | `mov•rcx,rbp`
   * _ | `8` | `mov•••••rcx,rbp`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set firstOperandCharIndex(value) {
    wasm.formatter_set_firstOperandCharIndex(this.__wbg_ptr, value);
  }
  /**
   * (gas only): If `true`, the formatter doesn't add `%` to registers
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,ecx`
   * 👍 | `false` | `mov %eax,%ecx`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set gasNakedRegisters(value) {
    wasm.formatter_set_gasNakedRegisters(this.__wbg_ptr, value);
  }
  /**
   * (gas only): Shows the mnemonic size suffix even when not needed
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `movl %eax,%ecx`
   * 👍 | `false` | `mov %eax,%ecx`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set gasShowMnemonicSizeSuffix(value) {
    wasm.formatter_set_gasShowMnemonicSizeSuffix(this.__wbg_ptr, value);
  }
  /**
   * (gas only): Add a space after the comma if it's a memory operand
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `(%eax, %ecx, 2)`
   * 👍 | `false` | `(%eax,%ecx,2)`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set gasSpaceAfterMemoryOperandComma(value) {
    wasm.formatter_set_gasSpaceAfterMemoryOperandComma(this.__wbg_ptr, value);
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `0x12345678`
   * 👍 | `4` | `0x1234_5678`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set hexDigitGroupSize(value) {
    wasm.formatter_set_hexDigitGroupSize(this.__wbg_ptr, value);
  }
  /**
   * Hex number prefix or an empty string, eg. `"0x"`
   *
   * - Default: `""` (masm/nasm/intel), `"0x"` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set hexPrefix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_hexPrefix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Hex number suffix or an empty string, eg. `"h"`
   *
   * - Default: `"h"` (masm/nasm/intel), `""` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set hexSuffix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_hexSuffix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Add leading zeros to hexadecimal/octal/binary numbers.
   * This option has no effect on branch targets and displacements, use [`branchLeadingZeros`]
   * and [`displacementLeadingZeros`].
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `0x0000000A`/`0000000Ah`
   * 👍 | `false` | `0xA`/`0Ah`
   *
   * [`branchLeadingZeros`]: #method.branch_leading_zeros
   * [`displacementLeadingZeros`]: #method.displacement_leading_zeros
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set leadingZeros(value) {
    wasm.formatter_set_leadingZeros(this.__wbg_ptr, value);
  }
  /**
   * (masm only): Add a `DS` segment override even if it's not present. Used if it's 16/32-bit code and mem op is a displ
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `mov eax,ds:[12345678]`
   * _ | `false` | `mov eax,[12345678]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set masmAddDsPrefix32(value) {
    wasm.formatter_set_masmAddDsPrefix32(this.__wbg_ptr, value);
  }
  /**
   * (masm only): Show displacements in brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `[ecx+1234h]`
   * _ | `false` | `1234h[ecx]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set masmDisplInBrackets(value) {
    wasm.formatter_set_masmDisplInBrackets(this.__wbg_ptr, value);
  }
  /**
   * (masm only): Show symbols in brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `[ecx+symbol]` / `[symbol]`
   * _ | `false` | `symbol[ecx]` / `symbol`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set masmSymbolDisplInBrackets(value) {
    wasm.formatter_set_masmSymbolDisplInBrackets(this.__wbg_ptr, value);
  }
  /**
   * Options (a [`MemorySizeOptions`] flags value) that control if the memory size (eg. `DWORD PTR`) is shown or not.
   * This is ignored by the gas (AT&T) formatter.
   *
   * - Default: [`Default`]
   *
   * [`MemorySizeOptions`]: enum.MemorySizeOptions.html
   * [`Default`]: enum.MemorySizeOptions.html#variant.Default
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {MemorySizeOptions} value
   */
  set memorySizeOptions(value) {
    wasm.formatter_set_memorySizeOptions(this.__wbg_ptr, value);
  }
  /**
   * (nasm only): Shows `BYTE`, `WORD`, `DWORD` or `QWORD` if it's a sign extended immediate operand value
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `or rcx,byte -1`
   * 👍 | `false` | `or rcx,-1`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set nasmShowSignExtendedImmediateSize(value) {
    wasm.formatter_set_nasmShowSignExtendedImmediateSize(this.__wbg_ptr, value);
  }
  /**
   * Number base (`2`, `8`, `10`, `16`)
   *
   * - Default: `16`
   *
   * # Throws
   *
   * Throws if `value` is not `2`, `8`, `10`, `16`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set numberBase(value) {
    const ret = wasm.formatter_set_numberBase(this.__wbg_ptr, value);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Size of a digit group, see also [`digitSeparator`]
   *
   * [`digitSeparator`]: #method.digit_separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `0` | `12345670`
   * 👍 | `4` | `1234_5670`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set octalDigitGroupSize(value) {
    wasm.formatter_set_octalDigitGroupSize(this.__wbg_ptr, value);
  }
  /**
   * Octal number prefix or an empty string
   *
   * - Default: `""` (masm/nasm/intel), `"0"` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set octalPrefix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_octalPrefix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Octal number suffix or an empty string
   *
   * - Default: `"o"` (masm/nasm/intel), `""` (gas)
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {string} value
   */
  set octalSuffix(value) {
    const ptr0 = passStringToWasm0(value, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.formatter_set_octalSuffix(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * Use `st(0)` instead of `st` if `st` can be used. Ignored by the nasm formatter.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `fadd st(0),st(3)`
   * 👍 | `false` | `fadd st,st(3)`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set preferSt0(value) {
    wasm.formatter_set_preferSt0(this.__wbg_ptr, value);
  }
  /**
   * Show `RIP+displ` or the virtual address
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rip+12345678h]`
   * 👍 | `false` | `mov eax,[1029384756AFBECDh]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set ripRelativeAddresses(value) {
    wasm.formatter_set_ripRelativeAddresses(this.__wbg_ptr, value);
  }
  /**
   * Show memory operand scale value before the index register
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[8*rdx]`
   * 👍 | `false` | `mov eax,[rdx*8]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set scaleBeforeIndex(value) {
    wasm.formatter_set_scaleBeforeIndex(this.__wbg_ptr, value);
  }
  /**
   * Show `NEAR`, `SHORT`, etc if it's a branch instruction
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `je short 1234h`
   * _ | `false` | `je 1234h`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set showBranchSize(value) {
    wasm.formatter_set_showBranchSize(this.__wbg_ptr, value);
  }
  /**
   * Show the original value after the symbol name
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[myfield (12345678)]`
   * 👍 | `false` | `mov eax,[myfield]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set showSymbolAddress(value) {
    wasm.formatter_set_showSymbolAddress(this.__wbg_ptr, value);
  }
  /**
   * Show useless prefixes. If it has useless prefixes, it could be data and not code.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `es rep add eax,ecx`
   * 👍 | `false` | `add eax,ecx`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set showUselessPrefixes(value) {
    wasm.formatter_set_showUselessPrefixes(this.__wbg_ptr, value);
  }
  /**
   * Show zero displacements
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx*2+0]`
   * 👍 | `false` | `mov eax,[rcx*2]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set showZeroDisplacements(value) {
    wasm.formatter_set_showZeroDisplacements(this.__wbg_ptr, value);
  }
  /**
   * Show immediate operands as signed numbers
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,-1`
   * 👍 | `false` | `mov eax,FFFFFFFF`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set signedImmediateOperands(value) {
    wasm.formatter_set_signedImmediateOperands(this.__wbg_ptr, value);
  }
  /**
   * Displacements are signed numbers
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `mov al,[eax-2000h]`
   * _ | `false` | `mov al,[eax+0FFFFE000h]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set signedMemoryDisplacements(value) {
    wasm.formatter_set_signedMemoryDisplacements(this.__wbg_ptr, value);
  }
  /**
   * Small hex numbers (-9 .. 9) are shown in decimal
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `9`
   * _ | `false` | `0x9`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set smallHexNumbersInDecimal(value) {
    wasm.formatter_set_smallHexNumbersInDecimal(this.__wbg_ptr, value);
  }
  /**
   * Add a space between the memory expression and the brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[ rcx+rdx ]`
   * 👍 | `false` | `mov eax,[rcx+rdx]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set spaceAfterMemoryBracket(value) {
    wasm.formatter_set_spaceAfterMemoryBracket(this.__wbg_ptr, value);
  }
  /**
   * Add a space after the operand separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov rax, rcx`
   * 👍 | `false` | `mov rax,rcx`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set spaceAfterOperandSeparator(value) {
    wasm.formatter_set_spaceAfterOperandSeparator(this.__wbg_ptr, value);
  }
  /**
   * Add spaces between memory operand `+` and `-` operators
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx + rdx*8 - 80h]`
   * 👍 | `false` | `mov eax,[rcx+rdx*8-80h]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set spaceBetweenMemoryAddOperators(value) {
    wasm.formatter_set_spaceBetweenMemoryAddOperators(this.__wbg_ptr, value);
  }
  /**
   * Add spaces between memory operand `*` operator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx+rdx * 8-80h]`
   * 👍 | `false` | `mov eax,[rcx+rdx*8-80h]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set spaceBetweenMemoryMulOperators(value) {
    wasm.formatter_set_spaceBetweenMemoryMulOperators(this.__wbg_ptr, value);
  }
  /**
   * Size of a tab character or 0 to use spaces
   *
   * - Default: `0`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {number} value
   */
  set tabSize(value) {
    wasm.formatter_set_tabSize(this.__wbg_ptr, value);
  }
  /**
   * Everything is uppercased, except numbers and their prefixes/suffixes
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `MOV EAX,GS:[RCX*4+0ffh]`
   * 👍 | `false` | `mov eax,gs:[rcx*4+0ffh]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseAll(value) {
    wasm.formatter_set_uppercaseAll(this.__wbg_ptr, value);
  }
  /**
   * Uppercase decorators, eg. `{z}`, `{sae}`, `{rd-sae}` (but not opmask registers: `{k1}`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `vunpcklps xmm2{k5}{Z},xmm6,dword bcst [rax+4]`
   * 👍 | `false` | `vunpcklps xmm2{k5}{z},xmm6,dword bcst [rax+4]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseDecorators(value) {
    wasm.formatter_set_uppercaseDecorators(this.__wbg_ptr, value);
  }
  /**
   * Use uppercase hex digits
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0xFF`
   * _ | `false` | `0xff`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseHex(value) {
    wasm.formatter_set_uppercaseHex(this.__wbg_ptr, value);
  }
  /**
   * Keywords are uppercased (eg. `BYTE PTR`, `SHORT`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov BYTE PTR [rcx],12h`
   * 👍 | `false` | `mov byte ptr [rcx],12h`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseKeywords(value) {
    wasm.formatter_set_uppercaseKeywords(this.__wbg_ptr, value);
  }
  /**
   * Mnemonics are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `MOV rcx,rax`
   * 👍 | `false` | `mov rcx,rax`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseMnemonics(value) {
    wasm.formatter_set_uppercaseMnemonics(this.__wbg_ptr, value);
  }
  /**
   * Prefixes are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `REP stosd`
   * 👍 | `false` | `rep stosd`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercasePrefixes(value) {
    wasm.formatter_set_uppercasePrefixes(this.__wbg_ptr, value);
  }
  /**
   * Registers are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov RCX,[RAX+RDX*8]`
   * 👍 | `false` | `mov rcx,[rax+rdx*8]`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set uppercaseRegisters(value) {
    wasm.formatter_set_uppercaseRegisters(this.__wbg_ptr, value);
  }
  /**
   * Use pseudo instructions
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `vcmpnltsd xmm2,xmm6,xmm3`
   * _ | `false` | `vcmpsd xmm2,xmm6,xmm3,5`
   *
   * # Arguments
   *
   * * `value`: New value
   * @param {boolean} value
   */
  set usePseudoOps(value) {
    wasm.formatter_set_usePseudoOps(this.__wbg_ptr, value);
  }
  /**
   * Show `NEAR`, `SHORT`, etc if it's a branch instruction
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `je short 1234h`
   * _ | `false` | `je 1234h`
   * @returns {boolean}
   */
  get showBranchSize() {
    const ret = wasm.formatter_showBranchSize(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show the original value after the symbol name
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[myfield (12345678)]`
   * 👍 | `false` | `mov eax,[myfield]`
   * @returns {boolean}
   */
  get showSymbolAddress() {
    const ret = wasm.formatter_showSymbolAddress(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show useless prefixes. If it has useless prefixes, it could be data and not code.
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `es rep add eax,ecx`
   * 👍 | `false` | `add eax,ecx`
   * @returns {boolean}
   */
  get showUselessPrefixes() {
    const ret = wasm.formatter_showUselessPrefixes(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show zero displacements
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx*2+0]`
   * 👍 | `false` | `mov eax,[rcx*2]`
   * @returns {boolean}
   */
  get showZeroDisplacements() {
    const ret = wasm.formatter_showZeroDisplacements(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Show immediate operands as signed numbers
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,-1`
   * 👍 | `false` | `mov eax,FFFFFFFF`
   * @returns {boolean}
   */
  get signedImmediateOperands() {
    const ret = wasm.formatter_signedImmediateOperands(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Displacements are signed numbers
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `mov al,[eax-2000h]`
   * _ | `false` | `mov al,[eax+0FFFFE000h]`
   * @returns {boolean}
   */
  get signedMemoryDisplacements() {
    const ret = wasm.formatter_signedMemoryDisplacements(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Small hex numbers (-9 .. 9) are shown in decimal
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `9`
   * _ | `false` | `0x9`
   * @returns {boolean}
   */
  get smallHexNumbersInDecimal() {
    const ret = wasm.formatter_smallHexNumbersInDecimal(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add a space between the memory expression and the brackets
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[ rcx+rdx ]`
   * 👍 | `false` | `mov eax,[rcx+rdx]`
   * @returns {boolean}
   */
  get spaceAfterMemoryBracket() {
    const ret = wasm.formatter_spaceAfterMemoryBracket(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add a space after the operand separator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov rax, rcx`
   * 👍 | `false` | `mov rax,rcx`
   * @returns {boolean}
   */
  get spaceAfterOperandSeparator() {
    const ret = wasm.formatter_spaceAfterOperandSeparator(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add spaces between memory operand `+` and `-` operators
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx + rdx*8 - 80h]`
   * 👍 | `false` | `mov eax,[rcx+rdx*8-80h]`
   * @returns {boolean}
   */
  get spaceBetweenMemoryAddOperators() {
    const ret = wasm.formatter_spaceBetweenMemoryAddOperators(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Add spaces between memory operand `*` operator
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov eax,[rcx+rdx * 8-80h]`
   * 👍 | `false` | `mov eax,[rcx+rdx*8-80h]`
   * @returns {boolean}
   */
  get spaceBetweenMemoryMulOperators() {
    const ret = wasm.formatter_spaceBetweenMemoryMulOperators(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Size of a tab character or 0 to use spaces
   *
   * - Default: `0`
   * @returns {number}
   */
  get tabSize() {
    const ret = wasm.formatter_tabSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Everything is uppercased, except numbers and their prefixes/suffixes
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `MOV EAX,GS:[RCX*4+0ffh]`
   * 👍 | `false` | `mov eax,gs:[rcx*4+0ffh]`
   * @returns {boolean}
   */
  get uppercaseAll() {
    const ret = wasm.formatter_uppercaseAll(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Uppercase decorators, eg. `{z}`, `{sae}`, `{rd-sae}` (but not opmask registers: `{k1}`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `vunpcklps xmm2{k5}{Z},xmm6,dword bcst [rax+4]`
   * 👍 | `false` | `vunpcklps xmm2{k5}{z},xmm6,dword bcst [rax+4]`
   * @returns {boolean}
   */
  get uppercaseDecorators() {
    const ret = wasm.formatter_uppercaseDecorators(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Use uppercase hex digits
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `0xFF`
   * _ | `false` | `0xff`
   * @returns {boolean}
   */
  get uppercaseHex() {
    const ret = wasm.formatter_uppercaseHex(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Keywords are uppercased (eg. `BYTE PTR`, `SHORT`)
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov BYTE PTR [rcx],12h`
   * 👍 | `false` | `mov byte ptr [rcx],12h`
   * @returns {boolean}
   */
  get uppercaseKeywords() {
    const ret = wasm.formatter_uppercaseKeywords(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Mnemonics are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `MOV rcx,rax`
   * 👍 | `false` | `mov rcx,rax`
   * @returns {boolean}
   */
  get uppercaseMnemonics() {
    const ret = wasm.formatter_uppercaseMnemonics(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Prefixes are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `REP stosd`
   * 👍 | `false` | `rep stosd`
   * @returns {boolean}
   */
  get uppercasePrefixes() {
    const ret = wasm.formatter_uppercasePrefixes(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Registers are uppercased
   *
   * Default | Value | Example
   * --------|-------|--------
   * _ | `true` | `mov RCX,[RAX+RDX*8]`
   * 👍 | `false` | `mov rcx,[rax+rdx*8]`
   * @returns {boolean}
   */
  get uppercaseRegisters() {
    const ret = wasm.formatter_uppercaseRegisters(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Use pseudo instructions
   *
   * Default | Value | Example
   * --------|-------|--------
   * 👍 | `true` | `vcmpnltsd xmm2,xmm6,xmm3`
   * _ | `false` | `vcmpsd xmm2,xmm6,xmm3,5`
   * @returns {boolean}
   */
  get usePseudoOps() {
    const ret = wasm.formatter_usePseudoOps(this.__wbg_ptr);
    return ret !== 0;
  }
};
if (Symbol.dispose) Formatter.prototype[Symbol.dispose] = Formatter.prototype.free;
var FormatterSyntax = /* @__PURE__ */ Object.freeze({
  /**
   * GNU Assembler (AT&T)
   */
  Gas: 0,
  "0": "Gas",
  /**
   * Intel XED
   */
  Intel: 1,
  "1": "Intel",
  /**
   * masm
   */
  Masm: 2,
  "2": "Masm",
  /**
   * nasm
   */
  Nasm: 3,
  "3": "Nasm"
});
var Instruction = class _Instruction {
  static __wrap(ptr) {
    const obj = Object.create(_Instruction.prototype);
    obj.__wbg_ptr = ptr;
    InstructionFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    InstructionFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_instruction_free(ptr, 0);
  }
  /**
   * Converts `Jcc/JMP SHORT` to `Jcc/JMP NEAR` and does nothing if it's not a `Jcc/JMP SHORT` instruction
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // jbe short label
   * const bytes = new Uint8Array([0x76, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Jbe_rel8_64);
   * instr.asNearBranch();
   * assert.equal(instr.code, Code.Jbe_rel32_64);
   * instr.asNearBranch();
   * assert.equal(instr.code, Code.Jbe_rel32_64);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   */
  asNearBranch() {
    wasm.instruction_asNearBranch(this.__wbg_ptr);
  }
  /**
   * Converts `Jcc/JMP NEAR` to `Jcc/JMP SHORT` and does nothing if it's not a `Jcc/JMP NEAR` instruction
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // jbe near ptr label
   * const bytes = new Uint8Array([0x0F, 0x86, 0x5A, 0xA5, 0x12, 0x34]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Jbe_rel32_64);
   * instr.asShortBranch();
   * assert.equal(instr.code, Code.Jbe_rel8_64);
   * instr.asShortBranch();
   * assert.equal(instr.code, Code.Jbe_rel8_64);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   */
  asShortBranch() {
    wasm.instruction_asShortBranch(this.__wbg_ptr);
  }
  /**
   * Clones this instance
   * @returns {Instruction}
   */
  clone() {
    const ret = wasm.instruction_clone(this.__wbg_ptr);
    return _Instruction.__wrap(ret);
  }
  /**
   * Gets the code size (a [`CodeSize`] enum value) when the instruction was decoded. This value is informational and can
   * be used by a formatter.
   *
   * [`CodeSize`]: enum.CodeSize.html
   * @returns {CodeSize}
   */
  get codeSize() {
    const ret = wasm.instruction_codeSize(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the instruction code (a [`Code`] enum value), see also [`mnemonic`].
   *
   * [`mnemonic`]: #method.mnemonic
   * [`Code`]: enum.Code.html
   * @returns {Code}
   */
  get code() {
    const ret = wasm.instruction_code(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the condition code (a [`ConditionCode`] enum value) if it's `Jcc`, `SETcc`, `CMOVcc`, `CMPccXADD` else [`ConditionCode.None`] is returned
   *
   * [`ConditionCode`]: enum.ConditionCode.html
   * [`ConditionCode.None`]: enum.ConditionCode.html#variant.None
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { ConditionCode, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // setbe al
   * // jl short label
   * // cmovne ecx,esi
   * // nop
   * const bytes = new Uint8Array([0x0F, 0x96, 0xC0, 0x7C, 0x5A, 0x0F, 0x45, 0xCE, 0x90]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // setbe al
   * const instr = decoder.decode();
   * assert.equal(instr.conditionCode, ConditionCode.be);
   *
   * // jl short label
   * decoder.decodeOut(instr);
   * assert.equal(instr.conditionCode, ConditionCode.l);
   *
   * // cmovne ecx,esi
   * decoder.decodeOut(instr);
   * assert.equal(instr.conditionCode, ConditionCode.ne);
   *
   * // nop
   * decoder.decodeOut(instr);
   * assert.equal(instr.conditionCode, ConditionCode.None);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {ConditionCode}
   */
  get conditionCode() {
    const ret = wasm.instruction_conditionCode(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the CPU or CPUID feature flags (an array of [`CpuidFeature`] values)
   *
   * [`CpuidFeature`]: enum.CpuidFeature.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, CpuidFeature } = require("iced-x86");
   *
   * // vmovaps xmm1,xmm5
   * // vmovaps xmm10{k3}{z},xmm19
   * const bytes = new Uint8Array([0xC5, 0xF8, 0x28, 0xCD, 0x62, 0x31, 0x7C, 0x8B, 0x28, 0xD3]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // vmovaps xmm1,xmm5
   * const instr = decoder.decode();
   * let cpuid = instr.cpuidFeatures();
   * assert.equal(cpuid.length, 1);
   * assert.equal(cpuid[0], CpuidFeature.AVX);
   *
   * // vmovaps xmm10{k3}{z},xmm19
   * decoder.decodeOut(instr);
   * cpuid = instr.cpuidFeatures();
   * assert.equal(cpuid.length, 2);
   * assert.equal(cpuid[0], CpuidFeature.AVX512VL);
   * assert.equal(cpuid[1], CpuidFeature.AVX512F);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {Int32Array}
   */
  cpuidFeatures() {
    const ret = wasm.instruction_cpuidFeatures(this.__wbg_ptr);
    var v1 = getArrayI32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
  }
  /**
   * Creates a new near/short branch instruction
   *
   * # Throws
   *
   * Throws if the created instruction doesn't have a near branch operand
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `target`: Target address
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {bigint} target
   * @returns {Instruction}
   */
  static createBranch(code, target) {
    const ret = wasm.instruction_createBranch(code, target);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `CMPSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createCmpsb(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createCmpsb(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `CMPSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createCmpsd(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createCmpsd(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `CMPSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createCmpsq(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createCmpsq(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `CMPSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createCmpsw(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createCmpsw(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @returns {Instruction}
   */
  static createDeclareByte_10(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9) {
    const ret = wasm.instruction_createDeclareByte_10(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @returns {Instruction}
   */
  static createDeclareByte_11(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10) {
    const ret = wasm.instruction_createDeclareByte_11(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * * `b11`: Byte 11
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @param {number} b11
   * @returns {Instruction}
   */
  static createDeclareByte_12(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11) {
    const ret = wasm.instruction_createDeclareByte_12(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * * `b11`: Byte 11
   * * `b12`: Byte 12
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @param {number} b11
   * @param {number} b12
   * @returns {Instruction}
   */
  static createDeclareByte_13(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12) {
    const ret = wasm.instruction_createDeclareByte_13(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * * `b11`: Byte 11
   * * `b12`: Byte 12
   * * `b13`: Byte 13
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @param {number} b11
   * @param {number} b12
   * @param {number} b13
   * @returns {Instruction}
   */
  static createDeclareByte_14(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13) {
    const ret = wasm.instruction_createDeclareByte_14(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * * `b11`: Byte 11
   * * `b12`: Byte 12
   * * `b13`: Byte 13
   * * `b14`: Byte 14
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @param {number} b11
   * @param {number} b12
   * @param {number} b13
   * @param {number} b14
   * @returns {Instruction}
   */
  static createDeclareByte_15(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14) {
    const ret = wasm.instruction_createDeclareByte_15(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * * `b9`: Byte 9
   * * `b10`: Byte 10
   * * `b11`: Byte 11
   * * `b12`: Byte 12
   * * `b13`: Byte 13
   * * `b14`: Byte 14
   * * `b15`: Byte 15
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @param {number} b9
   * @param {number} b10
   * @param {number} b11
   * @param {number} b12
   * @param {number} b13
   * @param {number} b14
   * @param {number} b15
   * @returns {Instruction}
   */
  static createDeclareByte_16(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14, b15) {
    const ret = wasm.instruction_createDeclareByte_16(b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14, b15);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * @param {number} b0
   * @returns {Instruction}
   */
  static createDeclareByte_1(b0) {
    const ret = wasm.instruction_createDeclareByte_1(b0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * @param {number} b0
   * @param {number} b1
   * @returns {Instruction}
   */
  static createDeclareByte_2(b0, b1) {
    const ret = wasm.instruction_createDeclareByte_2(b0, b1);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @returns {Instruction}
   */
  static createDeclareByte_3(b0, b1, b2) {
    const ret = wasm.instruction_createDeclareByte_3(b0, b1, b2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @returns {Instruction}
   */
  static createDeclareByte_4(b0, b1, b2, b3) {
    const ret = wasm.instruction_createDeclareByte_4(b0, b1, b2, b3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @returns {Instruction}
   */
  static createDeclareByte_5(b0, b1, b2, b3, b4) {
    const ret = wasm.instruction_createDeclareByte_5(b0, b1, b2, b3, b4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @returns {Instruction}
   */
  static createDeclareByte_6(b0, b1, b2, b3, b4, b5) {
    const ret = wasm.instruction_createDeclareByte_6(b0, b1, b2, b3, b4, b5);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @returns {Instruction}
   */
  static createDeclareByte_7(b0, b1, b2, b3, b4, b5, b6) {
    const ret = wasm.instruction_createDeclareByte_7(b0, b1, b2, b3, b4, b5, b6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @returns {Instruction}
   */
  static createDeclareByte_8(b0, b1, b2, b3, b4, b5, b6, b7) {
    const ret = wasm.instruction_createDeclareByte_8(b0, b1, b2, b3, b4, b5, b6, b7);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Arguments
   *
   * * `b0`: Byte 0
   * * `b1`: Byte 1
   * * `b2`: Byte 2
   * * `b3`: Byte 3
   * * `b4`: Byte 4
   * * `b5`: Byte 5
   * * `b6`: Byte 6
   * * `b7`: Byte 7
   * * `b8`: Byte 8
   * @param {number} b0
   * @param {number} b1
   * @param {number} b2
   * @param {number} b3
   * @param {number} b4
   * @param {number} b5
   * @param {number} b6
   * @param {number} b7
   * @param {number} b8
   * @returns {Instruction}
   */
  static createDeclareByte_9(b0, b1, b2, b3, b4, b5, b6, b7, b8) {
    const ret = wasm.instruction_createDeclareByte_9(b0, b1, b2, b3, b4, b5, b6, b7, b8);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `db`/`.byte` asm directive
   *
   * # Throws
   *
   * Throws if `data.length` is not 1-16
   *
   * # Arguments
   *
   * * `data`: Data
   * @param {Uint8Array | number[]} data
   * @returns {Instruction}
   */
  static createDeclareByte(data) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.instruction_createDeclareByte(ptr0, len0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dd`/`.int` asm directive
   *
   * # Arguments
   *
   * * `d0`: Dword 0
   * @param {number} d0
   * @returns {Instruction}
   */
  static createDeclareDword_1(d0) {
    const ret = wasm.instruction_createDeclareDword_1(d0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dd`/`.int` asm directive
   *
   * # Arguments
   *
   * * `d0`: Dword 0
   * * `d1`: Dword 1
   * @param {number} d0
   * @param {number} d1
   * @returns {Instruction}
   */
  static createDeclareDword_2(d0, d1) {
    const ret = wasm.instruction_createDeclareDword_2(d0, d1);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dd`/`.int` asm directive
   *
   * # Arguments
   *
   * * `d0`: Dword 0
   * * `d1`: Dword 1
   * * `d2`: Dword 2
   * @param {number} d0
   * @param {number} d1
   * @param {number} d2
   * @returns {Instruction}
   */
  static createDeclareDword_3(d0, d1, d2) {
    const ret = wasm.instruction_createDeclareDword_3(d0, d1, d2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dd`/`.int` asm directive
   *
   * # Arguments
   *
   * * `d0`: Dword 0
   * * `d1`: Dword 1
   * * `d2`: Dword 2
   * * `d3`: Dword 3
   * @param {number} d0
   * @param {number} d1
   * @param {number} d2
   * @param {number} d3
   * @returns {Instruction}
   */
  static createDeclareDword_4(d0, d1, d2, d3) {
    const ret = wasm.instruction_createDeclareDword_4(d0, d1, d2, d3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dd`/`.int` asm directive
   *
   * # Throws
   *
   * Throws if `data.length` is not 1-4
   *
   * # Arguments
   *
   * * `data`: Data
   * @param {Uint32Array | number[]} data
   * @returns {Instruction}
   */
  static createDeclareDword(data) {
    const ptr0 = passArray32ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.instruction_createDeclareDword(ptr0, len0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dq`/`.quad` asm directive
   *
   * # Arguments
   *
   * * `q0`: Qword 0
   * @param {bigint} q0
   * @returns {Instruction}
   */
  static createDeclareQword_1(q0) {
    const ret = wasm.instruction_createDeclareQword_1(q0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dq`/`.quad` asm directive
   *
   * # Arguments
   *
   * * `q0`: Qword 0
   * * `q1`: Qword 1
   * @param {bigint} q0
   * @param {bigint} q1
   * @returns {Instruction}
   */
  static createDeclareQword_2(q0, q1) {
    const ret = wasm.instruction_createDeclareQword_2(q0, q1);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dq`/`.quad` asm directive
   *
   * # Throws
   *
   * Throws if `data.length` is not 1-2
   *
   * # Arguments
   *
   * * `data`: Data
   * @param {BigUint64Array | bigint[]} data
   * @returns {Instruction}
   */
  static createDeclareQword(data) {
    const ptr0 = passArray64ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.instruction_createDeclareQword(ptr0, len0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * @param {number} w0
   * @returns {Instruction}
   */
  static createDeclareWord_1(w0) {
    const ret = wasm.instruction_createDeclareWord_1(w0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * @param {number} w0
   * @param {number} w1
   * @returns {Instruction}
   */
  static createDeclareWord_2(w0, w1) {
    const ret = wasm.instruction_createDeclareWord_2(w0, w1);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @returns {Instruction}
   */
  static createDeclareWord_3(w0, w1, w2) {
    const ret = wasm.instruction_createDeclareWord_3(w0, w1, w2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * * `w3`: Word 3
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @param {number} w3
   * @returns {Instruction}
   */
  static createDeclareWord_4(w0, w1, w2, w3) {
    const ret = wasm.instruction_createDeclareWord_4(w0, w1, w2, w3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * * `w3`: Word 3
   * * `w4`: Word 4
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @param {number} w3
   * @param {number} w4
   * @returns {Instruction}
   */
  static createDeclareWord_5(w0, w1, w2, w3, w4) {
    const ret = wasm.instruction_createDeclareWord_5(w0, w1, w2, w3, w4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * * `w3`: Word 3
   * * `w4`: Word 4
   * * `w5`: Word 5
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @param {number} w3
   * @param {number} w4
   * @param {number} w5
   * @returns {Instruction}
   */
  static createDeclareWord_6(w0, w1, w2, w3, w4, w5) {
    const ret = wasm.instruction_createDeclareWord_6(w0, w1, w2, w3, w4, w5);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * * `w3`: Word 3
   * * `w4`: Word 4
   * * `w5`: Word 5
   * * `w6`: Word 6
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @param {number} w3
   * @param {number} w4
   * @param {number} w5
   * @param {number} w6
   * @returns {Instruction}
   */
  static createDeclareWord_7(w0, w1, w2, w3, w4, w5, w6) {
    const ret = wasm.instruction_createDeclareWord_7(w0, w1, w2, w3, w4, w5, w6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Arguments
   *
   * * `w0`: Word 0
   * * `w1`: Word 1
   * * `w2`: Word 2
   * * `w3`: Word 3
   * * `w4`: Word 4
   * * `w5`: Word 5
   * * `w6`: Word 6
   * * `w7`: Word 7
   * @param {number} w0
   * @param {number} w1
   * @param {number} w2
   * @param {number} w3
   * @param {number} w4
   * @param {number} w5
   * @param {number} w6
   * @param {number} w7
   * @returns {Instruction}
   */
  static createDeclareWord_8(w0, w1, w2, w3, w4, w5, w6, w7) {
    const ret = wasm.instruction_createDeclareWord_8(w0, w1, w2, w3, w4, w5, w6, w7);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `dw`/`.word` asm directive
   *
   * # Throws
   *
   * Throws if `data.length` is not 1-8
   *
   * # Arguments
   *
   * * `data`: Data
   * @param {Uint16Array | number[]} data
   * @returns {Instruction}
   */
  static createDeclareWord(data) {
    const ptr0 = passArray16ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.instruction_createDeclareWord(ptr0, len0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a new far branch instruction
   *
   * # Throws
   *
   * Throws if the created instruction doesn't have a far branch operand
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `selector`: Selector/segment value
   * * `offset`: Offset
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {number} selector
   * @param {number} offset
   * @returns {Instruction}
   */
  static createFarBranch(code, selector, offset) {
    const ret = wasm.instruction_createFarBranch(code, selector, offset);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate1`: op0: Immediate value
   * * `immediate2`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createI32I32(code, immediate1, immediate2) {
    const ret = wasm.instruction_createI32I32(code, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate`: op0: Immediate value
   * * `register`: op1: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {number} immediate
   * @param {Register} register
   * @returns {Instruction}
   */
  static createI32Reg(code, immediate, register) {
    const ret = wasm.instruction_createI32Reg(code, immediate, register);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 1 operand
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate`: op0: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createI32(code, immediate) {
    const ret = wasm.instruction_createI32(code, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `INSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createInsb(addressSize, repPrefix) {
    const ret = wasm.instruction_createInsb(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `INSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createInsd(addressSize, repPrefix) {
    const ret = wasm.instruction_createInsd(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `INSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createInsw(addressSize, repPrefix) {
    const ret = wasm.instruction_createInsw(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `LODSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createLodsb(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createLodsb(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `LODSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createLodsd(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createLodsd(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `LODSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createLodsq(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createLodsq(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `LODSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createLodsw(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createLodsw(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MASKMOVDQU` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `register1`: Register (a [`Register`] enum value)
   * * `register2`: Register (a [`Register`] enum value)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {number} addressSize
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} segmentPrefix
   * @returns {Instruction}
   */
  static createMaskmovdqu(addressSize, register1, register2, segmentPrefix) {
    const ret = wasm.instruction_createMaskmovdqu(addressSize, register1, register2, segmentPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MASKMOVQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `register1`: Register (a [`Register`] enum value)
   * * `register2`: Register (a [`Register`] enum value)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {number} addressSize
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} segmentPrefix
   * @returns {Instruction}
   */
  static createMaskmovq(addressSize, register1, register2, segmentPrefix) {
    const ret = wasm.instruction_createMaskmovq(addressSize, register1, register2, segmentPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createMemI32(code, memory, immediate) {
    const val2 = +code;
    const val3 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemI32(val2, ptr0, val3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `register`: op1: Register (a [`Register`] enum value)
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {Register} register
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createMemRegI32(code, memory, register, immediate) {
    const val2 = +code;
    const val3 = +register;
    const val4 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemRegI32(val2, ptr0, val3, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `register1`: op1: Register (a [`Register`] enum value)
   * * `register2`: op2: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {Register} register1
   * @param {Register} register2
   * @returns {Instruction}
   */
  static createMemRegReg(code, memory, register1, register2) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemRegReg(val2, ptr0, val3, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `register`: op1: Register (a [`Register`] enum value)
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {Register} register
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createMemRegU32(code, memory, register, immediate) {
    const val2 = +code;
    const val3 = +register;
    const val4 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemRegU32(val2, ptr0, val3, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `register`: op1: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {Register} register
   * @returns {Instruction}
   */
  static createMemReg(code, memory, register) {
    const val2 = +code;
    const val3 = +register;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemReg(val2, ptr0, val3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createMemU32(code, memory, immediate) {
    const val2 = +code;
    const val3 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMemU32(val2, ptr0, val3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 1 operand
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `memory`: op0: Memory operand
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {MemoryOperand} memory
   * @returns {Instruction}
   */
  static createMem(code, memory) {
    const val2 = +code;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createMem(val2, ptr0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MOVSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createMovsb(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createMovsb(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MOVSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createMovsd(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createMovsd(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MOVSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createMovsq(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createMovsq(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `MOVSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createMovsw(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createMovsw(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `OUTSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createOutsb(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createOutsb(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `OUTSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createOutsd(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createOutsd(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `OUTSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`Register.None`]: enum.Register.html#variant.None
   * [`Register`]: enum.Register.html
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {Register} segmentPrefix
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createOutsw(addressSize, segmentPrefix, repPrefix) {
    const ret = wasm.instruction_createOutsw(addressSize, segmentPrefix, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate1`: op1: Immediate value
   * * `immediate2`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createRegI32I32(code, register, immediate1, immediate2) {
    const ret = wasm.instruction_createRegI32I32(code, register, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegI32(code, register, immediate) {
    const ret = wasm.instruction_createRegI32(code, register, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {bigint} immediate
   * @returns {Instruction}
   */
  static createRegI64(code, register, immediate) {
    const ret = wasm.instruction_createRegI64(code, register, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `memory`: op1: Memory operand
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegMemI32(code, register, memory, immediate) {
    const val2 = +code;
    const val3 = +register;
    const val4 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegMemI32(val2, val3, ptr0, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `memory`: op1: Memory operand
   * * `register2`: op2: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {MemoryOperand} memory
   * @param {Register} register2
   * @returns {Instruction}
   */
  static createRegMemReg(code, register1, memory, register2) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegMemReg(val2, val3, ptr0, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `memory`: op1: Memory operand
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegMemU32(code, register, memory, immediate) {
    const val2 = +code;
    const val3 = +register;
    const val4 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegMemU32(val2, val3, ptr0, val4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `memory`: op1: Memory operand
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {MemoryOperand} memory
   * @returns {Instruction}
   */
  static createRegMem(code, register, memory) {
    const val2 = +code;
    const val3 = +register;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegMem(val2, val3, ptr0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `immediate1`: op2: Immediate value
   * * `immediate2`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createRegRegI32I32(code, register1, register2, immediate1, immediate2) {
    const ret = wasm.instruction_createRegRegI32I32(code, register1, register2, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegI32(code, register1, register2, immediate) {
    const ret = wasm.instruction_createRegRegI32(code, register1, register2, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   * * `immediate`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegMemI32(code, register1, register2, memory, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMemI32(val2, val3, val4, ptr0, val5);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   * * `register3`: op3: Register (a [`Register`] enum value)
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @param {Register} register3
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegMemRegI32(code, register1, register2, memory, register3, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    const val6 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMemRegI32(val2, val3, val4, ptr0, val5, val6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   * * `register3`: op3: Register (a [`Register`] enum value)
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @param {Register} register3
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegMemRegU32(code, register1, register2, memory, register3, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    const val6 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMemRegU32(val2, val3, val4, ptr0, val5, val6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   * * `register3`: op3: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @param {Register} register3
   * @returns {Instruction}
   */
  static createRegRegMemReg(code, register1, register2, memory, register3) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMemReg(val2, val3, val4, ptr0, val5);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   * * `immediate`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegMemU32(code, register1, register2, memory, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMemU32(val2, val3, val4, ptr0, val5);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `memory`: op2: Memory operand
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {MemoryOperand} memory
   * @returns {Instruction}
   */
  static createRegRegMem(code, register1, register2, memory) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegMem(val2, val3, val4, ptr0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `immediate`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegI32(code, register1, register2, register3, immediate) {
    const ret = wasm.instruction_createRegRegRegI32(code, register1, register2, register3, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `memory`: op3: Memory operand
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegMemI32(code, register1, register2, register3, memory, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    const val6 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegRegMemI32(val2, val3, val4, val5, ptr0, val6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `memory`: op3: Memory operand
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {MemoryOperand} memory
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegMemU32(code, register1, register2, register3, memory, immediate) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    const val6 = +immediate;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegRegMemU32(val2, val3, val4, val5, ptr0, val6);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `memory`: op3: Memory operand
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {MemoryOperand} memory
   * @returns {Instruction}
   */
  static createRegRegRegMem(code, register1, register2, register3, memory) {
    const val2 = +code;
    const val3 = +register1;
    const val4 = +register2;
    const val5 = +register3;
    _assertClass(memory, MemoryOperand);
    var ptr0 = memory.__destroy_into_raw();
    const ret = wasm.instruction_createRegRegRegMem(val2, val3, val4, val5, ptr0);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `register4`: op3: Register (a [`Register`] enum value)
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {Register} register4
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegRegI32(code, register1, register2, register3, register4, immediate) {
    const ret = wasm.instruction_createRegRegRegRegI32(code, register1, register2, register3, register4, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 5 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `register4`: op3: Register (a [`Register`] enum value)
   * * `immediate`: op4: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {Register} register4
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegRegU32(code, register1, register2, register3, register4, immediate) {
    const ret = wasm.instruction_createRegRegRegRegU32(code, register1, register2, register3, register4, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `register4`: op3: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {Register} register4
   * @returns {Instruction}
   */
  static createRegRegRegReg(code, register1, register2, register3, register4) {
    const ret = wasm.instruction_createRegRegRegReg(code, register1, register2, register3, register4);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   * * `immediate`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegRegU32(code, register1, register2, register3, immediate) {
    const ret = wasm.instruction_createRegRegRegU32(code, register1, register2, register3, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `register3`: op2: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} register3
   * @returns {Instruction}
   */
  static createRegRegReg(code, register1, register2, register3) {
    const ret = wasm.instruction_createRegRegReg(code, register1, register2, register3);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 4 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `immediate1`: op2: Immediate value
   * * `immediate2`: op3: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createRegRegU32U32(code, register1, register2, immediate1, immediate2) {
    const ret = wasm.instruction_createRegRegU32U32(code, register1, register2, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   * * `immediate`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegRegU32(code, register1, register2, immediate) {
    const ret = wasm.instruction_createRegRegU32(code, register1, register2, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register1`: op0: Register (a [`Register`] enum value)
   * * `register2`: op1: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register1
   * @param {Register} register2
   * @returns {Instruction}
   */
  static createRegReg(code, register1, register2) {
    const ret = wasm.instruction_createRegReg(code, register1, register2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 3 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate1`: op1: Immediate value
   * * `immediate2`: op2: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createRegU32U32(code, register, immediate1, immediate2) {
    const ret = wasm.instruction_createRegU32U32(code, register, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createRegU32(code, register, immediate) {
    const ret = wasm.instruction_createRegU32(code, register, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   * * `immediate`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @param {bigint} immediate
   * @returns {Instruction}
   */
  static createRegU64(code, register, immediate) {
    const ret = wasm.instruction_createRegU64(code, register, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 1 operand
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `register`: op0: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {Register} register
   * @returns {Instruction}
   */
  static createReg(code, register) {
    const ret = wasm.instruction_createReg(code, register);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP INSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepInsb(addressSize) {
    const ret = wasm.instruction_createRepInsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP INSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepInsd(addressSize) {
    const ret = wasm.instruction_createRepInsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP INSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepInsw(addressSize) {
    const ret = wasm.instruction_createRepInsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP LODSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepLodsb(addressSize) {
    const ret = wasm.instruction_createRepLodsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP LODSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepLodsd(addressSize) {
    const ret = wasm.instruction_createRepLodsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP LODSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepLodsq(addressSize) {
    const ret = wasm.instruction_createRepLodsq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP LODSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepLodsw(addressSize) {
    const ret = wasm.instruction_createRepLodsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP MOVSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepMovsb(addressSize) {
    const ret = wasm.instruction_createRepMovsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP MOVSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepMovsd(addressSize) {
    const ret = wasm.instruction_createRepMovsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP MOVSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepMovsq(addressSize) {
    const ret = wasm.instruction_createRepMovsq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP MOVSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepMovsw(addressSize) {
    const ret = wasm.instruction_createRepMovsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP OUTSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepOutsb(addressSize) {
    const ret = wasm.instruction_createRepOutsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP OUTSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepOutsd(addressSize) {
    const ret = wasm.instruction_createRepOutsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP OUTSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepOutsw(addressSize) {
    const ret = wasm.instruction_createRepOutsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP STOSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepStosb(addressSize) {
    const ret = wasm.instruction_createRepStosb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP STOSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepStosd(addressSize) {
    const ret = wasm.instruction_createRepStosd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP STOSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepStosq(addressSize) {
    const ret = wasm.instruction_createRepStosq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REP STOSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepStosw(addressSize) {
    const ret = wasm.instruction_createRepStosw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE CMPSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeCmpsb(addressSize) {
    const ret = wasm.instruction_createRepeCmpsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE CMPSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeCmpsd(addressSize) {
    const ret = wasm.instruction_createRepeCmpsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE CMPSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeCmpsq(addressSize) {
    const ret = wasm.instruction_createRepeCmpsq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE CMPSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeCmpsw(addressSize) {
    const ret = wasm.instruction_createRepeCmpsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE SCASB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeScasb(addressSize) {
    const ret = wasm.instruction_createRepeScasb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE SCASD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeScasd(addressSize) {
    const ret = wasm.instruction_createRepeScasd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE SCASQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeScasq(addressSize) {
    const ret = wasm.instruction_createRepeScasq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPE SCASW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepeScasw(addressSize) {
    const ret = wasm.instruction_createRepeScasw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE CMPSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneCmpsb(addressSize) {
    const ret = wasm.instruction_createRepneCmpsb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE CMPSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneCmpsd(addressSize) {
    const ret = wasm.instruction_createRepneCmpsd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE CMPSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneCmpsq(addressSize) {
    const ret = wasm.instruction_createRepneCmpsq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE CMPSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneCmpsw(addressSize) {
    const ret = wasm.instruction_createRepneCmpsw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE SCASB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneScasb(addressSize) {
    const ret = wasm.instruction_createRepneScasb(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE SCASD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneScasd(addressSize) {
    const ret = wasm.instruction_createRepneScasd(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE SCASQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneScasq(addressSize) {
    const ret = wasm.instruction_createRepneScasq(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `REPNE SCASW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * @param {number} addressSize
   * @returns {Instruction}
   */
  static createRepneScasw(addressSize) {
    const ret = wasm.instruction_createRepneScasw(addressSize);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `SCASB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createScasb(addressSize, repPrefix) {
    const ret = wasm.instruction_createScasb(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `SCASD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createScasd(addressSize, repPrefix) {
    const ret = wasm.instruction_createScasd(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `SCASQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createScasq(addressSize, repPrefix) {
    const ret = wasm.instruction_createScasq(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `SCASW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createScasw(addressSize, repPrefix) {
    const ret = wasm.instruction_createScasw(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `STOSB` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createStosb(addressSize, repPrefix) {
    const ret = wasm.instruction_createStosb(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `STOSD` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createStosd(addressSize, repPrefix) {
    const ret = wasm.instruction_createStosd(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `STOSQ` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createStosq(addressSize, repPrefix) {
    const ret = wasm.instruction_createStosq(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `STOSW` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `repPrefix`: Rep prefix or [`RepPrefixKind.None`] (a [`RepPrefixKind`] enum value)
   *
   * [`RepPrefixKind.None`]: enum.RepPrefixKind.html#variant.None
   * [`RepPrefixKind`]: enum.RepPrefixKind.html
   * @param {number} addressSize
   * @param {RepPrefixKind} repPrefix
   * @returns {Instruction}
   */
  static createStosw(addressSize, repPrefix) {
    const ret = wasm.instruction_createStosw(addressSize, repPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate`: op0: Immediate value
   * * `register`: op1: Register (a [`Register`] enum value)
   *
   * [`Code`]: enum.Code.html
   * [`Register`]: enum.Register.html
   * @param {Code} code
   * @param {number} immediate
   * @param {Register} register
   * @returns {Instruction}
   */
  static createU32Reg(code, immediate, register) {
    const ret = wasm.instruction_createU32Reg(code, immediate, register);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 2 operands
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate1`: op0: Immediate value
   * * `immediate2`: op1: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {number} immediate1
   * @param {number} immediate2
   * @returns {Instruction}
   */
  static createU32U32(code, immediate1, immediate2) {
    const ret = wasm.instruction_createU32U32(code, immediate1, immediate2);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with 1 operand
   *
   * # Throws
   *
   * Throws if one of the operands is invalid (basic checks)
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   * * `immediate`: op0: Immediate value
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @param {number} immediate
   * @returns {Instruction}
   */
  static createU32(code, immediate) {
    const ret = wasm.instruction_createU32(code, immediate);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a `VMASKMOVDQU` instruction
   *
   * # Throws
   *
   * Throws if `addressSize` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `addressSize`: 16, 32, or 64
   * * `register1`: Register (a [`Register`] enum value)
   * * `register2`: Register (a [`Register`] enum value)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] enum value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {number} addressSize
   * @param {Register} register1
   * @param {Register} register2
   * @param {Register} segmentPrefix
   * @returns {Instruction}
   */
  static createVmaskmovdqu(addressSize, register1, register2, segmentPrefix) {
    const ret = wasm.instruction_createVmaskmovdqu(addressSize, register1, register2, segmentPrefix);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates a new `XBEGIN` instruction
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32, or 64
   * * `target`: Target address
   * @param {number} bitness
   * @param {bigint} target
   * @returns {Instruction}
   */
  static createXbegin(bitness, target) {
    const ret = wasm.instruction_createXbegin(bitness, target);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return _Instruction.__wrap(ret[0]);
  }
  /**
   * Creates an instruction with no operands
   *
   * # Arguments
   *
   * * `code`: Code value (a [`Code`] enum value)
   *
   * [`Code`]: enum.Code.html
   * @param {Code} code
   * @returns {Instruction}
   */
  static create(code) {
    const ret = wasm.instruction_create(code);
    return _Instruction.__wrap(ret);
  }
  /**
   * Gets the number of elements in a `db`/`dw`/`dd`/`dq` directive.
   * Can only be called if [`code`] is [`Code.DeclareByte`], [`Code.DeclareWord`], [`Code.DeclareDword`], [`Code.DeclareQword`]
   *
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   * @returns {number}
   */
  get declareDataLength() {
    const ret = wasm.instruction_declareDataLength(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Instruction encoding (a [`EncodingKind`] enum value), eg. Legacy, 3DNow!, VEX, EVEX, XOP
   *
   * [`EncodingKind`]: enum.EncodingKind.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, EncodingKind } = require("iced-x86");
   *
   * // vmovaps xmm1,xmm5
   * const bytes = new Uint8Array([0xC5, 0xF8, 0x28, 0xCD]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * assert.equal(instr.encoding, EncodingKind.VEX);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {EncodingKind}
   */
  get encoding() {
    const ret = wasm.instruction_encoding(this.__wbg_ptr);
    return ret;
  }
  /**
   * Checks if two instructions are equal, comparing all bits, not ignoring anything. `equals()` ignores some fields.
   * @param {Instruction} other
   * @returns {boolean}
   */
  equalsAllBits(other) {
    _assertClass(other, _Instruction);
    const ret = wasm.instruction_equalsAllBits(this.__wbg_ptr, other.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if this instance is equal to another instance. It ignores some fields,
   * such as the IP address, code size, etc.
   * @param {Instruction} other
   * @returns {boolean}
   */
  equals(other) {
    _assertClass(other, _Instruction);
    const ret = wasm.instruction_equals(this.__wbg_ptr, other.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the operand's branch target. Use this method if the operand has kind [`OpKind.FarBranch16`]
   *
   * [`OpKind.FarBranch16`]: enum.OpKind.html#variant.FarBranch16
   * @returns {number}
   */
  get farBranch16() {
    const ret = wasm.instruction_farBranch16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's branch target. Use this method if the operand has kind [`OpKind.FarBranch32`]
   *
   * [`OpKind.FarBranch32`]: enum.OpKind.html#variant.FarBranch32
   * @returns {number}
   */
  get farBranch32() {
    const ret = wasm.instruction_farBranch32(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the operand's branch target selector. Use this method if the operand has kind [`OpKind.FarBranch16`] or [`OpKind.FarBranch32`]
   *
   * [`OpKind.FarBranch16`]: enum.OpKind.html#variant.FarBranch16
   * [`OpKind.FarBranch32`]: enum.OpKind.html#variant.FarBranch32
   * @returns {number}
   */
  get farBranchSelector() {
    const ret = wasm.instruction_farBranchSelector(this.__wbg_ptr);
    return ret;
  }
  /**
   * Control flow info (a [`FlowControl`] enum value)
   *
   * [`FlowControl`]: enum.FlowControl.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, FlowControl } = require("iced-x86");
   *
   * // or ecx,esi
   * // ud0 rcx,rsi
   * // call rcx
   * const bytes = new Uint8Array([0x0B, 0xCE, 0x48, 0x0F, 0xFF, 0xCE, 0xFF, 0xD1]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // or ecx,esi
   * const instr = decoder.decode();
   * assert.equal(instr.flowControl, FlowControl.Next);
   *
   * // ud0 rcx,rsi
   * decoder.decodeOut(instr);
   * assert.equal(instr.flowControl, FlowControl.Exception);
   *
   * // call rcx
   * decoder.decodeOut(instr);
   * assert.equal(instr.flowControl, FlowControl.IndirectCall);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {FlowControl}
   */
  get flowControl() {
    const ret = wasm.instruction_flowControl(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if it's a conditional push/pop (eg. `FPTAN` or `FSINCOS`)
   * @returns {boolean}
   */
  get fpuCondWritesTop() {
    const ret = wasm.instruction_fpuCondWritesTop(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Used if [`fpuWritesTop()`] is `true`:
   *
   * Value added to `TOP`.
   *
   * This is negative if it pushes one or more values and positive if it pops one or more values
   * and `0` if it writes to `TOP` (eg. `FLDENV`, etc) without pushing/popping anything.
   *
   * [`fpuWritesTop()`]: #method.fpu_writes_top
   * @returns {number}
   */
  get fpuTopIncrement() {
    const ret = wasm.instruction_fpuTopIncrement(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if `TOP` is written (it's a conditional/unconditional push/pop, `FNSAVE`, `FLDENV`, etc)
   * @returns {boolean}
   */
  get fpuWritesTop() {
    const ret = wasm.instruction_fpuWritesTop(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets a `db` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareByte`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-15)
   * @param {number} index
   * @returns {number}
   */
  getDeclareByteValueI8(index) {
    const ret = wasm.instruction_getDeclareByteValueI8(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets a `db` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareByte`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-15)
   * @param {number} index
   * @returns {number}
   */
  getDeclareByteValue(index) {
    const ret = wasm.instruction_getDeclareByteValue(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets a `dd` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareDword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-3)
   * @param {number} index
   * @returns {number}
   */
  getDeclareDwordValueI32(index) {
    const ret = wasm.instruction_getDeclareDwordValueI32(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets a `dd` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareDword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-3)
   * @param {number} index
   * @returns {number}
   */
  getDeclareDwordValue(index) {
    const ret = wasm.instruction_getDeclareDwordValue(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] >>> 0;
  }
  /**
   * Gets a `dq` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareQword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-1)
   * @param {number} index
   * @returns {bigint}
   */
  getDeclareQwordValueI64(index) {
    const ret = wasm.instruction_getDeclareQwordValueI64(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets a `dq` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareQword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-1)
   * @param {number} index
   * @returns {bigint}
   */
  getDeclareQwordValue(index) {
    const ret = wasm.instruction_getDeclareQwordValue(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return BigInt.asUintN(64, ret[0]);
  }
  /**
   * Gets a `dw` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareWord`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-7)
   * @param {number} index
   * @returns {number}
   */
  getDeclareWordValueI16(index) {
    const ret = wasm.instruction_getDeclareWordValueI16(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets a `dw` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareWord`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-7)
   * @param {number} index
   * @returns {number}
   */
  getDeclareWordValue(index) {
    const ret = wasm.instruction_getDeclareWordValue(this.__wbg_ptr, index);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * `true` if the instruction has the `LOCK` prefix (`F0`)
   * @returns {boolean}
   */
  get hasLockPrefix() {
    const ret = wasm.instruction_hasLockPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if there's an opmask register ([`opMask`])
   *
   * [`opMask`]: #method.op_mask
   * @returns {boolean}
   */
  get hasOpMask() {
    const ret = wasm.instruction_hasOpMask(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction has the `REPE` or `REP` prefix (`F3`)
   * @returns {boolean}
   */
  get hasRepPrefix() {
    const ret = wasm.instruction_hasRepPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction has the `REPE` or `REP` prefix (`F3`)
   * @returns {boolean}
   */
  get hasRepePrefix() {
    const ret = wasm.instruction_hasRepePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction has the `REPNE` prefix (`F2`)
   * @returns {boolean}
   */
  get hasRepnePrefix() {
    const ret = wasm.instruction_hasRepnePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if the instruction has a segment override prefix, see [`segmentPrefix`]
   *
   * [`segmentPrefix`]: #method.segment_prefix
   * @returns {boolean}
   */
  get hasSegmentPrefix() {
    const ret = wasm.instruction_hasSegmentPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction has the `XACQUIRE` prefix (`F2`)
   * @returns {boolean}
   */
  get hasXacquirePrefix() {
    const ret = wasm.instruction_hasXacquirePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction has the `XRELEASE` prefix (`F3`)
   * @returns {boolean}
   */
  get hasXreleasePrefix() {
    const ret = wasm.instruction_hasXreleasePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate16`]
   *
   * [`OpKind.Immediate16`]: enum.OpKind.html#variant.Immediate16
   * @returns {number}
   */
  get immediate16() {
    const ret = wasm.instruction_immediate16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate32`]
   *
   * [`OpKind.Immediate32`]: enum.OpKind.html#variant.Immediate32
   * @returns {number}
   */
  get immediate32() {
    const ret = wasm.instruction_immediate32(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate32to64`]
   *
   * [`OpKind.Immediate32to64`]: enum.OpKind.html#variant.Immediate32to64
   * @returns {bigint}
   */
  get immediate32to64() {
    const ret = wasm.instruction_immediate32to64(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate64`]
   *
   * [`OpKind.Immediate64`]: enum.OpKind.html#variant.Immediate64
   * @returns {bigint}
   */
  get immediate64() {
    const ret = wasm.instruction_immediate64(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8_2nd`]
   *
   * [`OpKind.Immediate8_2nd`]: enum.OpKind.html#variant.Immediate8_2nd
   * @returns {number}
   */
  get immediate8_2nd() {
    const ret = wasm.instruction_immediate8_2nd(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8`]
   *
   * [`OpKind.Immediate8`]: enum.OpKind.html#variant.Immediate8
   * @returns {number}
   */
  get immediate8() {
    const ret = wasm.instruction_immediate8(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to16`]
   *
   * [`OpKind.Immediate8to16`]: enum.OpKind.html#variant.Immediate8to16
   * @returns {number}
   */
  get immediate8to16() {
    const ret = wasm.instruction_immediate8to16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to32`]
   *
   * [`OpKind.Immediate8to32`]: enum.OpKind.html#variant.Immediate8to32
   * @returns {number}
   */
  get immediate8to32() {
    const ret = wasm.instruction_immediate8to32(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to64`]
   *
   * [`OpKind.Immediate8to64`]: enum.OpKind.html#variant.Immediate8to64
   * @returns {bigint}
   */
  get immediate8to64() {
    const ret = wasm.instruction_immediate8to64(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets an operand's immediate value
   *
   * # Throws
   *
   * Throws if `operand` is invalid or if it's not an immediate operand
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * @param {number} operand
   * @returns {bigint}
   */
  immediate(operand) {
    const ret = wasm.instruction_immediate(this.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return BigInt.asUintN(64, ret[0]);
  }
  /**
   * Gets the 16-bit IP of the instruction
   * @returns {number}
   */
  get ip16() {
    const ret = wasm.instruction_ip16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the 32-bit IP of the instruction
   * @returns {number}
   */
  get ip32() {
    const ret = wasm.instruction_ip32(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the `RIP`/`EIP` releative address ([`memoryDisplacement`]).
   * This method is only valid if there's a memory operand with `RIP`/`EIP` relative addressing, see [`isIpRelMemoryOperand`]
   *
   * [`memoryDisplacement`]: #method.memory_displacement
   * [`isIpRelMemoryOperand`]: #method.is_ip_rel_memory_operand
   * @returns {bigint}
   */
  get ipRelMemoryAddress() {
    const ret = wasm.instruction_ipRelMemoryAddress(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets the 64-bit IP of the instruction
   * @returns {bigint}
   */
  get ip() {
    const ret = wasm.instruction_ip(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * `true` if the data is broadcast (EVEX instructions only)
   * @returns {boolean}
   */
  get isBroadcast() {
    const ret = wasm.instruction_isBroadcast(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `CALL FAR [mem]` instruction
   * @returns {boolean}
   */
  get isCallFarIndirect() {
    const ret = wasm.instruction_isCallFarIndirect(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `CALL FAR` instruction
   * @returns {boolean}
   */
  get isCallFar() {
    const ret = wasm.instruction_isCallFar(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `CALL NEAR reg/[mem]` instruction
   * @returns {boolean}
   */
  get isCallNearIndirect() {
    const ret = wasm.instruction_isCallNearIndirect(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `CALL NEAR` instruction
   * @returns {boolean}
   */
  get isCallNear() {
    const ret = wasm.instruction_isCallNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's an invalid instruction ([`code`] == [`Code.INVALID`])
   *
   * [`code`]: #method.code
   * [`Code.INVALID`]: enum.Code.html#variant.INVALID
   * @returns {boolean}
   */
  get isInvalid() {
    const ret = wasm.instruction_isInvalid(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if the memory operand is `RIP`/`EIP` relative
   * @returns {boolean}
   */
  get isIpRelMemoryOperand() {
    const ret = wasm.instruction_isIpRelMemoryOperand(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `Jcc NEAR` instruction
   * @returns {boolean}
   */
  get isJccNear() {
    const ret = wasm.instruction_isJccNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `Jcc SHORT` or `Jcc NEAR` instruction
   * @returns {boolean}
   */
  get isJccShortOrNear() {
    const ret = wasm.instruction_isJccShortOrNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `Jcc SHORT` instruction
   * @returns {boolean}
   */
  get isJccShort() {
    const ret = wasm.instruction_isJccShort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JCXZ SHORT`, `JECXZ SHORT` or `JRCXZ SHORT` instruction
   * @returns {boolean}
   */
  get isJcxShort() {
    const ret = wasm.instruction_isJcxShort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JKccD NEAR` instruction
   * @returns {boolean}
   */
  get isJkccNear() {
    const ret = wasm.instruction_isJkccNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JKccD SHORT` or `JKccD NEAR` instruction
   * @returns {boolean}
   */
  get isJkccShortOrNear() {
    const ret = wasm.instruction_isJkccShortOrNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JKccD SHORT` instruction
   * @returns {boolean}
   */
  get isJkccShort() {
    const ret = wasm.instruction_isJkccShort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP FAR [mem]` instruction
   * @returns {boolean}
   */
  get isJmpFarIndirect() {
    const ret = wasm.instruction_isJmpFarIndirect(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP FAR` instruction
   * @returns {boolean}
   */
  get isJmpFar() {
    const ret = wasm.instruction_isJmpFar(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP NEAR reg/[mem]` instruction
   * @returns {boolean}
   */
  get isJmpNearIndirect() {
    const ret = wasm.instruction_isJmpNearIndirect(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP NEAR` instruction
   * @returns {boolean}
   */
  get isJmpNear() {
    const ret = wasm.instruction_isJmpNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP SHORT` or a `JMP NEAR` instruction
   * @returns {boolean}
   */
  get isJmpShortOrNear() {
    const ret = wasm.instruction_isJmpShortOrNear(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `JMP SHORT` instruction
   * @returns {boolean}
   */
  get isJmpShort() {
    const ret = wasm.instruction_isJmpShort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `LOOP SHORT` instruction
   * @returns {boolean}
   */
  get isLoop() {
    const ret = wasm.instruction_isLoop(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if it's a `LOOPcc SHORT` instruction
   * @returns {boolean}
   */
  get isLoopcc() {
    const ret = wasm.instruction_isLoopcc(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if eviction hint bit is set (`{eh}`) (MVEX instructions only)
   * @returns {boolean}
   */
  get isMvexEvictionHint() {
    const ret = wasm.instruction_isMvexEvictionHint(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a privileged instruction (all CPL=0 instructions (except `VMCALL`) and IOPL instructions `IN`, `INS`, `OUT`, `OUTS`, `CLI`, `STI`)
   * @returns {boolean}
   */
  get isPrivileged() {
    const ret = wasm.instruction_isPrivileged(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's an instruction that saves or restores too many registers (eg. `FXRSTOR`, `XSAVE`, etc).
   * @returns {boolean}
   */
  get isSaveRestoreInstruction() {
    const ret = wasm.instruction_isSaveRestoreInstruction(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if this is an instruction that implicitly uses the stack pointer (`SP`/`ESP`/`RSP`), eg. `CALL`, `PUSH`, `POP`, `RET`, etc.
   * See also [`stackPointerIncrement`]
   *
   * [`stackPointerIncrement`]: #method.stack_pointer_increment
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions } = require("iced-x86");
   *
   * // or ecx,esi
   * // push rax
   * const bytes = new Uint8Array([0x0B, 0xCE, 0x50]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // or ecx,esi
   * const instr = decoder.decode();
   * assert.ok(!instr.isStackInstruction);
   *
   * // push rax
   * decoder.decodeOut(instr);
   * assert.ok(instr.isStackInstruction);
   * assert.equal(instr.stackPointerIncrement, -8);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {boolean}
   */
  get isStackInstruction() {
    const ret = wasm.instruction_isStackInstruction(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a "string" instruction, such as `MOVS`, `LODS`, `SCAS`, etc.
   * @returns {boolean}
   */
  get isStringInstruction() {
    const ret = wasm.instruction_isStringInstruction(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * VSIB instructions only ([`isVsib`]): `true` if it's using 32-bit indexes, `false` if it's using 64-bit indexes
   *
   * [`isVsib`]: #method.is_vsib
   * @returns {boolean}
   */
  get isVsib32() {
    const ret = wasm.instruction_isVsib32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * VSIB instructions only ([`isVsib`]): `true` if it's using 64-bit indexes, `false` if it's using 32-bit indexes
   *
   * [`isVsib`]: #method.is_vsib
   * @returns {boolean}
   */
  get isVsib64() {
    const ret = wasm.instruction_isVsib64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if this is a VSIB instruction, see also [`isVsib32`], [`isVsib64`]
   *
   * [`isVsib32`]: #method.is_vsib32
   * [`isVsib64`]: #method.is_vsib64
   * @returns {boolean}
   */
  get isVsib() {
    const ret = wasm.instruction_isVsib(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the length of the instruction, 0-15 bytes. This is just informational. If you modify the instruction
   * or create a new one, this method could return the wrong value.
   * @returns {number}
   */
  get length() {
    const ret = wasm.instruction_length(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the memory operand's base register (a [`Register`] enum value) or [`Register.None`] if none. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {Register}
   */
  get memoryBase() {
    const ret = wasm.instruction_memoryBase(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the size of the memory displacement in bytes. Valid values are `0`, `1` (16/32/64-bit), `2` (16-bit), `4` (32-bit), `8` (64-bit).
   * Note that the return value can be 1 and [`memoryDisplacement`] may still not fit in
   * a signed byte if it's an EVEX/MVEX encoded instruction.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`memoryDisplacement`]: #method.memory_displacement
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {number}
   */
  get memoryDisplSize() {
    const ret = wasm.instruction_memoryDisplSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets unsigned 64 bits of the memory operand's displacement or the 64-bit absolute address if it's
   * an `EIP` or `RIP` relative memory operand.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {bigint}
   */
  get memoryDisplacementU64() {
    const ret = wasm.instruction_memoryDisplacementU64(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets signed 64 bits of the memory operand's displacement or the 64-bit absolute address if it's
   * an `EIP` or `RIP` relative memory operand.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {bigint}
   */
  get memoryDisplacement() {
    const ret = wasm.instruction_memoryDisplacement(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the index register scale value, valid values are `*1`, `*2`, `*4`, `*8`. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {number}
   */
  get memoryIndexScale() {
    const ret = wasm.instruction_memoryIndexScale(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the memory operand's index register (a [`Register`] enum value) or [`Register.None`] if none. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * @returns {Register}
   */
  get memoryIndex() {
    const ret = wasm.instruction_memoryIndex(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the effective segment register (a [`Register`] enum value) used to reference the memory location.
   * Use this method if the operand has kind [`OpKind.Memory`],
   * [`OpKind.MemorySegSI`], [`OpKind.MemorySegESI`], [`OpKind.MemorySegRSI`]
   *
   * [`Register`]: enum.Register.html
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * [`OpKind.MemorySegSI`]: enum.OpKind.html#variant.MemorySegSI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegRSI`]: enum.OpKind.html#variant.MemorySegRSI
   * @returns {Register}
   */
  get memorySegment() {
    const ret = wasm.instruction_memorySegment(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the size of the memory location (a [`MemorySize`] enum value) that is referenced by the operand. See also [`isBroadcast`].
   * Use this method if the operand has kind [`OpKind.Memory`],
   * [`OpKind.MemorySegSI`], [`OpKind.MemorySegESI`], [`OpKind.MemorySegRSI`],
   * [`OpKind.MemoryESDI`], [`OpKind.MemoryESEDI`], [`OpKind.MemoryESRDI`]
   *
   * [`MemorySize`]: enum.MemorySize.html
   * [`isBroadcast`]: #method.is_broadcast
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * [`OpKind.MemorySegSI`]: enum.OpKind.html#variant.MemorySegSI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegRSI`]: enum.OpKind.html#variant.MemorySegRSI
   * [`OpKind.MemoryESDI`]: enum.OpKind.html#variant.MemoryESDI
   * [`OpKind.MemoryESEDI`]: enum.OpKind.html#variant.MemoryESEDI
   * [`OpKind.MemoryESRDI`]: enum.OpKind.html#variant.MemoryESRDI
   * @returns {MemorySize}
   */
  get memorySize() {
    const ret = wasm.instruction_memorySize(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if merging-masking, `false` if zeroing-masking.
   * Only used by most EVEX encoded instructions that use opmask registers.
   * @returns {boolean}
   */
  get mergingMasking() {
    const ret = wasm.instruction_mergingMasking(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the mnemonic (a [`Mnemonic`] enum value), see also [`code`]
   *
   * [`code`]: #method.code
   * [`Mnemonic`]: enum.Mnemonic.html
   * @returns {Mnemonic}
   */
  get mnemonic() {
    const ret = wasm.instruction_mnemonic(this.__wbg_ptr);
    return ret;
  }
  /**
   * (MVEX) Register/memory operand conversion function
   * @returns {MvexRegMemConv}
   */
  get mvexRegMemConv() {
    const ret = wasm.instruction_mvexRegMemConv(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch16`]
   *
   * [`OpKind.NearBranch16`]: enum.OpKind.html#variant.NearBranch16
   * @returns {number}
   */
  get nearBranch16() {
    const ret = wasm.instruction_nearBranch16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch32`]
   *
   * [`OpKind.NearBranch32`]: enum.OpKind.html#variant.NearBranch32
   * @returns {number}
   */
  get nearBranch32() {
    const ret = wasm.instruction_nearBranch32(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch64`]
   *
   * [`OpKind.NearBranch64`]: enum.OpKind.html#variant.NearBranch64
   * @returns {bigint}
   */
  get nearBranch64() {
    const ret = wasm.instruction_nearBranch64(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets the near branch target if it's a `CALL`/`JMP`/`Jcc` near branch instruction
   * (i.e., if [`op0Kind`] is [`OpKind.NearBranch16`], [`OpKind.NearBranch32`] or [`OpKind.NearBranch64`])
   *
   * [`op0Kind`]: #method.op0_kind
   * [`OpKind.NearBranch16`]: enum.OpKind.html#variant.NearBranch16
   * [`OpKind.NearBranch32`]: enum.OpKind.html#variant.NearBranch32
   * [`OpKind.NearBranch64`]: enum.OpKind.html#variant.NearBranch64
   * @returns {bigint}
   */
  get nearBranchTarget() {
    const ret = wasm.instruction_nearBranchTarget(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Negates the condition code, eg. `JE` -> `JNE`. Can be used if it's `Jcc`, `SETcc`, `CMOVcc`, `CMPccXADD` and does
   * nothing if the instruction doesn't have a condition code.
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, ConditionCode, Decoder, DecoderOptions } = require("iced-x86");
   *
   * // setbe al
   * const bytes = new Uint8Array([0x0F, 0x96, 0xC0]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * const instr = decoder.decode();
   * assert.equal(instr.code, Code.Setbe_rm8);
   * assert.equal(instr.conditionCode, ConditionCode.be);
   * instr.negateConditionCode();
   * assert.equal(instr.code, Code.Seta_rm8);
   * assert.equal(instr.conditionCode, ConditionCode.a);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   */
  negateConditionCode() {
    wasm.instruction_negateConditionCode(this.__wbg_ptr);
  }
  /**
   * Creates an empty `Instruction` (all fields are cleared). See also the `create*()` constructor methods.
   */
  constructor() {
    const ret = wasm.instruction_new();
    this.__wbg_ptr = ret;
    InstructionFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Gets the 16-bit IP of the next instruction
   * @returns {number}
   */
  get nextIP16() {
    const ret = wasm.instruction_nextIP16(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the 32-bit IP of the next instruction
   * @returns {number}
   */
  get nextIP32() {
    const ret = wasm.instruction_nextIP32(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the 64-bit IP of the next instruction
   * @returns {bigint}
   */
  get nextIP() {
    const ret = wasm.instruction_nextIP(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Gets operand #0's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.op_kind
   * @returns {OpKind}
   */
  get op0Kind() {
    const ret = wasm.instruction_op0Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #0's register value (a [`Register`] enum value). Use this method if operand #0 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   * @returns {Register}
   */
  get op0Register() {
    const ret = wasm.instruction_op0Register(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #1's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.op_kind
   * @returns {OpKind}
   */
  get op1Kind() {
    const ret = wasm.instruction_op1Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #1's register value (a [`Register`] enum value). Use this method if operand #1 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   * @returns {Register}
   */
  get op1Register() {
    const ret = wasm.instruction_op1Register(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #2's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.op_kind
   * @returns {OpKind}
   */
  get op2Kind() {
    const ret = wasm.instruction_op2Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #2's register value (a [`Register`] enum value). Use this method if operand #2 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   * @returns {Register}
   */
  get op2Register() {
    const ret = wasm.instruction_op2Register(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #3's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.op_kind
   * @returns {OpKind}
   */
  get op3Kind() {
    const ret = wasm.instruction_op3Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #3's register value (a [`Register`] enum value). Use this method if operand #3 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   * @returns {Register}
   */
  get op3Register() {
    const ret = wasm.instruction_op3Register(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #4's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.op_kind
   * @returns {OpKind}
   */
  get op4Kind() {
    const ret = wasm.instruction_op4Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #4's register value (a [`Register`] enum value). Use this method if operand #4 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   * @returns {Register}
   */
  get op4Register() {
    const ret = wasm.instruction_op4Register(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the [`OpCodeInfo`]
   *
   * [`OpCodeInfo`]: struct.OpCodeInfo.html
   * @returns {OpCodeInfo}
   */
  get opCode() {
    const ret = wasm.instruction_opCode(this.__wbg_ptr);
    return OpCodeInfo.__wrap(ret);
  }
  /**
   * Gets the operand count. An instruction can have 0-5 operands.
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions } = require("iced-x86");
   *
   * // add [rax],ebx
   * const bytes = new Uint8Array([0x01, 0x18]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * assert.equal(instr.opCount, 2);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get opCount() {
    const ret = wasm.instruction_opCount(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets an operand's kind (an [`OpKind`] enum value) if it exists (see [`opCount`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, OpKind, Register } = require("iced-x86");
   *
   * // add [rax],ebx
   * const bytes = new Uint8Array([0x01, 0x18]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * assert.equal(instr.opCount, 2);
   * assert.equal(instr.opKind(0), OpKind.Memory);
   * assert.equal(instr.memoryBase, Register.RAX);
   * assert.equal(instr.memoryIndex, Register.None);
   * assert.equal(instr.opKind(1), OpKind.Register);
   * assert.equal(instr.opRegister(1), Register.EBX);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @param {number} operand
   * @returns {OpKind}
   */
  opKind(operand) {
    const ret = wasm.instruction_opKind(this.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets the opmask register ([`Register.K1`] - [`Register.K7`]) or [`Register.None`] if none
   *
   * [`Register.K1`]: enum.Register.html#variant.K1
   * [`Register.K7`]: enum.Register.html#variant.K7
   * [`Register.None`]: enum.Register.html#variant.None
   * @returns {Register}
   */
  get opMask() {
    const ret = wasm.instruction_opMask(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the operand's register value (a [`Register`] enum value). Use this method if the operand has kind [`OpKind.Register`]
   *
   * [`Register`]: enum.Register.html
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, OpKind, Register } = require("iced-x86");
   *
   * // add [rax],ebx
   * const bytes = new Uint8Array([0x01, 0x18]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * assert.equal(instr.opCount, 2);
   * assert.equal(instr.opKind(0), OpKind.Memory);
   * assert.equal(instr.opKind(1), OpKind.Register);
   * assert.equal(instr.opRegister(1), Register.EBX);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @param {number} operand
   * @returns {Register}
   */
  opRegister(operand) {
    const ret = wasm.instruction_opRegister(this.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * All flags that are always cleared by the CPU.
   * This method returns a [`RflagsBits`] value. See also [`rflagsModified`].
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   * [`rflagsModified`]: #method.rflags_modified
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsCleared() {
    const ret = wasm.instruction_rflagsCleared(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * All flags that are modified by the CPU. This is `rflagsWritten + rflagsCleared + rflagsSet + rflagsUndefined`.
   * This method returns a [`RflagsBits`] value.
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsModified() {
    const ret = wasm.instruction_rflagsModified(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * All flags that are read by the CPU when executing the instruction.
   * This method returns a [`RflagsBits`] value. See also [`rflagsModified`].
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   * [`rflagsModified`]: #method.rflags_modified
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsRead() {
    const ret = wasm.instruction_rflagsRead(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * All flags that are always set by the CPU.
   * This method returns a [`RflagsBits`] value. See also [`rflagsModified`].
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   * [`rflagsModified`]: #method.rflags_modified
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsSet() {
    const ret = wasm.instruction_rflagsSet(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * All flags that are undefined after executing the instruction.
   * This method returns a [`RflagsBits`] value. See also [`rflagsModified`].
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   * [`rflagsModified`]: #method.rflags_modified
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsUndefined() {
    const ret = wasm.instruction_rflagsUndefined(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * All flags that are written by the CPU, except those flags that are known to be undefined, always set or always cleared.
   * This method returns a [`RflagsBits`] value. See also [`rflagsModified`].
   *
   * [`RflagsBits`]: enum.RflagsBits.html
   * [`rflagsModified`]: #method.rflags_modified
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, RflagsBits } = require("iced-x86");
   *
   * // adc rsi,rcx
   * // xor rdi,5Ah
   * const bytes = new Uint8Array([0x48, 0x11, 0xCE, 0x48, 0x83, 0xF7, 0x5A]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * // adc rsi,rcx
   * const instr = decoder.decode();
   * assert.equal(instr.rflagsRead, RflagsBits.CF);
   * assert.equal(instr.rflagsWritten, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.None);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.None);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // xor rdi,5Ah
   * decoder.decodeOut(instr);
   * assert.equal(instr.rflagsRead, RflagsBits.None);
   * assert.equal(instr.rflagsWritten, RflagsBits.SF | RflagsBits.ZF | RflagsBits.PF);
   * assert.equal(instr.rflagsCleared, RflagsBits.OF | RflagsBits.CF);
   * assert.equal(instr.rflagsSet, RflagsBits.None);
   * assert.equal(instr.rflagsUndefined, RflagsBits.AF);
   * assert.equal(instr.rflagsModified, RflagsBits.OF | RflagsBits.SF | RflagsBits.ZF | RflagsBits.AF | RflagsBits.CF | RflagsBits.PF);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get rflagsWritten() {
    const ret = wasm.instruction_rflagsWritten(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the rounding control (a [`RoundingControl`] enum value) (SAE is implied but [`suppressAllExceptions`] still returns `false`)
   * or [`RoundingControl.None`] if the instruction doesn't use it.
   *
   * [`RoundingControl`]: enum.RoundingControl.html
   * [`suppressAllExceptions`]: #method.suppress_all_exceptions
   * [`RoundingControl.None`]: enum.RoundingControl.html#variant.None
   * @returns {RoundingControl}
   */
  get roundingControl() {
    const ret = wasm.instruction_roundingControl(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the segment override prefix (a [`Register`] enum value) or [`Register.None`] if none. See also [`memorySegment`].
   * Use this method if the operand has kind [`OpKind.Memory`],
   * [`OpKind.MemorySegSI`], [`OpKind.MemorySegESI`], [`OpKind.MemorySegRSI`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`memorySegment`]: #method.memory_segment
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * [`OpKind.MemorySegSI`]: enum.OpKind.html#variant.MemorySegSI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegRSI`]: enum.OpKind.html#variant.MemorySegRSI
   * @returns {Register}
   */
  get segmentPrefix() {
    const ret = wasm.instruction_segmentPrefix(this.__wbg_ptr);
    return ret;
  }
  /**
   * Sets a new `db` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareByte`]
   *
   * [`declareDataLength()`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-15)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareByteValueI8(index, newValue) {
    const ret = wasm.instruction_setDeclareByteValueI8(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `db` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareByte`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-15)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareByteValue(index, newValue) {
    const ret = wasm.instruction_setDeclareByteValue(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dd` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareDword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-3)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareDwordValueI32(index, newValue) {
    const ret = wasm.instruction_setDeclareDwordValueI32(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dd` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareDword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-3)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareDwordValue(index, newValue) {
    const ret = wasm.instruction_setDeclareDwordValue(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dq` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareQword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-1)
   * * `newValue`: New value
   * @param {number} index
   * @param {bigint} newValue
   */
  setDeclareQwordValueI64(index, newValue) {
    const ret = wasm.instruction_setDeclareQwordValueI64(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dq` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareQword`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-1)
   * * `newValue`: New value
   * @param {number} index
   * @param {bigint} newValue
   */
  setDeclareQwordValue(index, newValue) {
    const ret = wasm.instruction_setDeclareQwordValue(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dw` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareWord`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-7)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareWordValueI16(index, newValue) {
    const ret = wasm.instruction_setDeclareWordValueI16(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets a new `dw` value, see also [`declareDataLength`].
   * Can only be called if [`code`] is [`Code.DeclareWord`]
   *
   * [`declareDataLength`]: #method.declare_data_length
   * [`code`]: #method.code
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   *
   * # Throws
   *
   * Throws if `index` is invalid
   *
   * # Arguments
   *
   * * `index`: Index (0-7)
   * * `newValue`: New value
   * @param {number} index
   * @param {number} newValue
   */
  setDeclareWordValue(index, newValue) {
    const ret = wasm.instruction_setDeclareWordValue(this.__wbg_ptr, index, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets an operand's immediate value
   *
   * # Throws
   *
   * Throws if `operand` is invalid or if it's not an immediate operand
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `newValue`: Immediate
   * @param {number} operand
   * @param {number} newValue
   */
  setImmediateI32(operand, newValue) {
    const ret = wasm.instruction_setImmediateI32(this.__wbg_ptr, operand, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets an operand's immediate value
   *
   * # Throws
   *
   * Throws if `operand` is invalid or if it's not an immediate operand
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `newValue`: Immediate
   * @param {number} operand
   * @param {bigint} newValue
   */
  setImmediateI64(operand, newValue) {
    const ret = wasm.instruction_setImmediateI64(this.__wbg_ptr, operand, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets an operand's immediate value
   *
   * # Throws
   *
   * Throws if `operand` is invalid or if it's not an immediate operand
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `newValue`: Immediate
   * @param {number} operand
   * @param {number} newValue
   */
  setImmediateU32(operand, newValue) {
    const ret = wasm.instruction_setImmediateU32(this.__wbg_ptr, operand, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets an operand's immediate value
   *
   * # Throws
   *
   * Throws if `operand` is invalid or if it's not an immediate operand
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `newValue`: Immediate
   * @param {number} operand
   * @param {bigint} newValue
   */
  setImmediateU64(operand, newValue) {
    const ret = wasm.instruction_setImmediateU64(this.__wbg_ptr, operand, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets an operand's kind (an [`OpKind`] enum value)
   *
   * [`OpKind`]: enum.OpKind.html
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `opKind`: Operand kind
   * @param {number} operand
   * @param {OpKind} opKind
   */
  setOpKind(operand, opKind) {
    const ret = wasm.instruction_setOpKind(this.__wbg_ptr, operand, opKind);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets the operand's register value (a [`Register`] enum value). Use this method if the operand has kind [`OpKind.Register`]
   *
   * [`Register`]: enum.Register.html
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * * `newValue`: New value
   * @param {number} operand
   * @param {Register} newValue
   */
  setOpRegister(operand, newValue) {
    const ret = wasm.instruction_setOpRegister(this.__wbg_ptr, operand, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Gets the code size (a [`CodeSize`] enum value) when the instruction was decoded. This value is informational and can
   * be used by a formatter.
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {CodeSize} newValue
   */
  set codeSize(newValue) {
    wasm.instruction_set_codeSize(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the instruction code (a [`Code`] enum value)
   *
   * [`Code`]: enum.Code.html
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {Code} newValue
   */
  set code(newValue) {
    wasm.instruction_set_code(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the number of elements in a `db`/`dw`/`dd`/`dq` directive.
   * Can only be called if [`code`] is [`Code.DeclareByte`], [`Code.DeclareWord`], [`Code.DeclareDword`], [`Code.DeclareQword`]
   *
   * [`code`]: #method.code
   * [`Code.DeclareByte`]: enum.Code.html#variant.DeclareByte
   * [`Code.DeclareWord`]: enum.Code.html#variant.DeclareWord
   * [`Code.DeclareDword`]: enum.Code.html#variant.DeclareDword
   * [`Code.DeclareQword`]: enum.Code.html#variant.DeclareQword
   *
   * # Arguments
   *
   * * `newValue`: New value: `db`: 1-16; `dw`: 1-8; `dd`: 1-4; `dq`: 1-2
   * @param {number} newValue
   */
  set declareDataLength(newValue) {
    wasm.instruction_set_declareDataLength(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target. Use this method if the operand has kind [`OpKind.FarBranch16`]
   *
   * [`OpKind.FarBranch16`]: enum.OpKind.html#variant.FarBranch16
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set farBranch16(newValue) {
    wasm.instruction_set_farBranch16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target. Use this method if the operand has kind [`OpKind.FarBranch32`]
   *
   * [`OpKind.FarBranch32`]: enum.OpKind.html#variant.FarBranch32
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set farBranch32(newValue) {
    wasm.instruction_set_farBranch32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target selector. Use this method if the operand has kind [`OpKind.FarBranch16`] or [`OpKind.FarBranch32`]
   *
   * [`OpKind.FarBranch16`]: enum.OpKind.html#variant.FarBranch16
   * [`OpKind.FarBranch32`]: enum.OpKind.html#variant.FarBranch32
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set farBranchSelector(newValue) {
    wasm.instruction_set_farBranchSelector(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `LOCK` prefix (`F0`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasLockPrefix(newValue) {
    wasm.instruction_set_hasLockPrefix(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `REPE` or `REP` prefix (`F3`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasRepPrefix(newValue) {
    wasm.instruction_set_hasRepPrefix(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `REPE` or `REP` prefix (`F3`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasRepePrefix(newValue) {
    wasm.instruction_set_hasRepePrefix(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `REPNE` prefix (`F2`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasRepnePrefix(newValue) {
    wasm.instruction_set_hasRepnePrefix(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `XACQUIRE` prefix (`F2`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasXacquirePrefix(newValue) {
    wasm.instruction_set_hasXacquirePrefix(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if the instruction has the `XRELEASE` prefix (`F3`)
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {boolean} newValue
   */
  set hasXreleasePrefix(newValue) {
    wasm.instruction_set_hasXreleasePrefix(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate16`]
   *
   * [`OpKind.Immediate16`]: enum.OpKind.html#variant.Immediate16
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate16(newValue) {
    wasm.instruction_set_immediate16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate32`]
   *
   * [`OpKind.Immediate32`]: enum.OpKind.html#variant.Immediate32
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate32(newValue) {
    wasm.instruction_set_immediate32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate32to64`]
   *
   * [`OpKind.Immediate32to64`]: enum.OpKind.html#variant.Immediate32to64
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set immediate32to64(newValue) {
    wasm.instruction_set_immediate32to64(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate64`]
   *
   * [`OpKind.Immediate64`]: enum.OpKind.html#variant.Immediate64
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set immediate64(newValue) {
    wasm.instruction_set_immediate64(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8_2nd`]
   *
   * [`OpKind.Immediate8_2nd`]: enum.OpKind.html#variant.Immediate8_2nd
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate8_2nd(newValue) {
    wasm.instruction_set_immediate8_2nd(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8`]
   *
   * [`OpKind.Immediate8`]: enum.OpKind.html#variant.Immediate8
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate8(newValue) {
    wasm.instruction_set_immediate8(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to16`]
   *
   * [`OpKind.Immediate8to16`]: enum.OpKind.html#variant.Immediate8to16
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate8to16(newValue) {
    wasm.instruction_set_immediate8to16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to32`]
   *
   * [`OpKind.Immediate8to32`]: enum.OpKind.html#variant.Immediate8to32
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set immediate8to32(newValue) {
    wasm.instruction_set_immediate8to32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's immediate value. Use this method if the operand has kind [`OpKind.Immediate8to64`]
   *
   * [`OpKind.Immediate8to64`]: enum.OpKind.html#variant.Immediate8to64
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set immediate8to64(newValue) {
    wasm.instruction_set_immediate8to64(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 16-bit IP of the instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {number} newValue
   */
  set ip16(newValue) {
    wasm.instruction_set_ip16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 32-bit IP of the instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {number} newValue
   */
  set ip32(newValue) {
    wasm.instruction_set_ip32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 64-bit IP of the instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {bigint} newValue
   */
  set ip(newValue) {
    wasm.instruction_set_ip(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the is broadcast flag (EVEX instructions only)
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {boolean} newValue
   */
  set isBroadcast(newValue) {
    wasm.instruction_set_isBroadcast(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if eviction hint bit is set (`{eh}`) (MVEX instructions only)
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {boolean} newValue
   */
  set isMvexEvictionHint(newValue) {
    wasm.instruction_set_isMvexEvictionHint(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the length of the instruction, 0-15 bytes. This is just informational. If you modify the instruction
   * or create a new one, this method could return the wrong value.
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {number} newValue
   */
  set length(newValue) {
    wasm.instruction_set_length(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the memory operand's base register (a [`Register`] enum value) or [`Register.None`] if none. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set memoryBase(newValue) {
    wasm.instruction_set_memoryBase(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the size of the memory displacement in bytes. Valid values are `0`, `1` (16/32/64-bit), `2` (16-bit), `4` (32-bit), `8` (64-bit).
   * Note that the return value can be 1 and [`memoryDisplacement`] may still not fit in
   * a signed byte if it's an EVEX/MVEX encoded instruction.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`memoryDisplacement`]: #method.memory_displacement
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: Displacement size
   * @param {number} newValue
   */
  set memoryDisplSize(newValue) {
    wasm.instruction_set_memoryDisplSize(this.__wbg_ptr, newValue);
  }
  /**
   * Gets unsigned 64 bits of the memory operand's displacement or the 64-bit absolute address if it's
   * an `EIP` or `RIP` relative memory operand.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set memoryDisplacementU64(newValue) {
    wasm.instruction_set_memoryDisplacementU64(this.__wbg_ptr, newValue);
  }
  /**
   * Gets signed 64 bits of the memory operand's displacement or the 64-bit absolute address if it's
   * an `EIP` or `RIP` relative memory operand.
   * Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set memoryDisplacement(newValue) {
    wasm.instruction_set_memoryDisplacement(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the index register scale value, valid values are `*1`, `*2`, `*4`, `*8`. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: New value (1, 2, 4 or 8)
   * @param {number} newValue
   */
  set memoryIndexScale(newValue) {
    wasm.instruction_set_memoryIndexScale(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the memory operand's index register (a [`Register`] enum value) or [`Register.None`] if none. Use this method if the operand has kind [`OpKind.Memory`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set memoryIndex(newValue) {
    wasm.instruction_set_memoryIndex(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if merging-masking, `false` if zeroing-masking.
   * Only used by most EVEX encoded instructions that use opmask registers.
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {boolean} newValue
   */
  set mergingMasking(newValue) {
    wasm.instruction_set_mergingMasking(this.__wbg_ptr, newValue);
  }
  /**
   * (MVEX) Register/memory operand conversion function
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {MvexRegMemConv} newValue
   */
  set mvexRegMemConv(newValue) {
    wasm.instruction_set_mvexRegMemConv(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch16`]
   *
   * [`OpKind.NearBranch16`]: enum.OpKind.html#variant.NearBranch16
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set nearBranch16(newValue) {
    wasm.instruction_set_nearBranch16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch32`]
   *
   * [`OpKind.NearBranch32`]: enum.OpKind.html#variant.NearBranch32
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {number} newValue
   */
  set nearBranch32(newValue) {
    wasm.instruction_set_nearBranch32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the operand's branch target. Use this method if the operand has kind [`OpKind.NearBranch64`]
   *
   * [`OpKind.NearBranch64`]: enum.OpKind.html#variant.NearBranch64
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {bigint} newValue
   */
  set nearBranch64(newValue) {
    wasm.instruction_set_nearBranch64(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 16-bit IP of the next instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {number} newValue
   */
  set nextIP16(newValue) {
    wasm.instruction_set_nextIP16(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 32-bit IP of the next instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {number} newValue
   */
  set nextIP32(newValue) {
    wasm.instruction_set_nextIP32(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the 64-bit IP of the next instruction
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {bigint} newValue
   */
  set nextIP(newValue) {
    wasm.instruction_set_nextIP(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #0's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.set_op_kind
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {OpKind} newValue
   */
  set op0Kind(newValue) {
    wasm.instruction_set_op0Kind(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #0's register value (a [`Register`] enum value). Use this method if operand #0 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set op0Register(newValue) {
    wasm.instruction_set_op0Register(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #1's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.set_op_kind
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {OpKind} newValue
   */
  set op1Kind(newValue) {
    wasm.instruction_set_op1Kind(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #1's register value (a [`Register`] enum value). Use this method if operand #1 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set op1Register(newValue) {
    wasm.instruction_set_op1Register(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #2's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.set_op_kind
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {OpKind} newValue
   */
  set op2Kind(newValue) {
    wasm.instruction_set_op2Kind(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #2's register value (a [`Register`] enum value). Use this method if operand #2 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set op2Register(newValue) {
    wasm.instruction_set_op2Register(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #3's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.set_op_kind
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {OpKind} newValue
   */
  set op3Kind(newValue) {
    wasm.instruction_set_op3Kind(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #3's register value (a [`Register`] enum value). Use this method if operand #3 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set op3Register(newValue) {
    wasm.instruction_set_op3Register(this.__wbg_ptr, newValue);
  }
  /**
   * Sets operand #4's kind (an [`OpKind`] enum value) if the operand exists (see [`opCount`] and [`opKind`])
   *
   * [`OpKind`]: enum.OpKind.html
   * [`opCount`]: #method.op_count
   * [`opKind`]: #method.set_op_kind
   *
   * # Throws
   *
   * Throws if `newValue` is invalid.
   *
   * # Arguments
   *
   * * `newValue`: new value
   * @param {OpKind} newValue
   */
  set op4Kind(newValue) {
    const ret = wasm.instruction_set_op4Kind(this.__wbg_ptr, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets operand #4's register value (a [`Register`] enum value). Use this method if operand #4 ([`op0Kind`]) has kind [`OpKind.Register`], see [`opCount`] and [`opRegister`]
   *
   * [`Register`]: enum.Register.html
   * [`op0Kind`]: #method.op0_kind
   * [`opCount`]: #method.op_count
   * [`opRegister`]: #method.op_register
   * [`Register.None`]: enum.Register.html#variant.None
   * [`OpKind.Register`]: enum.OpKind.html#variant.Register
   *
   * # Throws
   *
   * Throws if `newValue` is invalid
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set op4Register(newValue) {
    const ret = wasm.instruction_set_op4Register(this.__wbg_ptr, newValue);
    if (ret[1]) {
      throw takeFromExternrefTable0(ret[0]);
    }
  }
  /**
   * Sets the opmask register ([`Register.K1`] - [`Register.K7`]) or [`Register.None`] if none
   *
   * [`Register.K1`]: enum.Register.html#variant.K1
   * [`Register.K7`]: enum.Register.html#variant.K7
   * [`Register.None`]: enum.Register.html#variant.None
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {Register} newValue
   */
  set opMask(newValue) {
    wasm.instruction_set_opMask(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the rounding control (a [`RoundingControl`] enum value) (SAE is implied but [`suppressAllExceptions`] still returns `false`)
   * or [`RoundingControl.None`] if the instruction doesn't use it.
   *
   * [`RoundingControl`]: enum.RoundingControl.html
   * [`suppressAllExceptions`]: #method.suppress_all_exceptions
   * [`RoundingControl.None`]: enum.RoundingControl.html#variant.None
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {RoundingControl} newValue
   */
  set roundingControl(newValue) {
    wasm.instruction_set_roundingControl(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the segment override prefix (a [`Register`] enum value) or [`Register.None`] if none. See also [`memorySegment`].
   * Use this method if the operand has kind [`OpKind.Memory`],
   * [`OpKind.MemorySegSI`], [`OpKind.MemorySegESI`], [`OpKind.MemorySegRSI`]
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * [`memorySegment`]: #method.memory_segment
   * [`OpKind.Memory`]: enum.OpKind.html#variant.Memory
   * [`OpKind.MemorySegSI`]: enum.OpKind.html#variant.MemorySegSI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegESI`]: enum.OpKind.html#variant.MemorySegESI
   * [`OpKind.MemorySegRSI`]: enum.OpKind.html#variant.MemorySegRSI
   *
   * # Arguments
   *
   * * `newValue`: Segment register prefix
   * @param {Register} newValue
   */
  set segmentPrefix(newValue) {
    wasm.instruction_set_segmentPrefix(this.__wbg_ptr, newValue);
  }
  /**
   * Sets the suppress all exceptions flag (EVEX/MVEX encoded instructions). Note that if [`roundingControl`] is
   * not [`RoundingControl.None`], SAE is implied but this method will still return `false`.
   *
   * [`roundingControl`]: #method.rounding_control
   * [`RoundingControl.None`]: enum.RoundingControl.html#variant.None
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {boolean} newValue
   */
  set suppressAllExceptions(newValue) {
    wasm.instruction_set_suppressAllExceptions(this.__wbg_ptr, newValue);
  }
  /**
   * `true` if zeroing-masking, `false` if merging-masking.
   * Only used by most EVEX encoded instructions that use opmask registers.
   *
   * # Arguments
   *
   * * `newValue`: New value
   * @param {boolean} newValue
   */
  set zeroingMasking(newValue) {
    wasm.instruction_set_zeroingMasking(this.__wbg_ptr, newValue);
  }
  /**
   * Gets the number of bytes added to `SP`/`ESP`/`RSP` or 0 if it's not an instruction that pushes or pops data. This method assumes
   * the instruction doesn't change the privilege level (eg. `IRET/D/Q`). If it's the `LEAVE` instruction, this method returns 0.
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions } = require("iced-x86");
   *
   * // pushfq
   * const bytes = new Uint8Array([0x9C]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const instr = decoder.decode();
   *
   * assert.ok(instr.isStackInstruction);
   * assert.equal(instr.stackPointerIncrement, -8);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * ```
   * @returns {number}
   */
  get stackPointerIncrement() {
    const ret = wasm.instruction_stackPointerIncrement(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the suppress all exceptions flag (EVEX/MVEX encoded instructions). Note that if [`roundingControl`] is
   * not [`RoundingControl.None`], SAE is implied but this method will still return `false`.
   *
   * [`roundingControl`]: #method.rounding_control
   * [`RoundingControl.None`]: enum.RoundingControl.html#variant.None
   * @returns {boolean}
   */
  get suppressAllExceptions() {
    const ret = wasm.instruction_suppressAllExceptions(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the default disassembly string
   * @returns {string}
   */
  toString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.instruction_toString(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Checks if it's a vsib instruction.
   *
   * # Returns
   *
   * * `true` if it's a VSIB instruction with 64-bit indexes
   * * `false` if it's a VSIB instruction with 32-bit indexes
   * * `undefined` if it's not a VSIB instruction.
   * @returns {boolean | undefined}
   */
  get vsib() {
    const ret = wasm.instruction_vsib(this.__wbg_ptr);
    return ret === 16777215 ? void 0 : ret !== 0;
  }
  /**
   * `true` if zeroing-masking, `false` if merging-masking.
   * Only used by most EVEX encoded instructions that use opmask registers.
   * @returns {boolean}
   */
  get zeroingMasking() {
    const ret = wasm.instruction_zeroingMasking(this.__wbg_ptr);
    return ret !== 0;
  }
};
if (Symbol.dispose) Instruction.prototype[Symbol.dispose] = Instruction.prototype.free;
var InstructionInfo = class _InstructionInfo {
  static __wrap(ptr) {
    const obj = Object.create(_InstructionInfo.prototype);
    obj.__wbg_ptr = ptr;
    InstructionInfoFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    InstructionInfoFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_instructioninfo_free(ptr, 0);
  }
  /**
   * Operand #0 access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get op0Access() {
    const ret = wasm.instructioninfo_op0Access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Operand #1 access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get op1Access() {
    const ret = wasm.instructioninfo_op1Access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Operand #2 access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get op2Access() {
    const ret = wasm.instructioninfo_op2Access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Operand #3 access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get op3Access() {
    const ret = wasm.instructioninfo_op3Access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Operand #4 access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get op4Access() {
    const ret = wasm.instructioninfo_op4Access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * @param {number} operand
   * @returns {OpAccess}
   */
  opAccess(operand) {
    const ret = wasm.instructioninfo_opAccess(this.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * Gets all accessed memory locations (an array of [`UsedMemory`] classes).
   *
   * [`UsedMemory`]: struct.UsedMemory.html
   * @returns {Array<any>}
   */
  usedMemory() {
    const ret = wasm.instructioninfo_usedMemory(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets all accessed registers (an array of [`UsedRegister`] classes).
   * This method doesn't return all accessed registers if [`isSaveRestoreInstruction`] is `true`.
   *
   * Some instructions have a `r16`/`r32` operand but only use the low 8 bits of the register. In that case
   * this method returns the 8-bit register even if it's `SPL`, `BPL`, `SIL`, `DIL` and the
   * instruction was decoded in 16 or 32-bit mode. This is more accurate than returning the `r16`/`r32`
   * register. Example instructions that do this: `PINSRB`, `ARPL`
   *
   * [`UsedRegister`]: struct.UsedRegister.html
   * [`isSaveRestoreInstruction`]: #method.is_save_restore_instruction
   * @returns {Array<any>}
   */
  usedRegisters() {
    const ret = wasm.instructioninfo_usedRegisters(this.__wbg_ptr);
    return ret;
  }
};
if (Symbol.dispose) InstructionInfo.prototype[Symbol.dispose] = InstructionInfo.prototype.free;
var InstructionInfoFactory = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    InstructionInfoFactoryFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_instructioninfofactory_free(ptr, 0);
  }
  /**
   * Creates a new [`InstructionInfo`], see also [`info()`].
   *
   * [`InstructionInfo`]: struct.InstructionInfo.html
   * [`info()`]: #method.info
   *
   * # Arguments
   *
   * * `instruction`: The instruction that should be analyzed
   * * `options`: Options, see [`InstructionInfoOptions`]
   *
   * [`InstructionInfoOptions`]: struct.InstructionInfoOptions.html
   * @param {Instruction} instruction
   * @param {number} options
   * @returns {InstructionInfo}
   */
  infoOptions(instruction, options) {
    _assertClass(instruction, Instruction);
    const ret = wasm.instructioninfofactory_infoOptions(this.__wbg_ptr, instruction.__wbg_ptr, options);
    return InstructionInfo.__wrap(ret);
  }
  /**
   * Creates a new [`InstructionInfo`], see also [`infoOptions()`] if you only need register usage
   * but not memory usage or vice versa.
   *
   * [`InstructionInfo`]: struct.InstructionInfo.html
   * [`infoOptions()`]: #method.info_options
   *
   * # Arguments
   *
   * * `instruction`: The instruction that should be analyzed
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, InstructionInfoFactory, MemorySize, OpAccess, Register } = require("iced-x86");
   *
   * // add [rdi+r12*8-5AA5EDCCh],esi
   * const bytes = new Uint8Array([0x42, 0x01, 0xB4, 0xE7, 0x34, 0x12, 0x5A, 0xA5]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   * const infoFactory = new InstructionInfoFactory();
   *
   * const instr = decoder.decode();
   * const info = infoFactory.info(instr);
   *
   * const usedMem = info.usedMemory();
   * assert.equal(usedMem.length, 1);
   * const mem = usedMem[0];
   * assert.equal(mem.segment, Register.DS);
   * assert.equal(mem.base, Register.RDI);
   * assert.equal(mem.index, Register.R12);
   * assert.equal(mem.scale, 8);
   * assert.equal(mem.displacement, 0xFFFFFFFFA55A1234n);
   * assert.equal(mem.memorySize, MemorySize.UInt32);
   * assert.equal(mem.access, OpAccess.ReadWrite);
   *
   * const usedRegs = info.usedRegisters();
   * assert.equal(usedRegs.length, 3);
   * assert.equal(usedRegs[0].register, Register.RDI);
   * assert.equal(usedRegs[0].access, OpAccess.Read);
   * assert.equal(usedRegs[1].register, Register.R12);
   * assert.equal(usedRegs[1].access, OpAccess.Read);
   * assert.equal(usedRegs[2].register, Register.ESI);
   * assert.equal(usedRegs[2].access, OpAccess.Read);
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * infoFactory.free();
   * usedMem.forEach(m => m.free());
   * usedRegs.forEach(r => r.free());
   * ```
   * @param {Instruction} instruction
   * @returns {InstructionInfo}
   */
  info(instruction) {
    _assertClass(instruction, Instruction);
    const ret = wasm.instructioninfofactory_info(this.__wbg_ptr, instruction.__wbg_ptr);
    return InstructionInfo.__wrap(ret);
  }
  /**
   * Creates a new instance.
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Decoder, DecoderOptions, Instruction, InstructionInfoFactory } = require("iced-x86");
   *
   * // add [rdi+r12*8-5AA5EDCCh],esi
   * const bytes = new Uint8Array([0x42, 0x01, 0xB4, 0xE7, 0x34, 0x12, 0x5A, 0xA5]);
   * const decoder = new Decoder(64, bytes, DecoderOptions.None);
   *
   * const infoFactory = new InstructionInfoFactory();
   * const instr = new Instruction();
   * while (decoder.canDecode) {
   *     // Decode the next instruction, overwriting `instr`
   *     decoder.decodeOut(instr);
   *
   *     // There's also infoOptions() if you only need reg usage or only mem usage.
   *     // info() returns both.
   *     const info = infoFactory.info(instr);
   *     for (const memInfo of info.usedMemory()) {
   *         // Do something here with the `UsedMemory` instance...
   *         // ...
   *
   *         // Free wasm memory
   *         memInfo.free();
   *     }
   *     for (const regInfo of info.usedRegisters()) {
   *         // Do something here with the `UsedRegister` instance...
   *         // ...
   *
   *         // Free wasm memory
   *         regInfo.free();
   *     }
   * }
   *
   * // Free wasm memory
   * decoder.free();
   * instr.free();
   * infoFactory.free();
   * ```
   */
  constructor() {
    const ret = wasm.instructioninfofactory_new();
    this.__wbg_ptr = ret;
    InstructionInfoFactoryFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
};
if (Symbol.dispose) InstructionInfoFactory.prototype[Symbol.dispose] = InstructionInfoFactory.prototype.free;
var MemoryOperand = class _MemoryOperand {
  static __wrap(ptr) {
    const obj = Object.create(_MemoryOperand.prototype);
    obj.__wbg_ptr = ptr;
    MemoryOperandFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    MemoryOperandFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_memoryoperand_free(ptr, 0);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `displacement`: Memory displacement
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {bigint} displacement
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   * @returns {MemoryOperand}
   */
  static createBaseDisplBcstSeg(base, displacement, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_createBaseDisplBcstSeg(base, displacement, isBroadcast, segmentPrefix);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {bigint} displacement
   * @param {number} displSize
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   * @returns {MemoryOperand}
   */
  static createBaseDisplSizeBcstSeg(base, displacement, displSize, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_createBaseDisplSizeBcstSeg(base, displacement, displSize, isBroadcast, segmentPrefix);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {bigint} displacement
   * @param {number} displSize
   * @returns {MemoryOperand}
   */
  static createBaseDisplSize(base, displacement, displSize) {
    const ret = wasm.memoryoperand_createBaseDisplSize(base, displacement, displSize);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `displacement`: Memory displacement
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {bigint} displacement
   * @returns {MemoryOperand}
   */
  static createBaseDispl(base, displacement) {
    const ret = wasm.memoryoperand_createBaseDispl(base, displacement);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @param {number} scale
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   * @returns {MemoryOperand}
   */
  static createBaseIndexScaleBcstSeg(base, index, scale, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_createBaseIndexScaleBcstSeg(base, index, scale, isBroadcast, segmentPrefix);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @param {number} scale
   * @param {bigint} displacement
   * @param {number} displSize
   * @returns {MemoryOperand}
   */
  static createBaseIndexScaleDisplSize(base, index, scale, displacement, displSize) {
    const ret = wasm.memoryoperand_createBaseIndexScaleDisplSize(base, index, scale, displacement, displSize);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @param {number} scale
   * @returns {MemoryOperand}
   */
  static createBaseIndexScale(base, index, scale) {
    const ret = wasm.memoryoperand_createBaseIndexScale(base, index, scale);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @returns {MemoryOperand}
   */
  static createBaseIndex(base, index) {
    const ret = wasm.memoryoperand_createBaseIndex(base, index);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @returns {MemoryOperand}
   */
  static createBase(base) {
    const ret = wasm.memoryoperand_createBase(base);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} index
   * @param {number} scale
   * @param {bigint} displacement
   * @param {number} displSize
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   * @returns {MemoryOperand}
   */
  static createIndexScaleDisplSizeBcstSeg(index, scale, displacement, displSize, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_createIndexScaleDisplSizeBcstSeg(index, scale, displacement, displSize, isBroadcast, segmentPrefix);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} index
   * @param {number} scale
   * @param {bigint} displacement
   * @param {number} displSize
   * @returns {MemoryOperand}
   */
  static createIndexScaleDisplSize(index, scale, displacement, displSize) {
    const ret = wasm.memoryoperand_createIndexScaleDisplSize(index, scale, displacement, displSize);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @param {number} scale
   * @param {bigint} displacement
   * @param {number} displSize
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   * @returns {MemoryOperand}
   */
  static new64(base, index, scale, displacement, displSize, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_new64(base, index, scale, displacement, displSize, isBroadcast, segmentPrefix);
    return _MemoryOperand.__wrap(ret);
  }
  /**
   * Constructor
   *
   * # Arguments
   *
   * * `base`: Base register or [`Register.None`] (a [`Register`] value)
   * * `index`: Index register or [`Register.None`] (a [`Register`] value)
   * * `scale`: Index register scale (1, 2, 4, or 8)
   * * `displacement`: Memory displacement
   * * `displSize`: 0 (no displ), 1 (16/32/64-bit, but use 2/4/8 if it doesn't fit in a `i8`), 2 (16-bit), 4 (32-bit) or 8 (64-bit)
   * * `isBroadcast`: `true` if it's broadcast memory (EVEX instructions)
   * * `segmentPrefix`: Segment override or [`Register.None`] (a [`Register`] value)
   *
   * [`Register`]: enum.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @param {Register} base
   * @param {Register} index
   * @param {number} scale
   * @param {bigint} displacement
   * @param {number} displSize
   * @param {boolean} isBroadcast
   * @param {Register} segmentPrefix
   */
  constructor(base, index, scale, displacement, displSize, isBroadcast, segmentPrefix) {
    const ret = wasm.memoryoperand_new(base, index, scale, displacement, displSize, isBroadcast, segmentPrefix);
    this.__wbg_ptr = ret;
    MemoryOperandFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
};
if (Symbol.dispose) MemoryOperand.prototype[Symbol.dispose] = MemoryOperand.prototype.free;
var MemorySizeExt = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    MemorySizeExtFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_memorysizeext_free(ptr, 0);
  }
  /**
   * Gets the number of elements in the packed data type or `1` if it's not packed data ([`MemorySizeExt.isPacked()`])
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   * [`MemorySizeExt.isPacked()`]: #method.is_packed
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.equal(MemorySizeExt.elementCount(MemorySize.UInt32), 1);
   * assert.equal(MemorySizeExt.elementCount(MemorySize.Packed256_UInt16), 16);
   * assert.equal(MemorySizeExt.elementCount(MemorySize.Broadcast512_UInt64), 1);
   * ```
   * @param {MemorySize} value
   * @returns {number}
   */
  static elementCount(value) {
    const ret = wasm.memorysizeext_elementCount(value);
    return ret >>> 0;
  }
  /**
   * Gets the size in bytes of the packed element. If it's not a packed data type, it's equal to [`MemorySizeExt.size()`].
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   * [`MemorySizeExt.size()`]: #method.size
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.equal(MemorySizeExt.elementSize(MemorySize.UInt32), 4);
   * assert.equal(MemorySizeExt.elementSize(MemorySize.Packed256_UInt16), 2);
   * assert.equal(MemorySizeExt.elementSize(MemorySize.Broadcast512_UInt64), 8);
   * ```
   * @param {MemorySize} value
   * @returns {number}
   */
  static elementSize(value) {
    const ret = wasm.memorysizeext_elementSize(value);
    return ret >>> 0;
  }
  /**
   * Gets the element type if it's packed data or `value` if it's not packed data
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.equal(MemorySizeExt.elementType(MemorySize.UInt32), MemorySize.UInt32);
   * assert.equal(MemorySizeExt.elementType(MemorySize.Packed256_UInt16), MemorySize.UInt16);
   * assert.equal(MemorySizeExt.elementType(MemorySize.Broadcast512_UInt64), MemorySize.UInt64);
   * ```
   * @param {MemorySize} value
   * @returns {MemorySize}
   */
  static elementType(value) {
    const ret = wasm.memorysizeext_elementType(value);
    return ret;
  }
  /**
   * Checks if it is a broadcast memory type
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.ok(!MemorySizeExt.isBroadcast(MemorySize.Packed64_Float16));
   * assert.ok(MemorySizeExt.isBroadcast(MemorySize.Broadcast512_UInt64));
   * ```
   * @param {MemorySize} value
   * @returns {boolean}
   */
  static isBroadcast(value) {
    const ret = wasm.memorysizeext_isBroadcast(value);
    return ret !== 0;
  }
  /**
   * `true` if this is a packed data type, eg. [`MemorySize.Packed128_Float32`]
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   * [`MemorySize.Packed128_Float32`]: #variant.Packed128_Float32
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.ok(!MemorySizeExt.isPacked(MemorySize.UInt32));
   * assert.ok(MemorySizeExt.isPacked(MemorySize.Packed256_UInt16));
   * assert.ok(!MemorySizeExt.isPacked(MemorySize.Broadcast512_UInt64));
   * ```
   * @param {MemorySize} value
   * @returns {boolean}
   */
  static isPacked(value) {
    const ret = wasm.memorysizeext_isPacked(value);
    return ret !== 0;
  }
  /**
   * `true` if it's signed data (signed integer or a floating point value)
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.ok(!MemorySizeExt.isSigned(MemorySize.UInt32));
   * assert.ok(MemorySizeExt.isSigned(MemorySize.Int32));
   * assert.ok(MemorySizeExt.isSigned(MemorySize.Float64));
   * ```
   * @param {MemorySize} value
   * @returns {boolean}
   */
  static isSigned(value) {
    const ret = wasm.memorysizeext_isSigned(value);
    return ret !== 0;
  }
  /**
   * Gets the size in bytes of the memory location or 0 if it's not accessed by the instruction or unknown or variable sized
   *
   * # Arguments
   *
   * - `value`: A [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { MemorySize, MemorySizeExt } = require("iced-x86");
   *
   * assert.equal(MemorySizeExt.size(MemorySize.UInt32), 4);
   * assert.equal(MemorySizeExt.size(MemorySize.Packed256_UInt16), 32);
   * assert.equal(MemorySizeExt.size(MemorySize.Broadcast512_UInt64), 8);
   * ```
   * @param {MemorySize} value
   * @returns {number}
   */
  static size(value) {
    const ret = wasm.memorysizeext_size(value);
    return ret >>> 0;
  }
};
if (Symbol.dispose) MemorySizeExt.prototype[Symbol.dispose] = MemorySizeExt.prototype.free;
var OpCodeInfo = class _OpCodeInfo {
  static __wrap(ptr) {
    const obj = Object.create(_OpCodeInfo.prototype);
    obj.__wbg_ptr = ptr;
    OpCodeInfoFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    OpCodeInfoFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_opcodeinfo_free(ptr, 0);
  }
  /**
   * (VEX/XOP/EVEX) `L` / `L'L` value or default value if [`isLIG`] is `true`
   *
   * [`isLIG`]: #method.is_lig
   * @returns {number}
   */
  get L() {
    const ret = wasm.opcodeinfo_L(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * (VEX/XOP/EVEX/MVEX) `W` value or default value if [`isWIG`] or [`isWIG32`] is `true`
   *
   * [`isWIG`]: #method.is_wig
   * [`isWIG32`]: #method.is_wig32
   * @returns {number}
   */
  get W() {
    const ret = wasm.opcodeinfo_W(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * (Legacy encoding) Gets the required address size (16,32,64) or 0
   * @returns {number}
   */
  get addressSize() {
    const ret = wasm.opcodeinfo_addressSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * `true` if it's decoded by iced's 16-bit AMD decoder
   * @returns {boolean}
   */
  get amdDecoder16() {
    const ret = wasm.opcodeinfo_amdDecoder16(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's decoded by iced's 32-bit AMD decoder
   * @returns {boolean}
   */
  get amdDecoder32() {
    const ret = wasm.opcodeinfo_amdDecoder32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's decoded by iced's 64-bit AMD decoder
   * @returns {boolean}
   */
  get amdDecoder64() {
    const ret = wasm.opcodeinfo_amdDecoder64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `LOCK` prefix can be used as an extra register bit (bit 3) to access registers 8-15 without a `REX` prefix (eg. in 32-bit mode)
   * @returns {boolean}
   */
  get amdLockRegBit() {
    const ret = wasm.opcodeinfo_amdLockRegBit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (AMD SVM) `true` if it may cause a #VMEXIT in guest mode
   * @returns {boolean}
   */
  get amdMayVmExit() {
    const ret = wasm.opcodeinfo_amdMayVmExit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (AMD SVM) `true` if it causes a #VMEXIT in guest mode
   * @returns {boolean}
   */
  get amdVmExit() {
    const ret = wasm.opcodeinfo_amdVmExit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * If it has a memory operand, gets the [`MemorySize`] (broadcast memory type)
   *
   * Returns a [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   * @returns {MemorySize}
   */
  get broadcastMemorySize() {
    const ret = wasm.opcodeinfo_broadcastMemorySize(this.__wbg_ptr);
    return ret;
  }
  /**
   * (EVEX) `true` if the instruction supports broadcasting (`EVEX.b` bit) (if it has a memory operand)
   * @returns {boolean}
   */
  get canBroadcast() {
    const ret = wasm.opcodeinfo_canBroadcast(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX/MVEX) `true` if the instruction supports suppress all exceptions
   * @returns {boolean}
   */
  get canSuppressAllExceptions() {
    const ret = wasm.opcodeinfo_canSuppressAllExceptions(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `BND` (`F2`) prefix can be used
   * @returns {boolean}
   */
  get canUseBndPrefix() {
    const ret = wasm.opcodeinfo_canUseBndPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `HINT-TAKEN` (`3E`) and `HINT-NOT-TAKEN` (`2E`) prefixes can be used
   * @returns {boolean}
   */
  get canUseHintTakenPrefix() {
    const ret = wasm.opcodeinfo_canUseHintTakenPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `LOCK` (`F0`) prefix can be used
   * @returns {boolean}
   */
  get canUseLockPrefix() {
    const ret = wasm.opcodeinfo_canUseLockPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `NOTRACK` (`3E`) prefix can be used
   * @returns {boolean}
   */
  get canUseNotrackPrefix() {
    const ret = wasm.opcodeinfo_canUseNotrackPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX/MVEX) `true` if an opmask register can be used
   * @returns {boolean}
   */
  get canUseOpMaskRegister() {
    const ret = wasm.opcodeinfo_canUseOpMaskRegister(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `REP` / `REPE` (`F3`) prefixes can be used
   * @returns {boolean}
   */
  get canUseRepPrefix() {
    const ret = wasm.opcodeinfo_canUseRepPrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `REPNE` (`F2`) prefix can be used
   * @returns {boolean}
   */
  get canUseRepnePrefix() {
    const ret = wasm.opcodeinfo_canUseRepnePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX/MVEX) `true` if the instruction supports rounding control
   * @returns {boolean}
   */
  get canUseRoundingControl() {
    const ret = wasm.opcodeinfo_canUseRoundingControl(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `XACQUIRE` (`F2`) prefix can be used
   * @returns {boolean}
   */
  get canUseXacquirePrefix() {
    const ret = wasm.opcodeinfo_canUseXacquirePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `XRELEASE` (`F3`) prefix can be used
   * @returns {boolean}
   */
  get canUseXreleasePrefix() {
    const ret = wasm.opcodeinfo_canUseXreleasePrefix(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX) `true` if the instruction supports zeroing masking (if one of the opmask registers `K1`-`K7` is used and destination operand is not a memory operand)
   * @returns {boolean}
   */
  get canUseZeroingMasking() {
    const ret = wasm.opcodeinfo_canUseZeroingMasking(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the code (a [`Code`] enum value)
   *
   * [`Code`]: enum.Code.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.equal(opCode.code, Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   *
   * // Free wasm memory
   * opCode.free();
   * ```
   * @returns {Code}
   */
  get code() {
    const ret = wasm.opcodeinfo_code(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if it can be executed in compatibility mode
   * @returns {boolean}
   */
  get compatibilityMode() {
    const ret = wasm.opcodeinfo_compatibilityMode(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed when CPL=0
   * @returns {boolean}
   */
  get cpl0() {
    const ret = wasm.opcodeinfo_cpl0(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed when CPL=1
   * @returns {boolean}
   */
  get cpl1() {
    const ret = wasm.opcodeinfo_cpl1(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed when CPL=2
   * @returns {boolean}
   */
  get cpl2() {
    const ret = wasm.opcodeinfo_cpl2(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed when CPL=3
   * @returns {boolean}
   */
  get cpl3() {
    const ret = wasm.opcodeinfo_cpl3(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the decoder option that's needed to decode the instruction or [`DecoderOptions::None`].
   * The return value is a [`DecoderOptions`] value.
   *
   * [`DecoderOptions::None`]: struct.DecoderOptions.html#associatedconstant.NONE
   * [`DecoderOptions`]: struct.DecoderOptions.html
   * @returns {number}
   */
  get decoderOption() {
    const ret = wasm.opcodeinfo_decoderOption(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * `true` if the default operand size is 64 in 64-bit mode. A `66` prefix can switch to 16-bit operand size.
   * @returns {boolean}
   */
  get defaultOpSize64() {
    const ret = wasm.opcodeinfo_defaultOpSize64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the encoding (a [`EncodingKind`] enum value)
   *
   * [`EncodingKind`]: enum.EncodingKind.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt, EncodingKind } = require("iced-x86");
   *
   * const opCode = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.equal(opCode.encoding, EncodingKind.EVEX);
   *
   * // Free wasm memory
   * opCode.free();
   * ```
   * @returns {EncodingKind}
   */
  get encoding() {
    const ret = wasm.opcodeinfo_encoding(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if the operand size is always 64 in 64-bit mode. A `66` prefix is ignored.
   * @returns {boolean}
   */
  get forceOpSize64() {
    const ret = wasm.opcodeinfo_forceOpSize64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if an `FWAIT` (`9B`) instruction is added before the instruction
   * @returns {boolean}
   */
  get fwait() {
    const ret = wasm.opcodeinfo_fwait(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Group index (0-7) or -1. If it's 0-7, it's stored in the `reg` field of the `modrm` byte.
   * @returns {number}
   */
  get groupIndex() {
    const ret = wasm.opcodeinfo_groupIndex(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if the mod bits are ignored and it's assumed `modrm[7:6] == 11b`
   * @returns {boolean}
   */
  get ignoresModBits() {
    const ret = wasm.opcodeinfo_ignoresModBits(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if rounding control is ignored (#UD is not generated)
   * @returns {boolean}
   */
  get ignoresRoundingControl() {
    const ret = wasm.opcodeinfo_ignoresRoundingControl(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction doesn't read the segment register if it uses a memory operand
   * @returns {boolean}
   */
  get ignoresSegment() {
    const ret = wasm.opcodeinfo_ignoresSegment(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the instruction string, eg. `VPBROADCASTB xmm1, xmm2/m8`, see also [`opCodeString`]
   *
   * [`opCodeString`]: #method.op_code_string
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.equal("VMOVAPD ymm1 {k1}{z}, ymm2/m256", opCode.instructionString);
   *
   * // Free wasm memory
   * opCode.free();
   * ```
   * @returns {string}
   */
  get instructionString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.opcodeinfo_instructionString(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * `true` if it's decoded by iced's 16-bit Intel decoder
   * @returns {boolean}
   */
  get intelDecoder16() {
    const ret = wasm.opcodeinfo_intelDecoder16(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's decoded by iced's 32-bit Intel decoder
   * @returns {boolean}
   */
  get intelDecoder32() {
    const ret = wasm.opcodeinfo_intelDecoder32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's decoded by iced's 64-bit Intel decoder
   * @returns {boolean}
   */
  get intelDecoder64() {
    const ret = wasm.opcodeinfo_intelDecoder64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the Intel decoder forces 64-bit operand size. A `66` prefix is ignored.
   * @returns {boolean}
   */
  get intelForceOpSize64() {
    const ret = wasm.opcodeinfo_intelForceOpSize64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (Intel VMX) `true` if it may cause a VM exit in VMX non-root operation
   * @returns {boolean}
   */
  get intelMayVmExit() {
    const ret = wasm.opcodeinfo_intelMayVmExit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (Intel VMX) `true` if it causes an SMM VM exit in VMX root operation (if dual-monitor treatment is activated)
   * @returns {boolean}
   */
  get intelSmmVmExit() {
    const ret = wasm.opcodeinfo_intelSmmVmExit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (Intel VMX) `true` if it causes a VM exit in VMX non-root operation
   * @returns {boolean}
   */
  get intelVmExit() {
    const ret = wasm.opcodeinfo_intelVmExit(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Checks if the instruction is available in 16-bit mode, 32-bit mode or 64-bit mode
   *
   * # Throws
   *
   * Throws if `bitness` is not one of 16, 32, 64.
   *
   * # Arguments
   *
   * * `bitness`: 16, 32 or 64
   * @param {number} bitness
   * @returns {boolean}
   */
  isAvailableInMode(bitness) {
    const ret = wasm.opcodeinfo_isAvailableInMode(this.__wbg_ptr, bitness);
    return ret !== 0;
  }
  /**
   * `true` if it's a tracked `JMP`/`CALL` indirect instruction (CET)
   * @returns {boolean}
   */
  get isCetTracked() {
    const ret = wasm.opcodeinfo_isCetTracked(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a no-wait FPU instruction, eg. `FNINIT`
   * @returns {boolean}
   */
  get isFpuNoWait() {
    const ret = wasm.opcodeinfo_isFpuNoWait(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's part of a group
   * @returns {boolean}
   */
  get isGroup() {
    const ret = wasm.opcodeinfo_isGroup(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the instruction accesses the I/O address space (eg. `IN`, `OUT`, `INS`, `OUTS`)
   * @returns {boolean}
   */
  get isInputOutput() {
    const ret = wasm.opcodeinfo_isInputOutput(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's an instruction, `false` if it's eg. [`Code.INVALID`], [`db`], [`dw`], [`dd`], [`dq`], [`zero_bytes`]
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode1 = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.ok(opCode1.isInstruction);
   * const opCode2 = CodeExt.opCode(Code.INVALID);
   * assert.ok(!opCode2.isInstruction);
   * const opCode3 = CodeExt.opCode(Code.DeclareByte);
   * assert.ok(!opCode3.isInstruction);
   *
   * // Free wasm memory
   * opCode1.free();
   * opCode2.free();
   * opCode3.free();
   * ```
   *
   * [`Code.INVALID`]: enum.Code.html#variant.INVALID
   * [`db`]: enum.Code.html#variant.DeclareByte
   * [`dw`]: enum.Code.html#variant.DeclareWord
   * [`dd`]: enum.Code.html#variant.DeclareDword
   * [`dq`]: enum.Code.html#variant.DeclareQword
   * [`zero_bytes`]: enum.Code.html#variant.Zero_bytes
   * @returns {boolean}
   */
  get isInstruction() {
    const ret = wasm.opcodeinfo_isInstruction(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (VEX/XOP/EVEX) `true` if the `L` / `L'L` fields are ignored.
   *
   * EVEX: if reg-only ops and `{er}` (`EVEX.b` is set), `L'L` is the rounding control and not ignored.
   * @returns {boolean}
   */
  get isLIG() {
    const ret = wasm.opcodeinfo_isLIG(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a non-temporal hint memory access (eg. `MOVNTDQ`)
   * @returns {boolean}
   */
  get isNonTemporal() {
    const ret = wasm.opcodeinfo_isNonTemporal(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's one of the many nop instructions (does not include FPU nop instructions, eg. `FNOP`)
   * @returns {boolean}
   */
  get isNop() {
    const ret = wasm.opcodeinfo_isNop(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the opmask register is read and written (instead of just read). This also implies that it can't be `K0`.
   * @returns {boolean}
   */
  get isOpMaskReadWrite() {
    const ret = wasm.opcodeinfo_isOpMaskReadWrite(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a privileged instruction (all CPL=0 instructions (except `VMCALL`) and IOPL instructions `IN`, `INS`, `OUT`, `OUTS`, `CLI`, `STI`)
   * @returns {boolean}
   */
  get isPrivileged() {
    const ret = wasm.opcodeinfo_isPrivileged(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's one of the many reserved nop instructions (eg. `0F0D`, `0F18-0F1F`)
   * @returns {boolean}
   */
  get isReservedNop() {
    const ret = wasm.opcodeinfo_isReservedNop(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's part of a modrm.rm group
   * @returns {boolean}
   */
  get isRmGroup() {
    const ret = wasm.opcodeinfo_isRmGroup(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it reads/writes too many registers
   * @returns {boolean}
   */
  get isSaveRestore() {
    const ret = wasm.opcodeinfo_isSaveRestore(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a serializing instruction (AMD CPUs)
   * @returns {boolean}
   */
  get isSerializingAmd() {
    const ret = wasm.opcodeinfo_isSerializingAmd(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's a serializing instruction (Intel CPUs)
   * @returns {boolean}
   */
  get isSerializingIntel() {
    const ret = wasm.opcodeinfo_isSerializingIntel(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's an instruction that implicitly uses the stack register, eg. `CALL`, `POP`, etc
   * @returns {boolean}
   */
  get isStackInstruction() {
    const ret = wasm.opcodeinfo_isStackInstruction(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (VEX/XOP/EVEX/MVEX) `true` if the `W` field is ignored in 16/32-bit modes (but not 64-bit mode)
   * @returns {boolean}
   */
  get isWIG32() {
    const ret = wasm.opcodeinfo_isWIG32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (VEX/XOP/EVEX/MVEX) `true` if the `W` field is ignored in 16/32/64-bit modes
   * @returns {boolean}
   */
  get isWIG() {
    const ret = wasm.opcodeinfo_isWIG(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed in 64-bit mode
   * @returns {boolean}
   */
  get longMode() {
    const ret = wasm.opcodeinfo_longMode(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets the mandatory prefix (a [`MandatoryPrefix`] enum value)
   *
   * [`MandatoryPrefix`]: enum.MandatoryPrefix.html
   * @returns {MandatoryPrefix}
   */
  get mandatoryPrefix() {
    const ret = wasm.opcodeinfo_mandatoryPrefix(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if the instruction requires either CPL=0 or CPL<=3 depending on some CPU option (eg. `CR4.TSD`, `CR4.PCE`, `CR4.UMIP`)
   * @returns {boolean}
   */
  get mayRequireCpl0() {
    const ret = wasm.opcodeinfo_mayRequireCpl0(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * If it has a memory operand, gets the [`MemorySize`] (non-broadcast memory type)
   *
   * Returns a [`MemorySize`] enum value
   *
   * [`MemorySize`]: enum.MemorySize.html
   * @returns {MemorySize}
   */
  get memorySize() {
    const ret = wasm.opcodeinfo_memorySize(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the mnemonic (a [`Mnemonic`] enum value)
   *
   * [`Mnemonic`]: enum.Mnemonic.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt, Mnemonic } = require("iced-x86");
   *
   * const opCode = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.equal(opCode.mnemonic, Mnemonic.Vmovapd);
   *
   * // Free wasm memory
   * opCode.free();
   * ```
   * @returns {Mnemonic}
   */
  get mnemonic() {
    const ret = wasm.opcodeinfo_mnemonic(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if it's an instruction available in 16-bit mode
   * @returns {boolean}
   */
  get mode16() {
    const ret = wasm.opcodeinfo_mode16(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's an instruction available in 32-bit mode
   * @returns {boolean}
   */
  get mode32() {
    const ret = wasm.opcodeinfo_mode32(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it's an instruction available in 64-bit mode
   * @returns {boolean}
   */
  get mode64() {
    const ret = wasm.opcodeinfo_mode64(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can only be executed when CPL=0
   * @returns {boolean}
   */
  get mustBeCpl0() {
    const ret = wasm.opcodeinfo_mustBeCpl0(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (MVEX) `true` if the instruction supports eviction hint (if it has a memory operand)
   * @returns {boolean}
   */
  get mvexCanUseEvictionHint() {
    const ret = wasm.opcodeinfo_mvexCanUseEvictionHint(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (MVEX) `true` if the instruction's rounding control bits are stored in `imm8[1:0]`
   * @returns {boolean}
   */
  get mvexCanUseImmRoundingControl() {
    const ret = wasm.opcodeinfo_mvexCanUseImmRoundingControl(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (MVEX) Gets the conversion function, eg. `Sf32` (a [`MvexConvFn`] enum value)
   *
   * [`MvexConvFn`]: enum.MvexConvFn.html
   * @returns {MvexConvFn}
   */
  get mvexConversionFunc() {
    const ret = wasm.opcodeinfo_mvexConversionFunc(this.__wbg_ptr);
    return ret;
  }
  /**
   * (MVEX) Gets the `EH` bit that's required to encode this instruction (a [`MvexEHBit`] enum value)
   *
   * [`MvexEHBit`]: enum.MvexEHBit.html
   * @returns {MvexEHBit}
   */
  get mvexEHBit() {
    const ret = wasm.opcodeinfo_mvexEHBit(this.__wbg_ptr);
    return ret;
  }
  /**
   * (MVEX) `true` if the instruction ignores op mask registers (eg. `{k1}`)
   * @returns {boolean}
   */
  get mvexIgnoresOpMaskRegister() {
    const ret = wasm.opcodeinfo_mvexIgnoresOpMaskRegister(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (MVEX) `true` if the instruction must have `MVEX.SSS=000` if `MVEX.EH=1`
   * @returns {boolean}
   */
  get mvexNoSaeRc() {
    const ret = wasm.opcodeinfo_mvexNoSaeRc(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (MVEX) Gets the tuple type / conv lut kind Gets the base tuple type (conv fn = `000b`) (a [`MvexTupleTypeLutKind`] enum value)
   *
   * [`MvexTupleTypeLutKind`]: enum.MvexTupleTypeLutKind.html
   * @returns {MvexTupleTypeLutKind}
   */
  get mvexTupleTypeLutKind() {
    const ret = wasm.opcodeinfo_mvexTupleTypeLutKind(this.__wbg_ptr);
    return ret;
  }
  /**
   * (MVEX) Gets flags indicating which conversion functions are valid (bit 0 == func 0)
   * @returns {number}
   */
  get mvexValidConversionFuncsMask() {
    const ret = wasm.opcodeinfo_mvexValidConversionFuncsMask(this.__wbg_ptr);
    return ret;
  }
  /**
   * (MVEX) Gets flags indicating which swizzle functions are valid (bit 0 == func 0)
   * @returns {number}
   */
  get mvexValidSwizzleFuncsMask() {
    const ret = wasm.opcodeinfo_mvexValidSwizzleFuncsMask(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if the `F2`/`F3` prefixes aren't allowed
   * @returns {boolean}
   */
  get nfx() {
    const ret = wasm.opcodeinfo_nfx(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the `66` prefix is not allowed (it will #UD)
   * @returns {boolean}
   */
  get no66() {
    const ret = wasm.opcodeinfo_no66(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Gets operand #0's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   * @returns {OpCodeOperandKind}
   */
  get op0Kind() {
    const ret = wasm.opcodeinfo_op0Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #1's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   * @returns {OpCodeOperandKind}
   */
  get op1Kind() {
    const ret = wasm.opcodeinfo_op1Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #2's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   * @returns {OpCodeOperandKind}
   */
  get op2Kind() {
    const ret = wasm.opcodeinfo_op2Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #3's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   * @returns {OpCodeOperandKind}
   */
  get op3Kind() {
    const ret = wasm.opcodeinfo_op3Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets operand #4's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   * @returns {OpCodeOperandKind}
   */
  get op4Kind() {
    const ret = wasm.opcodeinfo_op4Kind(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the length of the opcode bytes ([`opCode`]). The low bytes is the opcode value.
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode1 = CodeExt.opCode(Code.Ffreep_sti);
   * assert.equal(opCode1.opCodeLength, 2);
   * const opCode2 = CodeExt.opCode(Code.Vmrunw);
   * assert.equal(opCode2.opCodeLength, 2);
   * const opCode3 = CodeExt.opCode(Code.Sub_r8_rm8);
   * assert.equal(opCode3.opCodeLength, 1);
   * const opCode4 = CodeExt.opCode(Code.Cvtpi2ps_xmm_mmm64);
   * assert.equal(opCode4.opCodeLength, 1);
   *
   * // Free wasm memory
   * opCode1.free();
   * opCode2.free();
   * opCode3.free();
   * opCode4.free();
   * ```
   *
   * [`opCode`]: #method.op_code
   * @returns {number}
   */
  get opCodeLength() {
    const ret = wasm.opcodeinfo_opCodeLength(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the opcode string, eg. `VEX.128.66.0F38.W0 78 /r`, see also [`instructionString`]
   *
   * [`instructionString`]: #method.instruction_string
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode = CodeExt.opCode(Code.EVEX_Vmovapd_ymm_k1z_ymmm256);
   * assert.equal(opCode.opCodeString, "EVEX.256.66.0F.W1 28 /r");
   *
   * // Free wasm memory
   * opCode.free();
   * ```
   * @returns {string}
   */
  get opCodeString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const ret = wasm.opcodeinfo_opCodeString(this.__wbg_ptr);
      deferred1_0 = ret[0];
      deferred1_1 = ret[1];
      return getStringFromWasm0(ret[0], ret[1]);
    } finally {
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * Gets the opcode byte(s). The low byte(s) of this value is the opcode. The length is in [`opCodeLength`].
   * It doesn't include the table value, see [`table`].
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Code, CodeExt } = require("iced-x86");
   *
   * const opCode1 = CodeExt.opCode(Code.Ffreep_sti);
   * assert.equal(opCode1.opCode, 0xDFC0);
   * const opCode2 = CodeExt.opCode(Code.Vmrunw);
   * assert.equal(opCode2.opCode, 0x01D8);
   * const opCode3 = CodeExt.opCode(Code.Sub_r8_rm8);
   * assert.equal(opCode3.opCode, 0x2A);
   * const opCode4 = CodeExt.opCode(Code.Cvtpi2ps_xmm_mmm64);
   * assert.equal(opCode4.opCode, 0x2A);
   *
   * // Free wasm memory
   * opCode1.free();
   * opCode2.free();
   * opCode3.free();
   * opCode4.free();
   * ```
   *
   * [`opCodeLength`]: #method.op_code_len
   * [`table`]: #method.table
   * @returns {number}
   */
  get opCode() {
    const ret = wasm.opcodeinfo_opCode(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets the number of operands
   * @returns {number}
   */
  get opCount() {
    const ret = wasm.opcodeinfo_opCount(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Gets an operand's opkind (a [`OpCodeOperandKind`] enum value)
   *
   * [`OpCodeOperandKind`]: enum.OpCodeOperandKind.html
   *
   * # Throws
   *
   * Throws if `operand` is invalid
   *
   * # Arguments
   *
   * * `operand`: Operand number, 0-4
   * @param {number} operand
   * @returns {OpCodeOperandKind}
   */
  opKind(operand) {
    const ret = wasm.opcodeinfo_opKind(this.__wbg_ptr, operand);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
  }
  /**
   * (Legacy encoding) Gets the required operand size (16,32,64) or 0
   * @returns {number}
   */
  get operandSize() {
    const ret = wasm.opcodeinfo_operandSize(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * `true` if it can be executed in protected mode
   * @returns {boolean}
   */
  get protectedMode() {
    const ret = wasm.opcodeinfo_protectedMode(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed in real mode
   * @returns {boolean}
   */
  get realMode() {
    const ret = wasm.opcodeinfo_realMode(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX/MVEX) `true` if a non-zero opmask register must be used
   * @returns {boolean}
   */
  get requireOpMaskRegister() {
    const ret = wasm.opcodeinfo_requireOpMaskRegister(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the destination register's reg-num must not be present in any other operand, eg.
   * `MNEMONIC XMM1,YMM1,[RAX+ZMM1*2]` is invalid. Registers = `XMM`/`YMM`/`ZMM`/`TMM`.
   * @returns {boolean}
   */
  get requiresUniqueDestRegNum() {
    const ret = wasm.opcodeinfo_requiresUniqueDestRegNum(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if the index reg's reg-num (vsib op) (if any) and register ops' reg-nums must be unique,
   * eg. `MNEMONIC XMM1,YMM1,[RAX+ZMM1*2]` is invalid. Registers = `XMM`/`YMM`/`ZMM`/`TMM`.
   * @returns {boolean}
   */
  get requiresUniqueRegNums() {
    const ret = wasm.opcodeinfo_requiresUniqueRegNums(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * Group index (0-7) or -1. If it's 0-7, it's stored in the `rm` field of the `modrm` byte.
   * @returns {number}
   */
  get rmGroupIndex() {
    const ret = wasm.opcodeinfo_rmGroupIndex(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the opcode table (a [`OpCodeTableKind`] enum value)
   *
   * [`OpCodeTableKind`]: enum.OpCodeTableKind.html
   * @returns {OpCodeTableKind}
   */
  get table() {
    const ret = wasm.opcodeinfo_table(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if #UD is generated in TDX non-root operation
   * @returns {boolean}
   */
  get tdxNonRootGenUd() {
    const ret = wasm.opcodeinfo_tdxNonRootGenUd(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if #VE is generated in TDX non-root operation
   * @returns {boolean}
   */
  get tdxNonRootGenVe() {
    const ret = wasm.opcodeinfo_tdxNonRootGenVe(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if an exception (eg. #GP(0), #VE) may be generated in TDX non-root operation
   * @returns {boolean}
   */
  get tdxNonRootMayGenEx() {
    const ret = wasm.opcodeinfo_tdxNonRootMayGenEx(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it causes a TSX abort inside a TSX transaction
   * @returns {boolean}
   */
  get tsxAbort() {
    const ret = wasm.opcodeinfo_tsxAbort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it causes a TSX abort inside a TSX transaction depending on the implementation
   * @returns {boolean}
   */
  get tsxImplAbort() {
    const ret = wasm.opcodeinfo_tsxImplAbort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it may cause a TSX abort inside a TSX transaction depending on some condition
   * @returns {boolean}
   */
  get tsxMayAbort() {
    const ret = wasm.opcodeinfo_tsxMayAbort(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * (EVEX/MVEX) Gets the tuple type (a [`TupleType`] enum value)
   *
   * [`TupleType`]: enum.TupleType.html
   * @returns {TupleType}
   */
  get tupleType() {
    const ret = wasm.opcodeinfo_tupleType(this.__wbg_ptr);
    return ret;
  }
  /**
   * `true` if it can be used inside an enclave (SGX1)
   * @returns {boolean}
   */
  get useInEnclaveSgx1() {
    const ret = wasm.opcodeinfo_useInEnclaveSgx1(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used inside an enclave (SGX2)
   * @returns {boolean}
   */
  get useInEnclaveSgx2() {
    const ret = wasm.opcodeinfo_useInEnclaveSgx2(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used in SEAM
   * @returns {boolean}
   */
  get useInSeam() {
    const ret = wasm.opcodeinfo_useInSeam(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used in SMM
   * @returns {boolean}
   */
  get useInSmm() {
    const ret = wasm.opcodeinfo_useInSmm(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used in VMX non-root operation
   * @returns {boolean}
   */
  get useInVmxNonRootOp() {
    const ret = wasm.opcodeinfo_useInVmxNonRootOp(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used in VMX root operation
   * @returns {boolean}
   */
  get useInVmxRootOp() {
    const ret = wasm.opcodeinfo_useInVmxRootOp(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used outside an enclave (SGX)
   * @returns {boolean}
   */
  get useOutsideEnclaveSgx() {
    const ret = wasm.opcodeinfo_useOutsideEnclaveSgx(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used outside SEAM
   * @returns {boolean}
   */
  get useOutsideSeam() {
    const ret = wasm.opcodeinfo_useOutsideSeam(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used outside SMM
   * @returns {boolean}
   */
  get useOutsideSmm() {
    const ret = wasm.opcodeinfo_useOutsideSmm(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be used outside VMX operation
   * @returns {boolean}
   */
  get useOutsideVmxOp() {
    const ret = wasm.opcodeinfo_useOutsideVmxOp(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * `true` if it can be executed in virtual 8086 mode
   * @returns {boolean}
   */
  get virtual8086Mode() {
    const ret = wasm.opcodeinfo_virtual8086Mode(this.__wbg_ptr);
    return ret !== 0;
  }
};
if (Symbol.dispose) OpCodeInfo.prototype[Symbol.dispose] = OpCodeInfo.prototype.free;
var OpKind = /* @__PURE__ */ Object.freeze({
  /**
   * A register ([`Register`]).
   *
   * This operand kind uses [`Instruction.op0Register`], [`Instruction.op1Register`], [`Instruction.op2Register`], [`Instruction.op3Register`] or [`Instruction.op4Register`] depending on operand number. See also [`Instruction.opRegister()`].
   *
   * [`Register`]: enum.Register.html
   * [`Instruction.op0Register`]: struct.Instruction.html#method.op0Register
   * [`Instruction.op1Register`]: struct.Instruction.html#method.op1Register
   * [`Instruction.op2Register`]: struct.Instruction.html#method.op2Register
   * [`Instruction.op3Register`]: struct.Instruction.html#method.op3Register
   * [`Instruction.op4Register`]: struct.Instruction.html#method.op4Register
   * [`Instruction.opRegister()`]: struct.Instruction.html#method.opRegister
   */
  Register: 0,
  "0": "Register",
  /**
   * Near 16-bit branch. This operand kind uses [`Instruction.nearBranch16`]
   *
   * [`Instruction.nearBranch16`]: struct.Instruction.html#method.nearBranch16
   */
  NearBranch16: 1,
  "1": "NearBranch16",
  /**
   * Near 32-bit branch. This operand kind uses [`Instruction.nearBranch32`]
   *
   * [`Instruction.nearBranch32`]: struct.Instruction.html#method.nearBranch32
   */
  NearBranch32: 2,
  "2": "NearBranch32",
  /**
   * Near 64-bit branch. This operand kind uses [`Instruction.nearBranch64`]
   *
   * [`Instruction.nearBranch64`]: struct.Instruction.html#method.nearBranch64
   */
  NearBranch64: 3,
  "3": "NearBranch64",
  /**
   * Far 16-bit branch. This operand kind uses [`Instruction.farBranch16`] and [`Instruction.farBranchSelector`]
   *
   * [`Instruction.farBranch16`]: struct.Instruction.html#method.farBranch16
   * [`Instruction.farBranchSelector`]: struct.Instruction.html#method.farBranchSelector
   */
  FarBranch16: 4,
  "4": "FarBranch16",
  /**
   * Far 32-bit branch. This operand kind uses [`Instruction.farBranch32`] and [`Instruction.farBranchSelector`]
   *
   * [`Instruction.farBranch32`]: struct.Instruction.html#method.farBranch32
   * [`Instruction.farBranchSelector`]: struct.Instruction.html#method.farBranchSelector
   */
  FarBranch32: 5,
  "5": "FarBranch32",
  /**
   * 8-bit constant. This operand kind uses [`Instruction.immediate8`]
   *
   * [`Instruction.immediate8`]: struct.Instruction.html#method.immediate8
   */
  Immediate8: 6,
  "6": "Immediate8",
  /**
   * 8-bit constant used by the `ENTER`, `EXTRQ`, `INSERTQ` instructions. This operand kind uses [`Instruction.immediate8_2nd`]
   *
   * [`Instruction.immediate8_2nd`]: struct.Instruction.html#method.immediate8_2nd
   */
  Immediate8_2nd: 7,
  "7": "Immediate8_2nd",
  /**
   * 16-bit constant. This operand kind uses [`Instruction.immediate16`]
   *
   * [`Instruction.immediate16`]: struct.Instruction.html#method.immediate16
   */
  Immediate16: 8,
  "8": "Immediate16",
  /**
   * 32-bit constant. This operand kind uses [`Instruction.immediate32`]
   *
   * [`Instruction.immediate32`]: struct.Instruction.html#method.immediate32
   */
  Immediate32: 9,
  "9": "Immediate32",
  /**
   * 64-bit constant. This operand kind uses [`Instruction.immediate64`]
   *
   * [`Instruction.immediate64`]: struct.Instruction.html#method.immediate64
   */
  Immediate64: 10,
  "10": "Immediate64",
  /**
   * An 8-bit value sign extended to 16 bits. This operand kind uses [`Instruction.immediate8to16`]
   *
   * [`Instruction.immediate8to16`]: struct.Instruction.html#method.immediate8to16
   */
  Immediate8to16: 11,
  "11": "Immediate8to16",
  /**
   * An 8-bit value sign extended to 32 bits. This operand kind uses [`Instruction.immediate8to32`]
   *
   * [`Instruction.immediate8to32`]: struct.Instruction.html#method.immediate8to32
   */
  Immediate8to32: 12,
  "12": "Immediate8to32",
  /**
   * An 8-bit value sign extended to 64 bits. This operand kind uses [`Instruction.immediate8to64`]
   *
   * [`Instruction.immediate8to64`]: struct.Instruction.html#method.immediate8to64
   */
  Immediate8to64: 13,
  "13": "Immediate8to64",
  /**
   * A 32-bit value sign extended to 64 bits. This operand kind uses [`Instruction.immediate32to64`]
   *
   * [`Instruction.immediate32to64`]: struct.Instruction.html#method.immediate32to64
   */
  Immediate32to64: 14,
  "14": "Immediate32to64",
  /**
   * `seg:[SI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegSI: 15,
  "15": "MemorySegSI",
  /**
   * `seg:[ESI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegESI: 16,
  "16": "MemorySegESI",
  /**
   * `seg:[RSI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegRSI: 17,
  "17": "MemorySegRSI",
  /**
   * `seg:[DI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegDI: 18,
  "18": "MemorySegDI",
  /**
   * `seg:[EDI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegEDI: 19,
  "19": "MemorySegEDI",
  /**
   * `seg:[RDI]`. This operand kind uses [`Instruction.memorySize`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  MemorySegRDI: 20,
  "20": "MemorySegRDI",
  /**
   * `ES:[DI]`. This operand kind uses [`Instruction.memorySize`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   */
  MemoryESDI: 21,
  "21": "MemoryESDI",
  /**
   * `ES:[EDI]`. This operand kind uses [`Instruction.memorySize`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   */
  MemoryESEDI: 22,
  "22": "MemoryESEDI",
  /**
   * `ES:[RDI]`. This operand kind uses [`Instruction.memorySize`]
   *
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   */
  MemoryESRDI: 23,
  "23": "MemoryESRDI",
  /**
   * Memory operand.
   *
   * This operand kind uses [`Instruction.memoryDisplSize`], [`Instruction.memorySize`], [`Instruction.memoryIndexScale`], [`Instruction.memoryDisplacement64`], [`Instruction.memoryBase`], [`Instruction.memoryIndex`], [`Instruction.memorySegment`], [`Instruction.segmentPrefix`]
   *
   * [`Instruction.memoryDisplSize`]: struct.Instruction.html#method.memoryDisplSize
   * [`Instruction.memorySize`]: struct.Instruction.html#method.memorySize
   * [`Instruction.memoryIndexScale`]: struct.Instruction.html#method.memoryIndexScale
   * [`Instruction.memoryDisplacement64`]: struct.Instruction.html#method.memoryDisplacement64
   * [`Instruction.memoryBase`]: struct.Instruction.html#method.memoryBase
   * [`Instruction.memoryIndex`]: struct.Instruction.html#method.memoryIndex
   * [`Instruction.memorySegment`]: struct.Instruction.html#method.memorySegment
   * [`Instruction.segmentPrefix`]: struct.Instruction.html#method.segmentPrefix
   */
  Memory: 24,
  "24": "Memory"
});
var Register = /* @__PURE__ */ Object.freeze({
  None: 0,
  "0": "None",
  AL: 1,
  "1": "AL",
  CL: 2,
  "2": "CL",
  DL: 3,
  "3": "DL",
  BL: 4,
  "4": "BL",
  AH: 5,
  "5": "AH",
  CH: 6,
  "6": "CH",
  DH: 7,
  "7": "DH",
  BH: 8,
  "8": "BH",
  SPL: 9,
  "9": "SPL",
  BPL: 10,
  "10": "BPL",
  SIL: 11,
  "11": "SIL",
  DIL: 12,
  "12": "DIL",
  R8L: 13,
  "13": "R8L",
  R9L: 14,
  "14": "R9L",
  R10L: 15,
  "15": "R10L",
  R11L: 16,
  "16": "R11L",
  R12L: 17,
  "17": "R12L",
  R13L: 18,
  "18": "R13L",
  R14L: 19,
  "19": "R14L",
  R15L: 20,
  "20": "R15L",
  AX: 21,
  "21": "AX",
  CX: 22,
  "22": "CX",
  DX: 23,
  "23": "DX",
  BX: 24,
  "24": "BX",
  SP: 25,
  "25": "SP",
  BP: 26,
  "26": "BP",
  SI: 27,
  "27": "SI",
  DI: 28,
  "28": "DI",
  R8W: 29,
  "29": "R8W",
  R9W: 30,
  "30": "R9W",
  R10W: 31,
  "31": "R10W",
  R11W: 32,
  "32": "R11W",
  R12W: 33,
  "33": "R12W",
  R13W: 34,
  "34": "R13W",
  R14W: 35,
  "35": "R14W",
  R15W: 36,
  "36": "R15W",
  EAX: 37,
  "37": "EAX",
  ECX: 38,
  "38": "ECX",
  EDX: 39,
  "39": "EDX",
  EBX: 40,
  "40": "EBX",
  ESP: 41,
  "41": "ESP",
  EBP: 42,
  "42": "EBP",
  ESI: 43,
  "43": "ESI",
  EDI: 44,
  "44": "EDI",
  R8D: 45,
  "45": "R8D",
  R9D: 46,
  "46": "R9D",
  R10D: 47,
  "47": "R10D",
  R11D: 48,
  "48": "R11D",
  R12D: 49,
  "49": "R12D",
  R13D: 50,
  "50": "R13D",
  R14D: 51,
  "51": "R14D",
  R15D: 52,
  "52": "R15D",
  RAX: 53,
  "53": "RAX",
  RCX: 54,
  "54": "RCX",
  RDX: 55,
  "55": "RDX",
  RBX: 56,
  "56": "RBX",
  RSP: 57,
  "57": "RSP",
  RBP: 58,
  "58": "RBP",
  RSI: 59,
  "59": "RSI",
  RDI: 60,
  "60": "RDI",
  R8: 61,
  "61": "R8",
  R9: 62,
  "62": "R9",
  R10: 63,
  "63": "R10",
  R11: 64,
  "64": "R11",
  R12: 65,
  "65": "R12",
  R13: 66,
  "66": "R13",
  R14: 67,
  "67": "R14",
  R15: 68,
  "68": "R15",
  EIP: 69,
  "69": "EIP",
  RIP: 70,
  "70": "RIP",
  ES: 71,
  "71": "ES",
  CS: 72,
  "72": "CS",
  SS: 73,
  "73": "SS",
  DS: 74,
  "74": "DS",
  FS: 75,
  "75": "FS",
  GS: 76,
  "76": "GS",
  XMM0: 77,
  "77": "XMM0",
  XMM1: 78,
  "78": "XMM1",
  XMM2: 79,
  "79": "XMM2",
  XMM3: 80,
  "80": "XMM3",
  XMM4: 81,
  "81": "XMM4",
  XMM5: 82,
  "82": "XMM5",
  XMM6: 83,
  "83": "XMM6",
  XMM7: 84,
  "84": "XMM7",
  XMM8: 85,
  "85": "XMM8",
  XMM9: 86,
  "86": "XMM9",
  XMM10: 87,
  "87": "XMM10",
  XMM11: 88,
  "88": "XMM11",
  XMM12: 89,
  "89": "XMM12",
  XMM13: 90,
  "90": "XMM13",
  XMM14: 91,
  "91": "XMM14",
  XMM15: 92,
  "92": "XMM15",
  XMM16: 93,
  "93": "XMM16",
  XMM17: 94,
  "94": "XMM17",
  XMM18: 95,
  "95": "XMM18",
  XMM19: 96,
  "96": "XMM19",
  XMM20: 97,
  "97": "XMM20",
  XMM21: 98,
  "98": "XMM21",
  XMM22: 99,
  "99": "XMM22",
  XMM23: 100,
  "100": "XMM23",
  XMM24: 101,
  "101": "XMM24",
  XMM25: 102,
  "102": "XMM25",
  XMM26: 103,
  "103": "XMM26",
  XMM27: 104,
  "104": "XMM27",
  XMM28: 105,
  "105": "XMM28",
  XMM29: 106,
  "106": "XMM29",
  XMM30: 107,
  "107": "XMM30",
  XMM31: 108,
  "108": "XMM31",
  YMM0: 109,
  "109": "YMM0",
  YMM1: 110,
  "110": "YMM1",
  YMM2: 111,
  "111": "YMM2",
  YMM3: 112,
  "112": "YMM3",
  YMM4: 113,
  "113": "YMM4",
  YMM5: 114,
  "114": "YMM5",
  YMM6: 115,
  "115": "YMM6",
  YMM7: 116,
  "116": "YMM7",
  YMM8: 117,
  "117": "YMM8",
  YMM9: 118,
  "118": "YMM9",
  YMM10: 119,
  "119": "YMM10",
  YMM11: 120,
  "120": "YMM11",
  YMM12: 121,
  "121": "YMM12",
  YMM13: 122,
  "122": "YMM13",
  YMM14: 123,
  "123": "YMM14",
  YMM15: 124,
  "124": "YMM15",
  YMM16: 125,
  "125": "YMM16",
  YMM17: 126,
  "126": "YMM17",
  YMM18: 127,
  "127": "YMM18",
  YMM19: 128,
  "128": "YMM19",
  YMM20: 129,
  "129": "YMM20",
  YMM21: 130,
  "130": "YMM21",
  YMM22: 131,
  "131": "YMM22",
  YMM23: 132,
  "132": "YMM23",
  YMM24: 133,
  "133": "YMM24",
  YMM25: 134,
  "134": "YMM25",
  YMM26: 135,
  "135": "YMM26",
  YMM27: 136,
  "136": "YMM27",
  YMM28: 137,
  "137": "YMM28",
  YMM29: 138,
  "138": "YMM29",
  YMM30: 139,
  "139": "YMM30",
  YMM31: 140,
  "140": "YMM31",
  ZMM0: 141,
  "141": "ZMM0",
  ZMM1: 142,
  "142": "ZMM1",
  ZMM2: 143,
  "143": "ZMM2",
  ZMM3: 144,
  "144": "ZMM3",
  ZMM4: 145,
  "145": "ZMM4",
  ZMM5: 146,
  "146": "ZMM5",
  ZMM6: 147,
  "147": "ZMM6",
  ZMM7: 148,
  "148": "ZMM7",
  ZMM8: 149,
  "149": "ZMM8",
  ZMM9: 150,
  "150": "ZMM9",
  ZMM10: 151,
  "151": "ZMM10",
  ZMM11: 152,
  "152": "ZMM11",
  ZMM12: 153,
  "153": "ZMM12",
  ZMM13: 154,
  "154": "ZMM13",
  ZMM14: 155,
  "155": "ZMM14",
  ZMM15: 156,
  "156": "ZMM15",
  ZMM16: 157,
  "157": "ZMM16",
  ZMM17: 158,
  "158": "ZMM17",
  ZMM18: 159,
  "159": "ZMM18",
  ZMM19: 160,
  "160": "ZMM19",
  ZMM20: 161,
  "161": "ZMM20",
  ZMM21: 162,
  "162": "ZMM21",
  ZMM22: 163,
  "163": "ZMM22",
  ZMM23: 164,
  "164": "ZMM23",
  ZMM24: 165,
  "165": "ZMM24",
  ZMM25: 166,
  "166": "ZMM25",
  ZMM26: 167,
  "167": "ZMM26",
  ZMM27: 168,
  "168": "ZMM27",
  ZMM28: 169,
  "169": "ZMM28",
  ZMM29: 170,
  "170": "ZMM29",
  ZMM30: 171,
  "171": "ZMM30",
  ZMM31: 172,
  "172": "ZMM31",
  K0: 173,
  "173": "K0",
  K1: 174,
  "174": "K1",
  K2: 175,
  "175": "K2",
  K3: 176,
  "176": "K3",
  K4: 177,
  "177": "K4",
  K5: 178,
  "178": "K5",
  K6: 179,
  "179": "K6",
  K7: 180,
  "180": "K7",
  BND0: 181,
  "181": "BND0",
  BND1: 182,
  "182": "BND1",
  BND2: 183,
  "183": "BND2",
  BND3: 184,
  "184": "BND3",
  CR0: 185,
  "185": "CR0",
  CR1: 186,
  "186": "CR1",
  CR2: 187,
  "187": "CR2",
  CR3: 188,
  "188": "CR3",
  CR4: 189,
  "189": "CR4",
  CR5: 190,
  "190": "CR5",
  CR6: 191,
  "191": "CR6",
  CR7: 192,
  "192": "CR7",
  CR8: 193,
  "193": "CR8",
  CR9: 194,
  "194": "CR9",
  CR10: 195,
  "195": "CR10",
  CR11: 196,
  "196": "CR11",
  CR12: 197,
  "197": "CR12",
  CR13: 198,
  "198": "CR13",
  CR14: 199,
  "199": "CR14",
  CR15: 200,
  "200": "CR15",
  DR0: 201,
  "201": "DR0",
  DR1: 202,
  "202": "DR1",
  DR2: 203,
  "203": "DR2",
  DR3: 204,
  "204": "DR3",
  DR4: 205,
  "205": "DR4",
  DR5: 206,
  "206": "DR5",
  DR6: 207,
  "207": "DR6",
  DR7: 208,
  "208": "DR7",
  DR8: 209,
  "209": "DR8",
  DR9: 210,
  "210": "DR9",
  DR10: 211,
  "211": "DR10",
  DR11: 212,
  "212": "DR11",
  DR12: 213,
  "213": "DR12",
  DR13: 214,
  "214": "DR13",
  DR14: 215,
  "215": "DR14",
  DR15: 216,
  "216": "DR15",
  ST0: 217,
  "217": "ST0",
  ST1: 218,
  "218": "ST1",
  ST2: 219,
  "219": "ST2",
  ST3: 220,
  "220": "ST3",
  ST4: 221,
  "221": "ST4",
  ST5: 222,
  "222": "ST5",
  ST6: 223,
  "223": "ST6",
  ST7: 224,
  "224": "ST7",
  MM0: 225,
  "225": "MM0",
  MM1: 226,
  "226": "MM1",
  MM2: 227,
  "227": "MM2",
  MM3: 228,
  "228": "MM3",
  MM4: 229,
  "229": "MM4",
  MM5: 230,
  "230": "MM5",
  MM6: 231,
  "231": "MM6",
  MM7: 232,
  "232": "MM7",
  TR0: 233,
  "233": "TR0",
  TR1: 234,
  "234": "TR1",
  TR2: 235,
  "235": "TR2",
  TR3: 236,
  "236": "TR3",
  TR4: 237,
  "237": "TR4",
  TR5: 238,
  "238": "TR5",
  TR6: 239,
  "239": "TR6",
  TR7: 240,
  "240": "TR7",
  TMM0: 241,
  "241": "TMM0",
  TMM1: 242,
  "242": "TMM1",
  TMM2: 243,
  "243": "TMM2",
  TMM3: 244,
  "244": "TMM3",
  TMM4: 245,
  "245": "TMM4",
  TMM5: 246,
  "246": "TMM5",
  TMM6: 247,
  "247": "TMM6",
  TMM7: 248,
  "248": "TMM7",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUse0: 249,
  "249": "DontUse0",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFA: 250,
  "250": "DontUseFA",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFB: 251,
  "251": "DontUseFB",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFC: 252,
  "252": "DontUseFC",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFD: 253,
  "253": "DontUseFD",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFE: 254,
  "254": "DontUseFE",
  /**
   * Don't use it!
   *
   * ***************************************************
   * DEPRECATED since 1.12.0: Not part of the public API
   */
  DontUseFF: 255,
  "255": "DontUseFF"
});
var RegisterExt = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    RegisterExtFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_registerext_free(ptr, 0);
  }
  /**
   * Gets the base register, eg. `AL`, `AX`, `EAX`, `RAX`, `MM0`, `XMM0`, `YMM0`, `ZMM0`, `ES`
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.equal(RegisterExt.base(Register.GS), Register.ES);
   * assert.equal(RegisterExt.base(Register.SIL), Register.AL);
   * assert.equal(RegisterExt.base(Register.SP), Register.AX);
   * assert.equal(RegisterExt.base(Register.R13D), Register.EAX);
   * assert.equal(RegisterExt.base(Register.RBP), Register.RAX);
   * assert.equal(RegisterExt.base(Register.MM6), Register.MM0);
   * assert.equal(RegisterExt.base(Register.XMM28), Register.XMM0);
   * assert.equal(RegisterExt.base(Register.YMM12), Register.YMM0);
   * assert.equal(RegisterExt.base(Register.ZMM31), Register.ZMM0);
   * assert.equal(RegisterExt.base(Register.K3), Register.K0);
   * assert.equal(RegisterExt.base(Register.BND1), Register.BND0);
   * assert.equal(RegisterExt.base(Register.ST7), Register.ST0);
   * assert.equal(RegisterExt.base(Register.CR8), Register.CR0);
   * assert.equal(RegisterExt.base(Register.DR6), Register.DR0);
   * assert.equal(RegisterExt.base(Register.TR3), Register.TR0);
   * assert.equal(RegisterExt.base(Register.RIP), Register.EIP);
   * ```
   * @param {Register} value
   * @returns {Register}
   */
  static base(value) {
    const ret = wasm.registerext_base(value);
    return ret;
  }
  /**
   * Gets the full register that this one is a part of, except if it's a GPR in which case the 32-bit register is returned,
   * eg. `CL`/`CH`/`CX`/`ECX`/`RCX` -> `ECX`, `XMM11`/`YMM11`/`ZMM11` -> `ZMM11`
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.equal(RegisterExt.fullRegister32(Register.GS), Register.GS);
   * assert.equal(RegisterExt.fullRegister32(Register.SIL), Register.ESI);
   * assert.equal(RegisterExt.fullRegister32(Register.SP), Register.ESP);
   * assert.equal(RegisterExt.fullRegister32(Register.R13D), Register.R13D);
   * assert.equal(RegisterExt.fullRegister32(Register.RBP), Register.EBP);
   * assert.equal(RegisterExt.fullRegister32(Register.MM6), Register.MM6);
   * assert.equal(RegisterExt.fullRegister32(Register.XMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister32(Register.YMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister32(Register.ZMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister32(Register.K3), Register.K3);
   * assert.equal(RegisterExt.fullRegister32(Register.BND1), Register.BND1);
   * assert.equal(RegisterExt.fullRegister32(Register.ST7), Register.ST7);
   * assert.equal(RegisterExt.fullRegister32(Register.CR8), Register.CR8);
   * assert.equal(RegisterExt.fullRegister32(Register.DR6), Register.DR6);
   * assert.equal(RegisterExt.fullRegister32(Register.TR3), Register.TR3);
   * assert.equal(RegisterExt.fullRegister32(Register.RIP), Register.RIP);
   * ```
   * @param {Register} value
   * @returns {Register}
   */
  static fullRegister32(value) {
    const ret = wasm.registerext_fullRegister32(value);
    return ret;
  }
  /**
   * Gets the full register that this one is a part of, eg. `CL`/`CH`/`CX`/`ECX`/`RCX` -> `RCX`, `XMM11`/`YMM11`/`ZMM11` -> `ZMM11`
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.equal(RegisterExt.fullRegister(Register.GS), Register.GS);
   * assert.equal(RegisterExt.fullRegister(Register.SIL), Register.RSI);
   * assert.equal(RegisterExt.fullRegister(Register.SP), Register.RSP);
   * assert.equal(RegisterExt.fullRegister(Register.R13D), Register.R13);
   * assert.equal(RegisterExt.fullRegister(Register.RBP), Register.RBP);
   * assert.equal(RegisterExt.fullRegister(Register.MM6), Register.MM6);
   * assert.equal(RegisterExt.fullRegister(Register.XMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister(Register.YMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister(Register.ZMM10), Register.ZMM10);
   * assert.equal(RegisterExt.fullRegister(Register.K3), Register.K3);
   * assert.equal(RegisterExt.fullRegister(Register.BND1), Register.BND1);
   * assert.equal(RegisterExt.fullRegister(Register.ST7), Register.ST7);
   * assert.equal(RegisterExt.fullRegister(Register.CR8), Register.CR8);
   * assert.equal(RegisterExt.fullRegister(Register.DR6), Register.DR6);
   * assert.equal(RegisterExt.fullRegister(Register.TR3), Register.TR3);
   * assert.equal(RegisterExt.fullRegister(Register.RIP), Register.RIP);
   * ```
   * @param {Register} value
   * @returns {Register}
   */
  static fullRegister(value) {
    const ret = wasm.registerext_fullRegister(value);
    return ret;
  }
  /**
   * Checks if it's a bound register (`BND0`-`BND3`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isBND(Register.R13D));
   * assert.ok(RegisterExt.isBND(Register.BND3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isBND(value) {
    const ret = wasm.registerext_isBND(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a control register (`CR0`-`CR15`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isCR(Register.R13D));
   * assert.ok(RegisterExt.isCR(Register.CR3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isCR(value) {
    const ret = wasm.registerext_isCR(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a debug register (`DR0`-`DR15`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isDR(Register.R13D));
   * assert.ok(RegisterExt.isDR(Register.DR3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isDR(value) {
    const ret = wasm.registerext_isDR(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 16-bit general purpose register (`AX`-`R15W`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isGPR16(Register.GS));
   * assert.ok(!RegisterExt.isGPR16(Register.CH));
   * assert.ok(RegisterExt.isGPR16(Register.DX));
   * assert.ok(!RegisterExt.isGPR16(Register.R13D));
   * assert.ok(!RegisterExt.isGPR16(Register.RSP));
   * assert.ok(!RegisterExt.isGPR16(Register.XMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isGPR16(value) {
    const ret = wasm.registerext_isGPR16(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 32-bit general purpose register (`EAX`-`R15D`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isGPR32(Register.GS));
   * assert.ok(!RegisterExt.isGPR32(Register.CH));
   * assert.ok(!RegisterExt.isGPR32(Register.DX));
   * assert.ok(RegisterExt.isGPR32(Register.R13D));
   * assert.ok(!RegisterExt.isGPR32(Register.RSP));
   * assert.ok(!RegisterExt.isGPR32(Register.XMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isGPR32(value) {
    const ret = wasm.registerext_isGPR32(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 64-bit general purpose register (`RAX`-`R15`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isGPR64(Register.GS));
   * assert.ok(!RegisterExt.isGPR64(Register.CH));
   * assert.ok(!RegisterExt.isGPR64(Register.DX));
   * assert.ok(!RegisterExt.isGPR64(Register.R13D));
   * assert.ok(RegisterExt.isGPR64(Register.RSP));
   * assert.ok(!RegisterExt.isGPR64(Register.XMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isGPR64(value) {
    const ret = wasm.registerext_isGPR64(value);
    return ret !== 0;
  }
  /**
   * Checks if it's an 8-bit general purpose register (`AL`-`R15L`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isGPR8(Register.GS));
   * assert.ok(RegisterExt.isGPR8(Register.CH));
   * assert.ok(!RegisterExt.isGPR8(Register.DX));
   * assert.ok(!RegisterExt.isGPR8(Register.R13D));
   * assert.ok(!RegisterExt.isGPR8(Register.RSP));
   * assert.ok(!RegisterExt.isGPR8(Register.XMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isGPR8(value) {
    const ret = wasm.registerext_isGPR8(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a general purpose register (`AL`-`R15L`, `AX`-`R15W`, `EAX`-`R15D`, `RAX`-`R15`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isGPR(Register.GS));
   * assert.ok(RegisterExt.isGPR(Register.CH));
   * assert.ok(RegisterExt.isGPR(Register.DX));
   * assert.ok(RegisterExt.isGPR(Register.R13D));
   * assert.ok(RegisterExt.isGPR(Register.RSP));
   * assert.ok(!RegisterExt.isGPR(Register.XMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isGPR(value) {
    const ret = wasm.registerext_isGPR(value);
    return ret !== 0;
  }
  /**
   * Checks if it's `EIP`/`RIP`
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(RegisterExt.isIP(Register.EIP));
   * assert.ok(RegisterExt.isIP(Register.RIP));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isIP(value) {
    const ret = wasm.registerext_isIP(value);
    return ret !== 0;
  }
  /**
   * Checks if it's an opmask register (`K0`-`K7`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isK(Register.R13D));
   * assert.ok(RegisterExt.isK(Register.K3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isK(value) {
    const ret = wasm.registerext_isK(value);
    return ret !== 0;
  }
  /**
   * Checks if it's an MMX register (`MM0`-`MM7`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isMM(Register.R13D));
   * assert.ok(RegisterExt.isMM(Register.MM3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isMM(value) {
    const ret = wasm.registerext_isMM(value);
    return ret !== 0;
  }
  /**
   * Checks if it's an FPU stack register (`ST0`-`ST7`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isST(Register.R13D));
   * assert.ok(RegisterExt.isST(Register.ST3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isST(value) {
    const ret = wasm.registerext_isST(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a segment register (`ES`, `CS`, `SS`, `DS`, `FS`, `GS`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(RegisterExt.isSegmentRegister(Register.GS));
   * assert.ok(!RegisterExt.isSegmentRegister(Register.RCX));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isSegmentRegister(value) {
    const ret = wasm.registerext_isSegmentRegister(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a tile register (`TMM0`-`TMM7`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isTMM(Register.R13D));
   * assert.ok(RegisterExt.isTMM(Register.TMM3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isTMM(value) {
    const ret = wasm.registerext_isTMM(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a test register (`TR0`-`TR7`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isTR(Register.R13D));
   * assert.ok(RegisterExt.isTR(Register.TR3));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isTR(value) {
    const ret = wasm.registerext_isTR(value);
    return ret !== 0;
  }
  /**
   * Checks if it's an `XMM`, `YMM` or `ZMM` register
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isVectorRegister(Register.R13D));
   * assert.ok(!RegisterExt.isVectorRegister(Register.RSP));
   * assert.ok(RegisterExt.isVectorRegister(Register.XMM0));
   * assert.ok(RegisterExt.isVectorRegister(Register.YMM0));
   * assert.ok(RegisterExt.isVectorRegister(Register.ZMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isVectorRegister(value) {
    const ret = wasm.registerext_isVectorRegister(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 128-bit vector register (`XMM0`-`XMM31`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isXMM(Register.R13D));
   * assert.ok(!RegisterExt.isXMM(Register.RSP));
   * assert.ok(RegisterExt.isXMM(Register.XMM0));
   * assert.ok(!RegisterExt.isXMM(Register.YMM0));
   * assert.ok(!RegisterExt.isXMM(Register.ZMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isXMM(value) {
    const ret = wasm.registerext_isXMM(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 256-bit vector register (`YMM0`-`YMM31`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isYMM(Register.R13D));
   * assert.ok(!RegisterExt.isYMM(Register.RSP));
   * assert.ok(!RegisterExt.isYMM(Register.XMM0));
   * assert.ok(RegisterExt.isYMM(Register.YMM0));
   * assert.ok(!RegisterExt.isYMM(Register.ZMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isYMM(value) {
    const ret = wasm.registerext_isYMM(value);
    return ret !== 0;
  }
  /**
   * Checks if it's a 512-bit vector register (`ZMM0`-`ZMM31`)
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.ok(!RegisterExt.isZMM(Register.R13D));
   * assert.ok(!RegisterExt.isZMM(Register.RSP));
   * assert.ok(!RegisterExt.isZMM(Register.XMM0));
   * assert.ok(!RegisterExt.isZMM(Register.YMM0));
   * assert.ok(RegisterExt.isZMM(Register.ZMM0));
   * ```
   * @param {Register} value
   * @returns {boolean}
   */
  static isZMM(value) {
    const ret = wasm.registerext_isZMM(value);
    return ret !== 0;
  }
  /**
   * The register number (index) relative to [`RegisterExt.base()`], eg. 0-15, or 0-31, or if 8-bit GPR, 0-19
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   * [`RegisterExt.base()`]: #method.base
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.equal(RegisterExt.number(Register.GS), 5);
   * assert.equal(RegisterExt.number(Register.SIL), 10);
   * assert.equal(RegisterExt.number(Register.SP), 4);
   * assert.equal(RegisterExt.number(Register.R13D), 13);
   * assert.equal(RegisterExt.number(Register.RBP), 5);
   * assert.equal(RegisterExt.number(Register.MM6), 6);
   * assert.equal(RegisterExt.number(Register.XMM28), 28);
   * assert.equal(RegisterExt.number(Register.YMM12), 12);
   * assert.equal(RegisterExt.number(Register.ZMM31), 31);
   * assert.equal(RegisterExt.number(Register.K3), 3);
   * assert.equal(RegisterExt.number(Register.BND1), 1);
   * assert.equal(RegisterExt.number(Register.ST7), 7);
   * assert.equal(RegisterExt.number(Register.CR8), 8);
   * assert.equal(RegisterExt.number(Register.DR6), 6);
   * assert.equal(RegisterExt.number(Register.TR3), 3);
   * assert.equal(RegisterExt.number(Register.RIP), 1);
   * ```
   * @param {Register} value
   * @returns {number}
   */
  static number(value) {
    const ret = wasm.registerext_number(value);
    return ret >>> 0;
  }
  /**
   * Gets the size of the register in bytes
   *
   * # Arguments
   *
   * - `value`: A [`Register`] enum value
   *
   * [`Register`]: enum.Register.html
   *
   * # Examples
   *
   * ```js
   * const assert = require("assert").strict;
   * const { Register, RegisterExt } = require("iced-x86");
   *
   * assert.equal(RegisterExt.size(Register.GS), 2);
   * assert.equal(RegisterExt.size(Register.SIL), 1);
   * assert.equal(RegisterExt.size(Register.SP), 2);
   * assert.equal(RegisterExt.size(Register.R13D), 4);
   * assert.equal(RegisterExt.size(Register.RBP), 8);
   * assert.equal(RegisterExt.size(Register.MM6), 8);
   * assert.equal(RegisterExt.size(Register.XMM10), 16);
   * assert.equal(RegisterExt.size(Register.YMM10), 32);
   * assert.equal(RegisterExt.size(Register.ZMM10), 64);
   * assert.equal(RegisterExt.size(Register.K3), 8);
   * assert.equal(RegisterExt.size(Register.BND1), 16);
   * assert.equal(RegisterExt.size(Register.ST7), 10);
   * assert.equal(RegisterExt.size(Register.CR8), 8);
   * assert.equal(RegisterExt.size(Register.DR6), 8);
   * assert.equal(RegisterExt.size(Register.TR3), 4);
   * assert.equal(RegisterExt.size(Register.RIP), 8);
   * ```
   * @param {Register} value
   * @returns {number}
   */
  static size(value) {
    const ret = wasm.registerext_size(value);
    return ret >>> 0;
  }
};
if (Symbol.dispose) RegisterExt.prototype[Symbol.dispose] = RegisterExt.prototype.free;
var UsedMemory = class _UsedMemory {
  static __wrap(ptr) {
    const obj = Object.create(_UsedMemory.prototype);
    obj.__wbg_ptr = ptr;
    UsedMemoryFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    UsedMemoryFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_usedmemory_free(ptr, 0);
  }
  /**
   * Memory access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get access() {
    const ret = wasm.usedmemory_access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Base register (a [`Register`] enum value) or [`Register.None`] if none
   *
   * [`Register`]: struct.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @returns {Register}
   */
  get base() {
    const ret = wasm.usedmemory_base(this.__wbg_ptr);
    return ret;
  }
  /**
   * Displacement
   * @returns {bigint}
   */
  get displacement() {
    const ret = wasm.usedmemory_displacement(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
  /**
   * Index register (a [`Register`] enum value) or [`Register.None`] if none
   *
   * [`Register`]: struct.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @returns {Register}
   */
  get index() {
    const ret = wasm.usedmemory_index(this.__wbg_ptr);
    return ret;
  }
  /**
   * Size of location (a [`MemorySize`] enum value)
   *
   * [`MemorySize`]: enum.MemorySize.html
   * @returns {MemorySize}
   */
  get memorySize() {
    const ret = wasm.usedmemory_memorySize(this.__wbg_ptr);
    return ret;
  }
  /**
   * Index scale (1, 2, 4 or 8)
   * @returns {number}
   */
  get scale() {
    const ret = wasm.usedmemory_scale(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Effective segment register (a [`Register`] enum value) or [`Register.None`] if the segment register is ignored
   *
   * [`Register`]: struct.Register.html
   * [`Register.None`]: enum.Register.html#variant.None
   * @returns {Register}
   */
  get segment() {
    const ret = wasm.usedmemory_segment(this.__wbg_ptr);
    return ret;
  }
};
if (Symbol.dispose) UsedMemory.prototype[Symbol.dispose] = UsedMemory.prototype.free;
var UsedRegister = class _UsedRegister {
  static __wrap(ptr) {
    const obj = Object.create(_UsedRegister.prototype);
    obj.__wbg_ptr = ptr;
    UsedRegisterFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    UsedRegisterFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_usedregister_free(ptr, 0);
  }
  /**
   * Gets the register access (an [`OpAccess`] enum value)
   *
   * [`OpAccess`]: enum.OpAccess.html
   * @returns {OpAccess}
   */
  get access() {
    const ret = wasm.usedregister_access(this.__wbg_ptr);
    return ret;
  }
  /**
   * Gets the register (a [`Register`] enum value)
   *
   * [`Register`]: struct.Register.html
   * @returns {Register}
   */
  get register() {
    const ret = wasm.usedregister_register(this.__wbg_ptr);
    return ret;
  }
};
if (Symbol.dispose) UsedRegister.prototype[Symbol.dispose] = UsedRegister.prototype.free;
function __wbg_get_imports() {
  const import0 = {
    __proto__: null,
    __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
      throw new Error(getStringFromWasm0(arg0, arg1));
    },
    __wbg_instruction_new: function(arg0) {
      const ret = Instruction.__wrap(arg0);
      return ret;
    },
    __wbg_new_37eb45aaf5eeb820: function() {
      const ret = new Array();
      return ret;
    },
    __wbg_new_787b9fb330d55d78: function(arg0, arg1) {
      const ret = new Error(getStringFromWasm0(arg0, arg1));
      return ret;
    },
    __wbg_push_c9f4893fc209f768: function(arg0, arg1) {
      const ret = arg0.push(arg1);
      return ret;
    },
    __wbg_usedmemory_new: function(arg0) {
      const ret = UsedMemory.__wrap(arg0);
      return ret;
    },
    __wbg_usedregister_new: function(arg0) {
      const ret = UsedRegister.__wrap(arg0);
      return ret;
    },
    __wbindgen_init_externref_table: function() {
      const table = wasm.__wbindgen_externrefs;
      table.set(0, void 0);
      table.set(1024, void 0);
      table.set(1025, null);
      table.set(1026, true);
      table.set(1027, false);
    }
  };
  return {
    __proto__: null,
    "./iced_x86_bg.js": import0
  };
}
var BlockEncoderFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_blockencoder_free(ptr, 1));
var CodeExtFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_codeext_free(ptr, 1));
var ConstantOffsetsFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_constantoffsets_free(ptr, 1));
var DecoderFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_decoder_free(ptr, 1));
var EncoderFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_encoder_free(ptr, 1));
var FastFormatterFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_fastformatter_free(ptr, 1));
var FormatterFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_formatter_free(ptr, 1));
var InstructionFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_instruction_free(ptr, 1));
var InstructionInfoFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_instructioninfo_free(ptr, 1));
var InstructionInfoFactoryFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_instructioninfofactory_free(ptr, 1));
var MemoryOperandFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_memoryoperand_free(ptr, 1));
var MemorySizeExtFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_memorysizeext_free(ptr, 1));
var OpCodeInfoFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_opcodeinfo_free(ptr, 1));
var RegisterExtFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_registerext_free(ptr, 1));
var UsedMemoryFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_usedmemory_free(ptr, 1));
var UsedRegisterFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_usedregister_free(ptr, 1));
function _assertClass(instance, klass) {
  if (!(instance instanceof klass)) {
    throw new Error(`expected instance of ${klass.name}`);
  }
}
function getArrayI32FromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return getInt32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}
function getArrayU8FromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}
var cachedBigUint64ArrayMemory0 = null;
function getBigUint64ArrayMemory0() {
  if (cachedBigUint64ArrayMemory0 === null || cachedBigUint64ArrayMemory0.byteLength === 0) {
    cachedBigUint64ArrayMemory0 = new BigUint64Array(wasm.memory.buffer);
  }
  return cachedBigUint64ArrayMemory0;
}
var cachedInt32ArrayMemory0 = null;
function getInt32ArrayMemory0() {
  if (cachedInt32ArrayMemory0 === null || cachedInt32ArrayMemory0.byteLength === 0) {
    cachedInt32ArrayMemory0 = new Int32Array(wasm.memory.buffer);
  }
  return cachedInt32ArrayMemory0;
}
function getStringFromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}
var cachedUint16ArrayMemory0 = null;
function getUint16ArrayMemory0() {
  if (cachedUint16ArrayMemory0 === null || cachedUint16ArrayMemory0.byteLength === 0) {
    cachedUint16ArrayMemory0 = new Uint16Array(wasm.memory.buffer);
  }
  return cachedUint16ArrayMemory0;
}
var cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
  if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
    cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
  }
  return cachedUint32ArrayMemory0;
}
var cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
  if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
    cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
  }
  return cachedUint8ArrayMemory0;
}
function passArray16ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 2, 2) >>> 0;
  getUint16ArrayMemory0().set(arg, ptr / 2);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passArray32ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 4, 4) >>> 0;
  getUint32ArrayMemory0().set(arg, ptr / 4);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passArray64ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 8, 8) >>> 0;
  getBigUint64ArrayMemory0().set(arg, ptr / 8);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passArray8ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 1, 1) >>> 0;
  getUint8ArrayMemory0().set(arg, ptr / 1);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passStringToWasm0(arg, malloc, realloc) {
  if (realloc === void 0) {
    const buf = cachedTextEncoder.encode(arg);
    const ptr2 = malloc(buf.length, 1) >>> 0;
    getUint8ArrayMemory0().subarray(ptr2, ptr2 + buf.length).set(buf);
    WASM_VECTOR_LEN = buf.length;
    return ptr2;
  }
  let len = arg.length;
  let ptr = malloc(len, 1) >>> 0;
  const mem = getUint8ArrayMemory0();
  let offset = 0;
  for (; offset < len; offset++) {
    const code = arg.charCodeAt(offset);
    if (code > 127) break;
    mem[ptr + offset] = code;
  }
  if (offset !== len) {
    if (offset !== 0) {
      arg = arg.slice(offset);
    }
    ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
    const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
    const ret = cachedTextEncoder.encodeInto(arg, view);
    offset += ret.written;
    ptr = realloc(ptr, len, offset, 1) >>> 0;
  }
  WASM_VECTOR_LEN = offset;
  return ptr;
}
function takeFromExternrefTable0(idx) {
  const value = wasm.__wbindgen_externrefs.get(idx);
  wasm.__externref_table_dealloc(idx);
  return value;
}
var cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true });
cachedTextDecoder.decode();
function decodeText(bytes) {
  return cachedTextDecoder.decode(bytes);
}
var cachedTextEncoder = new TextEncoder();
if (!("encodeInto" in cachedTextEncoder)) {
  cachedTextEncoder.encodeInto = function(arg, view) {
    const buf = cachedTextEncoder.encode(arg);
    view.set(buf);
    return {
      read: arg.length,
      written: buf.length
    };
  };
}
var WASM_VECTOR_LEN = 0;
var wasm;
var __icedReady = false;
async function initIced(bytes) {
  if (__icedReady) return;
  const { instance } = await WebAssembly.instantiate(bytes, __wbg_get_imports());
  wasm = instance.exports;
  wasm.__wbindgen_start();
  __icedReady = true;
}

// ../engine/src/x86.js
var initX86 = (wasmBytes) => initIced(wasmBytes);
var fmt = null;
function formatter() {
  if (fmt) return fmt;
  fmt = new Formatter(FormatterSyntax.Intel);
  fmt.hexPrefix = "0x";
  fmt.hexSuffix = "";
  fmt.uppercaseHex = false;
  fmt.leadingZeros = false;
  fmt.branchLeadingZeros = false;
  fmt.spaceAfterOperandSeparator = true;
  fmt.ripRelativeAddresses = false;
  return fmt;
}
var BRANCH = /* @__PURE__ */ new Set([FlowControl.Call, FlowControl.UnconditionalBranch, FlowControl.ConditionalBranch]);
var hex = (n) => "0x" + n.toString(16);
function disasm(bytes, addr, { resolve = () => null, fnStart = addr, fnEnd = addr + bytes.length, max = 2e5 } = {}) {
  const dec = new Decoder(64, bytes, DecoderOptions.None);
  dec.ip = BigInt(addr);
  const f = formatter();
  const out = [];
  while (dec.canDecode && out.length < max) {
    const ins = dec.decode();
    const ip = Number(ins.ip), len = ins.length, off = ip - addr;
    let text = f.format(ins);
    let norm = text;
    let ref = null;
    const fc = ins.flowControl;
    if (BRANCH.has(fc) && ins.op0Kind !== OpKind.Register && ins.op0Kind !== OpKind.Memory) {
      const t = Number(ins.nearBranchTarget);
      const sub = (str, x) => str.includes(hex(t)) ? str.replace(hex(t), x) : str.replace(new RegExp("(^|[ ,])" + t + "$"), (m, p) => p + x);
      const rr = resolve({ kind: "branch", target: t, off, len, insn: ins, relocOnly: true });
      if (rr) {
        ref = rr;
        text = sub(text, rr.text);
        norm = sub(norm, rr.norm);
      } else if (t >= fnStart && t < fnEnd) {
        const lbl = "L+" + hex(t - fnStart);
        text = sub(text, lbl);
        norm = sub(norm, "\0" + (t - addr) + "\0");
      } else {
        const r = resolve({ kind: "branch", target: t, off, len, insn: ins });
        ref = r;
        text = sub(text, r ? r.text : hex(t));
        norm = sub(norm, r ? r.norm : "?");
      }
    } else if (ins.memoryBase === Register.RIP) {
      const t = Number(ins.ipRelMemoryAddress);
      const memSize = MemorySizeExt.size(ins.memorySize);
      const r = resolve({ kind: "mem", target: t, off, len, insn: ins, memSize });
      ref = r;
      const m = /\[(0x[0-9a-f]+|\d+)\]/.exec(text);
      if (m) {
        text = text.replace(m[0], "[rip+" + (r ? r.text : m[1]) + "]");
        norm = norm.replace(m[0], "[rip+" + (r ? r.norm : "?") + "]");
      }
      if (r && r.rewrite) {
        norm = r.rewrite(norm, ins);
        text = r.rewrite(text, ins);
      }
    }
    out.push({ addr: ip, off, len, text, norm, ref, mnemonic: text.split(" ")[0], raw: bytes.subarray(off, off + len) });
    ins.free();
  }
  const idx = new Map(out.map((x, i) => [x.off, i]));
  for (const x of out) if (x.norm.includes("\0")) x.norm = x.norm.replace(/\u0000(\d+)\u0000/, (_, o) => idx.has(+o) ? "#" + idx.get(+o) : "L+" + hex(+o));
  return out;
}
function trimPadding(insns) {
  let n = insns.length;
  while (n > 0) {
    const t = insns[n - 1].text;
    if (/^(nop|int3|ud2)\b/.test(t) && !(n > 1 && /^call\b/.test(insns[n - 2].text) && /^ud2/.test(t))) n--;
    else if (t === "add [rax], al") n--;
    else break;
  }
  return insns.slice(0, n);
}

// ../engine/src/objc.js
var td = new TextDecoder();
var quote = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + "\u2026" : s);
var stripClassSym = (n) => n.replace(/^_OBJC_(?:METACLASS|CLASS)_\$_/, "");
function reader(m, { relocs = null } = {}) {
  const binds = relocs ? /* @__PURE__ */ new Map() : parseBinds(m);
  const symAt = /* @__PURE__ */ new Map();
  for (const s of m.symbols) if (s.name && (s.type & 14) === 14 && !(s.type & 224)) {
    if (!symAt.has(s.value)) symAt.set(s.value, s.name);
  }
  const off = (addr) => {
    const s = sectionAt(m, addr);
    return s && s.offset ? s.offset + (addr - s.addr) : -1;
  };
  const relocAt = (addr) => {
    if (!relocs) return null;
    const s = sectionAt(m, addr);
    if (!s) return null;
    const list = relocs.get(s.index);
    if (!list) return null;
    const o = addr - s.addr;
    for (const r of list) if (r.address === o) return r;
    return null;
  };
  const u64 = (addr) => {
    const o = off(addr);
    return o < 0 || o + 8 > m.u8.length ? 0 : Number(m.dv.getBigUint64(o, true));
  };
  const u32 = (addr) => {
    const o = off(addr);
    return o < 0 ? 0 : m.dv.getUint32(o, true);
  };
  const cstr2 = (addr) => {
    const s = sectionAt(m, addr);
    if (!s || !s.offset) return null;
    const start = s.offset + (addr - s.addr), end = s.offset + s.size;
    let e = start;
    while (e < end && m.u8[e]) e++;
    return td.decode(m.u8.subarray(start, e));
  };
  const field = (addr) => {
    const b = binds.get(addr);
    if (b) return { sym: b };
    const r = relocAt(addr);
    if (r && r.extern) {
      const s = m.symbols[r.symbolnum];
      return { sym: s?.name || "?", add: u64(addr) };
    }
    const v = u64(addr);
    return { addr: v, sym: symAt.get(v) || null };
  };
  const ptrStr = (addr) => {
    const f = field(addr);
    if (f.addr) return cstr2(f.addr);
    if (f.sym) {
      const s = m.symbols.find((x) => x.name === f.sym && (x.type & 14) === 14);
      return s ? cstr2(s.value + (f.add || 0)) : null;
    }
    return null;
  };
  return { m, binds, symAt, u64, u32, cstr: cstr2, field, ptrStr, relocAt };
}
function objcRef(R, addr) {
  const s = sectionAt(R.m, addr);
  if (!s) return null;
  const n = s.sectname;
  if (n === "__objc_selrefs") {
    const name = R.ptrStr(addr);
    return name == null ? null : { text: `@selector(${name})`, norm: "sel:" + name, sel: name };
  }
  if (n === "__objc_classrefs" || n === "__objc_superrefs") {
    const f = R.field(addr);
    const cls = f.sym ? stripClassSym(f.sym) : null;
    if (!cls) return null;
    const sup = n === "__objc_superrefs";
    return { text: sup ? `super(${cls})` : `[${cls} class]`, norm: (sup ? "super:" : "cls:") + cls, cls };
  }
  if (n === "__cfstring") {
    const str = R.ptrStr(addr - (addr - s.addr) % 32 + 16);
    return str == null ? null : { text: "@" + quote(str), norm: "cfstr:" + str };
  }
  if (n === "__objc_protorefs") {
    const f = R.field(addr);
    const p = f.sym ? f.sym.replace(/^(?:l_)?_?OBJC_PROTOCOL_\$_/, "") : null;
    return p ? { text: `@protocol(${p})`, norm: "proto:" + p } : null;
  }
  return null;
}
function annotateSends(insns) {
  const reg = /* @__PURE__ */ new Map();
  const sends = [];
  const base = (r) => ({ eax: "rax", ebx: "rbx", ecx: "rcx", edx: "rdx", esi: "rsi", edi: "rdi" })[r] || r.replace(/d$/, "");
  reg.set("rdi", { self: true });
  for (const i of insns) {
    const t = i.text;
    if (/^L|:$/.test(t)) {
      reg.clear();
      continue;
    }
    let m = /^(?:mov|lea) (\w+), (?:qword ptr )?\[rip\+.*\]$/.exec(t);
    if (m && i.ref) {
      const d = base(m[1]), n = i.ref.norm || "";
      if (n.startsWith("sel:")) reg.set(d, { sel: n.slice(4) });
      else if (n.startsWith("cls:")) reg.set(d, { cls: n.slice(4) });
      else if (n.startsWith("super:")) reg.set(d, { sup: n.slice(6) });
      else if (n.startsWith("cfstr:")) reg.set(d, { str: n.slice(6) });
      else if (/^GOT\(_objc_msgSend/.test(n)) reg.set(d, { send: n.slice(4, -1) });
      else if (n.startsWith("_OBJC_IVAR_$_")) reg.set(d, { ivar: n.slice(n.indexOf(".") + 1) });
      else reg.delete(d);
      continue;
    }
    m = /^mov (\w+), (?:qword ptr )?\[(\w+)\+(\w+)\]$/.exec(t);
    if (m) {
      const iv = reg.get(base(m[3]))?.ivar || reg.get(base(m[2]))?.ivar;
      if (iv) {
        reg.set(base(m[1]), { expr: iv });
        continue;
      }
    }
    m = /^mov (?:qword ptr )?(\[rbp[-+]0x[0-9a-f]+\]), (\w+)$/.exec(t);
    if (m) {
      const v = reg.get(base(m[2]));
      if (v) reg.set(m[1], v);
      else reg.delete(m[1]);
      continue;
    }
    m = /^mov (\w+), (?:qword ptr )?(\[rbp[-+]0x[0-9a-f]+\])$/.exec(t);
    if (m) {
      const v = reg.get(m[2]);
      if (v) reg.set(base(m[1]), v);
      else reg.delete(base(m[1]));
      continue;
    }
    m = /^mov (\w+), (\w+)$/.exec(t);
    if (m) {
      const v = reg.get(base(m[2]));
      if (v) reg.set(base(m[1]), v);
      else reg.delete(base(m[1]));
      continue;
    }
    m = /^(call|jmp) (.*)$/.exec(t);
    if (m) {
      const op = m[2];
      let fn = null;
      if (/_objc_msgSend/.test(op)) fn = (/(_objc_msgSend\w*)/.exec(op) || [])[1];
      else if (reg.get(base(op))?.send) fn = reg.get(base(op)).send;
      if (fn) {
        const sel = reg.get("rsi")?.sel || reg.get("rdx")?.sel;
        const rcv = reg.get("rdi");
        const who = rcv?.cls ? rcv.cls : rcv?.self ? "self" : rcv?.str != null ? "@" + quote(rcv.str, 20) : rcv?.expr ? rcv.expr : /Super/.test(fn) ? "super" : "?";
        for (const r of ["rax", "rcx", "rdx", "rsi", "rdi", "r8", "r9", "r10", "r11"]) reg.delete(r);
        if (sel) {
          const e = `[${who} ${sel}]`;
          i.comment = e;
          i.text += `   ; ${e}`;
          sends.push(sel);
          if (e.length < 90) reg.set("rax", { expr: e });
        }
        if (m[1] === "jmp") {
          const keep = [...reg].filter(([k]) => k.startsWith("["));
          reg.clear();
          for (const [k, v] of keep) reg.set(k, v);
        }
        continue;
      }
      for (const r of ["rax", "rcx", "rdx", "rsi", "rdi", "r8", "r9", "r10", "r11"]) reg.delete(r);
      if (m[1] === "jmp") reg.clear();
      continue;
    }
    m = /^\w+ (\w+),/.exec(t);
    if (m) reg.delete(base(m[1]));
  }
  return sends;
}
function parseObjC(m) {
  const R = reader(m);
  const sect = (n) => m.sections.find((s) => s.sectname === n);
  const list = (s) => {
    const out = [];
    if (!s) return out;
    for (let a = s.addr; a < s.addr + s.size; a += 8) out.push(a);
    return out;
  };
  const methods = (p, isMeta) => {
    if (!p) return [];
    const entsize = R.u32(p) & 65532, count2 = R.u32(p + 4), out = [];
    for (let i = 0; i < count2 && i < 5e3; i++) {
      const e = p + 8 + i * entsize;
      const imp = R.field(e + 16);
      out.push({ sel: R.ptrStr(e), types: R.ptrStr(e + 8), imp: imp.sym || null, impAddr: imp.addr || 0, cls: isMeta });
    }
    return out;
  };
  const ivars = (p) => {
    if (!p) return [];
    const entsize = R.u32(p), count2 = R.u32(p + 4), out = [];
    for (let i = 0; i < count2 && i < 5e3; i++) {
      const e = p + 8 + i * entsize;
      const offPtr = R.field(e).addr;
      out.push({ name: R.ptrStr(e + 8), type: R.ptrStr(e + 16), offset: offPtr ? R.u32(offPtr) : null, align: 1 << R.u32(e + 24), size: R.u32(e + 28) });
    }
    return out;
  };
  const props = (p) => {
    if (!p) return [];
    const entsize = R.u32(p), count2 = R.u32(p + 4), out = [];
    for (let i = 0; i < count2 && i < 5e3; i++) {
      const e = p + 8 + i * entsize;
      out.push({ name: R.ptrStr(e), attrs: R.ptrStr(e + 8) });
    }
    return out;
  };
  const protoNames = (p) => {
    if (!p) return [];
    const n = R.u64(p), out = [];
    for (let i = 0; i < n && i < 500; i++) {
      const f = R.field(p + 8 + i * 8);
      out.push(f.addr ? R.ptrStr(f.addr + 8) : (f.sym || "?").replace(/^.*\$_/, ""));
    }
    return out;
  };
  const ro = (cls) => {
    const raw = R.u64(cls + 32), data = raw - raw % 8;
    if (!data) return null;
    return {
      flags: R.u32(data),
      instanceStart: R.u32(data + 4),
      instanceSize: R.u32(data + 8),
      name: R.ptrStr(data + 24),
      methods: R.field(data + 32).addr,
      protocols: R.field(data + 40).addr,
      ivars: R.field(data + 48).addr,
      props: R.field(data + 64).addr
    };
  };
  const classes = [];
  for (const a of list(sect("__objc_classlist"))) {
    const cls = R.field(a).addr;
    if (!cls) continue;
    const r = ro(cls);
    if (!r) continue;
    const sup = R.field(cls + 8);
    const meta = R.field(cls).addr;
    const mr = meta ? ro(meta) : null;
    classes.push({
      name: r.name,
      super: sup.sym ? stripClassSym(sup.sym) : null,
      root: !sup.sym && !sup.addr,
      instanceStart: r.instanceStart,
      instanceSize: r.instanceSize,
      cxxStructors: !!(r.flags & 4),
      arc: !!(r.flags & 128),
      ivars: ivars(r.ivars),
      properties: props(r.props),
      protocols: protoNames(r.protocols),
      methods: [...methods(r.methods, false), ...mr ? methods(mr.methods, true) : []]
    });
  }
  const categories = [];
  for (const a of list(sect("__objc_catlist"))) {
    const c = R.field(a).addr;
    if (!c) continue;
    const target = R.field(c + 8);
    categories.push({
      name: R.ptrStr(c),
      class: target.sym ? stripClassSym(target.sym) : target.addr ? R.symAt.get(target.addr) : "?",
      methods: [...methods(R.field(c + 16).addr, false), ...methods(R.field(c + 24).addr, true)],
      protocols: protoNames(R.field(c + 32).addr),
      properties: props(R.field(c + 40).addr)
    });
  }
  const protocols = [];
  for (const a of list(sect("__objc_protolist"))) {
    const p = R.field(a).addr;
    if (!p) continue;
    protocols.push({
      name: R.ptrStr(p + 8),
      protocols: protoNames(R.field(p + 16).addr),
      required: methods(R.field(p + 24).addr, false),
      requiredClass: methods(R.field(p + 32).addr, true),
      optional: methods(R.field(p + 40).addr, false),
      optionalClass: methods(R.field(p + 48).addr, true),
      properties: props(R.field(p + 56).addr)
    });
  }
  const info = sect("__objc_imageinfo");
  const flags = info ? R.u32(info.addr + 4) : 0;
  return { classes, categories, protocols, gc: !!(flags & 2), swift: flags >> 8 & 255 };
}

// ../engine/src/target.js
var quote2 = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + "\u2026" : s);
var Target = class {
  constructor(u8) {
    this.m = parseMachO(u8);
    const m = this.m;
    this.text = sectionByName(m, "__TEXT", "__text");
    if (!this.text) throw new Error("No __TEXT,__text section.");
    this.cstring = sectionByName(m, "__TEXT", "__cstring");
    this.slots = importSlots(m);
    this._localSlotsPending = true;
    const defined = [];
    for (const s of m.symbols) {
      if (s.type & N_STAB) continue;
      if ((s.type & N_TYPE) !== N_SECT || !s.name) continue;
      defined.push({ name: s.name, addr: s.value, sect: s.sect, ext: !!(s.type & N_EXT), weak: !!(s.desc & 128) });
    }
    defined.sort((a, b) => a.addr - b.addr || b.ext - a.ext);
    this.defined = defined;
    this.weakNames = new Set(defined.filter((d) => d.weak).map((d) => d.name));
    this.byName = /* @__PURE__ */ new Map();
    for (const d of defined) if (!this.byName.has(d.name)) this.byName.set(d.name, d);
    const tIdx = this.text.index, tEnd = this.text.addr + this.text.size;
    const fns = [];
    for (const d of defined) {
      if (d.sect !== tIdx) continue;
      const last = fns[fns.length - 1];
      if (last && last.addr === d.addr) {
        (last.aliases ||= []).push(d.name);
        continue;
      }
      fns.push({ name: d.name, addr: d.addr, size: 0, ext: d.ext });
    }
    for (let i = 0; i < fns.length; i++) fns[i].size = (i + 1 < fns.length ? fns[i + 1].addr : tEnd) - fns[i].addr;
    this.functions = fns;
    this.fnByName = /* @__PURE__ */ new Map();
    fns.forEach((f, i) => {
      f.index = i;
      this.fnByName.set(f.name, f);
      for (const a of f.aliases || []) this.fnByName.set(a, f);
    });
    this.importNames = new Set([...this.slots.values()].map((s) => s.name));
    this.demangled = null;
  }
  info() {
    const m = this.m;
    return {
      kind: m.filetype === 6 ? "dylib" : m.filetype === 2 ? "executable" : "Mach-O " + m.filetype,
      id: m.id,
      minos: m.minos,
      sdk: m.sdk,
      dylibs: m.dylibs,
      textSize: this.text.size,
      functions: this.functions.length,
      imports: this.importNames.size
    };
  }
  setDemangled(list) {
    this.demangled = list;
    this.functions.forEach((f, i) => {
      f.pretty = list[i] || f.name;
    });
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
      const mid = lo + hi >> 1;
      if (a[mid].addr <= addr) lo = mid + 1;
      else hi = mid - 1;
    }
    const f = a[hi];
    return f && addr < f.addr + f.size ? f : null;
  }
  /** Closest defined symbol at or before addr within its section. */
  symbolAt(addr) {
    const a = this.defined;
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = lo + hi >> 1;
      if (a[mid].addr <= addr) lo = mid + 1;
      else hi = mid - 1;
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
    this.gotNames = /* @__PURE__ */ new Set();
    for (const [a, sl] of this.slots) {
      if (sl.local === void 0) {
        if (sl.kind === "got") this.gotNames.add(sl.name);
        continue;
      }
      const sym = this.symbolAt(sl.local);
      if (sym && !sym.off) {
        sl.name = sym.name;
        this.gotNames.add(sym.name);
      } else this.slots.delete(a);
    }
  }
  /** Name an address for display ({text}) and for comparison ({norm}). */
  resolveAddr(t, memSize = 0) {
    const textSeg = this.m.segments.find((g) => g.name === "__TEXT");
    if (textSeg && t === textSeg.vmaddr && this.m.filetype === 6) return { text: "___dso_handle", norm: "___dso_handle" };
    if (this._localSlotsPending) this._resolveLocalSlots();
    const slot = this.slots.get(t);
    if (slot) return slot.kind === "stub" ? { text: slot.name, norm: slot.name, import: true } : { text: `GOT(${slot.name})`, norm: `GOT(${slot.name})`, import: true };
    const s = this.cstringAt(t);
    if (s != null) return { text: quote2(s), norm: "str:" + s };
    const oc = objcRef(this.objcReader || (this.objcReader = reader(this.m)), t);
    if (oc) return oc;
    const lit = literalName(sectionAt(this.m, t), this.m.u8, t, memSize);
    if (lit) return lit;
    const sect = sectionAt(this.m, t);
    const sym = this.symbolAt(t);
    if (sect && sect.segname === "__TEXT" && sect.sectname === "__const" && (!sym || sym.off)) {
      return { text: sym ? `${sym.name}+0x${sym.off.toString(16)}` : `__const+0x${(t - sect.addr).toString(16)}`, norm: "constpool" };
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
  objc() {
    return this._objcMeta || (this._objcMeta = parseObjC(this.m));
  }
  /** Functions that send a selector (from the cross-reference index). */
  senders(sel) {
    return (this.xrefs?.callers?.["sel:" + sel] || []).map((k) => this.functions[k]);
  }
  bytesOf(fn) {
    const off = this.text.offset + (fn.addr - this.text.addr);
    return this.m.u8.subarray(off, off + fn.size);
  }
  disasm(fn) {
    const c = this._dcache ||= /* @__PURE__ */ new Map();
    const hit = c.get(fn);
    if (hit) {
      c.delete(fn);
      c.set(fn, hit);
      return hit;
    }
    const out = this._disasm(fn);
    c.set(fn, out);
    if (c.size > 256) c.delete(c.keys().next().value);
    return out;
  }
  _disasm(fn) {
    const ins = disasm(this.bytesOf(fn), fn.addr, {
      fnStart: fn.addr,
      fnEnd: fn.addr + fn.size,
      resolve: ({ target, relocOnly, memSize }) => relocOnly ? null : this.resolveAddr(target, memSize)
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
    if (this.fnByName.has("_" + q)) return [this.fnByName.get("_" + q)];
    if (!this.prettyMap) {
      this.prettyMap = /* @__PURE__ */ new Map();
      for (const f of this.functions) if (f.pretty && !this.prettyMap.has(f.pretty)) this.prettyMap.set(f.pretty, f);
    }
    if (this.prettyMap.has(q)) return [this.prettyMap.get(q)];
    if (!this.shortMap) {
      this.shortMap = /* @__PURE__ */ new Map();
      const add2 = (k, f) => {
        let a = this.shortMap.get(k);
        if (!a) this.shortMap.set(k, a = []);
        if (a[a.length - 1] !== f) a.push(f);
      };
      for (const f of this.functions) {
        if (!f.pretty) continue;
        const s = f.pretty.replace(/\(.*$/, "");
        add2(s, f);
        const n = s.replace(/^turbulenz::boundless::/, "");
        if (n !== s) add2(n, f);
        const parts = n.split("::");
        if (parts.length > 2) add2(parts.slice(-2).join("::"), f);
      }
    }
    if (!/[*?[\]()|^$\\]/.test(q) && this.shortMap.has(q)) return this.shortMap.get(q).slice(0, limit);
    const literal = /[()]|::|[<>]/.test(q);
    let re;
    try {
      re = literal ? null : new RegExp(q, "i");
    } catch {
      re = null;
    }
    if (!re) re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const out = [];
    for (const f of this.functions) {
      if (re.test(f.pretty || f.name) || re.test(f.name)) {
        out.push(f);
        if (out.length >= limit) break;
      }
    }
    return out;
  }
  /** Resolve one function from a user/model reference; throws a helpful error otherwise. */
  resolveFunction(ref) {
    const hits = this.find(ref, 40);
    if (hits.length === 1) return hits[0];
    const exact = hits.find((f) => f.pretty === ref || f.name === ref || f.pretty?.startsWith(ref + "("));
    if (exact) return exact;
    const tail = hits.filter((f) => f.pretty && (f.pretty.includes("::" + ref + "(") || f.pretty.replace(/\(.*$/, "").endsWith("::" + ref)) && !/^std::/.test(f.pretty));
    if (tail.length === 1) return tail[0];
    if (!hits.length) throw new Error(`No function matches "${ref}".`);
    throw new Error(`"${ref}" matches several functions; use the mangled name or address:
` + hits.slice(0, 6).map((f) => `  ${f.name}  0x${f.addr.toString(16)}  ${f.pretty || ""}`).join("\n") + (hits.length > 6 ? `
  \u2026 ${hits.length - 6} more` : ""));
  }
  /** Callers (from a full scan, built lazily) and callees of a function. */
  callees(fn) {
    const out = /* @__PURE__ */ new Map();
    for (const i of this.disasm(fn)) {
      if (/^(call|jmp)\b/.test(i.text) && i.ref) out.set(i.ref.norm, (out.get(i.ref.norm) || 0) + 1);
    }
    return [...out.entries()].map(([name, n]) => ({ name, n }));
  }
  /** Scan every function once and index call sites and string references (slow: run once, then cache). */
  buildXrefs(onProgress) {
    const callers = /* @__PURE__ */ new Map(), strings = /* @__PURE__ */ new Map();
    const fns = this.functions;
    for (let k = 0; k < fns.length; k++) {
      const fn = fns[k];
      for (const i of this.disasm(fn)) {
        if (!i.ref) continue;
        const n = i.ref.norm;
        if (n.startsWith("str:")) {
          const s = n.slice(4);
          if (!strings.has(s)) strings.set(s, []);
          strings.get(s).push(k);
        } else if (n.startsWith("sel:") || /^(call|jmp)\b/.test(i.text)) {
          if (!callers.has(n)) callers.set(n, /* @__PURE__ */ new Set());
          callers.get(n).add(k);
        }
      }
      if (onProgress && k % 2e3 === 0) onProgress(k / fns.length);
    }
    const c = {};
    for (const [n, s] of callers) c[n] = [...s];
    const st = {};
    for (const [n, s] of strings) st[n] = [...new Set(s)];
    this.xrefs = { callers: c, strings: st };
    return this.xrefs;
  }
};

// ../engine/src/object.js
var quote3 = (s, max = 60) => JSON.stringify(s.length > max ? s.slice(0, max) + "\u2026" : s);
var ObjectFile = class {
  constructor(u8) {
    this.m = parseMachO(u8);
    const m = this.m;
    this.relocs = /* @__PURE__ */ new Map();
    for (const s of m.sections) if (s.nreloc) this.relocs.set(s.index, sectionRelocs(m, s).sort((a, b) => a.address - b.address));
    const defined = [];
    for (const s of m.symbols) {
      if (s.type & N_STAB) continue;
      if ((s.type & N_TYPE) !== N_SECT || !s.name) continue;
      defined.push({ name: s.name, addr: s.value, sect: s.sect, ext: !!(s.type & N_EXT) });
    }
    defined.sort((a, b) => a.addr - b.addr);
    this.defined = defined;
    this.functions = [];
    for (const sect of m.sections) {
      if (!(sect.flags & 2147484672)) continue;
      const syms = defined.filter((d) => d.sect === sect.index && !/^(L|l)/.test(d.name));
      for (let i = 0; i < syms.length; i++) {
        const end = i + 1 < syms.length ? syms[i + 1].addr : sect.addr + sect.size;
        this.functions.push({ name: syms[i].name, addr: syms[i].addr, size: end - syms[i].addr, sect });
      }
    }
  }
  objc() {
    return this._objc || (this._objc = reader(this.m, { relocs: this.relocs }));
  }
  functionByName(name) {
    return this.functions.find((f) => f.name === name) || null;
  }
  stringAt(addr) {
    for (const s of this.m.sections) {
      if (s.sectname !== "__cstring" || addr < s.addr || addr >= s.addr + s.size) continue;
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
    let size = fn.size;
    const tf = target?.fnByName?.get(fn.name);
    if (tf && tf.size > size) {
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
    const viaTarget = (name, add2, memSize) => {
      if (!target) return null;
      const d = target.byName.get(name);
      if (!d || target.importNames.has(name)) return null;
      return target.resolveAddr(d.addr + add2, memSize);
    };
    const resolve = ({ kind, target: t, off, len, relocOnly, memSize }) => {
      const r = relocFor(off, len);
      if (relocOnly && !(r && r.extern)) return null;
      if (r && r.extern) {
        const sym2 = this.m.symbols[r.symbolnum];
        const name = sym2?.name || "?";
        if (sym2 && (sym2.type & N_TYPE) === N_SECT) {
          const str = this.stringAt(sym2.value + (r.type === RELOC.SIGNED ? this.m.dv.getInt32(sect.offset + r.address, true) + (fnOff + off + len - (r.address + 4)) : 0));
          if (str != null) return { text: quote3(str), norm: "str:" + str };
        }
        if (kind === "mem" && sym2 && (sym2.type & N_TYPE) === N_SECT) {
          const add2 = r.type === RELOC.SIGNED ? this.m.dv.getInt32(sect.offset + r.address, true) + (fnOff + off + len - (r.address + 4)) : 0;
          const oc = objcRef(this.objc(), sym2.value + add2);
          if (oc) return oc;
        }
        if (kind === "mem" && sym2 && (sym2.type & N_TYPE) === N_SECT) {
          const ps2 = this.m.sections[sym2.sect - 1];
          const lit2 = literalName(ps2, this.m.u8, sym2.value, memSize);
          if (lit2) return lit2;
          if (/^LCPI/.test(name) || /^__literal/.test(ps2?.sectname || "")) return { text: name, norm: "constpool" };
        }
        if (r.type === RELOC.GOT_LOAD || r.type === RELOC.GOT) {
          if (target && target._localSlotsPending) target._resolveLocalSlots();
          const definedInImage = target ? target.byName.has(name) && !target.importNames.has(name) && !(target.weakNames?.has(name) && target.gotNames?.has(name)) : false;
          if (r.type === RELOC.GOT_LOAD && definedInImage) {
            const v = viaTarget(name, 0, 0);
            const cn = v?.norm || name;
            return { text: v?.text || name, norm: cn, got: name, rewrite: (norm) => norm.replace(/^mov (\w+), (?:qword ptr )?\[rip\+/, "lea $1, [rip+") };
          }
          return { text: `GOT(${name})`, norm: `GOT(${name})` };
        }
        if (r.type === RELOC.TLV && target && target.byName.has(name) && !target.importNames.has(name)) {
          const v = viaTarget(name, 0, 0);
          return { text: v?.text || name, norm: v?.norm || name, rewrite: (norm) => norm.replace(/^mov (\w+), (?:qword ptr )?\[rip\+/, "lea $1, [rip+") };
        }
        if (kind !== "branch" && /^(l_|L_|___unnamed_|l\.)/.test(name)) return { text: name, norm: "{anon}" };
        if (kind === "branch" && r.type === RELOC.BRANCH) {
          const add2 = this.m.dv.getInt32(sect.offset + r.address, true) + (fnOff + off + len - (r.address + 4));
          if (add2 > 0) {
            const v = viaTarget(name, add2, 0);
            if (v) return v;
            const n = `${name}+0x${add2.toString(16)}`;
            return { text: n, norm: n };
          }
        }
        if (kind === "mem" && (r.type === RELOC.SIGNED || r.type === RELOC.SIGNED_1 || r.type === RELOC.SIGNED_2 || r.type === RELOC.SIGNED_4)) {
          const add2 = this.m.dv.getInt32(sect.offset + r.address, true) + (r.type === RELOC.SIGNED_1 ? 1 : r.type === RELOC.SIGNED_2 ? 2 : r.type === RELOC.SIGNED_4 ? 4 : fnOff + off + len - (r.address + 4));
          if (add2 > 0) {
            const v = viaTarget(name, add2, memSize);
            if (v) return v;
            const n = `${name}+0x${add2.toString(16)}`;
            return { text: n, norm: n };
          }
        }
        {
          const v = viaTarget(name, 0, kind === "mem" ? memSize : 0);
          if (v) return v;
        }
        return { text: name, norm: name };
      }
      const s = this.stringAt(t);
      if (s != null) return { text: quote3(s), norm: "str:" + s };
      if (kind === "mem") {
        const oc = objcRef(this.objc(), t);
        if (oc) return oc;
      }
      const ps = sectionAt(this.m, t);
      const lit = literalName(ps, this.m.u8, t, memSize);
      if (lit) return lit;
      const sym = this.localSymbolAt(t);
      if (sym && !/^(l_|L_|LCPI|___unnamed_|l\.|L)/.test(sym.name)) {
        const v = viaTarget(sym.name, sym.off, kind === "mem" ? memSize : 0);
        if (v) return v;
      }
      if (ps && ps.segname === "__TEXT" && /^(__literal(4|8|16)|__const)$/.test(ps.sectname) && (!sym || sym.off || /^LCPI/.test(sym.name))) {
        return { text: sym ? sym.name + (sym.off ? "+0x" + sym.off.toString(16) : "") : ps.sectname, norm: "constpool" };
      }
      if (sym) {
        const n = sym.off ? `${sym.name}+0x${sym.off.toString(16)}` : sym.name;
        if (kind !== "branch" && /^(l_|L_|___unnamed_|l\.)/.test(sym.name) && ps && ps.sectname !== "__text") return { text: n, norm: "{anon}" };
        return { text: n, norm: n };
      }
      return kind === "branch" ? { text: "?", norm: "?" } : null;
    };
    const out = trimPadding(disasm(bytes, fn.addr, { fnStart: fn.addr, fnEnd: fn.addr + size, resolve }));
    out.sends = annotateSends(out);
    return out;
  }
};

// ../engine/node_modules/@bjorn3/browser_wasi_shim/dist/wasi_defs.js
var CLOCKID_REALTIME = 0;
var CLOCKID_MONOTONIC = 1;
var ERRNO_SUCCESS = 0;
var ERRNO_BADF = 8;
var ERRNO_EXIST = 20;
var ERRNO_INVAL = 28;
var ERRNO_ISDIR = 31;
var ERRNO_NAMETOOLONG = 37;
var ERRNO_NOENT = 44;
var ERRNO_NOSYS = 52;
var ERRNO_NOTDIR = 54;
var ERRNO_NOTEMPTY = 55;
var ERRNO_NOTSUP = 58;
var ERRNO_PERM = 63;
var ERRNO_NOTCAPABLE = 76;
var RIGHTS_FD_DATASYNC = 1 << 0;
var RIGHTS_FD_READ = 1 << 1;
var RIGHTS_FD_SEEK = 1 << 2;
var RIGHTS_FD_FDSTAT_SET_FLAGS = 1 << 3;
var RIGHTS_FD_SYNC = 1 << 4;
var RIGHTS_FD_TELL = 1 << 5;
var RIGHTS_FD_WRITE = 1 << 6;
var RIGHTS_FD_ADVISE = 1 << 7;
var RIGHTS_FD_ALLOCATE = 1 << 8;
var RIGHTS_PATH_CREATE_DIRECTORY = 1 << 9;
var RIGHTS_PATH_CREATE_FILE = 1 << 10;
var RIGHTS_PATH_LINK_SOURCE = 1 << 11;
var RIGHTS_PATH_LINK_TARGET = 1 << 12;
var RIGHTS_PATH_OPEN = 1 << 13;
var RIGHTS_FD_READDIR = 1 << 14;
var RIGHTS_PATH_READLINK = 1 << 15;
var RIGHTS_PATH_RENAME_SOURCE = 1 << 16;
var RIGHTS_PATH_RENAME_TARGET = 1 << 17;
var RIGHTS_PATH_FILESTAT_GET = 1 << 18;
var RIGHTS_PATH_FILESTAT_SET_SIZE = 1 << 19;
var RIGHTS_PATH_FILESTAT_SET_TIMES = 1 << 20;
var RIGHTS_FD_FILESTAT_GET = 1 << 21;
var RIGHTS_FD_FILESTAT_SET_SIZE = 1 << 22;
var RIGHTS_FD_FILESTAT_SET_TIMES = 1 << 23;
var RIGHTS_PATH_SYMLINK = 1 << 24;
var RIGHTS_PATH_REMOVE_DIRECTORY = 1 << 25;
var RIGHTS_PATH_UNLINK_FILE = 1 << 26;
var RIGHTS_POLL_FD_READWRITE = 1 << 27;
var RIGHTS_SOCK_SHUTDOWN = 1 << 28;
var Iovec = class _Iovec {
  static read_bytes(view, ptr) {
    const iovec = new _Iovec();
    iovec.buf = view.getUint32(ptr, true);
    iovec.buf_len = view.getUint32(ptr + 4, true);
    return iovec;
  }
  static read_bytes_array(view, ptr, len) {
    const iovecs = [];
    for (let i = 0; i < len; i++) {
      iovecs.push(_Iovec.read_bytes(view, ptr + 8 * i));
    }
    return iovecs;
  }
};
var Ciovec = class _Ciovec {
  static read_bytes(view, ptr) {
    const iovec = new _Ciovec();
    iovec.buf = view.getUint32(ptr, true);
    iovec.buf_len = view.getUint32(ptr + 4, true);
    return iovec;
  }
  static read_bytes_array(view, ptr, len) {
    const iovecs = [];
    for (let i = 0; i < len; i++) {
      iovecs.push(_Ciovec.read_bytes(view, ptr + 8 * i));
    }
    return iovecs;
  }
};
var WHENCE_SET = 0;
var WHENCE_CUR = 1;
var WHENCE_END = 2;
var FILETYPE_CHARACTER_DEVICE = 2;
var FILETYPE_DIRECTORY = 3;
var FILETYPE_REGULAR_FILE = 4;
var Dirent = class {
  head_length() {
    return 24;
  }
  name_length() {
    return this.dir_name.byteLength;
  }
  write_head_bytes(view, ptr) {
    view.setBigUint64(ptr, this.d_next, true);
    view.setBigUint64(ptr + 8, this.d_ino, true);
    view.setUint32(ptr + 16, this.dir_name.length, true);
    view.setUint8(ptr + 20, this.d_type);
  }
  write_name_bytes(view8, ptr, buf_len) {
    view8.set(this.dir_name.slice(0, Math.min(this.dir_name.byteLength, buf_len)), ptr);
  }
  constructor(next_cookie, d_ino, name, type) {
    const encoded_name = new TextEncoder().encode(name);
    this.d_next = next_cookie;
    this.d_ino = d_ino;
    this.d_namlen = encoded_name.byteLength;
    this.d_type = type;
    this.dir_name = encoded_name;
  }
};
var FDFLAGS_APPEND = 1 << 0;
var FDFLAGS_DSYNC = 1 << 1;
var FDFLAGS_NONBLOCK = 1 << 2;
var FDFLAGS_RSYNC = 1 << 3;
var FDFLAGS_SYNC = 1 << 4;
var Fdstat = class {
  write_bytes(view, ptr) {
    view.setUint8(ptr, this.fs_filetype);
    view.setUint16(ptr + 2, this.fs_flags, true);
    view.setBigUint64(ptr + 8, this.fs_rights_base, true);
    view.setBigUint64(ptr + 16, this.fs_rights_inherited, true);
  }
  constructor(filetype, flags) {
    this.fs_rights_base = 0n;
    this.fs_rights_inherited = 0n;
    this.fs_filetype = filetype;
    this.fs_flags = flags;
  }
};
var FSTFLAGS_ATIM = 1 << 0;
var FSTFLAGS_ATIM_NOW = 1 << 1;
var FSTFLAGS_MTIM = 1 << 2;
var FSTFLAGS_MTIM_NOW = 1 << 3;
var OFLAGS_CREAT = 1 << 0;
var OFLAGS_DIRECTORY = 1 << 1;
var OFLAGS_EXCL = 1 << 2;
var OFLAGS_TRUNC = 1 << 3;
var Filestat = class {
  write_bytes(view, ptr) {
    view.setBigUint64(ptr, this.dev, true);
    view.setBigUint64(ptr + 8, this.ino, true);
    view.setUint8(ptr + 16, this.filetype);
    view.setBigUint64(ptr + 24, this.nlink, true);
    view.setBigUint64(ptr + 32, this.size, true);
    view.setBigUint64(ptr + 38, this.atim, true);
    view.setBigUint64(ptr + 46, this.mtim, true);
    view.setBigUint64(ptr + 52, this.ctim, true);
  }
  constructor(ino, filetype, size) {
    this.dev = 0n;
    this.nlink = 0n;
    this.atim = 0n;
    this.mtim = 0n;
    this.ctim = 0n;
    this.ino = ino;
    this.filetype = filetype;
    this.size = size;
  }
};
var EVENTTYPE_CLOCK = 0;
var EVENTRWFLAGS_FD_READWRITE_HANGUP = 1 << 0;
var SUBCLOCKFLAGS_SUBSCRIPTION_CLOCK_ABSTIME = 1 << 0;
var Subscription = class _Subscription {
  static read_bytes(view, ptr) {
    return new _Subscription(view.getBigUint64(ptr, true), view.getUint8(ptr + 8), view.getUint32(ptr + 16, true), view.getBigUint64(ptr + 24, true), view.getUint16(ptr + 36, true));
  }
  constructor(userdata, eventtype, clockid, timeout, flags) {
    this.userdata = userdata;
    this.eventtype = eventtype;
    this.clockid = clockid;
    this.timeout = timeout;
    this.flags = flags;
  }
};
var Event = class {
  write_bytes(view, ptr) {
    view.setBigUint64(ptr, this.userdata, true);
    view.setUint16(ptr + 8, this.error, true);
    view.setUint8(ptr + 10, this.eventtype);
  }
  constructor(userdata, error, eventtype) {
    this.userdata = userdata;
    this.error = error;
    this.eventtype = eventtype;
  }
};
var RIFLAGS_RECV_PEEK = 1 << 0;
var RIFLAGS_RECV_WAITALL = 1 << 1;
var ROFLAGS_RECV_DATA_TRUNCATED = 1 << 0;
var SDFLAGS_RD = 1 << 0;
var SDFLAGS_WR = 1 << 1;
var PREOPENTYPE_DIR = 0;
var PrestatDir = class {
  write_bytes(view, ptr) {
    view.setUint32(ptr, this.pr_name.byteLength, true);
  }
  constructor(name) {
    this.pr_name = new TextEncoder().encode(name);
  }
};
var Prestat = class _Prestat {
  static dir(name) {
    const prestat = new _Prestat();
    prestat.tag = PREOPENTYPE_DIR;
    prestat.inner = new PrestatDir(name);
    return prestat;
  }
  write_bytes(view, ptr) {
    view.setUint32(ptr, this.tag, true);
    this.inner.write_bytes(view, ptr + 4);
  }
};

// ../engine/node_modules/@bjorn3/browser_wasi_shim/dist/debug.js
var Debug = class Debug2 {
  enable(enabled) {
    this.log = createLogger(enabled === void 0 ? true : enabled, this.prefix);
  }
  get enabled() {
    return this.isEnabled;
  }
  constructor(isEnabled) {
    this.isEnabled = isEnabled;
    this.prefix = "wasi:";
    this.enable(isEnabled);
  }
};
function createLogger(enabled, prefix) {
  if (enabled) {
    const a = console.log.bind(console, "%c%s", "color: #265BA0", prefix);
    return a;
  } else {
    return () => {
    };
  }
}
var debug = new Debug(false);

// ../engine/node_modules/@bjorn3/browser_wasi_shim/dist/wasi.js
var WASIProcExit = class extends Error {
  constructor(code) {
    super("exit with exit code " + code);
    this.code = code;
  }
};
var WASI = class WASI2 {
  start(instance) {
    this.inst = instance;
    try {
      instance.exports._start();
      return 0;
    } catch (e) {
      if (e instanceof WASIProcExit) {
        return e.code;
      } else {
        throw e;
      }
    }
  }
  initialize(instance) {
    this.inst = instance;
    if (instance.exports._initialize) {
      instance.exports._initialize();
    }
  }
  constructor(args, env, fds, options = {}) {
    this.args = [];
    this.env = [];
    this.fds = [];
    debug.enable(options.debug);
    this.args = args;
    this.env = env;
    this.fds = fds;
    const self = this;
    this.wasiImport = { args_sizes_get(argc, argv_buf_size) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      buffer.setUint32(argc, self.args.length, true);
      let buf_size = 0;
      for (const arg of self.args) {
        buf_size += arg.length + 1;
      }
      buffer.setUint32(argv_buf_size, buf_size, true);
      debug.log(buffer.getUint32(argc, true), buffer.getUint32(argv_buf_size, true));
      return 0;
    }, args_get(argv, argv_buf) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      const orig_argv_buf = argv_buf;
      for (let i = 0; i < self.args.length; i++) {
        buffer.setUint32(argv, argv_buf, true);
        argv += 4;
        const arg = new TextEncoder().encode(self.args[i]);
        buffer8.set(arg, argv_buf);
        buffer.setUint8(argv_buf + arg.length, 0);
        argv_buf += arg.length + 1;
      }
      if (debug.enabled) {
        debug.log(new TextDecoder("utf-8").decode(buffer8.slice(orig_argv_buf, argv_buf)));
      }
      return 0;
    }, environ_sizes_get(environ_count, environ_size) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      buffer.setUint32(environ_count, self.env.length, true);
      let buf_size = 0;
      for (const environ of self.env) {
        buf_size += new TextEncoder().encode(environ).length + 1;
      }
      buffer.setUint32(environ_size, buf_size, true);
      debug.log(buffer.getUint32(environ_count, true), buffer.getUint32(environ_size, true));
      return 0;
    }, environ_get(environ, environ_buf) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      const orig_environ_buf = environ_buf;
      for (let i = 0; i < self.env.length; i++) {
        buffer.setUint32(environ, environ_buf, true);
        environ += 4;
        const e = new TextEncoder().encode(self.env[i]);
        buffer8.set(e, environ_buf);
        buffer.setUint8(environ_buf + e.length, 0);
        environ_buf += e.length + 1;
      }
      if (debug.enabled) {
        debug.log(new TextDecoder("utf-8").decode(buffer8.slice(orig_environ_buf, environ_buf)));
      }
      return 0;
    }, clock_res_get(id, res_ptr) {
      let resolutionValue;
      switch (id) {
        case CLOCKID_MONOTONIC: {
          resolutionValue = 5000n;
          break;
        }
        case CLOCKID_REALTIME: {
          resolutionValue = 1000000n;
          break;
        }
        default:
          return ERRNO_NOSYS;
      }
      const view = new DataView(self.inst.exports.memory.buffer);
      view.setBigUint64(res_ptr, resolutionValue, true);
      return ERRNO_SUCCESS;
    }, clock_time_get(id, precision, time) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      if (id === CLOCKID_REALTIME) {
        buffer.setBigUint64(time, BigInt((/* @__PURE__ */ new Date()).getTime()) * 1000000n, true);
      } else if (id == CLOCKID_MONOTONIC) {
        let monotonic_time;
        try {
          monotonic_time = BigInt(Math.round(performance.now() * 1e6));
        } catch (e) {
          monotonic_time = 0n;
        }
        buffer.setBigUint64(time, monotonic_time, true);
      } else {
        buffer.setBigUint64(time, 0n, true);
      }
      return 0;
    }, fd_advise(fd, offset, len, advice) {
      if (self.fds[fd] != void 0) {
        return ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, fd_allocate(fd, offset, len) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_allocate(offset, len);
      } else {
        return ERRNO_BADF;
      }
    }, fd_close(fd) {
      if (self.fds[fd] != void 0) {
        const ret = self.fds[fd].fd_close();
        self.fds[fd] = void 0;
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_datasync(fd) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_sync();
      } else {
        return ERRNO_BADF;
      }
    }, fd_fdstat_get(fd, fdstat_ptr) {
      if (self.fds[fd] != void 0) {
        const { ret, fdstat } = self.fds[fd].fd_fdstat_get();
        if (fdstat != null) {
          fdstat.write_bytes(new DataView(self.inst.exports.memory.buffer), fdstat_ptr);
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_fdstat_set_flags(fd, flags) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_fdstat_set_flags(flags);
      } else {
        return ERRNO_BADF;
      }
    }, fd_fdstat_set_rights(fd, fs_rights_base, fs_rights_inheriting) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_fdstat_set_rights(fs_rights_base, fs_rights_inheriting);
      } else {
        return ERRNO_BADF;
      }
    }, fd_filestat_get(fd, filestat_ptr) {
      if (self.fds[fd] != void 0) {
        const { ret, filestat } = self.fds[fd].fd_filestat_get();
        if (filestat != null) {
          filestat.write_bytes(new DataView(self.inst.exports.memory.buffer), filestat_ptr);
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_filestat_set_size(fd, size) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_filestat_set_size(size);
      } else {
        return ERRNO_BADF;
      }
    }, fd_filestat_set_times(fd, atim, mtim, fst_flags) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_filestat_set_times(atim, mtim, fst_flags);
      } else {
        return ERRNO_BADF;
      }
    }, fd_pread(fd, iovs_ptr, iovs_len, offset, nread_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const iovecs = Iovec.read_bytes_array(buffer, iovs_ptr, iovs_len);
        let nread = 0;
        for (const iovec of iovecs) {
          const { ret, data } = self.fds[fd].fd_pread(iovec.buf_len, offset);
          if (ret != ERRNO_SUCCESS) {
            buffer.setUint32(nread_ptr, nread, true);
            return ret;
          }
          buffer8.set(data, iovec.buf);
          nread += data.length;
          offset += BigInt(data.length);
          if (data.length != iovec.buf_len) {
            break;
          }
        }
        buffer.setUint32(nread_ptr, nread, true);
        return ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, fd_prestat_get(fd, buf_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const { ret, prestat } = self.fds[fd].fd_prestat_get();
        if (prestat != null) {
          prestat.write_bytes(buffer, buf_ptr);
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_prestat_dir_name(fd, path_ptr, path_len) {
      if (self.fds[fd] != void 0) {
        const { ret, prestat } = self.fds[fd].fd_prestat_get();
        if (prestat == null) {
          return ret;
        }
        const prestat_dir_name = prestat.inner.pr_name;
        const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
        buffer8.set(prestat_dir_name.slice(0, path_len), path_ptr);
        return prestat_dir_name.byteLength > path_len ? ERRNO_NAMETOOLONG : ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, fd_pwrite(fd, iovs_ptr, iovs_len, offset, nwritten_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const iovecs = Ciovec.read_bytes_array(buffer, iovs_ptr, iovs_len);
        let nwritten = 0;
        for (const iovec of iovecs) {
          const data = buffer8.slice(iovec.buf, iovec.buf + iovec.buf_len);
          const { ret, nwritten: nwritten_part } = self.fds[fd].fd_pwrite(data, offset);
          if (ret != ERRNO_SUCCESS) {
            buffer.setUint32(nwritten_ptr, nwritten, true);
            return ret;
          }
          nwritten += nwritten_part;
          offset += BigInt(nwritten_part);
          if (nwritten_part != data.byteLength) {
            break;
          }
        }
        buffer.setUint32(nwritten_ptr, nwritten, true);
        return ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, fd_read(fd, iovs_ptr, iovs_len, nread_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const iovecs = Iovec.read_bytes_array(buffer, iovs_ptr, iovs_len);
        let nread = 0;
        for (const iovec of iovecs) {
          const { ret, data } = self.fds[fd].fd_read(iovec.buf_len);
          if (ret != ERRNO_SUCCESS) {
            buffer.setUint32(nread_ptr, nread, true);
            return ret;
          }
          buffer8.set(data, iovec.buf);
          nread += data.length;
          if (data.length != iovec.buf_len) {
            break;
          }
        }
        buffer.setUint32(nread_ptr, nread, true);
        return ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, fd_readdir(fd, buf, buf_len, cookie, bufused_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        let bufused = 0;
        while (true) {
          const { ret, dirent } = self.fds[fd].fd_readdir_single(cookie);
          if (ret != 0) {
            buffer.setUint32(bufused_ptr, bufused, true);
            return ret;
          }
          if (dirent == null) {
            break;
          }
          if (buf_len - bufused < dirent.head_length()) {
            bufused = buf_len;
            break;
          }
          const head_bytes = new ArrayBuffer(dirent.head_length());
          dirent.write_head_bytes(new DataView(head_bytes), 0);
          buffer8.set(new Uint8Array(head_bytes).slice(0, Math.min(head_bytes.byteLength, buf_len - bufused)), buf);
          buf += dirent.head_length();
          bufused += dirent.head_length();
          if (buf_len - bufused < dirent.name_length()) {
            bufused = buf_len;
            break;
          }
          dirent.write_name_bytes(buffer8, buf, buf_len - bufused);
          buf += dirent.name_length();
          bufused += dirent.name_length();
          cookie = dirent.d_next;
        }
        buffer.setUint32(bufused_ptr, bufused, true);
        return 0;
      } else {
        return ERRNO_BADF;
      }
    }, fd_renumber(fd, to) {
      if (self.fds[fd] != void 0 && self.fds[to] != void 0) {
        const ret = self.fds[to].fd_close();
        if (ret != 0) {
          return ret;
        }
        self.fds[to] = self.fds[fd];
        self.fds[fd] = void 0;
        return 0;
      } else {
        return ERRNO_BADF;
      }
    }, fd_seek(fd, offset, whence, offset_out_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const { ret, offset: offset_out } = self.fds[fd].fd_seek(offset, whence);
        buffer.setBigInt64(offset_out_ptr, offset_out, true);
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_sync(fd) {
      if (self.fds[fd] != void 0) {
        return self.fds[fd].fd_sync();
      } else {
        return ERRNO_BADF;
      }
    }, fd_tell(fd, offset_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const { ret, offset } = self.fds[fd].fd_tell();
        buffer.setBigUint64(offset_ptr, offset, true);
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, fd_write(fd, iovs_ptr, iovs_len, nwritten_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const iovecs = Ciovec.read_bytes_array(buffer, iovs_ptr, iovs_len);
        let nwritten = 0;
        for (const iovec of iovecs) {
          const data = buffer8.slice(iovec.buf, iovec.buf + iovec.buf_len);
          const { ret, nwritten: nwritten_part } = self.fds[fd].fd_write(data);
          if (ret != ERRNO_SUCCESS) {
            buffer.setUint32(nwritten_ptr, nwritten, true);
            return ret;
          }
          nwritten += nwritten_part;
          if (nwritten_part != data.byteLength) {
            break;
          }
        }
        buffer.setUint32(nwritten_ptr, nwritten, true);
        return ERRNO_SUCCESS;
      } else {
        return ERRNO_BADF;
      }
    }, path_create_directory(fd, path_ptr, path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        return self.fds[fd].path_create_directory(path2);
      } else {
        return ERRNO_BADF;
      }
    }, path_filestat_get(fd, flags, path_ptr, path_len, filestat_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        const { ret, filestat } = self.fds[fd].path_filestat_get(flags, path2);
        if (filestat != null) {
          filestat.write_bytes(buffer, filestat_ptr);
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, path_filestat_set_times(fd, flags, path_ptr, path_len, atim, mtim, fst_flags) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        return self.fds[fd].path_filestat_set_times(flags, path2, atim, mtim, fst_flags);
      } else {
        return ERRNO_BADF;
      }
    }, path_link(old_fd, old_flags, old_path_ptr, old_path_len, new_fd, new_path_ptr, new_path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[old_fd] != void 0 && self.fds[new_fd] != void 0) {
        const old_path = new TextDecoder("utf-8").decode(buffer8.slice(old_path_ptr, old_path_ptr + old_path_len));
        const new_path = new TextDecoder("utf-8").decode(buffer8.slice(new_path_ptr, new_path_ptr + new_path_len));
        const { ret, inode_obj } = self.fds[old_fd].path_lookup(old_path, old_flags);
        if (inode_obj == null) {
          return ret;
        }
        return self.fds[new_fd].path_link(new_path, inode_obj, false);
      } else {
        return ERRNO_BADF;
      }
    }, path_open(fd, dirflags, path_ptr, path_len, oflags, fs_rights_base, fs_rights_inheriting, fd_flags, opened_fd_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        debug.log(path2);
        const { ret, fd_obj } = self.fds[fd].path_open(dirflags, path2, oflags, fs_rights_base, fs_rights_inheriting, fd_flags);
        if (ret != 0) {
          return ret;
        }
        self.fds.push(fd_obj);
        const opened_fd = self.fds.length - 1;
        buffer.setUint32(opened_fd_ptr, opened_fd, true);
        return 0;
      } else {
        return ERRNO_BADF;
      }
    }, path_readlink(fd, path_ptr, path_len, buf_ptr, buf_len, nread_ptr) {
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        debug.log(path2);
        const { ret, data } = self.fds[fd].path_readlink(path2);
        if (data != null) {
          const data_buf = new TextEncoder().encode(data);
          if (data_buf.length > buf_len) {
            buffer.setUint32(nread_ptr, 0, true);
            return ERRNO_BADF;
          }
          buffer8.set(data_buf, buf_ptr);
          buffer.setUint32(nread_ptr, data_buf.length, true);
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, path_remove_directory(fd, path_ptr, path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        return self.fds[fd].path_remove_directory(path2);
      } else {
        return ERRNO_BADF;
      }
    }, path_rename(fd, old_path_ptr, old_path_len, new_fd, new_path_ptr, new_path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0 && self.fds[new_fd] != void 0) {
        const old_path = new TextDecoder("utf-8").decode(buffer8.slice(old_path_ptr, old_path_ptr + old_path_len));
        const new_path = new TextDecoder("utf-8").decode(buffer8.slice(new_path_ptr, new_path_ptr + new_path_len));
        let { ret, inode_obj } = self.fds[fd].path_unlink(old_path);
        if (inode_obj == null) {
          return ret;
        }
        ret = self.fds[new_fd].path_link(new_path, inode_obj, true);
        if (ret != ERRNO_SUCCESS) {
          if (self.fds[fd].path_link(old_path, inode_obj, true) != ERRNO_SUCCESS) {
            throw "path_link should always return success when relinking an inode back to the original place";
          }
        }
        return ret;
      } else {
        return ERRNO_BADF;
      }
    }, path_symlink(old_path_ptr, old_path_len, fd, new_path_ptr, new_path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const old_path = new TextDecoder("utf-8").decode(buffer8.slice(old_path_ptr, old_path_ptr + old_path_len));
        const new_path = new TextDecoder("utf-8").decode(buffer8.slice(new_path_ptr, new_path_ptr + new_path_len));
        return ERRNO_NOTSUP;
      } else {
        return ERRNO_BADF;
      }
    }, path_unlink_file(fd, path_ptr, path_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer);
      if (self.fds[fd] != void 0) {
        const path2 = new TextDecoder("utf-8").decode(buffer8.slice(path_ptr, path_ptr + path_len));
        return self.fds[fd].path_unlink_file(path2);
      } else {
        return ERRNO_BADF;
      }
    }, poll_oneoff(in_ptr, out_ptr, nsubscriptions) {
      if (nsubscriptions === 0) {
        return ERRNO_INVAL;
      }
      if (nsubscriptions > 1) {
        debug.log("poll_oneoff: only a single subscription is supported");
        return ERRNO_NOTSUP;
      }
      const buffer = new DataView(self.inst.exports.memory.buffer);
      const s = Subscription.read_bytes(buffer, in_ptr);
      const eventtype = s.eventtype;
      const clockid = s.clockid;
      const timeout = s.timeout;
      if (eventtype !== EVENTTYPE_CLOCK) {
        debug.log("poll_oneoff: only clock subscriptions are supported");
        return ERRNO_NOTSUP;
      }
      let getNow = void 0;
      if (clockid === CLOCKID_MONOTONIC) {
        getNow = () => BigInt(Math.round(performance.now() * 1e6));
      } else if (clockid === CLOCKID_REALTIME) {
        getNow = () => BigInt((/* @__PURE__ */ new Date()).getTime()) * 1000000n;
      } else {
        return ERRNO_INVAL;
      }
      const endTime = (s.flags & SUBCLOCKFLAGS_SUBSCRIPTION_CLOCK_ABSTIME) !== 0 ? timeout : getNow() + timeout;
      while (endTime > getNow()) {
      }
      const event = new Event(s.userdata, ERRNO_SUCCESS, eventtype);
      event.write_bytes(buffer, out_ptr);
      return ERRNO_SUCCESS;
    }, proc_exit(exit_code) {
      throw new WASIProcExit(exit_code);
    }, proc_raise(sig) {
      throw "raised signal " + sig;
    }, sched_yield() {
    }, random_get(buf, buf_len) {
      const buffer8 = new Uint8Array(self.inst.exports.memory.buffer).subarray(buf, buf + buf_len);
      if ("crypto" in globalThis && (typeof SharedArrayBuffer === "undefined" || !(self.inst.exports.memory.buffer instanceof SharedArrayBuffer))) {
        for (let i = 0; i < buf_len; i += 65536) {
          crypto.getRandomValues(buffer8.subarray(i, i + 65536));
        }
      } else {
        for (let i = 0; i < buf_len; i++) {
          buffer8[i] = Math.random() * 256 | 0;
        }
      }
    }, sock_recv(fd, ri_data, ri_flags) {
      throw "sockets not supported";
    }, sock_send(fd, si_data, si_flags) {
      throw "sockets not supported";
    }, sock_shutdown(fd, how) {
      throw "sockets not supported";
    }, sock_accept(fd, flags) {
      throw "sockets not supported";
    } };
  }
};

// ../engine/node_modules/@bjorn3/browser_wasi_shim/dist/fd.js
var Fd = class {
  fd_allocate(offset, len) {
    return ERRNO_NOTSUP;
  }
  fd_close() {
    return 0;
  }
  fd_fdstat_get() {
    return { ret: ERRNO_NOTSUP, fdstat: null };
  }
  fd_fdstat_set_flags(flags) {
    return ERRNO_NOTSUP;
  }
  fd_fdstat_set_rights(fs_rights_base, fs_rights_inheriting) {
    return ERRNO_NOTSUP;
  }
  fd_filestat_get() {
    return { ret: ERRNO_NOTSUP, filestat: null };
  }
  fd_filestat_set_size(size) {
    return ERRNO_NOTSUP;
  }
  fd_filestat_set_times(atim, mtim, fst_flags) {
    return ERRNO_NOTSUP;
  }
  fd_pread(size, offset) {
    return { ret: ERRNO_NOTSUP, data: new Uint8Array() };
  }
  fd_prestat_get() {
    return { ret: ERRNO_NOTSUP, prestat: null };
  }
  fd_pwrite(data, offset) {
    return { ret: ERRNO_NOTSUP, nwritten: 0 };
  }
  fd_read(size) {
    return { ret: ERRNO_NOTSUP, data: new Uint8Array() };
  }
  fd_readdir_single(cookie) {
    return { ret: ERRNO_NOTSUP, dirent: null };
  }
  fd_seek(offset, whence) {
    return { ret: ERRNO_NOTSUP, offset: 0n };
  }
  fd_sync() {
    return 0;
  }
  fd_tell() {
    return { ret: ERRNO_NOTSUP, offset: 0n };
  }
  fd_write(data) {
    return { ret: ERRNO_NOTSUP, nwritten: 0 };
  }
  path_create_directory(path2) {
    return ERRNO_NOTSUP;
  }
  path_filestat_get(flags, path2) {
    return { ret: ERRNO_NOTSUP, filestat: null };
  }
  path_filestat_set_times(flags, path2, atim, mtim, fst_flags) {
    return ERRNO_NOTSUP;
  }
  path_link(path2, inode, allow_dir) {
    return ERRNO_NOTSUP;
  }
  path_unlink(path2) {
    return { ret: ERRNO_NOTSUP, inode_obj: null };
  }
  path_lookup(path2, dirflags) {
    return { ret: ERRNO_NOTSUP, inode_obj: null };
  }
  path_open(dirflags, path2, oflags, fs_rights_base, fs_rights_inheriting, fd_flags) {
    return { ret: ERRNO_NOTDIR, fd_obj: null };
  }
  path_readlink(path2) {
    return { ret: ERRNO_NOTSUP, data: null };
  }
  path_remove_directory(path2) {
    return ERRNO_NOTSUP;
  }
  path_rename(old_path, new_fd, new_path) {
    return ERRNO_NOTSUP;
  }
  path_unlink_file(path2) {
    return ERRNO_NOTSUP;
  }
};
var Inode = class _Inode {
  static issue_ino() {
    return _Inode.next_ino++;
  }
  static root_ino() {
    return 0n;
  }
  constructor() {
    this.ino = _Inode.issue_ino();
  }
};
Inode.next_ino = 1n;

// ../engine/node_modules/@bjorn3/browser_wasi_shim/dist/fs_mem.js
var OpenFile = class extends Fd {
  fd_allocate(offset, len) {
    if (this.file.size > offset + len) {
    } else {
      const new_data = new Uint8Array(Number(offset + len));
      new_data.set(this.file.data, 0);
      this.file.data = new_data;
    }
    return ERRNO_SUCCESS;
  }
  fd_fdstat_get() {
    return { ret: 0, fdstat: new Fdstat(FILETYPE_REGULAR_FILE, 0) };
  }
  fd_filestat_set_size(size) {
    if (this.file.size > size) {
      this.file.data = new Uint8Array(this.file.data.buffer.slice(0, Number(size)));
    } else {
      const new_data = new Uint8Array(Number(size));
      new_data.set(this.file.data, 0);
      this.file.data = new_data;
    }
    return ERRNO_SUCCESS;
  }
  fd_read(size) {
    const slice = this.file.data.slice(Number(this.file_pos), Number(this.file_pos + BigInt(size)));
    this.file_pos += BigInt(slice.length);
    return { ret: 0, data: slice };
  }
  fd_pread(size, offset) {
    const slice = this.file.data.slice(Number(offset), Number(offset + BigInt(size)));
    return { ret: 0, data: slice };
  }
  fd_seek(offset, whence) {
    let calculated_offset;
    switch (whence) {
      case WHENCE_SET:
        calculated_offset = offset;
        break;
      case WHENCE_CUR:
        calculated_offset = this.file_pos + offset;
        break;
      case WHENCE_END:
        calculated_offset = BigInt(this.file.data.byteLength) + offset;
        break;
      default:
        return { ret: ERRNO_INVAL, offset: 0n };
    }
    if (calculated_offset < 0) {
      return { ret: ERRNO_INVAL, offset: 0n };
    }
    this.file_pos = calculated_offset;
    return { ret: 0, offset: this.file_pos };
  }
  fd_tell() {
    return { ret: 0, offset: this.file_pos };
  }
  fd_write(data) {
    if (this.file.readonly) return { ret: ERRNO_BADF, nwritten: 0 };
    if (this.file_pos + BigInt(data.byteLength) > this.file.size) {
      const old = this.file.data;
      this.file.data = new Uint8Array(Number(this.file_pos + BigInt(data.byteLength)));
      this.file.data.set(old);
    }
    this.file.data.set(data, Number(this.file_pos));
    this.file_pos += BigInt(data.byteLength);
    return { ret: 0, nwritten: data.byteLength };
  }
  fd_pwrite(data, offset) {
    if (this.file.readonly) return { ret: ERRNO_BADF, nwritten: 0 };
    if (offset + BigInt(data.byteLength) > this.file.size) {
      const old = this.file.data;
      this.file.data = new Uint8Array(Number(offset + BigInt(data.byteLength)));
      this.file.data.set(old);
    }
    this.file.data.set(data, Number(offset));
    return { ret: 0, nwritten: data.byteLength };
  }
  fd_filestat_get() {
    return { ret: 0, filestat: this.file.stat() };
  }
  constructor(file) {
    super();
    this.file_pos = 0n;
    this.file = file;
  }
};
var OpenDirectory = class extends Fd {
  fd_seek(offset, whence) {
    return { ret: ERRNO_BADF, offset: 0n };
  }
  fd_tell() {
    return { ret: ERRNO_BADF, offset: 0n };
  }
  fd_allocate(offset, len) {
    return ERRNO_BADF;
  }
  fd_fdstat_get() {
    return { ret: 0, fdstat: new Fdstat(FILETYPE_DIRECTORY, 0) };
  }
  fd_readdir_single(cookie) {
    if (debug.enabled) {
      debug.log("readdir_single", cookie);
      debug.log(cookie, this.dir.contents.keys());
    }
    if (cookie == 0n) {
      return { ret: ERRNO_SUCCESS, dirent: new Dirent(1n, this.dir.ino, ".", FILETYPE_DIRECTORY) };
    } else if (cookie == 1n) {
      return { ret: ERRNO_SUCCESS, dirent: new Dirent(2n, this.dir.parent_ino(), "..", FILETYPE_DIRECTORY) };
    }
    if (cookie >= BigInt(this.dir.contents.size) + 2n) {
      return { ret: 0, dirent: null };
    }
    const [name, entry] = Array.from(this.dir.contents.entries())[Number(cookie - 2n)];
    return { ret: 0, dirent: new Dirent(cookie + 1n, entry.ino, name, entry.stat().filetype) };
  }
  path_filestat_get(flags, path_str) {
    const { ret: path_err, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return { ret: path_err, filestat: null };
    }
    const { ret, entry } = this.dir.get_entry_for_path(path2);
    if (entry == null) {
      return { ret, filestat: null };
    }
    return { ret: 0, filestat: entry.stat() };
  }
  path_lookup(path_str, dirflags) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return { ret: path_ret, inode_obj: null };
    }
    const { ret, entry } = this.dir.get_entry_for_path(path2);
    if (entry == null) {
      return { ret, inode_obj: null };
    }
    return { ret: ERRNO_SUCCESS, inode_obj: entry };
  }
  path_open(dirflags, path_str, oflags, fs_rights_base, fs_rights_inheriting, fd_flags) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return { ret: path_ret, fd_obj: null };
    }
    let { ret, entry } = this.dir.get_entry_for_path(path2);
    if (entry == null) {
      if (ret != ERRNO_NOENT) {
        return { ret, fd_obj: null };
      }
      if ((oflags & OFLAGS_CREAT) == OFLAGS_CREAT) {
        const { ret: ret2, entry: new_entry } = this.dir.create_entry_for_path(path_str, (oflags & OFLAGS_DIRECTORY) == OFLAGS_DIRECTORY);
        if (new_entry == null) {
          return { ret: ret2, fd_obj: null };
        }
        entry = new_entry;
      } else {
        return { ret: ERRNO_NOENT, fd_obj: null };
      }
    } else if ((oflags & OFLAGS_EXCL) == OFLAGS_EXCL) {
      return { ret: ERRNO_EXIST, fd_obj: null };
    }
    if ((oflags & OFLAGS_DIRECTORY) == OFLAGS_DIRECTORY && entry.stat().filetype !== FILETYPE_DIRECTORY) {
      return { ret: ERRNO_NOTDIR, fd_obj: null };
    }
    return entry.path_open(oflags, fs_rights_base, fd_flags);
  }
  path_create_directory(path2) {
    return this.path_open(0, path2, OFLAGS_CREAT | OFLAGS_DIRECTORY, 0n, 0n, 0).ret;
  }
  path_link(path_str, inode, allow_dir) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return path_ret;
    }
    if (path2.is_dir) {
      return ERRNO_NOENT;
    }
    const { ret: parent_ret, parent_entry, filename, entry } = this.dir.get_parent_dir_and_entry_for_path(path2, true);
    if (parent_entry == null || filename == null) {
      return parent_ret;
    }
    if (entry != null) {
      const source_is_dir = inode.stat().filetype == FILETYPE_DIRECTORY;
      const target_is_dir = entry.stat().filetype == FILETYPE_DIRECTORY;
      if (source_is_dir && target_is_dir) {
        if (allow_dir && entry instanceof Directory) {
          if (entry.contents.size == 0) {
          } else {
            return ERRNO_NOTEMPTY;
          }
        } else {
          return ERRNO_EXIST;
        }
      } else if (source_is_dir && !target_is_dir) {
        return ERRNO_NOTDIR;
      } else if (!source_is_dir && target_is_dir) {
        return ERRNO_ISDIR;
      } else if (inode.stat().filetype == FILETYPE_REGULAR_FILE && entry.stat().filetype == FILETYPE_REGULAR_FILE) {
      } else {
        return ERRNO_EXIST;
      }
    }
    if (!allow_dir && inode.stat().filetype == FILETYPE_DIRECTORY) {
      return ERRNO_PERM;
    }
    parent_entry.contents.set(filename, inode);
    return ERRNO_SUCCESS;
  }
  path_unlink(path_str) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return { ret: path_ret, inode_obj: null };
    }
    const { ret: parent_ret, parent_entry, filename, entry } = this.dir.get_parent_dir_and_entry_for_path(path2, true);
    if (parent_entry == null || filename == null) {
      return { ret: parent_ret, inode_obj: null };
    }
    if (entry == null) {
      return { ret: ERRNO_NOENT, inode_obj: null };
    }
    parent_entry.contents.delete(filename);
    return { ret: ERRNO_SUCCESS, inode_obj: entry };
  }
  path_unlink_file(path_str) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return path_ret;
    }
    const { ret: parent_ret, parent_entry, filename, entry } = this.dir.get_parent_dir_and_entry_for_path(path2, false);
    if (parent_entry == null || filename == null || entry == null) {
      return parent_ret;
    }
    if (entry.stat().filetype === FILETYPE_DIRECTORY) {
      return ERRNO_ISDIR;
    }
    parent_entry.contents.delete(filename);
    return ERRNO_SUCCESS;
  }
  path_remove_directory(path_str) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return path_ret;
    }
    const { ret: parent_ret, parent_entry, filename, entry } = this.dir.get_parent_dir_and_entry_for_path(path2, false);
    if (parent_entry == null || filename == null || entry == null) {
      return parent_ret;
    }
    if (!(entry instanceof Directory) || entry.stat().filetype !== FILETYPE_DIRECTORY) {
      return ERRNO_NOTDIR;
    }
    if (entry.contents.size !== 0) {
      return ERRNO_NOTEMPTY;
    }
    if (!parent_entry.contents.delete(filename)) {
      return ERRNO_NOENT;
    }
    return ERRNO_SUCCESS;
  }
  fd_filestat_get() {
    return { ret: 0, filestat: this.dir.stat() };
  }
  fd_filestat_set_size(size) {
    return ERRNO_BADF;
  }
  fd_read(size) {
    return { ret: ERRNO_BADF, data: new Uint8Array() };
  }
  fd_pread(size, offset) {
    return { ret: ERRNO_BADF, data: new Uint8Array() };
  }
  fd_write(data) {
    return { ret: ERRNO_BADF, nwritten: 0 };
  }
  fd_pwrite(data, offset) {
    return { ret: ERRNO_BADF, nwritten: 0 };
  }
  constructor(dir) {
    super();
    this.dir = dir;
  }
};
var PreopenDirectory = class extends OpenDirectory {
  fd_prestat_get() {
    return { ret: 0, prestat: Prestat.dir(this.prestat_name) };
  }
  constructor(name, contents) {
    super(new Directory(contents));
    this.prestat_name = name;
  }
};
var File = class extends Inode {
  path_open(oflags, fs_rights_base, fd_flags) {
    if (this.readonly && (fs_rights_base & BigInt(RIGHTS_FD_WRITE)) == BigInt(RIGHTS_FD_WRITE)) {
      return { ret: ERRNO_PERM, fd_obj: null };
    }
    if ((oflags & OFLAGS_TRUNC) == OFLAGS_TRUNC) {
      if (this.readonly) return { ret: ERRNO_PERM, fd_obj: null };
      this.data = new Uint8Array([]);
    }
    const file = new OpenFile(this);
    if (fd_flags & FDFLAGS_APPEND) file.fd_seek(0n, WHENCE_END);
    return { ret: ERRNO_SUCCESS, fd_obj: file };
  }
  get size() {
    return BigInt(this.data.byteLength);
  }
  stat() {
    return new Filestat(this.ino, FILETYPE_REGULAR_FILE, this.size);
  }
  constructor(data, options) {
    super();
    this.data = new Uint8Array(data);
    this.readonly = !!options?.readonly;
  }
};
var Path = class Path2 {
  static from(path2) {
    const self = new Path2();
    self.is_dir = path2.endsWith("/");
    if (path2.startsWith("/")) {
      return { ret: ERRNO_NOTCAPABLE, path: null };
    }
    if (path2.includes("\0")) {
      return { ret: ERRNO_INVAL, path: null };
    }
    for (const component of path2.split("/")) {
      if (component === "" || component === ".") {
        continue;
      }
      if (component === "..") {
        if (self.parts.pop() == void 0) {
          return { ret: ERRNO_NOTCAPABLE, path: null };
        }
        continue;
      }
      self.parts.push(component);
    }
    return { ret: ERRNO_SUCCESS, path: self };
  }
  to_path_string() {
    let s = this.parts.join("/");
    if (this.is_dir) {
      s += "/";
    }
    return s;
  }
  constructor() {
    this.parts = [];
    this.is_dir = false;
  }
};
var Directory = class _Directory extends Inode {
  parent_ino() {
    if (this.parent == null) {
      return Inode.root_ino();
    }
    return this.parent.ino;
  }
  path_open(oflags, fs_rights_base, fd_flags) {
    return { ret: ERRNO_SUCCESS, fd_obj: new OpenDirectory(this) };
  }
  stat() {
    return new Filestat(this.ino, FILETYPE_DIRECTORY, 0n);
  }
  get_entry_for_path(path2) {
    let entry = this;
    for (const component of path2.parts) {
      if (!(entry instanceof _Directory)) {
        return { ret: ERRNO_NOTDIR, entry: null };
      }
      const child = entry.contents.get(component);
      if (child !== void 0) {
        entry = child;
      } else {
        debug.log(component);
        return { ret: ERRNO_NOENT, entry: null };
      }
    }
    if (path2.is_dir) {
      if (entry.stat().filetype != FILETYPE_DIRECTORY) {
        return { ret: ERRNO_NOTDIR, entry: null };
      }
    }
    return { ret: ERRNO_SUCCESS, entry };
  }
  get_parent_dir_and_entry_for_path(path2, allow_undefined) {
    const filename = path2.parts.pop();
    if (filename === void 0) {
      return { ret: ERRNO_INVAL, parent_entry: null, filename: null, entry: null };
    }
    const { ret: entry_ret, entry: parent_entry } = this.get_entry_for_path(path2);
    if (parent_entry == null) {
      return { ret: entry_ret, parent_entry: null, filename: null, entry: null };
    }
    if (!(parent_entry instanceof _Directory)) {
      return { ret: ERRNO_NOTDIR, parent_entry: null, filename: null, entry: null };
    }
    const entry = parent_entry.contents.get(filename);
    if (entry === void 0) {
      if (!allow_undefined) {
        return { ret: ERRNO_NOENT, parent_entry: null, filename: null, entry: null };
      } else {
        return { ret: ERRNO_SUCCESS, parent_entry, filename, entry: null };
      }
    }
    if (path2.is_dir) {
      if (entry.stat().filetype != FILETYPE_DIRECTORY) {
        return { ret: ERRNO_NOTDIR, parent_entry: null, filename: null, entry: null };
      }
    }
    return { ret: ERRNO_SUCCESS, parent_entry, filename, entry };
  }
  create_entry_for_path(path_str, is_dir) {
    const { ret: path_ret, path: path2 } = Path.from(path_str);
    if (path2 == null) {
      return { ret: path_ret, entry: null };
    }
    let { ret: parent_ret, parent_entry, filename, entry } = this.get_parent_dir_and_entry_for_path(path2, true);
    if (parent_entry == null || filename == null) {
      return { ret: parent_ret, entry: null };
    }
    if (entry != null) {
      return { ret: ERRNO_EXIST, entry: null };
    }
    debug.log("create", path2);
    let new_child;
    if (!is_dir) {
      new_child = new File(new ArrayBuffer(0));
    } else {
      new_child = new _Directory(/* @__PURE__ */ new Map());
    }
    parent_entry.contents.set(filename, new_child);
    entry = new_child;
    return { ret: ERRNO_SUCCESS, entry };
  }
  constructor(contents) {
    super();
    this.parent = null;
    if (contents instanceof Array) {
      this.contents = new Map(contents);
    } else {
      this.contents = contents;
    }
    for (const entry of this.contents.values()) {
      if (entry instanceof _Directory) {
        entry.parent = this;
      }
    }
  }
};
var ConsoleStdout = class _ConsoleStdout extends Fd {
  fd_filestat_get() {
    const filestat = new Filestat(this.ino, FILETYPE_CHARACTER_DEVICE, BigInt(0));
    return { ret: 0, filestat };
  }
  fd_fdstat_get() {
    const fdstat = new Fdstat(FILETYPE_CHARACTER_DEVICE, 0);
    fdstat.fs_rights_base = BigInt(RIGHTS_FD_WRITE);
    return { ret: 0, fdstat };
  }
  fd_write(data) {
    this.write(data);
    return { ret: 0, nwritten: data.byteLength };
  }
  static lineBuffered(write) {
    const dec = new TextDecoder("utf-8", { fatal: false });
    let line_buf = "";
    return new _ConsoleStdout((buffer) => {
      line_buf += dec.decode(buffer, { stream: true });
      const lines = line_buf.split("\n");
      for (const [i, line] of lines.entries()) {
        if (i < lines.length - 1) {
          write(line);
        } else {
          line_buf = line;
        }
      }
    });
  }
  constructor(write) {
    super();
    this.ino = Inode.issue_ino();
    this.write = write;
  }
};

// ../engine/src/wasi.js
function buildTree(files, root = /* @__PURE__ */ new Map()) {
  const enc = new TextEncoder();
  for (const [path2, data] of Object.entries(files)) addFile(root, path2, typeof data === "string" ? enc.encode(data) : data);
  return root;
}
function addFile(root, path2, data) {
  const parts = path2.split("/").filter(Boolean);
  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    let next = dir.get(parts[i]);
    if (!next) {
      next = new Directory(/* @__PURE__ */ new Map());
      dir.set(parts[i], next);
    }
    dir = next.contents;
  }
  dir.set(parts[parts.length - 1], new File(data));
}
function readFile(root, path2) {
  const parts = path2.split("/").filter(Boolean);
  let node = { contents: root };
  for (const p of parts) {
    node = node.contents?.get(p);
    if (!node) return null;
  }
  return node.data || null;
}
function overlay(base, files) {
  const root = new Map(base);
  const enc = new TextEncoder();
  for (const [path2, data] of Object.entries(files)) {
    const parts = path2.split("/").filter(Boolean);
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const cur = dir.get(parts[i]);
      const copy = new Directory(new Map(cur ? cur.contents : []));
      dir.set(parts[i], copy);
      dir = copy.contents;
    }
    dir.set(parts[parts.length - 1], new File(typeof data === "string" ? enc.encode(data) : data));
  }
  return root;
}
async function runWasi(module, args, { root = /* @__PURE__ */ new Map(), stdin = null, env = [] } = {}) {
  const dec = new TextDecoder();
  let stdout = "", stderr = "";
  const fds = [
    new OpenFile(new File(stdin ? typeof stdin === "string" ? new TextEncoder().encode(stdin) : stdin : new Uint8Array())),
    new ConsoleStdout((b) => {
      stdout += dec.decode(b, { stream: true });
    }),
    new ConsoleStdout((b) => {
      stderr += dec.decode(b, { stream: true });
    }),
    new PreopenDirectory("/", root)
  ];
  const wasi = new WASI(args, env, fds, { debug: false });
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
  const t = Date.now();
  let code;
  try {
    code = wasi.start(instance);
  } catch (e) {
    return { code: -1, stdout, stderr: stderr + `
[engine] ${e && e.message ? e.message : e}`, root, ms: Date.now() - t };
  }
  return { code, stdout, stderr, root, ms: Date.now() - t };
}

// ../engine/src/diff.js
function myers(A, B) {
  const N = A.length, M = B.length, MAX = N + M;
  const V = new Int32Array(2 * MAX + 2);
  const trace = [];
  const off = MAX + 1;
  outer: for (let D = 0; D <= MAX; D++) {
    trace.push(V.slice(off - D - 1, off + D + 2));
    for (let k = -D; k <= D; k += 2) {
      let x2 = k === -D || k !== D && V[off + k - 1] < V[off + k + 1] ? V[off + k + 1] : V[off + k - 1] + 1;
      let y2 = x2 - k;
      while (x2 < N && y2 < M && A[x2] === B[y2]) {
        x2++;
        y2++;
      }
      V[off + k] = x2;
      if (x2 >= N && y2 >= M) break outer;
    }
  }
  const ops = [];
  let x = N, y = M;
  for (let D = trace.length - 1; D >= 0; D--) {
    const t = trace[D], g = (kk) => t[kk + D + 1];
    const k = x - y;
    const prevK = k === -D || k !== D && g(k - 1) < g(k + 1) ? k + 1 : k - 1;
    const prevX = g(prevK), prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ op: "=", a: --x, b: --y });
    }
    if (D > 0) {
      if (x === prevX) ops.push({ op: "+", b: --y });
      else ops.push({ op: "-", a: --x });
    }
  }
  return ops.reverse();
}
function score(A, B) {
  if (!A.length && !B.length) return 1;
  const ops = myers(A, B);
  const eq = ops.filter((o) => o.op === "=").length;
  return { ratio: 2 * eq / (A.length + B.length), equal: eq, ops };
}
function report(target, mine, { context = 2, maxLines = 160, hunks = Infinity } = {}) {
  const A = target.map((i) => i.norm), B = mine.map((i) => i.norm);
  const used = /* @__PURE__ */ new Map();
  for (let k = 0; k < B.length; k++) {
    if (!B[k] || !B[k].includes("{anon}")) continue;
    const key = B[k];
    const re = new RegExp("^" + key.split("{anon}").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^\\]]+") + "$");
    const cands = A.filter((x) => re.test(x));
    const n = used.get(key) || 0;
    used.set(key, n + 1);
    if (cands.length) B[k] = cands[Math.min(n, cands.length - 1)];
  }
  if (A.length === B.length) {
    const same = (x, y) => x && y && x.length === y.length && x.every((v, i) => v === y[i]);
    for (let k = 0; k < A.length; k++) if (A[k] !== B[k] && !mine[k].ref && !target[k].ref && same(target[k].raw, mine[k].raw)) B[k] = A[k];
  }
  const { ratio, equal, ops } = score(A, B);
  const exact = A.length === B.length && equal === A.length;
  const lines = [];
  const show = /* @__PURE__ */ new Set();
  ops.forEach((o, idx) => {
    if (o.op !== "=") for (let j = Math.max(0, idx - context); j <= Math.min(ops.length - 1, idx + context); j++) show.add(j);
  });
  let last = -1, shown = 0, nh = 0, total = 0;
  for (let idx = 0; idx < ops.length; idx++) if (show.has(idx) && !show.has(idx - 1)) total++;
  for (let idx = 0; idx < ops.length; idx++) {
    if (!show.has(idx)) continue;
    if (shown >= maxLines) {
      lines.push(`  \u2026 ${ops.length - idx} more lines not shown`);
      break;
    }
    if (idx !== last + 1) {
      if (++nh > hunks) {
        lines.push(`  \u22EF ${total - hunks} more differing region${total - hunks === 1 ? "" : "s"}`);
        break;
      }
      if (last >= 0) lines.push("  \u22EF");
    }
    const o = ops[idx];
    if (o.op === "=") lines.push(`  ${target[o.a].text}`);
    else if (o.op === "-") lines.push(`- ${target[o.a].text}`);
    else lines.push(`+ ${mine[o.b].text}`);
    last = idx;
    shown++;
  }
  return {
    exact,
    ratio,
    equal,
    targetCount: A.length,
    mineCount: B.length,
    text: lines.join("\n"),
    regions: total,
    // aligned rows for a two-column view: [op, target offset, target text, our offset, our text]
    rows: ops.map((o) => [o.op, o.a != null ? target[o.a].off : null, o.a != null ? target[o.a].text : "", o.b != null ? mine[o.b].off : null, o.b != null ? mine[o.b].text : ""])
  };
}

// ../engine/src/compat.js
var COMPAT_HEADERS = {
  "sys/syslog.h": '/* Stand-in for <sys/syslog.h> (mac-decomp-tools, MIT): the macOS values. */\n#ifndef _SYS_SYSLOG_H_\n#define _SYS_SYSLOG_H_\n#include <sys/cdefs.h>\n#include <stdarg.h>\n#define LOG_EMERG 0\n#define LOG_ALERT 1\n#define LOG_CRIT 2\n#define LOG_ERR 3\n#define LOG_WARNING 4\n#define LOG_NOTICE 5\n#define LOG_INFO 6\n#define LOG_DEBUG 7\n#define LOG_PRIMASK 0x07\n#define LOG_PRI(p) ((p) & LOG_PRIMASK)\n#define LOG_MAKEPRI(fac, pri) ((fac) | (pri))\n#define LOG_KERN (0<<3)\n#define LOG_USER (1<<3)\n#define LOG_MAIL (2<<3)\n#define LOG_DAEMON (3<<3)\n#define LOG_AUTH (4<<3)\n#define LOG_SYSLOG (5<<3)\n#define LOG_LPR (6<<3)\n#define LOG_NEWS (7<<3)\n#define LOG_UUCP (8<<3)\n#define LOG_CRON (9<<3)\n#define LOG_AUTHPRIV (10<<3)\n#define LOG_FTP (11<<3)\n#define LOG_NETINFO (12<<3)\n#define LOG_REMOTEAUTH (13<<3)\n#define LOG_INSTALL (14<<3)\n#define LOG_RAS (15<<3)\n#define LOG_LOCAL0 (16<<3)\n#define LOG_LOCAL1 (17<<3)\n#define LOG_LOCAL2 (18<<3)\n#define LOG_LOCAL3 (19<<3)\n#define LOG_LOCAL4 (20<<3)\n#define LOG_LOCAL5 (21<<3)\n#define LOG_LOCAL6 (22<<3)\n#define LOG_LOCAL7 (23<<3)\n#define LOG_LAUNCHD (24<<3)\n#define LOG_NFACILITIES 25\n#define LOG_FACMASK 0x03f8\n#define LOG_FAC(p) (((p) & LOG_FACMASK) >> 3)\n#define LOG_MASK(pri) (1 << (pri))\n#define LOG_UPTO(pri) ((1 << ((pri)+1)) - 1)\n#define LOG_PID 0x01\n#define LOG_CONS 0x02\n#define LOG_ODELAY 0x04\n#define LOG_NDELAY 0x08\n#define LOG_NOWAIT 0x10\n#define LOG_PERROR 0x20\n#ifdef __cplusplus\nextern "C" {\n#endif\nvoid closelog(void); void openlog(const char *, int, int); int setlogmask(int); void syslog(int, const char *, ...) __attribute__((format(printf, 2, 3))); void vsyslog(int, const char *, va_list);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "ifaddrs.h": '/* Stand-in for <ifaddrs.h> (mac-decomp-tools, MIT): the macOS declarations, same layout. */\n#ifndef _IFADDRS_H_\n#define _IFADDRS_H_\n#include <sys/types.h>\nstruct sockaddr;\nstruct ifaddrs { struct ifaddrs *ifa_next; char *ifa_name; unsigned int ifa_flags; struct sockaddr *ifa_addr; struct sockaddr *ifa_netmask; struct sockaddr *ifa_dstaddr; void *ifa_data; };\n#define ifa_broadaddr ifa_dstaddr\n#ifdef __cplusplus\nextern "C" {\n#endif\nint getifaddrs(struct ifaddrs **); void freeifaddrs(struct ifaddrs *);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sys/un.h": "/* Stand-in for <sys/un.h> (mac-decomp-tools, MIT): the macOS layout. */\n#ifndef _SYS_UN_H_\n#define _SYS_UN_H_\n#include <sys/types.h>\n#include <sys/socket.h>\nstruct sockaddr_un { unsigned char sun_len; sa_family_t sun_family; char sun_path[104]; };\n#define SUN_LEN(su) (sizeof(*(su)) - sizeof((su)->sun_path) + strlen((su)->sun_path))\n#endif\n",
  "netinet/tcp.h": "/* Stand-in for <netinet/tcp.h> (mac-decomp-tools, MIT): the macOS option numbers. */\n#ifndef _NETINET_TCP_H_\n#define _NETINET_TCP_H_\n#include <sys/types.h>\ntypedef unsigned int tcp_seq;\n#define TCP_NODELAY 0x01\n#define TCP_MAXSEG 0x02\n#define TCP_NOPUSH 0x04\n#define TCP_NOOPT 0x08\n#define TCP_KEEPALIVE 0x10\n#define TCP_CONNECTIONTIMEOUT 0x20\n#define TCP_KEEPINTVL 0x101\n#define TCP_KEEPCNT 0x102\n#define TCP_SENDMOREACKS 0x103\n#define TCP_ENABLE_ECN 0x104\n#define TCP_FASTOPEN 0x105\n#define TCP_CONNECTION_INFO 0x106\n#define TCP_NOTSENT_LOWAT 0x201\n#endif\n",
  "pwd.h": '/* Stand-in for <pwd.h> (mac-decomp-tools, MIT): the macOS layout. */\n#ifndef _PWD_H_\n#define _PWD_H_\n#include <sys/types.h>\nstruct passwd { char *pw_name; char *pw_passwd; uid_t pw_uid; gid_t pw_gid; __darwin_time_t pw_change; char *pw_class; char *pw_gecos; char *pw_dir; char *pw_shell; __darwin_time_t pw_expire; };\n#ifdef __cplusplus\nextern "C" {\n#endif\nstruct passwd *getpwnam(const char *); struct passwd *getpwuid(uid_t); struct passwd *getpwent(void); void setpwent(void); void endpwent(void);\nint getpwnam_r(const char *, struct passwd *, char *, size_t, struct passwd **); int getpwuid_r(uid_t, struct passwd *, char *, size_t, struct passwd **);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "grp.h": '/* Stand-in for <grp.h> (mac-decomp-tools, MIT): the macOS layout. */\n#ifndef _GRP_H_\n#define _GRP_H_\n#include <sys/types.h>\nstruct group { char *gr_name; char *gr_passwd; gid_t gr_gid; char **gr_mem; };\n#ifdef __cplusplus\nextern "C" {\n#endif\nstruct group *getgrgid(gid_t); struct group *getgrnam(const char *); int getgrgid_r(gid_t, struct group *, char *, size_t, struct group **); int getgrnam_r(const char *, struct group *, char *, size_t, struct group **); int initgroups(const char *, int); int setgroups(int, const gid_t *);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "dlfcn.h": '/* Stand-in for <dlfcn.h> (mac-decomp-tools, MIT): the macOS values. */\n#ifndef _DLFCN_H_\n#define _DLFCN_H_\n#include <sys/cdefs.h>\ntypedef struct dl_info { const char *dli_fname; void *dli_fbase; const char *dli_sname; void *dli_saddr; } Dl_info;\n#define RTLD_LAZY 0x1\n#define RTLD_NOW 0x2\n#define RTLD_LOCAL 0x4\n#define RTLD_GLOBAL 0x8\n#define RTLD_NOLOAD 0x10\n#define RTLD_NODELETE 0x80\n#define RTLD_FIRST 0x100\n#define RTLD_NEXT ((void *)-1)\n#define RTLD_DEFAULT ((void *)-2)\n#define RTLD_SELF ((void *)-3)\n#define RTLD_MAIN_ONLY ((void *)-5)\n#ifdef __cplusplus\nextern "C" {\n#endif\nint dladdr(const void *, Dl_info *); int dlclose(void *); char *dlerror(void); void *dlopen(const char *, int); void *dlsym(void *, const char *);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sys/ioctl.h": '/* Stand-in for <sys/ioctl.h> (mac-decomp-tools, MIT): the macOS request numbers most code uses. */\n#ifndef _SYS_IOCTL_H_\n#define _SYS_IOCTL_H_\n#include <sys/cdefs.h>\nstruct winsize { unsigned short ws_row, ws_col, ws_xpixel, ws_ypixel; };\n#define FIOCLEX 0x20006601\n#define FIONCLEX 0x20006602\n#define FIONREAD 0x4004667f\n#define FIONBIO 0x8004667e\n#define FIOASYNC 0x8004667d\n#define TIOCGWINSZ 0x40087468\n#ifdef __cplusplus\nextern "C" {\n#endif\nint ioctl(int, unsigned long, ...);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "net/if.h": '/* Stand-in for <net/if.h> (mac-decomp-tools, MIT): the macOS values. */\n#ifndef _NET_IF_H_\n#define _NET_IF_H_\n#include <sys/types.h>\n#include <sys/socket.h>\n#define IFNAMSIZ 16\n#define IF_NAMESIZE 16\n#define IFF_UP 0x1\n#define IFF_BROADCAST 0x2\n#define IFF_DEBUG 0x4\n#define IFF_LOOPBACK 0x8\n#define IFF_POINTOPOINT 0x10\n#define IFF_RUNNING 0x40\n#define IFF_MULTICAST 0x8000\nstruct if_nameindex { unsigned int if_index; char *if_name; };\n#ifdef __cplusplus\nextern "C" {\n#endif\nunsigned int if_nametoindex(const char *); char *if_indextoname(unsigned int, char *); struct if_nameindex *if_nameindex(void); void if_freenameindex(struct if_nameindex *);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "AGL/agl.h": "/* Stand-in for <AGL/agl.h> (mac-decomp-tools, MIT). */\n#include <OpenGL/OpenGL.h>\ntypedef struct __AGLContextRec *AGLContext; typedef struct __AGLPixelFormatRec *AGLPixelFormat;\n",
  "AppKit/AppKit.h": "/* Stand-in for <AppKit/AppKit.h> (mac-decomp-tools, MIT): the AppKit classes, functions and constants the game\n * and its launcher use, with Apple's signatures. Anything missing: declare it in a project header. */\n#ifndef _DC_APPKIT_H\n#define _DC_APPKIT_H\n#include <Foundation/Foundation.h>\n#include <OpenGL/OpenGL.h>\n#define APPKIT_EXTERN FOUNDATION_EXTERN\ntypedef double NSAppKitVersion;\nAPPKIT_EXTERN const NSAppKitVersion NSAppKitVersionNumber;\n#define NSAppKitVersionNumber10_7 1138\n#define NSAppKitVersionNumber10_8 1187\n#define NSAppKitVersionNumber10_9 1265\n#define NSAppKitVersionNumber10_10 1343\n#define NSAppKitVersionNumber10_11 1404\n#define NSAppKitVersionNumber10_12 1504\n#define NSAppKitVersionNumber10_13 1561\n#define NSAppKitVersionNumber10_14 1671\n\ntypedef NS_ENUM(NSUInteger, NSCompositingOperation) {\n  NSCompositingOperationClear = 0, NSCompositingOperationCopy = 1, NSCompositingOperationSourceOver = 2, NSCompositingOperationSourceIn = 3,\n  NSCompositingOperationSourceOut = 4, NSCompositingOperationSourceAtop = 5, NSCompositingOperationDestinationOver = 6\n};\n#define NSCompositeClear NSCompositingOperationClear\n#define NSCompositeCopy NSCompositingOperationCopy\n#define NSCompositeSourceOver NSCompositingOperationSourceOver\ntypedef NS_OPTIONS(NSUInteger, NSWindowStyleMask) {\n  NSWindowStyleMaskBorderless = 0, NSWindowStyleMaskTitled = 1 << 0, NSWindowStyleMaskClosable = 1 << 1, NSWindowStyleMaskMiniaturizable = 1 << 2,\n  NSWindowStyleMaskResizable = 1 << 3, NSWindowStyleMaskTexturedBackground = 1 << 8, NSWindowStyleMaskUnifiedTitleAndToolbar = 1 << 12,\n  NSWindowStyleMaskFullScreen = 1 << 14, NSWindowStyleMaskFullSizeContentView = 1 << 15\n};\n#define NSBorderlessWindowMask NSWindowStyleMaskBorderless\n#define NSTitledWindowMask NSWindowStyleMaskTitled\n#define NSClosableWindowMask NSWindowStyleMaskClosable\n#define NSMiniaturizableWindowMask NSWindowStyleMaskMiniaturizable\n#define NSResizableWindowMask NSWindowStyleMaskResizable\n#define NSFullScreenWindowMask NSWindowStyleMaskFullScreen\ntypedef NS_OPTIONS(NSUInteger, NSWindowCollectionBehavior) {\n  NSWindowCollectionBehaviorDefault = 0, NSWindowCollectionBehaviorCanJoinAllSpaces = 1 << 0, NSWindowCollectionBehaviorMoveToActiveSpace = 1 << 1,\n  NSWindowCollectionBehaviorManaged = 1 << 2, NSWindowCollectionBehaviorTransient = 1 << 3, NSWindowCollectionBehaviorStationary = 1 << 4,\n  NSWindowCollectionBehaviorParticipatesInCycle = 1 << 5, NSWindowCollectionBehaviorIgnoresCycle = 1 << 6,\n  NSWindowCollectionBehaviorFullScreenPrimary = 1 << 7, NSWindowCollectionBehaviorFullScreenAuxiliary = 1 << 8, NSWindowCollectionBehaviorFullScreenNone = 1 << 9\n};\ntypedef NS_ENUM(NSUInteger, NSBackingStoreType) { NSBackingStoreRetained = 0, NSBackingStoreNonretained = 1, NSBackingStoreBuffered = 2 };\ntypedef NS_OPTIONS(NSUInteger, NSTrackingAreaOptions) {\n  NSTrackingMouseEnteredAndExited = 0x01, NSTrackingMouseMoved = 0x02, NSTrackingCursorUpdate = 0x04, NSTrackingActiveWhenFirstResponder = 0x10,\n  NSTrackingActiveInKeyWindow = 0x20, NSTrackingActiveInActiveApp = 0x40, NSTrackingActiveAlways = 0x80, NSTrackingAssumeInside = 0x100,\n  NSTrackingInVisibleRect = 0x200, NSTrackingEnabledDuringMouseDrag = 0x400\n};\ntypedef NS_OPTIONS(NSUInteger, NSEventModifierFlags) {\n  NSEventModifierFlagCapsLock = 1 << 16, NSEventModifierFlagShift = 1 << 17, NSEventModifierFlagControl = 1 << 18, NSEventModifierFlagOption = 1 << 19,\n  NSEventModifierFlagCommand = 1 << 20, NSEventModifierFlagNumericPad = 1 << 21, NSEventModifierFlagHelp = 1 << 22, NSEventModifierFlagFunction = 1 << 23,\n  NSEventModifierFlagDeviceIndependentFlagsMask = 0xffff0000UL\n};\n#define NSAlphaShiftKeyMask NSEventModifierFlagCapsLock\n#define NSShiftKeyMask NSEventModifierFlagShift\n#define NSControlKeyMask NSEventModifierFlagControl\n#define NSAlternateKeyMask NSEventModifierFlagOption\n#define NSCommandKeyMask NSEventModifierFlagCommand\n#define NSNumericPadKeyMask NSEventModifierFlagNumericPad\n#define NSFunctionKeyMask NSEventModifierFlagFunction\n#define NSDeviceIndependentModifierFlagsMask NSEventModifierFlagDeviceIndependentFlagsMask\ntypedef NS_ENUM(NSUInteger, NSEventType) {\n  NSEventTypeLeftMouseDown = 1, NSEventTypeLeftMouseUp = 2, NSEventTypeRightMouseDown = 3, NSEventTypeRightMouseUp = 4, NSEventTypeMouseMoved = 5,\n  NSEventTypeLeftMouseDragged = 6, NSEventTypeRightMouseDragged = 7, NSEventTypeMouseEntered = 8, NSEventTypeMouseExited = 9, NSEventTypeKeyDown = 10,\n  NSEventTypeKeyUp = 11, NSEventTypeFlagsChanged = 12, NSEventTypeScrollWheel = 22, NSEventTypeOtherMouseDown = 25, NSEventTypeOtherMouseUp = 26, NSEventTypeOtherMouseDragged = 27\n};\ntypedef NS_ENUM(NSUInteger, NSAlertStyle) { NSAlertStyleWarning = 0, NSAlertStyleInformational = 1, NSAlertStyleCritical = 2 };\n#define NSWarningAlertStyle NSAlertStyleWarning\n#define NSInformationalAlertStyle NSAlertStyleInformational\n#define NSCriticalAlertStyle NSAlertStyleCritical\ntypedef NSInteger NSModalResponse;\nenum { NSAlertFirstButtonReturn = 1000, NSAlertSecondButtonReturn = 1001, NSAlertThirdButtonReturn = 1002 };\ntypedef NS_ENUM(NSUInteger, NSApplicationTerminateReply) { NSTerminateCancel = 0, NSTerminateNow = 1, NSTerminateLater = 2 };\ntypedef NS_ENUM(NSInteger, NSApplicationActivationPolicy) { NSApplicationActivationPolicyRegular, NSApplicationActivationPolicyAccessory, NSApplicationActivationPolicyProhibited };\ntypedef NS_OPTIONS(NSUInteger, NSApplicationPresentationOptions) {\n  NSApplicationPresentationDefault = 0, NSApplicationPresentationAutoHideDock = 1 << 0, NSApplicationPresentationHideDock = 1 << 1,\n  NSApplicationPresentationAutoHideMenuBar = 1 << 2, NSApplicationPresentationHideMenuBar = 1 << 3, NSApplicationPresentationFullScreen = 1 << 10\n};\ntypedef uint32_t NSOpenGLPixelFormatAttribute;\nenum {\n  NSOpenGLPFAAllRenderers = 1, NSOpenGLPFATripleBuffer = 3, NSOpenGLPFADoubleBuffer = 5, NSOpenGLPFAAuxBuffers = 7, NSOpenGLPFAColorSize = 8,\n  NSOpenGLPFAAlphaSize = 11, NSOpenGLPFADepthSize = 12, NSOpenGLPFAStencilSize = 13, NSOpenGLPFAAccumSize = 14, NSOpenGLPFAMinimumPolicy = 51,\n  NSOpenGLPFAMaximumPolicy = 52, NSOpenGLPFASampleBuffers = 55, NSOpenGLPFASamples = 56, NSOpenGLPFAAuxDepthStencil = 57, NSOpenGLPFAColorFloat = 58,\n  NSOpenGLPFAMultisample = 59, NSOpenGLPFASupersample = 60, NSOpenGLPFASampleAlpha = 61, NSOpenGLPFARendererID = 70, NSOpenGLPFANoRecovery = 72,\n  NSOpenGLPFAAccelerated = 73, NSOpenGLPFAClosestPolicy = 74, NSOpenGLPFABackingStore = 76, NSOpenGLPFAScreenMask = 84,\n  NSOpenGLPFAAllowOfflineRenderers = 96, NSOpenGLPFAAcceleratedCompute = 97, NSOpenGLPFAOpenGLProfile = 99, NSOpenGLPFAVirtualScreenCount = 128\n};\nenum { NSOpenGLProfileVersionLegacy = 0x1000, NSOpenGLProfileVersion3_2Core = 0x3200, NSOpenGLProfileVersion4_1Core = 0x4100 };\ntypedef NS_ENUM(NSInteger, NSOpenGLContextParameter) { NSOpenGLContextParameterSwapInterval = 222, NSOpenGLContextParameterSurfaceOrder = 235, NSOpenGLContextParameterSurfaceOpacity = 236, NSOpenGLContextParameterSurfaceBackingSize = 304 };\n#define NSOpenGLCPSwapInterval NSOpenGLContextParameterSwapInterval\n#define NSOpenGLCPSurfaceOrder NSOpenGLContextParameterSurfaceOrder\n#define NSOpenGLCPSurfaceOpacity NSOpenGLContextParameterSurfaceOpacity\n\n#ifdef __OBJC__\n@class NSApplication, NSWindow, NSView, NSEvent, NSMenu, NSMenuItem, NSColor, NSImage, NSCursor, NSScreen, NSTrackingArea, NSOpenGLContext, NSOpenGLPixelFormat, NSGraphicsContext, NSNib, NSTextField, NSButton;\nAPPKIT_EXTERN id NSApp;\nAPPKIT_EXTERN int NSApplicationMain(int argc, const char *argv[]);\nAPPKIT_EXTERN void NSRectFill(NSRect rect);\nAPPKIT_EXTERN void NSRectFillUsingOperation(NSRect rect, NSCompositingOperation op);\nAPPKIT_EXTERN void NSBeep(void);\nAPPKIT_EXTERN NSString *const NSApplicationDidBecomeActiveNotification, *const NSApplicationDidResignActiveNotification, *const NSWindowDidResizeNotification;\n\n@interface NSResponder : NSObject <NSCoding>\n@property (assign) NSResponder *nextResponder;\n- (BOOL)acceptsFirstResponder;\n- (BOOL)becomeFirstResponder;\n- (BOOL)resignFirstResponder;\n- (void)mouseDown:(NSEvent *)event;\n- (void)rightMouseDown:(NSEvent *)event;\n- (void)otherMouseDown:(NSEvent *)event;\n- (void)mouseUp:(NSEvent *)event;\n- (void)rightMouseUp:(NSEvent *)event;\n- (void)otherMouseUp:(NSEvent *)event;\n- (void)mouseMoved:(NSEvent *)event;\n- (void)mouseDragged:(NSEvent *)event;\n- (void)scrollWheel:(NSEvent *)event;\n- (void)rightMouseDragged:(NSEvent *)event;\n- (void)otherMouseDragged:(NSEvent *)event;\n- (void)mouseEntered:(NSEvent *)event;\n- (void)mouseExited:(NSEvent *)event;\n- (void)keyDown:(NSEvent *)event;\n- (void)keyUp:(NSEvent *)event;\n- (void)flagsChanged:(NSEvent *)event;\n- (void)cursorUpdate:(NSEvent *)event;\n@end\n\n@interface NSApplication : NSResponder\n+ (NSApplication *)sharedApplication;\n@property (assign) id delegate;\n@property (readonly, retain) NSMenu *mainMenu;\n@property (readonly, getter=isActive) BOOL active;\n@property (readonly) NSWindow *keyWindow;\n@property (readonly) NSWindow *mainWindow;\n@property NSApplicationPresentationOptions presentationOptions;\n- (void)run;\n- (void)stop:(id)sender;\n- (void)terminate:(id)sender;\n- (void)hide:(id)sender;\n- (void)unhide:(id)sender;\n- (void)activateIgnoringOtherApps:(BOOL)flag;\n- (BOOL)setActivationPolicy:(NSApplicationActivationPolicy)activationPolicy;\n- (NSModalResponse)runModalForWindow:(NSWindow *)window;\n- (void)stopModal;\n- (void)orderFrontStandardAboutPanel:(id)sender;\n- (NSEvent *)nextEventMatchingMask:(unsigned long long)mask untilDate:(NSDate *)expiration inMode:(NSRunLoopMode)mode dequeue:(BOOL)deqFlag;\n- (void)sendEvent:(NSEvent *)event;\n- (void)updateWindows;\n- (void)finishLaunching;\n- (void)setMainMenu:(NSMenu *)mainMenu;\n@end\n\n@protocol NSApplicationDelegate <NSObject>\n@optional\n- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender;\n- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender;\n- (void)applicationWillFinishLaunching:(NSNotification *)notification;\n- (void)applicationDidFinishLaunching:(NSNotification *)notification;\n- (void)applicationWillTerminate:(NSNotification *)notification;\n- (void)applicationDidBecomeActive:(NSNotification *)notification;\n- (void)applicationDidResignActive:(NSNotification *)notification;\n- (void)applicationWillHide:(NSNotification *)notification;\n- (void)applicationDidUnhide:(NSNotification *)notification;\n@end\n\n@interface NSView : NSResponder\n- (instancetype)initWithFrame:(NSRect)frameRect;\n@property NSRect frame;\n@property NSRect bounds;\n@property (readonly, assign) NSWindow *window;\n@property (readonly, assign) NSView *superview;\n@property (copy) NSArray *subviews;\n@property (getter=isHidden) BOOL hidden;\n@property BOOL needsDisplay;\n@property NSUInteger autoresizingMask;\n@property BOOL autoresizesSubviews;\n@property BOOL wantsLayer;\n@property BOOL wantsBestResolutionOpenGLSurface;\n@property (readonly, getter=isOpaque) BOOL opaque;\n@property (readonly) BOOL canDraw;\n@property (readonly, copy) NSArray *trackingAreas;\n- (void)addSubview:(NSView *)view;\n- (void)removeFromSuperview;\n- (void)viewDidMoveToWindow;\n- (void)viewWillMoveToWindow:(NSWindow *)newWindow;\n- (void)drawRect:(NSRect)dirtyRect;\n- (void)setNeedsDisplay:(BOOL)flag;\n- (void)setNeedsDisplayInRect:(NSRect)invalidRect;\n- (BOOL)needsToDrawRect:(NSRect)rect;\n- (BOOL)shouldDrawColor;\n- (void)display;\n- (void)setFrameSize:(NSSize)newSize;\n- (void)setFrameOrigin:(NSPoint)newOrigin;\n- (NSPoint)convertPoint:(NSPoint)point fromView:(NSView *)view;\n- (NSPoint)convertPoint:(NSPoint)point toView:(NSView *)view;\n- (NSRect)convertRect:(NSRect)rect toView:(NSView *)view;\n- (NSRect)convertRectToBacking:(NSRect)rect;\n- (NSRect)convertRectFromBacking:(NSRect)rect;\n- (NSSize)convertSizeToBacking:(NSSize)size;\n- (void)addTrackingArea:(NSTrackingArea *)trackingArea;\n- (void)removeTrackingArea:(NSTrackingArea *)trackingArea;\n- (void)updateTrackingAreas;\n- (void)addCursorRect:(NSRect)rect cursor:(NSCursor *)object;\n- (void)discardCursorRects;\n- (void)resetCursorRects;\n- (BOOL)acceptsFirstMouse:(NSEvent *)event;\n- (BOOL)mouse:(NSPoint)point inRect:(NSRect)rect;\n@end\n\n@interface NSWindow : NSResponder\n- (instancetype)initWithContentRect:(NSRect)contentRect styleMask:(NSWindowStyleMask)style backing:(NSBackingStoreType)backingStoreType defer:(BOOL)flag;\n@property (copy) NSString *title;\n@property (retain) id contentView;\n@property (assign) id delegate;\n@property NSWindowStyleMask styleMask;\n@property NSWindowCollectionBehavior collectionBehavior;\n@property (readonly) NSRect frame;\n@property NSSize contentMinSize;\n@property NSSize contentMaxSize;\n@property NSSize contentAspectRatio;\n@property NSSize minSize;\n@property NSSize maxSize;\n@property BOOL acceptsMouseMovedEvents;\n@property (readonly, getter=isKeyWindow) BOOL keyWindow;\n@property (readonly, getter=isMainWindow) BOOL mainWindow;\n@property (readonly, getter=isVisible) BOOL visible;\n@property (readonly, getter=isZoomed) BOOL zoomed;\n@property (readonly, retain) NSScreen *screen;\n@property (readonly) CGFloat backingScaleFactor;\n@property (getter=isReleasedWhenClosed) BOOL releasedWhenClosed;\n@property (getter=isOpaque) BOOL opaque;\n@property (copy) NSColor *backgroundColor;\n@property NSInteger level;\n- (void)setContentSize:(NSSize)size;\n- (void)setFrame:(NSRect)frameRect display:(BOOL)flag;\n- (void)setFrame:(NSRect)frameRect display:(BOOL)displayFlag animate:(BOOL)animateFlag;\n- (void)setFrameOrigin:(NSPoint)point;\n- (BOOL)setFrameAutosaveName:(NSString *)name;\n- (NSRect)contentRectForFrameRect:(NSRect)frameRect;\n- (NSRect)frameRectForContentRect:(NSRect)contentRect;\n- (void)makeKeyAndOrderFront:(id)sender;\n- (void)orderFront:(id)sender;\n- (void)orderOut:(id)sender;\n- (void)makeKeyWindow;\n- (void)makeMainWindow;\n- (BOOL)makeFirstResponder:(NSResponder *)responder;\n- (void)close;\n- (void)performClose:(id)sender;\n- (void)miniaturize:(id)sender;\n- (void)zoom:(id)sender;\n- (void)center;\n- (void)toggleFullScreen:(id)sender;\n- (void)invalidateCursorRectsForView:(NSView *)view;\n- (NSPoint)mouseLocationOutsideOfEventStream;\n- (NSRect)convertRectToScreen:(NSRect)rect;\n- (NSRect)convertRectFromScreen:(NSRect)rect;\n@end\n\n@protocol NSWindowDelegate <NSObject>\n@optional\n- (BOOL)windowShouldClose:(NSWindow *)sender;\n- (NSSize)windowWillResize:(NSWindow *)sender toSize:(NSSize)frameSize;\n- (void)windowDidResize:(NSNotification *)notification;\n- (void)windowDidUpdate:(NSNotification *)notification;\n- (void)windowDidBecomeKey:(NSNotification *)notification;\n- (void)windowDidResignKey:(NSNotification *)notification;\n- (void)windowDidBecomeMain:(NSNotification *)notification;\n- (void)windowDidResignMain:(NSNotification *)notification;\n- (void)windowWillClose:(NSNotification *)notification;\n- (void)windowWillEnterFullScreen:(NSNotification *)notification;\n- (void)windowDidEnterFullScreen:(NSNotification *)notification;\n- (void)windowWillExitFullScreen:(NSNotification *)notification;\n- (void)windowDidExitFullScreen:(NSNotification *)notification;\n- (void)windowDidMiniaturize:(NSNotification *)notification;\n- (void)windowDidDeminiaturize:(NSNotification *)notification;\n- (void)windowDidChangeScreen:(NSNotification *)notification;\n- (void)windowDidChangeBackingProperties:(NSNotification *)notification;\n@end\n\n@interface NSWindowController : NSResponder <NSCoding>\n- (instancetype)initWithWindow:(NSWindow *)window;\n- (instancetype)initWithWindowNibName:(NSString *)windowNibName;\n- (instancetype)initWithWindowNibName:(NSString *)windowNibName owner:(id)owner;\n@property (retain) NSWindow *window;\n@property (readonly, copy) NSString *windowNibName;\n@property (assign) id owner;\n- (void)windowWillLoad;\n- (void)windowDidLoad;\n- (void)loadWindow;\n- (void)showWindow:(id)sender;\n- (void)close;\n@end\n\n@interface NSScreen : NSObject\n+ (NSScreen *)mainScreen;\n+ (NSArray *)screens;\n@property (readonly) NSRect frame;\n@property (readonly) NSRect visibleFrame;\n@property (readonly, copy) NSDictionary *deviceDescription;\n@property (readonly) CGFloat backingScaleFactor;\n@end\n\n@interface NSEvent : NSObject <NSCopying>\n@property (readonly) NSEventType type;\n@property (readonly) NSEventModifierFlags modifierFlags;\n@property (readonly) NSTimeInterval timestamp;\n@property (readonly, assign) NSWindow *window;\n@property (readonly) NSPoint locationInWindow;\n@property (readonly) CGFloat deltaX;\n@property (readonly) CGFloat deltaY;\n@property (readonly) CGFloat deltaZ;\n@property (readonly) CGFloat scrollingDeltaX;\n@property (readonly) CGFloat scrollingDeltaY;\n@property (readonly) BOOL hasPreciseScrollingDeltas;\n@property (readonly) NSInteger buttonNumber;\n@property (readonly) NSInteger clickCount;\n@property (readonly, copy) NSString *characters;\n@property (readonly, copy) NSString *charactersIgnoringModifiers;\n@property (readonly, getter=isARepeat) BOOL ARepeat;\n@property (readonly) unsigned short keyCode;\n+ (NSPoint)mouseLocation;\n+ (NSEventModifierFlags)modifierFlags;\n@end\n\n@interface NSTrackingArea : NSObject <NSCopying, NSCoding>\n- (instancetype)initWithRect:(NSRect)rect options:(NSTrackingAreaOptions)options owner:(id)owner userInfo:(NSDictionary *)userInfo;\n@property (readonly) NSRect rect;\n@property (readonly) NSTrackingAreaOptions options;\n@property (readonly, assign) id owner;\n@property (readonly, copy) NSDictionary *userInfo;\n@end\n\n@interface NSColor : NSObject <NSCopying>\n+ (NSColor *)colorWithCalibratedRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;\n+ (NSColor *)colorWithDeviceRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;\n+ (NSColor *)colorWithSRGBRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;\n+ (NSColor *)colorWithCalibratedWhite:(CGFloat)white alpha:(CGFloat)alpha;\n+ (NSColor *)blackColor; + (NSColor *)whiteColor; + (NSColor *)clearColor; + (NSColor *)grayColor; + (NSColor *)darkGrayColor; + (NSColor *)lightGrayColor;\n+ (NSColor *)redColor; + (NSColor *)greenColor; + (NSColor *)blueColor; + (NSColor *)windowBackgroundColor; + (NSColor *)controlColor;\n- (void)set;\n- (void)setFill;\n- (void)setStroke;\n- (NSColor *)colorWithAlphaComponent:(CGFloat)alpha;\n@end\n\n@interface NSImage : NSObject <NSCopying>\n+ (NSImage *)imageNamed:(NSString *)name;\n- (instancetype)initWithSize:(NSSize)size;\n- (instancetype)initWithContentsOfFile:(NSString *)fileName;\n- (instancetype)initWithContentsOfURL:(NSURL *)url;\n- (instancetype)initWithData:(NSData *)data;\n@property NSSize size;\n@end\n\n@interface NSCursor : NSObject <NSCoding>\n+ (NSCursor *)currentCursor;\n+ (NSCursor *)arrowCursor; + (NSCursor *)IBeamCursor; + (NSCursor *)pointingHandCursor; + (NSCursor *)crosshairCursor;\n+ (NSCursor *)closedHandCursor; + (NSCursor *)openHandCursor; + (NSCursor *)resizeLeftRightCursor; + (NSCursor *)resizeUpDownCursor;\n+ (void)hide; + (void)unhide;\n+ (void)setHiddenUntilMouseMoves:(BOOL)flag;\n- (instancetype)initWithImage:(NSImage *)newImage hotSpot:(NSPoint)point;\n@property (readonly, retain) NSImage *image;\n@property (readonly) NSPoint hotSpot;\n- (void)set;\n- (void)push;\n- (void)pop;\n@end\n\n@interface NSMenu : NSObject <NSCopying, NSCoding>\n- (instancetype)initWithTitle:(NSString *)title;\n@property (copy) NSString *title;\n@property (readonly, copy) NSArray *itemArray;\n- (void)addItem:(NSMenuItem *)newItem;\n- (NSMenuItem *)addItemWithTitle:(NSString *)string action:(SEL)selector keyEquivalent:(NSString *)charCode;\n- (void)removeItem:(NSMenuItem *)item;\n- (NSMenuItem *)itemWithTag:(NSInteger)tag;\n- (NSMenuItem *)itemAtIndex:(NSInteger)index;\n@end\n\n@interface NSMenuItem : NSObject <NSCopying, NSCoding>\n+ (NSMenuItem *)separatorItem;\n- (instancetype)initWithTitle:(NSString *)string action:(SEL)selector keyEquivalent:(NSString *)charCode;\n@property (copy) NSString *title;\n@property (getter=isHidden) BOOL hidden;\n@property (getter=isEnabled) BOOL enabled;\n@property NSInteger state;\n@property NSInteger tag;\n@property SEL action;\n@property (assign) id target;\n@property (retain) NSMenu *submenu;\n@property (assign) NSMenu *menu;\n@end\n\n@interface NSAlert : NSObject\n+ (NSAlert *)alertWithError:(NSError *)error;\n@property (copy) NSString *messageText;\n@property (copy) NSString *informativeText;\n@property NSAlertStyle alertStyle;\n@property (retain) NSImage *icon;\n@property (readonly, retain) id window;\n- (NSButton *)addButtonWithTitle:(NSString *)title;\n- (NSModalResponse)runModal;\n@end\n\n@interface NSWorkspace : NSObject\n+ (NSWorkspace *)sharedWorkspace;\n- (BOOL)openURL:(NSURL *)url;\n- (BOOL)openFile:(NSString *)fullPath;\n- (BOOL)selectFile:(NSString *)fullPath inFileViewerRootedAtPath:(NSString *)rootFullPath;\n@end\n\n@interface NSOpenGLPixelFormat : NSObject <NSCoding>\n- (instancetype)initWithAttributes:(const NSOpenGLPixelFormatAttribute *)attribs;\n- (void)getValues:(GLint *)vals forAttribute:(NSOpenGLPixelFormatAttribute)attrib forVirtualScreen:(GLint)screen;\n@property (readonly) GLint numberOfVirtualScreens;\n@property (readonly) CGLPixelFormatObj CGLPixelFormatObj;\n@end\n\n@interface NSOpenGLContext : NSObject\n+ (NSOpenGLContext *)currentContext;\n+ (void)clearCurrentContext;\n- (instancetype)initWithFormat:(NSOpenGLPixelFormat *)format shareContext:(NSOpenGLContext *)share;\n@property (assign) NSView *view;\n@property (readonly) CGLContextObj CGLContextObj;\n@property GLint currentVirtualScreen;\n- (void)makeCurrentContext;\n- (void)flushBuffer;\n- (void)update;\n- (void)clearDrawable;\n- (void)setValues:(const GLint *)vals forParameter:(NSOpenGLContextParameter)param;\n- (void)getValues:(GLint *)vals forParameter:(NSOpenGLContextParameter)param;\n@end\n\n@interface NSOpenGLView : NSView\n+ (NSOpenGLPixelFormat *)defaultPixelFormat;\n- (instancetype)initWithFrame:(NSRect)frameRect pixelFormat:(NSOpenGLPixelFormat *)format;\n@property (retain) NSOpenGLContext *openGLContext;\n@property (retain) NSOpenGLPixelFormat *pixelFormat;\n- (void)clearGLContext;\n- (void)update;\n- (void)reshape;\n- (void)prepareOpenGL;\n@end\n#endif /* __OBJC__ */\n#endif\n",
  "ApplicationServices/ApplicationServices.h": "#include <CoreFoundation/CoreFoundation.h>\n#include <CoreGraphics/CoreGraphics.h>\n",
  "AudioToolbox/AUGraph.h": "#include <AudioToolbox/AudioToolbox.h>\n",
  "AudioToolbox/AudioToolbox.h": "/* Stand-in for <AudioToolbox/AudioToolbox.h> (mac-decomp-tools, MIT): AUGraph. */\n#ifndef _DC_AUDIOTOOLBOX_H\n#define _DC_AUDIOTOOLBOX_H\n#include <AudioUnit/AudioUnit.h>\nCF_EXTERN_C_BEGIN\ntypedef struct OpaqueAUGraph *AUGraph;\ntypedef SInt32 AUNode;\nOSStatus NewAUGraph(AUGraph *outGraph);\nOSStatus DisposeAUGraph(AUGraph inGraph);\nOSStatus AUGraphAddNode(AUGraph inGraph, const AudioComponentDescription *inDescription, AUNode *outNode);\nOSStatus AUGraphRemoveNode(AUGraph inGraph, AUNode inNode);\nOSStatus AUGraphNodeInfo(AUGraph inGraph, AUNode inNode, AudioComponentDescription *outDescription, AudioUnit *outAudioUnit);\nOSStatus AUGraphOpen(AUGraph inGraph);\nOSStatus AUGraphClose(AUGraph inGraph);\nOSStatus AUGraphInitialize(AUGraph inGraph);\nOSStatus AUGraphUninitialize(AUGraph inGraph);\nOSStatus AUGraphStart(AUGraph inGraph);\nOSStatus AUGraphStop(AUGraph inGraph);\nOSStatus AUGraphIsRunning(AUGraph inGraph, Boolean *outIsRunning);\nOSStatus AUGraphConnectNodeInput(AUGraph inGraph, AUNode inSourceNode, UInt32 inSourceOutputNumber, AUNode inDestNode, UInt32 inDestInputNumber);\nOSStatus AUGraphDisconnectNodeInput(AUGraph inGraph, AUNode inDestNode, UInt32 inDestInputNumber);\nOSStatus AUGraphSetNodeInputCallback(AUGraph inGraph, AUNode inDestNode, UInt32 inDestInputNumber, const AURenderCallbackStruct *inInputCallback);\nOSStatus AUGraphUpdate(AUGraph inGraph, Boolean *outIsUpdated);\nCF_EXTERN_C_END\n#endif\n",
  "AudioUnit/AUComponent.h": "#include <AudioUnit/AudioUnit.h>\n",
  "AudioUnit/AudioUnit.h": "/* Stand-in for <AudioUnit/AudioUnit.h> (mac-decomp-tools, MIT). */\n#ifndef _DC_AUDIOUNIT_H\n#define _DC_AUDIOUNIT_H\n#include <CoreAudio/CoreAudio.h>\nCF_EXTERN_C_BEGIN\ntypedef struct OpaqueAudioComponent *AudioComponent;\ntypedef struct ComponentInstanceRecord *AudioComponentInstance;\ntypedef AudioComponentInstance AudioUnit;\ntypedef struct AudioComponentDescription { OSType componentType; OSType componentSubType; OSType componentManufacturer; UInt32 componentFlags; UInt32 componentFlagsMask; } AudioComponentDescription;\ntypedef UInt32 AudioUnitPropertyID, AudioUnitScope, AudioUnitElement, AudioUnitParameterID, AudioUnitRenderActionFlags;\ntypedef Float32 AudioUnitParameterValue;\ntypedef OSStatus (*AURenderCallback)(void *inRefCon, AudioUnitRenderActionFlags *ioActionFlags, const AudioTimeStamp *inTimeStamp, UInt32 inBusNumber, UInt32 inNumberFrames, AudioBufferList *ioData);\ntypedef struct AURenderCallbackStruct { AURenderCallback inputProc; void *inputProcRefCon; } AURenderCallbackStruct;\nenum { kAudioUnitType_Output = 'auou', kAudioUnitType_MusicDevice = 'aumu', kAudioUnitType_FormatConverter = 'aufc', kAudioUnitType_Effect = 'aufx', kAudioUnitType_Mixer = 'aumx', kAudioUnitType_Generator = 'augn' };\nenum { kAudioUnitSubType_GenericOutput = 'genr', kAudioUnitSubType_HALOutput = 'ahal', kAudioUnitSubType_DefaultOutput = 'def ', kAudioUnitSubType_SystemOutput = 'sys ',\n       kAudioUnitSubType_AUConverter = 'conv', kAudioUnitSubType_MultiChannelMixer = 'mcmx', kAudioUnitSubType_StereoMixer = 'smxr', kAudioUnitSubType_MatrixMixer = 'mxmx' };\nenum { kAudioUnitManufacturer_Apple = 'appl' };\nenum { kAudioUnitScope_Global = 0, kAudioUnitScope_Input = 1, kAudioUnitScope_Output = 2, kAudioUnitScope_Group = 3, kAudioUnitScope_Part = 4 };\nenum { kAudioUnitProperty_ClassInfo = 0, kAudioUnitProperty_MakeConnection = 1, kAudioUnitProperty_SampleRate = 2, kAudioUnitProperty_ParameterList = 3,\n       kAudioUnitProperty_StreamFormat = 8, kAudioUnitProperty_ElementCount = 11, kAudioUnitProperty_Latency = 12, kAudioUnitProperty_MaximumFramesPerSlice = 14,\n       kAudioUnitProperty_SetRenderCallback = 23, kAudioUnitProperty_AudioChannelLayout = 19, kAudioUnitProperty_ShouldAllocateBuffer = 51 };\nenum { kAudioOutputUnitProperty_CurrentDevice = 2000, kAudioOutputUnitProperty_IsRunning = 2001, kAudioOutputUnitProperty_ChannelMap = 2002, kAudioOutputUnitProperty_EnableIO = 2003 };\nenum { kMultiChannelMixerParam_Volume = 0, kMultiChannelMixerParam_Enable = 1, kMultiChannelMixerParam_Pan = 2, kStereoMixerParam_Volume = 0, kStereoMixerParam_Pan = 1, kHALOutputParam_Volume = 14 };\nenum { kAudioUnitRenderAction_PreRender = (1U << 2), kAudioUnitRenderAction_PostRender = (1U << 3), kAudioUnitRenderAction_OutputIsSilence = (1U << 4) };\nAudioComponent AudioComponentFindNext(AudioComponent inComponent, const AudioComponentDescription *inDesc);\nOSStatus AudioComponentInstanceNew(AudioComponent inComponent, AudioComponentInstance *outInstance);\nOSStatus AudioComponentInstanceDispose(AudioComponentInstance inInstance);\nOSStatus AudioUnitInitialize(AudioUnit inUnit);\nOSStatus AudioUnitUninitialize(AudioUnit inUnit);\nOSStatus AudioUnitGetPropertyInfo(AudioUnit inUnit, AudioUnitPropertyID inID, AudioUnitScope inScope, AudioUnitElement inElement, UInt32 *outDataSize, Boolean *outWritable);\nOSStatus AudioUnitGetProperty(AudioUnit inUnit, AudioUnitPropertyID inID, AudioUnitScope inScope, AudioUnitElement inElement, void *outData, UInt32 *ioDataSize);\nOSStatus AudioUnitSetProperty(AudioUnit inUnit, AudioUnitPropertyID inID, AudioUnitScope inScope, AudioUnitElement inElement, const void *inData, UInt32 inDataSize);\nOSStatus AudioUnitGetParameter(AudioUnit inUnit, AudioUnitParameterID inID, AudioUnitScope inScope, AudioUnitElement inElement, AudioUnitParameterValue *outValue);\nOSStatus AudioUnitSetParameter(AudioUnit inUnit, AudioUnitParameterID inID, AudioUnitScope inScope, AudioUnitElement inElement, AudioUnitParameterValue inValue, UInt32 inBufferOffsetInFrames);\nOSStatus AudioUnitRender(AudioUnit inUnit, AudioUnitRenderActionFlags *ioActionFlags, const AudioTimeStamp *inTimeStamp, UInt32 inOutputBusNumber, UInt32 inNumberFrames, AudioBufferList *ioData);\nOSStatus AudioOutputUnitStart(AudioUnit ci);\nOSStatus AudioOutputUnitStop(AudioUnit ci);\nCF_EXTERN_C_END\n#endif\n",
  "Carbon/Carbon.h": "/* Stand-in for <Carbon/Carbon.h> (mac-decomp-tools, MIT): keyboard layouts (TIS/UCKeyTranslate) and virtual key codes. */\n#ifndef _DC_CARBON_H\n#define _DC_CARBON_H\n#include <CoreFoundation/CoreFoundation.h>\n#include <CoreGraphics/CoreGraphics.h>\nCF_EXTERN_C_BEGIN\ntypedef struct __TISInputSource *TISInputSourceRef;\nextern const CFStringRef kTISPropertyUnicodeKeyLayoutData, kTISPropertyInputSourceID, kTISPropertyLocalizedName, kTISPropertyInputSourceLanguages;\nTISInputSourceRef TISCopyCurrentKeyboardInputSource(void);\nTISInputSourceRef TISCopyCurrentKeyboardLayoutInputSource(void);\nTISInputSourceRef TISCopyCurrentASCIICapableKeyboardLayoutInputSource(void);\nvoid *TISGetInputSourceProperty(TISInputSourceRef inputSource, CFStringRef propertyKey);\ntypedef struct UCKeyboardLayout UCKeyboardLayout;\nenum { kUCKeyActionDown = 0, kUCKeyActionUp = 1, kUCKeyActionAutoKey = 2, kUCKeyActionDisplay = 3 };\nenum { kUCKeyTranslateNoDeadKeysBit = 0, kUCKeyTranslateNoDeadKeysMask = 1 << 0 };\nOSStatus UCKeyTranslate(const UCKeyboardLayout *keyLayoutPtr, UInt16 virtualKeyCode, UInt16 keyAction, UInt32 modifierKeyState, UInt32 keyboardType,\n                        OptionBits keyTranslateOptions, UInt32 *deadKeyState, UniCharCount maxStringLength, UniCharCount *actualStringLength, UniChar unicodeString[]);\nUInt8 LMGetKbdType(void);\nenum { shiftKeyBit = 9, cmdKeyBit = 8, alphaLockBit = 10, optionKeyBit = 11, controlKeyBit = 12 };\nenum { cmdKey = 1 << 8, shiftKey = 1 << 9, alphaLock = 1 << 10, optionKey = 1 << 11, controlKey = 1 << 12 };\nenum {\n  kVK_ANSI_A = 0x00, kVK_ANSI_S = 0x01, kVK_ANSI_D = 0x02, kVK_ANSI_F = 0x03, kVK_ANSI_H = 0x04, kVK_ANSI_G = 0x05, kVK_ANSI_Z = 0x06, kVK_ANSI_X = 0x07,\n  kVK_ANSI_C = 0x08, kVK_ANSI_V = 0x09, kVK_ANSI_B = 0x0B, kVK_ANSI_Q = 0x0C, kVK_ANSI_W = 0x0D, kVK_ANSI_E = 0x0E, kVK_ANSI_R = 0x0F, kVK_ANSI_Y = 0x10,\n  kVK_ANSI_T = 0x11, kVK_ANSI_1 = 0x12, kVK_ANSI_2 = 0x13, kVK_ANSI_3 = 0x14, kVK_ANSI_4 = 0x15, kVK_ANSI_6 = 0x16, kVK_ANSI_5 = 0x17, kVK_ANSI_Equal = 0x18,\n  kVK_ANSI_9 = 0x19, kVK_ANSI_7 = 0x1A, kVK_ANSI_Minus = 0x1B, kVK_ANSI_8 = 0x1C, kVK_ANSI_0 = 0x1D, kVK_ANSI_RightBracket = 0x1E, kVK_ANSI_O = 0x1F,\n  kVK_ANSI_U = 0x20, kVK_ANSI_LeftBracket = 0x21, kVK_ANSI_I = 0x22, kVK_ANSI_P = 0x23, kVK_ANSI_L = 0x25, kVK_ANSI_J = 0x26, kVK_ANSI_Quote = 0x27,\n  kVK_ANSI_K = 0x28, kVK_ANSI_Semicolon = 0x29, kVK_ANSI_Backslash = 0x2A, kVK_ANSI_Comma = 0x2B, kVK_ANSI_Slash = 0x2C, kVK_ANSI_N = 0x2D, kVK_ANSI_M = 0x2E,\n  kVK_ANSI_Period = 0x2F, kVK_ANSI_Grave = 0x32, kVK_ANSI_KeypadDecimal = 0x41, kVK_ANSI_KeypadMultiply = 0x43, kVK_ANSI_KeypadPlus = 0x45,\n  kVK_ANSI_KeypadClear = 0x47, kVK_ANSI_KeypadDivide = 0x4B, kVK_ANSI_KeypadEnter = 0x4C, kVK_ANSI_KeypadMinus = 0x4E, kVK_ANSI_KeypadEquals = 0x51,\n  kVK_ANSI_Keypad0 = 0x52, kVK_ANSI_Keypad1 = 0x53, kVK_ANSI_Keypad2 = 0x54, kVK_ANSI_Keypad3 = 0x55, kVK_ANSI_Keypad4 = 0x56, kVK_ANSI_Keypad5 = 0x57,\n  kVK_ANSI_Keypad6 = 0x58, kVK_ANSI_Keypad7 = 0x59, kVK_ANSI_Keypad8 = 0x5B, kVK_ANSI_Keypad9 = 0x5C\n};\nenum {\n  kVK_Return = 0x24, kVK_Tab = 0x30, kVK_Space = 0x31, kVK_Delete = 0x33, kVK_Escape = 0x35, kVK_RightCommand = 0x36, kVK_Command = 0x37, kVK_Shift = 0x38,\n  kVK_CapsLock = 0x39, kVK_Option = 0x3A, kVK_Control = 0x3B, kVK_RightShift = 0x3C, kVK_RightOption = 0x3D, kVK_RightControl = 0x3E, kVK_Function = 0x3F,\n  kVK_F17 = 0x40, kVK_VolumeUp = 0x48, kVK_VolumeDown = 0x49, kVK_Mute = 0x4A, kVK_F18 = 0x4F, kVK_F19 = 0x50, kVK_F20 = 0x5A, kVK_F5 = 0x60, kVK_F6 = 0x61,\n  kVK_F7 = 0x62, kVK_F3 = 0x63, kVK_F8 = 0x64, kVK_F9 = 0x65, kVK_F11 = 0x67, kVK_F13 = 0x69, kVK_F16 = 0x6A, kVK_F14 = 0x6B, kVK_F10 = 0x6D, kVK_F12 = 0x6F,\n  kVK_F15 = 0x71, kVK_Help = 0x72, kVK_Home = 0x73, kVK_PageUp = 0x74, kVK_ForwardDelete = 0x75, kVK_F4 = 0x76, kVK_End = 0x77, kVK_F2 = 0x78,\n  kVK_PageDown = 0x79, kVK_F1 = 0x7A, kVK_LeftArrow = 0x7B, kVK_RightArrow = 0x7C, kVK_DownArrow = 0x7D, kVK_UpArrow = 0x7E\n};\nCF_EXTERN_C_END\n#endif\n",
  "Carbon/HIToolbox.h": "#include <Carbon/Carbon.h>\n",
  "Cocoa/Cocoa.h": "#include <Foundation/Foundation.h>\n#include <AppKit/AppKit.h>\n",
  "CoreAudio/CoreAudio.h": "/* Stand-in for <CoreAudio/CoreAudio.h> (mac-decomp-tools, MIT): HAL property access and the stream/buffer types. */\n#ifndef _DC_COREAUDIO_H\n#define _DC_COREAUDIO_H\n#include <CoreFoundation/CoreFoundation.h>\nCF_EXTERN_C_BEGIN\ntypedef UInt32 AudioObjectID, AudioDeviceID, AudioObjectPropertySelector, AudioObjectPropertyScope, AudioObjectPropertyElement, AudioFormatID, AudioFormatFlags;\ntypedef struct AudioObjectPropertyAddress { AudioObjectPropertySelector mSelector; AudioObjectPropertyScope mScope; AudioObjectPropertyElement mElement; } AudioObjectPropertyAddress;\nstruct AudioStreamBasicDescription { Float64 mSampleRate; AudioFormatID mFormatID; AudioFormatFlags mFormatFlags; UInt32 mBytesPerPacket; UInt32 mFramesPerPacket; UInt32 mBytesPerFrame; UInt32 mChannelsPerFrame; UInt32 mBitsPerChannel; UInt32 mReserved; };\ntypedef struct AudioStreamBasicDescription AudioStreamBasicDescription;\nstruct AudioBuffer { UInt32 mNumberChannels; UInt32 mDataByteSize; void *mData; };\ntypedef struct AudioBuffer AudioBuffer;\nstruct AudioBufferList { UInt32 mNumberBuffers; AudioBuffer mBuffers[1]; };\ntypedef struct AudioBufferList AudioBufferList;\nstruct SMPTETime { SInt16 mSubframes; SInt16 mSubframeDivisor; UInt32 mCounter; UInt32 mType; UInt32 mFlags; SInt16 mHours; SInt16 mMinutes; SInt16 mSeconds; SInt16 mFrames; };\ntypedef struct SMPTETime SMPTETime;\nstruct AudioTimeStamp { Float64 mSampleTime; UInt64 mHostTime; Float64 mRateScalar; UInt64 mWordClockTime; SMPTETime mSMPTETime; UInt32 mFlags; UInt32 mReserved; };\ntypedef struct AudioTimeStamp AudioTimeStamp;\nenum { kAudioFormatLinearPCM = 'lpcm' };\nenum { kAudioFormatFlagIsFloat = (1U << 0), kAudioFormatFlagIsBigEndian = (1U << 1), kAudioFormatFlagIsSignedInteger = (1U << 2), kAudioFormatFlagIsPacked = (1U << 3),\n       kAudioFormatFlagIsAlignedHigh = (1U << 4), kAudioFormatFlagIsNonInterleaved = (1U << 5), kAudioFormatFlagIsNonMixable = (1U << 6),\n       kAudioFormatFlagsNativeEndian = 0, kAudioFormatFlagsNativeFloatPacked = kAudioFormatFlagIsFloat | kAudioFormatFlagsNativeEndian | kAudioFormatFlagIsPacked,\n       kLinearPCMFormatFlagIsFloat = kAudioFormatFlagIsFloat, kLinearPCMFormatFlagIsSignedInteger = kAudioFormatFlagIsSignedInteger, kLinearPCMFormatFlagIsPacked = kAudioFormatFlagIsPacked,\n       kLinearPCMFormatFlagIsNonInterleaved = kAudioFormatFlagIsNonInterleaved };\nenum { kAudioObjectUnknown = 0, kAudioObjectSystemObject = 1 };\nenum { kAudioObjectPropertyScopeGlobal = 'glob', kAudioObjectPropertyScopeInput = 'inpt', kAudioObjectPropertyScopeOutput = 'outp', kAudioObjectPropertyScopePlayThrough = 'ptru',\n       kAudioObjectPropertyElementMaster = 0, kAudioObjectPropertyName = 'lnam', kAudioObjectPropertyManufacturer = 'lmak' };\nenum { kAudioHardwarePropertyDevices = 'dev#', kAudioHardwarePropertyDefaultInputDevice = 'dIn ', kAudioHardwarePropertyDefaultOutputDevice = 'dOut',\n       kAudioHardwarePropertyDefaultSystemOutputDevice = 'sOut' };\nenum { kAudioDevicePropertyDeviceUID = 'uid ', kAudioDevicePropertyStreamConfiguration = 'slay', kAudioDevicePropertyNominalSampleRate = 'nsrt',\n       kAudioDevicePropertyBufferFrameSize = 'fsiz', kAudioDevicePropertyBufferFrameSizeRange = 'fsz#', kAudioDevicePropertyDeviceNameCFString = 'lnam',\n       kAudioDevicePropertyStreams = 'stm#', kAudioDevicePropertyLatency = 'ltnc', kAudioDevicePropertyVolumeScalar = 'volm', kAudioDevicePropertyMute = 'mute',\n       kAudioDevicePropertyPreferredChannelsForStereo = 'dch2', kAudioDevicePropertyPreferredChannelLayout = 'srnd', kAudioDevicePropertyDeviceIsAlive = 'livn',\n       kAudioDevicePropertyTransportType = 'tran' };\ntypedef OSStatus (*AudioObjectPropertyListenerProc)(AudioObjectID inObjectID, UInt32 inNumberAddresses, const AudioObjectPropertyAddress *inAddresses, void *inClientData);\nBoolean AudioObjectHasProperty(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress);\nOSStatus AudioObjectGetPropertyDataSize(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 *outDataSize);\nOSStatus AudioObjectGetPropertyData(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 *ioDataSize, void *outData);\nOSStatus AudioObjectSetPropertyData(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 inDataSize, const void *inData);\nOSStatus AudioObjectAddPropertyListener(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, AudioObjectPropertyListenerProc inListener, void *inClientData);\nOSStatus AudioObjectRemovePropertyListener(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, AudioObjectPropertyListenerProc inListener, void *inClientData);\nCF_EXTERN_C_END\n#endif\n",
  "CoreAudio/CoreAudioTypes.h": "#include <CoreAudio/CoreAudio.h>\n",
  "CoreFoundation/CoreFoundation.h": `/* Stand-in for <CoreFoundation/CoreFoundation.h> (mac-decomp-tools, MIT): the parts of CoreFoundation the
 * game uses, with Apple's types and calling signatures. Add missing declarations in a project header. */
#ifndef _DC_COREFOUNDATION_H
#define _DC_COREFOUNDATION_H
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdarg.h>
#include <TargetConditionals.h>
#include <Availability.h>
#include <AvailabilityMacros.h>
#include <MacTypes.h>
#ifdef __cplusplus
#define CF_EXTERN_C_BEGIN extern "C" {
#define CF_EXTERN_C_END }
#else
#define CF_EXTERN_C_BEGIN
#define CF_EXTERN_C_END
#endif
#define CF_EXPORT extern
#define CF_INLINE static __inline__ __attribute__((always_inline))
#define CF_ENUM(_type, _name) enum _name : _type _name; enum _name : _type
#define CF_OPTIONS(_type, _name) enum _name : _type _name; enum _name : _type
#define CF_RETURNS_RETAINED __attribute__((cf_returns_retained))
#define CF_RETURNS_NOT_RETAINED __attribute__((cf_returns_not_retained))
#define CF_BRIDGED_TYPE(T)
#define CF_BRIDGED_MUTABLE_TYPE(T)
CF_EXTERN_C_BEGIN
typedef unsigned long CFTypeID;
typedef unsigned long CFOptionFlags;
typedef unsigned long CFHashCode;
typedef signed long CFIndex;
typedef const void *CFTypeRef;
typedef const struct __CFString *CFStringRef;
typedef struct __CFString *CFMutableStringRef;
typedef const struct __CFAllocator *CFAllocatorRef;
typedef const struct __CFArray *CFArrayRef;
typedef struct __CFArray *CFMutableArrayRef;
typedef const struct __CFDictionary *CFDictionaryRef;
typedef struct __CFDictionary *CFMutableDictionaryRef;
typedef const struct __CFData *CFDataRef;
typedef struct __CFData *CFMutableDataRef;
typedef const struct __CFNumber *CFNumberRef;
typedef const struct __CFBoolean *CFBooleanRef;
typedef const struct __CFURL *CFURLRef;
typedef struct __CFBundle *CFBundleRef;
typedef const struct __CFLocale *CFLocaleRef;
typedef struct __CFRunLoop *CFRunLoopRef;
typedef struct __CFRunLoopTimer *CFRunLoopTimerRef;
typedef struct __CFUUID *CFUUIDRef;
typedef const struct __CFUUID *CFUUIDConstRef;
typedef const struct __CFDate *CFDateRef;
typedef const struct __CFError *CFErrorRef;
typedef const struct __CFCharacterSet *CFCharacterSetRef;
typedef struct __CFUserNotification *CFUserNotificationRef;
typedef double CFTimeInterval;
typedef CFTimeInterval CFAbsoluteTime;
typedef UInt32 CFStringEncoding;
typedef struct { CFIndex location; CFIndex length; } CFRange;
CF_INLINE CFRange CFRangeMake(CFIndex loc, CFIndex len) { CFRange r; r.location = loc; r.length = len; return r; }
typedef CF_ENUM(CFIndex, CFComparisonResult) { kCFCompareLessThan = -1, kCFCompareEqualTo = 0, kCFCompareGreaterThan = 1 };
enum { kCFNotFound = -1 };
enum {
  kCFStringEncodingMacRoman = 0, kCFStringEncodingWindowsLatin1 = 0x0500, kCFStringEncodingISOLatin1 = 0x0201,
  kCFStringEncodingNextStepLatin = 0x0B01, kCFStringEncodingASCII = 0x0600, kCFStringEncodingUnicode = 0x0100,
  kCFStringEncodingUTF8 = 0x08000100, kCFStringEncodingNonLossyASCII = 0x0BFF, kCFStringEncodingUTF16 = 0x0100,
  kCFStringEncodingUTF16BE = 0x10000100, kCFStringEncodingUTF16LE = 0x14000100, kCFStringEncodingUTF32 = 0x0c000100,
  kCFStringEncodingUTF32BE = 0x18000100, kCFStringEncodingUTF32LE = 0x1c000100
};
enum { kCFStringEncodingInvalidId = 0xffffffffU };
typedef CF_OPTIONS(CFOptionFlags, CFStringCompareFlags) { kCFCompareCaseInsensitive = 1, kCFCompareBackwards = 4, kCFCompareAnchored = 8, kCFCompareNonliteral = 16, kCFCompareLocalized = 32, kCFCompareNumerically = 64 };
typedef CF_ENUM(CFIndex, CFNumberType) { kCFNumberSInt8Type = 1, kCFNumberSInt16Type = 2, kCFNumberSInt32Type = 3, kCFNumberSInt64Type = 4, kCFNumberFloat32Type = 5, kCFNumberFloat64Type = 6, kCFNumberCharType = 7, kCFNumberShortType = 8, kCFNumberIntType = 9, kCFNumberLongType = 10, kCFNumberLongLongType = 11, kCFNumberFloatType = 12, kCFNumberDoubleType = 13, kCFNumberCFIndexType = 14, kCFNumberNSIntegerType = 15, kCFNumberCGFloatType = 16 };
enum { kCFURLPOSIXPathStyle = 0, kCFURLHFSPathStyle = 1, kCFURLWindowsPathStyle = 2 };
typedef CFIndex CFURLPathStyle;
enum {
  kCFUserNotificationStopAlertLevel = 0, kCFUserNotificationNoteAlertLevel = 1, kCFUserNotificationCautionAlertLevel = 2, kCFUserNotificationPlainAlertLevel = 3,
  kCFUserNotificationDefaultResponse = 0, kCFUserNotificationAlternateResponse = 1, kCFUserNotificationOtherResponse = 2, kCFUserNotificationCancelResponse = 3,
  kCFUserNotificationNoDefaultButtonFlag = (1UL << 5), kCFUserNotificationUseRadioButtonsFlag = (1UL << 6)
};

extern const CFAllocatorRef kCFAllocatorDefault, kCFAllocatorSystemDefault, kCFAllocatorMalloc, kCFAllocatorNull;
extern const CFBooleanRef kCFBooleanTrue, kCFBooleanFalse;
extern const double kCFCoreFoundationVersionNumber;
extern const CFStringRef kCFLocaleIdentifier, kCFLocaleLanguageCode, kCFLocaleCountryCode;
extern const CFStringRef kCFBundleVersionKey, kCFBundleIdentifierKey, kCFBundleNameKey, kCFBundleExecutableKey, kCFBundleInfoDictionaryVersionKey;

#define CFSTR(cStr) ((CFStringRef)__builtin___CFStringMakeConstantString("" cStr ""))

CFTypeRef CFRetain(CFTypeRef cf);
void CFRelease(CFTypeRef cf);
CFTypeRef CFAutorelease(CFTypeRef arg);
CFIndex CFGetRetainCount(CFTypeRef cf);
Boolean CFEqual(CFTypeRef cf1, CFTypeRef cf2);
CFHashCode CFHash(CFTypeRef cf);
CFTypeID CFGetTypeID(CFTypeRef cf);
CFStringRef CFCopyDescription(CFTypeRef cf);
void CFShow(CFTypeRef obj);
CFTypeID CFStringGetTypeID(void);

CFStringRef CFStringCreateWithCString(CFAllocatorRef alloc, const char *cStr, CFStringEncoding encoding);
CFStringRef CFStringCreateWithBytes(CFAllocatorRef alloc, const UInt8 *bytes, CFIndex numBytes, CFStringEncoding encoding, Boolean isExternalRepresentation);
CFStringRef CFStringCreateWithCharacters(CFAllocatorRef alloc, const UniChar *chars, CFIndex numChars);
CFStringRef CFStringCreateWithFormat(CFAllocatorRef alloc, CFDictionaryRef formatOptions, CFStringRef format, ...);
CFStringRef CFStringCreateCopy(CFAllocatorRef alloc, CFStringRef theString);
CFMutableStringRef CFStringCreateMutable(CFAllocatorRef alloc, CFIndex maxLength);
CFIndex CFStringGetLength(CFStringRef theString);
UniChar CFStringGetCharacterAtIndex(CFStringRef theString, CFIndex idx);
void CFStringGetCharacters(CFStringRef theString, CFRange range, UniChar *buffer);
Boolean CFStringGetCString(CFStringRef theString, char *buffer, CFIndex bufferSize, CFStringEncoding encoding);
const char *CFStringGetCStringPtr(CFStringRef theString, CFStringEncoding encoding);
const UniChar *CFStringGetCharactersPtr(CFStringRef theString);
CFIndex CFStringGetBytes(CFStringRef theString, CFRange range, CFStringEncoding encoding, UInt8 lossByte, Boolean isExternalRepresentation, UInt8 *buffer, CFIndex maxBufLen, CFIndex *usedBufLen);
CFIndex CFStringGetMaximumSizeForEncoding(CFIndex length, CFStringEncoding encoding);
CFComparisonResult CFStringCompare(CFStringRef theString1, CFStringRef theString2, CFStringCompareFlags compareOptions);
void CFStringAppend(CFMutableStringRef theString, CFStringRef appendedString);
void CFStringAppendCString(CFMutableStringRef theString, const char *cStr, CFStringEncoding encoding);

CFTypeID CFDataGetTypeID(void);
CFDataRef CFDataCreate(CFAllocatorRef allocator, const UInt8 *bytes, CFIndex length);
CFIndex CFDataGetLength(CFDataRef theData);
const UInt8 *CFDataGetBytePtr(CFDataRef theData);

CFIndex CFArrayGetCount(CFArrayRef theArray);
const void *CFArrayGetValueAtIndex(CFArrayRef theArray, CFIndex idx);
const void *CFDictionaryGetValue(CFDictionaryRef theDict, const void *key);
CFIndex CFDictionaryGetCount(CFDictionaryRef theDict);

CFNumberRef CFNumberCreate(CFAllocatorRef allocator, CFNumberType theType, const void *valuePtr);
Boolean CFNumberGetValue(CFNumberRef number, CFNumberType theType, void *valuePtr);
Boolean CFBooleanGetValue(CFBooleanRef boolean);

CFAbsoluteTime CFAbsoluteTimeGetCurrent(void);

CFBundleRef CFBundleGetMainBundle(void);
CFBundleRef CFBundleGetBundleWithIdentifier(CFStringRef bundleID);
UInt32 CFBundleGetVersionNumber(CFBundleRef bundle);
CFTypeRef CFBundleGetValueForInfoDictionaryKey(CFBundleRef bundle, CFStringRef key);
CFDictionaryRef CFBundleGetInfoDictionary(CFBundleRef bundle);
CFURLRef CFBundleCopyBundleURL(CFBundleRef bundle);
CFURLRef CFBundleCopyResourcesDirectoryURL(CFBundleRef bundle);
CFURLRef CFBundleCopyExecutableURL(CFBundleRef bundle);
CFURLRef CFBundleCopyResourceURL(CFBundleRef bundle, CFStringRef resourceName, CFStringRef resourceType, CFStringRef subDirName);

CFURLRef CFURLCreateWithFileSystemPath(CFAllocatorRef allocator, CFStringRef filePath, CFURLPathStyle pathStyle, Boolean isDirectory);
CFURLRef CFURLCreateWithString(CFAllocatorRef allocator, CFStringRef URLString, CFURLRef baseURL);
Boolean CFURLGetFileSystemRepresentation(CFURLRef url, Boolean resolveAgainstBase, UInt8 *buffer, CFIndex maxBufLen);
CFStringRef CFURLCopyFileSystemPath(CFURLRef anURL, CFURLPathStyle pathStyle);

CFLocaleRef CFLocaleCopyCurrent(void);
CFStringRef CFLocaleGetIdentifier(CFLocaleRef locale);
CFTypeRef CFLocaleGetValue(CFLocaleRef locale, CFStringRef key);
CFArrayRef CFLocaleCopyPreferredLanguages(void);

CFRunLoopRef CFRunLoopGetCurrent(void);
CFRunLoopRef CFRunLoopGetMain(void);
extern const CFStringRef kCFRunLoopDefaultMode, kCFRunLoopCommonModes;

SInt32 CFUserNotificationDisplayNotice(CFTimeInterval timeout, CFOptionFlags flags, CFURLRef iconURL, CFURLRef soundURL, CFURLRef localizationURL, CFStringRef alertHeader, CFStringRef alertMessage, CFStringRef defaultButtonTitle);
SInt32 CFUserNotificationDisplayAlert(CFTimeInterval timeout, CFOptionFlags flags, CFURLRef iconURL, CFURLRef soundURL, CFURLRef localizationURL, CFStringRef alertHeader, CFStringRef alertMessage, CFStringRef defaultButtonTitle, CFStringRef alternateButtonTitle, CFStringRef otherButtonTitle, CFOptionFlags *responseFlags);

CF_EXTERN_C_END
#endif
`,
  "CoreGraphics/CoreGraphics.h": "/* Stand-in for <CoreGraphics/CoreGraphics.h> (mac-decomp-tools, MIT): geometry, displays, events used by the game. */\n#ifndef _DC_COREGRAPHICS_H\n#define _DC_COREGRAPHICS_H\n#include <CoreFoundation/CoreFoundation.h>\n#include <mach/boolean.h>\nCF_EXTERN_C_BEGIN\ntypedef double CGFloat;\n#define CGFLOAT_IS_DOUBLE 1\n#define CGFLOAT_DEFINED 1\nstruct CGPoint { CGFloat x; CGFloat y; };\ntypedef struct CGPoint CGPoint;\nstruct CGSize { CGFloat width; CGFloat height; };\ntypedef struct CGSize CGSize;\nstruct CGVector { CGFloat dx; CGFloat dy; };\ntypedef struct CGVector CGVector;\nstruct CGRect { CGPoint origin; CGSize size; };\ntypedef struct CGRect CGRect;\nstruct CGAffineTransform { CGFloat a, b, c, d, tx, ty; };\ntypedef struct CGAffineTransform CGAffineTransform;\nextern const CGPoint CGPointZero; extern const CGSize CGSizeZero; extern const CGRect CGRectZero, CGRectNull, CGRectInfinite;\nCF_INLINE CGPoint CGPointMake(CGFloat x, CGFloat y) { CGPoint p; p.x = x; p.y = y; return p; }\nCF_INLINE CGSize CGSizeMake(CGFloat w, CGFloat h) { CGSize s; s.width = w; s.height = h; return s; }\nCF_INLINE CGRect CGRectMake(CGFloat x, CGFloat y, CGFloat w, CGFloat h) { CGRect r; r.origin.x = x; r.origin.y = y; r.size.width = w; r.size.height = h; return r; }\nCGFloat CGRectGetMinX(CGRect rect); CGFloat CGRectGetMidX(CGRect rect); CGFloat CGRectGetMaxX(CGRect rect);\nCGFloat CGRectGetMinY(CGRect rect); CGFloat CGRectGetMidY(CGRect rect); CGFloat CGRectGetMaxY(CGRect rect);\nCGFloat CGRectGetWidth(CGRect rect); CGFloat CGRectGetHeight(CGRect rect);\nbool CGRectEqualToRect(CGRect a, CGRect b); bool CGRectContainsPoint(CGRect rect, CGPoint point); bool CGRectIsEmpty(CGRect rect);\nCGRect CGRectInset(CGRect rect, CGFloat dx, CGFloat dy); CGRect CGRectIntersection(CGRect a, CGRect b); CGRect CGRectUnion(CGRect a, CGRect b);\n\ntypedef int32_t CGError;\nenum { kCGErrorSuccess = 0, kCGErrorFailure = 1000, kCGErrorIllegalArgument = 1001 };\ntypedef uint32_t CGDirectDisplayID;\ntypedef uint32_t CGOpenGLDisplayMask;\ntypedef uint32_t CGDisplayCount;\ntypedef struct CGDisplayMode *CGDisplayModeRef;\ntypedef struct CGColorSpace *CGColorSpaceRef;\ntypedef struct CGColor *CGColorRef;\ntypedef struct CGContext *CGContextRef;\ntypedef struct CGImage *CGImageRef;\ntypedef struct __CGEvent *CGEventRef;\ntypedef struct __CGEventSource *CGEventSourceRef;\n#define kCGNullDirectDisplay ((CGDirectDisplayID)0)\nCGDirectDisplayID CGMainDisplayID(void);\nCGRect CGDisplayBounds(CGDirectDisplayID display);\nsize_t CGDisplayPixelsWide(CGDirectDisplayID display);\nsize_t CGDisplayPixelsHigh(CGDirectDisplayID display);\nCGOpenGLDisplayMask CGDisplayIDToOpenGLDisplayMask(CGDirectDisplayID display);\nCGDirectDisplayID CGOpenGLDisplayMaskToDisplayID(CGOpenGLDisplayMask mask);\nCGError CGGetActiveDisplayList(uint32_t maxDisplays, CGDirectDisplayID *activeDisplays, uint32_t *displayCount);\nCGDisplayModeRef CGDisplayCopyDisplayMode(CGDirectDisplayID display);\ndouble CGDisplayModeGetRefreshRate(CGDisplayModeRef mode);\nvoid CGDisplayModeRelease(CGDisplayModeRef mode);\nCGError CGAssociateMouseAndMouseCursorPosition(boolean_t connected);\nCGError CGWarpMouseCursorPosition(CGPoint newCursorPosition);\nCGError CGDisplayHideCursor(CGDirectDisplayID display);\nCGError CGDisplayShowCursor(CGDirectDisplayID display);\nCGError CGDisplayMoveCursorToPoint(CGDirectDisplayID display, CGPoint point);\nvoid CGGetLastMouseDelta(int32_t *deltaX, int32_t *deltaY);\nCGEventRef CGEventCreate(CGEventSourceRef source);\nCGPoint CGEventGetLocation(CGEventRef event);\nCF_EXTERN_C_END\n#endif\n",
  "CoreServices/CoreServices.h": "#include <CoreFoundation/CoreFoundation.h>\n#include <Carbon/Carbon.h>\n",
  "Foundation/Foundation.h": "/* Stand-in for <Foundation/Foundation.h> (mac-decomp-tools, MIT): the Foundation classes, functions and constants\n * the game uses, with Apple's method signatures (return and argument types decide how a message is sent).\n * Anything missing: declare it in a project header (a category on the class, or the function). */\n#ifndef _DC_FOUNDATION_H\n#define _DC_FOUNDATION_H\n#include <CoreFoundation/CoreFoundation.h>\n#include <CoreGraphics/CoreGraphics.h>\n#include <Foundation/NSObjCRuntime.h>\n#include <objc/message.h>\n#include <objc/NSObject.h>\n#include <dispatch/dispatch.h>\n\ntypedef struct _NSZone NSZone;\ntypedef unsigned short unichar;\ntypedef double NSTimeInterval;\ntypedef struct _NSRange { NSUInteger location; NSUInteger length; } NSRange;\nNS_INLINE NSRange NSMakeRange(NSUInteger loc, NSUInteger len) { NSRange r; r.location = loc; r.length = len; return r; }\ntypedef CGPoint NSPoint; typedef CGSize NSSize; typedef CGRect NSRect;\ntypedef NSPoint *NSPointPointer; typedef NSSize *NSSizePointer; typedef NSRect *NSRectPointer;\nNS_INLINE NSPoint NSMakePoint(CGFloat x, CGFloat y) { NSPoint p; p.x = x; p.y = y; return p; }\nNS_INLINE NSSize NSMakeSize(CGFloat w, CGFloat h) { NSSize s; s.width = w; s.height = h; return s; }\nNS_INLINE NSRect NSMakeRect(CGFloat x, CGFloat y, CGFloat w, CGFloat h) { NSRect r; r.origin.x = x; r.origin.y = y; r.size.width = w; r.size.height = h; return r; }\nNS_INLINE CGFloat NSWidth(NSRect r) { return r.size.width; }\nNS_INLINE CGFloat NSHeight(NSRect r) { return r.size.height; }\nNS_INLINE CGFloat NSMinX(NSRect r) { return r.origin.x; }\nNS_INLINE CGFloat NSMinY(NSRect r) { return r.origin.y; }\nNS_INLINE CGFloat NSMaxX(NSRect r) { return r.origin.x + r.size.width; }\nNS_INLINE CGFloat NSMaxY(NSRect r) { return r.origin.y + r.size.height; }\nNS_INLINE CGFloat NSMidX(NSRect r) { return r.origin.x + r.size.width * (CGFloat)0.5; }\nNS_INLINE CGFloat NSMidY(NSRect r) { return r.origin.y + r.size.height * (CGFloat)0.5; }\nFOUNDATION_EXPORT const NSRect NSZeroRect; FOUNDATION_EXPORT const NSPoint NSZeroPoint; FOUNDATION_EXPORT const NSSize NSZeroSize;\nFOUNDATION_EXPORT BOOL NSPointInRect(NSPoint aPoint, NSRect aRect);\nFOUNDATION_EXPORT BOOL NSEqualRects(NSRect aRect, NSRect bRect);\n\ntypedef NSUInteger NSStringEncoding;\nenum {\n  NSASCIIStringEncoding = 1, NSNEXTSTEPStringEncoding = 2, NSJapaneseEUCStringEncoding = 3, NSUTF8StringEncoding = 4,\n  NSISOLatin1StringEncoding = 5, NSNonLossyASCIIStringEncoding = 7, NSShiftJISStringEncoding = 8, NSWindowsCP1252StringEncoding = 12,\n  NSMacOSRomanStringEncoding = 30, NSUnicodeStringEncoding = 10, NSUTF16StringEncoding = NSUnicodeStringEncoding,\n  NSUTF16BigEndianStringEncoding = 0x90000100, NSUTF16LittleEndianStringEncoding = 0x94000100,\n  NSUTF32StringEncoding = 0x8c000100, NSUTF32BigEndianStringEncoding = 0x98000100, NSUTF32LittleEndianStringEncoding = 0x9c000100\n};\ntypedef NS_OPTIONS(NSUInteger, NSStringCompareOptions) { NSCaseInsensitiveSearch = 1, NSLiteralSearch = 2, NSBackwardsSearch = 4, NSAnchoredSearch = 8, NSNumericSearch = 64 };\ntypedef NS_ENUM(NSUInteger, NSSearchPathDirectory) {\n  NSApplicationDirectory = 1, NSDemoApplicationDirectory, NSDeveloperApplicationDirectory, NSAdminApplicationDirectory, NSLibraryDirectory,\n  NSDeveloperDirectory, NSUserDirectory, NSDocumentationDirectory, NSDocumentDirectory, NSCoreServiceDirectory, NSAutosavedInformationDirectory = 11,\n  NSDesktopDirectory = 12, NSCachesDirectory = 13, NSApplicationSupportDirectory = 14, NSDownloadsDirectory = 15, NSInputMethodsDirectory = 16,\n  NSMoviesDirectory = 17, NSMusicDirectory = 18, NSPicturesDirectory = 19, NSItemReplacementDirectory = 99, NSAllApplicationsDirectory = 100, NSAllLibrariesDirectory = 101\n};\ntypedef NS_OPTIONS(NSUInteger, NSSearchPathDomainMask) { NSUserDomainMask = 1, NSLocalDomainMask = 2, NSNetworkDomainMask = 4, NSSystemDomainMask = 8, NSAllDomainsMask = 0x0ffff };\n\n#ifdef __OBJC__\n@class NSString, NSArray, NSMutableArray, NSDictionary, NSMutableDictionary, NSData, NSURL, NSError, NSDate, NSEnumerator, NSRunLoop, NSTimer, NSNumber, NSCoder, NSInvocation, NSMethodSignature, NSAutoreleasePool, NSException, NSNotification, NSThread;\n\n@protocol NSCopying - (id)copyWithZone:(NSZone *)zone; @end\n@protocol NSMutableCopying - (id)mutableCopyWithZone:(NSZone *)zone; @end\n@protocol NSCoding - (void)encodeWithCoder:(NSCoder *)aCoder; - (id)initWithCoder:(NSCoder *)aDecoder; @end\n@protocol NSFastEnumeration @end\n\n@interface NSString : NSObject <NSCopying, NSMutableCopying>\n@property (readonly) NSUInteger length;\n- (unichar)characterAtIndex:(NSUInteger)index;\n+ (instancetype)string;\n+ (instancetype)stringWithString:(NSString *)string;\n+ (instancetype)stringWithFormat:(NSString *)format, ... NS_FORMAT_FUNCTION(1,2);\n+ (instancetype)stringWithUTF8String:(const char *)nullTerminatedCString;\n+ (instancetype)stringWithCString:(const char *)cString encoding:(NSStringEncoding)enc;\n+ (instancetype)stringWithCharacters:(const unichar *)characters length:(NSUInteger)length;\n+ (instancetype)stringWithContentsOfFile:(NSString *)path encoding:(NSStringEncoding)enc error:(NSError **)error;\n- (instancetype)initWithFormat:(NSString *)format, ... NS_FORMAT_FUNCTION(1,2);\n- (instancetype)initWithFormat:(NSString *)format arguments:(va_list)argList NS_FORMAT_FUNCTION(1,0);\n- (instancetype)initWithUTF8String:(const char *)nullTerminatedCString;\n- (instancetype)initWithCString:(const char *)nullTerminatedCString encoding:(NSStringEncoding)encoding;\n- (instancetype)initWithBytes:(const void *)bytes length:(NSUInteger)len encoding:(NSStringEncoding)encoding;\n- (instancetype)initWithData:(NSData *)data encoding:(NSStringEncoding)encoding;\n- (instancetype)initWithString:(NSString *)aString;\n@property (readonly) const char *UTF8String;\n- (const char *)cStringUsingEncoding:(NSStringEncoding)encoding;\n- (BOOL)getCString:(char *)buffer maxLength:(NSUInteger)maxBufferCount encoding:(NSStringEncoding)encoding;\n- (NSUInteger)lengthOfBytesUsingEncoding:(NSStringEncoding)enc;\n- (NSUInteger)maximumLengthOfBytesUsingEncoding:(NSStringEncoding)enc;\n- (BOOL)isEqualToString:(NSString *)aString;\n- (BOOL)hasPrefix:(NSString *)str;\n- (BOOL)hasSuffix:(NSString *)str;\n- (NSComparisonResult)compare:(NSString *)string;\n- (NSComparisonResult)caseInsensitiveCompare:(NSString *)string;\n- (NSRange)rangeOfString:(NSString *)searchString;\n- (NSString *)substringFromIndex:(NSUInteger)from;\n- (NSString *)substringToIndex:(NSUInteger)to;\n- (NSString *)substringWithRange:(NSRange)range;\n- (NSString *)stringByAppendingString:(NSString *)aString;\n- (NSString *)stringByAppendingFormat:(NSString *)format, ... NS_FORMAT_FUNCTION(1,2);\n- (NSString *)stringByAppendingPathComponent:(NSString *)str;\n- (NSString *)stringByDeletingLastPathComponent;\n- (NSString *)lastPathComponent;\n- (NSString *)pathExtension;\n- (NSString *)stringByExpandingTildeInPath;\n- (NSString *)stringByReplacingOccurrencesOfString:(NSString *)target withString:(NSString *)replacement;\n- (NSArray *)componentsSeparatedByString:(NSString *)separator;\n- (NSString *)lowercaseString;\n- (NSString *)uppercaseString;\n- (int)intValue;\n- (NSInteger)integerValue;\n- (long long)longLongValue;\n- (float)floatValue;\n- (double)doubleValue;\n- (BOOL)boolValue;\n- (NSData *)dataUsingEncoding:(NSStringEncoding)encoding;\n- (const char *)fileSystemRepresentation;\n- (BOOL)writeToFile:(NSString *)path atomically:(BOOL)useAuxiliaryFile encoding:(NSStringEncoding)enc error:(NSError **)error;\n@end\n\n@interface NSMutableString : NSString\n+ (instancetype)stringWithCapacity:(NSUInteger)capacity;\n- (void)appendString:(NSString *)aString;\n- (void)appendFormat:(NSString *)format, ... NS_FORMAT_FUNCTION(1,2);\n- (void)setString:(NSString *)aString;\n@end\n\n@interface NSEnumerator : NSObject <NSFastEnumeration>\n- (id)nextObject;\n@property (readonly, copy) NSArray *allObjects;\n@end\n\n@interface NSArray : NSObject <NSCopying, NSMutableCopying, NSFastEnumeration>\n@property (readonly) NSUInteger count;\n- (id)objectAtIndex:(NSUInteger)index;\n- (id)objectAtIndexedSubscript:(NSUInteger)idx;\n+ (instancetype)array;\n+ (instancetype)arrayWithObject:(id)anObject;\n+ (instancetype)arrayWithObjects:(id)firstObj, ... NS_REQUIRES_NIL_TERMINATION;\n+ (instancetype)arrayWithObjects:(const id [])objects count:(NSUInteger)cnt;\n+ (instancetype)arrayWithArray:(NSArray *)array;\n- (instancetype)initWithObjects:(const id [])objects count:(NSUInteger)cnt;\n@property (readonly) id firstObject;\n@property (readonly) id lastObject;\n- (BOOL)containsObject:(id)anObject;\n- (NSUInteger)indexOfObject:(id)anObject;\n- (NSEnumerator *)objectEnumerator;\n- (NSString *)componentsJoinedByString:(NSString *)separator;\n- (NSUInteger)countByEnumeratingWithState:(void *)state objects:(id *)buffer count:(NSUInteger)len;\n@end\n\n@interface NSMutableArray : NSArray\n+ (instancetype)arrayWithCapacity:(NSUInteger)numItems;\n- (instancetype)initWithCapacity:(NSUInteger)numItems;\n- (void)addObject:(id)anObject;\n- (void)insertObject:(id)anObject atIndex:(NSUInteger)index;\n- (void)removeLastObject;\n- (void)removeObjectAtIndex:(NSUInteger)index;\n- (void)removeObject:(id)anObject;\n- (void)removeAllObjects;\n- (void)replaceObjectAtIndex:(NSUInteger)index withObject:(id)anObject;\n- (void)setObject:(id)obj atIndexedSubscript:(NSUInteger)idx;\n- (void)addObjectsFromArray:(NSArray *)otherArray;\n@end\n\n@interface NSDictionary : NSObject <NSCopying, NSMutableCopying, NSFastEnumeration>\n@property (readonly) NSUInteger count;\n- (id)objectForKey:(id)aKey;\n- (id)objectForKeyedSubscript:(id)key;\n- (id)valueForKey:(NSString *)key;\n- (NSEnumerator *)keyEnumerator;\n- (NSEnumerator *)objectEnumerator;\n@property (readonly, copy) NSArray *allKeys;\n@property (readonly, copy) NSArray *allValues;\n+ (instancetype)dictionary;\n+ (instancetype)dictionaryWithObject:(id)object forKey:(id)key;\n+ (instancetype)dictionaryWithObjects:(const id [])objects forKeys:(const id [])keys count:(NSUInteger)cnt;\n+ (instancetype)dictionaryWithObjectsAndKeys:(id)firstObject, ... NS_REQUIRES_NIL_TERMINATION;\n+ (instancetype)dictionaryWithContentsOfFile:(NSString *)path;\n- (instancetype)initWithObjects:(const id [])objects forKeys:(const id [])keys count:(NSUInteger)cnt;\n@end\n\n@interface NSMutableDictionary : NSDictionary\n+ (instancetype)dictionaryWithCapacity:(NSUInteger)numItems;\n- (void)setObject:(id)anObject forKey:(id)aKey;\n- (void)setObject:(id)obj forKeyedSubscript:(id)key;\n- (void)setValue:(id)value forKey:(NSString *)key;\n- (void)removeObjectForKey:(id)aKey;\n- (void)removeAllObjects;\n- (void)addEntriesFromDictionary:(NSDictionary *)otherDictionary;\n@end\n\n@interface NSNumber : NSObject <NSCopying>\n+ (NSNumber *)numberWithInt:(int)value;\n+ (NSNumber *)numberWithUnsignedInt:(unsigned int)value;\n+ (NSNumber *)numberWithInteger:(NSInteger)value;\n+ (NSNumber *)numberWithLongLong:(long long)value;\n+ (NSNumber *)numberWithFloat:(float)value;\n+ (NSNumber *)numberWithDouble:(double)value;\n+ (NSNumber *)numberWithBool:(BOOL)value;\n@property (readonly) int intValue;\n@property (readonly) unsigned int unsignedIntValue;\n@property (readonly) NSInteger integerValue;\n@property (readonly) long long longLongValue;\n@property (readonly) float floatValue;\n@property (readonly) double doubleValue;\n@property (readonly) BOOL boolValue;\n@property (readonly, copy) NSString *stringValue;\n@end\n\n@interface NSData : NSObject <NSCopying, NSMutableCopying>\n@property (readonly) NSUInteger length;\n@property (readonly) const void *bytes;\n+ (instancetype)data;\n+ (instancetype)dataWithBytes:(const void *)bytes length:(NSUInteger)length;\n+ (instancetype)dataWithBytesNoCopy:(void *)bytes length:(NSUInteger)length freeWhenDone:(BOOL)b;\n+ (instancetype)dataWithContentsOfFile:(NSString *)path;\n- (instancetype)initWithBytes:(const void *)bytes length:(NSUInteger)length;\n- (void)getBytes:(void *)buffer length:(NSUInteger)length;\n- (BOOL)writeToFile:(NSString *)path atomically:(BOOL)useAuxiliaryFile;\n@end\n\n@interface NSError : NSObject <NSCopying>\n@property (readonly) NSInteger code;\n@property (readonly, copy) NSString *domain;\n@property (readonly, copy) NSDictionary *userInfo;\n@property (readonly, copy) NSString *localizedDescription;\n@end\n\n@interface NSURL : NSObject <NSCopying>\n+ (instancetype)URLWithString:(NSString *)URLString;\n+ (instancetype)fileURLWithPath:(NSString *)path;\n+ (instancetype)fileURLWithPath:(NSString *)path isDirectory:(BOOL)isDir;\n- (instancetype)initWithString:(NSString *)URLString;\n- (instancetype)initFileURLWithPath:(NSString *)path;\n@property (readonly, copy) NSString *absoluteString;\n@property (readonly, copy) NSString *path;\n@property (readonly, copy) NSString *scheme;\n@property (readonly, copy) NSString *host;\n@property (readonly, copy) NSString *query;\n@property (readonly) const char *fileSystemRepresentation;\n@end\n\n@interface NSDate : NSObject <NSCopying>\n+ (instancetype)date;\n+ (instancetype)dateWithTimeIntervalSinceNow:(NSTimeInterval)secs;\n+ (instancetype)dateWithTimeIntervalSince1970:(NSTimeInterval)secs;\n+ (NSDate *)distantFuture;\n+ (NSDate *)distantPast;\n+ (NSTimeInterval)timeIntervalSinceReferenceDate;\n@property (readonly) NSTimeInterval timeIntervalSinceReferenceDate;\n@property (readonly) NSTimeInterval timeIntervalSince1970;\n@property (readonly) NSTimeInterval timeIntervalSinceNow;\n- (NSTimeInterval)timeIntervalSinceDate:(NSDate *)anotherDate;\n@end\n\ntypedef NSString *NSRunLoopMode;\nFOUNDATION_EXPORT NSRunLoopMode const NSDefaultRunLoopMode;\nFOUNDATION_EXPORT NSRunLoopMode const NSRunLoopCommonModes;\n@interface NSRunLoop : NSObject\n+ (NSRunLoop *)currentRunLoop;\n+ (NSRunLoop *)mainRunLoop;\n- (void)addTimer:(NSTimer *)timer forMode:(NSRunLoopMode)mode;\n- (void)run;\n- (void)runUntilDate:(NSDate *)limitDate;\n- (BOOL)runMode:(NSRunLoopMode)mode beforeDate:(NSDate *)limitDate;\n@end\n\n@interface NSTimer : NSObject\n+ (NSTimer *)timerWithTimeInterval:(NSTimeInterval)ti target:(id)aTarget selector:(SEL)aSelector userInfo:(id)userInfo repeats:(BOOL)yesOrNo;\n+ (NSTimer *)scheduledTimerWithTimeInterval:(NSTimeInterval)ti target:(id)aTarget selector:(SEL)aSelector userInfo:(id)userInfo repeats:(BOOL)yesOrNo;\n- (instancetype)initWithFireDate:(NSDate *)date interval:(NSTimeInterval)ti target:(id)t selector:(SEL)s userInfo:(id)ui repeats:(BOOL)rep;\n- (void)fire;\n- (void)invalidate;\n@property (readonly, getter=isValid) BOOL valid;\n@property (readonly, retain) id userInfo;\n@end\n\n@interface NSAutoreleasePool : NSObject\n+ (void)addObject:(id)anObject;\n- (void)addObject:(id)anObject;\n- (void)drain;\n@end\n\n@interface NSBundle : NSObject\n+ (NSBundle *)mainBundle;\n+ (NSBundle *)bundleWithPath:(NSString *)path;\n+ (NSBundle *)bundleWithIdentifier:(NSString *)identifier;\n+ (NSBundle *)bundleForClass:(Class)aClass;\n@property (readonly, copy) NSString *bundlePath;\n@property (readonly, copy) NSString *resourcePath;\n@property (readonly, copy) NSString *executablePath;\n@property (readonly, copy) NSString *privateFrameworksPath;\n@property (readonly, copy) NSString *bundleIdentifier;\n@property (readonly, copy) NSDictionary *infoDictionary;\n@property (readonly, copy) NSURL *bundleURL;\n- (NSString *)pathForResource:(NSString *)name ofType:(NSString *)ext;\n- (NSString *)pathForResource:(NSString *)name ofType:(NSString *)ext inDirectory:(NSString *)subpath;\n- (NSURL *)URLForResource:(NSString *)name withExtension:(NSString *)ext;\n- (id)objectForInfoDictionaryKey:(NSString *)key;\n- (BOOL)loadNibNamed:(NSString *)nibName owner:(id)owner topLevelObjects:(NSArray **)topLevelObjects;\n@end\n\n@interface NSFileManager : NSObject\n+ (NSFileManager *)defaultManager;\n- (BOOL)fileExistsAtPath:(NSString *)path;\n- (BOOL)fileExistsAtPath:(NSString *)path isDirectory:(BOOL *)isDirectory;\n- (BOOL)createDirectoryAtPath:(NSString *)path withIntermediateDirectories:(BOOL)createIntermediates attributes:(NSDictionary *)attributes error:(NSError **)error;\n- (BOOL)removeItemAtPath:(NSString *)path error:(NSError **)error;\n- (BOOL)copyItemAtPath:(NSString *)srcPath toPath:(NSString *)dstPath error:(NSError **)error;\n- (BOOL)moveItemAtPath:(NSString *)srcPath toPath:(NSString *)dstPath error:(NSError **)error;\n- (NSArray *)contentsOfDirectoryAtPath:(NSString *)path error:(NSError **)error;\n- (NSDictionary *)attributesOfItemAtPath:(NSString *)path error:(NSError **)error;\n- (NSString *)currentDirectoryPath;\n- (BOOL)changeCurrentDirectoryPath:(NSString *)path;\n- (NSArray *)URLsForDirectory:(NSSearchPathDirectory)directory inDomains:(NSSearchPathDomainMask)domainMask;\n@end\n\n@interface NSProcessInfo : NSObject\n+ (NSProcessInfo *)processInfo;\n@property (readonly, copy) NSDictionary *environment;\n@property (readonly, copy) NSArray *arguments;\n@property (readonly, copy) NSString *hostName;\n@property (copy) NSString *processName;\n@property (readonly) int processIdentifier;\n@property (readonly) NSUInteger processorCount;\n@property (readonly) NSUInteger activeProcessorCount;\n@property (readonly) unsigned long long physicalMemory;\n@property (readonly) NSTimeInterval systemUptime;\n@property (readonly, copy) NSString *operatingSystemVersionString;\n@end\n\n@interface NSUserDefaults : NSObject\n+ (NSUserDefaults *)standardUserDefaults;\n- (id)objectForKey:(NSString *)defaultName;\n- (void)setObject:(id)value forKey:(NSString *)defaultName;\n- (void)removeObjectForKey:(NSString *)defaultName;\n- (NSString *)stringForKey:(NSString *)defaultName;\n- (NSInteger)integerForKey:(NSString *)defaultName;\n- (BOOL)boolForKey:(NSString *)defaultName;\n- (void)setInteger:(NSInteger)value forKey:(NSString *)defaultName;\n- (void)setBool:(BOOL)value forKey:(NSString *)defaultName;\n- (void)registerDefaults:(NSDictionary *)registrationDictionary;\n- (BOOL)synchronize;\n@end\n\n@interface NSThread : NSObject\n+ (NSThread *)currentThread;\n+ (BOOL)isMainThread;\n+ (void)sleepForTimeInterval:(NSTimeInterval)ti;\n+ (void)detachNewThreadSelector:(SEL)selector toTarget:(id)target withObject:(id)argument;\n@end\n\n@interface NSException : NSObject <NSCopying>\n+ (void)raise:(NSString *)name format:(NSString *)format, ... NS_FORMAT_FUNCTION(2,3);\n@property (readonly, copy) NSString *name;\n@property (readonly, copy) NSString *reason;\n@end\n\n@interface NSNotification : NSObject\n@property (readonly, copy) NSString *name;\n@property (readonly, retain) id object;\n@property (readonly, copy) NSDictionary *userInfo;\n@end\n\n@interface NSNotificationCenter : NSObject\n+ (NSNotificationCenter *)defaultCenter;\n- (void)addObserver:(id)observer selector:(SEL)aSelector name:(NSString *)aName object:(id)anObject;\n- (void)removeObserver:(id)observer;\n- (void)postNotificationName:(NSString *)aName object:(id)anObject;\n@end\n\nFOUNDATION_EXPORT NSArray *NSSearchPathForDirectoriesInDomains(NSSearchPathDirectory directory, NSSearchPathDomainMask domainMask, BOOL expandTilde);\nFOUNDATION_EXPORT NSString *NSHomeDirectory(void);\nFOUNDATION_EXPORT NSString *NSTemporaryDirectory(void);\nFOUNDATION_EXPORT NSString *NSUserName(void);\n#endif /* __OBJC__ */\n#endif\n",
  "Foundation/NSObjCRuntime.h": '/* Stand-in (mac-decomp-tools, MIT). */\n#ifndef _DC_NSOBJCRUNTIME_H\n#define _DC_NSOBJCRUNTIME_H\n#include <objc/objc.h>\n#include <objc/runtime.h>\n#include <stdarg.h>\n#include <stdint.h>\n#include <limits.h>\n#include <TargetConditionals.h>\n#include <Availability.h>\n#include <AvailabilityMacros.h>\ntypedef long NSInteger;\ntypedef unsigned long NSUInteger;\n#define NSIntegerMax LONG_MAX\n#define NSIntegerMin LONG_MIN\n#define NSUIntegerMax ULONG_MAX\n#define NSNotFound NSIntegerMax\n#ifdef __cplusplus\n#define FOUNDATION_EXTERN extern "C"\n#else\n#define FOUNDATION_EXTERN extern\n#endif\n#define FOUNDATION_EXPORT FOUNDATION_EXTERN\n#define NS_INLINE static __inline__ __attribute__((always_inline))\n#define NS_ENUM(_type, _name) enum _name : _type _name; enum _name : _type\n#define NS_OPTIONS(_type, _name) enum _name : _type _name; enum _name : _type\n#define NS_FORMAT_FUNCTION(F, A) __attribute__((format(__NSString__, F, A)))\n#define NS_REQUIRES_NIL_TERMINATION __attribute__((sentinel(0, 1)))\n#define NS_RETURNS_RETAINED __attribute__((ns_returns_retained))\n#define NS_DESIGNATED_INITIALIZER\n#define NS_UNAVAILABLE\n#define NS_ASSUME_NONNULL_BEGIN\n#define NS_ASSUME_NONNULL_END\n#define API_AVAILABLE(...)\n#define API_DEPRECATED(...)\n#define NS_AVAILABLE_MAC(...)\n#define NS_DEPRECATED_MAC(...)\n#ifndef __has_feature\n#define __has_feature(x) 0\n#endif\n#if !__has_feature(objc_arc)\n#ifndef __unsafe_unretained\n#define __unsafe_unretained\n#endif\n#ifndef __strong\n#define __strong\n#endif\n#ifndef __weak\n#define __weak\n#endif\n#endif\ntypedef NS_ENUM(NSInteger, NSComparisonResult) { NSOrderedAscending = -1L, NSOrderedSame, NSOrderedDescending };\ntypedef NS_OPTIONS(NSUInteger, NSEnumerationOptions) { NSEnumerationConcurrent = (1UL << 0), NSEnumerationReverse = (1UL << 1) };\n#ifdef __OBJC__\n@class NSString, Protocol;\nFOUNDATION_EXPORT void NSLog(NSString *format, ...) NS_FORMAT_FUNCTION(1,2);\nFOUNDATION_EXPORT void NSLogv(NSString *format, va_list args) NS_FORMAT_FUNCTION(1,0);\nFOUNDATION_EXPORT NSString *NSStringFromSelector(SEL aSelector);\nFOUNDATION_EXPORT SEL NSSelectorFromString(NSString *aSelectorName);\nFOUNDATION_EXPORT NSString *NSStringFromClass(Class aClass);\nFOUNDATION_EXPORT Class NSClassFromString(NSString *aClassName);\n#endif\n#endif\n',
  "IOKit/IOKit.h": "#include <IOKit/IOKitLib.h>\n",
  "IOKit/IOKitLib.h": "/* Stand-in for <IOKit/IOKitLib.h> (mac-decomp-tools, MIT). */\n#ifndef _DC_IOKITLIB_H\n#define _DC_IOKITLIB_H\n#include <CoreFoundation/CoreFoundation.h>\n#include <mach/mach.h>\nCF_EXTERN_C_BEGIN\ntypedef mach_port_t io_object_t;\ntypedef io_object_t io_connect_t, io_iterator_t, io_registry_entry_t, io_service_t;\ntypedef kern_return_t IOReturn;\n#define kIOReturnSuccess KERN_SUCCESS\nextern const mach_port_t kIOMasterPortDefault;\nCFMutableDictionaryRef IOServiceMatching(const char *name);\nCFMutableDictionaryRef IOServiceNameMatching(const char *name);\nkern_return_t IOServiceGetMatchingServices(mach_port_t masterPort, CFDictionaryRef matching, io_iterator_t *existing);\nio_service_t IOServiceGetMatchingService(mach_port_t masterPort, CFDictionaryRef matching);\nio_object_t IOIteratorNext(io_iterator_t iterator);\nkern_return_t IOObjectRelease(io_object_t object);\nkern_return_t IOServiceOpen(io_service_t service, task_port_t owningTask, uint32_t type, io_connect_t *connect);\nkern_return_t IOServiceClose(io_connect_t connect);\nkern_return_t IOConnectCallScalarMethod(mach_port_t connection, uint32_t selector, const uint64_t *input, uint32_t inputCnt, uint64_t *output, uint32_t *outputCnt);\nkern_return_t IOConnectCallStructMethod(mach_port_t connection, uint32_t selector, const void *inputStruct, size_t inputStructCnt, void *outputStruct, size_t *outputStructCnt);\nCFTypeRef IORegistryEntryCreateCFProperty(io_registry_entry_t entry, CFStringRef key, CFAllocatorRef allocator, uint32_t options);\nCF_EXTERN_C_END\n#endif\n",
  "KHR/khrplatform.h": `#ifndef __khrplatform_h_
#define __khrplatform_h_

/*
** Copyright (c) 2008-2018 The Khronos Group Inc.
**
** Permission is hereby granted, free of charge, to any person obtaining a
** copy of this software and/or associated documentation files (the
** "Materials"), to deal in the Materials without restriction, including
** without limitation the rights to use, copy, modify, merge, publish,
** distribute, sublicense, and/or sell copies of the Materials, and to
** permit persons to whom the Materials are furnished to do so, subject to
** the following conditions:
**
** The above copyright notice and this permission notice shall be included
** in all copies or substantial portions of the Materials.
**
** THE MATERIALS ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
** EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
** MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
** IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
** CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
** TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
** MATERIALS OR THE USE OR OTHER DEALINGS IN THE MATERIALS.
*/

/* Khronos platform-specific types and definitions.
 *
 * The master copy of khrplatform.h is maintained in the Khronos EGL
 * Registry repository at https://github.com/KhronosGroup/EGL-Registry
 * The last semantic modification to khrplatform.h was at commit ID:
 *      67a3e0864c2d75ea5287b9f3d2eb74a745936692
 *
 * Adopters may modify this file to suit their platform. Adopters are
 * encouraged to submit platform specific modifications to the Khronos
 * group so that they can be included in future versions of this file.
 * Please submit changes by filing pull requests or issues on
 * the EGL Registry repository linked above.
 *
 *
 * See the Implementer's Guidelines for information about where this file
 * should be located on your system and for more details of its use:
 *    http://www.khronos.org/registry/implementers_guide.pdf
 *
 * This file should be included as
 *        #include <KHR/khrplatform.h>
 * by Khronos client API header files that use its types and defines.
 *
 * The types in khrplatform.h should only be used to define API-specific types.
 *
 * Types defined in khrplatform.h:
 *    khronos_int8_t              signed   8  bit
 *    khronos_uint8_t             unsigned 8  bit
 *    khronos_int16_t             signed   16 bit
 *    khronos_uint16_t            unsigned 16 bit
 *    khronos_int32_t             signed   32 bit
 *    khronos_uint32_t            unsigned 32 bit
 *    khronos_int64_t             signed   64 bit
 *    khronos_uint64_t            unsigned 64 bit
 *    khronos_intptr_t            signed   same number of bits as a pointer
 *    khronos_uintptr_t           unsigned same number of bits as a pointer
 *    khronos_ssize_t             signed   size
 *    khronos_usize_t             unsigned size
 *    khronos_float_t             signed   32 bit floating point
 *    khronos_time_ns_t           unsigned 64 bit time in nanoseconds
 *    khronos_utime_nanoseconds_t unsigned time interval or absolute time in
 *                                         nanoseconds
 *    khronos_stime_nanoseconds_t signed time interval in nanoseconds
 *    khronos_boolean_enum_t      enumerated boolean type. This should
 *      only be used as a base type when a client API's boolean type is
 *      an enum. Client APIs which use an integer or other type for
 *      booleans cannot use this as the base type for their boolean.
 *
 * Tokens defined in khrplatform.h:
 *
 *    KHRONOS_FALSE, KHRONOS_TRUE Enumerated boolean false/true values.
 *
 *    KHRONOS_SUPPORT_INT64 is 1 if 64 bit integers are supported; otherwise 0.
 *    KHRONOS_SUPPORT_FLOAT is 1 if floats are supported; otherwise 0.
 *
 * Calling convention macros defined in this file:
 *    KHRONOS_APICALL
 *    KHRONOS_APIENTRY
 *    KHRONOS_APIATTRIBUTES
 *
 * These may be used in function prototypes as:
 *
 *      KHRONOS_APICALL void KHRONOS_APIENTRY funcname(
 *                                  int arg1,
 *                                  int arg2) KHRONOS_APIATTRIBUTES;
 */

#if defined(__SCITECH_SNAP__) && !defined(KHRONOS_STATIC)
#   define KHRONOS_STATIC 1
#endif

/*-------------------------------------------------------------------------
 * Definition of KHRONOS_APICALL
 *-------------------------------------------------------------------------
 * This precedes the return type of the function in the function prototype.
 */
#if defined(KHRONOS_STATIC)
    /* If the preprocessor constant KHRONOS_STATIC is defined, make the
     * header compatible with static linking. */
#   define KHRONOS_APICALL
#elif defined(_WIN32)
#   define KHRONOS_APICALL __declspec(dllimport)
#elif defined (__SYMBIAN32__)
#   define KHRONOS_APICALL IMPORT_C
#elif defined(__ANDROID__)
#   define KHRONOS_APICALL __attribute__((visibility("default")))
#else
#   define KHRONOS_APICALL
#endif

/*-------------------------------------------------------------------------
 * Definition of KHRONOS_APIENTRY
 *-------------------------------------------------------------------------
 * This follows the return type of the function  and precedes the function
 * name in the function prototype.
 */
#if defined(_WIN32) && !defined(_WIN32_WCE) && !defined(__SCITECH_SNAP__)
    /* Win32 but not WinCE */
#   define KHRONOS_APIENTRY __stdcall
#else
#   define KHRONOS_APIENTRY
#endif

/*-------------------------------------------------------------------------
 * Definition of KHRONOS_APIATTRIBUTES
 *-------------------------------------------------------------------------
 * This follows the closing parenthesis of the function prototype arguments.
 */
#if defined (__ARMCC_2__)
#define KHRONOS_APIATTRIBUTES __softfp
#else
#define KHRONOS_APIATTRIBUTES
#endif

/*-------------------------------------------------------------------------
 * basic type definitions
 *-----------------------------------------------------------------------*/
#if (defined(__STDC_VERSION__) && __STDC_VERSION__ >= 199901L) || defined(__GNUC__) || defined(__SCO__) || defined(__USLC__)


/*
 * Using <stdint.h>
 */
#include <stdint.h>
typedef int32_t                 khronos_int32_t;
typedef uint32_t                khronos_uint32_t;
typedef int64_t                 khronos_int64_t;
typedef uint64_t                khronos_uint64_t;
#define KHRONOS_SUPPORT_INT64   1
#define KHRONOS_SUPPORT_FLOAT   1
/*
 * To support platform where unsigned long cannot be used interchangeably with
 * inptr_t (e.g. CHERI-extended ISAs), we can use the stdint.h intptr_t.
 * Ideally, we could just use (u)intptr_t everywhere, but this could result in
 * ABI breakage if khronos_uintptr_t is changed from unsigned long to
 * unsigned long long or similar (this results in different C++ name mangling).
 * To avoid changes for existing platforms, we restrict usage of intptr_t to
 * platforms where the size of a pointer is larger than the size of long.
 */
#if defined(__SIZEOF_LONG__) && defined(__SIZEOF_POINTER__)
#if __SIZEOF_POINTER__ > __SIZEOF_LONG__
#define KHRONOS_USE_INTPTR_T
#endif
#endif

#elif defined(__VMS ) || defined(__sgi)

/*
 * Using <inttypes.h>
 */
#include <inttypes.h>
typedef int32_t                 khronos_int32_t;
typedef uint32_t                khronos_uint32_t;
typedef int64_t                 khronos_int64_t;
typedef uint64_t                khronos_uint64_t;
#define KHRONOS_SUPPORT_INT64   1
#define KHRONOS_SUPPORT_FLOAT   1

#elif defined(_WIN32) && !defined(__SCITECH_SNAP__)

/*
 * Win32
 */
typedef __int32                 khronos_int32_t;
typedef unsigned __int32        khronos_uint32_t;
typedef __int64                 khronos_int64_t;
typedef unsigned __int64        khronos_uint64_t;
#define KHRONOS_SUPPORT_INT64   1
#define KHRONOS_SUPPORT_FLOAT   1

#elif defined(__sun__) || defined(__digital__)

/*
 * Sun or Digital
 */
typedef int                     khronos_int32_t;
typedef unsigned int            khronos_uint32_t;
#if defined(__arch64__) || defined(_LP64)
typedef long int                khronos_int64_t;
typedef unsigned long int       khronos_uint64_t;
#else
typedef long long int           khronos_int64_t;
typedef unsigned long long int  khronos_uint64_t;
#endif /* __arch64__ */
#define KHRONOS_SUPPORT_INT64   1
#define KHRONOS_SUPPORT_FLOAT   1

#elif 0

/*
 * Hypothetical platform with no float or int64 support
 */
typedef int                     khronos_int32_t;
typedef unsigned int            khronos_uint32_t;
#define KHRONOS_SUPPORT_INT64   0
#define KHRONOS_SUPPORT_FLOAT   0

#else

/*
 * Generic fallback
 */
#include <stdint.h>
typedef int32_t                 khronos_int32_t;
typedef uint32_t                khronos_uint32_t;
typedef int64_t                 khronos_int64_t;
typedef uint64_t                khronos_uint64_t;
#define KHRONOS_SUPPORT_INT64   1
#define KHRONOS_SUPPORT_FLOAT   1

#endif


/*
 * Types that are (so far) the same on all platforms
 */
typedef signed   char          khronos_int8_t;
typedef unsigned char          khronos_uint8_t;
typedef signed   short int     khronos_int16_t;
typedef unsigned short int     khronos_uint16_t;

/*
 * Types that differ between LLP64 and LP64 architectures - in LLP64,
 * pointers are 64 bits, but 'long' is still 32 bits. Win64 appears
 * to be the only LLP64 architecture in current use.
 */
#ifdef KHRONOS_USE_INTPTR_T
typedef intptr_t               khronos_intptr_t;
typedef uintptr_t              khronos_uintptr_t;
#elif defined(_WIN64)
typedef signed   long long int khronos_intptr_t;
typedef unsigned long long int khronos_uintptr_t;
#else
typedef signed   long  int     khronos_intptr_t;
typedef unsigned long  int     khronos_uintptr_t;
#endif

#if defined(_WIN64)
typedef signed   long long int khronos_ssize_t;
typedef unsigned long long int khronos_usize_t;
#else
typedef signed   long  int     khronos_ssize_t;
typedef unsigned long  int     khronos_usize_t;
#endif

#if KHRONOS_SUPPORT_FLOAT
/*
 * Float type
 */
typedef          float         khronos_float_t;
#endif

#if KHRONOS_SUPPORT_INT64
/* Time types
 *
 * These types can be used to represent a time interval in nanoseconds or
 * an absolute Unadjusted System Time.  Unadjusted System Time is the number
 * of nanoseconds since some arbitrary system event (e.g. since the last
 * time the system booted).  The Unadjusted System Time is an unsigned
 * 64 bit value that wraps back to 0 every 584 years.  Time intervals
 * may be either signed or unsigned.
 */
typedef khronos_uint64_t       khronos_utime_nanoseconds_t;
typedef khronos_int64_t        khronos_stime_nanoseconds_t;
#endif

/*
 * Dummy value used to pad enum types to 32 bits.
 */
#ifndef KHRONOS_MAX_ENUM
#define KHRONOS_MAX_ENUM 0x7FFFFFFF
#endif

/*
 * Enumerated boolean type
 *
 * Values other than zero should be considered to be true.  Therefore
 * comparisons should not be made against KHRONOS_TRUE.
 */
typedef enum {
    KHRONOS_FALSE = 0,
    KHRONOS_TRUE  = 1,
    KHRONOS_BOOLEAN_ENUM_FORCE_SIZE = KHRONOS_MAX_ENUM
} khronos_boolean_enum_t;

#endif /* __khrplatform_h_ */
`,
  "MacTypes.h": "/* Stand-in for <MacTypes.h> (mac-decomp-tools, MIT). */\n#ifndef _DC_MACTYPES_H\n#define _DC_MACTYPES_H\n#include <stdint.h>\ntypedef unsigned char UInt8; typedef signed char SInt8; typedef unsigned short UInt16; typedef signed short SInt16;\ntypedef unsigned int UInt32; typedef signed int SInt32; typedef signed long long SInt64; typedef unsigned long long UInt64;\ntypedef float Float32; typedef double Float64;\ntypedef unsigned char Boolean;\ntypedef UInt16 UniChar; typedef unsigned long UniCharCount; typedef unsigned char *StringPtr; typedef const unsigned char *ConstStringPtr; typedef unsigned char Str255[256];\ntypedef SInt16 OSErr; typedef SInt32 OSStatus; typedef UInt32 FourCharCode; typedef FourCharCode OSType; typedef FourCharCode ResType;\ntypedef void *Ptr; typedef Ptr *Handle; typedef long Size; typedef unsigned long ByteCount; typedef unsigned long ItemCount; typedef SInt32 Fixed;\ntypedef UInt32 OptionBits;\nenum { noErr = 0 };\n#ifndef NULL\n#define NULL 0\n#endif\n#endif\n",
  "OpenGL/CGLCurrent.h": "/* mac-decomp-tools stand-in */\n#include <OpenGL/gl3.h>\n#include <OpenGL/OpenGL.h>\n",
  "OpenGL/CGLTypes.h": "/* mac-decomp-tools stand-in */\n#include <OpenGL/gl3.h>\n#include <OpenGL/OpenGL.h>\n",
  "OpenGL/OpenGL.h": '/* Stand-in for <OpenGL/OpenGL.h> (CGL) (mac-decomp-tools, MIT). */\n#ifndef _DC_OPENGL_H\n#define _DC_OPENGL_H\n#include <OpenGL/gltypes.h>\n#ifdef __cplusplus\nextern "C" {\n#endif\ntypedef struct _CGLContextObject *CGLContextObj;\ntypedef struct _CGLPixelFormatObject *CGLPixelFormatObj;\ntypedef struct _CGLRendererInfoObject *CGLRendererInfoObj;\ntypedef struct _CGLShareGroupObject *CGLShareGroupObj;\ntypedef int CGLError; enum { kCGLNoError = 0 };\ntypedef int CGLContextEnable; enum { kCGLCESwapRectangle = 201, kCGLCERasterization = 221, kCGLCEStateValidation = 301, kCGLCESurfaceBackingSize = 305, kCGLCEMPEngine = 313 };\ntypedef int CGLContextParameter; enum { kCGLCPSwapRectangle = 200, kCGLCPSwapInterval = 222, kCGLCPSurfaceOrder = 235, kCGLCPSurfaceOpacity = 236, kCGLCPCurrentRendererID = 309, kCGLCPGPUVertexProcessing = 310, kCGLCPGPUFragmentProcessing = 311 };\ntypedef int CGLRendererProperty; enum { kCGLRPRendererID = 70, kCGLRPVideoMemoryMegabytes = 131, kCGLRPTextureMemoryMegabytes = 132, kCGLRPRendererCount = 128, kCGLRPOnline = 129, kCGLRPAccelerated = 73 };\nCGLContextObj CGLGetCurrentContext(void);\nCGLError CGLSetCurrentContext(CGLContextObj ctx);\nCGLError CGLEnable(CGLContextObj ctx, CGLContextEnable pname);\nCGLError CGLDisable(CGLContextObj ctx, CGLContextEnable pname);\nCGLError CGLSetParameter(CGLContextObj ctx, CGLContextParameter pname, const GLint *params);\nCGLError CGLGetParameter(CGLContextObj ctx, CGLContextParameter pname, GLint *params);\nCGLError CGLLockContext(CGLContextObj ctx);\nCGLError CGLUnlockContext(CGLContextObj ctx);\nCGLError CGLFlushDrawable(CGLContextObj ctx);\nCGLError CGLQueryRendererInfo(GLuint display_mask, CGLRendererInfoObj *rend, GLint *nrend);\nCGLError CGLDescribeRenderer(CGLRendererInfoObj rend, GLint rend_num, CGLRendererProperty prop, GLint *value);\nCGLError CGLDestroyRendererInfo(CGLRendererInfoObj rend);\nCGLShareGroupObj CGLGetShareGroup(CGLContextObj ctx);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "OpenGL/gl.h": "/* mac-decomp-tools stand-in */\n#include <OpenGL/gl3.h>\n#include <OpenGL/OpenGL.h>\n",
  "OpenGL/gl3.h": `/* Stand-in for Apple's <OpenGL/gl3.h>: OpenGL core through 4.1 (macOS's maximum), trimmed from
 * Khronos glcorearb.h (Copyright 2013-2026 The Khronos Group Inc., SPDX-License-Identifier: MIT),
 * plus the EXT_framebuffer_object entry points the game calls. Prototypes are always declared. */
#ifndef GL_GLEXT_PROTOTYPES
#define GL_GLEXT_PROTOTYPES 1
#endif
#ifndef __gl_glcorearb_h_
#define __gl_glcorearb_h_ 1

#ifdef __cplusplus
extern "C" {
#endif

#if defined(_WIN32) && !defined(APIENTRY) && !defined(__CYGWIN__) && !defined(__SCITECH_SNAP__)
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN 1
#endif
#include <windows.h>
#endif

#ifndef APIENTRY
#define APIENTRY
#endif
#ifndef APIENTRYP
#define APIENTRYP APIENTRY *
#endif
#ifndef GLAPI
#define GLAPI extern
#endif

#ifndef GL_VERSION_1_0
#define GL_VERSION_1_0 1
typedef void GLvoid;
typedef unsigned int GLenum;
#include <OpenGL/gltypes.h>
typedef khronos_float_t GLfloat;
typedef int GLint;
typedef int GLsizei;
typedef unsigned int GLbitfield;
typedef double GLdouble;
typedef unsigned int GLuint;
typedef unsigned char GLboolean;
typedef khronos_uint8_t GLubyte;
#define GL_DEPTH_BUFFER_BIT               0x00000100
#define GL_STENCIL_BUFFER_BIT             0x00000400
#define GL_COLOR_BUFFER_BIT               0x00004000
#define GL_FALSE                          0
#define GL_TRUE                           1
#define GL_POINTS                         0x0000
#define GL_LINES                          0x0001
#define GL_LINE_LOOP                      0x0002
#define GL_LINE_STRIP                     0x0003
#define GL_TRIANGLES                      0x0004
#define GL_TRIANGLE_STRIP                 0x0005
#define GL_TRIANGLE_FAN                   0x0006
#define GL_QUADS                          0x0007
#define GL_NEVER                          0x0200
#define GL_LESS                           0x0201
#define GL_EQUAL                          0x0202
#define GL_LEQUAL                         0x0203
#define GL_GREATER                        0x0204
#define GL_NOTEQUAL                       0x0205
#define GL_GEQUAL                         0x0206
#define GL_ALWAYS                         0x0207
#define GL_ZERO                           0
#define GL_ONE                            1
#define GL_SRC_COLOR                      0x0300
#define GL_ONE_MINUS_SRC_COLOR            0x0301
#define GL_SRC_ALPHA                      0x0302
#define GL_ONE_MINUS_SRC_ALPHA            0x0303
#define GL_DST_ALPHA                      0x0304
#define GL_ONE_MINUS_DST_ALPHA            0x0305
#define GL_DST_COLOR                      0x0306
#define GL_ONE_MINUS_DST_COLOR            0x0307
#define GL_SRC_ALPHA_SATURATE             0x0308
#define GL_NONE                           0
#define GL_FRONT_LEFT                     0x0400
#define GL_FRONT_RIGHT                    0x0401
#define GL_BACK_LEFT                      0x0402
#define GL_BACK_RIGHT                     0x0403
#define GL_FRONT                          0x0404
#define GL_BACK                           0x0405
#define GL_LEFT                           0x0406
#define GL_RIGHT                          0x0407
#define GL_FRONT_AND_BACK                 0x0408
#define GL_NO_ERROR                       0
#define GL_INVALID_ENUM                   0x0500
#define GL_INVALID_VALUE                  0x0501
#define GL_INVALID_OPERATION              0x0502
#define GL_OUT_OF_MEMORY                  0x0505
#define GL_CW                             0x0900
#define GL_CCW                            0x0901
#define GL_POINT_SIZE                     0x0B11
#define GL_POINT_SIZE_RANGE               0x0B12
#define GL_POINT_SIZE_GRANULARITY         0x0B13
#define GL_LINE_SMOOTH                    0x0B20
#define GL_LINE_WIDTH                     0x0B21
#define GL_LINE_WIDTH_RANGE               0x0B22
#define GL_LINE_WIDTH_GRANULARITY         0x0B23
#define GL_POLYGON_MODE                   0x0B40
#define GL_POLYGON_SMOOTH                 0x0B41
#define GL_CULL_FACE                      0x0B44
#define GL_CULL_FACE_MODE                 0x0B45
#define GL_FRONT_FACE                     0x0B46
#define GL_DEPTH_RANGE                    0x0B70
#define GL_DEPTH_TEST                     0x0B71
#define GL_DEPTH_WRITEMASK                0x0B72
#define GL_DEPTH_CLEAR_VALUE              0x0B73
#define GL_DEPTH_FUNC                     0x0B74
#define GL_STENCIL_TEST                   0x0B90
#define GL_STENCIL_CLEAR_VALUE            0x0B91
#define GL_STENCIL_FUNC                   0x0B92
#define GL_STENCIL_VALUE_MASK             0x0B93
#define GL_STENCIL_FAIL                   0x0B94
#define GL_STENCIL_PASS_DEPTH_FAIL        0x0B95
#define GL_STENCIL_PASS_DEPTH_PASS        0x0B96
#define GL_STENCIL_REF                    0x0B97
#define GL_STENCIL_WRITEMASK              0x0B98
#define GL_VIEWPORT                       0x0BA2
#define GL_DITHER                         0x0BD0
#define GL_BLEND_DST                      0x0BE0
#define GL_BLEND_SRC                      0x0BE1
#define GL_BLEND                          0x0BE2
#define GL_LOGIC_OP_MODE                  0x0BF0
#define GL_DRAW_BUFFER                    0x0C01
#define GL_READ_BUFFER                    0x0C02
#define GL_SCISSOR_BOX                    0x0C10
#define GL_SCISSOR_TEST                   0x0C11
#define GL_COLOR_CLEAR_VALUE              0x0C22
#define GL_COLOR_WRITEMASK                0x0C23
#define GL_DOUBLEBUFFER                   0x0C32
#define GL_STEREO                         0x0C33
#define GL_LINE_SMOOTH_HINT               0x0C52
#define GL_POLYGON_SMOOTH_HINT            0x0C53
#define GL_UNPACK_SWAP_BYTES              0x0CF0
#define GL_UNPACK_LSB_FIRST               0x0CF1
#define GL_UNPACK_ROW_LENGTH              0x0CF2
#define GL_UNPACK_SKIP_ROWS               0x0CF3
#define GL_UNPACK_SKIP_PIXELS             0x0CF4
#define GL_UNPACK_ALIGNMENT               0x0CF5
#define GL_PACK_SWAP_BYTES                0x0D00
#define GL_PACK_LSB_FIRST                 0x0D01
#define GL_PACK_ROW_LENGTH                0x0D02
#define GL_PACK_SKIP_ROWS                 0x0D03
#define GL_PACK_SKIP_PIXELS               0x0D04
#define GL_PACK_ALIGNMENT                 0x0D05
#define GL_MAX_TEXTURE_SIZE               0x0D33
#define GL_MAX_VIEWPORT_DIMS              0x0D3A
#define GL_SUBPIXEL_BITS                  0x0D50
#define GL_TEXTURE_1D                     0x0DE0
#define GL_TEXTURE_2D                     0x0DE1
#define GL_TEXTURE_WIDTH                  0x1000
#define GL_TEXTURE_HEIGHT                 0x1001
#define GL_TEXTURE_BORDER_COLOR           0x1004
#define GL_DONT_CARE                      0x1100
#define GL_FASTEST                        0x1101
#define GL_NICEST                         0x1102
#define GL_BYTE                           0x1400
#define GL_UNSIGNED_BYTE                  0x1401
#define GL_SHORT                          0x1402
#define GL_UNSIGNED_SHORT                 0x1403
#define GL_INT                            0x1404
#define GL_UNSIGNED_INT                   0x1405
#define GL_FLOAT                          0x1406
#define GL_STACK_OVERFLOW                 0x0503
#define GL_STACK_UNDERFLOW                0x0504
#define GL_CLEAR                          0x1500
#define GL_AND                            0x1501
#define GL_AND_REVERSE                    0x1502
#define GL_COPY                           0x1503
#define GL_AND_INVERTED                   0x1504
#define GL_NOOP                           0x1505
#define GL_XOR                            0x1506
#define GL_OR                             0x1507
#define GL_NOR                            0x1508
#define GL_EQUIV                          0x1509
#define GL_INVERT                         0x150A
#define GL_OR_REVERSE                     0x150B
#define GL_COPY_INVERTED                  0x150C
#define GL_OR_INVERTED                    0x150D
#define GL_NAND                           0x150E
#define GL_SET                            0x150F
#define GL_TEXTURE                        0x1702
#define GL_COLOR                          0x1800
#define GL_DEPTH                          0x1801
#define GL_STENCIL                        0x1802
#define GL_STENCIL_INDEX                  0x1901
#define GL_DEPTH_COMPONENT                0x1902
#define GL_RED                            0x1903
#define GL_GREEN                          0x1904
#define GL_BLUE                           0x1905
#define GL_ALPHA                          0x1906
#define GL_RGB                            0x1907
#define GL_RGBA                           0x1908
#define GL_POINT                          0x1B00
#define GL_LINE                           0x1B01
#define GL_FILL                           0x1B02
#define GL_KEEP                           0x1E00
#define GL_REPLACE                        0x1E01
#define GL_INCR                           0x1E02
#define GL_DECR                           0x1E03
#define GL_VENDOR                         0x1F00
#define GL_RENDERER                       0x1F01
#define GL_VERSION                        0x1F02
#define GL_EXTENSIONS                     0x1F03
#define GL_NEAREST                        0x2600
#define GL_LINEAR                         0x2601
#define GL_NEAREST_MIPMAP_NEAREST         0x2700
#define GL_LINEAR_MIPMAP_NEAREST          0x2701
#define GL_NEAREST_MIPMAP_LINEAR          0x2702
#define GL_LINEAR_MIPMAP_LINEAR           0x2703
#define GL_TEXTURE_MAG_FILTER             0x2800
#define GL_TEXTURE_MIN_FILTER             0x2801
#define GL_TEXTURE_WRAP_S                 0x2802
#define GL_TEXTURE_WRAP_T                 0x2803
#define GL_REPEAT                         0x2901
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glCullFace (GLenum mode);
GLAPI void APIENTRY glFrontFace (GLenum mode);
GLAPI void APIENTRY glHint (GLenum target, GLenum mode);
GLAPI void APIENTRY glLineWidth (GLfloat width);
GLAPI void APIENTRY glPointSize (GLfloat size);
GLAPI void APIENTRY glPolygonMode (GLenum face, GLenum mode);
GLAPI void APIENTRY glScissor (GLint x, GLint y, GLsizei width, GLsizei height);
GLAPI void APIENTRY glTexParameterf (GLenum target, GLenum pname, GLfloat param);
GLAPI void APIENTRY glTexParameterfv (GLenum target, GLenum pname, const GLfloat *params);
GLAPI void APIENTRY glTexParameteri (GLenum target, GLenum pname, GLint param);
GLAPI void APIENTRY glTexParameteriv (GLenum target, GLenum pname, const GLint *params);
GLAPI void APIENTRY glTexImage1D (GLenum target, GLint level, GLint internalformat, GLsizei width, GLint border, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glTexImage2D (GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height, GLint border, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glDrawBuffer (GLenum buf);
GLAPI void APIENTRY glClear (GLbitfield mask);
GLAPI void APIENTRY glClearColor (GLfloat red, GLfloat green, GLfloat blue, GLfloat alpha);
GLAPI void APIENTRY glClearStencil (GLint s);
GLAPI void APIENTRY glClearDepth (GLdouble depth);
GLAPI void APIENTRY glStencilMask (GLuint mask);
GLAPI void APIENTRY glColorMask (GLboolean red, GLboolean green, GLboolean blue, GLboolean alpha);
GLAPI void APIENTRY glDepthMask (GLboolean flag);
GLAPI void APIENTRY glDisable (GLenum cap);
GLAPI void APIENTRY glEnable (GLenum cap);
GLAPI void APIENTRY glFinish (void);
GLAPI void APIENTRY glFlush (void);
GLAPI void APIENTRY glBlendFunc (GLenum sfactor, GLenum dfactor);
GLAPI void APIENTRY glLogicOp (GLenum opcode);
GLAPI void APIENTRY glStencilFunc (GLenum func, GLint ref, GLuint mask);
GLAPI void APIENTRY glStencilOp (GLenum fail, GLenum zfail, GLenum zpass);
GLAPI void APIENTRY glDepthFunc (GLenum func);
GLAPI void APIENTRY glPixelStoref (GLenum pname, GLfloat param);
GLAPI void APIENTRY glPixelStorei (GLenum pname, GLint param);
GLAPI void APIENTRY glReadBuffer (GLenum src);
GLAPI void APIENTRY glReadPixels (GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLenum type, void *pixels);
GLAPI void APIENTRY glGetBooleanv (GLenum pname, GLboolean *data);
GLAPI void APIENTRY glGetDoublev (GLenum pname, GLdouble *data);
GLAPI GLenum APIENTRY glGetError (void);
GLAPI void APIENTRY glGetFloatv (GLenum pname, GLfloat *data);
GLAPI void APIENTRY glGetIntegerv (GLenum pname, GLint *data);
GLAPI const GLubyte *APIENTRY glGetString (GLenum name);
GLAPI void APIENTRY glGetTexImage (GLenum target, GLint level, GLenum format, GLenum type, void *pixels);
GLAPI void APIENTRY glGetTexParameterfv (GLenum target, GLenum pname, GLfloat *params);
GLAPI void APIENTRY glGetTexParameteriv (GLenum target, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetTexLevelParameterfv (GLenum target, GLint level, GLenum pname, GLfloat *params);
GLAPI void APIENTRY glGetTexLevelParameteriv (GLenum target, GLint level, GLenum pname, GLint *params);
GLAPI GLboolean APIENTRY glIsEnabled (GLenum cap);
GLAPI void APIENTRY glDepthRange (GLdouble n, GLdouble f);
GLAPI void APIENTRY glViewport (GLint x, GLint y, GLsizei width, GLsizei height);
#endif
#endif 

#ifndef GL_VERSION_1_1
#define GL_VERSION_1_1 1
typedef khronos_float_t GLclampf;
typedef double GLclampd;
#define GL_COLOR_LOGIC_OP                 0x0BF2
#define GL_POLYGON_OFFSET_UNITS           0x2A00
#define GL_POLYGON_OFFSET_POINT           0x2A01
#define GL_POLYGON_OFFSET_LINE            0x2A02
#define GL_POLYGON_OFFSET_FILL            0x8037
#define GL_POLYGON_OFFSET_FACTOR          0x8038
#define GL_TEXTURE_BINDING_1D             0x8068
#define GL_TEXTURE_BINDING_2D             0x8069
#define GL_TEXTURE_INTERNAL_FORMAT        0x1003
#define GL_TEXTURE_RED_SIZE               0x805C
#define GL_TEXTURE_GREEN_SIZE             0x805D
#define GL_TEXTURE_BLUE_SIZE              0x805E
#define GL_TEXTURE_ALPHA_SIZE             0x805F
#define GL_DOUBLE                         0x140A
#define GL_PROXY_TEXTURE_1D               0x8063
#define GL_PROXY_TEXTURE_2D               0x8064
#define GL_R3_G3_B2                       0x2A10
#define GL_RGB4                           0x804F
#define GL_RGB5                           0x8050
#define GL_RGB8                           0x8051
#define GL_RGB10                          0x8052
#define GL_RGB12                          0x8053
#define GL_RGB16                          0x8054
#define GL_RGBA2                          0x8055
#define GL_RGBA4                          0x8056
#define GL_RGB5_A1                        0x8057
#define GL_RGBA8                          0x8058
#define GL_RGB10_A2                       0x8059
#define GL_RGBA12                         0x805A
#define GL_RGBA16                         0x805B
#define GL_VERTEX_ARRAY                   0x8074
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glDrawArrays (GLenum mode, GLint first, GLsizei count);
GLAPI void APIENTRY glDrawElements (GLenum mode, GLsizei count, GLenum type, const void *indices);
GLAPI void APIENTRY glGetPointerv (GLenum pname, void **params);
GLAPI void APIENTRY glPolygonOffset (GLfloat factor, GLfloat units);
GLAPI void APIENTRY glCopyTexImage1D (GLenum target, GLint level, GLenum internalformat, GLint x, GLint y, GLsizei width, GLint border);
GLAPI void APIENTRY glCopyTexImage2D (GLenum target, GLint level, GLenum internalformat, GLint x, GLint y, GLsizei width, GLsizei height, GLint border);
GLAPI void APIENTRY glCopyTexSubImage1D (GLenum target, GLint level, GLint xoffset, GLint x, GLint y, GLsizei width);
GLAPI void APIENTRY glCopyTexSubImage2D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint x, GLint y, GLsizei width, GLsizei height);
GLAPI void APIENTRY glTexSubImage1D (GLenum target, GLint level, GLint xoffset, GLsizei width, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glTexSubImage2D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLsizei width, GLsizei height, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glBindTexture (GLenum target, GLuint texture);
GLAPI void APIENTRY glDeleteTextures (GLsizei n, const GLuint *textures);
GLAPI void APIENTRY glGenTextures (GLsizei n, GLuint *textures);
GLAPI GLboolean APIENTRY glIsTexture (GLuint texture);
#endif
#endif 

#ifndef GL_VERSION_1_2
#define GL_VERSION_1_2 1
#define GL_UNSIGNED_BYTE_3_3_2            0x8032
#define GL_UNSIGNED_SHORT_4_4_4_4         0x8033
#define GL_UNSIGNED_SHORT_5_5_5_1         0x8034
#define GL_UNSIGNED_INT_8_8_8_8           0x8035
#define GL_UNSIGNED_INT_10_10_10_2        0x8036
#define GL_TEXTURE_BINDING_3D             0x806A
#define GL_PACK_SKIP_IMAGES               0x806B
#define GL_PACK_IMAGE_HEIGHT              0x806C
#define GL_UNPACK_SKIP_IMAGES             0x806D
#define GL_UNPACK_IMAGE_HEIGHT            0x806E
#define GL_TEXTURE_3D                     0x806F
#define GL_PROXY_TEXTURE_3D               0x8070
#define GL_TEXTURE_DEPTH                  0x8071
#define GL_TEXTURE_WRAP_R                 0x8072
#define GL_MAX_3D_TEXTURE_SIZE            0x8073
#define GL_UNSIGNED_BYTE_2_3_3_REV        0x8362
#define GL_UNSIGNED_SHORT_5_6_5           0x8363
#define GL_UNSIGNED_SHORT_5_6_5_REV       0x8364
#define GL_UNSIGNED_SHORT_4_4_4_4_REV     0x8365
#define GL_UNSIGNED_SHORT_1_5_5_5_REV     0x8366
#define GL_UNSIGNED_INT_8_8_8_8_REV       0x8367
#define GL_UNSIGNED_INT_2_10_10_10_REV    0x8368
#define GL_BGR                            0x80E0
#define GL_BGRA                           0x80E1
#define GL_MAX_ELEMENTS_VERTICES          0x80E8
#define GL_MAX_ELEMENTS_INDICES           0x80E9
#define GL_CLAMP_TO_EDGE                  0x812F
#define GL_TEXTURE_MIN_LOD                0x813A
#define GL_TEXTURE_MAX_LOD                0x813B
#define GL_TEXTURE_BASE_LEVEL             0x813C
#define GL_TEXTURE_MAX_LEVEL              0x813D
#define GL_SMOOTH_POINT_SIZE_RANGE        0x0B12
#define GL_SMOOTH_POINT_SIZE_GRANULARITY  0x0B13
#define GL_SMOOTH_LINE_WIDTH_RANGE        0x0B22
#define GL_SMOOTH_LINE_WIDTH_GRANULARITY  0x0B23
#define GL_ALIASED_LINE_WIDTH_RANGE       0x846E
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glDrawRangeElements (GLenum mode, GLuint start, GLuint end, GLsizei count, GLenum type, const void *indices);
GLAPI void APIENTRY glTexImage3D (GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height, GLsizei depth, GLint border, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glTexSubImage3D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint zoffset, GLsizei width, GLsizei height, GLsizei depth, GLenum format, GLenum type, const void *pixels);
GLAPI void APIENTRY glCopyTexSubImage3D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint zoffset, GLint x, GLint y, GLsizei width, GLsizei height);
#endif
#endif 

#ifndef GL_VERSION_1_3
#define GL_VERSION_1_3 1
#define GL_TEXTURE0                       0x84C0
#define GL_TEXTURE1                       0x84C1
#define GL_TEXTURE2                       0x84C2
#define GL_TEXTURE3                       0x84C3
#define GL_TEXTURE4                       0x84C4
#define GL_TEXTURE5                       0x84C5
#define GL_TEXTURE6                       0x84C6
#define GL_TEXTURE7                       0x84C7
#define GL_TEXTURE8                       0x84C8
#define GL_TEXTURE9                       0x84C9
#define GL_TEXTURE10                      0x84CA
#define GL_TEXTURE11                      0x84CB
#define GL_TEXTURE12                      0x84CC
#define GL_TEXTURE13                      0x84CD
#define GL_TEXTURE14                      0x84CE
#define GL_TEXTURE15                      0x84CF
#define GL_TEXTURE16                      0x84D0
#define GL_TEXTURE17                      0x84D1
#define GL_TEXTURE18                      0x84D2
#define GL_TEXTURE19                      0x84D3
#define GL_TEXTURE20                      0x84D4
#define GL_TEXTURE21                      0x84D5
#define GL_TEXTURE22                      0x84D6
#define GL_TEXTURE23                      0x84D7
#define GL_TEXTURE24                      0x84D8
#define GL_TEXTURE25                      0x84D9
#define GL_TEXTURE26                      0x84DA
#define GL_TEXTURE27                      0x84DB
#define GL_TEXTURE28                      0x84DC
#define GL_TEXTURE29                      0x84DD
#define GL_TEXTURE30                      0x84DE
#define GL_TEXTURE31                      0x84DF
#define GL_ACTIVE_TEXTURE                 0x84E0
#define GL_MULTISAMPLE                    0x809D
#define GL_SAMPLE_ALPHA_TO_COVERAGE       0x809E
#define GL_SAMPLE_ALPHA_TO_ONE            0x809F
#define GL_SAMPLE_COVERAGE                0x80A0
#define GL_SAMPLE_BUFFERS                 0x80A8
#define GL_SAMPLES                        0x80A9
#define GL_SAMPLE_COVERAGE_VALUE          0x80AA
#define GL_SAMPLE_COVERAGE_INVERT         0x80AB
#define GL_TEXTURE_CUBE_MAP               0x8513
#define GL_TEXTURE_BINDING_CUBE_MAP       0x8514
#define GL_TEXTURE_CUBE_MAP_POSITIVE_X    0x8515
#define GL_TEXTURE_CUBE_MAP_NEGATIVE_X    0x8516
#define GL_TEXTURE_CUBE_MAP_POSITIVE_Y    0x8517
#define GL_TEXTURE_CUBE_MAP_NEGATIVE_Y    0x8518
#define GL_TEXTURE_CUBE_MAP_POSITIVE_Z    0x8519
#define GL_TEXTURE_CUBE_MAP_NEGATIVE_Z    0x851A
#define GL_PROXY_TEXTURE_CUBE_MAP         0x851B
#define GL_MAX_CUBE_MAP_TEXTURE_SIZE      0x851C
#define GL_COMPRESSED_RGB                 0x84ED
#define GL_COMPRESSED_RGBA                0x84EE
#define GL_TEXTURE_COMPRESSION_HINT       0x84EF
#define GL_TEXTURE_COMPRESSED_IMAGE_SIZE  0x86A0
#define GL_TEXTURE_COMPRESSED             0x86A1
#define GL_NUM_COMPRESSED_TEXTURE_FORMATS 0x86A2
#define GL_COMPRESSED_TEXTURE_FORMATS     0x86A3
#define GL_CLAMP_TO_BORDER                0x812D
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glActiveTexture (GLenum texture);
GLAPI void APIENTRY glSampleCoverage (GLfloat value, GLboolean invert);
GLAPI void APIENTRY glCompressedTexImage3D (GLenum target, GLint level, GLenum internalformat, GLsizei width, GLsizei height, GLsizei depth, GLint border, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glCompressedTexImage2D (GLenum target, GLint level, GLenum internalformat, GLsizei width, GLsizei height, GLint border, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glCompressedTexImage1D (GLenum target, GLint level, GLenum internalformat, GLsizei width, GLint border, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glCompressedTexSubImage3D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLint zoffset, GLsizei width, GLsizei height, GLsizei depth, GLenum format, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glCompressedTexSubImage2D (GLenum target, GLint level, GLint xoffset, GLint yoffset, GLsizei width, GLsizei height, GLenum format, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glCompressedTexSubImage1D (GLenum target, GLint level, GLint xoffset, GLsizei width, GLenum format, GLsizei imageSize, const void *data);
GLAPI void APIENTRY glGetCompressedTexImage (GLenum target, GLint level, void *img);
#endif
#endif 

#ifndef GL_VERSION_1_4
#define GL_VERSION_1_4 1
#define GL_BLEND_DST_RGB                  0x80C8
#define GL_BLEND_SRC_RGB                  0x80C9
#define GL_BLEND_DST_ALPHA                0x80CA
#define GL_BLEND_SRC_ALPHA                0x80CB
#define GL_POINT_FADE_THRESHOLD_SIZE      0x8128
#define GL_DEPTH_COMPONENT16              0x81A5
#define GL_DEPTH_COMPONENT24              0x81A6
#define GL_DEPTH_COMPONENT32              0x81A7
#define GL_MIRRORED_REPEAT                0x8370
#define GL_MAX_TEXTURE_LOD_BIAS           0x84FD
#define GL_TEXTURE_LOD_BIAS               0x8501
#define GL_INCR_WRAP                      0x8507
#define GL_DECR_WRAP                      0x8508
#define GL_TEXTURE_DEPTH_SIZE             0x884A
#define GL_TEXTURE_COMPARE_MODE           0x884C
#define GL_TEXTURE_COMPARE_FUNC           0x884D
#define GL_BLEND_COLOR                    0x8005
#define GL_BLEND_EQUATION                 0x8009
#define GL_CONSTANT_COLOR                 0x8001
#define GL_ONE_MINUS_CONSTANT_COLOR       0x8002
#define GL_CONSTANT_ALPHA                 0x8003
#define GL_ONE_MINUS_CONSTANT_ALPHA       0x8004
#define GL_FUNC_ADD                       0x8006
#define GL_FUNC_REVERSE_SUBTRACT          0x800B
#define GL_FUNC_SUBTRACT                  0x800A
#define GL_MIN                            0x8007
#define GL_MAX                            0x8008
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glBlendFuncSeparate (GLenum sfactorRGB, GLenum dfactorRGB, GLenum sfactorAlpha, GLenum dfactorAlpha);
GLAPI void APIENTRY glMultiDrawArrays (GLenum mode, const GLint *first, const GLsizei *count, GLsizei drawcount);
GLAPI void APIENTRY glMultiDrawElements (GLenum mode, const GLsizei *count, GLenum type, const void *const*indices, GLsizei drawcount);
GLAPI void APIENTRY glPointParameterf (GLenum pname, GLfloat param);
GLAPI void APIENTRY glPointParameterfv (GLenum pname, const GLfloat *params);
GLAPI void APIENTRY glPointParameteri (GLenum pname, GLint param);
GLAPI void APIENTRY glPointParameteriv (GLenum pname, const GLint *params);
GLAPI void APIENTRY glBlendColor (GLfloat red, GLfloat green, GLfloat blue, GLfloat alpha);
GLAPI void APIENTRY glBlendEquation (GLenum mode);
#endif
#endif 

#ifndef GL_VERSION_1_5
#define GL_VERSION_1_5 1
typedef khronos_ssize_t GLsizeiptr;
typedef khronos_intptr_t GLintptr;
#define GL_BUFFER_SIZE                    0x8764
#define GL_BUFFER_USAGE                   0x8765
#define GL_QUERY_COUNTER_BITS             0x8864
#define GL_CURRENT_QUERY                  0x8865
#define GL_QUERY_RESULT                   0x8866
#define GL_QUERY_RESULT_AVAILABLE         0x8867
#define GL_ARRAY_BUFFER                   0x8892
#define GL_ELEMENT_ARRAY_BUFFER           0x8893
#define GL_ARRAY_BUFFER_BINDING           0x8894
#define GL_ELEMENT_ARRAY_BUFFER_BINDING   0x8895
#define GL_VERTEX_ATTRIB_ARRAY_BUFFER_BINDING 0x889F
#define GL_READ_ONLY                      0x88B8
#define GL_WRITE_ONLY                     0x88B9
#define GL_READ_WRITE                     0x88BA
#define GL_BUFFER_ACCESS                  0x88BB
#define GL_BUFFER_MAPPED                  0x88BC
#define GL_BUFFER_MAP_POINTER             0x88BD
#define GL_STREAM_DRAW                    0x88E0
#define GL_STREAM_READ                    0x88E1
#define GL_STREAM_COPY                    0x88E2
#define GL_STATIC_DRAW                    0x88E4
#define GL_STATIC_READ                    0x88E5
#define GL_STATIC_COPY                    0x88E6
#define GL_DYNAMIC_DRAW                   0x88E8
#define GL_DYNAMIC_READ                   0x88E9
#define GL_DYNAMIC_COPY                   0x88EA
#define GL_SAMPLES_PASSED                 0x8914
#define GL_SRC1_ALPHA                     0x8589
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glGenQueries (GLsizei n, GLuint *ids);
GLAPI void APIENTRY glDeleteQueries (GLsizei n, const GLuint *ids);
GLAPI GLboolean APIENTRY glIsQuery (GLuint id);
GLAPI void APIENTRY glBeginQuery (GLenum target, GLuint id);
GLAPI void APIENTRY glEndQuery (GLenum target);
GLAPI void APIENTRY glGetQueryiv (GLenum target, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetQueryObjectiv (GLuint id, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetQueryObjectuiv (GLuint id, GLenum pname, GLuint *params);
GLAPI void APIENTRY glBindBuffer (GLenum target, GLuint buffer);
GLAPI void APIENTRY glDeleteBuffers (GLsizei n, const GLuint *buffers);
GLAPI void APIENTRY glGenBuffers (GLsizei n, GLuint *buffers);
GLAPI GLboolean APIENTRY glIsBuffer (GLuint buffer);
GLAPI void APIENTRY glBufferData (GLenum target, GLsizeiptr size, const void *data, GLenum usage);
GLAPI void APIENTRY glBufferSubData (GLenum target, GLintptr offset, GLsizeiptr size, const void *data);
GLAPI void APIENTRY glGetBufferSubData (GLenum target, GLintptr offset, GLsizeiptr size, void *data);
GLAPI void *APIENTRY glMapBuffer (GLenum target, GLenum access);
GLAPI GLboolean APIENTRY glUnmapBuffer (GLenum target);
GLAPI void APIENTRY glGetBufferParameteriv (GLenum target, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetBufferPointerv (GLenum target, GLenum pname, void **params);
#endif
#endif 

#ifndef GL_VERSION_2_0
#define GL_VERSION_2_0 1
typedef char GLchar;
typedef khronos_int16_t GLshort;
typedef khronos_int8_t GLbyte;
typedef khronos_uint16_t GLushort;
#define GL_BLEND_EQUATION_RGB             0x8009
#define GL_VERTEX_ATTRIB_ARRAY_ENABLED    0x8622
#define GL_VERTEX_ATTRIB_ARRAY_SIZE       0x8623
#define GL_VERTEX_ATTRIB_ARRAY_STRIDE     0x8624
#define GL_VERTEX_ATTRIB_ARRAY_TYPE       0x8625
#define GL_CURRENT_VERTEX_ATTRIB          0x8626
#define GL_VERTEX_PROGRAM_POINT_SIZE      0x8642
#define GL_VERTEX_ATTRIB_ARRAY_POINTER    0x8645
#define GL_STENCIL_BACK_FUNC              0x8800
#define GL_STENCIL_BACK_FAIL              0x8801
#define GL_STENCIL_BACK_PASS_DEPTH_FAIL   0x8802
#define GL_STENCIL_BACK_PASS_DEPTH_PASS   0x8803
#define GL_MAX_DRAW_BUFFERS               0x8824
#define GL_DRAW_BUFFER0                   0x8825
#define GL_DRAW_BUFFER1                   0x8826
#define GL_DRAW_BUFFER2                   0x8827
#define GL_DRAW_BUFFER3                   0x8828
#define GL_DRAW_BUFFER4                   0x8829
#define GL_DRAW_BUFFER5                   0x882A
#define GL_DRAW_BUFFER6                   0x882B
#define GL_DRAW_BUFFER7                   0x882C
#define GL_DRAW_BUFFER8                   0x882D
#define GL_DRAW_BUFFER9                   0x882E
#define GL_DRAW_BUFFER10                  0x882F
#define GL_DRAW_BUFFER11                  0x8830
#define GL_DRAW_BUFFER12                  0x8831
#define GL_DRAW_BUFFER13                  0x8832
#define GL_DRAW_BUFFER14                  0x8833
#define GL_DRAW_BUFFER15                  0x8834
#define GL_BLEND_EQUATION_ALPHA           0x883D
#define GL_MAX_VERTEX_ATTRIBS             0x8869
#define GL_VERTEX_ATTRIB_ARRAY_NORMALIZED 0x886A
#define GL_MAX_TEXTURE_IMAGE_UNITS        0x8872
#define GL_FRAGMENT_SHADER                0x8B30
#define GL_VERTEX_SHADER                  0x8B31
#define GL_MAX_FRAGMENT_UNIFORM_COMPONENTS 0x8B49
#define GL_MAX_VERTEX_UNIFORM_COMPONENTS  0x8B4A
#define GL_MAX_VARYING_FLOATS             0x8B4B
#define GL_MAX_VERTEX_TEXTURE_IMAGE_UNITS 0x8B4C
#define GL_MAX_COMBINED_TEXTURE_IMAGE_UNITS 0x8B4D
#define GL_SHADER_TYPE                    0x8B4F
#define GL_FLOAT_VEC2                     0x8B50
#define GL_FLOAT_VEC3                     0x8B51
#define GL_FLOAT_VEC4                     0x8B52
#define GL_INT_VEC2                       0x8B53
#define GL_INT_VEC3                       0x8B54
#define GL_INT_VEC4                       0x8B55
#define GL_BOOL                           0x8B56
#define GL_BOOL_VEC2                      0x8B57
#define GL_BOOL_VEC3                      0x8B58
#define GL_BOOL_VEC4                      0x8B59
#define GL_FLOAT_MAT2                     0x8B5A
#define GL_FLOAT_MAT3                     0x8B5B
#define GL_FLOAT_MAT4                     0x8B5C
#define GL_SAMPLER_1D                     0x8B5D
#define GL_SAMPLER_2D                     0x8B5E
#define GL_SAMPLER_3D                     0x8B5F
#define GL_SAMPLER_CUBE                   0x8B60
#define GL_SAMPLER_1D_SHADOW              0x8B61
#define GL_SAMPLER_2D_SHADOW              0x8B62
#define GL_DELETE_STATUS                  0x8B80
#define GL_COMPILE_STATUS                 0x8B81
#define GL_LINK_STATUS                    0x8B82
#define GL_VALIDATE_STATUS                0x8B83
#define GL_INFO_LOG_LENGTH                0x8B84
#define GL_ATTACHED_SHADERS               0x8B85
#define GL_ACTIVE_UNIFORMS                0x8B86
#define GL_ACTIVE_UNIFORM_MAX_LENGTH      0x8B87
#define GL_SHADER_SOURCE_LENGTH           0x8B88
#define GL_ACTIVE_ATTRIBUTES              0x8B89
#define GL_ACTIVE_ATTRIBUTE_MAX_LENGTH    0x8B8A
#define GL_FRAGMENT_SHADER_DERIVATIVE_HINT 0x8B8B
#define GL_SHADING_LANGUAGE_VERSION       0x8B8C
#define GL_CURRENT_PROGRAM                0x8B8D
#define GL_POINT_SPRITE_COORD_ORIGIN      0x8CA0
#define GL_LOWER_LEFT                     0x8CA1
#define GL_UPPER_LEFT                     0x8CA2
#define GL_STENCIL_BACK_REF               0x8CA3
#define GL_STENCIL_BACK_VALUE_MASK        0x8CA4
#define GL_STENCIL_BACK_WRITEMASK         0x8CA5
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glBlendEquationSeparate (GLenum modeRGB, GLenum modeAlpha);
GLAPI void APIENTRY glDrawBuffers (GLsizei n, const GLenum *bufs);
GLAPI void APIENTRY glStencilOpSeparate (GLenum face, GLenum sfail, GLenum dpfail, GLenum dppass);
GLAPI void APIENTRY glStencilFuncSeparate (GLenum face, GLenum func, GLint ref, GLuint mask);
GLAPI void APIENTRY glStencilMaskSeparate (GLenum face, GLuint mask);
GLAPI void APIENTRY glAttachShader (GLuint program, GLuint shader);
GLAPI void APIENTRY glBindAttribLocation (GLuint program, GLuint index, const GLchar *name);
GLAPI void APIENTRY glCompileShader (GLuint shader);
GLAPI GLuint APIENTRY glCreateProgram (void);
GLAPI GLuint APIENTRY glCreateShader (GLenum type);
GLAPI void APIENTRY glDeleteProgram (GLuint program);
GLAPI void APIENTRY glDeleteShader (GLuint shader);
GLAPI void APIENTRY glDetachShader (GLuint program, GLuint shader);
GLAPI void APIENTRY glDisableVertexAttribArray (GLuint index);
GLAPI void APIENTRY glEnableVertexAttribArray (GLuint index);
GLAPI void APIENTRY glGetActiveAttrib (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLint *size, GLenum *type, GLchar *name);
GLAPI void APIENTRY glGetActiveUniform (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLint *size, GLenum *type, GLchar *name);
GLAPI void APIENTRY glGetAttachedShaders (GLuint program, GLsizei maxCount, GLsizei *count, GLuint *shaders);
GLAPI GLint APIENTRY glGetAttribLocation (GLuint program, const GLchar *name);
GLAPI void APIENTRY glGetProgramiv (GLuint program, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetProgramInfoLog (GLuint program, GLsizei bufSize, GLsizei *length, GLchar *infoLog);
GLAPI void APIENTRY glGetShaderiv (GLuint shader, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetShaderInfoLog (GLuint shader, GLsizei bufSize, GLsizei *length, GLchar *infoLog);
GLAPI void APIENTRY glGetShaderSource (GLuint shader, GLsizei bufSize, GLsizei *length, GLchar *source);
GLAPI GLint APIENTRY glGetUniformLocation (GLuint program, const GLchar *name);
GLAPI void APIENTRY glGetUniformfv (GLuint program, GLint location, GLfloat *params);
GLAPI void APIENTRY glGetUniformiv (GLuint program, GLint location, GLint *params);
GLAPI void APIENTRY glGetVertexAttribdv (GLuint index, GLenum pname, GLdouble *params);
GLAPI void APIENTRY glGetVertexAttribfv (GLuint index, GLenum pname, GLfloat *params);
GLAPI void APIENTRY glGetVertexAttribiv (GLuint index, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetVertexAttribPointerv (GLuint index, GLenum pname, void **pointer);
GLAPI GLboolean APIENTRY glIsProgram (GLuint program);
GLAPI GLboolean APIENTRY glIsShader (GLuint shader);
GLAPI void APIENTRY glLinkProgram (GLuint program);
GLAPI void APIENTRY glShaderSource (GLuint shader, GLsizei count, const GLchar *const*string, const GLint *length);
GLAPI void APIENTRY glUseProgram (GLuint program);
GLAPI void APIENTRY glUniform1f (GLint location, GLfloat v0);
GLAPI void APIENTRY glUniform2f (GLint location, GLfloat v0, GLfloat v1);
GLAPI void APIENTRY glUniform3f (GLint location, GLfloat v0, GLfloat v1, GLfloat v2);
GLAPI void APIENTRY glUniform4f (GLint location, GLfloat v0, GLfloat v1, GLfloat v2, GLfloat v3);
GLAPI void APIENTRY glUniform1i (GLint location, GLint v0);
GLAPI void APIENTRY glUniform2i (GLint location, GLint v0, GLint v1);
GLAPI void APIENTRY glUniform3i (GLint location, GLint v0, GLint v1, GLint v2);
GLAPI void APIENTRY glUniform4i (GLint location, GLint v0, GLint v1, GLint v2, GLint v3);
GLAPI void APIENTRY glUniform1fv (GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glUniform2fv (GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glUniform3fv (GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glUniform4fv (GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glUniform1iv (GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glUniform2iv (GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glUniform3iv (GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glUniform4iv (GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glUniformMatrix2fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix3fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix4fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glValidateProgram (GLuint program);
GLAPI void APIENTRY glVertexAttrib1d (GLuint index, GLdouble x);
GLAPI void APIENTRY glVertexAttrib1dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttrib1f (GLuint index, GLfloat x);
GLAPI void APIENTRY glVertexAttrib1fv (GLuint index, const GLfloat *v);
GLAPI void APIENTRY glVertexAttrib1s (GLuint index, GLshort x);
GLAPI void APIENTRY glVertexAttrib1sv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttrib2d (GLuint index, GLdouble x, GLdouble y);
GLAPI void APIENTRY glVertexAttrib2dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttrib2f (GLuint index, GLfloat x, GLfloat y);
GLAPI void APIENTRY glVertexAttrib2fv (GLuint index, const GLfloat *v);
GLAPI void APIENTRY glVertexAttrib2s (GLuint index, GLshort x, GLshort y);
GLAPI void APIENTRY glVertexAttrib2sv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttrib3d (GLuint index, GLdouble x, GLdouble y, GLdouble z);
GLAPI void APIENTRY glVertexAttrib3dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttrib3f (GLuint index, GLfloat x, GLfloat y, GLfloat z);
GLAPI void APIENTRY glVertexAttrib3fv (GLuint index, const GLfloat *v);
GLAPI void APIENTRY glVertexAttrib3s (GLuint index, GLshort x, GLshort y, GLshort z);
GLAPI void APIENTRY glVertexAttrib3sv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttrib4Nbv (GLuint index, const GLbyte *v);
GLAPI void APIENTRY glVertexAttrib4Niv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttrib4Nsv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttrib4Nub (GLuint index, GLubyte x, GLubyte y, GLubyte z, GLubyte w);
GLAPI void APIENTRY glVertexAttrib4Nubv (GLuint index, const GLubyte *v);
GLAPI void APIENTRY glVertexAttrib4Nuiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttrib4Nusv (GLuint index, const GLushort *v);
GLAPI void APIENTRY glVertexAttrib4bv (GLuint index, const GLbyte *v);
GLAPI void APIENTRY glVertexAttrib4d (GLuint index, GLdouble x, GLdouble y, GLdouble z, GLdouble w);
GLAPI void APIENTRY glVertexAttrib4dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttrib4f (GLuint index, GLfloat x, GLfloat y, GLfloat z, GLfloat w);
GLAPI void APIENTRY glVertexAttrib4fv (GLuint index, const GLfloat *v);
GLAPI void APIENTRY glVertexAttrib4iv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttrib4s (GLuint index, GLshort x, GLshort y, GLshort z, GLshort w);
GLAPI void APIENTRY glVertexAttrib4sv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttrib4ubv (GLuint index, const GLubyte *v);
GLAPI void APIENTRY glVertexAttrib4uiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttrib4usv (GLuint index, const GLushort *v);
GLAPI void APIENTRY glVertexAttribPointer (GLuint index, GLint size, GLenum type, GLboolean normalized, GLsizei stride, const void *pointer);
#endif
#endif 

#ifndef GL_VERSION_2_1
#define GL_VERSION_2_1 1
#define GL_PIXEL_PACK_BUFFER              0x88EB
#define GL_PIXEL_UNPACK_BUFFER            0x88EC
#define GL_PIXEL_PACK_BUFFER_BINDING      0x88ED
#define GL_PIXEL_UNPACK_BUFFER_BINDING    0x88EF
#define GL_FLOAT_MAT2x3                   0x8B65
#define GL_FLOAT_MAT2x4                   0x8B66
#define GL_FLOAT_MAT3x2                   0x8B67
#define GL_FLOAT_MAT3x4                   0x8B68
#define GL_FLOAT_MAT4x2                   0x8B69
#define GL_FLOAT_MAT4x3                   0x8B6A
#define GL_SRGB                           0x8C40
#define GL_SRGB8                          0x8C41
#define GL_SRGB_ALPHA                     0x8C42
#define GL_SRGB8_ALPHA8                   0x8C43
#define GL_COMPRESSED_SRGB                0x8C48
#define GL_COMPRESSED_SRGB_ALPHA          0x8C49
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glUniformMatrix2x3fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix3x2fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix2x4fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix4x2fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix3x4fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glUniformMatrix4x3fv (GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
#endif
#endif 

#ifndef GL_VERSION_3_0
#define GL_VERSION_3_0 1
typedef khronos_uint16_t GLhalf;
#define GL_COMPARE_REF_TO_TEXTURE         0x884E
#define GL_CLIP_DISTANCE0                 0x3000
#define GL_CLIP_DISTANCE1                 0x3001
#define GL_CLIP_DISTANCE2                 0x3002
#define GL_CLIP_DISTANCE3                 0x3003
#define GL_CLIP_DISTANCE4                 0x3004
#define GL_CLIP_DISTANCE5                 0x3005
#define GL_CLIP_DISTANCE6                 0x3006
#define GL_CLIP_DISTANCE7                 0x3007
#define GL_MAX_CLIP_DISTANCES             0x0D32
#define GL_MAJOR_VERSION                  0x821B
#define GL_MINOR_VERSION                  0x821C
#define GL_NUM_EXTENSIONS                 0x821D
#define GL_CONTEXT_FLAGS                  0x821E
#define GL_COMPRESSED_RED                 0x8225
#define GL_COMPRESSED_RG                  0x8226
#define GL_CONTEXT_FLAG_FORWARD_COMPATIBLE_BIT 0x00000001
#define GL_RGBA32F                        0x8814
#define GL_RGB32F                         0x8815
#define GL_RGBA16F                        0x881A
#define GL_RGB16F                         0x881B
#define GL_VERTEX_ATTRIB_ARRAY_INTEGER    0x88FD
#define GL_MAX_ARRAY_TEXTURE_LAYERS       0x88FF
#define GL_MIN_PROGRAM_TEXEL_OFFSET       0x8904
#define GL_MAX_PROGRAM_TEXEL_OFFSET       0x8905
#define GL_CLAMP_READ_COLOR               0x891C
#define GL_FIXED_ONLY                     0x891D
#define GL_MAX_VARYING_COMPONENTS         0x8B4B
#define GL_TEXTURE_1D_ARRAY               0x8C18
#define GL_PROXY_TEXTURE_1D_ARRAY         0x8C19
#define GL_TEXTURE_2D_ARRAY               0x8C1A
#define GL_PROXY_TEXTURE_2D_ARRAY         0x8C1B
#define GL_TEXTURE_BINDING_1D_ARRAY       0x8C1C
#define GL_TEXTURE_BINDING_2D_ARRAY       0x8C1D
#define GL_R11F_G11F_B10F                 0x8C3A
#define GL_UNSIGNED_INT_10F_11F_11F_REV   0x8C3B
#define GL_RGB9_E5                        0x8C3D
#define GL_UNSIGNED_INT_5_9_9_9_REV       0x8C3E
#define GL_TEXTURE_SHARED_SIZE            0x8C3F
#define GL_TRANSFORM_FEEDBACK_VARYING_MAX_LENGTH 0x8C76
#define GL_TRANSFORM_FEEDBACK_BUFFER_MODE 0x8C7F
#define GL_MAX_TRANSFORM_FEEDBACK_SEPARATE_COMPONENTS 0x8C80
#define GL_TRANSFORM_FEEDBACK_VARYINGS    0x8C83
#define GL_TRANSFORM_FEEDBACK_BUFFER_START 0x8C84
#define GL_TRANSFORM_FEEDBACK_BUFFER_SIZE 0x8C85
#define GL_PRIMITIVES_GENERATED           0x8C87
#define GL_TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN 0x8C88
#define GL_RASTERIZER_DISCARD             0x8C89
#define GL_MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS 0x8C8A
#define GL_MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS 0x8C8B
#define GL_INTERLEAVED_ATTRIBS            0x8C8C
#define GL_SEPARATE_ATTRIBS               0x8C8D
#define GL_TRANSFORM_FEEDBACK_BUFFER      0x8C8E
#define GL_TRANSFORM_FEEDBACK_BUFFER_BINDING 0x8C8F
#define GL_RGBA32UI                       0x8D70
#define GL_RGB32UI                        0x8D71
#define GL_RGBA16UI                       0x8D76
#define GL_RGB16UI                        0x8D77
#define GL_RGBA8UI                        0x8D7C
#define GL_RGB8UI                         0x8D7D
#define GL_RGBA32I                        0x8D82
#define GL_RGB32I                         0x8D83
#define GL_RGBA16I                        0x8D88
#define GL_RGB16I                         0x8D89
#define GL_RGBA8I                         0x8D8E
#define GL_RGB8I                          0x8D8F
#define GL_RED_INTEGER                    0x8D94
#define GL_GREEN_INTEGER                  0x8D95
#define GL_BLUE_INTEGER                   0x8D96
#define GL_RGB_INTEGER                    0x8D98
#define GL_RGBA_INTEGER                   0x8D99
#define GL_BGR_INTEGER                    0x8D9A
#define GL_BGRA_INTEGER                   0x8D9B
#define GL_SAMPLER_1D_ARRAY               0x8DC0
#define GL_SAMPLER_2D_ARRAY               0x8DC1
#define GL_SAMPLER_1D_ARRAY_SHADOW        0x8DC3
#define GL_SAMPLER_2D_ARRAY_SHADOW        0x8DC4
#define GL_SAMPLER_CUBE_SHADOW            0x8DC5
#define GL_UNSIGNED_INT_VEC2              0x8DC6
#define GL_UNSIGNED_INT_VEC3              0x8DC7
#define GL_UNSIGNED_INT_VEC4              0x8DC8
#define GL_INT_SAMPLER_1D                 0x8DC9
#define GL_INT_SAMPLER_2D                 0x8DCA
#define GL_INT_SAMPLER_3D                 0x8DCB
#define GL_INT_SAMPLER_CUBE               0x8DCC
#define GL_INT_SAMPLER_1D_ARRAY           0x8DCE
#define GL_INT_SAMPLER_2D_ARRAY           0x8DCF
#define GL_UNSIGNED_INT_SAMPLER_1D        0x8DD1
#define GL_UNSIGNED_INT_SAMPLER_2D        0x8DD2
#define GL_UNSIGNED_INT_SAMPLER_3D        0x8DD3
#define GL_UNSIGNED_INT_SAMPLER_CUBE      0x8DD4
#define GL_UNSIGNED_INT_SAMPLER_1D_ARRAY  0x8DD6
#define GL_UNSIGNED_INT_SAMPLER_2D_ARRAY  0x8DD7
#define GL_QUERY_WAIT                     0x8E13
#define GL_QUERY_NO_WAIT                  0x8E14
#define GL_QUERY_BY_REGION_WAIT           0x8E15
#define GL_QUERY_BY_REGION_NO_WAIT        0x8E16
#define GL_BUFFER_ACCESS_FLAGS            0x911F
#define GL_BUFFER_MAP_LENGTH              0x9120
#define GL_BUFFER_MAP_OFFSET              0x9121
#define GL_DEPTH_COMPONENT32F             0x8CAC
#define GL_DEPTH32F_STENCIL8              0x8CAD
#define GL_FLOAT_32_UNSIGNED_INT_24_8_REV 0x8DAD
#define GL_INVALID_FRAMEBUFFER_OPERATION  0x0506
#define GL_FRAMEBUFFER_ATTACHMENT_COLOR_ENCODING 0x8210
#define GL_FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE 0x8211
#define GL_FRAMEBUFFER_ATTACHMENT_RED_SIZE 0x8212
#define GL_FRAMEBUFFER_ATTACHMENT_GREEN_SIZE 0x8213
#define GL_FRAMEBUFFER_ATTACHMENT_BLUE_SIZE 0x8214
#define GL_FRAMEBUFFER_ATTACHMENT_ALPHA_SIZE 0x8215
#define GL_FRAMEBUFFER_ATTACHMENT_DEPTH_SIZE 0x8216
#define GL_FRAMEBUFFER_ATTACHMENT_STENCIL_SIZE 0x8217
#define GL_FRAMEBUFFER_DEFAULT            0x8218
#define GL_FRAMEBUFFER_UNDEFINED          0x8219
#define GL_DEPTH_STENCIL_ATTACHMENT       0x821A
#define GL_MAX_RENDERBUFFER_SIZE          0x84E8
#define GL_DEPTH_STENCIL                  0x84F9
#define GL_UNSIGNED_INT_24_8              0x84FA
#define GL_DEPTH24_STENCIL8               0x88F0
#define GL_TEXTURE_STENCIL_SIZE           0x88F1
#define GL_TEXTURE_RED_TYPE               0x8C10
#define GL_TEXTURE_GREEN_TYPE             0x8C11
#define GL_TEXTURE_BLUE_TYPE              0x8C12
#define GL_TEXTURE_ALPHA_TYPE             0x8C13
#define GL_TEXTURE_DEPTH_TYPE             0x8C16
#define GL_UNSIGNED_NORMALIZED            0x8C17
#define GL_FRAMEBUFFER_BINDING            0x8CA6
#define GL_DRAW_FRAMEBUFFER_BINDING       0x8CA6
#define GL_RENDERBUFFER_BINDING           0x8CA7
#define GL_READ_FRAMEBUFFER               0x8CA8
#define GL_DRAW_FRAMEBUFFER               0x8CA9
#define GL_READ_FRAMEBUFFER_BINDING       0x8CAA
#define GL_RENDERBUFFER_SAMPLES           0x8CAB
#define GL_FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE 0x8CD0
#define GL_FRAMEBUFFER_ATTACHMENT_OBJECT_NAME 0x8CD1
#define GL_FRAMEBUFFER_ATTACHMENT_TEXTURE_LEVEL 0x8CD2
#define GL_FRAMEBUFFER_ATTACHMENT_TEXTURE_CUBE_MAP_FACE 0x8CD3
#define GL_FRAMEBUFFER_ATTACHMENT_TEXTURE_LAYER 0x8CD4
#define GL_FRAMEBUFFER_COMPLETE           0x8CD5
#define GL_FRAMEBUFFER_INCOMPLETE_ATTACHMENT 0x8CD6
#define GL_FRAMEBUFFER_INCOMPLETE_MISSING_ATTACHMENT 0x8CD7
#define GL_FRAMEBUFFER_INCOMPLETE_DRAW_BUFFER 0x8CDB
#define GL_FRAMEBUFFER_INCOMPLETE_READ_BUFFER 0x8CDC
#define GL_FRAMEBUFFER_UNSUPPORTED        0x8CDD
#define GL_MAX_COLOR_ATTACHMENTS          0x8CDF
#define GL_COLOR_ATTACHMENT0              0x8CE0
#define GL_COLOR_ATTACHMENT1              0x8CE1
#define GL_COLOR_ATTACHMENT2              0x8CE2
#define GL_COLOR_ATTACHMENT3              0x8CE3
#define GL_COLOR_ATTACHMENT4              0x8CE4
#define GL_COLOR_ATTACHMENT5              0x8CE5
#define GL_COLOR_ATTACHMENT6              0x8CE6
#define GL_COLOR_ATTACHMENT7              0x8CE7
#define GL_COLOR_ATTACHMENT8              0x8CE8
#define GL_COLOR_ATTACHMENT9              0x8CE9
#define GL_COLOR_ATTACHMENT10             0x8CEA
#define GL_COLOR_ATTACHMENT11             0x8CEB
#define GL_COLOR_ATTACHMENT12             0x8CEC
#define GL_COLOR_ATTACHMENT13             0x8CED
#define GL_COLOR_ATTACHMENT14             0x8CEE
#define GL_COLOR_ATTACHMENT15             0x8CEF
#define GL_COLOR_ATTACHMENT16             0x8CF0
#define GL_COLOR_ATTACHMENT17             0x8CF1
#define GL_COLOR_ATTACHMENT18             0x8CF2
#define GL_COLOR_ATTACHMENT19             0x8CF3
#define GL_COLOR_ATTACHMENT20             0x8CF4
#define GL_COLOR_ATTACHMENT21             0x8CF5
#define GL_COLOR_ATTACHMENT22             0x8CF6
#define GL_COLOR_ATTACHMENT23             0x8CF7
#define GL_COLOR_ATTACHMENT24             0x8CF8
#define GL_COLOR_ATTACHMENT25             0x8CF9
#define GL_COLOR_ATTACHMENT26             0x8CFA
#define GL_COLOR_ATTACHMENT27             0x8CFB
#define GL_COLOR_ATTACHMENT28             0x8CFC
#define GL_COLOR_ATTACHMENT29             0x8CFD
#define GL_COLOR_ATTACHMENT30             0x8CFE
#define GL_COLOR_ATTACHMENT31             0x8CFF
#define GL_DEPTH_ATTACHMENT               0x8D00
#define GL_STENCIL_ATTACHMENT             0x8D20
#define GL_FRAMEBUFFER                    0x8D40
#define GL_RENDERBUFFER                   0x8D41
#define GL_RENDERBUFFER_WIDTH             0x8D42
#define GL_RENDERBUFFER_HEIGHT            0x8D43
#define GL_RENDERBUFFER_INTERNAL_FORMAT   0x8D44
#define GL_STENCIL_INDEX1                 0x8D46
#define GL_STENCIL_INDEX4                 0x8D47
#define GL_STENCIL_INDEX8                 0x8D48
#define GL_STENCIL_INDEX16                0x8D49
#define GL_RENDERBUFFER_RED_SIZE          0x8D50
#define GL_RENDERBUFFER_GREEN_SIZE        0x8D51
#define GL_RENDERBUFFER_BLUE_SIZE         0x8D52
#define GL_RENDERBUFFER_ALPHA_SIZE        0x8D53
#define GL_RENDERBUFFER_DEPTH_SIZE        0x8D54
#define GL_RENDERBUFFER_STENCIL_SIZE      0x8D55
#define GL_FRAMEBUFFER_INCOMPLETE_MULTISAMPLE 0x8D56
#define GL_MAX_SAMPLES                    0x8D57
#define GL_FRAMEBUFFER_SRGB               0x8DB9
#define GL_HALF_FLOAT                     0x140B
#define GL_MAP_READ_BIT                   0x0001
#define GL_MAP_WRITE_BIT                  0x0002
#define GL_MAP_INVALIDATE_RANGE_BIT       0x0004
#define GL_MAP_INVALIDATE_BUFFER_BIT      0x0008
#define GL_MAP_FLUSH_EXPLICIT_BIT         0x0010
#define GL_MAP_UNSYNCHRONIZED_BIT         0x0020
#define GL_COMPRESSED_RED_RGTC1           0x8DBB
#define GL_COMPRESSED_SIGNED_RED_RGTC1    0x8DBC
#define GL_COMPRESSED_RG_RGTC2            0x8DBD
#define GL_COMPRESSED_SIGNED_RG_RGTC2     0x8DBE
#define GL_RG                             0x8227
#define GL_RG_INTEGER                     0x8228
#define GL_R8                             0x8229
#define GL_R16                            0x822A
#define GL_RG8                            0x822B
#define GL_RG16                           0x822C
#define GL_R16F                           0x822D
#define GL_R32F                           0x822E
#define GL_RG16F                          0x822F
#define GL_RG32F                          0x8230
#define GL_R8I                            0x8231
#define GL_R8UI                           0x8232
#define GL_R16I                           0x8233
#define GL_R16UI                          0x8234
#define GL_R32I                           0x8235
#define GL_R32UI                          0x8236
#define GL_RG8I                           0x8237
#define GL_RG8UI                          0x8238
#define GL_RG16I                          0x8239
#define GL_RG16UI                         0x823A
#define GL_RG32I                          0x823B
#define GL_RG32UI                         0x823C
#define GL_VERTEX_ARRAY_BINDING           0x85B5
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glColorMaski (GLuint index, GLboolean r, GLboolean g, GLboolean b, GLboolean a);
GLAPI void APIENTRY glGetBooleani_v (GLenum target, GLuint index, GLboolean *data);
GLAPI void APIENTRY glGetIntegeri_v (GLenum target, GLuint index, GLint *data);
GLAPI void APIENTRY glEnablei (GLenum target, GLuint index);
GLAPI void APIENTRY glDisablei (GLenum target, GLuint index);
GLAPI GLboolean APIENTRY glIsEnabledi (GLenum target, GLuint index);
GLAPI void APIENTRY glBeginTransformFeedback (GLenum primitiveMode);
GLAPI void APIENTRY glEndTransformFeedback (void);
GLAPI void APIENTRY glBindBufferRange (GLenum target, GLuint index, GLuint buffer, GLintptr offset, GLsizeiptr size);
GLAPI void APIENTRY glBindBufferBase (GLenum target, GLuint index, GLuint buffer);
GLAPI void APIENTRY glTransformFeedbackVaryings (GLuint program, GLsizei count, const GLchar *const*varyings, GLenum bufferMode);
GLAPI void APIENTRY glGetTransformFeedbackVarying (GLuint program, GLuint index, GLsizei bufSize, GLsizei *length, GLsizei *size, GLenum *type, GLchar *name);
GLAPI void APIENTRY glClampColor (GLenum target, GLenum clamp);
GLAPI void APIENTRY glBeginConditionalRender (GLuint id, GLenum mode);
GLAPI void APIENTRY glEndConditionalRender (void);
GLAPI void APIENTRY glVertexAttribIPointer (GLuint index, GLint size, GLenum type, GLsizei stride, const void *pointer);
GLAPI void APIENTRY glGetVertexAttribIiv (GLuint index, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetVertexAttribIuiv (GLuint index, GLenum pname, GLuint *params);
GLAPI void APIENTRY glVertexAttribI1i (GLuint index, GLint x);
GLAPI void APIENTRY glVertexAttribI2i (GLuint index, GLint x, GLint y);
GLAPI void APIENTRY glVertexAttribI3i (GLuint index, GLint x, GLint y, GLint z);
GLAPI void APIENTRY glVertexAttribI4i (GLuint index, GLint x, GLint y, GLint z, GLint w);
GLAPI void APIENTRY glVertexAttribI1ui (GLuint index, GLuint x);
GLAPI void APIENTRY glVertexAttribI2ui (GLuint index, GLuint x, GLuint y);
GLAPI void APIENTRY glVertexAttribI3ui (GLuint index, GLuint x, GLuint y, GLuint z);
GLAPI void APIENTRY glVertexAttribI4ui (GLuint index, GLuint x, GLuint y, GLuint z, GLuint w);
GLAPI void APIENTRY glVertexAttribI1iv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttribI2iv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttribI3iv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttribI4iv (GLuint index, const GLint *v);
GLAPI void APIENTRY glVertexAttribI1uiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttribI2uiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttribI3uiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttribI4uiv (GLuint index, const GLuint *v);
GLAPI void APIENTRY glVertexAttribI4bv (GLuint index, const GLbyte *v);
GLAPI void APIENTRY glVertexAttribI4sv (GLuint index, const GLshort *v);
GLAPI void APIENTRY glVertexAttribI4ubv (GLuint index, const GLubyte *v);
GLAPI void APIENTRY glVertexAttribI4usv (GLuint index, const GLushort *v);
GLAPI void APIENTRY glGetUniformuiv (GLuint program, GLint location, GLuint *params);
GLAPI void APIENTRY glBindFragDataLocation (GLuint program, GLuint color, const GLchar *name);
GLAPI GLint APIENTRY glGetFragDataLocation (GLuint program, const GLchar *name);
GLAPI void APIENTRY glUniform1ui (GLint location, GLuint v0);
GLAPI void APIENTRY glUniform2ui (GLint location, GLuint v0, GLuint v1);
GLAPI void APIENTRY glUniform3ui (GLint location, GLuint v0, GLuint v1, GLuint v2);
GLAPI void APIENTRY glUniform4ui (GLint location, GLuint v0, GLuint v1, GLuint v2, GLuint v3);
GLAPI void APIENTRY glUniform1uiv (GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glUniform2uiv (GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glUniform3uiv (GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glUniform4uiv (GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glTexParameterIiv (GLenum target, GLenum pname, const GLint *params);
GLAPI void APIENTRY glTexParameterIuiv (GLenum target, GLenum pname, const GLuint *params);
GLAPI void APIENTRY glGetTexParameterIiv (GLenum target, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetTexParameterIuiv (GLenum target, GLenum pname, GLuint *params);
GLAPI void APIENTRY glClearBufferiv (GLenum buffer, GLint drawbuffer, const GLint *value);
GLAPI void APIENTRY glClearBufferuiv (GLenum buffer, GLint drawbuffer, const GLuint *value);
GLAPI void APIENTRY glClearBufferfv (GLenum buffer, GLint drawbuffer, const GLfloat *value);
GLAPI void APIENTRY glClearBufferfi (GLenum buffer, GLint drawbuffer, GLfloat depth, GLint stencil);
GLAPI const GLubyte *APIENTRY glGetStringi (GLenum name, GLuint index);
GLAPI GLboolean APIENTRY glIsRenderbuffer (GLuint renderbuffer);
GLAPI void APIENTRY glBindRenderbuffer (GLenum target, GLuint renderbuffer);
GLAPI void APIENTRY glDeleteRenderbuffers (GLsizei n, const GLuint *renderbuffers);
GLAPI void APIENTRY glGenRenderbuffers (GLsizei n, GLuint *renderbuffers);
GLAPI void APIENTRY glRenderbufferStorage (GLenum target, GLenum internalformat, GLsizei width, GLsizei height);
GLAPI void APIENTRY glGetRenderbufferParameteriv (GLenum target, GLenum pname, GLint *params);
GLAPI GLboolean APIENTRY glIsFramebuffer (GLuint framebuffer);
GLAPI void APIENTRY glBindFramebuffer (GLenum target, GLuint framebuffer);
GLAPI void APIENTRY glDeleteFramebuffers (GLsizei n, const GLuint *framebuffers);
GLAPI void APIENTRY glGenFramebuffers (GLsizei n, GLuint *framebuffers);
GLAPI GLenum APIENTRY glCheckFramebufferStatus (GLenum target);
GLAPI void APIENTRY glFramebufferTexture1D (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level);
GLAPI void APIENTRY glFramebufferTexture2D (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level);
GLAPI void APIENTRY glFramebufferTexture3D (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level, GLint zoffset);
GLAPI void APIENTRY glFramebufferRenderbuffer (GLenum target, GLenum attachment, GLenum renderbuffertarget, GLuint renderbuffer);
GLAPI void APIENTRY glGetFramebufferAttachmentParameteriv (GLenum target, GLenum attachment, GLenum pname, GLint *params);
GLAPI void APIENTRY glGenerateMipmap (GLenum target);
GLAPI void APIENTRY glBlitFramebuffer (GLint srcX0, GLint srcY0, GLint srcX1, GLint srcY1, GLint dstX0, GLint dstY0, GLint dstX1, GLint dstY1, GLbitfield mask, GLenum filter);
GLAPI void APIENTRY glRenderbufferStorageMultisample (GLenum target, GLsizei samples, GLenum internalformat, GLsizei width, GLsizei height);
GLAPI void APIENTRY glFramebufferTextureLayer (GLenum target, GLenum attachment, GLuint texture, GLint level, GLint layer);
GLAPI void *APIENTRY glMapBufferRange (GLenum target, GLintptr offset, GLsizeiptr length, GLbitfield access);
GLAPI void APIENTRY glFlushMappedBufferRange (GLenum target, GLintptr offset, GLsizeiptr length);
GLAPI void APIENTRY glBindVertexArray (GLuint array);
GLAPI void APIENTRY glDeleteVertexArrays (GLsizei n, const GLuint *arrays);
GLAPI void APIENTRY glGenVertexArrays (GLsizei n, GLuint *arrays);
GLAPI GLboolean APIENTRY glIsVertexArray (GLuint array);
#endif
#endif 

#ifndef GL_VERSION_3_1
#define GL_VERSION_3_1 1
#define GL_SAMPLER_2D_RECT                0x8B63
#define GL_SAMPLER_2D_RECT_SHADOW         0x8B64
#define GL_SAMPLER_BUFFER                 0x8DC2
#define GL_INT_SAMPLER_2D_RECT            0x8DCD
#define GL_INT_SAMPLER_BUFFER             0x8DD0
#define GL_UNSIGNED_INT_SAMPLER_2D_RECT   0x8DD5
#define GL_UNSIGNED_INT_SAMPLER_BUFFER    0x8DD8
#define GL_TEXTURE_BUFFER                 0x8C2A
#define GL_MAX_TEXTURE_BUFFER_SIZE        0x8C2B
#define GL_TEXTURE_BINDING_BUFFER         0x8C2C
#define GL_TEXTURE_BUFFER_DATA_STORE_BINDING 0x8C2D
#define GL_TEXTURE_RECTANGLE              0x84F5
#define GL_TEXTURE_BINDING_RECTANGLE      0x84F6
#define GL_PROXY_TEXTURE_RECTANGLE        0x84F7
#define GL_MAX_RECTANGLE_TEXTURE_SIZE     0x84F8
#define GL_R8_SNORM                       0x8F94
#define GL_RG8_SNORM                      0x8F95
#define GL_RGB8_SNORM                     0x8F96
#define GL_RGBA8_SNORM                    0x8F97
#define GL_R16_SNORM                      0x8F98
#define GL_RG16_SNORM                     0x8F99
#define GL_RGB16_SNORM                    0x8F9A
#define GL_RGBA16_SNORM                   0x8F9B
#define GL_SIGNED_NORMALIZED              0x8F9C
#define GL_PRIMITIVE_RESTART              0x8F9D
#define GL_PRIMITIVE_RESTART_INDEX        0x8F9E
#define GL_COPY_READ_BUFFER               0x8F36
#define GL_COPY_WRITE_BUFFER              0x8F37
#define GL_UNIFORM_BUFFER                 0x8A11
#define GL_UNIFORM_BUFFER_BINDING         0x8A28
#define GL_UNIFORM_BUFFER_START           0x8A29
#define GL_UNIFORM_BUFFER_SIZE            0x8A2A
#define GL_MAX_VERTEX_UNIFORM_BLOCKS      0x8A2B
#define GL_MAX_GEOMETRY_UNIFORM_BLOCKS    0x8A2C
#define GL_MAX_FRAGMENT_UNIFORM_BLOCKS    0x8A2D
#define GL_MAX_COMBINED_UNIFORM_BLOCKS    0x8A2E
#define GL_MAX_UNIFORM_BUFFER_BINDINGS    0x8A2F
#define GL_MAX_UNIFORM_BLOCK_SIZE         0x8A30
#define GL_MAX_COMBINED_VERTEX_UNIFORM_COMPONENTS 0x8A31
#define GL_MAX_COMBINED_GEOMETRY_UNIFORM_COMPONENTS 0x8A32
#define GL_MAX_COMBINED_FRAGMENT_UNIFORM_COMPONENTS 0x8A33
#define GL_UNIFORM_BUFFER_OFFSET_ALIGNMENT 0x8A34
#define GL_ACTIVE_UNIFORM_BLOCK_MAX_NAME_LENGTH 0x8A35
#define GL_ACTIVE_UNIFORM_BLOCKS          0x8A36
#define GL_UNIFORM_TYPE                   0x8A37
#define GL_UNIFORM_SIZE                   0x8A38
#define GL_UNIFORM_NAME_LENGTH            0x8A39
#define GL_UNIFORM_BLOCK_INDEX            0x8A3A
#define GL_UNIFORM_OFFSET                 0x8A3B
#define GL_UNIFORM_ARRAY_STRIDE           0x8A3C
#define GL_UNIFORM_MATRIX_STRIDE          0x8A3D
#define GL_UNIFORM_IS_ROW_MAJOR           0x8A3E
#define GL_UNIFORM_BLOCK_BINDING          0x8A3F
#define GL_UNIFORM_BLOCK_DATA_SIZE        0x8A40
#define GL_UNIFORM_BLOCK_NAME_LENGTH      0x8A41
#define GL_UNIFORM_BLOCK_ACTIVE_UNIFORMS  0x8A42
#define GL_UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES 0x8A43
#define GL_UNIFORM_BLOCK_REFERENCED_BY_VERTEX_SHADER 0x8A44
#define GL_UNIFORM_BLOCK_REFERENCED_BY_GEOMETRY_SHADER 0x8A45
#define GL_UNIFORM_BLOCK_REFERENCED_BY_FRAGMENT_SHADER 0x8A46
#define GL_INVALID_INDEX                  0xFFFFFFFFu
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glDrawArraysInstanced (GLenum mode, GLint first, GLsizei count, GLsizei instancecount);
GLAPI void APIENTRY glDrawElementsInstanced (GLenum mode, GLsizei count, GLenum type, const void *indices, GLsizei instancecount);
GLAPI void APIENTRY glTexBuffer (GLenum target, GLenum internalformat, GLuint buffer);
GLAPI void APIENTRY glPrimitiveRestartIndex (GLuint index);
GLAPI void APIENTRY glCopyBufferSubData (GLenum readTarget, GLenum writeTarget, GLintptr readOffset, GLintptr writeOffset, GLsizeiptr size);
GLAPI void APIENTRY glGetUniformIndices (GLuint program, GLsizei uniformCount, const GLchar *const*uniformNames, GLuint *uniformIndices);
GLAPI void APIENTRY glGetActiveUniformsiv (GLuint program, GLsizei uniformCount, const GLuint *uniformIndices, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetActiveUniformName (GLuint program, GLuint uniformIndex, GLsizei bufSize, GLsizei *length, GLchar *uniformName);
GLAPI GLuint APIENTRY glGetUniformBlockIndex (GLuint program, const GLchar *uniformBlockName);
GLAPI void APIENTRY glGetActiveUniformBlockiv (GLuint program, GLuint uniformBlockIndex, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetActiveUniformBlockName (GLuint program, GLuint uniformBlockIndex, GLsizei bufSize, GLsizei *length, GLchar *uniformBlockName);
GLAPI void APIENTRY glUniformBlockBinding (GLuint program, GLuint uniformBlockIndex, GLuint uniformBlockBinding);
#endif
#endif 

#ifndef GL_VERSION_3_2
#define GL_VERSION_3_2 1
typedef struct __GLsync *GLsync;
typedef khronos_uint64_t GLuint64;
typedef khronos_int64_t GLint64;
#define GL_CONTEXT_CORE_PROFILE_BIT       0x00000001
#define GL_CONTEXT_COMPATIBILITY_PROFILE_BIT 0x00000002
#define GL_LINES_ADJACENCY                0x000A
#define GL_LINE_STRIP_ADJACENCY           0x000B
#define GL_TRIANGLES_ADJACENCY            0x000C
#define GL_TRIANGLE_STRIP_ADJACENCY       0x000D
#define GL_PROGRAM_POINT_SIZE             0x8642
#define GL_MAX_GEOMETRY_TEXTURE_IMAGE_UNITS 0x8C29
#define GL_FRAMEBUFFER_ATTACHMENT_LAYERED 0x8DA7
#define GL_FRAMEBUFFER_INCOMPLETE_LAYER_TARGETS 0x8DA8
#define GL_GEOMETRY_SHADER                0x8DD9
#define GL_GEOMETRY_VERTICES_OUT          0x8916
#define GL_GEOMETRY_INPUT_TYPE            0x8917
#define GL_GEOMETRY_OUTPUT_TYPE           0x8918
#define GL_MAX_GEOMETRY_UNIFORM_COMPONENTS 0x8DDF
#define GL_MAX_GEOMETRY_OUTPUT_VERTICES   0x8DE0
#define GL_MAX_GEOMETRY_TOTAL_OUTPUT_COMPONENTS 0x8DE1
#define GL_MAX_VERTEX_OUTPUT_COMPONENTS   0x9122
#define GL_MAX_GEOMETRY_INPUT_COMPONENTS  0x9123
#define GL_MAX_GEOMETRY_OUTPUT_COMPONENTS 0x9124
#define GL_MAX_FRAGMENT_INPUT_COMPONENTS  0x9125
#define GL_CONTEXT_PROFILE_MASK           0x9126
#define GL_DEPTH_CLAMP                    0x864F
#define GL_QUADS_FOLLOW_PROVOKING_VERTEX_CONVENTION 0x8E4C
#define GL_FIRST_VERTEX_CONVENTION        0x8E4D
#define GL_LAST_VERTEX_CONVENTION         0x8E4E
#define GL_PROVOKING_VERTEX               0x8E4F
#define GL_TEXTURE_CUBE_MAP_SEAMLESS      0x884F
#define GL_MAX_SERVER_WAIT_TIMEOUT        0x9111
#define GL_OBJECT_TYPE                    0x9112
#define GL_SYNC_CONDITION                 0x9113
#define GL_SYNC_STATUS                    0x9114
#define GL_SYNC_FLAGS                     0x9115
#define GL_SYNC_FENCE                     0x9116
#define GL_SYNC_GPU_COMMANDS_COMPLETE     0x9117
#define GL_UNSIGNALED                     0x9118
#define GL_SIGNALED                       0x9119
#define GL_ALREADY_SIGNALED               0x911A
#define GL_TIMEOUT_EXPIRED                0x911B
#define GL_CONDITION_SATISFIED            0x911C
#define GL_WAIT_FAILED                    0x911D
#define GL_TIMEOUT_IGNORED                0xFFFFFFFFFFFFFFFFull
#define GL_SYNC_FLUSH_COMMANDS_BIT        0x00000001
#define GL_SAMPLE_POSITION                0x8E50
#define GL_SAMPLE_MASK                    0x8E51
#define GL_SAMPLE_MASK_VALUE              0x8E52
#define GL_MAX_SAMPLE_MASK_WORDS          0x8E59
#define GL_TEXTURE_2D_MULTISAMPLE         0x9100
#define GL_PROXY_TEXTURE_2D_MULTISAMPLE   0x9101
#define GL_TEXTURE_2D_MULTISAMPLE_ARRAY   0x9102
#define GL_PROXY_TEXTURE_2D_MULTISAMPLE_ARRAY 0x9103
#define GL_TEXTURE_BINDING_2D_MULTISAMPLE 0x9104
#define GL_TEXTURE_BINDING_2D_MULTISAMPLE_ARRAY 0x9105
#define GL_TEXTURE_SAMPLES                0x9106
#define GL_TEXTURE_FIXED_SAMPLE_LOCATIONS 0x9107
#define GL_SAMPLER_2D_MULTISAMPLE         0x9108
#define GL_INT_SAMPLER_2D_MULTISAMPLE     0x9109
#define GL_UNSIGNED_INT_SAMPLER_2D_MULTISAMPLE 0x910A
#define GL_SAMPLER_2D_MULTISAMPLE_ARRAY   0x910B
#define GL_INT_SAMPLER_2D_MULTISAMPLE_ARRAY 0x910C
#define GL_UNSIGNED_INT_SAMPLER_2D_MULTISAMPLE_ARRAY 0x910D
#define GL_MAX_COLOR_TEXTURE_SAMPLES      0x910E
#define GL_MAX_DEPTH_TEXTURE_SAMPLES      0x910F
#define GL_MAX_INTEGER_SAMPLES            0x9110
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glDrawElementsBaseVertex (GLenum mode, GLsizei count, GLenum type, const void *indices, GLint basevertex);
GLAPI void APIENTRY glDrawRangeElementsBaseVertex (GLenum mode, GLuint start, GLuint end, GLsizei count, GLenum type, const void *indices, GLint basevertex);
GLAPI void APIENTRY glDrawElementsInstancedBaseVertex (GLenum mode, GLsizei count, GLenum type, const void *indices, GLsizei instancecount, GLint basevertex);
GLAPI void APIENTRY glMultiDrawElementsBaseVertex (GLenum mode, const GLsizei *count, GLenum type, const void *const*indices, GLsizei drawcount, const GLint *basevertex);
GLAPI void APIENTRY glProvokingVertex (GLenum mode);
GLAPI GLsync APIENTRY glFenceSync (GLenum condition, GLbitfield flags);
GLAPI GLboolean APIENTRY glIsSync (GLsync sync);
GLAPI void APIENTRY glDeleteSync (GLsync sync);
GLAPI GLenum APIENTRY glClientWaitSync (GLsync sync, GLbitfield flags, GLuint64 timeout);
GLAPI void APIENTRY glWaitSync (GLsync sync, GLbitfield flags, GLuint64 timeout);
GLAPI void APIENTRY glGetInteger64v (GLenum pname, GLint64 *data);
GLAPI void APIENTRY glGetSynciv (GLsync sync, GLenum pname, GLsizei count, GLsizei *length, GLint *values);
GLAPI void APIENTRY glGetInteger64i_v (GLenum target, GLuint index, GLint64 *data);
GLAPI void APIENTRY glGetBufferParameteri64v (GLenum target, GLenum pname, GLint64 *params);
GLAPI void APIENTRY glFramebufferTexture (GLenum target, GLenum attachment, GLuint texture, GLint level);
GLAPI void APIENTRY glTexImage2DMultisample (GLenum target, GLsizei samples, GLenum internalformat, GLsizei width, GLsizei height, GLboolean fixedsamplelocations);
GLAPI void APIENTRY glTexImage3DMultisample (GLenum target, GLsizei samples, GLenum internalformat, GLsizei width, GLsizei height, GLsizei depth, GLboolean fixedsamplelocations);
GLAPI void APIENTRY glGetMultisamplefv (GLenum pname, GLuint index, GLfloat *val);
GLAPI void APIENTRY glSampleMaski (GLuint maskNumber, GLbitfield mask);
#endif
#endif 

#ifndef GL_VERSION_3_3
#define GL_VERSION_3_3 1
#define GL_VERTEX_ATTRIB_ARRAY_DIVISOR    0x88FE
#define GL_SRC1_COLOR                     0x88F9
#define GL_ONE_MINUS_SRC1_COLOR           0x88FA
#define GL_ONE_MINUS_SRC1_ALPHA           0x88FB
#define GL_MAX_DUAL_SOURCE_DRAW_BUFFERS   0x88FC
#define GL_ANY_SAMPLES_PASSED             0x8C2F
#define GL_SAMPLER_BINDING                0x8919
#define GL_RGB10_A2UI                     0x906F
#define GL_TEXTURE_SWIZZLE_R              0x8E42
#define GL_TEXTURE_SWIZZLE_G              0x8E43
#define GL_TEXTURE_SWIZZLE_B              0x8E44
#define GL_TEXTURE_SWIZZLE_A              0x8E45
#define GL_TEXTURE_SWIZZLE_RGBA           0x8E46
#define GL_TIME_ELAPSED                   0x88BF
#define GL_TIMESTAMP                      0x8E28
#define GL_INT_2_10_10_10_REV             0x8D9F
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glBindFragDataLocationIndexed (GLuint program, GLuint colorNumber, GLuint index, const GLchar *name);
GLAPI GLint APIENTRY glGetFragDataIndex (GLuint program, const GLchar *name);
GLAPI void APIENTRY glGenSamplers (GLsizei count, GLuint *samplers);
GLAPI void APIENTRY glDeleteSamplers (GLsizei count, const GLuint *samplers);
GLAPI GLboolean APIENTRY glIsSampler (GLuint sampler);
GLAPI void APIENTRY glBindSampler (GLuint unit, GLuint sampler);
GLAPI void APIENTRY glSamplerParameteri (GLuint sampler, GLenum pname, GLint param);
GLAPI void APIENTRY glSamplerParameteriv (GLuint sampler, GLenum pname, const GLint *param);
GLAPI void APIENTRY glSamplerParameterf (GLuint sampler, GLenum pname, GLfloat param);
GLAPI void APIENTRY glSamplerParameterfv (GLuint sampler, GLenum pname, const GLfloat *param);
GLAPI void APIENTRY glSamplerParameterIiv (GLuint sampler, GLenum pname, const GLint *param);
GLAPI void APIENTRY glSamplerParameterIuiv (GLuint sampler, GLenum pname, const GLuint *param);
GLAPI void APIENTRY glGetSamplerParameteriv (GLuint sampler, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetSamplerParameterIiv (GLuint sampler, GLenum pname, GLint *params);
GLAPI void APIENTRY glGetSamplerParameterfv (GLuint sampler, GLenum pname, GLfloat *params);
GLAPI void APIENTRY glGetSamplerParameterIuiv (GLuint sampler, GLenum pname, GLuint *params);
GLAPI void APIENTRY glQueryCounter (GLuint id, GLenum target);
GLAPI void APIENTRY glGetQueryObjecti64v (GLuint id, GLenum pname, GLint64 *params);
GLAPI void APIENTRY glGetQueryObjectui64v (GLuint id, GLenum pname, GLuint64 *params);
GLAPI void APIENTRY glVertexAttribDivisor (GLuint index, GLuint divisor);
GLAPI void APIENTRY glVertexAttribP1ui (GLuint index, GLenum type, GLboolean normalized, GLuint value);
GLAPI void APIENTRY glVertexAttribP1uiv (GLuint index, GLenum type, GLboolean normalized, const GLuint *value);
GLAPI void APIENTRY glVertexAttribP2ui (GLuint index, GLenum type, GLboolean normalized, GLuint value);
GLAPI void APIENTRY glVertexAttribP2uiv (GLuint index, GLenum type, GLboolean normalized, const GLuint *value);
GLAPI void APIENTRY glVertexAttribP3ui (GLuint index, GLenum type, GLboolean normalized, GLuint value);
GLAPI void APIENTRY glVertexAttribP3uiv (GLuint index, GLenum type, GLboolean normalized, const GLuint *value);
GLAPI void APIENTRY glVertexAttribP4ui (GLuint index, GLenum type, GLboolean normalized, GLuint value);
GLAPI void APIENTRY glVertexAttribP4uiv (GLuint index, GLenum type, GLboolean normalized, const GLuint *value);
#endif
#endif 

#ifndef GL_VERSION_4_0
#define GL_VERSION_4_0 1
#define GL_SAMPLE_SHADING                 0x8C36
#define GL_MIN_SAMPLE_SHADING_VALUE       0x8C37
#define GL_MIN_PROGRAM_TEXTURE_GATHER_OFFSET 0x8E5E
#define GL_MAX_PROGRAM_TEXTURE_GATHER_OFFSET 0x8E5F
#define GL_TEXTURE_CUBE_MAP_ARRAY         0x9009
#define GL_TEXTURE_BINDING_CUBE_MAP_ARRAY 0x900A
#define GL_PROXY_TEXTURE_CUBE_MAP_ARRAY   0x900B
#define GL_SAMPLER_CUBE_MAP_ARRAY         0x900C
#define GL_SAMPLER_CUBE_MAP_ARRAY_SHADOW  0x900D
#define GL_INT_SAMPLER_CUBE_MAP_ARRAY     0x900E
#define GL_UNSIGNED_INT_SAMPLER_CUBE_MAP_ARRAY 0x900F
#define GL_DRAW_INDIRECT_BUFFER           0x8F3F
#define GL_DRAW_INDIRECT_BUFFER_BINDING   0x8F43
#define GL_GEOMETRY_SHADER_INVOCATIONS    0x887F
#define GL_MAX_GEOMETRY_SHADER_INVOCATIONS 0x8E5A
#define GL_MIN_FRAGMENT_INTERPOLATION_OFFSET 0x8E5B
#define GL_MAX_FRAGMENT_INTERPOLATION_OFFSET 0x8E5C
#define GL_FRAGMENT_INTERPOLATION_OFFSET_BITS 0x8E5D
#define GL_MAX_VERTEX_STREAMS             0x8E71
#define GL_DOUBLE_VEC2                    0x8FFC
#define GL_DOUBLE_VEC3                    0x8FFD
#define GL_DOUBLE_VEC4                    0x8FFE
#define GL_DOUBLE_MAT2                    0x8F46
#define GL_DOUBLE_MAT3                    0x8F47
#define GL_DOUBLE_MAT4                    0x8F48
#define GL_DOUBLE_MAT2x3                  0x8F49
#define GL_DOUBLE_MAT2x4                  0x8F4A
#define GL_DOUBLE_MAT3x2                  0x8F4B
#define GL_DOUBLE_MAT3x4                  0x8F4C
#define GL_DOUBLE_MAT4x2                  0x8F4D
#define GL_DOUBLE_MAT4x3                  0x8F4E
#define GL_ACTIVE_SUBROUTINES             0x8DE5
#define GL_ACTIVE_SUBROUTINE_UNIFORMS     0x8DE6
#define GL_ACTIVE_SUBROUTINE_UNIFORM_LOCATIONS 0x8E47
#define GL_ACTIVE_SUBROUTINE_MAX_LENGTH   0x8E48
#define GL_ACTIVE_SUBROUTINE_UNIFORM_MAX_LENGTH 0x8E49
#define GL_MAX_SUBROUTINES                0x8DE7
#define GL_MAX_SUBROUTINE_UNIFORM_LOCATIONS 0x8DE8
#define GL_NUM_COMPATIBLE_SUBROUTINES     0x8E4A
#define GL_COMPATIBLE_SUBROUTINES         0x8E4B
#define GL_PATCHES                        0x000E
#define GL_PATCH_VERTICES                 0x8E72
#define GL_PATCH_DEFAULT_INNER_LEVEL      0x8E73
#define GL_PATCH_DEFAULT_OUTER_LEVEL      0x8E74
#define GL_TESS_CONTROL_OUTPUT_VERTICES   0x8E75
#define GL_TESS_GEN_MODE                  0x8E76
#define GL_TESS_GEN_SPACING               0x8E77
#define GL_TESS_GEN_VERTEX_ORDER          0x8E78
#define GL_TESS_GEN_POINT_MODE            0x8E79
#define GL_ISOLINES                       0x8E7A
#define GL_FRACTIONAL_ODD                 0x8E7B
#define GL_FRACTIONAL_EVEN                0x8E7C
#define GL_MAX_PATCH_VERTICES             0x8E7D
#define GL_MAX_TESS_GEN_LEVEL             0x8E7E
#define GL_MAX_TESS_CONTROL_UNIFORM_COMPONENTS 0x8E7F
#define GL_MAX_TESS_EVALUATION_UNIFORM_COMPONENTS 0x8E80
#define GL_MAX_TESS_CONTROL_TEXTURE_IMAGE_UNITS 0x8E81
#define GL_MAX_TESS_EVALUATION_TEXTURE_IMAGE_UNITS 0x8E82
#define GL_MAX_TESS_CONTROL_OUTPUT_COMPONENTS 0x8E83
#define GL_MAX_TESS_PATCH_COMPONENTS      0x8E84
#define GL_MAX_TESS_CONTROL_TOTAL_OUTPUT_COMPONENTS 0x8E85
#define GL_MAX_TESS_EVALUATION_OUTPUT_COMPONENTS 0x8E86
#define GL_MAX_TESS_CONTROL_UNIFORM_BLOCKS 0x8E89
#define GL_MAX_TESS_EVALUATION_UNIFORM_BLOCKS 0x8E8A
#define GL_MAX_TESS_CONTROL_INPUT_COMPONENTS 0x886C
#define GL_MAX_TESS_EVALUATION_INPUT_COMPONENTS 0x886D
#define GL_MAX_COMBINED_TESS_CONTROL_UNIFORM_COMPONENTS 0x8E1E
#define GL_MAX_COMBINED_TESS_EVALUATION_UNIFORM_COMPONENTS 0x8E1F
#define GL_UNIFORM_BLOCK_REFERENCED_BY_TESS_CONTROL_SHADER 0x84F0
#define GL_UNIFORM_BLOCK_REFERENCED_BY_TESS_EVALUATION_SHADER 0x84F1
#define GL_TESS_EVALUATION_SHADER         0x8E87
#define GL_TESS_CONTROL_SHADER            0x8E88
#define GL_TRANSFORM_FEEDBACK             0x8E22
#define GL_TRANSFORM_FEEDBACK_BUFFER_PAUSED 0x8E23
#define GL_TRANSFORM_FEEDBACK_BUFFER_ACTIVE 0x8E24
#define GL_TRANSFORM_FEEDBACK_BINDING     0x8E25
#define GL_MAX_TRANSFORM_FEEDBACK_BUFFERS 0x8E70
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glMinSampleShading (GLfloat value);
GLAPI void APIENTRY glBlendEquationi (GLuint buf, GLenum mode);
GLAPI void APIENTRY glBlendEquationSeparatei (GLuint buf, GLenum modeRGB, GLenum modeAlpha);
GLAPI void APIENTRY glBlendFunci (GLuint buf, GLenum src, GLenum dst);
GLAPI void APIENTRY glBlendFuncSeparatei (GLuint buf, GLenum srcRGB, GLenum dstRGB, GLenum srcAlpha, GLenum dstAlpha);
GLAPI void APIENTRY glDrawArraysIndirect (GLenum mode, const void *indirect);
GLAPI void APIENTRY glDrawElementsIndirect (GLenum mode, GLenum type, const void *indirect);
GLAPI void APIENTRY glUniform1d (GLint location, GLdouble x);
GLAPI void APIENTRY glUniform2d (GLint location, GLdouble x, GLdouble y);
GLAPI void APIENTRY glUniform3d (GLint location, GLdouble x, GLdouble y, GLdouble z);
GLAPI void APIENTRY glUniform4d (GLint location, GLdouble x, GLdouble y, GLdouble z, GLdouble w);
GLAPI void APIENTRY glUniform1dv (GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glUniform2dv (GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glUniform3dv (GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glUniform4dv (GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix2dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix3dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix4dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix2x3dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix2x4dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix3x2dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix3x4dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix4x2dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glUniformMatrix4x3dv (GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glGetUniformdv (GLuint program, GLint location, GLdouble *params);
GLAPI GLint APIENTRY glGetSubroutineUniformLocation (GLuint program, GLenum shadertype, const GLchar *name);
GLAPI GLuint APIENTRY glGetSubroutineIndex (GLuint program, GLenum shadertype, const GLchar *name);
GLAPI void APIENTRY glGetActiveSubroutineUniformiv (GLuint program, GLenum shadertype, GLuint index, GLenum pname, GLint *values);
GLAPI void APIENTRY glGetActiveSubroutineUniformName (GLuint program, GLenum shadertype, GLuint index, GLsizei bufSize, GLsizei *length, GLchar *name);
GLAPI void APIENTRY glGetActiveSubroutineName (GLuint program, GLenum shadertype, GLuint index, GLsizei bufSize, GLsizei *length, GLchar *name);
GLAPI void APIENTRY glUniformSubroutinesuiv (GLenum shadertype, GLsizei count, const GLuint *indices);
GLAPI void APIENTRY glGetUniformSubroutineuiv (GLenum shadertype, GLint location, GLuint *params);
GLAPI void APIENTRY glGetProgramStageiv (GLuint program, GLenum shadertype, GLenum pname, GLint *values);
GLAPI void APIENTRY glPatchParameteri (GLenum pname, GLint value);
GLAPI void APIENTRY glPatchParameterfv (GLenum pname, const GLfloat *values);
GLAPI void APIENTRY glBindTransformFeedback (GLenum target, GLuint id);
GLAPI void APIENTRY glDeleteTransformFeedbacks (GLsizei n, const GLuint *ids);
GLAPI void APIENTRY glGenTransformFeedbacks (GLsizei n, GLuint *ids);
GLAPI GLboolean APIENTRY glIsTransformFeedback (GLuint id);
GLAPI void APIENTRY glPauseTransformFeedback (void);
GLAPI void APIENTRY glResumeTransformFeedback (void);
GLAPI void APIENTRY glDrawTransformFeedback (GLenum mode, GLuint id);
GLAPI void APIENTRY glDrawTransformFeedbackStream (GLenum mode, GLuint id, GLuint stream);
GLAPI void APIENTRY glBeginQueryIndexed (GLenum target, GLuint index, GLuint id);
GLAPI void APIENTRY glEndQueryIndexed (GLenum target, GLuint index);
GLAPI void APIENTRY glGetQueryIndexediv (GLenum target, GLuint index, GLenum pname, GLint *params);
#endif
#endif 

#ifndef GL_VERSION_4_1
#define GL_VERSION_4_1 1
#define GL_FIXED                          0x140C
#define GL_IMPLEMENTATION_COLOR_READ_TYPE 0x8B9A
#define GL_IMPLEMENTATION_COLOR_READ_FORMAT 0x8B9B
#define GL_LOW_FLOAT                      0x8DF0
#define GL_MEDIUM_FLOAT                   0x8DF1
#define GL_HIGH_FLOAT                     0x8DF2
#define GL_LOW_INT                        0x8DF3
#define GL_MEDIUM_INT                     0x8DF4
#define GL_HIGH_INT                       0x8DF5
#define GL_SHADER_COMPILER                0x8DFA
#define GL_SHADER_BINARY_FORMATS          0x8DF8
#define GL_NUM_SHADER_BINARY_FORMATS      0x8DF9
#define GL_MAX_VERTEX_UNIFORM_VECTORS     0x8DFB
#define GL_MAX_VARYING_VECTORS            0x8DFC
#define GL_MAX_FRAGMENT_UNIFORM_VECTORS   0x8DFD
#define GL_RGB565                         0x8D62
#define GL_PROGRAM_BINARY_RETRIEVABLE_HINT 0x8257
#define GL_PROGRAM_BINARY_LENGTH          0x8741
#define GL_NUM_PROGRAM_BINARY_FORMATS     0x87FE
#define GL_PROGRAM_BINARY_FORMATS         0x87FF
#define GL_VERTEX_SHADER_BIT              0x00000001
#define GL_FRAGMENT_SHADER_BIT            0x00000002
#define GL_GEOMETRY_SHADER_BIT            0x00000004
#define GL_TESS_CONTROL_SHADER_BIT        0x00000008
#define GL_TESS_EVALUATION_SHADER_BIT     0x00000010
#define GL_ALL_SHADER_BITS                0xFFFFFFFF
#define GL_PROGRAM_SEPARABLE              0x8258
#define GL_ACTIVE_PROGRAM                 0x8259
#define GL_PROGRAM_PIPELINE_BINDING       0x825A
#define GL_MAX_VIEWPORTS                  0x825B
#define GL_VIEWPORT_SUBPIXEL_BITS         0x825C
#define GL_VIEWPORT_BOUNDS_RANGE          0x825D
#define GL_LAYER_PROVOKING_VERTEX         0x825E
#define GL_VIEWPORT_INDEX_PROVOKING_VERTEX 0x825F
#define GL_UNDEFINED_VERTEX               0x8260
#ifdef GL_GLEXT_PROTOTYPES
GLAPI void APIENTRY glReleaseShaderCompiler (void);
GLAPI void APIENTRY glShaderBinary (GLsizei count, const GLuint *shaders, GLenum binaryFormat, const void *binary, GLsizei length);
GLAPI void APIENTRY glGetShaderPrecisionFormat (GLenum shadertype, GLenum precisiontype, GLint *range, GLint *precision);
GLAPI void APIENTRY glDepthRangef (GLfloat n, GLfloat f);
GLAPI void APIENTRY glClearDepthf (GLfloat d);
GLAPI void APIENTRY glGetProgramBinary (GLuint program, GLsizei bufSize, GLsizei *length, GLenum *binaryFormat, void *binary);
GLAPI void APIENTRY glProgramBinary (GLuint program, GLenum binaryFormat, const void *binary, GLsizei length);
GLAPI void APIENTRY glProgramParameteri (GLuint program, GLenum pname, GLint value);
GLAPI void APIENTRY glUseProgramStages (GLuint pipeline, GLbitfield stages, GLuint program);
GLAPI void APIENTRY glActiveShaderProgram (GLuint pipeline, GLuint program);
GLAPI GLuint APIENTRY glCreateShaderProgramv (GLenum type, GLsizei count, const GLchar *const*strings);
GLAPI void APIENTRY glBindProgramPipeline (GLuint pipeline);
GLAPI void APIENTRY glDeleteProgramPipelines (GLsizei n, const GLuint *pipelines);
GLAPI void APIENTRY glGenProgramPipelines (GLsizei n, GLuint *pipelines);
GLAPI GLboolean APIENTRY glIsProgramPipeline (GLuint pipeline);
GLAPI void APIENTRY glGetProgramPipelineiv (GLuint pipeline, GLenum pname, GLint *params);
GLAPI void APIENTRY glProgramUniform1i (GLuint program, GLint location, GLint v0);
GLAPI void APIENTRY glProgramUniform1iv (GLuint program, GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glProgramUniform1f (GLuint program, GLint location, GLfloat v0);
GLAPI void APIENTRY glProgramUniform1fv (GLuint program, GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glProgramUniform1d (GLuint program, GLint location, GLdouble v0);
GLAPI void APIENTRY glProgramUniform1dv (GLuint program, GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glProgramUniform1ui (GLuint program, GLint location, GLuint v0);
GLAPI void APIENTRY glProgramUniform1uiv (GLuint program, GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glProgramUniform2i (GLuint program, GLint location, GLint v0, GLint v1);
GLAPI void APIENTRY glProgramUniform2iv (GLuint program, GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glProgramUniform2f (GLuint program, GLint location, GLfloat v0, GLfloat v1);
GLAPI void APIENTRY glProgramUniform2fv (GLuint program, GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glProgramUniform2d (GLuint program, GLint location, GLdouble v0, GLdouble v1);
GLAPI void APIENTRY glProgramUniform2dv (GLuint program, GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glProgramUniform2ui (GLuint program, GLint location, GLuint v0, GLuint v1);
GLAPI void APIENTRY glProgramUniform2uiv (GLuint program, GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glProgramUniform3i (GLuint program, GLint location, GLint v0, GLint v1, GLint v2);
GLAPI void APIENTRY glProgramUniform3iv (GLuint program, GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glProgramUniform3f (GLuint program, GLint location, GLfloat v0, GLfloat v1, GLfloat v2);
GLAPI void APIENTRY glProgramUniform3fv (GLuint program, GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glProgramUniform3d (GLuint program, GLint location, GLdouble v0, GLdouble v1, GLdouble v2);
GLAPI void APIENTRY glProgramUniform3dv (GLuint program, GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glProgramUniform3ui (GLuint program, GLint location, GLuint v0, GLuint v1, GLuint v2);
GLAPI void APIENTRY glProgramUniform3uiv (GLuint program, GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glProgramUniform4i (GLuint program, GLint location, GLint v0, GLint v1, GLint v2, GLint v3);
GLAPI void APIENTRY glProgramUniform4iv (GLuint program, GLint location, GLsizei count, const GLint *value);
GLAPI void APIENTRY glProgramUniform4f (GLuint program, GLint location, GLfloat v0, GLfloat v1, GLfloat v2, GLfloat v3);
GLAPI void APIENTRY glProgramUniform4fv (GLuint program, GLint location, GLsizei count, const GLfloat *value);
GLAPI void APIENTRY glProgramUniform4d (GLuint program, GLint location, GLdouble v0, GLdouble v1, GLdouble v2, GLdouble v3);
GLAPI void APIENTRY glProgramUniform4dv (GLuint program, GLint location, GLsizei count, const GLdouble *value);
GLAPI void APIENTRY glProgramUniform4ui (GLuint program, GLint location, GLuint v0, GLuint v1, GLuint v2, GLuint v3);
GLAPI void APIENTRY glProgramUniform4uiv (GLuint program, GLint location, GLsizei count, const GLuint *value);
GLAPI void APIENTRY glProgramUniformMatrix2fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix3fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix4fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix2dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix3dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix4dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix2x3fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix3x2fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix2x4fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix4x2fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix3x4fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix4x3fv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLfloat *value);
GLAPI void APIENTRY glProgramUniformMatrix2x3dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix3x2dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix2x4dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix4x2dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix3x4dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glProgramUniformMatrix4x3dv (GLuint program, GLint location, GLsizei count, GLboolean transpose, const GLdouble *value);
GLAPI void APIENTRY glValidateProgramPipeline (GLuint pipeline);
GLAPI void APIENTRY glGetProgramPipelineInfoLog (GLuint pipeline, GLsizei bufSize, GLsizei *length, GLchar *infoLog);
GLAPI void APIENTRY glVertexAttribL1d (GLuint index, GLdouble x);
GLAPI void APIENTRY glVertexAttribL2d (GLuint index, GLdouble x, GLdouble y);
GLAPI void APIENTRY glVertexAttribL3d (GLuint index, GLdouble x, GLdouble y, GLdouble z);
GLAPI void APIENTRY glVertexAttribL4d (GLuint index, GLdouble x, GLdouble y, GLdouble z, GLdouble w);
GLAPI void APIENTRY glVertexAttribL1dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttribL2dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttribL3dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttribL4dv (GLuint index, const GLdouble *v);
GLAPI void APIENTRY glVertexAttribLPointer (GLuint index, GLint size, GLenum type, GLsizei stride, const void *pointer);
GLAPI void APIENTRY glGetVertexAttribLdv (GLuint index, GLenum pname, GLdouble *params);
GLAPI void APIENTRY glViewportArrayv (GLuint first, GLsizei count, const GLfloat *v);
GLAPI void APIENTRY glViewportIndexedf (GLuint index, GLfloat x, GLfloat y, GLfloat w, GLfloat h);
GLAPI void APIENTRY glViewportIndexedfv (GLuint index, const GLfloat *v);
GLAPI void APIENTRY glScissorArrayv (GLuint first, GLsizei count, const GLint *v);
GLAPI void APIENTRY glScissorIndexed (GLuint index, GLint left, GLint bottom, GLsizei width, GLsizei height);
GLAPI void APIENTRY glScissorIndexedv (GLuint index, const GLint *v);
GLAPI void APIENTRY glDepthRangeArrayv (GLuint first, GLsizei count, const GLdouble *v);
GLAPI void APIENTRY glDepthRangeIndexed (GLuint index, GLdouble n, GLdouble f);
GLAPI void APIENTRY glGetFloati_v (GLenum target, GLuint index, GLfloat *data);
GLAPI void APIENTRY glGetDoublei_v (GLenum target, GLuint index, GLdouble *data);
#endif
#endif 


#ifdef __cplusplus
}
#endif
#endif

#ifndef GL_EXT_framebuffer_object
#define GL_EXT_framebuffer_object 1
#define GL_FRAMEBUFFER_EXT 0x8D40
#define GL_RENDERBUFFER_EXT 0x8D41
#define GL_FRAMEBUFFER_COMPLETE_EXT 0x8CD5
#define GL_COLOR_ATTACHMENT0_EXT 0x8CE0
#define GL_DEPTH_ATTACHMENT_EXT 0x8D00
#define GL_STENCIL_ATTACHMENT_EXT 0x8D20
#define GL_FRAMEBUFFER_BINDING_EXT 0x8CA6
#define GL_RENDERBUFFER_BINDING_EXT 0x8CA7
#define GL_RENDERBUFFER_WIDTH_EXT 0x8D42
#define GL_RENDERBUFFER_HEIGHT_EXT 0x8D43
#define GL_RENDERBUFFER_INTERNAL_FORMAT_EXT 0x8D44
#define GL_MAX_RENDERBUFFER_SIZE_EXT 0x84E8
#define GL_FRAMEBUFFER_UNSUPPORTED_EXT 0x8CDD
#ifdef __cplusplus
extern "C" {
#endif
GLAPI GLboolean APIENTRY glIsRenderbufferEXT (GLuint renderbuffer);
GLAPI void APIENTRY glBindRenderbufferEXT (GLenum target, GLuint renderbuffer);
GLAPI void APIENTRY glDeleteRenderbuffersEXT (GLsizei n, const GLuint *renderbuffers);
GLAPI void APIENTRY glGenRenderbuffersEXT (GLsizei n, GLuint *renderbuffers);
GLAPI void APIENTRY glRenderbufferStorageEXT (GLenum target, GLenum internalformat, GLsizei width, GLsizei height);
GLAPI void APIENTRY glGetRenderbufferParameterivEXT (GLenum target, GLenum pname, GLint *params);
GLAPI GLboolean APIENTRY glIsFramebufferEXT (GLuint framebuffer);
GLAPI void APIENTRY glBindFramebufferEXT (GLenum target, GLuint framebuffer);
GLAPI void APIENTRY glDeleteFramebuffersEXT (GLsizei n, const GLuint *framebuffers);
GLAPI void APIENTRY glGenFramebuffersEXT (GLsizei n, GLuint *framebuffers);
GLAPI GLenum APIENTRY glCheckFramebufferStatusEXT (GLenum target);
GLAPI void APIENTRY glFramebufferTexture1DEXT (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level);
GLAPI void APIENTRY glFramebufferTexture2DEXT (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level);
GLAPI void APIENTRY glFramebufferTexture3DEXT (GLenum target, GLenum attachment, GLenum textarget, GLuint texture, GLint level, GLint zoffset);
GLAPI void APIENTRY glFramebufferRenderbufferEXT (GLenum target, GLenum attachment, GLenum renderbuffertarget, GLuint renderbuffer);
GLAPI void APIENTRY glGetFramebufferAttachmentParameterivEXT (GLenum target, GLenum attachment, GLenum pname, GLint *params);
GLAPI void APIENTRY glGenerateMipmapEXT (GLenum target);
#ifdef __cplusplus
}
#endif
#endif
`,
  "OpenGL/gl3ext.h": "/* mac-decomp-tools stand-in */\n#include <OpenGL/gl3.h>\n#include <OpenGL/OpenGL.h>\n",
  "OpenGL/glext.h": "/* mac-decomp-tools stand-in */\n#include <OpenGL/gl3.h>\n#include <OpenGL/OpenGL.h>\n",
  "OpenGL/gltypes.h": "/* Stand-in for <OpenGL/gltypes.h> (mac-decomp-tools, MIT): the same types as Khronos glcorearb.h. */\n#ifndef _DC_GLTYPES_H\n#define _DC_GLTYPES_H\n#include <KHR/khrplatform.h>\ntypedef void GLvoid; typedef unsigned int GLenum; typedef khronos_float_t GLfloat; typedef int GLint; typedef int GLsizei; typedef unsigned int GLbitfield;\ntypedef double GLdouble; typedef unsigned int GLuint; typedef unsigned char GLboolean; typedef khronos_uint8_t GLubyte; typedef khronos_int8_t GLbyte;\ntypedef khronos_int16_t GLshort; typedef khronos_uint16_t GLushort; typedef char GLchar; typedef khronos_ssize_t GLsizeiptr; typedef khronos_intptr_t GLintptr;\ntypedef khronos_int64_t GLint64; typedef khronos_uint64_t GLuint64; typedef struct __GLsync *GLsync; typedef khronos_uint16_t GLhalf; typedef khronos_float_t GLclampf; typedef double GLclampd;\n#endif\n",
  "QuartzCore/QuartzCore.h": "#include <CoreGraphics/CoreGraphics.h>\n",
  "mach/mach.h": '/* Stand-in for <mach/mach.h> (mac-decomp-tools, MIT): the minimal SDK lacks it. Port and task types, mach_task_self(). */\n#ifndef _DC_MACH_MACH_H\n#define _DC_MACH_MACH_H\n#include <mach/boolean.h>\n#include <mach/kern_return.h>\n#include <mach/port.h>\n#include <mach/message.h>\n#include <mach/mach_time.h>\n#ifdef __cplusplus\nextern "C" {\n#endif\ntypedef mach_port_t task_t, task_name_t, thread_t, thread_act_t, ipc_space_t, host_t, host_name_port_t, task_port_t, thread_port_t, semaphore_t, clock_serv_t;\nextern mach_port_t mach_task_self_;\n#define mach_task_self() mach_task_self_\n#define current_task() mach_task_self()\nmach_port_t mach_host_self(void);\nmach_port_t mach_thread_self(void);\nkern_return_t mach_port_deallocate(ipc_space_t task, mach_port_name_t name);\nkern_return_t semaphore_create(task_t task, semaphore_t *semaphore, int policy, int value);\nkern_return_t semaphore_destroy(task_t task, semaphore_t semaphore);\nkern_return_t semaphore_signal(semaphore_t semaphore);\nkern_return_t semaphore_wait(semaphore_t semaphore);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "mach/mach_time.h": '/* Stand-in for <mach/mach_time.h> (mac-decomp-tools, MIT). */\n#ifndef _DC_MACH_MACH_TIME_H\n#define _DC_MACH_MACH_TIME_H\n#include <stdint.h>\n#include <mach/kern_return.h>\nstruct mach_timebase_info { uint32_t numer; uint32_t denom; };\ntypedef struct mach_timebase_info *mach_timebase_info_t;\ntypedef struct mach_timebase_info mach_timebase_info_data_t;\n#ifdef __cplusplus\nextern "C" {\n#endif\nkern_return_t mach_timebase_info(mach_timebase_info_t info);\nuint64_t mach_absolute_time(void);\nuint64_t mach_continuous_time(void);\nkern_return_t mach_wait_until(uint64_t deadline);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "netdb.h": `/*
 * Copyright (c) 2000-2009 Apple Inc. All rights reserved.
 *
 * @APPLE_LICENSE_HEADER_START@
 * 
 * This file contains Original Code and/or Modifications of Original Code
 * as defined in and that are subject to the Apple Public Source License
 * Version 2.0 (the 'License'). You may not use this file except in
 * compliance with the License. Please obtain a copy of the License at
 * http://www.opensource.apple.com/apsl/ and read it before using this
 * file.
 * 
 * The Original Code and all software distributed under the License are
 * distributed on an 'AS IS' basis, WITHOUT WARRANTY OF ANY KIND, EITHER
 * EXPRESS OR IMPLIED, AND APPLE HEREBY DISCLAIMS ALL SUCH WARRANTIES,
 * INCLUDING WITHOUT LIMITATION, ANY WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE, QUIET ENJOYMENT OR NON-INFRINGEMENT.
 * Please see the License for the specific language governing rights and
 * limitations under the License.
 * 
 * @APPLE_LICENSE_HEADER_END@
 */
/*
 * ++Copyright++ 1980, 1983, 1988, 1993
 * -
 * Copyright (c) 1980, 1983, 1988, 1993
 *	The Regents of the University of California.  All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. All advertising materials mentioning features or use of this software
 *    must display the following acknowledgement:
 *	This product includes software developed by the University of
 *	California, Berkeley and its contributors.
 * 4. Neither the name of the University nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE REGENTS AND CONTRIBUTORS \`\`AS IS'' AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE REGENTS OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 *
 * -
 * Portions Copyright (c) 1993 by Digital Equipment Corporation.
 *
 * Permission to use, copy, modify, and distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies, and that
 * the name of Digital Equipment Corporation not be used in advertising or
 * publicity pertaining to distribution of the document or software without
 * specific, written prior permission.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND DIGITAL EQUIPMENT CORP. DISCLAIMS ALL
 * WARRANTIES WITH REGARD TO THIS SOFTWARE, INCLUDING ALL IMPLIED WARRANTIES
 * OF MERCHANTABILITY AND FITNESS.   IN NO EVENT SHALL DIGITAL EQUIPMENT
 * CORPORATION BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL
 * DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR
 * PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS
 * ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS
 * SOFTWARE.
 * -
 * --Copyright--
 */

/*
 *      @(#)netdb.h	8.1 (Berkeley) 6/2/93
 */

#ifndef _NETDB_H_
#define _NETDB_H_

#include <_types.h>
#include <sys/_types/_size_t.h>
#include <sys/_types/_socklen_t.h>

#include <stdint.h>
#include <netinet/in.h>		/* IPPORT_RESERVED */

#ifndef _PATH_HEQUIV
# define	_PATH_HEQUIV	"/etc/hosts.equiv"
#endif
#define	_PATH_HOSTS	"/etc/hosts"
#define	_PATH_NETWORKS	"/etc/networks"
#define	_PATH_PROTOCOLS	"/etc/protocols"
#define	_PATH_SERVICES	"/etc/services"

extern int h_errno;

#ifndef IPPORT_RESERVED
#define	IPPORT_RESERVED		__DARWIN_IPPORT_RESERVED
#endif

/*
 * Structures returned by network data base library.  All addresses are
 * supplied in host order, and returned in network order (suitable for
 * use in system calls).
 */
struct hostent {
	char	*h_name;	/* official name of host */
	char	**h_aliases;	/* alias list */
	int	h_addrtype;	/* host address type */
	int	h_length;	/* length of address */
	char	**h_addr_list;	/* list of addresses from name server */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	h_addr	h_addr_list[0]	/* address, for backward compatibility */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
};

/*
 * Assumption here is that a network number
 * fits in an unsigned long -- probably a poor one.
 */
struct netent {
	char		*n_name;	/* official name of net */
	char		**n_aliases;	/* alias list */
	int		n_addrtype;	/* net address type */
	uint32_t	n_net;		/* network # */
};

struct servent {
	char	*s_name;	/* official service name */
	char	**s_aliases;	/* alias list */
	int	s_port;		/* port # */
	char	*s_proto;	/* protocol to use */
};

struct protoent {
	char	*p_name;	/* official protocol name */
	char	**p_aliases;	/* alias list */
	int	p_proto;	/* protocol # */
};

struct addrinfo {
	int	ai_flags;	/* AI_PASSIVE, AI_CANONNAME, AI_NUMERICHOST */
	int	ai_family;	/* PF_xxx */
	int	ai_socktype;	/* SOCK_xxx */
	int	ai_protocol;	/* 0 or IPPROTO_xxx for IPv4 and IPv6 */
	socklen_t ai_addrlen;	/* length of ai_addr */
	char	*ai_canonname;	/* canonical name for hostname */
	struct	sockaddr *ai_addr;	/* binary address */
	struct	addrinfo *ai_next;	/* next structure in linked list */
};

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
struct rpcent {
        char    *r_name;        /* name of server for this rpc program */
        char    **r_aliases;    /* alias list */
        int     r_number;       /* rpc program number */
};
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/*
 * Error return codes from gethostbyname() and gethostbyaddr()
 * (left in h_errno).
 */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	NETDB_INTERNAL	-1	/* see errno */
#define	NETDB_SUCCESS	0	/* no problem */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	HOST_NOT_FOUND	1 /* Authoritative Answer Host not found */
#define	TRY_AGAIN	2 /* Non-Authoritative Host not found, or SERVERFAIL */
#define	NO_RECOVERY	3 /* Non recoverable errors, FORMERR, REFUSED, NOTIMP */
#define	NO_DATA		4 /* Valid name, no data record of requested type */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	NO_ADDRESS	NO_DATA		/* no address, look for MX record */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
/*
 * Error return codes from getaddrinfo()
 */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	EAI_ADDRFAMILY	 1	/* address family for hostname not supported */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	EAI_AGAIN	 2	/* temporary failure in name resolution */
#define	EAI_BADFLAGS	 3	/* invalid value for ai_flags */
#define	EAI_FAIL	 4	/* non-recoverable failure in name resolution */
#define	EAI_FAMILY	 5	/* ai_family not supported */
#define	EAI_MEMORY	 6	/* memory allocation failure */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	EAI_NODATA	 7	/* no address associated with hostname */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	EAI_NONAME	 8	/* hostname nor servname provided, or not known */
#define	EAI_SERVICE	 9	/* servname not supported for ai_socktype */
#define	EAI_SOCKTYPE	10	/* ai_socktype not supported */
#define	EAI_SYSTEM	11	/* system error returned in errno */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	EAI_BADHINTS	12	/* invalid value for hints */
#define	EAI_PROTOCOL	13	/* resolved protocol is unknown */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	EAI_OVERFLOW	14	/* argument buffer overflow */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	EAI_MAX		15
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/*
 * Flag values for getaddrinfo()
 */
#define	AI_PASSIVE	0x00000001 /* get address to use bind() */
#define	AI_CANONNAME	0x00000002 /* fill ai_canonname */
#define	AI_NUMERICHOST	0x00000004 /* prevent host name resolution */
#define	AI_NUMERICSERV	0x00001000 /* prevent service name resolution */
/* valid flags for addrinfo (not a standard def, apps should not use it) */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define AI_MASK \\
    (AI_PASSIVE | AI_CANONNAME | AI_NUMERICHOST | AI_NUMERICSERV | \\
    AI_ADDRCONFIG)

#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	AI_ALL		0x00000100 /* IPv6 and IPv4-mapped (with AI_V4MAPPED) */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	AI_V4MAPPED_CFG	0x00000200 /* accept IPv4-mapped if kernel supports */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	AI_ADDRCONFIG	0x00000400 /* only if any address is assigned */
#define	AI_V4MAPPED	0x00000800 /* accept IPv4-mapped IPv6 address */
/* special recommended flags for getipnodebyname */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	AI_DEFAULT	(AI_V4MAPPED_CFG | AI_ADDRCONFIG)
/* If the hints pointer is null or ai_flags is zero, getaddrinfo() automatically defaults to the AI_DEFAULT behavior.
 * To override this default behavior, thereby causing unusable addresses to be included in the results, pass any nonzero
 * value for ai_flags, by setting any desired flag values, or by setting AI_UNUSABLE if no other flags are desired. */
#define	AI_UNUSABLE	0x10000000 /* return addresses even if unusable (i.e. opposite of AI_DEFAULT) */
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/*
 * Constants for getnameinfo()
 */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	NI_MAXHOST	1025
#define	NI_MAXSERV	32
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
/*
 * Flag values for getnameinfo()
 */
#define	NI_NOFQDN	0x00000001
#define	NI_NUMERICHOST	0x00000002
#define	NI_NAMEREQD	0x00000004
#define	NI_NUMERICSERV	0x00000008
#define	NI_NUMERICSCOPE 0x00000100
#define	NI_DGRAM	0x00000010
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define NI_WITHSCOPEID	0x00000020

/*
 * Scope delimit character
 */
#define	SCOPE_DELIMITER	'%'
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

__BEGIN_DECLS

void		endhostent(void);
void		endnetent(void);
void		endprotoent(void);
void		endservent(void);

void		freeaddrinfo(struct addrinfo *);
const char	*gai_strerror(int);
int		getaddrinfo(const char * __restrict, const char * __restrict,
			    const struct addrinfo * __restrict,
			    struct addrinfo ** __restrict);
struct hostent	*gethostbyaddr(const void *, socklen_t, int);
struct hostent	*gethostbyname(const char *);
struct hostent	*gethostent(void);
int             getnameinfo(const struct sockaddr * __restrict, socklen_t,
			      char * __restrict, socklen_t, char * __restrict,
			      socklen_t, int);
struct netent	*getnetbyaddr(uint32_t, int);
struct netent	*getnetbyname(const char *);
struct netent	*getnetent(void);
struct protoent	*getprotobyname(const char *);
struct protoent	*getprotobynumber(int);
struct protoent	*getprotoent(void);
struct servent	*getservbyname(const char *, const char *);
struct servent	*getservbyport(int, const char *);
struct servent	*getservent(void);
void		sethostent(int);
/* void		sethostfile(const char *); */
void		setnetent(int);
void		setprotoent(int);
void		setservent(int);

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
void		freehostent(struct hostent *);
struct hostent	*gethostbyname2(const char *, int);
struct hostent	*getipnodebyaddr(const void *, size_t, int, int *);
struct hostent	*getipnodebyname(const char *, int, int, int *);
struct rpcent	*getrpcbyname(const char *name);
#ifdef __LP64__
struct rpcent	*getrpcbynumber(int number);
#else
struct rpcent	*getrpcbynumber(long number);
#endif
struct rpcent	*getrpcent(void);
void		setrpcent(int stayopen);
void		endrpcent(void);
void		herror(const char *);
const char	*hstrerror(int);
int			innetgr(const char *, const char *, const char *, const char *);
int			getnetgrent(char **, char **, char **);
void		endnetgrent(void);
void		setnetgrent(const char *);
#endif /* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

__END_DECLS

#endif /* !_NETDB_H_ */
`,
  "netinet6/in6.h": `/*
 * Copyright (c) 2008-2018 Apple Inc. All rights reserved.
 *
 * @APPLE_OSREFERENCE_LICENSE_HEADER_START@
 *
 * This file contains Original Code and/or Modifications of Original Code
 * as defined in and that are subject to the Apple Public Source License
 * Version 2.0 (the 'License'). You may not use this file except in
 * compliance with the License. The rights granted to you under the License
 * may not be used to create, or enable the creation or redistribution of,
 * unlawful or unlicensed copies of an Apple operating system, or to
 * circumvent, violate, or enable the circumvention or violation of, any
 * terms of an Apple operating system software license agreement.
 *
 * Please obtain a copy of the License at
 * http://www.opensource.apple.com/apsl/ and read it before using this file.
 *
 * The Original Code and all software distributed under the License are
 * distributed on an 'AS IS' basis, WITHOUT WARRANTY OF ANY KIND, EITHER
 * EXPRESS OR IMPLIED, AND APPLE HEREBY DISCLAIMS ALL SUCH WARRANTIES,
 * INCLUDING WITHOUT LIMITATION, ANY WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE, QUIET ENJOYMENT OR NON-INFRINGEMENT.
 * Please see the License for the specific language governing rights and
 * limitations under the License.
 *
 * @APPLE_OSREFERENCE_LICENSE_HEADER_END@
 */

/*
 * Copyright (C) 1995, 1996, 1997, and 1998 WIDE Project.
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the project nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE PROJECT AND CONTRIBUTORS \`\`AS IS'' AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE PROJECT OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 */

/*
 * Copyright (c) 1982, 1986, 1990, 1993
 *	The Regents of the University of California.  All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. All advertising materials mentioning features or use of this software
 *    must display the following acknowledgement:
 *	This product includes software developed by the University of
 *	California, Berkeley and its contributors.
 * 4. Neither the name of the University nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE REGENTS AND CONTRIBUTORS \`\`AS IS'' AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE REGENTS OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 *
 *	@(#)in.h	8.3 (Berkeley) 1/3/94
 */

#ifndef __KAME_NETINET_IN_H_INCLUDED_
#error "do not include netinet6/in6.h directly, include netinet/in.h. " \\
	" see RFC2553"
#endif

#ifndef _NETINET6_IN6_H_
#define	_NETINET6_IN6_H_
#include <sys/appleapiopts.h>
#include <sys/_types.h>
#include <sys/_types/_sa_family_t.h>

/*
 * Identification of the network protocol stack
 * for *BSD-current/release: http://www.kame.net/dev/cvsweb.cgi/kame/COVERAGE
 * has the table of implementation/integration differences.
 */
#define	__KAME__
#define	__KAME_VERSION		"2009/apple-darwin"

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
/*
 * Local port number conventions:
 *
 * Ports < IPPORT_RESERVED are reserved for privileged processes (e.g. root),
 * unless a kernel is compiled with IPNOPRIVPORTS defined.
 *
 * When a user does a bind(2) or connect(2) with a port number of zero,
 * a non-conflicting local port address is chosen.
 *
 * The default range is IPPORT_ANONMIN to IPPORT_ANONMAX, although
 * that is settable by sysctl(3); net.inet.ip.anonportmin and
 * net.inet.ip.anonportmax respectively.
 *
 * A user may set the IPPROTO_IP option IP_PORTRANGE to change this
 * default assignment range.
 *
 * The value IP_PORTRANGE_DEFAULT causes the default behavior.
 *
 * The value IP_PORTRANGE_HIGH is the same as IP_PORTRANGE_DEFAULT,
 * and exists only for FreeBSD compatibility purposes.
 *
 * The value IP_PORTRANGE_LOW changes the range to the "low" are
 * that is (by convention) restricted to privileged processes.
 * This convention is based on "vouchsafe" principles only.
 * It is only secure if you trust the remote host to restrict these ports.
 * The range is IPPORT_RESERVEDMIN to IPPORT_RESERVEDMAX.
 */

#define	IPV6PORT_RESERVED	1024
#define	IPV6PORT_ANONMIN	49152
#define	IPV6PORT_ANONMAX	65535
#define	IPV6PORT_RESERVEDMIN	600
#define	IPV6PORT_RESERVEDMAX	(IPV6PORT_RESERVED-1)
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */

/*
 * IPv6 address
 */
typedef struct in6_addr {
	union {
		__uint8_t   __u6_addr8[16];
		__uint16_t  __u6_addr16[8];
		__uint32_t  __u6_addr32[4];
	} __u6_addr;			/* 128-bit IP6 address */
} in6_addr_t;

#define	s6_addr   __u6_addr.__u6_addr8

#define	INET6_ADDRSTRLEN	46

/*
 * Socket address for IPv6
 */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	SIN6_LEN
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */
struct sockaddr_in6 {
	__uint8_t	sin6_len;	/* length of this struct(sa_family_t) */
	sa_family_t	sin6_family;	/* AF_INET6 (sa_family_t) */
	in_port_t	sin6_port;	/* Transport layer port # (in_port_t) */
	__uint32_t	sin6_flowinfo;	/* IP6 flow information */
	struct in6_addr	sin6_addr;	/* IP6 address */
	__uint32_t	sin6_scope_id;	/* scope zone index */
};




/*
 * Definition of some useful macros to handle IP6 addresses
 */
#define	IN6ADDR_ANY_INIT \\
	{{{ 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 }}}
#define	IN6ADDR_LOOPBACK_INIT \\
	{{{ 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01 }}}
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IN6ADDR_NODELOCAL_ALLNODES_INIT \\
	{{{ 0xff, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01 }}}
#define	IN6ADDR_INTFACELOCAL_ALLNODES_INIT \\
	{{{ 0xff, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01 }}}
#define	IN6ADDR_LINKLOCAL_ALLNODES_INIT \\
	{{{ 0xff, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01 }}}
#define	IN6ADDR_LINKLOCAL_ALLROUTERS_INIT \\
	{{{ 0xff, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02 }}}
#define	IN6ADDR_LINKLOCAL_ALLV2ROUTERS_INIT \\
	{{{ 0xff, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16 }}}
#define	IN6ADDR_V4MAPPED_INIT \\
	{{{ 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, \\
	    0x00, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00 }}}
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */

extern const struct in6_addr in6addr_any;
extern const struct in6_addr in6addr_loopback;
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
extern const struct in6_addr in6addr_nodelocal_allnodes;
extern const struct in6_addr in6addr_linklocal_allnodes;
extern const struct in6_addr in6addr_linklocal_allrouters;
extern const struct in6_addr in6addr_linklocal_allv2routers;
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */

/*
 * Equality
 * NOTE: Some of kernel programming environment (for example, openbsd/sparc)
 * does not supply memcmp().  For userland memcmp() is preferred as it is
 * in ANSI standard.
 */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IN6_ARE_ADDR_EQUAL(a, b) \\
	(memcmp(&(a)->s6_addr[0], &(b)->s6_addr[0], sizeof (struct in6_addr)) \\
	== 0)
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */


/*
 * Unspecified
 */
#define	IN6_IS_ADDR_UNSPECIFIED(a)	\\
	((*(const __uint32_t *)(const void *)(&(a)->s6_addr[0]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[4]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[8]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[12]) == 0))

/*
 * Loopback
 */
#define	IN6_IS_ADDR_LOOPBACK(a)		\\
	((*(const __uint32_t *)(const void *)(&(a)->s6_addr[0]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[4]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[8]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[12]) == ntohl(1)))

/*
 * IPv4 compatible
 */
#define	IN6_IS_ADDR_V4COMPAT(a)		\\
	((*(const __uint32_t *)(const void *)(&(a)->s6_addr[0]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[4]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[8]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[12]) != 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[12]) != ntohl(1)))

/*
 * Mapped
 */
#define	IN6_IS_ADDR_V4MAPPED(a)		      \\
	((*(const __uint32_t *)(const void *)(&(a)->s6_addr[0]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[4]) == 0) && \\
	(*(const __uint32_t *)(const void *)(&(a)->s6_addr[8]) == \\
	ntohl(0x0000ffff)))

/*
 * 6to4
 */
#define	IN6_IS_ADDR_6TO4(x)	(ntohs((x)->s6_addr16[0]) == 0x2002)

/*
 * KAME Scope Values
 */

#define	__IPV6_ADDR_SCOPE_NODELOCAL	0x01
#define	__IPV6_ADDR_SCOPE_INTFACELOCAL	0x01
#define	__IPV6_ADDR_SCOPE_LINKLOCAL	0x02
#define	__IPV6_ADDR_SCOPE_SITELOCAL	0x05
#define	__IPV6_ADDR_SCOPE_ORGLOCAL	0x08	/* just used in this file */
#define	__IPV6_ADDR_SCOPE_GLOBAL	0x0e

/*
 * Unicast Scope
 * Note that we must check topmost 10 bits only, not 16 bits (see RFC2373).
 */
#define	IN6_IS_ADDR_LINKLOCAL(a)	\\
	(((a)->s6_addr[0] == 0xfe) && (((a)->s6_addr[1] & 0xc0) == 0x80))
#define	IN6_IS_ADDR_SITELOCAL(a)	\\
	(((a)->s6_addr[0] == 0xfe) && (((a)->s6_addr[1] & 0xc0) == 0xc0))

/*
 * Multicast
 */
#define	IN6_IS_ADDR_MULTICAST(a)	((a)->s6_addr[0] == 0xff)

/*
 * Unique Local IPv6 Unicast Addresses (per RFC 4193)
 */
#define	IN6_IS_ADDR_UNIQUE_LOCAL(a) \\
	(((a)->s6_addr[0] == 0xfc) || ((a)->s6_addr[0] == 0xfd))

#define	__IPV6_ADDR_MC_SCOPE(a)		((a)->s6_addr[1] & 0x0f)

/*
 * Multicast Scope
 */
#define	IN6_IS_ADDR_MC_NODELOCAL(a)	\\
	(IN6_IS_ADDR_MULTICAST(a) &&	\\
	(__IPV6_ADDR_MC_SCOPE(a) == __IPV6_ADDR_SCOPE_NODELOCAL))
#define	IN6_IS_ADDR_MC_LINKLOCAL(a)	\\
	(IN6_IS_ADDR_MULTICAST(a) &&	\\
	(__IPV6_ADDR_MC_SCOPE(a) == __IPV6_ADDR_SCOPE_LINKLOCAL))
#define	IN6_IS_ADDR_MC_SITELOCAL(a)	\\
	(IN6_IS_ADDR_MULTICAST(a) && 	\\
	(__IPV6_ADDR_MC_SCOPE(a) == __IPV6_ADDR_SCOPE_SITELOCAL))
#define	IN6_IS_ADDR_MC_ORGLOCAL(a)	\\
	(IN6_IS_ADDR_MULTICAST(a) &&	\\
	(__IPV6_ADDR_MC_SCOPE(a) == __IPV6_ADDR_SCOPE_ORGLOCAL))
#define	IN6_IS_ADDR_MC_GLOBAL(a)	\\
	(IN6_IS_ADDR_MULTICAST(a) &&	\\
	(__IPV6_ADDR_MC_SCOPE(a) == __IPV6_ADDR_SCOPE_GLOBAL))




/*
 * Options for use with [gs]etsockopt at the IPV6 level.
 * First word of comment is data type; bool is stored in int.
 */
/* no hdrincl */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
/*
 * RFC 3542 define the following socket options in a manner incompatible
 * with RFC 2292:
 *   IPV6_PKTINFO
 *   IPV6_HOPLIMIT
 *   IPV6_NEXTHOP
 *   IPV6_HOPOPTS
 *   IPV6_DSTOPTS
 *   IPV6_RTHDR
 *
 * To use the new IPv6 Sockets options introduced by RFC 3542
 * the constant __APPLE_USE_RFC_3542 must be defined before
 * including <netinet/in.h>
 *
 * To use the old IPv6 Sockets options from RFC 2292
 * the constant __APPLE_USE_RFC_2292 must be defined before
 * including <netinet/in.h>
 *
 * Note that eventually RFC 3542 is going to be the
 * default and RFC 2292 will be obsolete.
 */

#if defined(__APPLE_USE_RFC_3542) && defined(__APPLE_USE_RFC_2292)
#error "__APPLE_USE_RFC_3542 and __APPLE_USE_RFC_2292 cannot be both defined"
#endif

#if 0 /* the followings are relic in IPv4 and hence are disabled */
#define	IPV6_OPTIONS		1  /* buf/ip6_opts; set/get IP6 options */
#define	IPV6_RECVOPTS		5  /* bool; receive all IP6 opts w/dgram */
#define	IPV6_RECVRETOPTS	6  /* bool; receive IP6 opts for response */
#define	IPV6_RECVDSTADDR	7  /* bool; receive IP6 dst addr w/dgram */
#define	IPV6_RETOPTS		8  /* ip6_opts; set/get IP6 options */
#endif /* 0 */
#define	IPV6_SOCKOPT_RESERVED1	3  /* reserved for future use */
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */
#define	IPV6_UNICAST_HOPS	4  /* int; IP6 hops */
#define	IPV6_MULTICAST_IF	9  /* __uint8_t; set/get IP6 multicast i/f  */
#define	IPV6_MULTICAST_HOPS	10 /* __uint8_t; set/get IP6 multicast hops */
#define	IPV6_MULTICAST_LOOP	11 /* __uint8_t; set/get IP6 mcast loopback */
#define	IPV6_JOIN_GROUP		12 /* ip6_mreq; join a group membership */
#define	IPV6_LEAVE_GROUP	13 /* ip6_mreq; leave a group membership */

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPV6_PORTRANGE		14 /* int; range to choose for unspec port */
#define	ICMP6_FILTER		18 /* icmp6_filter; icmp6 filter */
#define	IPV6_2292PKTINFO	19 /* bool; send/recv if, src/dst addr */
#define	IPV6_2292HOPLIMIT	20 /* bool; hop limit */
#define	IPV6_2292NEXTHOP	21 /* bool; next hop addr */
#define	IPV6_2292HOPOPTS	22 /* bool; hop-by-hop option */
#define	IPV6_2292DSTOPTS	23 /* bool; destinaion option */
#define	IPV6_2292RTHDR		24 /* ip6_rthdr: routing header */

/* buf/cmsghdr; set/get IPv6 options [obsoleted by RFC3542] */
#define	IPV6_2292PKTOPTIONS	25

#ifdef __APPLE_USE_RFC_2292
#define	IPV6_PKTINFO	IPV6_2292PKTINFO
#define	IPV6_HOPLIMIT	IPV6_2292HOPLIMIT
#define	IPV6_NEXTHOP	IPV6_2292NEXTHOP
#define	IPV6_HOPOPTS	IPV6_2292HOPOPTS
#define	IPV6_DSTOPTS	IPV6_2292DSTOPTS
#define	IPV6_RTHDR	IPV6_2292RTHDR
#define	IPV6_PKTOPTIONS	IPV6_2292PKTOPTIONS
#endif /* __APPLE_USE_RFC_2292 */

#define	IPV6_CHECKSUM		26 /* int; checksum offset for raw socket */
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */
#define	IPV6_V6ONLY		27 /* bool; only bind INET6 at wildcard bind */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPV6_BINDV6ONLY		IPV6_V6ONLY


#if 1 /* IPSEC */
#define	IPV6_IPSEC_POLICY	28 /* struct; get/set security policy */
#endif /* 1 */
#define	IPV6_FAITH		29 /* deprecated */

#if 1 /* IPV6FIREWALL */
#define	IPV6_FW_ADD		30 /* add a firewall rule to chain */
#define	IPV6_FW_DEL		31 /* delete a firewall rule from chain */
#define	IPV6_FW_FLUSH		32 /* flush firewall rule chain */
#define	IPV6_FW_ZERO		33 /* clear single/all firewall counter(s) */
#define	IPV6_FW_GET		34 /* get entire firewall rule chain */
#endif /* 1 */

/*
 * APPLE: NOTE the value of those 2 options is kept unchanged from
 *   previous version of darwin/OS X for binary compatibility reasons
 *   and differ from FreeBSD (values 57 and 61). See below.
 */
#define	IPV6_RECVTCLASS		35 /* bool; recv traffic class values */
#define	IPV6_TCLASS		36 /* int; send traffic class value */

#ifdef __APPLE_USE_RFC_3542
/* new socket options introduced in RFC3542 */
/*
 * ip6_dest; send dst option before rthdr
 * APPLE: Value purposely different than FreeBSD (35) to avoid
 * collision with definition of IPV6_RECVTCLASS in previous
 * darwin implementations
 */
#define	IPV6_RTHDRDSTOPTS	57

/*
 * bool; recv if, dst addr
 * APPLE: Value purposely different than FreeBSD(36) to avoid
 * collision with definition of IPV6_TCLASS in previous
 * darwin implementations
 */
#define	IPV6_RECVPKTINFO	61

#define	IPV6_RECVHOPLIMIT	37 /* bool; recv hop limit */
#define	IPV6_RECVRTHDR		38 /* bool; recv routing header */
#define	IPV6_RECVHOPOPTS	39 /* bool; recv hop-by-hop option */
#define	IPV6_RECVDSTOPTS	40 /* bool; recv dst option after rthdr */

#define	IPV6_USE_MIN_MTU	42 /* bool; send packets at the minimum MTU */
#define	IPV6_RECVPATHMTU	43 /* bool; notify an according MTU */

/*
 * mtuinfo; get the current path MTU (sopt), 4 bytes int;
 * MTU notification (cmsg)
 */
#define	IPV6_PATHMTU		44

#if 0 /* obsoleted during 2292bis -> 3542 */
/* no data; ND reachability confirm (cmsg only/not in of RFC3542) */
#define	IPV6_REACHCONF		45
#endif
/* more new socket options introduced in RFC3542 */
#define	IPV6_3542PKTINFO	46 /* in6_pktinfo; send if, src addr */
#define	IPV6_3542HOPLIMIT	47 /* int; send hop limit */
#define	IPV6_3542NEXTHOP	48 /* sockaddr; next hop addr */
#define	IPV6_3542HOPOPTS	49 /* ip6_hbh; send hop-by-hop option */
#define	IPV6_3542DSTOPTS	50 /* ip6_dest; send dst option befor rthdr */
#define	IPV6_3542RTHDR		51 /* ip6_rthdr; send routing header */

#define	IPV6_PKTINFO	IPV6_3542PKTINFO
#define	IPV6_HOPLIMIT	IPV6_3542HOPLIMIT
#define	IPV6_NEXTHOP	IPV6_3542NEXTHOP
#define	IPV6_HOPOPTS	IPV6_3542HOPOPTS
#define	IPV6_DSTOPTS	IPV6_3542DSTOPTS
#define	IPV6_RTHDR	IPV6_3542RTHDR

#define	IPV6_AUTOFLOWLABEL	59 /* bool; attach flowlabel automagically */

#define	IPV6_DONTFRAG		62 /* bool; disable IPv6 fragmentation */

/* int; prefer temporary addresses as the source address. */
#define	IPV6_PREFER_TEMPADDR	63

/*
 * The following option is private; do not use it from user applications.
 * It is deliberately defined to the same value as IP_MSFILTER.
 */
#define	IPV6_MSFILTER		74 /* struct __msfilterreq; */
#endif /* __APPLE_USE_RFC_3542 */

#define	IPV6_BOUND_IF		125 /* int; set/get bound interface */


/* to define items, should talk with KAME guys first, for *BSD compatibility */

#define	IPV6_RTHDR_LOOSE	0 /* this hop need not be a neighbor. */
#define	IPV6_RTHDR_STRICT	1 /* this hop must be a neighbor. */
#define	IPV6_RTHDR_TYPE_0	0 /* IPv6 routing header type 0 */

/*
 * Defaults and limits for options
 */
#define	IPV6_DEFAULT_MULTICAST_HOPS 1	/* normally limit m'casts to 1 hop  */
#define	IPV6_DEFAULT_MULTICAST_LOOP 1	/* normally hear sends if a member  */

/*
 * The im6o_membership vector for each socket is now dynamically allocated at
 * run-time, bounded by USHRT_MAX, and is reallocated when needed, sized
 * according to a power-of-two increment.
 */
#define	IPV6_MIN_MEMBERSHIPS	31
#define	IPV6_MAX_MEMBERSHIPS	4095

/*
 * Default resource limits for IPv6 multicast source filtering.
 * These may be modified by sysctl.
 */
#define	IPV6_MAX_GROUP_SRC_FILTER	512	/* sources per group */
#define	IPV6_MAX_SOCK_SRC_FILTER	128	/* sources per socket/group */

/*
 * Argument structure for IPV6_JOIN_GROUP and IPV6_LEAVE_GROUP.
 */
struct ipv6_mreq {
	struct in6_addr	ipv6mr_multiaddr;
	unsigned int	ipv6mr_interface;
};

/*
 * IPV6_2292PKTINFO: Packet information(RFC2292 sec 5)
 */
struct in6_pktinfo {
	struct in6_addr	ipi6_addr;	/* src/dst IPv6 address */
	unsigned int	ipi6_ifindex;	/* send/recv interface index */
};

/*
 * Control structure for IPV6_RECVPATHMTU socket option.
 */
struct ip6_mtuinfo {
	struct sockaddr_in6 ip6m_addr;	/* or sockaddr_storage? */
	uint32_t ip6m_mtu;
};

/*
 * Argument for IPV6_PORTRANGE:
 * - which range to search when port is unspecified at bind() or connect()
 */
#define	IPV6_PORTRANGE_DEFAULT	0	/* default range */
#define	IPV6_PORTRANGE_HIGH	1	/* "high" - request firewall bypass */
#define	IPV6_PORTRANGE_LOW	2	/* "low" - vouchsafe security */

/*
 * Definitions for inet6 sysctl operations.
 *
 * Third level is protocol number.
 * Fourth level is desired variable within that protocol.
 */
#define	IPV6PROTO_MAXID	(IPPROTO_PIM + 1)  /* don't list to IPV6PROTO_MAX */

/*
 * Names for IP sysctl objects
 */
#define	IPV6CTL_FORWARDING	1	/* act as router */
#define	IPV6CTL_SENDREDIRECTS	2	/* may send redirects when forwarding */
#define	IPV6CTL_DEFHLIM		3	/* default Hop-Limit */
#ifdef notyet
#define	IPV6CTL_DEFMTU		4	/* default MTU */
#endif
#define	IPV6CTL_FORWSRCRT	5	/* forward source-routed dgrams */
#define	IPV6CTL_STATS		6	/* stats */
#define	IPV6CTL_MRTSTATS	7	/* multicast forwarding stats */
#define	IPV6CTL_MRTPROTO	8	/* multicast routing protocol */
#define	IPV6CTL_MAXFRAGPACKETS	9	/* max packets reassembly queue */
#define	IPV6CTL_SOURCECHECK	10	/* verify source route and intf */
#define	IPV6CTL_SOURCECHECK_LOGINT 11	/* minimume logging interval */
#define	IPV6CTL_ACCEPT_RTADV	12
#define	IPV6CTL_KEEPFAITH	13	/* deprecated */
#define	IPV6CTL_LOG_INTERVAL	14
#define	IPV6CTL_HDRNESTLIMIT	15
#define	IPV6CTL_DAD_COUNT	16
#define	IPV6CTL_AUTO_FLOWLABEL	17
#define	IPV6CTL_DEFMCASTHLIM	18
#define	IPV6CTL_GIF_HLIM	19	/* default HLIM for gif encap packet */
#define	IPV6CTL_KAME_VERSION	20
#define	IPV6CTL_USE_DEPRECATED	21	/* use deprec addr (RFC2462 5.5.4) */
#define	IPV6CTL_RR_PRUNE	22	/* walk timer for router renumbering */
#if 0	/* obsolete */
#define	IPV6CTL_MAPPED_ADDR	23
#endif
#define	IPV6CTL_V6ONLY		24
#define	IPV6CTL_RTEXPIRE	25	/* cloned route expiration time */
#define	IPV6CTL_RTMINEXPIRE	26	/* min value for expiration time */
#define	IPV6CTL_RTMAXCACHE	27	/* trigger level for dynamic expire */

#define	IPV6CTL_USETEMPADDR	32	/* use temporary addresses [RFC 4941] */
#define	IPV6CTL_TEMPPLTIME	33	/* preferred lifetime for tmpaddrs */
#define	IPV6CTL_TEMPVLTIME	34	/* valid lifetime for tmpaddrs */
#define	IPV6CTL_AUTO_LINKLOCAL	35	/* automatic link-local addr assign */
#define	IPV6CTL_RIP6STATS	36	/* raw_ip6 stats */
#define	IPV6CTL_PREFER_TEMPADDR	37	/* prefer temporary addr as src */
#define	IPV6CTL_ADDRCTLPOLICY	38	/* get/set address selection policy */
#define	IPV6CTL_USE_DEFAULTZONE	39	/* use default scope zone */

#define	IPV6CTL_MAXFRAGS	41	/* max fragments */
#define	IPV6CTL_MCAST_PMTU	44	/* enable pMTU discovery for mcast? */

#define	IPV6CTL_NEIGHBORGCTHRESH 46
#define	IPV6CTL_MAXIFPREFIXES	47
#define	IPV6CTL_MAXIFDEFROUTERS 48
#define	IPV6CTL_MAXDYNROUTES	49
#define	ICMPV6CTL_ND6_ONLINKNSRFC4861	50

/* New entries should be added here from current IPV6CTL_MAXID value. */
/* to define items, should talk with KAME guys first, for *BSD compatibility */
#define	IPV6CTL_MAXID		51





__BEGIN_DECLS
struct cmsghdr;

extern int inet6_option_space(int);
extern int inet6_option_init(void *, struct cmsghdr **, int);
extern int inet6_option_append(struct cmsghdr *, const __uint8_t *, int, int);
extern __uint8_t *inet6_option_alloc(struct cmsghdr *, int, int, int);
extern int inet6_option_next(const struct cmsghdr *, __uint8_t **);
extern int inet6_option_find(const struct cmsghdr *, __uint8_t **, int);

extern size_t inet6_rthdr_space(int, int);
extern struct cmsghdr *inet6_rthdr_init(void *, int);
extern int inet6_rthdr_add(struct cmsghdr *, const struct in6_addr *,
    unsigned int);
extern int inet6_rthdr_lasthop(struct cmsghdr *, unsigned int);
#if 0 /* not implemented yet */
extern int inet6_rthdr_reverse(const struct cmsghdr *, struct cmsghdr *);
#endif
extern int inet6_rthdr_segments(const struct cmsghdr *);
extern struct in6_addr *inet6_rthdr_getaddr(struct cmsghdr *, int);
extern int inet6_rthdr_getflags(const struct cmsghdr *, int);

extern int inet6_opt_init(void *, socklen_t);
extern int inet6_opt_append(void *, socklen_t, int, __uint8_t, socklen_t,
    __uint8_t, void **);
extern int inet6_opt_finish(void *, socklen_t, int);
extern int inet6_opt_set_val(void *, int, void *, socklen_t);

extern int inet6_opt_next(void *, socklen_t, int, __uint8_t *, socklen_t *,
    void **);
extern int inet6_opt_find(void *, socklen_t, int, __uint8_t, socklen_t *,
    void **);
extern int inet6_opt_get_val(void *, int, void *, socklen_t);
extern socklen_t inet6_rth_space(int, int);
extern void *inet6_rth_init(void *, socklen_t, int, int);
extern int inet6_rth_add(void *, const struct in6_addr *);
extern int inet6_rth_reverse(const void *, void *);
extern int inet6_rth_segments(const void *);
extern struct in6_addr *inet6_rth_getaddr(const void *, int);
extern void addrsel_policy_init(void);

__END_DECLS
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */
#endif /* !_NETINET6_IN6_H_ */
`,
  "netinet/in.h": `/*
 * Copyright (c) 2000-2018 Apple Inc. All rights reserved.
 *
 * @APPLE_OSREFERENCE_LICENSE_HEADER_START@
 * 
 * This file contains Original Code and/or Modifications of Original Code
 * as defined in and that are subject to the Apple Public Source License
 * Version 2.0 (the 'License'). You may not use this file except in
 * compliance with the License. The rights granted to you under the License
 * may not be used to create, or enable the creation or redistribution of,
 * unlawful or unlicensed copies of an Apple operating system, or to
 * circumvent, violate, or enable the circumvention or violation of, any
 * terms of an Apple operating system software license agreement.
 * 
 * Please obtain a copy of the License at
 * http://www.opensource.apple.com/apsl/ and read it before using this file.
 * 
 * The Original Code and all software distributed under the License are
 * distributed on an 'AS IS' basis, WITHOUT WARRANTY OF ANY KIND, EITHER
 * EXPRESS OR IMPLIED, AND APPLE HEREBY DISCLAIMS ALL SUCH WARRANTIES,
 * INCLUDING WITHOUT LIMITATION, ANY WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE, QUIET ENJOYMENT OR NON-INFRINGEMENT.
 * Please see the License for the specific language governing rights and
 * limitations under the License.
 * 
 * @APPLE_OSREFERENCE_LICENSE_HEADER_END@
 */
/*
 * Copyright (c) 1982, 1986, 1990, 1993
 *	The Regents of the University of California.  All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. All advertising materials mentioning features or use of this software
 *    must display the following acknowledgement:
 *	This product includes software developed by the University of
 *	California, Berkeley and its contributors.
 * 4. Neither the name of the University nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE REGENTS AND CONTRIBUTORS \`\`AS IS'' AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE REGENTS OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 *
 *	@(#)in.h	8.3 (Berkeley) 1/3/94
 * $FreeBSD: src/sys/netinet/in.h,v 1.48.2.2 2001/04/21 14:53:06 ume Exp $
 */

#ifndef _NETINET_IN_H_
#define _NETINET_IN_H_
#include <sys/appleapiopts.h>
#include <sys/_types.h>
#include <stdint.h>		/* uint(8|16|32)_t */

#include <Availability.h>

#include <sys/_types/_in_addr_t.h>

#include <sys/_types/_in_port_t.h>

/*
 * POSIX 1003.1-2003
 * "Inclusion of the <netinet/in.h> header may also make visible all
 *  symbols from <inttypes.h> and <sys/socket.h>".
 */
#include <sys/socket.h>

/*
 * The following two #includes insure htonl and family are defined
 */
#include <machine/endian.h>
#include <sys/_endian.h>

/*
 * Constants and structures defined by the internet system,
 * Per RFC 790, September 1981, and numerous additions.
 */

/*
 * Protocols (RFC 1700)
 */
#define	IPPROTO_IP		0		/* dummy for IP */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_HOPOPTS	0		/* IP6 hop-by-hop options */
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	IPPROTO_ICMP		1		/* control message protocol */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_IGMP		2		/* group mgmt protocol */
#define	IPPROTO_GGP		3		/* gateway^2 (deprecated) */
#define IPPROTO_IPV4		4 		/* IPv4 encapsulation */
#define IPPROTO_IPIP		IPPROTO_IPV4	/* for compatibility */
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	IPPROTO_TCP		6		/* tcp */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_ST		7		/* Stream protocol II */
#define	IPPROTO_EGP		8		/* exterior gateway protocol */
#define	IPPROTO_PIGP		9		/* private interior gateway */
#define	IPPROTO_RCCMON		10		/* BBN RCC Monitoring */
#define	IPPROTO_NVPII		11		/* network voice protocol*/
#define	IPPROTO_PUP		12		/* pup */
#define	IPPROTO_ARGUS		13		/* Argus */
#define	IPPROTO_EMCON		14		/* EMCON */
#define	IPPROTO_XNET		15		/* Cross Net Debugger */
#define	IPPROTO_CHAOS		16		/* Chaos*/
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	IPPROTO_UDP		17		/* user datagram protocol */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_MUX		18		/* Multiplexing */
#define	IPPROTO_MEAS		19		/* DCN Measurement Subsystems */
#define	IPPROTO_HMP		20		/* Host Monitoring */
#define	IPPROTO_PRM		21		/* Packet Radio Measurement */
#define	IPPROTO_IDP		22		/* xns idp */
#define	IPPROTO_TRUNK1		23		/* Trunk-1 */
#define	IPPROTO_TRUNK2		24		/* Trunk-2 */
#define	IPPROTO_LEAF1		25		/* Leaf-1 */
#define	IPPROTO_LEAF2		26		/* Leaf-2 */
#define	IPPROTO_RDP		27		/* Reliable Data */
#define	IPPROTO_IRTP		28		/* Reliable Transaction */
#define	IPPROTO_TP		29 		/* tp-4 w/ class negotiation */
#define	IPPROTO_BLT		30		/* Bulk Data Transfer */
#define	IPPROTO_NSP		31		/* Network Services */
#define	IPPROTO_INP		32		/* Merit Internodal */
#define	IPPROTO_SEP		33		/* Sequential Exchange */
#define	IPPROTO_3PC		34		/* Third Party Connect */
#define	IPPROTO_IDPR		35		/* InterDomain Policy Routing */
#define	IPPROTO_XTP		36		/* XTP */
#define	IPPROTO_DDP		37		/* Datagram Delivery */
#define	IPPROTO_CMTP		38		/* Control Message Transport */
#define	IPPROTO_TPXX		39		/* TP++ Transport */
#define	IPPROTO_IL		40		/* IL transport protocol */
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define 	IPPROTO_IPV6		41		/* IP6 header */
#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_SDRP		42		/* Source Demand Routing */
#define 	IPPROTO_ROUTING	43		/* IP6 routing header */
#define 	IPPROTO_FRAGMENT	44		/* IP6 fragmentation header */
#define	IPPROTO_IDRP		45		/* InterDomain Routing*/
#define 	IPPROTO_RSVP		46 		/* resource reservation */
#define	IPPROTO_GRE		47		/* General Routing Encap. */
#define	IPPROTO_MHRP		48		/* Mobile Host Routing */
#define	IPPROTO_BHA		49		/* BHA */
#define	IPPROTO_ESP		50		/* IP6 Encap Sec. Payload */
#define	IPPROTO_AH		51		/* IP6 Auth Header */
#define	IPPROTO_INLSP		52		/* Integ. Net Layer Security */
#define	IPPROTO_SWIPE		53		/* IP with encryption */
#define	IPPROTO_NHRP		54		/* Next Hop Resolution */
/* 55-57: Unassigned */
#define	IPPROTO_ICMPV6		58		/* ICMP6 */
#define	IPPROTO_NONE		59		/* IP6 no next header */
#define	IPPROTO_DSTOPTS		60		/* IP6 destination option */
#define	IPPROTO_AHIP		61		/* any host internal protocol */
#define	IPPROTO_CFTP		62		/* CFTP */
#define	IPPROTO_HELLO		63		/* "hello" routing protocol */
#define	IPPROTO_SATEXPAK	64		/* SATNET/Backroom EXPAK */
#define	IPPROTO_KRYPTOLAN	65		/* Kryptolan */
#define	IPPROTO_RVD		66		/* Remote Virtual Disk */
#define	IPPROTO_IPPC		67		/* Pluribus Packet Core */
#define	IPPROTO_ADFS		68		/* Any distributed FS */
#define	IPPROTO_SATMON		69		/* Satnet Monitoring */
#define	IPPROTO_VISA		70		/* VISA Protocol */
#define	IPPROTO_IPCV		71		/* Packet Core Utility */
#define	IPPROTO_CPNX		72		/* Comp. Prot. Net. Executive */
#define	IPPROTO_CPHB		73		/* Comp. Prot. HeartBeat */
#define	IPPROTO_WSN		74		/* Wang Span Network */
#define	IPPROTO_PVP		75		/* Packet Video Protocol */
#define	IPPROTO_BRSATMON	76		/* BackRoom SATNET Monitoring */
#define	IPPROTO_ND		77		/* Sun net disk proto (temp.) */
#define	IPPROTO_WBMON		78		/* WIDEBAND Monitoring */
#define	IPPROTO_WBEXPAK		79		/* WIDEBAND EXPAK */
#define	IPPROTO_EON		80		/* ISO cnlp */
#define	IPPROTO_VMTP		81		/* VMTP */
#define	IPPROTO_SVMTP		82		/* Secure VMTP */
#define	IPPROTO_VINES		83		/* Banyon VINES */
#define	IPPROTO_TTP		84		/* TTP */
#define	IPPROTO_IGP		85		/* NSFNET-IGP */
#define	IPPROTO_DGP		86		/* dissimilar gateway prot. */
#define	IPPROTO_TCF		87		/* TCF */
#define	IPPROTO_IGRP		88		/* Cisco/GXS IGRP */
#define	IPPROTO_OSPFIGP		89		/* OSPFIGP */
#define	IPPROTO_SRPC		90		/* Strite RPC protocol */
#define	IPPROTO_LARP		91		/* Locus Address Resoloution */
#define	IPPROTO_MTP		92		/* Multicast Transport */
#define	IPPROTO_AX25		93		/* AX.25 Frames */
#define	IPPROTO_IPEIP		94		/* IP encapsulated in IP */
#define	IPPROTO_MICP		95		/* Mobile Int.ing control */
#define	IPPROTO_SCCSP		96		/* Semaphore Comm. security */
#define	IPPROTO_ETHERIP		97		/* Ethernet IP encapsulation */
#define	IPPROTO_ENCAP		98		/* encapsulation header */
#define	IPPROTO_APES		99		/* any private encr. scheme */
#define	IPPROTO_GMTP		100		/* GMTP*/
/* 101-254: Partly Unassigned */
#define	IPPROTO_PIM		103		/* Protocol Independent Mcast */
#define IPPROTO_IPCOMP		108		/* payload compression (IPComp) */
#define	IPPROTO_PGM		113		/* PGM */
#define IPPROTO_SCTP		132		/* SCTP */
/* 255: Reserved */
/* BSD Private, local use, namespace incursion */
#define	IPPROTO_DIVERT		254		/* divert pseudo-protocol */
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */
#define	IPPROTO_RAW		255		/* raw IP packet */

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IPPROTO_MAX		256

/* last return value of *_input(), meaning "all job for this pkt is done".  */
#define	IPPROTO_DONE		257
#endif /* (_POSIX_C_SOURCE && !_DARWIN_C_SOURCE) */

/*
 * Local port number conventions:
 *
 * When a user does a bind(2) or connect(2) with a port number of zero,
 * a non-conflicting local port address is chosen.
 * The default range is IPPORT_RESERVED through
 * IPPORT_USERRESERVED, although that is settable by sysctl.
 *
 * A user may set the IPPROTO_IP option IP_PORTRANGE to change this
 * default assignment range.
 *
 * The value IP_PORTRANGE_DEFAULT causes the default behavior.
 *
 * The value IP_PORTRANGE_HIGH changes the range of candidate port numbers
 * into the "high" range.  These are reserved for client outbound connections
 * which do not want to be filtered by any firewalls.
 *
 * The value IP_PORTRANGE_LOW changes the range to the "low" are
 * that is (by convention) restricted to privileged processes.  This
 * convention is based on "vouchsafe" principles only.  It is only secure
 * if you trust the remote host to restrict these ports.
 *
 * The default range of ports and the high range can be changed by
 * sysctl(3).  (net.inet.ip.port{hi,low}{first,last}_auto)
 *
 * Changing those values has bad security implications if you are
 * using a a stateless firewall that is allowing packets outside of that
 * range in order to allow transparent outgoing connections.
 *
 * Such a firewall configuration will generally depend on the use of these
 * default values.  If you change them, you may find your Security
 * Administrator looking for you with a heavy object.
 *
 * For a slightly more orthodox text view on this:
 *
 *            ftp://ftp.isi.edu/in-notes/iana/assignments/port-numbers
 *
 *    port numbers are divided into three ranges:
 *
 *                0 -  1023 Well Known Ports
 *             1024 - 49151 Registered Ports
 *            49152 - 65535 Dynamic and/or Private Ports
 *
 */

#define	__DARWIN_IPPORT_RESERVED	1024

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
/*
 * Ports < IPPORT_RESERVED are reserved for
 * privileged processes (e.g. root).         (IP_PORTRANGE_LOW)
 * Ports > IPPORT_USERRESERVED are reserved
 * for servers, not necessarily privileged.  (IP_PORTRANGE_DEFAULT)
 */
#ifndef IPPORT_RESERVED
#define	IPPORT_RESERVED		__DARWIN_IPPORT_RESERVED
#endif
#define	IPPORT_USERRESERVED	5000

/*
 * Default local port range to use by setting IP_PORTRANGE_HIGH
 */
#define	IPPORT_HIFIRSTAUTO	49152
#define	IPPORT_HILASTAUTO	65535

/*
 * Scanning for a free reserved port return a value below IPPORT_RESERVED,
 * but higher than IPPORT_RESERVEDSTART.  Traditionally the start value was
 * 512, but that conflicts with some well-known-services that firewalls may
 * have a fit if we use.
 */
#define IPPORT_RESERVEDSTART	600
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/*
 * Internet address (a structure for historical reasons)
 */
struct in_addr {
	in_addr_t s_addr;
};

/*
 * Definitions of bits in internet address integers.
 * On subnets, the decomposition of addresses to host and net parts
 * is done according to subnet mask, not the masks here.
 */
#define	INADDR_ANY		(u_int32_t)0x00000000
#define	INADDR_BROADCAST	(u_int32_t)0xffffffff	/* must be masked */

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
#define	IN_CLASSA(i)		(((u_int32_t)(i) & 0x80000000) == 0)
#define	IN_CLASSA_NET		0xff000000
#define	IN_CLASSA_NSHIFT	24
#define	IN_CLASSA_HOST		0x00ffffff
#define	IN_CLASSA_MAX		128

#define	IN_CLASSB(i)		(((u_int32_t)(i) & 0xc0000000) == 0x80000000)
#define	IN_CLASSB_NET		0xffff0000
#define	IN_CLASSB_NSHIFT	16
#define	IN_CLASSB_HOST		0x0000ffff
#define	IN_CLASSB_MAX		65536

#define	IN_CLASSC(i)		(((u_int32_t)(i) & 0xe0000000) == 0xc0000000)
#define	IN_CLASSC_NET		0xffffff00
#define	IN_CLASSC_NSHIFT	8
#define	IN_CLASSC_HOST		0x000000ff

#define	IN_CLASSD(i)		(((u_int32_t)(i) & 0xf0000000) == 0xe0000000)
#define	IN_CLASSD_NET		0xf0000000	/* These ones aren't really */
#define	IN_CLASSD_NSHIFT	28		/* net and host fields, but */
#define	IN_CLASSD_HOST		0x0fffffff	/* routing needn't know.    */
#define	IN_MULTICAST(i)		IN_CLASSD(i)

#define	IN_EXPERIMENTAL(i)	(((u_int32_t)(i) & 0xf0000000) == 0xf0000000)
#define	IN_BADCLASS(i)		(((u_int32_t)(i) & 0xf0000000) == 0xf0000000)

#define	INADDR_LOOPBACK		(u_int32_t)0x7f000001

#define	INADDR_NONE		0xffffffff		/* -1 return */

#define	INADDR_UNSPEC_GROUP	(u_int32_t)0xe0000000	/* 224.0.0.0 */
#define	INADDR_ALLHOSTS_GROUP	(u_int32_t)0xe0000001	/* 224.0.0.1 */
#define	INADDR_ALLRTRS_GROUP	(u_int32_t)0xe0000002	/* 224.0.0.2 */
#define	INADDR_ALLRPTS_GROUP	(u_int32_t)0xe0000016	/* 224.0.0.22, IGMPv3 */
#define	INADDR_CARP_GROUP	(u_int32_t)0xe0000012	/* 224.0.0.18 */
#define	INADDR_PFSYNC_GROUP	(u_int32_t)0xe00000f0	/* 224.0.0.240 */
#define	INADDR_ALLMDNS_GROUP	(u_int32_t)0xe00000fb	/* 224.0.0.251 */
#define	INADDR_MAX_LOCAL_GROUP	(u_int32_t)0xe00000ff	/* 224.0.0.255 */

#ifdef __APPLE__
#define IN_LINKLOCALNETNUM	(u_int32_t)0xA9FE0000 /* 169.254.0.0 */
#define IN_LINKLOCAL(i)		(((u_int32_t)(i) & IN_CLASSB_NET) == IN_LINKLOCALNETNUM)
#define IN_LOOPBACK(i)		(((u_int32_t)(i) & 0xff000000) == 0x7f000000)
#define IN_ZERONET(i)		(((u_int32_t)(i) & 0xff000000) == 0)

#define	IN_PRIVATE(i)	((((u_int32_t)(i) & 0xff000000) == 0x0a000000) || \\
			 (((u_int32_t)(i) & 0xfff00000) == 0xac100000) || \\
			 (((u_int32_t)(i) & 0xffff0000) == 0xc0a80000))


#define	IN_LOCAL_GROUP(i)	(((u_int32_t)(i) & 0xffffff00) == 0xe0000000)

#define	IN_ANY_LOCAL(i)		(IN_LINKLOCAL(i) || IN_LOCAL_GROUP(i))
#endif /* __APPLE__ */

#define	IN_LOOPBACKNET		127			/* official! */
#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/*
 * Socket address, internet style.
 */
struct sockaddr_in {
	__uint8_t	sin_len;
	sa_family_t	sin_family;
	in_port_t	sin_port;
	struct	in_addr sin_addr;
	char		sin_zero[8];
};

#define IN_ARE_ADDR_EQUAL(a, b) \\
    (bcmp(&(a)->s_addr, &(b)->s_addr, \\
        sizeof (struct in_addr)) == 0)


#define INET_ADDRSTRLEN                 16

#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
/*
 * Structure used to describe IP options.
 * Used to store options internally, to pass them to a process,
 * or to restore options retrieved earlier.
 * The ip_dst is used for the first-hop gateway when using a source route
 * (this gets put into the header proper).
 */
struct ip_opts {
	struct	in_addr ip_dst;		/* first hop, 0 w/o src rt */
	char	ip_opts[40];		/* actually variable in size */
};

/*
 * Options for use with [gs]etsockopt at the IP level.
 * First word of comment is data type; bool is stored in int.
 */
#define	IP_OPTIONS		1    /* buf/ip_opts; set/get IP options */
#define	IP_HDRINCL		2    /* int; header is included with data */
#define	IP_TOS			3    /* int; IP type of service and preced. */
#define	IP_TTL			4    /* int; IP time to live */
#define	IP_RECVOPTS		5    /* bool; receive all IP opts w/dgram */
#define	IP_RECVRETOPTS		6    /* bool; receive IP opts for response */
#define	IP_RECVDSTADDR		7    /* bool; receive IP dst addr w/dgram */
#define	IP_RETOPTS		8    /* ip_opts; set/get IP options */
#define	IP_MULTICAST_IF		9    /* u_char; set/get IP multicast i/f  */
#define	IP_MULTICAST_TTL	10   /* u_char; set/get IP multicast ttl */
#define	IP_MULTICAST_LOOP	11   /* u_char; set/get IP multicast loopback */
#define	IP_ADD_MEMBERSHIP	12   /* ip_mreq; add an IP group membership */
#define	IP_DROP_MEMBERSHIP	13   /* ip_mreq; drop an IP group membership */
#define IP_MULTICAST_VIF	14   /* set/get IP mcast virt. iface */
#define IP_RSVP_ON		15   /* enable RSVP in kernel */
#define IP_RSVP_OFF		16   /* disable RSVP in kernel */
#define IP_RSVP_VIF_ON		17   /* set RSVP per-vif socket */
#define IP_RSVP_VIF_OFF		18   /* unset RSVP per-vif socket */
#define IP_PORTRANGE		19   /* int; range to choose for unspec port */
#define	IP_RECVIF		20   /* bool; receive reception if w/dgram */
/* for IPSEC */
#define	IP_IPSEC_POLICY		21   /* int; set/get security policy */
#define	IP_FAITH		22   /* deprecated */
#ifdef __APPLE__
#define IP_STRIPHDR      	23   /* bool: drop receive of raw IP header */
#endif
#define IP_RECVTTL		24   /* bool; receive reception TTL w/dgram */
#define	IP_BOUND_IF		25   /* int; set/get bound interface */
#define	IP_PKTINFO		26   /* get pktinfo on recv socket, set src on sent dgram  */
#define	IP_RECVPKTINFO		IP_PKTINFO	/* receive pktinfo w/dgram */
#define	IP_RECVTOS		27   /* bool; receive IP TOS w/dgram */

#define	IP_FW_ADD     		40   /* add a firewall rule to chain */
#define	IP_FW_DEL    		41   /* delete a firewall rule from chain */
#define	IP_FW_FLUSH   		42   /* flush firewall rule chain */
#define	IP_FW_ZERO    		43   /* clear single/all firewall counter(s) */
#define	IP_FW_GET     		44   /* get entire firewall rule chain */
#define	IP_FW_RESETLOG		45   /* reset logging counters */

/* These older firewall socket option codes are maintained for backward compatibility. */
#define	IP_OLD_FW_ADD     	50   /* add a firewall rule to chain */
#define	IP_OLD_FW_DEL    	51   /* delete a firewall rule from chain */
#define	IP_OLD_FW_FLUSH   	52   /* flush firewall rule chain */
#define	IP_OLD_FW_ZERO    	53   /* clear single/all firewall counter(s) */
#define	IP_OLD_FW_GET     	54   /* get entire firewall rule chain */
#define IP_NAT__XXX			55   /* set/get NAT opts XXX Deprecated, do not use */
#define	IP_OLD_FW_RESETLOG	56   /* reset logging counters */

#define	IP_DUMMYNET_CONFIGURE	60   /* add/configure a dummynet pipe */
#define	IP_DUMMYNET_DEL		61   /* delete a dummynet pipe from chain */
#define	IP_DUMMYNET_FLUSH	62   /* flush dummynet */
#define	IP_DUMMYNET_GET		64   /* get entire dummynet pipes */

#define	IP_TRAFFIC_MGT_BACKGROUND	65   /* int*; get background IO flags; set background IO */
#define	IP_MULTICAST_IFINDEX	66   /* int*; set/get IP multicast i/f index */

/* IPv4 Source Filter Multicast API [RFC3678] */
#define	IP_ADD_SOURCE_MEMBERSHIP	70   /* join a source-specific group */
#define	IP_DROP_SOURCE_MEMBERSHIP	71   /* drop a single source */
#define	IP_BLOCK_SOURCE			72   /* block a source */
#define	IP_UNBLOCK_SOURCE		73   /* unblock a source */

/* The following option is private; do not use it from user applications. */
#define	IP_MSFILTER			74   /* set/get filter list */

/* Protocol Independent Multicast API [RFC3678] */
#define	MCAST_JOIN_GROUP		80   /* join an any-source group */
#define	MCAST_LEAVE_GROUP		81   /* leave all sources for group */
#define	MCAST_JOIN_SOURCE_GROUP		82   /* join a source-specific group */
#define	MCAST_LEAVE_SOURCE_GROUP	83   /* leave a single source */
#define	MCAST_BLOCK_SOURCE		84   /* block a source */
#define	MCAST_UNBLOCK_SOURCE		85   /* unblock a source */


/*
 * Defaults and limits for options
 */
#define	IP_DEFAULT_MULTICAST_TTL  1	/* normally limit m'casts to 1 hop  */
#define	IP_DEFAULT_MULTICAST_LOOP 1	/* normally hear sends if a member  */

/*
 * The imo_membership vector for each socket is now dynamically allocated at
 * run-time, bounded by USHRT_MAX, and is reallocated when needed, sized
 * according to a power-of-two increment.
 */
#define	IP_MIN_MEMBERSHIPS	31
#define	IP_MAX_MEMBERSHIPS	4095

/*
 * Default resource limits for IPv4 multicast source filtering.
 * These may be modified by sysctl.
 */
#define	IP_MAX_GROUP_SRC_FILTER		512	/* sources per group */
#define	IP_MAX_SOCK_SRC_FILTER		128	/* sources per socket/group */
#define	IP_MAX_SOCK_MUTE_FILTER		128	/* XXX no longer used */

/*
 * Argument structure for IP_ADD_MEMBERSHIP and IP_DROP_MEMBERSHIP.
 */
struct ip_mreq {
	struct	in_addr imr_multiaddr;	/* IP multicast address of group */
	struct	in_addr imr_interface;	/* local IP address of interface */
};

/*
 * Modified argument structure for IP_MULTICAST_IF, obtained from Linux.
 * This is used to specify an interface index for multicast sends, as
 * the IPv4 legacy APIs do not support this (unless IP_SENDIF is available).
 */
struct ip_mreqn {
	struct	in_addr imr_multiaddr;	/* IP multicast address of group */
	struct	in_addr imr_address;	/* local IP address of interface */
	int		imr_ifindex;	/* Interface index; cast to uint32_t */
};

#pragma pack(4)
/*
 * Argument structure for IPv4 Multicast Source Filter APIs. [RFC3678]
 */
struct ip_mreq_source {
	struct	in_addr imr_multiaddr;	/* IP multicast address of group */
	struct	in_addr imr_sourceaddr;	/* IP address of source */
	struct	in_addr imr_interface;	/* local IP address of interface */
};

/*
 * Argument structures for Protocol-Independent Multicast Source
 * Filter APIs. [RFC3678]
 */
struct group_req {
	uint32_t		gr_interface;	/* interface index */
	struct sockaddr_storage	gr_group;	/* group address */
};

struct group_source_req {
	uint32_t		gsr_interface;	/* interface index */
	struct sockaddr_storage	gsr_group;	/* group address */
	struct sockaddr_storage	gsr_source;	/* source address */
};

#ifndef __MSFILTERREQ_DEFINED
#define __MSFILTERREQ_DEFINED
/*
 * The following structure is private; do not use it from user applications.
 * It is used to communicate IP_MSFILTER/IPV6_MSFILTER information between
 * the RFC 3678 libc functions and the kernel.
 */
struct __msfilterreq {
	uint32_t		 msfr_ifindex;	/* interface index */
	uint32_t		 msfr_fmode;	/* filter mode for group */
	uint32_t		 msfr_nsrcs;	/* # of sources in msfr_srcs */
	uint32_t		__msfr_align;	
	struct sockaddr_storage	 msfr_group;	/* group address */
	struct sockaddr_storage	*msfr_srcs;
};

#endif /* __MSFILTERREQ_DEFINED */

#pragma pack()
struct sockaddr;

/*
 * Advanced (Full-state) APIs [RFC3678]
 * The RFC specifies uint_t for the 6th argument to [sg]etsourcefilter().
 * We use uint32_t here to be consistent.
 */
int	setipv4sourcefilter(int, struct in_addr, struct in_addr, uint32_t,
	    uint32_t, struct in_addr *) __OSX_AVAILABLE_STARTING(__MAC_10_7, __IPHONE_4_3);
int	getipv4sourcefilter(int, struct in_addr, struct in_addr, uint32_t *,
	    uint32_t *, struct in_addr *) __OSX_AVAILABLE_STARTING(__MAC_10_7, __IPHONE_4_3);
int	setsourcefilter(int, uint32_t, struct sockaddr *, socklen_t,
	    uint32_t, uint32_t, struct sockaddr_storage *) __OSX_AVAILABLE_STARTING(__MAC_10_7, __IPHONE_4_3);
int	getsourcefilter(int, uint32_t, struct sockaddr *, socklen_t,
	    uint32_t *, uint32_t *, struct sockaddr_storage *) __OSX_AVAILABLE_STARTING(__MAC_10_7, __IPHONE_4_3);

/*
 * Filter modes; also used to represent per-socket filter mode internally.
 */
#define	MCAST_UNDEFINED	0	/* fmode: not yet defined */
#define	MCAST_INCLUDE	1	/* fmode: include these source(s) */
#define	MCAST_EXCLUDE	2	/* fmode: exclude these source(s) */

/*
 * Argument for IP_PORTRANGE:
 * - which range to search when port is unspecified at bind() or connect()
 */
#define	IP_PORTRANGE_DEFAULT	0	/* default range */
#define	IP_PORTRANGE_HIGH	1	/* "high" - request firewall bypass */
#define	IP_PORTRANGE_LOW	2	/* "low" - vouchsafe security */


/*
 * IP_PKTINFO: Packet information (equivalent to  RFC2292 sec 5 for IPv4)
 * This structure is used for 
 *
 * 1) Receiving ancilliary data about the datagram if IP_PKTINFO sockopt is 
 *    set on the socket. In this case ipi_ifindex will contain the interface
 *    index the datagram was received on, ipi_addr is the IP address the 
 *    datagram was received to.
 *
 * 2) Sending a datagram using a specific interface or IP source address.
 *    if ipi_ifindex is set to non-zero when in_pktinfo is passed as 
 *    ancilliary data of type IP_PKTINFO, this will be used as the source
 *    interface to send the datagram from. If ipi_ifindex is null, ip_spec_dst
 *    will be used for the source address.
 *
 *    Note: if IP_BOUND_IF is set on the socket, ipi_ifindex in the ancillary
 *    IP_PKTINFO option silently overrides the bound interface when it is
 *    specified during send time.
 */
struct in_pktinfo {
	unsigned int	ipi_ifindex;	/* send/recv interface index */
	struct in_addr	ipi_spec_dst;	/* Local address */
	struct in_addr	ipi_addr;	/* IP Header dst address */
};

/*
 * Definitions for inet sysctl operations.
 *
 * Third level is protocol number.
 * Fourth level is desired variable within that protocol.
 */
#define	IPPROTO_MAXID	(IPPROTO_AH + 1)	/* don't list to IPPROTO_MAX */


/*
 * Names for IP sysctl objects
 */
#define	IPCTL_FORWARDING	1	/* act as router */
#define	IPCTL_SENDREDIRECTS	2	/* may send redirects when forwarding */
#define	IPCTL_DEFTTL		3	/* default TTL */
#ifdef notyet
#define	IPCTL_DEFMTU		4	/* default MTU */
#endif
#define IPCTL_RTEXPIRE		5	/* cloned route expiration time */
#define IPCTL_RTMINEXPIRE	6	/* min value for expiration time */
#define IPCTL_RTMAXCACHE	7	/* trigger level for dynamic expire */
#define	IPCTL_SOURCEROUTE	8	/* may perform source routes */
#define	IPCTL_DIRECTEDBROADCAST	9	/* may re-broadcast received packets */
#define IPCTL_INTRQMAXLEN	10	/* max length of netisr queue */
#define	IPCTL_INTRQDROPS	11	/* number of netisr q drops */
#define	IPCTL_STATS		12	/* ipstat structure */
#define	IPCTL_ACCEPTSOURCEROUTE	13	/* may accept source routed packets */
#define	IPCTL_FASTFORWARDING	14	/* use fast IP forwarding code */
#define	IPCTL_KEEPFAITH		15	/* deprecated */
#define	IPCTL_GIF_TTL		16	/* default TTL for gif encap packet */
#define	IPCTL_MAXID		17

#endif	/* (!_POSIX_C_SOURCE || _DARWIN_C_SOURCE) */

/* INET6 stuff */
#define __KAME_NETINET_IN_H_INCLUDED_
#include <netinet6/in6.h>
#undef __KAME_NETINET_IN_H_INCLUDED_



#if !defined(_POSIX_C_SOURCE) || defined(_DARWIN_C_SOURCE)
__BEGIN_DECLS
int        bindresvport(int, struct sockaddr_in *);
struct sockaddr;
int        bindresvport_sa(int, struct sockaddr *);
__END_DECLS
#endif
#endif /* _NETINET_IN_H_ */
`,
  "nl_types.h": '#ifndef _NL_TYPES_H_\n#define _NL_TYPES_H_\n#ifdef __cplusplus\nextern "C" {\n#endif\ntypedef int nl_item;\ntypedef void *nl_catd;\n#define NL_SETD 1\n#define NL_CAT_LOCALE 1\nnl_catd catopen(const char *, int);\nchar *catgets(nl_catd, int, int, const char *);\nint catclose(nl_catd);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "objc/NSObjCRuntime.h": "#include <Foundation/NSObjCRuntime.h>\n",
  "objc/NSObject.h": "/* Stand-in for <objc/NSObject.h> (mac-decomp-tools, MIT): the NSObject protocol and root class. */\n#ifndef _DC_OBJC_NSOBJECT_H\n#define _DC_OBJC_NSOBJECT_H\n#include <objc/objc.h>\n#include <objc/runtime.h>\n#ifdef __OBJC__\n@class NSString, NSMethodSignature, NSInvocation;\nstruct _NSZone;\n@protocol NSObject\n- (BOOL)isEqual:(id)object;\n@property (readonly) unsigned long hash;\n@property (readonly) Class superclass;\n- (Class)class;\n- (instancetype)self;\n- (id)performSelector:(SEL)aSelector;\n- (id)performSelector:(SEL)aSelector withObject:(id)object;\n- (id)performSelector:(SEL)aSelector withObject:(id)object1 withObject:(id)object2;\n- (BOOL)isProxy;\n- (BOOL)isKindOfClass:(Class)aClass;\n- (BOOL)isMemberOfClass:(Class)aClass;\n- (BOOL)conformsToProtocol:(Protocol *)aProtocol;\n- (BOOL)respondsToSelector:(SEL)aSelector;\n- (instancetype)retain;\n- (oneway void)release;\n- (instancetype)autorelease;\n- (unsigned long)retainCount;\n- (struct _NSZone *)zone;\n@property (readonly, copy) NSString *description;\n@optional\n@property (readonly, copy) NSString *debugDescription;\n@end\n\nOBJC_ROOT_CLASS\n@interface NSObject <NSObject> {\n  Class isa;\n}\n+ (void)load;\n+ (void)initialize;\n- (instancetype)init;\n+ (instancetype)new;\n+ (instancetype)allocWithZone:(struct _NSZone *)zone;\n+ (instancetype)alloc;\n- (void)dealloc;\n- (void)finalize;\n- (id)copy;\n- (id)mutableCopy;\n+ (BOOL)instancesRespondToSelector:(SEL)aSelector;\n+ (BOOL)conformsToProtocol:(Protocol *)protocol;\n- (IMP)methodForSelector:(SEL)aSelector;\n- (void)doesNotRecognizeSelector:(SEL)aSelector;\n- (void)performSelectorOnMainThread:(SEL)aSelector withObject:(id)arg waitUntilDone:(BOOL)wait;\n- (void)performSelector:(SEL)aSelector withObject:(id)anArgument afterDelay:(double)delay;\n+ (Class)superclass;\n+ (Class)class;\n+ (NSString *)description;\n- (BOOL)isEqualTo:(id)object;\n@end\n\n#endif\n#endif\n",
  "objc/message.h": `/* Stand-in for <objc/message.h> (mac-decomp-tools, MIT). Cast before calling, as with Apple's strict prototypes. */
#ifndef _DC_OBJC_MESSAGE_H
#define _DC_OBJC_MESSAGE_H
#include <objc/runtime.h>
#ifdef __cplusplus
extern "C" {
#endif
#if defined(OBJC_OLD_DISPATCH_PROTOTYPES) && OBJC_OLD_DISPATCH_PROTOTYPES
id objc_msgSend(id self, SEL op, ...);
id objc_msgSendSuper(struct objc_super *super, SEL op, ...);
id objc_msgSendSuper2(struct objc_super *super, SEL op, ...);
void objc_msgSend_stret(id self, SEL op, ...);
long double objc_msgSend_fpret(id self, SEL op, ...);
#else
void objc_msgSend(void);
void objc_msgSendSuper(void);
void objc_msgSendSuper2(void);
void objc_msgSend_stret(void);
void objc_msgSend_fpret(void);
#endif
#ifdef __cplusplus
}
#endif
#endif
`,
  "objc/objc.h": '/* Stand-in for <objc/objc.h> (mac-decomp-tools, MIT): the Objective-C 2 runtime types on x86-64 macOS. */\n#ifndef _DC_OBJC_OBJC_H\n#define _DC_OBJC_OBJC_H\n#include <stdint.h>\n#include <stddef.h>\ntypedef struct objc_class *Class;\ntypedef struct objc_object { Class isa; } *id;\ntypedef struct objc_selector *SEL;\ntypedef id (*IMP)(id, SEL, ...);\ntypedef signed char BOOL; /* x86-64 macOS: BOOL is signed char (encoded "c") */\n#define OBJC_BOOL_IS_BOOL 0\n#define YES ((BOOL)1)\n#define NO ((BOOL)0)\n#ifndef nil\n#define nil ((id)0)\n#endif\n#ifndef Nil\n#define Nil ((Class)0)\n#endif\n#define OBJC_EXPORT extern\n#define OBJC_ROOT_CLASS __attribute__((objc_root_class))\n#define NS_ROOT_CLASS OBJC_ROOT_CLASS\n#ifdef __cplusplus\nextern "C" {\n#endif\nconst char *sel_getName(SEL sel);\nSEL sel_registerName(const char *str);\nSEL sel_getUid(const char *str);\nBOOL sel_isEqual(SEL a, SEL b);\nconst char *object_getClassName(id obj);\nid objc_retain(id); void objc_release(id); id objc_autorelease(id);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "objc/runtime.h": '/* Stand-in for <objc/runtime.h> (mac-decomp-tools, MIT). */\n#ifndef _DC_OBJC_RUNTIME_H\n#define _DC_OBJC_RUNTIME_H\n#include <objc/objc.h>\ntypedef struct objc_method *Method;\ntypedef struct objc_ivar *Ivar;\ntypedef struct objc_property *objc_property_t;\n#ifdef __OBJC__\n@class Protocol;\n#else\ntypedef struct objc_object Protocol;\n#endif\nstruct objc_super { id receiver; Class super_class; };\n#ifdef __cplusplus\nextern "C" {\n#endif\nid objc_getClass(const char *name);\nid objc_getMetaClass(const char *name);\nid objc_lookUpClass(const char *name);\nClass objc_getRequiredClass(const char *name);\nProtocol *objc_getProtocol(const char *name);\nClass objc_allocateClassPair(Class superclass, const char *name, size_t extraBytes);\nvoid objc_registerClassPair(Class cls);\nid objc_constructInstance(Class cls, void *bytes);\nconst char **objc_copyClassNamesForImage(const char *image, unsigned int *outCount);\nClass object_getClass(id obj);\nClass object_setClass(id obj, Class cls);\nconst char *class_getName(Class cls);\nClass class_getSuperclass(Class cls);\nsize_t class_getInstanceSize(Class cls);\nMethod class_getInstanceMethod(Class cls, SEL name);\nMethod class_getClassMethod(Class cls, SEL name);\nIMP class_getMethodImplementation(Class cls, SEL name);\nBOOL class_respondsToSelector(Class cls, SEL sel);\nBOOL class_addMethod(Class cls, SEL name, IMP imp, const char *types);\nIMP class_replaceMethod(Class cls, SEL name, IMP imp, const char *types);\nBOOL class_addIvar(Class cls, const char *name, size_t size, uint8_t alignment, const char *types);\nIvar class_getInstanceVariable(Class cls, const char *name);\nptrdiff_t ivar_getOffset(Ivar v);\nIMP method_getImplementation(Method m);\nIMP method_setImplementation(Method m, IMP imp);\nvoid method_exchangeImplementations(Method m1, Method m2);\nconst char *method_getTypeEncoding(Method m);\nid objc_getAssociatedObject(id object, const void *key);\nvoid objc_setAssociatedObject(id object, const void *key, id value, uintptr_t policy);\nvoid *objc_autoreleasePoolPush(void);\nvoid objc_autoreleasePoolPop(void *ctx);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sched.h": '/* Minimal sched.h for the macOS SDK subset (libc++ __threading_support needs it). */\n#ifndef _SCHED_H_\n#define _SCHED_H_\n#ifdef __cplusplus\nextern "C" {\n#endif\nstruct sched_param { int sched_priority; int __opaque[4]; };\nint sched_yield(void);\nint sched_get_priority_min(int);\nint sched_get_priority_max(int);\n#define SCHED_OTHER 1\n#define SCHED_FIFO  4\n#define SCHED_RR    2\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sys/ipc.h": '#ifndef _SYS_IPC_H_\n#define _SYS_IPC_H_\n#include <sys/types.h>\n#ifdef __cplusplus\nextern "C" {\n#endif\nstruct ipc_perm { uid_t uid; gid_t gid; uid_t cuid; gid_t cgid; mode_t mode; unsigned short _seq; key_t _key; };\n#define IPC_CREAT  01000\n#define IPC_EXCL   02000\n#define IPC_NOWAIT 04000\n#define IPC_RMID 0\n#define IPC_SET  1\n#define IPC_STAT 2\n#define IPC_PRIVATE ((key_t)0)\nkey_t ftok(const char *, int);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sys/poll.h": `/*
 * Copyright (c) 2000-2004 Apple Computer, Inc. All rights reserved.
 *
 * @APPLE_OSREFERENCE_LICENSE_HEADER_START@
 * 
 * This file contains Original Code and/or Modifications of Original Code
 * as defined in and that are subject to the Apple Public Source License
 * Version 2.0 (the 'License'). You may not use this file except in
 * compliance with the License. The rights granted to you under the License
 * may not be used to create, or enable the creation or redistribution of,
 * unlawful or unlicensed copies of an Apple operating system, or to
 * circumvent, violate, or enable the circumvention or violation of, any
 * terms of an Apple operating system software license agreement.
 * 
 * Please obtain a copy of the License at
 * http://www.opensource.apple.com/apsl/ and read it before using this file.
 * 
 * The Original Code and all software distributed under the License are
 * distributed on an 'AS IS' basis, WITHOUT WARRANTY OF ANY KIND, EITHER
 * EXPRESS OR IMPLIED, AND APPLE HEREBY DISCLAIMS ALL SUCH WARRANTIES,
 * INCLUDING WITHOUT LIMITATION, ANY WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE, QUIET ENJOYMENT OR NON-INFRINGEMENT.
 * Please see the License for the specific language governing rights and
 * limitations under the License.
 * 
 * @APPLE_OSREFERENCE_LICENSE_HEADER_END@
 */
/*-
 * Copyright (c) 1997 Peter Wemm <peter@freebsd.org>
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. The name of the author may not be used to endorse or promote products
 *    derived from this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS \`\`AS IS'' AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE AUTHOR OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 *
 */

#ifndef _SYS_POLL_H_
#define	_SYS_POLL_H_

/*
 * This file is intended to be compatible with the traditional poll.h.
 */

/*
 * Requestable events.  If poll(2) finds any of these set, they are
 * copied to revents on return.
 */
#define	POLLIN		0x0001		/* any readable data available */
#define	POLLPRI		0x0002		/* OOB/Urgent readable data */
#define	POLLOUT		0x0004		/* file descriptor is writeable */
#define	POLLRDNORM	0x0040		/* non-OOB/URG data available */
#define	POLLWRNORM	POLLOUT		/* no write type differentiation */
#define	POLLRDBAND	0x0080		/* OOB/Urgent readable data */
#define	POLLWRBAND	0x0100		/* OOB/Urgent data can be written */

/*
 * FreeBSD extensions: polling on a regular file might return one
 * of these events (currently only supported on local filesystems).
 */
#define	POLLEXTEND	0x0200		/* file may have been extended */
#define	POLLATTRIB	0x0400		/* file attributes may have changed */
#define	POLLNLINK	0x0800		/* (un)link/rename may have happened */
#define	POLLWRITE	0x1000		/* file's contents may have changed */

/*
 * These events are set if they occur regardless of whether they were
 * requested.
 */
#define	POLLERR		0x0008		/* some poll error occurred */
#define	POLLHUP		0x0010		/* file descriptor was "hung up" */
#define	POLLNVAL	0x0020		/* requested events "invalid" */

#define	POLLSTANDARD	(POLLIN|POLLPRI|POLLOUT|POLLRDNORM|POLLRDBAND|\\
			 POLLWRBAND|POLLERR|POLLHUP|POLLNVAL)

struct pollfd
{
	int     fd;
	short   events;
	short   revents;
};

typedef unsigned int nfds_t;


#include <sys/cdefs.h>

__BEGIN_DECLS

/*
 * This is defined here (instead of <poll.h>) because this is where
 * traditional SVR4 code will look to find it.
 */
extern int poll (struct pollfd *, nfds_t, int) __DARWIN_ALIAS_C(poll);

__END_DECLS


#endif /* !_SYS_POLL_H_ */
`,
  "sys/sem.h": '#ifndef _SYS_SEM_H_\n#define _SYS_SEM_H_\n#include <sys/ipc.h>\n#ifdef __cplusplus\nextern "C" {\n#endif\nstruct sembuf { unsigned short sem_num; short sem_op; short sem_flg; };\nstruct semid_ds { struct ipc_perm sem_perm; int sem_base; unsigned short sem_nsems; long sem_otime; int sem_pad1; long sem_ctime; int sem_pad2; int sem_pad3[4]; };\nunion semun { int val; struct semid_ds *buf; unsigned short *array; };\n#define SEM_UNDO 010000\n#define GETPID 4\n#define GETVAL 5\n#define GETALL 6\n#define GETNCNT 3\n#define GETZCNT 7\n#define SETVAL 8\n#define SETALL 9\nint semctl(int, int, int, ...);\nint semget(key_t, int, int);\nint semop(int, struct sembuf *, size_t);\n#ifdef __cplusplus\n}\n#endif\n#endif\n',
  "sys/uio.h": '#ifndef _SYS_UIO_H_\n#define _SYS_UIO_H_\n#include <sys/types.h>\n#include <sys/_types/_iovec_t.h>\n#ifdef __cplusplus\nextern "C" {\n#endif\nssize_t readv(int, const struct iovec *, int);\nssize_t writev(int, const struct iovec *, int);\n#ifdef __cplusplus\n}\n#endif\n#endif\n'
};

// ../engine/src/fingerprint.js
var REG = /* @__PURE__ */ new Map();
var add = (names, cls) => names.forEach((n) => REG.set(n, cls));
add(["rax", "rbx", "rcx", "rdx", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15"], "Q");
add(["eax", "ebx", "ecx", "edx", "esi", "edi", "r8d", "r9d", "r10d", "r11d", "r12d", "r13d", "r14d", "r15d"], "D");
add(["ax", "bx", "cx", "dx", "si", "di", "r8w", "r9w", "r10w", "r11w", "r12w", "r13w", "r14w", "r15w"], "W");
add(["al", "bl", "cl", "dl", "sil", "dil", "r8b", "r9b", "r10b", "r11b", "r12b", "r13b", "r14b", "r15b", "ah", "bh", "ch", "dh"], "B");
for (let i = 0; i < 16; i++) REG.set("xmm" + i, "X");
function lastName(pretty) {
  const s = (pretty || "").replace(/\(.*$/, "");
  let d = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "<") d++;
    else if (c === ">") d--;
    else if (!d && c === ":" && s[i + 1] === ":") {
      start = i + 2;
      i++;
    }
  }
  return s.slice(start) || s;
}
function token(i, mode = "shape", callName = (n) => n) {
  let s = i.norm || i.text;
  if (/^(call|jmp)\b/.test(s) && i.ref) return (s.startsWith("call") ? "call " : "jmp ") + (mode === "exact" ? i.ref.norm : lastName(callName(i.ref.norm)));
  s = s.replace(/#\d+/g, "L").replace(/\[rbp-0x[0-9a-f]+\]/g, "[S]").replace(/\[rsp\+0x[0-9a-f]+\]/g, "[S]").replace(/\b0x[0-9a-f]{5,}\b/g, "K");
  if (mode === "coarse") s = s.replace(/([+-])0x[0-9a-f]+\]/g, "$1d]").replace(/, 0x[0-9a-f]+$/, ", i");
  return s.replace(/\b[a-z][a-z0-9]*\b/g, (w, o) => o === 0 ? w : REG.get(w) || w);
}

// ../engine/src/diagnose.js
var count = (xs) => {
  const m = /* @__PURE__ */ new Map();
  for (const x of xs) m.set(x, (m.get(x) || 0) + 1);
  return m;
};
var sameBag = (a, b) => {
  if (a.length !== b.length) return false;
  const m = count(a);
  for (const x of b) {
    const n = m.get(x);
    if (!n) return false;
    m.set(x, n - 1);
  }
  return true;
};
var calls = (ins) => ins.filter((i) => /^(call|jmp) /.test(i.text) && i.ref).map((i) => (i.text.startsWith("call") ? "call " : "jmp ") + i.ref.norm);
var disps = (ins) => ins.flatMap((i) => [...(i.norm || i.text).matchAll(/\[(\w+)\+0x([0-9a-f]+)\]/g)].map((m) => parseInt(m[2], 16)));
function diagnose(target, mine, fullName = (n) => n) {
  const name = (n) => (fullName(n) || n).replace(/\(.*$/, "").replace(/turbulenz::boundless::/g, "").replace(/std::__1::/g, "std::");
  const out = [];
  const dataName = (g) => {
    const n = name(g);
    const m = /^__?ZN((?:\d+\w+?)+)E$/.exec(n);
    if (!m) return n;
    const parts = [];
    let r = m[1];
    while (r) {
      const k = /^(\d+)/.exec(r);
      if (!k) break;
      const len = +k[1];
      parts.push(r.slice(k[1].length, k[1].length + len));
      r = r.slice(k[1].length + len);
    }
    return parts.join("::").replace(/^turbulenz::boundless::/, "");
  };
  const tx = target.map((i) => token(i, "exact", name)), mx = mine.map((i) => token(i, "exact", name));
  if (tx.join("\n") === mx.join("\n")) return [{ kind: "regs", say: "Same instructions apart from register choice: reorder local variables or the operands of a commutative operation." }];
  if (sameBag(tx, mx)) out.push({ kind: "order", say: "Same instructions in a different order: the statements or the evaluation order of arguments differ. Sweep the orders in one check with {{perm: a ;; b ;; c}} instead of guessing one at a time. Try reordering statements, or reading a value into a local before the call." });
  const gotVars = [...new Set(mine.filter((i) => i.ref?.got && /^mov /.test(i.norm || "") === false && /^lea /.test(i.norm || "")).map((i) => i.ref.got))].filter((g) => target.some((i) => i.ref && i.ref.norm === mine.find((m) => m.ref?.got === g).ref.norm && /^(mov|movzx|movsx|movsxd|cmp|add|sub|movss|movsd|movups|movaps|test|inc|dec|and|or|xor)\b/.test(i.norm || i.text)));
  if (gotVars.length) out.push({ kind: "declared-only", say: `${gotVars.map(dataName).join(", ")} is only declared in your source, so the compiler loads its address from the GOT and then reads through it (one extra instruction); the target reads it directly because the original file defines it. Define it in your source too (for a static member: \`Type Class::member;\` at namespace scope; give a std container no initialiser). This is not a compiler difference.` });
  {
    const sym = (i) => i.ref && !i.ref.got && i.ref.norm;
    const tLea = /* @__PURE__ */ new Set(), tDirect = /* @__PURE__ */ new Set();
    for (const i of target) {
      const s = sym(i);
      if (!s) continue;
      if (/^lea /.test(i.norm || i.text)) tLea.add(s);
      else if (/\[rip/.test(i.norm || i.text) && !/^(call|jmp)/.test(i.text)) tDirect.add(s);
    }
    const viaGot = [...new Set(mine.filter((i) => sym(i) && !/^(lea|call|jmp)/.test(i.norm || i.text) && /\[rip/.test(i.norm || i.text)).map(sym))].filter((s) => tLea.has(s) && !tDirect.has(s));
    if (viaGot.length) out.push({ kind: "visibility", say: `The original reaches ${viaGot.map(dataName).join(", ")} through the GOT (lea, then a load through the register): it has default visibility and is defined in another file. Yours reads it directly: drop any visibility("hidden") on it and don't define it in this file. Never pick a symbol's visibility by score; read how the target reaches it.` });
  }
  {
    const at = (ins, re) => {
      const k = ins.findIndex((i) => re.test(i.norm || i.text));
      return k < 0 ? -1 : k / Math.max(1, ins.length);
    };
    const tPack = at(target, /^unpcklps /), mPack = at(mine, /^unpcklps /), tLps = target.some((i) => /^movlps \[/.test(i.norm || i.text)), mLps = mine.some((i) => /^movlps \[/.test(i.norm || i.text));
    if (tPack >= 0 && (mPack < 0 || tLps && !mLps)) out.push({ kind: "packing", say: "The target packs two float lanes into one register (unpcklps) and stores them together (movlps): a Vector3-like struct passed or returned by value. Yours keeps the lanes apart. Build the value with a by-value conversion (a GetVector3()-style getter, a by-value parameter or return)." });
    else if (tPack >= 0 && mPack >= 0 && mPack < tPack - 0.12) out.push({ kind: "packing", say: "Both pack two float lanes with unpcklps, but yours does it much earlier, so the packed value lives across the calls in between. Edit a local lane by lane IN PLACE, and convert it by value (GetVector3()-style) only at the end." });
  }
  const tc = calls(target), mc = calls(mine);
  const tcall = new Set(tc.filter((c) => c.startsWith("call")).map((c) => c.slice(5))), mjmp = new Set(mc.filter((c) => c.startsWith("jmp")).map((c) => c.slice(4)));
  const tjmp = new Set(tc.filter((c) => c.startsWith("jmp")).map((c) => c.slice(4))), mcall = new Set(mc.filter((c) => c.startsWith("call")).map((c) => c.slice(5)));
  const lostTail = [...mjmp].filter((c) => tcall.has(c) && !tjmp.has(c)), gainTail = [...tjmp].filter((c) => mcall.has(c) && !mjmp.has(c));
  if (lostTail.length) out.push({ kind: "tailcall", say: `The target calls ${lostTail.map(name).join(", ")} and then uses the result; yours tail-calls it. The target does something after the call: tests or converts the result, or runs a destructor.` });
  if (gainTail.length) out.push({ kind: "tailcall", say: `The target tail-calls ${gainTail.map(name).join(", ")}; yours calls it and continues. Return the call's result directly, with nothing alive afterwards.` });
  const ta = count(tc.map((c) => c.replace(/^\w+ /, ""))), ma = count(mc.map((c) => c.replace(/^\w+ /, "")));
  const missing = [...ta].filter(([c, n]) => (ma.get(c) || 0) < n).map(([c]) => name(c)), extra = [...ma].filter(([c, n]) => (ta.get(c) || 0) < n).map(([c]) => name(c));
  const inlinedLib = [...ta].filter(([c, n]) => (ma.get(c) || 0) < n && (/^__ZNK?St3__1/.test(c) || /^std::|</.test(fullName(c) || ""))).map(([c]) => c);
  if (inlinedLib.length) out.push({ kind: "unity", say: `The original calls ${[...new Set(inlinedLib.map(name))].slice(0, 3).join(", ")} out of line; yours inlined it. A template or inline function with one or two callers in a file gets inlined as its last use, but in a unity build (engine_unity.cpp, the core/ unity) the other files call it too. Add two stand-in functions at the end of your source that each call it (different arguments), as the rest of the unity would; don't change the function you are matching.` });
  if (missing.length || extra.length) out.push({ kind: "calls", say: `Different calls: ${missing.length ? "missing " + missing.slice(0, 4).join(", ") : ""}${missing.length && extra.length ? "; " : ""}${extra.length ? "extra " + extra.slice(0, 4).join(", ") : ""}. This is a difference in logic or in what was inlined, not in style.` });
  const td2 = count(disps(target)), md = count(disps(mine));
  const onlyT = [...td2.keys()].filter((d) => !md.has(d)), onlyM = [...md.keys()].filter((d) => !td2.has(d));
  if (onlyT.length && onlyM.length) out.push({ kind: "offsets", say: `Field offsets differ: the target uses ${onlyT.slice(0, 5).map((d) => "+0x" + d.toString(16)).join(" ")}, yours ${onlyM.slice(0, 5).map((d) => "+0x" + d.toString(16)).join(" ")}. Check the type's layout before the code.` });
  const push = (ins) => ins.findIndex((i) => i.text === "push rbp");
  if (push(target) > 0 && push(mine) === 0) out.push({ kind: "frame", say: "The target sets up its stack frame only on the path that needs it (shrink-wrapping); yours does it at entry. Usually an early return written differently, or a call your version makes on every path." });
  const sc = (ins) => ins.map((i) => token(i, "coarse", name));
  if (!out.length && sameBag(sc(target), sc(mine))) out.push({ kind: "constants", say: "Same shape, different constants or offsets: check literal values, field offsets and enum values." });
  if (!out.length) out.push({ kind: "structure", say: `Different structure (${target.length} instructions against ${mine.length}): compare branches first, the conditions and early returns.` });
  return out;
}

// ../engine/src/lab.js
var REG2 = /\b(r(?:[abcd]x|[sd]i|[sb]p|[89]|1[0-5])[dwb]?|e(?:[abcd]x|[sd]i|[sb]p)|[abcd][lh]|[abcd]x|[sd]il?|[sb]pl?|xmm\d+)\b/g;
function shapeOf(i) {
  return String(i.text || i.norm || "").replace(/\[rbp-0x[0-9a-f]+/g, "[S").replace(/\[rsp\+0x[0-9a-f]+/g, "[S").replace(REG2, "R").replace(/L\+0x[0-9a-f]+/g, "L").replace(/\bshort /, "").replace(/ *;.*$/, "");
}
function structure(target, mine, { lines = 0 } = {}) {
  const A = target.map(shapeOf), B = mine.map(shapeOf);
  const { ratio, ops } = score(A, B);
  const changed = ops.filter((o) => o.op !== "=").length;
  const text = [];
  if (lines) for (const o of ops) {
    if (text.length >= lines) break;
    if (o.op === "-") text.push(`- ${target[o.a].off.toString(16).padStart(4)}  ${target[o.a].text}`);
    else if (o.op === "+") text.push(`+ ${mine[o.b].off.toString(16).padStart(4)}  ${mine[o.b].text}`);
  }
  return { ratio, changed, text: text.join("\n") };
}
function frameOf(ins) {
  let size = 0;
  const saved = [];
  const slots = /* @__PURE__ */ new Map();
  for (const [k, i] of ins.entries()) {
    const t = i.text || "";
    if (k < 12 && /^push (r\w+)$/.test(t) && t !== "push rbp") saved.push(t.slice(5));
    const m = /^sub rsp, (0x[0-9a-f]+|\d+)$/.exec(t);
    if (m && !size) size = Number(m[1]);
    for (const s of t.matchAll(/\[rbp-(0x[0-9a-f]+)\]/g)) {
      const off = -Number(s[1]);
      const e = slots.get(off) || { off, uses: 0, first: i.off };
      e.uses++;
      slots.set(off, e);
    }
  }
  return { size, saved, slots: [...slots.values()].sort((a, b) => a.off - b.off) };
}
var hx = (n) => n < 0 ? "-0x" + (-n).toString(16) : "0x" + n.toString(16);
function frameReport(target, mine) {
  const a = frameOf(target), b = frameOf(mine);
  const L = [`frame: original sub rsp ${hx(a.size)}, ours ${hx(b.size)}${a.size === b.size ? " (same)" : ` (${b.size > a.size ? "+" : ""}${b.size - a.size})`}`];
  L.push(`saved registers: original ${a.saved.join(" ") || "-"}; ours ${b.saved.join(" ") || "-"}${a.saved.join() === b.saved.join() ? " (same)" : ""}`);
  L.push(`stack slots (rbp-relative offset: uses):`);
  const all = [.../* @__PURE__ */ new Set([...a.slots.map((s) => s.off), ...b.slots.map((s) => s.off)])].sort((x, y) => x - y);
  const ga = new Map(a.slots.map((s) => [s.off, s])), gb = new Map(b.slots.map((s) => [s.off, s]));
  for (const off of all) {
    const x = ga.get(off), y = gb.get(off);
    L.push(`  ${hx(off).padStart(7)}  original ${x ? String(x.uses).padStart(3) : "  -"}   ours ${y ? String(y.uses).padStart(3) : "  -"}${x && y && x.uses === y.uses ? "" : "   \u2190"}`);
  }
  let best = { d: 0, n: -1 };
  for (let d = -128; d <= 128; d += 8) {
    let n = 0;
    for (const x of a.slots) {
      const y = gb.get(x.off + d);
      if (y && y.uses === x.uses) n++;
    }
    if (n > best.n) best = { d, n };
  }
  if (best.d) L.push(`aligned with ours shifted by ${hx(best.d)}: ${best.n} of ${a.slots.length} original slots have the same uses (unshifted: ${a.slots.filter((x) => gb.get(x.off)?.uses === x.uses).length})`);
  const ua = a.slots.map((s) => s.uses).join(), ub = b.slots.map((s) => s.uses).join();
  if (ua !== ub && a.slots.length !== b.slots.length) L.push(`note: ${Math.abs(a.slots.length - b.slots.length)} slot${Math.abs(a.slots.length - b.slots.length) === 1 ? "" : "s"} ${a.slots.length > b.slots.length ? "more in the original" : "more in ours"}: an object kept apart (or merged) by stack colouring \u2014 a temporary whose lifetime differs.`);
  return { text: L.join("\n"), a, b, same: a.size === b.size && ua === ub };
}
function blocksOf(ins) {
  const starts = /* @__PURE__ */ new Set([0]);
  const byOff = new Map(ins.map((i, k) => [i.off, k]));
  const tgt = (i) => {
    const m = /L\+0x([0-9a-f]+)/.exec(i.text || "");
    return m ? parseInt(m[1], 16) : null;
  };
  ins.forEach((i, k) => {
    if (/^(j\w+|ret)\b/.test(i.text || "")) {
      if (k + 1 < ins.length) starts.add(k + 1);
      const t = tgt(i);
      if (t != null && byOff.has(t)) starts.add(byOff.get(t));
    }
  });
  const ks = [...starts].sort((a, b) => a - b);
  const out = [];
  ks.forEach((s, n) => {
    const e = n + 1 < ks.length ? ks[n + 1] : ins.length;
    const body = ins.slice(s, e);
    const last = body[body.length - 1];
    const succ = [];
    if (last && /^j/.test(last.text)) {
      const t = tgt(last);
      if (t != null && byOff.has(t)) succ.push(t);
    }
    if (last && !/^(jmp|ret)\b/.test(last.text) && e < ins.length) succ.push(ins[e].off);
    const sig = body.map((i) => {
      const t = i.text || "";
      const c = /^call (\S+)/.exec(t);
      if (c && !/^L\+/.test(c[1])) return "call " + c[1];
      const s2 = /"[^"]*"/.exec(t);
      if (s2) return s2[0];
      const d = /\[rip\+([^\]]+)\]/.exec(t);
      if (d) return d[1];
      const im = /, (0x[0-9a-f]{2,})$/.exec(t);
      if (im && !/rbp|rsp/.test(t)) return im[1];
      return null;
    }).filter(Boolean);
    out.push({ start: ins[s].off, end: last.off, n: body.length, ins: body, succ, sig: sig.join(" | "), shape: body.map(shapeOf).join(";") });
  });
  return out;
}
function layoutReport(target, mine, { max = 80 } = {}) {
  const A = blocksOf(target), B = blocksOf(mine);
  const used = /* @__PURE__ */ new Set();
  const mapB = new Array(B.length).fill(null);
  for (const key of ["shape", "sig"]) B.forEach((b, j) => {
    if (mapB[j] != null || key === "sig" && !b.sig) return;
    const k = A.findIndex((a, i) => !used.has(i) && a[key] === b[key]);
    if (k >= 0) {
      used.add(k);
      mapB[j] = k;
    }
  });
  const seq = mapB.map((k) => k == null ? "?" : String(k + 1));
  const idx = mapB.map((k, j) => [k, j]).filter(([k]) => k != null);
  const lis = [];
  const prev = new Array(idx.length).fill(-1);
  const tails = [];
  idx.forEach(([k], n) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const m = lo + hi >> 1;
      if (idx[tails[m]][0] < k) lo = m + 1;
      else hi = m;
    }
    if (lo) prev[n] = tails[lo - 1];
    tails[lo] = n;
  });
  for (let n = tails.length ? tails[tails.length - 1] : -1; n >= 0; n = prev[n]) lis.push(idx[n][1]);
  const inPlace = new Set(lis);
  const L = [`blocks: original ${A.length}, ours ${B.length}; ${idx.length} of ours matched to an original block, ${idx.length - inPlace.size} placed differently, ${B.length - idx.length} with no counterpart`];
  L.push("ours in order, by original block number (* moved, ? no counterpart):");
  L.push("  " + seq.map((s, j) => s === "?" ? "?" : inPlace.has(j) ? s : s + "*").join(" "));
  const missing = A.map((a, i) => i).filter((i) => !used.has(i));
  if (missing.length) L.push(`original blocks with no counterpart in ours: ${missing.slice(0, 30).map((i) => `${i + 1}@${A[i].start.toString(16)}`).join(" ")}`);
  L.push("", "original blocks:");
  for (const [i, a] of A.entries()) {
    if (i >= max) {
      L.push(`  \u2026 ${A.length - max} more`);
      break;
    }
    const j = mapB.indexOf(i);
    L.push(`  ${String(i + 1).padStart(3)} ${a.start.toString(16).padStart(5)} ${String(a.n).padStart(3)} ins \u2192 ${a.succ.map((s) => A.findIndex((x) => x.start === s) + 1).join(",") || "exit"}${j < 0 ? "   (none of ours)" : !inPlace.has(j) ? `   (ours at ${B[j].start.toString(16)}, moved)` : ""}${a.sig ? "   " + a.sig.slice(0, 90) : ""}`);
  }
  return { text: L.join("\n"), A, B, mapB, moved: idx.length - inPlace.size, unmatched: B.length - idx.length };
}
function irFunction(ll, mangled) {
  const esc = mangled.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\ndefine [^\\n]*@"?${esc}"?\\(`).exec("\n" + ll);
  if (!m) return null;
  const i = m.index;
  const j = ll.indexOf("\n}\n", i);
  return ll.slice(i, j < 0 ? ll.length : j + 2);
}
var irDefined = (ll) => [...ll.matchAll(/\ndefine [^\n]*@"?([^"(\s]+)"?\(/g)].map((m) => m[1]);
function irNameAll(f) {
  const open = f.indexOf("{\n");
  let head = f.slice(0, open), body = f.slice(open);
  const lp = head.indexOf("(");
  let depth = 0, rp = -1;
  for (let i = lp; i < head.length; i++) {
    if (head[i] === "(") depth++;
    else if (head[i] === ")" && --depth === 0) {
      rp = i;
      break;
    }
  }
  let unnamed = 0;
  if (lp >= 0 && rp > lp + 1) {
    const ps = [];
    let d = 0, cur = "";
    for (const c of head.slice(lp + 1, rp)) {
      if ("([{<".includes(c)) d++;
      if (")]}>".includes(c)) d--;
      if (c === "," && !d) {
        ps.push(cur);
        cur = "";
      } else cur += c;
    }
    ps.push(cur);
    const named = ps.map((p) => p.trim() === "..." || /%[\w.$"-]/.test(p) ? p : `${p} %${unnamed++}`);
    head = head.slice(0, lp + 1) + named.join(",") + head.slice(rp);
  }
  let s = (head + body).replace(/%(\d+)\b/g, "%v$1").replace(/\n; <label>:(\d+):/g, "\nv$1:").replace(/\n(\d+):/g, "\nv$1:");
  const o = s.indexOf("{\n");
  if (o >= 0 && !/^\s*[\w.\-]+:/.test(s.slice(o + 2).split("\n")[0])) s = s.slice(0, o + 2) + `v${unnamed}:
` + s.slice(o + 2);
  return s;
}
function passDump(stderr, pass) {
  const parts = String(stderr || "").split(/\n(?=# \*\*\* IR Dump |\*\*\* IR Dump )/);
  const want = parts.filter((p) => p.includes("IR Dump After " + pass) || p.includes("IR Dump After") && p.toLowerCase().includes(pass.toLowerCase()));
  return want.length ? want.join("\n") : null;
}
var passNames = (stderr) => [...new Set([...String(stderr || "").matchAll(/IR Dump After ([^*\n]+?) \*\*\*/g)].map((m) => m[1].trim()))];
async function climb(axes, build, scoreFn, { budget = 60, onStep, shouldStop, seed = 1 } = {}) {
  let rs = seed;
  const rnd = () => (rs = rs * 1103515245 + 12345 & 2147483647) / 2147483647;
  const cache = /* @__PURE__ */ new Map();
  let tried = 0;
  const log = [];
  const sc = async (ch) => {
    const k = ch.join(",");
    if (cache.has(k)) return cache.get(k);
    if (tried >= budget) return -Infinity;
    tried++;
    onStep?.(tried, budget);
    const v = await scoreFn(build(ch));
    cache.set(k, v);
    return v;
  };
  let best = axes.map(() => 0);
  let bs = await sc(best);
  log.push({ ch: best.join(","), s: bs });
  let stale = 0;
  while (bs < 1 && tried < budget && !shouldStop?.()) {
    let improved = false;
    for (let i = 0; i < axes.length && bs < 1 && tried < budget; i++) for (let o = 0; o < axes[i].length && tried < budget; o++) {
      if (o === best[i]) continue;
      const ch = best.slice();
      ch[i] = o;
      const s = await sc(ch);
      if (s > bs + 1e-9) {
        bs = s;
        best = ch;
        improved = true;
        log.push({ ch: ch.join(","), s });
      }
    }
    if (cache.size >= axes.reduce((n, a) => n * a.length, 1)) break;
    if (!improved) {
      if (++stale > 6) break;
      const ch = best.slice();
      for (let k = 0; k < 2; k++) {
        const i = Math.floor(rnd() * axes.length);
        ch[i] = Math.floor(rnd() * axes[i].length);
      }
      const s = await sc(ch);
      if (s >= bs && ch.join(",") !== best.join(",")) {
        if (s > bs) stale = 0;
        bs = s;
        best = ch;
        log.push({ ch: ch.join(","), s, kick: true });
      }
    } else stale = 0;
  }
  return { best, score: bs, tried, log, source: build(best) };
}

// ../engine/src/engine.js
var C_DROP = /* @__PURE__ */ new Set([
  "-stdlib=libc++",
  "-std=c++14",
  "-fcxx-exceptions",
  "-fexceptions",
  "-fobjc-exceptions",
  "-fvisibility-inlines-hidden",
  "-fencode-extended-block-signature",
  "-fobjc-runtime=macosx-10.9.0",
  "-Wdeprecated-objc-isa-usage",
  "-Werror=deprecated-objc-isa-usage",
  "-fasm-blocks",
  "-fpascal-strings",
  "-faligned-alloc-unavailable"
]);
function cc1Args({ input = "/work/unit.cpp", output = "/work/unit.o", lang = "objective-c++", extra = [] } = {}) {
  const all = cc1Base({ input, output, lang, extra });
  if (extra.includes("-O0")) all.splice(all.indexOf("-o"), 0, "-mrelax-all");
  if (lang === "objective-c") {
    const CXX_ONLY = /* @__PURE__ */ new Set(["-stdlib=libc++", "-std=c++14", "-fcxx-exceptions", "-fvisibility-inlines-hidden", "-fno-threadsafe-statics", "-fdeprecated-macro"]);
    const out2 = [];
    for (let i = 0; i < all.length; i++) {
      if (CXX_ONLY.has(all[i])) continue;
      if (all[i] === "-isystem" && all[i + 1] === "/sys/libcxx/include/c++/v1") {
        i++;
        continue;
      }
      out2.push(all[i]);
    }
    out2.splice(out2.indexOf("-o"), 0, "-std=gnu99");
    return out2;
  }
  if (lang !== "c") return all;
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (C_DROP.has(all[i])) continue;
    if (all[i] === "-stack-protector") {
      i++;
      continue;
    }
    if (all[i] === "-isystem" && all[i + 1] === "/sys/libcxx/include/c++/v1") {
      i++;
      continue;
    }
    out.push(all[i]);
  }
  out.splice(out.indexOf("-o"), 0, "-std=gnu99");
  return out;
}
function cc1Base({ input, output, lang, extra }) {
  return [
    "clang",
    "-cc1",
    "-triple",
    "x86_64-apple-macosx10.9.0",
    "-Wdeprecated-objc-isa-usage",
    "-Werror=deprecated-objc-isa-usage",
    "-emit-obj",
    "-disable-free",
    "-disable-llvm-verifier",
    "-discard-value-names",
    "-main-file-name",
    input.split("/").pop(),
    "-mrelocation-model",
    "pic",
    "-pic-level",
    "2",
    "-mthread-model",
    "posix",
    "-mdisable-fp-elim",
    "-masm-verbose",
    "-munwind-tables",
    "-faligned-alloc-unavailable",
    "-target-cpu",
    "core2",
    "-target-feature",
    "+sse3",
    "-target-feature",
    "+ssse3",
    "-dwarf-column-info",
    "-debugger-tuning=lldb",
    "-nostdsysteminc",
    "-nobuiltininc",
    "-resource-dir",
    "/sys/clang",
    "-isystem",
    "/sys/libcxx/include/c++/v1",
    "-isystem",
    "/sys/clang/include",
    "-isystem",
    "/sys/sdk/usr/include",
    "-isystem",
    "/sys/sdk",
    "-I",
    "/proj/include",
    "-D",
    "MACOSX=1",
    "-D",
    "NDEBUG",
    "-stdlib=libc++",
    "-O3",
    "-std=c++14",
    "-fdeprecated-macro",
    "-fdebug-compilation-dir",
    "/work",
    "-ferror-limit",
    "19",
    "-fmessage-length",
    "0",
    "-fvisibility",
    "hidden",
    "-fvisibility-inlines-hidden",
    "-stack-protector",
    "1",
    "-fblocks",
    "-fencode-extended-block-signature",
    "-fno-threadsafe-statics",
    "-fobjc-runtime=macosx-10.9.0",
    "-fobjc-exceptions",
    "-fcxx-exceptions",
    "-fexceptions",
    "-fpascal-strings",
    "-fmax-type-align=16",
    "-fdiagnostics-show-option",
    "-fasm-blocks",
    "-vectorize-loops",
    "-vectorize-slp",
    ...extra,
    "-o",
    output,
    "-x",
    lang,
    input
  ];
}
function editArgs(args, { visibility, stackProtector, sysPrefix } = {}) {
  let a = args.slice();
  if (visibility === "default") {
    const i = a.indexOf("-fvisibility");
    if (i >= 0 && a[i + 1] === "hidden") a.splice(i, 2);
    a = a.filter((x) => x !== "-fvisibility-inlines-hidden");
  }
  if (stackProtector === false) {
    const i = a.indexOf("-stack-protector");
    if (i >= 0) a.splice(i, 2);
  }
  if (stackProtector === true && !a.includes("-stack-protector")) a.splice(a.indexOf("-o"), 0, "-stack-protector", "1");
  if (sysPrefix) a = a.map((x) => x === "/sys/clang" ? sysPrefix + "/clang" : x === "/sys/clang/include" ? sysPrefix + "/clang/include" : x === "/sys/libcxx/include/c++/v1" ? sysPrefix + "/libcxx/include" : x);
  return a;
}
var Engine = class {
  /**
   * assets: {iced: Uint8Array, clang: WebAssembly.Module, cxxfilt: WebAssembly.Module, sysFiles: {path: Uint8Array}}
   */
  async init(assets) {
    await initX86(assets.iced);
    this.clang = assets.clang || null;
    this.clangLoad = assets.clangLoad || null;
    this._clangP = null;
    this._clangIdle = null;
    this.cxxfilt = assets.cxxfilt || null;
    this.sysFilesRaw = assets.sysFiles || {};
    this.images = /* @__PURE__ */ new Map();
    this.sysTree = assets.sysFiles ? buildTree(assets.sysFiles) : /* @__PURE__ */ new Map();
    this._sysTrees = {};
    this.sysPaths = new Set(Object.keys(assets.sysFiles || {}));
    this.extraCompilers = assets.extraCompilers || {};
    this.workerSource = assets.workerSource || null;
    this._extraMods = {};
    this._dropArgs = {};
    return this;
  }
  async _compilerModule(name) {
    if (!name || name === "default") {
      if (!this.clang && this.clangLoad) this.clang = await (this._clangP ||= this.clangLoad().finally(() => {
        this._clangP = null;
      }));
      this._touchClang();
      return this.clang;
    }
    if (this._extraMods[name]) return this._extraMods[name];
    const c = this.extraCompilers[name];
    if (!c) throw new Error(`Unknown compiler "${name}" (have: ${this.compilers().join(", ")})`);
    return this._extraMods[name] = await c.load();
  }
  /** The header tree a compiler sees, and where its own headers are (null: the game compiler's). */
  async _compilerSys(name) {
    const c = name && name !== "default" ? this.extraCompilers[name] : null;
    if (!c?.loadSys) return { tree: this.sysTree, prefix: null };
    if (!this._sysTrees[name]) {
      const { files: own, prefix } = await this._extraOwn(name);
      this._sysTrees[name] = { tree: buildTree({ ...this.sysFilesRaw, ...own }), prefix };
    }
    return this._sysTrees[name];
  }
  /** An extra compiler's own headers, at their place in the tree. */
  async _extraOwn(name) {
    const c = this.extraCompilers[name];
    const prefix = "/sys/x-" + name.replace(/[^\w.-]/g, "_");
    if (!c?.loadSys) return { files: {}, prefix: null };
    const own = await c.loadSys();
    const files = {};
    for (const [p, b] of Object.entries(own)) files[prefix + "/" + p.replace(/^\/+/, "")] = b;
    return { files, prefix };
  }
  // ---- the compiler in a Web Worker (browser): the page stays responsive while clang runs
  _worker() {
    if (this._w !== void 0) return this._w;
    this._w = null;
    if (!this.workerSource || typeof Worker === "undefined" || typeof Blob === "undefined") return null;
    try {
      const url = URL.createObjectURL(new Blob([this.workerSource], { type: "text/javascript" }));
      const w = new Worker(url);
      const pending = /* @__PURE__ */ new Map();
      let seq = 0;
      w.onmessage = (e) => {
        const p = pending.get(e.data.id);
        if (p) {
          pending.delete(e.data.id);
          p(e.data);
        }
      };
      w.onerror = (e) => {
        for (const p of pending.values()) p({ error: "worker failed: " + (e.message || "error") });
        pending.clear();
      };
      const sent = { sys: /* @__PURE__ */ new Set(), mod: /* @__PURE__ */ new Map() };
      const self = this;
      let runs = 0;
      this._w = {
        w,
        get busy() {
          return pending.size > 0;
        },
        get runs() {
          return runs;
        },
        async run(compiler, mod, files, args) {
          const key = compiler || "default";
          if (!sent.sys.has("default")) {
            const base = { ...self.sysFilesRaw };
            for (const [n, t] of Object.entries(COMPAT_HEADERS)) base["/sys/sdk/usr/include/" + n] = t;
            w.postMessage({ t: "sys", key: "default", files: base });
            sent.sys.add("default");
          }
          if (key !== "default" && !sent.sys.has(key)) {
            const { files: own } = await self._extraOwn(key);
            w.postMessage({ t: "sys", key, base: "default", files: own });
            sent.sys.add(key);
          }
          if (sent.mod.get(key) !== mod) {
            w.postMessage({ t: "mod", key, mod });
            sent.mod.set(key, mod);
          }
          const id = ++seq;
          runs++;
          return new Promise((res) => {
            pending.set(id, res);
            w.postMessage({ t: "run", id, mod: key, sys: key, files, args });
          });
        },
        drop(key) {
          sent.mod.delete(key);
          w.postMessage({ t: "drop", key });
        }
      };
    } catch {
      this._w = null;
    }
    return this._w;
  }
  /**
   * End the worker: every WebAssembly memory its compiles left behind goes with it at once. Each compile
   * instantiates clang afresh with a memory of hundreds of MB; garbage collection frees them late, and on an
   * iPhone a sweep's worth of them is enough for Safari to close the tab. The next compile starts a new worker.
   */
  _retire() {
    clearTimeout(this._wIdle);
    if (this._w?.w) {
      try {
        this._w.w.terminate();
      } catch {
      }
    }
    this._w = void 0;
  }
  _afterRun() {
    const W = this._w;
    if (!W || W.busy) return;
    if (W.runs >= (this.workerRuns || 4)) this._retire();
    else {
      clearTimeout(this._wIdle);
      this._wIdle = setTimeout(() => this._retire(), 3e4);
      this._wIdle.unref?.();
    }
  }
  compilers() {
    return ["default", ...Object.keys(this.extraCompilers)];
  }
  setClang(mod) {
    this.clang = mod;
  }
  get hasCompiler() {
    return !!(this.clang || this.clangLoad);
  }
  _touchClang() {
    if (!this.clangLoad) return;
    clearTimeout(this._clangIdle);
    this._clangIdle = setTimeout(() => {
      this.clang = null;
      this._retire();
    }, 12e4);
    this._clangIdle.unref?.();
  }
  setSysFiles(files) {
    this.sysTree = buildTree(files);
  }
  /** Load the main binary (it becomes the active image). */
  async loadTarget(u8, { demangled = null, sha = null, name = "main" } = {}) {
    const t = await this._image(u8, { demangled, sha, name: "main" });
    this.images.set("main", t);
    this.target = t;
    return t;
  }
  /** Load another binary of the same app (the launcher, a helper dylib) without making it active. */
  async addImage(name, u8, { demangled = null, sha = null } = {}) {
    if (name === "main") throw new Error(`"main" is the game binary's name`);
    const t = await this._image(u8, { demangled, sha, name });
    this.images.set(name, t);
    return t;
  }
  /** Make one loaded image the one every tool works on. */
  useImage(name) {
    const t = this.images.get(name);
    if (!t) throw new Error(`No image "${name}" (loaded: ${[...this.images.keys()].join(", ")})`);
    this.target = t;
    return t;
  }
  removeImage(name) {
    const t = this.images.get(name);
    this.images.delete(name);
    if (this.target === t) this.target = this.images.get("main") || null;
  }
  async _image(u8, { demangled, sha, name }) {
    this.images ||= /* @__PURE__ */ new Map();
    const t = new Target(u8);
    t.sha = sha;
    t.imageName = name;
    if (demangled && demangled.length === t.functions.length) t.setDemangled(demangled);
    else if (this.cxxfilt) t.setDemangled(await this.demangle(t.functions.map((f) => f.name)));
    if (this.cxxfilt) {
      const names = [...t.importNames].filter((n) => /^_Z|^__Z/.test(n));
      if (names.length) {
        const out = await this.demangle(names);
        t.importPretty = new Map(names.map((n, i) => [n, out[i] && out[i] !== n ? out[i] : n]));
      }
    }
    return t;
  }
  /** Demangle a batch of Mach-O names (leading underscore) with llvm-cxxfilt. */
  async demangle(names) {
    if (!this.cxxfilt) return names;
    const r = await runWasi(this.cxxfilt, ["llvm-cxxfilt", "-_"], { stdin: names.join("\n") + "\n" });
    const out = r.stdout.split("\n");
    return names.map((n, i) => out[i] ?? n);
  }
  /**
   * Compile one translation unit. headers: {"name.h": text} placed in /proj/include.
   * Returns {ok, obj (ObjectFile), errors (stderr), ms}.
   */
  /** One compile at a time: commands in a block run together, and two clang instances at once double the memory. */
  compile(source, opts = {}) {
    const p = (this._cq || Promise.resolve()).then(() => this._compile(source, opts));
    this._cq = p.catch(() => {
    });
    return p;
  }
  async _compile(source, { headers = {}, lang = "objective-c++", extra = [], compiler = "default", dropArgs = [], visibility, stackProtector, emit = "obj", input = "source", irOpt = false } = {}) {
    if (!this.hasCompiler) throw new Error("The compiler is not loaded yet (Setup \u2192 Download engine).");
    const mod = await this._compilerModule(compiler);
    const W = this._worker();
    const sys = W ? { prefix: compiler && compiler !== "default" && this.extraCompilers[compiler]?.loadSys ? "/sys/x-" + compiler.replace(/[^\w.-]/g, "_") : null } : await this._compilerSys(compiler);
    const isIR = input === "ir";
    const files = { [isIR ? "/work/unit.ll" : "/work/unit.cpp"]: source };
    if (!W) for (const [n, t] of Object.entries(COMPAT_HEADERS)) files["/sys/sdk/usr/include/" + n] = t;
    for (const [n, t] of Object.entries(headers)) files["/proj/include/" + n.replace(/^\/+/, "")] = t;
    const run = async (use) => {
      for (let w = W; w && (this._wFails || 0) < 3; w = this._worker()) {
        const x = await w.run(compiler, mod, files, use);
        this._afterRun();
        if (!x.error) return x;
        if (/lacks/.test(x.error)) {
          this._retire();
          continue;
        }
        if ((this._wFails || 0) >= 3) break;
        this._retire();
        this._wFails = (this._wFails || 0) + 1;
      }
      const s2 = await this._compilerSys(compiler);
      const fs2 = { ...files };
      for (const [n, t] of Object.entries(COMPAT_HEADERS)) fs2["/sys/sdk/usr/include/" + n] ??= t;
      const r0 = await runWasi(mod, use, { root: overlay(s2.tree, fs2) });
      return { code: r0.code, stdout: r0.stdout, stderr: r0.stderr, ms: r0.ms, obj: readFile(r0.root, "/work/unit.o") };
    };
    const oldExtra = compiler && compiler !== "default" && /xcode6/.test(compiler) ? ["-D", "_Nonnull=", "-D", "_Nullable=", "-D", "_Null_unspecified=", "-D", "__nullable=", "-D", "__nonnull="] : [];
    let args = editArgs(cc1Args({ lang, extra: [...oldExtra, ...extra] }), { visibility, stackProtector, sysPrefix: sys.prefix });
    if (emit === "ir" || emit === "ir-raw") {
      args = args.filter((x) => x !== "-emit-obj" && x !== "-discard-value-names");
      args.splice(args.indexOf("-o"), 0, "-emit-llvm", ...emit === "ir-raw" ? ["-disable-llvm-passes"] : []);
    }
    if (isIR) {
      const k = args.indexOf("-x");
      args[k + 1] = "ir";
      args[k + 2] = "/work/unit.ll";
      args = args.filter((x) => !["-std=gnu++14", "-std=c++14", "-std=gnu99"].includes(x));
      if (!irOpt) args.splice(args.indexOf("-o"), 0, "-disable-llvm-optzns");
    }
    const drop = this._dropArgs[compiler] ||= /* @__PURE__ */ new Set();
    let r;
    for (let tries = 0; ; tries++) {
      const use = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (drop.has(a) || dropArgs.includes(a)) {
          if (i + 1 < args.length && !args[i + 1].startsWith("-") && args[i - 1] !== "-o" && args[i + 1] !== "-o") i++;
          continue;
        }
        use.push(a);
      }
      r = await run(use);
      const m = /unknown argument: '([^']+)'/.exec(r.stderr || "");
      if (r.code === 0 || !m || drop.has(m[1]) || tries > 8) break;
      drop.add(m[1]);
    }
    const obj = r.obj;
    const errors = (r.stderr || "").replace(/\/work\/unit\.cpp/g, "unit.cpp").replace(/\/proj\/include\//g, "").trim();
    if (r.code !== 0 || !obj) return { ok: false, errors: errors || `compiler exited with ${r.code}`, ms: r.ms, stdout: r.stdout || "" };
    if (emit !== "obj") return { ok: true, text: new TextDecoder().decode(obj), errors, ms: r.ms, stdout: r.stdout || "", stderr: r.stderr || "" };
    return { ok: true, stderr: r.stderr || "", obj: new ObjectFile(obj), objBytes: obj, errors, ms: r.ms, stdout: r.stdout || "" };
  }
  /**
   * Compile `source` and compare one or more functions against the target.
   * fnRefs: names (mangled or demangled) or addresses. If empty, every function in the object that
   * exists in the target is compared.
   */
  async check(source, fnRefs = [], opts = {}) {
    const t = this.target;
    if (!t) throw new Error("No binary loaded (Setup \u2192 Load binary).");
    const c = await this.compile(source, opts);
    if (!c.ok) return { ok: false, errors: c.errors, ms: c.ms, results: [] };
    const obj = c.obj;
    const wanted = fnRefs.length ? fnRefs.map((r) => t.resolveFunction(r)) : obj.functions.map((f) => t.fnByName.get(f.name)).filter(Boolean);
    const results = [];
    for (const tf of wanted) {
      const names = [tf.name, ...tf.aliases || []];
      const mf = names.map((n) => obj.functionByName(n)).find(Boolean);
      if (!mf) {
        results.push({ fn: tf, missing: true, have: obj.functions.map((f) => f.name) });
        continue;
      }
      const ti = t.disasm(tf), mi = obj.disasm(mf, t);
      const rep = report(ti, mi, opts.report);
      results.push({ fn: tf, ...rep, structure: rep.exact ? null : structure(ti, mi), diagnosis: rep.exact ? [] : diagnose(ti, mi, (n) => t.pretty(n) || n), ...opts.keepIns ? { ti, mi } : {} });
    }
    return { ok: true, errors: c.errors, ms: c.ms, results, objFunctions: obj.functions.map((f) => f.name) };
  }
  /** The LLVM IR of a unit: {ok, text, errors}. raw: before any optimization pass. fn: only that function (mangled or demangled name or address). */
  async emitIR(source, { raw = false, fn = null, ...opts } = {}) {
    const c = await this.compile(source, { ...opts, emit: raw ? "ir-raw" : "ir" });
    if (!c.ok) return c;
    if (!fn) return c;
    const name = this.target ? (() => {
      try {
        return this.target.resolveFunction(fn).name;
      } catch {
        return fn;
      }
    })() : fn;
    const f = irFunction(c.text, name) || irFunction(c.text, name.replace(/^_/, ""));
    return f ? { ...c, text: f, module: c.text } : { ok: false, errors: `no definition of ${name} in the IR (it was inlined everywhere, or the name differs). Defined: ${irDefined(c.text).slice(0, 20).join(", ")}`, module: c.text };
  }
  /** Compile LLVM IR alone and compare functions like check. opt: run the -O3 pipeline on it first (else codegen only). */
  checkIR(ll, fnRefs = [], { opt = false, ...opts } = {}) {
    return this.check(ll, fnRefs, { ...opts, input: "ir", irOpt: opt });
  }
  /** The function after a named pass (IR or machine IR), from -print-after-all: {ok, text, passes}. */
  async afterPass(source, fn, pass, opts = {}) {
    const name = (() => {
      try {
        return this.target.resolveFunction(fn).name;
      } catch {
        return fn;
      }
    })().replace(/^_/, "");
    const c = await this.compile(source, { ...opts, extra: [...opts.extra || [], "-mllvm", "-print-after-all", "-mllvm", "-filter-print-funcs=" + name] });
    if (!c.ok) return { ok: false, errors: c.errors };
    const all = c.stderr || c.errors || "";
    const passes2 = passNames(all);
    if (!pass) return { ok: true, text: "", passes: passes2 };
    const t = passDump(all, pass);
    return t ? { ok: true, text: t, passes: passes2 } : { ok: false, errors: `no dump after "${pass}". Passes run on it: ${passes2.join(", ")}`, passes: passes2 };
  }
  /** Our compile of one function next to the target's, as instruction arrays, for the lab's reports. */
  async pair(source, fn, opts = {}) {
    const r = await this.check(source, [fn], { ...opts, keepIns: true });
    if (!r.ok) return { ok: false, errors: r.errors };
    const x = r.results[0];
    if (!x || x.missing) return { ok: false, errors: `${fn} is not in the object.` };
    return { ok: true, target: x.ti, mine: x.mi, result: x };
  }
};

// ../engine/src/slice.js
var SliceTarget = class {
  constructor(kit) {
    if (kit?.kit !== "mac-decomp") throw new Error("Not a mac-decomp kit.");
    this.kit = kit;
    this.functions = kit.fns.map((f) => ({ name: f.name, pretty: f.pretty, addr: f.addr, size: f.size, aliases: f.aliases, _ins: f.ins }));
    this.fnByName = /* @__PURE__ */ new Map();
    for (const f of this.functions) {
      this.fnByName.set(f.name, f);
      for (const a of f.aliases || []) this.fnByName.set(a, f);
    }
    this.byName = new Map(Object.entries(kit.byName).map(([n, a]) => [n, { name: n, addr: a }]));
    this.importNames = new Set(kit.imports);
    this.weakNames = new Set(kit.weak);
    this.gotNames = new Set(kit.got);
    this._localSlotsPending = false;
  }
  _resolveLocalSlots() {
  }
  pretty(n) {
    return this.kit.pretty[n] || this.fnByName.get(n)?.pretty || null;
  }
  resolveAddr(a, m = 0) {
    const k = `${a}:${m}`;
    if (k in this.kit.resolve) return this.kit.resolve[k];
    const k0 = `${a}:0`;
    return k0 in this.kit.resolve ? this.kit.resolve[k0] : null;
  }
  disasm(f) {
    return f._ins;
  }
  /** By address (0x…), mangled name, demangled name, or the end of one ("Class::method"). */
  resolveFunction(ref) {
    const r = String(ref).trim().replace(/^fn:/, "");
    if (/^0x[0-9a-f]+$/i.test(r)) {
      const a = parseInt(r, 16);
      const f = this.functions.find((x) => x.addr === a);
      if (f) return f;
    }
    const hit = this.fnByName.get(r) || this.functions.find((f) => f.pretty === r || f.pretty?.startsWith(r + "(") || f.pretty?.replace(/\(.*$/, "").endsWith("::" + r) || (f.pretty || "").replace(/turbulenz::boundless::/g, "").startsWith(r));
    if (!hit) throw new Error(`"${ref}" is not in this kit (it has: ${this.functions.map((f) => f.pretty?.replace(/\(.*$/, "").replace(/turbulenz::boundless::/g, "") || f.name).join(", ")}).`);
    return hit;
  }
};

// ../engine/src/tar.js
function untar(u8, prefix = "") {
  const files = {};
  const dec = new TextDecoder();
  const str = (o, n) => {
    let e = o;
    while (e < o + n && u8[e]) e++;
    return dec.decode(u8.subarray(o, e));
  };
  let off = 0, longName = null;
  while (off + 512 <= u8.length) {
    if (u8[off] === 0) break;
    let name = str(off, 100);
    const size = parseInt(str(off + 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(u8[off + 156] || 48);
    const pre = str(off + 345, 155);
    if (pre) name = pre + "/" + name;
    const dataOff = off + 512;
    if (type === "L") {
      longName = str(dataOff, size);
    } else {
      if (longName) {
        name = longName;
        longName = null;
      }
      if (type === "0" || type === "\0") {
        const clean = name.replace(/^\.\//, "");
        files[prefix + "/" + clean] = u8.slice(dataOff, dataOff + size);
      }
    }
    off = dataOff + Math.ceil(size / 512) * 512;
  }
  return files;
}

// src/wb/sweep.js
var permutations = (xs) => xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
function braceRun(s, j, open) {
  let n = 0;
  while (s[j + n] === "}") n++;
  return { closes: Math.min(open, Math.floor(n / 2)), end: j + n - 1 };
}
var splitTop = (s, sep) => {
  const out = [];
  let d = 0, p = 0, cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("{{", i)) {
      d++;
      cur += "{{";
      i++;
      continue;
    }
    if (s[i] === "}" && d > 0) {
      const r = braceRun(s, i, d);
      if (r.closes) {
        d -= r.closes;
        cur += s.slice(i, r.end + 1);
        i = r.end;
        continue;
      }
    }
    const c = s[i];
    if (sep === "||") {
      if ("([{".includes(c)) p++;
      else if (")]}".includes(c) && p > 0) p--;
    }
    if (!d && !p && s.startsWith(sep, i)) {
      out.push(cur);
      cur = "";
      i += sep.length - 1;
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
};
var unescapeMd = (src) => /\\[{}|]/.test(src) && /(\{|\\\{){2}/.test(src) ? src.replace(/\\([{}|])/g, "$1") : src;
function parseSweep(src, base = 0) {
  src = unescapeMd(src);
  const parts = [];
  const axes = [];
  let last = 0;
  for (let i = 0; i < src.length; i++) {
    if (!src.startsWith("{{", i)) continue;
    let d = 0, j = i;
    for (; j < src.length; j++) {
      if (src.startsWith("{{", j)) {
        d++;
        j++;
      } else if (src[j] === "}") {
        const r = braceRun(src, j, d);
        d -= r.closes;
        j = r.end;
        if (!d) break;
      }
    }
    if (d) throw new Error("A {{ in the source has no matching }}.");
    const body = src.slice(i + 2, j - 1);
    const perm = /^\s*perm\s*:/.exec(body);
    let options;
    if (perm) {
      const items = splitTop(body.slice(perm[0].length), ";;").map((x) => x.trim()).filter(Boolean);
      if (items.length < 2 || items.length > 5) throw new Error(`{{perm: \u2026}} takes 2 to 5 statements separated by ;; (got ${items.length})`);
      options = permutations(items.map((x, k) => ({ x, k }))).map((p) => ({ text: p.map((q) => q.x).join("\n    "), label: p.map((q) => q.k + 1).join("") }));
    } else {
      const alts = splitTop(body, "||").map((x) => x.replace(/^\s*\n|\n\s*$/g, "").trim());
      if (alts.length < 2) {
        i = j;
        continue;
      }
      options = alts.map((x, k) => ({ text: x, label: String(k + 1) }));
    }
    parts.push(src.slice(last, i));
    parts.push({ axis: axes.length });
    axes.push({ name: String.fromCharCode(65 + base + axes.length), perm: !!perm, options });
    last = j + 1;
    i = j;
  }
  if (!axes.length) return null;
  parts.push(src.slice(last));
  return { parts, axes };
}
function expandSweep(src, cap = 24, base = 0) {
  const sw = parseSweep(src, base);
  if (!sw) return null;
  const { parts, axes } = sw;
  const total = axes.reduce((n, a) => n * a.options.length, 1);
  const combos = [];
  const seen = /* @__PURE__ */ new Set();
  const add2 = (c) => {
    const k = c.join(",");
    if (!seen.has(k) && combos.length < cap) {
      seen.add(k);
      combos.push(c);
    }
  };
  add2(axes.map(() => 0));
  axes.forEach((a, ai) => a.options.forEach((_, oi) => add2(axes.map((_2, j) => j === ai ? oi : 0))));
  let seed = 7;
  const rnd = () => (seed = seed * 1103515245 + 12345 & 2147483647) / 2147483647;
  const all = [];
  const walk = (i, c) => {
    if (all.length > 5e3) return;
    if (i === axes.length) {
      all.push(c);
      return;
    }
    for (let o = 0; o < axes[i].options.length; o++) walk(i + 1, [...c, o]);
  };
  walk(0, []);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  for (const c of all) add2(c);
  const label = (c) => axes.map((a, i) => a.perm ? `${a.name}=${a.options[c[i]].label}` : `${a.name}${a.options[c[i]].label}`).join(" ");
  let variants = combos.map((c) => ({ combo: c, label: label(c), source: parts.map((p) => typeof p === "string" ? p : axes[p.axis].options[c[p.axis]].text).join("") }));
  if (variants.some((v) => v.source.includes("{{"))) {
    const out = [];
    for (const v of variants) {
      const inner = v.source.includes("{{") ? expandSweep(v.source, Math.max(1, Math.floor(cap / variants.length)), base + axes.length) : null;
      if (!inner) out.push(v);
      else for (const w of inner.variants) out.push({ combo: v.combo, label: `${v.label} ${w.label}`, source: w.source });
    }
    variants = out.slice(0, cap);
  }
  return { axes, total: Math.max(total, variants.length), variants };
}
function sweepEffects(axes, runs) {
  const by = /* @__PURE__ */ new Map();
  for (const r of runs) for (const tok of r.label.split(" ")) {
    const m = /^([A-Z])(=?)(\d+)$/.exec(tok);
    if (!m) continue;
    if (!by.has(m[1])) by.set(m[1], { name: m[1], perm: !!m[2], opts: /* @__PURE__ */ new Map() });
    const a = by.get(m[1]);
    if (!a.opts.has(m[3])) a.opts.set(m[3], []);
    if (r.score >= 0) a.opts.get(m[3]).push(r.score);
  }
  return [...by.values()].map((a) => {
    const per = [...a.opts].map(([label, xs]) => ({ label, n: xs.length, mean: xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : null, best: xs.length ? Math.max(...xs) : null }));
    const ms = per.filter((p) => p.mean != null).map((p) => p.mean);
    return { name: a.name, perm: a.perm, per, spread: ms.length > 1 ? Math.max(...ms) - Math.min(...ms) : 0 };
  });
}

// ../cli/mdt.src.mjs
var HOME = process.env.MDT_HOME || path.join(os.homedir(), ".mdt");
var ENGINE = path.join(HOME, "engine");
var BASE = process.env.MDT_ENGINE_URL || "https://github.com/willcrutchley/mac-decomp-tools/releases/download/engine/";
var PARTS = ["iced.wasm.gz", "cxxfilt.wasm.gz", "sysroot.tar.gz", "clang.wasm.gz"];
var pct = (r) => (r * 100).toFixed(1) + "%";
var die = (m) => {
  console.error(m);
  process.exit(1);
};
async function setup(args) {
  fs.mkdirSync(ENGINE, { recursive: true });
  const from = args[0] && fs.existsSync(args[0]) ? args[0] : null;
  const get = async (n) => {
    if (from) return fs.readFileSync(path.join(from, n));
    const r = await fetch(BASE + n);
    if (!r.ok) throw new Error(`${n}: HTTP ${r.status} from ${BASE}`);
    return Buffer.from(await r.arrayBuffer());
  };
  const manifest = JSON.parse((await get("manifest.json")).toString());
  for (const n of PARTS) {
    const p = path.join(ENGINE, n);
    const want = manifest.files[n]?.sha256;
    if (fs.existsSync(p) && crypto2.createHash("sha256").update(fs.readFileSync(p)).digest("hex") === want) {
      console.log(`${n}: have it`);
      continue;
    }
    const b = await get(n);
    const sum = crypto2.createHash("sha256").update(b).digest("hex");
    if (want && sum !== want) throw new Error(`${n}: checksum mismatch`);
    fs.writeFileSync(p, b);
    console.log(`${n}: ${(b.length / 1048576).toFixed(1)} MB`);
  }
  fs.writeFileSync(path.join(ENGINE, "manifest.json"), JSON.stringify(manifest));
  console.log("Engine ready. Next: node mdt.mjs kit");
}
var ENG = null;
async function engine(kit) {
  if (ENG) return ENG;
  if (!fs.existsSync(path.join(ENGINE, "clang.wasm.gz"))) die("No engine yet: run `node mdt.mjs setup` first.");
  const gun = (n) => zlib.gunzipSync(fs.readFileSync(path.join(ENGINE, n)));
  const sysFiles = untar(gun("sysroot.tar.gz"), "/sys");
  ENG = await new Engine().init({ iced: gun("iced.wasm.gz"), cxxfilt: await WebAssembly.compile(gun("cxxfilt.wasm.gz")), clang: await WebAssembly.compile(gun("clang.wasm.gz")), sysFiles });
  ENG.target = new SliceTarget(kit);
  return ENG;
}
function kitPath(explicit) {
  if (explicit) return explicit;
  const dirs = ["/home/user/uploads", "."].filter((d) => fs.existsSync(d));
  const all = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => /^mdt-kit.*\.json$/.test(f)).map((f) => path.join(d, f)));
  if (!all.length) die("No kit: ask the device for one with `look <fn|unit> kit` in a dc block (it arrives as an attachment).");
  return all.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}
var loadKit = (p) => JSON.parse(fs.readFileSync(kitPath(p), "utf8"));
function headersOf(kit) {
  const h = { ...kit.headers || {} };
  const walk = (d, p = "") => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), p + e.name + "/");
      else h[p + e.name] = fs.readFileSync(path.join(d, e.name), "utf8");
    }
  };
  walk("include");
  const changed = Object.keys(h).filter((n) => kit.headers?.[n] !== h[n]);
  if (changed.length && !headersOf.told) {
    headersOf.told = true;
    console.log(`note: ${changed.length} header${changed.length === 1 ? "" : "s"} differ from the kit (${changed.slice(0, 4).join(", ")}${changed.length > 4 ? "\u2026" : ""}). The device scores with its own: send each with \`write unit:<name> header\` before your \`check\`, or the scores will not agree.`);
  }
  return h;
}
function kitInfo(args) {
  const p = kitPath(args[0]);
  const kit = JSON.parse(fs.readFileSync(p, "utf8"));
  for (const [n, t] of Object.entries(kit.headers || {})) {
    const f = path.join("include", n);
    if (!fs.existsSync(f)) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, t);
    }
  }
  console.log(`${p}: made ${kit.made}`);
  console.log(`functions (${kit.fns.length}):`);
  for (const f of kit.fns) console.log(`  0x${f.addr.toString(16)}  ${f.size} B  ${(f.pretty || f.name).replace(/turbulenz::boundless::/g, "")}`);
  console.log(`headers: ${Object.keys(kit.headers || {}).length} written to ./include (edit them there; a check uses ./include over the kit's)`);
  if (kit.sources) for (const [n, s] of Object.entries(kit.sources)) {
    const f = `src/${n}`;
    fs.mkdirSync("src", { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, s);
    console.log(`source: ${f}`);
  }
  if (kit.notes) console.log("\n" + kit.notes);
}
function dis(args) {
  const kit = loadKit(process.env.MDT_KIT);
  const t = new SliceTarget(kit);
  const f = t.resolveFunction(args[0]);
  const re = args[1] ? new RegExp(args[1], "i") : null;
  console.log(`${f.pretty || f.name}  0x${f.addr.toString(16)}  ${f.size} B`);
  for (const i of f._ins) if (!re || re.test(i.text)) console.log(`${("+" + i.off.toString(16)).padStart(6)}  ${i.text}`);
}
async function check(args) {
  const o = { opt: null, sweep: 24, search: 0, full: false, json: false };
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--opt") o.opt = args[++i];
    else if (a === "--sweep") o.sweep = Math.min(512, +args[++i]);
    else if (a === "--search") o.search = Math.min(1e3, +args[++i]);
    else if (a === "--full") o.full = true;
    else if (a === "--json") o.json = true;
    else pos.push(a);
  }
  const [file, ...fns] = pos;
  if (!file) die("mdt check <src.cpp> [fn\u2026]");
  const kit = loadKit(process.env.MDT_KIT);
  const eng = await engine(kit);
  const headers = headersOf(kit);
  const src = fs.readFileSync(file, "utf8");
  const extra = [...kit.include || [], ...o.opt && o.opt !== "-O3" ? [o.opt] : []];
  const score2 = async (s) => {
    const r = await eng.check(s, fns, { headers, extra, report: { context: o.full ? 400 : 3, maxLines: o.full ? 600 : 60 } });
    if (!r.ok) return { ok: false, errors: r.errors, score: -1 };
    const res = r.results.filter((x) => !x.missing);
    return { ok: true, r, score: res.length ? res.reduce((n, x) => n + (x.exact ? 1 : x.ratio || 0), 0) / res.length : 0, exact: res.length > 0 && res.every((x) => x.exact) };
  };
  const show = (x) => {
    if (!x.ok) {
      console.log("compile error:\n" + String(x.errors).split("\n").filter((l) => /error/.test(l)).slice(0, 8).join("\n"));
      return;
    }
    for (const y of x.r.results) {
      if (y.missing) {
        console.log(`${y.fn.pretty || y.fn.name}: not in your source (it defines: ${y.have.slice(0, 8).join(", ")})`);
        continue;
      }
      console.log(`${(y.fn.pretty || y.fn.name).replace(/turbulenz::boundless::/g, "")}: ${y.exact ? "MATCHES" : pct(y.ratio)}${y.structure ? `  (structure ${pct(y.structure.ratio)}, ${y.structure.changed} lines differ in shape)` : ""}`);
      if (!y.exact) {
        if (y.text) console.log(y.text);
        for (const d of y.diagnosis || []) console.log(`  diagnosis (${d.kind}): ${d.say}`);
      }
    }
  };
  if (o.search && src.includes("{{")) {
    const ps = parseSweep(src);
    const axes = ps.axes.map((a) => a.options.map((x) => x.text));
    const build = (ch) => ps.parts.map((p) => typeof p === "string" ? p : ps.axes[p.axis].options[ch[p.axis]].text).join("");
    const sc = async (code) => {
      const x = await score2(code);
      if (!x.ok) return -1;
      const y = x.r.results.filter((z) => !z.missing);
      if (!y.length) return -1;
      return x.exact ? 1 : y.reduce((n, z) => n + (z.exact ? 1 : z.structure.ratio * 0.999 + z.ratio * 1e-3), 0) / y.length;
    };
    const t02 = Date.now();
    const r = await climb(axes, build, sc, { budget: o.search, onStep: (n, b) => process.stderr.write(`\rsearch ${n}/${b}`) });
    const label = (ch) => ch.map((v, i) => ps.axes[i].name + (+v + 1)).join(" ");
    console.log(`
search: ${r.tried} of ${axes.reduce((n, a) => n * a.length, 1)} combinations in ${((Date.now() - t02) / 1e3).toFixed(0)} s; best ${label(r.best)} (${r.score >= 1 ? "MATCH" : "structure " + pct(Math.max(0, r.score))})`);
    console.log("steps: " + r.log.map((x) => `${label(x.ch.split(","))} ${x.s >= 1 ? "\u2713" : pct(Math.max(0, x.s))}`).join(" \u2192 "));
    const out = file.replace(/(\.\w+)?$/, ".best$1");
    fs.writeFileSync(out, r.source);
    console.log(`best written to ${out}
`);
    show(await score2(r.source));
    return;
  }
  const sw = src.includes("{{") ? expandSweep(src, o.sweep) : null;
  if (!sw) {
    const x = await score2(src);
    if (o.json) console.log(JSON.stringify({ score: x.score, exact: x.exact }));
    else show(x);
    return;
  }
  const runs = [];
  const t0 = Date.now();
  for (const v of sw.variants) {
    const x = await score2(v.source);
    runs.push({ ...v, ...x });
    if (x.exact) break;
  }
  const ranked = [...runs].sort((a, b) => b.score - a.score);
  const best = ranked[0];
  console.log(`sweep: ${runs.length} of ${sw.total} combinations in ${((Date.now() - t0) / 1e3).toFixed(0)} s${best.exact ? " \u2014 MATCH" : ""}`);
  for (const x of ranked.slice(0, 10)) console.log(`  ${x.score < 0 ? "error " : x.exact ? "MATCH " : pct(x.score).padStart(6)}  ${x.label}`);
  for (const a of sweepEffects(sw.axes, runs).sort((p, q) => q.spread - p.spread)) console.log(`  ${a.name} (${a.perm ? "order" : "choice"}, spread ${pct(a.spread)}): ` + a.per.filter((p) => p.mean != null).map((p) => `${a.perm ? "=" : ""}${p.label} ${pct(p.mean)}`).join(", "));
  fs.writeFileSync(file.replace(/(\.\w+)?$/, ".best$1"), best.source);
  console.log(`best (${best.label}) written to ${file.replace(/(\.\w+)?$/, ".best$1")}
`);
  show(best);
}
function labSetup(args, need = 2) {
  const o = { raw: false, opt: false, out: null, src: null, n: 0 };
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--raw") o.raw = true;
    else if (a === "--opt") o.opt = true;
    else if (a === "--out") o.out = args[++i];
    else if (a === "--src") o.src = args[++i];
    else if (a === "-n") o.n = +args[++i];
    else pos.push(a);
  }
  if (pos.length < need) die("see `node mdt.mjs help`");
  return { o, pos };
}
async function labCtx(srcFile, kitp) {
  const kit = loadKit(kitp);
  const eng = await engine(kit);
  return { kit, eng, headers: headersOf(kit), extra: [...kit.include || []], src: fs.readFileSync(srcFile, "utf8") };
}
async function ir(args) {
  const { o, pos } = labSetup(args);
  const [file, fn] = pos;
  const c = await labCtx(file, process.env.MDT_KIT);
  const r = await c.eng.emitIR(c.src, { raw: o.raw, fn, headers: c.headers, extra: c.extra });
  if (!r.ok) die(String(r.errors).slice(0, 3e3));
  const text = irNameAll(r.text);
  const out = o.out || file.replace(/(\.\w+)?$/, o.raw ? ".raw.ll" : ".ll");
  fs.writeFileSync(out, text);
  console.log(`${text.split("\n").length} lines of ${o.raw ? "raw" : "optimized"} IR written to ${out} (values and blocks named; edit it, then: node mdt.mjs check-ir ${out} ${fn} --src ${file}${o.raw ? " --opt" : ""})`);
  if (!o.out) console.log(text.split("\n").slice(0, o.n || 60).join("\n"));
}
async function checkIr(args) {
  const { o, pos } = labSetup(args);
  const [llFile, fn] = pos;
  if (!o.src) die("check-ir <f.ll> <fn> --src <src.cpp> [--opt]: the source supplies the module around the function");
  const c = await labCtx(o.src, process.env.MDT_KIT);
  let ll = fs.readFileSync(llFile, "utf8");
  if (!/^target triple/m.test(ll)) {
    const m = await c.eng.emitIR(c.src, { raw: o.opt, fn, headers: c.headers, extra: c.extra });
    if (!m.ok) die("module: " + String(m.errors).slice(0, 2e3));
    ll = m.module.replace(m.text, ll.trim() + "\n");
  }
  const r = await c.eng.checkIR(ll, [fn], { opt: o.opt, headers: c.headers, extra: c.extra, report: { context: 3, maxLines: 80 } });
  if (!r.ok) die("IR compile failed:\n" + String(r.errors).slice(0, 3e3));
  const y = r.results[0];
  if (!y || y.missing) die(`${fn} is not defined by that IR`);
  console.log(`IR ${o.opt ? "through -O3" : "codegen only"}: ${y.exact ? "MATCHES \u2014 now find the C++ that gives this IR" : `${pct(y.ratio)} (structure ${pct(y.structure.ratio)}, ${y.structure.changed} lines differ in shape)
${y.text}`}`);
}
async function passes(args) {
  const { o, pos } = labSetup(args);
  const [file, fn, ...p] = pos;
  const c = await labCtx(file, process.env.MDT_KIT);
  const r = await c.eng.afterPass(c.src, fn, p.join(" "), { headers: c.headers, extra: c.extra });
  if (!p.length) {
    console.log((r.passes || []).join("\n"));
    return;
  }
  if (!r.ok) die(r.errors);
  const lines = r.text.split("\n");
  console.log(lines.slice(0, o.n || 400).join("\n") + (lines.length > (o.n || 400) ? `
\u2026 ${lines.length - (o.n || 400)} more (-n)` : ""));
}
async function frameOrLayout(kind, args) {
  const { o, pos } = labSetup(args);
  const [file, fn] = pos;
  const c = await labCtx(file, process.env.MDT_KIT);
  const p = await c.eng.pair(c.src, fn, { headers: c.headers, extra: c.extra });
  if (!p.ok) die(String(p.errors).slice(0, 2e3));
  const s = structure(p.target, p.mine);
  console.log(`${p.result.exact ? "MATCHES" : pct(p.result.ratio)}, structure ${pct(s.ratio)}`);
  console.log((kind === "frame" ? frameReport(p.target, p.mine) : layoutReport(p.target, p.mine, { max: o.n || 80 })).text);
}
var [cmd, ...rest] = process.argv.slice(2);
var cmds = { setup, kit: kitInfo, dis, check, ir, "check-ir": checkIr, passes, frame: (a) => frameOrLayout("frame", a), layout: (a) => frameOrLayout("layout", a) };
var HELP = `mdt: the device's compiler and differ, in your sandbox. Same Apple clang 10, same scores as the device.
  node mdt.mjs setup                       download the engine (once per sandbox, ~15 MB)
  node mdt.mjs kit [kit.json]              list the kit's functions; write its headers to ./include and sources to ./src
  node mdt.mjs dis <fn> [regex]            the target's instructions
  node mdt.mjs check <src.cpp> [fn\u2026] [--opt -Os] [--sweep N] [--full]
      {{a || b}} and {{perm: s1 ;; s2}} in the source sweep every combination; the best is written to <src>.best.cpp
      --search N hill-climbs over the choices instead (scored by structure), for spaces too big to sweep
  node mdt.mjs ir <src.cpp> <fn> [--raw] [--out f.ll]      the function's LLVM IR after -O3 (--raw: before any pass)
  node mdt.mjs check-ir <f.ll> <fn> --src <src.cpp> [--opt] compile edited IR alone and score it (--opt: through -O3)
  node mdt.mjs passes <src.cpp> <fn> [pass name]           passes that ran, or the function after one
  node mdt.mjs frame <src.cpp> <fn>                        stack frame, saved registers, slots: ours vs the target
  node mdt.mjs layout <src.cpp> <fn>                       the target's blocks in order, ours matched; moved ones starred
Every score line also gives the structure score (registers, stack slots, branch targets masked).
The kit is the newest mdt-kit-*.json in /home/user/uploads or ./ (or MDT_KIT=path). Only the device records a
match: bring the winner back with \`check\` in a dc block.`;
if (!cmds[cmd]) {
  console.log(HELP);
  process.exit(cmd ? 1 : 0);
}
await cmds[cmd](rest);
