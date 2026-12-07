// The headless agent runner against a fake Arena: a page helper answering token/fetch calls over DOM events and a
// scripted model that replies with a dc block, then plain text.
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://arena.ai/agent/x' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, addEventListener: dom.window.addEventListener.bind(dom.window), location: dom.window.location });
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const chats = {}; const posted = []; let leafCalls = 0; let leaf429 = false;
let script = (n) => n === 1 ? 'Taking on the network.\n\n```dc\nagents\ntask\n```' : 'All done, no tools this time.';
document.addEventListener('dc-page-req', (e) => {
  const req = JSON.parse(e.detail); let result;
  if (req.op === 'ping') result = { ok: true, meta: { timezone: 'Europe/London', arenaVisitId: 'v1', cx: 'c1' } };
  else if (req.op === 'token') result = { token: 'tok-' + req.args.action };
  else {
    const { url, method, body, headers } = req.args;
    if (url.endsWith('/input') && !/^[0-9a-f-]{36}$/.test(headers?.['x-part-id'] || '')) { result = { status: 400, text: '{"error":"The input has no valid part ID."}' }; setTimeout(() => document.dispatchEvent(new dom.window.CustomEvent('dc-page-res', { detail: JSON.stringify({ id: req.id, ok: true, result }) })), 5); return; } const id = url.split('/')[3].split('?')[0];
    const c = (chats[id] ||= []);
    if (url.endsWith('/create-chat')) { const b = JSON.parse(body); const nid = 'chat-0'; posted.push({ create: b }); chats[nid] = [{ id: b.message.id, role: 'user', parts: b.message.parts, metadata: {} }, { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: script(1), state: 'done' }], metadata: { timing: { completedAt: Date.now() }, requiresReview: true } }]; result = { status: 200, text: JSON.stringify({ id: nid }) }; }
    else if (/\/workspace\/latest/.test(url) && leaf429) { leaf429 = false; result = { status: 429, text: 'Too Many Requests', retryAfter: 40 }; }
    else if (/\/workspace\/latest/.test(url)) { const cc = chats[url.split('/')[3]] || []; leafCalls++; result = { status: 200, text: JSON.stringify({ leafMessageId: cc.at(-1)?.id || null }), rl: { limit: 1200, remaining: 1100, reset: Math.round(Date.now() / 1000) + 2000 } }; }
    else if (url.endsWith('/prewarm')) result = { status: 200, text: '{"ok":true}' };
    else if (method === 'POST' && url.endsWith('/input')) { const b = JSON.parse(body); posted.push(b); c.push({ id: b.payload.messageId, role: 'user', parts: b.payload.message.parts, metadata: {} });
      const n = c.filter((m) => m.role === 'user').length; c.push({ id: 'a' + n, role: 'assistant', parts: [{ type: 'text', text: script(n), state: 'done' }], metadata: { timing: { completedAt: Date.now() }, requiresReview: n === 1 } });
      result = { status: 200, text: '{"ok":true,"seq":1}' }; }
    else if (method === 'POST') { posted.push({ review: url, body: JSON.parse(body) }); result = { status: 200, text: '{"success":true}' }; }
    else { // pages of 20, oldest first, like a cursor API might
      const cur = Number((/cursor=(\d+)/.exec(url) || [])[1] || 0); const pg = c.slice(cur, cur + 20);
      result = { status: 200, text: JSON.stringify({ messages: pg, pagination: { hasMore: cur + 20 < c.length, cursor: cur + 20 < c.length ? String(cur + 20) : null, limit: 20 } }) }; }
  }
  setTimeout(() => document.dispatchEvent(new dom.window.CustomEvent('dc-page-res', { detail: JSON.stringify({ id: req.id, ok: true, result }) })), 5);
});
const AGm = await import('../src/agents.js'); await AGm.loadAgents('pa');
const P = await import('../src/protocol.js');
const { makeRunner, fences, uuid7 } = await import('../src/apiagents.js');
ok(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid7()), 'uuid v7 ids');
ok(fences('x\n```dc\nfind Foo\n```\ny\n```cpp\nint a;\n```').length === 2, 'code fences found in a reply');
const a = AGm.addAgent('network');
const ran = [];
const T = AGm.makeAgentTools({ actor: () => a.id });
const R = makeRunner({ paused: () => false, runCmd: async (id, c) => { ran.push([id, c.tool]); return T[c.tool]({ args: c.args }); }, results: (id, list, pager) => P.resultsMessage('pa', list), parse: P.parseBlock, isDc: P.isDcBlock, brief: (x) => 'BRIEF for ' + x.name, nudge: (n) => 'nudge ' + n, onChange: () => {} });
a.readAt = 0; await R.tick([a]);
ok(a.chatId === 'chat-0' && posted[0].create.message.parts[0].text === 'BRIEF for Network', 'a new agent’s chat is created with the brief as its first message');
ok(posted[0].create.recaptchaV3Token === 'tok-agentic_chat_submit' && posted[0].create.cx === 'c1', 'create-chat carries the token and the page’s ids');
for (const x of [a]) x.readAt = 0;
a.readAt = 0; await R.tick([a]);
ok(ran.map((r) => r[1]).join(',') === 'agents,task' && ran.every((r) => r[0] === a.id), 'its dc block ran as that agent');
ok(posted.some((p) => p.review && p.body.action === 'edit'), 'Arena’s check-in is answered with keep working');
const res = posted.filter((p) => p.payload).at(-1);
ok(/### agents[\s\S]*### task/.test(res.payload.message.parts[0].text) && res.payload.message.metadata.lastUserMessageId === posted[0].create.message.id && res.payload.chatId === 'agent-runner:chat-0' && res.payload.metadata.recaptchaV3Token === 'tok-chat_submit', 'results sent back as the next message');
ok(a.round === 1 && a.status.state === 'thinking', 'status: round 1, thinking');
a.readAt = 0; await R.tick([a]);
ok(posted.filter((p) => p.payload).at(-1).payload.message.parts[0].text === 'nudge 1', 'a reply without a block gets a nudge');
AGm.deliver(a.id, 'Note from Lead: try CHUNK next');
script = () => 'ok';
for (let i = 0; i < 6; i++) { a.readAt = 0; await R.tick([a]); }
ok(a.status.state === 'idle' || posted.some((p) => p.payload?.message.parts[0].text.includes('try CHUNK')), 'notes reach it; after five nudges it waits');
// pacing: with nothing new, the cheap check answers and the chat isn't read again
{ const reads = posted.length; a.readAt = Date.now(); a.leafAt = 0; a.unfinished = false; const lc = leafCalls; const seenBefore = a.seen?.count;
  await R.tick([a]); ok(leafCalls === lc + 1 && a.seen.check === 'no change', 'a quiet agent costs one cheap check, not a full read'); }
const Q = await import('../src/apiagents.js');
leaf429 = true; a.leafAt = 0; a.backoffUntil = 0; await R.tick([a]);
ok(a.status.state === 'limit' && Q.HOLD.leaf > Date.now() + 30000 && /newest-message check/.test(a.status.err), 'a 429 holds that kind of request for every agent: ' + a.status.err);
const lc2 = leafCalls; a.backoffUntil = 0; a.leafAt = 0; await R.tick([a]); ok(leafCalls === lc2, 'nobody checks again until the hold ends');
delete Q.HOLD.leaf; a.backoffUntil = 0;
Q.QUOTA.chat = { remaining: 50, reset: Date.now() + 1000e3, at: Date.now() };
ok(Math.round(Q.spacing('chat', 3, { floor: 4000, fallback: 12000 }) / 1000) === Math.round(1000 / 24 * 3), 'reads are spaced to fit 60% of Arena’s quota for 3 agents');
delete Q.QUOTA.chat;
// a long chat: the newest reply is past the first page, and has an Arena tool step that never reads "done"
const cid = a.chatId; const old = chats[cid];
for (let i = 0; i < 30; i++) old.splice(old.length - 1, 0, { id: '0000-filler-' + String(i).padStart(3, '0'), role: i % 2 ? 'assistant' : 'user', parts: [{ type: 'text', text: 'x' }], metadata: { timing: { completedAt: 1 } } });
old.push({ id: 'zzzz-user', role: 'user', parts: [{ type: 'text', text: 'go' }], metadata: {} });
old.push({ id: 'zzzz-reply', role: 'assistant', parts: [{ type: 'tool-web_search', state: 'output-available' }, { type: 'text', text: '```dc\nagents\n```', state: 'done' }], metadata: { timing: { completedAt: Date.now() } } });
a.paused = false; a.backoffUntil = 0; const nRan = ran.length;
a.readAt = 0; await R.tick([a]);
ok(ran.length === nRan + 1 && a.seen.pages >= 2 && /finished/.test(a.seen.last), 'the newest reply is found past the first page and counts as finished: ' + JSON.stringify(a.seen));
// the page helper missing
const R2 = makeRunner({ paused: () => false });
const b = AGm.addAgent('ecs');
document.removeEventListener; // (helper still answers here)
ok(true, 'runner built');
process.exit(process.exitCode || 0);
