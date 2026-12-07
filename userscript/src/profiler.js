// A recording profiler for the phone. While recording it times the script's own work (spans, nested, with self
// time), watches the main thread for stalls (frame gaps and timer lag), and samples the page (DOM size, Arena's
// mutations, requests). Each stall is split into the part spent in our spans and the part that was not us
// (Arena, React, Safari). Off, every hook is a single boolean check.
//
// Export: a Chrome trace (opens in ui.perfetto.dev or chrome://tracing) carrying the summary as well.

const MAX_SPANS = 250000;
export const P = {
  on: false, t0: 0, t1: 0, wall0: 0, auto: 0,
  names: [], ids: new Map(),
  spans: [], // flat: nameId, start, dur, self, depth
  stack: [],
  frames: [], // gaps between animation frames over 34 ms: [start, dur]
  lags: [], // timer lag over 30 ms: [start, dur]
  samples: [], // [t, domNodes, ourNodes, mutations, heapMB]
  counts: Object.create(null), // name -> n
  async: [], // whole async operations: nameId, start, dur
  meta: {},
  dropped: 0,
  onChange: null,
  last: null, // the last finished recording's summary
};

const now = () => performance.now();
const nameId = (n) => { let i = P.ids.get(n); if (i === undefined) { i = P.names.length; P.names.push(n); P.ids.set(n, i); } return i; };

/** Time fn (sync part; for a promise also its whole duration, as an async span). */
export function time(name, fn, self, args) {
  if (!P.on) return fn.apply(self, args || []);
  const fr = { id: nameId(name), s: now(), child: 0 };
  P.stack.push(fr);
  let r;
  try { r = fn.apply(self, args || []); return r; }
  finally {
    const e = now(), d = e - fr.s;
    P.stack.pop();
    const parent = P.stack[P.stack.length - 1];
    if (parent) parent.child += d;
    if (P.spans.length < MAX_SPANS * 5) P.spans.push(fr.id, fr.s, d, d - fr.child, P.stack.length); else P.dropped++;
    if (r && typeof r.then === 'function') { const s = fr.s; r.then(() => asyncDone(name, s), () => asyncDone(name, s)); }
  }
}
function asyncDone(name, s) { if (P.on && P.async.length < 60000) P.async.push(nameId(name + ' (until done)'), s, now() - s); }

/** fn, timed under name whenever a recording runs. */
export function wrap(name, fn) {
  if (typeof fn !== 'function') return fn;
  return function (...a) { return P.on ? time(name, fn, this, a) : fn.apply(this, a); };
}
/** Wrap each function of obj in place (names: prefix + key). */
export function wrapAll(prefix, obj, keys) {
  for (const k of keys || Object.keys(obj)) if (typeof obj[k] === 'function') obj[k] = wrap(prefix + k, obj[k]);
  return obj;
}
export function count(name, n = 1) { if (P.on) P.counts[name] = (P.counts[name] || 0) + n; }

// ---------- watching the main thread ----------
let rafId = 0, lagT = 0, sampleT = 0, autoT = 0, mo = null, lastFrame = 0, lagExpect = 0, mutations = 0;
const LAG_MS = 50;
function frame() {
  if (!P.on) return;
  const t = now(); // the frame's own timestamp is on another clock in some engines
  if (lastFrame && document.visibilityState === 'visible') { const g = t - lastFrame; P.counts['frames'] = (P.counts['frames'] || 0) + 1; if (g > 34) P.frames.push(lastFrame, g); }
  lastFrame = t; rafId = requestAnimationFrame(frame);
}
function lagTick() {
  const t = now(), late = t - lagExpect;
  if (late > 30 && document.visibilityState === 'visible') P.lags.push(lagExpect, late);
  lagExpect = t + LAG_MS; lagT = setTimeout(lagTick, LAG_MS);
}
function ourNodes() {
  let n = 0;
  for (const el of document.querySelectorAll('[data-dc-host]')) n += el.shadowRoot ? el.shadowRoot.querySelectorAll('*').length : 0;
  return n;
}
function sample() {
  const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
  P.samples.push([now(), document.getElementsByTagName('*').length, ourNodes(), mutations, heap]);
  mutations = 0;
}

