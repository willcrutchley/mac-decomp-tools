import { CM, EMSG, eresultName } from './cm.js';
import { dec } from './proto.js';
import { rsaEncrypt, b64, adler32, hex, unhex, decryptChunk } from './crypto.js';
import { parseKV } from './kv.js';
import { parseManifest } from './manifest.js';
import { vzipDecode } from './lzma.js';
import { unzipSync } from 'fflate';

const FALLBACK_CMS = ['cmp1-sea1.steamserver.net:443', 'cmp2-sea1.steamserver.net:443', 'cmp1-lhr1.steamserver.net:443', 'cmp1-fra1.steamserver.net:443', 'cmp1-ams1.steamserver.net:443', 'cmp1-sto1.steamserver.net:443'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const td = new TextDecoder();
export const CDN_FALLBACK = ['cdn.cloudflare.steamstatic.com', 'steamcdn-a.akamaihd.net', 'cache1-lon1.steamcontent.com'];
export const PROTOCOL = 65580;
const STEAMID_INDIVIDUAL = String((1n << 56n) | (1n << 52n) | (1n << 32n));
const GUARD = { None: 1, EmailCode: 2, DeviceCode: 3, DeviceConfirmation: 4, EmailConfirmation: 5 };

// net: { get(url, {binary, headers}) -> Promise<{status, data}> } — in the userscript this is GM_xmlhttpRequest so CORS does not apply.
export class Steam {
  constructor({ net, log = () => {}, WS } = {}) {
    this.net = net; this.log = log; this.WS = WS;
    this.cm = null; this.account = null; this.loggedOn = false;
    this.cell = 0; this.cdn = []; this.depotKeys = new Map(); this.appTokens = new Map();
  }

  // The server list needs a plain web request (no CORS on Valve's API); WebSockets don't need CORS, so if the
  // request is blocked fall back to well-known Steam servers (what SteamKit does too).
  async cmList(cell = 0) {
    try {
      const r = await this.net.get('https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=' + cell + '&cmtype=websockets&format=json');
      if (r.status !== 200) throw new Error('CM list HTTP ' + r.status);
      const j = JSON.parse(td.decode(r.data));
      const list = (j.response && j.response.serverlist || []).filter((s) => s.type === 'websockets' || !s.type);
      if (!list.length) throw new Error('empty list');
      list.sort((a, b) => (a.wtd_load || 0) - (b.wtd_load || 0));
      this.listSource = 'Steam directory';
      return list.map((s) => s.endpoint);
    } catch (e) {
      this.log('steam: server list unavailable (' + e.message + '); using built-in servers');
      this.listSource = 'built-in servers (directory request failed)';
      return FALLBACK_CMS;
    }
  }

  async connect() {
    if (this.cm && this.cm.ws) return;
    const eps = await this.cmList(this.cell);
    let last = null;
    for (const ep of eps.slice(0, 6)) {
      const cm = new CM({ log: this.log, WS: this.WS });
      try {
        this.log('steam: connecting to ' + ep);
        await cm.open('wss://' + ep + '/cmsocket/');
        cm.onClose = () => { this.loggedOn = false; this.log('steam: connection closed'); };
        this.cm = cm;
        cm.send(EMSG.ClientHello, 'CMsgClientHello', { protocol_version: PROTOCOL }, { steamid: '0', client_sessionid: 0 });
        return;
      } catch (e) { last = e; this.log('steam: ' + ep + ' failed: ' + e.message); }
    }
    throw new Error('Could not connect to any Steam server (' + (last && last.message) + '). Steam may be rejecting browser connections.');
  }

  // Credentials -> refresh token. onGuard({type, hint}) must resolve to the code the user entered (or '' to wait for approval in the Steam app).
  async authenticate(username, password, { onGuard, guardData = '' } = {}) {
    await this.connect();
    // Steam drops idle unauthenticated sockets (~30 s), so every call here reconnects if needed and retries once.
    const call = async (...args) => {
      for (let i = 0; ; i++) {
        try { await this.connect(); return await this.cm.service(...args); }
        catch (e) { if (i > 0 || !/not connected|connection closed|timed out/i.test(e.message)) throw e; this.log('steam: reconnecting'); this.cm = null; }
      }
    };
    const keepAlive = () => setInterval(() => { if (this.cm && this.cm.ws) this.cm.service('Authentication.GetPasswordRSAPublicKey#1', 'CAuthentication_GetPasswordRSAPublicKey_Request', { account_name: username }, 'CAuthentication_GetPasswordRSAPublicKey_Response', { authed: false }).catch(() => {}); }, 8000);
    const key = await call('Authentication.GetPasswordRSAPublicKey#1', 'CAuthentication_GetPasswordRSAPublicKey_Request', { account_name: username }, 'CAuthentication_GetPasswordRSAPublicKey_Response', { authed: false });
    const encrypted = b64(rsaEncrypt(key.publickey_mod, key.publickey_exp, new TextEncoder().encode(password)));
    const begin = await call('Authentication.BeginAuthSessionViaCredentials#1', 'CAuthentication_BeginAuthSessionViaCredentials_Request', {
      account_name: username, encrypted_password: encrypted, encryption_timestamp: key.timestamp, remember_login: true,
      platform_type: 1, persistence: 1, website_id: 'Client', guard_data: guardData,
      device_friendly_name: 'mac-decomp-tools', device_details: { device_friendly_name: 'mac-decomp-tools', platform_type: 1, os_type: 16 },
    }, 'CAuthentication_BeginAuthSessionViaCredentials_Response', { authed: false });
    let clientId = begin.client_id;
    const steamid = begin.steamid;
    const types = (begin.allowed_confirmations || []).map(c => c.confirmation_type);
    this.log('steam: guard options ' + JSON.stringify(types));
    const codeType = types.includes(GUARD.DeviceCode) ? GUARD.DeviceCode : types.includes(GUARD.EmailCode) ? GUARD.EmailCode : 0;
    if (codeType && onGuard) {
      const ka = keepAlive(); let code; try { code = await onGuard({ type: codeType === GUARD.DeviceCode ? 'device' : 'email', canApprove: types.includes(GUARD.DeviceConfirmation) }); } finally { clearInterval(ka); }
      if (code) {
        await call('Authentication.UpdateAuthSessionWithSteamGuardCode#1', 'CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request', { client_id: clientId, steamid, code, code_type: codeType }, 'CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response', { authed: false });
      }
    }
    const interval = Math.max(1, Number(begin.interval) || 5) * 1000;
    const deadline = Date.now() + 5 * 60 * 1000;
    while (Date.now() < deadline) {
      const poll = await call('Authentication.PollAuthSessionStatus#1', 'CAuthentication_PollAuthSessionStatus_Request', { client_id: clientId, request_id: begin.request_id }, 'CAuthentication_PollAuthSessionStatus_Response', { authed: false });
      if (poll.new_client_id && poll.new_client_id !== '0') clientId = poll.new_client_id;
      if (poll.refresh_token) return { refreshToken: poll.refresh_token, account: poll.account_name || username, guardData: poll.new_guard_data || '' };
      await sleep(interval);
    }
    throw new Error('Timed out waiting for Steam Guard approval');
  }

  async logonToken(account, refreshToken) {
    await this.connect();
    const cm = this.cm;
    const wait = cm.waitFor(EMSG.ClientLogOnResponse, 30000);
    cm.send(EMSG.ClientLogon, 'CMsgClientLogon', {
      protocol_version: PROTOCOL, client_os_type: 16, client_language: 'english', cell_id: this.cell,
      account_name: account, access_token: refreshToken, should_remember_password: true, supports_rate_limit_response: true,
      machine_name: 'mac-decomp-tools',
    }, { steamid: STEAMID_INDIVIDUAL, client_sessionid: 0 });
    const m = await wait;
    const r = dec('CMsgClientLogonResponse', m.body);
    if (r.eresult !== 1) { const e = new Error('Steam logon failed: ' + eresultName(r.eresult)); e.eresult = r.eresult; throw e; }
    this.cell = r.cell_id || this.cell; this.account = account; this.loggedOn = true;
    cm.startHeartbeat(r.heartbeat_seconds || r.legacy_out_of_game_heartbeat_seconds || 9);
    return { cell: this.cell };
  }

  async login(username, password, opts = {}) {
    const a = await this.authenticate(username, password, opts);
    await this.logonToken(a.account, a.refreshToken);
    return a;
  }

  logout() { if (this.cm) this.cm.close(); this.cm = null; this.loggedOn = false; }

  // ---- app / depot info ----
  async appInfo(appId) {
    const tok = await this.cm.request(EMSG.ClientPICSAccessTokenRequest, 'CMsgClientPICSAccessTokenRequest', { appids: [appId], packageids: [] }, 'CMsgClientPICSAccessTokenResponse');
    const t = (tok.body.app_access_tokens || []).find(x => x.appid === appId);
    const token = t ? t.access_token : '0';
    this.appTokens.set(appId, token);
    const parts = await this.cm.request(EMSG.ClientPICSProductInfoRequest, 'CMsgClientPICSProductInfoRequest', { apps: [{ appid: appId, access_token: token }], meta_data_only: false }, 'CMsgClientPICSProductInfoResponse', { timeoutMs: 60000, until: m => !m.response_pending });
    for (const p of parts) for (const a of p.body.apps || []) {
      if (a.appid !== appId || !a.buffer || !a.buffer.length) continue;
      let b = a.buffer; if (b[b.length - 1] === 0) b = b.subarray(0, b.length - 1);
      const kv = parseKV(td.decode(b));
      return summariseApp(appId, kv.appinfo || kv);
    }
    const missing = parts.some(p => (p.body.apps || []).some(a => a.missing_token));
    throw new Error(missing ? 'Steam says this app needs an access token your account does not have' : 'Steam returned no info for app ' + appId);
  }

  async depotKey(appId, depotId) {
    const k = appId + ':' + depotId;
    if (this.depotKeys.has(k)) return this.depotKeys.get(k);
    const r = await this.cm.request(EMSG.ClientGetDepotDecryptionKey, 'CMsgClientGetDepotDecryptionKey', { depot_id: depotId, app_id: appId }, 'CMsgClientGetDepotDecryptionKeyResponse');
    if (r.body.eresult !== 1) throw new Error('Depot key refused: ' + eresultName(r.body.eresult) + (r.body.eresult === 2 || r.body.eresult === 5 || r.body.eresult === 15 ? ' (does this account own the game?)' : ''));
    const key = new Uint8Array(r.body.depot_encryption_key);
    this.depotKeys.set(k, key);
    return key;
  }

  async cdnServers() {
    if (this.cdn.length) return this.cdn;
    const r = await this.cm.service('ContentServerDirectory.GetServersForSteamPipe#1', 'CContentServerDirectory_GetServersForSteamPipe_Request', { cell_id: this.cell, max_servers: 20 }, 'CContentServerDirectory_GetServersForSteamPipe_Response');
    const list = (r.servers || []).filter(s => (s.type === 'SteamCache' || s.type === 'CDN') && s.https_support !== 'NA' && s.host);
    list.sort((a, b) => a.weighted_load - b.weighted_load);
    this.cdn = list.map(s => ({ host: s.vhost || s.host, type: s.type }));
    if (!this.cdn.length) throw new Error('Steam returned no content servers');
    return this.cdn;
  }

  async manifestRequestCode(appId, depotId, manifestId, branch = 'public') {
    const r = await this.cm.service('ContentServerDirectory.GetManifestRequestCode#1', 'CContentServerDirectory_GetManifestRequestCode_Request', { app_id: appId, depot_id: depotId, manifest_id: manifestId, app_branch: branch }, 'CContentServerDirectory_GetManifestRequestCode_Response');
    return r.manifest_request_code;
  }

  async cdnGet(path, { binary = true, tries = 40 } = {}) {
    const servers = [...await this.cdnServers()];
    const bad = new Set(); const errs = [];
    for (let i = 0; i < tries; i++) {
      const s = servers.find((x) => !bad.has(x.host));
      if (!s) break;
      try {
        const r = await this.net.get('https://' + s.host + '/' + path, { binary });
        if (r.status === 200) { this.cdn = [s, ...servers.filter((x) => x !== s)]; return r.data; }
        errs.push(s.host + ': HTTP ' + r.status);
        if (r.status === 401 || r.status === 403) { if (i >= 2) break; } else bad.add(s.host);
        if (r.status === 404) bad.add(s.host);
      } catch (e) { bad.add(s.host); errs.push(s.host + ': ' + String(e.message).slice(0, 40)); this.log('steam: ' + s.host + ' unreachable, trying the next server'); }
      await sleep(200);
    }
    throw new Error('No content server answered. ' + errs.filter((e, i, a) => a.findIndex((x) => x.split(':')[0] === e.split(':')[0]) === i).slice(-8).join('; '));
  }

  async manifest(appId, depotId, manifestId, branch = 'public') {
    const key = await this.depotKey(appId, depotId);
    const code = await this.manifestRequestCode(appId, depotId, manifestId, branch);
    const z = await this.cdnGet('depot/' + depotId + '/manifest/' + manifestId + '/5/' + code);
    return parseManifest(z, key);
  }

  // Download, decrypt, decompress and verify one chunk.
  async chunk(appId, depotId, c) {
    const key = await this.depotKey(appId, depotId);
    const enc = await this.cdnGet('depot/' + depotId + '/chunk/' + c.sha);
    const dec = await decryptChunk(enc, key);
    let out;
    if (dec[0] === 0x56 && dec[1] === 0x5A && dec[2] === 0x61) out = vzipDecode(dec);
    else if (dec[0] === 0x50 && dec[1] === 0x4B) out = Object.values(unzipSync(dec))[0];
    else if (dec[0] === 0x56 && dec[1] === 0x53 && dec[2] === 0x5A) throw new Error('chunk uses Zstandard (VSZ), which is not supported yet');
    else throw new Error('unknown chunk compression ' + hex(dec.subarray(0, 4)));
    if (out.length !== c.size) throw new Error('chunk size mismatch ' + out.length + ' != ' + c.size);
    if (adler32(out) !== c.crc) throw new Error('chunk checksum mismatch (wrong depot key?)');
    return out;
  }

  // Assemble a whole file from its chunks, reporting progress as bytes arrive.
  async file(appId, depotId, f, { onBytes = () => {}, concurrency = 4 } = {}) {
    const out = new Uint8Array(f.size);
    let next = 0;
    const worker = async () => {
      for (;;) {
        const i = next++;
        if (i >= f.chunks.length) return;
        const c = f.chunks[i];
        const d = await this.chunk(appId, depotId, c);
        out.set(d, c.offset); onBytes(d.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, f.chunks.length || 1) }, worker));
    return out;
  }
}

