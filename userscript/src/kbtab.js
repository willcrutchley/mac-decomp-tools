// DC → Knowledge: what the agent has documented. Overview, search, lists by kind, entity pages (a byte ruler
// for types), the agent's changes with revert, and an export of everything as a zip of plain files.
import { h } from './ui.js';
import { KINDS, parseId, refsOf, typeLayout, typeHeader, typeDeps, typeHeaderPath } from './kb/model.js';
import { exportFiles } from './kb/export.js';
import { zipSync, strToU8 } from 'fflate';
import { loadCompiler, compileKsy, runParser } from './kb/kaitai.js';
import { ecsMatrix } from './kb/catalogue.js';

const ui = { view: 'home', kind: null, q: '', sel: null, back: [] };
const TAG = { verified: 'ok', partial: 'warn', unverified: 'bad' };
const conf = (c) => h('span.tag.' + (TAG[c] || ''), c);
const when = (t) => { const d = Date.now() - t; return d < 60e3 ? 'just now' : d < 3600e3 ? Math.round(d / 60e3) + ' min ago' : d < 86400e3 ? Math.round(d / 3600e3) + ' h ago' : new Date(t).toLocaleDateString('en-GB'); };

/** Show the Knowledge views as part of another screen: `key` names the place, `preset` its starting view. */
let shownKey = null;
export function kbShow(ctx, key, preset = {}) {
  if (key !== shownKey) { shownKey = key; Object.assign(ui, { view: 'home', kind: null, q: '', sel: null, back: [], ...preset }); }
  return knowledgeTab(ctx);
}

