// The agents' coordination, apart from the chat loop: the runner for the extra agents (apiagents.js), the
// Agents screen's actions, the lead's own status, Hark on the lock screen, keeping the screen on, starting an
// agent's chat in this tab, and moving the lead to a new chat. main.js owns the lead's chat and the tools; it
// passes what this needs in `ctx`.
import * as A from './arena.js';
import { toast } from './ui.js';
import { brief, resultsMessage, marker, PAGER, parseBlock, isDcBlock } from './protocol.js';
import { saveProject, kvGet, kvSet } from './store.js';
import * as SteamSession from './steam/session.js';
import { setTeamLead, teamOf, teamLead, AG, saveAgents, takeInbox, deliver, roleBrief, agentById, workers, addAgent, removeAgent, pollAsks, answerAsk, pendingAsks } from './agents.js';
import * as KA from './keepalive.js';
import { makeHark } from './hark.js';
import * as WA from './wsagents.js';
import { makeRunner, readChat, helperReady, createChat, stopRun, renameChat, RESUME_MSG, BUDGET } from './apiagents.js';

/**
 * ctx: {S, KBASE, tools(), asActor(actor, fn), enqueue(text), drawSheet(), drawAll(), push(page), nudgeMessage(n),
 *       gameTotal(target), resetAgentWork(), lastActivity() → ms, env() → the workspace env}
 */
