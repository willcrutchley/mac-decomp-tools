// The app-wide Steam session: sign-in, chosen app/branch/depot/manifest, the file list and downloaded files (IndexedDB).
import { Steam, PROTOCOL } from './client.js';
import { SteamWeb } from './webclient.js';
import { CM, EMSG } from './cm.js';
import { kvGet, kvSet, kvDel, blobGet, blobSet, blobDel } from '../store.js';
import { isDir } from './manifest.js';
import { hex } from './crypto.js';
import { sharedGet, BRIDGE_KEY } from './shared.js';

/* global GM */
const gmApi = () => (typeof GM !== 'undefined' && GM.xmlHttpRequest) ? GM.xmlHttpRequest : (typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null); // eslint-disable-line camelcase

// HTTP that returns the status instead of throwing, through the userscript manager (no CORS), else plain fetch.
function gmOnce(api, url, kind, extra = {}) {
  return new Promise((resolve, reject) => {
    const opts = {
      method: extra.method || 'GET', url, anonymous: true, timeout: 120000, ...(extra.headers ? { headers: extra.headers } : {}), ...(extra.body ? { data: extra.body } : {}),
      onload: async (r) => {
        try {
          let data;
          if (kind === 'arraybuffer') data = new Uint8Array(r.response || 0);
          else if (kind === 'blob') data = new Uint8Array(await r.response.arrayBuffer());
          else { const t = r.responseText || ''; data = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) data[i] = t.charCodeAt(i) & 255; }
          resolve({ status: r.status, data, headers: r.responseHeaders || '' });
        } catch (e) { reject(new Error('bad response: ' + e.message)); }
      },
      onerror: (e) => { let d = ''; try { d = JSON.stringify(e, Object.getOwnPropertyNames(Object(e))).slice(0, 160); } catch {} reject(new Error('network error' + (e && e.error ? ' (' + e.error + ')' : '') + (d && d !== '{}' ? ' ' + d : ''))); },
      ontimeout: () => reject(new Error('timed out')),
    };
    if (kind === 'text') opts.overrideMimeType = 'text/plain; charset=x-user-defined'; else opts.responseType = kind;
    try { api(opts); } catch (e) { reject(new Error('GM request threw: ' + e.message)); }
  });
}
// HTTP that returns the status instead of throwing. Plain fetch first (works where the server allows CORS), then the
// userscript manager three ways (some managers only support one response type), like the engine downloads do.
export const net = {
  async get(url) {
    const errs = [];
    try { const r = await fetch(url, { cache: 'no-store' }); return { status: r.status, data: new Uint8Array(await r.arrayBuffer()) }; } catch (e) { errs.push('fetch: ' + e.message); }
    const api = gmApi();
    if (api) for (const kind of ['arraybuffer', 'blob', 'text']) { try { return await gmOnce(api, url, kind); } catch (e) { errs.push(kind + ': ' + e.message); } }
    else errs.push('no userscript-manager request API');
    throw new Error(new URL(url).host + ' unreachable (' + errs.join('; ') + ')');
  },
  // Any method, headers and body, through the userscript manager only (no CORS).
  async request(url, { method = 'GET', headers, body } = {}) {
    const api = gmApi();
    if (!api) throw new Error('This userscript manager gives the script no request API');
    const errs = [];
    for (const kind of ['arraybuffer', 'blob', 'text']) { try { return await gmOnce(api, url, kind, { method, headers, body }); } catch (e) { errs.push(kind + ': ' + e.message); } }
    throw new Error(new URL(url).host + ' unreachable (' + errs.join('; ') + ')');
  },
};

export const DEFAULT_APP = 324510;
const fileKey = (depot, mid, name) => `sf:${depot}:${mid}:${name}`;

export const S = {
  codes: {},
  steam: null, signedIn: false, account: null, remembered: null, // {account, refreshToken}
  appId: DEFAULT_APP, app: null, branch: 'public', depotId: 0, manifestId: '',
  keys: {}, manifest: null, have: {}, busy: '', err: '', log: [], guard: null, progress: null, onChange: () => {},
};
const note = (m) => { S.log.push(new Date().toLocaleTimeString('en-GB') + ' ' + m); if (S.log.length > 80) S.log.shift(); S.onChange(); };
const set = (patch) => { Object.assign(S, patch); S.onChange(); };

