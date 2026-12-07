// Extra agents as Arena chats that are never drawn: the workspace page sends each agent's messages and reads its
// replies through Arena's own chat requests (POST /api/chat/<id>/input, GET /api/chat/<id>), runs the tool blocks
// in the shared engine as that agent, and sends the results back. Only the lead's chat is on screen.
//
// Arena wants a reCAPTCHA token with every message, which only its own page code can make; the page helper
// userscript (tools/mac-decomp-page.user.js) answers token and request calls over DOM events.
import { wrap } from './profiler.js';
import { AG, saveAgents, takeInbox } from './agents.js';

// ---------------------------------------------------------------- the page helper
let reqSeq = 0; const waiting = new Map();
if (typeof document !== 'undefined') document.addEventListener('dc-page-res', (e) => { let r; try { r = JSON.parse(e.detail); } catch { return; } const w = waiting.get(r.id); if (w) { waiting.delete(r.id); r.ok ? w.res(r.result) : w.rej(new Error(r.error)); } });
export function pageCall(op, args = {}, ms = 30000) {
  const id = 'r' + ++reqSeq + Date.now().toString(36);
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { waiting.delete(id); rej(new Error(op === 'ping' ? 'the page helper script is not installed or not running' : `the page helper did not answer (${op})`)); }, ms);
    waiting.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
    document.dispatchEvent(new CustomEvent('dc-page-req', { detail: JSON.stringify({ id, op, args }) }));
  });
}
export const helperReady = () => pageCall('ping', {}, 2500).then(() => true, () => false);

// ---------------------------------------------------------------- Arena's quotas
// Arena limits each kind of request separately and says so in its response headers (ratelimit-limit / -remaining /
// -reset). From the recordings: a full chat read 200 an hour, the newest-message check 1200 an hour, a check-in
// answer 200 an hour, a send 60 a minute. The user's own browsing and Arena's page share these, so the agents plan
// on half of what is left (less after a 429), spread evenly over the time to the reset, one request at a time for
// ALL agents together. Live updates (/events) carry no quota header and are how a finished reply is noticed.
const ROUTES = {
  chat: { name: 'chat read', limit: 200, window: 3600e3 },
  leaf: { name: 'newest-message check', limit: 1200, window: 3600e3 },
  input: { name: 'send', limit: 60, window: 60e3 },
  review: { name: 'check-in answer', limit: 200, window: 3600e3 },
  prewarm: { name: 'prewarm', limit: 300, window: 300e3 },
  create: { name: 'new chat', limit: 20, window: 3600e3 },
  events: { name: 'live updates', limit: Infinity, window: 60e3 },
  other: { name: 'request', limit: 100, window: 300e3 },
};
const routeOf = (url) => /\/workspace\/latest/.test(url) ? 'leaf' : /\/api\/chat\/[^/?]+\?/.test(url) ? 'chat' : /\/input$/.test(url) ? 'input' : /\/events$/.test(url) ? 'events' : /review-feedback/.test(url) ? 'review' : /prewarm/.test(url) ? 'prewarm' : /create-chat/.test(url) ? 'create' : 'other';
/**
 * What Arena has said per kind of request. Arena runs several limits at once per route (e.g. chat reads: 30 a
 * minute, 200 and 600 over longer windows) and its headers show whichever is nearest — so every window seen is kept
 * ({limit: {remaining, reset}}) and the slowest pace among them wins.
 */
export const QUOTA = {};
/** After a 429: no request of that kind until then. */
export const HOLD = {};
/**
 * The fastest the agents may make each kind of request, all agents together, whatever the headers say. Arena's page
 * itself reads chats, checks and polls on the same limits; these leave it most of each one.
 */
export const CEILING = { chat: 15e3, leaf: 5e3, input: 3e3, review: 20e3, prewarm: 30e3, create: 60e3, events: 0, other: 10e3 };
export const BUDGET = {
  share: 0.5, last: {}, shareAt: 0,
  interval(route) {
    const R = ROUTES[route] || ROUTES.other; const now = Date.now();
    let gap = CEILING[route] ?? CEILING.other;
    if (R.limit === Infinity) return gap;
    let known = false;
    for (const b of Object.values(QUOTA[route] || {})) {
      if (b.reset <= now) continue; known = true;
      const usable = Math.floor((b.remaining - 3) * this.share);
      gap = Math.max(gap, usable <= 0 ? b.reset - now + 1000 : (b.reset - now) / usable);
    }
    if (!known) gap = Math.max(gap, R.window / Math.max(1, R.limit * this.share));
    return gap;
  },
  can(route) { this.recover(); return (HOLD[route] || 0) <= Date.now() && Date.now() - (this.last[route] || 0) >= this.interval(route); },
  take(route) { this.last[route] = Date.now(); for (const b of Object.values(QUOTA[route] || {})) if (b.reset > Date.now()) b.remaining = Math.max(0, b.remaining - 1); },
  hit(route, retryAfter) { HOLD[route] = Date.now() + Math.max(60, retryAfter || 120) * 1000; this.share = Math.max(0.1, this.share / 2); this.shareAt = Date.now(); },
  recover() { if (this.share < 0.5 && Date.now() - this.shareAt > 600e3) { this.share = Math.min(0.5, this.share * 1.5); this.shareAt = Date.now(); } },
  /** For the Agents screen: the tightest window per kind. */
  report() {
    const out = [];
    for (const [r, bs] of Object.entries(QUOTA)) {
      const live = Object.values(bs).filter((b) => b.reset > Date.now()); if (!live.length) continue;
      const tight = live.sort((x, y) => x.remaining / Math.max(1, x.limit) - y.remaining / Math.max(1, y.limit))[0];
      out.push({ route: r, name: (ROUTES[r] || ROUTES.other).name, remaining: tight.remaining, limit: tight.limit, reset: tight.reset, held: (HOLD[r] || 0) > Date.now(), every: Math.round(this.interval(r) / 1000) });
    }
    return out;
  },
};
/** The runner's own requests, newest last (route, status, ms, size), for the Agents screen and diagnostics. */
export const NETLOG = [];

