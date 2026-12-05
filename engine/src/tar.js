// Read a (optionally gzipped) ustar archive into {path: Uint8Array}.

export async function gunzip(u8) {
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
