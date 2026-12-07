// More → Profiler: record for a while (or from the next page load), then read where the time went, copy the
// summary for Claude, or save the full trace (opens in ui.perfetto.dev).
import { h, makeHost } from './ui.js';
import { P, start, armBoot, summaryText, traceJSON, showPill } from './profiler.js';

const head = (title, sub) => h('div.x-head', h('div.x-grow', h('div.x-title', title), sub ? h('div.x-sub', sub) : null));
const card = (...kids) => h('div.x-card', ...kids);
const sec = (title) => h('div.x-sec', h('h4', title));
const row = (k, v, tone) => h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', fontSize: '13px', padding: '4px 0', gap: '8px' } }, h('span.t-muted', k), h('span', { style: tone ? { color: tone } : {} }, v));

let secs = 30;

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function profilerScreen(env) {
  P.onChange = () => env.redraw();
  const begin = (s) => { start(s, { version: env.version, where: location.pathname, sheet: 'closed while recording' }); showPill(h, makeHost, () => env.redraw()); env.closeSheet(); env.toast(`Recording${s ? ' for ' + s + ' s' : ''}. Use the app as usual; tap the red pill to stop.`); };
  const out = [head('Profiler', 'Record what the page spends its time on')];

  out.push(card(
    sec('Record'),
    h('div.x-m12', { style: { margin: '0 0 8px' } }, 'Records our script’s work, every stall of the page (and whether it was us or Arena), the page size and Arena’s requests. The panel closes when recording starts; do whatever feels slow (open DC again if the panel itself is slow), then tap the red pill.'),
    h('div.x-row', { style: { gap: '6px', flexWrap: 'wrap' } },
      [15, 30, 60, 120].map((s) => h('button.x-btn.sm' + (secs === s ? '.on' : ''), { style: secs === s ? { borderColor: 'var(--teal)' } : {}, onclick: () => { secs = s; env.redraw(); } }, s + ' s')),
      h('button.x-btn.sm', { style: { background: 'var(--red)', color: '#fff' }, onclick: () => begin(secs) }, P.on ? 'Recording…' : 'Record ' + secs + ' s'),
      h('button.x-btn.sm', { onclick: () => begin(0) }, 'Record until I stop')),
    h('div.x-row', { style: { marginTop: '8px' } },
      h('button.x-btn.sm', { onclick: () => { armBoot(secs); env.toast(`The next page load records its first ${secs} s. Reloading…`); setTimeout(() => location.reload(), 800); } }, `Reload and record the first ${secs} s`)),
  ));

  const s = P.last;
  if (!s) { out.push(card(h('div.x-t2', 'No recording yet.'))); return out; }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
  out.push(card(
    sec(`Last recording · ${s.seconds} s${s.meta.fromLoad ? ' from page load' : ''}`),
    row('Frames per second', s.fps ?? 'not measured (page hidden?)', s.fps != null && s.fps < 40 ? 'var(--amber)' : null),
    row('Slow frames (over 34 ms)', `${s.slowFrames} · longest ${s.longestFrameMs} ms`),
    row('Stalls of 100 ms or more', `${s.stalls} · ${s.stallMs} ms`, s.stallMs > 1000 ? 'var(--red)' : null),
    row('… of which our script', `${s.stallOursMs} ms (${pct(s.stallOursMs, s.stallMs)})`),
    row('… of which not us (Arena, Safari)', `${s.stallNotOursMs} ms (${pct(s.stallNotOursMs, s.stallMs)})`),
    row('Our script busy overall', `${s.oursMs} ms · ${s.oursPct}% of the time`),
    row('Page', `${s.page.domNodes} nodes (ours ${s.page.ourNodes}) · ${s.page.mutationsPerSec} changes/s`),
    s.meta.bootMs != null ? row('Start-up (to the first scan)', `${s.meta.bootMs} ms`) : null,
    h('div.x-row', { style: { marginTop: '10px', gap: '6px' } },
      h('button.x-btn.sm', { onclick: () => { const t = summaryText(s); navigator.clipboard?.writeText(t).then(() => env.toast('Copied. Paste it to Claude.'), () => download('dc-profile.txt', t, 'text/plain')); } }, 'Copy summary'),
      h('button.x-btn.sm', { onclick: () => download(`dc-profile-${s.when.slice(0, 19).replace(/[:T]/g, '-')}.json`, traceJSON(), 'application/json') }, 'Save full trace')),
  ));

  if (s.worstStalls.length) out.push(card(sec('Worst stalls'), s.worstStalls.map((x) => h('div', { style: { padding: '5px 0', borderBottom: '1px solid var(--line)' } },
    h('div.x-row', h('span.x-mono', { style: { fontSize: '13px' } }, `${x.ms} ms`), h('span.x-m12', `at ${x.at} s`), h('span.x-grow'), h('span.x-m12', x.oursMs ? `ours ${x.oursMs} ms` : 'not us')),
    x.top.length ? h('div.x-m12', x.top.join(' · ')) : null,
    x.during.length ? h('div.x-m12', 'while ' + x.during.join(', ') + ' ran') : null))));

  if (s.spans.length) out.push(card(sec('Where our time went (self time)'),
    s.spans.slice(0, 20).map((x) => h('div', { style: { padding: '4px 0', borderBottom: '1px solid var(--line)' } },
      h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px', wordBreak: 'break-all' } }, x.name), h('span.x-mono', { style: { fontSize: '12px' } }, x.selfMs + ' ms')),
      h('div.x-m12', `${x.calls} calls · avg ${x.avgMs} ms · max ${x.maxMs} ms`)))));

  const c = Object.entries(s.counts).filter(([k]) => k !== 'frames');
  if (c.length) out.push(card(sec('Counts'), c.map(([k, v]) => row(k, `${v} · ${(v / Math.max(s.seconds, 1)).toFixed(1)}/s`))));
  return out;
}
