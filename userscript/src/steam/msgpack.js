// Small MessagePack decoder (enough for the game's archetype files). Binary blobs come out as "<bin N bytes>" strings.
export function decodeMsgpack(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const td = new TextDecoder();
  let p = 0;
  const str = (n) => { const s = td.decode(buf.subarray(p, p + n)); p += n; return s; };
  const arr = (n) => { const a = []; for (let i = 0; i < n; i++) a.push(val()); return a; };
  const map = (n) => { const o = {}; for (let i = 0; i < n; i++) { const k = val(); o[typeof k === 'object' ? JSON.stringify(k) : String(k)] = val(); } return o; };
  const bin = (n) => { const s = `<bin ${n} bytes>`; p += n; return s; };
  function val() {
    const t = buf[p++];
    if (t <= 0x7f) return t; if (t >= 0xe0) return t - 256;
    if (t >= 0xa0 && t <= 0xbf) return str(t & 0x1f);
    if (t >= 0x90 && t <= 0x9f) return arr(t & 0x0f);
    if (t >= 0x80 && t <= 0x8f) return map(t & 0x0f);
    switch (t) {
      case 0xc0: return null; case 0xc2: return false; case 0xc3: return true;
      case 0xc4: { const n = buf[p++]; return bin(n); } case 0xc5: { const n = dv.getUint16(p); p += 2; return bin(n); } case 0xc6: { const n = dv.getUint32(p); p += 4; return bin(n); }
      case 0xca: { const v = dv.getFloat32(p); p += 4; return v; } case 0xcb: { const v = dv.getFloat64(p); p += 8; return v; }
      case 0xcc: return buf[p++]; case 0xcd: { const v = dv.getUint16(p); p += 2; return v; } case 0xce: { const v = dv.getUint32(p); p += 4; return v; }
      case 0xcf: { const v = dv.getBigUint64(p); p += 8; return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : String(v); }
      case 0xd0: return dv.getInt8(p++); case 0xd1: { const v = dv.getInt16(p); p += 2; return v; } case 0xd2: { const v = dv.getInt32(p); p += 4; return v; }
      case 0xd3: { const v = dv.getBigInt64(p); p += 8; return Math.abs(Number(v)) <= Number.MAX_SAFE_INTEGER ? Number(v) : String(v); }
      case 0xd9: { const n = buf[p++]; return str(n); } case 0xda: { const n = dv.getUint16(p); p += 2; return str(n); } case 0xdb: { const n = dv.getUint32(p); p += 4; return str(n); }
      case 0xdc: { const n = dv.getUint16(p); p += 2; return arr(n); } case 0xdd: { const n = dv.getUint32(p); p += 4; return arr(n); }
      case 0xde: { const n = dv.getUint16(p); p += 2; return map(n); } case 0xdf: { const n = dv.getUint32(p); p += 4; return map(n); }
      case 0xd4: case 0xd5: case 0xd6: case 0xd7: case 0xd8: { const n = 1 << (t - 0xd4); p += 1 + n; return `<ext ${n} bytes>`; }
      case 0xc7: { const n = buf[p++]; p += 1 + n; return `<ext ${n} bytes>`; }
      default: throw new Error('msgpack: unsupported type 0x' + t.toString(16) + ' at ' + (p - 1));
    }
  }
  return val();
}