// ---------------------------------------------------------------- Arena's chat requests
export const uuid7 = (now = Date.now()) => {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  let t = now; for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};
class HttpError extends Error { constructor(status, text, retryAfter) { super(`Arena answered HTTP ${status}${text ? ': ' + String(text).slice(0, 160) : ''}`); this.status = status; this.retryAfter = retryAfter; } }
async function api(url, { method = 'GET', body = null, headers = {} } = {}) {
  const route = routeOf(url);
  if ((HOLD[route] || 0) > Date.now()) { const e = new HttpError(429, `holding off ${ROUTES[route].name} requests until ${new Date(HOLD[route]).toTimeString().slice(0, 5)}`); e.route = route; e.held = true; throw e; }
  BUDGET.take(route); const t0 = Date.now();
  const r = await pageCall('fetch', { url, method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : null }, route === 'events' ? 120000 : 60000);
  NETLOG.push({ t: t0, route, status: r.status, ms: Date.now() - t0, size: (r.text || '').length }); if (NETLOG.length > 200) NETLOG.shift();
  if (r.rl && r.rl.remaining != null && r.rl.reset && r.rl.limit) { const bs = (QUOTA[route] ||= {}); bs[r.rl.limit] = { limit: r.rl.limit, remaining: r.rl.remaining, reset: r.rl.reset * 1000, at: Date.now() }; }
  if (r.status === 429) { BUDGET.hit(route, r.retryAfter); const e = new HttpError(429, `too many ${ROUTES[route].name} requests; holding off until ${new Date(HOLD[route]).toTimeString().slice(0, 5)}`, r.retryAfter); e.route = route; throw e; }
  if (r.status >= 300 || r.status === 0) throw new HttpError(r.status, r.text, r.retryAfter);
  if (route === 'events') return r;
  try { return JSON.parse(r.text || '{}'); } catch { return {}; }
}

/**
 * Which end of a chat Arena's first page holds, learned once from a chat with more than one page:
 * 'newest' (only page 1 is ever needed) or 'oldest' (the newest page is found from the last cursor).
 */
export const ORDER = { get first() { try { return localStorage.getItem('dc:arenaPageOrder') || null; } catch { return null; } }, set first(v) { try { localStorage.setItem('dc:arenaPageOrder', v); } catch {} } };
/**
 * The chat's newest messages, in order, for one request in the usual case. `hint` is {cursor} of the page that held
 * the newest messages last time (chats whose first page is the oldest). Returns {messages, pages, cursor}.
 */
export async function readChat(chatId, hint = null) {
  const base = `/api/chat/${chatId}?recoverRun=false`;
  if (ORDER.first === 'oldest' && hint?.cursor) {
    // start from the page that was newest last time and walk forward to the end
    let page = await api(base + '&cursor=' + encodeURIComponent(hint.cursor)); let cursor = hint.cursor; const pages = [page.messages || []]; let n = 1;
    while (page.pagination?.hasMore && page.pagination.cursor && n < 6) { cursor = page.pagination.cursor; page = await api(base + '&cursor=' + encodeURIComponent(cursor)); pages.push(page.messages || []); n++; }
    return { ...page, messages: pages.flat(), pages: n, cursor };
  }
  const first = await api(base);
  if (!first.pagination?.hasMore || ORDER.first === 'newest') return { ...first, messages: first.messages || [], pages: 1, cursor: null };
  // more than one page and the order isn't known yet (or no hint): one more page tells which way they run
  const second = await api(base + '&cursor=' + encodeURIComponent(first.pagination.cursor));
  const a = first.messages || [], b = second.messages || [];
  // the first page holds the newest messages unless the second page has a newer one (an empty page says nothing)
  const maxId = (ms) => ms.reduce((x, m) => (m.id > x ? m.id : x), '');
  if (!b.length || !a.length || maxId(b) <= maxId(a)) { if (b.length && a.length) ORDER.first = 'newest'; return { ...first, messages: [...b.filter((m) => !a.some((x) => x.id === m.id)), ...a], pages: 2, cursor: null }; }
  ORDER.first = 'oldest';
  let page = second, cursor = first.pagination.cursor; const pages = [a, b]; let n = 2;
  while (page.pagination?.hasMore && page.pagination.cursor && n < 40) { cursor = page.pagination.cursor; page = await api(base + '&cursor=' + encodeURIComponent(cursor)); pages.push(page.messages || []); n++; }
  return { ...page, messages: pages.flat(), pages: n, cursor };
}
/** The newest message's id: the cheap check. */
export async function newestId(chatId) { const j = await api(`/api/chat/${chatId}/workspace/latest?includeManifest=true`); return j.leafMessageId || null; }
/**
 * Arena's live updates are a server-sent-event stream of chat chunks in the AI SDK's UI message format
 * ({"type":"start","messageId"}, "text-start"/"text-delta"/"text-end" with an "id", "finish", "error"), possibly
 * wrapped in an envelope. `feed` folds a stream's text into `st` ({msgs: {id: {parts: {}, order: [], done}}, cur})
 * across several listens, so the newest assistant reply can be rebuilt without reading the chat.
 */