export const hooks = { make: () => new SteamWeb({ net, log: note }) };
function client() {
  if (!S.steam) S.steam = hooks.make();
  S.steam.codes = S.codes;
  return S.steam;
}

// Keys and app info fetched by the script's Steam-site helper tab (bridge.js).
export async function importBridge({ quiet = false } = {}) {
  const r = await sharedGet(BRIDGE_KEY);
  if (!r || !r.app) { if (!quiet) note('nothing from the Steam tab yet'); return false; }
  let n = 0;
  for (const [d, k] of Object.entries(r.keys || {})) if (S.keys[d] !== k) { S.keys[d] = k; n++; }
  await kvSet('steam:keys', S.keys);
  S.app = r.app; S.appId = r.app.appId; S.bridgeAt = r.at; Object.assign(S.codes, r.codes || {});
  pickDepot(); await saveSel();
  if (n || !quiet) note(`from the Steam tab: ${Object.keys(r.keys || {}).length} depot keys, ${r.app.depots.length} depots`);
  S.onChange();
  return true;
}
export function openSteamTab() { window.open('https://steamcommunity.com/?dc=1', '_blank'); }
export async function init() {
  S.remembered = (await kvGet('steam:auth')) || null;
  S.keys = (await kvGet('steam:keys')) || {};
  const sel = (await kvGet('steam:sel')) || {};
  Object.assign(S, { appId: sel.appId || DEFAULT_APP, branch: sel.branch || 'public', depotId: sel.depotId || 0, manifestId: sel.manifestId || '' });
  if (sel.app) S.app = sel.app;
  if (S.depotId && S.manifestId) await openManifest(S.depotId, S.manifestId, { quiet: true });
  await importBridge({ quiet: true }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) importBridge({ quiet: true }).catch(() => {}); });
  S.onChange();
}
const saveSel = () => kvSet('steam:sel', { appId: S.appId, branch: S.branch, depotId: S.depotId, manifestId: S.manifestId, app: S.app });

// Steam work runs one job at a time: a request that arrives while another runs waits its turn (a queue),
// so the agent can ask for several files while a download is in progress.
let chain = Promise.resolve();
function run(label, fn) {
  S.queued = (S.queued || 0) + 1; S.onChange();
  const job = chain.then(async () => {
    S.queued--; set({ busy: label, err: '' });
    try { return await fn(); } catch (e) { set({ err: String(e.message || e) }); note('error: ' + (e.message || e)); throw e; } finally { set({ busy: '', progress: null }); }
  });
  chain = job.catch(() => {});
  return job;
}

export const signIn = (username, password, onGuard) => run('Signing in… (approve it in the Steam app if it asks)', async () => {
  const c = client(); c.logout(); S.steam = null;
  const cc = client();
  note(`signing in as ${username} (password: ${[...password].length} characters)`);
  const a = await cc.authenticate(username, password, { onGuard });
  S.remembered = { account: a.account, refreshToken: a.refreshToken, platform: cc.platform };
  await kvSet('steam:auth', S.remembered); // kept even if the next step fails, so no second Guard code is needed
  await cc.logonToken(a.account, a.refreshToken);
  set({ signedIn: true, account: a.account });
  note('signed in as ' + a.account);
});

// Sign in again with the remembered refresh token (no password, no Guard).
export const reconnect = () => run('Reconnecting…', async () => {
  if (!S.remembered) throw new Error('No saved sign-in. Sign in with your password once.');
  if (S.steam) S.steam.logout(); S.steam = null;
  const c = client();
  try { await c.logonToken(S.remembered.account, S.remembered.refreshToken); }
  catch (e) { if (e.eresult === 5 || e.eresult === 8 || /AccessDenied|Expired|InvalidPassword/.test(e.message)) { await forget(); throw new Error('Steam rejected the saved sign-in; sign in with your password again.'); } throw e; }
  set({ signedIn: true, account: S.remembered.account });
  note('signed in as ' + S.remembered.account + ' (saved sign-in)');
});