export function makeHub(ctx) {
  const { S, KBASE, tools, asActor, enqueue, drawSheet, drawAll, push, nudgeMessage, gameTotal, resetAgentWork } = ctx;

const HARK = makeHark({ net: SteamSession.net, getUrl: () => S.settings?.harkUrl, store: { get: () => kvGet('hark:activity'), set: (v) => kvSet('hark:activity', v) } });
/** Something needs the user: a notification on the phone when Hark is set up (questions send their own). */
function needYou(text, { notify = false } = {}) {
  toast(text, null, 8000);
  if (notify && S.settings.harkUrl && S.settings.harkOn?.needs !== false) HARK.notify({ title: 'Boundless decomp needs you', body: text }).catch(() => {});
}

// ---------------- an agent's chat started through Arena's own message box (when the background start is refused)
/** Open a new Agent chat in this tab, send the agent's brief through the message box, adopt the chat, come back. */
async function startChatHere(id) {
  const a = agentById(id); if (!a || a.id === 'lead') return;
  if (!S.engine?.target) return toast('Load the binary first.');
  await kvSet('claimAgent', { id, at: Date.now(), back: S.project.leadPath || (A.isConversation() ? location.pathname : null), sent: false });
  toast(`Opening a new Agent chat for ${a.name}…`);
  location.assign('/agent');
}
async function continueClaim() {
  const c = await kvGet('claimAgent').catch(() => null);
  if (!c || Date.now() - c.at > 10 * 60e3) { if (c) await kvSet('claimAgent', null); return; }
  const a = agentById(c.id); if (!a) { await kvSet('claimAgent', null); return; }
  S.claim = c;
  const done = async (msg) => { S.claim = null; await kvSet('claimAgent', null); if (msg) toast(msg, null, 8000); };
  if (!c.sent) {
    if (A.isConversation()) { await done(`${a.name}’s chat wasn’t started: this tab didn’t open a new chat.`); return; }
    for (let i = 0; i < 80 && (!A.findEditor() || !S.engine?.target); i++) await A.sleep(250);
    if (!S.engine?.target) { await done('The binary did not load in time; try again.'); return; }
    await A.ensureAgentMode(10000);
    c.sent = true; c.sentAt = Date.now(); await kvSet('claimAgent', c);
    toast(`Sending ${a.name}’s brief…`);
    enqueue(RUNNER_BRIEF(a));
  }
  // the chat gets its address after the first message: adopt it, then go back to the lead
  for (let i = 0; i < 240; i++) {
    const m = /^\/agent\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(location.pathname);
    if (m && !S.project.outbox) {
      Object.assign(a, { chatId: m[1], path: m[0], lastSent: null, sentAt: Date.now(), waiting: true, briefed: true, backoffUntil: 0, fails: 0, handled: null, pending: null, sx: null, streamed: null });
      a.status = { state: 'thinking', current: 'reading the brief', at: Date.now() };
      saveAgents();
      await done(`${a.name} is working in its new chat.`);
      if (c.back && c.back !== location.pathname) { await A.sleep(1200); location.assign(c.back); }
      return;
    }
    await A.sleep(500);
  }
  await done(`${a.name}’s brief didn’t go through; its chat wasn’t adopted. Try again, or paste a chat link on its page.`);
}
/** Put an agent in a chat the user made: a link or id of an Arena Agent chat. The brief is sent to it. */
function useChat(id, link) {
  const a = agentById(id); const m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(String(link || ''));
  if (!a || !m) return toast('Paste the link of an Arena Agent chat (arena.ai/agent/…).');
  if (!S.engine?.target) return toast('Load the binary first.');
  if (AG.list.some((x) => x.id !== id && x.chatId === m[1]) || location.pathname.includes(m[1]) && !a.chatId) return toast('That chat already belongs to another agent or is the lead’s.');
  Object.assign(a, { chatId: m[1], path: '/agent/' + m[1], lastSent: null, waiting: false, briefed: true, backoffUntil: 0, fails: 0, handled: null, pending: null, sx: null, streamed: null });
  // it needs its brief: send it as the first thing (as notes go to an idle agent)
  deliver(a.id, RUNNER_BRIEF(a));
  a.status = { state: 'starting', current: 'sending the brief to your chat', at: Date.now() }; saveAgents(); drawSheet();
  toast(`${a.name} will use that chat; its brief goes there now.`);
}
// ---------------- start over: move the lead to a new chat, or reset everything
/** What a new lead chat needs to carry on: the team, open tasks, and what was done last. */
function handover() {
  const open = AG.tasks.filter((t) => t.state !== 'done');
  const name = (id) => agentById(id)?.name || id || 'free';
  const recent = (S.project.log || []).filter((l) => !l.agent).slice(-12).map((l) => '- ' + l.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · '));
  return `\n\n## Carrying on from an earlier chat\nThis is a fresh chat for the same project; the knowledge store, headers and sources are all still there (\`todo\`, \`kb\`, \`activity\` in results show where things stand).` +
    (workers().length ? `\nThe team: ${workers().map((a) => `${a.name} (${a.role})`).join(', ')}.` : '') +
    (open.length ? `\nOpen tasks:\n${open.map((t) => `- #${t.n} [${t.state} · ${name(t.agent)}] ${t.title}${t.entity ? ' → ' + t.entity : ''}`).join('\n')}` : '') +
    (recent.length ? `\nThe last commands the previous lead ran:\n${recent.join('\n')}` : '') +
    `\nStart with \`todo\` and \`task\`, then carry on.`;
}
/**
 * Open a new Arena Agent chat for the lead and switch this tab to it. `hard`: first remove all agent work (back to
 * the first scan), the extra agents, tasks, claims, notes and questions; the tool wishes are kept.
 */
async function newLeadChat({ hard = false, carry = '', reason = '' } = {}) {
  const t = S.engine?.target; if (!t) { toast('Load the binary first.'); return false; }
  if (!(await helperReady())) { if (reason !== 'auto' || !S.warnedHelper) toast('Needs the page helper script (mac-decomp-page.user.js) to open a new chat.'); S.warnedHelper = true; return false; }
  try {
    S.paused = true;
    if (hard) {
      await resetAgentWork();
      AG.list = AG.list.filter((a) => a.id === 'lead'); AG.tasks = []; AG.claims = {}; AG.inbox = {}; AG.asks = []; AG.seq = 1;
      saveAgents();
    }
    const lead = agentById('lead');
    const text = brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: '' }) + (AG.list.length > 1 ? roleBrief(lead) : '') + (hard ? '' : handover()) + (carry ? `\n\n## The results of your last round (from the previous chat)\n${carry.replace(/^⟦DC[^\n]*\n/, '').slice(0, 9000)}${carry.length > 9000 ? '\n… (cut; run again what you need)' : ''}` : '');
    toast(hard ? 'Reset done; opening a new chat for the lead…' : 'Opening a new chat for the lead…');
    const { chatId } = await createChat(text);
    S.project.outbox = null; S.project.autoSteps = 0; S.nudges = 0; S.project.chatChars = text.length; S.project.chatRounds = 0; S.project.harnessSeen = []; S.project.chats = (S.project.chats || 0) + 1; saveProject(S.project, true);
    await new Promise((r) => setTimeout(r, 600));
    location.assign('/agent/' + chatId);
  } catch (e) { S.paused = false; toast('Could not open a new chat: ' + (e.message || e)); }
}

let agentsT = null;
function agentsRedraw() { if (S.sheet && (S.tab === 'agents' || S.tab === 'home') && !agentsT) agentsT = setTimeout(() => { agentsT = null; if (!(S.sheet?.host.shadowRoot && /INPUT|TEXTAREA/.test(S.sheet.host.shadowRoot.activeElement?.tagName || ''))) drawSheet(); }, 600); }
/** A team gained, lost or changed its lead: tell its members (and the lead) how it is organised now. */
function teamChanged(role, skip = null) {
  const team = teamOf(role); const tl = teamLead(role);
  for (const x of team) if (x.id !== skip && x.briefed) deliver(x.id, `**Your team changed.**${roleBrief(x)}`);
  if (tl && team.length === 2) deliver('lead', `**${tl.name} now leads a team of ${team.length}** (${team.map((x) => x.name).join(', ')}). Give that part's larger work to ${tl.name}; they split it for the team.`);
}
const leadChatId = () => (/^\/agent\/([\w-]{6,})/.exec(S.project.leadPath || '') || [])[1] || null;
/** Pause the lead: hold its loop, and stop the reply Arena is writing (its stop button, or the same request it sends). */
async function pauseLead(on) {
  if (on) {
    S.paused = true; drawAll();
    if (!A.isBusy()) return;
    if (A.stopGeneration()) { S.leadStopped = true; return; }
    const id = leadChatId(); if (!id) return;
    try { await stopRun(id); S.leadStopped = true; } catch (e) { toast('The lead is paused, but Arena did not stop its reply: ' + (e.message || e)); }
    return;
  }
  S.paused = false;
  const held = S.project.heldResults; S.project.heldResults = null; saveProject(S.project);
  if (held) ctx.enqueue(held); else if (S.leadStopped) ctx.enqueue(RESUME_MSG);
  S.leadStopped = false; drawAll();
}
function pauseAgent(id, on) {
  if (id === 'lead') return pauseLead(on);
  const a = agentById(id); if (!a) return;
  const p = on ? RUNNER.pause(a) : (RUNNER.resume(a), null);
  drawAll(); if (!on) runAgents();
  return p;
}
const agentsApi = {
  add: (role) => { const a = addAgent(role); teamChanged(role, a.id); toast(`${a.name} is starting in a new Arena chat.`); drawSheet(); runAgents(); },
  makeTeamLead: (id) => { setTeamLead(id); const a = agentById(id); teamChanged(a.role); drawSheet(); },
  remove: (id) => { const role = agentById(id)?.role; removeAgent(id); if (role) teamChanged(role); drawSheet(); },
  setRole: (id, role) => { const a = agentById(id); if (!a) return; const old = a.role; a.role = role; a.teamLead = false; saveAgents(); deliver(id, `**Your part changed.**${roleBrief(a)}`); teamChanged(old, id); teamChanged(role, id); drawSheet(); },
  pause: (id, on) => pauseAgent(id, on),
  pauseAll: (on) => Promise.all([pauseLead(on), ...workers().filter((a) => !!a.paused !== on).map((a) => pauseAgent(a.id, on))]),
  chatUrl: (id) => { const a = agentById(id); const c = id === 'lead' ? leadChatId() : a?.chatId; return c ? location.origin + '/agent/' + c : null; },
  say: (id, text) => deliver(id, `**Note from the user:** ${text}`),
  openChat: (id) => { loadChatView(id); push({ kind: 'chat', id }); },
  startHere: (id) => startChatHere(id), useChat: (id, link) => useChat(id, link),
  quota: () => RUNNER.report(), share: () => BUDGET.share, stats: () => RUNNER.stats(), netlog: () => RUNNER.netlog(), diagnostics: () => RUNNER.diagnostics(workers()),
  chatView: (id) => chatView[id] || null, reloadChat: (id) => loadChatView(id), helperReady,
  restart: (id) => { const a = agentById(id); if (!a) return; a.backoffUntil = 0; a.fails = 0; a.nudges = 0; a.handled = null; a.waiting = true; a.signal = true; a.status = { ...(a.status || {}), state: 'thinking', err: null }; saveAgents(); runAgents(); drawSheet(); },
  answer: (qid, status, text) => { answerAsk(qid, status, text); saveAgents(); drawSheet(); },
  addTask: (title) => { const n = AG.tasks.reduce((x, y) => Math.max(x, y.n), 0) + 1; AG.tasks.push({ n, title, entity: null, agent: null, state: 'open', by: 'user', at: Date.now() }); deliver('lead', `**The user added task #${n}:** ${title}`); saveAgents(); drawSheet(); },
  removeWish: (id) => { AG.wishes = AG.wishes.filter((w) => w.id !== id); saveAgents(); drawSheet(); },
};

// ---------------- extra agents through Arena's chat requests (the default)
function RUNNER_BRIEF(a) { const t = S.engine?.target; return brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: '' }) + roleBrief(a); }
const RUNNER = makeRunner({
  runCmd: (agentId, c) => { if (!S.engine?.target) throw new Error('The binary is not loaded in the workspace yet.'); const t = tools(); if (!t[c.tool]) throw new Error(`Unknown tool "${c.tool}".`); return asActor(agentId, () => t[c.tool]({ args: c.args, sections: c.sections })).then((r) => { (S.project.log ||= []).push({ at: Date.now(), ms: 0, agent: agentId, cmds: [{ tool: c.tool, args: (c.args || '').slice(0, 80), summary: r.summary || '' }] }); if (S.project.log.length > 300) S.project.log.splice(0, S.project.log.length - 300); return r; }); },
  results: (agentId, list, pager) => { const n = PAGER.length; const m = resultsMessage(S.project.id, list, S.settings.resultBudget, 'agent:' + agentId + ':' + (agentById(agentId)?.chatId || '')); pager.push(...PAGER.splice(n)); return m; },
  parse: (t) => parseBlock(t), isDc: (t, l) => isDcBlock(t, l),
  brief: (a) => RUNNER_BRIEF(a),
  nudge: (n) => nudgeMessage(n),
  count: () => workers().filter((a) => !a.paused).length,
  onChange: () => agentsRedraw(),
});
function runAgents() {
  if (!S.engine?.target || document.visibilityState !== 'visible') return;
  const list = workers(); if (!list.length) return;
  RUNNER.tick(list); // not awaited: agents already being handled are skipped, the rest start now
}
const chatView = {};
function loadChatView(id) { const a = agentById(id); if (!a?.chatId) return; chatView[id] = chatView[id] || { loading: true }; readChat(a.chatId).then((c) => { chatView[id] = { at: Date.now(), messages: c.messages || [] }; }).catch((e) => { chatView[id] = { err: e.message }; }).finally(() => drawSheet()); }