export function knowledgeTab(ctx) {
  const { kb, redraw, toast } = ctx;
  if (!kb) return [h('div.small.muted', 'The knowledge store is not available.')];
  if (!kb.ready) { kb.load().then(redraw); return [h('div.small.muted', 'Loading…')]; }
  if (!ctx._sub) { ctx._sub = true; kb.onChange(() => redraw()); }
  const go = (view, extra = {}) => { ui.back.push({ view: ui.view, kind: ui.kind, sel: ui.sel, q: ui.q }); Object.assign(ui, { view }, extra); redraw(); };
  const back = () => { const b = ui.back.pop(); if (b) Object.assign(ui, b); else ui.view = 'home'; redraw(); };
  const open = (id) => go('entity', { sel: id });
  open.redraw = redraw;
  const nav = ui.view !== 'home' ? h('div.row', { style: { marginBottom: '8px' } }, h('button.small.ghost', { onclick: back }, '‹ Back'), h('button.small.ghost', { onclick: () => { ui.back = []; ui.view = 'home'; redraw(); } }, 'Overview')) : null;
  const search = h('input', { type: 'search', placeholder: 'Search everything documented', value: ui.q, onkeydown: (e) => { if (e.key === 'Enter') { ui.q = e.target.value; go('list', { kind: null }); } } });
  const row = (e) => h('button.item', { onclick: () => open(e.id) }, h('div.row', h('div.grow', h('div.n', e.title && e.title !== e.name ? `${e.title} · ${e.name}` : e.name), h('div.small.muted', KINDS[e.kind]?.label || e.kind)), conf(e.confidence)));

  let body;
  if (ui.view === 'list') {
    const items = ui.q ? kb.search(ui.q, { kind: ui.kind, limit: 300 }) : kb.list(ui.kind).sort((a, b) => b.updated - a.updated).slice(0, 300);
    body = [h('div.section', search), h('div.section', h('h3', `${ui.kind ? KINDS[ui.kind].label + 's' : 'Results'} (${items.length})`), h('div.list', items.map(row)), !items.length ? h('div.small.muted', 'Nothing here yet.') : null)];
  } else if (ui.view === 'ecs') {
    body = [ecsView(kb, open)];
  } else if (ui.view === 'frame') {
    body = [frameView(kb, open)];
  } else if (ui.view === 'messages') {
    body = [messagesView(kb, open)];
  } else if (ui.view === 'activity') {
    const hs = kb.history({ limit: 200 }).filter((l) => l.by !== 'import');
    body = [h('div.section', h('h3', 'Changes'), hs.length ? h('div.list', hs.map((l) => activityRow(kb, l, open, toast))) : h('div.small.muted', 'No changes yet.'))];
  } else if (ui.view === 'entity') {
    const e = kb.get(ui.sel);
    ctx_ = ctx; body = e ? entityPage(kb, e, open, toast) : [h('div.small.muted', 'That entry no longer exists.')];
  } else {
    const st = kb.stats();
    const total = st.total || 1;
    const seg = (n, c) => h('i', { style: { width: (100 * n) / total + '%', background: `var(--${c})`, display: 'inline-block', height: '100%' } });
    const recent = kb.history({ by: 'agent', limit: 5 });
    body = [
      h('div.section', search),
      h('div.section', h('h3', 'Coverage'),
        h('div.small', `${st.total} entries · ${st.confidence.verified} verified · ${st.confidence.partial} partial · ${st.confidence.unverified} unverified`),
        h('div.bar', { style: { margin: '6px 0', display: 'flex' } }, seg(st.confidence.verified, 'ok'), seg(st.confidence.partial, 'warn'), seg(st.confidence.unverified, 'bad')),
        h('div.small.muted', 'Verified: backed by the binary and every check passed. Partial: evidence, with open questions or guesses. Unverified: a claim with nothing behind it yet.')),
      h('div.section', h('h3', 'Views'), h('div.row',
        h('button.small', { disabled: !st.kinds.system, onclick: () => go('ecs') }, 'ECS: systems × components'),
        h('button.small', { disabled: !st.kinds.message, onclick: () => go('messages') }, 'Network messages'),
        h('button.small', { disabled: !st.kinds.pass, onclick: () => go('frame') }, 'Frame (render passes)'),
        ctx.buildCatalogues && !st.kinds.component ? h('button.small.primary', { onclick: () => ctx.buildCatalogues() }, 'Build catalogues from the binary') : null)),
      h('div.section', h('h3', 'By kind'), h('div.row', Object.keys(KINDS).map((k) => h('button.small', { disabled: !st.kinds[k], onclick: () => go('list', { kind: k, q: '' }) }, `${KINDS[k].label}s ${st.kinds[k] || 0}`)))),
      h('div.section', h('div.row', h('h3.grow', { style: { margin: 0 } }, 'The agent’s latest changes'), h('button.small.ghost', { onclick: () => go('activity') }, 'All changes')),
        recent.length ? h('div.list', recent.map((l) => activityRow(kb, l, open, toast))) : h('div.small.muted', 'None yet. In a session the agent records what it learns here (`kb`, `type`, `doc`); `todo` tells it where to start.')),
      h('div.section', h('h3', 'Export'), h('div.small.muted', 'Every entry as plain files for the GitHub repo: headers (types/), Kaitai specs (formats/), the protocol as YAML, one Markdown page per entry, and kb.json. Only reconstructions: no game files.'),
        h('div.row', { style: { marginTop: '6px' } }, h('button.primary', { onclick: () => exportZip(kb, toast) }, 'Export as zip'))),
    ];
  }
  return [nav, ...body];
}

function activityRow(kb, l, open, toast) {
  const verb = l.after ? (l.before ? 'updated' : 'created') : 'removed';
  return h('div.item', h('div.row',
    h('div.grow', { onclick: () => kb.get(l.id) && open(l.id), style: { cursor: 'pointer' } }, h('div.n', `${verb} ${l.id}`), h('div.small.muted', `#${l.seq} · ${l.by} · ${when(l.at)}${l.note ? ' · ' + l.note : ''}${l.reverted ? ' · reverted' : ''}`)),
    !l.reverted && l.by !== 'import' && !/^reverted/.test(l.note || '') ? h('button.small', { onclick: async () => { try { await kb.revert(l.seq); toast(`Reverted #${l.seq}.`); } catch (e) { toast(e.message); } } }, 'Revert') : null));
}