// Reduce PICS appinfo to what the picker needs: name, branches, depots (with os, manifests per branch).
export function summariseApp(appId, kv) {
  const common = kv.common || {};
  const d = kv.depots || {};
  const branches = {};
  for (const [name, b] of Object.entries(d.branches || {})) branches[name] = { buildid: b.buildid || '', time: b.timeupdated ? Number(b.timeupdated) : 0, pwd: b.pwdrequired === '1', desc: b.description || '' };
  const depots = [];
  for (const [id, v] of Object.entries(d)) {
    if (!/^\d+$/.test(id) || typeof v !== 'object') continue;
    const man = {};
    for (const [bn, m] of Object.entries(v.manifests || {})) man[bn] = typeof m === 'string' ? { gid: m } : { gid: m.gid, size: Number(m.size || 0), download: Number(m.download || 0) };
    const cfg = v.config || {};
    depots.push({ id: Number(id), name: v.name || '', os: cfg.oslist || '', arch: cfg.osarch || '', lang: cfg.language || '', dlc: v.dlcappid || '', shared: v.depotfromapp || '', manifests: man });
  }
  depots.sort((a, b) => a.id - b.id);
  return { appId, name: common.name || '', type: common.type || '', branches, depots };
}

// A readable name for a depot: Steam's own name if it has one, otherwise what the config says it is.
export function depotLabel(d) {
  if (d.name) return d.name;
  const bits = [d.os && d.os.replace(/,/g, '/'), d.arch, d.lang, d.dlc ? 'DLC ' + d.dlc : '', d.shared ? 'shared from app ' + d.shared : ''].filter(Boolean);
  return bits.length ? bits.join(' · ') : 'Depot ' + d.id;
}
