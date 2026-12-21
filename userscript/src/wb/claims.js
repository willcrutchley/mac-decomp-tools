// The claim store: an append-only log of events. Claims (one statement about one reference), the user's
// review events, questions, rounds, visits and scores all live in it; every view of the store is a fold over it.
// Facts are not stored here: they are computed from the binary and the game files.

export const PREDICATES = ['name', 'type', 'purpose', 'role', 'means', 'sameAs', 'answers', 'source', 'layout', 'format', 'schema', 'note', 'size'];
/** Long forms: claims whose value is an attachment (`write <ref> <form>`). */
export const FORMS = ['struct', 'ksy', 'schema', 'page', 'tour', 'idiom', 'header', 'source'];
export const CONFIDENCE = ['guess', 'likely', 'confirmed', 'matched'];
export const GUESS_EXPIRY = 50; // rounds after which a guess that is still a guess becomes an open question

/** A backend keeps the events: load() → events, append(events). memoryBackend for tests, kvBackend on the phone. */
export function memoryBackend() { const ev = []; return { load: async () => ev.slice(), append: async (list) => { ev.push(...list); } }; }
/** Events in chunks of 400 under kv keys (one write per append, whatever the log's length). */
export function kvBackend(kvGet, kvSet, prefix = 'wb') {
  // appends run one after another (commands in one block run together, and two writers of the same chunk lost events);
  // the last chunk stays in memory, so an append is two writes and no read
  let meta = null, cur = null, chain = Promise.resolve();
  async function write(list) {
    if (!meta) meta = (await kvGet(prefix + ':meta')) || { chunks: 0 };
    let i = Math.max(0, meta.chunks - 1);
    if (!cur) cur = meta.chunks ? ((await kvGet(`${prefix}:c${i}`)) || []).slice() : [];
    if (!meta.chunks) meta.chunks = 1;
    for (const e of list) { if (cur.length >= 400) { await kvSet(`${prefix}:c${i}`, cur); i++; cur = []; meta.chunks = i + 1; } cur.push(e); }
    await kvSet(`${prefix}:c${i}`, cur); await kvSet(prefix + ':meta', { ...meta });
  }
  return {
    async load() { meta = (await kvGet(prefix + ':meta')) || { chunks: 0 }; cur = null; const out = []; for (let i = 0; i < meta.chunks; i++) out.push(...((await kvGet(`${prefix}:c${i}`)) || [])); return out; },
    append(list) { const p = chain.then(() => write(list)); chain = p.catch(() => {}); return p; },
  };
}

const norm = (v) => (typeof v === 'string' ? v.trim() : JSON.stringify(v));

export class ClaimLog {
  constructor(backend = memoryBackend()) {
    this.backend = backend; this.events = []; this.ready = null; this.listeners = new Set();
    this.factVersion = () => null; // ref → a version string of the facts behind it, set by the harness (stale claims)
    this._reset();
  }
  _reset() {
    this.claims = []; this.bySubj = new Map(); this.byId = new Map(); this.questions = []; this.rounds = []; this.scores = [];
    this.visits = []; this.userEvents = []; this.seq = 0; this.qn = 0; this.roundNo = 0; this.status = new Map();
  }
  load() { return (this.ready ||= this.backend.load().then((ev) => { for (const e of ev) this._apply(e); return this; })); }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  _apply(e) {
    this.events.push(e);
    if (e.seq > this.seq) this.seq = e.seq;
    if (e.t === 'claim') { this.claims.push(e); this.byId.set(e.seq, e); if (!this.bySubj.has(e.subj)) this.bySubj.set(e.subj, []); this.bySubj.get(e.subj).push(e); }
    else if (e.t === 'status') { this.status.set(e.id, e); this.userEvents.push(e); }
    else if (e.t === 'ask') { this.questions.push({ ...e, answer: null }); if (e.q > this.qn) this.qn = e.q; }
    else if (e.t === 'round') { this.rounds.push(e); if (e.n > this.roundNo) this.roundNo = e.n; }
    else if (e.t === 'score') this.scores.push(e);
    else if (e.t === 'visit') this.visits.push(e);
    else if (e.t === 'pin' || e.t === 'note') this.userEvents.push(e);
    if (e.t === 'claim' && e.pred === 'answers' && /^q:\d+$/.test(e.subj)) { const q = this.questions.find((x) => 'q:' + x.q === e.subj); if (q) q.answer = e; }
  }
  async _add(list) {
    for (const e of list) { e.seq = ++this.seq; e.at ||= Date.now(); this._apply(e); this.seq = Math.max(this.seq, e.seq); }
    await this.backend.append(list);
    for (const f of this.listeners) { try { f(list); } catch {} }
    return list;
  }