/** A type's layout: one row per byte span, width proportional, fields coloured, padding hatched, base part shaded. */
function rulerView(d) {
  const segs = typeLayout(d);
  const total = Math.max(1, d.size || segs.reduce((m, s) => Math.max(m, s.off + s.size), 0));
  const strip = h('div', { style: { display: 'flex', height: '22px', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--line)', margin: '6px 0' } },
    segs.map((s, i) => h('div', { title: s.field ? `${s.field.name} +0x${s.off.toString(16)} (${s.size} B)` : `+0x${s.off.toString(16)} ${s.size} B`, style: {
      width: Math.max(0.6, (100 * (s.size || 1)) / total) + '%',
      background: !s.field ? (s.off === 0 && (d.bases || []).length ? 'var(--soft)' : 'repeating-linear-gradient(45deg,var(--soft),var(--soft) 3px,transparent 3px,transparent 6px)') : s.field.guess ? 'var(--warn)' : `hsl(${(i * 47) % 360} 55% 58%)`,
      borderRight: '1px solid var(--bg)' } })));
  const rows = segs.map((s) => h('div.row', { style: { font: '12px/1.6 var(--mono)', gap: '6px' } },
    h('span.muted', { style: { width: '56px' } }, '+0x' + s.off.toString(16)), h('span.muted', { style: { width: '42px', textAlign: 'right' } }, s.size + ' B'),
    h('span.grow', s.field ? `${s.field.type ? s.field.type + ' ' : ''}${s.field.name || '?'}${s.field.guess ? '  (guess)' : ''}` : s.off === 0 && (d.bases || []).length ? `inherited from ${d.bases[0].name}` : s.off === 0 && (d.vtable || []).length ? 'vtable pointer' + (s.size > 8 ? ', then unknown' : '') : 'padding / unknown')));
  return h('div', strip, ...rows);
}

let ctx_ = null;
function entityPage(kb, e, open, toast) {
  const d = e.data || {};
  const out = [h('div.section', h('div.row', h('div.grow', h('div', { style: { fontWeight: 700, fontSize: '16px', wordBreak: 'break-all' } }, e.title || e.name), h('div.small.muted', `${KINDS[e.kind]?.label || e.kind}${e.image && e.image !== 'main' ? ' · ' + e.image : ''} · ${when(e.updated)} by ${e.by}`)), conf(e.confidence)))];
  if (e.kind === 'type') {
    out.push(h('div.section', h('h3', `Layout${d.size ? ` · ${d.size} bytes` : ''}${d.lang === 'objc' ? ' · Objective-C' : ''}`), rulerView(d)));
    if ((d.observed || []).length) { const un = d.observed.filter((a) => !(d.fields || []).some((f) => a.off >= f.off && a.off < f.off + (f.size || 1))); if (un.length) out.push(h('div.section', h('h3', `Accessed but not documented (${un.length})`), h('div.small', { style: { font: '12px/1.6 var(--mono)' } }, un.map((a) => h('div', `+0x${a.off.toString(16)} · ${a.size || '?'} B · ${a.r}r ${a.w}w`))))); }
    if ((d.vtable || []).length) out.push(h('div.section', h('h3', `Vtable (${d.vtable.length} slots)`), h('div', d.vtable.map((v) => h('div.small', { style: { font: '12px/1.5 var(--mono)', wordBreak: 'break-all' } }, `[${v.slot}] ${v.name}`, v.owner && v.owner !== 'own' ? h('span.muted', ' — ' + v.owner) : null)))));
    if ((d.derived || []).length) out.push(h('div.section', h('h3', `Derived (${d.derived.length})`), h('div.row', d.derived.slice(0, 60).map((n) => { const t = kb.resolve(n, 'type'); return h('button.small', { disabled: !t, onclick: () => t && open(t.id) }, n.split('::').pop()); }))));
    if ((d.bases || []).length) out.push(h('div.section', h('h3', 'Bases'), h('div.row', d.bases.map((b) => { const t = kb.resolve(b.name, 'type'); return h('button.small', { disabled: !t, onclick: () => t && open(t.id) }, b.name); }))));
    out.push(h('div.section', h('h3', 'Header'), h('pre', typeHeader(d, e.name, { includes: typeDeps(d, e.name, (id) => kb.resolve(id, 'type')).filter((x) => x.data.lang !== 'objc').map((x) => typeHeaderPath(x.name)) }))));
  } else if (e.kind === 'page' || d.notes || d.summary) {
    const text = d.text || d.notes || d.summary;
    const parts = []; let last = 0; const re = /\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g; let m;
    while ((m = re.exec(text))) { parts.push(text.slice(last, m.index)); const t = kb.resolve(m[1].trim()) || kb.resolve(parseId(m[1].trim()).name); parts.push(t ? h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); open(t.id); }, style: { color: 'var(--accent)' } }, m[2] || m[1]) : h('code', m[2] || m[1])); last = m.index + m[0].length; }
    parts.push(text.slice(last));
    out.push(h('div.section', h('div', { style: { whiteSpace: 'pre-wrap', lineHeight: 1.5 } }, parts)));
  }
  if (e.kind === 'format') out.push(...formatView(kb, e, ctx_));
  if (e.kind === 'flow') out.push(h('div.section', h('h3', 'Sequence'), sequenceSvg(kb, e, open)));
  const rest = Object.entries(d).filter(([k, v]) => v != null && v !== '' && !(e.kind === 'format' && ['ksy', 'tested', 'samples'].includes(k)) && !(e.kind === 'type' && ['fields', 'bases', 'interface', 'lang', 'kind', 'size', 'start', 'vtable', 'derived', 'observed', 'methods'].includes(k)) && !['text', 'notes', 'summary'].includes(k));
  if (rest.length) out.push(h('div.section', h('h3', 'Details'), h('div', rest.map(([k, v]) => h('div.small', { style: { margin: '3px 0', wordBreak: 'break-word' } }, h('b', k + ': '), typeof v === 'object' ? h('code', JSON.stringify(v)) : String(v))))));
  if ((e.evidence || []).length) out.push(h('div.section', h('h3', 'Evidence'), e.evidence.map((x) => h('div.small', h('span.tag', x.type), ' ', h('code', x.ref), x.note ? h('span.muted', ' — ' + x.note) : null))));
  if ((e.warnings || []).length) out.push(h('div.section', h('h3', 'Open questions'), e.warnings.map((w) => h('div.small', { style: { color: 'var(--warn)' } }, '• ' + w))));
  const links = refsOf(e).filter((r) => r.kind !== 'fn').map((r) => kb.resolve(r.kind === '*' ? r.target : `${r.kind}:${r.target}`) || kb.resolve(r.target)).filter(Boolean);
  const back = kb.backlinks(e.id);
  if (links.length || back.length) out.push(h('div.section', h('h3', 'Links'), h('div.row', [...links.map((t) => h('button.small', { onclick: () => open(t.id) }, '→ ' + t.name)), ...back.map((t) => h('button.small', { onclick: () => open(t.id) }, '← ' + t.name))])));
  const hist = kb.history({ id: e.id, limit: 20 });
  if (hist.length) out.push(h('div.section', h('h3', 'History'), h('div.list', hist.map((l) => activityRow(kb, l, open, toast)))));
  return out;
}

