// Steam over its HTTPS web API instead of the CM WebSocket (which Steam refuses from browsers).
// Login (IAuthenticationService), content server list and manifest request codes (IContentServerDirectoryService),
// then the CDN as before. The depot decryption key can't be had this way; the user supplies it.
import { CDN_FALLBACK } from './client.js';
import { Steam } from './client.js';
import { enc, dec } from './proto.js';
import { rsaEncrypt, b64, unhex } from './crypto.js';

const WEBAPI = 'https://api.steampowered.com';
const GUARD = { EmailCode: 2, DeviceCode: 3, DeviceConfirmation: 4, EmailConfirmation: 5 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Steam only hands out API access tokens (GenerateAccessTokenForApp) for client and mobile-app logins, not browser ones,
// so sign in the way the Steam mobile app does.
const PLATFORMS = {
  mobile: { type: 3, website: 'Mobile', headers: { 'user-agent': 'okhttp/4.9.2', cookie: 'mobileClient=android; mobileClientVersion=777777 3.10.3', accept: 'application/json, text/plain, */*' }, device: { device_friendly_name: 'Galaxy S25', platform_type: 3, os_type: -500, gaming_device_type: 528 } },
  web: { type: 2, website: 'Community', headers: { origin: 'https://steamcommunity.com', referer: 'https://steamcommunity.com', accept: 'application/json, text/plain, */*' }, device: { device_friendly_name: 'Safari', platform_type: 2 } },
};

export function jwt(t) {
  const p = String(t).split('.');
  if (p.length !== 3) throw new Error('not a Steam token');
  const j = p[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(j + '='.repeat((4 - (j.length % 4)) % 4)))));
}
function parseHeaders(s) { const o = {}; for (const l of String(s || '').split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0) o[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); } return o; }
const EResultNames = { 1: 'OK', 2: 'Fail', 5: 'InvalidPassword', 15: 'AccessDenied', 16: 'Timeout', 18: 'InvalidState', 20: 'ServiceUnavailable', 24: 'Expired', 29: 'DuplicateRequest', 65: 'InvalidLoginAuthCode', 84: 'RateLimitExceeded', 88: 'TwoFactorCodeMismatch', 107: 'AccountLoginDeniedNeedTwoFactor' };

export class SteamWeb extends Steam {
  constructor(o) { super(o); this.platform = (o && o.platform) || 'mobile'; this.refreshToken = null; this.accessToken = null; this.accessExp = 0; this.steamId = null; this.loggedOn = false; }

  // One unified-service call. GET for the RSA key, POST (multipart) for the rest, like steam-session's WebApiTransport.
  async api(iface, method, reqType, req, respType, { token = null, get = false, version = 1 } = {}) {
    let url = `${WEBAPI}/I${iface}Service/${method}/v${version}/`;
    const q = [];
    if (token) q.push('access_token=' + encodeURIComponent(token));
    const body = reqType ? b64(enc(reqType, req)) : '';
    let opts;
    if (get) { if (body) q.push('input_protobuf_encoded=' + encodeURIComponent(body)); opts = { method: 'GET', headers: { ...PLATFORMS[this.platform].headers } }; if (this.platform === 'mobile') q.push('origin=SteamMobile'); }
    else {
      const bnd = '----dc' + Math.random().toString(16).slice(2);
      opts = { method: 'POST', headers: { ...PLATFORMS[this.platform].headers, 'content-type': 'multipart/form-data; boundary=' + bnd }, body: body ? `--${bnd}\r\nContent-Disposition: form-data; name="input_protobuf_encoded"\r\n\r\n${body}\r\n--${bnd}--\r\n` : '' };
    }
    if (q.length) url += '?' + q.join('&');
    const r = await this.net.request(url, opts);
    const h = parseHeaders(r.headers);
    const er = h['x-eresult'] === undefined ? (r.status >= 200 && r.status < 300 ? 1 : 2) : parseInt(h['x-eresult'], 10);
    if (r.status < 200 || r.status >= 300) { const e = new Error(`Steam web API ${iface}/${method}: HTTP ${r.status}${h['x-error_message'] ? ' ' + h['x-error_message'] : ''}`); e.status = r.status; throw e; }
    if (er !== 1) { const e = new Error(`${iface}.${method} failed: ${EResultNames[er] || 'EResult ' + er}${h['x-error_message'] ? ' (' + h['x-error_message'] + ')' : ''}`); e.eresult = er; throw e; }
    return respType ? dec(respType, r.data) : null;
  }

  async connect() { /* nothing to connect: every call is a plain HTTPS request */ }

