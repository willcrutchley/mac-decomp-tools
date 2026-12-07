// Samples a format can be tested on besides game files: bytes typed in (`hex:1E 2A 01 …`, e.g. a packet worked out from
// the code that builds it) and bytes read out of the loaded binary (`bin:0x1234,64` or `bin:_symbol+0x38,1472`, e.g. a table in __const).
const MAX = 1 << 16;

export const isInline = (p) => /^(hex|bin):/i.test(String(p || ''));

/** A short name for a sample, for chips and subtitles. */
export function sampleLabel(p) {
  p = String(p || '');
  if (/^hex:/i.test(p)) { const b = hexBytes(p.slice(4)); return 'typed ' + [...b.subarray(0, 4)].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (b.length > 4 ? ' …' : ''); }
  if (/^bin:/i.test(p)) return 'binary ' + p.slice(4).replace(/(.{28}).{3,}(?=,)/, '$1…');
  return p.split('/').pop();
}

export function hexBytes(text) {
  const t = String(text).replace(/0x/gi, ' ').replace(/[^0-9a-fA-F]+/g, ' ').trim();
  if (!t) return new Uint8Array(0);
  const parts = t.split(' ');
  // "1E2A0100" (no spaces) is read as pairs; "1 2 3" as bytes
  const out = [];
  for (const p of parts) { if (p.length % 2) { if (p.length > 2) throw new Error(`hex: "${p}" has an odd number of digits`); out.push(parseInt(p, 16)); } else for (let i = 0; i < p.length; i += 2) out.push(parseInt(p.slice(i, i + 2), 16)); }
  if (out.length > MAX) throw new Error(`hex: ${out.length} bytes is more than ${MAX}`);
  return Uint8Array.from(out);
}

/** Resolve an inline sample to {f:{name}, b, fetched:''}; null when `path` is not one. `target` is the loaded binary. */
export function inlineSample(path, target) {
  path = String(path || '').trim();
  if (/^hex:/i.test(path)) { const b = hexBytes(path.slice(4)); if (!b.length) throw new Error('hex: no bytes'); return { f: { name: 'hex:' + [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ') }, b, fetched: '' }; }
  const m = /^bin:\s*([^,\s]+?)(?:\s*,\s*(0x[0-9a-f]+|\d+))?$/i.exec(path);
  if (!m) return null;
  if (!target?.m) throw new Error('bin: needs the game binary to be loaded');
  // address expression: 0x1234, _symbol, or _symbol+0x38 (the way disassembly writes an address inside a symbol)
  const em = /^(0x[0-9a-f]+|[^+\-\s]+)(?:([+-])(0x[0-9a-f]+|\d+))?$/i.exec(m[1]);
  if (!em) throw new Error(`bin: cannot read the address "${m[1]}" (0x1234, _symbol or _symbol+0x38)`);
  let addr, sym = null;
  if (/^0x[0-9a-f]+$/i.test(em[1])) addr = parseInt(em[1], 16);
  else { const d = target.byName?.get(em[1]) || target.byName?.get('_' + em[1]); if (!d) throw new Error(`bin: no symbol "${em[1]}" in the loaded binary`); addr = d.addr; sym = em[1]; }
  if (em[2]) addr += (em[2] === '-' ? -1 : 1) * Number(em[3]);
  const sect = target.m.sections.find((x) => addr >= x.addr && addr < x.addr + x.size);
  if (!sect) throw new Error(`bin: ${'0x' + addr.toString(16)} is not inside a section`);
  if ([0x1, 0xc, 0x12].includes(sect.type)) throw new Error(`bin: ${sect.segname},${sect.sectname} is zero-filled at load, there are no bytes to read`);
  let len = m[2] != null ? Number(m[2]) : 64;
  len = Math.max(1, Math.min(len, MAX, sect.addr + sect.size - addr));
  const off = sect.offset + (addr - sect.addr);
  return { f: { name: `bin:${m[1]},${len}` }, b: target.m.u8.slice(off, off + len), fetched: '', where: `${sect.segname},${sect.sectname}` };
}

/** A function that says what an 8-byte value points at in the loaded binary: a C string ("…"), else null. For bytes read from the binary, where pointers are stored as addresses. */
export function derefOf(target) {
  if (!target?.m?.sections) return () => null;
  return (v) => {
    const addr = Number(v); if (!(addr > 0x1000)) return null;
    const sect = target.m.sections.find((x) => addr >= x.addr && addr < x.addr + x.size);
    if (!sect || [0x1, 0xc, 0x12].includes(sect.type)) return null;
    const off = sect.offset + (addr - sect.addr), u8 = target.m.u8; let n = 0;
    while (n < 80 && off + n < u8.length && u8[off + n] >= 32 && u8[off + n] < 127) n++;
    if (n < 3 || (u8[off + n] !== 0 && n < 80)) return null;
    return JSON.stringify(String.fromCharCode(...u8.subarray(off, off + n)));
  };
}
