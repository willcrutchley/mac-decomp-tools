// DC → Knowledge: what the agent has documented. Overview, search, lists by kind, entity pages (a byte ruler
// for types), the agent's changes with revert, and an export of everything as a zip of plain files.
import { h } from './ui.js';
import { KINDS, parseId, refsOf, typeLayout, typeHeader } from './kb/model.js';
import { exportFiles } from './kb/export.js';
import { zipSync, strToU8 } from 'fflate';

const ui = { view: 'home', kind: null, q: '', sel: null, back: [] };
const TAG = { verified: 'ok', partial: 'warn', unverified: 'bad' };
const conf = (c) => h('span.tag.' + (TAG[c] || ''), c);
const when = (t) => { const d = Date.now() - t; return d < 60e3 ? 'just now' : d < 3600e3 ? Math.round(d / 60e3) + ' min ago' : d < 86400e3 ? Math.round(d / 3600e3) + ' h ago' : new Date(t).toLocaleDateString('en-GB'); };

export function knowledgeTab(ctx) {
  const { kb, redraw, toast } = ctx;
  if (!kb) return [h('div.small.muted', 'The knowledge store is not available.')];
  if (!kb.ready) { kb.load().then(redraw); return [h('div.small.muted', 'Loading…')]; }
  if (!ctx._sub) { ctx._sub = true; kb.onChange(() => redraw()); }
  const go = (view, extra = {}) => { ui.back.push({ view: ui.view, kind: ui.kind, sel: ui.sel, q: ui.q }); Object.assign(ui, { view }, extra); redraw(); };
  const back = () => { const b = ui.back.pop(); if (b) Object.assign(ui, b); else ui.view = 'home'; redraw(); };
  const open = (id) => go('entity', { sel: id });
  const nav = ui.view !== 'home' ? h('div.row', { style: { marginBottom: '8px' } }, h('button.small.ghost', { onclick: back }, '‹ Back'), h('button.small.ghost', { onclick: () => { ui.back = []; ui.view = 'home'; redraw(); } }, 'Overview')) : null;
  const search = h('input', { type: 'search', placeholder: 'Search everything documented', value: ui.q, onkeydown: (e) => { if (e.key === 'Enter') { ui.q = e.target.value; go('list', { kind: null }); } } });
  const row = (e) => h('button.item', { onclick: () => open(e.id) }, h('div.row', h('div.grow', h('div.n', e.title && e.title !== e.name ? `${e.title} · ${e.name}` : e.name), h('div.small.muted', KINDS[e.kind]?.label || e.kind)), conf(e.confidence)));

  let body;
  if (ui.view === 'list') {
    const items = ui.q ? kb.search(ui.q, { kind: ui.kind, limit: 300 }) : kb.list(ui.kind).sort((a, b) => b.updated - a.updated).slice(0, 300);
    body = [h('div.section', search), h('div.section', h('h3', `${ui.kind ? KINDS[ui.kind].label + 's' : 'Results'} (${items.length})`), h('div.list', items.map(row)), !items.length ? h('div.small.muted', 'Nothing here yet.') : null)];
  } else if (ui.view === 'activity') {
    const hs = kb.history({ limit: 200 }).filter((l) => l.by !== 'import');
    body = [h('div.section', h('h3', 'Changes'), hs.length ? h('div.list', hs.map((l) => activityRow(kb, l, open, toast))) : h('div.small.muted', 'No changes yet.'))];
  } else if (ui.view === 'entity') {
    const e = kb.get(ui.sel);
    body = e ? entityPage(kb, e, open, toast) : [h('div.small.muted', 'That entry no longer exists.')];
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
    h('span.grow', s.field ? `${s.field.type ? s.field.type + ' ' : ''}${s.field.name || '?'}${s.field.guess ? '  (guess)' : ''}` : s.off === 0 && (d.bases || []).length ? `inherited from ${d.bases[0].name}` : 'padding / unknown')));
  return h('div', strip, ...rows);
}

function entityPage(kb, e, open, toast) {
  const d = e.data || {};
  const out = [h('div.section', h('div.row', h('div.grow', h('div', { style: { fontWeight: 700, fontSize: '16px', wordBreak: 'break-all' } }, e.title || e.name), h('div.small.muted', `${KINDS[e.kind]?.label || e.kind}${e.image && e.image !== 'main' ? ' · ' + e.image : ''} · ${when(e.updated)} by ${e.by}`)), conf(e.confidence)))];
  if (e.kind === 'type') {
    out.push(h('div.section', h('h3', `Layout${d.size ? ` · ${d.size} bytes` : ''}${d.lang === 'objc' ? ' · Objective-C' : ''}`), rulerView(d)));
    if ((d.bases || []).length) out.push(h('div.section', h('h3', 'Bases'), h('div.row', d.bases.map((b) => { const t = kb.resolve(b.name, 'type'); return h('button.small', { disabled: !t, onclick: () => t && open(t.id) }, b.name); }))));
    out.push(h('div.section', h('h3', 'Header'), h('pre', typeHeader(d, e.name))));
  } else if (e.kind === 'page' || d.notes || d.summary) {
    const text = d.text || d.notes || d.summary;
    const parts = []; let last = 0; const re = /\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g; let m;
    while ((m = re.exec(text))) { parts.push(text.slice(last, m.index)); const t = kb.resolve(m[1].trim()) || kb.resolve(parseId(m[1].trim()).name); parts.push(t ? h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); open(t.id); }, style: { color: 'var(--accent)' } }, m[2] || m[1]) : h('code', m[2] || m[1])); last = m.index + m[0].length; }
    parts.push(text.slice(last));
    out.push(h('div.section', h('div', { style: { whiteSpace: 'pre-wrap', lineHeight: 1.5 } }, parts)));
  }
  const rest = Object.entries(d).filter(([k, v]) => v != null && v !== '' && !(e.kind === 'type' && ['fields', 'bases', 'interface', 'lang', 'kind', 'size', 'start'].includes(k)) && !['text', 'notes', 'summary'].includes(k));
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
