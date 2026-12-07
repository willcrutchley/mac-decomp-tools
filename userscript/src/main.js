// Mac Decomp for Arena: an agent loop where Arena's model drives a local decompilation toolkit.
import * as A from './arena.js';
import { h, makeHost, diffPre, toast, setTheme } from './ui.js';
import { isDcBlock, parseBlock, brief, resultsMessage, foldSummary, marker } from './protocol.js';
import { makeTools } from './tools.js';
import { loadProject, saveProject, loadSettings, saveSettings, blobGet, blobSet, blobDel, kvGet, kvSet, Project, kbBackend } from './store.js';
import { KB } from './kb/store.js';
import { knowledgeTab, kbShow, sequenceSvg } from './kbtab.js';
import { getAsset } from './steam/assettools.js';
import { loadCompiler, compileKsy, runParser } from './kb/kaitai.js';
const KBASE = new KB(kbBackend);
// The Kaitai compiler: downloaded on first use (jsDelivr, ~6 MB) and kept on the device.
const KAITAI = {
  fetchText: async (url) => { const r = await SteamSession.net.get(url); if (r.status !== 200) throw new Error('HTTP ' + r.status + ' for the Kaitai compiler'); return new TextDecoder().decode(r.data); },
  cache: { get: () => blobGet('kaitai-compiler-0.11.0'), set: (t) => blobSet('kaitai-compiler-0.11.0', t) },
}; // the knowledge store (entities with evidence), shared by tools and the Knowledge tab
import { installEngine, installEngineFromFiles, engineInstalled, loadEngineAssets, extraCompilerAssets } from './assets.js';
import { Engine } from '../../engine/src/engine.js';
import { LIBS, libById, classifyAll, libManifest } from './libs.js';
import { fetchLibSource, libSourceGet } from './assets.js';
import { toU8 } from '../../engine/src/tar.js';
import { classesTab, ensureClassDB } from './classview.js';
import * as WS from './ws.js';
import { parseFunctionName } from '../../engine/src/classes.js';
import { assetsTab } from './assetstab.js';
import * as SteamSession from './steam/session.js';
import { bootBridge } from './steam/bridge.js';
import { setTeamLead, teamOf, teamLead, AG, loadAgents, saveAgents, makeAgentTools, guardWrite, takeInbox, deliver, roleBrief, agentById, workers, addAgent, removeAgent, pollAsks, answerAsk, pendingAsks } from './agents.js';
import * as KA from './keepalive.js';
import { makeHark } from './hark.js';
import * as WA from './wsagents.js';
import { makeRunner, readChat, replyText, helperReady, createChat, BUDGET } from './apiagents.js';
import { parseBlock as parseB, isDcBlock as isDcB } from './protocol.js';
import { PAGER } from './protocol.js';

const VERSION = '__VERSION__';
const S = {
  settings: null, project: null, engine: null,
  engineState: 'none', // none | installing | loading | ready | error
  engineMsg: '', progress: null,
  running: false, cards: new Map(), folds: new Map(),
  seenAtLoad: new Map(), // chat path -> Set of block keys present when the chat was first scanned
  paused: false, sheet: null, tab: 'home', sub: {},
};

const fnv = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
const save = () => (S.worker ? kvSet('agentstate:' + S.worker.id, workerState()) : saveProject(S.project));
const tools = () => {
  const t = makeTools({ engine: S.engine, project: S.project, kb: KBASE, kaitai: KAITAI, save, onProgress: (label, f) => { S.progress = f >= 1 ? null : { label, f }; redrawCards(); drawSheet(); } });
  return Object.assign(t, makeAgentTools({ actor: () => CUR_ACTOR, hark: () => (S.settings.harkUrl && S.settings.harkOn?.asks !== false ? HARK : null), needYou }));
};
// ---- several agents: commands run one at a time, each as the agent that sent it (claims, attribution) ----
let CUR_ACTOR = 'lead';
KBASE.guard = (actor, id) => guardWrite(actor, id);
KBASE.actor = 'lead';
let actorQ = Promise.resolve();
function asActor(actor, fn) {
  const run = actorQ.then(async () => { CUR_ACTOR = actor; KBASE.actor = actor; try { return await fn(); } finally { CUR_ACTOR = 'lead'; KBASE.actor = 'lead'; } });
  actorQ = run.catch(() => {});
  return run;
}
const HARK = makeHark({ net: SteamSession.net, getUrl: () => S.settings?.harkUrl, store: { get: () => kvGet('hark:activity'), set: (v) => kvSet('hark:activity', v) } });
/** Something needs the user: a notification on the phone when Hark is set up (questions send their own). */
function needYou(text, { notify = false } = {}) {
  toast(text, null, 8000);
  if (notify && S.settings.harkUrl && S.settings.harkOn?.needs !== false) HARK.notify({ title: 'Boundless decomp needs you', body: text }).catch(() => {});
}

// ---------- engine & binary ----------

async function sha256Hex(u8) {
  const d = await crypto.subtle.digest('SHA-256', u8.slice().buffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let enginePromise = null;
function startEngine() {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    if (!(await engineInstalled())) { S.engineState = 'none'; enginePromise = null; return null; }
    S.engineState = 'loading'; drawAll();
    let stage = 'loading files';
    try {
      const assets = await loadEngineAssets((label, f) => { S.engineMsg = `Loading ${label}…`; S.progress = { label: S.engineMsg, f }; drawSheet(); });
      stage = 'starting compiler/disassembler';
      const eng = await new Engine().init({ ...assets, extraCompilers: extraCompilerAssets((label, f) => { S.progress = f >= 1 ? null : { label, f }; drawSheet(); }) });
      const bin = await blobGet('binary');
      if (bin) {
        S.engineMsg = 'Reading the binary…'; drawSheet();
        const sha = S.project.binary?.sha;
        const dm = sha ? await kvGet('demangled:' + sha) : null;
        stage = 'reading the binary';
        const t = await eng.loadTarget(await toU8(bin), { demangled: dm, sha });
        if (!dm && sha) await kvSet('demangled:' + sha, t.functions.map((f) => f.pretty));
      }
      for (const im of S.project.images || []) {
        try {
          const b = await blobGet('image:' + im.name); if (!b) continue;
          S.engineMsg = `Reading ${im.name}…`; drawSheet();
          const dm2 = await kvGet('demangled:' + im.sha);
          const t2 = await eng.addImage(im.name, await toU8(b), { demangled: dm2, sha: im.sha });
          if (!dm2) await kvSet('demangled:' + im.sha, t2.functions.map((f) => f.pretty));
        } catch (e) { console.error('[DC] image', im.name, e); }
      }
      S.engine = eng; S.engineState = 'ready'; S.engineMsg = ''; S.progress = null;
      drawAll();
      return eng;
    } catch (e) {
      console.error('[DC] engine', e);
      S.engineState = 'error'; S.engineMsg = `[${stage}] ` + String(e.message || e) + ' · ' + String(e.stack || '').split('\n').slice(0, 3).join(' | ').slice(0, 300); S.progress = null; enginePromise = null;
      drawAll();
      return null;
    }
  })();
  return enginePromise;
}

async function loadBinaryFile(file) {
  const u8 = new Uint8Array(await file.arrayBuffer());
  const sha = await sha256Hex(u8);
  await blobSet('binary', u8);
  S.project.binary = { name: file.name, size: u8.length, sha };
  saveProject(S.project, true);
  if (S.engine) {
    const dm = await kvGet('demangled:' + sha);
    const t = await S.engine.loadTarget(u8, { demangled: dm, sha });
    if (!dm) await kvSet('demangled:' + sha, t.functions.map((f) => f.pretty));
    drawAll();
  } else {
    enginePromise = null;
    startEngine();
  }
  toast(`Loaded ${file.name} (${(u8.length / 1048576).toFixed(1)} MB).`);
}

/** Another binary of the same app (the launcher executable, a helper dylib): kept beside the main one, switched to with the `image` tool. */
async function addImageFile(file) {
  const u8 = new Uint8Array(await file.arrayBuffer());
  const sha = await sha256Hex(u8);
  if (sha === S.project.binary?.sha) throw new Error('that is already the main binary');
  let name = (file.name || 'image').split('/').pop().replace(/^[0-9a-f]{8}-/, '');
  S.project.images = (S.project.images || []).filter((i) => i.name !== name && i.sha !== sha);
  await blobSet('image:' + name, u8);
  S.project.images.push({ name, size: u8.length, sha });
  saveProject(S.project, true);
  if (S.engine) {
    const dm = await kvGet('demangled:' + sha);
    const t = await S.engine.addImage(name, u8, { demangled: dm, sha });
    if (!dm) await kvSet('demangled:' + sha, t.functions.map((f) => f.pretty));
  }
  drawAll();
  toast(`Added ${name} (${(u8.length / 1048576).toFixed(1)} MB). The AI switches to it with \`image ${name}\`.`);
}
async function removeImage(name) {
  S.project.images = (S.project.images || []).filter((i) => i.name !== name);
  saveProject(S.project, true);
  await blobDel('image:' + name).catch(() => {});
  S.engine?.removeImage(name);
  drawAll();
}

// ---------- the tool loop ----------

function blockKey(text, idx) { return A.chatPath() + '|' + fnv(text) + '|' + idx; }
const TOOL_TIMEOUT = 10 * 60e3;
const MAX_NUDGES = 5; // consecutive AI replies without a tool block that are answered automatically

/** Answer for an AI reply that has no tool block, so the automatic loop never stops on it. */
function nudgeMessage(n) {
  return [marker(S.project.id, 'results'), '### (no tool block)', '```',
    `Your last message had no \`dc\` tool block, so nothing ran (automatic reply ${n} of ${MAX_NUDGES} in a row).`,
    'Keep going: pick the next function or step and send a `dc` block. Results always come back automatically.',
    '```'].join('\n');
}