  /** Record claims. Each: {subj, pred, value, conf, ev, by, round}. Returns [{claim, conflict}] */
  async say(list) {
    const ev = list.map((c) => ({ t: 'claim', subj: c.subj, pred: c.pred || 'name', value: c.value, conf: c.conf || 'likely', ev: c.ev || [], by: c.by || 'agent', round: c.round || null, fv: (c.ev || []).map((r) => this.factVersion(r)), form: c.form || null, ...(c.pattern ? { pattern: c.pattern } : {}) }));
    await this._add(ev);
    return ev.map((c) => ({ claim: c, conflict: this.conflictWith(c) }));
  }
  /** Review by the user: confirm, reject. An edit is a new claim by the user. */
  setStatus(id, status, by = 'user') { return this._add([{ t: 'status', id, status, by }]); }
  ask(subj, text, by = 'agent', round = null, to = null) { const q = this.qn + 1; return this._add([{ t: 'ask', q, subj, text, by, round, to }]).then(() => q); }
  pin(subj, by = 'user') { return this._add([{ t: 'pin', subj, by }]); }
  note(subj, text, by = 'user') { return this._add([{ t: 'note', subj, text, by }]); }
  round(r) { return this._add([{ t: 'round', ...r, n: r.n || this.roundNo + 1 }]).then((x) => x[0]); }
  score(fn, ratio, exact, round = null, by = null) { return this._add([{ t: 'score', fn, ratio, exact, round, by }]); }
  visit(refs, round = null, by = null) { return refs.length ? this._add([{ t: 'visit', refs, round, by }]) : null; }

