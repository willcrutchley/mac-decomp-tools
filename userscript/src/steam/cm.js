import { gunzipSync } from 'fflate';
import { enc, dec } from './proto.js';

export const EMSG = { Multi: 1, ServiceMethod: 146, ServiceMethodResponse: 147, ServiceMethodCallFromClient: 151, ClientHeartBeat: 703, ClientLogOff: 706, ClientLogOnResponse: 751, ClientLoggedOff: 757, ClientGetDepotDecryptionKey: 5438, ClientGetDepotDecryptionKeyResponse: 5439, ClientLogon: 5514, ClientPICSProductInfoRequest: 8903, ClientPICSProductInfoResponse: 8904, ClientPICSAccessTokenRequest: 8905, ClientPICSAccessTokenResponse: 8906, ServiceMethodCallFromClientNonAuthed: 9804, ClientHello: 9805 };
export const PROTO = 0x80000000;
export const ERESULT = { OK: 1, Fail: 2, InvalidPassword: 5, AccessDenied: 15, Timeout: 16, TwoFactorCodeMismatch: 88, InvalidLoginAuthCode: 65, RateLimitExceeded: 84 };
export const eresultName = n => Object.keys(ERESULT).find(k => ERESULT[k] === n) || ('EResult ' + n);

// WebSocket connection to a Steam CM server speaking the protobuf framing:
//   u32 (emsg | 0x80000000), u32 header length, CMsgProtoBufHeader, body
export class CM {
  constructor({ log = () => {}, WS = globalThis.WebSocket } = {}) {
    this.log = log; this.WS = WS;
    this.ws = null; this.sessionId = 0; this.steamId = '0';
    this.jobs = new Map(); this.nextJob = 1n; this.waiters = [];
    this.heartbeat = null; this.onClose = null;
  }

  open(url, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const ws = new this.WS(url);
      ws.binaryType = 'arraybuffer';
      const timer = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch {} reject(new Error('connect timeout')); } }, timeoutMs);
      ws.onopen = () => { if (done) return; done = true; clearTimeout(timer); this.ws = ws; resolve(); };
      ws.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('websocket error')); } };
      ws.onclose = e => {
        clearTimeout(timer);
        if (!done) { done = true; reject(new Error('closed before open (code ' + (e && e.code) + ')')); return; }
        this._closed(e);
      };
      ws.onmessage = e => { try { this._packet(new Uint8Array(e.data)); } catch (err) { this.log('cm: bad packet ' + err.message); } };
    });
  }

  _closed(e) {
    this.ws = null; clearInterval(this.heartbeat);
    for (const [, j] of this.jobs) j.reject(new Error('connection closed'));
    this.jobs.clear();
    if (this.onClose) this.onClose(e);
  }
  close() { clearInterval(this.heartbeat); try { this.ws && this.ws.close(); } catch {} }

  startHeartbeat(seconds) {
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => { try { this.send(EMSG.ClientHeartBeat, 'CMsgClientHeartBeat', {}); } catch {} }, Math.max(5, seconds || 30) * 1000);
  }

  _frame(emsg, header, body) {
    const h = enc('CMsgProtoBufHeader', header);
    const out = new Uint8Array(8 + h.length + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, (emsg | PROTO) >>> 0, true); dv.setUint32(4, h.length, true);
    out.set(h, 8); out.set(body, 8 + h.length);
    return out;
  }

  send(emsg, bodyType, body, header = {}) {
    if (!this.ws) throw new Error('not connected');
    const hdr = { steamid: this.steamId, client_sessionid: this.sessionId, ...header };
    this.ws.send(this._frame(emsg, hdr, bodyType ? enc(bodyType, body) : new Uint8Array(0)));
  }

  // Send and wait for the reply carrying our job id. `many` lets a handler collect several replies.
  request(emsg, bodyType, body, respType, { header = {}, timeoutMs = 30000, until = null } = {}) {
    return new Promise((resolve, reject) => {
      const id = (this.nextJob++).toString();
      const parts = [];
      const timer = setTimeout(() => { this.jobs.delete(id); reject(new Error('timeout waiting for reply to emsg ' + emsg)); }, timeoutMs);
      this.jobs.set(id, {
        reject: e => { clearTimeout(timer); reject(e); },
        got: (h, b) => {
          const msg = respType ? dec(respType, b) : null;
          parts.push({ header: h, body: msg });
          if (until && !until(msg)) return;
          clearTimeout(timer); this.jobs.delete(id);
          resolve(until ? parts : parts[0]);
        },
      });
      try { this.send(emsg, bodyType, body, { jobid_source: id, ...header }); } catch (e) { clearTimeout(timer); this.jobs.delete(id); reject(e); }
    });
  }

  // Unified service call, e.g. service('Authentication.GetPasswordRSAPublicKey#1', 'CAuthentication_..._Request', {...}, '..._Response')
  async service(method, reqType, req, respType, { authed = true, timeoutMs } = {}) {
    const r = await this.request(authed ? EMSG.ServiceMethodCallFromClient : EMSG.ServiceMethodCallFromClientNonAuthed, reqType, req, respType, { header: { target_job_name: method }, timeoutMs });
    const eresult = r.header.eresult === undefined ? 1 : r.header.eresult;
    if (eresult !== 1) { const e = new Error(method + ' failed: ' + eresultName(eresult) + (r.header.error_message ? ' (' + r.header.error_message + ')' : '')); e.eresult = eresult; throw e; }
    return r.body;
  }

  waitFor(emsg, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const w = { emsg, resolve: m => { clearTimeout(w.timer); resolve(m); } };
      w.timer = setTimeout(() => { this.waiters = this.waiters.filter(x => x !== w); reject(new Error('timeout waiting for emsg ' + emsg)); }, timeoutMs);
      this.waiters.push(w);
    });
  }

  _packet(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const raw = dv.getUint32(0, true);
    const emsg = (raw & ~PROTO) >>> 0;
    if (!(raw & PROTO)) return; // legacy (non-protobuf) frames are not used on the websocket transport
    const hl = dv.getUint32(4, true);
    const header = dec('CMsgProtoBufHeader', buf.subarray(8, 8 + hl));
    const body = buf.subarray(8 + hl);
    if (emsg === EMSG.Multi) { this._multi(body); return; }
    this._dispatch(emsg, header, body);
  }

  _multi(body) {
    const m = dec('CMsgMulti', body);
    let data = new Uint8Array(m.message_body);
    if (m.size_unzipped) data = gunzipSync(data);
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let p = 0; p + 4 <= data.length;) {
      const len = dv.getUint32(p, true); p += 4;
      this._packet(data.subarray(p, p + len)); p += len;
    }
  }

  _dispatch(emsg, header, body) {
    if (header.client_sessionid && emsg === EMSG.ClientLogOnResponse) { this.sessionId = header.client_sessionid; this.steamId = String(header.steamid); }
    const tgt = String(header.jobid_target);
    const job = this.jobs.get(tgt);
    if (job) { try { job.got(header, body); } catch (e) { job.reject(e); } return; }
    const i = this.waiters.findIndex(w => w.emsg === emsg);
    if (i >= 0) { const [w] = this.waiters.splice(i, 1); w.resolve({ header, body }); return; }
    if (emsg === EMSG.ClientLoggedOff) this.log('steam: logged off');
  }
}
