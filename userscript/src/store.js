// IndexedDB storage: engine files, the binary, caches, and the project (per-function state, headers, notes).
import { time } from './profiler.js';

const DB = 'mac-decomp';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
      if (!d.objectStoreNames.contains('kb')) d.createObjectStore('kb'); // knowledge store entities by id
      if (!d.objectStoreNames.contains('kblog')) d.createObjectStore('kblog'); // its change log by sequence number
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
  });
}
export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvHas = (k) => tx('kv', 'readonly', (s) => s.count(k)).then((n) => n > 0);
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const blobGet = (k) => tx('blobs', 'readonly', (s) => s.get(k));
export const blobSet = (k, v) => tx('blobs', 'readwrite', (s) => s.put(v, k));
export const blobDel = (k) => tx('blobs', 'readwrite', (s) => s.delete(k));
const all = (store) => tx(store, 'readonly', (s) => s.getAll());
/** The knowledge store's persistence (kb/store.js keeps the working copy in memory). */
export const kbBackend = {
  loadAll: () => all('kb'),
  loadLog: () => all('kblog'),
  put: (e) => tx('kb', 'readwrite', (s) => s.put(e, e.id)),
  del: (id) => tx('kb', 'readwrite', (s) => s.delete(id)),
  log: (entry) => tx('kblog', 'readwrite', (s) => s.put(entry, entry.seq)),
  clear: async () => { await tx('kb', 'readwrite', (s) => s.clear()); await tx('kblog', 'readwrite', (s) => s.clear()); },
};

export const DEFAULT_SETTINGS = {
  engineBase: 'https://github.com/willcrutchley/mac-decomp-tools/releases/download/engine/',
  autoRun: true, // run dc blocks as soon as a reply finishes
  autoSend: true, // send results without waiting for me
  nudge: true, // when the AI's reply has no tool block, answer anyway so the loop never stops
  maxAutoSteps: 1000, // consecutive automatic result messages before pausing
  resultBudget: 24000, // characters per results message; longer output is paged with `more`, never cut
  freshChat: true, autoPermute: true, permuteBudget: 24, // move the lead to a fresh chat (with a handover) when its chat gets long
  freshChatChars: 320000, // about 90k tokens of history
  fold: true, // fold harness messages in the transcript
  hideTaskPrompt: true, // hide Arena's 'Was this task successful? Yes / No / Keep working' prompt
  lightChatOptIn: false, // (opt-in; 0.34.0's on-for-everyone `lightChat` is ignored) skip laying out and painting chat messages that are off screen
  keepAwake: true, // keep the screen on while the automatic loop is running (iOS stops pages when it locks)
};

/**
 * Project = everything about the decomp that isn't the binary:
 * fns: {mangled: {status: 'attempted'|'matched', best: ratio, source, note, updated}}
 * headers: {name: text}; ran: {blockKey: {at, summary}} so blocks never run twice.
 */
export class Project {
  constructor(data = {}) {
    this.id = data.id || 'p' + Math.random().toString(36).slice(2, 8);
    this.fns = data.fns || {};
    this.headers = data.headers || {};
    this.ran = data.ran || {}; this.pruneRan();
    this.auto = data.auto || {}; // per AI message id: {nudged, resent, at}: what the auto loop already did for it
    this.binary = data.binary || null; // {name, size, sha}
    this.images = data.images || [];
    this.imageFlags = data.imageFlags || {}; // per image: {opt, lang} overrides of how it was built // other binaries of the app (launcher, helper dylibs): [{name, size, sha}]
    this.log = data.log || [];
    this.autoSteps = data.autoSteps || 0;
    this.outbox = data.outbox || null;
    this.leadPath = data.leadPath || null; // the lead's chat
    this.leadTitled = data.leadTitled || null; // the lead chat already named in Arena's history
    this.heldResults = data.heldResults || null; // the lead's results, held while it is paused
    this.actorImage = data.actorImage || {}; // each agent's active image (`image <name>`)
  }
  /**
   * `ran` marks every block ever run, so none runs twice; only the newest keep their full outputs (for a
   * card's results and a resend). Unbounded, it reached tens of MB in a long session, copied whole on every
   * save: memory and time enough for Safari to close the tab.
   */
  pruneRan(keepFull = 24, keepMarks = 3000) {
    const ks = Object.keys(this.ran); if (ks.length <= keepFull) return;
    ks.sort((a, b) => (this.ran[b]?.at || 0) - (this.ran[a]?.at || 0));
    ks.forEach((k, i) => {
      const r = this.ran[k];
      if (i >= keepMarks) { delete this.ran[k]; this._pruned = true; }
      else if (i >= keepFull && r?.results && !r.slim) this._pruned = true, this.ran[k] = { at: r.at, slim: true, results: r.results.map((x) => ({ tool: x.tool, args: (x.args || '').slice(0, 120), summary: x.summary, error: x.error ? String(x.error).slice(0, 200) : undefined })) };
    });
  }
  toJSON() {
    this.pruneRan();
    return { id: this.id, fns: this.fns, headers: this.headers, ran: this.ran, binary: this.binary, images: this.images, imageFlags: this.imageFlags, log: this.log.slice(-200), autoSteps: this.autoSteps, outbox: this.outbox, leadPath: this.leadPath, leadTitled: this.leadTitled, heldResults: this.heldResults, actorImage: this.actorImage, auto: Object.fromEntries(Object.entries(this.auto).slice(-300)) };
  }
  fn(name) { return (this.fns[name] ||= {}); }
  progress(total) {
    let matched = 0, attempted = 0;
    for (const f of Object.values(this.fns)) {
      if (f.status === 'matched') matched++;
      else if (f.status === 'attempted') attempted++;
    }
    return { matched, attempted, total };
  }
  /** Record a check result; keeps the best source per function. */
  recordCheck(name, ratio, exact, source) {
    const f = this.fn(name);
    const better = f.best == null || ratio > f.best || exact;
    if (better) { f.best = ratio; f.source = source; }
    if (exact) f.status = 'matched';
    else if (f.status !== 'matched') f.status = 'attempted';
    f.updated = Date.now();
    return better;
  }
}

let saveTimer = null;
export async function loadProject() {
  const d = await kvGet('project');
  return new Project(d || {});
}
export function saveProject(p, now = false) {
  clearTimeout(saveTimer);
  const go = () => time('store.saveProject', () => kvSet('project', p.toJSON())).catch((e) => console.error('[DC] save', e));
  if (now) return go();
  saveTimer = setTimeout(go, 400);
}
export async function loadSettings() {
  const st = { ...DEFAULT_SETTINGS, ...((await kvGet('settings')) || {}) };
  if (st.engineBase === 'https://willcrutchley.github.io/mac-decomp-tools/engine/') st.engineBase = DEFAULT_SETTINGS.engineBase; // the release replaced Pages
  if (st.maxAutoSteps < 200) st.maxAutoSteps = DEFAULT_SETTINGS.maxAutoSteps;
  if (!st.resultBudget || st.resultBudget >= 40000 || st.resultBudget === 14000) st.resultBudget = DEFAULT_SETTINGS.resultBudget; // the old defaults; 24k keeps the history lean // the old default of 30 paused long sessions silently
  return st;
}
export const saveSettings = (s) => kvSet('settings', s);
