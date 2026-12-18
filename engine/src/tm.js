// Translation memory by block: when a function matches, each of its basic blocks is remembered with the source
// lines that produced it (from the line table of a -g compile of the matched source). A later function whose blocks
// match remembered ones is offered those lines. Keys are 'shape' tokens (registers kept, offsets kept, calls by
// name), so a block matches only where the same source would plausibly produce it.
import { blocks, token } from './fingerprint.js';
import { linesFor } from './dwarfline.js';

const MIN_LEN = 3;
export const blockKey = (ins, callName) => ins.map((i) => token(i, 'shape', callName)).join(' ; ');

export class TranslationMemory {
  constructor(data = null) { this.map = new Map(data?.entries || []); }
  toJSON() { return { entries: [...this.map.entries()] }; }
  get size() { return this.map.size; }

  /**
   * Learn from a matched function. ins: the target's instructions (identical to ours); fnAddr: the function's address
   * in the object; rows: its line table; source: the text compiled; fn: a name to cite.
   */
  learn(ins, { fnAddr, rows, source, fn, callName = (n) => n }) {
    const text = String(source).split('\n'); let n = 0;
    for (const [a, b] of blocks(ins)) {
      if (b - a < MIN_LEN) continue;
      const lines = new Set();
      for (let k = a; k < b; k++) { const r = linesFor(rows, fnAddr + ins[k].off); if (r && r.line > 0) lines.add(r.line); }
      if (!lines.size) continue;
      const ls = [...lines].sort((x, y) => x - y);
      const src = ls.map((l) => (text[l - 1] || '').trim()).filter(Boolean);
      if (!src.length) continue;
      const key = blockKey(ins.slice(a, b), callName);
      const e = this.map.get(key);
      if (e) { if (!e.from.includes(fn)) e.from.push(fn); e.n++; }
      else this.map.set(key, { src, from: [fn], n: 1, len: b - a });
      n++;
    }
    return n;
  }

  /** Blocks of a function that the memory knows: [{at, len, src, from}] in code order. */
  suggest(ins, callName = (n) => n) {
    const out = [];
    for (const [a, b] of blocks(ins)) {
      if (b - a < MIN_LEN) continue;
      const e = this.map.get(blockKey(ins.slice(a, b), callName));
      if (e) out.push({ at: ins[a].off, len: b - a, src: e.src, from: e.from.slice(0, 3), n: e.n });
    }
    return out;
  }
  /** Share of a function's instructions that sit in remembered blocks. */
  coverage(ins, callName) { const s = this.suggest(ins, callName); return ins.length ? s.reduce((n, x) => n + x.len, 0) / ins.length : 0; }
}
