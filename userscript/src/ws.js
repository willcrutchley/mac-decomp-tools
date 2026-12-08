// The workspace, built to the "Boundless decomp workspace" design canvas: Home (status, coverage by subsystem,
// next up, findings), Activity (review), Code (architecture, runtime, files, function page), Types (class page
// with inheritance, layout and vtable), ECS (components, systems, matrix), Network (messages, flows, states),
// and More (formats with Kaitai, game data, GUI layouts, render, console catalogue, assets).
import { h } from './ui.js';
import { KINDS, typeLayout, typeHeader, typeDeps, typeHeaderPath } from './kb/model.js';
import { ecsMatrix } from './kb/catalogue.js';
import { threadEntries } from './threadmap.js';
import { inlineNamesOf } from './inlinestrings.js';
import { renderTargetOwners } from './rendermap.js';
import { loadCompiler, compileKsy } from './kb/kaitai.js';
import { sampleLabel } from './kb/samples.js';
import { formatBoard } from './formatview.js';
import { decodeTable, decoded, rowsOf, inferSchema, fieldNote, layoutModel, layoutKind } from './kb/gamedata.js';

// ---------------------------------------------------------------- design tokens (from the canvas)
export const WS_CSS = `
.ws{--bg:#0D1015;--card:#151A21;--line:#262E39;--raised:#1C232C;--fg:#E7ECF2;--text2:#C9D2DC;--muted:#95A1AF;--dim:#4A5565;--teal:#43C6AC;--teal-ink:#08201B;--amber:#F2A541;--amber2:#F7C27A;--amber-ink:#1A1206;--red:#F28B82;--blue:#7FB3FF;--sunk:#11151B;
 --mono:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,monospace;background:var(--bg);color:var(--fg);font-family:Inter,-apple-system,system-ui,sans-serif;
 --soft:#1C232C;--accent:#43C6AC;--ok:#43C6AC;--bad:#F28B82;--warn:#F2A541}
.ws .wsbar{display:flex;align-items:center;gap:8px;padding:10px 18px 0}
.ws .body{padding:8px 16px 16px}
.ws .bnav{background:var(--bg);border-top:1px solid var(--line)}
.ws .bnav button{color:var(--muted)}.ws .bnav button.on{color:var(--amber)}
.ws .wsclassic .card{background:var(--card);border-color:var(--line)}
.ws .wsclassic button{background:var(--raised);border-color:var(--line);color:var(--fg)}
.ws .wsclassic button.primary{background:var(--amber);color:var(--amber-ink)}
.ws .wsclassic button.ghost{background:none;color:var(--teal)}
.ws .wsclassic .section h3{color:var(--muted)}
.ws .x-head{display:flex;align-items:center;gap:12px;padding:6px 4px 12px}
.ws .x-title{font-size:22px;font-weight:700;letter-spacing:-.01em;line-height:1.2;overflow-wrap:anywhere;word-break:normal}
.ws .x-sub{font:12px var(--mono);color:var(--muted);margin-top:2px;word-break:break-word}
.ws .x-icon{width:44px;height:44px;border-radius:12px;background:var(--card);border:1px solid var(--line);display:grid;place-items:center;color:var(--fg);font-size:18px;flex:none}
.ws .x-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;margin:0 0 14px}
.ws .x-card.tight{padding:12px 14px;gap:6px;margin-bottom:10px}
.ws .x-sec{display:flex;align-items:baseline;gap:8px;margin:4px 0 10px}
.ws .x-sec h4{margin:0;font-size:15px;font-weight:600;flex:1}
.ws .x-chip{font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:2px 6px;white-space:nowrap}
.ws .x-link{font-size:12px;color:var(--teal);background:none;border:0;padding:0}
.ws .x-mono{font-family:var(--mono)}
.ws .x-m12{font:12px/1.45 var(--mono);color:var(--muted)}
.ws .x-m13{font:13px/1.45 var(--mono)}
.ws .x-t2{color:var(--text2);font-size:12px;line-height:1.45}
.ws .x-btn{flex:1;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--raised);color:var(--fg);font-size:14px;font-weight:600;padding:0 12px}
.ws .x-btn.amber{background:var(--amber);color:var(--amber-ink);border:0}
.ws .x-btn.teal{background:var(--teal);color:var(--teal-ink);border:0}
.ws .x-btn.sm{height:40px;border-radius:10px;font-size:13px}
.ws .x-row{display:flex;gap:8px;align-items:center}
.ws .x-grow{flex:1;min-width:0}
.ws .x-seg{display:grid;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:3px;margin:0 0 14px}
.ws .x-seg button{height:38px;border:0;border-radius:9px;background:transparent;color:var(--muted);font-size:13px;font-weight:600}
.ws .x-seg button.on{background:var(--line);color:var(--fg)}
.ws .x-bar{height:8px;border-radius:4px;background:var(--raised);overflow:hidden}.ws .x-bar>i{display:block;height:8px;border-radius:4px;background:var(--teal)}
.ws .x-tag{font:600 11px var(--mono);border-radius:6px;padding:2px 6px;background:var(--raised);color:var(--muted);white-space:nowrap}
.ws .t-teal{color:var(--teal)}.ws .t-amber{color:var(--amber)}.ws .t-red{color:var(--red)}.ws .t-blue{color:var(--blue)}.ws .t-muted{color:var(--muted)}.ws .t-dim{color:var(--dim)}
.ws .x-list>button{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:10px 2px;color:var(--fg)}
.ws .x-list>button:last-child{border-bottom:0}
.ws input[type=search],.ws input[type=text],.ws textarea{background:var(--sunk);border:1px solid var(--line);color:var(--fg);border-radius:12px;height:44px;padding:0 12px;width:100%;font-size:14px}
.ws textarea{height:auto;min-height:260px;padding:10px 12px;font:12.5px/1.45 var(--mono)}
.ws pre{background:var(--sunk);border:1px solid var(--line);color:var(--text2);border-radius:12px;padding:10px 12px;font:12px/1.5 var(--mono);overflow:auto;max-height:60vh;margin:0}
.ws .x-matrix td,.ws .x-matrix th{border:1px solid var(--line);font:11px var(--mono);padding:3px 5px;text-align:center}
.ws .x-matrix th{color:var(--muted);font-weight:500}
.ws .x-matrix td.l{text-align:left;color:var(--text2);white-space:nowrap;position:sticky;left:0;background:var(--card)}
.ws .x-matrix.pills td,.ws .x-matrix.pills th{border:0;padding:2px 2px}
.ws .x-matrix.pills td.l{padding-right:8px;font:12px var(--mono);max-width:118px;overflow:hidden;text-overflow:ellipsis}
.ws .x-matrix.pills th{font:10.5px var(--mono);padding-bottom:4px}
.ws .pl{display:block;min-width:30px;height:22px;line-height:22px;border-radius:7px;font:700 11px var(--mono);background:var(--pill,rgba(128,128,128,.12));color:var(--dim)}
.ws .pl.W{background:var(--amber);color:var(--amber-ink,#1a1200)}.ws .pl.R{background:rgba(45,212,191,.2);color:var(--teal)}.ws .pl.RW{background:rgba(245,166,35,.28);color:var(--amber)}.ws .pl.U{font-size:9px}
.ws .x-matrix .w{color:var(--amber);font-weight:700}.ws .x-matrix .r{color:var(--teal);font-weight:700}.ws .x-matrix .u{color:var(--dim);font-size:8px}
.ws .x-lane{display:grid;grid-template-columns:86px minmax(0,1fr);gap:8px;align-items:center;margin:2px 0}
.ws .x-lane .blocks{position:relative;height:26px;background:#11151B;border-radius:6px}
.ws .x-lane .blk{position:absolute;top:3px;height:20px;border-radius:4px;background:#8FA3BC;font-size:10.5px;color:#0D1015;display:flex;align-items:center;padding-left:4px;box-sizing:border-box;overflow:hidden;white-space:nowrap}
.ws .x-lane .blk.work{background:var(--amber)}.ws .x-lane .blk.gpu{background:var(--teal)}
.ws .x-tree{display:flex;flex-wrap:wrap;gap:4px}
.ws .x-tree>div{border-radius:8px;padding:6px 8px;font-size:11px;color:var(--fg);overflow:hidden;min-width:56px}
`;

// ---------------------------------------------------------------- small parts
const fmt = (n) => Number(n || 0).toLocaleString('en');
const mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(0) + ' KB' : n + ' B');
const hex = (n) => '0x' + Number(n).toString(16).toUpperCase();
const short = (n) => String(n || '').split('::').pop();
const ago = (t) => { const d = Date.now() - t; return d < 60e3 ? 'now' : d < 3600e3 ? Math.round(d / 60e3) + ' min' : d < 86400e3 ? Math.round(d / 3600e3) + ' h' : new Date(t).toLocaleDateString('en-GB'); };
const TONE = { verified: 't-teal', partial: 't-amber', unverified: 't-red', guess: 't-amber', observed: 't-teal' };
const head = (title, sub, right = null) => h('div.x-head', h('div.x-grow', h('div.x-title', { style: String(title).length > 17 ? { fontSize: '18px' } : {} }, title), sub ? h('div.x-sub', sub) : null), right);
const card = (...kids) => h('div.x-card', ...kids);
const sec = (title, right = null) => h('div.x-sec', h('h4', title), right);
const chip = (t) => h('span.x-chip', t);
const tag = (t, tone = '') => h('span.x-tag' + (tone ? '.' + tone : ''), t);
const bar = (f) => h('div.x-bar', h('i', { style: { width: Math.max(0, Math.min(100, f * 100)) + '%' } }));
function seg(env, key, opts, dflt = opts[0][0]) {
  const cur = env.tabState(key) || dflt;
  return h('div.x-seg', { style: { gridTemplateColumns: `repeat(${opts.length},minmax(0,1fr))` } }, opts.map(([id, label]) => h('button' + (cur === id ? '.on' : ''), { onclick: () => env.setTabState(key, id) }, label)));
}
const empty = (t) => h('div.x-t2', { style: { padding: '6px 0' } }, t);

// ---------------------------------------------------------------- analysis helpers (cached per target)
const SUBSYSTEMS = [
  ['ECS components', /::components::/], ['Systems', /System::|EntitySystems|EntityWorld/], ['Renderer', /renderer::|graphicsdriver|Shader|Technique|::Texture/],
  ['Data types', /datatypes::|jsonsettings::/], ['Physics', /[Pp]hysics|Cuboy|Grapple|Collision/], ['Protocol', /Protocol::|WebSocket|udp::|Http|GameDiscovery/],
  ['World and voxels', /Chunk|Planet|World|Mesh|Voxel|Lighting|Region/], ['GUI', /Screen::|::dui::|Gui|DUI/], ['Audio', /Wwise::|Audio/], ['Scripting', /Script|expression/],
];
export function subsystems(env) {
  const t = env.target(); if (!t) return [];
  if (!t._subsys) {
    const rows = SUBSYSTEMS.map(([name, re]) => ({ name, re, fns: [] }));
    for (const f of t.functions) { if (!env.isGame(f)) continue; const p = f.pretty || f.name; const r = rows.find((x) => x.re.test(p)); if (r) r.fns.push(f.name); }
    t._subsys = rows.filter((r) => r.fns.length);
  }
  const kb = env.kb; const documented = new Set();
  if (kb.ready) for (const e of kb.map.values()) { if (e.confidence === 'unverified') continue; for (const ev of e.evidence || []) if (ev.type === 'fn') documented.add(ev.ref); if (Array.isArray(e.data?.functions)) for (const fn of e.data.functions) documented.add(fn); }
  for (const [n, st] of Object.entries(env.S.project.fns || {})) if (st.status === 'matched') documented.add(n);
  return t._subsys.map((r) => ({ name: r.name, total: r.fns.length, done: r.fns.filter((n) => documented.has(n)).length })).sort((a, b) => b.total - a.total);
}

