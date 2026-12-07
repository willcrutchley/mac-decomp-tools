// Extra agents as Arena chats that are never drawn: the workspace page sends each agent's messages and reads its
// replies through Arena's own chat requests (POST /api/chat/<id>/input, GET /api/chat/<id>), runs the tool blocks
// in the shared engine as that agent, and sends the results back. Only the lead's chat is on screen.
//
// Arena wants a reCAPTCHA token with every message, which only its own page code can make; the page helper
// userscript (tools/mac-decomp-page.user.js) answers token and request calls over DOM events.
import { AG, agentById, saveAgents, takeInbox } from './agents.js';
const takeInboxPeek = (id) => (AG.inbox[id] || []).length > 0;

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

// ---------------------------------------------------------------- Arena's chat requests
/**
 * Listen to the chat's live updates for a few seconds, as an open chat does after sending (Arena may not drive a run
 * nobody is listening to). Returns how many events arrived.
 */
export async function attach(chatId, lastEventId, seconds = 5) {
  const r = await pageCall('fetch', { url: `/api/chat/${chatId}/events`, method: 'GET', headers: { accept: 'text/event-stream', 'timeout-seconds': String(seconds), ...(lastEventId ? { 'last-event-id': String(lastEventId) } : {}) } }, (seconds + 20) * 1000);
  const ids = [...String(r.text || '').matchAll(/^id:\s*(\S+)/gm)].map((m) => m[1]);
  return { status: r.status, events: (String(r.text || '').match(/^data:/gm) || []).length, lastId: ids[ids.length - 1] || null };
}
/** The newest message's id: a cheap request with a larger quota than reading the chat. */
export async function newestId(chatId) { const j = await api(`/api/chat/${chatId}/workspace/latest?includeManifest=true`); return j.leafMessageId || null; }
/**
 * How long to wait between requests of one kind so `n` agents stay inside Arena's quota for it: the remaining
 * requests spread over the time left in the window, with a floor; `fallback` when Arena hasn't said.
 */