// ---------------- hub tick: keep running, deliveries to idle agents, the lock screen status
let harkLast = { key: '', at: 0 };
function workingNow() { return S.settings.autoRun && !S.paused && (S.running || A.isBusy() || Date.now() - ctx.lastActivity() < 10 * 60e3 || workers().some((a) => !a.paused && a.status?.at > Date.now() - 30000 && ['thinking', 'running', 'sending', 'waiting'].includes(a.status.state))); }
function overall() {
  const asks = pendingAsks().length;
  const idle = workers().filter((a) => a.status?.state === 'idle').length + (/^stopped/.test(S.diag?.auto || '') ? 1 : 0);
  if (asks || idle) return { state: 'you', status: asks ? `${asks} question${asks > 1 ? 's' : ''} for you` : `${idle} agent${idle > 1 ? 's' : ''} waiting on you` };
  if (S.paused) return { state: 'pause', status: 'Paused' };
  return { state: 'run', status: workingNow() ? `${AG.list.length > 1 ? AG.list.length + ' agents' : 'Agent'} working` : 'Idle' };
}
const leadTitleTried = new Set();
function hubTick() {
  if (!S.settings) return;
  const work = workingNow();
  // the lead's chat gets its name first in Arena's history too (once per chat)
  const lid = leadChatId();
  if (lid && S.project.leadTitled !== lid && !leadTitleTried.has(lid)) { leadTitleTried.add(lid); renameChat(lid, RUNNER.titleOf(agentById('lead') || { name: 'Lead', role: 'lead' })).then(() => { S.project.leadTitled = lid; saveProject(S.project); }).catch((e) => console.warn('[DC] lead title', e)); }
  KA.beat(work ? (/limit|too many|rate/i.test(S.sendLog?.slice(-1)[0] || '') ? 'limit' : 'run') : 'idle');
  // stop after N hours of running
  if (S.settings.stopAfterHours && KA.KA.runSince && Date.now() - KA.KA.runSince > S.settings.stopAfterHours * 3600e3 && !S.paused) {
    agentsApi.pauseAll(true); needYou(`Paused every agent after ${S.settings.stopAfterHours} hours, as set in Keep running.`, { notify: true });
    if (S.settings.harkUrl) HARK.status({ state: 'stop', status: 'Stopped after ' + S.settings.stopAfterHours + ' h', detail: dayLine() }).catch(() => {});
  }
  KA.holdScreen(S.settings.keepAwake && work && document.visibilityState === 'visible').then((held) => { S.lockRefused = S.settings.keepAwake && work && document.visibilityState === 'visible' && !held; });
  KA.nightTick({ enabled: S.settings.nightScreen !== false, after: 2, working: work, lines: nightLines });
  // notes for the lead while it waits with nothing to do: send them now instead of with its next results
  // (the runner does the same for the other agents)
  if ((AG.inbox.lead || []).length && !S.running && !S.sending && !A.isBusy() && !S.project.outbox && /^stopped|reply has no tool block/.test(S.diag?.auto || '')) {
    S.nudges = 0; enqueue([marker(S.project.id, 'results'), '### messages', takeInbox('lead')].join('\n'));
  }
  pollAsks(S.settings.harkUrl ? HARK : null).then((n) => { if (n) { saveAgents(); drawSheet(); } });
  // the lock screen
  if (S.settings.harkUrl && document.visibilityState === 'visible') {
    const o = overall(); const key = o.state + '|' + o.status; const every = (S.settings.harkEvery || 5) * 60e3; const on = S.settings.harkOn || {};
    const due = (key !== harkLast.key && (o.state !== 'you' || on.needs !== false) && Date.now() - harkLast.at > 20000) || (on.every !== false && Date.now() - harkLast.at > every);
    if (due) { harkLast = { key, at: Date.now() }; HARK.status({ ...o, detail: dayLine(), progress: progressNow() }).catch(() => {}); }
  }
}
function progressNow() { const t = S.engine?.target; if (!t || !KBASE.ready) return null; const st = KBASE.stats?.(); return st && st.total ? Math.min(1, (st.verified || 0) / Math.max(1, st.total)) : null; }
function dayLine() {
  const since = Date.now() - 12 * 3600e3; const n = KBASE.ready ? KBASE.history({ by: 'agent', limit: 2000 }).filter((l) => l.after && l.at > since).length : 0;
  return `${AG.list.length > 1 ? AG.list.length + ' agents · ' : ''}round ${S.project.autoSteps || 0} · ${n} entries in 12 h`;
}
function nightLines() {
  const rows = [{ text: `${AG.list.length > 1 ? AG.list.length + ' agents working' : 'Agent working'} · round ${S.project.autoSteps || 0}`, big: true }];
  for (const a of AG.list) { const [label] = WA.agentState(ctx.env(), a); rows.push({ text: `${a.name} · ${a.status?.current && label !== 'paused' && a.id !== 'lead' ? a.status.current.slice(0, 48) : a.id === 'lead' ? ((S.project.log || []).filter((l) => !l.agent).slice(-1)[0]?.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · ').slice(0, 48) || label) : label}`, warn: label === 'waiting on you' }); }
  const asks = pendingAsks().length; if (asks) rows.push({ text: `${asks} question${asks > 1 ? 's' : ''} for you`, warn: true });
  return { rows, foot: dayLine() + (KA.screenHeld() ? ' · screen held on' : '') };
}
document.addEventListener('visibilitychange', () => {
  if (!S.settings) return;
  if (document.visibilityState === 'hidden' && S.settings.harkUrl && (S.settings.harkOn || {}).paused !== false && workingNow()) {
    harkLast = { key: 'pause|asleep', at: Date.now() };
    HARK.status({ state: 'pause', status: 'Paused: Safari not in front', detail: 'since ' + new Date().toTimeString().slice(0, 5) + ' · open the Arena tab to resume · ' + dayLine() }).catch(() => {});
  }
  // back in front: say so straight away, then carry on
  if (document.visibilityState === 'visible' && harkLast.key === 'pause|asleep') { harkLast = { key: '', at: 0 }; setTimeout(hubTick, 1500); }
});


  /** The lead is the chat on screen: its state read live for the Agents screen. */
  function leadStatus() {
    const d = S.diag?.auto || ''; const busy = A.isBusy();
    const state = S.running ? 'running' : S.sending || S.project.outbox ? 'sending' : busy || /waiting for the AI|settling|waiting for them to show|nudged/.test(d) ? 'thinking' : /^stopped|no tool block/.test(d) ? 'idle' : A.isConversation() ? 'waiting' : 'offline';
    const lead = (S.project.log || []).filter((l) => !l.agent);
    const cur = [...S.cards.values()].find((c) => c.current)?.current || lead.slice(-1)[0]?.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · ') || d;
    return { state, current: String(cur).slice(0, 120), round: lead.length, at: Date.now() };
  }
  /** This tab shows one of the extra agents' chats (the lead's loop leaves it alone). */
  const isAgentChat = (path = location.pathname) => AG.list.some((x) => x.id !== 'lead' && x.chatId && path.includes(x.chatId));

  return { api: agentsApi, hark: HARK, needYou, tick: hubTick, runAgents, continueClaim, newLeadChat, leadStatus, isAgentChat, redraw: agentsRedraw };
}
