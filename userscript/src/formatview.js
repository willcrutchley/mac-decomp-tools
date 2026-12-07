// The Formats board ("Formats · Kaitai" on the design canvas): the spec, the sample's bytes and the parse tree are three views
// of one thing. Each top-level field has one colour, used for its line in the spec, its bytes and its row in the tree; tapping
// any of them selects the field in all three. Bytes nothing explains are underlined red, unknown fields (unk_…, pad…) are grey
// and dashed, and a selected field gets an inspector (offset, size, the bytes read every way that makes sense).
import { h } from './ui.js';
import { display, UNKNOWN } from './kb/kaitai.js';
import { sampleLabel } from './kb/samples.js';

export const PALETTE = ['#7FB3FF', '#F2A541', '#43C6AC', '#B79CFF', '#F28FB4', '#A8D26A', '#66D4F2', '#F28B6A'];
const GREY = '#95A1AF', RED = '#F28B82';
const rgba = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const hx2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const off4 = (n) => n.toString(16).padStart(4, '0');
const ROW = 8, FIRST = 128;

/** Colour and name of every top-level field: [{key, color, unknown}], indexed by `field.top`. */
export function topFields(res) {
  const tops = [];
  for (const f of res.fields) if (f.depth === 0) { const unknown = UNKNOWN.test(f.key); tops.push({ key: f.key, unknown, color: unknown ? GREY : PALETTE[tops.filter((x) => !x.unknown).length % PALETTE.length] }); }
  return tops;
}

/** Which field each byte belongs to: the deepest field that read it. -1 where nothing did. */
export function byteOwners(res, n) {
  const owner = new Int32Array(n).fill(-1);
  res.fields.forEach((f, i) => { if (f.leaf && f.start != null && f.end != null) for (let k = Math.max(0, f.start); k < Math.min(n, f.end); k++) owner[k] = i; });
  return owner;
}

/** Spec lines, with each `id:` mapped to the parsed field it describes (when there is one). */
export function specLines(ksy, res) {
  const lines = String(ksy || '').split('\n'); let section = '';
  const byKey = new Map(); res.fields.forEach((f, i) => { const k = f.key.replace(/\[\d+\]$/, ''); if (!byKey.has(k)) byKey.set(k, i); });
  return lines.map((text) => {
    const top = /^([A-Za-z_][\w-]*):/.exec(text); if (top) section = top[1];
    if (section === 'enums' && !top) return { text, fold: 'enums' };
    const m = /^(\s*-\s*(?:\{\s*)?id:\s*)([A-Za-z_]\w*)/.exec(text);
    if (!m || (section !== 'seq' && section !== 'types')) return { text };
    let fi = byKey.get(m[2]);
    if (section === 'seq' && /^ {0,4}-/.test(text)) { const i = res.fields.findIndex((f) => f.depth === 0 && f.key === m[2]); if (i >= 0) fi = i; }
    return fi == null ? { text } : { text, at: m[1].length, name: m[2], field: fi };
  });
}

/** Everything under `sel` (itself and its descendants). */
function within(res, sel) {
  const set = new Set(); if (sel < 0) return set;
  res.fields.forEach((f, i) => { for (let p = i, n = 0; p >= 0 && n < 40; p = res.fields[p].parent, n++) if (p === sel) { set.add(i); break; } });
  return set;
}

const word = (b, o, n, le) => { let v = 0n; for (let i = 0; i < n; i++) v |= BigInt(b[le ? o + i : o + n - 1 - i]) << BigInt(8 * i); return v; };
/** The bytes of a field read every way that fits its size, for the inspector. */
export function readings(b) {
  const out = []; const n = b.length; if (!n) return out;
  const dv = new DataView(b.buffer, b.byteOffset, n);
  for (const sz of [1, 2, 4, 8]) if (n === sz) {
    out.push([`u${sz * 8}${sz > 1 ? ' le' : ''}`, String(word(b, 0, sz, true))]);
    if (sz > 1) out.push([`u${sz * 8} be`, String(word(b, 0, sz, false))]);
    out.push([`s${sz * 8}${sz > 1 ? ' le' : ''}`, String(BigInt.asIntN(sz * 8, word(b, 0, sz, true)))]);
    if (sz === 4) out.push(['f32 le', String(+dv.getFloat32(0, true).toPrecision(7))], ['f32 be', String(+dv.getFloat32(0, false).toPrecision(7))]);
    if (sz === 8) out.push(['f64 le', String(+dv.getFloat64(0, true).toPrecision(12))]);
  }
  if (n === 3) out.push(['u24 le', String(word(b, 0, 3, true))], ['u24 be', String(word(b, 0, 3, false))]);
  if (n >= 2) { const s = [...b.subarray(0, 48)].map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '·')).join(''); if (/[A-Za-z0-9]{2}/.test(s)) out.push(['ascii', s + (n > 48 ? '…' : '')]); }
  return out;
}

