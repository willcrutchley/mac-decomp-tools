// A small source permuter, in the spirit of decomp-permuter: rewrite a function's source in ways that keep
// its meaning but change what the compiler emits, compile each variant on the device and keep the best.
// The rewrites are textual and conservative; a variant that does not compile simply scores nothing.

const RW = [
  // return f(...);  ->  if (f(...)) return true; return false;   (and friends: break a tail call)
  { name: 'return-as-if', re: /return ([^;?]+\([^;]*\));/g, to: (m, e) => `if (${e}) return true; return false;` },
  { name: 'return-as-if-not', re: /return ([^;?]+\([^;]*\));/g, to: (m, e) => `if (!${e}) return false; return true;` },
  { name: 'return-via-local', re: /return ([^;?]+\([^;]*\));/g, to: (m, e) => `bool r_ = ${e}; return r_;` },
  { name: 'return-not-not', re: /return ([^;?!]+\([^;]*\));/g, to: (m, e) => `return !!(${e});` },
  { name: 'return-ternary', re: /return ([^;?]+\([^;]*\));/g, to: (m, e) => `return ${e} ? true : false;` },
  // if (!a || b) return x;  ->  if (!a) return x; if (b) return x;
  { name: 'split-or', re: /if \(([^()|]+(?:\([^()]*\))?[^()|]*) \|\| ([^)]+(?:\([^()]*\))?[^)]*)\) return ([^;]+);/g, to: (m, a, b, r) => `if (${a}) return ${r}; if (${b}) return ${r};` },
  // if (!x) return true;  ->  if (x) { ... } style: invert an early-true return
  { name: 'invert-early-true', re: /if \(!([^()]+(?:\[[^\]]*\])?)\) return true;\s*return ([^;]+);/g, to: (m, a, r) => `if (${a}) return ${r}; return true;` },
  // a declared (not defined) function's return type: mangled names do not carry it, so try the usual small types
  { name: 'callee-returns-uint8', re: /\bbool (\w+\([^)]*\));/g, to: (m, d) => `unsigned char ${d};` },
  { name: 'callee-returns-int', re: /\bbool (\w+\([^)]*\));/g, to: (m, d) => `int ${d};` },
  // operands of == and != swapped
  { name: 'swap-eq', re: /\b([\w>.\-[\]]+) (==|!=) ([\w>.\-[\]]+)\b/g, to: (m, a, op, b) => `${b} ${op} ${a}` },
  // !p  <->  p == nullptr
  { name: 'not-to-null', re: /!(m_\w+|\w+)(?=[ )|&;])/g, to: (m, a) => `${a} == nullptr` },
  // read a member into a local first (changes load order)
  { name: 'hoist-member', re: /\*(m_\w+)/g, to: (m, a) => `*${a}` , hoist: true },
  // the broader set: loop forms, signedness, temporaries, declaration order, branch shapes, inlining
  { name: 'for-to-while', re: /for \(([^;()]*); ([^;()]+); ([^()]+)\) \{/g, to: (m, i, c, s) => `${i ? i + '; ' : ''}while (${c}) { /*step:${s}*/` , fixStep: true },
  { name: 'post-to-pre', re: /\b(\w+)\+\+(?=\s*[);])/g, to: (m, a) => `++${a}` },
  { name: 'pre-to-post', re: /\+\+(\w+)(?=\s*[);])/g, to: (m, a) => `${a}++` },
  { name: 'int-to-unsigned', re: /\bint (\w+) =/g, to: (m, a) => `unsigned int ${a} =` },
  { name: 'unsigned-to-int', re: /\bunsigned int (\w+) =/g, to: (m, a) => `int ${a} =` },
  { name: 'auto-to-const-ref', re: /\bauto (\w+) = \*/g, to: (m, a) => `const auto& ${a} = *` },
  { name: 'ne-zero', re: /if \(([\w>.\-[\]]+)\)/g, to: (m, a) => `if (${a} != 0)` },
  { name: 'drop-ne-zero', re: /if \(([\w>.\-[\]]+) != (?:0|nullptr)\)/g, to: (m, a) => `if (${a})` },
  { name: 'if-return-to-ternary', re: /if \(([^()]+(?:\([^()]*\))?[^()]*)\) return ([^;]+);\s*return ([^;]+);/g, to: (m, c, a, b) => `return (${c}) ? ${a} : ${b};` },
  { name: 'ternary-to-if', re: /return \(?([^?;]+?)\)? \? ([^:;]+) : ([^;]+);/g, to: (m, c, a, b) => `if (${c}) return ${a}; return ${b};` },
  { name: 'split-and', re: /if \(([^()&]+(?:\([^()]*\))?[^()&]*) && ([^)]+(?:\([^()]*\))?[^)]*)\) \{/g, to: (m, a, b) => `if (${a}) if (${b}) {` },
  { name: 'temp-for-call-arg', re: /(\w+)\((\*?m_\w+(?:->\w+)?)\)/g, to: (m, f, a) => `${f}(${a})`, temp: true },
  { name: 'swap-decls', re: /\n(\s+)([\w:<>*& ]+ \w+ = [^;]+;)\n\1([\w:<>*& ]+ \w+ = [^;]+;)/g, to: (m, ind, a, b) => `\n${ind}${b}\n${ind}${a}` },
  { name: 'make-inline', re: /^static (?!inline)([\w:<>*& ]+ \w+\()/gm, to: (m, d) => `static inline ${d}` },
  { name: 'drop-inline', re: /^(static )?inline ([\w:<>*& ]+ \w+\()/gm, to: (m, st, d) => `${st || ''}${d}` },
  { name: 'bool-to-int-local', re: /\bbool (\w+) = /g, to: (m, a) => `int ${a} = ` },
  { name: 'volatile-free-early-exit', re: /if \(([^()]+)\) \{\s*return;\s*\}/g, to: (m, c) => `if (${c}) return;` },
];
// a for loop rewritten as while: move its step to the end of the body (the marker the rewrite leaves)
function fixSteps(src) {
  return src.replace(/while \(([^)]*)\) \{ \/\*step:([^*]+)\*\/([\s\S]*?)\n(\s*)\}/, (m, c, st, body, ind) => `while (${c}) {${body}\n${ind}  ${st.trim()};\n${ind}}`);
}

