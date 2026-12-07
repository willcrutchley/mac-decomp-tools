// End-to-end test of the Steam client against a fake CM server (WebSocket) and a fake CDN (HTTP).
import 'fake-indexeddb/auto';
const gmStore = new Map(); globalThis.GM = { getValue: async (k) => gmStore.get(k), setValue: async (k, v) => { gmStore.set(k, v); } };
import http from 'node:http';
import nodeCrypto from 'node:crypto';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';
import { zipSync, gzipSync } from 'fflate';
import { Steam } from '../src/steam/client.js';
import { SteamWeb } from '../src/steam/webclient.js';
import { enc, dec } from '../src/steam/proto.js';
import { EMSG, PROTO } from '../src/steam/cm.js';
import { adler32, hex as hexOf } from '../src/steam/crypto.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };

// ---- fixtures: a depot with 3 files, encrypted names, vzip + zip chunks
const depotKey = nodeCrypto.randomBytes(32);
function symEnc(plain, key) {
  const iv = nodeCrypto.randomBytes(16);
  const e = nodeCrypto.createCipheriv('aes-256-ecb', key, null); e.setAutoPadding(false);
  const c = nodeCrypto.createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([e.update(iv), e.final(), c.update(plain), c.final()]);
}
function vzip(data) {
  // use python-free path: store as LZMA via xz raw not available in node -> build a trivial literal-only stream is hard; use zip instead for some and a real vz from fixture for others
  return null;
}
import fs from 'node:fs';
const fx = new URL('./fixtures/', import.meta.url).pathname;
const vzData = fs.readFileSync(fx + 'mid.raw'), vzBlob = fs.readFileSync(fx + 'mid.vz');
const small = Buffer.from('hello boundless '.repeat(50));
const zipBlob = Buffer.from(zipSync({ z: new Uint8Array(small) }));
const chunks = {};
const mkChunk = (plain, blob) => { const e = symEnc(blob, depotKey); const sha = nodeCrypto.createHash('sha1').update(e).digest('hex'); chunks[sha] = e; return { sha, crc: adler32(new Uint8Array(plain)), size: plain.length, csize: e.length }; };
const cA = mkChunk(vzData, vzBlob), cB = mkChunk(small, zipBlob);
const files = [
  { name: 'Boundless.app/Contents/MacOS/Boundless', chunks: [{ ...cA, offset: 0 }], size: vzData.length, flags: 32 },
  { name: 'Boundless.app/Contents/Info.plist', chunks: [{ ...cB, offset: 0 }], size: small.length, flags: 0 },
  { name: 'Boundless.app/Contents/Resources', chunks: [], size: 0, flags: 64 },
];
function manifestZip() {
  const sec = (magic, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(magic, 0); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, Buffer.from(body)]); };
  const T = n => n;
  const payload = enc('ContentManifestPayload', { mappings: files.map(f => ({ filename: symEnc(Buffer.from(f.name.replace(/\//g, '\\') + '\0'), depotKey).toString('base64'), size: f.size, flags: f.flags, chunks: f.chunks.map(c => ({ sha: Buffer.from(c.sha, 'hex'), crc: c.crc, offset: c.offset, cb_original: c.size, cb_compressed: c.csize })) })) });
  const meta = enc('ContentManifestMetadata', { depot_id: 324512, gid_manifest: '7000000000000000001', creation_time: 1, filenames_encrypted: true, cb_disk_original: 1, cb_disk_compressed: 1, unique_chunks: 2 });
  const sig = enc('ContentManifestSignature', { signature: Buffer.alloc(4) });
  const end = Buffer.alloc(4); end.writeUInt32LE(0x32C415AB, 0);
  return Buffer.from(zipSync({ z: new Uint8Array(Buffer.concat([sec(0x71F617D0, payload), sec(0x1F4812BE, meta), sec(0x1B81B817, sig), end])) }));
}
const mz = manifestZip();

// ---- fake CDN
let cdnPort = 0;
const jwtOf = (o) => 'h.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.s';
let webSeen = { pw: null, code: null, origin: null, polls: 0, tokenUsed: [] };
const webApi = (req, res, body) => {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean); // IAuthenticationService, Method, v1
  const iface = parts[0], method = parts[1];
  let input = url.searchParams.get('input_protobuf_encoded');
  if (!input && body) { const m = /name="input_protobuf_encoded"\r\n\r\n([^\r]*)/.exec(body); input = m && m[1]; }
  const bytes = input ? Buffer.from(input, 'base64') : Buffer.alloc(0);
  webSeen.origin = req.headers.origin; webSeen.ua = req.headers['user-agent'];
  const out = (type, obj) => { res.writeHead(200, { 'x-eresult': '1', 'content-type': 'application/octet-stream' }); res.end(Buffer.from(enc(type, obj))); };
  if (iface === 'IAuthenticationService') {
    if (method === 'GetPasswordRSAPublicKey') return out('CAuthentication_GetPasswordRSAPublicKey_Response', { publickey_mod: modHex, publickey_exp: expHex, timestamp: '12345' });
    if (method === 'BeginAuthSessionViaCredentials') {
      const r = dec('CAuthentication_BeginAuthSessionViaCredentials_Request', bytes);
      webSeen.pw = nodeCrypto.privateDecrypt({ key: rsa.privateKey, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }, Buffer.from(r.encrypted_password, 'base64')).toString();
      return out('CAuthentication_BeginAuthSessionViaCredentials_Response', { client_id: '99', request_id: Buffer.from('rq'), interval: 0.1, allowed_confirmations: [{ confirmation_type: 3 }], steamid: '76561198000000000' });
    }
    if (method === 'UpdateAuthSessionWithSteamGuardCode') { webSeen.code = dec('CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request', bytes).code; return out('CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response', {}); }
    if (method === 'PollAuthSessionStatus') { webSeen.polls++; return out('CAuthentication_PollAuthSessionStatus_Response', webSeen.polls < 2 ? {} : { refresh_token: jwtOf({ sub: '76561198000000000', aud: ['web', 'derive'] }), account_name: 'tester' }); }
    if (method === 'GenerateAccessTokenForApp') { const r = dec('CAuthentication_AccessToken_GenerateForApp_Request', bytes); if (r.steamid !== '76561198000000000') { res.writeHead(200, { 'x-eresult': '2' }); return res.end(); } return out('CAuthentication_AccessToken_GenerateForApp_Response', { access_token: jwtOf({ sub: '76561198000000000', exp: Math.floor(Date.now() / 1000) + 3600 }) }); }
  }
  if (iface === 'IContentServerDirectoryService') {
    webSeen.tokenUsed.push(!!url.searchParams.get('access_token'));
    if (!url.searchParams.get('access_token')) { res.writeHead(401, { 'x-eresult': '15' }); return res.end(); }
    if (method === 'GetServersForSteamPipe') return out('CContentServerDirectory_GetServersForSteamPipe_Response', { servers: [{ type: 'SteamCache', host: '127.0.0.1:' + cdnPort, vhost: '127.0.0.1:' + cdnPort, https_support: 'optional', weighted_load: 1 }] });
    if (method === 'GetManifestRequestCode') return out('CContentServerDirectory_GetManifestRequestCode_Response', { manifest_request_code: '4242' });
  }
  res.writeHead(404); res.end();
};
const cdn = http.createServer((req, res) => {
  const u = req.url;
  let m;
  if (u.startsWith('/I')) { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => webApi(req, res, b)); return; }
  if ((m = u.match(/^\/depot\/324512\/manifest\/7000000000000000001\/5\/(\d+)$/))) { if (m[1] !== '4242') { res.writeHead(403); return res.end(); } res.writeHead(200); return res.end(mz); }
  if ((m = u.match(/^\/depot\/324512\/chunk\/([0-9a-f]{40})$/)) && chunks[m[1]]) { res.writeHead(200); return res.end(chunks[m[1]]); }
  res.writeHead(404); res.end();
});
await new Promise(r => cdn.listen(0, '127.0.0.1', r));
cdnPort = cdn.address().port;

// ---- fake CM
const rsa = nodeCrypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
const jwk = rsa.publicKey.export({ format: 'jwk' });
const modHex = Buffer.from(jwk.n, 'base64url').toString('hex'), expHex = Buffer.from(jwk.e, 'base64url').toString('hex');
let seenPassword = null, guardCode = null, polls = 0, logonSeen = null;
const wss = new WebSocketServer({ port: 0 });
await new Promise(r => wss.on('listening', r));
const cmPort = wss.address().port;
const frame = (emsg, header, body) => { const h = enc('CMsgProtoBufHeader', header); const o = Buffer.alloc(8 + h.length + body.length); o.writeUInt32LE((emsg | PROTO) >>> 0, 0); o.writeUInt32LE(h.length, 4); Buffer.from(h).copy(o, 8); Buffer.from(body).copy(o, 8 + h.length); return o; };
wss.on('connection', ws => {
  ws.on('message', buf => {
    const raw = buf.readUInt32LE(0), emsg = (raw & ~PROTO) >>> 0, hl = buf.readUInt32LE(4);
    const h = dec('CMsgProtoBufHeader', buf.subarray(8, 8 + hl)), b = buf.subarray(8 + hl);
    const reply = (emsg2, header, body) => ws.send(frame(emsg2, { jobid_target: h.jobid_source, ...header }, body));
    const svc = (type, obj) => reply(EMSG.ServiceMethodResponse, { eresult: 1 }, enc(type, obj));
    if (emsg === EMSG.ServiceMethodCallFromClientNonAuthed || emsg === EMSG.ServiceMethodCallFromClient) {
      const m = h.target_job_name;
      if (m === 'Authentication.GetPasswordRSAPublicKey#1') return svc('CAuthentication_GetPasswordRSAPublicKey_Response', { publickey_mod: modHex, publickey_exp: expHex, timestamp: '12345' });
      if (m === 'Authentication.BeginAuthSessionViaCredentials#1') {
        const r = dec('CAuthentication_BeginAuthSessionViaCredentials_Request', b);
        seenPassword = nodeCrypto.privateDecrypt({ key: rsa.privateKey, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }, Buffer.from(r.encrypted_password, 'base64')).toString();
        return svc('CAuthentication_BeginAuthSessionViaCredentials_Response', { client_id: '99', request_id: Buffer.from('rq'), interval: 0.1, allowed_confirmations: [{ confirmation_type: 3 }], steamid: '76561198000000000' });
      }
      if (m === 'Authentication.UpdateAuthSessionWithSteamGuardCode#1') { guardCode = dec('CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request', b).code; return svc('CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response', {}); }
      if (m === 'Authentication.PollAuthSessionStatus#1') { polls++; return svc('CAuthentication_PollAuthSessionStatus_Response', polls < 2 ? {} : { refresh_token: 'REFRESH.TOKEN', account_name: 'tester' }); }
      if (m === 'ContentServerDirectory.GetServersForSteamPipe#1') return svc('CContentServerDirectory_GetServersForSteamPipe_Response', { servers: [{ type: 'SteamCache', host: '127.0.0.1:' + cdnPort, vhost: '127.0.0.1:' + cdnPort, https_support: 'optional', weighted_load: 1 }] });
      if (m === 'ContentServerDirectory.GetManifestRequestCode#1') return svc('CContentServerDirectory_GetManifestRequestCode_Response', { manifest_request_code: '4242' });
      return reply(EMSG.ServiceMethodResponse, { eresult: 2 }, new Uint8Array(0));
    }
    if (emsg === EMSG.ClientLogon) {
      logonSeen = dec('CMsgClientLogon', b);
      // answer inside a gzip'd Multi to exercise that path
      const inner = frame(EMSG.ClientLogOnResponse, { eresult: 1, client_sessionid: 777, steamid: '76561198000000000' }, enc('CMsgClientLogonResponse', { eresult: 1, heartbeat_seconds: 60, cell_id: 5 }));
      const len = Buffer.alloc(4); len.writeUInt32LE(inner.length, 0);
      const packed = Buffer.concat([len, inner]);
      return ws.send(frame(EMSG.Multi, {}, enc('CMsgMulti', { size_unzipped: packed.length, message_body: zlib.gzipSync(packed) })));
    }
    if (emsg === EMSG.ClientPICSAccessTokenRequest) return reply(EMSG.ClientPICSAccessTokenResponse, {}, enc('CMsgClientPICSAccessTokenResponse', { app_access_tokens: [{ appid: 324510, access_token: '55' }] }));
    if (emsg === EMSG.ClientPICSProductInfoRequest) {
      const vdf = '"appinfo"\n{\n\t"appid"\t"324510"\n\t"common"\n\t{\n\t\t"name"\t"Boundless"\n\t}\n\t"depots"\n\t{\n\t\t"324512"\n\t\t{\n\t\t\t"config"\n\t\t\t{\n\t\t\t\t"oslist"\t"macos"\n\t\t\t}\n\t\t\t"manifests"\n\t\t\t{\n\t\t\t\t"public"\n\t\t\t\t{\n\t\t\t\t\t"gid"\t"7000000000000000001"\n\t\t\t\t\t"size"\t"100"\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t\t"branches"\n\t\t{\n\t\t\t"public"\n\t\t\t{\n\t\t\t\t"buildid"\t"1234"\n\t\t\t}\n\t\t\t"beta"\n\t\t\t{\n\t\t\t\t"buildid"\t"1200"\n\t\t\t\t"pwdrequired"\t"1"\n\t\t\t}\n\t\t}\n\t}\n}\n\0';
      return reply(EMSG.ClientPICSProductInfoResponse, {}, enc('CMsgClientPICSProductInfoResponse', { apps: [{ appid: 324510, buffer: Buffer.from(vdf) }], response_pending: false }));
    }
    if (emsg === EMSG.ClientGetDepotDecryptionKey) return reply(EMSG.ClientGetDepotDecryptionKeyResponse, {}, enc('CMsgClientGetDepotDecryptionKeyResponse', { eresult: 1, depot_id: 324512, depot_encryption_key: depotKey }));
  });
});

// ---- run the client
const net = { async get(url) { const r = await fetch(url.replace('https://', 'http://')); return { status: r.status, data: new Uint8Array(await r.arrayBuffer()) }; } };
const s = new Steam({ net, log: m => console.log('   ', m) });
s.cmList = async () => ['127.0.0.1:' + cmPort];
const NativeWS = globalThis.WebSocket;
s.WS = class extends NativeWS { constructor(u) { super(u.replace('wss://', 'ws://').replace('/cmsocket/', '')); } };
const auth = await s.login('tester', 'p@ss wörd', { onGuard: async ({ type }) => { ok(type === 'device', 'asked for a device code'); return '12345'; } });
ok(seenPassword === 'p@ss wörd', 'password RSA-encrypted correctly');
ok(guardCode === '12345', 'guard code delivered');
ok(auth.refreshToken === 'REFRESH.TOKEN', 'refresh token returned after polling');
ok(logonSeen && logonSeen.access_token === 'REFRESH.TOKEN' && logonSeen.account_name === 'tester', 'logon uses the refresh token');
ok(s.cm.sessionId === 777 && s.loggedOn, 'session id learned from logon response inside a Multi');
const app = await s.appInfo(324510);
ok(app.name === 'Boundless' && app.depots.length === 1 && app.depots[0].os === 'macos' && app.depots[0].manifests.public.gid === '7000000000000000001', 'app info parsed (depots, manifests)');
ok(app.branches.public.buildid === '1234' && app.branches.beta.pwd === true, 'branches parsed');
const man = await s.manifest(324510, 324512, '7000000000000000001');
ok(man.files.length === 3 && man.files[0].name.startsWith('Boundless.app/Contents/Info.plist'), 'manifest parsed with decrypted names');
const exe = man.files.find(f => f.name.endsWith('MacOS/Boundless'));
const bytes = await s.file(324510, 324512, exe);
ok(Buffer.compare(Buffer.from(bytes), vzData) === 0, 'vzip chunk downloaded, decrypted, decompressed, verified');
const plist = await s.file(324510, 324512, man.files.find(f => f.name.endsWith('Info.plist')));
ok(Buffer.compare(Buffer.from(plist), small) === 0, 'zip chunk downloaded and verified');
s.logout();
// ---- session + tools on top of the same fake servers
const SS = await import('../src/steam/session.js');
const { makeAssetTools } = await import('../src/steam/assettools.js');
SS.hooks.make = () => { const c = new Steam({ net, log: () => {} }); c.cmList = async () => ['127.0.0.1:' + cmPort]; c.WS = s.WS; return c; };
await SS.signIn('tester', 'p@ss wörd', async () => '12345');
ok(SS.S.signedIn && SS.S.remembered.refreshToken === 'REFRESH.TOKEN', 'session signed in and kept the refresh token');
await SS.loadApp(324510);
ok(SS.S.depotId === 324512 && SS.S.manifestId === '7000000000000000001', 'macOS depot and the branch manifest picked automatically');
await SS.fetchManifest();
ok(SS.S.manifest.files.length === 3, 'session fetched the file list');
const tl = makeAssetTools();
let r = await tl.assets({ args: '' }); ok(/2 files/.test(r.output), 'assets overview: ' + r.summary);
r = await tl.assets({ args: 'plist' }); ok(/Info\.plist/.test(r.output) && !/✓/.test(r.output.split('\n')[1]), 'assets search finds the plist (not yet downloaded)');
r = await tl.asset({ args: 'Info.plist' }); ok(/downloaded/.test(r.output) && /hello boundless/.test(r.output), 'asset fetched the plist on demand and showed its text');
r = await tl.asset({ args: 'Info.plist hex 0 32' }); ok(/68 65 6c 6c 6f/.test(r.output), 'asset hex dump');
r = await tl.assetfetch({ args: 'code' }); ok(/downloaded 1/.test(r.output), 'assetfetch code downloaded the executable: ' + r.output.split('\n')[0]);
const exeBytes = await SS.readFile('Boundless.app/Contents/MacOS/Boundless'); ok(exeBytes && exeBytes.length === vzData.length, 'executable stored on the device');
// two requests at once: the second waits for the first instead of failing with "Busy"
await SS.deleteFile('Boundless.app/Contents/Info.plist'); await SS.deleteFile('Boundless.app/Contents/MacOS/Boundless');
const both = await Promise.all([tl.asset({ args: 'Info.plist' }), tl.asset({ args: 'Boundless.app/Contents/MacOS/Boundless info' })]);
ok(both.every((x) => /downloaded/.test(x.output)), 'two asset requests at once are queued and both download'); if (!both.every((x) => /downloaded/.test(x.output))) console.log(both.map((x) => x.output.slice(0, 200)));
r = await tl.steam(); ok(/signed in as tester/.test(r.output) && /Boundless/.test(r.output), 'steam status tool');
// forget / reconnect round trip
SS.signOut(); await SS.reconnect(); ok(SS.S.signedIn, 'reconnect with the saved token (no password)');

// ---- the same flow over the HTTPS web API (no WebSocket)
SS.signOut(); await SS.forget();
await SS.setKey(324512, hexOf(depotKey));
SS.S.manifest = null; SS.S.have = {};
const toLocal = (u) => u.replace('https://api.steampowered.com', 'http://127.0.0.1:' + cdnPort);
net.request = async (url, { method = 'GET', headers, body } = {}) => { const r = await fetch(toLocal(url), { method, headers, body: method === 'POST' ? body : undefined }); const h = []; r.headers.forEach((v, k) => h.push(k + ': ' + v)); return { status: r.status, data: new Uint8Array(await r.arrayBuffer()), headers: h.join('\r\n') }; };
SS.hooks.make = () => new SteamWeb({ net, log: () => {} });
await SS.signIn('tester', 'p@ss wörd', async ({ type }) => '54321');
ok(webSeen.pw === 'p@ss wörd' && webSeen.code === '54321' && SS.S.signedIn, 'web route: password RSA-encrypted, guard code sent, signed in');
ok(/okhttp/.test(webSeen.ua), 'web route: signs in as the Steam mobile app (so access tokens can be generated)');
SS.setTarget({ appId: 324510, depotId: 324512, manifestId: '7000000000000000001' });
await SS.fetchManifest({ force: true });
ok(SS.S.manifest.files.length === 3, 'web route: manifest via request code and CDN, names decrypted with the pasted key');
ok(webSeen.tokenUsed.every(Boolean) && webSeen.tokenUsed.length >= 2, 'web route: access token attached to content-server calls');
const r2 = await makeAssetTools().asset({ args: 'Info.plist' });
ok(/hello boundless/.test(r2.output), 'web route: file downloaded and decrypted');
const bad = await SS.setKey(324512, 'zz').then(() => SS.fetchManifest({ force: true })).then(() => 'no error', (e) => e.message);
ok(/64 hex/.test(bad), 'web route: a malformed depot key is rejected clearly');

// ---- hand-over from the steamcommunity.com helper (same CM client produced the app info and key)
const { sharedSet, BRIDGE_KEY } = await import('../src/steam/shared.js');
await sharedSet(BRIDGE_KEY, { at: Date.now(), account: 'tester', app, keys: { 324512: hexOf(await s.depotKey(324510, 324512)) }, refused: {} });
SS.S.keys = {}; SS.S.app = null; SS.S.depotId = 0;
ok(await SS.importBridge(), 'helper hand-over read from shared storage');
ok(SS.S.keys[324512] === hexOf(depotKey) && SS.S.depotId === 324512 && SS.S.manifestId === '7000000000000000001', 'hand-over fills the key, depot and manifest');
wss.close(); cdn.close();
setTimeout(() => process.exit(process.exitCode || 0), 100);