  /** The state of one claim: current, superseded, rejected, stale or conflict, with what outranks it. */
  stateOf(c) {
    const st = this.status.get(c.seq);
    if (st?.status === 'rejected') return 'rejected';
    const same = (this.bySubj.get(c.subj) || []).filter((x) => x.pred === c.pred && x.form === c.form && x.seq > c.seq && this.status.get(x.seq)?.status !== 'rejected');
    if (same.some((x) => x.by === c.by || x.by === 'user')) return 'superseded';
    if (c.fv?.some((v, i) => v != null && this.factVersion(c.ev[i]) != null && this.factVersion(c.ev[i]) !== v)) return 'stale';
    if (this.conflictWith(c)) return 'conflict';
    return 'current';
  }
  /** The confidence shown: a user's confirmation raises it; a matched source is matched. */
  confOf(c) { const st = this.status.get(c.seq); return st?.status === 'confirmed' ? (c.conf === 'matched' ? 'matched' : 'confirmed') : c.conf; }
  /** Current claims about a subject (and its sub-references, `type:X` takes `type:X+0x10` with `deep`). */
  current(subj, { pred = null, deep = false, form = undefined } = {}) {
    const keys = deep ? [...this.bySubj.keys()].filter((k) => k === subj || k.startsWith(subj + '+') || k.startsWith(subj + '#') || k.startsWith(subj + '@') || k.startsWith(subj + '.')) : [subj];
    const out = [];
    for (const k of keys) for (const c of this.bySubj.get(k) || []) {
      if (pred && c.pred !== pred) continue; if (form !== undefined && c.form !== form) continue;
      const s = this.stateOf(c); if (s === 'current' || s === 'conflict' || s === 'stale') out.push(c);
    }
    return out;
  }
  /** The single value that wins for subject + predicate: the user's, else the most confident, else the newest. */
  value(subj, pred, form = null) {
    const cs = this.current(subj, { pred, form }).filter((c) => this.stateOf(c) !== 'stale'); if (!cs.length) return null;
    const rank = (c) => (c.by === 'user' ? 10 : 0) + CONFIDENCE.indexOf(this.confOf(c));
    return cs.sort((a, b) => rank(b) - rank(a) || b.seq - a.seq)[0];
  }
  conflictWith(c) {
    if (c.form) return null;
    const others = (this.bySubj.get(c.subj) || []).filter((x) => x !== c && x.pred === c.pred && !x.form && x.by !== c.by && this.status.get(x.seq)?.status !== 'rejected' && norm(x.value) !== norm(c.value));
    // only each author's latest counts, and a user's claim outranks rather than conflicts
    const latest = new Map(); for (const x of others) if (!latest.has(x.by) || latest.get(x.by).seq < x.seq) latest.set(x.by, x);
    const mineLatest = !(this.bySubj.get(c.subj) || []).some((x) => x.by === c.by && x.pred === c.pred && !x.form && x.seq > c.seq);
    if (!mineLatest || c.by === 'user') return null;
    for (const x of latest.values()) { if (x.by === 'user') return null; const newer = (this.bySubj.get(c.subj) || []).some((y) => y.by === x.by && y.pred === x.pred && y.seq > x.seq && !y.form); if (!newer) return x; }
    return null;
  }
  conflicts() { const seen = new Set(), out = []; for (const c of this.claims) { const k = c.subj + '|' + c.pred; if (seen.has(k)) continue; const s = this.stateOf(c); if (s === 'conflict') { seen.add(k); out.push(this.current(c.subj, { pred: c.pred, form: null })); } } return out; }
  /** Whether a function is matched by the record: an exact score (any actor: agent, harness, teammate) or a matched source claim. */
  matched(fnName, ref = null) {
    if (!this._mx || this._mxN !== this.scores.length + this.claims.length) {
      this._mx = new Set(); this._mxN = this.scores.length + this.claims.length;
      for (const x of this.scores) if (x.exact) this._mx.add(x.fn);
      for (const c of this.claims) if (c.pred === 'source' && c.conf === 'matched' && this.stateOf(c) !== 'rejected') this._mx.add(c.subj);
    }
    return this._mx.has(fnName) || (ref != null && this._mx.has(ref));
  }
  stale() { return this.claims.filter((c) => this.stateOf(c) === 'stale'); }
  /** Open questions, including guesses that expired into questions. */
  open(subj = null) {
    const qs = this.questions.filter((q) => !q.answer && (!subj || q.subj === subj || q.subj.startsWith(subj + '+') || q.subj.startsWith(subj + '#')));
    const exp = this.claims.filter((c) => c.conf === 'guess' && c.round != null && this.roundNo - roundNumber(c.round) >= GUESS_EXPIRY && this.stateOf(c) === 'current' && this.confOf(c) === 'guess' && (!subj || c.subj === subj || c.subj.startsWith(subj + '+')))
      .map((c) => ({ q: 'g' + c.seq, subj: c.subj, text: `still a guess after ${GUESS_EXPIRY} rounds: ${c.pred} ${short(c.value)}?`, by: c.by, expired: c }));
    return [...qs, ...exp];
  }
  history(subj) { return (this.bySubj.get(subj) || []).slice().sort((a, b) => a.seq - b.seq); }
  /** Every claim, question, visit and score that touched a subject, newest first (the History lens). */
  touching(subj, n = 30) {
    const hit = (r) => r === subj || r.startsWith(subj + '+') || r.startsWith(subj + '#');
    const out = [];
    for (const [k, list] of this.bySubj) if (hit(k)) out.push(...list.map((c) => ({ at: c.at, seq: c.seq, kind: 'claim', c })));
    for (const q of this.questions) if (hit(q.subj)) out.push({ at: q.at, seq: q.seq, kind: 'ask', q });
    for (const s of this.scores) if ('fn:' + s.fn === subj || s.fn === subj) out.push({ at: s.at, seq: s.seq, kind: 'score', s });
    for (const v of this.visits) if (v.refs.some(hit)) out.push({ at: v.at, seq: v.seq, kind: 'visit', v });
    for (const u of this.userEvents) if (u.subj && hit(u.subj)) out.push({ at: u.at, seq: u.seq, kind: u.t, u });
    return out.sort((a, b) => b.seq - a.seq).slice(0, n);
  }
  /** User events since a sequence number, as one line each (they go at the top of the agent's next results). */
  userSince(seq) {
    const out = [];
    for (const e of this.events) {
      if (e.seq <= seq) continue;
      if (e.t === 'status') { const c = this.byId.get(e.id); if (c) out.push(`you ${e.status} ${c.subj} ${c.pred} ${short(c.value)}`); }
      else if (e.t === 'pin') out.push(`you pinned ${e.subj}`);
      else if (e.t === 'note') out.push(`you noted on ${e.subj}: ${e.text}`);
      else if (e.t === 'claim' && e.by === 'user') out.push(`you said ${e.subj} ${e.pred} ${short(e.value)}`);
      else if (e.t === 'claim' && e.pred === 'answers' && e.by === 'user') out.push(`you answered ${e.subj}: ${short(e.value)}`);
    }
    return out;
  }
  /** Rows for SQL and export. */
  rows() { return this.claims.map((c) => ({ seq: c.seq, subj: c.subj, pred: c.form ? 'write:' + c.form : c.pred, value: typeof c.value === 'string' ? c.value : JSON.stringify(c.value), conf: this.confOf(c), by: c.by, round: c.round || '', at: c.at, status: this.stateOf(c), ev: (c.ev || []).join(' ') })); }
  async replaceAll(events) { this._reset(); this.events = []; for (const e of events) this._apply(e); }
}

