// The knowledge store: typed entities with evidence, held in memory and persisted through a backend
// (IndexedDB on the phone, a Map in tests). Every write is logged with the entity before and after, so the
// agent's changes can be listed, reviewed and reverted.
import { time } from '../profiler.js';
import { KINDS, entityId, parseId, refsOf, confidence } from './model.js';

export class KB {
  constructor(backend) {
    this.backend = backend;
    this.map = new Map();
    this.logEntries = [];
    this.seq = 0;
    this.ready = null;
    this.listeners = new Set();
  }

  load() {
    return (this.ready ||= (async () => {
      for (const e of (await this.backend.loadAll()) || []) this.map.set(e.id, e);
      this.logEntries = ((await this.backend.loadLog()) || []).sort((a, b) => a.seq - b.seq);
      this.seq = this.logEntries.length ? this.logEntries[this.logEntries.length - 1].seq : 0;
      return this;
    })());
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _changed() {
    // many writes in a row (an import, a catalogue) notify once, after they settle
    clearTimeout(this._notify);
    this._notify = setTimeout(() => { for (const f of this.listeners) { try { time('kb.listener', f); } catch {} } }, 250);
  }

  get(id) { return this.map.get(id) || null; }
  getKind(kind, name) { return this.map.get(entityId(kind, name)) || null; }
  list(kind = null) { return [...this.map.values()].filter((e) => !kind || e.kind === kind); }
  get size() { return this.map.size; }

  /** Find an entity from what a person or the agent typed: an id, a name of a given kind, or a unique name. */
  resolve(q, kind = null) {
    q = String(q).trim();
    if (this.map.has(q)) return this.map.get(q);
    if (kind && this.map.has(entityId(kind, q))) return this.map.get(entityId(kind, q));
    const hits = this.list(kind).filter((e) => e.name === q || e.name.endsWith('::' + q) || e.name.endsWith('/' + q));
    return hits.length === 1 ? hits[0] : null;
  }

  /** Search names, titles and text. */
  search(q, { kind = null, limit = 60 } = {}) {
    let re; try { re = new RegExp(q, 'i'); } catch { re = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
    const out = [];
    for (const e of this.map.values()) {
      if (kind && e.kind !== kind) continue;
      const score = re.test(e.name) ? 2 : re.test(e.title || '') || re.test(JSON.stringify(e.data || {})) ? 1 : 0;
      if (score) out.push({ e, score });
    }
    out.sort((a, b) => b.score - a.score || a.e.name.length - b.e.name.length);
    return out.slice(0, limit).map((x) => x.e);
  }

  /** Entities that link to this one. */
  backlinks(id) {
    const { kind, name } = parseId(id);
    const out = [];
    for (const e of this.map.values()) {
      if (e.id === id) continue;
      if (refsOf(e).some((r) => (r.kind === kind || r.kind === '*') && (r.target === name || r.target === id))) out.push(e);
    }
    return out;
  }

  /**
   * Write an entity (create or replace). `by`: 'agent' | 'user' | 'import'. `merge`: keep data fields not given.
   * The caller validates first (tools.js); warnings and evidence come in with the entity.
   */
  async put({ kind, name, title, data = {}, evidence = [], warnings = [], image = null, links = [] }, { by = 'agent', merge = false, note = '' } = {}) {
    if (!KINDS[kind]) throw new Error(`Unknown kind "${kind}". Kinds: ${Object.keys(KINDS).join(', ')}`);
    if (!name || typeof name !== 'string') throw new Error('An entity needs a name.');
    await this.load();
    const id = entityId(kind, name);
    if (by === 'agent' && this.guard) this.guard(this.actor, id); // several agents: another agent's claim refuses the write
    const before = this.map.get(id) || null;
    const e = {
      id, kind, name, title: title ?? before?.title ?? null, image: image ?? before?.image ?? null,
      data: merge && before ? { ...before.data, ...data } : data,
      evidence: merge && before && !evidence.length ? before.evidence : evidence,
      warnings, links, by, updated: Date.now(), created: before?.created || Date.now(),
    };
    e.confidence = confidence(e);
    this.map.set(id, e);
    await this.backend.put(e);
    await this._log({ by, id, before, after: e, note });
    this._changed();
    return { entity: e, created: !before };
  }

  async remove(id, { by = 'agent', note = '' } = {}) {
    await this.load();
    const before = this.map.get(id); if (!before) return false;
    if (by === 'agent' && this.guard) this.guard(this.actor, id);
    this.map.delete(id);
    await this.backend.del(id);
    await this._log({ by, id, before, after: null, note });
    this._changed();
    return true;
  }

  async _log({ by, id, before, after, note, cmd = null }) {
    const entry = { seq: ++this.seq, at: Date.now(), by, id, before, after, note, cmd, reverted: false, ...(by === 'agent' && this.actor ? { agent: this.actor } : {}) };
    this.logEntries.push(entry);
    await this.backend.log(entry);
    return entry;
  }

  /** A write the checks refused: kept in the log (no entity changes) so the user sees what the agent tried. */
  async logRejected({ cmd, id = null, reason }) {
    await this.load();
    const entry = { seq: ++this.seq, at: Date.now(), by: 'agent', id, before: null, after: null, rejected: true, cmd, note: String(reason || '').slice(0, 600), ...(this.actor ? { agent: this.actor } : {}) };
    this.logEntries.push(entry);
    await this.backend.log(entry);
    this._changed();
    return entry;
  }

  /** The user accepts a change the agent made. */
  async approve(seq) {
    const l = this.logEntries.find((x) => x.seq === seq);
    if (!l) return;
    l.reviewed = true; await this.backend.log(l); this._changed();
  }

  /** Agent changes waiting for the user's review: not reverted, not approved, not verified by the checks. */
  toReview() { return this.logEntries.filter((l) => l.by === 'agent' && !l.rejected && !l.reverted && !l.reviewed && l.after && l.after.confidence !== 'verified' && !/^reverted/.test(l.note || '')); }
  rejectedLog(limit = 100) { return this.logEntries.filter((l) => l.rejected).slice(-limit).reverse(); }

  /** Changes, newest first (agent activity: filter by 'agent'). */
  history({ by = null, id = null, limit = 100, rejected = false } = {}) {
    const out = [];
    for (let i = this.logEntries.length - 1; i >= 0 && out.length < limit; i--) {
      const l = this.logEntries[i];
      if (!!l.rejected !== rejected) continue;
      if ((by && l.by !== by) || (id && l.id !== id)) continue;
      out.push(l);
    }
    return out;
  }

  /** Undo one change: put back the entity as it was before it (a newer change to the same entity is undone too). */
  async revert(seq, { by = 'user' } = {}) {
    await this.load();
    const l = this.logEntries.find((x) => x.seq === seq);
    if (!l) throw new Error(`No change #${seq}.`);
    if (l.before) { this.map.set(l.id, l.before); await this.backend.put(l.before); } else { this.map.delete(l.id); await this.backend.del(l.id); }
    l.reverted = true; await this.backend.log(l);
    await this._log({ by, id: l.id, before: l.after, after: l.before, note: `reverted change #${seq}` });
    this._changed();
  }

  /**
   * Undo everything the agent and the user wrote, keeping the baseline from the import and the catalogue
   * scan: imported entries the agent edited, renamed or deleted get their imported version back; entries
   * the agent created are removed; the change log starts over.
   */
  async resetToBaseline() {
    await this.load();
    const base = new Map(); // id -> latest imported version
    for (const l of this.logEntries) {
      if (l.rejected) continue;
      if (l.after && l.after.by === 'import') base.set(l.id, l.after);
      else if (!l.after && l.by === 'import') base.delete(l.id); // the scan itself removed it
    }
    for (const e of this.map.values()) if (e.by === 'import') base.set(e.id, e);
    const counts = { kept: 0, restored: 0, removed: 0 };
    for (const e of this.map.values()) { if (e.by === 'import') counts.kept++; else if (base.has(e.id)) counts.restored++; else counts.removed++; }
    for (const id of base.keys()) if (!this.map.has(id)) counts.restored++;
    await this.backend.clear();
    this.map.clear(); this.logEntries = []; this.seq = 0;
    for (const e of base.values()) { this.map.set(e.id, e); await this.backend.put(e); }
    this._changed();
    return counts;
  }

  /** Remove every entry and the change log. */
  async reset() {
    await this.load();
    await this.backend.clear();
    this.map.clear(); this.logEntries = []; this.seq = 0;
    this._changed();
  }

  /** Counts per kind and per confidence. */
  stats() {
    const kinds = {}, conf = { verified: 0, partial: 0, unverified: 0 };
    for (const e of this.map.values()) { kinds[e.kind] = (kinds[e.kind] || 0) + 1; conf[e.confidence] = (conf[e.confidence] || 0) + 1; }
    return { total: this.map.size, kinds, confidence: conf, changes: this.seq };
  }
}

/** An in-memory backend (tests). */
export function memoryBackend() {
  const m = new Map(), log = new Map();
  return { loadAll: async () => [...m.values()], loadLog: async () => [...log.values()], put: async (e) => m.set(e.id, e), del: async (id) => m.delete(id), log: async (l) => log.set(l.seq, l), clear: async () => { m.clear(); log.clear(); } };
}