/** Run blocks whose commands haven't run yet, then send the results back. */
async function runBlocks(cards, { auto }) {
  if (S.running) return;
  if (S.worker) return workerRunBlocks(cards, { auto });
  if (!S.engine) {
    await startEngine();
    if (!S.engine) { toast('The engine isn’t ready. Open the DC panel → Setup.', { label: 'Open', fn: () => openSheet('setup') }); return; }
  }
  const onlyAssets = cards.every((c) => c.parsed.cmds.every((x) => ['steam', 'assets', 'asset', 'assetfetch', 'more'].includes(x.tool)));
  if (!S.engine.target && !onlyAssets) { toast('Load the game binary first (DC panel → Setup).', { label: 'Open', fn: () => openSheet('setup') }); return; }
  S.running = true;
  const results = [];
  try {
    const t = tools();
    for (const card of cards) {
      card.state = 'running'; card.startedAt = Date.now(); drawCard(card);
      const out = [];
      for (const e of card.parsed.errors) out.push({ tool: 'parse', args: '', error: e });
      for (const c of card.parsed.cmds) {
        card.current = `${c.tool} ${c.args}`.trim(); drawCard(card);
        await new Promise((r) => setTimeout(r, 30));
        try {
          // a tool that never settles (a stalled download, a hung compile) must not stop the loop
          let timer;
          const r = await Promise.race([asActor('lead', () => t[c.tool]({ args: c.args, sections: c.sections })),
            new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${c.tool} did not finish within ${TOOL_TIMEOUT / 60000} minutes; it was abandoned`)), TOOL_TIMEOUT); })])
            .finally(() => clearTimeout(timer));
          out.push({ tool: c.tool, args: c.args, output: r.output, summary: r.summary, data: r.data });
        } catch (e) {
          out.push({ tool: c.tool, args: c.args, error: String(e.message || e) });
        }
      }
      card.results = out; card.state = 'done'; card.current = null; card.ms = Date.now() - (card.startedAt || Date.now());
      // the run log behind Home's status card and the chat cards' timing
      (S.project.log ||= []).push({ at: Date.now(), ms: Date.now() - (card.startedAt || Date.now()), cmds: out.map((r) => ({ tool: r.tool, args: (r.args || '').slice(0, 80), summary: r.summary || '', error: r.error ? String(r.error).slice(0, 160) : '' })) });
      if (S.project.log.length > 300) S.project.log.splice(0, S.project.log.length - 300);
      S.project.ran[card.key] = { at: Date.now(), results: out.map((r) => ({ tool: r.tool, args: r.args, summary: r.summary, error: r.error, output: (r.output || '').slice(0, 20000), data: r.data })) };
      results.push(...out);
      drawCard(card);
    }
    save();
  } finally {
    S.running = false;
  }
  if (!results.length) results.push({ tool: 'parse', args: '', error: 'The tool block contained no commands. Put one command per line (see the brief).' });
  const notes = takeInbox('lead'); if (notes) results.unshift({ tool: 'messages', args: '', output: notes, summary: 'notes' });
  const msg = resultsMessage(S.project.id, results, S.settings.resultBudget === 14000 ? 40000 : S.settings.resultBudget);
  if (auto) {
    S.project.autoSteps = (S.project.autoSteps || 0) + 1;
    if (S.project.autoSteps > S.settings.maxAutoSteps) {
      S.paused = true;
      toast(`Paused after ${S.settings.maxAutoSteps} automatic rounds.`, { label: 'Send results', fn: () => { S.project.autoSteps = 0; S.paused = false; enqueue(msg); } }, 0);
      for (const c of cards) { c.state = 'old'; drawCard(c); } // show a Run button instead of silently dropping them
      return;
    }
  }
  for (const c of cards) { c.sent = true; c.sig = null; drawCard(c); }
  enqueue(msg);
}

async function send(text) {
  await A.clearBlocker();
  const r = await A.sendToArena(text, { autoSend: S.settings.autoSend });
  if (!r.ok) toast(r.message || 'Couldn’t reach Arena’s message box (' + r.reason + ').');
  else if (!r.sent) toast(S.settings.autoSend ? 'The results are in Arena’s message box, but Send didn’t go through. Tap Send.' : 'Results are ready in Arena’s message box. Review and tap Send.');
  return r;
}

// ---- outbox: results are retried until a new results message is seen in the transcript ----
function sendLog(msg) {
  S.sendLog = [...(S.sendLog || []), new Date().toTimeString().slice(0, 8) + ' ' + msg].slice(-12);
  console.log('[DC] send', msg);
}
/** Id of the newest message in the transcript, or null when Arena's layout has no ids. */
const lastMsgId = () => { const m = A.transcriptMessages(); return m.length ? m[m.length - 1].id : null; };
/**
 * Has the queued message reached the chat? With message ids: a user message newer than the one
 * that was last when it was queued (counting bubbles fails once Arena unloads older messages).
 */
function delivered(ob) {
  const m = A.transcriptMessages();
  if (m.length && ob.lastId) { const last = m[m.length - 1]; return last.user && last.id !== ob.lastId; }
  return A.resultBubbleCount(S.project.id) > ob.baseline;
}
function enqueue(text) {
  S.lastEnqueue = Date.now();
  S.project.outbox = { text, path: A.chatPath(), baseline: A.resultBubbleCount(S.project.id), lastId: lastMsgId(), tries: 0, next: 0, at: Date.now() };
  save();
  sendLog('queued ' + text.length + ' chars');
  pumpOutbox();
}
async function pumpOutbox() {
  const ob = S.project.outbox;
  if (!ob || S.sending || S.running) return;
  if (ob.path !== A.chatPath()) {
    // a new chat gets its id in the URL after the first message: follow it
    if (!A.isConversation(ob.path) && A.isConversation()) { ob.path = A.chatPath(); save(); } else return;
  }
  if (delivered(ob)) { sendLog('delivered (seen in chat)'); S.project.outbox = null; save(); return; }
  if (Date.now() < ob.next || A.isBusy()) return;
  S.sending = true;
  try {
    ob.tries++;
    await A.clearBlocker();
    let ed = null;
    for (let i = 0; i < 50 && !(ed = A.findEditor()); i++) { await A.clearBlocker(); await A.sleep(200); }
    if (!ed) { sendLog(`try ${ob.tries}: no message box` + (A.composerBlocked() ? ' (task prompt showing)' : '')); }
    else {
      const r = await A.sendToArena(ob.text, { autoSend: S.settings.autoSend });
      sendLog(`try ${ob.tries}: ` + (r.ok ? (r.sent ? 'sent' : 'written, ' + r.reason) : r.reason) + (A.lastWriteMethod ? ' via ' + A.lastWriteMethod : ''));
      if (r.ok && !S.settings.autoSend) { S.project.outbox = null; save(); toast('Results are ready in Arena’s message box. Review and tap Send.'); return; }
      if (r.ok && r.sent) {
        for (let i = 0; i < 40; i++) {
          await A.sleep(250);
          if (delivered(ob) || A.isBusy()) { sendLog('confirmed'); S.project.outbox = null; save(); return; }
        }
        sendLog('sent, but no new message appeared in 10 s; retrying');
      }
    }
    // never give up: keep retrying (every 15 s at most) until the results appear in the chat
    if (ob.tries === 8) toast('Still trying to deliver the tool results to Arena (see DC → Setup → Status).', { label: 'Discard', fn: () => { S.project.outbox = null; save(); } }, 15000);
    ob.next = Date.now() + Math.min(15000, 1000 * ob.tries);
    save();
  } catch (e) {
    sendLog('error: ' + (e && e.message || e));
    ob.next = Date.now() + 3000;
  } finally {
    S.sending = false;
  }
}

// ---------- scanning the transcript ----------

let scanning = false;
// ---- keep the screen on while the loop is working (iOS suspends a page as soon as the screen locks) ----
let wakeLock = null, lastActivity = 0;
// the wake lock itself is held by the hub's tick (keepalive.js), which also counts the frames' agents
function keepAwake(active) { if (active) lastActivity = Date.now(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wakeLock = null; scan(); if (!S.worker && S.settings) hubTick(); } });

async function scan() {
  if (scanning) return;
  scanning = true;
  try {
    setTheme(A.detectTheme());
    if (S.settings.hideTaskPrompt) A.hideTaskPrompt();
    keepAwake(A.isBusy() || S.running);
    foldMessages();
    const now = Date.now();
    const busy = A.isBusy();
    const path = A.chatPath();
    const blocks = A.codeBlocks().filter((b) => isDcBlock(b.text, b.lang));
    const firstScan = !S.seenAtLoad.has(path);
    if (firstScan) S.seenAtLoad.set(path, new Set());
    const seen = new Set();
    const counts = new Map();
    const msgs = A.transcriptMessages();
    const lastMsg = msgs[msgs.length - 1] || null;
    S.diag = { t: now, busy, running: S.running, paused: S.paused, blocks: blocks.length, err: S.diag?.err || '', states: '' };
    for (const b of blocks) {
     try {
      const base = fnv(b.text);
      const idx = counts.get(base) || 0;
      counts.set(base, idx + 1);
      const msgEl = A.messageOf(b.el), msgId = msgEl?.getAttribute('data-chat-message-id') || msgEl?.id || null;
      let key = blockKey(b.text, idx);
      if (msgId) { const inMsg = blocks.filter((x) => A.messageOf(x.el) === msgEl); key = 'm:' + msgId + ':' + inMsg.indexOf(b); }
      seen.add(b.el);
      let card = S.cards.get(b.el);
      if (!card) {
        const host = makeHost('card');
        card = { el: b.el, ...host, key, raw: null, changed: now, state: 'pending', results: null };
        S.cards.set(b.el, card);
      }
      if (card.host.nextElementSibling !== b.el || !card.host.isConnected) b.el.before(card.host);
      if (!b.el.hasAttribute('data-dc-hidden')) b.el.setAttribute('data-dc-hidden', '');
      card.msgId = msgId;
      if (b.text !== card.raw) { card.raw = b.text; card.key = key; card.changed = now; card.parsed = parseBlock(b.text); card.final = false; }
      if (firstScan) S.seenAtLoad.get(path).add(key);
      const ran = S.project.ran[card.key];
      if (ran && card.state !== 'running') { card.state = 'done'; card.results = ran.results; }
      if (!card.final && !busy && now - card.changed > 1200) card.final = true;
      if (card.state === 'pending' && card.final === false && !busy && now - card.changed > 6000) card.final = true; // never wait forever
      if (card.final && card.state === 'pending') {
        // with message ids: only blocks in the newest message (the AI's unanswered reply) run, even after a reload;
        // without them: blocks that were already on screen when the page loaded are old
        if (lastMsg) card.state = card.msgId && card.msgId === lastMsg.id && !lastMsg.user ? 'ready' : 'old';
        else card.state = S.seenAtLoad.get(path).has(card.key) ? 'old' : 'ready';
      }
      if (lastMsg && card.state === 'old' && card.msgId === lastMsg.id && !lastMsg.user && !S.project.ran[card.key]) card.state = 'ready';
      drawCard(card);
     } catch (e) { S.diag.err = 'block: ' + (e && e.message || e); console.error('[DC] block', e); }
    }
    for (const [el, c] of S.cards) if (!seen.has(el) || !el.isConnected) { c.host.remove(); S.cards.delete(el); }
    // Auto-run: every finished, never-run block that appeared while this page was open.
    const all = A.sortChrono([...S.cards.values()], (c) => c.el);
    S.diag.states = all.slice(-3).map((c) => c.state + (c.final ? '' : '*')).join(' ');
    const ob = S.project.outbox;
    if (ob && !S.running) pumpOutbox();
    const outboxHere = ob && (ob.path === path || !A.isConversation(ob.path));
    if (S.settings.autoRun && !S.running && !S.sending && !S.paused && !busy && !outboxHere) {
      if (lastMsg) autoRespond(lastMsg, all, now);
      else {
        // an older card that never settles must not block the newest ones
        const newest = all.slice(-3);
        const ready = newest.filter((c) => c.state === 'ready' && c.final);
        const stillStreaming = newest.some((c) => !c.final && now - c.changed < 15000);
        if (ready.length && !stillStreaming) runBlocks(A.sortChrono(ready, (c) => c.el), { auto: true });
      }
    }
  } catch (e) {
    console.error('[DC] scan', e); S.diag = { ...(S.diag || {}), err: 'scan: ' + (e && e.message || e) };
  } finally {
    scanning = false;
  }
}

/**
 * The automatic loop: whenever the newest message is the AI's and its turn is over, answer it —
 * run its tool blocks, resend results that never arrived, or nudge it when it sent no block.
 */
function autoRespond(last, all, now) {
  // an extra agent's chat opened in this tab: the workspace already runs it in the background, so don't answer twice
  if (!S.worker && AG.list.some((x) => x.id !== 'lead' && x.chatId && location.pathname.includes(x.chatId))) { S.diag.auto = 'this is an extra agent’s chat: the workspace answers it in the background'; return; }
  if (S.claim) { S.diag.auto = 'starting an agent’s chat in this tab'; return; }
  if (!S.worker && A.isConversation() && S.project.leadPath !== location.pathname) { S.project.leadPath = location.pathname; save(); } // the lead's chat, to come back to
  if (last.user) { S.diag.auto = 'waiting for the AI'; return; }
  const text = last.el.textContent || '';
  if (!S.lastReply || S.lastReply.id !== last.id || S.lastReply.len !== text.length) S.lastReply = { id: last.id, len: text.length, changed: now };
  const quiet = now - S.lastReply.changed;
  const mine = all.filter((c) => c.msgId === last.id);
  const st = (S.project.auto[last.id] ||= {});
  const justAnswered = now - (S.lastEnqueue || 0) < 20000;
  if (mine.length) {
    if (mine.some((c) => !c.final || c.state === 'running')) { S.diag.auto = 'reply still settling'; return; }
    const ready = mine.filter((c) => c.state === 'ready');
    if (ready.length) { S.diag.auto = 'running the newest blocks'; S.nudges = 0; runBlocks(A.sortChrono(ready, (c) => c.el), { auto: true }); return; }
    // every block ran but no answer is in the chat (results lost, page reloaded, send failed): send them again
    if (justAnswered || quiet < 8000 || (st.resent || 0) >= 3 || now - (st.at || 0) < 20000) { S.diag.auto = 'results sent; waiting for them to show'; return; }
    const results = mine.flatMap((c) => S.project.ran[c.key]?.results || c.results || []);
    if (!results.length) { for (const c of mine) { delete S.project.ran[c.key]; c.state = 'ready'; } return; }
    st.resent = (st.resent || 0) + 1; st.at = now; save();
    sendLog('resending results for the newest reply (' + st.resent + ')');
    enqueue(resultsMessage(S.project.id, results, S.settings.resultBudget === 14000 ? 40000 : S.settings.resultBudget));
    return;
  }
  // no tool block in the reply
  if (!S.settings.nudge) { S.diag.auto = 'reply has no tool block (automatic nudges are off)'; return; }
  if (quiet < 4000 || justAnswered) { S.diag.auto = 'reply still settling'; return; }
  if (st.nudged) { S.diag.auto = 'nudged; waiting'; return; }
  if ((S.nudges || 0) >= MAX_NUDGES) { if (!S.diag.auto?.startsWith('stopped') && !S.worker) needYou('The agent stopped: ' + MAX_NUDGES + ' replies in a row without a tool block.', { notify: true }); S.diag.auto = `stopped after ${MAX_NUDGES} replies without a tool block`; return; }
  S.nudges = (S.nudges || 0) + 1; st.nudged = true; st.at = now; save();
  sendLog('reply had no tool block; nudging (' + S.nudges + ')');
  enqueue(nudgeMessage(S.nudges));
}

function foldMessages() {
  if (!S.settings.fold) return;
  for (const el of A.markerBubbles()) {
    let f = S.folds.get(el);
    if (!f) {
      const host = makeHost('fold');
      f = { ...host, open: false, text: el.innerText || el.textContent };
      S.folds.set(el, f);
      const draw = () => f.box.replaceChildren(
        h('button.fold', { onclick: () => { f.open = !f.open; draw(); } }, h('span.tag', 'DC'), h('span.t', foldSummary(f.text)), h('span.muted.small', f.open ? 'Hide' : 'Show')),
        f.open ? h('div.foldraw', f.text) : '',
      );
      draw();
    }
    if (!el.hasAttribute('data-dc-hidden')) el.setAttribute('data-dc-hidden', '');
    if (f.host.nextElementSibling !== el) el.before(f.host);
  }
  for (const [el, f] of S.folds) if (!el.isConnected) { f.host.remove(); S.folds.delete(el); }
}

// ---------- in-chat cards ----------

function redrawCards() { for (const c of S.cards.values()) drawCard(c); }

function drawCard(card) {
  const p = card.parsed || { cmds: [], errors: [] };
  const sig = JSON.stringify([card.state, card.current, card.results?.length, card.open, card.raw?.length, S.progress?.f?.toFixed(2), S.engineState]);
  if (sig === card.sig) return;
  card.sig = sig;
  const tag = { pending: ['…', ''], ready: ['queued', 'run'], running: ['running', 'run'], done: ['done', 'ok'], old: ['not run', 'warn'] }[card.state] || ['', ''];
  const rows = p.cmds.map((c, i) => {
    const r = card.results?.[i + p.errors.length] || card.results?.find((x) => x.tool === c.tool && x.args === c.args);
    const sum = r ? h('span.small', { style: { color: r.error ? 'var(--bad)' : /rejected|fail/i.test(r.summary || '') ? 'var(--warn)' : 'var(--ok)', whiteSpace: 'nowrap' } }, r.error ? 'error' : r.summary || 'done') : null;
    return h('div.row', { style: { gap: '10px' } }, h('div.cmd.grow', `${c.tool} ${c.args.length > 60 ? c.args.slice(0, 60) + '…' : c.args}`), sum);
  });
  const body = [];
  if (card.open && card.results) {
    for (const r of card.results) {
      body.push(h('div.small.muted', { style: { margin: '8px 0 4px' } }, `${r.tool} ${r.args}`));
      if (r.error) body.push(h('pre', { style: { color: 'var(--bad)' } }, r.error));
      else if (r.tool === 'check') body.push(diffPre(r.output || ''));
      else body.push(h('pre', r.output || ''));
    }
  }
  const actions = [];
  if (card.results) actions.push(h('button.small.ghost', { onclick: () => { card.open = !card.open; drawCard(card); } }, card.open ? 'Hide output' : 'Show output'));
  if (card.state === 'old' || (card.state === 'ready' && !S.settings.autoRun)) actions.push(h('button.small.primary', { onclick: () => runBlocks([card], { auto: false }) }, 'Run'));
  if (card.state === 'done') actions.push(h('button.small', { onclick: () => { delete S.project.ran[card.key]; card.results = null; runBlocks([card], { auto: false }); } }, 'Run again'));
  card.box.replaceChildren(h('div.card',
    h('div.row', h('span.tag', { style: { fontWeight: 700 } }, 'DC'), h('div.grow.small.muted', card.current ? 'Running ' + card.current : `${p.cmds.length} command${p.cmds.length === 1 ? '' : 's'}${card.state === 'done' && card.ms ? ` · done in ${(card.ms / 1000).toFixed(1)} s` : ''}`), h('span.tag.' + tag[1], card.state === 'done' ? (card.sent ? 'results sent' : 'done') : tag[0])),
    card.state === 'running' && S.progress ? h('div', { style: { margin: '6px 0' } }, h('div.small.muted', S.progress.label), h('div.bar', h('i', { style: { width: Math.round(S.progress.f * 100) + '%' } }))) : null,
    rows, p.errors.map((e) => h('div.small', { style: { color: 'var(--bad)' } }, e)),
    body,
    actions.length ? h('div.row.end', { style: { marginTop: '6px' } }, actions) : null,
  ));
}

// ---------- the panel ----------

let launcher = null;
function drawLauncher() {
  if (!launcher) { launcher = makeHost('launcher'); document.body.append(launcher.host); }
  if (!launcher.host.isConnected) document.body.append(launcher.host);
  launcher.box.replaceChildren(h('button.launcher', { onclick: () => (S.sheet ? closeSheet() : openSheet()) , title: 'Mac Decomp' }, 'DC', S.engineState !== 'ready' || !S.engine?.target ? h('span.dot') : null));
}

function openSheet(tab) {
  if (tab) S.tab = tab;
  if (!S.sheet) { S.sheet = makeHost('sheet'); S.sheet.root.prepend(h('style', WS.WS_CSS)); document.body.append(S.sheet.host); }
  drawSheet();
}
function closeSheet() { S.sheet?.host.remove(); S.sheet = null; }
function drawAll() { drawLauncher(); drawSheet(); redrawCards(); }

// The workspace, built to the design canvas (ws.js has the screens). Five sections in a bottom bar; each keeps
// a stack of pages opened from it (an entry, a function, a class), with Back.
const LEGACY = { fns: ['code', null], classes: ['types', null], headers: ['more', 'headers'], assets: ['more', 'assets'], setup: ['more', 'settings'], kb: ['more', 'knowledge'] };
S.ui = S.ui || {}; S.stack = S.stack || {};
const page = () => (S.stack[S.tab] || []).slice(-1)[0] || null;
const push = (p) => { (S.stack[S.tab] ||= []).push(p); drawSheet(); };
const wsState = { parse: {}, records: {}, asked: [], storage: null };
function wsEnv() {
  const t = () => S.engine?.target || null;
  const env = {
    S, kb: KBASE, kaitai: KAITAI, steam: SteamSession, toast, send,
    target: t,
    redraw: () => drawSheet(), redrawAll: () => drawAll(),
    go: (tab, sub) => { S.tab = tab; S.stack[tab] = sub ? [{ kind: 'sub', id: sub }] : []; drawSheet(); },
    tabState: (k) => S.ui[k], setTabState: (k, v) => { S.ui[k] = v; drawSheet(); },
    isGame: (f) => !libTagsOf(t()).has(f.name), libOf: (f) => libTagsOf(t()).get(f.name) || null, libName: (id) => libById(id)?.name || id,
    openEntity: (id) => { const e = KBASE.get(id) || KBASE.resolve(id); if (!e) return toast('Not in the store yet.'); push({ kind: 'entity', id: e.id }); },
    openFunction: (name) => push({ kind: 'fn', id: name }),
    openClass: (name) => push({ kind: 'class', id: name }),
    classDB: () => { const tt = t(); if (!tt) return null; if (tt.classDB) return tt.classDB; ensureClassDB(S, () => drawSheet()); return null; },
    vtableSlotOf: (fn) => { const db = t()?.classDB; if (!db) return null; for (const c of db.classes.values()) { const g = c.vtable?.groups?.[0]; if (!g) continue; const i = g.slots.findIndex((x) => x.name === fn); if (i >= 0) return i; } return null; },
    fileOfClass: (name) => KBASE.resolve(name, 'type')?.data?.file || null,
    callersOf: (f) => { const x = t()?.xrefs; if (!x) return null; const ks = new Set([...(x.callers[f.name] || []), ...(f.aliases || []).flatMap((a) => x.callers[a] || [])]); const om = /^[-+]\[\S+ (\S+)\]$/.exec(f.name); if (om) for (const k of x.callers['sel:' + om[1]] || []) ks.add(k); return [...ks].map((k) => t().functions[k]).filter(Boolean); },
    indexCallers: () => tools().xrefs({ args: t().functions[0].name }).then(() => drawSheet()).catch((e) => toast(e.message)),
    homeTodo: () => { if (KBASE.ready && !homeTodoBusy && (!homeTodo || Date.now() - homeTodoAt > 300e3)) { homeTodoAt = Date.now(); homeTodoBusy = true; setTimeout(() => tools().todo({ args: 'quick' }).then((r) => { homeTodo = r.output.split('\n').slice(1, 4).map((l) => l.replace(/^\s*\d+\.\s*/, '')); }).catch(() => { homeTodo = []; }).finally(() => { homeTodoBusy = false; if (S.tab === 'home') drawSheet(); }), 800); } return homeTodo; },
    buildCatalogues: () => kbCtx.buildCatalogues(),
    branch: () => SteamSession.S.branch || 'public',
    sequence: (f) => sequenceSvg(KBASE, f, (id) => env.openEntity(id)),
    parseState: (id) => wsState.parse[id] || null,
    runParse: async (e, path) => {
      const st = (wsState.parse[e.id] = { asset: path, busy: true }); drawSheet();
      try { const { b } = await getAsset(path); const ksc = await loadCompiler(KAITAI); const { Parser } = await compileKsy(ksc, e.data.ksy, (n) => KBASE.getKind('format', n)?.data?.ksy || null); st.bytes = b; st.res = runParser(Parser, b); } catch (err) { st.err = err.message; }
      st.busy = false; drawSheet();
    },
    recordsState: (id) => wsState.records[id] || null,
    loadRecords: (e) => { wsState.records[e.id] = null; getAsset(e.data.asset).then(({ b }) => { wsState.records[e.id] = WS.decodeRecords(b, e.data.asset); }).catch((err) => { wsState.records[e.id] = { err: err.message }; }).finally(() => drawSheet()); wsState.records[e.id] = undefined; },
    loadLayout: (e) => { const k = 'layout:' + e.id; if (wsState.records[k] !== undefined) return; wsState.records[k] = null; getAsset(e.data.asset).then(({ b }) => { wsState.records[k] = { root: JSON.parse(new TextDecoder().decode(b)) }; }).catch((err) => { wsState.records[k] = { err: err.message }; }).finally(() => drawSheet()); },
    manifestFiles: (re) => (SteamSession.S.manifest?.files || []).filter((f) => re.test(f.name)),
    isOnDevice: (name) => !!SteamSession.S.have[name],
    images: () => S.engine?.images ? [...S.engine.images.entries()].map(([n, im]) => ({ name: n === 'main' ? (S.project.binary?.name || 'boundless.dylib').replace(/^.*\//, '') : n, file: n, functions: im.functions.length })) : [],
    asked: () => SteamSession.S.asked || [],
    storage: () => { if (!wsState.storage && navigator.storage?.estimate) { wsState.storage = {}; navigator.storage.estimate().then((x) => { wsState.storage = x; drawSheet(); }).catch(() => {}); } return wsState.storage && wsState.storage.quota ? wsState.storage : null; },
    classesTab: () => classesTab(S, classCtx),
    AG, agents: agentsApi, push, back: () => { S.stack[S.tab]?.pop(); drawSheet(); },
    leadStatus: () => {
      const d = S.diag?.auto || ''; const busy = A.isBusy();
      const state = S.running ? 'running' : S.sending || S.project.outbox ? 'sending' : busy || /waiting for the AI|settling|waiting for them to show|nudged/.test(d) ? 'thinking' : /^stopped|no tool block/.test(d) ? 'idle' : A.isConversation() ? 'waiting' : 'offline';
      const lead = (S.project.log || []).filter((l) => !l.agent);
      const cur = [...S.cards.values()].find((c) => c.current)?.current || lead.slice(-1)[0]?.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · ') || d;
      return { state, current: String(cur).slice(0, 120), round: lead.length, at: Date.now() };
    },
    lockRefused: () => !!S.lockRefused, newLeadChat, ka: { timeline: KA.timeline, totals: KA.totals, dur: KA.dur, screenHeld: KA.screenHeld },
    tests: { T: KA.T, TESTS: KA.TESTS, run: (id) => KA.runTest(id, { hark: HARK }) },
    hark: HARK, saveSettings: () => saveSettings(S.settings),
  };
  return env;
}
let wsEnvCache = null;

function drawSheet() {
  if (!S.sheet) return;
  if (LEGACY[S.tab]) { const [tb, sub] = LEGACY[S.tab]; S.tab = tb; S.stack[tb] = sub ? [{ kind: 'sub', id: sub }] : []; }
  if (S.tab === 'net') { S.tab = 'more'; S.stack.more = [{ kind: 'sub', id: 'network' }]; }
  if (!['home', 'agents', 'code', 'types', 'more'].includes(S.tab)) S.tab = 'home';
  if (!KBASE.ready) KBASE.load().then(() => drawSheet());
  kbImportOnce();
  const env = (wsEnvCache ||= wsEnv());
  const p = page();
  let body;
  try { body = p ? pageBody(env, p) : S.tab === 'code' ? WS.code(env) : S.tab === 'types' ? WS.types(env) : S.tab === 'agents' ? WA.agentsScreen(env) : S.tab === 'more' ? WS.moreHub(env) : homeWithAgents(env); }
  catch (e) { console.error('[DC] screen', e); body = [h('div', { style: { color: 'var(--red)', padding: '12px' } }, 'This screen hit an error: ' + e.message)]; }
  const back = p ? h('button.x-link', { style: { fontSize: '14px', margin: '0 4px 10px' }, onclick: () => { S.stack[S.tab].pop(); drawSheet(); } }, '‹ Back') : null;
  const nav = [['home', 'Home', '⌂'], ['agents', 'Agents', '⚇'], ['code', 'Code', '{ }'], ['types', 'Types', '▤'], ['more', 'More', '⋯']];
  S.sheet.box.replaceChildren(h('div.ws.wsx',
    h('div.wsbar', h('span.x-m12.x-grow', S.engine?.target && S.engine.target.imageName && S.engine.target.imageName !== 'main' ? 'image: ' + S.engine.target.imageName : ''), h('button.x-link', { style: { fontSize: '14px' }, onclick: closeSheet }, 'Close')),
    h('div.body', back, body),
    h('nav.bnav', nav.map(([id, label, icon]) => h('button' + (S.tab === id ? '.on' : ''), { onclick: () => { if (S.tab === id) S.stack[id] = []; S.tab = id; drawSheet(); } }, h('span.ic', icon), h('span', label)))),
  ));
}

/** A page opened from a section: an entry (specialised by kind), a function, a class, or a More sub-page. */
function pageBody(env, p) {
  if (p.kind === 'fn') return WS.functionPage(env, p.id);
  if (p.kind === 'agent') return WA.agentPage(env, p.id);
  if (p.kind === 'chat') return WA.chatPage(env, p.id);
  if (p.kind === 'class') return WS.classPage(env, p.id);
  if (p.kind === 'entity') {
    const e = KBASE.get(p.id); if (!e) return [h('div.x-t2', 'That entry no longer exists.')];
    if (e.kind === 'type') return WS.classPage(env, e.name);
    if (e.kind === 'component') return [...WS.componentPage(env, e), ...kbShow(kbCtx, 'entity:' + e.id, { view: 'entity', sel: e.id }).slice(1)];
    if (e.kind === 'message') return [...WS.messagePage(env, e), ...kbShow(kbCtx, 'entity:' + e.id, { view: 'entity', sel: e.id }).slice(1)];
    if (e.kind === 'format') return WS.formatPage(env, e);
    if (e.kind === 'schema') return WS.schemaPage(env, e);
    if (e.kind === 'layout') return WS.layoutPage(env, e);
    return kbShow(kbCtx, 'entity:' + e.id, { view: 'entity', sel: e.id });
  }
  if (p.kind === 'sub') {
    const id = p.id;
    if (id === 'activity') return WS.activity(env);
    if (id === 'network') return WS.network(env);
    if (id === 'tasks') return WA.tasksScreen(env);
    if (id === 'wishes') return WA.wishesScreen(env);
    if (id === 'keeprunning') return WA.keepRunning(env);
    if (id === 'checks') return WA.deviceChecks(env);
    if (id === 'lockstatus') return WA.lockStatus(env);
    if (id === 'formats') return WS.formats(env);
    if (id === 'gamedata') return listOf(env, 'schema', 'Game data', 'JSON and msgpack data the game reads');
    if (id === 'layouts') return listOf(env, 'layout', 'GUI layouts', 'layouts and the screen classes that load them');
    if (id === 'render') return WS.render(env);
    if (id === 'console') return WS.consoleCatalogue(env);
    if (id === 'strings') return listOf(env, 'string', 'Strings', 'localised GUI_ ids');
    if (id === 'sounds') return listOf(env, 'sound', 'Audio events', 'Wwise events and banks');
    if (id === 'endpoints') return listOf(env, 'endpoint', 'HTTP endpoints', 'method, path, caller');
    if (id === 'knowledge') return kbShow(kbCtx, 'more/kb', {});
    if (id === 'search') return kbShow(kbCtx, 'more/search', { view: 'list', q: '' });
    if (id === 'assets') return [...WS.assetsSummary(env), h('div.wsclassic', assetsTab(assetsCtx))];
    if (id === 'headers') return [h('div.wsclassic', headersTab())];
    if (id === 'settings') return [h('div.wsclassic', setupTab())];
  }
  return [h('div.x-t2', 'Unknown page.')];
}
/** Home, with the agents strip and anything that needs the user right under the status card. */
function homeWithAgents(env) { const out = WS.home(env); const extra = WA.homeAgents(env); if (extra.length && out.length > 1) out.splice(2, 0, ...extra); return out; }
function listOf(env, kind, title, sub) {
  const items = KBASE.ready ? KBASE.list(kind).sort((a, b) => a.name.localeCompare(b.name)) : [];
  return [h('div.x-head', h('div.x-grow', h('div.x-title', title), h('div.x-sub', `${items.length} · ${sub}`))),
    h('div.x-card', items.length ? h('div.x-list', items.map((e) => h('button', { onclick: () => env.openEntity(e.id) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px', wordBreak: 'break-all' } }, e.name), h('span.x-tag', e.confidence))))) : h('div.x-t2', `None yet. The agent records these with kb set ${kind} (kb kinds says what each holds).`))];
}

/**
 * Remove everything the agent has written: the knowledge store and its change log, function progress
 * (sources, matches, notes), project headers and per-binary build settings. Keeps the binaries, engine files,
 * Steam sign-in and downloads, and settings. Source files and Objective-C classes are re-imported afterwards.
 */
async function resetAgentWork() {
  const n = await KBASE.resetToBaseline();
  const p = S.project;
  p.fns = {}; p.headers = {}; p.imageFlags = {}; p.log = []; p.autoSteps = 0;
  saveProject(p, true);
  homeTodo = null; homeTodoAt = 0;
  toast(`Agent work removed: ${n.removed} entries deleted, ${n.restored} restored to the first scan; ${n.kept + n.restored} baseline entries kept.`);
  drawAll();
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
async function newLeadChat({ hard = false } = {}) {
  const t = S.engine?.target; if (!t) return toast('Load the binary first.');
  if (!(await helperReady())) return toast('Needs the page helper script (mac-decomp-page.user.js) to open a new chat.');
  try {
    S.paused = true;
    if (hard) {
      await resetAgentWork();
      AG.list = AG.list.filter((a) => a.id === 'lead'); AG.tasks = []; AG.claims = {}; AG.inbox = {}; AG.asks = []; AG.seq = 1;
      saveAgents(); syncFrames();
    }
    const lead = agentById('lead');
    const text = brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: '' }) + (AG.list.length > 1 ? roleBrief(lead) : '') + (hard ? '' : handover());
    toast(hard ? 'Reset done; opening a new chat for the lead…' : 'Opening a new chat for the lead…');
    const { chatId } = await createChat(text);
    S.project.outbox = null; S.project.autoSteps = 0; S.nudges = 0; saveProject(S.project, true);
    await new Promise((r) => setTimeout(r, 600));
    location.assign('/agent/' + chatId);
  } catch (e) { S.paused = false; toast('Could not open a new chat: ' + (e.message || e)); }
}
let resetArmed = 0;
function resetSection() {
  const armed = Date.now() - resetArmed < 8000;
  const st = KBASE.ready ? KBASE.stats() : null;
  const fnN = Object.keys(S.project.fns || {}).length, hN = Object.keys(S.project.headers || {}).length;
  return h('div.section', h('h3', 'Reset'),
    h('div.small.muted', `Removes everything the agent has written: the knowledge entries it created and its change history, ${fnN} functions' sources, matches and notes, ${hN} headers. Keeps the baseline from the first scan and import (source files, Objective-C classes, catalogues), putting back the original of any entry the agent changed or deleted, and keeps the binaries, engine, Steam sign-in, downloaded game files and settings. Export first (More → Knowledge) if you want a copy.`),
    h('div.row', { style: { marginTop: '8px' } },
      h('button' + (armed ? '.primary' : ''), { style: armed ? { background: 'var(--bad)' } : {}, onclick: () => { if (armed) { resetArmed = 0; resetAgentWork(); } else { resetArmed = Date.now(); drawSheet(); setTimeout(drawSheet, 8100); } } }, armed ? 'Tap again to remove it all' : 'Reset agent work'),
      armed ? h('button.small.ghost', { onclick: () => { resetArmed = 0; drawSheet(); } }, 'Cancel') : null));
}


let homeTodo = null, homeTodoAt = 0, homeTodoBusy = false;

let steamTimer = null;
function steamRedraw() { if (S.sheet && S.tab === 'assets' && !steamTimer) { steamTimer = setTimeout(() => { steamTimer = null; drawSheet(); }, 250); } }
SteamSession.S.onChange = steamRedraw;
const assetsCtx = {
  toast, redraw: () => drawSheet(),
  useBinary: async (name, bytes) => { try { await loadBinaryFile(new File([bytes], name)); toast(name + ' loaded as the binary.'); } catch (e) { toast('Couldn’t load it: ' + e.message); } },
  addImage: async (name, bytes) => { try { await addImageFile(new File([bytes], name)); } catch (e) { toast('Couldn’t add it: ' + e.message); } },
};

// Knowledge tab: on first open with the engine ready, import what the harness already knows (source files, Objective-C classes, headers, notes).
const kbCtx = { kb: KBASE, kaitai: KAITAI, getAsset: (p) => getAsset(p), buildCatalogues: () => tools().catalogue({ args: '', sections: {} }).then((r) => toast(r.summary)).catch((e) => toast(e.message)), toast, redraw: () => { if (S.sheet && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) && !(S.sheet.host.shadowRoot && /INPUT|TEXTAREA/.test(S.sheet.host.shadowRoot.activeElement?.tagName || ''))) drawSheet(); } };
let kbImporting = false;
function kbImportOnce() {
  if (kbImporting || !S.engine?.target) return;
  kbImporting = true;
  new Promise((r) => setTimeout(r, 1500)).then(() => tools().kb({ args: '', sections: {} })).then(() => kbCtx.redraw()).catch((e) => console.warn('[DC] kb import', e));
}

function filePick(accept, multiple, fn) {
  const i = h('input', { type: 'file', accept, multiple, style: { display: 'none' }, onchange: () => { fn(i.files); i.remove(); } });
  document.body.append(i);
  i.click();
}

function setupTab() {
  const st = S.engineState;
  const engineLine = st === 'ready' ? h('span.tag.ok', 'ready') : st === 'loading' ? h('span.tag.run', 'loading') : st === 'installing' ? h('span.tag.run', 'installing') : st === 'error' ? h('span.tag.bad', 'error') : h('span.tag.warn', 'not installed');
  const t = S.engine?.target;
  const prog = S.progress ? h('div', { style: { margin: '8px 0' } }, h('div.small.muted', S.progress.label || S.engineMsg), h('div.bar', h('i', { style: { width: Math.round((S.progress.f || 0) * 100) + '%' } }))) : null;
  const p = t ? S.project.progress(gameTotal(t)) : null;
  const focus = h('input', { type: 'text', placeholder: 'Optional first target, e.g. turbulenz::boundless::GetBackerTierRank' });
  return [
    h('div.section', h('h3', 'Engine'),
      h('div.row', h('div.grow', 'Compiler, demangler, disassembler and headers'), engineLine),
      S.engineMsg && st !== 'ready' ? h('div.small', { style: { color: st === 'error' ? 'var(--bad)' : 'var(--muted)', margin: '6px 0' } }, S.engineMsg) : null,
      prog,
      h('div.row', { style: { marginTop: '8px' } },
        h('button.primary', { onclick: () => filePick('', true, async (files) => {
          try { S.engineState = 'installing'; S.engineMsg = 'Saving engine files…'; drawSheet(); await installEngineFromFiles(files); enginePromise = null; await startEngine(); }
          catch (e) { S.engineState = 'error'; S.engineMsg = e.message; drawSheet(); }
        }) }, 'Load engine files'),
        h('button', { onclick: async () => {
          try { S.engineState = 'installing'; drawSheet(); await installEngine(S.settings.engineBase, (label, f) => { S.progress = { label: 'Downloading ' + label, f }; drawSheet(); }); S.progress = null; enginePromise = null; await startEngine(); }
          catch (e) { S.engineState = 'error'; S.engineMsg = 'Download failed: ' + e.message; S.progress = null; drawSheet(); }
        } }, 'Download'),
        st === 'ready' ? h('button', { onclick: testCompiler }, 'Test compiler') : null),
      h('div.small.muted', { style: { marginTop: '6px' } }, 'Pick all five files at once: clang.wasm.gz, cxxfilt.wasm.gz, iced.wasm.gz, sysroot.tar.gz, manifest.json.')),
    h('div.section', h('h3', 'Binary'),
      t ? h('div.small', `${S.project.binary?.name || 'binary'} · ${t.functions.length.toLocaleString()} functions · SDK ${t.m.sdk}`) : h('div.small.muted', S.project.binary ? `${S.project.binary.name} saved; loads with the engine.` : 'Not loaded. Pick the game’s dylib (x86-64).'),
      p ? h('div', { style: { margin: '8px 0' } }, h('div.small', `${p.matched} matched · ${p.attempted} attempted`), h('div.bar', h('i', { style: { width: Math.max(0.5, (100 * p.matched) / p.total) + '%' } }))) : null,
      h('div.row', { style: { marginTop: '6px' } }, h('button', { onclick: () => filePick('', false, (f) => f[0] && loadBinaryFile(f[0]).catch((e) => toast('Couldn’t read that binary: ' + e.message))) }, S.project.binary ? 'Replace binary' : 'Load binary'),
        S.project.binary ? h('button', { onclick: () => filePick('', false, (f) => f[0] && addImageFile(f[0]).catch((e) => toast('Couldn’t add it: ' + e.message))) }, 'Add another binary') : null),
      (S.project.images || []).length ? h('div', { style: { marginTop: '8px' } },
        h('div.small.muted', 'Other binaries of the app (the AI switches with `image <name>`):'),
        S.project.images.map((im) => { const it = S.engine?.images?.get(im.name); return h('div.row', { style: { marginTop: '4px' } }, h('div.small.grow', `${im.name} · ${it ? it.functions.length.toLocaleString() + ' functions' : (im.size / 1048576).toFixed(1) + ' MB'}${S.engine?.target === it && it ? ' · active' : ''}`), h('button.small.ghost', { onclick: () => removeImage(im.name) }, 'Remove')); })) : null),
    libsSection(t),
    h('div.section', h('h3', 'Session'),
      h('div.small.muted', 'Sends the brief (role, compiler, tools) to the model in this Arena chat. Use a model that writes code well; agent mode works best.'),
      h('div', { style: { margin: '8px 0' } }, focus),
      h('button.primary', { onclick: async () => {
        if (!t) return toast('Load the engine and binary first.');
        S.project.autoSteps = 0; S.paused = false;
        const r = await send(brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: focus.value.trim() }));
        if (r.ok) closeSheet();
      } }, 'Start in this chat')),
    h('div.section', h('h3', 'Status'),
      h('div.small.muted', `busy ${S.diag?.busy} · running ${S.running} · paused ${S.paused} · blocks ${S.diag?.blocks ?? '?'} · newest: ${S.diag?.states || '-'}`), h('div.small.muted', `auto: ${S.diag?.auto || '-'}`),
      S.diag?.err ? h('div.small', { style: { color: 'var(--bad)' } }, S.diag.err) : null,
      S.project.outbox ? h('div.small', `Results waiting to send (try ${S.project.outbox.tries})`) : null,
      (S.sendLog || []).length ? h('pre.small', { style: { maxHeight: '160px', overflow: 'auto' } }, S.sendLog.join('\n')) : null,
      S.project.outbox ? h('button.small', { onclick: () => { S.project.outbox.next = 0; S.project.outbox.tries = 0; pumpOutbox(); } }, 'Send waiting results now') : null,
      h('button.small.primary', { onclick: () => { S.paused = false; const c = A.sortChrono([...S.cards.values()], (x) => x.el).slice(-1)[0]; if (c) { delete S.project.ran[c.key]; c.results = null; closeSheet(); runBlocks([c], { auto: true }); } } }, 'Run the newest block now')),
    resetSection(),
    h('div.section', h('h3', 'Settings'),
      toggle('Run tool blocks automatically', 'autoRun'), toggle('Send results automatically', 'autoSend'), toggle('Answer AI replies that have no tool block (up to 5 in a row)', 'nudge'), toggle('Fold harness messages', 'fold'), toggle('Auto-answer Arena\'s “Was this task successful?” with Keep working', 'hideTaskPrompt'), toggle('Keep the screen on while working', 'keepAwake'),
      h('div.row', h('div.grow.small', 'Automatic rounds before pausing'), h('input', { type: 'number', value: S.settings.maxAutoSteps, style: { width: '80px' }, onchange: (e) => { S.settings.maxAutoSteps = Math.max(1, +e.target.value || 30); saveSettings(S.settings); } })),
      h('div.row', { style: { marginTop: '6px' } }, h('div.grow.small', 'Results size limit (characters)'), h('input', { type: 'number', value: S.settings.resultBudget, style: { width: '100px' }, onchange: (e) => { S.settings.resultBudget = Math.max(2000, +e.target.value || 40000); saveSettings(S.settings); } }))),
    h('div.section', h('h3', 'Project'),
      h('div.row',
        h('button', { onclick: exportProject }, 'Export project'),
        h('button', { onclick: () => filePick('application/json,.json', false, async (f) => { try { const d = JSON.parse(await f[0].text()); S.project = new Project(d.project || d); saveProject(S.project, true); drawAll(); toast('Project imported.'); } catch (e) { toast('Import failed: ' + e.message); } }) }, 'Import')),
      h('div.small.muted', { style: { marginTop: '6px' } }, `Mac Decomp ${VERSION}. Your sources, headers and notes live in this browser; export now and then as a backup.`)),
  ];
}

function toggle(label, key) {
  return h('label.switch', h('input', { type: 'checkbox', checked: !!S.settings[key], onchange: (e) => { S.settings[key] = e.target.checked; saveSettings(S.settings); } }), h('span', label));
}

async function testCompiler() {
  S.progress = { label: 'Compiling a test function…', f: 0.5 }; drawSheet();
  try {
    const t0 = Date.now();
    const r = await S.engine.compile('extern "C" int dc_test(int a, int b) { return a * b + 7; }');
    S.progress = null;
    toast(r.ok ? `Compiler works: ${r.obj.functions.length} function compiled in ${((Date.now() - t0) / 1000).toFixed(1)} s.` : 'Compiler error: ' + r.errors.slice(0, 200), null, 9000);
  } catch (e) { S.progress = null; toast('Compiler failed: ' + e.message, null, 12000); }
  drawSheet();
}

function exportProject() {
  const blob = new Blob([JSON.stringify({ app: 'mac-decomp', version: VERSION, exported: new Date().toISOString(), project: S.project.toJSON() }, null, 1)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `mac-decomp-project-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
}

const libTagsOf = (t) => (t.libTags ||= classifyAll(t.functions));
const gameTotal = (t) => t.functions.length - [...libTagsOf(t).values()].length;
const libHave = {}; // libId -> true once its source is on the device (filled lazily)
let hideLibs = true;

async function fetchLib(id) {
  const lib = libById(id);
  try {
    S.progress = { label: 'Downloading ' + lib.name + '…', f: 0.05 }; drawSheet();
    const n = await fetchLibSource(lib, (label, f) => { S.progress = f >= 1 ? null : { label: label || lib.name, f }; drawSheet(); });
    libHave[id] = true; S.progress = null; toast(`${lib.name}: ${n} source files stored on this device.`, null, 7000);
  } catch (e) { S.progress = null; toast(`${lib.name}: ${e.message}`, null, 12000); }
  drawSheet();
}

function libsSection(t) {
  if (!t) return null;
  const tags = libTagsOf(t), cnt = {};
  for (const id of tags.values()) cnt[id] = (cnt[id] || 0) + 1;
  for (const l of LIBS) if (l.archive && libHave[l.id] === undefined) { libHave[l.id] = false; libSourceGet(l.id).then((v) => { if (v) { libHave[l.id] = true; drawSheet(); } }); }
  return h('div.section', h('h3', 'Libraries (not worth decompiling)'),
    h('div.small.muted', { style: { marginBottom: '6px' } }, `${gameTotal(t).toLocaleString('en')} game functions; the other ${tags.size.toLocaleString('en')} are third-party code. The AI is told to use the upstream source for these.`),
    LIBS.map((l) => h('div.row', { style: { margin: '4px 0' } },
      h('div.grow', h('div', `${l.name} · ${l.version}`), h('div.small.muted', `${(cnt[l.id] || 0).toLocaleString('en')} functions · ${l.kind === 'closed' ? 'closed source' : l.kind === 'runtime' ? 'not decompiled (follows from game code)' : libManifest()[l.id] ? `${libManifest()[l.id].exact.length.toLocaleString('en')} reproduced byte-for-byte from upstream source` : l.match}`)),
      l.archive ? (libHave[l.id] ? h('span.tag.ok', 'source saved') : h('button.small', { onclick: () => fetchLib(l.id) }, 'Get source')) : null)));
}

let fnQuery = '', fnSel = null;
const classCtx = {
  state: { q: '', sel: null, hist: [] },
  redraw: () => drawSheet(),
  openFunction: (name) => { fnSel = name; S.tab = 'fns'; drawSheet(); },
  send: (text) => send(text),
  closeSheet: () => closeSheet(),
};
function fnsTab() {
  const t = S.engine?.target;
  if (!t) return h('div.muted', 'Load the engine and the binary in Setup first.');
  if (fnSel) return fnDetail(t, fnSel);
  const input = h('input', { type: 'search', value: fnQuery, placeholder: 'Search names (regex) or 0xaddress', oninput: (e) => { fnQuery = e.target.value; clearTimeout(input.t); input.t = setTimeout(() => { drawSheet(); setTimeout(() => { const i = S.sheet?.root.querySelector('input[type=search]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250); } });
  let list;
  const tags = libTagsOf(t);
  if (fnQuery.trim()) { list = t.find(fnQuery.trim(), 600); if (hideLibs) list = list.filter((f) => !tags.has(f.name)); list = list.slice(0, 150); }
  else {
    const touched = Object.entries(S.project.fns).filter(([, v]) => v.status).sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0)).map(([n]) => t.fnByName.get(n)).filter(Boolean);
    list = touched.length ? touched.slice(0, 150) : t.functions.filter((f) => /turbulenz::boundless/.test(f.pretty || '') && f.size < 120).slice(0, 60);
  }
  return [
    input,
    h('div.row', { style: { margin: '6px 0' } }, h('label.small', h('input', { type: 'checkbox', checked: hideLibs, onchange: (e) => { hideLibs = e.target.checked; drawSheet(); } }), ' Hide library, std:: and compiler-generated code')),
    h('div.small.muted', { style: { margin: '8px 0' } }, fnQuery.trim() ? `${list.length} shown` : Object.keys(S.project.fns).length ? 'Recently worked on' : 'Some small game functions to start with'),
    h('div.list', list.map((f) => {
      const s = S.project.fns[f.name];
      return h('button.item', { onclick: () => { fnSel = f.name; drawSheet(); } },
        h('div.row', h('div.n.grow', f.pretty || f.name), s?.status === 'matched' ? h('span.tag.ok', '✓') : s?.status ? h('span.tag.run', ((s.best || 0) * 100).toFixed(0) + '%') : null),
        h('div.small.muted', `0x${f.addr.toString(16)} · ${f.size} bytes${tags.has(f.name) ? ' · ' + (libById(tags.get(f.name))?.name || tags.get(f.name)) : ''}`));
    })),
  ];
}

function fnDetail(t, name) {
  const f = t.fnByName.get(name);
  const s = S.project.fns[name] || {};
  const ins = t.disasm(f);
  return [
    h('button.small.ghost', { onclick: () => { fnSel = null; drawSheet(); } }, '‹ Functions'),
    h('div', { style: { font: '600 13px/1.35 var(--mono)', wordBreak: 'break-all', margin: '6px 0' } }, f.pretty || f.name),
    h('div.small.muted', `${f.name} · 0x${f.addr.toString(16)} · ${f.size} bytes · ${ins.length} instructions`),
    h('div.row', { style: { margin: '10px 0' } },
      s.status === 'matched' ? h('span.tag.ok', 'matched') : s.status ? h('span.tag.run', `best ${((s.best || 0) * 100).toFixed(1)}%`) : h('span.tag', 'not started'),
      h('div.grow'),
      h('button.small.primary', { onclick: async () => { const r = await send(`Next target: \`${f.pretty || f.name}\` (mangled \`${f.name}\`, ${f.size} bytes at 0x${f.addr.toString(16)}). Decompile it to matching source.`); if (r.ok) closeSheet(); } }, 'Ask the AI to do this one')),
    (() => { const sc = parseFunctionName(f.pretty)?.scope; return sc ? h('div.row', h('span.small.muted', 'Member of'), h('button.small.ghost', { onclick: () => { classCtx.state.hist = []; classCtx.state.sel = sc; fnSel = null; S.tab = 'classes'; drawSheet(); } }, sc + ' ›')) : null; })(),
    s.note ? h('div.section', h('h3', 'Note'), h('div.small', { style: { whiteSpace: 'pre-wrap' } }, s.note)) : null,
    s.source ? h('div.section', h('h3', 'Best source'), h('pre', s.source)) : null,
    h('div.section', h('h3', 'Disassembly'), h('pre', ins.slice(0, 600).map((i) => `${('+' + i.off.toString(16)).padStart(6)}  ${i.text}`).join('\n') + (ins.length > 600 ? '\n…' : ''))),
  ];
}

