import { composerBox } from './arena.js';
// The workspace panel: the launcher button, the sheet with its five sections and their page stacks (the screens
// themselves are in ws.js and wsagents.js), and the older settings, headers and assets views it still embeds.
// main.js owns the chat loop and the engine; it passes what the panel needs in `ctx`.
import { time } from './profiler.js';
import { profilerScreen } from './profview.js';
import * as A from './arena.js';
import { h, makeHost, toast } from './ui.js';
import { brief } from './protocol.js';
import { saveProject, saveSettings, Project, kvHas } from './store.js';
import { kbShow, sequenceSvg } from './kbtab.js';
import { getAsset } from './steam/assettools.js';
import { screenIndex } from './inlinestrings.js';
import { importGameData, isTableFile, isLayoutFile, isShaderFile } from './kb/gamedata.js';
import { loadCompiler, compileKsy, runParser } from './kb/kaitai.js';
import { inlineSample, isInline, derefOf } from './kb/samples.js';
import { installEngine, installEngineFromFiles } from './assets.js';
import { LIBS, libById, libManifest } from './libs.js';
import { fetchLibSource, libSourceGet } from './assets.js';
import { classesTab, ensureClassDB } from './classview.js';
import * as WS from './ws.js';
import * as V2 from './v2.js';
import * as WBUI from './wb/wbui.js';
import { codeModel } from './wb/models.js';
import { buildExport } from './wb/export.js';
import { familyOf } from './doctools.js';
import { senders } from './protomap.js';
import { pendingAsks } from './agents.js';
import { assetsTab } from './assetstab.js';
import * as SteamSession from './steam/session.js';
import { AG } from './agents.js';
import * as KA from './keepalive.js';
import * as WA from './wsagents.js';

import { libTagsOf, gameTotal } from './libs.js';

/**
 * ctx: {S, KBASE, KAITAI, VERSION, tools(), save(), send(text), runBlocks(cards, opts), pumpOutbox(), redrawCards(),
 *       restartEngine(), loadBinaryFile(file), addImageFile(file), removeImage(name), hub() → HUB}
 */