/** What a folded struct shows: (256.0, 10.0, 100.0) for a few plain numbers, else name=value of its meaningful fields. */
function tuple(res, i) {
  const f = res.fields[i]; if (f.leaf || !f.kids) return null;
  const kids = []; for (let k = i + 1; k < res.fields.length && kids.length <= 8; k++) if (res.fields[k].parent === i) kids.push(k);
  if (kids.some((k) => !res.fields[k].leaf)) return null;
  const real = kids.filter((k) => !UNKNOWN.test(res.fields[k].key));
  if (!real.length) return null;
  if (real.length <= 4 && real.length === kids.length && real.every((k) => typeof res.fields[k].raw === 'number' && !res.fields[k].enumLabel)) return '(' + real.map((k) => display(res.fields[k])).join(', ') + ')';
  return real.slice(0, 3).map((k) => `${res.fields[k].key}=${res.fields[k].deref || display(res.fields[k])}`).join(' ') + (real.length > 3 ? ' …' : '');
}
function arraySummary(res, i) {
  const f = res.fields[i]; if (!f.value.startsWith('[')) return null;
  const kids = []; for (let k = i + 1; k < res.fields.length && kids.length < 7; k++) if (res.fields[k].parent === i) kids.push(k);
  if (kids.some((k) => !res.fields[k].leaf)) return f.value;
  return f.value + ' ' + kids.slice(0, 6).map((k) => display(res.fields[k])).join(' ') + (f.kids > 6 ? ' …' : '');
}
const elLabel = (f) => { const m = /(\[\d+\])$/.exec(f.key); return m ? m[1] : f.key; };

