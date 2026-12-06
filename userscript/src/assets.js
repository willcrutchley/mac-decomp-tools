// Download the engine (compiler, demangler, disassembler, headers) once and keep it in IndexedDB.
import { blobGet, blobSet, kvGet, kvSet } from './store.js';
import { gunzip, untar, toAB } from '../../engine/src/tar.js';
import { libFiles } from './libs.js';

/* global GM */
/** One GM.xmlHttpRequest attempt. kind: arraybuffer | blob | text (text is read byte-for-byte). */
function gmFetch(url, onProgress, kind = 'arraybuffer') {
  return new Promise((resolve, reject) => {
    const api = typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest
      : typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null; // eslint-disable-line camelcase
    if (!api) return reject(new Error('no GM.xmlHttpRequest'));
    const opts = {
      method: 'GET', url, anonymous: true, timeout: 120000,
      onprogress: (e) => onProgress && e.total && onProgress(e.loaded / e.total),
      onload: async (r) => {
        if (r.status < 200 || r.status >= 300) return reject(new Error(`HTTP ${r.status}`));
        try {
          if (kind === 'arraybuffer') return resolve(new Uint8Array(r.response));
          if (kind === 'blob') return resolve(new Uint8Array(await r.response.arrayBuffer()));
          const t = r.responseText || ''; const u = new Uint8Array(t.length);
          for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i) & 255;
          resolve(u);
        } catch (e) { reject(new Error('bad response: ' + e.message)); }
      },
      onerror: (e) => reject(new Error('network error' + (e && e.error ? ' (' + e.error + ')' : ''))),
      ontimeout: () => reject(new Error('timed out')),
    };
    if (kind === 'text') opts.overrideMimeType = 'text/plain; charset=x-user-defined';
    else opts.responseType = kind;
    try { api(opts); } catch (e) { reject(new Error('GM request threw: ' + e.message)); }
  });
}

/** Other hosts that serve the same GitHub archive, tried when the first one is unreachable. */
function mirrors(url) {
  const m = /^https:\/\/codeload\.github\.com\/([^/]+)\/([^/]+)\/tar\.gz\/(?:refs\/(?:heads|tags)\/)?(.+)$/.exec(url);
  if (!m) return [url];
  const [, o, r, ref] = m;
  return [url, `https://api.github.com/repos/${o}/${r}/tarball/${ref}`, `https://github.com/${o}/${r}/archive/${/^[0-9a-f]{40}$/.test(ref) ? '' : 'refs/' + (/^v?\d/.test(ref) || /^curl-|^OpenSSL/.test(ref) ? 'tags' : 'heads') + '/'}${ref}.tar.gz`];
}