// ---------------------------------------------------------------- HOME
let taskOpen = false;
export function home(env) {
  const { S, kb } = env; const t = env.target();
  if (!t) return [head('Boundless', 'no binary loaded'), card(h('div', { style: { fontWeight: 600 } }, env.S.engineState === 'ready' ? 'Load the game binary' : 'Set up the engine'), h('div.x-t2', 'The compiler, disassembler and the game’s dylib are needed before the agent can work.'), h('div.x-row', h('button.x-btn.amber', { onclick: () => env.go('more', 'settings') }, 'Open settings')))];
  const state = S.paused ? ['Paused', 'var(--amber)'] : S.running ? ['Running', 'var(--teal)'] : ['Idle', 'var(--muted)'];
  const last = (S.project.log || []).slice(-1)[0];
  const lastLine = last ? last.cmds.map((c) => `${c.tool} ${c.args}`.trim().slice(0, 48)).join(' · ') : 'no tools run yet';
  const task = h('input', { type: 'text', placeholder: 'What should the agent do next?' });
  const subs = subsystems(env);
  const review = kb.ready ? kb.toReview().length : 0;
  const next = env.homeTodo() || [];
  const tagOf = (line) => { const m = /^(page for Objective-C class|type|file|component|message|run)\b/.exec(line); return { 'page for Objective-C class': 'OBJC', type: 'TYPE', file: 'FILE', component: 'COMP', message: 'MSG', run: 'SCAN' }[m?.[1]] || 'NEXT'; };
  const findings = kb.ready ? kb.history({ by: 'agent', limit: 6 }).filter((l) => l.after) : [];
  return [
    head('Boundless', `${env.S.project.binary?.name || 'binary'} · ${env.branch()} · ${mb(env.S.project.binary?.size || 0)}`, h('button.x-icon', { onclick: () => env.closeSheet && env.closeSheet(), title: 'Back to chat', html: '' }, (() => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); n.setAttribute('width', '20'); n.setAttribute('height', '20'); n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('fill', 'none'); n.setAttribute('stroke', 'currentColor'); n.setAttribute('stroke-width', '1.8'); n.setAttribute('stroke-linecap', 'round'); n.setAttribute('stroke-linejoin', 'round'); const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', 'M4 5h16v11H8l-4 4z'); n.appendChild(pa); return n; })())),
    card(
      h('div.x-row', h('span', { style: { width: '8px', height: '8px', borderRadius: '4px', background: state[1] } }), h('span', { style: { fontSize: '13px', fontWeight: 600, color: state[1] } }, state[0]), h('span', { style: { fontSize: '13px', color: 'var(--muted)' } }, `· round ${S.project.autoSteps || 0}`), h('span.x-grow'), h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, 'Arena')),
      h('div.x-m13', lastLine),
      taskOpen ? h('div.x-row', task, h('button.x-btn.amber.sm', { style: { flex: 'none' }, onclick: async () => { const v = task.value.trim(); if (!v) return; const r = await env.send(v); if (r?.ok) { taskOpen = false; env.toast('Sent to the agent.'); env.redraw(); } } }, 'Send')) : null,
      h('div.x-row', h('button.x-btn', { onclick: () => { S.paused = !S.paused; env.redrawAll(); } }, S.paused ? 'Resume' : 'Pause'), h('button.x-btn.amber', { onclick: () => { taskOpen = !taskOpen; env.redraw(); } }, taskOpen ? 'Cancel' : 'Give a task'))),
    h('div', sec('Documented, by subsystem', chip(`${fmt(subs.reduce((a, s) => a + s.total, 0))} fn`)),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '9px', marginBottom: '16px' } }, subs.map((s) => h('div', { style: { display: 'grid', gridTemplateColumns: '112px minmax(0,1fr) 64px', alignItems: 'center', gap: '10px', fontSize: '13px' } }, h('span', s.name), bar(s.total ? s.done / s.total : 0), h('span.x-m12', { style: { textAlign: 'right' } }, `${fmt(s.total)} fn`)))),
      !kb.ready || !kb.list('component').length ? h('button.x-btn.sm', { style: { width: '100%', marginBottom: '14px' }, onclick: () => env.buildCatalogues() }, 'Build catalogues from the binary') : null),
    h('div', sec('Next up'), next.length ? next.map((x) => h('div.x-card.tight', h('div.x-row', h('span.x-mono', { style: { fontSize: '11px', color: 'var(--amber)', width: '42px' } }, tagOf(x)), h('span', { style: { fontSize: '13px', lineHeight: 1.4 } }, x.replace(/ → .*$/, ''))))) : empty('Working it out…')),
    h('div', { style: { marginTop: '6px' } }, sec('Recent findings', h('button.x-link', { onclick: () => env.go('home', 'activity') }, `All activity${review ? ` · ${review} to review` : ''}`)),
      findings.length ? findings.map((l) => h('div.x-row', { style: { margin: '6px 0', fontSize: '13px' } }, tag(l.after.confidence === 'verified' ? 'Verified' : (l.after.data?.fields || []).some((f) => f.guess) || l.after.confidence === 'partial' ? 'Guess' : 'Claim', l.after.confidence === 'verified' ? 't-teal' : 't-amber'), h('span.x-grow', { style: { cursor: 'pointer' }, onclick: () => env.openEntity(l.id) }, findingText(l)))) : empty('Nothing yet: the agent’s findings appear here as it records them.')),
  ];
}
function findingText(l) {
  const e = l.after; const k = KINDS[e.kind]?.label || e.kind;
  const w = (e.warnings || [])[0];
  return `${k} ${short(e.name)}${l.note ? ' — ' + l.note : w ? ' — open: ' + w.slice(0, 60) : ''}`;
}

// ---------------------------------------------------------------- ACTIVITY
/** Runs of writes that say the same thing (the same note once numbers are removed) show as one row: 75 ids from one table is one finding. */
function groupRows(rows) {
  const norm = (n) => String(n || '').replace(/\d+/g, '#');
  const runs = [];
  for (const l of rows) {
    const e = l.after || l.before; const key = e && !l.rejected && l.note ? e.kind + '|' + norm(l.note) : null;
    const prev = runs[runs.length - 1];
    if (key && prev && prev.key === key) prev.rows.push(l); else runs.push({ key, rows: [l] });
  }
  return runs.flatMap((r) => (r.key && r.rows.length >= 3 ? [{ group: true, rows: r.rows, note: String(r.rows[0].note).replace(/^id \d+ from/, 'ids from') }] : r.rows));
}
export function activity(env) {
  const { kb } = env; if (!kb.ready) return [empty('Loading…')];
  const mode = env.tabState('activity') || 'all';
  let rows;
  if (mode === 'rejected') rows = kb.rejectedLog(100);
  else if (mode === 'review') rows = kb.toReview().slice().reverse();
  else rows = [...kb.history({ by: 'agent', limit: 120 }), ...kb.rejectedLog(40)].sort((a, b) => b.seq - a.seq).slice(0, 120);
  const cmdOf = (l) => l.cmd || (l.after || l.before ? ({ type: 'type set', format: 'ksy set', page: 'doc set' }[(l.after || l.before).kind] || 'kb set') : 'kb');
  return [
    head('Agent activity', `${kb.toReview().length} to review · ${kb.rejectedLog(1000).length} rejected`),
    seg(env, 'activity', [['all', 'All'], ['review', 'To review'], ['rejected', 'Rejected']]),
    rows.length ? groupRows(rows).map((l) => {
      if (l.group) return h('div.x-card.tight', h('div.x-row', h('span.x-mono', { style: { fontSize: '12px', color: 'var(--amber)' } }, cmdOf(l.rows[0])), h('span.x-grow'), h('span.t-teal', { style: { fontSize: '12px' } }, 'verified'), h('span.x-m12', ago(l.rows[0].at))), h('div', { style: { fontSize: '14px', fontWeight: 600 } }, `${l.rows.length} ${KINDS[(l.rows[0].after || l.rows[0].before).kind]?.label?.toLowerCase() || 'entries'}s: ${l.note}`), h('div.x-t2', l.rows.slice(0, 6).map((r) => (r.after || r.before).name).join(', ') + (l.rows.length > 6 ? ', …' : '')));
      const status = l.rejected ? ['failed check', 't-red'] : l.reverted ? ['reverted', 't-muted'] : !l.after ? ['removed', 't-muted'] : l.reviewed ? ['approved', 't-teal'] : l.after.confidence === 'verified' ? ['verified', 't-teal'] : ['needs review', 't-amber'];
      const e = l.after || l.before;
      const title = l.rejected ? l.cmd : `${KINDS[e?.kind]?.label || ''} ${e?.name || l.id}`;
      const changed = l.after && l.before ? Object.keys(l.after.data || {}).filter((k) => JSON.stringify(l.after.data[k]) !== JSON.stringify(l.before.data?.[k])) : [];
      const desc = l.rejected ? l.note : l.note || (changed.length ? 'changed ' + changed.join(', ') : l.before ? 'updated' : 'new entry') + ((l.after?.warnings || []).length ? ' · open: ' + l.after.warnings[0] : '');
      const canAct = !l.rejected && !l.reverted && l.after && !l.reviewed && status[0] === 'needs review';
      return h('div.x-card.tight',
        h('div.x-row', h('span.x-mono', { style: { fontSize: '12px', color: 'var(--amber)' } }, cmdOf(l)), h('span.x-grow'), h('span', { class: status[1], style: { fontSize: '12px' } }, status[0]), h('span.x-m12', ago(l.at))),
        h('div', { style: { fontSize: '14px', fontWeight: 600, cursor: e && !l.rejected ? 'pointer' : 'default', wordBreak: 'break-word' }, onclick: () => e && !l.rejected && kb.get(l.id) && env.openEntity(l.id) }, title),
        h('div.x-t2', desc),
        canAct ? h('div.x-row', { style: { marginTop: '6px' } }, h('button.x-btn.sm', { onclick: async () => { await kb.revert(l.seq); env.toast('Reverted.'); } }, 'Revert'), h('button.x-btn.sm.teal', { onclick: () => kb.approve(l.seq) }, 'Approve')) : null);
    }) : empty(mode === 'review' ? 'Nothing waiting for review.' : mode === 'rejected' ? 'No rejected writes.' : 'No agent activity yet.'),
  ];
}

