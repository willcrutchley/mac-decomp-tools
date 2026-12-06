import { unzipSync } from 'fflate';
import { decBytes } from './proto.js';
import { decryptSmall, unb64, hex } from './crypto.js';

const PAYLOAD = 0x71F617D0, METADATA = 0x1F4812BE, SIGNATURE = 0x1B81B817, END = 0x32C415AB;
const td = new TextDecoder();

// Depot manifest as served by the CDN: a zip holding one entry that is a sequence of magic-tagged protobuf sections.
export function parseManifest(zipBytes, depotKey) {
  let raw;
  if (zipBytes[0] === 0x50 && zipBytes[1] === 0x4B) {
    const files = unzipSync(zipBytes);
    raw = Object.values(files)[0];
  } else raw = zipBytes;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let p = 0, payload = null, meta = null;
  for (;;) {
    if (p + 4 > raw.length) throw new Error('manifest: truncated');
    const magic = dv.getUint32(p, true); p += 4;
    if (magic === END) break;
    if (magic !== PAYLOAD && magic !== METADATA && magic !== SIGNATURE) throw new Error('manifest: unknown section 0x' + magic.toString(16));
    const len = dv.getUint32(p, true); p += 4;
    const body = raw.subarray(p, p + len); p += len;
    if (magic === PAYLOAD) payload = decBytes('ContentManifestPayload', body);
    else if (magic === METADATA) meta = decBytes('ContentManifestMetadata', body);
  }
  if (!payload || !meta) throw new Error('manifest: missing sections');
  const encrypted = !!meta.filenames_encrypted;
  if (encrypted && !depotKey) throw new Error('manifest: filenames are encrypted but no depot key');
  const name = s => {
    if (!encrypted) return s.replace(/\\/g, '/');
    const out = decryptSmall(unb64(s), depotKey);
    let n = out.length; if (n && out[n - 1] === 0) n--;
    return td.decode(out.subarray(0, n)).replace(/\\/g, '/');
  };
  const files = payload.mappings.map(m => ({
    name: name(m.filename || ''),
    size: Number(m.size || 0),
    flags: m.flags || 0,
    link: m.linktarget ? name(m.linktarget) : '',
    sha: m.sha_content && m.sha_content.length ? hex(m.sha_content) : '',
    chunks: (m.chunks || []).map(c => ({ sha: hex(c.sha), crc: c.crc >>> 0, offset: Number(c.offset), size: c.cb_original, csize: c.cb_compressed })),
  }));
  files.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return {
    depot: meta.depot_id, id: String(meta.gid_manifest), time: meta.creation_time,
    bytes: Number(meta.cb_disk_original || 0), cbytes: Number(meta.cb_disk_compressed || 0), chunks: meta.unique_chunks || 0,
    files,
  };
}
export const isDir = f => (f.flags & 0x40) !== 0;
export const isExec = f => (f.flags & 0x20) !== 0;