export function makeWorkspace(ctx) {
  const { S, KBASE, KAITAI, VERSION, tools, save, send, runBlocks, pumpOutbox, redrawCards, restartEngine, loadBinaryFile, addImageFile, removeImage } = ctx;
  const HUB = new Proxy({}, { get: (_, k) => ctx.hub()[k] });

// ---------- the panel ----------

let launcher = null;
function drawLauncher() { return time('drawLauncher', drawLauncherNow); }
function drawLauncherNow() {
  if (!launcher) { launcher = makeHost('launcher'); document.body.append(launcher.host); }
  if (!launcher.host.isConnected) document.body.append(launcher.host);
  const ready = S.engineState === 'ready' && S.engine?.target; const round = S.project?.autoSteps;
  // sit just above Arena's message box, never on it
  try { const ed = composerBox?.() || null; const r = ed?.getBoundingClientRect?.(); const b = r && r.height ? Math.max(16, Math.round(window.innerHeight - r.top + 12)) : null; const want = b ? b + 'px' : ''; if (launcher.lastBottom !== want) { launcher.lastBottom = want; launcher.host.style.setProperty('--dc-launch-bottom', want || 'calc(96px + env(safe-area-inset-bottom))'); } } catch {}
  launcher.box.replaceChildren(h('button.launcher', { onclick: () => (S.sheet ? closeSheet() : openSheet()), title: 'Mac Decomp' }, h('span.dot' + (S.paused ? '.off' : ready ? '' : '.load')), h('b', 'Decomp'), round ? h('span.rd', 'round ' + round) : null));
}

function openSheet(tab) {
  S.lastInput = Date.now();
  if (!S.engine && S.engineState !== 'loading') ctx.startEngine?.()?.then?.(() => drawSheet());
  // warm the class model and the name index in the background (kept on the device, so this is quick after the first time)
  if (S.engine?.target && !S.engine.target.classDB) setTimeout(() => { try { (tools()._internal?._x || tools()._x)?.CDB().catch(() => {}); } catch {} }, 400);
  if (tab) S.tab = tab;
  if (!S.sheet) { S.sheet = makeHost('sheet'); S.sheet.root.prepend(h('style', WS.WS_CSS + V2.V2_CSS + WBUI.WB_CSS)); document.body.append(S.sheet.host); for (const ev of ['pointerdown', 'keydown', 'touchstart', 'click', 'input']) S.sheet.root.addEventListener(ev, () => { S.lastInput = Date.now(); }, { capture: true, passive: true }); }
  drawSheet();
}
function closeSheet() { S.sheet?.host.remove(); S.sheet = null; }
function drawAll() { drawLauncher(); drawSheet(); redrawCards(); }

// The workspace, built to the design canvas (ws.js has the screens). Five sections in a bottom bar; each keeps
// a stack of pages opened from it (an entry, a function, a class), with Back.
// The five places of the workbench (wb/wbui.js); the earlier sections open as pages from the Library.
const LEGACY = { fns: ['progress', null], classes: ['explore', null], headers: ['library', 'headers'], assets: ['library', 'assets'], setup: ['library', 'settings'], settings: ['library', 'settings'], kb: ['library', 'knowledge'], home: ['trace', null], now: ['trace', null], agents: ['trace', null], code: ['progress', null], types: ['explore', null], more: ['library', null], net: ['explore', null], map: ['progress', null], review: ['library', null] };
const TABS = ['trace', 'explore', 'progress', 'library', 'history'];
const TAB_NAME = { trace: 'Trace', explore: 'Explore', progress: 'Progress', library: 'Library', history: 'History' };
const V2KINDS = new Set(['obj', 'cmd', 'data', 'ecs', 'fn', 'class', 'ref', 'round', 'blame', 'attach', 'text']);
S.ui = S.ui || {}; S.stack = S.stack || {};
const page = () => (S.stack[S.tab] || []).slice(-1)[0] || null;
const push = (p) => { (S.stack[S.tab] ||= []).push(p); drawSheet(); };
const wsState = { parse: {}, records: {}, asked: [], storage: null };
function wsEnv() {
  const t = () => S.engine?.target || null;
  const env = {
    S, kb: KBASE, kaitai: KAITAI, steam: SteamSession, toast, send, version: VERSION, closeSheet: () => closeSheet(),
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
    takenBy: (f) => { const x = t()?.xrefs; if (!x?.taken) return []; return [...new Set([f.name, ...(f.aliases || [])].flatMap((a) => x.taken[a] || []))].map((k) => t().functions[k]).filter(Boolean); },
    indexCallers: () => tools().xrefs({ args: t().functions[0].name }).then(() => drawSheet()).catch((e) => toast(e.message)),
    homeTodo: () => { if (KBASE.ready && !homeTodoBusy && (!homeTodo || Date.now() - homeTodoAt > 300e3)) { homeTodoAt = Date.now(); homeTodoBusy = true; setTimeout(() => tools().todo({ args: 'quick' }).then((r) => { homeTodo = r.output.split('\n').slice(1, 4).map((l) => l.replace(/^\s*\d+\.\s*/, '')); }).catch(() => { homeTodo = []; }).finally(() => { homeTodoBusy = false; if (S.tab === 'home') drawSheet(); }), 800); } return homeTodo; },
    buildCatalogues: () => kbCtx.buildCatalogues(),
    // turn the downloaded game files into schema and layout entries (fields inferred from the records, layout trees)
    importGameData: async () => {
      const have = Object.keys(SteamSession.S.have || {}).filter((p) => isTableFile(p) || isLayoutFile(p) || isShaderFile(p));
      if (!have.length) { toast('No game data downloaded yet (Assets: search assets/archetypes and download).'); return; }
      const tt = t(); const strs = tt?.xrefs?.strings ? Object.keys(tt.xrefs.strings) : [];
      const readersOf = (p) => { const base = p.split('/').pop(); const keys = strs.filter((s) => s.includes(base)); return [...new Set(keys.flatMap((k) => tt.xrefs.strings[k] || []))].slice(0, 6).map((k) => tt.functions[k]?.name).filter(Boolean); };
      const files = []; for (const p of have) { try { const { b } = await getAsset(p); files.push({ path: p, bytes: b }); } catch {} }
      const sidx = (() => { try { return screenIndex(tt); } catch { return () => null; } })(); const r = await importGameData(KBASE, files, { readersOf, screenOf: sidx });
      toast(`Imported ${r.schemas} data tables, ${r.layouts} layouts and ${r.techniques || 0} effect files${r.failed.length ? `; ${r.failed.length} could not be read` : ''}.`); drawSheet();
    },
    branch: () => SteamSession.S.branch || 'public',
    sequence: (f) => sequenceSvg(KBASE, f, (id) => env.openEntity(id)),
    parseState: (id) => wsState.parse[id] || null,
    runParse: async (e, path) => {
      const st = (wsState.parse[e.id] = { asset: path, busy: true }); drawSheet();
      try { const { b } = inlineSample(path, t()) || await getAsset(path); const ksc = await loadCompiler(KAITAI); const { Parser, ksy } = await compileKsy(ksc, e.data.ksy, (n) => KBASE.getKind('format', n)?.data?.ksy || null); st.bytes = b; st.res = runParser(Parser, b, { ksy, deref: isInline(path) ? derefOf(t()) : null }); } catch (err) { st.err = err.message; }
      st.busy = false; drawSheet();
    },
    recordsState: (id) => wsState.records[id] || null,
    loadRecords: (e) => { wsState.records[e.id] = null; getAsset(e.data.asset).then(({ b }) => { wsState.records[e.id] = WS.decodeRecords(b, e.data.asset); }).catch((err) => { wsState.records[e.id] = { err: err.message }; }).finally(() => drawSheet()); wsState.records[e.id] = undefined; },
    loadLayout: (e) => { const k = 'layout:' + e.id; if (wsState.records[k] !== undefined) return; wsState.records[k] = null; getAsset(e.data.asset).then(({ b }) => { wsState.records[k] = { root: JSON.parse(new TextDecoder().decode(b)) }; }).catch((err) => { wsState.records[k] = { err: err.message }; }).finally(() => drawSheet()); },
    // English text for a GUI_ id, once the string table has been downloaded (Assets tab); read lazily and kept
    stringText: (id) => {
      if (!/^GUI_[A-Z0-9_]+$/.test(id)) return null;
      const k = 'strings:english'; if (wsState.records[k] === undefined) { wsState.records[k] = null; getAsset('assets/archetypes/strings/english.msgpack').then(({ b }) => { const v = WS.decodeTable(b, 'x.msgpack'); const m = v.value ?? v; wsState.records[k] = { m }; }).catch(() => { wsState.records[k] = { m: {} }; }).finally(() => drawSheet()); }
      const t = wsState.records[k]?.m?.[id]; return typeof t === 'string' ? t : Array.isArray(t) ? t.join(' / ') : null;
    },
    manifestFiles: (re) => (SteamSession.S.manifest?.files || []).filter((f) => re.test(f.name)),
    isOnDevice: (name) => isInline(name) || !!SteamSession.S.have[name],
    images: () => S.engine?.images ? [...S.engine.images.entries()].map(([n, im]) => ({ name: n === 'main' ? (S.project.binary?.name || 'boundless.dylib').replace(/^.*\//, '') : n, file: n, functions: im.functions.length })) : [],
    asked: () => SteamSession.S.asked || [],
    storage: () => { if (!wsState.storage && navigator.storage?.estimate) { wsState.storage = {}; navigator.storage.estimate().then((x) => { wsState.storage = x; drawSheet(); }).catch(() => {}); } return wsState.storage && wsState.storage.quota ? wsState.storage : null; },
    classesTab: () => classesTab(S, classCtx),
    AG, agents: HUB.api, push, back: () => { S.stack[S.tab]?.pop(); drawSheet(); },
    leadStatus: () => HUB.leadStatus(),
    lockRefused: () => !!S.lockRefused, newLeadChat: (o) => HUB.newLeadChat(o), ka: { timeline: KA.timeline, totals: KA.totals, dur: KA.dur, screenHeld: KA.screenHeld },
    tests: { T: KA.T, TESTS: KA.TESTS, run: (id) => KA.runTest(id, { hark: HUB.hark }) },
    hark: HUB.hark, saveSettings: () => saveSettings(S.settings), homeAgents: () => { try { return WA.homeAgents(env); } catch { return []; } },
  };
  // ---- the workbench's screens (wb/wbui.js)
  const WB = ctx.WB; let Xc = null, Xk = null;
  // the internal tools' helpers, built once per binary and project (tools() makes a fresh set each call)
  const X = () => { const k = S.engine?.target; if (Xc && Xk === k && Xc.project === S.project) return Xc.x; const tt = tools(); Xc = { x: tt._internal?._x || tt._x, project: S.project }; Xk = k; return Xc.x; };
  const verbs = () => WB.verbs() || (S.engine?.target ? (tools(), WB.verbs()) : null);
  Object.assign(env, {
    wb: { claims: WB.claims, slices: () => WB.slices() }, redrawNow: () => { S.lastInput = Date.now(); drawSheet(); },
    open: (ref) => push({ kind: 'ref', id: ref }), canBack: () => (S.stack[S.tab] || []).length > 0,
    peek: (ref) => showPeek(env, ref),
    libFiles: async (id) => { const src = await libSourceGet(id); return src ? Object.keys(src).filter((p) => /\.(c|cc|cpp|cxx|m|mm)$/.test(p)).sort() : null; },
    libChecked: () => S.project.libChecked || {},
    libRows: () => { const v = verbs(); if (!v) throw new Error('Load the binary first.'); return v._wb.libRows(); },
    verb: (name, args) => { const v = verbs(); if (!v) throw new Error('Load the binary first.'); return v[name]({ args, sections: {}, quiet: true }); },
    resolve: (ref) => { const v = verbs(); return v ? v._wb.R.resolve(ref) : { error: 'the binary is not loaded' }; },
    fnRef: (f) => verbs()._wb.fnRefOf(f),
    sourceOf: (f) => WB.claims.value(verbs()._wb.fnRefOf(f), 'source', 'source')?.value || S.project.fns[f.name]?.source || '',
    codeModel: async (f, src) => { const x = X(); const lh = await x.libHeadersFor([src, ...Object.values(S.project.headers || {})]); const prof = x.imageProfile(t()); return codeModel(S.engine, t(), f, src, { headers: { ...lh.headers, ...S.project.headers }, include: lh.extra || [], lang: prof.lang, opt: prof.opt }); },
    classDBAsync: () => X().CDB(), fieldVotes: () => X().TYPES(), fieldVotesFor: (cls) => X().TYPES_FOR(cls), typesReady: () => { try { return !!X().typesReady(); } catch { return false; } }, fullType: (name) => { const db = t()?.classDB; if (!db) return name; if (db.classes.has(name)) return name; if (db.classes.has('turbulenz::boundless::' + name)) return 'turbulenz::boundless::' + name; try { return db.resolve(name).name; } catch { return name; } },
    units: () => { try { return X().tuMap().tus.filter((u) => u.kind === 'game'); } catch { return []; } },
    commands: () => (t().cmdList ||= senders(t())),
    fpStats: () => t()?.fpIndex?.stats() || null, fpReady: () => !!t()?.fpIndex, fpStored: async () => { const tt = t(); if (!tt) return false; return kvHas('fpx2:' + (tt.sha || S.project.binary?.sha)).catch(() => false); }, tmSize: () => WB.tmHolder.get().size,
    focusRef: () => { const v = WB.claims.visits; for (let i = v.length - 1; i >= 0; i--) { const r = v[i].refs.find((x) => /^(fn|type):/.test(x)); if (r) return r; } return null; },
    focusUnit: () => { const fr = env.focusRef(); if (!fr || !fr.startsWith('fn:')) return null; try { const f = t().resolveFunction(fr.slice(3)); return env.units().find((u) => u.game.includes(f))?.file || null; } catch { return null; } },
    agentsNow: () => AG.list.map((a) => { const st = a.id === 'lead' ? (S.paused ? 'paused' : S.running ? 'running' : 'thinking') : a.paused ? 'paused' : a.status?.state || 'idle'; const last = [...WB.claims.visits].reverse().find((v) => (v.by || 'lead') === a.id); return { id: a.id, name: a.name, state: st, waiting: pendingAsks().some((q) => q.agent === a.id), focus: last?.refs.find((r) => /^(fn|type|unit|cmd):/.test(r)) || null, round: WB.claims.rounds.filter((r) => r.agent === a.id).slice(-1)[0]?.n }; }),
    asks: () => [...pendingAsks().map((a) => ({ kind: 'agent', id: a.id, who: AG.list.find((x) => x.id === a.agent)?.name || a.agent, text: a.q, type: a.type })), ...WB.claims.questions.filter((q) => !q.answer && q.to === 'user').map((q) => ({ kind: 'claim', q: q.q, who: q.by, text: `${q.subj} ${q.text}` }))],
    answer: async (a) => { if (a.kind === 'agent') { const v = a.type === 'yes_no' ? (confirm(a.text + '\n\nOK = yes, Cancel = no') ? 'yes' : 'no') : prompt(a.text); if (v == null) return; HUB.api.answer(a.id, 'answered', v); return; } const qn = a.q ?? a.q; const v = prompt(`Answer q:${qn}`); if (v) { await WB.claims.say([{ subj: 'q:' + qn, pred: 'answers', value: v, conf: 'confirmed', by: 'user' }]); drawSheet(); } },
    currentCommands: () => { const out = { lead: [] }; for (const c of S.cards?.values?.() || []) { if (c.state !== 'running' && !(c.results && Date.now() - (c.startedAt || 0) < 120e3)) continue; for (const [i, x] of (c.parsed?.cmds || []).entries()) { const r = c.results?.[i]; out.lead.push({ text: `${x.tool} ${x.args}`.slice(0, 70), state: r ? (r.error ? 'failed' : 'done') : c.current === `${x.tool} ${x.args}`.trim() ? 'running' : 'queued' }); } } return out; },
    steer: async (v) => { if (/^task\s+/i.test(v)) { HUB.api.addTask(v.replace(/^task\s+/i, '')); toast('Task added.'); return; } const rr = /^[a-z]+:\S+$/.test(v) ? env.resolve(v) : null; if (rr && !rr.error) { await WB.claims.pin(rr.ref); toast('Pinned: the agent sees it at the top of its next results.'); } else { await WB.claims.note('agent:lead', v); toast('The agent gets your note with its next results.'); } drawSheet(); },
    prompt: async (text) => prompt(text),
    outputOf: (h2) => WB.outputOf(h2),
    kbReviewCount: () => (KBASE.ready ? KBASE.toReview().length : 0),
    // Export: build in steps with visible progress, then a Save button. Safari only downloads or shares from a tap,
    // and the build takes longer than a tap lasts, so the file is offered on a second tap.
    exportState: () => S.exportJob || null,
    exportAll: async (pages = false) => {
      if (S.exportJob?.state === 'building') return;
      const job = S.exportJob = { state: 'building', label: 'Starting…', f: 0 }; toast('Preparing the export…'); drawSheet();
      let last = 0;
      try {
        const bytes = await buildExport({ claims: WB.claims, verbs: verbs(), units: env.units, familyOf, fnRefOf: env.fnRef, project: S.project, pages, onProgress: (l, f) => { job.label = l || job.label; job.f = f; if (Date.now() - last > 300) { last = Date.now(); drawSheet(); } } });
        job.name = `boundless-workbench-${new Date().toISOString().slice(0, 10)}.zip`; job.file = new File([bytes], job.name, { type: 'application/zip' }); job.size = bytes.length; job.state = 'ready';
        toast(`Export ready (${(bytes.length / 1024).toFixed(0)} KB): tap Save.`);
      } catch (e) { job.state = 'failed'; job.error = e.message; toast('Export failed: ' + e.message); }
      drawSheet();
    },
    exportSave: async () => {
      const job = S.exportJob; if (!job?.file) return;
      try { if (navigator.canShare?.({ files: [job.file] })) { await navigator.share({ files: [job.file], title: job.name }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
      const url = URL.createObjectURL(job.file); const a = document.createElement('a'); a.href = url; a.download = job.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000);
      toast(`Saved ${job.name} (check Downloads).`);
    },
  });
  return env;
}
let wsEnvCache = null;

let sheetQueued = false, sheetLast = 0, sheetTimer = null, sheetUrgent = false; S.lastInput = 0;
/** Redraws right after a tap are drawn on the next frame; redraws nobody asked for (progress, agents' activity)
 *  at most once a second, so background work never makes the screen jump or a tap wait. */
function drawSheet() {
  if (!S.sheet) return;
  const urgent = Date.now() - S.lastInput < 1500;
  if (sheetQueued && (sheetUrgent || !urgent)) return;
  if (sheetQueued) clearTimeout(sheetTimer); // a tap overtakes a slow redraw already waiting
  sheetQueued = true; sheetUrgent = urgent;
  const wait = urgent ? 0 : Math.max(0, 1000 - (Date.now() - sheetLast));
  const run = () => { sheetQueued = false; sheetLast = Date.now(); if (S.sheet) time('sheet ' + S.tab + (page() ? ':' + page().kind : ''), drawSheetNow); };
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 0);
  if (wait) sheetTimer = setTimeout(() => raf(run), wait); else raf(run);
}
function drawSheetNow() {
  if (!S.sheet) return;
  if (LEGACY[S.tab]) { const [tb, sub] = LEGACY[S.tab]; S.tab = tb; S.stack[tb] = sub ? [{ kind: 'sub', id: sub }] : []; }
  if (!TABS.includes(S.tab)) S.tab = 'trace';
  if (!KBASE.ready) KBASE.load().then(() => drawSheet());
  kbImportOnce();
  const env = (wsEnvCache ||= wsEnv());
  const p = page();
  // where Back goes: the page below this one in the stack, else the tab itself
  const stk = S.stack[S.tab] || []; const below = stk[stk.length - 2];
  const labelOf = (q) => !q ? TAB_NAME[S.tab] : q.kind === 'settings' ? 'Settings' : q.kind === 'sub' ? (WS.MORE_ITEMS.find((m) => m[0] === q.id)?.[1] || { code: 'Code', activity: 'Activity', settings: 'Target' }[q.id] || TAB_NAME[S.tab]) : q.kind === 'obj' || q.kind === 'class' ? String(q.id).split('::').pop() : q.kind === 'entity' ? (KBASE.get(q.id)?.name || 'Back').replace(/^.*::/, '') : q.kind === 'fn' ? ((S.engine?.target?.fnByName.get(q.id)?.pretty || '').replace(/\(.*$/, '').split('::').pop() || 'Function') : q.kind === 'cmd' ? q.id : q.kind === 'data' ? (KBASE.get(q.id)?.name || 'Data') : q.kind === 'ecs' ? 'ECS' : 'Back';
  env.backInfo = () => (p ? { label: labelOf(below), go: () => { S.stack[S.tab].pop(); drawSheet(); } } : null);
  let body;
  const wide = (window.innerWidth || 0) >= 1000 && S.settings?.wideWorkbench !== false;
  const go = (id) => { if (S.tab === id) S.stack[id] = []; S.tab = id; drawSheet(); };
  if (wide && (!p || p.kind === 'ref') && S.engine?.target && S.tab !== 'library' && S.tab !== 'history' && S.tab !== 'trace') {
    let wb; try { wb = WBUI.widePage(env, p?.id || (S.ui?.wbq ? null : env.focusRef())); } catch (e) { console.error('[DC] wide', e); wb = [h('div', { style: { padding: '16px' } }, 'The workbench hit an error: ' + e.message)]; }
    S.sheet.box.replaceChildren(h('div.wb.wide.front', wb, WBUI.tabs(S.tab, go, badges())));
    return;
  }
  try {
    if (p) body = p.kind === 'ref' ? WBUI.refPage(env, p.id) : p.kind === 'round' ? WBUI.roundPage(env, p.id) : p.kind === 'blame' ? WBUI.blamePage(env, p.id) : p.kind === 'attach' ? WBUI.attachPage(env, p.id) : p.kind === 'text' ? WBUI.textPage(env, p.id, p.text) : p.kind === 'sub' && p.id === 'review-old' ? V2.reviewPage(env) : p.kind === 'settings' ? V2.settingsPage(env) : pageBody(env, p);
    else body = S.tab === 'explore' ? WBUI.explorePage(env) : S.tab === 'progress' ? WBUI.progressPage(env) : S.tab === 'library' ? WBUI.libraryPage(env) : S.tab === 'history' ? WBUI.historyPage(env) : WBUI.tracePage(env);
  } catch (e) { console.error('[DC] screen', e); body = [h('div', { style: { color: '#EE6A6A', padding: '16px' } }, 'This screen hit an error: ' + e.message)]; }
  const wbPage = !p || ['ref', 'round', 'blame', 'attach', 'text'].includes(p.kind);
  // earlier pages (settings, agents, assets, …) keep their own look inside the workbench's frame
  const ownHeader = p && (V2KINDS.has(p.kind) || p.kind === 'settings' || (p.kind === 'entity' && body?._v2));
  const content = wbPage ? body : ownHeader ? [h('div.ws.v2', { style: { minHeight: 0, flex: '1 0 auto' } }, [].concat(body))] : [WBUI.top(env, labelOf(p)), h('div.ws.v2', { style: { minHeight: 0, flex: '1 0 auto' } }, h('div.vold', [].concat(body)))];
  const scroller = h('div.wbody', content);
  // the same page drawn again keeps its scroll position (a redraw is not a navigation)
  const key = S.tab + '|' + JSON.stringify(p || null) + '|' + JSON.stringify(Object.entries(S.ui || {}).filter(([k]) => /^lens:/.test(k)));
  const old = S.sheet.box.querySelector('.wbody'); const keep = old && S.sheet.lastKey === key ? old.scrollTop : 0; S.sheet.lastKey = key;
  S.sheet.box.replaceChildren(h('div.wb.front', scroller, WBUI.tabs(S.tab, go, badges())));
  if (keep) scroller.scrollTop = keep;
}

function badges() { const W = ctx.WB.claims; return { trace: pendingAsks().length || 0, library: (W.conflicts().length + W.claims.filter((c) => c.by === 'harness' && W.stateOf(c) === 'current' && !W.status.get(c.seq)).length) || 0 }; }
/** A long press on a reference: its card in a sheet over the page. */
function showPeek(env, ref) {
  const box = S.sheet?.root; if (!box) return;
  box.querySelector('.peek')?.remove();
  const el = h('div.wb', { style: { position: 'fixed', inset: 'auto 0 0 0', background: 'transparent', height: 'auto', zIndex: 5 } }, h('div.peek', h('div', { style: { display: 'flex', alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid var(--line)' } }, h('span.m', { style: { flexGrow: 1, fontSize: '12px' } }, ref), h('button.btn', { onclick: () => { el.remove(); env.open(ref); } }, 'Open'), h('button.btn', { style: { marginLeft: '6px' }, onclick: () => el.remove() }, '✕')), h('pre.m', { style: { margin: 0, padding: '8px 12px', fontSize: '11px', whiteSpace: 'pre-wrap', color: 'var(--tx2)' } }, '…')));
  box.append(el);
  env.verb('look', ref).then((r) => { el.querySelector('pre').textContent = r.output; }).catch((e) => { el.querySelector('pre').textContent = e.message; });
}
/** A page opened from a section: an entry (specialised by kind), a function, a class, or a More sub-page. */
function pageBody(env, p) {
  if (p.kind === 'fn') return V2.functionPage(env, p.id);
  if (p.kind === 'obj') return V2.objectPage(env, p.id);
  if (p.kind === 'cmd') return V2.commandPage(env, p.id);
  if (p.kind === 'data') return V2.dataPage(env, p.id);
  if (p.kind === 'ecs') return V2.ecsPage(env);
  if (p.kind === 'agent') return WA.agentPage(env, p.id);
  if (p.kind === 'chat') return WA.chatPage(env, p.id);
  if (p.kind === 'class') return hasMethods(p.id) ? V2.objectPage(env, p.id) : WS.classPage(env, p.id);
  if (p.kind === 'entity') {
    const e = KBASE.get(p.id); if (!e) return [h('div.x-t2', 'That entry no longer exists.')];
    if (e.kind === 'type') return WS.classPage(env, e.name);
    if (e.kind === 'component') return [...WS.componentPage(env, e), ...kbShow(kbCtx, 'entity:' + e.id, { view: 'entity', sel: e.id }).slice(1)];
    if (e.kind === 'message') return [...WS.messagePage(env, e), ...kbShow(kbCtx, 'entity:' + e.id, { view: 'entity', sel: e.id }).slice(1)];
    if (e.kind === 'format') return WS.formatPage(env, e);
    if (e.kind === 'schema') { p.kind = 'data'; return V2.dataPage(env, e.id); }
    if (e.kind === 'layout' && e.data?.screen) { p.kind = 'obj'; p.id = e.data.screen; S.ui.obj = 'layout'; return V2.objectPage(env, e.data.screen); }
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
    if (id === 'profiler') return [h('div.wsclassic', setupStatus()), ...profilerScreen(env)];
    if (id === 'code') return WS.code(env);
    if (id === 'agents') return WA.agentsScreen(env);
  }
  return [h('div.x-t2', 'Unknown page.')];
}
const hasMethods = (cls) => { const t = S.engine?.target; return !!t && t.functions.some((f) => (f.pretty || '').startsWith(cls + '::')); };
/** Home, with the agents strip and anything that needs the user right under the status card. */
function homeWithAgents(env) { const out = WS.home(env); const extra = WA.homeAgents(env); if (extra.length && out.length > 1) out.splice(2, 0, ...extra); return out; }
function listOf(env, kind, title, sub) {
  const items = KBASE.ready ? KBASE.list(kind).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const importable = kind === 'schema' || kind === 'layout';
  const note = (e) => (kind === 'schema' && e.data.records != null ? `${e.data.records} records · ${e.data.fields} fields` : kind === 'layout' && e.data.objects != null ? `${e.data.objects} objects` : '');
  return [h('div.x-head', h('div.x-grow', h('div.x-title', title), h('div.x-sub', `${items.length} · ${sub}`))),
    importable ? h('button.x-btn.sm' + (items.length ? '' : '.amber'), { style: { width: '100%', marginBottom: '10px' }, onclick: () => env.importGameData() }, items.length ? 'Re-import from the downloaded files' : 'Import from the downloaded files') : null,
    h('div.x-card', items.length ? h('div.x-list', items.map((e) => h('button', { onclick: () => env.openEntity(e.id) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px', wordBreak: 'break-all' } }, e.name), note(e) ? h('span.x-m12', note(e)) : null, h('span.x-tag', e.confidence))))) : h('div.x-t2', `None yet. ${importable ? 'Download the game data in Assets (search assets/archetypes and assets/gui/layouts), then import it here.' : 'The agent records them as it documents them.'}`))];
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
const kbCtx = { kb: KBASE, kaitai: KAITAI, getAsset: (p) => inlineSample(p, S.engine?.target) || getAsset(p), buildCatalogues: () => tools().catalogue({ args: '', sections: {} }).then((r) => toast(r.summary)).catch((e) => toast(e.message)), toast, redraw: () => { if (S.sheet && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) && !(S.sheet.host.shadowRoot && /INPUT|TEXTAREA/.test(S.sheet.host.shadowRoot.activeElement?.tagName || ''))) drawSheet(); } };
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

function setupStatus() {
  return h('div.section', h('h3', 'Status'),
      h('div.small.muted', `busy ${S.diag?.busy} · running ${S.running} · paused ${S.paused} · blocks ${S.diag?.blocks ?? '?'} · newest: ${S.diag?.states || '-'} · scan ${S.scanMs ?? '?'} ms`), h('div.small.muted', `auto: ${S.diag?.auto || '-'}`),
      S.diag?.err ? h('div.small', { style: { color: 'var(--bad)' } }, S.diag.err) : null,
      S.project.outbox ? h('div.small', `Results waiting to send (try ${S.project.outbox.tries})`) : null,
      (S.sendLog || []).length ? h('pre.small', { style: { maxHeight: '160px', overflow: 'auto' } }, S.sendLog.join('\n')) : null,
      S.project.outbox ? h('button.small', { onclick: () => { S.project.outbox.next = 0; S.project.outbox.tries = 0; pumpOutbox(); } }, 'Send waiting results now') : null,
      h('button.small.primary', { onclick: () => { S.paused = false; const c = A.sortChrono([...S.cards.values()], (x) => x.el).slice(-1)[0]; if (c) { delete S.project.ran[c.key]; c.results = null; closeSheet(); runBlocks([c], { auto: true }); } } }, 'Run the newest block now'));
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
          try { S.engineState = 'installing'; S.engineMsg = 'Saving engine files…'; drawSheet(); await installEngineFromFiles(files); await restartEngine(); }
          catch (e) { S.engineState = 'error'; S.engineMsg = e.message; drawSheet(); }
        }) }, 'Load engine files'),
        h('button', { onclick: async () => {
          try { S.engineState = 'installing'; drawSheet(); await installEngine(S.settings.engineBase, (label, f) => { S.progress = { label: 'Downloading ' + label, f }; drawSheet(); }); S.progress = null; await restartEngine(); }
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
    setupStatus(),
    resetSection(),
    h('div.section', h('h3', 'Settings'),
      toggle('Run tool blocks automatically', 'autoRun'), toggle('Send results automatically', 'autoSend'), toggle('Answer AI replies that have no tool block (up to 5 in a row)', 'nudge'), toggle('Fold harness messages', 'fold'), toggle('Auto-answer Arena\'s “Was this task successful?” with Keep working', 'hideTaskPrompt'), toggle('Keep the screen on while working', 'keepAwake'), toggle('Lighter long chats: skip drawing messages off screen (reload to apply)', 'lightChatOptIn'),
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

const libHave = {}; // libId -> true once its source is on the device (filled lazily)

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

const classCtx = {
  state: { q: '', sel: null, hist: [] },
  redraw: () => drawSheet(),
  openFunction: (name) => push({ kind: 'fn', id: name }),
  send: (text) => send(text),
  closeSheet: () => closeSheet(),
};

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


  return { drawLauncher, drawSheet, drawAll, openSheet, closeSheet, push, env: () => (wsEnvCache ||= wsEnv()), resetAgentWork, isLauncherShown: () => !!launcher?.host.isConnected };
}
