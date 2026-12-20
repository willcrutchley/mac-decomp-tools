import { CLANG_WORKER } from './clangworker.gen.js';
// Mac Decomp for Arena: an agent loop where Arena's model drives a local decompilation toolkit.
import * as A from './arena.js';
import { h, makeHost, diffPre, toast, setTheme } from './ui.js';
import { isDcBlock, parseBlock, resultsMessage, foldSummary, marker } from './protocol.js';
import { makeTools } from './tools.js';
import { loadProject, saveProject, loadSettings, blobGet, blobSet, blobDel, kvGet, kvSet, kbBackend } from './store.js';
import { KB } from './kb/store.js';
import { makeWorkbench } from './wb/session.js';
import { handoverNote } from './wb/handover.js';
const KBASE = new KB(kbBackend);
// The Kaitai compiler: downloaded on first use (jsDelivr, ~6 MB) and kept on the device.
const KAITAI = {
  fetchText: async (url) => { const r = await SteamSession.net.get(url); if (r.status !== 200) throw new Error('HTTP ' + r.status + ' for the Kaitai compiler'); return new TextDecoder().decode(r.data); },
  cache: { get: () => blobGet('kaitai-compiler-0.11.0'), set: (t) => blobSet('kaitai-compiler-0.11.0', t) },
}; // the knowledge store (entities with evidence), shared by tools and the Knowledge tab
import { engineInstalled, loadEngineAssets, extraCompilerAssets } from './assets.js';
import { Engine } from '../../engine/src/engine.js';
import { toU8 } from '../../engine/src/tar.js';
import * as SteamSession from './steam/session.js';
import { bootBridge } from './steam/bridge.js';
import { AG, loadAgents, makeAgentTools, guardWrite, takeInbox } from './agents.js';
import * as KA from './keepalive.js';
import { makeHub } from './hub.js';
import { makeWorkspace } from './workspace.js';
import { gameTotal } from './libs.js';
import { time, count, wrapAll, bootStart, showPill, P as PROF } from './profiler.js';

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
const save = () => saveProject(S.project);
const onProgress = (label, f) => { count('progress redraws'); S.progress = f >= 1 ? null : { label, f }; redrawCards(); drawSheet(); };
// The workbench: claims, rounds, the harness and the agent's ten verbs (wb/). The internal tools are lenses behind them.
const WB = makeWorkbench({ S, KBASE, kvGet, kvSet, blobGet, blobSet, net: SteamSession.net, save: () => save(), onProgress, actor: () => CUR_ACTOR,
  assets: () => (SteamSession.S.manifest?.files || []).map((f) => f.name), agentNames: () => AG.list.map((a) => a.name) });