export const feedStream = wrap('runner.feedStream', function feedStream(st, text) {
  st.msgs ||= {}; st.events = (st.events || 0);
  const msg = (id) => (st.msgs[id] ||= { parts: {}, order: [], done: false, at: Date.now() });
  // one AI SDK chunk ({type, …}); `meta` carries the record's sequence number
  const chunk = (o) => {
    if (!o || !o.type) return;
    st.events++; st.types ||= {}; st.types[o.type] = (st.types[o.type] || 0) + 1;
    if (o.type === 'data-agent-dispatch' || o.type === 'start') st.runAt = Date.now(); // a run began
    if (o.type === 'start' && o.messageId) { st.cur = o.messageId; msg(o.messageId); return; }
    const id = o.messageId || st.cur; if (!id) return;
    const M = msg(id);
    if (o.type === 'text-start') { if (M.parts[o.id] == null) { M.parts[o.id] = ''; M.order.push(o.id); } }
    else if (o.type === 'text-delta') { const k = o.id ?? '_'; if (M.parts[k] == null) { M.parts[k] = ''; M.order.push(k); } M.parts[k] += o.delta ?? o.textDelta ?? ''; }
    else if (o.type === 'text') { const k = o.id ?? '_t' + M.order.length; M.parts[k] = o.text || ''; if (!M.order.includes(k)) M.order.push(k); }
    else if (o.type === 'finish' || o.type === 'finish-message') { M.done = true; const md = o.messageMetadata || {}; if (md.requiresReview) M.review = true; if (md.nodeId) M.nodeId = md.nodeId; }
    else if (o.type === 'error' || o.type === 'abort') { M.done = true; M.error = o.errorText || o.error || o.type; }
  };
  const unwrap = (o) => { for (let i = 0; i < 4 && o && typeof o === 'object' && !o.type; i++) o = o.data || o.chunk || o.payload || o.part || null; return o; };
  for (const line of String(text || '').split('\n')) {
    const m = /^data:\s?(.*)$/.exec(line); if (!m) continue;
    if (m[1].trim() === '[DONE]') { if (st.cur && st.msgs[st.cur]) st.msgs[st.cur].ended = true; continue; }
    let o; try { o = JSON.parse(m[1]); } catch { continue; }
    if (Array.isArray(o?.records)) {
      // Arena's stream: batches of records; each body is JSON text {"data": <AI SDK chunk>, "id"}; a header
      // ["trigger-control","turn-complete"] ends the turn
      for (const r of o.records) {
        if (r.seq_num != null) st.seq = Math.max(st.seq || 0, r.seq_num);
        if ((r.headers || []).some((h) => h[0] === 'trigger-control' && h[1] === 'turn-complete')) { st.turns = (st.turns || 0) + 1; if (st.cur && st.msgs[st.cur]) st.msgs[st.cur].ended = true; }
        if (typeof r.body === 'string' && r.body.startsWith('{')) { try { chunk(unwrap(JSON.parse(r.body))); } catch {} }
      }
      continue;
    }
    chunk(unwrap(o));
  }
  return st;
});
/** The newest finished assistant reply rebuilt from the stream: {id, text} or null. */
export function streamedReply(st, since = 0) {
  const ids = Object.keys(st?.msgs || {}).filter((k) => st.msgs[k].at >= since); if (!ids.length) return null;
  const id = ids.sort().pop(); const M = st.msgs[id];
  if (!M.done || M.error) return null;
  const text = M.order.map((k) => M.parts[k]).join('\n\n');
  return text.trim() ? { id: M.nodeId || id, text, review: !!M.review } : null;
}
/** A short fingerprint of a reply's text, so a reply handled from the live updates isn't run again from a read. */
export const textKey = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length + ':' + x.slice(0, 120) + '|' + x.slice(-120); };
/**
 * Wait on the chat's live updates (up to `seconds`), as an open chat does. Resolves when Arena ends the stream:
 * {early: true} when it ended well before the timeout (usually a finished run), the events seen and the last event id.
 */