// ---------------------------------------------------------------- CODE
export function code(env) {
  const t = env.target(); if (!t) return home(env);
  const tab = env.tabState('code') || 'arch';
  const files = env.kb.ready ? env.kb.list('file') : [];
  return [head('Code', `${fmt(files.length)} source files · ${fmt(t.functions.length)} functions`), seg(env, 'code', [['arch', 'Architecture'], ['runtime', 'Runtime'], ['files', 'Files']]),
    ...(tab === 'runtime' ? runtime(env) : tab === 'files' ? filesView(env, files) : architecture(env, files))];
}
function architecture(env, files) {
  const t = env.target();
  if (!t._bySize) {
    const groups = new Map();
    for (const f of t.functions) { const lib = env.libOf(f); const key = !lib ? 'Game code' : lib === 'std' ? 'libc++ (std)' : lib === 'runtime' ? 'Compiler' : env.libName(lib); const g = groups.get(key) || groups.set(key, { name: key, bytes: 0, fns: 0 }).get(key); g.bytes += f.size; g.fns++; }
    const all = [...groups.values()].sort((a, b) => b.bytes - a.bytes);
    const top = all.slice(0, 5), rest = all.slice(5);
    if (rest.length) top.push({ name: `${rest.length} more libs`, bytes: rest.reduce((a, g) => a + g.bytes, 0), fns: rest.reduce((a, g) => a + g.fns, 0), rest });
    t._bySize = top;
  }
  const total = t._bySize.reduce((a, g) => a + g.bytes, 0);
  const COL = ['#2A4A43', '#2A3442', '#34404F', '#39424F', '#2A3442', '#262E39'];
  const dirs = new Map();
  for (const f of files) { const d = (f.data.dir || '').replace(/^.*?((?:native|game)\/[^/]+(?:\/[^/]+)?).*$/, '$1'); if (d && d !== f.data.dir || /^(native|game)\//.test(d)) dirs.set(d, (dirs.get(d) || 0) + (f.data.functions || 0)); }
  return [
    card(sec(`${env.S.project.binary?.name || 'binary'} by size`, chip(mb(total))),
      (() => { const W = 340, Hh = 196; const rects = squarify(t._bySize.map((g) => Math.max(g.bytes, total * 0.015)), W, Hh);
        return h('div', { style: { position: 'relative', height: Hh + 'px', borderRadius: '10px', overflow: 'hidden' } }, t._bySize.map((g, i) => { const r = rects[i]; return h('div', { style: { position: 'absolute', left: (100 * r.x) / W + '%', top: r.y + 'px', width: (100 * r.w) / W + '%', height: r.h + 'px', padding: '1.5px', boxSizing: 'border-box' } }, h('div', { style: { height: '100%', borderRadius: '7px', background: COL[i % COL.length], padding: '8px 9px', overflow: 'hidden', fontSize: '12px', fontWeight: 600 } }, g.name, h('div.x-m12', { style: { fontSize: '11px', fontWeight: 400 } }, `${mb(g.bytes)}${g.fns ? ' · ' + fmt(g.fns) + ' fn' : ''}`))); })); })()),
    card(sec('Source directories', chip(`${dirs.size}`)), dirs.size ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, [...dirs.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => h('button.x-chip', { style: { background: 'var(--raised)', color: 'var(--text2)', fontFamily: 'var(--mono)' }, onclick: () => { env.setTabState('code', 'files'); env.setTabState('codeDir', d); } }, `${d} · ${fmt(n)}`))) : empty('The source directories appear once the knowledge store has imported the source files.')),
  ];
}
/** Squarified treemap: rectangles {x,y,w,h} for `vals` (largest first) filling W×H. */
export function squarify(vals, W, H) {
  const total = vals.reduce((a, b) => a + b, 0) || 1; const out = new Array(vals.length);
  const items = vals.map((v, i) => ({ i, a: (v / total) * W * H })).sort((a, b) => b.a - a.a);
  let x = 0, y = 0, w = W, h = H;
  const worst = (row, side) => { const s = row.reduce((a, r) => a + r.a, 0); const mx = Math.max(...row.map((r) => r.a)), mn = Math.min(...row.map((r) => r.a)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  let row = [];
  const flush = () => { if (!row.length) return; const s = row.reduce((a, r) => a + r.a, 0); if (w >= h) { const cw = s / h; let yy = y; for (const r of row) { const rh = r.a / cw; out[r.i] = { x, y: yy, w: cw, h: rh }; yy += rh; } x += cw; w -= cw; } else { const rh = s / w; let xx = x; for (const r of row) { const rw = r.a / rh; out[r.i] = { x: xx, y, w: rw, h: rh }; xx += rw; } y += rh; h -= rh; } row = []; };
  for (const it of items) { const side = Math.min(w, h); if (!row.length || worst([...row, it], side) <= worst(row, side)) row.push(it); else { flush(); row.push(it); } }
  flush();
  return out;
}
// blocks without a position are laid end to end, equal widths, so a thread entry needs only the run names
function place(bs) {
  if (bs.every((b) => b.at != null && b.w != null)) return bs;
  const n = bs.length || 1; let x = 0;
  return bs.map((b) => { const w = b.w ?? 100 / n; const at = b.at ?? x; x = at + w; return { ...b, at, w }; });
}
function runtime(env) {
  const kb = env.kb; const t = env.target();
  const threads = kb.ready ? kb.list('thread') : [];
  const systems = kb.ready ? kb.list('system').sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9) || a.name.localeCompare(b.name)) : [];
  // lanes: documented threads first; otherwise the ones the binary names (worker pools, mesh workers, Wwise)
  let real = [];
  let lanes = threads.map((x) => ({ name: x.name, id: x.id, blocks: place((x.data.runs || []).map((r) => (typeof r === 'string' ? { label: short(r) } : { ...r, label: short(r.label || r.name || '') }))) }));
  if (!lanes.length) {
    lanes = [{ name: 'main', blocks: [{ label: 'input', at: 0, w: 12 }, { label: 'systems', at: 12, w: 30, systems: true, kind: 'work' }, { label: 'physics', at: 42, w: 10 }, { label: 'render submit', at: 52, w: 34, kind: 'gpu' }] }];
    // the other lanes are the thread entry points the binary really has (the `threads` tool): one block each, teal when it hands work back to the main run loop
    real = t.xrefs?.taken ? threadEntries(t, t.xrefs) : [];
    for (const r of real) { const own = r.short.includes('::') ? r.short.split('::')[0] : ((r.by[0] || '').replace(/^turbulenz::(boundless::)?/, '').split('::')[0] || r.short); lanes.push({ name: own === 'parallel' ? 'task pool' : own, blocks: [{ label: r.short.split('::').slice(1).join('::') || r.short, at: 0, w: 100, kind: r.does.includes('hands work back to the main run loop') ? 'gpu' : /file I\/O|LMDB|sleeps/.test(r.does.join()) ? 'work' : '', tip: r.does.join(', ') }] }); }
  }
  const open = env.tabState('runtimeSys');
  return [
    card(sec('One frame by thread', chip(threads.length ? 'documented' : 'draft order')),
      lanes.map((l) => h('div.x-lane', h('span.x-m12', { style: { cursor: l.id ? 'pointer' : 'default' }, onclick: () => l.id && env.openEntity(l.id) }, l.name), h('div.blocks', l.blocks.map((b) => h('div.blk' + (b.kind === 'work' ? '.work' : b.kind === 'gpu' ? '.gpu' : ''), { title: b.tip || '', style: { left: b.at + '%', width: b.w + '%', cursor: b.systems ? 'pointer' : 'default' }, onclick: () => b.systems && env.setTabState('runtimeSys', open ? '' : '1') }, b.label))))),
      h('div.x-t2', threads.length ? 'From the thread entries in the store.' : real.length ? `main is a draft order; the other lanes are the ${real.length} thread entry points found in the binary (teal: hands work back to the main run loop; amber: files, database or timers). Block timing is not measured.` : 'Draft. Index the binary to list its real thread entry points, or document threads with kb set thread.'),
      !threads.length && !real.length && env.indexCallers ? h('button.x-btn', { onclick: () => env.indexCallers() }, 'Find thread entry points') : null,
      h('div.x-t2', `Tap the systems block to see the ${systems.length} systems in update order.`)),
    open ? card(sec('Systems in update order'), systems.length ? h('div.x-list', systems.map((s) => h('button', { onclick: () => env.openEntity(s.id) }, h('div.x-row', h('span.x-m12', { style: { width: '36px' } }, s.data.order != null ? '#' + s.data.order : '?'), h('span.x-grow', { style: { fontSize: '13px' } }, s.name), h('span.x-m12', s.data.thread || ''))))) : empty('Build the catalogues first (Home).')) : null,
  ];
}
function filesView(env, files) {
  const q = (env.tabState('codeQ') || '').trim(); const dir = env.tabState('codeDir') || '';
  const input = h('input', { type: 'search', placeholder: 'Search files and functions', value: q, onkeydown: (e) => { if (e.key === 'Enter') env.setTabState('codeQ', e.target.value); } });
  let fl = files; if (dir) fl = fl.filter((f) => (f.data.dir || '').includes(dir)); if (q) { let re; try { re = new RegExp(q, 'i'); } catch { re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } fl = fl.filter((f) => re.test(f.name) || re.test(f.data.dir || '')); }
  const fns = q ? env.target().find(q, 200).filter((f) => env.isGame(f)).slice(0, 40) : [];
  return [h('div', { style: { marginBottom: '12px' } }, input), dir ? h('div.x-row', { style: { marginBottom: '8px' } }, chip(dir), h('button.x-link', { onclick: () => env.setTabState('codeDir', '') }, 'clear')) : null,
    fns.length ? card(sec('Functions', chip(String(fns.length))), h('div.x-list', fns.map((f) => fnRow(env, f)))) : null,
    card(sec('Source files', chip(String(fl.length))), h('div.x-list', fl.sort((a, b) => (b.data.functions || 0) - (a.data.functions || 0)).slice(0, 200).map((f) => h('button', { onclick: () => env.openEntity(f.id) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px' } }, f.name), h('span.x-m12', `${fmt(f.data.functions || 0)} fn`)), f.data.dir ? h('div.x-m12', { style: { fontSize: '11px' } }, f.data.dir) : null))))];
}
function fnRow(env, f) {
  const s = env.S.project.fns[f.name];
  return h('button', { onclick: () => env.openFunction(f.name) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px', wordBreak: 'break-all' } }, f.pretty || f.name), s?.status === 'matched' ? tag('matched', 't-teal') : s?.status ? tag(Math.round((s.best || 0) * 100) + '%', 't-amber') : null), h('div.x-m12', { style: { fontSize: '11px' } }, `${hex(f.addr)} · ${f.size} B`));
}

/** Function page: Graph · Disassembly · Match. */
export function functionPage(env, name) {
  const t = env.target(); const f = t.fnByName.get(name) || t.find(name, 1)[0];
  if (!f) return [empty('No such function.')];
  const p = f.pretty || f.name; const m = /^(.*)::([^:(]+\(.*)$/.exec(p.replace(/\(.*$/, (x) => x));
  const scope = m ? m[1] : ''; const method = m ? m[2] : p;
  const st = env.S.project.fns[f.name] || {};
  const slot = env.vtableSlotOf(f.name);
  const tab = env.tabState('fn') || 'graph';
  const status = st.status === 'matched' ? tag('matched', 't-teal') : st.status ? tag(`best ${Math.round((st.best || 0) * 100)}%`, 't-amber') : tag('not matched yet', 't-muted');
  let body;
  if (tab === 'dis') body = [h('pre', t.disasm(f).slice(0, 800).map((i) => `${('+' + i.off.toString(16)).padStart(6)}  ${i.text}`).join('\n'))];
  else if (tab === 'match') body = [card(h('div.x-row', status, h('span.x-grow'), h('button.x-btn.sm.amber', { style: { flex: 'none' }, onclick: () => env.send(`Next target: \`${p}\` (mangled \`${f.name}\`, ${f.size} bytes at ${hex(f.addr)}). Document what it does in the store and write matching source to the code standard.`).then((r) => r?.ok && env.toast('Sent to the agent.')) }, 'Ask the agent')), st.note ? h('div.x-t2', st.note) : null), st.source ? h('pre', st.source) : empty('No source yet.')];
  else {
    const callers = env.callersOf(f);
    const taken = env.takenBy ? env.takenBy(f) : [];
    const callees = t.callees(f);
    body = [
      card(sec('Called by', chip(callers ? String(callers.length + taken.length) : taken.length ? String(taken.length) : '?')),
        slot != null && (!callers || !callers.length) && !taken.length ? h('div.x-t2', `vtable slot ${slot}: virtual, no direct callers`) : null,
        callers && callers.length ? h('div.x-list', callers.slice(0, 40).map((c) => fnRow(env, c))) : !callers ? h('button.x-btn.sm', { onclick: () => env.indexCallers() }, 'Index callers (once, takes a while)') : null,
        taken.length ? h('div', h('div.x-t2', { style: { margin: '4px 0' } }, 'Address taken by (called through a pointer: a registered handler, a table, a callback)'), h('div.x-list', taken.slice(0, 12).map((c) => fnRow(env, c)))) : null),
      card(sec('Calls', chip(String(callees.length))), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', borderLeft: '1px solid var(--line)', paddingLeft: '10px', marginLeft: '6px' } }, callees.slice(0, 60).map((c) => { const g = t.fnByName.get(c.name); const nm = t.pretty(c.name).replace(/\(.*$/, '').replace(/^turbulenz::boundless::/, ''); return h('button.x-chip', { title: t.pretty(c.name), style: { background: 'var(--raised)', color: g ? 'var(--text2)' : 'var(--muted)', fontFamily: 'var(--mono)', padding: '6px 9px', fontSize: '12px', textAlign: 'left', wordBreak: 'break-all' }, onclick: () => g && env.openFunction(g.name) }, nm + (c.n > 1 ? ` ×${c.n}` : '')); }))),
    ];
  }
  return [
    h('div', { style: { padding: '0 4px 12px' } }, scope ? h('button.x-link', { onclick: () => env.openClass(scope) }, short(scope)) : null, h('div.x-title', { style: { fontSize: '18px', fontFamily: 'var(--mono)' } }, (scope ? short(scope) + '::' : '') + method)),
    h('div.x-row', { style: { flexWrap: 'wrap', marginBottom: '12px' } }, chip(hex(f.addr)), chip(`${f.size} bytes`), slot != null ? chip(`vtable slot ${slot}`) : null, status),
    seg(env, 'fn', [['graph', 'Graph'], ['dis', 'Disassembly'], ['match', 'Match']]), ...body];
}

// ---------------------------------------------------------------- TYPES
export function types(env) {
  const tab = env.tabState('types') || 'doc';
  return [head('Types', 'classes, structs, enums'), seg(env, 'types', [['doc', 'Documented'], ['classes', 'Classes'], ['ecs', 'ECS']]),
    ...(tab === 'ecs' ? ecs(env) : tab === 'classes' ? env.classesTab() : documentedTypes(env))];
}
function documentedTypes(env) {
  const ts = env.kb.ready ? env.kb.list('type').sort((a, b) => b.updated - a.updated) : [];
  const q = env.tabState('typeQ') || '';
  const input = h('input', { type: 'search', placeholder: 'Open any class from the binary, e.g. ExchangeScreen', value: q, onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) env.openClass(e.target.value.trim()); } });
  return [h('div', { style: { marginBottom: '12px' } }, input), card(sec('Documented types', chip(String(ts.length))), ts.length ? h('div.x-list', ts.map((e) => h('button', { onclick: () => env.openClass(e.name) }, h('div.x-row', h('span.x-grow', { style: { fontSize: '14px' } }, short(e.name)), tag(e.confidence, TONE[e.confidence])), h('div.x-m12', { style: { fontSize: '11px' } }, `${e.data.lang === 'objc' ? 'Objective-C ' : ''}${e.data.kind || ''}${e.data.size ? ' · ' + e.data.size + ' B' : ''} · ${(e.data.fields || []).length} fields`)))) : empty('None yet. Search a class above, or the agent documents them with type set.'))];
}

/** Class page: inheritance, layout by owner, fields, vtable (store entry merged with what the binary shows). */
export function classPage(env, name) {
  const kb = env.kb; const e = kb.ready ? (kb.resolve(name, 'type')) : null;
  const db = env.classDB(); // null while it is being built
  let c = null; try { c = db ? db.resolve(e?.name || name) : null; } catch { c = null; }
  const full = e?.name || c?.name || name;
  const d = e?.data || {};
  const bases = d.bases?.length ? d.bases : (c ? c.bases.map((b) => ({ name: b.name, offset: b.offset || 0 })) : []);
  const chain = []; { let cur = c; const seen = new Set(); while (cur && cur.bases.length && chain.length < 6) { const b = cur.bases[0].name; if (seen.has(b)) break; seen.add(b); chain.unshift(b); cur = db.classes.get(b); } if (!c) chain.push(...bases.map((b) => b.name)); }
  const derived = d.derived?.length ? d.derived : c ? c.derived : [];
  const slots = d.vtable?.length ? d.vtable : c && db ? db.slots(c).map((x) => ({ slot: x.i, name: x.text, owner: x.owner })) : [];
  const observed = d.observed || (c && db ? db.fields(c).map((a) => ({ off: a.off, size: Math.max(0, ...a.sizes), r: a.reads, w: a.writes, vptr: a.vptr })) : []);
  const polymorphic = slots.length > 0 || c?.polymorphic;
  const fields = d.fields || [];
  const size = d.size || (observed.length ? Math.max(...observed.map((o) => o.off + (o.size || 1))) : 0);
  const fileName = env.fileOfClass(full);
  // layout segments: vptr, each base's part (size from its own documented entry), own fields, unknown tail
  const segs = []; let at = 0;
  if (polymorphic && !(d.lang === 'objc')) { segs.push({ label: 'vptr', from: 0, to: 8, tone: '#39424F' }); at = 8; }
  if (d.lang === 'objc' && d.start) { segs.push({ label: short(bases[0]?.name || 'super'), from: 0, to: d.start, tone: '#34404F' }); at = d.start; }
  for (const b of chain.slice().reverse().slice(0, 2).reverse()) { const be = kb.ready ? kb.resolve(b, 'type') : null; const bc = db && db.classes.get(b); let end = be?.data?.size || 0; if (!end && bc) { try { end = Math.max(0, ...db.fields(bc).filter((a) => !a.vptr).map((a) => a.off + Math.max(1, ...a.sizes))); } catch { end = 0; } end = Math.ceil(end / 8) * 8; } if (end > at) { segs.push({ label: short(b), from: at, to: end, tone: '#2A3442' }); at = end; } }
  { const b0 = bases[0]?.name; const firstOwn = fields.length ? Math.min(...fields.map((f) => f.off)) : 0; if (b0 && d.lang !== 'objc' && chain.length && !segs.some((g) => g.label === short(chain[chain.length - 1])) && firstOwn > at) { segs.push({ label: short(chain[chain.length - 1]) + '?', from: at, to: firstOwn, tone: '#2A3442' }); at = firstOwn; } }
  const ownEnd = Math.max(at, ...fields.map((f) => f.off + (f.size || 0)));
  if (ownEnd > at) segs.push({ label: 'own', from: at, to: ownEnd, tone: '#2A4A43' });
  if (size > ownEnd) segs.push({ label: '?', from: ownEnd, to: size, tone: '#1C232C' });
  const total = Math.max(size, ownEnd, 8);
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((q) => Math.round((total * q) / 8) * 8))];
  const isObserved = (f) => observed.some((o) => o.off >= f.off && o.off < f.off + (f.size || 1));
  const gaps = typeLayout({ fields, size: total }).filter((s) => !s.field && s.size >= 16 && !observed.some((o) => o.off >= s.off && o.off < s.off + s.size));
  const unexplained = observed.filter((o) => !o.vptr && !(o.off === 0 && polymorphic) && !fields.some((f) => o.off >= f.off && o.off < f.off + (f.size || 1)));
  const showAll = env.tabState('vtAll') === '1'; const fAll = env.tabState('fAll') === '1'; const FL = fAll ? 400 : 8;
  return [
    head(short(full), null),
    h('div.x-row', { style: { flexWrap: 'wrap', margin: '-6px 0 14px' } }, chip(d.lang === 'objc' ? 'Objective-C class' : d.kind || (polymorphic ? 'class' : 'struct')), fileName ? chip(fileName) : null, slots.length ? tag('vtable from binary', 't-teal') : null, e ? tag(e.confidence, TONE[e.confidence]) : null, !db && !e ? chip('building class model…') : null),
    card(sec('Inheritance'), h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
      (() => {
        const pb = chain.length ? db?.classes.get(chain[chain.length - 1]) : null; const sibs = pb ? (pb.derived || []).filter((n) => n !== full).slice(0, 3) : [];
        const box = (x, i) => h('div', { style: { marginLeft: x.me || !x.sib ? i * 12 + 'px' : 0, padding: '7px 10px', borderRadius: '9px', border: (x.me ? '1.5px solid var(--amber)' : '1px solid var(--line)'), background: x.me ? 'var(--raised)' : 'transparent', fontSize: '13px', cursor: x.me ? 'default' : 'pointer', alignSelf: 'flex-start' }, onclick: () => !x.me && env.openClass(x.n) }, short(x.n));
        return [...chain.map((b, i) => box({ n: b, me: false }, i)), h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginLeft: chain.length * 12 + 'px', borderLeft: chain.length ? '1px solid var(--line)' : 'none', paddingLeft: chain.length ? '12px' : 0, marginTop: '-2px' } }, box({ n: full, me: true }, 0), ...sibs.map((n) => box({ n, me: false, sib: true }, 0)))];
      })(),
      derived.slice(0, 6).map((n) => h('div', { style: { marginLeft: (chain.length + 1) * 12 + 'px', padding: '6px 10px', borderRadius: '9px', border: '1px dashed var(--line)', fontSize: '12px', color: 'var(--muted)', cursor: 'pointer' }, onclick: () => env.openClass(n) }, short(n))),
      derived.length > 6 ? h('div.x-m12', { style: { marginLeft: (chain.length + 1) * 12 + 'px' } }, `+${derived.length - 6} more derived`) : null)),
    card(sec('Layout', chip(size ? `${size} bytes` : 'size unknown')),
      h('div', { style: { position: 'relative' } },
        h('div', { style: { display: 'flex', height: '26px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--line)' } }, segs.map((s) => h('div', { style: { flex: `${Math.max((s.to - s.from) / total, 0.04)} 1 0`, background: s.tone, fontSize: '10.5px', color: 'var(--text2)', padding: '5px 4px', overflow: 'hidden', whiteSpace: 'nowrap', borderRight: '1px solid var(--bg)' } }, s.label))),
        // where the code reads and writes, as marks under the bar (amber where no field explains the access)
        h('div', { style: { position: 'relative', height: '6px', marginTop: '3px' } }, observed.filter((o) => !o.vptr).map((o) => h('i', { style: { position: 'absolute', left: Math.min(99, (100 * o.off) / total) + '%', width: Math.min(100 - Math.min(99, (100 * o.off) / total), Math.max(0.6, (100 * (o.size || 1)) / total)) + '%', height: '6px', borderRadius: '2px', background: fields.some((f) => o.off >= f.off && o.off < f.off + (f.size || 1)) ? 'var(--teal)' : 'var(--amber)' } })))),
      h('div', { style: { position: 'relative', height: '14px' } }, ticks.map((x, i) => h('span.x-m12', { style: { fontSize: '10.5px', position: 'absolute', left: (100 * x) / total + '%', transform: i === 0 ? 'none' : i === ticks.length - 1 && x >= total ? 'translateX(-100%)' : 'translateX(-50%)' } }, '0x' + x.toString(16).toUpperCase().padStart(2, '0')))),
      fields.map((f) => h('div', { style: { display: 'grid', gridTemplateColumns: '58px 1fr auto', gap: '8px', alignItems: 'center', fontSize: '12.5px' } }, h('span.x-m12', hex(f.off)), h('span', { style: { wordBreak: 'break-word' } }, h('span', f.name || '?'), h('span.t-muted', ` : ${f.type || (f.size ? f.size + ' B' : '?')}`)), f.guess ? tag('guess', 't-amber') : isObserved(f) ? tag('observed', 't-teal') : tag('unseen', 't-muted'))),
      gaps.map((g) => h('div.x-m12', `${hex(g.off)}  ${g.size} bytes unread gap`)),
      unexplained.slice(0, fields.length ? Math.min(12, FL) : FL).map((o) => h('div', { style: { display: 'grid', gridTemplateColumns: '58px 1fr auto', gap: '8px', alignItems: 'center', fontSize: '12.5px' } }, h('span.x-m12', hex(o.off)), h('span.t-muted', `unk_0x${o.off.toString(16).toUpperCase()} : ${o.size ? o.size + ' B' : '?'} · ${o.r ?? 0}r ${o.w ?? 0}w`), tag('observed', 't-amber'))),
      unexplained.length > (fields.length ? Math.min(12, FL) : FL) ? h('button.x-link', { onclick: () => env.setTabState('fAll', '1') }, `Show ${unexplained.length - (fields.length ? Math.min(12, FL) : FL)} more observed accesses`) : (fAll && unexplained.length > 8 ? h('button.x-link', { onclick: () => env.setTabState('fAll', '') }, 'Show fewer') : null),
      !fields.length && !observed.length ? empty(db || e ? 'No fields documented or observed yet.' : 'Building the class model to show observed fields…') : null),
    slots.length ? card(sec(`Vtable · ${slots.length} slots`, h('button.x-link', { onclick: () => env.setTabState('vtAll', showAll ? '' : '1') }, showAll ? 'Own only' : 'All slots')),
      slots.filter((s) => showAll || ((s.owner === 'own' || s.owner === 'pure') && !/~/.test(s.name || ''))).map((s) => h('div', { style: { display: 'grid', gridTemplateColumns: '26px 1fr auto', gap: '8px', fontSize: '12.5px', alignItems: 'baseline' } }, h('span.x-m12', String(s.slot)), h('span', { style: { wordBreak: 'break-word' } }, short((s.name || '').replace(/\(.*$/, '')) + '(' + ((/\((.*)\)/.exec(s.name || '') || [])[1] ? '…' : '') + ')'), h('span.x-m12', { style: { fontSize: '11px' } }, s.owner === 'own' ? 'override' : s.owner === 'pure' ? 'pure' : short(String(s.owner || '').replace(/^inherited from /, '')))))) : null,
    e ? card(sec('Header'), h('pre', typeHeader(d, e.name, { includes: typeDeps(d, e.name, (id) => kb.resolve(id, 'type')).filter((x) => x.data.lang !== 'objc').map((x) => typeHeaderPath(x.name)) }))) : null,
    e ? h('div.x-row', h('button.x-btn.sm', { onclick: () => env.openEntity(e.id) }, 'Entry, evidence and history')) : null,
  ];
}

// ---------------------------------------------------------------- ECS
function ecs(env) {
  const kb = env.kb; if (!kb.ready) return [empty('Loading…')];
  const tab = env.tabState('ecs') || 'matrix';
  const comps = kb.list('component'), systems = kb.list('system');
  const out = [h('div.x-sub', { style: { margin: '-6px 4px 10px' } }, `${comps.length} components · ${systems.length} systems`), seg(env, 'ecs', [['comps', 'Components'], ['systems', 'Systems'], ['matrix', 'Matrix']], 'matrix')];
  if (!comps.length) return [...out, card(empty('No catalogue yet.'), h('button.x-btn.sm.amber', { onclick: () => env.buildCatalogues() }, 'Build catalogues from the binary'))];
  if (tab === 'comps') return [...out, card(h('div.x-list', comps.sort((a, b) => (b.data.systems || []).length - (a.data.systems || []).length).map((c) => h('button', { onclick: () => env.openEntity(c.id) }, h('div.x-row', h('span.x-grow', { style: { fontSize: '14px' } }, c.name), c.data.networked ? chip('net') : null, c.data.persisted ? chip('saved') : null, tag(c.confidence, TONE[c.confidence])), h('div.x-m12', { style: { fontSize: '11px' } }, `${(c.data.functions || []).length} functions · ${(c.data.systems || []).length} systems · ${(c.data.packed || []).length} packed fields`)))))];
  if (tab === 'systems') return [...out, card(h('div.x-list', systems.sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9) || a.name.localeCompare(b.name)).map((s) => h('button', { onclick: () => env.openEntity(s.id) }, h('div.x-row', h('span.x-m12', { style: { width: '36px' } }, s.data.order != null ? '#' + s.data.order : '?'), h('span.x-grow', { style: { fontSize: '13px' } }, s.name), tag(s.confidence, TONE[s.confidence])), h('div.x-m12', { style: { fontSize: '11px', marginLeft: '44px' } }, `reads ${(s.data.reads || []).length} · writes ${(s.data.writes || []).length} · touches ${(s.data.uses || []).length}`)))))];
  const { systems: rows, cols, cell } = ecsMatrix(kb);
  const q = (env.tabState('ecsQ') || '').toLowerCase();
  const rs = rows.filter((s) => !q || s.name.toLowerCase().includes(q) || (s.data.uses || []).some((c) => c.toLowerCase().includes(q)));
  // columns: the components most systems touch (all of them once filtered), with short labels as on the design
  const uses = (c) => rs.filter((s) => cell(s, c)).length;
  let cs = cols.filter((c) => uses(c) > 0).filter((c) => !q || rs.length < rows.length || c.toLowerCase().includes(q)).sort((a, b) => uses(b) - uses(a));
  const more = q ? 0 : Math.max(0, cs.length - 16); if (!q) cs = cs.slice(0, 16);
  const rs2 = q ? rs : rs.filter((s) => cs.some((c) => cell(s, c)));
  const abbr = (c) => (c.length <= 6 ? c : c.replace(/[a-z]+/g, (w) => w.slice(0, 2)).slice(0, 6));
  return [...out, card(sec('Who touches what, in update order', chip(`${rs2.length}×${cs.length}${more ? ' · top' : ''}`)),
    h('input', { type: 'search', placeholder: 'Filter systems or components', value: env.tabState('ecsQ') || '', onkeydown: (e) => { if (e.key === 'Enter') env.setTabState('ecsQ', e.target.value); } }),
    h('div', { style: { overflow: 'auto', maxHeight: '58vh' } }, h('table.x-matrix.pills', { style: { borderCollapse: 'collapse' } },
      h('thead', h('tr', h('th', ''), cs.map((c) => h('th', { title: c, style: { cursor: 'pointer' }, onclick: () => env.openEntity('component:' + c) }, abbr(c))))),
      h('tbody', rs2.map((s) => h('tr', h('td.l', { onclick: () => env.openEntity(s.id), title: s.name, style: { cursor: 'pointer', maxWidth: '130px', overflow: 'hidden', textOverflow: 'ellipsis' } }, s.name.replace(/System$/, '')), cs.map((c) => { const v = cell(s, c); return h('td', { title: `${s.name} · ${c}` }, h('span.pl', { class: v === 'u' ? 'U' : v.toUpperCase() }, v === 'u' ? '●' : v.toUpperCase())); })))))),
    more ? h('div.x-t2', `${more} more components: filter to see them.`) : null,
    h('div.x-row', { style: { flexWrap: 'wrap' } }, h('span.x-mono', { style: { color: 'var(--teal)', fontSize: '12px' } }, 'R reads'), h('span.x-mono', { style: { color: 'var(--amber)', fontSize: '12px' } }, 'W writes'), h('span.x-m12', '● touches (from names, not split yet)')))];
}

export function componentPage(env, e) {
  const d = e.data || {};
  const fnNames = (d.functions || []).map((fn) => short(env.target()?.pretty(fn).replace(/\(.*$/, '') || fn));
  const groups = [['Serialize', /Serialize|Deserialize/], ['Pack / Unpack', /^(Pack|Unpack|DeltaPack)$/], ['Diff', /Diff|Equal|Copy/], ['Persist', /Persist|Unpersist|Compact/], ['Migrate', /Migrate|Sanitize/], ['Validate', /Validate/], ['Interpolate', /Interpolate/]];
  return [
    head(`components::${e.name}`, `${(d.functions || []).length} functions${d.type ? ' · ' + short(d.type) : ''}`),
    h('div.x-row', { style: { flexWrap: 'wrap', margin: '-6px 0 14px' } }, groups.filter(([, re]) => fnNames.some((n) => re.test(n))).map(([g]) => chip(g)), tag(e.confidence, TONE[e.confidence])),
    card(sec('Fields'), h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 60px 80px', gap: '6px 10px', fontSize: '12.5px' } },
      h('span.x-m12', 'field'), h('span.x-m12', 'bits'), h('span.x-m12', 'wire'),
      (d.packed || []).flatMap((f) => [h('span', f.name), h('span.x-mono', f.bits != null ? String(f.bits) : '?'), h('span.x-m12', f.visibility || f.wire || '—')])),
      !(d.packed || []).length ? empty('Packed fields not documented yet (the agent reads Pack/Unpack).') : null),
    h('div.x-t2', { style: { margin: '0 4px 14px' } }, [d.networked ? 'Sent in ENTITY_COMPONENT_DATA' : 'Not networked', d.persisted ? `persisted${d.version != null ? ', version ' + d.version : ''}` : 'not persisted', d.interpolated ? 'interpolated' : null].filter(Boolean).join(' · ')),
    (d.systems || []).length ? card(sec('Systems', chip(String(d.systems.length))), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, d.systems.map((s) => h('button.x-chip', { style: { background: 'var(--raised)', color: 'var(--text2)' }, onclick: () => env.openEntity('system:' + s) }, s)))) : null,
  ];
}

// ---------------------------------------------------------------- NETWORK
export function network(env) {
  const kb = env.kb; if (!kb.ready) return [empty('Loading…')];
  const tab = env.tabState('net') || 'messages';
  const msgs = kb.list('message');
  const out = [head('Network', `${msgs.length} messages · WebSocket, UDP, HTTP`), seg(env, 'net', [['messages', 'Messages'], ['flows', 'Flows'], ['states', 'States']], 'messages')];
  if (tab === 'flows') { const fl = kb.list('flow'); return [...out, fl.length ? fl.flatMap((f) => flowCards(env, f)) : card(empty('No flows yet. The agent records them with kb set flow (ordered steps of messages and states).')), endpointsCard(env)]; }
  if (tab === 'states') { const sm = kb.list('states'); return [...out, sm.length ? sm.map((s) => stateMachine(env, s)) : card(empty('No state machines yet. The agent records them with kb set states (states and transitions), e.g. the client connection.'))]; }
  const dir = env.tabState('netDir') || 'all';
  const arrow = { c2s: 'client → server', s2c: 'server → client', both: 'both ways' };
  const list = msgs.filter((m) => dir === 'all' || m.data.direction === dir).sort((a, b) => a.name.localeCompare(b.name));
  return [...out, h('div.x-row', { style: { flexWrap: 'wrap', marginBottom: '10px' } }, ['all', 's2c', 'c2s', 'both'].map((d) => h('button.x-chip', { style: { background: dir === d ? 'var(--line)' : 'transparent', color: dir === d ? 'var(--fg)' : 'var(--muted)', padding: '6px 10px' }, onclick: () => env.setTabState('netDir', d) }, d === 'all' ? 'All' : arrow[d]))),
    card(h('div.x-list', list.map((m) => h('button', { onclick: () => env.openEntity(m.id) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px' } }, m.name), tag(m.confidence, TONE[m.confidence])), h('div.x-m12', { style: { fontSize: '11px' } }, `${arrow[m.data.direction] || ''}${m.data.id != null ? ' · id ' + m.data.id : ''}${m.data.payload ? ' · ' + m.data.payload + '.ksy' : ''}`)))))];
}
/** A flow as the board draws it: lanes, one arrow per step (the picked one in amber, repeated or non-socket ones dashed), and the picked message's card under it. */
function flowCards(env, f) {
  const kb = env.kb; const steps = f.data?.steps || [];
  const key = 'flowSel:' + f.id;
  let sel = env.tabState(key); if (sel == null) { const i = steps.findIndex((x) => x.message && kb.getKind('message', x.message)); sel = i; }
  const parts = []; for (const st of steps) for (const p of [st.from, st.to]) if (p && !parts.includes(p)) parts.push(p);
  if (!parts.length) parts.push('client', 'server');
  const W = 340, pad = 26, rows = steps.filter((x) => !(x.state && !x.message)).length, gap = 36, top = 34;
  const x = (p) => parts.length === 1 ? W / 2 : pad + ((W - 2 * pad) * parts.indexOf(p)) / (parts.length - 1);
  const Hh = top + steps.length * gap + 12;
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="100%" style="font:12px var(--mono)">`];
  parts.forEach((p, i) => svg.push(`<text x="${i === 0 ? 4 : i === parts.length - 1 ? W - 4 : x(p)}" y="12" text-anchor="${i === 0 ? 'start' : i === parts.length - 1 ? 'end' : 'middle'}" fill="var(--muted)" style="font:12px Inter,system-ui,sans-serif">${esc(p[0].toUpperCase() + p.slice(1))}</text><line x1="${x(p)}" y1="22" x2="${x(p)}" y2="${Hh}" stroke="var(--dim)" stroke-width="1"/>`));
  steps.forEach((st, i) => {
    const y = top + i * gap + 14;
    if (st.state && !st.message) { svg.push(`<rect x="${pad}" y="${y - 12}" width="${W - 2 * pad}" height="20" rx="6" fill="var(--raised)"/><text x="${W / 2}" y="${y + 2}" text-anchor="middle" fill="var(--text2)">${esc(st.state)}</text>`); return; }
    const a = x(st.from || parts[0]), b = x(st.to || parts[1] || parts[0]); const on = i === sel;
    const dashed = st.repeat || /×|\bxn\b/.test(st.note || '') || (st.transport && st.transport !== 'websocket');
    const c = on ? 'var(--amber)' : 'var(--text2)'; const dir = Math.sign(b - a) || 1;
    const label = (st.message || st.note || '') + (st.message && st.repeat ? ' ×n' : '') + (st.message && st.note ? '' : '');
    svg.push(`<g data-i="${i}" style="cursor:pointer"><rect x="0" y="${y - 20}" width="${W}" height="${gap}" fill="transparent"/><line x1="${a}" y1="${y}" x2="${b - dir * 1}" y2="${y}" stroke="${c}" stroke-width="${on ? 2 : 1.4}"${dashed ? ' stroke-dasharray="5 4"' : ''}/><path d="M${b - dir * 8},${y - 4} L${b},${y} L${b - dir * 8},${y + 4}" fill="none" stroke="${c}" stroke-width="${on ? 2 : 1.4}"/><text x="${W / 2}" y="${y - 7}" text-anchor="middle" fill="${on ? 'var(--amber)' : 'var(--fg)'}">${esc(label)}</text></g>`);
  });
  svg.push('</svg>');
  const el = h('div'); el.innerHTML = svg.join('');
  el.addEventListener('click', (ev) => { const g = ev.target.closest && ev.target.closest('[data-i]'); if (g) env.setTabState(key, +g.getAttribute('data-i')); });
  const out = [h('div.x-card', sec(f.name.charAt(0).toUpperCase() + f.name.slice(1), h('span', { style: { font: '11px var(--mono)', color: 'var(--muted)', border: `1px ${f.confidence === 'verified' ? 'solid' : 'dashed'} var(--dim)`, borderRadius: '6px', padding: '2px 6px' } }, f.confidence === 'verified' ? 'verified' : 'draft · order unverified')), el)];
  const m = sel >= 0 && steps[sel]?.message ? kb.getKind('message', steps[sel].message) : null;
  if (m) out.push(messageCard(env, m));
  else if (sel >= 0 && steps[sel]?.message) out.push(card(h('div.x-t2', `${steps[sel].message} is not in the store yet.`)));
  return out;
}
function messageCard(env, e) {
  const d = e.data || {}; const t = env.target();
  const fmtE = d.payload ? env.kb.getKind('format', d.payload) : null;
  const unknown = fmtE ? ((fmtE.data.ksy || '').match(/id:\s*unk/g) || []).length : 0;
  const row = (k, v) => h('div', { style: { display: 'grid', gridTemplateColumns: '72px 1fr', gap: '8px', fontSize: '12.5px', padding: '3px 0' } }, h('span.t-muted', k), v);
  return h('div.x-card.tight', h('div.x-row', h('button.x-grow.x-mono', { style: { textAlign: 'left', background: 'none', border: 0, color: 'var(--fg)', fontSize: '15px', padding: 0 }, onclick: () => env.openEntity(e.id) }, e.name), h('span.x-m12', { style: { fontSize: '11px' } }, { c2s: 'client → server', s2c: 'server → client', both: 'both ways' }[d.direction] || '')),
    row('Handler', d.handler ? h('button.x-link.x-mono', { style: { textAlign: 'left', wordBreak: 'break-all', color: 'var(--fg)', fontSize: '12px' }, onclick: () => env.openFunction(d.handler) }, (t ? t.pretty(d.handler).replace(/\(.*$/, '') : d.handler).replace(/^turbulenz::boundless::/, '')) : h('span.t-muted', 'not found yet')),
    row('Transport', h('span', `${d.transport === 'udp' ? 'UDP' : d.transport === 'http' ? 'HTTP' : 'WebSocket'}${d.compression ? ', ' + d.compression + ' framed' : ''}${d.id != null ? ' · id ' + d.id : ''}`)),
    row('Payload', d.payload ? h('button.x-link.x-mono', { style: { textAlign: 'left', color: 'var(--amber)' }, onclick: () => fmtE && env.openEntity(fmtE.id) }, `${d.payload}.ksy${unknown ? ` · ${unknown} fields unknown` : ''}`) : h('span.t-muted', 'not documented yet')));
}
function endpointsCard(env) {
  const eps = env.kb.list('endpoint'); if (!eps.length) return null;
  return card(sec('HTTP endpoints', chip(String(eps.length))), h('div.x-list', eps.map((e) => h('button', { onclick: () => env.openEntity(e.id) }, h('div.x-row', h('span.x-mono', { style: { fontSize: '11px', color: 'var(--amber)', width: '40px' } }, e.data.method || '?'), h('span.x-grow.x-mono', { style: { fontSize: '12px' } }, e.name))))));
}
export function messagePage(env, e) {
  const d = e.data || {}; const t = env.target();
  const fmtE = d.payload ? env.kb.getKind('format', d.payload) : null;
  const unknown = fmtE ? ((fmtE.data.ksy || '').match(/id:\s*unk/g) || []).length : 0;
  const lastTest = fmtE?.data?.tested?.[0];
  const row = (k, v) => h('div', { style: { display: 'grid', gridTemplateColumns: '84px 1fr', gap: '8px', fontSize: '13px', padding: '6px 0', borderBottom: '1px solid var(--line)' } }, h('span.t-muted', k), v);
  return [head(e.name, { c2s: 'client → server', s2c: 'server → client', both: 'both ways' }[d.direction] || ''),
    card(row('Handler', d.handler ? h('button.x-link.x-mono', { style: { textAlign: 'left', wordBreak: 'break-all' }, onclick: () => env.openFunction(d.handler) }, t ? t.pretty(d.handler).replace(/\(.*$/, '') : d.handler) : h('span.t-muted', 'not found yet')),
      row('Sender', d.sender ? h('button.x-link.x-mono', { style: { textAlign: 'left', wordBreak: 'break-all' }, onclick: () => env.openFunction(d.sender) }, t ? t.pretty(d.sender).replace(/\(.*$/, '') : d.sender) : h('span.t-muted', '—')),
      row('Transport', h('span', `${d.transport === 'udp' ? 'UDP' : d.transport === 'http' ? 'HTTP' : 'WebSocket'}${d.compression ? ', ' + d.compression + ' framed' : ''}`)),
      row('Id', h('span.x-mono', d.id != null ? String(d.id) : '?')),
      row('Payload', d.payload ? h('button.x-link', { style: { textAlign: 'left' }, onclick: () => fmtE && env.openEntity(fmtE.id) }, `${d.payload}.ksy${unknown ? ` · ${unknown} fields unknown` : ''}${lastTest && !lastTest.ok ? ' · last test failed' : ''}`) : h('span.t-muted', 'not documented yet'))),
    (d.carries || []).length ? card(sec('Carries'), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, d.carries.map((c) => chip(c)))) : null];
}
function stateMachine(env, s) {
  const d = s.data || {};
  return h('div.x-card', sec(s.name, tag(s.confidence, TONE[s.confidence])),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, (d.states || []).map((x) => h('span', { style: { border: '1px solid var(--line)', borderRadius: '9px', padding: '6px 10px', fontSize: '12.5px', background: 'var(--raised)' } }, typeof x === 'string' ? x : x.name))),
    (d.transitions || []).map((x) => h('div.x-m12', `${x.from} → ${x.to}${x.on ? '  on ' + x.on : ''}`)));
}

// ---------------------------------------------------------------- MORE: formats and game data
export function formats(env) {
  const kb = env.kb; if (!kb.ready) return [empty('Loading…')];
  const f = kb.list('format'), sc = kb.list('schema'), ly = kb.list('layout');
  const list = (title, items, sub) => card(sec(title, chip(String(items.length))), items.length ? h('div.x-list', items.map((e) => h('button', { onclick: () => env.openEntity(e.id) }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px' } }, e.name + (e.kind === 'format' ? '.ksy' : '')), tag(e.confidence, TONE[e.confidence])), h('div.x-m12', { style: { fontSize: '11px' } }, sub(e))))) : empty('None yet.'));
  return [head('Formats', 'Kaitai specs, msgpack and JSON schemas, GUI layouts'),
    list('Binary formats (Kaitai)', f, (e) => { const t = e.data.tested?.[0]; return t ? `${t.ok ? 'parses ' + Math.round(100 * t.coverage) + '%' : 'fails'} on ${t.asset.split('/').pop()}` : 'not tested yet'; }),
    list('Game data (schemas)', sc, (e) => e.data.asset || ''),
    list('GUI layouts', ly, (e) => e.data.screen ? 'loaded by ' + short(e.data.screen) : (e.data.asset || ''))];
}

const ksyEdit = { id: null, text: '', err: '' };
const typedBytes = {};
export function formatPage(env, e) {
  const d = e.data || {}; const kb = env.kb;
  const t0 = d.tested?.[0];
  const compiled = (e.evidence || []).some((x) => x.type === 'compile');
  const users = kb.list('message').filter((m) => m.data.payload === e.name);
  const parse = env.parseState(e.id);
  const editing = ksyEdit.id === e.id;
  if (!parse && d.ksy) { const local = (d.samples || []).find((p) => env.isOnDevice(p)); if (local) setTimeout(() => env.runParse(e, local), 0); }
  const tested = (d.tested || []).length;
  const badge = !compiled ? tag('not compiled', 't-red') : !t0 ? tag('compiles · untested', 't-muted') : t0.ok ? tag('compiles · parses', 't-teal') : tag('compiles · fails', 't-red');
  const act = {
    redraw: () => env.redraw(),
    select: (i, toggle) => { if (parse) { if (toggle && i >= 0) { const o = parse.open || (parse.open = new Set()); if (o.has(i)) o.delete(i); else o.add(i); } parse.sel = i === parse.sel && !toggle ? -1 : i; const f = parse.res?.fields[parse.sel]; if (f?.end != null) parse.shown = Math.max(parse.shown || 128, Math.ceil((f.end + 1) / 8) * 8 + 32); } env.redraw(); },
    more: () => { parse.shown = (parse.shown || 128) + 256; env.redraw(); },
    typed: (v) => { if (v === undefined) return typedBytes[e.id] || ''; typedBytes[e.id] = v; return v; },
    tryBytes: () => { const t = (typedBytes[e.id] || '').trim(); if (t) env.runParse(e, 'hex:' + t); },
    ask: (f) => env.send(`In the \`${e.name}\` format, what is \`${f.path}\`? It is ${f.decl ? 'declared ' + f.decl + ', ' : ''}${f.start != null ? `read at offset ${f.start} (${f.end - f.start} bytes)` : 'computed'}${f.leaf ? ` and the sample gives ${f.value}` : ''}. Read the code that reads it, name it properly in the spec with \`ksy set ${e.name}\` and test it again with \`ksy test ${e.name}\`.`).then((r) => r?.ok && env.toast('Sent to the agent.')),
  };
  const sampleChips = (d.samples || []).slice(0, 8);
  return [
    head(h('span', { style: { fontFamily: 'var(--mono)', fontSize: '20px', fontWeight: 500 } }, e.name + '.ksy'), null, badge),
    h('div.x-t2', { style: { margin: '-6px 4px 14px' } }, `${users.length ? 'Payload of ' + users.map((m) => m.name).join(', ') + ' · ' : ''}tested on ${tested} sample${tested === 1 ? '' : 's'}${parse?.asset ? ' · ' + sampleLabel(parse.asset) : ''}`),
    editing ? card(h('textarea', { value: ksyEdit.text, oninput: (ev) => { ksyEdit.text = ev.target.value; } }), ksyEdit.err ? h('div', { style: { color: 'var(--red)', fontSize: '12px' } }, ksyEdit.err) : null,
      h('div.x-row', h('button.x-btn.sm', { onclick: () => { ksyEdit.id = null; env.redraw(); } }, 'Cancel'), h('button.x-btn.sm.teal', { onclick: async () => { try { const ksc = await loadCompiler(env.kaitai); await compileKsy(ksc, ksyEdit.text, (n) => kb.getKind('format', n)?.data?.ksy || null); await kb.put({ ...e, data: { ...d, ksy: ksyEdit.text }, evidence: [...(e.evidence || []).filter((x) => x.type !== 'compile'), { type: 'compile', ref: 'kaitai ' + e.name, note: 'compiles (edited by the user)' }] }, { by: 'user', note: 'edited the spec' }); ksyEdit.id = null; env.toast('Spec saved.'); const fresh = kb.getKind('format', e.name); if (fresh && parse?.asset) env.runParse(fresh, parse.asset); else env.redraw(); } catch (err) { ksyEdit.err = err.message; env.redraw(); } } }, 'Save')))
      : parse && d.ksy && (parse.res || parse.busy || parse.err) ? h('div', formatBoard(env, e, parse, act)) : h('pre', { style: { marginBottom: '14px' } }, d.ksy || '(no spec)'),
    sampleChips.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '0 0 12px' } }, sampleChips.map((p) => h('button.x-chip', { style: { background: parse?.asset === p ? 'var(--line)' : 'var(--raised)', color: 'var(--text2)', padding: '6px 10px', opacity: env.isOnDevice(p) ? 1 : 0.55 }, onclick: () => env.runParse(e, p) }, sampleLabel(p)))) : null,
    !parse && d.ksy && !editing ? h('section', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } }, h('input', { type: 'text', placeholder: 'Try bytes: 1E 2A 01 00 00 …', value: act.typed(), oninput: (ev) => act.typed(ev.target.value), style: { font: '13px var(--mono)' } }), h('button.x-btn.sm', { style: { flex: 'none', width: '84px' }, onclick: () => act.tryBytes() }, 'Parse')) : null,
    t0 && !t0.ok && !parse?.res ? card(h('div', { style: { color: 'var(--red)', fontSize: '13px' } }, `${sampleLabel(t0.asset)}: ${t0.error}`)) : null,
    h('div.x-row', { style: { marginBottom: '14px' } }, h('button.x-btn', { onclick: () => { ksyEdit.id = e.id; ksyEdit.text = d.ksy || ''; ksyEdit.err = ''; env.redraw(); } }, 'Open in editor'),
      h('button.x-btn.amber', { onclick: () => env.send(`The Kaitai spec \`${e.name}\` needs work${t0 ? (t0.ok ? `: it leaves ${Math.round((1 - t0.coverage) * 100)}% of ${sampleLabel(t0.asset)} unparsed` : `: it fails on ${sampleLabel(t0.asset)} (${t0.error})`) : ': it has not been tested on a real file yet'}. Read the code that parses it, fix the spec with \`ksy set ${e.name}\` and test it again with \`ksy test\`.`).then((r) => r?.ok && env.toast('Sent to the agent.')) }, 'Ask agent to fix')),
  ];
}

export function schemaPage(env, e) {
  const d = e.data || {};
  let sc = d.schema; if (typeof sc === 'string') { try { sc = JSON.parse(sc); } catch { sc = null; } }
  const item = sc?.items || sc?.additionalProperties || sc;
  const props = item?.properties || {};
  const tab = env.tabState('schema') || 'schema';
  const rec = env.recordsState(e.id);
  const out = [head(e.name, `${d.asset || ''}${d.inferred ? ` · ${d.records} records · ${d.fields} fields` + (d.interned ? ' · keys read through its name table' : '') : ''}${d.readers?.length ? ' · read by ' + d.readers.slice(0, 2).map((r) => short(env.target()?.pretty(r).replace(/\(.*$/, '').replace(/::[^:]+$/, '') || r)).join(', ') : ''}`), seg(env, 'schema', [['schema', 'Schema'], ['records', 'Records'], ['used', 'Used by']])];
  if (d.inferred) out[0].querySelector('.x-grow')?.after(chip('inferred schema'));
  if (tab === 'records') {
    if (!d.asset) return [...out, card(empty('No asset named in the entry yet.'))];
    if (!rec) { env.loadRecords(e); return [...out, empty('Reading the file…')]; }
    if (rec.err) return [...out, card(h('div', { style: { color: 'var(--red)', fontSize: '12px' } }, rec.err))];
    const all = Object.keys(props).length ? Object.keys(props) : Object.keys(rec.rows[0] || {}); const pref = ['_key', 'id', 'name'].filter((k) => all.includes(k) || k === '_key' && rec.rows[0]?._key !== undefined); const keys = [...new Set([...pref, ...all])].slice(0, 5);
    return [...out, card(sec('Records', chip(`${rec.total} items`)), h('div', { style: { overflow: 'auto' } }, h('table.x-matrix', { style: { borderCollapse: 'collapse', width: '100%' } }, h('thead', h('tr', keys.map((k) => h('th', k)))), h('tbody', rec.rows.slice(0, 60).map((r) => h('tr', keys.map((k) => h('td', { style: { textAlign: 'left' } }, cellText(r?.[k]))))))))) ];
  }
  if (tab === 'used') return [...out, card(sec('Read by'), (d.readers || []).length ? h('div.x-list', d.readers.map((fn) => { const f = env.target()?.fnByName.get(fn); return f ? fnRow(env, f) : h('div.x-m12', fn); })) : empty('Not linked yet.')), (d.references || []).length ? card(sec('References'), d.references.map((r) => h('button.x-link', { style: { display: 'block', margin: '4px 0' }, onclick: () => env.openEntity('schema:' + r) }, '→ ' + r))) : null];
  return [...out, card(sec(item?.title || 'Record', chip(d.inferred ? `inferred from ${d.records ?? '?'} records` : e.confidence === 'verified' ? 'validates all records' : e.confidence)),
    Object.keys(props).length ? Object.entries(props).map(([k, v]) => h('div', { style: { display: 'grid', gridTemplateColumns: '128px 66px 1fr', gap: '8px', fontSize: '12.5px', padding: '5px 0', alignItems: 'baseline', borderBottom: '1px solid var(--line)' } }, h('span.x-mono', { style: { wordBreak: 'break-all' } }, k), h('span.x-mono.t-teal', [].concat(v.type || (v.$ref ? 'ref' : '?')).join('|')), h('span.x-t2', v.description || (v.$ref ? '→ ' + v.$ref : '')))) : empty('No properties in the schema yet.'))];
}
const cellText = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 40) : String(v).slice(0, 40));
export function decodeRecords(bytes, path) {
  const d = decoded(decodeTable(bytes, path)); const all = rowsOf(d.value);
  return { rows: all.slice(0, 200), total: all.length, fields: inferSchema(all), interned: d.interned };
}