export const roundNumber = (r) => { const m = /(\d+)$/.exec(String(r || '')); return m ? +m[1] : 0; };
export const short = (v, n = 60) => { const s = typeof v === 'string' ? v : JSON.stringify(v); const one = String(s).replace(/\s+/g, ' '); return one.length > n ? one.slice(0, n - 1) + '…' : one; };

/**
 * Parse `say` lines: `<ref> [predicate] <value> [~confidence] [<- evidence …]`.
 * A bare word is a name, a quoted string a purpose, `:T` a type; `ok <ref> …` accepts a proposed claim.
 */
export function parseSay(line) {
  let s = line.trim(); if (!s || s.startsWith('#')) return null;
  let ev = []; const ei = s.indexOf('<-'); if (ei >= 0) { ev = s.slice(ei + 2).trim().split(/[\s,]+/).filter(Boolean); s = s.slice(0, ei).trim(); }
  let conf = null; const cm = /\s~(guess|likely|confirmed)\s*$/.exec(s); if (cm) { conf = cm[1]; s = s.slice(0, cm.index).trim(); }
  let ok = false; if (/^ok\s+/.test(s)) { ok = true; s = s.replace(/^ok\s+/, ''); }
  const m = /^(\S+)\s*(.*)$/.exec(s); if (!m) return null;
  const subj = m[1]; let rest = m[2].trim(); let pred = null;
  const pm = /^(\w+)\s+(.*)$/.exec(rest);
  if (pm && PREDICATES.includes(pm[1])) { pred = pm[1]; rest = pm[2].trim(); }
  let value = rest;
  if (!pred) {
    if (/^".*"$/.test(rest)) { pred = 'purpose'; value = rest.slice(1, -1); }
    else if (/^:/.test(rest)) { pred = 'type'; value = rest.slice(1).trim(); }
    else {
      // `name :Type` gives both a name and a type
      const nt = /^([A-Za-z_~][\w:<>]*)\s+:(.+)$/.exec(rest);
      if (nt) return { subj, ok, conf, ev, pairs: [['name', nt[1]], ['type', nt[2].trim()]] };
      pred = 'name';
    }
  } else if (/^".*"$/.test(value)) value = value.slice(1, -1);
  if (!value) return { subj, error: 'no value' };
  return { subj, ok, conf, ev, pairs: [[pred, value]] };
}
