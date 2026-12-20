// References: one address for everything. `kind:name` plus an optional position. The kind can be dropped when the
// rest is unambiguous, case is ignored, and a near miss returns the three closest matches.

export const KINDS = {
  fn: 'function', type: 'class, struct or enum', unit: 'source file', data: 'global or constant', str: 'string',
  cmd: 'client command', msg: 'server message', sys: 'ECS system', comp: 'ECS component', asset: 'game file',
  tab: 'data table', rec: 'data record', fx: 'render technique', pass: 'render pass', term: 'word of the game',
  q: 'open question', idiom: 'code idiom', page: 'explanation page', tour: 'tour', round: 'agent round',
  agent: 'agent', task: 'shared task', lib: 'bundled library', image: 'binary of the app',
};
const NS = /\bturbulenz::boundless::/g;
/** A name without its parameter list: the first '(' outside template brackets that is not operator()'s. */
export function stripParams(p) {
  p = String(p || ''); let d = 0;
  for (let i = 0; i < p.length; i++) { const c = p[i]; if (c === '<') d++; else if (c === '>') d = Math.max(0, d - 1); else if (c === '(' && d === 0) { if (/operator$/.test(p.slice(0, i)) && p[i + 1] === ')') { i++; continue; } return p.slice(0, i); } }
  return p;
}
export const shortName = (p) => stripParams(p).replace(NS, '');
/** The class (or namespace) a function belongs to: its name up to the last '::' outside template brackets. */
export function scopeOf(p) { const s = stripParams(p); let d = 0, cut = -1; for (let i = 0; i < s.length - 1; i++) { const c = s[i]; if (c === '<') d++; else if (c === '>') d = Math.max(0, d - 1); else if (c === ':' && s[i + 1] === ':' && d === 0) cut = i; } return cut < 0 ? '' : s.slice(0, cut); }
const lc = (s) => String(s).toLowerCase();

