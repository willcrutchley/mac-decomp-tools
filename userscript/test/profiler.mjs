// The profiler on its own: nested spans with self time, a stall split into ours and not ours, async work, the trace.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
for (const k of ['document','MutationObserver','requestAnimationFrame','cancelAnimationFrame','screen','navigator']) globalThis[k] ??= dom.window[k];
globalThis.devicePixelRatio = 3;
Object.defineProperty(document, 'visibilityState', { value: 'visible' });
const Pm = await import('../src/profiler.js');
Pm.start(0, { version: 'test' });
const busy = (ms) => { const t = performance.now(); while (performance.now() - t < ms); };
for (let i = 0; i < 5; i++) { Pm.time('scan', () => { Pm.time('scan.codeBlocks', () => busy(30)); busy(10); }); await new Promise((r) => setTimeout(r, 60)); }
Pm.time('drawSheet', () => busy(150));
await new Promise((r) => setTimeout(r, 100));
busy(180);
await Pm.time('engine.loadTarget', async () => { await new Promise((r) => setTimeout(r, 50)); });
await new Promise((r) => setTimeout(r, 200));
const s = Pm.stop(); if (process.env.DBG) console.log(Pm.P.frames.map((x) => Math.round(x - Pm.P.t0)).join(' '), '|', Pm.P.lags.map((x) => Math.round(x - Pm.P.t0)).join(' '));
console.log(Pm.summaryText(s));
const j = JSON.parse(Pm.traceJSON()); console.log('trace events', j.traceEvents.length, !!j.dcSummary);
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sc = s.spans.find((x) => x.name === 'scan'), cb = s.spans.find((x) => x.name === 'scan.codeBlocks');
ok(sc?.calls === 5 && cb?.calls === 5, 'nested spans counted');
ok(sc && sc.selfMs < sc.totalMs && Math.abs(sc.totalMs - sc.selfMs - cb.totalMs) <= 2, 'self time excludes children');
const big = s.worstStalls.find((x) => x.ms >= 170 && x.oursMs < 20);
ok(!!big, 'a stall outside our spans is not ours');
ok(s.worstStalls.some((x) => x.oursMs >= 120 && x.top.some((t) => t.startsWith('drawSheet'))), 'a stall inside drawSheet is ours, and named');
ok(s.asyncOps.some((x) => x.name === 'engine.loadTarget (until done)' && x.avgMs >= 45), 'async work timed to the end');
ok(j.traceEvents.some((e) => e.ph === 'X' && e.name === 'scan.codeBlocks'), 'trace has the spans');