async function exportZip(kb, toast) {
  try {
    const files = exportFiles(kb);
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([p, t]) => [p, strToU8(t)])), { level: 6 });
    const name = `boundless-docs-${new Date().toISOString().slice(0, 10)}.zip`;
    const file = new File([zip], name, { type: 'application/zip' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(`Saved ${name} (${Object.keys(files).length} files).`);
  } catch (e) { toast('Export failed: ' + e.message); }
}

// ---- formats: the spec, its test results, and a parse of a sample shown as a tree over a hex view ----
const parseUI = { id: null, asset: null, res: null, bytes: null, sel: -1, err: '', busy: false, page: 0 };
function formatView(kb, e, ctx) {
  const d = e.data || {}; const out = [];
  if ((d.tested || []).length) out.push(h('div.section', h('h3', 'Tests'), d.tested.map((t) => h('div.small', { style: { margin: '3px 0' } }, h('span.tag.' + (t.ok ? 'ok' : 'bad'), t.ok ? Math.round(100 * t.coverage) + '%' : 'fail'), ' ', h('code', t.asset), t.error ? h('span', { style: { color: 'var(--bad)' } }, ' — ' + t.error) : null))));
  const samples = d.samples || [];
  if (samples.length && ctx?.getAsset && ctx?.kaitai) {
    out.push(h('div.section', h('h3', 'Parse a sample'), h('div.row', samples.slice(0, 8).map((p) => h('button.small' + (parseUI.id === e.id && parseUI.asset === p ? '.primary' : ''), { disabled: parseUI.busy, onclick: () => runSample(kb, e, p, ctx) }, p.split('/').pop())))));
    if (parseUI.id === e.id) out.push(parsePanel(ctx));
  }
  if (d.ksy) out.push(h('div.section', h('h3', 'Spec (.ksy)'), h('pre', d.ksy)));
  return out;
}
async function runSample(kb, e, path, ctx) {
  Object.assign(parseUI, { id: e.id, asset: path, res: null, err: '', busy: true, sel: -1, page: 0 }); ctx.redraw();
  try {
    const { b } = await ctx.getAsset(path);
    const ksc = await loadCompiler(ctx.kaitai);
    const { Parser } = await compileKsy(ksc, e.data.ksy, (n) => kb.getKind('format', n)?.data?.ksy || null);
    parseUI.bytes = b; parseUI.res = runParser(Parser, b);
  } catch (err) { parseUI.err = err.message; }
  parseUI.busy = false; ctx.redraw();
}
const PAGE = 512;
function parsePanel(ctx) {
  if (parseUI.busy) return h('div.small.muted', 'Parsing…');
  if (parseUI.err) return h('div.small', { style: { color: 'var(--bad)' } }, parseUI.err);
  const r = parseUI.res, b = parseUI.bytes; if (!r) return null;
  const leaves = r.fields.map((f, i) => ({ ...f, i })).filter((f) => f.leaf && f.start != null && f.end != null);
  const owner = new Int32Array(Math.min(b.length, (parseUI.page + 1) * PAGE)).fill(-1);
  for (const f of leaves) for (let k = Math.max(f.start, parseUI.page * PAGE); k < Math.min(f.end, owner.length); k++) owner[k] = f.i;
  const sel = r.fields[parseUI.sel];
  const colour = (i) => (i < 0 ? 'transparent' : `hsl(${(i * 67) % 360} 60% ${i === parseUI.sel ? 45 : 70}% / ${i === parseUI.sel ? 0.9 : 0.45})`);
  const rows = [];
  for (let o = parseUI.page * PAGE; o < Math.min(b.length, (parseUI.page + 1) * PAGE); o += 16) {
    const cells = [];
    for (let k = o; k < Math.min(o + 16, b.length); k++) {
      const fi = owner[k];
      cells.push(h('span', { title: fi >= 0 ? r.fields[fi].path : 'not covered', onclick: () => { parseUI.sel = fi; ctx.redraw(); }, style: { background: colour(fi), padding: '0 1px', cursor: fi >= 0 ? 'pointer' : 'default', outline: fi < 0 ? '1px dashed var(--warn)' : 'none' } }, b[k].toString(16).padStart(2, '0')));
      if (k % 16 !== 15) cells.push(' ');
    }
    rows.push(h('div', { style: { whiteSpace: 'pre' } }, h('span.muted', o.toString(16).padStart(6, '0') + '  '), ...cells));
  }
  const pages = Math.ceil(b.length / PAGE);
  return h('div.section',
    h('div.small', `${r.ok ? 'Parsed' : 'Stopped: ' + r.error} · ${Math.round(100 * r.coverage)}% of ${b.length} bytes covered · ${r.fields.length} fields · dashed bytes are not covered`),
    sel ? h('div.small', { style: { margin: '4px 0' } }, h('b', sel.path), ` = ${sel.value}  @${sel.start}..${sel.end}`) : null,
    h('div', { style: { font: '11.5px/1.5 var(--mono)', overflowX: 'auto', margin: '6px 0' } }, rows),
    pages > 1 ? h('div.row', h('button.small', { disabled: parseUI.page === 0, onclick: () => { parseUI.page--; ctx.redraw(); } }, '‹'), h('span.small.muted', `bytes ${parseUI.page * PAGE}–${Math.min(b.length, (parseUI.page + 1) * PAGE) - 1} of ${b.length}`), h('button.small', { disabled: parseUI.page >= pages - 1, onclick: () => { parseUI.page++; ctx.redraw(); } }, '›')) : null,
    h('div.list', { style: { maxHeight: '40vh', overflow: 'auto' } }, r.fields.slice(0, 600).map((f, i) => h('button.item', { onclick: () => { parseUI.sel = i; if (f.start != null) parseUI.page = Math.floor(f.start / PAGE); ctx.redraw(); }, style: { paddingLeft: 4 + Math.min(f.depth, 8) * 12 + 'px', background: i === parseUI.sel ? 'var(--soft)' : 'none' } }, h('div.small', { style: { font: '12px var(--mono)' } }, `${f.path.split('.').pop()} = ${f.value}`)))));
}