/** Split `kind:name<pos>`. Positions: +0x4f2, #7, :120 (unit line), @2..6 / @0x40, #/json/path, .field */
export function parseRef(text) {
  let s = String(text || '').trim().replace(/^`|`$/g, '');
  let kind = null; const km = /^([a-z]+):(?!:)(.*)$/i.exec(s);
  if (km && KINDS[km[1].toLowerCase()]) { kind = km[1].toLowerCase(); s = km[2]; }
  let pos = null; let m;
  if (kind === 'asset' && (m = /(#\/.*|@0x[0-9a-f]+)$/i.exec(s))) { pos = m[1]; s = s.slice(0, m.index); }
  else if (kind === 'unit' && (m = /:(\d+)$/.exec(s))) { pos = ':' + m[1]; s = s.slice(0, m.index); }
  else if (kind === 'rec' && (m = /\.(\w+)$/.exec(s))) { pos = '.' + m[1]; s = s.slice(0, m.index); }
  else if ((m = /(\+0x[0-9a-f]+|\+\d+|#\d+|@[0-9a-fx]+(?:\.\.[0-9a-fx]+)?)$/i.exec(s)) && m.index > 0 && !/^0x[0-9a-f]+$/i.test(s)) { pos = m[1]; s = s.slice(0, m.index); }
  return { kind, name: s.replace(/^tb::/, ''), pos };
}
export const posOffset = (pos) => { if (!pos) return null; const m = /^[+@](0x[0-9a-f]+|\d+)/i.exec(pos); return m ? parseInt(m[1], /^0x/i.test(m[1]) ? 16 : 10) : null; };
export const fmtRef = (kind, name, pos = null) => `${kind}:${name}${pos || ''}`;
export const hexOff = (n) => '+0x' + Number(n).toString(16);

/** Edit distance on short strings (for "did you mean"). */
function lev(a, b) {
  a = lc(a); b = lc(b); if (Math.abs(a.length - b.length) > 12) return 99;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  return d[b.length];
}

/**
 * The resolver works over sources the harness gives it lazily (each a function, so nothing is built until asked):
 * R.t (target), R.units() [{file, game}], R.cmds() [{name}], R.msgs() [names], R.systems() [names], R.classes() Map,
 * R.strings() [keys], R.kb (store), R.claims, R.assets() [paths], R.libs() [ids], R.images() [names], R.agents() [names]
 */
/** A signature in one spelling: no game namespaces, std:: without __1, std::string for basic_string<char>, `T const&` for `const T&`, no spaces. */
export function canonSig(p) {
  let x = String(p).replace(/turbulenz::boundless::|turbulenz::|tb::/g, '').replace(/std::__1::/g, 'std::').replace(/std::basic_string<char, ?std::char_traits<char>, ?std::allocator<char> ?>/g, 'std::string');
  const open = x.indexOf('('); if (open < 0) return x.replace(/\s+/g, '');
  let close = x.lastIndexOf(')'); if (close < open) close = x.length;
  const params = []; let d = 0, cur = '';
  for (const ch of x.slice(open + 1, close)) { if ('<('.includes(ch)) d++; if ('>)'.includes(ch)) d--; if (ch === ',' && d === 0) { params.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) params.push(cur);
  const norm = params.map((q) => { q = q.trim(); const m = /^const\s+(.+?)\s*([&*]+)$/.exec(q); if (m) q = `${m[1]} const${m[2]}`; return q.replace(/\s+/g, ''); }).filter((q) => q !== 'void');
  return (x.slice(0, open) + '(' + norm.join(',') + ')' + x.slice(close + 1)).replace(/\s+/g, '');
}
export function makeResolver(R) {
  const fnRef = (f) => {
    const s = shortName(f.pretty || f.name); const dup = (R.t().shortIndex ||= (() => { const m = new Map(); for (const g of R.t().functions) { const k = shortName(g.pretty || g.name); m.set(k, (m.get(k) || 0) + 1); } return m; })()).get(s) > 1;
    return 'fn:' + (dup ? (f.pretty || f.name).replace(NS, '') : s);
  };
  const pools = {
    unit: () => R.units().map((u) => u.file),
    cmd: () => R.cmds().map((c) => c.name), msg: () => R.msgs(), sys: () => R.systems(),
    type: () => [...(R.classes()?.keys() || [])].map((k) => k.replace(NS, '')),
    comp: () => kbNames('component'), tab: () => kbNames('schema'), fx: () => kbNames('technique'), pass: () => kbNames('pass'),
    term: () => [...kbNames('term'), ...claimNames('term')], page: () => [...kbNames('doc'), ...claimNames('page')], tour: () => [...kbNames('tour'), ...claimNames('tour')], idiom: () => claimNames('idiom'),
    asset: () => R.assets(), str: () => R.strings(), lib: () => R.libs(), image: () => R.images(), agent: () => R.agents(),
  };
  const kbNames = (k) => (R.kb?.ready ? R.kb.list(k).map((e) => e.name) : []);
  const claimNames = (k) => [...new Set([...(R.claims?.bySubj.keys() || [])].filter((s) => s.startsWith(k + ':')).map((s) => s.slice(k.length + 1).replace(/[+#@].*$/, '')))];
  const findIn = (kind, name) => {
    const list = pools[kind]?.() || []; const n = lc(name);
    const exact = list.find((x) => lc(x) === n); if (exact) return exact;
    const tail = list.filter((x) => lc(x).endsWith('::' + n) || lc(x).endsWith('/' + n) || lc(x).replace(/\.(cpp|mm)$/, '') === n);
    return tail.length === 1 ? tail[0] : null;
  };
  const refMap = () => { const t = R.t(); return (t.wbRefMap ||= (() => { const m = new Map(); for (const g of t.functions) { const k = fnRef(g); if (!m.has(k)) m.set(k, g); } return m; })()); };
  const resolveFn = (name) => {
    const t = R.t(); let f = null;
    const direct = refMap().get('fn:' + name); if (direct) return { f: direct };
    // an overloaded function's ref carries its parameters, written without the game namespace (as fnRef makes it)
    if (name.includes('(')) {
      const m = (t.strippedPretty ||= (() => { const mm = new Map(); for (const g of t.functions) if (g.pretty) { const k = g.pretty.replace(NS, ''); if (!mm.has(k)) mm.set(k, g); } return mm; })());
      const want = name.replace(NS, '').replace(/\s+/g, ' ').trim(); const hit = m.get(want) || m.get(want.replace(/^tb::/, ''));
      if (hit) return { f: hit };
    }
    let err = null;
    try { f = t.resolveFunction(name); } catch (e) { try { f = t.resolveFunction('turbulenz::boundless::' + name); } catch { err = e.message; } }
    if (f) return { f };
    // parameters written as people write them: std::string for libc++'s basic_string, `const T&` for `T const&`, no namespaces
    if (name.includes('(')) {
      const cm = (t.canonPretty ||= (() => { const mm = new Map(); for (const g of t.functions) if (g.pretty && /\(/.test(g.pretty)) { const k = canonSig(g.pretty); if (!mm.has(k)) mm.set(k, g); else mm.set(k, null); } return mm; })());
      const hit = cm.get(canonSig(name)); if (hit) return { f: hit };
    }
    return { err };
  };
  // resolutions are cached: names in the binary never change; names that only claims give are not cached
  const cache = new Map(); let cacheFor = null;
  function resolve(text, opts = {}) {
    const t = R.t(); if (cacheFor !== t) { cache.clear(); cacheFor = t; }
    const key = (opts.kind || '') + '|' + text; const hit = cache.get(key); if (hit) return hit;
    const r = resolve0(text, opts);
    if (!r.error && !r.fresh && !['term', 'page', 'tour', 'idiom', 'q', 'round', 'task'].includes(r.kind) && (r.kind !== 'type' || R.classes())) { cache.set(key, r); if (cache.size > 2000) cache.delete(cache.keys().next().value); }
    return r;
  }
  /** → {ref, kind, name, pos, obj} or {error, near:[refs]} */
  function resolve0(text, { kind: want = null } = {}) {
    const p = parseRef(text); const kind = p.kind || want;
    if (kind === 'q') return { ref: 'q:' + p.name, kind, name: p.name, pos: null };
    if (kind === 'round' || kind === 'task') return { ref: `${kind}:${p.name}`, kind, name: p.name, pos: p.pos };
    if (kind === 'data') return { ref: 'data:' + p.name, kind, name: p.name, pos: p.pos };
    if (kind === 'rec') return { ref: 'rec:' + p.name + (p.pos || ''), kind, name: p.name, pos: p.pos };
    if (kind === 'fn' || (!kind && (/^0x[0-9a-f]+$/i.test(p.name) || /\(/.test(p.name) || /^_Z/.test(p.name) || /^[-+]\[/.test(p.name)))) {
      const r = resolveFn(p.name); if (r.f) return { ref: fnRef(r.f) + (p.pos || ''), kind: 'fn', name: fnRef(r.f).slice(3), pos: p.pos, obj: r.f };
      if (kind === 'fn') return { error: r.err, near: nearest(p.name, ['fn']) };
    }
    const kinds = kind ? [kind] : ['type', 'unit', 'cmd', 'msg', 'sys', 'comp', 'tab', 'fx', 'pass', 'term', 'page', 'tour', 'idiom', 'lib', 'image', 'agent', 'asset', 'str'];
    const hits = [];
    for (const k of kinds) { const n = findIn(k, p.name); if (n) hits.push({ k, n }); }
    if (!kind) { const r = resolveFn(p.name); if (r.f && !hits.some((h) => h.k === 'type' && lc(h.n) === lc(p.name))) hits.push({ k: 'fn', n: fnRef(r.f).slice(3), obj: r.f }); }
    if (hits.length === 1 || (hits.length > 1 && kind)) { const h = hits[0]; return { ref: `${h.k}:${h.n}${p.pos || ''}`, kind: h.k, name: h.n, pos: p.pos, obj: h.obj || null }; }
    if (hits.length > 1) {
      // a class and its constructor share a name: the class wins
      const ty = hits.find((h) => h.k === 'type'); if (ty) return { ref: `type:${ty.n}${p.pos || ''}`, kind: 'type', name: ty.n, pos: p.pos };
      return { error: `"${p.name}" is ambiguous`, near: hits.slice(0, 3).map((h) => `${h.k}:${h.n}`) };
    }
    // a header names the source file that implements it
    if (!hits.length && (kind === 'unit' || !kind) && /\.(h|hpp|hh)$/i.test(p.name)) for (const ext of ['.cpp', '.mm', '.cc']) { const n = findIn('unit', p.name.replace(/\.\w+$/, ext)); if (n) return { ref: `unit:${n}${p.pos || ''}`, kind: 'unit', name: n, pos: p.pos }; }
    // kinds an agent may name before anything is known about them: terms, pages, tours, idioms
    if (kind && ['term', 'page', 'tour', 'idiom'].includes(kind)) return { ref: `${kind}:${p.name}`, kind, name: p.name, pos: p.pos, fresh: true };
    return { error: `nothing is called "${p.name}"${kind ? ' (' + KINDS[kind] + ')' : ''}`, near: nearest(p.name, kind ? [kind] : ['type', 'fn', 'unit', 'cmd', 'msg', 'sys']) };
  }
  function nearest(name, kinds) {
    const n = lc(name).split('::').pop(); const out = [];
    for (const k of kinds) {
      if (k === 'fn') { const t = R.t(); let hits = []; try { hits = t.find(n, 40); } catch {} for (const f of hits.slice(0, 20)) out.push({ r: fnRef(f), d: lev(n, shortName(f.pretty || f.name).split('::').pop()) }); continue; }
      for (const x of pools[k]?.() || []) { const last = lc(x).split(/::|\//).pop(); const d = last.includes(n) || n.includes(last) ? Math.abs(last.length - n.length) / 2 : lev(n, last); if (d <= Math.max(3, n.length / 3)) out.push({ r: `${k}:${x}`, d }); }
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.r);
  }
  return { resolve, fnRef, nearest };
}

/** Every `kind:name…` reference written in a text (to record visits and link views). */
export function refsIn(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/\b(fn|type|unit|data|str|cmd|msg|sys|comp|asset|tab|rec|fx|pass|term|q|idiom|page|tour|round|agent|task|lib):([\w:~<>,.*&/\-]+(?:\([^)\n]*\)(?: const)?)?(?:[+#@][\w.]+)?)/g)) out.add(`${m[1]}:${m[2].replace(/[.,]$/, '')}`);
  return [...out];
}