export async function ensureOnline() {
  if (S.steam && S.steam.loggedOn) return;
  if (!S.remembered) throw new Error('Not signed in to Steam. Open DC → Assets and sign in.');
  S.signedIn = false;
  await reconnect(); // queued behind any running Steam job
}

export async function forget() {
  if (S.steam) S.steam.logout();
  S.steam = null; S.remembered = null;
  await kvDel('steam:auth');
  set({ signedIn: false, account: null });
}
export function signOut() { if (S.steam) S.steam.logout(); S.steam = null; set({ signedIn: false }); }

export async function setKey(depotId, hex) { S.keys[depotId] = String(hex || '').trim().toLowerCase(); await kvSet('steam:keys', S.keys); S.onChange(); }
export function setTarget({ appId, depotId, manifestId, branch }) { if (appId) S.appId = appId; if (depotId !== undefined) S.depotId = depotId; if (manifestId !== undefined) S.manifestId = String(manifestId).trim(); if (branch) S.branch = branch; saveSel(); S.onChange(); }
export const loadApp = (appId) => run('Loading app info…', async () => {
  await ensureOnlineInner();
  const info = await client().appInfo(appId);
  S.appId = appId; S.app = info;
  if (!info.branches[S.branch]) S.branch = 'public';
  pickDepot();
  await saveSel(); S.onChange();
  note(`app ${appId}: ${info.name || '?'} · ${info.depots.length} depots · ${Object.keys(info.branches).length} branches`);
  return info;
});
async function ensureOnlineInner() { if (!(S.steam && S.steam.loggedOn)) { if (!S.remembered) throw new Error('Not signed in to Steam.'); if (S.steam) S.steam.logout(); S.steam = null; const c = client(); await c.logonToken(S.remembered.account, S.remembered.refreshToken); S.signedIn = true; S.account = S.remembered.account; } }

// Default depot: the macOS one that has a manifest on the chosen branch; manifest id follows the branch.
export function pickDepot() {
  const a = S.app; if (!a) return;
  const has = (d) => d.manifests[S.branch] && d.manifests[S.branch].gid;
  let d = a.depots.find((x) => x.id === S.depotId && has(x)) || a.depots.find((x) => /mac/i.test(x.os) && has(x)) || a.depots.find((x) => /mac/i.test(x.os)) || a.depots.find(has) || a.depots[0];
  if (d) { S.depotId = d.id; const m = d.manifests[S.branch]; if (m && m.gid) S.manifestId = m.gid; }
}
export function choose({ branch, depotId, manifestId }) {
  if (branch !== undefined) { S.branch = branch; pickDepot(); }
  if (depotId !== undefined) { S.depotId = depotId; const d = S.app && S.app.depots.find((x) => x.id === depotId); const m = d && d.manifests[S.branch]; S.manifestId = m && m.gid ? m.gid : ''; }
  if (manifestId !== undefined) S.manifestId = String(manifestId).trim();
  saveSel(); S.onChange();
}

async function haveIndex(depot, mid) { return (await kvGet(`steam:have:${depot}:${mid}`)) || {}; }

async function openManifest(depot, mid, { quiet } = {}) {
  const m = await kvGet(`steam:man:${depot}:${mid}`);
  if (!m) return false;
  S.manifest = m; S.have = await haveIndex(depot, mid);
  if (!quiet) note(`manifest ${mid}: ${m.files.length} files (from this device)`);
  return true;
}

export const fetchManifest = ({ force = false } = {}) => run('Fetching the file list…', async () => {
  const depot = S.depotId, mid = S.manifestId;
  if (!depot || !mid) throw new Error('Pick a depot and manifest first.');
  if (!force && await openManifest(depot, mid)) { S.onChange(); return S.manifest; }
  await ensureOnlineInner();
  if (client().setDepotKey) client().setDepotKey(S.appId, depot, S.keys[depot]);
  const m = await client().manifest(S.appId, depot, mid, S.branch);
  const slim = { depot: m.depot, id: m.id, time: m.time, bytes: m.bytes, cbytes: m.cbytes, chunks: m.chunks, files: m.files };
  await kvSet(`steam:man:${depot}:${m.id}`, slim);
  S.manifest = slim; S.have = await haveIndex(depot, m.id);
  await saveSel();
  note(`manifest ${m.id}: ${m.files.length} files, ${(m.bytes / 1048576).toFixed(0)} MB`);
  return slim;
});