/** Start recording; seconds > 0 stops by itself. */
export function start(seconds = 0, meta = {}) {
  if (P.on) return;
  Object.assign(P, { on: true, t0: now(), t1: 0, wall0: Date.now(), names: [], ids: new Map(), spans: [], stack: [], frames: [], lags: [], samples: [], counts: Object.create(null), async: [], dropped: 0, meta: { ...meta, ua: navigator.userAgent, screen: `${screen.width}x${screen.height}@${devicePixelRatio}` } });
  lastFrame = 0; mutations = 0;
  rafId = requestAnimationFrame(frame);
  lagExpect = now() + LAG_MS; lagT = setTimeout(lagTick, LAG_MS);
  mo = new MutationObserver((recs) => { mutations += recs.length; });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  sample(); sampleT = setInterval(sample, 1000);
  if (seconds > 0) autoT = setTimeout(() => stop(), seconds * 1000);
  P.auto = seconds;
  P.onChange?.();
}

export function stop() {
  if (!P.on) return P.last;
  sample();
  P.on = false; P.t1 = now();
  cancelAnimationFrame(rafId); clearTimeout(lagT); clearInterval(sampleT); clearTimeout(autoT); mo?.disconnect(); mo = null;
  P.last = summarise();
  P.onChange?.();
  return P.last;
}

// ---------- the summary ----------
/** Our span time inside [a, b] at depth 0 (top-level spans, so nothing is counted twice). */
function oursIn(a, b) {
  let t = 0; const sp = P.spans;
  for (let i = 0; i < sp.length; i += 5) {
    if (sp[i + 4] !== 0) continue;
    const s = sp[i + 1], e = s + sp[i + 2];
    if (e <= a || s >= b) continue;
    t += Math.min(e, b) - Math.max(s, a);
  }
  return t;
}
function topIn(a, b, k = 3) {
  const m = new Map(); const sp = P.spans;
  for (let i = 0; i < sp.length; i += 5) {
    const s = sp[i + 1], e = s + sp[i + 2];
    if (e <= a || s >= b) continue;
    m.set(sp[i], (m.get(sp[i]) || 0) + sp[i + 3] * (Math.min(e, b) - Math.max(s, a)) / Math.max(sp[i + 2], 1e-6));
  }
  return [...m].sort((x, y) => y[1] - x[1]).slice(0, k).filter((x) => x[1] >= 1).map(([id, ms]) => `${P.names[id]} ${Math.round(ms)}`);
}

