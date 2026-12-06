// LZMA1 raw decoder (no container). Decodes straight into the output buffer, which doubles as the dictionary,
// so the caller must know the decompressed size (Steam's VZip footer carries it).
const LEN_LOW = 0, LEN_MID = 128, LEN_HIGH = 256, LEN_SIZE = 256 + 256;

export function lzmaDecode(props, input, outSize) {
  let d = props[0];
  if (d >= 9 * 5 * 5) throw new Error('lzma: bad properties');
  const lc = d % 9; d = (d / 9) | 0;
  const lp = d % 5, pb = (d / 5) | 0;
  const out = new Uint8Array(outSize);
  const inp = input;
  let ip = 0, range = 0xFFFFFFFF, code = 0;
  if (inp[0] !== 0) throw new Error('lzma: bad stream start');
  code = ((inp[1] << 24) | (inp[2] << 16) | (inp[3] << 8) | inp[4]) >>> 0;
  ip = 5;

  const mk = n => new Uint16Array(n).fill(1024);
  const isMatch = mk(12 << 4), isRep = mk(12), isRepG0 = mk(12), isRepG1 = mk(12), isRepG2 = mk(12), isRep0Long = mk(12 << 4);
  const posSlot = mk(4 << 6), specPos = mk(1 + 114), align = mk(16);
  const lenA = mk(2 + (16 << 3) * 2 + 256 + 2);
  const lenB = mk(2 + (16 << 3) * 2 + 256 + 2);
  const lit = mk(0x300 << (lc + lp));

  function bit(probs, i) {
    const p = probs[i];
    const bound = ((range >>> 11) * p) >>> 0;
    let b;
    if (code < bound) { range = bound; probs[i] = p + ((2048 - p) >> 5); b = 0; }
    else { range = (range - bound) >>> 0; code = (code - bound) >>> 0; probs[i] = p - (p >> 5); b = 1; }
    if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | inp[ip++]) >>> 0; }
    return b;
  }
  function tree(probs, base, n) { let m = 1; for (let i = 0; i < n; i++) m = (m << 1) | bit(probs, base + m); return m - (1 << n); }
  function treeRev(probs, base, n) { let m = 1, s = 0; for (let i = 0; i < n; i++) { const b = bit(probs, base + m); m = (m << 1) | b; s |= b << i; } return s; }
  function direct(n) {
    let r = 0;
    while (n-- > 0) {
      range >>>= 1;
      let b = 0;
      if (code >= range) { code = (code - range) >>> 0; b = 1; }
      r = ((r << 1) | b) >>> 0;
      if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | inp[ip++]) >>> 0; }
    }
    return r;
  }
  // layout in a length model: [0]=choice [1]=choice2 then low(16*8) mid(16*8) high(256)
  function len(m, ps) {
    if (!bit(m, 0)) return tree(m, 2 + (ps << 3) - 0, 3) | 0;
    if (!bit(m, 1)) return 8 + tree(m, 2 + 128 + (ps << 3), 3);
    return 16 + tree(m, 2 + 256, 8);
  }

  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  let state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0, pos = 0;
  while (pos < outSize) {
    const ps = pos & pbMask;
    if (!bit(isMatch, (state << 4) + ps)) {
      const prev = pos ? out[pos - 1] : 0;
      const base = 0x300 * (((pos & lpMask) << lc) + (prev >> (8 - lc)));
      let sym = 1;
      if (state >= 7) {
        let mb = out[pos - rep0 - 1];
        do {
          const mbit = (mb >> 7) & 1; mb <<= 1;
          const b = bit(lit, base + ((1 + mbit) << 8) + sym);
          sym = (sym << 1) | b;
          if (mbit !== b) break;
        } while (sym < 0x100);
      }
      while (sym < 0x100) sym = (sym << 1) | bit(lit, base + sym);
      out[pos++] = sym & 0xFF;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let l;
    if (!bit(isRep, state)) {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      l = len(lenA, ps);
      state = state < 7 ? 7 : 10;
      const ls = l < 4 ? l : 3;
      const slot = tree(posSlot, ls << 6, 6);
      if (slot < 4) rep0 = slot;
      else {
        const nd = (slot >> 1) - 1;
        let dist = (((2 | (slot & 1)) << nd) >>> 0);
        if (slot < 14) dist = (dist + treeRev(specPos, dist - slot, nd)) >>> 0;
        else {
          dist = (dist + ((direct(nd - 4) << 4) >>> 0)) >>> 0;
          dist = (dist + treeRev(align, 0, 4)) >>> 0;
        }
        rep0 = dist;
        if (rep0 === 0xFFFFFFFF) break; // end marker
      }
    } else {
      if (!bit(isRepG0, state)) {
        if (!bit(isRep0Long, (state << 4) + ps)) {
          state = state < 7 ? 9 : 11;
          if (rep0 >= pos) throw new Error('lzma: bad distance');
          out[pos] = out[pos - rep0 - 1]; pos++;
          continue;
        }
      } else {
        let dist;
        if (!bit(isRepG1, state)) dist = rep1;
        else { if (!bit(isRepG2, state)) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
      l = len(lenB, ps);
      state = state < 7 ? 8 : 11;
    }
    l += 2;
    if (rep0 >= pos) throw new Error('lzma: bad distance');
    let n = Math.min(l, outSize - pos), src = pos - rep0 - 1;
    while (n-- > 0) out[pos++] = out[src++];
  }
  if (pos !== outSize) throw new Error('lzma: short output ' + pos + '/' + outSize);
  return out;
}

// Steam's "VZ" container: 'VZ' 'a' <4 bytes crc/time> <5 prop bytes> <lzma data> <crc32 u32> <size u32> 'zv'
export function vzipDecode(buf) {
  if (buf.length < 22 || buf[0] !== 0x56 || buf[1] !== 0x5A) throw new Error('vzip: bad header');
  if (buf[2] !== 0x61) throw new Error('vzip: bad version');
  const n = buf.length;
  if (buf[n - 2] !== 0x7A || buf[n - 1] !== 0x76) throw new Error('vzip: bad footer');
  const size = (buf[n - 6] | (buf[n - 5] << 8) | (buf[n - 4] << 16) | (buf[n - 3] << 24)) >>> 0;
  return lzmaDecode(buf.subarray(7, 12), buf.subarray(12, n - 10), size);
}
