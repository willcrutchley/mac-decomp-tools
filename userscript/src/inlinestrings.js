// Names the compiler built in registers instead of reading from the string table. Short strings (up to 22
// bytes) live inside the std::string object, so "inputsTabPanel" is just two `mov reg, imm64` / store pairs on the
// stack and then a call; the string table never sees it. This reads those stores back as text.
// macOS libc++ short string: byte 0 is length<<1, the characters follow at +1.
const MEM = /\[(rbp|rsp)(?:([+-])(0x[0-9a-f]+))?\]/;
const num = (s) => BigInt(s);
const bytesOf = (v, n) => { const o = []; for (let i = 0; i < n; i++) o.push(Number((v >> BigInt(8 * i)) & 0xffn)); return o; };
const WIDE = { qword: 8, dword: 4, word: 2, byte: 1 };
const REGW = (r) => (/^r(ax|bx|cx|dx|si|di|bp|sp|\d+)$/.test(r) ? 8 : /^e/.test(r) || /^r\d+d$/.test(r) ? 4 : /^[a-d]x$|^[sd]i$|^r\d+w$/.test(r) ? 2 : 1);
const canon = (r) => ({ eax: 'rax', ebx: 'rbx', ecx: 'rcx', edx: 'rdx', esi: 'rsi', edi: 'rdi' }[r] || r.replace(/d$/, ''));