export const findFile = (name) => S.manifest && S.manifest.files.find((f) => f.name === name);

/** Resolve a user/AI-given path: exact, then unique case-insensitive suffix, else null. */
export function resolveFile(p) {
  if (!S.manifest) return null;
  const want = p.replace(/^\/+/, '').replace(/\\/g, '/');
  const files = S.manifest.files;
  const exact = files.find((f) => f.name === want); if (exact) return exact;
  const lw = want.toLowerCase();
  const sfx = files.filter((f) => !isDir(f) && f.name.toLowerCase().endsWith('/' + lw) || f.name.toLowerCase() === lw);
  return sfx.length === 1 ? sfx[0] : null;
}

export const downloadFiles = (names, { maxBytes = Infinity } = {}) => run('Downloading…', async () => {
  const m = S.manifest; if (!m) throw new Error('Fetch the file list first.');
  await ensureOnlineInner();
  if (client().setDepotKey) client().setDepotKey(S.appId, m.depot, S.keys[m.depot]);
  const todo = names.map((n) => findFile(n)).filter((f) => f && !isDir(f) && !S.have[f.name]);
  const total = todo.reduce((a, f) => a + f.size, 0);
  if (total > maxBytes) throw new Error(`That is ${(total / 1048576).toFixed(0)} MB, over the ${(maxBytes / 1048576).toFixed(0)} MB limit for one request. Ask for fewer or smaller files.`);
  let done = 0;
  const out = { ok: [], failed: [] };
  for (const f of todo) {
    try {
      set({ progress: { label: f.name, f: total ? done / total : 0 } });
      const bytes = await client().file(S.appId, m.depot, f, { onBytes: (n) => { done += n; S.progress = { label: f.name, f: total ? done / total : 0 }; S.onChange(); } });
      await blobSet(fileKey(m.depot, m.id, f.name), bytes);
      S.have[f.name] = f.size;
      await kvSet(`steam:have:${m.depot}:${m.id}`, S.have);
      out.ok.push(f.name);
    } catch (e) { out.failed.push(`${f.name}: ${e.message}`); note('download failed: ' + f.name + ': ' + e.message); }
  }
  S.onChange();
  return out;
});

export async function readFile(name) {
  const m = S.manifest; if (!m) return null;
  return (await blobGet(fileKey(m.depot, m.id, name))) || null;
}
export async function deleteFile(name) {
  const m = S.manifest; if (!m) return;
  await blobDel(fileKey(m.depot, m.id, name)); delete S.have[name];
  await kvSet(`steam:have:${m.depot}:${m.id}`, S.have); S.onChange();
}