function summarise() {
  const dur = (P.t1 - P.t0) / 1000;
  const per = new Map(); const sp = P.spans;
  for (let i = 0; i < sp.length; i += 5) {
    const r = per.get(sp[i]) || { calls: 0, total: 0, self: 0, max: 0 };
    r.calls++; r.total += sp[i + 2]; r.self += sp[i + 3]; r.max = Math.max(r.max, sp[i + 2]);
    per.set(sp[i], r);
  }
  const spans = [...per].map(([id, r]) => ({ name: P.names[id], calls: r.calls, selfMs: Math.round(r.self), totalMs: Math.round(r.total), avgMs: +(r.total / r.calls).toFixed(2), maxMs: Math.round(r.max) })).sort((a, b) => b.selfMs - a.selfMs);
  let ours = 0; for (let i = 0; i < sp.length; i += 5) if (sp[i + 4] === 0) ours += sp[i + 2];
  // stalls: frame gaps (or, with no frames, timer lag), each split into ours and not ours
  const gaps = []; for (let i = 0; i < P.frames.length; i += 2) gaps.push([P.frames[i], P.frames[i + 1]]);
  const lag = []; for (let i = 0; i < P.lags.length; i += 2) lag.push([P.lags[i], P.lags[i + 1]]);
  // async work of ours in flight during a stall (its synchronous parts between awaits are not spans of their own)
  const during = (a, b) => { const o = new Set(); for (let i = 0; i < P.async.length; i += 3) { const s = P.async[i + 1], e = s + P.async[i + 2]; if (s < b - 20 && e > a) o.add(P.names[P.async[i]].replace(' (until done)', '')); } return [...o].slice(0, 4); };
  const stallsOf = (list) => list.filter(([, d]) => d >= 100).map(([s, d]) => ({ at: +((s - P.t0) / 1000).toFixed(2), ms: Math.round(d), oursMs: Math.round(oursIn(s, s + d)), top: topIn(s, s + d), during: during(s, s + d) }));
  const stalls = stallsOf(gaps.length ? gaps : lag).sort((a, b) => b.ms - a.ms);
  const stallMs = stalls.reduce((t, x) => t + x.ms, 0), stallOurs = stalls.reduce((t, x) => t + x.oursMs, 0);
  const frames = P.counts['frames'] || 0;
  const smp = P.samples;
  const avg = (k) => smp.length ? Math.round(smp.reduce((t, x) => t + (x[k] || 0), 0) / smp.length) : 0;
  const async = new Map(); for (let i = 0; i < P.async.length; i += 3) { const r = async.get(P.async[i]) || { calls: 0, total: 0, max: 0 }; r.calls++; r.total += P.async[i + 2]; r.max = Math.max(r.max, P.async[i + 2]); async.set(P.async[i], r); }
  return {
    when: new Date(P.wall0).toISOString(), seconds: +dur.toFixed(1), meta: P.meta,
    fps: frames && dur ? +(frames / dur).toFixed(1) : null,
    slowFrames: gaps.length, longestFrameMs: Math.round(Math.max(0, ...gaps.map((g) => g[1]))),
    timerLagOver30: lag.length, worstTimerLagMs: Math.round(Math.max(0, ...lag.map((g) => g[1]))),
    oursMs: Math.round(ours), oursPct: dur ? +(ours / (dur * 10)).toFixed(1) : 0,
    stalls: stalls.length, stallMs, stallOursMs: stallOurs, stallNotOursMs: stallMs - stallOurs,
    worstStalls: stalls.slice(0, 12),
    spans: spans.slice(0, 40),
    asyncOps: [...async].map(([id, r]) => ({ name: P.names[id], calls: r.calls, avgMs: Math.round(r.total / r.calls), maxMs: Math.round(r.max) })).sort((a, b) => b.maxMs - a.maxMs).slice(0, 15),
    counts: { ...P.counts },
    page: { domNodes: avg(1), ourNodes: avg(2), mutationsPerSec: avg(3), heapMB: smp.some((x) => x[4] != null) ? avg(4) : null },
    dropped: P.dropped,
  };
}

/** The summary as short text, to paste into a chat. */
export function summaryText(s = P.last) {
  if (!s) return '';
  const L = [];
  L.push(`DC profile ${s.when} · ${s.seconds} s · ${s.meta.version || ''} · ${s.meta.where || ''}`);
  L.push(`frames ${s.fps ?? '?'}/s · slow frames ${s.slowFrames} (longest ${s.longestFrameMs} ms) · timer lag >30 ms ×${s.timerLagOver30} (worst ${s.worstTimerLagMs} ms)`);
  L.push(`our script busy ${s.oursMs} ms (${s.oursPct}% of the time)`);
  L.push(`stalls ≥100 ms: ${s.stalls}, ${s.stallMs} ms in all — ours ${s.stallOursMs} ms, not ours (Arena/Safari) ${s.stallNotOursMs} ms`);
  L.push(`page: ${s.page.domNodes} DOM nodes, ours ${s.page.ourNodes}, ${s.page.mutationsPerSec} mutations/s${s.page.heapMB != null ? `, heap ${s.page.heapMB} MB` : ''}`);
  L.push('', 'worst stalls (at s · ms · ours · top spans · our async work in flight):');
  for (const x of s.worstStalls) L.push(`  ${x.at} · ${x.ms} · ${x.oursMs} · ${x.top.join(', ') || '-'}${x.during.length ? ' · during ' + x.during.join(', ') : ''}`);
  L.push('', 'name · calls · self ms · total ms · avg · max');
  for (const x of s.spans) L.push(`  ${x.name} · ${x.calls} · ${x.selfMs} · ${x.totalMs} · ${x.avgMs} · ${x.maxMs}`);
  if (s.asyncOps.length) { L.push('', 'async (wall time) · calls · avg · max'); for (const x of s.asyncOps) L.push(`  ${x.name} · ${x.calls} · ${x.avgMs} · ${x.maxMs}`); }
  L.push('', 'counts: ' + Object.entries(s.counts).map(([k, v]) => `${k} ${v}`).join(' · '));
  if (s.dropped) L.push(`(${s.dropped} spans not kept: buffer full)`);
  return L.join('\n');
}

