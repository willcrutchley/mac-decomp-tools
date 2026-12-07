// Mac Decomp for Arena: an agent loop where Arena's model drives a local decompilation toolkit.
import * as A from './arena.js';
import { h, makeHost, diffPre, toast, setTheme } from './ui.js';
import { isDcBlock, parseBlock, brief, resultsMessage, foldSummary, marker } from './protocol.js';
import { makeTools } from './tools.js';
import { loadProject, saveProject, loadSettings, saveSettings, blobGet, blobSet, blobDel, kvGet, kvSet, Project, kbBackend } from './store.js';
import { KB } from './kb/store.js';
import { knowledgeTab, kbShow } from './kbtab.js';
import { getAsset } from './steam/assettools.js';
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
import { classesTab } from './classview.js';
import { parseFunctionName } from '../../engine/src/classes.js';
import { assetsTab } from './assetstab.js';
import * as SteamSession from './steam/session.js';
import { bootBridge } from './steam/bridge.js';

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
const tools = () => makeTools({ engine: S.engine, project: S.project, kb: KBASE, kaitai: KAITAI, save, onProgress: (label, f) => { S.progress = f >= 1 ? null : { label, f }; redrawCards(); drawSheet(); } });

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
      card.state = 'running'; drawCard(card);
      const out = [];
      for (const e of card.parsed.errors) out.push({ tool: 'parse', args: '', error: e });
      for (const c of card.parsed.cmds) {
        card.current = `${c.tool} ${c.args}`.trim(); drawCard(card);
        await new Promise((r) => setTimeout(r, 30));
        try {
          // a tool that never settles (a stalled download, a hung compile) must not stop the loop
          let timer;
          const r = await Promise.race([t[c.tool]({ args: c.args, sections: c.sections }),
            new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${c.tool} did not finish within ${TOOL_TIMEOUT / 60000} minutes; it was abandoned`)), TOOL_TIMEOUT); })])
            .finally(() => clearTimeout(timer));
          out.push({ tool: c.tool, args: c.args, output: r.output, summary: r.summary, data: r.data });
        } catch (e) {
          out.push({ tool: c.tool, args: c.args, error: String(e.message || e) });
        }
      }
      card.results = out; card.state = 'done'; card.current = null;
      S.project.ran[card.key] = { at: Date.now(), results: out.map((r) => ({ tool: r.tool, args: r.args, summary: r.summary, error: r.error, output: (r.output || '').slice(0, 20000), data: r.data })) };
      results.push(...out);
      drawCard(card);
    }
    save();
  } finally {
    S.running = false;
  }
  if (!results.length) results.push({ tool: 'parse', args: '', error: 'The tool block contained no commands. Put one command per line (see the brief).' });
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
async function keepAwake(active) {
  if (active) lastActivity = Date.now();
  const want = S.settings.keepAwake && S.settings.autoRun && document.visibilityState === 'visible' && Date.now() - lastActivity < 10 * 60e3;
  try {
    if (want && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener?.('release', () => { wakeLock = null; }); }
    else if (!want && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wakeLock = null; scan(); } });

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
  if ((S.nudges || 0) >= MAX_NUDGES) { S.diag.auto = `stopped after ${MAX_NUDGES} replies without a tool block`; return; }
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
    const sum = r ? (r.error ? h('span.tag.bad', 'error') : h('span.tag.ok', r.summary || 'ok')) : null;
    return h('div.row', h('div.cmd.grow', `${c.tool} ${c.args.length > 70 ? c.args.slice(0, 70) + '…' : c.args}`), sum);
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
    h('div.row', h('span.tag', 'dc'), h('div.grow.small.muted', card.current ? 'Running ' + card.current : `${p.cmds.length} command${p.cmds.length === 1 ? '' : 's'}`), h('span.tag.' + tag[1], tag[0])),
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
  if (!S.sheet) { S.sheet = makeHost('sheet'); document.body.append(S.sheet.host); }
  drawSheet();
}
function closeSheet() { S.sheet?.host.remove(); S.sheet = null; }
function drawAll() { drawLauncher(); drawSheet(); redrawCards(); }

// The workspace: full screen over Arena, five sections in a bottom bar (Home, Code, Types, Network, More),
// each with its own sub-pages. Old tab names still work (e.g. S.tab = 'fns' from a function link).
const LEGACY = { fns: ['code', 'fns'], classes: ['types', 'classes'], headers: ['more', 'headers'], assets: ['more', 'assets'], setup: ['more', 'settings'], kb: ['more', 'kb'] };
const SUBS = {
  code: [['files', 'Files'], ['fns', 'Functions'], ['runtime', 'Commands']],
  types: [['documented', 'Documented'], ['classes', 'Classes'], ['ecs', 'ECS']],
  net: [['messages', 'Messages'], ['flows', 'Flows'], ['endpoints', 'Endpoints']],
};
const MORE = [
  ['search', 'Search everything', 'every documented entry'], ['kb', 'Knowledge', 'coverage, all entries, the agent’s changes, export'],
  ['formats', 'Formats', 'Kaitai specs and their parses'], ['frame', 'Render', 'the frame: passes in order'],
  ['assets', 'Assets', 'Steam builds, binaries, files'], ['commands', 'Console commands', 'debug console catalogue'],
  ['headers', 'Headers', 'project headers used by check'], ['settings', 'Settings', 'engine, binaries, compilers, loop, status'],
];
function drawSheet() {
  if (!S.sheet) return;
  if (LEGACY[S.tab]) { const [t, sub] = LEGACY[S.tab]; S.tab = t; S.sub[t] = sub; }
  const go = (tab, sub) => { S.tab = tab; if (sub !== undefined) S.sub[tab] = sub; drawSheet(); };
  kbImportOnce();
  let title = '', body, subnav = null;
  const tab = S.tab;
  if (SUBS[tab]) {
    const cur = S.sub[tab] || SUBS[tab][0][0];
    subnav = h('div.seg', SUBS[tab].map(([id, label]) => h('button' + (cur === id ? '.on' : ''), { onclick: () => go(tab, id) }, label)));
    title = { code: 'Code', types: 'Types', net: 'Network' }[tab];
    body = tab === 'code' ? (cur === 'fns' ? fnsTab() : cur === 'runtime' ? kbShow(kbCtx, 'code/commands', { view: 'list', kind: 'command' }) : kbShow(kbCtx, 'code/files', { view: 'list', kind: 'file' }))
      : tab === 'types' ? (cur === 'classes' ? classesTab(S, classCtx) : cur === 'ecs' ? kbShow(kbCtx, 'types/ecs', { view: 'ecs' }) : kbShow(kbCtx, 'types/doc', { view: 'list', kind: 'type' }))
      : (cur === 'flows' ? kbShow(kbCtx, 'net/flows', { view: 'list', kind: 'flow' }) : cur === 'endpoints' ? kbShow(kbCtx, 'net/endpoints', { view: 'list', kind: 'endpoint' }) : kbShow(kbCtx, 'net/messages', { view: 'messages' }));
  } else if (tab === 'more') {
    const sub = S.sub.more;
    if (!sub) { title = 'More'; body = moreHub(go); }
    else {
      title = (MORE.find((m) => m[0] === sub) || [, 'More'])[1];
      const back = h('button.small.ghost', { style: { marginBottom: '6px' }, onclick: () => go('more', null) }, '‹ More');
      const inner = sub === 'kb' ? kbShow(kbCtx, 'more/kb', {}) : sub === 'search' ? kbShow(kbCtx, 'more/search', { view: 'list', q: '' }) : sub === 'formats' ? kbShow(kbCtx, 'more/formats', { view: 'list', kind: 'format' })
        : sub === 'frame' ? kbShow(kbCtx, 'more/frame', { view: 'frame' }) : sub === 'commands' ? kbShow(kbCtx, 'more/commands', { view: 'list', kind: 'command' }) : sub === 'assets' ? assetsTab(assetsCtx) : sub === 'headers' ? headersTab() : setupTab();
      body = [back, ...[].concat(inner)];
    }
  } else { title = 'Home'; body = homeTab(go); }
  const nav = [['home', 'Home', '⌂'], ['code', 'Code', '{ }'], ['types', 'Types', '▤'], ['net', 'Network', '⇄'], ['more', 'More', '⋯']];
  S.sheet.box.replaceChildren(h('div.ws',
    h('header', h('div.grow', { style: { fontWeight: 700, fontSize: '17px' } }, title), h('span.small.muted', S.engine?.target ? (S.engine.target.imageName && S.engine.target.imageName !== 'main' ? S.engine.target.imageName : S.project.binary?.name || '') : ''), h('button.small.ghost', { onclick: closeSheet }, 'Close')),
    subnav,
    h('div.body', body),
    h('nav.bnav', nav.map(([id, label, icon]) => h('button' + (tab === id ? '.on' : ''), { onclick: () => { if (id === 'more' && tab === 'more') S.sub.more = null; go(id); } }, h('span.ic', icon), h('span', label)))),
  ));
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

function moreHub(go) {
  return [h('div.list', MORE.map(([id, label, about]) => h('button.item', { onclick: () => go('more', id) }, h('div.row', h('div.grow', h('div', { style: { fontWeight: 600 } }, label), h('div.small.muted', about)), h('span.muted', '›')))))];
}

// Home: the loop, what is documented, what is next, what the agent found.
let homeTodo = null, homeTodoAt = 0, homeTodoBusy = false;
function homeTab(go) {
  const t = S.engine?.target;
  if (!t) return [h('div.card', h('b', S.engineState === 'ready' ? 'Load the game binary' : 'Set up the engine'), h('div.small.muted', { style: { margin: '4px 0 8px' } }, 'The compiler, disassembler and the game’s dylib are needed before the agent can work.'), h('button.primary', { onclick: () => go('more', 'settings') }, 'Open settings'))];
  const kb = KBASE, st = kb.ready ? kb.stats() : { total: 0, kinds: {}, confidence: {} };
  const p = S.project.progress(gameTotal(t));
  const last = (S.project.log || []).slice(-1)[0];
  const state = S.paused ? 'Paused' : S.running ? 'Running' : 'Idle';
  if (kb.ready && !homeTodoBusy && (!homeTodo || Date.now() - homeTodoAt > 300e3)) {
    homeTodoAt = Date.now(); homeTodoBusy = true;
    setTimeout(() => tools().todo({ args: 'quick' }).then((r) => { homeTodo = r.output.split('\n').slice(1, 4).map((l) => l.replace(/^\s*\d+\.\s*/, '')); }).catch((e) => { homeTodo = ['(could not work it out: ' + e.message + ')']; }).finally(() => { homeTodoBusy = false; if (S.tab === 'home') drawSheet(); }), 800);
  }
  const task = h('input', { type: 'text', placeholder: 'Give the agent a task' });
  const verified = {}; if (kb.ready) for (const e of kb.map.values()) if (e.confidence === 'verified') verified[e.kind] = (verified[e.kind] || 0) + 1;
  const area = (label, kind, total) => { const n = st.kinds[kind] || 0; const done = verified[kind] || 0; return h('div', { style: { margin: '6px 0' } }, h('div.row', h('span.small.grow', label), h('span.small.muted', `${done} verified / ${n}${total ? ' of ' + total : ''}`)), h('div.bar', h('i', { style: { width: Math.max(0.5, (100 * done) / Math.max(1, total || n)) + '%' } }))); };
  return [
    h('div.card', h('div.row', h('span.tag.' + (S.paused ? 'warn' : S.running ? 'run' : ''), state), h('span.small.muted.grow', `round ${S.project.autoSteps || 0}`), h('button.small', { onclick: () => { S.paused = !S.paused; drawAll(); } }, S.paused ? 'Resume' : 'Pause')),
      last ? h('div.small.cmd', { style: { margin: '6px 0' } }, last.summary || last.text || '') : null,
      h('div.row', { style: { marginTop: '6px' } }, h('div.grow', task), h('button.primary', { onclick: async () => { const v = task.value.trim(); if (!v) return; const r = await send(v); if (r?.ok) { task.value = ''; toast('Sent to the agent.'); } } }, 'Send'))),
    h('div.section', h('h3', 'Documented'),
      area('ECS components', 'component'), area('Systems', 'system'), area('Network messages', 'message'), area('Types', 'type'), area('Data formats', 'format'), area('Render passes', 'pass'),
      h('div', { style: { margin: '6px 0' } }, h('div.row', h('span.small.grow', 'Functions matched'), h('span.small.muted', `${p.matched} / ${p.total}`)), h('div.bar', h('i', { style: { width: Math.max(0.5, (100 * p.matched) / Math.max(1, p.total)) + '%' } }))),
      !st.kinds.component ? h('button.small.primary', { style: { marginTop: '6px' }, onclick: () => kbCtx.buildCatalogues() }, 'Build catalogues from the binary') : null),
    h('div.section', h('h3', 'Next up'), homeTodo ? homeTodo.map((x) => h('div.small', { style: { margin: '4px 0' } }, '• ' + x)) : h('div.small.muted', 'Working it out…')),
    h('div.section', h('div.row', h('h3.grow', { style: { margin: 0 } }, 'Recent findings'), h('button.small.ghost', { onclick: () => go('more', 'kb') }, 'All activity')),
      kb.ready ? kb.history({ by: 'agent', limit: 5 }).map((l) => h('div.small', { style: { margin: '4px 0' } }, h('span.tag.' + ({ verified: 'ok', partial: 'warn', unverified: 'bad' }[l.after?.confidence] || ''), l.after?.confidence || 'removed'), ' ', l.id)) : null),
  ];
}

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

async function boot() {
  const style = document.createElement('style');
  style.textContent = '[data-dc-hidden]{display:none!important}';
  document.head.append(style);
  S.settings = await loadSettings();
  S.paused = false;
  S.project = await loadProject();
  SteamSession.init().catch((e) => console.error('[DC] steam init', e));
  S.project.autoSteps = 0;
  drawLauncher();
  startEngine();
  new MutationObserver(() => { clearTimeout(boot.t); boot.t = setTimeout(scan, 250); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  setInterval(() => { scan(); if (!launcher?.host.isConnected) drawLauncher(); }, 900);
  scan();
}

if (!window.__macDecomp) {
  window.__macDecomp = true;
  if (/(^|\.)steamcommunity\.com$|(^|\.)steampowered\.com$/.test(location.hostname)) bootBridge().catch((e) => console.error('[DC] bridge', e));
  else boot().catch((e) => console.error('[DC] boot', e));
}
