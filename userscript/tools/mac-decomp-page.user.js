// ==UserScript==
// @name         Mac Decomp page helper (for several agents)
// @namespace    mac-decomp-arena-page
// @version      1.4.0
// @description  Lets Mac Decomp run extra agents as Arena chats without opening them: asks Arena's own page for the reCAPTCHA token each message needs, and makes the chat requests from the page. Install next to Mac Decomp for Arena.
// @match        https://arena.ai/*
// @match        https://www.arena.ai/*
// @run-at       document-start
// @inject-into  page
// @noframes
// @grant        none
// ==/UserScript==
(() => {
  'use strict';
  if (window.__dcPage) return; window.__dcPage = 1;
  // what the page itself sends, so our requests look the same: deployment header, visit id, cx, timezone
  const T = { deployment: null, meta: null, siteKey: '6LeTGMcsAAAAALuIlkVwIxaAuZA8VledA6d3Nnb0' };
  const ofetch = window.fetch;
  window.fetch = function (input, init = {}) {
    try {
      const url = typeof input === 'string' ? input : input?.url || '';
      const h = new Headers(init.headers || input?.headers || {});
      const d = h.get('x-arena-web-deployment'); if (d) T.deployment = d;
      if (/\/api\/chat\/[^/]+\/input$/.test(url) && typeof init.body === 'string') {
        const b = JSON.parse(init.body); const m = b?.payload?.metadata;
        if (m) T.meta = { ...T.meta, timezone: m.timezone, arenaVisitId: m.arenaVisitId || T.meta?.arenaVisitId, clientPlatform: m.clientPlatform, cx: m.cx || T.meta?.cx };
      }
      if (/\/stream\/create-chat$/.test(url) && typeof init.body === 'string') { const b = JSON.parse(init.body); T.meta = { ...T.meta, timezone: b.timezone, cx: b.cx || T.meta?.cx }; }
    } catch {}
    return ofetch.apply(this, arguments);
  };
  const g = () => window.grecaptcha?.enterprise || window.grecaptcha;
  const ready = () => new Promise((res, rej) => { const t0 = Date.now(); (function wait() { const x = g(); if (x?.execute) return x.ready ? x.ready(() => res(x)) : res(x); if (Date.now() - t0 > 15000) return rej(new Error('reCAPTCHA did not load on this page')); setTimeout(wait, 300); })(); });
  const ops = {
    ping: async () => ({ ok: true, version: 1, deployment: T.deployment, meta: T.meta }),
    token: async ({ action }) => { const x = await ready(); return { token: await x.execute(T.siteKey, { action }) }; },
    /**
     * Read a streaming response as it arrives and stop by itself: when any `until` text appears (Arena's
     * "turn-complete" marker), or after `maxMs`, whichever comes first. Arena keeps its live-updates stream open
     * far longer than asked, so the caller must never wait for the server to close it.
     */
    stream: async ({ url, headers = {}, until = [], maxMs = 40000 }) => {
      const h = { ...headers }; if (T.deployment) { h['x-arena-web-deployment'] = T.deployment; h['x-deployment-id'] = T.deployment; }
      const ctl = new AbortController(); const t0 = Date.now(); let text = '', hit = null;
      const timer = setTimeout(() => ctl.abort(), maxMs);
      let status = 0;
      try {
        const r = await window.fetch(url, { method: 'GET', headers: h, credentials: 'include', signal: ctl.signal });
        status = r.status;
        if (!r.ok || !r.body) { clearTimeout(timer); return { status, text: r.ok ? '' : await r.text().catch(() => ''), ended: 'error', ms: Date.now() - t0 }; }
        const rd = r.body.getReader(); const dec = new TextDecoder();
        for (;;) {
          const { done, value } = await rd.read(); if (done) { hit = 'closed'; break; }
          text += dec.decode(value, { stream: true });
          const u = until.find((x) => text.includes(x)); if (u) { hit = u; break; }
          if (text.length > 2e6) { hit = 'size'; break; }
        }
        try { ctl.abort(); } catch {}
      } catch (err) { if (!hit) hit = ctl.signal.aborted ? 'time' : 'error:' + (err?.message || err); }
      clearTimeout(timer);
      return { status, text, ended: hit || 'time', ms: Date.now() - t0 };
    },
    fetch: async ({ url, method = 'GET', headers = {}, body = null }) => {
      const h = { ...headers }; if (T.deployment) { h['x-arena-web-deployment'] = T.deployment; h['x-deployment-id'] = T.deployment; }
      // through the page's current fetch, so a network recorder sees these requests too
      const r = await window.fetch(url, { method, headers: h, body, credentials: 'include' });
      const ra = r.headers.get('retry-after');
      // Arena's quota for this route: ratelimit-limit / -remaining / -reset (epoch s); and the overall window
      const num = (k) => { const v = r.headers.get(k); return v == null ? null : Number(v); };
      const all = /remaining=(\d+),\s*reset=(\d+)/.exec(r.headers.get('ratelimit') || '');
      return { status: r.status, text: await r.text(), retryAfter: ra ? Number(ra) : null,
        rl: { limit: num('ratelimit-limit'), remaining: num('ratelimit-remaining'), reset: num('ratelimit-reset'), allRemaining: all ? Number(all[1]) : null, allReset: all ? Number(all[2]) : null } };
    },
  };
  document.addEventListener('dc-page-req', async (e) => {
    let req; try { req = JSON.parse(e.detail); } catch { return; }
    let out;
    try { out = { id: req.id, ok: true, result: await ops[req.op](req.args || {}) }; } catch (err) { out = { id: req.id, ok: false, error: String(err?.message || err) }; }
    document.dispatchEvent(new CustomEvent('dc-page-res', { detail: JSON.stringify(out) }));
  });
})();
