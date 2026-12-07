// ==UserScript==
// @name         Arena network recorder (for Mac Decomp)
// @namespace    mac-decomp-arena-netcap
// @version      1.1.0
// @description  Records the requests Arena's page makes (sending a message, starting a chat, streaming the reply) so the agents can be rebuilt on them. Tap NET, Start, do the steps, Stop, Export.
// @match        https://arena.ai/*
// @match        https://www.arena.ai/*
// @run-at       document-start
// @inject-into  page
// @noframes
// @grant        none
// ==/UserScript==
(() => {
  'use strict';
  if (window.__dcNetcap) return; window.__dcNetcap = true;
  const MAX_BODY = 200000, MAX_REQ = 60000;
  const rec = { on: localStorage.getItem('dcnet:on') === '1', items: [] };
  try { rec.items = JSON.parse(localStorage.getItem('dcnet:items') || '[]'); } catch {}
  let seq = rec.items.length;
  const persist = () => { try { localStorage.setItem('dcnet:items', JSON.stringify(rec.items).slice(0, 4500000)); } catch {} draw(); };
  const skip = (u) => /\.(png|jpe?g|svg|webp|gif|woff2?|css|ico)(\?|$)|\/_next\/static\/|google-analytics|googletagmanager|sentry|posthog|segment|hotjar|clarity/i.test(u);
  const hdrs = (h) => { const o = {}; try { new Headers(h || {}).forEach((v, k) => { o[k] = /cookie|authorization|token|secret|key/i.test(k) ? v.slice(0, 12) + '…(' + v.length + ')' : v; }); } catch {} return o; };
  const bodyText = (b) => { if (b == null) return null; if (typeof b === 'string') return b.slice(0, MAX_REQ); if (b instanceof URLSearchParams) return b.toString().slice(0, MAX_REQ); if (b instanceof FormData) { const o = {}; b.forEach((v, k) => { o[k] = typeof v === 'string' ? v.slice(0, 2000) : `[file ${v.name} ${v.size}]`; }); return JSON.stringify(o); } if (b instanceof Blob) return `[blob ${b.type} ${b.size}]`; if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) return `[binary ${b.byteLength}]`; return String(b).slice(0, 2000); };
  const add = (x) => { if (!rec.on) return null; x.n = ++seq; x.t = Date.now(); x.path = location.pathname; rec.items.push(x); persist(); return x; };

  // fetch, including streamed replies
  const ofetch = window.fetch;
  window.fetch = async function (input, init = {}) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    if (!rec.on || skip(url)) return ofetch.apply(this, arguments);
    let reqBody = init.body; if (reqBody == null && input instanceof Request) { try { reqBody = await input.clone().text(); } catch {} }
    const x = add({ kind: 'fetch', method: (init.method || input?.method || 'GET').toUpperCase(), url, reqHeaders: hdrs(init.headers || input?.headers), reqBody: bodyText(reqBody) });
    try {
      const r = await ofetch.apply(this, arguments);
      if (x) {
        x.status = r.status; x.resHeaders = hdrs(r.headers); x.ms = Date.now() - x.t;
        const c = r.clone();
        // kept as it arrives, so a stream the page cuts off (live updates) still shows what it carried
        (async () => { const dec = new TextDecoder(); let s = '', chunks = 0; const t0 = Date.now(); let saved = 0;
          const keep = () => { x.res = s.slice(0, MAX_BODY); x.resLen = s.length; x.chunks = chunks; x.streamMs = Date.now() - t0; if (Date.now() - saved > 1000) { saved = Date.now(); persist(); } };
          try { const rd = c.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; chunks++; if (s.length < MAX_BODY) s += dec.decode(value, { stream: true }); keep(); } keep(); persist(); }
          catch (e) { keep(); x.resErr = String(e); persist(); } })();
      }
      return r;
    } catch (e) { if (x) { x.error = String(e); persist(); } throw e; }
  };
  // XHR
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__dc = { method: m, url: String(u) }; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) { const d = this.__dc; if (rec.on && d && !skip(d.url)) { const x = add({ kind: 'xhr', ...d, reqBody: bodyText(b) }); this.addEventListener('loadend', () => { if (!x) return; x.status = this.status; try { x.res = String(this.responseText || '').slice(0, MAX_BODY); } catch {} persist(); }); } return XS.apply(this, arguments); };
  // WebSocket and EventSource
  const OWS = window.WebSocket;
  window.WebSocket = function (url, p) { const ws = p ? new OWS(url, p) : new OWS(url); if (rec.on && !skip(String(url))) { const x = add({ kind: 'ws', url: String(url), frames: [] }); if (x) { const os = ws.send; ws.send = function (d) { if (x.frames.length < 300) x.frames.push(['out', Date.now() - x.t, bodyText(d)]); persist(); return os.apply(this, arguments); }; ws.addEventListener('message', (e) => { if (x.frames.length < 300) { x.frames.push(['in', Date.now() - x.t, typeof e.data === 'string' ? e.data.slice(0, 4000) : '[binary]']); persist(); } }); } } return ws; };
  window.WebSocket.prototype = OWS.prototype; Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  if (window.EventSource) { const OES = window.EventSource; window.EventSource = function (url, o) { const es = new OES(url, o); if (rec.on) { const x = add({ kind: 'sse', url: String(url), events: [] }); if (x) es.addEventListener('message', (e) => { if (x.events.length < 500) { x.events.push(String(e.data).slice(0, 4000)); persist(); } }); } return es; }; window.EventSource.prototype = OES.prototype; }
  // reCAPTCHA: note when the page asks for a token (not the token itself)
  const wrapG = () => { const g = window.grecaptcha; if (!g || g.__dc) return; const wrap = (o) => { if (!o?.execute || o.__dcx) return; const ex = o.execute; o.execute = function (key, opts) { add({ kind: 'recaptcha', siteKey: String(key).slice(0, 60), action: opts?.action || null }); return ex.apply(this, arguments); }; o.__dcx = true; }; wrap(g); wrap(g.enterprise); g.__dc = true; };
  setInterval(wrapG, 1000);
  // navigation markers
  const mark = (k) => add({ kind: 'nav', how: k, url: location.href });
  const PS = history.pushState, RS = history.replaceState;
  history.pushState = function () { const r = PS.apply(this, arguments); mark('push'); return r; };
  history.replaceState = function () { const r = RS.apply(this, arguments); mark('replace'); return r; };

  // the button
  let btn = null, menu = null;
  function draw() {
    if (!document.body) return;
    if (!btn) { btn = document.createElement('button'); btn.style.cssText = 'position:fixed;right:10px;bottom:150px;z-index:2147483647;padding:8px 10px;border-radius:10px;border:0;font:600 12px -apple-system,system-ui;color:#08201B'; btn.onclick = toggleMenu; }
    if (!btn.isConnected) document.body.append(btn);
    btn.style.background = rec.on ? '#F28B82' : '#43C6AC';
    btn.textContent = (rec.on ? '● REC ' : 'NET ') + rec.items.length;
  }
  function toggleMenu() {
    if (menu) { menu.remove(); menu = null; return; }
    menu = document.createElement('div');
    menu.style.cssText = 'position:fixed;right:10px;bottom:196px;z-index:2147483647;background:#151A21;border:1px solid #262E39;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;font:14px -apple-system,system-ui;color:#E7ECF2;max-width:260px';
    const b = (t, fn) => { const x = document.createElement('button'); x.textContent = t; x.style.cssText = 'padding:10px;border-radius:9px;border:1px solid #262E39;background:#1C232C;color:#E7ECF2;font:inherit;text-align:left'; x.onclick = () => { fn(); toggleMenu(); }; return x; };
    const p = document.createElement('div'); p.style.cssText = 'font-size:12px;color:#95A1AF;line-height:1.4;padding:2px 4px'; p.textContent = 'Start, send a short message in an Agent chat that makes it use a tool or two, wait until the reply has fully finished, then Stop, Export, and attach the file in your Claude chat.';
    menu.append(p,
      b(rec.on ? 'Stop recording' : 'Start recording', () => { rec.on = !rec.on; localStorage.setItem('dcnet:on', rec.on ? '1' : '0'); if (rec.on) mark('start'); draw(); }),
      b('Export (' + rec.items.length + ')', exportIt),
      b('Clear', () => { rec.items = []; seq = 0; persist(); }));
    document.body.append(menu);
  }
  async function exportIt() {
    const text = JSON.stringify({ tool: 'arena-netcap', version: 1, at: new Date().toISOString(), ua: navigator.userAgent, items: rec.items }, null, 1);
    const name = 'arena-network-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
    const file = new File([text], name, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch {}
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  }
  document.addEventListener('DOMContentLoaded', draw); setInterval(draw, 2000);
})();