/** The board. `st` is the parse state ({asset, bytes, res, busy, err, sel, open, shown}); `act` supplies {select(i), toggle(i), more(), tryBytes}. */
export function formatBoard(env, e, st, act) {
  const d = e.data || {}; const out = [];
  if (st.busy) return [h('div.x-t2', { style: { padding: '8px 4px' } }, 'Parsing…')];
  if (st.err) return [h('div', { style: { color: RED, fontSize: '13px', padding: '8px 4px' } }, st.err)];
  const r = st.res, b = st.bytes; if (!r) return out;
  const tops = topFields(r), n = b.length;
  const sel = st.sel ?? -1; const inSel = within(r, sel);
  const shown = Math.min(n, st.shown || FIRST);
  const owner = byteOwners(r, shown);
  const colorOf = (i) => (i < 0 ? null : tops[r.fields[i].top]?.color || GREY);
  const unknownOf = (i) => i >= 0 && (!!tops[r.fields[i].top]?.unknown || UNKNOWN.test(r.fields[i].key));
  // elements of an array alternate in weight so each can be told apart
  const parity = (i) => { const p = r.fields[i].parent; const m = p >= 0 && /\[(\d+)\]$/.exec(r.fields[p].key); const q = /\[(\d+)\]$/.exec(r.fields[i].key); const n = q ? +q[1] : m ? +m[1] : 0; return n % 2; };
  const gapAt = new Uint8Array(shown); for (const g of r.gaps || []) for (let k = g.start; k < Math.min(g.end, shown); k++) gapAt[k] = 1;
  const last = r.fields.filter((f) => f.leaf && f.end != null).reduce((a, f) => Math.max(a, f.end), 0);
  const lastField = [...r.fields].reverse().find((f) => f.leaf && f.end === last);

  // ---- spec: one line per field, in the field's colour ----
  const lines = specLines(d.ksy, r);
  out.push(h('section', { 'aria-label': 'Spec', style: { background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: '14px', padding: '8px 0', font: '12px/1.6 var(--mono)', color: 'var(--text2)', overflow: 'auto', maxHeight: '38vh', marginBottom: '12px' } },
    lines.flatMap((l, li) => {
      if (l.fold && !st.specAll) return lines[li - 1]?.fold ? [] : [h('div', { onclick: () => { st.specAll = true; act.redraw(); }, style: { padding: '0 12px', color: 'var(--muted)', cursor: 'pointer' } }, `  ${lines.filter((x) => x.fold).length} enum values ›`)];
      return [(() => {
      if (l.field == null) return h('div', { style: { whiteSpace: 'pre', padding: '0 12px', color: /^[A-Za-z_][\w-]*:/.test(l.text) ? 'var(--muted)' : 'var(--text2)' } }, l.text || ' ');
      const c = colorOf(l.field) || GREY, on = inSel.has(l.field) && sel >= 0;
      return h('div', { onclick: () => act.select(l.field), style: { whiteSpace: 'pre', padding: '0 12px 0 9px', borderLeft: `3px solid ${on ? c : 'transparent'}`, background: on ? rgba(c, 0.14) : 'none', cursor: 'pointer' } }, l.text.slice(0, l.at), h('span', { style: { color: c, fontWeight: on ? 700 : 400 } }, l.name), l.text.slice(l.at + l.name.length));
      })()];
    })));

  // ---- bytes: eight to a row, grouped by field ----
  const rows = [];
  for (let o = 0; o < shown; o += ROW) {
    const cells = []; let k = o;
    while (k < Math.min(o + ROW, shown)) {
      const fi = owner[k]; let j = k + 1; while (j < Math.min(o + ROW, shown) && owner[j] === fi && gapAt[j] === gapAt[k]) j++;
      const c = colorOf(fi), unknown = unknownOf(fi), on = fi >= 0 && inSel.has(fi) && sel >= 0, gap = gapAt[k] === 1 && fi < 0;
      const text = [...b.subarray(k, j)].map(hx2).join(' ');
      cells.push(h('span', { title: fi >= 0 ? r.fields[fi].path : 'not covered by any field', onclick: () => act.select(fi), style: { background: c && !unknown ? rgba(c, on ? 0.6 : fi >= 0 && parity(fi) ? 0.14 : 0.28) : 'none', outline: unknown ? `1px ${on ? 'solid' : 'dashed'} ${on ? '#C9D2DC' : '#4A5565'}` : on ? `1px solid ${c}` : 'none', outlineOffset: '0', borderRadius: '3px', color: unknown ? GREY : gap ? RED : 'var(--fg)', textDecoration: gap ? 'underline' : 'none', padding: '0 1px', cursor: 'pointer' } }, text), j < Math.min(o + ROW, shown) ? ' ' : '');
      k = j;
    }
    rows.push(h('div', { style: { display: 'flex', gap: '12px', whiteSpace: 'pre' } }, h('span', { style: { color: 'var(--muted)', width: '34px', flex: 'none' } }, off4(o)), h('span', cells)));
  }
  const sub = [];
  if (r.error) sub.push(h('div', { style: { color: RED, fontSize: '12px', fontFamily: 'var(--sans, Inter, system-ui, sans-serif)' } }, `Stopped at ${last}: ${r.error}`));
  if (n > last) sub.push(h('div', { style: { color: RED, fontSize: '12px' } }, `${n - last} bytes left unparsed after ${lastField ? lastField.path : 'the start'}`));
  const inner = (r.gaps || []).filter((g) => g.end < last);
  if (inner.length) sub.push(h('div', { style: { color: RED, fontSize: '12px' } }, `Inside the parsed range, nothing reads ${inner.slice(0, 4).map((g) => `${g.start}–${g.end - 1}`).join(', ')}${inner.length > 4 ? ', …' : ''}`));
  const label = st.asset ? sampleLabel(st.asset) : '';
  out.push(h('section', { 'aria-label': 'Bytes', style: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '14px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px', font: '13px var(--mono)', marginBottom: '12px', overflowX: 'auto' } },
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', fontFamily: 'Inter, system-ui, sans-serif', fontSize: '11px', color: 'var(--muted)' } }, h('span', { style: { flex: 1 } }, `${label} · ${n} B · ${Math.round(100 * r.coverage)}% read`), n > shown ? h('button.x-link', { onclick: () => act.more() }, `show ${Math.min(n - shown, 256)} more`) : null),
    ...rows, ...sub));

  // ---- parse tree ----
  if (!st.open) { st.open = new Set(); r.fields.forEach((f, i) => { if (f.kids && f.depth < 2 && !tuple(r, i) && !(f.value.startsWith('[') && arraySummary(r, i) !== f.value)) st.open.add(i); }); }
  const open = st.open;
  const vis = []; const hidden = new Set(); const all = st.all || (st.all = new Set()); const seenKids = new Map(); const more = new Map();
  r.fields.forEach((f, i) => {
    if (f.parent >= 0 && (hidden.has(f.parent) || !open.has(f.parent))) { hidden.add(i); return; }
    if (f.parent >= 0 && /\[\d+\]$/.test(f.key) && !all.has(f.parent)) { const c = (seenKids.get(f.parent) || 0) + 1; seenKids.set(f.parent, c); if (c > 24) { hidden.add(i); more.set(f.parent, c - 24); return; } }
    vis.push(i);
  });
  const tree = vis.slice(0, 400).map((i) => {
    const f = r.fields[i]; const t = tops[f.top]; const c = t?.color || GREY, on = i === sel;
    const kidly = f.kids > 0; const isOpen = open.has(i);
    const val = f.leaf ? display(f) : (!isOpen && (tuple(r, i) || arraySummary(r, i))) || f.value;
    return h('div', { onclick: () => act.select(i, kidly), style: { display: 'grid', gridTemplateColumns: 'minmax(84px,auto) minmax(0,1fr)', gap: '10px', padding: '3px 6px 3px ' + (6 + f.depth * 14) + 'px', borderRadius: '7px', background: on ? rgba(c, 0.16) : 'none', cursor: 'pointer', alignItems: 'baseline' } },
      h('span', { style: { color: t?.unknown || UNKNOWN.test(f.key) ? GREY : c, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, kidly ? (isOpen ? '⌄ ' : '› ') : '', elLabel(f)),
      h('span', { style: { color: t?.unknown || UNKNOWN.test(f.key) ? GREY : 'var(--fg)', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, val));
  });
  out.push(h('section', { 'aria-label': 'Parse tree', style: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '14px', padding: '8px 6px', display: 'flex', flexDirection: 'column', gap: '1px', font: '12px var(--mono)', marginBottom: '12px' } },
    ...tree.flatMap((row, k) => { const i = vis[k]; const m = more.get(i) ; return [row]; }),
    ...[...more.entries()].map(([p, c]) => h('button.x-link', { style: { textAlign: 'left', padding: '4px 8px' }, onclick: () => { all.add(p); act.redraw(); } }, `show ${c} more in ${r.fields[p].key}`)),
    vis.length > 400 ? h('div.x-m12', { style: { padding: '4px 8px' } }, `… ${vis.length - 400} more rows`) : null, !r.fields.length ? h('div.x-t2', { style: { padding: '6px 8px' } }, 'The spec reads no fields.') : null));

  // ---- inspector for the selected field ----
  if (sel >= 0 && r.fields[sel]) {
    const f = r.fields[sel]; const c = colorOf(sel) || GREY; const sz = f.start != null && f.end != null ? f.end - f.start : null;
    const raw = sz != null ? b.subarray(f.start, Math.min(n, f.end)) : null;
    const rd = raw && raw.length <= 8 ? readings(raw) : raw ? readings(raw).filter(([k]) => k === 'ascii') : [];
    out.push(h('section', { 'aria-label': 'Field', style: { background: 'var(--card)', border: `1px solid ${rgba(c, 0.5)}`, borderRadius: '14px', padding: '10px 12px', marginBottom: '12px', display: 'flex', flexDirection: 'column', gap: '6px' } },
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline' } }, h('span', { style: { font: '600 13px var(--mono)', color: c, flex: 1, wordBreak: 'break-all' } }, f.path), f.decl ? h('span.x-tag', f.decl) : null),
      sz != null ? h('div.x-m12', `offset 0x${f.start.toString(16)} (${f.start}) · ${sz} byte${sz === 1 ? '' : 's'}${f.kids ? ` · ${f.kids} field${f.kids === 1 ? '' : 's'}` : ''}`) : h('div.x-m12', 'computed: no bytes of its own'),
      raw && raw.length ? h('div', { style: { font: '12.5px var(--mono)', wordBreak: 'break-all' } }, [...raw.subarray(0, 32)].map(hx2).join(' ') + (raw.length > 32 ? ' …' : '')) : null,
      rd.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '2px 12px', font: '12px var(--mono)' } }, rd.flatMap(([k, v]) => [h('span.t-muted', k), h('span', { style: { wordBreak: 'break-all' } }, v)])) : null,
      h('div.x-row', h('button.x-btn.sm', { onclick: () => act.ask(f) }, 'Ask agent about this field'))));
  }

  // ---- try your own bytes ----
  out.push(h('section', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
    h('input', { type: 'text', placeholder: 'Try bytes: 1E 2A 01 00 00 …', value: act.typed(), oninput: (ev) => act.typed(ev.target.value), onkeydown: (ev) => { if (ev.key === 'Enter') act.tryBytes(); }, style: { font: '13px var(--mono)' } }),
    h('button.x-btn.sm', { style: { flex: 'none', width: '84px' }, onclick: () => act.tryBytes() }, 'Parse')));
  return out;
}
