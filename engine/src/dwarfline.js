// DWARF (v2–v4) line tables from a Mach-O object compiled with -debug-info-kind=line-tables-only: which source line
// produced each address. Used to remember, for every matched block of machine code, the source lines behind it.
import { sectionByName } from './macho.js';

/** → [{addr, line, file}] sorted by address (file 1 is the main file). */
export function lineTable(m) {
  const sect = sectionByName(m, '__DWARF', '__debug_line'); if (!sect) return [];
  const u8 = m.u8 || m.bytes; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = sect.offset; const end = sect.offset + sect.size; const rows = [];
  const uleb = () => { let r = 0, s = 0, b; do { b = u8[p++]; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return r; };
  const sleb = () => { let r = 0, s = 0, b; do { b = u8[p++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); if (s < 32 && (b & 0x40)) r |= -1 << s; return r; };
  const cstr = () => { let s = ''; while (u8[p]) s += String.fromCharCode(u8[p++]); p++; return s; };
  while (p < end) {
    const unitLen = dv.getUint32(p, true); p += 4; const unitEnd = p + unitLen;
    const version = dv.getUint16(p, true); p += 2;
    const hdrLen = dv.getUint32(p, true); p += 4; const progStart = p + hdrLen;
    const minInst = u8[p++]; if (version >= 4) p++; // max ops per instruction
    const defaultIsStmt = u8[p++]; const lineBase = (u8[p++] << 24) >> 24; const lineRange = u8[p++]; const opBase = u8[p++];
    const stdLens = []; for (let i = 1; i < opBase; i++) stdLens.push(u8[p++]);
    while (u8[p]) cstr(); p++; // include directories
    const files = [null]; while (u8[p]) { files.push(cstr()); uleb(); uleb(); uleb(); } p++;
    p = progStart;
    let addr = 0, file = 1, line = 1, isStmt = defaultIsStmt;
    const emit = () => rows.push({ addr, line, file: files[file] || '' });
    while (p < unitEnd) {
      const op = u8[p++];
      if (op >= opBase) { const adj = op - opBase; addr += Math.floor(adj / lineRange) * minInst; line += lineBase + (adj % lineRange); emit(); }
      else if (op === 0) {
        const len = uleb(); const sub = u8[p]; const next = p + len; p++;
        if (sub === 1) { addr = 0; file = 1; line = 1; isStmt = defaultIsStmt; } // end of sequence
        else if (sub === 2) addr = Number(dv.getBigUint64(p, true));
        p = next;
      } else if (op === 1) emit();
      else if (op === 2) addr += uleb() * minInst;
      else if (op === 3) line += sleb();
      else if (op === 4) file = uleb();
      else if (op === 5) uleb();
      else if (op === 6) isStmt = !isStmt;
      else if (op === 7) {}
      else if (op === 8) addr += Math.floor((255 - opBase) / lineRange) * minInst;
      else if (op === 9) { addr += dv.getUint16(p, true); p += 2; }
      else { for (let i = 0; i < stdLens[op - 1]; i++) uleb(); }
    }
    p = unitEnd;
  }
  return rows.sort((a, b) => a.addr - b.addr);
}

/** The source line for each address in [lo, hi): the last row at or before it. */
export function linesFor(rows, addr) { let lo = 0, hi = rows.length - 1, best = null; while (lo <= hi) { const mid = (lo + hi) >> 1; if (rows[mid].addr <= addr) { best = rows[mid]; lo = mid + 1; } else hi = mid - 1; } return best; }