// Files worth fetching first: the code (executables, dylibs, Info.plist) so the AI can start reversing right away.
export const isCode = (f) => !isDir(f) && (/\.(dylib|so)$/i.test(f.name) || /\.app\/Contents\/MacOS\//.test(f.name) || /\.app\/Contents\/Info\.plist$/.test(f.name) || /\.app\/Contents\/Frameworks\/[^/]+\.framework\/Versions\/[^/]+\/[^/.]+$/.test(f.name));
export const codeFiles = () => (S.manifest ? S.manifest.files.filter(isCode) : []);

// Step-by-step connection diagnostics: the quickest way to learn why Steam can't be reached from this page.
function wsProbe(url, ms = 7000) {
  return new Promise((resolve) => {
    let ws, done = false;
    const fin = (r) => { if (!done) { done = true; clearTimeout(t); try { ws && ws.close(); } catch {} resolve(r); } };
    const t = setTimeout(() => fin({ ok: false, why: 'timed out' }), ms);
    try { ws = new WebSocket(url); } catch (e) { return fin({ ok: false, why: 'constructor threw: ' + e.message }); }
    ws.onopen = () => fin({ ok: true });
    ws.onerror = () => { /* onclose follows with the code */ };
    ws.onclose = (e) => fin({ ok: false, why: 'closed, code ' + e.code + (e.reason ? ' ' + e.reason : '') });
  });
}
function iframeWs(url, ms = 9000) {
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts'); f.style.display = 'none';
    const done = (r) => { window.removeEventListener('message', on); clearTimeout(t); f.remove(); resolve(r); };
    const on = (e) => { if (e.source === f.contentWindow && e.data && e.data.dcws) done(e.data.dcws); };
    const t = setTimeout(() => done({ ok: false, why: 'timed out' }), ms);
    window.addEventListener('message', on);
    f.srcdoc = '<script>try{var w=new WebSocket(' + JSON.stringify(url) + ');w.onopen=function(){parent.postMessage({dcws:{ok:true}},"*")};w.onclose=function(e){parent.postMessage({dcws:{ok:false,why:"closed, code "+e.code}},"*")}}catch(e){parent.postMessage({dcws:{ok:false,why:String(e)}},"*")}<\/script>';
    document.body.append(f);
  });
}
export async function testConnection() {
  const steps = [];
  const add = (ok, msg) => { steps.push({ ok, msg }); S.diag = steps.slice(); S.onChange(); };
  // 1. what the page allows
  const viol = [];
  const onViol = (e) => viol.push(`${e.effectiveDirective} blocked ${e.blockedURI}`);
  document.addEventListener('securitypolicyviolation', onViol);
  try {
    const r = await fetch(location.href, { method: 'HEAD', cache: 'no-store' });
    const csp = r.headers.get('content-security-policy');
    const cn = csp && /connect-src[^;]*/.exec(csp);
    add(true, csp ? 'Page CSP: ' + (cn ? cn[0].slice(0, 260) : 'no connect-src (falls back to default-src)') : 'Page sends no Content-Security-Policy header');
  } catch (e) { add(false, 'Could not read the page headers: ' + e.message); }
  // 2. can the userscript manager make requests at all
  const api = gmApi();
  if (!api) add(false, 'No GM.xmlHttpRequest in this script (the manager did not grant it)');
  else {
    for (const u of ['https://api.github.com/zen', 'https://store.steampowered.com/', 'https://api.steampowered.com/ISteamWebAPIUtil/GetServerInfo/v1/', 'https://cmp1-sea1.steamserver.net/cmsocket/', 'https://steamcdn-a.akamaihd.net/', 'https://cdn.cloudflare.steamstatic.com/', 'https://cache1-lon1.steamcontent.com/', 'https://cache8-fra1.steamcontent.com/', 'https://cache2-waw2.steamcontent.com/', 'https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=0&cmtype=websockets']) {
      let res = null; const errs = [];
      for (const kind of ['arraybuffer', 'text']) { try { res = await gmOnce(api, u, kind); break; } catch (e) { errs.push(kind + ': ' + e.message); } }
      add(!!res && res.status < 500, res ? `Manager request to ${new URL(u).host}${/cmsocket/.test(u) ? '/cmsocket/' : ''}: HTTP ${res.status}${/cmsocket/.test(u) ? ' ' + String(res.headers).replace(/\s+/g, ' ').slice(0, 200) : ''}` : `Manager request to ${new URL(u).host} failed (${errs.join('; ')})`);
    }
  }
  // 2b. can the page itself reach Steam hosts (opaque no-cors responses prove the connection worked)
  for (const u of ['https://store.steampowered.com/', 'https://api.steampowered.com/', 'https://cmp1-sea1.steamserver.net/', 'https://steamcdn-a.akamaihd.net/', 'https://cdn.cloudflare.steamstatic.com/', 'https://cache1-lon1.steamcontent.com/', 'https://cache2-waw2.steamcontent.com/']) {
    try { await fetch(u, { mode: 'no-cors', cache: 'no-store' }); add(true, 'Page reaches ' + new URL(u).host); } catch (e) { add(false, 'Page cannot reach ' + new URL(u).host + ': ' + e.message); }
  }
  if (api && steps.some((x) => !x.ok && /Manager request to (store|api)\.steampowered/.test(x.msg)) && steps.some((x) => x.ok && /Manager request to api\.github/.test(x.msg))) add(false, 'The manager reaches GitHub but not Steam: likely Safari’s per-site permission for the Userscripts extension. Settings → Safari → Extensions → Userscripts → set other websites to Allow, then rerun.');
  // 2c. the HTTPS web API route (no WebSocket): public calls that need no account
  try {
    const w = new SteamWeb({ net, log: () => {} });
    const k = await w.api('Authentication', 'GetPasswordRSAPublicKey', 'CAuthentication_GetPasswordRSAPublicKey_Request', { account_name: 'steam' }, 'CAuthentication_GetPasswordRSAPublicKey_Response', { get: true });
    add(true, 'Steam web API login service answers (RSA key ' + (k.publickey_mod || '').length * 4 + ' bit) — sign-in by password will work');
  } catch (e) { add(false, 'Steam web API login service: ' + e.message); }
  try {
    const r = await net.request('https://api.steampowered.com/IContentServerDirectoryService/GetServersForSteamPipe/v1/?cell_id=0&max_servers=3', { headers: { origin: 'https://steamcommunity.com' } });
    add(r.status === 200 || r.status === 401 || r.status === 403, 'Content-server directory without a token: HTTP ' + r.status + (r.status === 200 ? ' (public)' : ' (needs your sign-in token, as expected)'));
  } catch (e) { add(false, 'Content-server directory: ' + e.message); }
  // 3. websockets in general vs Steam
  const echo = await wsProbe('wss://ws.postman-echo.com/raw');
  add(echo.ok, echo.ok ? 'WebSocket to an unrelated server works (page allows WebSockets)' : 'WebSocket to an unrelated server also fails: ' + echo.why);
  const c = new Steam({ net, log: () => {} });
  let eps = await c.cmList(0);
  add(true, `Server list: ${eps.length} servers from ${c.listSource}`);
  let opened = null;
  for (const ep of [...eps.slice(0, 2), 'cmp1-sea1.steamserver.net:27018', 'cmp1-sea1.steamserver.net:27021']) {
    const r = await wsProbe('wss://' + ep + '/cmsocket/');
    add(r.ok, `WebSocket to ${ep}: ${r.ok ? 'opened' : r.why}`);
    if (r.ok) { opened = ep; break; }
  }
  if (!opened) {
    const r = await iframeWs('wss://' + eps[0] + '/cmsocket/');
    add(r.ok, 'WebSocket to Steam from a sandboxed frame (no origin): ' + (r.ok ? 'opened' : r.why));
    if (r.ok) add(true, 'Steam accepts connections without an origin; the script can use that route.');
  }
  document.removeEventListener('securitypolicyviolation', onViol);
  if (viol.length) add(false, 'The page’s security policy blocked: ' + [...new Set(viol)].join('; '));
  if (!opened) { add(false, viol.length ? 'The page blocks the connection (see above).' : 'No policy block was reported, so Steam itself (or the network) is refusing browser WebSocket connections.'); return steps; }
  try {
    const cm = new CM({}); await cm.open('wss://' + opened + '/cmsocket/', 8000);
    cm.send(EMSG.ClientHello, 'CMsgClientHello', { protocol_version: PROTOCOL }, { steamid: '0', client_sessionid: 0 });
    const r = await cm.service('Authentication.GetPasswordRSAPublicKey#1', 'CAuthentication_GetPasswordRSAPublicKey_Request', { account_name: 'steam' }, 'CAuthentication_GetPasswordRSAPublicKey_Response', { authed: false, timeoutMs: 10000 });
    add(true, 'Steam answered a protocol request (RSA key ' + ((r.publickey_mod || '').length / 2) * 8 + ' bit)');
    cm.close();
  } catch (e) { add(false, 'Steam did not answer: ' + e.message); }
  return steps;
}
export { hex };