// ---- ECS matrix: systems (rows) × components (columns); u = touches, r = reads, w = writes ----
const ecsUI = { filter: '' };
function ecsView(kb, open) {
  const { systems, cols, cell } = ecsMatrix(kb);
  const f = ecsUI.filter.toLowerCase();
  const rows = systems.filter((s) => !f || s.name.toLowerCase().includes(f) || (s.data.uses || []).some((c) => c.toLowerCase().includes(f)));
  const used = cols.filter((c) => rows.some((s) => cell(s, c)) && (!f || rows.length < systems.length || c.toLowerCase().includes(f)));
  const COL = { u: 'var(--accent)', r: 'var(--ok)', w: 'var(--bad)' };
  const head = h('tr', h('th', { style: { position: 'sticky', left: 0, background: 'var(--bg)', textAlign: 'left', minWidth: '150px' } }, `${rows.length} systems`),
    used.map((c) => h('th', { style: { writingMode: 'vertical-rl', transform: 'rotate(180deg)', font: '10.5px var(--mono)', padding: '2px', cursor: 'pointer', whiteSpace: 'nowrap' }, onclick: () => { const e = kb.getKind('component', c); if (e) open(e.id); } }, c)));
  const body = rows.map((s) => h('tr', h('td', { style: { position: 'sticky', left: 0, background: 'var(--bg)', font: '11px var(--mono)', cursor: 'pointer', whiteSpace: 'nowrap' }, onclick: () => open(s.id) }, s.name.replace(/System$/, '')),
    used.map((c) => { const v = cell(s, c); return h('td', { title: `${s.name} ${v === 'w' ? 'writes' : v === 'r' ? 'reads' : v ? 'touches' : '—'} ${c}`, style: { width: '13px', height: '13px', padding: 0, border: '1px solid var(--line)', background: v ? COL[v] : 'transparent', opacity: v === 'u' ? 0.55 : 1 } }); })));
  return h('div.section', h('h3', 'ECS: systems × components'),
    h('input', { type: 'search', placeholder: 'Filter systems or components', value: ecsUI.filter, oninput: (e) => { ecsUI.filter = e.target.value; } , onkeydown: (e) => { if (e.key === 'Enter') e.target.dispatchEvent(new Event('change')); }, onchange: (e) => { ecsUI.filter = e.target.value; open.redraw?.(); } }),
    h('div.small.muted', { style: { margin: '6px 0' } }, 'Blue: its methods touch the component (from names in the code); green: reads; red: writes (once documented). Tap a name to open it.'),
    h('div', { style: { overflow: 'auto', maxHeight: '62vh' } }, h('table', { style: { borderCollapse: 'collapse' } }, h('thead', head), h('tbody', body))));
}

