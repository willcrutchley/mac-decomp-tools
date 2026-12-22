// Myers diff over instruction lines, plus a compact report suited to sending back to a model.

/** Returns an edit script: [{op: '=', a, b} | {op: '-', a} | {op: '+', b}] (indexes into A and B). */
export function myers(A, B) {
  const N = A.length, M = B.length, MAX = N + M;
  const V = new Int32Array(2 * MAX + 2);
  const trace = [];
  const off = MAX + 1;
  outer: for (let D = 0; D <= MAX; D++) {
    trace.push(V.slice(off - D - 1, off + D + 2)); // only diagonals -D-1..D+1 can be read back
    for (let k = -D; k <= D; k += 2) {
      let x = (k === -D || (k !== D && V[off + k - 1] < V[off + k + 1])) ? V[off + k + 1] : V[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) break outer;
    }
  }
  // Backtrack.
  const ops = [];
  let x = N, y = M;
  for (let D = trace.length - 1; D >= 0; D--) {
    const t = trace[D], g = (kk) => t[kk + D + 1];
    const k = x - y;
    const prevK = (k === -D || (k !== D && g(k - 1) < g(k + 1))) ? k + 1 : k - 1;
    const prevX = g(prevK), prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ op: '=', a: --x, b: --y }); }
    if (D > 0) {
      if (x === prevX) ops.push({ op: '+', b: --y });
      else ops.push({ op: '-', a: --x });
    }
  }
  return ops.reverse();
}

/** Score like difflib's ratio: 2*matches / (len A + len B). */
export function score(A, B) {
  if (!A.length && !B.length) return 1;
  const ops = myers(A, B);
  const eq = ops.filter((o) => o.op === '=').length;
  return { ratio: (2 * eq) / (A.length + B.length), equal: eq, ops };
}

/**
 * Human/model-readable diff. target/mine are instruction arrays ({text, norm}).
 * Only differing hunks with `context` lines around them are shown.
 */
export function report(target, mine, { context = 2, maxLines = 160, hunks = Infinity } = {}) {
  const A = target.map((i) => i.norm), B = mine.map((i) => i.norm);
  // Pair anonymous private data references ({anon}) with the target instruction of the same shape:
  // the k-th such instruction of a shape pairs with the k-th target instruction of that shape.
  const used = new Map();
  for (let k = 0; k < B.length; k++) {
    if (!B[k] || !B[k].includes('{anon}')) continue;
    const key = B[k];
    const re = new RegExp('^' + key.split('{anon}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^\\]]+') + '$');
    const cands = A.filter((x) => re.test(x));
    const n = used.get(key) || 0; used.set(key, n + 1);
    if (cands.length) B[k] = cands[Math.min(n, cands.length - 1)];
  }
  // Our weak D1 destructor where the target names no D1 in this function but does call the D2.
  for (let k = 0; k < B.length; k++) {
    if (!mine[k].ref?.weakDtor || A.includes(B[k])) continue;
    const d2 = B[k].replace(/D1Ev\b/, 'D2Ev');
    if (A.includes(d2)) B[k] = d2;
  }
  // Same length and same bytes where neither side has a relocation-dependent operand: data embedded
  // in code (hand-written assembly) or encodings the text form can't tell apart. Treat as equal.
  if (A.length === B.length) {
    const same = (x, y) => x && y && x.length === y.length && x.every((v, i) => v === y[i]);
    for (let k = 0; k < A.length; k++) if (A[k] !== B[k] && !mine[k].ref && !target[k].ref && same(target[k].raw, mine[k].raw)) B[k] = A[k];
  }
  const { ratio, equal, ops } = score(A, B);
  const exact = A.length === B.length && equal === A.length;
  const lines = [];
  const show = new Set();
  ops.forEach((o, idx) => {
    if (o.op !== '=') for (let j = Math.max(0, idx - context); j <= Math.min(ops.length - 1, idx + context); j++) show.add(j);
  });
  let last = -1, shown = 0, nh = 0, total = 0;
  for (let idx = 0; idx < ops.length; idx++) if (show.has(idx) && !show.has(idx - 1)) total++;
  for (let idx = 0; idx < ops.length; idx++) {
    if (!show.has(idx)) continue;
    if (shown >= maxLines) { lines.push(`  … ${ops.length - idx} more lines not shown`); break; }
    if (idx !== last + 1) { if (++nh > hunks) { lines.push(`  ⋯ ${total - hunks} more differing region${total - hunks === 1 ? '' : 's'}`); break; } if (last >= 0) lines.push('  ⋯'); }
    const o = ops[idx];
    if (o.op === '=') lines.push(`  ${target[o.a].text}`);
    else if (o.op === '-') lines.push(`- ${target[o.a].text}`);
    else lines.push(`+ ${mine[o.b].text}`);
    last = idx;
    shown++;
  }
  return {
    exact, ratio, equal, targetCount: A.length, mineCount: B.length,
    text: lines.join('\n'), regions: total,
    // aligned rows for a two-column view: [op, target offset, target text, our offset, our text]
    rows: ops.map((o) => [o.op, o.a != null ? target[o.a].off : null, o.a != null ? target[o.a].text : '', o.b != null ? mine[o.b].off : null, o.b != null ? mine[o.b].text : '']),
  };
}