async function plainFetch(url, onProgress) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    onProgress && onProgress(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Every route in turn (fetch, then the userscript manager three ways, over each mirror); the error lists them all. */
export async function download(url, onProgress) {
  const errs = [];
  for (const u of mirrors(url)) {
    const host = new URL(u).host;
    try { return await plainFetch(u, onProgress); } catch (e) { errs.push(`${host} fetch: ${e.message}`); }
    for (const kind of ['arraybuffer', 'blob', 'text']) {
      try { return await gmFetch(u, onProgress, kind); } catch (e) { errs.push(`${host} ${kind}: ${e.message}`); if (/^HTTP 4/.test(e.message)) break; }
    }
  }
  throw new Error('Could not download ' + url + '\n  ' + errs.join('\n  '));
}

async function sha256(u8) {
  const h = await crypto.subtle.digest('SHA-256', u8.slice().buffer);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const PARTS = ['iced.wasm.gz', 'cxxfilt.wasm.gz', 'sysroot.tar.gz', 'clang.wasm.gz'];

/** Download (or refresh) all engine files. progress(label, fraction). */
export async function installEngine(base, progress = () => {}) {
  if (!base.endsWith('/')) base += '/';
  progress('manifest', 0);
  const manifest = JSON.parse(new TextDecoder().decode(await download(base + 'manifest.json?' + Date.now())));
  const have = (await kvGet('engineManifest')) || { files: {} };
  for (const name of PARTS) {
    const want = manifest.files[name];
    if (!want) throw new Error(`manifest has no ${name}`);
    if (have.files?.[name]?.sha256 === want.sha256 && (await blobGet('engine:' + name))) continue;
    const bytes = await download(base + name + '?v=' + want.sha256.slice(0, 12), (f) => progress(name, f));
    const sum = await sha256(bytes);
    if (sum !== want.sha256) throw new Error(`${name}: checksum mismatch (download corrupted?)`);
    await blobSet('engine:' + name, bytes);
    have.files = { ...have.files, [name]: want };
    await kvSet('engineManifest', { ...manifest, files: have.files });
  }
  await kvSet('engineManifest', manifest);
  progress('done', 1);
  return manifest;
}

/** Install engine files picked from the Files app (same names as on the site). */
export async function installEngineFromFiles(fileList) {
  const files = {};
  for (const f of fileList) files[f.name] = new Uint8Array(await f.arrayBuffer());
  let manifest = files['manifest.json'] ? JSON.parse(new TextDecoder().decode(files['manifest.json'])) : { version: 'local', files: {} };
  for (const name of PARTS) {
    if (!files[name]) throw new Error(`Missing ${name}. Pick all of: ${PARTS.join(', ')}.`);
    await blobSet('engine:' + name, files[name]);
    manifest.files[name] = { size: files[name].length, sha256: await sha256(files[name]) };
  }
  await kvSet('engineManifest', manifest);
  return manifest;
}

export async function engineInstalled() {
  const m = await kvGet('engineManifest');
  if (!m) return null;
  for (const n of PARTS) if (!(await blobGet('engine:' + n))) return null;
  return m;
}

/** Load engine assets from IndexedDB into the form Engine.init() takes. */
export async function loadEngineAssets(progress = () => {}) {
  const get = async (n) => {
    const b = await blobGet('engine:' + n);
    if (!b) throw new Error('Engine not installed (' + n + ').');
    return gunzip(b);
  };
  progress('disassembler', 0.05);
  const iced = toAB(await get('iced.wasm.gz'));
  progress('demangler', 0.15);
  const cxxfilt = await WebAssembly.compile(toAB(await get('cxxfilt.wasm.gz')));
  progress('headers', 0.3);
  const sysFiles = untar(await get('sysroot.tar.gz'), '/sys');
  progress('compiler', 0.5);
  const clang = await WebAssembly.compile(toAB(await get('clang.wasm.gz')));
  progress('ready', 1);
  return { iced, cxxfilt, clang, sysFiles };
}

// ---------- library sources ----------

const SRC_FILE = /\.(c|h|cc|cpp|cxx|hpp|inc|inl|def|in|prebuilt|sample)$/i;
const SKIP_DIR = /(^|\/)(test|tests|docs?|examples?|contrib|fuzz|apps|demos?|msvc|projects|win32|android|build|autotools|cmake|scripts\/(?!pnglibconf))(\/|$)/i;
const MAX_FILE = 1.5 * 1048576;

/** Keep only the text source files of a downloaded tarball, with the top directory stripped. */
export function pickSources(files) {
  const out = {};
  const dec = new TextDecoder();
  for (const [path, bytes] of Object.entries(files)) {
    const rel = path.replace(/^\/+/, '').split('/').slice(1).join('/');
    if (!rel || !SRC_FILE.test(rel) || bytes.length > MAX_FILE) continue;
    if (SKIP_DIR.test(rel) && !/^(lib|src|include|crypto|ssl)\//.test(rel)) continue;
    out[rel] = dec.decode(bytes);
  }
  return out;
}

/** One text file, trying hosts that allow cross-site requests (raw.githubusercontent.com, then jsDelivr). */
async function fetchText(repo, sha, path) {
  const urls = [`https://raw.githubusercontent.com/${repo}/${sha}/${path}`, `https://cdn.jsdelivr.net/gh/${repo}@${sha}/${path}`];
  const errs = [];
  for (const u of urls) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try { const r = await fetch(u); if (r.ok) return await r.text(); errs.push(`${new URL(u).host}: HTTP ${r.status}`); if (r.status === 404) break; }
      catch (e) { errs.push(`${new URL(u).host}: ${e.message}`); }
    }
    try { return new TextDecoder().decode(await gmFetch(u, null, 'text')); } catch (e) { errs.push(`${new URL(u).host} (userscript manager): ${e.message}`); }
  }
  throw new Error(`${path}: ${errs.join('; ')}`);
}

export async function fetchLibSource(lib, progress = () => {}) {
  const pin = libFiles()[lib.id];
  let src;
  if (pin) {
    // file by file from a pinned commit: GitHub's tarball endpoints refuse cross-site requests
    src = {};
    const todo = [...pin.files]; let done = 0; const failed = [];
    const worker = async () => {
      for (let p = todo.shift(); p; p = todo.shift()) {
        try { src[p] = await fetchText(pin.repo, pin.sha, p); } catch (e) { failed.push(e.message); }
        progress(`downloading ${lib.id} (${++done}/${pin.files.length} files)`, done / pin.files.length);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    if (failed.length) throw new Error(`${lib.name}: ${failed.length} of ${pin.files.length} files failed, e.g. ${failed[0]}`);
    Object.assign(src, pin.extra || {});
  } else {
    if (!lib.archive) throw new Error(`${lib.name}: no public source is listed (see \`lib ${lib.id}\`).`);
    progress('downloading ' + lib.id, 0.05);
    const gz = await download(lib.archive, (f) => progress('downloading ' + lib.id, 0.05 + f * 0.6));
    progress('unpacking ' + lib.id, 0.7);
    src = pickSources(untar(await gunzip(gz)));
  }
  // files the original build generated or copied, and the changes its maintainers made
  for (const [to, from] of Object.entries(lib.copies || {})) if (src[from] != null) src[to] = src[from];
  for (const p of lib.patches || []) {
    if (src[p.file] == null || !src[p.file].includes(p.find)) throw new Error(`${lib.name}: patch for ${p.file} no longer applies`);
    src[p.file] = src[p.file].replace(p.find, p.replace);
  }
  const n = Object.keys(src).length;
  if (!n) throw new Error('The archive had no source files.');
  await kvSet('libsrc:' + lib.id, src);
  progress('', 1);
  return n;
}

/** Files picked from the Files app (a zip is not supported on iOS here; pick .c/.h files). */
export async function installLibFiles(id, fileList) {
  const src = (await kvGet('libsrc:' + id)) || {};
  for (const f of fileList) src[f.webkitRelativePath || f.name] = await f.text();
  await kvSet('libsrc:' + id, src);
  return Object.keys(src).length;
}

export const libSourceGet = (id) => kvGet('libsrc:' + id);