// ---- network messages: one row each, direction and what is documented ----
const msgUI = { dir: 'all' };
function messagesView(kb, open) {
  const all = kb.list('message').sort((a, b) => a.name.localeCompare(b.name));
  const list = all.filter((m) => msgUI.dir === 'all' || m.data.direction === msgUI.dir);
  const arrow = { c2s: 'client → server', s2c: 'server → client', both: 'both ways' };
  return h('div.section', h('h3', `Network messages (${list.length})`),
    h('div.row', ['all', 's2c', 'c2s', 'both'].map((d) => h('button.small' + (msgUI.dir === d ? '.primary' : ''), { onclick: () => { msgUI.dir = d; open.redraw?.(); } }, d === 'all' ? 'All' : arrow[d]))),
    h('div.list', { style: { marginTop: '6px' } }, list.map((m) => h('button.item', { onclick: () => open(m.id) }, h('div.row',
      h('div.grow', h('div.n', m.name), h('div.small.muted', `${arrow[m.data.direction] || ''}${m.data.kind === 'client command' ? ' · client command' : ''}${m.data.id != null ? ' · id ' + m.data.id : ''}${m.data.payload ? ' · payload ' + m.data.payload : ''}`)),
      conf(m.confidence))))));
}

// ---- a flow as a sequence diagram: one lane per participant, one arrow per step ----
export function sequenceSvg(kb, e, open) {
  const steps = e.data?.steps || [];
  if (!steps.length) return h('div.small.muted', 'No steps yet.');
  const parts = [];
  for (const s of steps) for (const p of [s.from, s.to]) if (p && !parts.includes(p)) parts.push(p);
  if (!parts.length) parts.push('client', 'server');
  const W = 340, lane = W / parts.length, top = 30, gap = 38;
  const x = (p) => lane * parts.indexOf(p) + lane / 2;
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const H = top + steps.length * gap + 14;
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W * 1.5}px;font:11px -apple-system,sans-serif">`];
  parts.forEach((p) => svg.push(`<text x="${x(p)}" y="14" text-anchor="middle" font-weight="600" fill="currentColor">${esc(p)}</text><line x1="${x(p)}" y1="20" x2="${x(p)}" y2="${H}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="3 3"/>`));
  steps.forEach((s, i) => {
    const y = top + i * gap + 16;
    if (s.state && !s.message) { svg.push(`<rect x="8" y="${y - 12}" width="${W - 16}" height="18" rx="5" fill="currentColor" fill-opacity=".07"/><text x="${W / 2}" y="${y + 1}" text-anchor="middle" fill="currentColor">${esc(s.state)}</text>`); return; }
    const a = x(s.from || parts[0]), b = x(s.to || parts[1] || parts[0]);
    const doc = s.message && kb.getKind('message', s.message);
    svg.push(`<g data-msg="${esc(s.message || '')}" style="cursor:${doc ? 'pointer' : 'default'}"><line x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${doc ? 'var(--accent)' : 'currentColor'}" stroke-width="1.5"/><path d="M${b - Math.sign(b - a) * 7},${y - 4} L${b},${y} L${b - Math.sign(b - a) * 7},${y + 4}" fill="none" stroke="${doc ? 'var(--accent)' : 'currentColor'}" stroke-width="1.5"/><text x="${(a + b) / 2}" y="${y - 5}" text-anchor="middle" fill="currentColor">${esc(s.message || s.note || '')}</text>${s.note && s.message ? `<text x="${(a + b) / 2}" y="${y + 12}" text-anchor="middle" fill="currentColor" fill-opacity=".6">${esc(s.note)}</text>` : ''}</g>`);
  });
  svg.push('</svg>');
  const el = h('div'); el.innerHTML = svg.join('');
  el.addEventListener('click', (ev) => { const g = ev.target.closest('[data-msg]'); const m = g && g.getAttribute('data-msg'); const d = m && kb.getKind('message', m); if (d) open(d.id); });
  return el;
}

// ---- the frame: render passes in order with their targets ----
function frameView(kb, open) {
  const ps = kb.list('pass').sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9) || a.name.localeCompare(b.name));
  const ordered = ps.filter((p) => p.data.order != null), rest = ps.filter((p) => p.data.order == null);
  const card = (p) => h('button.item', { onclick: () => open(p.id) }, h('div.row', h('span.tag', p.data.order != null ? '#' + p.data.order : '?'), h('div.grow', h('div.n', p.name), h('div.small.muted', [(p.data.inputs || []).length ? 'reads ' + p.data.inputs.join(', ') : '', (p.data.outputs || []).length ? 'writes ' + p.data.outputs.join(', ') : '', p.data.technique ? 'technique ' + p.data.technique : ''].filter(Boolean).join(' · ') || 'targets not documented')), conf(p.confidence)));
  return h('div.section', h('h3', `Frame: ${ordered.length} passes in order`), h('div.list', ordered.map(card)), rest.length ? h('div', h('h3', { style: { marginTop: '12px' } }, `Not placed in the frame yet (${rest.length})`), h('div.list', rest.map(card))) : null);
}
