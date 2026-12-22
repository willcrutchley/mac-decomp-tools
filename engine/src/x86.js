// x86-64 disassembly with symbolisation and a normalised form for comparing functions.
import * as iced from '../vendor/iced_x86.mjs';

export const initX86 = (wasmBytes) => iced.initIced(wasmBytes);

let fmt = null;
function formatter() {
  if (fmt) return fmt;
  fmt = new iced.Formatter(iced.FormatterSyntax.Intel);
  fmt.hexPrefix = '0x';
  fmt.hexSuffix = '';
  fmt.uppercaseHex = false;
  fmt.leadingZeros = false;
  fmt.branchLeadingZeros = false;
  fmt.spaceAfterOperandSeparator = true;
  fmt.ripRelativeAddresses = false;
  return fmt;
}

const BRANCH = new Set([iced.FlowControl.Call, iced.FlowControl.UnconditionalBranch, iced.FlowControl.ConditionalBranch]);
const hex = (n) => '0x' + n.toString(16);

/**
 * Disassemble `bytes` located at `addr`.
 * resolve({kind, target, off, len, insn}) -> {text, norm} | null lets the caller name branch
 * targets ('branch') and RIP-relative memory references ('mem').
 * fnStart/fnEnd bound "local" branches, which are written as L+offset.
 */
export function disasm(bytes, addr, { resolve = () => null, fnStart = addr, fnEnd = addr + bytes.length, max = 200000 } = {}) {
  const dec = new iced.Decoder(64, bytes, iced.DecoderOptions.None);
  dec.ip = BigInt(addr);
  const f = formatter();
  const out = [];
  while (dec.canDecode && out.length < max) {
    const ins = dec.decode();
    const ip = Number(ins.ip), len = ins.length, off = ip - addr;
    let text = f.format(ins);
    // The vendored formatter drops the high half of some 64-bit immediates (movabs rax, 0xffffffff00000000
    // printed as "mov rax, 0"), which made different constants compare as equal. Print the decoded value.
    if (ins.opCount === 2 && ins.op1Kind === iced.OpKind.Immediate64) {
      const v = ins.immediate(1);
      text = text.slice(0, text.lastIndexOf(',') + 2) + (v < 10n ? String(v) : '0x' + v.toString(16));
    }
    let norm = text;
    let ref = null;
    const fc = ins.flowControl;
    if (BRANCH.has(fc) && ins.op0Kind !== iced.OpKind.Register && ins.op0Kind !== iced.OpKind.Memory) {
      const t = Number(ins.nearBranchTarget);
      // iced prints small targets in decimal ("call 9")
      const sub = (str, x) => (str.includes(hex(t)) ? str.replace(hex(t), x) : str.replace(new RegExp('(^|[ ,])' + t + '$'), (m, p) => p + x));
      // A relocation (object files) names the real target even when the placeholder points inside.
      const rr = resolve({ kind: 'branch', target: t, off, len, insn: ins, relocOnly: true });
      if (rr) {
        ref = rr;
        text = sub(text, rr.text);
        norm = sub(norm, rr.norm);
      } else if (t >= fnStart && t < fnEnd) {
        const lbl = 'L+' + hex(t - fnStart);
        text = sub(text, lbl);
        norm = sub(norm, '\u0000' + (t - addr) + '\u0000'); // fixed up below to an instruction index
      } else {
        const r = resolve({ kind: 'branch', target: t, off, len, insn: ins });
        ref = r;
        text = sub(text, r ? r.text : hex(t));
        norm = sub(norm, r ? r.norm : '?');
      }
    } else if (ins.memoryBase === iced.Register.RIP) {
      const t = Number(ins.ipRelMemoryAddress);
      const memSize = iced.MemorySizeExt.size(ins.memorySize);
      const r = resolve({ kind: 'mem', target: t, off, len, insn: ins, memSize });
      ref = r;
      const m = /\[(0x[0-9a-f]+|\d+)\]/.exec(text);
      if (m) {
        text = text.replace(m[0], '[rip+' + (r ? r.text : m[1]) + ']');
        norm = norm.replace(m[0], '[rip+' + (r ? r.norm : '?') + ']');
      }
      // show what the linker will make of it (a GOT load relaxed to lea), so the diff does not read as identical
      if (r && r.rewrite) { norm = r.rewrite(norm, ins); text = r.rewrite(text, ins); }
    }
    out.push({ addr: ip, off, len, text, norm, ref, mnemonic: text.split(' ')[0], raw: bytes.subarray(off, off + len) });
    ins.free();
  }
  // Local branch targets compare by instruction index, not byte offset, so one differently-encoded
  // instruction (or alignment padding) earlier in a function doesn't make every later branch differ.
  const idx = new Map(out.map((x, i) => [x.off, i]));
  for (const x of out) if (x.norm.includes('\u0000')) x.norm = x.norm.replace(/\u0000(\d+)\u0000/, (_, o) => (idx.has(+o) ? '#' + idx.get(+o) : 'L+' + hex(+o)));
  return out;
}

/** Drop trailing alignment padding (nop / int3 / zero bytes decoded as add). */
export function trimPadding(insns) {
  let n = insns.length;
  while (n > 0) {
    const t = insns[n - 1].text;
    if (/^(nop|int3|ud2)\b/.test(t) && !(n > 1 && /^call\b/.test(insns[n - 2].text) && /^ud2/.test(t))) n--;
    else if (t === 'add [rax], al') n--;
    else break;
  }
  return insns.slice(0, n);
}

export { iced };
