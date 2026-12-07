// Keeping the agents going on an iPhone, and measuring what this phone allows.
//
// iOS stops a page's scripts when the phone locks or Safari goes to the background, so nothing here pretends to
// run while locked. What it does: hold the screen on while agents work (wake lock), show a black night screen with
// one line per agent, stop after a set number of hours, and keep a heartbeat log so the user can see when the
// agents ran, waited on Arena, or were asleep. The device checks answer, on this phone, whether Arena opens inside
// a frame (several agents side by side), how long the page sleeps when locked (with and without a silent sound),
// and whether a second tab keeps running.
import { h, makeHost } from './ui.js';
import { kvGet, kvSet } from './store.js';

// ---------------------------------------------------------------- heartbeats
const DAY = 86400e3;
export const KA = { segs: [], dirty: 0, runSince: 0 };
/** Record the current state ('run' | 'idle' | 'limit') every few seconds; gaps between beats are time asleep. */
export function beat(state, now = Date.now()) {
  const last = KA.segs[KA.segs.length - 1];
  const contiguous = last && now - last.b < 20000;
  if (contiguous && last.s === state) last.b = now;
  else { if (contiguous) last.b = now; KA.segs.push({ a: now, b: now, s: state }); }
  if (state === 'run') { if (!contiguous || last.s !== 'run') KA.runSince = KA.runSince && contiguous ? KA.runSince : now; } else KA.runSince = 0;
  while (KA.segs.length && KA.segs[0].b < now - 2 * DAY) KA.segs.shift();
  if (now - KA.dirty > 30000) { KA.dirty = now; kvSet('ka:segs', KA.segs).catch(() => {}); }
}
export async function loadBeats() { KA.segs = (await kvGet('ka:segs').catch(() => null)) || []; }
/** The run between `from` and `to` as segments including the asleep gaps: [{a, b, s: run|idle|limit|asleep}]. */
export function timeline(from, to = Date.now(), segs = KA.segs) {
  const out = []; let t = from;
  for (const s of segs) {
    if (s.b < from || s.a > to) continue;
    const a = Math.max(s.a, from), b = Math.min(s.b, to);
    if (a - t > 20000) out.push({ a: t, b: a, s: 'asleep' });
    out.push({ a, b: Math.max(b, a + 1000), s: s.s });
    t = b;
  }
  if (to - t > 20000) out.push({ a: t, b: to, s: segs.length && t > from ? 'asleep' : 'none' });
  return out;
}
export function totals(tl) { const o = {}; for (const s of tl) o[s.s] = (o[s.s] || 0) + (s.b - s.a); return o; }
export const dur = (ms) => { const m = Math.round(ms / 60e3); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} m`; };

// ---------------------------------------------------------------- wake lock and the night screen
let lock = null, lastTouch = Date.now(), night = null;
['touchstart', 'pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => { lastTouch = Date.now(); if (night?.shown && ev !== 'keydown') hideNight(); }, { capture: true, passive: true }));
export async function holdScreen(want) {
  try {
    if (want && !lock && navigator.wakeLock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null; }); }
    else if (!want && lock) { const l = lock; lock = null; await l.release(); }
  } catch { lock = null; }
  return !!lock;
}
export const screenHeld = () => !!lock;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock = null; });

/** Show the night screen when the screen is held, agents are working and nobody touched the phone for `after` min. */
export function nightTick({ enabled, after = 2, working, lines }) {
  if (!enabled || !working || !lock) { if (night?.shown) hideNight(); return; }
  if (Date.now() - lastTouch < after * 60e3) return;
  if (!night) { night = makeHost('night'); night.host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;'; }
  if (!night.host.isConnected) document.body.append(night.host);
  night.shown = true;
  const L = lines();
  night.box.replaceChildren(h('div', { style: { position: 'fixed', inset: '0', background: '#000', color: '#5B6673', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 36px', gap: '18px', fontFamily: '-apple-system, system-ui, sans-serif' } },
    h('div', { style: { fontSize: '54px', fontWeight: '300', letterSpacing: '-0.02em' } }, new Date().toTimeString().slice(0, 5)),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, L.rows.map((r) => h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', fontSize: r.big ? '15px' : '13px', color: r.warn ? '#7A6A4E' : r.big ? '#6F7A87' : '#4F5A66' } }, h('span', { style: { width: '8px', height: '8px', borderRadius: '4px', background: r.warn ? '#7A5A22' : '#2D7F6E', flex: 'none' } }), r.text))),
    L.foot ? h('div', { style: { fontSize: '13px', color: '#3E4752', lineHeight: '1.5' } }, L.foot) : null,
    h('div', { style: { position: 'fixed', bottom: '40px', left: '0', right: '0', textAlign: 'center', fontSize: '13px', color: '#3E4752' } }, 'Tap anywhere to wake')));
}
function hideNight() { if (night) { night.shown = false; night.host.remove(); } lastTouch = Date.now(); }

// ---------------------------------------------------------------- silent audio (for the lock test)
let audio = null;
export function silentAudio(on) {
  try {
    if (on) {
      if (!audio) {
        const n = 8000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
        const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
        for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
        audio = document.createElement('audio'); audio.loop = true; audio.setAttribute('playsinline', ''); audio.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      }
      return audio.play().then(() => true, () => false);
    }
    audio?.pause();
  } catch {}
  return Promise.resolve(false);
}

// ---------------------------------------------------------------- device checks
export const TESTS = [
  { id: 'frame', name: 'Arena inside Arena', how: 'Opens Arena in a frame on this page and checks the script starts in it. If it does, several agents can work side by side here.' },
  { id: 'lock', name: 'Running while locked', how: 'Ticks every second. Tap Run, lock the phone for about a minute, then come back.' },
  { id: 'lockaudio', name: 'Silent sound while locked', how: 'The same, with a silent sound playing (it stops music from other apps while it runs).' },
  { id: 'tab', name: 'A second Safari tab', how: 'Opens a tab that ticks for two minutes. Come back to this tab after a minute; it measures how long that tab slept while hidden.' },
  { id: 'hark', name: 'Lock screen status (Hark)', how: 'Sends a test notification and starts the Live Activity. Needs the webhook in Status on the lock screen.' },
];
export const T = { results: {}, running: {}, onChange: () => {} };
export async function loadTests() { T.results = (await kvGet('devtests').catch(() => null)) || {}; }
const done = (id, ok, text) => { delete T.running[id]; T.results[id] = { at: Date.now(), ok, text }; kvSet('devtests', T.results).catch(() => {}); T.onChange(); };

/** Run a check. `hooks`: {hark} for the Hark check. */
export async function runTest(id, hooks = {}) {
  if (T.running[id]) return;
  if (id === 'frame') return frameTest();
  if (id === 'lock' || id === 'lockaudio') return lockTest(id);
  if (id === 'tab') return tabTest();
  if (id === 'hark') {
    T.running.hark = 'sending'; T.onChange();
    try { await hooks.hark.notify({ title: 'Boundless decomp', body: 'Test from the decomp workspace: notifications reach this phone.' }); await hooks.hark.status({ state: 'done', status: 'Test', detail: 'The Live Activity works', progress: 1 }); done('hark', true, 'works'); }
    catch (e) { done('hark', false, e.message); }
  }
}

function frameTest() {
  T.running.frame = 'opening Arena in a frame'; T.onChange();
  const f = document.createElement('iframe');
  f.src = location.origin + '/?dcprobe=1';
  f.style.cssText = 'position:fixed;left:-10000px;top:0;width:390px;height:844px;border:0;';
  let loaded = false, finished = false;
  const fin = (ok, text) => { if (finished) return; finished = true; removeEventListener('message', on); f.remove(); done('frame', ok, text); };
  const on = (ev) => { if (ev.source === f.contentWindow && ev.data?.dc === 'probe-hello') fin(true, ev.data.editor ? 'works' : 'works (no message box seen yet)'); };
  addEventListener('message', on);
  f.onload = () => { loaded = true; T.running.frame = 'loaded; waiting for the script'; T.onChange(); };
  document.body.append(f);
  setTimeout(() => {
    let reason = 'Arena did not open in a frame (it refuses to be framed)';
    if (loaded) {
      try { const d = f.contentDocument; reason = d && d.body && d.body.childElementCount ? 'Arena opens in a frame, but the script does not start in it (check the userscript manager runs scripts in frames)' : 'Arena refused to draw in a frame'; } catch { reason = 'the frame is not readable'; }
    }
    fin(false, reason);
  }, 25000);
}

function lockTest(id) {
  const st = { start: Date.now(), last: Date.now(), maxGap: 0, hidden: 0 };
  T.running[id] = 'running: lock the phone now, come back in a minute';
  T.onChange();
  if (id === 'lockaudio') silentAudio(true);
  const tick = setInterval(() => { const n = Date.now(); st.maxGap = Math.max(st.maxGap, n - st.last); st.last = n; }, 1000);
  const vis = () => {
    if (document.visibilityState === 'hidden') { st.hidden = Date.now(); return; }
    if (!st.hidden) return;
    const away = Date.now() - st.hidden;
    if (away < 8000) { st.hidden = 0; return; }
    setTimeout(() => {
      clearInterval(tick); removeEventListener('visibilitychange', vis); document.removeEventListener('visibilitychange', vis);
      if (id === 'lockaudio') silentAudio(false);
      const gap = Math.max(st.maxGap, Date.now() - st.last);
      const s = Math.round(gap / 1000);
      done(id, gap < 5000, gap < 5000 ? `kept running (${Math.round(away / 1000)} s away)` : `slept ${s} s of ${Math.round(away / 1000)} s away`);
    }, 1500);
  };
  document.addEventListener('visibilitychange', vis);
  setTimeout(() => { if (T.running[id]) { clearInterval(tick); document.removeEventListener('visibilitychange', vis); if (id === 'lockaudio') silentAudio(false); done(id, null, 'not finished: the phone was not locked within 10 minutes'); } }, 600e3);
}

function tabTest() {
  const key = 'probe:tab:' + Date.now();
  T.running.tab = 'second tab ticking: come back here after a minute';
  T.onChange();
  kvSet('probe:tab', key).catch(() => {});
  window.open(location.origin + '/?dctab=' + encodeURIComponent(key), '_blank');
  const back = async () => {
    if (document.visibilityState !== 'visible') return;
    await new Promise((r) => setTimeout(r, 1500));
    const ticks = (await kvGet(key).catch(() => null)) || [];
    if (ticks.length < 3) return; // the tab is still starting, or this is the moment the tab opened
    document.removeEventListener('visibilitychange', back);
    let gap = 0; for (let i = 1; i < ticks.length; i++) gap = Math.max(gap, ticks[i].t - ticks[i - 1].t);
    const tail = Date.now() - ticks[ticks.length - 1].t; // it stops ticking once it is hidden and asleep
    const slept = Math.max(gap, tail > 125e3 ? 0 : tail);
    done('tab', slept < 6000, slept < 6000 ? 'kept running while hidden' : `slept while hidden (${Math.round(slept / 1000)} s without a tick)`);
  };
  document.addEventListener('visibilitychange', back);
}

/** In the probe tab: tick into the shared store for two minutes, then close. */
export function runTabProbe(key) {
  const ticks = []; const t0 = Date.now();
  const iv = setInterval(() => { ticks.push({ t: Date.now(), v: document.visibilityState === 'visible' }); kvSet(key, ticks).catch(() => {}); if (Date.now() - t0 > 120e3) { clearInterval(iv); try { window.close(); } catch {} } }, 2000);
  document.body.append(h('div', { style: { position: 'fixed', inset: '0', background: '#0D1015', color: '#E7ECF2', display: 'grid', placeItems: 'center', font: '16px -apple-system, system-ui', zIndex: 2147483647, padding: '24px', textAlign: 'center' } }, 'Decomp workspace check: this tab ticks for two minutes. Go back to the first tab now.'));
}