/** GUI layout: a wireframe of the layout JSON, its element tree, and what fills each element. */
const nameCache = new Map();
function codeNamesFor(env, screen) {
  const t = env.target(); if (!t || !screen) return null;
  if (!nameCache.has(screen + ':' + t.functions.length)) { try { nameCache.set(screen + ':' + t.functions.length, inlineNamesOf(t, screen)); } catch { nameCache.set(screen + ':' + t.functions.length, null); } }
  return nameCache.get(screen + ':' + t.functions.length);
}
export function layoutPage(env, e) {
  const d = e.data || {}; const rec = env.recordsState('layout:' + e.id);
  if (d.asset && !rec) env.loadLayout(e);
  const sel = env.tabState('layoutSel');
  const model = rec?.root ? layoutModel(rec.root) : null;
  const total = env.kb.list('layout').length;
  const flat = []; const walk = (n, depth, path) => { flat.push({ n, depth, path }); n.kids.forEach((k, i) => walk(k, depth + 1, path + '/' + i)); };
  if (model) model.roots.forEach((r, i) => walk(r, 0, String(i)));
  const cur = flat.find((x) => x.path === sel)?.n || null; const curPath = cur ? sel : null;
  const under = (path, p) => p === path || p.startsWith(path + '/');
  const box = (n, depth, path) => h('div', { onclick: (ev) => { ev.stopPropagation(); env.setTabState('layoutSel', path); }, style: { border: (curPath && path === curPath ? '1.5px solid var(--amber)' : '1px ' + (n.real ? 'solid' : 'dashed') + ' var(--line)'), borderRadius: '6px', padding: '4px', margin: '3px', background: n.real ? (depth % 2 ? 'var(--raised)' : 'var(--sunk)') : 'transparent', flex: n.kids.length ? '1 1 100%' : '1 1 76px', minWidth: 0, fontSize: '10px', color: n.real ? 'var(--text2)' : 'var(--dim)', cursor: 'pointer' } },
    h('div', { style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, n.name.replace(/^.*?_/, (m) => (n.real ? m : '')) , n.real ? h('span', { style: { color: 'var(--dim)' } }, ' · ' + layoutKind(n.o)) : null),
    n.kids.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap' } }, n.kids.map((k, i) => box(k, depth + 1, path + '/' + i))) : null);
  const exprCode = (x) => { const t = env.target(); const strs = t?.xrefs?.strings; if (!strs || !strs[x]) return []; return strs[x].slice(0, 3).map((k) => t.functions[k]).filter(Boolean); };
  return [head(e.name, `${d.asset ? d.asset.split('/').slice(-1)[0] + ' · ' : ''}1 of ${total} layouts${d.screen ? ' · loaded by ' + short(d.screen) : ''}${model ? ` · ${model.count} objects, ${model.templates.length} templates` : ''}`, chip('structure')),
    model ? card(sec('Wireframe', chip(`${flat.length} elements`)), h('div', { style: { display: 'flex', flexWrap: 'wrap' } }, model.roots.map((r, i) => box(r, 0, String(i))))) : card(empty(rec?.err || (d.asset ? 'Reading the layout…' : 'No asset named yet.'))),
    model ? card(sec('Elements'), h('div.x-list', flat.slice(0, 160).map(({ n, depth, path }) => h('button', { style: { paddingLeft: depth * 14 + 4 + 'px', fontSize: '12.5px', color: path === curPath ? 'var(--amber)' : n.real ? 'var(--fg)' : 'var(--muted)' }, onclick: () => env.setTabState('layoutSel', path) }, h('span.x-mono', n.name), h('span.x-m12', ' · ' + layoutKind(n.o)))), flat.length > 160 ? h('div.x-t2', `${flat.length - 160} more elements`) : null)) : null,
    cur?.o ? card(sec(cur.name, chip(layoutKind(cur.o))),
      Object.keys(cur.o.scope || {}).length ? h('div', Object.entries(cur.o.scope).slice(0, 24).map(([k, v]) => h('div', { style: { display: 'grid', gridTemplateColumns: '130px 1fr', gap: '8px', fontSize: '12px', padding: '4px 0', borderBottom: '1px solid var(--line)' } }, h('span.x-mono', k), h('span', h('span.x-mono.t-teal', { style: { wordBreak: 'break-all' } }, typeof v === 'object' ? JSON.stringify(v) : String(v)), (typeof v === 'string' && env.stringText && env.stringText(v)) ? h('div.x-t2', { style: { fontSize: '12px', marginTop: '2px' } }, '“' + env.stringText(v) + '”') : null)))) : h('div.x-t2', 'No scope variables of its own.'),
      (cur.o.expressions || []).length ? h('div', { style: { marginTop: '8px' } }, h('div.x-t2', 'Expressions'), cur.o.expressions.map((x) => { const fs = exprCode(x); return h('div.x-row', h('span.x-mono', x), fs.length ? h('button.x-link', { onclick: () => env.openFunction(fs[0].name) }, '→ ' + short((fs[0].pretty || fs[0].name).replace(/\(.*$/, ''))) : h('span.x-m12', 'defined in the layout files')); })) : null) : null,
    (() => {
      if (!model) return null; const names = codeNamesFor(env, d.screen); if (!names || !names.size) return null;
      const objs = new Set(model.objects.map((o) => o.name)); const tpls = new Set([...(model.defined || []), ...model.templates]);
      const hit = [...names.keys()].filter((k) => objs.has(k)).sort(); const tp = [...names.keys()].filter((k) => !objs.has(k) && /Tpl$/.test(k)).sort(); const rest = [...names.keys()].filter((k) => !objs.has(k) && !/Tpl$/.test(k) && /^[a-z][A-Za-z]+$/.test(k)).sort();
      const fnsOf = (k) => [...new Set(names.get(k).map((x) => x.fn))];
      const line = (k) => h('div', { style: { padding: '5px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12.5px' } }, k), (names.get(k)[0].call ? tag(String(names.get(k)[0].call).slice(0, 28), 't-teal') : null)), h('div.x-m12', { style: { fontSize: '11px' } }, 'in ' + fnsOf(k).slice(0, 4).join(', ')));
      return card(sec('Named by the code', chip('read from ' + short(d.screen))), h('div.x-t2', { style: { marginBottom: '6px' } }, `${hit.length} of ${objs.size} objects here are looked up by name in the screen's code. Those names are built in registers (short strings), so a string search cannot see them.`),
        hit.length ? h('div.x-list', hit.map(line)) : null,
        tp.length ? h('div', { style: { marginTop: '8px' } }, h('div.x-t2', `Templates it feeds scroll lists (${tp.length})`), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' } }, tp.map((k) => chip(k)))) : null,
        rest.length ? h('div', { style: { marginTop: '8px' } }, h('div.x-t2', `Other names: scroll lists and groups the code fills (${rest.length})`), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' } }, rest.slice(0, 40).map((k) => chip(k)))) : null);
    })(),
    model ? h('div.x-t2', { style: { margin: '10px 4px' } }, `Layouts are templates with variables, not coordinates: the wireframe shows how objects nest (dashed boxes are parts that a template creates). ${model.expressions.length ? 'Expressions here: ' + model.expressions.join(', ') + '.' : ''}`) : null];
}
const countNodes = (n, kids) => 1 + kids(n).reduce((a, c) => a + countNodes(c, kids), 0);

// ---------------------------------------------------------------- MORE: render
export function render(env) {
  const kb = env.kb; if (!kb.ready) return [empty('Loading…')];
  const tab = env.tabState('render') || 'frame';
  const passes = kb.list('pass').sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9) || a.name.localeCompare(b.name));
  const techs = kb.list('technique');
  const out = [head('Render', `OpenGL · ${techs.length} techniques documented`), seg(env, 'render', [['frame', 'Frame'], ['tech', 'Techniques'], ['voxels', 'Voxels']])];
  if (tab === 'tech') {
    const files = env.manifestFiles(/\.tzfx(\.json)?$/i);
    return [...out, card(sec('Documented', chip(String(techs.length))), techs.length ? h('div.x-list', techs.map((x) => h('button', { onclick: () => env.openEntity(x.id) }, h('div.x-row', h('span.x-grow', x.name), tag(x.confidence, TONE[x.confidence])), h('div.x-m12', { style: { fontSize: '11px' } }, x.data.asset || ''),
      (x.data.techniques || []).length > 1 ? h('div.x-m12', { style: { fontSize: '11px' } }, `${x.data.techniques.length} techniques · ${(x.data.programs || []).length} programs · ${(x.data.samplers || []).length} textures`) : null,
      // a family is the name up to the first underscore; the rest are variant flags (alpha, cutout, special, gui, oblique...)
      (x.data.techniques || []).length > 20 ? (() => { const fam = new Map(); for (const t of x.data.techniques) { const [f, ...v] = t.name.split('_'); const e = fam.get(f) || { n: 0, flags: new Map() }; e.n++; for (const w of v) e.flags.set(w, (e.flags.get(w) || 0) + 1); fam.set(f, e); } return h('div', { style: { marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' } }, [...fam.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([f, e]) => h('div', { style: { fontSize: '11.5px' } }, h('span.x-mono', `${f} ×${e.n}`), h('span.x-m12', '  ' + [...e.flags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w, n]) => `${w} ${n}`).join(' · '))))); })() : null))) : empty('None yet.')),
      card(sec('Effect files in the game', chip(String(files.length))), files.length ? h('div.x-list', files.slice(0, 80).map((f) => h('div', { style: { padding: '6px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px' } }, f.name.split('/').pop()), env.isOnDevice(f.name) ? tag('on device', 't-teal') : tag('in cloud', 't-muted'))))) : empty('Fetch the Steam file list (More → Assets) to see the .tzfx.json effects.'))];
  }
  if (tab === 'voxels') {
    const t = env.target(); const steps = [['Chunk', /\bChunk(Base)?::/], ['Meshing workers', /MeshWorker|MeshGenerator/], ['Culling mesh', /CullingMeshGenerator/], ['Flood-fill lighting', /FloodFillLightingGenerator/], ['Chunk cache', /ChunkCacheDB|ChunkCache/], ['GPU buffers', /renderer::.*(Voxel|Chunk)/]];
    return [...out, card(sec('Voxel pipeline', chip('from names in the binary')), steps.map(([label, re], i) => { const n = t ? t.functions.filter((f) => re.test(f.pretty || '')).length : 0; return h('div', { style: { display: 'grid', gridTemplateColumns: '20px 1fr auto', gap: '8px', alignItems: 'center', padding: '8px 0', borderBottom: i < steps.length - 1 ? '1px solid var(--line)' : '0' } }, h('span.x-m12', String(i + 1)), h('span', { style: { fontSize: '13px' } }, label), h('span.x-m12', n ? `${fmt(n)} fn` : '—')); }), h('div.x-t2', 'Threads and hand-offs are filled in as the agent documents them (kb set thread, doc set).'))];
  }
  const targets = []; for (const p of passes) for (const x of [...(p.data.inputs || []), ...(p.data.outputs || [])]) if (!targets.includes(x)) targets.push(x);
  const cell = (p, t) => { const r = (p.data.inputs || []).includes(t), w = (p.data.outputs || []).includes(t); return r && w ? 'RW' : w ? 'W' : r ? 'R' : ''; };
  return [...out, card(sec('Passes × render targets', chip(passes.some((p) => p.data.order != null) ? 'documented order' : 'draft · from class names')),
    targets.length ? h('div', { style: { overflow: 'auto' } }, h('table.x-matrix.pills', { style: { borderCollapse: 'collapse', width: '100%' } }, h('thead', h('tr', h('th', ''), targets.map((x) => h('th', x)))),
      h('tbody', passes.map((p, i) => h('tr', h('td.l', { style: { cursor: 'pointer' }, onclick: () => env.openEntity(p.id) }, `${p.data.order ?? i + 1}. ${p.name.replace(/Effect$/, '')}`), targets.map((x) => { const v = cell(p, x); return h('td', h('span.pl', { class: v }, v)); })))))) :
      h('div.x-list', passes.map((p, i) => { const fx = env.kb.list('technique').find((x) => x.name.toLowerCase() === p.name.toLowerCase().replace(/effect$/, '') || x.name.toLowerCase() === p.name.toLowerCase().replace(/(effect|renderdata)$/, '')); const own = (env.target()?.xrefs?.callers ? renderTargetOwners(env.target(), env.target().xrefs) : []).find((o) => o.owner.split('::').pop() === p.name || o.owner.split('::').pop() === p.name.replace(/Effect$/, '') + 'Effect'); return h('button', { onclick: () => env.openEntity(p.id) }, h('div.x-row', h('span.x-m12', { style: { width: '26px' } }, `${p.data.order ?? i + 1}.`), h('span.x-grow', p.name.replace(/Effect$/, '')), own ? tag(`creates ${own.targets} target${own.targets === 1 ? '' : 's'}`, 't-teal') : null), fx ? h('div.x-m12', { style: { marginLeft: '34px', fontSize: '11px' } }, `${fx.name}.tzfx.json · ${fx.data.techniques.length} techniques, ${fx.data.samplers.length} textures sampled`) : null); })),
    !targets.length ? h('div.x-t2', 'Pass inputs and outputs are not documented yet (kb set pass … {"inputs": [...], "outputs": [...]}). The card below is what the binary shows about who owns the targets.') : null),
    (() => { const t = env.target(); const rows = t?.xrefs?.callers ? renderTargetOwners(t, t.xrefs).map((r) => ({ ...r, owner: r.owner.replace(/^std::__1::__function::__func<.*$/, 'TexturePacker (lambda)') })) : []; if (!rows.length) return t?.xrefs?.callers || !env.indexCallers ? null : card(sec('Render targets by owner'), h('div.x-t2', 'Index the binary to see which classes create render targets.'), h('button.x-btn', { onclick: () => env.indexCallers() }, 'Index the binary'));
      return card(sec('Render targets by owner', chip('from the binary')), h('div.x-list', rows.map((r) => h('div', { style: { padding: '7px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px' } }, r.owner), tag(`${r.targets}× target`, 'm')), h('div.x-t2', `${r.textures} textures${r.buffers ? `, ${r.buffers} depth buffers` : ''} · ${r.fns.map((f) => f.name).join(', ')}`)))), h('div.x-t2', 'Creation sites, not runtime counts. Which pass draws into each target: xrefs BeginRenderTarget.')); })()];
}

// ---------------------------------------------------------------- MORE: console catalogue
export function consoleCatalogue(env) {
  const kb = env.kb; if (!kb.ready) return [empty('Loading…')];
  const cmds = kb.list('command');
  const q = (env.tabState('conQ') || '').toLowerCase(); const grp = env.tabState('conGrp') || '';
  const lines = (c) => (c.data.help || '').split('\n').filter(Boolean);
  const prefixes = new Map(); for (const c of cmds) { const m = /^[a-z]+?(?=[A-Z]|$)/.exec(c.name); const p = m && m[0].length >= 4 && m[0] !== c.name ? m[0] : null; if (p) prefixes.set(p, (prefixes.get(p) || 0) + 1); }
  const chips = [['', 'All'], ...[...prefixes.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p]) => [p + '*', p + '*']), ...cmds.filter((c) => lines(c).length >= 8).sort((a, b) => lines(b).length - lines(a).length).slice(0, 3).map((c) => [c.name, `${c.name} (${lines(c).length})`])];
  const list = cmds.filter((c) => (!q || c.name.toLowerCase().includes(q) || (c.data.help || '').toLowerCase().includes(q)) && (!grp || (grp.endsWith('*') ? c.name.startsWith(grp.slice(0, -1)) : c.name === grp))).sort((a, b) => a.name.localeCompare(b.name));
  const total = cmds.reduce((a, c) => a + lines(c).length, 0);
  return [head('Console commands', `${cmds.length} groups · ${total} help lines from the binary`),
    h('div', { style: { marginBottom: '10px' } }, h('input', { type: 'search', placeholder: 'Search commands', value: env.tabState('conQ') || '', onkeydown: (ev) => { if (ev.key === 'Enter') env.setTabState('conQ', ev.target.value); } })),
    h('div.x-row', { style: { flexWrap: 'wrap', marginBottom: '12px' } }, chips.map(([id, label]) => h('button.x-chip', { style: { background: grp === id ? 'var(--line)' : 'transparent', color: grp === id ? 'var(--fg)' : 'var(--muted)', padding: '6px 10px' }, onclick: () => env.setTabState('conGrp', id) }, label))),
    list.length ? h('div.x-card', { style: { padding: '2px 16px' } }, list.flatMap((c) => lines(c).slice(0, grp === c.name ? 40 : 3).map((l, i) => ({ c, l, i }))).map(({ c, l, i }, k) => { const [cmd, ...rest] = l.split(/\s*;\s*|\s+-\s+/); return h('div', { style: { cursor: 'pointer', padding: '12px 0', borderTop: k ? '1px solid var(--line)' : 'none' }, onclick: () => env.openEntity(c.id) }, h('div.x-m13', { style: { color: 'var(--fg)', wordBreak: 'break-word' } }, cmd.trim()), rest.length ? h('div.x-t2', rest.join(' ').trim()) : null, i === 0 ? (c.data.handler ? h('div.x-mono', { style: { fontSize: '11.5px', color: 'var(--dim)', marginTop: '3px' } }, '→ ' + short((env.target()?.pretty(c.data.handler) || c.data.handler).replace(/\(.*$/, ''))) : h('div', { style: { fontSize: '12px', marginTop: '3px', color: c.data.registeredIn ? 'var(--dim)' : 'var(--amber)' } }, c.data.registeredIn ? 'one lambda in the shared console setup' : 'handler not found yet')) : null); })) : card(empty(cmds.length ? 'No command matches.' : 'Build the catalogues first (Home).'))];
}

// ---------------------------------------------------------------- MORE: hub and assets summary
export const MORE_ITEMS = [
  ['search', 'Search everything', 'every documented entry'], ['network', 'Network', 'messages, flows, state machines'], ['keeprunning', 'Keep running', 'screen, night screen, the night’s timeline'], ['lockstatus', 'Status on the lock screen', 'Hark: Live Activity and questions'], ['checks', 'Device checks', 'what this phone allows'], ['wishes', 'Tool wishes', 'what the agents wish they had'], ['formats', 'Formats', 'Kaitai specs, msgpack and JSON schemas'], ['gamedata', 'Game data', 'blocks, items, recipes, skill trees'],
  ['layouts', 'GUI layouts', 'layouts and their screen classes'], ['render', 'Render', 'frame graph, techniques, voxels'], ['assets', 'Assets', 'Steam builds, binaries, files'],
  ['console', 'Console commands', 'debug console catalogue'], ['strings', 'Strings', 'localised GUI_ ids'], ['sounds', 'Audio events', 'Wwise banks and events'],
  ['endpoints', 'HTTP endpoints', 'account, chunk, planet, sandbox'], ['knowledge', 'Knowledge', 'all entries, export'], ['headers', 'Headers', 'project headers used by check'], ['settings', 'Settings', 'engine, compilers, loop, export, status'], ['profiler', 'Profiler', 'record what slows the page down'],
];
export function moreHub(env) {
  const kb = env.kb; const n = (k) => (kb.ready ? kb.list(k).length : 0);
  const count = { wishes: env.AG?.wishes?.length || 0, formats: n('format') + n('schema') + n('layout'), gamedata: n('schema'), layouts: n('layout'), render: n('pass') + n('technique'), console: n('command'), strings: n('string'), sounds: n('sound'), endpoints: n('endpoint'), knowledge: kb.ready ? kb.size : 0 };
  const groups = [['Explore', ['search', 'network', 'formats', 'gamedata', 'layouts', 'render', 'assets']], ['Catalogues', ['console', 'strings', 'sounds', 'endpoints', 'knowledge']], ['Agents', ['keeprunning', 'lockstatus', 'checks', 'wishes']], ['', ['headers', 'settings', 'profiler']]];
  return [head('More', null), ...groups.map(([title, ids]) => h('div', title ? sec(title) : null, card(h('div.x-list', ids.map((id) => { const [, label, about] = MORE_ITEMS.find((m) => m[0] === id); return h('button', { onclick: () => env.go('more', id) }, h('div.x-row', h('div.x-grow', h('div', { style: { fontSize: '14px', fontWeight: 600 } }, label), h('div.x-m12', { style: { fontSize: '11px', fontFamily: 'inherit' } }, about)), count[id] ? h('span.x-m12', fmt(count[id])) : null, h('span.t-muted', '›'))); })))))];
}

export function assetsSummary(env) {
  const SS = env.steam; const s = SS.S; const imgs = env.images();
  const bins = (s.manifest?.files || []).filter((f) => /\/MacOS\/[^/]+$|\.dylib$/.test(f.name));
  const asked = env.asked();
  const st = env.storage();
  const acct = s.account || s.remembered?.account;
  const files = (s.manifest?.files || []); const aq = (env.tabState('assetQ') || '').trim(); let are = null; try { are = aq ? new RegExp(aq, 'i') : null; } catch { are = null; }
  const hits = (are ? files.filter((f) => are.test(f.name)) : files.filter((f) => s.have[f.name] || asked.includes(f.name))).slice(0, 12);
  return [head('Assets', `Steam · ${s.app?.name || 'Boundless'} (app ${s.appId || 324510})`, h('span.x-chip', { style: { alignSelf: 'flex-start', display: 'inline-flex', gap: '6px', alignItems: 'center' } }, h('i', { style: { width: '7px', height: '7px', borderRadius: '50%', background: s.signedIn ? 'var(--teal)' : 'var(--dim)', display: 'inline-block' } }), acct ? acct : 'signed out')),
    card([['Branch', s.branch || 'public'], ['Depot', s.app?.depots?.find((d) => d.id === s.depotId)?.name || (s.depotId ? 'depot ' + s.depotId : 'not chosen')], ['Manifest', s.manifestId ? (s.app?.depots?.find((d) => d.id === s.depotId)?.manifests?.[s.branch || 'public']?.gid === s.manifestId ? 'Latest on branch' : s.manifestId) : 'not chosen']].map(([k, v]) => h('div', { style: { display: 'grid', gridTemplateColumns: '84px 1fr', fontSize: '13px', padding: '4px 0' } }, h('span.t-muted', k), h('span', { style: { display: 'flex', justifyContent: 'space-between' } }, h('span', v), h('span', { style: { color: 'var(--dim)' } }, '›'))))),
    card(sec('Binaries', chip('fetched first, loaded as targets')), bins.length || imgs.length ? h('div.x-list', [...new Set([...bins.map((f) => f.name.split('/').pop()), ...imgs.map((i) => i.name)])].map((n) => { const img = imgs.find((i) => i.name === n || i.file === n); const f = bins.find((x) => x.name.split('/').pop() === n); const busy = s.busy && s.progress?.label?.endsWith(n); return h('div', { style: { padding: '8px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '13px' } }, n), img ? tag('loaded', 't-teal') : busy ? tag(`downloading ${Math.round((s.progress.f || 0) * 100)}%`, 't-amber') : f && s.have[f.name] ? tag('on device', 't-muted') : tag('in cloud', 't-dim')), h('div.x-m12', { style: { fontSize: '11px' } }, (/MacOS\/|^Boundless$/.test(n) ? 'main executable · ' : /^boundless\.dylib$/.test(n) ? 'game code · ' : /steam/i.test(n) ? 'Steamworks · ' : '') + (img ? `${fmt(img.functions)} functions` : f ? mb(f.size) : ''))); })) : empty('Fetch the file list below to see the app’s binaries.')),
    card(sec('Files in manifest', files.length ? chip(String(files.length)) : null),
      h('input', { type: 'search', placeholder: 'Search paths, e.g. .msgpack', value: env.tabState('assetQ') || '', onkeydown: (e) => { if (e.key === 'Enter') env.setTabState('assetQ', e.target.value); } }),
      files.length ? h('div.x-list', { style: { marginTop: '8px' } }, hits.length ? hits.map((f) => h('div', { style: { padding: '7px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px', wordBreak: 'break-all' } }, f.name), h('span', { style: { fontSize: '12px', flex: 'none', color: s.have[f.name] ? 'var(--teal)' : asked.includes(f.name) ? 'var(--amber)' : 'var(--dim)' } }, s.have[f.name] ? 'on device' : asked.includes(f.name) ? 'agent asked' : 'in cloud')))) : [h('div.x-t2', 'No file matches.')]) : h('div.x-t2', { style: { marginTop: '8px' } }, 'Sign in on the Steam tab to list the files in the manifest.')),
    asked.length ? card(sec('Files the agent asked for', chip(String(asked.length))), h('div.x-list', asked.slice(-20).reverse().map((p) => h('div', { style: { padding: '6px 2px', borderBottom: '1px solid var(--line)' } }, h('div.x-row', h('span.x-grow.x-mono', { style: { fontSize: '12px', wordBreak: 'break-all' } }, p), s.have[p] ? tag('on device', 't-teal') : tag('agent asked', 't-amber')))))) : null,
    st ? h('div', { style: { margin: '0 4px 4px', height: '6px', borderRadius: '3px', background: 'var(--pill, rgba(128,128,128,.2))', overflow: 'hidden' } }, h('i', { style: { display: 'block', height: '100%', width: Math.min(100, st.quota ? (100 * (st.usage || 0)) / st.quota : 0) + '%', background: 'var(--teal)' } })) : null,
    st ? h('div.x-row', { style: { margin: '0 4px 14px' } }, h('span.x-m12.x-grow', `${mb(st.usage || 0)} of ${mb(st.quota || 0)} on this device`), h('button.x-link', { onclick: () => env.setTabState('assetsManage', env.tabState('assetsManage') ? '' : '1') }, 'Manage')) : null,
  ];
}

export { decodeTable };
