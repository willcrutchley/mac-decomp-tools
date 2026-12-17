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
];

/** Every single rewrite of `src` (one site at a time), as [{name, src}]. */
export function variantsOf(src, { limit = 60 } = {}) {
  const out = [], seen = new Set([src]);
  for (const r of RW) {
    const sites = [...src.matchAll(r.re)];
    sites.forEach((m, k) => {
      if (out.length >= limit) return;
      let n = 0;
      const v = src.replace(r.re, (...a) => (n++ === k ? r.to(...a) : a[0]));
      if (!seen.has(v)) { seen.add(v); out.push({ name: `${r.name}#${k + 1}`, src: v }); }
    });
  }
  return out;
}

/**
 * Hill-climb: score(src) -> Promise<number 0..1>. Applies single rewrites to the best source so far,
 * up to `budget` compiles. Returns {best, score, tried, steps:[{name, score}]}.
 */
export async function permute(src, score, { budget = 40, onStep } = {}) {
  let best = src, bestScore = await score(src), tried = 1; const steps = [];
  for (let round = 0; round < 4 && tried < budget && bestScore < 1; round++) {
    let improved = false;
    for (const v of variantsOf(best)) {
      if (tried >= budget) break;
      const s = await score(v.src).catch(() => -1); tried++;
      onStep?.(tried, budget, s);
      if (s > bestScore + 1e-9) { best = v.src; bestScore = s; steps.push({ name: v.name, score: s }); improved = true; if (s >= 1) break; }
    }
    if (!improved) break;
  }
  return { best, score: bestScore, tried, steps };
}
