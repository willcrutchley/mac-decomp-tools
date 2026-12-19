import { slicer } from './yieldnow.js';
// Function and block fingerprints: what the harness uses to recognise code it has seen before.
//
// Instructions are normalised so that the things a compiler varies freely (which registers it picked,
// where locals sit on the stack, large constants) don't hide sameness, while the things that carry
// meaning (opcodes, field offsets, the names of called functions) are kept. Two levels:
//   'shape'  : registers become their size class (Q D W B X), stack slots become [S], branch targets L,
//              calls keep the callee's last name component ("call SetValue").
//   'coarse' : shape, plus memory displacements and immediates dropped, so sibling classes whose
//              fields sit at different offsets still look alike.
// Functions get MinHash signatures over k-grams with banded LSH for near neighbours; identical
// normalised bodies form exact groups; recurring basic blocks are counted as idioms.

const REG = new Map();
const add = (names, cls) => names.forEach((n) => REG.set(n, cls));
add(['rax', 'rbx', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15'], 'Q');
add(['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'r8d', 'r9d', 'r10d', 'r11d', 'r12d', 'r13d', 'r14d', 'r15d'], 'D');
add(['ax', 'bx', 'cx', 'dx', 'si', 'di', 'r8w', 'r9w', 'r10w', 'r11w', 'r12w', 'r13w', 'r14w', 'r15w'], 'W');
add(['al', 'bl', 'cl', 'dl', 'sil', 'dil', 'r8b', 'r9b', 'r10b', 'r11b', 'r12b', 'r13b', 'r14b', 'r15b', 'ah', 'bh', 'ch', 'dh'], 'B');
for (let i = 0; i < 16; i++) REG.set('xmm' + i, 'X');

/** Last component of a demangled name, without its parameters: "a::B::SetValue(int)" -> "SetValue". */
export function lastName(pretty) {
  const s = (pretty || '').replace(/\(.*$/, '');
  let d = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<') d++; else if (c === '>') d--;
    else if (!d && c === ':' && s[i + 1] === ':') { start = i + 2; i++; }
  }
  return s.slice(start) || s;
}

/** Normalised token for one instruction. callName(norm) -> a display name for a call target. */
export function token(i, mode = 'shape', callName = (n) => n) {
  let s = i.norm || i.text;
  if (/^(call|jmp)\b/.test(s) && i.ref) return (s.startsWith('call') ? 'call ' : 'jmp ') + (mode === 'exact' ? i.ref.norm : lastName(callName(i.ref.norm)));
  s = s.replace(/#\d+/g, 'L').replace(/\[rbp-0x[0-9a-f]+\]/g, '[S]').replace(/\[rsp\+0x[0-9a-f]+\]/g, '[S]').replace(/\b0x[0-9a-f]{5,}\b/g, 'K');
  if (mode === 'coarse') s = s.replace(/([+-])0x[0-9a-f]+\]/g, '$1d]').replace(/, 0x[0-9a-f]+$/, ', i');
  return s.replace(/\b[a-z][a-z0-9]*\b/g, (w, o) => (o === 0 ? w : (REG.get(w) || w)));
}

/** The coarse form of a shape token: displacements and immediates dropped. */
export const toCoarse = (s) => (/^(call|jmp) [^\[]/.test(s) && !/^jmp short L|^j\w+ (short )?L$/.test(s) ? s : s.replace(/([+-])0x[0-9a-f]+\]/g, '$1d]').replace(/, 0x[0-9a-f]+$/, ', i'));

const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Basic blocks as index ranges: a block ends at a branch, a call or a return, or before a branch target. */
export function blocks(ins) {
  const starts = new Set([0]);
  ins.forEach((i, k) => { const m = /#(\d+)/.exec(i.norm || ''); if (m) starts.add(+m[1]); if (/^(j|ret|call)/.test(i.text) && k + 1 < ins.length) starts.add(k + 1); });
  const s = [...starts].filter((k) => k < ins.length).sort((a, b) => a - b);
  return s.map((a, j) => [a, s[j + 1] ?? ins.length]);
}

export class FingerprintIndex {
  /**
   * fns: functions to index; disasm(fn) -> instructions; callName(norm) -> demangled name.
   * Options: k (gram length, default 2), hashes (default 64), bands (default 16).
   */
  constructor({ k = 2, hashes = 64, bands = 16 } = {}) {
    this.k = k; this.H = hashes; this.bands = bands; this.rows = hashes / bands;
    let x = 123456789; const rnd = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0);
    this.A = Uint32Array.from({ length: hashes }, () => rnd() | 1);
    this.B = Uint32Array.from({ length: hashes }, () => rnd());
  }

  /** The same as build, giving the page a turn every `chunk` functions (a phone stays responsive). */
  async buildAsync(fns, disasm, callName = (n) => n, onProgress, chunk = 50) {
    this._begin(fns); const step = slicer();
    for (let k = 0; k < fns.length; k++) { this._add(k, disasm, callName); const p = step(); if (p) { onProgress?.(k / fns.length); await p; } }
    return this._finish();
  }
  build(fns, disasm, callName = (n) => n, onProgress) {
    this._begin(fns);
    for (let k = 0; k < fns.length; k++) { this._add(k, disasm, callName); if (onProgress && k % 1000 === 0) onProgress(k / fns.length); }
    return this._finish();
  }
  /** What to keep on the device: signatures, exact keys and the recurring blocks (the rest is rebuilt from them). */
  toStore() { return { v: 1, n: this.fns.length, H: this.H, sig: this.sig, exact: this.exactKey, idioms: [...this.idioms].filter(([, e]) => e.fns.size >= 4).map(([k, e]) => [k, e.n, e.len, [...e.fns], e.sample]) }; }
  static fromStore(fns, d) {
    const ix = new FingerprintIndex(); if (!d || d.v !== 1 || d.n !== fns.length || d.H !== ix.H) return null;
    ix._begin(fns); ix.sig = d.sig instanceof Uint32Array ? d.sig : new Uint32Array(d.sig); ix.exactKey = d.exact;
    for (const [k, n, len, list, sample] of d.idioms) ix.idioms.set(k, { n, len, fns: new Set(list), sample });
    return ix._finish();
  }
  _begin(fns) {
    this.fns = fns; this.pos = new Map(fns.map((f, k) => [f, k]));
    this.sig = new Uint32Array(fns.length * this.H);
    this.exactKey = new Array(fns.length);
    this.lsh = new Map();
    this.idioms = new Map(); // block key -> {n, len, fns:Set<index>, sample:{fn, off}}
  }
  _add(k, disasm, callName) {
    const fns = this.fns;
    {
      const ins = disasm(fns[k]);
      const shape = ins.map((i) => token(i, 'shape', callName));
      const coarse = shape.map(toCoarse);
      this.exactKey[k] = h32(ins.map((i) => (i.ref && /^(call|jmp)/.test(i.text) ? i.ref.norm : i.norm)).join('\n')) + ':' + ins.length;
      this._minhash(k, coarse);
      for (const [a, b] of blocks(ins)) {
        if (b - a < 4) continue;
        const key = shape.slice(a, b).join(' ; ');
        let e = this.idioms.get(key);
        if (!e) this.idioms.set(key, (e = { n: 0, len: b - a, fns: new Set(), sample: { fn: fns[k], off: ins[a].off } }));
        e.n++; e.fns.add(k);
      }
    }
  }
  _finish() {
    const fns = this.fns;
    for (let k = 0; k < fns.length; k++) for (let b = 0; b < this.bands; b++) {
      const key = this._band(k, b); let a = this.lsh.get(key); if (!a) this.lsh.set(key, (a = [])); a.push(k);
    }
    this.groups = new Map();
    this.exactKey.forEach((key, k) => { let g = this.groups.get(key); if (!g) this.groups.set(key, (g = [])); g.push(k); });
    return this;
  }

  _minhash(k, toks) {
    const sh = new Set();
    for (let j = 0; j + this.k <= toks.length; j++) sh.add(h32(toks.slice(j, j + this.k).join('\n')));
    if (!sh.size) sh.add(h32(toks.join('\n')));
    const base = k * this.H;
    for (let j = 0; j < this.H; j++) this.sig[base + j] = 0xffffffff;
    for (const x of sh) for (let j = 0; j < this.H; j++) { const v = (Math.imul(this.A[j], x) + this.B[j]) >>> 0; if (v < this.sig[base + j]) this.sig[base + j] = v; }
  }
  _band(k, b) { const o = k * this.H + b * this.rows; let s = b + ':'; for (let r = 0; r < this.rows; r++) s += this.sig[o + r] + ','; return s; }

  similarity(a, b) { let n = 0; const oa = a * this.H, ob = b * this.H; for (let j = 0; j < this.H; j++) if (this.sig[oa + j] === this.sig[ob + j]) n++; return n / this.H; }

  /** Near neighbours of fn: [{fn, sim}], best first. */
  near(fn, { min = 0.5, limit = 10 } = {}) {
    const k = this.pos.get(fn); if (k == null) return [];
    const c = new Set();
    for (let b = 0; b < this.bands; b++) for (const x of this.lsh.get(this._band(k, b)) || []) if (x !== k) c.add(x);
    return [...c].map((x) => ({ fn: this.fns[x], sim: this.similarity(k, x) })).filter((r) => r.sim >= min).sort((a, b) => b.sim - a.sim || a.fn.addr - b.fn.addr).slice(0, limit);
  }

  /** Functions whose normalised body is identical to fn's (same code, different names or addresses). */
  twins(fn) { const k = this.pos.get(fn); if (k == null) return []; return this.groups.get(this.exactKey[k]).filter((x) => x !== k).map((x) => this.fns[x]); }

  /** Recurring blocks (idioms) that occur in fn: [{key, n, fns, len}], most common first. */
  idiomsIn(fn, disasm, callName = (n) => n, { min = 10 } = {}) {
    const ins = disasm(fn); const out = new Map();
    for (const [a, b] of blocks(ins)) {
      if (b - a < 4) continue;
      const key = ins.slice(a, b).map((i) => token(i, 'shape', callName)).join(' ; ');
      const e = this.idioms.get(key);
      if (e && e.fns.size >= min) { const o = out.get(key) || { key, n: e.n, fns: e.fns.size, len: e.len, at: [] }; o.at.push(ins[a].off); out.set(key, o); }
    }
    return [...out.values()].sort((a, b) => b.fns - a.fns);
  }

  stats() {
    const dup = [...this.groups.values()].filter((g) => g.length > 1);
    return { functions: this.fns.length, twinGroups: dup.length, twinFunctions: dup.reduce((a, g) => a + g.length, 0), idioms: [...this.idioms.values()].filter((e) => e.fns.size >= 10).length };
  }
}
