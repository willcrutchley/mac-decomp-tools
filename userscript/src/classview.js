// Classes tab: search, inheritance diagram (SVG), memory layout bar, vtable, methods.
import { h } from './ui.js';
import { buildClasses, splitTop } from '../../engine/src/classes.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (n) => { const p = splitTop(n, '::'); return p[p.length - 1]; };
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Ensure the class model exists on the target (shared with the AI tools). */
export async function ensureClassDB(S, redraw) {
  const t = S.engine?.target;
  if (!t) return null;
  if (t.classDB) return t.classDB;
  if (!t.classDBPromise) {
    t.classDBPromise = buildClasses(t, (n) => S.engine.demangle(n), (label, f) => { S.progress = f >= 1 ? null : { label, f }; redraw(); })
      .then((db) => { t.classDB = db; S.progress = null; redraw(); return db; })
      .catch((e) => { t.classDBPromise = null; S.progress = null; S.classErr = e.message; redraw(); });
  }
  return null;
}

/** SVG: ancestors above, the class, children below. Boxes carry data-cls for navigation. */
function hierarchySvg(db, c) {
  const anc = []; let x = c; const seen = new Set([c.name]);
  while (x.bases.length && anc.length < 6) { const b = x.bases[0]; if (seen.has(b.name)) break; seen.add(b.name); anc.unshift({ name: b.name, extra: x.bases.length - 1, inferred: b.inferred }); x = db.classes.get(b.name) || { bases: [] }; }
  const kids = c.derived.slice(0, 12), more = c.derived.length - kids.length;
  const W = 340, bw = 300, bh = 34, gap = 18;
  const kw = 150, cols = 2;
  const rowsK = Math.ceil(kids.length / cols);
  const H = (anc.length + 1) * (bh + gap) + (kids.length ? rowsK * (bh + 10) + gap : 0) + (more > 0 ? 22 : 0) + 4;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W * 1.4}px;display:block;margin:auto">`];
  const box = (bx, by, w, name, cls, sub = '') => `<g data-cls="${esc(name)}" style="cursor:pointer"><rect x="${bx}" y="${by}" width="${w}" height="${bh}" rx="8" class="${cls}"/><text x="${bx + w / 2}" y="${by + (sub ? 14 : 21)}" text-anchor="middle" class="t ${cls}">${esc(clip(short(name), w > 200 ? 38 : 19))}</text>${sub ? `<text x="${bx + w / 2}" y="${by + 27}" text-anchor="middle" class="s">${esc(sub)}</text>` : ''}</g>`;
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="a"/><path d="M${x2 - 4},${y2 + 7} L${x2},${y2} L${x2 + 4},${y2 + 7}" class="a" fill="none"/>`;
  let y = 2; const cx = (W - bw) / 2;
  anc.forEach((a, i) => {
    out.push(box(cx, y, bw, a.name, 'base', a.inferred ? `inferred from ${a.inferred}${a.extra ? ` · +${a.extra} more bases` : ''}` : a.extra ? `+${a.extra} more bases` : ''));
    out.push(arrow(W / 2, y + bh + gap - 1, W / 2, y + bh + 1));
    y += bh + gap;
  });
  out.push(box(cx, y, bw, c.name, 'me', `${c.methods.length} methods${c.polymorphic ? ' · polymorphic' : ''}`));
  const my = y; y += bh + gap;
  kids.forEach((k, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const kx = col === 0 ? cx : cx + bw - kw, ky = y + row * (bh + 10);
    out.push(`<line x1="${kx + kw / 2}" y1="${ky}" x2="${W / 2}" y2="${my + bh + 1}" class="a l"/>`);
    out.push(box(kx, ky, kw, k, 'kid'));
  });
  if (more > 0) out.push(`<text x="${W / 2}" y="${H - 6}" text-anchor="middle" class="s">+ ${more} more derived classes</text>`);
  out.push('</svg>');
  return out.join('');
}

/** SVG: field layout. Colours: vptr, read-only, written, address-taken. */
function layoutSvg(fields) {
  const fs = fields.filter((f) => f.off < 0x4000);
  if (!fs.length) return '';
  const end = Math.max(...fs.map((f) => f.off + Math.max(1, ...f.sizes, f.sub ? 1 : 0)));
  const W = 340, sc = (W - 4) / Math.max(end, 8);
  const rows = [];
  rows.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 46" width="100%" style="display:block">`);
  rows.push(`<rect x="2" y="4" width="${W - 4}" height="22" rx="4" class="bg"/>`);
  for (const f of fs) {
    const w = Math.max(2, Math.max(1, ...f.sizes) * sc);
    const cls = f.vptr ? 'vp' : f.writes ? 'wr' : f.reads ? 'rd' : 'sb';
    rows.push(`<rect x="${2 + f.off * sc}" y="4" width="${w}" height="22" class="${cls}"><title>+0x${f.off.toString(16)} ${[...f.sizes].join('/') || '?'} bytes</title></rect>`);
  }
  for (let o = 0; o <= end; o += Math.max(8, 2 ** Math.ceil(Math.log2(end / 6)))) rows.push(`<text x="${2 + o * sc}" y="40" class="s">0x${o.toString(16)}</text>`);
  rows.push('</svg>');
  return rows.join('');
}

