// The agent runner against a fake Arena: page helper over DOM events, a scripted model, Arena-style paging
// (newest page first), quota headers, a 429, and counts of every request by kind.
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://arena.ai/agent/x' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, addEventListener: dom.window.addEventListener.bind(dom.window), location: dom.window.location, localStorage: dom.window.localStorage });
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chats = {}; const posted = []; const count = {}; let fail429 = null; let nextChat = 0; let STREAM = null; const streamedIds = new Set();
let script = (n) => n === 1 ? 'Taking on the network.\n\n```dc\nteam\nteam task\n```' : 'All done, no tools this time.';
const reply = (c, text, extra = {}) => c.push({ id: 'zz' + String(c.length).padStart(4, '0'), role: 'assistant', parts: [{ type: 'tool-web_search', state: 'output-available' }, { type: 'text', text, state: 'done' }], metadata: { timing: { completedAt: Date.now() }, ...extra } });
document.addEventListener('dc-page-req', (e) => {
  const req = JSON.parse(e.detail); let result;
  if (req.op === 'stream') req.op = 'fetch', req.streamed = true;
  const kind = req.op !== 'fetch' ? req.op : /create-chat/.test(req.args.url) ? 'create' : /workspace\/latest/.test(req.args.url) ? 'leaf' : /\/events$/.test(req.args.url) ? 'events' : /\/input$/.test(req.args.url) ? 'input' : /review-feedback/.test(req.args.url) ? 'review' : /prewarm/.test(req.args.url) ? 'prewarm' : /\/api\/history\//.test(req.args.url) ? 'rename' : 'chat';
  count[kind] = (count[kind] || 0) + 1;
  if (req.op === 'ping') result = { ok: true, meta: { timezone: 'Europe/London', arenaVisitId: 'v1', cx: 'c1' } };
  else if (req.op === 'token') result = { token: 'tok-' + req.args.action };
  else if (fail429 === kind) { fail429 = null; result = { status: 429, text: 'Too Many Requests', retryAfter: 90 }; }
  else {
    const { url, method, body, headers } = req.args; const id = (url.split('/')[3] || '').split('?')[0];
    if (kind === 'create') { const b = JSON.parse(body); const nid = 'chat' + nextChat++; posted.push({ create: b }); chats[nid] = [{ id: b.message.id, role: 'user', parts: b.message.parts, metadata: {} }]; reply(chats[nid], script(1), { requiresReview: true }); result = { status: 200, text: JSON.stringify({ id: nid }) }; }
    else if (kind === 'rename') { posted.push({ rename: url, title: JSON.parse(body).title, method }); result = { status: 200, text: '{}' }; }
    else if (kind === 'prewarm') result = { status: 200, text: '{"ok":true}' };
    else if (kind === 'events') { const c = chats[id] || []; const last = c.at(-1); const lastId = Number((req.args.headers?.['last-event-id']) || 0);
      if (STREAM && last?.role === 'assistant' && !streamedIds.has(last.id)) { streamedIds.add(last.id); const t = last.parts.find((p) => p.type === 'text').text; const half = Math.floor(t.length / 2); const ev = [{ type: 'start', messageId: last.id }, { type: 'text-start', id: 'p1' }, { type: 'text-delta', id: 'p1', delta: t.slice(0, half) }, { type: 'text-delta', id: 'p1', delta: t.slice(half) }, { type: 'text-end', id: 'p1' }, { type: 'finish' }];
        if (STREAM === 'arena') { // Arena's real shape: batches of records whose body is JSON text {data: chunk}, then turn-complete
          let seq = lastId; const rec = (x) => ({ seq_num: ++seq, timestamp: Date.now(), body: JSON.stringify({ data: x, id: 'r' + seq }) });
          ev[ev.length - 1] = { type: 'finish', messageMetadata: { nodeId: last.id, requiresReview: true, pending: false } };
          const batches = [ev.slice(0, 3).map(rec), ev.slice(3).map(rec), [{ seq_num: ++seq, timestamp: Date.now(), headers: [['trigger-control', 'turn-complete']] }]];
          result = { status: 200, text: batches.map((b) => `event: batch\nid: ${b.at(-1).seq_num},${b.length},123\ndata: ${JSON.stringify({ records: b, tail: { seq_num: seq + 1 } })}\n\n`).join('') + 'data: [DONE]\n\n' };
        } else result = { status: 200, text: ev.map((x, i) => `id: ${lastId + i + 1}\ndata: ${JSON.stringify(STREAM === 'wrapped' ? { chunk: x } : x)}\n\n`).join('') }; }
      else result = { status: 200, text: '' }; }
    else if (kind === 'leaf') result = { status: 200, text: JSON.stringify({ leafMessageId: chats[id]?.at(-1)?.id || null }), rl: { limit: 1200, remaining: 1100, reset: Math.round(Date.now() / 1000) + 3000 } };
    else if (kind === 'review') { posted.push({ review: JSON.parse(body) }); result = { status: 200, text: '{"success":true}' }; }
    else if (kind === 'input') {
      if (!/^[0-9a-f-]{36}$/.test(headers?.['x-part-id'] || '')) result = { status: 400, text: '{"error":"The input has no valid part ID."}' };
      else if (JSON.parse(body).kind === 'stop') { posted.push({ stop: id }); result = { status: 200, text: '{"ok":true}' }; }
      else { const b = JSON.parse(body); posted.push(b); const c = chats[id]; c.push({ id: b.payload.messageId, role: 'user', parts: b.payload.message.parts, metadata: {} }); reply(c, script(c.filter((m) => m.role === 'user').length)); result = { status: 200, text: '{"ok":true,"seq":1}' }; }
    } else { // chat read: newest 20 first, cursor to older pages
      const c = chats[id] || []; const cur = Number((/cursor=(\d+)/.exec(url) || [])[1] || 0); const end = c.length - cur; const pg = c.slice(Math.max(0, end - 20), end);
      result = { status: 200, text: JSON.stringify({ messages: pg, lastEventId: '9', pagination: { hasMore: end - 20 > 0, cursor: end - 20 > 0 ? String(cur + 20) : null, limit: 20 } }), rl: { limit: 200, remaining: 150, reset: Math.round(Date.now() / 1000) + 3000 } };
    }
  }
  if (req.streamed && result) result.ended = /turn-complete/.test(result.text || '') ? 'turn-complete' : 'time';
  setTimeout(() => document.dispatchEvent(new dom.window.CustomEvent('dc-page-res', { detail: JSON.stringify({ id: req.id, ok: true, result }) })), 2);
});
const AGm = await import('../src/agents.js'); await AGm.loadAgents('pa');
const P = await import('../src/protocol.js');
const Q = await import('../src/apiagents.js');
const { makeRunner, fences, uuid7, BUDGET, HOLD, QUOTA } = Q;
ok(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid7()), 'uuid v7 ids');
ok(fences('x\n```dc\nfind Foo\n```\ny\n```cpp\nint a;\n```').length === 2, 'code fences found in a reply');
// the real pacing first: with Arena's defaults, agents get one chat read every 36 s between them
ok(Math.round(BUDGET.interval('chat') / 1000) === 36 && Math.round(BUDGET.interval('leaf') / 1000) === 6, 'default pacing: a chat read every 36 s, a check every 6 s, for all agents together');
QUOTA.chat = { 600: { limit: 600, remaining: 365, reset: Date.now() + 474e3 } };
ok(Math.round(BUDGET.interval('chat') / 1000) === 15, 'a generous window never speeds reads past the ceiling (15 s)');
QUOTA.chat[30] = { limit: 30, remaining: 8, reset: Date.now() + 25e3 };
ok(Math.round(BUDGET.interval('chat') / 1000) === 15 || BUDGET.interval('chat') >= 15e3, 'and a tight burst window seen alongside slows them');
QUOTA.chat[30].remaining = 3; ok(BUDGET.interval('chat') >= 25e3, 'an exhausted burst window holds reads until it resets');
delete QUOTA.chat;
// for the flow tests, no spacing
const realInterval = BUDGET.interval; BUDGET.interval = () => 0;
const a = AGm.addAgent('network');
const ran = []; const T = AGm.makeAgentTools({ actor: () => a.id }); T.team = ({ args }) => (/^task\b/.test(args || '') ? T.task({ args: args.replace(/^task\s*/, '') }) : T.agents({ args }));
const R = makeRunner({ paused: () => false, runCmd: async (id, c) => { ran.push([id, c.tool]); return T[c.tool]({ args: c.args }); }, results: (id, list) => P.resultsMessage('pa', list), parse: P.parseBlock, isDc: P.isDcBlock, brief: (x) => 'BRIEF for ' + x.name, nudge: (n) => 'nudge ' + n, onChange: () => {} });
const run = async (n = 6) => { for (let i = 0; i < n; i++) { await R.tick([a]); await sleep(15); a.listenAt = 0; } };
await run(1);
ok(a.chatId === 'chat0' && posted[0].create.message.parts[0].text === 'BRIEF for Network' && posted[0].create.recaptchaV3Token === 'tok-agentic_chat_submit', 'a new agent’s chat is created with the brief');
await run(6);
ok(ran.map((r) => r[1]).join(',') === 'team,team' && ran.every((r) => r[0] === a.id), 'its tool block ran as that agent');
ok(!posted.some((p) => p.review), 'Arena’s check-in is not answered by default');
const res = posted.find((p) => p.payload);
ok(/### team[\s\S]*### team task/.test(res.payload.message.parts[0].text) && res.payload.message.metadata.lastUserMessageId === posted[0].create.message.id && res.payload.metadata.recaptchaV3Token === 'tok-chat_submit', 'results sent back as the next message');
await run(8);
ok(posted.filter((p) => p.payload).some((p) => p.payload.message.parts[0].text === 'nudge 1'), 'a reply without a tool block gets a nudge');
await run(40);
ok(a.status.state === 'idle' && a.nudges === 5, 'after five nudges it waits for the user: ' + JSON.stringify({ s: a.status, n: a.nudges, w: a.waiting, p: !!a.pending, h: a.handled, seen: a.seen }));
const before = { ...count };
await run(20);
ok((count.chat || 0) === (before.chat || 0) && (count.leaf || 0) === (before.leaf || 0) && (count.events || 0) === (before.events || 0), 'an agent waiting on the user costs no requests at all');
AGm.deliver(a.id, 'Note from Lead: try CHUNK next'); script = () => '```dc\nteam\n```';
const chatReads = count.chat;
await run(2);
ok(posted.filter((p) => p.payload).at(-1).payload.message.parts[0].text.includes('try CHUNK') && count.chat === chatReads, 'notes reach an idle agent without reading its chat');
await run(8);
ok(a.status.state === 'thinking' || a.status.state === 'running' || a.round >= 2, 'it carries on after the note');
// paging: a long chat costs at most two requests per read once the order is known
const ch = chats.chat0; const reads0 = count.chat;
a.waiting = true; a.signal = true; a.handled = null; await run(1);
ok(localStorage.getItem('dc:arenaPageOrder') === 'newest' && count.chat - reads0 <= 2, `first page holds the newest messages: one read costs ${count.chat - reads0} request(s) for ${ch.length} messages`);
// replies from the live updates: no chat reads at all
{
  const { feedStream, streamedReply } = Q;
  const st = feedStream({}, 'id: 1\ndata: {"type":"start","messageId":"m1"}\n\ndata: {"type":"text-start","id":"t"}\ndata: {"type":"text-delta","id":"t","delta":"Hello "}\ndata: {"chunk":{"type":"text-delta","id":"t","delta":"world"}}\ndata: {"type":"finish"}\n');
  ok(streamedReply(st)?.text === 'Hello world', 'a reply is rebuilt from AI SDK stream chunks, wrapped or not');
  BUDGET.interval = () => 0; STREAM = 'arena';
  const b = AGm.addAgent('render'); script = (n) => '```dc\nteam\n```';
  const R2 = makeRunner({ paused: () => false, runCmd: async (id, c) => { ran.push([id, c.tool]); return T[c.tool]({ args: c.args }); }, results: (id, list) => P.resultsMessage('pa', list), parse: P.parseBlock, isDc: P.isDcBlock, brief: (x) => 'BRIEF', nudge: (n) => 'nudge ' + n, onChange: () => {} });
  await R2.tick([b]); await sleep(20); // create
  const reads = count.chat || 0; const n0 = ran.filter((r) => r[0] === b.id).length;
  for (let i = 0; i < 12; i++) { b.listenAt = 0; await R2.tick([b]); await sleep(20); if (process.env.DBG) console.log(i, JSON.stringify({ st: b.status.state, w: b.waiting, s: !!b.streamed, sig: b.signal, h: b.handled, sx: Object.keys(b.sx?.msgs || {}), ev: b.sx?.events, seen: b.seen })); }
  const n1 = ran.filter((r) => r[0] === b.id).length;
  ok(n1 - n0 >= 3 && (count.chat || 0) === reads, `${n1 - n0} rounds ran from the live updates with ${(count.chat || 0) - reads} chat reads`);
  ok(Q.STATS.streamed >= 3, 'counted as streamed');
  ok(/^\d+$/.test(String(b.lastEventId)), 'resumes from the record sequence number: ' + b.lastEventId);
  ok(Q.REVIEW.skipped > 0 && Q.REVIEW.mode === 'lazy', 'check-ins skipped while runs keep starting without them');
  // a run that doesn't start after a skipped check-in: answer it, then answer always
  b.unreviewed = 'zzstall'; b.sentAt = Date.now() - 100e3; b.sx.runAt = 0; b.waiting = true; b.pending = null; BUDGET.interval = () => 0;
  await R2.tick([b]); await sleep(20);
  ok(posted.some((p) => p.review?.sessionNodeId === 'zzstall') && Q.REVIEW.mode === 'always', 'a stalled run gets its check-in answered and the mode switches to always');
  BUDGET.interval = realInterval;
  STREAM = null; BUDGET.interval = realInterval; BUDGET.last = {}; Q.STATS.streamed = 0; Q.STATS.reads = 0;
}
// the chat is named after the agent, name first
ok(posted.some((p) => p.rename === '/api/history/agentic/chat0' && p.method === 'PATCH' && p.title === 'Network · DC agent'), 'its chat is named with the agent’s name first');
// pausing mid-reply stops the run in Arena; resuming tells it and carries on
BUDGET.interval = () => 0; BUDGET.last = {};
a.waiting = true; a.pending = null; a.backoffUntil = 0; a.signal = false; a.readAt = Date.now();
await R.pause(a);
ok(posted.at(-1)?.stop === 'chat0' && a.paused && a.stopped && a.status.state === 'paused', 'pausing an agent mid-reply stops its run in Arena');
const nIn = posted.length; await R.tick([a]); await sleep(20); await R.tick([a]); await sleep(20);
ok(!posted.slice(nIn).some((p) => p.payload || p.stop), 'a paused agent sends nothing');
R.resume(a); await R.tick([a]); await sleep(30);
ok(!a.paused && posted.slice(nIn).some((p) => p.payload && /Resumed/.test(p.payload.message.parts[0].text)), 'resuming tells it it was stopped, and it carries on');
// paused while its tools run: the rest are skipped and the results wait for resume
script = () => '```dc\nteam\nteam\n```';
{ const ran0 = ran.length; let paused = false; const R3 = makeRunner({ runCmd: async (id, c) => { ran.push([id, c.tool]); if (!paused) { paused = true; a.paused = true; } return T[c.tool]({ args: c.args }); }, results: (id, list) => P.resultsMessage('pa', list), parse: P.parseBlock, isDc: P.isDcBlock, brief: (x) => 'B', nudge: (n) => 'nudge ' + n, onChange: () => {} });
  a.paused = false; a.stopped = false; a.unreviewed = null; a.handled = null; a.waiting = true; a.pending = null; a.signal = true; a.streamed = null; a.lastSent = null; a.sentAt = 0;
  chats.chat0.push({ id: 'u-x', role: 'user', parts: [{ type: 'text', text: 'go' }], metadata: {} }); reply(chats.chat0, script());
  const n0 = posted.length; await R3.tick([a]); await sleep(40);
  ok(ran.length - ran0 === 1 && a.pending && /not run: the user paused you/.test(a.pending.msg) && !posted.slice(n0).some((p) => p.payload), 'pausing mid-tools skips the rest and holds the results: ' + JSON.stringify({ ran: ran.length - ran0, pend: !!a.pending, st: a.status }));
  R3.resume(a); await R3.tick([a]); await sleep(30);
  ok(!a.pending && posted.slice(n0).some((p) => p.payload && /not run: the user paused you/.test(p.payload.message.parts[0].text)), 'and they go on resume');
}
BUDGET.interval = realInterval; BUDGET.last = {};
// a 429 holds that kind for everyone, and the share halves
BUDGET.interval = realInterval; BUDGET.last = {};
fail429 = 'leaf'; a.waiting = true; a.signal = false; a.readAt = Date.now(); a.backoffUntil = 0; a.pending = null;
await R.tick([a]); await sleep(20);
ok(HOLD.leaf > Date.now() + 60e3 && BUDGET.share === 0.25, 'a 429 holds the newest-message check and halves the agents’ share');
const lc = count.leaf; a.backoffUntil = 0; BUDGET.last = {}; await R.tick([a]); await sleep(20);
ok(count.leaf === lc, 'no check is made while held');
process.exit(process.exitCode || 0);