let headerSel = null;
function headersTab() {
  const names = Object.keys(S.project.headers).sort();
  if (headerSel != null) {
    const ta = h('textarea', { value: S.project.headers[headerSel] || '' });
    return [
      h('button.small.ghost', { onclick: () => { headerSel = null; drawSheet(); } }, '‹ Headers'),
      h('div', { style: { font: '600 13px var(--mono)', margin: '6px 0 8px' } }, headerSel),
      ta,
      h('div.row.end', { style: { marginTop: '8px' } },
        h('button', { onclick: () => { if (confirm(`Delete ${headerSel}?`)) { delete S.project.headers[headerSel]; save(); headerSel = null; drawSheet(); } } }, 'Delete'),
        h('button.primary', { onclick: () => { S.project.headers[headerSel] = ta.value; save(); toast('Saved.'); } }, 'Save')),
    ];
  }
  const nm = h('input', { type: 'text', placeholder: 'new_header.h' });
  return [
    h('div.small.muted', { style: { marginBottom: '8px' } }, 'Shared declarations every check can #include. The AI edits these with the `header` tool; you can too.'),
    h('div.list', names.map((n) => h('button.item', { onclick: () => { headerSel = n; drawSheet(); } }, h('div.n', n), h('div.small.muted', `${S.project.headers[n].split('\n').length} lines`)))),
    names.length ? null : h('div.muted.small', 'No headers yet.'),
    h('div.row', { style: { marginTop: '12px' } }, h('div.grow', nm), h('button', { onclick: () => { const n = nm.value.trim(); if (!/^[\w./-]+\.(h|hpp|inc)$/.test(n)) return toast('Use a name like types.h'); S.project.headers[n] ||= ''; save(); headerSel = n; drawSheet(); } }, 'New')),
  ];
}