/** Every single rewrite of `src` (one site at a time), as [{name, src}]. */
export const REWRITES = () => RW.map((r) => r.name);
export function variantsOf(src, { limit = 80 } = {}) {
  const out = [], seen = new Set([src]);
  for (const r of RW) {
    const sites = [...src.matchAll(r.re)];
    sites.forEach((m, k) => {
      if (out.length >= limit) return;
      let n = 0;
      let v = src.replace(r.re, (...a) => (n++ === k ? r.to(...a) : a[0]));
      if (r.fixStep) v = fixSteps(v);
      if (!seen.has(v)) { seen.add(v); out.push({ name: `${r.name}#${k + 1}`, src: v }); }
    });
  }
  return out;
}

/**
 * Hill-climb: score(src) -> Promise<number 0..1>. Applies single rewrites to the best source so far,
 * up to `budget` compiles. Returns {best, score, tried, steps:[{name, score}]}.
 */
export async function permute(src, score, { budget = 40, onStep, weights = null, rounds = 4, shouldStop = null } = {}) {
  let best = src, bestScore = await score(src), tried = 1; const steps = [], log = [];
  // learned weights: rewrites that paid off in this codebase are tried first ({name: {tries, wins}})
  const w = (n) => { const x = weights?.[n.replace(/#\d+$/, '')]; return x ? (x.wins + 1) / (x.tries + 2) : 0.5; };
  for (let round = 0; round < rounds && tried < budget && bestScore < 1; round++) {
    let improved = false;
    for (const v of variantsOf(best).sort((a, b) => w(b.name) - w(a.name))) {
      if (tried >= budget || shouldStop?.()) break;
      const s = await score(v.src).catch(() => -1); tried++;
      log.push({ name: v.name.replace(/#\d+$/, ''), gain: s - bestScore });
      onStep?.(tried, budget, s);
      if (s > bestScore + 1e-9) { best = v.src; bestScore = s; steps.push({ name: v.name, score: s }); improved = true; if (s >= 1) break; }
    }
    if (!improved) break;
  }
  return { best, score: bestScore, tried, steps, log };
}
