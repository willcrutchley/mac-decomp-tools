// dc tools for the downloaded game files: assets, asset, assetfetch, steam.
import { S, ensureOnline, resolveFile, findFile, downloadFiles, readFile, codeFiles } from './session.js';
import { isDir } from './manifest.js';
import { hex } from './crypto.js';
import { decodeMsgpack } from './msgpack.js';

const mb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
const need = () => { if (!S.manifest) throw new Error('No game files listed yet. In DC → Assets: sign in to Steam, pick the branch and depot, then "Fetch file list".'); return S.manifest; };
const MAX_REQUEST = 400 * 1048576;

function kind(b) {
  const h = (n) => hex(b.subarray(0, n));
  if (b.length >= 4) {
    const m4 = h(4);
    if (m4 === 'cffaedfe') return 'Mach-O 64-bit (x86-64)'; if (m4 === 'cefaedfe') return 'Mach-O 32-bit'; if (m4 === 'cafebabe') return 'Mach-O universal / Java class';
    if (m4 === '89504e47') return 'PNG image'; if (m4 === '504b0304') return 'zip archive'; if (b[0] === 0xff && b[1] === 0xd8) return 'JPEG image';
    if (m4 === '1f8b0808' || h(2) === '1f8b') return 'gzip'; if (String.fromCharCode(...b.subarray(0, 4)) === 'BKHD') return 'Wwise sound bank (BKHD)'; if (String.fromCharCode(...b.subarray(0, 4)) === 'RIFF') return 'RIFF (wav/webp)';
    if (String.fromCharCode(...b.subarray(0, 8)) === 'bplist00') return 'binary plist'; if (String.fromCharCode(...b.subarray(0, 4)) === 'DDS ') return 'DDS texture';
  }
  return null;
}
function isText(b) { const n = Math.min(b.length, 4096); let ctrl = 0; for (let i = 0; i < n; i++) { const c = b[i]; if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) ctrl++; } return ctrl / (n || 1) < 0.02; }
function dump(b, off, len) {
  const out = [];
  for (let i = off; i < Math.min(b.length, off + len); i += 16) {
    const row = b.subarray(i, Math.min(b.length, i + 16));
    out.push(i.toString(16).padStart(8, '0') + '  ' + Array.from(row, (x) => x.toString(16).padStart(2, '0')).join(' ').padEnd(48) + ' ' + Array.from(row, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join(''));
  }
  return out.join('\n');
}
function strings(b, min) {
  const out = []; let s = '', st = 0;
  for (let i = 0; i <= b.length; i++) {
    const c = b[i];
    if (c >= 32 && c < 127) { if (!s) st = i; s += String.fromCharCode(c); } else { if (s.length >= min) out.push(st.toString(16).padStart(8, '0') + '  ' + s); s = ''; }
  }
  return out;
}


/** One game file's bytes by path, downloaded from Steam first if needed: {f, b, fetched}. */
export async function getAsset(path) {
  if (!S.manifest) throw new Error('No Steam file list on the device yet (DC → Assets).');
  (S.asked ||= []); if (!S.asked.includes(path)) { S.asked.push(path); if (S.asked.length > 200) S.asked.shift(); } // shown under More → Assets
  const f = resolveFile(path);
  if (!f) { const near = S.manifest.files.filter((x) => !isDir(x) && x.name.toLowerCase().includes(path.toLowerCase())).slice(0, 8); throw new Error(`No file "${path}" in the file list.` + (near.length ? ' Did you mean:\n  ' + near.map((x) => x.name).join('\n  ') : '')); }
  if (isDir(f)) throw new Error(f.name + ' is a directory; use `assets ' + f.name + '`.');
  let b = await readFile(f.name);
  let fetched = '';
  if (!b) {
    if (f.size > MAX_REQUEST) throw new Error(`${f.name} is ${mb(f.size)}; too big to fetch in one go.`);
    await ensureOnline();
    const r = await downloadFiles([f.name], { maxBytes: MAX_REQUEST });
    if (r.failed.length) throw new Error(r.failed.join('\n'));
    b = await readFile(f.name); fetched = `(downloaded ${mb(f.size)} from Steam)\n`;
  }
  return { f, b, fetched };
}

export function makeAssetTools() {
  return {
    async steam() {
      const m = S.manifest, a = S.app;
      const lines = [
        `Steam: ${S.signedIn || (S.steam && S.steam.loggedOn) ? 'signed in as ' + S.account : S.remembered ? 'saved sign-in for ' + S.remembered.account + ' (reconnects on demand)' : 'not signed in'}`,
        a ? `App ${a.appId} ${a.name}; branches: ${Object.entries(a.branches).map(([n, b]) => n + (b.pwd ? ' (password)' : '') + (b.buildid ? ' build ' + b.buildid : '')).join(', ')}` : 'No app loaded yet.',
        `Selected: branch ${S.branch}, depot ${S.depotId || '-'}, manifest ${S.manifestId || '-'}`,
      ];
      if (m) lines.push(`File list: ${m.files.length} entries, ${mb(m.bytes)} on Steam; downloaded to this device: ${Object.keys(S.have).length} files (${mb(Object.values(S.have).reduce((x, y) => x + y, 0))}).`);
      else lines.push('No file list yet.');
      if (a) lines.push('Depots:\n' + a.depots.map((d) => `  ${d.id}  ${d.os || 'all'}${d.name ? '  ' + d.name : ''}  manifests: ${Object.entries(d.manifests).map(([b, x]) => b + '=' + x.gid).join(' ') || '-'}`).join('\n'));
      return { output: lines.join('\n'), summary: m ? `${m.files.length} files` : 'no file list' };
    },

    async assets({ args }) {
      const m = need();
      const q = (args || '').trim();
      const files = m.files.filter((f) => !isDir(f));
      if (!q) {
        const byExt = new Map(), byDir = new Map();
        for (const f of files) {
          const e = (/\.([A-Za-z0-9_]+)$/.exec(f.name) || [, '(none)'])[1].toLowerCase(); const x = byExt.get(e) || { n: 0, b: 0 }; x.n++; x.b += f.size; byExt.set(e, x);
          const d = f.name.split('/').slice(0, 4).join('/'); const y = byDir.get(d) || { n: 0, b: 0 }; y.n++; y.b += f.size; byDir.set(d, y);
        }
        const fmt = (mp, k) => [...mp.entries()].sort((a, b) => b[1].b - a[1].b).slice(0, k).map(([n, x]) => `  ${String(x.n).padStart(6)} files  ${mb(x.b).padStart(9)}  ${n}`).join('\n');
        return { output: `${files.length} files, ${mb(files.reduce((a, f) => a + f.size, 0))} (manifest ${m.id}, depot ${m.depot})\n\nBy extension:\n${fmt(byExt, 30)}\n\nBy folder (top 4 levels):\n${fmt(byDir, 40)}\n\nUse \`assets <regex>\` to search paths, \`asset <path>\` to read one, \`assetfetch <regex>\` to download several.`, summary: `${files.length} files` };
      }
      let re;
      try { re = new RegExp(q, 'i'); } catch { re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const hits = files.filter((f) => re.test(f.name));
      const show = hits.slice(0, 120);
      return { output: `${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > show.length ? ` (first ${show.length})` : ''}:\n` + show.map((f) => `${mb(f.size).padStart(9)}  ${S.have[f.name] ? '✓ ' : '  '}${f.name}`).join('\n') + '\n(✓ = already on the device)', summary: `${hits.length} files` };
    },

    async asset({ args }) {
      need();
      const parts = (args || '').trim().split(/\s+/);
      const path = parts.shift();
      if (!path) throw new Error('usage: asset <path> [info|hex <offset> <length>|text <firstLine> <lines>|strings <minLen>|msgpack|json]');
      const { f, b, fetched } = await getAsset(path);
      const mode = (parts.shift() || '').toLowerCase();
      const head = `${f.name}  ${mb(b.length)}${kind(b) ? '  · ' + kind(b) : ''}\n${fetched}`;
      if (mode === 'info' || (!mode && !isText(b) && !/\.(msgpack|mp)$/i.test(f.name))) {
        return { output: head + `chunks: ${f.chunks.length}\nfirst bytes:\n${dump(b, 0, 128)}`, summary: kind(b) || mb(b.length) };
      }
      if (mode === 'hex') { const off = parseInt(parts[0] || '0', 0) || 0, len = Math.min(parseInt(parts[1] || '512', 0) || 512, 8192); return { output: head + dump(b, off, len), summary: `hex ${off}+${len}` }; }
      if (mode === 'strings') { const min = parseInt(parts[0] || '6', 10) || 6; const s = strings(b, min); return { output: head + s.slice(0, 600).join('\n') + (s.length > 600 ? `\n… ${s.length - 600} more` : ''), summary: `${s.length} strings` }; }
      if (mode === 'msgpack' || (!mode && /\.(msgpack|mp)$/i.test(f.name))) {
        const v = decodeMsgpack(b);
        const text = JSON.stringify(v, null, 1);
        return { output: head + text.slice(0, 20000) + (text.length > 20000 ? `\n… ${text.length - 20000} more characters` : ''), summary: 'msgpack' };
      }
      const text = new TextDecoder().decode(b);
      if (mode === 'json') { try { return { output: head + JSON.stringify(JSON.parse(text), null, 1).slice(0, 20000), summary: 'json' }; } catch (e) { throw new Error('not valid JSON: ' + e.message); } }
      const lines = text.split('\n');
      const first = Math.max(1, parseInt(parts[0] || '1', 10) || 1), count = Math.min(parseInt(parts[1] || '200', 10) || 200, 1000);
      return { output: head + lines.slice(first - 1, first - 1 + count).map((l, i) => `${String(first + i).padStart(5)}  ${l}`).join('\n') + (first - 1 + count < lines.length ? `\n… lines ${first + count}–${lines.length} not shown (asset ${f.name} text ${first + count} ${count})` : ''), summary: `${lines.length} lines` };
    },

    async assetfetch({ args }) {
      const m = need();
      const q = (args || '').trim();
      if (!q) {
        const code = codeFiles();
        return { output: 'usage: assetfetch <regex>   (or `assetfetch code` for the executable, dylibs and Info.plist)\nCode files in this depot:\n' + code.map((f) => `  ${mb(f.size).padStart(9)}  ${S.have[f.name] ? '✓ ' : '  '}${f.name}`).join('\n'), summary: `${code.length} code files` };
      }
      let list;
      if (q === 'code') list = codeFiles();
      else { let re; try { re = new RegExp(q, 'i'); } catch { throw new Error('bad regex'); } list = m.files.filter((f) => !isDir(f) && re.test(f.name)); }
      if (!list.length) return { output: 'Nothing matches.', summary: '0 files' };
      const todo = list.filter((f) => !S.have[f.name]);
      const size = todo.reduce((a, f) => a + f.size, 0);
      if (size > MAX_REQUEST) throw new Error(`${list.length} files match, ${todo.length} not yet here, ${mb(size)} in total; the limit is ${mb(MAX_REQUEST)} per request. Narrow the pattern (try a folder or extension).`);
      await ensureOnline();
      const r = await downloadFiles(todo.map((f) => f.name), { maxBytes: MAX_REQUEST });
      return { output: `${list.length} match; downloaded ${r.ok.length}, already here ${list.length - todo.length}${r.failed.length ? ', failed ' + r.failed.length + ':\n' + r.failed.slice(0, 10).join('\n') : ''}`, summary: `${r.ok.length} downloaded` };
    },
  };
}