/** Strings assembled inline in one function. Each: {off, text, call} (call = the callee after it, when known). */
export function inlineStrings(ins) {
  const regs = new Map(); const frame = new Map(); const out = []; const pending = [];
  const flush = (callee) => { for (const p of pending.splice(0)) { const len = (frame.get(p.key) ?? -1) >> 1; if (frame.get(p.key) & 1 || len < 3 || len > 22) continue; const cs = []; for (let i = 1; i <= len; i++) { const b = frame.get(p.base + ':' + (p.disp + i)); if (b === undefined || b < 0x20 || b > 0x7e) { cs.length = 0; break; } cs.push(b); } if (cs.length === len) out.push({ off: p.off, text: String.fromCharCode(...cs), call: callee || null }); } };
  for (const i of ins) {
    const x = i.text; let k;
    if ((k = /^mov (\w+), (0x[0-9a-f]+|\d+)$/.exec(x))) { regs.set(canon(k[1]), num(k[2])); continue; }
    if ((k = /^mov (byte|word|dword|qword) ptr (\[.*\]), (0x[0-9a-f]+|\d+)$/.exec(x)) && MEM.test(k[2])) { const m = MEM.exec(k[2]); const d = m[3] ? (m[2] === '-' ? -Number(m[3]) : Number(m[3])) : 0; bytesOf(num(k[3]), WIDE[k[1]]).forEach((b, j) => frame.set(m[1] + ':' + (d + j), b)); continue; }
    if ((k = /^mov (\[.*\]), (\w+)$/.exec(x)) && MEM.test(k[1])) { const v = regs.get(canon(k[2])); if (v !== undefined) { const m = MEM.exec(k[1]); const d = m[3] ? (m[2] === '-' ? -Number(m[3]) : Number(m[3])) : 0; bytesOf(v, REGW(k[2])).forEach((b, j) => frame.set(m[1] + ':' + (d + j), b)); } continue; }
    if ((k = /^lea (\w+), (\[.*\])$/.exec(x)) && MEM.test(k[2])) { const m = MEM.exec(k[2]); const d = m[3] ? (m[2] === '-' ? -Number(m[3]) : Number(m[3])) : 0; pending.push({ off: i.off, base: m[1], disp: d, key: m[1] + ':' + d }); regs.delete(canon(k[1])); continue; }
    if (/^call/.test(x)) { flush((/;\s*(.+)$/.exec(x) || [])[1] || x.replace(/^call\s+/, '').split(/\s/)[0]); for (const r of ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']) regs.delete(r); continue; }
    if ((k = /^(?:mov|movzx|xor|lea|add|sub|pop) (\w+),/.exec(x))) regs.delete(canon(k[1]));
  }
  return out;
}

/** Inline names across all methods of a class: Map text -> [{fn, off, call}]. */
export function inlineNamesOf(t, classPrefix) {
  const by = new Map(); const nm = new Map(t.functions.map((f) => [f.name, f.pretty]));
  const short = (c) => { const q = nm.get(c); return q ? q.replace(/\(.*$/, '').replace(/^.*boundless::/, '') : null; };
  for (const f of t.functions) {
    const p = f.pretty || ''; if (!p.startsWith(classPrefix + '::') || /::~/.test(p) || f.size < 48) continue;
    let ins; try { ins = t.disasm(f); } catch { continue; }
    for (const s of inlineStrings(ins)) { const a = by.get(s.text) || []; a.push({ fn: p.slice(classPrefix.length + 2).replace(/\(.*$/, ''), off: s.off, call: short(s.call) || null }); by.set(s.text, a); }
  }
  return by;
}

const camel = (s) => s.replace(/\.json$/, '').replace(/^common\//, '').replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
/** Screen id → class. A screen's constructor hands its layout id (camelCase of the layout file name) to the
 *  base-class constructor as an inline string, so layouts are matched to classes through that, not through a
 *  string-table reference (there isn't one). Returns a function: layout file name → screen class or null. */
export function screenIndex(t) {
  const m = new Map();
  for (const f of t.functions) {
    const p = f.pretty || ''; const k = /^([\w:]+Screen)::([\w]+Screen)\(/.exec(p);
    if (!k || k[1].split('::').pop() !== k[2] || f.size < 64) continue;
    let ins; try { ins = t.disasm(f); } catch { continue; }
    for (const s of inlineStrings(ins)) if (/^[a-z][A-Za-z0-9]+$/.test(s.text) && /Screen/.test(String(s.call || '')) && !m.has(s.text)) m.set(s.text, k[1]);
  }
  return (layoutFile) => m.get(camel(layoutFile)) || null;
}

/** Fields named by what is built into them: `obj = new X("inputsTabPanel")` followed by `mov [this+0x1e8], obj`
 *  names +0x1e8 after the inline string the constructor got. Returns [{off, name, type, fn}] for the class. */
export function fieldsFromInlineNames(t, classPrefix) {
  const nm = new Map(t.functions.map((f) => [f.name, f.pretty])); const out = new Map();
  for (const f of t.functions) {
    const p = f.pretty || ''; if (!p.startsWith(classPrefix + '::') || /::~/.test(p) || f.size < 48) continue;
    let ins; try { ins = t.disasm(f); } catch { continue; }
    const strs = inlineStrings(ins); const byOff = new Map(strs.map((s) => [s.off, s]));
    for (let i = 0; i < ins.length; i++) {
      if (!/^call/.test(ins[i].text)) continue;
      // the string consumed by this call: the last lea before it that inlineStrings reported
      let s = null; for (let j = i - 1; j >= Math.max(0, i - 4); j--) if (byOff.has(ins[j].off)) { s = byOff.get(ins[j].off); break; }
      if (!s || !/^[a-z][A-Za-z0-9]+$/.test(s.text)) continue;
      let obj = null; for (let j = i - 1; j >= Math.max(0, i - 4); j--) { const m = /^mov rdi, (\w+)$/.exec(ins[j].text); if (m) { obj = m[1]; break; } }
      const callee = (nm.get((/call\s+(\S+)/.exec(ins[i].text) || [])[1]) || '');
      const ctor = /::(\w+)::\1\(/.exec(callee); if (!ctor) continue;
      for (let j = i + 1; j < Math.min(ins.length, i + 5); j++) {
        const m = /^mov qword ptr \[(\w+)\+(0x[0-9a-f]+)\], (\w+)$/.exec(ins[j].text) || /^mov \[(\w+)\+(0x[0-9a-f]+)\], (\w+)$/.exec(ins[j].text);
        if (m && (m[3] === obj || m[3] === 'rax') && m[1] !== 'rbp' && m[1] !== 'rsp') { const off = Number(m[2]); if (!out.has(off)) out.set(off, { off, name: s.text, type: ctor[1] + '*', fn: p.slice(classPrefix.length + 2).replace(/\(.*$/, '') }); break; }
      }
    }
  }
  return [...out.values()].sort((a, b) => a.off - b.off);
}