// ---------- boot ----------


// =============================================================== several agents
// The hub (the page you opened) runs the engine and the lead's chat; every other agent is an Arena chat in a frame
// on this page, running this same script in "worker" mode: it watches its own chat, sends its commands to the hub,
// and sends the results back into its chat.

// ---------------- worker (inside a frame)
const workerState = () => ({ ran: S.project.ran, auto: S.project.auto, outbox: S.project.outbox, autoSteps: S.project.autoSteps, briefed: S.project.briefed, log: (S.project.log || []).slice(-40) });
const rpcWait = new Map(); let rpcSeq = 0;
function rpc(type, payload, ms = TOOL_TIMEOUT + 60e3) {
  const rid = ++rpcSeq;
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { rpcWait.delete(rid); rej(new Error('the workspace page did not answer')); }, ms);
    rpcWait.set(rid, (v) => { clearTimeout(timer); rpcWait.delete(rid); v && v.error && !v.result ? rej(new Error(v.error)) : res(v.result); });
    parent.postMessage({ dc: type, rid, ...payload }, location.origin);
  });
}
async function workerRunBlocks(cards, { auto }) {
  S.running = true;
  const results = [];
  try {
    for (const card of cards) {
      card.state = 'running'; card.startedAt = Date.now(); drawCard(card);
      const out = [];
      for (const e of card.parsed.errors) out.push({ tool: 'parse', args: '', error: e });
      for (const c of card.parsed.cmds) {
        card.current = `${c.tool} ${c.args}`.trim(); drawCard(card); workerStatus(true);
        if (c.tool === 'more') { const pg = PAGER.shift(); out.push({ tool: 'more', args: '', output: pg ? `(continued from: ${pg.tool})\n` + pg.rest : 'Nothing more is waiting.', summary: pg ? 'next part' : 'nothing pending' }); continue; }
        try { const r = await rpc('run', { cmd: { tool: c.tool, args: c.args, sections: c.sections } }); out.push({ tool: c.tool, args: c.args, output: r.output, summary: r.summary, error: r.error }); }
        catch (e) { out.push({ tool: c.tool, args: c.args, error: String(e.message || e) }); }
      }
      card.results = out; card.state = 'done'; card.current = null; card.ms = Date.now() - card.startedAt;
      (S.project.log ||= []).push({ at: Date.now(), ms: card.ms, cmds: out.map((r) => ({ tool: r.tool, args: (r.args || '').slice(0, 80), summary: r.summary || '', error: r.error ? String(r.error).slice(0, 160) : '' })) });
      S.project.ran[card.key] = { at: Date.now(), results: out.map((r) => ({ tool: r.tool, args: r.args, summary: r.summary, error: r.error, output: (r.output || '').slice(0, 20000) })) };
      results.push(...out); drawCard(card);
    }
    save();
  } finally { S.running = false; }
  if (!results.length) results.push({ tool: 'parse', args: '', error: 'The tool block contained no commands. Put one command per line (see the brief).' });
  const notes = await rpc('inbox', {}, 10000).catch(() => ''); if (notes) results.unshift({ tool: 'messages', args: '', output: notes, summary: 'notes' });
  if (auto) S.project.autoSteps = (S.project.autoSteps || 0) + 1;
  for (const c of cards) { c.sent = true; c.sig = null; drawCard(c); }
  enqueue(resultsMessage(S.project.id, results, S.settings.resultBudget === 14000 ? 40000 : S.settings.resultBudget));
}
let wsT = 0;
function workerStatus(force = false) {
  if (!S.worker || (!force && Date.now() - wsT < 2000)) return;
  wsT = Date.now();
  const busy = A.isBusy(); const d = S.diag?.auto || '';
  const state = S.paused ? 'paused' : S.running ? 'running' : S.sending || S.project.outbox ? 'sending' : busy ? 'thinking' : /^stopped/.test(d) ? 'idle' : 'waiting';
  const cur = [...S.cards.values()].find((c) => c.current)?.current || (S.project.log || []).slice(-1)[0]?.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · ') || '';
  parent.postMessage({ dc: 'status', state, current: cur.slice(0, 120), round: S.project.autoSteps || 0, path: A.isConversation() ? A.chatPath() : null }, location.origin);
}
addEventListener('message', (ev) => {
  if (!S.worker || ev.source !== parent || ev.origin !== location.origin) return;
  const m = ev.data || {};
  if (m.dc === 'reply' && rpcWait.has(m.rid)) rpcWait.get(m.rid)(m);
  else if (m.dc === 'pause') { S.paused = !!m.on; workerStatus(true); }
  else if (m.dc === 'say' && m.text) { S.nudges = 0; enqueue(m.text); }
});
async function framedBoot() {
  const params = new URLSearchParams(location.search);
  if (params.has('dcprobe')) { // the device check: say hello once Arena's message box shows (or after 8 s)
    const t0 = Date.now(); const iv = setInterval(() => { const ed = A.findEditor(); if (ed || Date.now() - t0 > 8000) { clearInterval(iv); parent.postMessage({ dc: 'probe-hello', editor: !!ed }, location.origin); } }, 400);
    return;
  }
  const role = await new Promise((res) => {
    const on = (ev) => { if (ev.source === parent && ev.data?.dc === 'waiting') framedBoot.heard = true; if (ev.source === parent && ev.data?.dc === 'role') { removeEventListener('message', on); clearInterval(iv); res(ev.data); } };
    addEventListener('message', on);
    const hello = () => { try { parent.postMessage({ dc: 'hello', path: A.chatPath() }, location.origin); } catch {} };
    const iv = setInterval(hello, 3000); hello();
    // a frame nobody answers within a minute isn't one of ours (the workspace answers once its binary is loaded)
    setTimeout(() => { if (!framedBoot.heard) { clearInterval(iv); removeEventListener('message', on); res(null); } }, 60000);
  });
  if (!role) return; // a frame that isn't one of ours
  S.worker = role.agent;
  const style = document.createElement('style'); style.textContent = '[data-dc-hidden]{display:none!important}'; document.head.append(style);
  S.settings = await loadSettings();
  const st = (await kvGet('agentstate:' + S.worker.id).catch(() => null)) || {};
  S.project = { id: role.projectId, ran: st.ran || {}, auto: st.auto || {}, outbox: st.outbox || null, autoSteps: st.autoSteps || 0, briefed: !!st.briefed, log: st.log || [], fns: {}, headers: {} };
  S.paused = !!role.paused;
  new MutationObserver(() => { clearTimeout(framedBoot.t); framedBoot.t = setTimeout(scan, 250); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  setInterval(() => { scan(); workerStatus(); }, 900);
  // a new chat gets the brief and its part, once
  if (!S.project.briefed && role.brief) {
    for (let i = 0; i < 60 && !A.findEditor(); i++) await A.sleep(500);
    if (!A.transcriptMessages().length) {
      // a new chat opens in Arena's default mode (Chat, the side-by-side battle); the agents work in Agent mode
      if (role.mode === 'agent' && !A.isConversation()) { const okMode = await A.ensureAgentMode(10000); if (!okMode) console.warn('[DC] could not switch the new chat to Agent mode'); }
      enqueue(role.brief);
    }
    S.project.briefed = true; save();
  }
  scan();
}

// ---------------- hub: the frames, their messages, status
const frames = new Map(); let framesHost = null, shownChat = null;
// frames are paused while the agents are redesigned (they doubled Arena's load and stalled in Safari): opt-in only
const framesOn = () => S.settings.agentFrames === true && workers().length > 0 && T_FRAME_OK();
const T_FRAME_OK = () => KA.T.results.frame?.ok !== false;
function syncFrames() {
  if (S.worker || !S.settings) return;
  if (!framesHost) { framesHost = document.createElement('div'); framesHost.setAttribute('data-dc-host', 'frames'); }
  if (!framesHost.isConnected) document.body.append(framesHost);
  const want = framesOn() ? workers() : [];
  for (const a of want) if (!frames.has(a.id)) {
    const f = document.createElement('iframe');
    f.src = location.origin + (a.path || '/');
    f.setAttribute('allow', 'clipboard-read; clipboard-write');
    frames.set(a.id, f); framesHost.append(f);
  }
  for (const [id, f] of frames) if (!want.some((a) => a.id === id)) { f.remove(); frames.delete(id); if (shownChat === id) shownChat = null; }
  layoutFrames();
}
function layoutFrames() {
  if (!framesHost) return;
  framesHost.style.cssText = shownChat ? 'position:fixed;inset:0;z-index:2147483646;background:#0D1015;' : 'position:fixed;left:-12000px;top:0;width:430px;height:900px;overflow:hidden;';
  let bar = framesHost.querySelector('[data-dc-bar]');
  if (shownChat) {
    if (!bar) { bar = document.createElement('div'); bar.setAttribute('data-dc-bar', ''); framesHost.prepend(bar); }
    const a = agentById(shownChat);
    bar.style.cssText = 'position:absolute;top:0;left:0;right:0;height:48px;display:flex;align-items:center;gap:12px;padding:0 14px;padding-top:env(safe-area-inset-top);background:#151A21;color:#E7ECF2;font:600 15px -apple-system,system-ui;border-bottom:1px solid #262E39;z-index:2';
    bar.replaceChildren(Object.assign(document.createElement('button'), { textContent: '‹ Workspace', style: 'background:none;border:0;color:#43C6AC;font:inherit;padding:8px 0', onclick: () => { shownChat = null; layoutFrames(); openSheet('agents'); } }), Object.assign(document.createElement('span'), { textContent: (a?.name || '') + '’s chat' }));
  } else if (bar) bar.remove();
  for (const [id, f] of frames) f.style.cssText = shownChat === id ? 'position:absolute;top:48px;left:0;width:100%;height:calc(100% - 48px);border:0;background:#fff' : shownChat ? 'position:absolute;left:-12000px;top:0;width:430px;height:900px;border:0' : 'position:absolute;left:0;top:0;width:430px;height:900px;border:0';
}
const frameAgent = (src) => { for (const [id, f] of frames) if (f.contentWindow === src) return agentById(id); return null; };
addEventListener('message', async (ev) => {
  if (S.worker || ev.origin !== location.origin) return;
  const m = ev.data || {}; if (!m.dc) return;
  const a = frameAgent(ev.source); if (!a) return;
  const reply = (v) => ev.source.postMessage({ dc: 'reply', rid: m.rid, ...v }, location.origin);
  if (m.dc === 'hello') {
    if (!S.engine?.target) { ev.source.postMessage({ dc: 'waiting' }, location.origin); return; } // it keeps saying hello; it gets its part once the binary is loaded
    if (m.path && /^\/(c|agent)\//.test(m.path)) a.path = m.path;
    let briefText = null;
    if (!a.briefed) { const t = S.engine?.target; briefText = brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: '' }) + roleBrief(a); a.briefed = true; saveAgents(); }
    ev.source.postMessage({ dc: 'role', agent: { id: a.id, name: a.name, role: a.role }, projectId: S.project.id, mode: /^\/agent\//.test(A.chatPath()) || /^agent/i.test(A.arenaMode() || '') ? 'agent' : (S.settings.agentMode || 'agent'), brief: briefText, paused: !!a.paused || S.paused }, location.origin);
  } else if (m.dc === 'status') {
    a.status = { state: m.state, current: m.current, round: m.round, at: Date.now() };
    if (m.path && m.path !== a.path) { a.path = m.path; saveAgents(); }
    agentsRedraw();
  } else if (m.dc === 'run') {
    if (!S.engine?.target) { reply({ result: { error: 'The binary is not loaded in the workspace yet.' } }); return; }
    try {
      const t = tools(); const c = m.cmd;
      if (!t[c.tool]) throw new Error(`Unknown tool "${c.tool}".`);
      const r = await asActor(a.id, () => t[c.tool]({ args: c.args, sections: c.sections }));
      (S.project.log ||= []).push({ at: Date.now(), ms: 0, agent: a.id, cmds: [{ tool: c.tool, args: (c.args || '').slice(0, 80), summary: r.summary || '' }] });
      if (S.project.log.length > 300) S.project.log.splice(0, S.project.log.length - 300);
      reply({ result: { output: r.output, summary: r.summary } });
    } catch (e) { reply({ result: { error: String(e.message || e) } }); }
  } else if (m.dc === 'inbox') reply({ result: takeInbox(a.id) });
});
let agentsT = null;
function agentsRedraw() { if (S.sheet && (S.tab === 'agents' || S.tab === 'home') && !agentsT) agentsT = setTimeout(() => { agentsT = null; if (!(S.sheet?.host.shadowRoot && /INPUT|TEXTAREA/.test(S.sheet.host.shadowRoot.activeElement?.tagName || ''))) drawSheet(); }, 600); }
/** A team gained, lost or changed its lead: tell its members (and the lead) how it is organised now. */
function teamChanged(role, skip = null) {
  const team = teamOf(role); const tl = teamLead(role);
  for (const x of team) if (x.id !== skip && x.briefed) deliver(x.id, `**Your team changed.**${roleBrief(x)}`);
  if (tl && team.length === 2) deliver('lead', `**${tl.name} now leads a team of ${team.length}** (${team.map((x) => x.name).join(', ')}). Give that part's larger work to ${tl.name}; they split it for the team.`);
}
const toFrame = (id, msg) => frames.get(id)?.contentWindow?.postMessage(msg, location.origin);
const agentsApi = {
  framesOn,
  add: (role) => { if (KA.T.results.frame?.ok === false) return toast('Arena doesn’t open in a frame on this device (More → Device checks).'); const a = addAgent(role); teamChanged(role, a.id); syncFrames(); toast(`${a.name} is starting in a new Arena chat.`); drawSheet(); },
  makeTeamLead: (id) => { setTeamLead(id); const a = agentById(id); teamChanged(a.role); drawSheet(); },
  remove: (id) => { const role = agentById(id)?.role; removeAgent(id); if (role) teamChanged(role); syncFrames(); drawSheet(); },
  setRole: (id, role) => { const a = agentById(id); if (!a) return; const old = a.role; a.role = role; a.teamLead = false; saveAgents(); deliver(id, `**Your part changed.**${roleBrief(a)}`); teamChanged(old, id); teamChanged(role, id); drawSheet(); },
  pause: (id, on) => { if (id === 'lead') S.paused = on; else { const a = agentById(id); a.paused = on; saveAgents(); toFrame(id, { dc: 'pause', on }); } drawAll(); },
  pauseAll: (on) => { S.paused = on; for (const a of workers()) { a.paused = on; toFrame(a.id, { dc: 'pause', on }); } saveAgents(); drawAll(); },
  say: (id, text) => deliver(id, `**Note from the user:** ${text}`),
  openChat: (id) => { if (S.settings.agentFrames) { shownChat = id; syncFrames(); closeSheet(); layoutFrames(); } else { loadChatView(id); push({ kind: 'chat', id }); } },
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
  paused: () => S.paused,
  runCmd: (agentId, c) => { if (!S.engine?.target) throw new Error('The binary is not loaded in the workspace yet.'); const t = tools(); if (!t[c.tool]) throw new Error(`Unknown tool "${c.tool}".`); return asActor(agentId, () => t[c.tool]({ args: c.args, sections: c.sections })).then((r) => { (S.project.log ||= []).push({ at: Date.now(), ms: 0, agent: agentId, cmds: [{ tool: c.tool, args: (c.args || '').slice(0, 80), summary: r.summary || '' }] }); if (S.project.log.length > 300) S.project.log.splice(0, S.project.log.length - 300); return r; }); },
  results: (agentId, list, pager) => { const n = PAGER.length; const m = resultsMessage(S.project.id, list, S.settings.resultBudget === 14000 ? 40000 : S.settings.resultBudget); pager.push(...PAGER.splice(n)); return m; },
  parse: (t) => parseB(t), isDc: (t, l) => isDcB(t, l),
  brief: (a) => RUNNER_BRIEF(a),
  _unused: (a) => { const t = S.engine?.target; return brief({ projectId: S.project.id, info: t.info(), progress: S.project.progress(gameTotal(t)), headers: Object.keys(S.project.headers), focus: '' }) + roleBrief(a); },
  nudge: (n) => nudgeMessage(n),
  count: () => workers().filter((a) => !a.paused).length,
  onChange: () => agentsRedraw(),
});
function runAgents() {
  if (S.worker || S.settings.agentFrames || !S.engine?.target || document.visibilityState !== 'visible') return;
  const list = workers(); if (!list.length) return;
  RUNNER.tick(list); // not awaited: agents already being handled are skipped, the rest start now
}
const chatView = {};
function loadChatView(id) { const a = agentById(id); if (!a?.chatId) return; chatView[id] = chatView[id] || { loading: true }; readChat(a.chatId).then((c) => { chatView[id] = { at: Date.now(), messages: c.messages || [] }; }).catch((e) => { chatView[id] = { err: e.message }; }).finally(() => drawSheet()); }

// ---------------- hub tick: keep running, deliveries to idle agents, the lock screen status
let harkLast = { key: '', at: 0 };
function workingNow() { return S.settings.autoRun && !S.paused && (S.running || A.isBusy() || Date.now() - lastActivity < 10 * 60e3 || workers().some((a) => !a.paused && a.status?.at > Date.now() - 30000 && ['thinking', 'running', 'sending', 'waiting'].includes(a.status.state))); }
function overall() {
  const asks = pendingAsks().length;
  const idle = workers().filter((a) => a.status?.state === 'idle').length + (/^stopped/.test(S.diag?.auto || '') ? 1 : 0);
  if (asks || idle) return { state: 'you', status: asks ? `${asks} question${asks > 1 ? 's' : ''} for you` : `${idle} agent${idle > 1 ? 's' : ''} waiting on you` };
  if (S.paused) return { state: 'pause', status: 'Paused' };
  return { state: 'run', status: workingNow() ? `${AG.list.length > 1 ? AG.list.length + ' agents' : 'Agent'} working` : 'Idle' };
}
function hubTick() {
  if (S.worker || !S.settings) return;
  const work = workingNow();
  KA.beat(work ? (/limit|too many|rate/i.test(S.sendLog?.slice(-1)[0] || '') ? 'limit' : 'run') : 'idle');
  // stop after N hours of running
  if (S.settings.stopAfterHours && KA.KA.runSince && Date.now() - KA.KA.runSince > S.settings.stopAfterHours * 3600e3 && !S.paused) {
    agentsApi.pauseAll(true); needYou(`Paused every agent after ${S.settings.stopAfterHours} hours, as set in Keep running.`, { notify: true });
    if (S.settings.harkUrl) HARK.status({ state: 'stop', status: 'Stopped after ' + S.settings.stopAfterHours + ' h', detail: dayLine() }).catch(() => {});
  }
  KA.holdScreen(S.settings.keepAwake && work && document.visibilityState === 'visible').then((held) => { S.lockRefused = S.settings.keepAwake && work && document.visibilityState === 'visible' && !held; });
  KA.nightTick({ enabled: S.settings.nightScreen !== false, after: 2, working: work, lines: nightLines });
  // notes for an agent that is waiting with nothing to do: send them now instead of with the next results
  for (const a of AG.list) {
    if (!(AG.inbox[a.id] || []).length) continue;
    const idle = a.id === 'lead' ? !S.running && !S.sending && !A.isBusy() && !S.project.outbox && /^stopped|reply has no tool block/.test(S.diag?.auto || '') : a.status?.state === 'idle';
    if (!idle) continue;
    const text = [marker(S.project.id, 'results'), '### messages', takeInbox(a.id)].join('\n');
    if (a.id === 'lead') { S.nudges = 0; enqueue(text); } else toFrame(a.id, { dc: 'say', text });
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
  for (const a of AG.list) { const [label] = WA.agentState(wsEnvCache || wsEnv(), a); rows.push({ text: `${a.name} · ${a.status?.current && label !== 'paused' && a.id !== 'lead' ? a.status.current.slice(0, 48) : a.id === 'lead' ? ((S.project.log || []).filter((l) => !l.agent).slice(-1)[0]?.cmds.map((c) => `${c.tool} ${c.args}`.trim()).join(' · ').slice(0, 48) || label) : label}`, warn: label === 'waiting on you' }); }
  const asks = pendingAsks().length; if (asks) rows.push({ text: `${asks} question${asks > 1 ? 's' : ''} for you`, warn: true });
  return { rows, foot: dayLine() + (KA.screenHeld() ? ' · screen held on' : '') };
}
document.addEventListener('visibilitychange', () => {
  if (S.worker || !S.settings) return;
  if (document.visibilityState === 'hidden' && S.settings.harkUrl && (S.settings.harkOn || {}).paused !== false && workingNow()) {
    harkLast = { key: 'pause|asleep', at: Date.now() };
    HARK.status({ state: 'pause', status: 'Paused: Safari not in front', detail: 'since ' + new Date().toTimeString().slice(0, 5) + ' · open the Arena tab to resume · ' + dayLine() }).catch(() => {});
  }
  // back in front: say so straight away, then carry on
  if (document.visibilityState === 'visible' && harkLast.key === 'pause|asleep') { harkLast = { key: '', at: 0 }; setTimeout(hubTick, 1500); }
});

async function boot() {
  const style = document.createElement('style');
  style.textContent = '[data-dc-hidden]{display:none!important}';
  document.head.append(style);
  S.settings = await loadSettings();
  S.paused = false;
  S.project = await loadProject();
  SteamSession.init().catch((e) => console.error('[DC] steam init', e));
  S.project.autoSteps = 0;
  await Promise.all([loadAgents(S.project.id), KA.loadBeats(), KA.loadTests()]).catch((e) => console.warn('[DC] agents', e));
  KA.T.onChange = () => drawSheet();
  AG.onChange = agentsRedraw;
  drawLauncher();
  startEngine();
  new MutationObserver(() => { clearTimeout(boot.t); boot.t = setTimeout(scan, 250); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  setInterval(() => { scan(); if (!launcher?.host.isConnected) drawLauncher(); }, 900);
  setInterval(() => { try { hubTick(); syncFrames(); } catch (e) { console.error('[DC] tick', e); } }, 5000);
  setInterval(() => { try { runAgents(); } catch (e) { console.error('[DC] agents', e); } }, 2500); // each agent is checked on its own; see apiagents.js for the pacing
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(runAgents, 500); });
  scan(); syncFrames();
  continueClaim().catch((e) => { S.claim = null; console.error('[DC] claim', e); });
}

if (!window.__macDecomp) {
  window.__macDecomp = true;
  if (/(^|\.)steamcommunity\.com$|(^|\.)steampowered\.com$/.test(location.hostname)) { if (window.top === window) bootBridge().catch((e) => console.error('[DC] bridge', e)); }
  else if (window.top !== window) framedBoot().catch((e) => console.error('[DC] frame', e));
  else if (new URLSearchParams(location.search).get('dctab')) KA.runTabProbe(new URLSearchParams(location.search).get('dctab'));
  else boot().catch((e) => console.error('[DC] boot', e));
}
