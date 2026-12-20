// Sweeps: one `check` source with choices in it compiles every combination and ranks them.
//   {{a || b || c}}          a choice: one of the alternatives (each may span lines)
//   {{perm: s1 ;; s2 ;; s3}} an order: every ordering of the statements (up to 5)
// Axes are named A, B, C… in source order. A combination is labelled like "A2 B1 C=312".

const permutations = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));

// A run of closing braces: the last pairs close open choices (as many as are open), any braces before them
// close C++ blocks, so `{{ for (;;) { a(); }}} ` ends the choice after the block's own brace.
// → {closes, end}: end is the index of the run's last brace.
function braceRun(s, j, open) {
  let n = 0; while (s[j + n] === '}') n++;
  return { closes: Math.min(open, Math.floor(n / 2)), end: j + n - 1 };
}

// split on a separator outside nested {{ }}, and (for ||) outside ( ) [ ] and single braces, so C++'s own
// `a || b` in a condition or a lambda stays inside its alternative
const splitTop = (s, sep) => {
  const out = []; let d = 0, p = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith('{{', i)) { d++; cur += '{{'; i++; continue; }
    if (s[i] === '}' && d > 0) { const r = braceRun(s, i, d); if (r.closes) { d -= r.closes; cur += s.slice(i, r.end + 1); i = r.end; continue; } }
    const c = s[i];
    if (sep === '||') { if ('([{'.includes(c)) p++; else if (')]}'.includes(c) && p > 0) p--; }
    if (!d && !p && s.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += c;
  }
  out.push(cur); return out;
};

// Arena's markdown can come back escaped: \{\{ a \|\| b \}\}
const unescapeMd = (src) => (/\\[{}|]/.test(src) && /(\{|\\\{){2}/.test(src) ? src.replace(/\\([{}|])/g, '$1') : src);

/** Split a source into literal text and its outermost axes (choices may nest: they are expanded in turn). Null when it has none. */
export function parseSweep(src, base = 0) {
  src = unescapeMd(src);
  const parts = []; const axes = []; let last = 0;
  for (let i = 0; i < src.length; i++) {
    if (!src.startsWith('{{', i)) continue;
    let d = 0, j = i; for (; j < src.length; j++) { if (src.startsWith('{{', j)) { d++; j++; } else if (src[j] === '}') { const r = braceRun(src, j, d); d -= r.closes; j = r.end; if (!d) break; } }
    if (d) throw new Error('A {{ in the source has no matching }}.');
    const body = src.slice(i + 2, j - 1); const perm = /^\s*perm\s*:/.exec(body);
    let options;
    if (perm) {
      const items = splitTop(body.slice(perm[0].length), ';;').map((x) => x.trim()).filter(Boolean);
      if (items.length < 2 || items.length > 5) throw new Error(`{{perm: …}} takes 2 to 5 statements separated by ;; (got ${items.length})`);
      options = permutations(items.map((x, k) => ({ x, k }))).map((p) => ({ text: p.map((q) => q.x).join('\n    '), label: p.map((q) => q.k + 1).join('') }));
    } else {
      const alts = splitTop(body, '||').map((x) => x.replace(/^\s*\n|\n\s*$/g, '').trim());
      if (alts.length < 2) { i = j; continue; } // not a choice: leave it as written
      options = alts.map((x, k) => ({ text: x, label: String(k + 1) }));
    }
    parts.push(src.slice(last, i)); parts.push({ axis: axes.length }); axes.push({ name: String.fromCharCode(65 + base + axes.length), perm: !!perm, options });
    last = j + 1; i = j;
  }
  if (!axes.length) return null;
  parts.push(src.slice(last));
  return { parts, axes };
}

/** Every combination up to `cap`, the defaults first, then each axis varied alone, then the rest (seeded order). */
export function expandSweep(src, cap = 24, base = 0) {
  const sw = parseSweep(src, base); if (!sw) return null;
  const { parts, axes } = sw; const total = axes.reduce((n, a) => n * a.options.length, 1);
  const combos = []; const seen = new Set(); const add = (c) => { const k = c.join(','); if (!seen.has(k) && combos.length < cap) { seen.add(k); combos.push(c); } };
  add(axes.map(() => 0));
  axes.forEach((a, ai) => a.options.forEach((_, oi) => add(axes.map((_, j) => (j === ai ? oi : 0)))));
  // the rest of the product in a fixed shuffled order, so a capped sweep still spreads over every axis
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const all = []; const walk = (i, c) => { if (all.length > 5000) return; if (i === axes.length) { all.push(c); return; } for (let o = 0; o < axes[i].options.length; o++) walk(i + 1, [...c, o]); }; walk(0, []);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  for (const c of all) add(c);
  const label = (c) => axes.map((a, i) => (a.perm ? `${a.name}=${a.options[c[i]].label}` : `${a.name}${a.options[c[i]].label}`)).join(' ');
  let variants = combos.map((c) => ({ combo: c, label: label(c), source: parts.map((p) => (typeof p === 'string' ? p : axes[p.axis].options[c[p.axis]].text)).join('') }));
  // choices inside a chosen option: expand them too (their axes are named after the outer label)
  if (variants.some((v) => v.source.includes('{{'))) {
    const out = [];
    for (const v of variants) { const inner = v.source.includes('{{') ? expandSweep(v.source, Math.max(1, Math.floor(cap / variants.length)), base + axes.length) : null; if (!inner) out.push(v); else for (const w of inner.variants) out.push({ combo: v.combo, label: `${v.label} ${w.label}`, source: w.source }); }
    variants = out.slice(0, cap);
  }
  return { axes, total: Math.max(total, variants.length), variants };
}

/** What each choice did on average, from the labels: the axes that matter, and which option of each wins. */
export function sweepEffects(axes, runs) {
  const by = new Map();
  for (const r of runs) for (const tok of r.label.split(' ')) { const m = /^([A-Z])(=?)(\d+)$/.exec(tok); if (!m) continue; if (!by.has(m[1])) by.set(m[1], { name: m[1], perm: !!m[2], opts: new Map() }); const a = by.get(m[1]); if (!a.opts.has(m[3])) a.opts.set(m[3], []); if (r.score >= 0) a.opts.get(m[3]).push(r.score); }
  return [...by.values()].map((a) => { const per = [...a.opts].map(([label, xs]) => ({ label, n: xs.length, mean: xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : null, best: xs.length ? Math.max(...xs) : null }));
    const ms = per.filter((p) => p.mean != null).map((p) => p.mean); return { name: a.name, perm: a.perm, per, spread: ms.length > 1 ? Math.max(...ms) - Math.min(...ms) : 0 }; });
}