/** Chrome trace JSON (ui.perfetto.dev, chrome://tracing), with the summary under "dcSummary". */
export function traceJSON() {
  const ev = [];
  const us = (t) => Math.round((t - P.t0) * 1000);
  ev.push({ name: 'process_name', ph: 'M', pid: 1, args: { name: 'arena.ai (Mac Decomp)' } });
  ev.push({ name: 'thread_name', ph: 'M', pid: 1, tid: 1, args: { name: 'our script' } });
  ev.push({ name: 'thread_name', ph: 'M', pid: 1, tid: 2, args: { name: 'main thread stalls' } });
  ev.push({ name: 'thread_name', ph: 'M', pid: 1, tid: 3, args: { name: 'async operations' } });
  const sp = P.spans;
  for (let i = 0; i < sp.length; i += 5) ev.push({ name: P.names[sp[i]], ph: 'X', pid: 1, tid: 1, ts: us(sp[i + 1]), dur: Math.max(1, Math.round(sp[i + 2] * 1000)) });
  for (let i = 0; i < P.frames.length; i += 2) ev.push({ name: 'slow frame', ph: 'X', pid: 1, tid: 2, ts: us(P.frames[i]), dur: Math.round(P.frames[i + 1] * 1000) });
  for (let i = 0; i < P.lags.length; i += 2) ev.push({ name: 'timer late', ph: 'X', pid: 1, tid: 2, ts: us(P.lags[i]), dur: Math.round(P.lags[i + 1] * 1000) });
  for (let i = 0; i < P.async.length; i += 3) ev.push({ name: P.names[P.async[i]], ph: 'X', pid: 1, tid: 3, ts: us(P.async[i + 1]), dur: Math.round(P.async[i + 2] * 1000) });
  for (const x of P.samples) ev.push({ name: 'page', ph: 'C', pid: 1, ts: us(x[0]), args: { domNodes: x[1], ourNodes: x[2], mutations: x[3] } });
  return JSON.stringify({ traceEvents: ev, displayTimeUnit: 'ms', dcSummary: P.last });
}

// ---------- recording from page load ----------
const BOOT_KEY = 'dc:profileBoot';
/** Ask the next page load to record its first `seconds`. */
export function armBoot(seconds) { try { localStorage.setItem(BOOT_KEY, String(seconds)); } catch {} }
/** Called first thing at boot: starts a recording if one was asked for. */
export function bootStart(meta) {
  let s = 0; try { s = +localStorage.getItem(BOOT_KEY) || 0; localStorage.removeItem(BOOT_KEY); } catch {}
  if (s > 0) start(s, { ...meta, fromLoad: true });
}

// ---------- the recording pill ----------
let pill = null, pillT = 0;
/** A small fixed pill while recording: elapsed time and Stop. */
export function showPill(h, makeHost, onStop) {
  const draw = () => {
    if (!P.on) { pill?.host.remove(); pill = null; clearInterval(pillT); pillT = 0; return; }
    if (!pill) { pill = makeHost('prof'); Object.assign(pill.host.style, { position: 'fixed', top: 'calc(env(safe-area-inset-top) + 6px)', left: '50%', transform: 'translateX(-50%)', zIndex: 2147483647 }); document.documentElement.append(pill.host); }
    const t = Math.round((now() - P.t0) / 1000);
    pill.box.replaceChildren(h('button.small', { style: { background: '#c33', color: '#fff', borderColor: 'transparent', borderRadius: '999px', padding: '6px 12px', fontWeight: 600 }, onclick: () => { stop(); draw(); onStop?.(); } }, `● Recording ${t}${P.auto ? '/' + P.auto : ''} s · Stop`));
  };
  draw();
  if (P.on && !pillT) pillT = setInterval(draw, 1000);
}
