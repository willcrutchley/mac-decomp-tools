// Read a (optionally gzipped) ustar archive into {path: Uint8Array}.

// Accept Uint8Array / ArrayBuffer / view / Blob, even from another realm (Safari IndexedDB, userscript sandbox).
export async function toU8(x) {
  if (x instanceof Uint8Array) return x;
  if (x && typeof x.arrayBuffer === 'function') return new Uint8Array(await x.arrayBuffer());
  if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  if (x instanceof ArrayBuffer || Object.prototype.toString.call(x) === '[object ArrayBuffer]') return new Uint8Array(x);
  throw new Error('Unsupported binary type: ' + Object.prototype.toString.call(x));
}
// Exact ArrayBuffer copy for WebAssembly.compile/instantiate.
export const toAB = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

export async function gunzip(u8) {
  u8 = await toU8(u8);
  if (!(u8[0] === 0x1f && u8[1] === 0x8b)) return u8;
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([u8]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function untar(u8, prefix = '') {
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
    const size = parseInt(str(off + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(u8[off + 156] || 48);
    const pre = str(off + 345, 155);
    if (pre) name = pre + '/' + name;
    const dataOff = off + 512;
    if (type === 'L') {
      longName = str(dataOff, size);
    } else {
      if (longName) { name = longName; longName = null; }
      if (type === '0' || type === '\0') {
        const clean = name.replace(/^\.\//, '');
        files[prefix + '/' + clean] = u8.slice(dataOff, dataOff + size);
      }
    }
    off = dataOff + Math.ceil(size / 512) * 512;
  }
  return files;
}
