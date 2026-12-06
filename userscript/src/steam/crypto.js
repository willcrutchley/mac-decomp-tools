import aesjs from 'aes-js';

export const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
export const unhex = s => { const o = new Uint8Array(s.length >> 1); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
export const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = s => { const t = atob(s), o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; };

function unpad(b) {
  const n = b[b.length - 1];
  if (!n || n > 16 || n > b.length) throw new Error('bad padding (wrong depot key?)');
  return b.subarray(0, b.length - n);
}

// Steam "SymmetricEncrypt" format: first 16 bytes = IV encrypted with AES-256-ECB, rest = AES-256-CBC (PKCS7).
export function decryptSmall(input, key) {
  const iv = new aesjs.ModeOfOperation.ecb(key).decrypt(input.subarray(0, 16));
  const body = new aesjs.ModeOfOperation.cbc(key, iv).decrypt(input.subarray(16));
  return unpad(body);
}

const keyCache = new Map();
export async function decryptChunk(input, key) {
  const iv = new aesjs.ModeOfOperation.ecb(key).decrypt(input.subarray(0, 16));
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle) {
    const kid = hex(key);
    let k = keyCache.get(kid);
    if (!k) { k = await subtle.importKey('raw', key, 'AES-CBC', false, ['decrypt']); keyCache.set(kid, k); }
    return new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv }, k, input.subarray(16)));
  }
  return unpad(new aesjs.ModeOfOperation.cbc(key, iv).decrypt(input.subarray(16)));
}

// RSA PKCS#1 v1.5 encryption with a public key given as hex modulus/exponent (what Steam's auth service returns).
function modPow(b, e, m) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; e >>= 1n; b = b * b % m; } return r; }
export function rsaEncrypt(modHex, expHex, msg) {
  const n = BigInt('0x' + modHex), e = BigInt('0x' + expHex);
  const k = Math.ceil(modHex.length / 2);
  if (msg.length > k - 11) throw new Error('rsa: message too long');
  const em = new Uint8Array(k);
  em[1] = 2;
  const ps = em.subarray(2, k - msg.length - 1);
  crypto.getRandomValues(ps);
  for (let i = 0; i < ps.length; i++) while (!ps[i]) ps[i] = crypto.getRandomValues(new Uint8Array(1))[0];
  em.set(msg, k - msg.length);
  const c = modPow(BigInt('0x' + hex(em)), e, n);
  return unhex(c.toString(16).padStart(k * 2, '0'));
}

// Steam's chunk checksum: Adler-32 seeded with 0 (not 1).
export function adler32(b) {
  let s1 = 0, s2 = 0;
  for (let i = 0; i < b.length;) {
    const end = Math.min(i + 3800, b.length);
    for (; i < end; i++) { s1 += b[i]; s2 += s1; }
    s1 %= 65521; s2 %= 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

export async function sha1(b) { return new Uint8Array(await crypto.subtle.digest('SHA-1', b)); }