export async function listen(chatId, lastEventId, seconds = 40) {
  const t0 = Date.now(); const url = `/api/chat/${chatId}/events`;
  const headers = { accept: 'text/event-stream', 'timeout-seconds': '120', ...(lastEventId ? { 'last-event-id': String(lastEventId) } : {}) };
  let r;
  if ((HOLD.events || 0) > Date.now()) { const e = new HttpError(429, 'holding off live updates'); e.route = 'events'; e.held = true; throw e; }
  try {
    // the helper reads the stream as it comes and stops at the end of a turn (or after `seconds`)
    r = await pageCall('stream', { url, headers, until: ['turn-complete', 'data: [DONE]'], maxMs: seconds * 1000 }, (seconds + 15) * 1000);
  } catch (e) {
    if (/stream|not a function|did not answer/.test(e.message || '')) throw new Error('update the page helper script (1.4 or later) to get replies from the live updates');
    throw e;
  }
  NETLOG.push({ t: t0, route: 'events', status: r.status, ms: Date.now() - t0, size: (r.text || '').length, ended: r.ended }); if (NETLOG.length > 200) NETLOG.shift();
  if (r.status === 429) { BUDGET.hit('events', 60); const e = new HttpError(429, 'too many live-updates requests'); e.route = 'events'; throw e; }
  const text = String(r.text || ''); const ids = [...text.matchAll(/^id:\s*(\d+)/gm)].map((m) => m[1]); // "id: 760,2,83": the first number is the record's sequence
  const ms = Date.now() - t0;
  return { ms, text, ended: r.ended, early: r.ended === 'turn-complete' || r.ended === 'data: [DONE]' || r.ended === 'closed', events: (text.match(/^data:/gm) || []).length, lastId: ids[ids.length - 1] || null, finished: /turn-complete|"type":"finish"/.test(text) };
}
export async function sendText(chatId, text, { lastUserMessageId = null, first = false } = {}) {
  const info = await pageCall('ping', {}, 3000);
  if (Date.now() - (PREWARMED[chatId] || 0) > 300e3 && BUDGET.can('prewarm')) { PREWARMED[chatId] = Date.now(); try { await api(`/api/chat/${chatId}/prewarm`, { method: 'POST' }); } catch (e) { if (e.status === 429) throw e; } } // as the page does before a message
  const { token } = await pageCall('token', { action: 'chat_submit' }, 30000);
  const id = uuid7();
  const meta = info.meta || {};
  const body = { payload: { metadata: { timezone: meta.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone, ...(meta.arenaVisitId ? { arenaVisitId: meta.arenaVisitId } : {}), clientPlatform: 'web', submissionSource: 'chat_input', ...(meta.cx ? { cx: meta.cx } : {}), moveOnSend: true, recaptchaV3Token: token, timingInputId: id },
    message: { parts: [{ type: 'text', text }], id, role: 'user', metadata: lastUserMessageId ? { lastUserMessageId } : {} },
    chatId: `agent-runner:${chatId}`, trigger: 'submit-message', messageId: id }, kind: 'message' };
  // Arena wants a part id with every message (a UUID; the page sends a new one each time)
  await api(`/api/chat/${chatId}/input`, { method: 'POST', body, headers: { 'x-part-id': crypto.randomUUID ? crypto.randomUUID() : uuid7() } });
  return id;
}
const PREWARMED = {};
/**
 * A new Agent chat, as Arena's home page starts one: POST /nextjs-api/stream/create-chat with the first message and a
 * token for 'agentic_chat_submit'; Arena answers with the chat's id. Returns {chatId, messageId}.
 */