  async authenticate(username, password, { onGuard, guardData = '' } = {}) {
    const key = await this.api('Authentication', 'GetPasswordRSAPublicKey', 'CAuthentication_GetPasswordRSAPublicKey_Request', { account_name: username }, 'CAuthentication_GetPasswordRSAPublicKey_Response', { get: true });
    const encrypted = b64(rsaEncrypt(key.publickey_mod, key.publickey_exp, new TextEncoder().encode(password)));
    const P = PLATFORMS[this.platform];
    const begin = await this.api('Authentication', 'BeginAuthSessionViaCredentials', 'CAuthentication_BeginAuthSessionViaCredentials_Request', {
      account_name: username, encrypted_password: encrypted, encryption_timestamp: key.timestamp, remember_login: true,
      persistence: 1, website_id: P.website, guard_data: guardData, device_friendly_name: P.device.device_friendly_name,
      device_details: P.device,
    }, 'CAuthentication_BeginAuthSessionViaCredentials_Response');
    let clientId = begin.client_id;
    const types = (begin.allowed_confirmations || []).map((c) => c.confirmation_type);
    this.log('steam: guard options ' + JSON.stringify(types));
    const codeType = types.includes(GUARD.DeviceCode) ? GUARD.DeviceCode : types.includes(GUARD.EmailCode) ? GUARD.EmailCode : 0;
    if (codeType && onGuard) {
      const code = await onGuard({ type: codeType === GUARD.DeviceCode ? 'device' : 'email', canApprove: types.includes(GUARD.DeviceConfirmation) });
      if (code) await this.api('Authentication', 'UpdateAuthSessionWithSteamGuardCode', 'CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request', { client_id: clientId, steamid: begin.steamid, code, code_type: codeType }, 'CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response');
    }
    const interval = Math.max(1, Number(begin.interval) || 5) * 1000;
    const deadline = Date.now() + 5 * 60 * 1000;
    while (Date.now() < deadline) {
      const poll = await this.api('Authentication', 'PollAuthSessionStatus', 'CAuthentication_PollAuthSessionStatus_Request', { client_id: clientId, request_id: begin.request_id }, 'CAuthentication_PollAuthSessionStatus_Response');
      if (poll.new_client_id && poll.new_client_id !== '0') clientId = poll.new_client_id;
      if (poll.refresh_token) return { refreshToken: poll.refresh_token, account: poll.account_name || username, guardData: poll.new_guard_data || '' };
      await sleep(interval);
    }
    throw new Error('Timed out waiting for Steam Guard approval');
  }

  // Refresh token -> short-lived access token for the web API.
  async logonToken(account, refreshToken) {
    this.refreshToken = refreshToken; this.account = account;
    const sub = jwt(refreshToken).sub;
    this.steamId = sub;
    await this.access(true);
    this.loggedOn = true;
    return {};
  }
  async access(force = false) {
    if (!force && this.accessToken && Date.now() / 1000 < this.accessExp - 60) return this.accessToken;
    const r = await this.api('Authentication', 'GenerateAccessTokenForApp', 'CAuthentication_AccessToken_GenerateForApp_Request', { refresh_token: this.refreshToken, steamid: this.steamId, renewal_type: 0 }, 'CAuthentication_AccessToken_GenerateForApp_Response');
    this.accessToken = r.access_token;
    try { this.accessExp = jwt(r.access_token).exp || 0; } catch { this.accessExp = 0; }
    return this.accessToken;
  }
  logout() { this.loggedOn = false; this.accessToken = null; }

  async appInfo() { throw new Error('App info needs the Steam WebSocket (blocked from browsers). Enter the depot ID, manifest ID and depot key from SteamDB instead.'); }

  setDepotKey(appId, depotId, hex) {
    const h = String(hex || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('The depot key must be 64 hex characters (from the depot page on SteamDB).');
    this.depotKeys.set(appId + ':' + depotId, unhex(h));
  }
  async depotKey(appId, depotId) {
    const k = this.depotKeys.get(appId + ':' + depotId);
    if (!k) throw new Error('No depot key for depot ' + depotId + '. Paste it from SteamDB (depot page → decryption key).');
    return k;
  }

  async cdnServers() {
    if (this.cdn.length) return this.cdn;
    const token = await this.access();
    const r = await this.api('ContentServerDirectory', 'GetServersForSteamPipe', 'CContentServerDirectory_GetServersForSteamPipe_Request', { cell_id: this.cell, max_servers: 20 }, 'CContentServerDirectory_GetServersForSteamPipe_Response', { token, get: true });
    const list = (r.servers || []).filter((s) => (s.type === 'SteamCache' || s.type === 'CDN') && s.https_support !== 'NA' && s.host);
    list.sort((a, b) => (a.type === 'CDN' ? 0 : 1) - (b.type === 'CDN' ? 0 : 1) || a.weighted_load - b.weighted_load);
    const all = list.map((s) => ({ host: s.vhost || s.host, type: s.type })), fb = CDN_FALLBACK.map((host) => ({ host, type: 'fallback' }));
    this.cdn = [...all.filter((x) => x.type === 'CDN'), ...all.filter((x) => x.type !== 'CDN').slice(0, 2), ...fb, ...all.filter((x) => x.type !== 'CDN').slice(2)];
    if (!this.cdn.length) throw new Error('Steam returned no content servers');
    return this.cdn;
  }

  async manifestRequestCode(appId, depotId, manifestId, branch = 'public') {
    const token = await this.access();
    const args = ['ContentServerDirectory', 'GetManifestRequestCode', 'CContentServerDirectory_GetManifestRequestCode_Request', { app_id: appId, depot_id: depotId, manifest_id: manifestId, app_branch: branch }, 'CContentServerDirectory_GetManifestRequestCode_Response'];
    let err;
    for (const get of [true, false]) {
      try { const r = await this.api(...args, { token, get }); if (r.manifest_request_code && String(r.manifest_request_code) !== '0') return r.manifest_request_code; } catch (e) { err = e; }
    }
    const c = this.codes && this.codes[depotId + ':' + manifestId];
    if (c) return c.code;
    throw new Error((err ? err.message + '. ' : '') + 'The web API would not give a manifest code. Open the Steam tab and tap “Get keys and app info” (it fetches codes for the current builds), then try again right away.');
  }
}