export function spacing(route, n, { floor, fallback }) {
  const q = QUOTA[route];
  if (!q || q.reset <= Date.now()) return Math.max(floor, fallback * Math.max(1, n));
  const left = q.reset - Date.now();
  // the page itself and the lead's chat use the same quotas: plan on 60% of what is left, keep 10 in reserve
  const usable = Math.floor((q.remaining - 10) * 0.6);
  if (usable <= 0) return left + 1000;
  return Math.max(floor, (left / usable) * Math.max(1, n));
}
const held = (route) => (HOLD[route] || 0) > Date.now();
/** A time-ordered id like Arena's (UUID v7). */
export function uuid7(now = Date.now()) {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  let t = now; for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
class HttpError extends Error { constructor(status, text, retryAfter) { super(`Arena answered HTTP ${status}${text ? ': ' + String(text).slice(0, 160) : ''}`); this.status = status; this.retryAfter = retryAfter; } }
// what Arena last said about its quotas, per kind of request: {remaining, reset (epoch ms), at}
export const QUOTA = {};
const routeOf = (url) => /\/workspace\/latest/.test(url) ? 'leaf' : /\/api\/chat\/[^/?]+\?/.test(url) ? 'chat' : /\/input$/.test(url) ? 'input' : /\/events$/.test(url) ? 'events' : /prewarm/.test(url) ? 'prewarm' : /create-chat/.test(url) ? 'create' : 'other';
const ROUTE_NAME = { leaf: 'newest-message check', chat: 'chat read', input: 'send', events: 'live updates', prewarm: 'prewarm', create: 'new chat', other: 'request' };
/** After a 429 on any request, every agent holds off that kind of request until then. */
export const HOLD = {};
async function api(url, { method = 'GET', body = null, headers = {} } = {}) {
  const r = await pageCall('fetch', { url, method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : null }, 60000);
  if (r.rl && r.rl.remaining != null && r.rl.reset) QUOTA[routeOf(url)] = { limit: r.rl.limit, remaining: r.rl.remaining, reset: r.rl.reset * 1000, at: Date.now() };
  if (r.status === 429) { const route = routeOf(url); const ms = Math.max(30, r.retryAfter || 60) * 1000; HOLD[route] = Date.now() + ms; const e = new HttpError(429, `too many ${ROUTE_NAME[route]} requests; waiting ${Math.round(ms / 1000)} s`, r.retryAfter); e.route = route; throw e; }
  if (r.status >= 300 || r.status === 0) throw new HttpError(r.status, r.text, r.retryAfter);
  try { return JSON.parse(r.text || '{}'); } catch { return {}; }
}
/**
 * The whole chat, oldest first. Arena pages messages (20 at a time) with a cursor; the order of pages is not
 * documented, so every page is read and the messages are sorted by id (Arena's ids are time-ordered UUID v7).
 * `hint` ({cursor}) starts from the page where the newest messages were found last time.
 */
export async function readChat(chatId, hint = null) {
  const base = `/api/chat/${chatId}?recoverRun=false`;
  // pages are kept whole (each page lists its messages in chat order); pages are ordered by their earliest id, so a
  // clock difference between this phone and Arena can never put a reply before the message it answers
  const pagesL = []; const seen = new Set(); let lastCursor = null;
  const take = (p) => { const ms = (p.messages || []).filter((m) => !seen.has(m.id)); ms.forEach((m) => seen.add(m.id)); if (ms.length) pagesL.push(ms); return ms.length; };
  let page = await api(base); const head = page; take(page);
  if (hint?.cursor && page.pagination?.hasMore) { try { const p = await api(base + '&cursor=' + encodeURIComponent(hint.cursor)); take(p); lastCursor = hint.cursor; page = p; } catch {} }
  let n = 1;
  while (page.pagination?.hasMore && page.pagination?.cursor && n < 40) {
    const c = page.pagination.cursor; if (c === lastCursor) break;
    const p = await api(base + '&cursor=' + encodeURIComponent(c)); n++;
    if (!take(p)) break;
    lastCursor = c; page = p;
  }
  const minId = (ms) => ms.reduce((x, m) => (m.id < x ? m.id : x), ms[0].id);
  pagesL.sort((x, y) => (minId(x) < minId(y) ? -1 : 1));
  const messages = pagesL.flat();
  const newest = messages[messages.length - 1];
  const fromFirst = (head.messages || []).some((m) => m.id === newest?.id);
  return { ...head, messages, pages: n, cursorHint: fromFirst ? null : lastCursor };
}
export async function sendText(chatId, text, { lastUserMessageId = null, first = false } = {}) {
  const info = await pageCall('ping', {}, 3000);
  if (Date.now() - (PREWARMED[chatId] || 0) > 120e3) { PREWARMED[chatId] = Date.now(); try { await api(`/api/chat/${chatId}/prewarm`, { method: 'POST' }); } catch (e) { if (e.status === 429) throw e; } } // as the page does before a message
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
  try { await api('/api/chat/prewarm', { method: 'POST' }); } catch {}
  const { token } = await pageCall('token', { action: 'agentic_chat_submit' }, 30000);
  const id = uuid7();
  const j = await api('/nextjs-api/stream/create-chat', { method: 'POST', headers: { 'x-agent-browser-attempt-id': uuid7() },
    body: { message: { id, role: 'user', parts: [{ type: 'text', text }] }, recaptchaV3Token: token, ...(meta.cx ? { cx: meta.cx } : {}), clientPlatform: 'web', timezone: meta.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone } });
  if (!j.id) throw new Error('Arena did not return the new chat’s id');
  return { chatId: j.id, messageId: id };
}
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
 * deps: {runCmd(agentId, cmd) → result, results(agentId, list) → message text, parse(text) → {cmds, errors},
 *        isDc(text, lang), brief(agent) → text, nudge(n) → text, paused() → bool, onChange()}
 */
export function makeRunner(deps) {
  const R = { busy: new Set(), helper: null, helperAt: 0, pagers: {} };
  const set = (a, st) => { a.status = { ...(a.status || {}), ...st, at: Date.now() }; saveAgents(); deps.onChange?.(); };
  async function step(a) {
    if (R.busy.has(a.id) || a.paused || deps.paused()) { if (a.paused || deps.paused()) set(a, { state: 'paused' }); return; }
    if (a.backoffUntil && Date.now() < a.backoffUntil) return;
    R.busy.add(a.id);
    try {
      if (!a.chatId) { // a new chat: its first message is the brief
        set(a, { state: 'starting', current: 'opening a new Agent chat' });
        const made = await createChat(deps.brief(a));
        a.chatId = made.chatId; a.lastSent = made.messageId; a.sentAt = Date.now(); a.briefed = true; saveAgents();
        set(a, { state: 'thinking', current: 'reading the brief' });
        return;
      }
      // cheap check first: has the newest message changed since the last full read? Read the whole chat only then,
      // or every so often while a reply is still being written (and when the cheap check isn't available)
      const now = Date.now(); const n = deps.count?.() || 1;
      let changed = true;
      if (a.readAt && !a.leafBroken) {
        // the cheap check, spaced so all agents together stay inside its quota (about one every 2 s in all)
        if (held('leaf') || now - (a.leafAt || 0) < spacing('leaf', n, { floor: 5000, fallback: 6000 })) { if (a.status) a.status.at = now; return; }
        a.leafAt = now;
        try { const leaf = await newestId(a.chatId); changed = leaf !== a.leaf; a.leaf = leaf; } catch (e) { if (e.status === 404 || e.status === 400) a.leafBroken = true; else throw e; }
      }
      if (held('chat')) { if (a.status) a.status.at = now; return; }
      const due = now - (a.readAt || 0) > (a.unfinished ? spacing('chat', n, { floor: 15000, fallback: 15000 }) : 180000);
      if (!changed && !due && !takeInboxPeek(a.id)) { a.seen = { ...(a.seen || {}), at: now, check: 'no change' }; if (a.status) a.status.at = now; return; }
      if (now - (a.readAt || 0) < spacing('chat', n, { floor: 6000, fallback: 12000 }) && !(changed && now - (a.readAt || 0) > 6000)) { if (a.status) a.status.at = now; return; }
      const chat = await readChat(a.chatId, a.cursorHint ? { cursor: a.cursorHint } : null);
      a.readAt = Date.now();
      if (chat.cursorHint !== undefined && chat.cursorHint !== a.cursorHint) a.cursorHint = chat.cursorHint;
      const msgs = chat.messages || [];
      const last = msgs[msgs.length - 1];
      a.seen = { at: Date.now(), count: msgs.length, pages: chat.pages, last: last ? `${last.role} ${last.id.slice(-6)}${last.role === 'assistant' ? (replyDone(last) ? ' finished' : ' unfinished') : ''}` : 'none', handled: a.handled ? a.handled.slice(-6) : null, blocks: last && last.role === 'assistant' ? fences(replyText(last)).filter((b) => deps.isDc(b.text, b.lang)).length : null };
      if (!last) { if (Date.now() - (a.sentAt || 0) > 120e3) { a.chatId = null; saveAgents(); } return; }
      a.path = '/agent/' + a.chatId;
      a.leaf = last.id; a.unfinished = last.role === 'user' || !replyDone(last);
      if (chat.lastEventId) a.lastEventId = chat.lastEventId;
      if (a.unfinished && !held('events') && now - (a.attachAt || 0) > 45000) { a.attachAt = now; try { const ev = await attach(a.chatId, a.lastEventId, 5); if (ev.lastId) a.lastEventId = ev.lastId; a.seen.events = `${ev.events} live update${ev.events === 1 ? '' : 's'} (HTTP ${ev.status})`; } catch (e) { a.seen.events = 'live updates: ' + e.message; } }
      if (last.role === 'user' || !replyDone(last)) { set(a, { state: 'thinking' }); if (Date.now() - (a.sentAt || 0) > 20 * 60e3 && last.role === 'user') { set(a, { state: 'stopped', current: 'no reply for 20 minutes', err: 'no reply' }); } return; }
      if (a.handled === last.id) { // answered already; deliver notes when idle
        const notes = takeInbox(a.id);
        if (notes) { a.lastSent = await sendText(a.chatId, notes, { lastUserMessageId: a.lastSent }); a.sentAt = Date.now(); a.nudges = 0; saveAgents(); set(a, { state: 'thinking' }); }
        else set(a, { state: 'idle' });
        return;
      }
      if (last.metadata?.requiresReview) { try { await keepWorking(a.chatId, last.id); } catch (e) { console.warn('[DC] review', e); } }
      const text = replyText(last);
      const blocks = fences(text).filter((b) => deps.isDc(b.text, b.lang));
      let msg;
      if (blocks.length) {
        a.nudges = 0;
        const out = [];
        for (const b of blocks) {
          const p = deps.parse(b.text);
          for (const e of p.errors) out.push({ tool: 'parse', args: '', error: e });
          for (const c of p.cmds) {
            set(a, { state: 'running', current: `${c.tool} ${c.args}`.trim().slice(0, 120) });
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
        else { a.handled = last.id; saveAgents(); set(a, { state: 'idle', current: 'replied without a tool block five times; waiting for you' }); return; }
      }
      if (held('input') || held('prewarm')) { set(a, { state: 'limit', current: 'results ready; waiting out Arena’s limit' }); return; }
      set(a, { state: 'sending', current: 'sending results' });
      a.lastSent = await sendText(a.chatId, msg, { lastUserMessageId: a.lastSent });
      a.handled = last.id; a.sentAt = Date.now(); a.err = null; saveAgents();
      set(a, { state: 'thinking', current: '', round: a.round || 0, err: null });
    } catch (e) {
      const wait = e.status === 429 ? Math.max(30, e.retryAfter || 60) * 1000 : Math.min(5 * 60e3, 15000 * 2 ** Math.min(4, a.fails || 0));
      a.fails = (a.fails || 0) + 1; a.backoffUntil = Date.now() + wait;
      set(a, { state: e.status === 429 ? 'limit' : 'error', err: e.message, current: (e.status === 429 ? 'Arena limit: ' : '') + e.message.slice(0, 100) });
      return;
    } finally { R.busy.delete(a.id); }
    a.fails = 0;
  }
  R.tick = async (agents) => {
    if (!agents.length) return;
    if (Date.now() - R.helperAt > 30000 || !R.helper) { if (R.checking) return; R.checking = true; try { R.helper = await helperReady(); R.helperAt = Date.now(); } finally { R.checking = false; } }
    if (!R.helper) { for (const a of agents) if (a.status?.state !== 'nohelper') set(a, { state: 'nohelper', current: 'install the page helper script (More → Settings)' }); return; }
    // each agent on its own: a long tool run for one never holds up checks for the others
    return Promise.all(agents.filter((a) => !R.busy.has(a.id)).map((a) => step(a).catch((e) => console.error('[DC] agent', e))));
  };
  return R;
}