export async function createChat(text) {
  const info = await pageCall('ping', {}, 3000);
  const meta = info.meta || {};
  if (BUDGET.can('prewarm')) { try { await api('/api/chat/prewarm', { method: 'POST' }); } catch {} }
  const { token } = await pageCall('token', { action: 'agentic_chat_submit' }, 30000);
  const id = uuid7();
  const j = await api('/nextjs-api/stream/create-chat', { method: 'POST', headers: { 'x-agent-browser-attempt-id': uuid7() },
    body: { message: { id, role: 'user', parts: [{ type: 'text', text }] }, recaptchaV3Token: token, ...(meta.cx ? { cx: meta.cx } : {}), clientPlatform: 'web', timezone: meta.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone } });
  if (!j.id) throw new Error('Arena did not return the new chat’s id');
  return { chatId: j.id, messageId: id };
}
/** Stop the chat's current run, as Arena's own stop button does: a 'stop' input on the same endpoint as messages. */
export async function stopRun(chatId) {
  await api(`/api/chat/${chatId}/input`, { method: 'POST', body: { kind: 'stop' }, headers: { 'x-part-id': crypto.randomUUID ? crypto.randomUUID() : uuid7() } });
}
/** Set a chat's title in Arena's history (the sidebar), as its Rename menu does. */
export async function renameChat(chatId, title) {
  await api(`/api/history/agentic/${chatId}`, { method: 'PATCH', body: { title } });
}
export const RESUME_MSG = '**Resumed.** The user paused you and stopped your last reply part-way; anything in it did not run. Carry on from where you were (re-send any tool block you still need).';
/** Arena asks for a check-in on some replies ("was this task successful?"); answer "keep working" so the chat goes on. */
export async function keepWorking(chatId, nodeId) {
  const { token } = await pageCall('token', { action: 'review_feedback' }, 30000);
  await api(`/api/chat/${chatId}/review-feedback`, { method: 'POST', body: { sessionNodeId: nodeId, recaptchaV3Token: token, action: 'edit' } });
}
export const replyText = (m) => (m?.parts || []).filter((p) => p.type === 'text').map((p) => p.text).join('\n\n');
// finished when Arena has stamped it complete; tool steps inside an Agent reply never read "done", so only the text
// and reasoning parts are checked for still streaming
export const replyDone = (m) => m && m.role === 'assistant' && !m.metadata?.pending && !!m.metadata?.timing?.completedAt && (m.parts || []).every((p) => !(p.type === 'text' || p.type === 'reasoning') || p.state !== 'streaming');
/** ```lang … ``` blocks in a reply's markdown. */
export function fences(md) { const out = []; const re = /(^|\n)(`{3,}|~{3,})[ \t]*([\w+-]*)[^\n]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/g; let m; while ((m = re.exec(md))) out.push({ lang: m[3] || '', text: m[4] }); return out; }

// ---------------------------------------------------------------- the runner
/**
 * One scheduler for all extra agents. Every tick it:
 *   - keeps one live-updates listener open per agent that is waiting for a reply (free);
 *   - spends at most one newest-message check and one chat read, given to the agent that most needs it;
 *   - never polls an agent that is waiting on the user (it has nothing to say until it is sent something).
 * A chat is read when a listener ended early (a run finished), when its newest message changed, or after a
 * growing wait (30 s, 1, 2, 4 min) as a fallback. Tool blocks run in the shared engine as that agent.
 *
 * deps: {runCmd(agentId, cmd), results(agentId, list, pager), parse(text), isDc(text, lang), brief(agent),
 *        nudge(n), onChange()}
 */
/**
 * Arena's check-ins ("was this task successful?"): answered only when it turns out to be needed. A message is sent
 * without answering; if the agent's next run doesn't start, the check-in is answered then and from then on always.
 */
export const REVIEW = {
  get mode() { try { return localStorage.getItem('dc:arenaReview') || 'lazy'; } catch { return 'lazy'; } },
  set mode(v) { try { localStorage.setItem('dc:arenaReview', v); } catch {} },
  answered: 0, skipped: 0,
};
/** How replies were picked up this session: from the live updates, or by reading the chat. */
export const STATS = { streamed: 0, reads: 0 };
export function makeRunner(deps) {
  const R = { busy: new Set(), listening: new Set(), untitled: new Set(), helper: null, helperAt: 0, pagers: {} };
  const set = (a, st) => { a.status = { ...(a.status || {}), ...st, at: Date.now() }; saveAgents(); deps.onChange?.(); };
  const touch = (a) => { if (a.status) a.status.at = Date.now(); };
  // fallback reads: soon at first; once the live updates have delivered replies, rarely (they're the safety net)
  const waitFor = (a) => (STATS.streamed > 0 && STATS.streamed >= STATS.reads ? 300e3 : Math.min(240e3, 30e3 * 2 ** Math.min(3, a.slowReads || 0)));
  const fail = (a, e) => {
    const lim = e.status === 429;
    if (!e.held) a.fails = (a.fails || 0) + 1;
    a.backoffUntil = Date.now() + (lim ? Math.max(60e3, (HOLD[e.route] || 0) - Date.now()) : Math.min(5 * 60e3, 15000 * 2 ** Math.min(4, a.fails || 0)));
    set(a, { state: lim ? 'limit' : 'error', err: e.message, current: lim ? e.message : e.message.slice(0, 100) });
  };

  /** Keep a listener on an agent that is waiting for its reply; when Arena ends the stream early, read soon. */
  function listenOn(a) {
    if (R.listening.has(a.id) || !a.chatId || (HOLD.events || 0) > Date.now() || Date.now() - (a.listenAt || 0) < (a.quickEnds >= 3 ? 60e3 : 8e3)) return;
    R.listening.add(a.id); a.listenAt = Date.now();
    listen(a.chatId, a.lastEventId, 45).then((ev) => {
      if (ev.lastId) a.lastEventId = ev.lastId;
      a.sx = feedStream(a.sx || {}, ev.text);
      const got = streamedReply(a.sx, (a.sentAt || 0) - 5000);
      if (got && got.id !== a.handled && got.id !== a.streamed?.id) { a.streamed = got; STATS.streamed++; }
      a.quickEnds = ev.ms < 2000 && !ev.events ? (a.quickEnds || 0) + 1 : 0; // an empty stream that ends at once: don't hammer it
      // the stream ended (a run finished) but no complete reply could be rebuilt from it: worth a read
      if ((ev.early || ev.finished) && !a.streamed) a.signal = true;
      a.seen = { ...(a.seen || {}), live: `${ev.events} update${ev.events === 1 ? '' : 's'} in ${Math.round(ev.ms / 1000)} s (${ev.ended}); reply ${got ? 'rebuilt' : 'not complete'} (${a.sx.events} chunks so far, seq ${a.sx.seq ?? '?'})` };
    }).catch((e) => { a.seen = { ...(a.seen || {}), live: 'live updates failed: ' + (e.message || e) }; if (e.status === 429 || e.status === 404 || /page helper/.test(e.message || '')) a.quickEnds = 3; }).finally(() => R.listening.delete(a.id));
  }

  /** Read the chat and act on it: run a finished reply's tool blocks and send the results, or a nudge. */
  async function readAndAct(a) {
    R.busy.add(a.id);
    try {
      // the reply came in on the live updates: act on it without reading the chat
      if (a.streamed && a.streamed.id !== a.handled) {
        const got = a.streamed; a.streamed = null; a.signal = false; a.slowReads = 0;
        a.seen = { ...(a.seen || {}), at: Date.now(), last: `assistant ${got.id.slice(-6)} finished (from live updates)`, blocks: fences(got.text).filter((b) => deps.isDc(b.text, b.lang)).length, handled: a.handled ? a.handled.slice(-6) : null };
        return await act(a, { id: got.id, text: got.text, review: got.review, fromStream: true });
      }
      STATS.reads++;
      const chat = await readChat(a.chatId, a.cursor ? { cursor: a.cursor } : null);
      a.cursor = chat.cursor || null; a.readAt = Date.now(); a.signal = false;
      if (chat.lastEventId) a.lastEventId = chat.lastEventId;
      const msgs = chat.messages || []; const last = msgs[msgs.length - 1];
      a.path = '/agent/' + a.chatId;
      a.seen = { ...(a.seen || {}), at: Date.now(), pages: chat.pages, last: last ? `${last.role} ${last.id.slice(-6)}${last.role === 'assistant' ? (replyDone(last) ? ' finished' : ' unfinished') : ''}` : 'none', handled: a.handled ? a.handled.slice(-6) : null, blocks: last && last.role === 'assistant' ? fences(replyText(last)).filter((b) => deps.isDc(b.text, b.lang)).length : null };
      if (!last) return;
      a.leaf = last.id;
      // what we just sent isn't in the chat yet: still on its way, not a reason to think the agent is done
      if (a.lastSent && Date.now() - (a.sentAt || 0) < 120e3 && !msgs.some((m) => m.id === a.lastSent)) { set(a, { state: 'thinking' }); return; }
      if (last.role === 'user' || !replyDone(last)) { a.slowReads = (a.slowReads || 0) + 1; set(a, { state: 'thinking' }); return; }
      a.slowReads = 0;
      // acted on already from the live updates (where the reply may carry another id): adopt the chat's id
      if (a.handledFromStream && a.handled !== last.id && !msgs.some((m) => m.id === a.handled) && textKey(replyText(last)) === a.handledKey) { a.handled = last.id; a.handledFromStream = false; }
      if (a.handled === last.id) { a.waiting = false; set(a, { state: 'idle', current: a.status?.current || '' }); return; }
      return await act(a, { id: last.id, text: replyText(last), review: !!last.metadata?.requiresReview });
    } finally { R.busy.delete(a.id); }
  }
  /** Run a finished reply's tool blocks and send the results (or a nudge, or notes). */
  async function act(a, { id, text, review, fromStream = false }) {
      a.handledFromStream = fromStream;
      if (review && REVIEW.mode === 'always' && BUDGET.can('review')) { try { await keepWorking(a.chatId, id); REVIEW.answered++; } catch (e) { if (e.status === 429) throw e; } }
      else if (review) { a.unreviewed = id; REVIEW.skipped++; }
      const last = { id }; a.handledKey = textKey(text);
      const blocks = fences(text).filter((b) => deps.isDc(b.text, b.lang));
      let msg;
      if (blocks.length) {
        a.nudges = 0; const out = [];
        for (const b of blocks) {
          const p = deps.parse(b.text);
          for (const e of p.errors) out.push({ tool: 'parse', args: '', error: e });
          for (const c of p.cmds) {
            set(a, { state: 'running', current: `${c.tool} ${c.args}`.trim().slice(0, 120) });
            if (a.paused) { out.push({ tool: c.tool, args: c.args, error: 'not run: the user paused you' }); continue; }
            if (c.tool === 'more') { const pg = (R.pagers[a.id] ||= []).shift(); out.push({ tool: 'more', args: '', output: pg ? `(continued from: ${pg.tool})\n` + pg.rest : 'Nothing more is waiting.' }); continue; }
            try { const r = await deps.runCmd(a.id, c); out.push({ tool: c.tool, args: c.args, output: r.output, summary: r.summary }); } catch (e) { out.push({ tool: c.tool, args: c.args, error: String(e.message || e) }); }
          }
        }
        const notes = takeInbox(a.id); if (notes) out.unshift({ tool: 'messages', args: '', output: notes });
        msg = deps.results(a.id, out, (R.pagers[a.id] ||= []));
        a.round = (a.round || 0) + 1;
      } else {
        const notes = takeInbox(a.id);
        if (notes) msg = notes;
        else if ((a.nudges || 0) < 5) { a.nudges = (a.nudges || 0) + 1; msg = deps.nudge(a.nudges); }
        else { a.handled = last.id; a.waiting = false; saveAgents(); set(a, { state: 'idle', current: 'replied without a tool block five times; waiting for you' }); return; }
      }
      a.pending = { msg, reply: last.id }; saveAgents();
      await sendPending(a);
  }
  /** Send what is ready (results, a nudge, notes), when the send allowance permits; kept until it goes. */
  async function sendPending(a) {
    if (!a.pending) return;
    if (a.paused) { set(a, { state: 'paused', current: 'results kept; they go when you resume' }); return; }
    if (!BUDGET.can('input')) { set(a, { state: 'limit', current: 'results ready; waiting for Arena’s send allowance' }); return; }
    set(a, { state: 'sending', current: 'sending' });
    try { a.lastSent = await sendText(a.chatId, a.pending.msg, { lastUserMessageId: a.lastSent }); }
    catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 429 && !a.pending.reviewed && a.pending.reply && BUDGET.can('review')) { a.pending.reviewed = true; try { await keepWorking(a.chatId, a.pending.reply); REVIEW.answered++; REVIEW.mode = 'always'; a.unreviewed = null; } catch {} a.lastSent = await sendText(a.chatId, a.pending.msg, { lastUserMessageId: a.lastSent }); }
      else throw e;
    }
    if (a.pending.reply) a.handled = a.pending.reply;
    a.pending = null; a.streamed = null; if (a.sx) { for (const k of Object.keys(a.sx.msgs || {})) if (k <= (a.handled || '')) delete a.sx.msgs[k]; }
    a.sentAt = Date.now(); a.waiting = true; a.slowReads = 0; a.signal = false; a.err = null; a.fails = 0; saveAgents();
    set(a, { state: 'thinking', current: '', round: a.round || 0, err: null });
  }

  /** Pause an agent: stop the run Arena is doing for it (if it is mid-reply), and hold anything it would send. */
  R.pause = async (a) => {
    a.paused = true; saveAgents();
    if (!a.chatId || !a.waiting || a.pending) { set(a, { state: 'paused', current: a.pending ? 'results kept; they go when you resume' : '' }); return true; }
    try { await stopRun(a.chatId); a.stopped = true; a.streamed = null; set(a, { state: 'paused', current: 'stopped its reply in Arena' }); return true; }
    catch (e) { set(a, { state: 'paused', current: 'paused, but Arena did not stop its reply: ' + (e.message || e).slice(0, 80) }); return false; }
  };
  /** Resume: a stopped agent is told it was stopped and carries on; anything held is sent. */
  R.resume = (a) => {
    a.paused = false;
    if (a.stopped) { a.stopped = false; a.streamed = null; a.signal = false; if (!a.pending) { a.pending = { msg: RESUME_MSG, reply: null }; a.waiting = false; } }
    a.backoffUntil = 0; saveAgents(); set(a, { state: a.pending ? 'sending' : 'thinking', current: '' });
  };
  /** Its name first in the chat's title, so it is easy to find in Arena's history. */
  R.titleOf = (a) => `${a.name} · DC${a.role === 'lead' ? '' : ' agent'}`;

  R.tick = async (agents) => {
    if (!agents.length) return;
    if (Date.now() - R.helperAt > 60000 || !R.helper) { if (R.checking) return; R.checking = true; try { R.helper = await helperReady(); R.helperAt = Date.now(); } finally { R.checking = false; } }
    if (!R.helper) { for (const a of agents) if (a.status?.state !== 'nohelper') set(a, { state: 'nohelper', current: 'install the page helper script' }); return; }
    const now = Date.now(); const jobs = [];
    for (const a of agents) if (a.chatId && a.waiting === undefined) a.waiting = true; // agents from before this version
    const live = agents.filter((a) => !a.paused && !R.busy.has(a.id) && !(a.backoffUntil > now));
    for (const a of agents) if (a.paused && a.status?.state !== 'paused') set(a, { state: 'paused' });
    // 1. new agents: create their chat (one per tick)
    const fresh = live.find((a) => !a.chatId);
    if (fresh && BUDGET.can('create') && BUDGET.can('input')) {
      R.busy.add(fresh.id);
      jobs.push((async () => { try { set(fresh, { state: 'starting', current: 'opening a new Agent chat' }); const made = await createChat(deps.brief(fresh)); fresh.chatId = made.chatId; fresh.lastSent = made.messageId; fresh.sentAt = Date.now(); fresh.waiting = true; fresh.briefed = true; fresh.readAt = Date.now(); saveAgents(); set(fresh, { state: 'thinking', current: 'reading the brief' }); } catch (e) { fail(fresh, e); } finally { R.busy.delete(fresh.id); } })());
    }
    const ready = live.filter((a) => a.chatId);
    // name its chat (one a tick; a failure is not retried this session)
    const unnamed = agents.find((a) => a.chatId && a.titled !== R.titleOf(a) && !R.untitled.has(a.id) && !R.busy.has(a.id));
    if (unnamed && BUDGET.can('other')) { const t = R.titleOf(unnamed); jobs.push(renameChat(unnamed.chatId, t).then(() => { unnamed.titled = t; saveAgents(); }).catch((e) => { R.untitled.add(unnamed.id); unnamed.seen = { ...(unnamed.seen || {}), title: 'rename failed: ' + (e.message || e) }; })); }
    // 2. anything ready to send goes first (it waited for the send allowance)
    for (const a of ready) if (a.pending && BUDGET.can('input')) { R.busy.add(a.id); jobs.push(sendPending(a).catch((e) => fail(a, e)).finally(() => R.busy.delete(a.id))); break; }
    // 3. idle agents with notes: send the notes (no reading needed)
    for (const a of ready) if (!a.waiting && !a.pending && (AG.inbox[a.id] || []).length && !R.busy.has(a.id) && BUDGET.can('input')) { a.pending = { msg: takeInbox(a.id), reply: null }; R.busy.add(a.id); jobs.push(sendPending(a).catch((e) => fail(a, e)).finally(() => R.busy.delete(a.id))); break; }
    // 4. waiting agents: listen (free), then at most one cheap check and one read for all of them
    const waiting = ready.filter((a) => a.waiting && !a.pending && !R.busy.has(a.id));
    for (const a of waiting) {
      if (!a.unreviewed || now - (a.sentAt || 0) < 90e3) continue;
      if ((a.sx?.runAt || 0) > (a.sentAt || 0)) { a.unreviewed = null; continue; } // it ran without the answer
      if (!BUDGET.can('review')) continue;
      const id = a.unreviewed; a.unreviewed = null; R.busy.add(a.id);
      jobs.push(keepWorking(a.chatId, id).then(() => { REVIEW.answered++; REVIEW.mode = 'always'; a.signal = true; set(a, { state: 'thinking', current: 'answered Arena’s check-in; the run hadn’t started without it' }); }).catch((e) => fail(a, e)).finally(() => R.busy.delete(a.id)));
    }
    for (const a of waiting) { listenOn(a); touch(a); }
    // replies that arrived on the live updates need no read: act on all of them now
    for (const a of waiting) if (a.streamed && a.streamed.id !== a.handled) { R.busy.add(a.id); jobs.push(readAndAct(a).catch((e) => fail(a, e))); }
    // once replies arrive on the live updates, the newest-message check isn't needed (reads are only the safety net)
    const streamWorks = STATS.streamed > 0;
    const due = (a) => !R.busy.has(a.id) && (a.signal || (!streamWorks && a.leafChanged) || now - (a.readAt || 0) > waitFor(a));
    const toRead = waiting.filter(due).sort((x, y) => (y.signal ? 2 : y.leafChanged ? 1 : 0) - (x.signal ? 2 : x.leafChanged ? 1 : 0) || (x.readAt || 0) - (y.readAt || 0))[0];
    if (toRead && BUDGET.can('chat')) { toRead.leafChanged = false; jobs.push(readAndAct(toRead).catch((e) => fail(toRead, e))); }
    else {
      const toCheck = waiting.filter((a) => !R.busy.has(a.id) && !a.leafBroken && !due(a)).sort((x, y) => (x.leafAt || 0) - (y.leafAt || 0))[0];
      if (toCheck && !streamWorks && BUDGET.can('leaf')) {
        toCheck.leafAt = now;
        jobs.push(newestId(toCheck.chatId).then((leaf) => { if (leaf && leaf !== toCheck.leaf) { toCheck.leafChanged = true; toCheck.leaf = leaf; } }).catch((e) => { if (e.status === 404 || e.status === 400) toCheck.leafBroken = true; else if (e.status === 429) fail(toCheck, e); }));
      }
    }
    return Promise.all(jobs);
  };
  R.report = () => BUDGET.report();
  R.stats = () => ({ ...STATS, review: REVIEW.mode, reviewAnswered: REVIEW.answered, reviewSkipped: REVIEW.skipped });
  R.netlog = () => NETLOG.slice();
  /** Everything needed to see what the runner is doing, without secrets (no tokens, no message text). */
  R.diagnostics = (agents) => JSON.stringify({ at: new Date().toISOString(), stats: { ...STATS }, share: BUDGET.share, firstPage: ORDER.first, holds: Object.fromEntries(Object.entries(HOLD).map(([k, v]) => [k, new Date(v).toISOString()])), quota: QUOTA, intervals: Object.fromEntries(Object.keys(ROUTES).map((r) => [r, Math.round(BUDGET.interval(r))])),
    agents: agents.map((a) => ({ id: a.id, name: a.name, chat: a.chatId, state: a.status?.state, current: a.status?.current, err: a.status?.err, waiting: a.waiting, pending: !!a.pending, handled: a.handled, lastSent: a.lastSent, sentAt: a.sentAt, readAt: a.readAt, listenAt: a.listenAt, lastEventId: a.lastEventId, quickEnds: a.quickEnds, signal: a.signal, streamed: a.streamed?.id || null, sx: a.sx ? { events: a.sx.events, seq: a.sx.seq, turns: a.sx.turns, types: a.sx.types, msgs: Object.fromEntries(Object.entries(a.sx.msgs || {}).map(([k, m]) => [k, { done: m.done, ended: m.ended, parts: m.order.length, chars: m.order.reduce((n, x) => n + (m.parts[x] || '').length, 0), review: m.review, nodeId: m.nodeId }])) } : null, seen: a.seen, backoffUntil: a.backoffUntil, fails: a.fails, round: a.round, nudges: a.nudges })),
    netlog: NETLOG.slice(-120).map((x) => ({ ...x, t: new Date(x.t).toISOString().slice(11, 19) })) }, null, 1);
  return R;
}