const SVG_CSS = `
svg rect.base{fill:var(--soft);stroke:var(--line)} svg rect.me{fill:var(--accent);stroke:none} svg rect.kid{fill:var(--bg);stroke:var(--line)}
svg text.t{font:600 11.5px -apple-system,system-ui,sans-serif;fill:var(--fg)} svg text.t.me{fill:#fff}
svg text.s{font:10px -apple-system,system-ui,sans-serif;fill:var(--muted)} svg g:has(rect.me) text.s{fill:rgba(255,255,255,.8)} svg .a{stroke:var(--muted);stroke-width:1.2} svg .l{opacity:.5}
svg rect.bg{fill:var(--soft)} svg rect.vp{fill:#8a63d2} svg rect.rd{fill:#3a9bd9} svg rect.wr{fill:#e07b39} svg rect.sb{fill:var(--muted);opacity:.5}
.legend span{display:inline-block;width:9px;height:9px;border-radius:2px;margin:0 3px 0 8px;vertical-align:-1px}`;

export function classesTab(S, { redraw, openFunction, send, closeSheet, state }) {
  const t = S.engine?.target;
  if (!t) return h('div.muted', 'Load the engine and the binary in Setup first.');
  const db = t.classDB;
  if (!db) { ensureClassDB(S, redraw); return h('div.muted', S.classErr ? 'Could not build the class model: ' + S.classErr : 'Building the class model from vtables, RTTI and method names…'); }
  const style = h('style', SVG_CSS);
  if (state.sel) {
    let c; try { c = db.resolve(state.sel); } catch { state.sel = null; return classesTab(S, arguments[1]); }
    const fields = db.fields(c);
    const diagram = h('div'); diagram.innerHTML = hierarchySvg(db, c);
    diagram.addEventListener('click', (e) => { const g = e.target.closest?.('[data-cls]'); if (g) { state.hist.push(state.sel); state.sel = g.getAttribute('data-cls'); redraw(); } });
    const layout = h('div'); layout.innerHTML = layoutSvg(fields);
    const slots = db.slots(c);
    const fnBtn = (fn, label) => fn ? h('button.item', { onclick: () => openFunction(fn) }, h('div.n', label)) : h('div.item.muted', label);
    const roles = [['ctor', 'Constructors'], ['dtor', 'Destructors'], ['method', 'Methods'], ['instance', 'Instance methods'], ['class', 'Class methods']];
    const back = state.hist.length ? state.hist[state.hist.length - 1] : null;
    return [style,
      h('div.row', h('button.small.ghost', { onclick: () => { state.sel = state.hist.pop() || null; redraw(); } }, back ? '‹ ' + clip(short(back), 28) : '‹ Classes')),
      h('div', { style: { font: '600 13px/1.35 var(--mono)', wordBreak: 'break-all', margin: '6px 0' } }, c.name),
      h('div.small.muted', `${c.kind}${c.polymorphic ? ' · polymorphic' : ''}${c.objc ? ' · Objective-C' : ''} · ${c.methods.length} methods · ${c.derived.length} derived`),
      h('div.row', { style: { margin: '10px 0' } },
        h('button.small.primary', { onclick: async () => { const r = await send(`Next: reconstruct the class \`${c.name}\`. Run \`class ${c.name}\` first, write its declaration into a shared header (bases and virtual functions in vtable order, fields at the offsets shown), then decompile its methods one by one with \`check\`.`); if (r.ok) closeSheet(); } }, 'Ask the AI to reconstruct this class'),
        h('button.small', { onclick: async () => { try { await navigator.clipboard.writeText(db.skeleton(c)); state.copied = true; redraw(); } catch {} } }, state.copied ? 'Copied' : 'Copy header skeleton')),
      h('div.section', h('h3', 'Inheritance'), diagram),
      fields.length ? h('div.section', h('h3', 'Memory layout (from its methods)'), layout,
        h('div.small.muted.legend', h('span', { style: { background: '#8a63d2' } }), 'vtable ptr', h('span', { style: { background: '#3a9bd9' } }), 'read', h('span', { style: { background: '#e07b39' } }), 'written', h('span', { style: { background: 'var(--muted)' } }), 'address taken'),
        h('pre', { style: { marginTop: '6px', maxHeight: '30vh' } }, fields.map((f) => `+0x${f.off.toString(16).padStart(3, '0')}  ${String([...f.sizes].sort().join('/') || '?').padEnd(5)} ${f.vptr ? 'vtable pointer' : (f.reads || f.writes ? `${f.reads}r ${f.writes}w` : '') + (f.sub ? (f.reads || f.writes ? ' · ' : '') + 'address taken' : '')}  ${[...f.by].slice(0, 2).map((n) => short(t.pretty(n).replace(/\(.*$/, ''))).join(', ')}`).join('\n'))) : null,
      slots.length ? h('div.section', h('h3', `Virtual table (${slots.length} slots)`), h('div.list', slots.map((s) => fnBtn(s.fn, `[${s.i}] ${s.fn ? short(t.pretty(s.fn).replace(/\(.*$/, '')) + '()' : s.text}${s.owner && s.owner !== 'own' ? '  · ' + s.owner.replace(/^inherited from /, '↑ ' ).replace(/::?[^:]*::/g, (m) => m) : ''}`)))) : null,
      roles.map(([r, label]) => { const ms = c.methods.filter((m) => m.role === r); return ms.length ? h('div.section', h('h3', `${label} (${ms.length})`), h('div.list', ms.slice(0, 200).map((m) => { const st = S.project.fns[m.fn]; return h('button.item', { onclick: () => openFunction(m.fn) }, h('div.row', h('div.n.grow', `${m.virtual ? 'virtual ' : ''}${m.name}(${m.params})${m.cv ? ' ' + m.cv : ''}`), st?.status === 'matched' ? h('span.tag.ok', '✓') : st?.status ? h('span.tag.run', ((st.best || 0) * 100).toFixed(0) + '%') : null), h('div.small.muted', `${m.size} bytes`)); }))) : null; }),
    ];
  }
  const input = h('input', { type: 'search', value: state.q, placeholder: 'Search classes (e.g. Component, /Screen$/)', oninput: (e) => { state.q = e.target.value; clearTimeout(input.t); input.t = setTimeout(() => { redraw(); setTimeout(() => { const i = S.sheet?.root.querySelector('input[type=search]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250); } });
  const hideStd = (c) => !/^std::|^__cxxabiv1|^__gnu_cxx/.test(c.name);
  const list = state.q.trim() ? db.find(state.q.trim(), { limit: 120, filter: hideStd }) : db.find('', { limit: 60, filter: (c) => hideStd(c) && c.derived.length > 2 }).sort((a, b) => b.derived.length - a.derived.length);
  const nPoly = [...db.classes.values()].filter((c) => c.polymorphic).length;
  return [style, input,
    h('div.small.muted', { style: { margin: '8px 0' } }, state.q.trim() ? `${list.length} shown` : `${db.classes.size.toLocaleString('en')} classes and scopes (${nPoly.toLocaleString('en')} with vtables), ${db.templates.size} template families. Largest hierarchies:`),
    h('div.list', list.map((c) => h('button.item', { onclick: () => { state.hist = []; state.sel = c.name; redraw(); } },
      h('div.n', c.name), h('div.small.muted', `${c.bases.length ? ': ' + c.bases.map((b) => short(b.name)).join(', ') + ' · ' : ''}${c.methods.length} methods${c.polymorphic ? ' · vtable' : ''}${c.derived.length ? ` · ${c.derived.length} derived` : ''}`)))),
  ];
}
