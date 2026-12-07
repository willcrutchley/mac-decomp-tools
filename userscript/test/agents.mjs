// Several agents: claims, tasks, notes, questions, wishes; the Hark client against a fake server; the keep-running timeline.
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://arena.ai/c/test' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, addEventListener: dom.window.addEventListener.bind(dom.window), location: dom.window.location, getComputedStyle: dom.window.getComputedStyle });
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const AGm = await import('../src/agents.js');
const { AG, loadAgents, addAgent, makeAgentTools, guardWrite, takeInbox, roleBrief, answerAsk, pendingAsks, pollAsks } = AGm;
await loadAgents('p1');
ok(AG.list.length === 1 && AG.list[0].id === 'lead', 'a project starts with the lead');
const net = addAgent('network'); const ecs = addAgent('ecs');
ok(net.name === 'Network' && ecs.name === 'ECS', 'agents named after their part');
let actor = 'lead';
const calls = [];
const hark = { notify: async (x) => { calls.push(['notify', x]); return 'evt_1'; }, answer: async () => ({ status: 'yes', text: null }) };
const T = makeAgentTools({ actor: () => actor, hark: () => hark, needYou: () => {} });
// single agent: no claims recorded
guardWrite('a1', 'component:Health');
ok(!!AG.claims['component:Health'], 'writing claims an entry when several agents work');
actor = ecs.id;
let refused = null; try { guardWrite(ecs.id, 'component:Health'); } catch (e) { refused = e.message; }
ok(/being worked on by Network/.test(refused || ''), 'another agent’s claim refuses the write: ' + refused);
ok((await T.claim({ args: 'component:Health' })).summary === 'rejected', 'claim on a held entry is refused');
ok((await T.claim({ args: 'component:Energy 40 packing' })).summary === 'claimed', 'claim a free entry');
actor = 'lead';
const add = await T.task({ args: 'add Decode JOIN_GAME @Network message:JOIN_GAME' });
ok(/#1 \[assigned · Network\] Decode JOIN_GAME → message:JOIN_GAME/.test(add.output), 'lead adds and assigns a task: ' + add.output);
ok(/gave you task #1/.test(takeInbox(net.id)), 'the assignee is told with its next results');
actor = net.id; await T.task({ args: 'done 1 payload decoded' });
ok(/finished task #1/.test(takeInbox('lead')), 'the lead hears when a task is done');
await T.tell({ args: '@ECS the Health packing is in pack()' });
ok(/Note from Network/.test(takeInbox(ecs.id)), 'tell reaches another agent');
const q = await T.ask({ args: 'yes Is the chunk format little-endian?' });
ok(q.summary === 'asked' && calls[0][1].ask === 'yes_no', 'ask goes to the phone as a yes/no question');
ok(pendingAsks().length === 1, 'the question waits');
await pollAsks(hark);
ok(pendingAsks().length === 0 && /answered your question[\s\S]*yes/.test(takeInbox(net.id)), 'the answer is delivered to the agent that asked');
const wsh = await T.wish({ args: 'a tool that lists every caller of a vtable slot', sections: { text: 'I had to xref each override by hand.' } });
ok(wsh.summary === 'wish noted' && AG.wishes.length === 1, 'wish recorded');
ok(/a tool that lists every caller/.test((await T.wish({ args: '' })).output), 'wish lists them');
ok(/You are \*\*Network\*\*[\s\S]*Your part/.test(roleBrief(net)) && /As the lead/.test(roleBrief(AG.list[0])), 'role briefs');
ok(/3 agents/.test((await T.agents({})).output), 'agents tool');

// teams: a second agent on a part makes the first its team lead
const net2 = addAgent('network');
ok(net2.name === 'Network 2', 'a second agent on the same part');
ok(AGm.isTeamLead(net) && !AGm.isTeamLead(net2), 'the first is the team lead');
ok(/You lead the Network team[\s\S]*Network 2/.test(roleBrief(net)) && /Network leads the Network team[\s\S]*tell @Network/.test(roleBrief(net2)), 'team briefs');
AGm.setTeamLead(net2.id); ok(AGm.isTeamLead(net2), 'the team lead can be changed');
actor = net2.id; const sub = await T.task({ args: 'add Decode the chunk header @Network message:CHUNK' });
ok(/assigned · Network\]/.test(sub.output) && /gave you task/.test(takeInbox(net.id)), 'the team lead hands out a subtask');
// names with spaces, delete, release, wish duplicates
actor = 'lead';
await T.tell({ args: '@Network 2 look at CHUNK' }); ok(/look at CHUNK/.test(takeInbox(net2.id)), 'tell @Network 2 reaches Network 2');
await T.tell({ args: '@"Network 2" again' }); ok(/again/.test(takeInbox(net2.id)), 'quoted names work');
const t3 = await T.task({ args: 'add Duplicate one @Network 2 message:X' }); ok(/Network 2\]/.test(t3.output), 'task add assigns to Network 2: ' + t3.output);
const nDup = Number(/#(\d+)/.exec(t3.output)[1]);
await T.task({ args: 'assign ' + nDup + ' @Network 2' });
const del = await T.task({ args: 'delete ' + nDup }); ok(/Deleted #/.test(del.output) && !AG.tasks.some((t) => t.n === nDup), 'task delete removes it');
const nw = AG.wishes.length; await T.wish({ args: 'better header generator === text', sections: { text: 'short' } }); await T.wish({ args: 'Better header generator', sections: { text: 'a much longer description' } });
ok(AG.wishes.length === nw + 1 && AG.wishes.at(-1).title === 'better header generator' && AG.wishes.at(-1).text === 'a much longer description', 'a repeated wish is kept once, with the fuller text');
// Hark client
const { makeHark } = await import('../src/hark.js');
const reqs = []; let act = null;
const fakeNet = { request: async (url, o) => { reqs.push([o.method, url, o.body && JSON.parse(o.body)]); const enc = (j) => new TextEncoder().encode(JSON.stringify(j));
  if (o.method === 'POST' && url.endsWith('/live-activities')) return { status: 201, data: enc({ ok: true, activityId: 'act_1', expiresAt: new Date(Date.now() + 8 * 3600e3).toISOString() }) };
  if (o.method === 'PATCH') return { status: 200, data: enc({ ok: true }) };
  if (o.method === 'GET') return { status: 200, data: enc({ ok: true, event: { response: { status: 'replied', text: 'little' } } }) };
  return { status: 200, data: enc({ ok: true, eventId: 'evt_9' }) }; } };
const H = makeHark({ net: fakeNet, getUrl: () => 'https://hark.fyi/hooks/whk_abc', store: { get: async () => act, set: async (v) => { act = v; } } });
ok(await H.notify({ title: 't', body: 'b', ask: 'text' }) === 'evt_9', 'notify returns the event id');
ok(reqs[0][2].response.type === 'text', 'question type sent');
ok((await H.answer('evt_9')).text === 'little', 'answer read');
await H.status({ state: 'run', status: '3 agents working', detail: 'round 4', progress: 0.3 });
ok(reqs.at(-1)[0] === 'POST' && reqs.at(-1)[2].replace === true && reqs.at(-1)[2].accentColor === '#43C6AC', 'first status starts the Live Activity');
await H.status({ state: 'you', status: 'ECS needs you' });
ok(reqs.at(-1)[0] === 'PATCH' && /act_1$/.test(reqs.at(-1)[1]) && reqs.at(-1)[2].symbol === 'warning', 'later status updates it');
const bad = makeHark({ net: fakeNet, getUrl: () => 'https://example.com/x', store: { get: async () => null, set: async () => {} } });
let e1 = null; try { await bad.notify({ title: 'x', body: 'y' }); } catch (e) { e1 = e.message; }
ok(/No Hark webhook/.test(e1 || ''), 'a wrong address is refused before sending');

// timeline
const K = await import('../src/keepalive.js');
const t0 = 1_000_000_000_000;
for (let i = 0; i < 10; i++) K.beat('run', t0 + i * 5000);
K.beat('run', t0 + 10 * 60e3); // ten minutes asleep in between
const tl = K.timeline(t0, t0 + 11 * 60e3);
const tot = K.totals(tl);
ok(tot.asleep > 8 * 60e3 && tot.run > 40e3, 'gaps between heartbeats show as asleep: ' + JSON.stringify(tl.map((s) => [s.s, Math.round((s.b - s.a) / 1000)])));
process.exit(process.exitCode || 0);
