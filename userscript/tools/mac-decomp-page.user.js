// ==UserScript==
// @name         Mac Decomp page helper (for several agents)
// @namespace    mac-decomp-arena-page
// @version      1.1.0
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
    fetch: async ({ url, method = 'GET', headers = {}, body = null }) => {
      const h = { ...headers }; if (T.deployment) { h['x-arena-web-deployment'] = T.deployment; h['x-deployment-id'] = T.deployment; }
      const r = await ofetch.call(window, url, { method, headers: h, body, credentials: 'include' });
      const ra = r.headers.get('retry-after');
      return { status: r.status, text: await r.text(), retryAfter: ra ? Number(ra) : null };
    },
  };
  document.addEventListener('dc-page-req', async (e) => {
    let req; try { req = JSON.parse(e.detail); } catch { return; }
    let out;
    try { out = { id: req.id, ok: true, result: await ops[req.op](req.args || {}) }; } catch (err) { out = { id: req.id, ok: false, error: String(err?.message || err) }; }
    document.dispatchEvent(new CustomEvent('dc-page-res', { detail: JSON.stringify(out) }));
  });
})();