/** The internal tools (used by the workspace's screens) with the verbs on top: the agent's commands reach only the verbs. */
const tools = () => {
  const t = makeTools({ engine: S.engine, project: S.project, kb: KBASE, kaitai: KAITAI, get settings() { return S.settings; }, permuteWeights: () => S.project?.permuteWeights, save, onProgress });
  const agentTools = makeAgentTools({ actor: () => CUR_ACTOR, hark: () => (S.settings.harkUrl && S.settings.harkOn?.asks !== false ? HUB.hark : null), needYou: (...x) => HUB.needYou(...x) });
  Object.assign(t, agentTools);
  const verbs = S.engine?.target ? WB.verbsFor(t, agentTools, { actor: () => CUR_ACTOR }) : {};
  if (S.engine?.target && !migrated) { // the earlier store becomes claims, once
    migrated = WB.migrate((n) => !!t._x.T().fnByName && /^SendCommand/.test('SendCommand' + n) && t._x.T().functions.some((f) => (f.pretty || '').includes('Protocol::SendCommand' + n + '(')), (n) => { const f = t._x.T().fnByName.get(n); return f ? verbs._wb.fnRefOf(f) : 'fn:' + n; })
      .then((c) => { if (c && (c.claims + c.attachments + c.sources)) toast(`The store now records claims: ${c.claims} claims, ${c.attachments} attachments and ${c.sources} matched sources carried over${c.notes ? `, ${c.notes} kept as notes` : ''}.`, null, 8000); }).catch((e) => console.error('[DC] migrate', e));
  }
  return wrapAll('tool ', Object.assign(Object.create(null), t, verbs, { _internal: t }));
};
// ---- several agents: commands run one at a time, each as the agent that sent it (claims, attribution) ----
let CUR_ACTOR = 'lead';
let migrated = null;
KBASE.guard = (actor, id) => guardWrite(actor, id);
KBASE.actor = 'lead';
let actorQ = Promise.resolve();
// Each agent has its own active image (`image boundless` switches only that agent): the engine is switched to the
// agent's image while its command runs, and back afterwards.
function asActor(actor, fn) {
  const run = actorQ.then(async () => {
    CUR_ACTOR = actor; KBASE.actor = actor;
    const e = S.engine, prev = e?.target, imgs = (S.project.actorImage ||= {});
    if (e?.images?.get(imgs[actor] || 'main')) e.target = e.images.get(imgs[actor] || 'main');
    try { return await fn(); }
    finally {
      if (e?.target) { const now = e.target.imageName || 'main'; if ((imgs[actor] || 'main') !== now) { imgs[actor] = now; save(); } if (prev) e.target = prev; }
      CUR_ACTOR = 'lead'; KBASE.actor = 'lead';
    }
  });
  actorQ = run.catch(() => {});
  return run;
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
      const assets = await time('engine.loadFiles', loadEngineAssets, null, [(label, f) => { S.engineMsg = `Loading ${label}…`; S.progress = { label: S.engineMsg, f }; drawSheet(); }]);
      stage = 'starting compiler/disassembler';
      const eng = new Engine(); await time('engine.init', () => eng.init({ ...assets, workerSource: S.settings?.compilerWorker === false ? null : CLANG_WORKER, extraCompilers: extraCompilerAssets((label, f) => { S.progress = f >= 1 ? null : { label, f }; drawSheet(); }) }));
      const bin = await blobGet('binary');
      if (bin) {
        S.engineMsg = 'Reading the binary…'; drawSheet();
        const sha = S.project.binary?.sha;
        const dm = sha ? await kvGet('demangled:' + sha) : null;
        stage = 'reading the binary';
        const u8 = await toU8(bin); const t = await time('engine.loadTarget', () => eng.loadTarget(u8, { demangled: dm, sha }));
        if (!dm && sha) await kvSet('demangled:' + sha, t.functions.map((f) => f.pretty));
      }
      for (const im of S.project.images || []) {
        try {
          const b = await blobGet('image:' + im.name); if (!b) continue;
          S.engineMsg = `Reading ${im.name}…`; drawSheet();
          const dm2 = await kvGet('demangled:' + im.sha);
          const u8b = await toU8(b); const t2 = await time('engine.addImage', () => eng.addImage(im.name, u8b, { demangled: dm2, sha: im.sha }));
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
    `No \`dc\` block in your last reply, so nothing ran (${n}/${MAX_NUDGES}). Carry on: end your reply with a \`dc\` block holding every command you can already foresee needing; it runs on my device after the reply ends.`,
    '```'].join('\n');
}

/** Run blocks whose commands haven't run yet, then send the results back. */
async function runBlocks(cards, { auto }) {
  if (S.running) return;
  if (!S.engine) {
    await startEngine();
    if (!S.engine) { toast('The engine isn’t ready. Open the DC panel → Setup.', { label: 'Open', fn: () => openSheet('setup') }); return; }
  }
  const onlyAssets = cards.every((c) => c.parsed.cmds.every((x) => ['steam', 'assets', 'asset', 'assetfetch', 'more'].includes(x.tool)));
  if (!S.engine.target && !onlyAssets) { toast('Load the game binary first (DC panel → Setup).', { label: 'Open', fn: () => openSheet('setup') }); return; }
  await WB.stopIdleWork();
  S.running = true;
  const results = [];
  const roundStart = Date.now(); WB.startRound('lead', 'lead:' + A.chatPath());
  try {
    const t = tools();
    for (const card of cards) {
      card.state = 'running'; card.startedAt = Date.now(); drawCard(card);
      const out = [];
      for (const e of card.parsed.errors) out.push({ tool: 'parse', args: '', error: e });
      for (const c of card.parsed.cmds) {
        if (S.paused) { out.push({ tool: c.tool, args: c.args, error: 'not run: the user paused you' }); continue; }
        card.current = `${c.tool} ${c.args}`.trim(); drawCard(card);
        await new Promise((r) => setTimeout(r, 30));
        try {
          // a tool that never settles (a stalled download, a hung compile) must not stop the loop
          let timer;
          const r = await Promise.race([asActor('lead', () => t[c.tool]({ args: c.args, sections: c.sections })),
            new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${c.tool} did not finish within ${TOOL_TIMEOUT / 60000} minutes; it was abandoned`)), TOOL_TIMEOUT); })])
            .finally(() => clearTimeout(timer));
          out.push({ tool: c.tool, args: c.args, output: r.output, summary: r.summary, data: r.data });
          if (r.files?.length) (S.pendingFiles ||= []).push(...r.files); // attachments for the results message (a kit)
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
    // older cards keep what `ran` keeps (a summary), not every output they once showed
    { const cs = [...S.cards.values()].filter((c) => c.results); if (cs.length > 24) { S.project.pruneRan(); for (const c of A.sortChrono(cs, (x) => x.el).slice(0, -24)) c.results = S.project.ran[c.key]?.results || null; } }
  } finally {
    S.running = false;
  }
  if (!results.length) results.push({ tool: 'parse', args: '', error: 'The tool block contained no commands. Put one command per line (see the brief).' });
  const notes = takeInbox('lead'); if (notes) results.unshift({ tool: 'messages', args: '', output: notes, summary: 'notes' });
  const you = WB.userLines('lead:' + A.chatPath()); if (you.length) results.unshift({ tool: 'you', args: '', output: you.join('\n'), summary: `${you.length} from the user` });
  WB.endRound({ agent: 'lead', chat: 'lead:' + A.chatPath(), results, ms: Date.now() - roundStart, chars: results.reduce((n, r) => n + (r.output || r.error || '').length, 0) }).catch((e) => console.error('[DC] round', e));
  const msg = resultsMessage(S.project.id, results, S.settings.resultBudget, 'lead:' + A.chatPath());
  if (S.paused) { // paused while these ran: they go when the lead is resumed
    S.project.heldResults = msg; save();
    for (const c of cards) { c.sig = null; drawCard(c); }
    toast('The lead is paused; its results are kept and go when you resume it.');
    return;
  }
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
  setTimeout(() => WB.startIdle(), 1500); // the harness permutes close sources while the agent thinks
  // a long chat costs every later round its whole history: past the limit, carry on in a fresh chat with a handover
  if (auto && S.settings.freshChat && (S.project.chatChars || 0) > S.settings.freshChatChars && !HUB.isAgentChat()) {
    const ok = await HUB.newLeadChat({ hard: false, carry: msg, reason: 'auto' }).catch(() => false);
    if (ok !== false) return;
  }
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
  S.project.chatChars = (S.project.chatChars || 0) + text.length; S.project.chatRounds = (S.project.chatRounds || 0) + 1;
  S.project.outbox = { text, path: A.chatPath(), baseline: A.resultBubbleCount(S.project.id), lastId: lastMsgId(), tries: 0, next: 0, at: Date.now(), files: S.pendingFiles || null };
  S.pendingFiles = null;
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
      // attachments first (a kit): Arena uploads them before Send is allowed; once per message
      if (ob.files?.length && !ob.attached) { const at = await A.attachFiles(ob.files); sendLog(`attach ${ob.files.map((f) => f.name).join(', ')}: ${at.ok ? 'ok' : at.reason}`); ob.attached = at.ok; if (!at.ok) ob.text += `\n\n(The kit could not be attached: ${at.reason}.)`; save(); }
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
    if (ob.tries === 8) toast('Still trying to deliver the tool results to Arena (see DC → More → Settings → Status).', { label: 'Discard', fn: () => { S.project.outbox = null; save(); } }, 15000);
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
let lastActivity = 0, lastChange = Date.now();
// the wake lock itself is held by the hub's tick (hub.js, keepalive.js)
function keepAwake(active) { if (active) lastActivity = Date.now(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { scan(); if (S.settings) HUB.tick(); } });

async function scan() {
  if (scanning) return;
  scanning = true;
  const t0 = performance.now();
  try {
    time('scan.theme', () => setTheme(A.detectTheme()));
    if (S.settings.hideTaskPrompt) time('scan.hideTaskPrompt', A.hideTaskPrompt);
    const busy = time('scan.isBusy', A.isBusy);
    keepAwake(busy || S.running);
    time('scan.fold', foldMessages);
    const now = Date.now();
    const path = A.chatPath();
    const blocks = time('scan.codeBlocks', () => A.codeBlocks().filter((b) => isDcBlock(b.text, b.lang)));
    const firstScan = !S.seenAtLoad.has(path);
    if (firstScan) S.seenAtLoad.set(path, new Set());
    const seen = new Set();
    const counts = new Map();
    const msgs = time('scan.messages', A.transcriptMessages);
    const lastMsg = msgs[msgs.length - 1] || null;
    S.diag = { t: now, busy, running: S.running, paused: S.paused, blocks: blocks.length, err: S.diag?.err || '', states: '' };
    // each block's message, found once (a block's key is its message id and its place in that message)
    const msgOf = new Map(); const nth = new Map();
    time('scan.messageOf', () => { for (const b of blocks) { const m = A.messageOf(b.el); msgOf.set(b, m); if (m) { const i = nth.get(m) || 0; nth.set(m, i + 1); b.nth = i; } } });
    for (const b of blocks) {
     try {
      const msgEl = msgOf.get(b), msgId = msgEl?.getAttribute('data-chat-message-id') || msgEl?.id || null;
      let key;
      if (msgId) key = 'm:' + msgId + ':' + b.nth;
      else { const base = fnv(b.text); const idx = counts.get(base) || 0; counts.set(base, idx + 1); key = blockKey(b.text, idx); }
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
      if (b.text !== card.raw) { S.project.chatChars = (S.project.chatChars || 0) + Math.max(0, b.text.length - (card.raw || '').length) * 3; card.raw = b.text; card.key = key; card.changed = now; card.parsed = parseBlock(b.text); card.final = false; }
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
    const all = time('scan.sort', () => A.sortChrono([...S.cards.values()], (c) => c.el));
    S.diag.states = all.slice(-3).map((c) => c.state + (c.final ? '' : '*')).join(' ');
    const ob = S.project.outbox;
    if (ob && !S.running && !S.safe) pumpOutbox();
    const outboxHere = ob && (ob.path === path || !A.isConversation(ob.path));
    if (S.settings.autoRun && !S.safe && !S.running && !S.sending && !S.paused && !busy && !outboxHere) {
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
    S.scanMs = Math.round(performance.now() - t0); // shown in Settings → Status
  }
}

/**
 * The automatic loop: whenever the newest message is the AI's and its turn is over, answer it —
 * run its tool blocks, resend results that never arrived, or nudge it when it sent no block.
 */
function autoRespond(last, all, now) {
  // an extra agent's chat opened in this tab: the workspace already runs it in the background, so don't answer twice
  if (HUB.isAgentChat()) { S.diag.auto = 'this is an extra agent’s chat: the workspace answers it in the background'; return; }
  if (S.claim) { S.diag.auto = 'starting an agent’s chat in this tab'; return; }
  if (A.isConversation() && S.project.leadPath !== location.pathname) { S.project.leadPath = location.pathname; save(); } // the lead's chat, to come back to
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
    enqueue(resultsMessage(S.project.id, results, S.settings.resultBudget, 'lead:' + A.chatPath()));
    return;
  }
  // no tool block in the reply
  if (!S.settings.nudge) { S.diag.auto = 'reply has no tool block (automatic nudges are off)'; return; }
  if (quiet < 4000 || justAnswered) { S.diag.auto = 'reply still settling'; return; }
  if (st.nudged) { S.diag.auto = 'nudged; waiting'; return; }
  if ((S.nudges || 0) >= MAX_NUDGES) { if (!S.diag.auto?.startsWith('stopped')) HUB.needYou('The agent stopped: ' + MAX_NUDGES + ' replies in a row without a tool block.', { notify: true }); S.diag.auto = `stopped after ${MAX_NUDGES} replies without a tool block`; return; }
  S.nudges = (S.nudges || 0) + 1; st.nudged = true; st.at = now; save();
  sendLog('reply had no tool block; nudging (' + S.nudges + ')');
  enqueue(nudgeMessage(S.nudges));
}

function foldMessages() {
  if (!S.settings.fold) return;
  // nothing new in the transcript and every fold still in place: nothing to do (the search walks the whole chat)
  const sig = A.transcriptSig();
  if (sig && sig === S.foldSig && [...S.folds.keys()].every((el) => el.isConnected)) return;
  S.foldSig = sig;
  for (const el of A.markerBubbles()) {
    let f = S.folds.get(el);
    if (!f) {
      const host = makeHost('fold'); host.host.style.width = '100%'; host.host.style.maxWidth = '100%'; host.host.style.minWidth = '0'; // its own width, never the raw text's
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

function drawCard(card) { return time('drawCard', drawCardNow, null, [card]); }
/** A block's parse errors, once each: unknown verbs in one line (an old block written for the earlier tools says so, quietly). */
function cardErrors(errors, state) {
  if (!errors?.length) return null;
  const unk = [], other = [];
  for (const e of errors) { const m = /^Unknown verb "([^"]+)"/.exec(e); if (m) { if (!unk.includes(m[1])) unk.push(m[1]); } else if (!other.includes(e)) other.push(e); }
  const old = unk.some((v) => /^(disasm|header|note|status|decompile|xrefs|struct|kb|fn|class|type|lib|libcheck|libfetch)$/i.test(v));
  const verbs = 'look, find, sql, check, say, write, ask, todo, team, help';
  const out = [];
  if (unk.length) out.push(h('div.small', { style: { color: old && state === 'old' ? 'var(--muted)' : 'var(--bad)', marginTop: '4px' } }, old && state === 'old' ? `Written for the earlier tools (${unk.slice(0, 3).join(', ')}${unk.length > 3 ? '…' : ''}); not run.` : `Not commands: ${unk.slice(0, 6).join(', ')}${unk.length > 6 ? ` and ${unk.length - 6} more` : ''}. The verbs are ${verbs}.`));
  for (const e of other.slice(0, 4)) out.push(h('div.small', { style: { color: 'var(--bad)', marginTop: '2px' } }, e));
  if (other.length > 4) out.push(h('div.small.muted', `${other.length - 4} more`));
  return out;
}
function drawCardNow(card) {
  const p = card.parsed || { cmds: [], errors: [] };
  const sig = JSON.stringify([card.state, card.current, card.results?.length, card.sent, card.open, card.raw?.length, S.progress?.f?.toFixed(2), S.engineState]);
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
  const waiting = card.state === 'pending';
  const status = card.state === 'done' ? (card.sent ? ['results sent', ''] : ['done', '']) : card.state === 'running' ? ['running', 'warn'] : card.state === 'old' ? ['not run', 'warn'] : card.state === 'ready' ? ['queued', 'warn'] : ['', ''];
  const title = card.current ? 'Running ' + card.current : waiting ? 'waiting for the reply to finish' : `${p.cmds.length} command${p.cmds.length === 1 ? '' : 's'}${card.state === 'done' && card.ms ? ` · done in ${(card.ms / 1000).toFixed(1)} s` : ''}`;
  const lines = p.cmds.map((c, i) => {
    const r = card.results?.[i + p.errors.length] || card.results?.find((x) => x.tool === c.tool && x.args === c.args);
    const tone = r ? (r.error ? 'bad' : /rejected|fail|left|error/i.test(r.summary || '') ? 'bad' : 'ok') : '';
    return h('div', `${c.tool} ${c.args.length > 60 ? c.args.slice(0, 60) + '…' : c.args}`, r ? ' ' : null, r ? h('span' + (tone ? '.' + tone : ''), r.error ? 'error' : r.summary || 'done') : null);
  });
  card.box.replaceChildren(h('div.card' + (waiting ? '.dashed' : ''),
    h('div.dchead', h('span.dcchip', 'DC'), h('span.t' + (waiting ? '.dim' : ''), title), status[0] ? h('span.st' + (status[1] ? '.' + status[1] : ''), status[0]) : null),
    card.state === 'running' && S.progress ? h('div', { style: { margin: '6px 0' } }, h('div.small.muted', S.progress.label), h('div.bar', h('i', { style: { width: Math.round(S.progress.f * 100) + '%' } }))) : null,
    lines.length ? h('div.dccmds', lines) : null, cardErrors(p.errors, card.state),
    body,
    actions.length ? h('div.row.end', { style: { marginTop: '6px' } }, actions) : null,
  ));
}

// ---------- the workspace panel (workspace.js) ----------
const W = makeWorkspace({ S, KBASE, WB, KAITAI, VERSION, tools, save, send, runBlocks, pumpOutbox, redrawCards, startEngine: () => startEngine(), restartEngine: () => { enginePromise = null; return startEngine(); }, loadBinaryFile, addImageFile, removeImage, hub: () => HUB });
const { drawLauncher, drawSheet, drawAll, openSheet, push, resetAgentWork } = W;

// ---------- the agents (hub.js) ----------
const HUB = makeHub({ S, KBASE, WB, startEngine: () => startEngine(), tools, asActor, enqueue, drawSheet, drawAll, push, nudgeMessage, gameTotal, resetAgentWork, lastActivity: () => lastActivity, env: W.env });

// ---------- boot ----------


async function boot() {
  bootStart({ version: VERSION, where: location.pathname });
  const tBoot = performance.now();
  const style = document.createElement('style');
  style.textContent = '[data-dc-hidden]{display:none!important}';
  document.head.append(style);
  // Crash-loop guard: a load that does not last 45 s counts as a crash. After two in a row, this load is a
  // safe one: nothing runs by itself (no blocks, no engine) and Arena's chat is left as Arena draws it, so
  // the page comes back and the cause can be looked at. The next load is a normal one again.
  let crashes = 0; try { crashes = +(localStorage.getItem('dc:unstableBoots') || 0); localStorage.setItem('dc:unstableBoots', String(crashes + 1)); } catch {}
  S.safe = crashes >= 2;
  setTimeout(() => { try { localStorage.setItem('dc:unstableBoots', '0'); } catch {} }, 45000);
  if (S.safe) { try { localStorage.setItem('dc:unstableBoots', '0'); } catch {} }
  S.settings = await loadSettings();
  if (S.safe) setTimeout(() => toast('Safe mode: Arena closed this page twice while it loaded. Nothing runs by itself this time; reload to go back to normal.'), 1500);
  // Arena's own load in a long chat: messages off screen are neither laid out nor painted (their size is
  // remembered), so a chat of hundreds of rounds costs about what the screenful in view costs
  if (S.settings.lightChatOptIn === true && !S.safe) style.textContent += '[data-chat-message-id],[data-agent-transcript-message]{content-visibility:auto;contain-intrinsic-size:auto 600px}';
  S.paused = false;
  S.project = await loadProject();
  if (S.project._pruned) setTimeout(() => saveProject(S.project, true), 5000); // a project saved by an older build shrinks once
  SteamSession.init().catch((e) => console.error('[DC] steam init', e));
  S.project.autoSteps = 0;
  await Promise.all([loadAgents(S.project.id), KA.loadBeats(), KA.loadTests()]).catch((e) => console.warn('[DC] agents', e));
  KA.T.onChange = () => drawSheet();
  AG.onChange = () => HUB.redraw();
  drawLauncher();
  // the engine (binary, disassembler, compiler) loads when first needed: opening the panel, or commands to run.
  // An Arena page that never uses it stays light.
  // new nodes in the page (a reply, a code block) prompt a scan soon; streamed text is picked up by the heartbeat
  new MutationObserver((recs) => { count('observer calls'); count('observer records', recs.length); lastChange = Date.now(); clearTimeout(boot.t); boot.t = setTimeout(scan, 250); }).observe(document.body, { childList: true, subtree: true });
  // one heartbeat: the chat every beat while anything is happening (every third when quiet), the extra agents
  // every third beat, the hub (wake lock, lock screen, notes) every sixth
  let beat = 0;
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    beat++;
    const active = S.running || S.sending || S.project.outbox || Date.now() - lastChange < 60e3 || Date.now() - lastActivity < 60e3;
    if (active || beat % 3 === 0) time('scan', scan);
    if (!W.isLauncherShown()) drawLauncher();
    if (beat % 3 === 0) { try { time('hub.runAgents', HUB.runAgents); } catch (e) { console.error('[DC] agents', e); } }
    if (beat % 6 === 0) { try { time('hub.tick', HUB.tick); } catch (e) { console.error('[DC] tick', e); } }
  }, 900);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(HUB.runAgents, 500); });
  time('scan', scan);
  if (PROF.on) { PROF.meta.bootMs = Math.round(performance.now() - tBoot); showPill(h, makeHost); }
  HUB.continueClaim().catch((e) => { S.claim = null; console.error('[DC] claim', e); });
}

if (!window.__macDecomp) {
  window.__macDecomp = true;
  if (/(^|\.)steamcommunity\.com$|(^|\.)steampowered\.com$/.test(location.hostname)) { if (window.top === window) bootBridge().catch((e) => console.error('[DC] bridge', e)); }
  else boot().catch((e) => console.error('[DC] boot', e));
}
