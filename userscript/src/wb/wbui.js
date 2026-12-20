// The workbench interface, built to the "visual direction" canvas: each screen borrows one device from a production
// tool (Compiler Explorer's source bands, objdiff's aligned columns, Binary Ninja's graph, ImHex's pattern view,
// Wireshark's three panes, Perfetto's tracks, decomp.dev's progress grid), filled with the binary's real facts and
// the store's claims. Five places in a tab bar: Trace, Explore, Progress, Library, History; a wide screen opens the
// workbench side by side.
import { h } from '../ui.js';
import { parseRef, shortName, hexOff, posOffset, refsIn } from './refs.js';
import { short, CONFIDENCE } from './claims.js';
import { codeModel, cfgModel, edgePath, bytesModel, unitsModel, tracksModel, BANDS, niceAsm } from './models.js';
import { senders, commandCode } from '../protomap.js';
import { familyOf, FAMILIES } from '../doctools.js';
import { table } from './sql.js';

export const WB_CSS = `
.wb{--bg:#0A0D12;--p1:#0F131A;--p2:#141A23;--hl:#1B2330;--line:#1E2632;--line2:#2A3442;--tx:#D7DEE8;--tx2:#AAB5C3;--dim:#7E8999;
 --mn:#E6EBF2;--reg:#79C6E6;--imm:#F0A35E;--sym:#E5C46B;--off:#C19BF0;--str:#8DCB87;--kw:#E58AB8;--et:#55C58A;--ef:#EE6A6A;--eu:#6AA2EE;--amb:#F2A541;--teal:#43C6AC;--sel:#2B3E5C;
 --del:rgba(238,106,106,.17);--delt:#F29494;--ins:rgba(85,197,138,.16);--inst:#86DDAA;--rep:rgba(229,196,107,.15);--rept:#E5C46B;
 --sans:Inter,-apple-system,BlinkMacSystemFont,system-ui,sans-serif;--mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;
 background:var(--bg);color:var(--tx);font:13px/1.4 var(--sans);display:flex;flex-direction:column;height:100%;min-height:100%;-webkit-text-size-adjust:100%}
.wb.front{position:fixed;inset:0;z-index:2147483001;height:100%;height:100dvh;padding-top:env(safe-area-inset-top);overscroll-behavior:contain}
.wb *{box-sizing:border-box}
.wb .ws{position:static;inset:auto;z-index:auto;padding-top:0;height:auto;min-height:0}
.wb :where(button,header,nav,section,pre,input,textarea,main):where(:not(.ws *)){all:unset;box-sizing:border-box}
.wb :where(header,nav,section,pre,main):where(:not(.ws *)){display:block}
.wb :where(button):where(:not(.ws *)){cursor:pointer;-webkit-tap-highlight-color:transparent;display:inline-block}
.wb :where(input,textarea):where(:not(.ws *)){display:block;cursor:text}
.wb .wbody{min-height:0}
.wb .wbody>*{flex-shrink:0}
.wb button,.wb a{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent;text-decoration:none}
.wb .m{font-family:var(--mono)}.wb .dim{color:var(--dim)}.wb .tx2{color:var(--tx2)}
.wb .wbody{flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column}
.wb header.top{height:48px;display:flex;align-items:center;gap:6px;padding:0 10px 0 6px;border-bottom:1px solid var(--line);flex-shrink:0}
.wb header.top .back{color:var(--dim);display:flex;width:28px;height:44px;align-items:center}
.wb header.top .crumb{flex-grow:1;min-width:0;font:12px var(--mono);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.wb .pill{width:74px;display:flex;flex-direction:column;gap:3px;padding:6px 8px;border:1px solid var(--line);border-radius:4px;background:var(--p1);flex-shrink:0}
.wb .pill .ln{position:relative;height:5px}.wb .pill .ln span{position:absolute;top:0;bottom:0;border-radius:1px}
.wb .lens{display:flex;border-bottom:1px solid var(--line);padding:0 4px;overflow-x:auto;flex-shrink:0;scrollbar-width:none}
.wb .lens button{height:34px;display:flex;align-items:center;padding:0 10px;font-size:12.5px;white-space:nowrap;color:var(--dim);border-bottom:2px solid transparent;flex-shrink:0}
.wb .lens button.on{color:var(--tx);border-bottom-color:var(--amb)}
.wb section.pane{background:var(--p1);border-top:1px solid var(--line);border-bottom:1px solid var(--line);display:flex;flex-direction:column;flex-shrink:0}
.wb section.pane+section.pane{border-top:0;margin-top:8px;border-top:1px solid var(--line)}
.wb .ph{height:26px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.wb .ph span:first-child{flex-grow:1}.wb .ph .meta{font:10.5px var(--mono);letter-spacing:0;text-transform:none;font-weight:400}
.wb .note{font-size:11.5px;color:var(--dim);line-height:1.45;padding:8px 12px}
.wb nav.wtabs{display:flex;border-top:1px solid var(--line);background:var(--bg);padding:2px 4px calc(6px + env(safe-area-inset-bottom));flex-shrink:0}
.wb nav.wtabs button{flex:1 1 0;min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:10px;color:var(--dim);position:relative}
.wb nav.wtabs button.on{color:var(--amb)}.wb nav.wtabs .wbd{position:absolute;top:4px;right:calc(50% - 18px);min-width:15px;height:15px;border-radius:8px;background:var(--amb);color:#1A1200;font:600 9.5px/15px var(--sans);text-align:center;padding:0 4px}
.wb .ref{font-family:var(--mono);color:var(--tx);border-bottom:1px dotted var(--line2)}.wb .ref:active{background:var(--hl)}
.wb .wrow{display:grid;align-items:center;padding:0 12px;border-bottom:1px solid var(--line);font-size:11.5px;min-height:24px}
.wb .wrow.sel{background:var(--sel)}.wb .wrow.hl{background:var(--hl)}
.wb .kv{display:grid;grid-template-columns:96px minmax(0,1fr);gap:0 8px;padding:5px 12px;border-bottom:1px solid var(--line);font-size:11.5px}
.wb .kv>span:first-child{color:var(--dim)}.wb .kv>span:last-child{font-family:var(--mono);color:var(--tx);overflow-wrap:anywhere}
.wb .chip{display:inline-flex;gap:4px;align-items:center;font:10px var(--mono);color:var(--dim);border:1px solid var(--line2);border-radius:3px;padding:0 4px;height:16px;white-space:nowrap}
.wb .st-guess{color:var(--amb);border-style:dashed}.wb .st-likely{color:var(--amb)}.wb .st-confirmed{color:var(--teal)}.wb .st-matched{color:var(--teal);background:rgba(67,198,172,.12)}.wb .st-conflict{color:var(--ef);border-color:var(--ef)}.wb .st-stale{color:var(--dim);background:repeating-linear-gradient(45deg,transparent 0 3px,var(--line2) 3px 4px)}
.wb .btn{height:32px;display:inline-flex;align-items:center;padding:0 12px;border:1px solid var(--line2);border-radius:4px;font-size:12.5px;color:var(--tx)}
.wb .btn.amb{border-color:var(--amb);color:var(--amb)}.wb .btn.teal{border-color:var(--teal);color:var(--teal)}
.wb input.in,.wb textarea.in{width:100%;background:var(--p2);color:var(--tx);border:1px solid var(--line2);border-radius:4px;padding:8px 10px;font:12.5px var(--mono)}
.wb .asm{font:10.5px/17px var(--mono);white-space:nowrap}
.wb .grid8{display:grid;gap:1px 0;font-family:var(--mono)}
.wb .pulse{animation:wbpulse 1.2s ease-out 1}@keyframes wbpulse{0%{background:rgba(242,165,65,.35)}100%{background:transparent}}
.wb.wide .wgrid{flex:1 1 auto;display:grid;grid-template-columns:260px minmax(0,1fr) minmax(0,1.25fr);grid-template-rows:minmax(0,1fr) auto;gap:1px;background:var(--line);min-height:0}
.wb.wide .wgrid>section{background:var(--p1);min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.wb.wide .wgrid>section .scroll{flex:1 1 auto;overflow:auto}
.wb .peek{position:fixed;left:8px;right:8px;bottom:70px;max-height:60%;overflow:auto;background:var(--p2);border:1px solid var(--line2);border-radius:6px;box-shadow:0 10px 40px rgba(0,0,0,.6);z-index:5}

/* ---- the earlier pages (settings, agents, assets, tasks…) in the workbench's language: panes and hairlines,
   2–4 px corners, outlined buttons, amber only for the one action that matters */
.wb .ws{--card:var(--p1);--raised:var(--p2);--sunk:var(--p2);--line:#1E2632;--fg:var(--tx);--text:var(--tx);--text2:var(--tx2);--muted:var(--dim);font-family:Inter,-apple-system,system-ui,sans-serif}
.wb .ws .x-card,.wb .ws .vcard,.wb .ws .vgroup>div,.wb .ws .vmtile,.wb .ws .wsclassic .card{border-radius:4px;background:var(--p1);border:1px solid var(--line);box-shadow:none}
.wb .ws .x-card{padding:12px;gap:8px;margin:0 0 10px}
.wb .ws .x-head{padding:4px 0 10px}.wb .ws .x-title{font-size:17px;font-weight:600;letter-spacing:0}
.wb .ws .x-sub{font-size:11px;color:var(--dim)}
.wb .ws .x-icon{border-radius:4px;width:36px;height:36px}
.wb .ws .x-sec h4,.wb .ws .wsclassic .section h3,.wb .ws h3{font:600 10.5px Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);margin:14px 0 6px}
.wb .ws .x-btn,.wb .ws .vbtn{height:36px;border-radius:4px;background:transparent;border:1px solid var(--line2);color:var(--tx);font-size:13px;font-weight:500;flex:0 1 auto;padding:0 14px}
.wb .ws .x-btn.amber,.wb .ws .vbtn.amber,.wb .ws .vbtn.primary{background:transparent;border-color:var(--amb);color:var(--amb)}
.wb .ws .x-btn.teal{background:transparent;border-color:var(--teal);color:var(--teal)}
.wb .ws .x-btn.sm{height:32px;border-radius:4px}
.wb .ws .x-seg,.wb .ws .vseg{border-radius:4px;background:var(--p1)}.wb .ws .x-seg button,.wb .ws .vseg button{border-radius:3px;height:32px}
.wb .ws .vchip,.wb .ws .x-chip,.wb .ws .x-tag{border-radius:3px}
.wb .ws .vtile{border-radius:4px}
.wb .ws input,.wb .ws .vin,.wb .ws textarea,.wb .ws select{background:var(--p2);border:1px solid var(--line2);color:var(--tx);border-radius:4px;height:38px;padding:0 10px;font:13px Inter,system-ui,sans-serif;box-sizing:border-box;-webkit-appearance:none;appearance:none;max-width:100%}
.wb .ws textarea{height:auto;font:12px/1.45 'JetBrains Mono',ui-monospace,monospace;padding:8px 10px}
.wb .ws input[type=checkbox],.wb .ws input[type=radio]{-webkit-appearance:auto;appearance:auto;width:16px;height:16px;padding:0;accent-color:var(--amb)}
.wb .ws input[type=password],.wb .ws input[type=text],.wb .ws input[type=number],.wb .ws input[type=search],.wb .ws input:not([type]){width:100%}
.wb .ws .wsclassic button,.wb .ws button.small{height:32px;border-radius:4px;background:transparent;border:1px solid var(--line2);color:var(--tx);font:500 12.5px Inter,system-ui,sans-serif;padding:0 12px;line-height:30px;white-space:nowrap}
.wb .ws .wsclassic button.primary,.wb .ws button.small.primary{border-color:var(--amb);color:var(--amb);background:transparent}
.wb .ws .wsclassic button.ghost{border-color:transparent;color:var(--teal);padding:0 4px}
.wb .ws pre{border-radius:4px;background:var(--p2);font-size:11px}
.wb .ws .x-bar,.wb .ws .x-bar>i{border-radius:2px;height:6px}
`;

// ---------------------------------------------------------------- small pieces
const ICON = { trace: 'M3 7h6M7 12h10M5 17h7', explore: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', progress: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', library: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11', history: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2', back: 'M15 5l-7 7 7 7', chat: 'M4 5h16v11H8l-4 4z' };
const svgNS = 'http://www.w3.org/2000/svg';
export function svgi(name, s = 18, c = 'currentColor') { const e = document.createElementNS(svgNS, 'svg'); for (const [k, v] of Object.entries({ width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: c, 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) e.setAttribute(k, v); const p = document.createElementNS(svgNS, 'path'); p.setAttribute('d', ICON[name]); e.append(p); return e; }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const raw = (html, tag = 'div', style = {}) => { const e = h(tag, { style }); e.innerHTML = html; return e; };
const hex = (n) => '0x' + Number(n).toString(16);
const pct = (r) => (r * 100).toFixed(1) + '%';
// toLocaleString is slow on every call; group thousands by hand
const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const NS = /\bturbulenz::boundless::/g;

export function pane(title, meta, ...body) { return h('section.pane', h('div.ph', h('span', title), meta != null && meta !== '' ? h('span.meta', meta) : null), ...body); }
const note = (...t) => h('div.note', ...t);
const kv = (k, v) => h('div.kv', h('span', k), h('span', v));

// asm colouring by token class (Binary Ninja / IDA)
const TOK = /(L\+0x[0-9a-f]+)|(\[[^\]]*\])|\b(r[a-z0-9]+|e[a-z]{2}|[a-d]l|[sd]il|xmm\d+)\b|(0x[0-9a-f]+|\b\d+\b)|([A-Za-z_][\w:]*::[\w:~<>]+)|(word ptr|byte ptr|dword ptr|qword ptr)/g;
export function asmHtml(text) {
  const t = String(text || '').replace(NS, ''); const sp = t.indexOf(' '); const mn = sp < 0 ? t : t.slice(0, sp); const ops = sp < 0 ? '' : t.slice(sp + 1);
  const col = /^(call|jmp)$/.test(mn) ? 'var(--sym)' : /^j/.test(mn) ? 'var(--eu)' : 'var(--mn)';
  let out = '', i = 0;
  for (const m of ops.matchAll(TOK)) {
    out += esc(ops.slice(i, m.index)); i = m.index + m[0].length; const g = m[0];
    if (m[1]) out += `<span style="color:var(--dim)">${esc(g)}</span>`;
    else if (m[2]) out += '[' + g.slice(1, -1).split(/([+-])/).map((p) => (/^r[a-z0-9]+$|^e[a-z]{2}$/.test(p) ? `<span style="color:var(--reg)">${p}</span>` : /^(0x[0-9a-f]+|\d+)$/.test(p) ? `<span style="color:var(--off)">${p}</span>` : esc(p))).join('') + ']';
    else if (m[3]) out += `<span style="color:var(--reg)">${g}</span>`;
    else if (m[4]) out += `<span style="color:var(--imm)">${g}</span>`;
    else if (m[5]) out += `<span style="color:var(--sym)">${esc(g)}</span>`;
    else out += `<span style="color:var(--dim)">${g}</span>`;
  }
  out += esc(ops.slice(i));
  return `<span style="color:${col}">${esc(mn)}</span>${ops ? ' ' + out : ''}`;
}
const CPP = /\b(if|else|for|while|return|bool|const|true|false|unsigned|signed|char|int|void|auto|static|inline|class|struct|namespace|reinterpret_cast|static_cast|nullptr|virtual|override|public|private|enum)\b|(\b0x[0-9a-f]+\b|\b\d+\b)|(\bm_\w+)|(\b[A-Za-z_]\w*::\w+)|("(?:[^"\\]|\\.)*")|(\/\/.*$)/g;
export function cppHtml(s) {
  let out = '', i = 0; s = String(s ?? '');
  for (const m of s.matchAll(CPP)) { out += esc(s.slice(i, m.index)); i = m.index + m[0].length; const c = m[1] ? 'var(--kw)' : m[2] ? 'var(--imm)' : m[3] ? 'var(--off)' : m[4] ? 'var(--sym)' : m[5] ? 'var(--str)' : 'var(--dim)'; out += `<span style="color:${c}">${esc(m[0])}</span>`; }
  return out + esc(s.slice(i));
}

// ---------------------------------------------------------------- async data: computed once, the screen redraws when ready
const memo = new Map();
function load(env, key, fn) {
  const m = memo.get(key);
  if (m && m.done) return m;
  if (!m) { const e = { done: false }; memo.set(key, e); Promise.resolve().then(fn).then((v) => { e.value = v; e.done = true; }, (err) => { e.error = String(err?.message || err); e.done = true; }).finally(() => (env.redrawNow || env.redraw)()); } // what the screen waits for is shown at once
  if (memo.size > 200) memo.delete(memo.keys().next().value);
  return memo.get(key);
}
export const forget = (prefix) => { for (const k of [...memo.keys()]) if (k.startsWith(prefix)) memo.delete(k); };
const waitNote = (what) => note(`Working out ${what}…`);
const syncMemo = new Map();
function memoSync(key, fn) { if (syncMemo.has(key)) return syncMemo.get(key); const v = fn(); syncMemo.set(key, v); if (syncMemo.size > 100) syncMemo.delete(syncMemo.keys().next().value); return v; }

// ---------------------------------------------------------------- references, chips, claims
/** A reference: tap opens it, a long press peeks at its card. */
export function refEl(env, ref, label = null, style = {}) {
  let timer = null, long = false;
  return h('button.ref', { style, onclick: (ev) => { ev.stopPropagation(); if (long) { long = false; return; } env.open(ref); },
    ontouchstart: () => { long = false; timer = setTimeout(() => { long = true; env.peek(ref); }, 450); }, ontouchend: () => clearTimeout(timer), ontouchmove: () => clearTimeout(timer),
    oncontextmenu: (ev) => { ev.preventDefault(); env.peek(ref); } }, label ?? ref);
}
/** Text with every reference in it made tappable. */
export function linkify(env, text) {
  const s = String(text || ''); const out = []; let i = 0;
  for (const m of s.matchAll(/\b(fn|type|unit|cmd|msg|sys|comp|asset|tab|rec|fx|pass|term|q|idiom|page|tour|round|str):[\w:~<>.,*&/\-+#@]+(?:\([^()\n]*\)(?: const)?)?(?:[+#@][\w.]+)?/g)) { out.push(s.slice(i, m.index)); const r = m[0].replace(/[.,]$/, ''); out.push(refEl(env, r)); i = m.index + r.length; }
  out.push(s.slice(i)); return out;
}
function stateClass(claims, c) { const st = claims.stateOf(c); if (st === 'conflict' || st === 'stale') return 'st-' + st; return 'st-' + claims.confOf(c); }
/** Provenance chip: author, round, evidence count; tap opens the claim's history. */
export function chip(env, c) {
  const W = env.wb.claims;
  return h('button.chip.' + stateClass(W, c), { onclick: () => env.push({ kind: 'blame', id: c.subj + '|' + c.pred }) }, `${W.confOf(c)} · ${c.by}${c.round ? ' · r' + c.round.replace(/^.*\//, '') : ''}${c.ev?.length ? ` · ${c.ev.length} ev` : ''}`);
}
function claimRows(env, subj, { deep = true, n = 12 } = {}) {
  const W = env.wb.claims; const cs = W.current(subj, { deep }).slice(-n); const fresh = Date.now() - 8000;
  return cs.map((c) => h('div' + (c.at > fresh ? '.pulse' : ''), { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '2px 8px', padding: '6px 12px', borderBottom: '1px solid var(--line)', alignItems: 'baseline' } },
    h('div', { style: { minWidth: 0, fontSize: '12px', lineHeight: 1.4 } }, c.subj !== subj ? [refEl(env, c.subj, c.subj.slice(subj.length) || c.subj), ' '] : null, h('span.dim', c.form ? 'write ' + c.form : c.pred), ' ', c.form ? h('button.m', { style: { color: 'var(--tx2)' }, onclick: () => env.push({ kind: 'attach', id: String(c.seq) }) }, `${String(c.value).split('\n').length} lines ›`) : h('span', { style: { color: 'var(--tx)', overflowWrap: 'anywhere' } }, short(c.value, 140))),
    h('div', { style: { display: 'flex', gap: '4px' } }, chip(env, c), c.by !== 'user' ? [h('button.chip', { title: 'confirm', onclick: () => W.setStatus(c.seq, 'confirmed').then(() => env.redraw()) }, '✓'), h('button.chip', { title: 'reject', onclick: () => W.setStatus(c.seq, 'rejected').then(() => env.redraw()) }, '✕')] : null)));
}
function questionRows(env, subj) {
  return env.wb.claims.open(subj).slice(0, 8).map((q) => h('div', { style: { display: 'flex', gap: '8px', padding: '6px 12px', borderBottom: '1px solid var(--line)', fontSize: '12px', alignItems: 'baseline' } }, h('span.m', { style: { color: 'var(--amb)' } }, 'q:' + q.q), h('span', { style: { flexGrow: 1 } }, refEl(env, q.subj, q.subj.replace(subj, '') || q.subj), ' ', q.text), typeof q.q === 'number' ? h('button.chip', { onclick: () => env.answer(q) }, 'answer') : null));
}

// ---------------------------------------------------------------- chrome
/** The live pill: one lane per agent, the current round in amber, waiting-on-you as an amber wash. Tap: Trace. */
function pill(env) {
  const W = env.wb.claims; const now = Date.now(); const span = 90e3; const agents = env.agentsNow();
  const lanes = (agents.length ? agents : [{ id: 'lead', state: env.S.running ? 'running' : 'thinking' }]).slice(0, 3).map((a) => {
    const rs = W.rounds.filter((r) => r.agent === a.id && r.at > now - span);
    const segs = rs.map((r) => [Math.max(0, (r.at - (r.ms || 0) - (now - span)) / span), Math.max(0.02, (r.ms || 1000) / span), '#3C4A5E']);
    if (a.state === 'running' || (a.id === 'lead' && env.S.running)) segs.push([0.94, 0.06, 'var(--amb)']);
    if (a.waiting) segs.push([0.2, 0.8, 'rgba(242,165,65,.35)']);
    return h('div.ln', segs.map(([x, w, c]) => h('span', { style: { left: (x * 100).toFixed(0) + '%', width: (w * 100).toFixed(0) + '%', background: c } })));
  });
  let t = null;
  // nothing in the last 90 s: say so, rather than draw an empty strip
  const busy = lanes.some((l) => l.childNodes.length);
  const lastN = W.rounds.length ? W.rounds[W.rounds.length - 1].n : 0;
  const label = busy ? null : h('span.m', { style: { fontSize: '10px', color: 'var(--dim)', lineHeight: '22px', display: 'block', textAlign: 'center' } }, env.S.paused ? 'paused' : lastN ? `idle · r${lastN}` : 'idle');
  return h('button.pill', { 'aria-label': 'Agents', onclick: () => env.go('trace'), ontouchstart: () => { t = setTimeout(() => { const f = env.focusRef(); if (f) env.open(f); }, 500); }, ontouchend: () => clearTimeout(t) }, busy ? lanes : label);
}
export function top(env, crumb, { back = true } = {}) {
  return h('header.top', back && env.canBack() ? h('button.back', { 'aria-label': 'Back', onclick: () => env.back() }, svgi('back', 18)) : h('span', { style: { width: '6px' } }), h('div.crumb', crumb), pill(env));
}
export function lensBar(items, active, pick) { return h('div.lens', items.map(([id, label]) => h('button' + (id === active ? '.on' : ''), { onclick: () => pick(id) }, label))); }
export function tabs(active, go, badges = {}) {
  const T = [['trace', 'Trace'], ['explore', 'Explore'], ['progress', 'Progress'], ['library', 'Library'], ['history', 'History']];
  return h('nav.wtabs', { 'aria-label': 'Places' }, T.map(([id, l]) => h('button' + (id === active ? '.on' : ''), { onclick: () => go(id) }, svgi(id, 18), l, badges[id] ? h('span.wbd', String(badges[id])) : null)));
}
const crumbOf = (ref) => { const p = parseRef(ref); const parts = String(p.name).replace(/\(.*$/, '').split('::'); const last = parts.pop(); return [h('span.dim', `${p.kind} › `), parts.length ? h('span.dim', parts.slice(-1)[0] + ' › ') : null, last + (p.pos || '')]; };

// ================================================================ TRACE (Perfetto/Tracy tracks; Now)
export function tracePage(env) {
  const W = env.wb.claims; const S = env.S;
  const asks = env.asks();
  const askEls = asks.slice(0, 3).map((a) => h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', padding: '10px 12px', background: 'rgba(242,165,65,.10)', borderBottom: '1px solid var(--line)' } }, h('span', { style: { width: '8px', height: '8px', borderRadius: '4px', background: 'var(--amb)', flexShrink: 0 } }), h('span', { style: { fontSize: '12.5px', flexGrow: 1, lineHeight: 1.35 } }, `${a.who} asks: `, linkify(env, a.text)), h('button.btn.amb', { onclick: () => env.answer(a) }, 'Answer')));
  // rounds: thousand characters per round, newest amber (a frame-time strip)
  const rs = W.rounds.slice(-14); const maxC = Math.max(1, ...rs.map((r) => r.chars || 0));
  const bars = h('div', { style: { display: 'flex', gap: '4px', alignItems: 'flex-end', height: '78px', padding: '8px 12px 6px' } }, rs.map((r, i) => h('button', { style: { flex: '1 1 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }, onclick: () => env.push({ kind: 'round', id: `${r.agent}/${r.n}` }) }, h('span', { style: { width: '100%', height: Math.max(2, (r.chars || 0) / maxC * 54).toFixed(0) + 'px', background: i === rs.length - 1 ? 'var(--amb)' : '#3C4A5E', borderRadius: '1px' } }), h('span.m', { style: { fontSize: '9px', color: 'var(--dim)' } }, r.n))));
  // tracks
  const waiting = Object.fromEntries(env.agentsNow().filter((a) => a.waiting).map((a) => [a.id, true]));
  const tm = tracksModel(W.rounds, env.wb.slices(), { waiting });
  const sel = env.tabState('traceSel');
  const width = Math.min(window.innerWidth || 390, 900) - 26; const L = 64; const sc = (width - L) / tm.span; const X = (t) => L + (t - tm.t0) * sc; const RH = 30;
  const tracks = h('div', { role: 'img', 'aria-label': 'Activity of the agents and the harness over the last 90 seconds', style: { position: 'relative', width: width + 'px', height: (22 + Math.max(1, tm.lanes.length) * RH + 8) + 'px', margin: '8px 12px' } },
    [0, 15, 30, 45, 60, 75, 90].map((s) => [h('span.m', { style: { position: 'absolute', left: X(tm.t0 + s * 1000) + 'px', top: 0, fontSize: '9px', color: 'var(--dim)' } }, s - 90 === 0 ? 'now' : `${s - 90}s`), h('span', { style: { position: 'absolute', left: X(tm.t0 + s * 1000) + 'px', top: '14px', width: '1px', height: (tm.lanes.length * RH + 8) + 'px', background: 'var(--line)' } })]),
    tm.lanes.map((ln, i) => { const y = 22 + i * RH; return [h('div', { style: { position: 'absolute', left: 0, top: y + 'px', width: (L - 4) + 'px', height: (RH - 4) + 'px', display: 'flex', alignItems: 'center', fontSize: '10px', color: 'var(--tx2)', lineHeight: 1.1 } }, ln.name),
      ln.slices.map((s, k) => { const id = `${ln.name}|${k}|${s.a}`; const c = s.kind === 'waiting' ? 'rgba(242,165,65,.22)' : s.kind === 'model' ? '#3C4A5E' : s.kind === 'tools' ? '#2F5578' : s.kind === 'permuter' ? (s.data?.score > s.data?.from ? 'var(--amb)' : '#38615A') : '#38615A';
        return h('button', { onclick: () => env.setTabState('traceSel', { lane: ln.name, s }), style: { position: 'absolute', left: X(s.a) + 'px', top: (y + 3) + 'px', width: Math.max(2, (s.b - s.a) * sc - 1) + 'px', height: (RH - 10) + 'px', background: c, borderRadius: '2px', fontSize: '9.5px', color: s.kind === 'waiting' ? 'var(--amb)' : 'var(--tx)', display: 'flex', alignItems: 'center', padding: '0 4px', overflow: 'hidden', whiteSpace: 'nowrap', outline: sel?.s?.a === s.a && sel?.lane === ln.name ? '2px solid var(--tx)' : 'none', outlineOffset: '1px' } }, (s.b - s.a) * sc > 30 ? s.label : ''); })]; }));
  // selected slice details
  let details = null;
  if (sel?.s) {
    const s = sel.s; const d = s.data || {};
    const rows = [['slice', s.label || s.kind], ['start · length', `${((s.a - Date.now()) / 1000).toFixed(1)} s · ${((s.b - s.a) / 1000).toFixed(1)} s`]];
    if (s.kind === 'permuter') rows.push(['function', refEl(env, d.fn)], ['compiles', String(d.tried)], ['best', h('span', { style: { color: d.score > d.from ? 'var(--inst)' : 'var(--tx)' } }, `${pct(d.score)}, was ${pct(d.from)}`)], ['rewrites', d.steps?.join(' + ') || 'none better']);
    if (s.kind === 'tools' && d.cmds) { rows.push(['round', refEl(env, `round:${d.agent}/${d.n}`)]); for (const c of d.cmds.slice(0, 8)) rows.push([c.tool, h('span', linkify(env, `${c.args} → ${c.error ? '✗ ' + c.error : c.summary}`))]); }
    details = pane('Selected', '', rows.map(([k, v]) => kv(k, v)), s.kind === 'tools' ? h('div', { style: { padding: '8px 12px' } }, h('button.btn', { onclick: () => env.push({ kind: 'round', id: `${d.agent}/${d.n}` }) }, 'Open as a notebook page')) : null);
  }
  // now: each agent's focus, the round's commands, and claims landing
  const cards = env.currentCommands();
  const lanes = env.agentsNow().map((a) => h('div', { style: { padding: '8px 12px', borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '4px' } },
    h('div', { style: { display: 'grid', gridTemplateColumns: 'auto auto minmax(0,1fr)', gap: '8px', alignItems: 'baseline' } }, h('span', { style: { fontWeight: 600, fontSize: '12.5px' } }, a.name), h('span.dim', { style: { fontSize: '11px', whiteSpace: 'nowrap' } }, a.state + (a.round ? ` · r${a.round}` : '')), a.focus ? refEl(env, a.focus, null, { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', textAlign: 'right', fontSize: '11.5px' }) : h('span')),
    (cards[a.id] || []).slice(0, 6).map((c) => h('div.m', { style: { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontSize: '11px', color: c.state === 'running' ? 'var(--amb)' : c.state === 'failed' ? 'var(--ef)' : 'var(--tx2)' } }, `${c.state === 'running' ? '▸' : c.state === 'done' ? '✓' : c.state === 'failed' ? '✗' : '·'} ${c.text}`))));
  const feed = W.claims.slice(-10).reverse().map((c) => h('div' + (c.at > Date.now() - 8000 ? '.pulse' : ''), { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '2px 8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', fontSize: '11.5px', alignItems: 'center' } }, h('div', { style: { minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, refEl(env, c.subj), ' ', h('span.dim', c.form ? 'write ' + c.form : c.pred), ' ', c.form ? '' : short(c.value, 50)), chip(env, c)));
  const scores = W.scores.slice(-6).reverse().map((s) => { const f = env.target()?.fnByName.get(s.fn); return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 90px 48px', gap: '8px', alignItems: 'center', padding: '4px 12px', borderBottom: '1px solid var(--line)' } }, f ? refEl(env, env.fnRef(f), env.fnRef(f).slice(3), { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', minWidth: 0, fontSize: '11px' }) : h('span.m', s.fn), h('span', { style: { height: '5px', background: 'var(--hl)', borderRadius: '1px', overflow: 'hidden' } }, h('span', { style: { display: 'block', width: (s.ratio * 100).toFixed(0) + '%', height: '100%', background: s.exact ? 'var(--teal)' : 'var(--amb)' } })), h('span.m', { style: { fontSize: '10.5px', color: s.exact ? 'var(--teal)' : 'var(--tx2)', textAlign: 'right' } }, s.exact ? '✓' : pct(s.ratio))); });
  const steer = h('div', { style: { display: 'flex', gap: '8px', padding: '8px 12px' } }, h('input.in', { id: 'wbsteer', placeholder: 'A note, a ref to pin, or a task for the lead' }), h('button.btn.amb', { onclick: async (ev) => { const v = ev.target.closest('div').querySelector('input').value.trim(); if (!v) return; await env.steer(v); ev.target.closest('div').querySelector('input').value = ''; } }, 'Send'));
  return [top(env, `Trace · ${S.paused ? 'paused' : S.running ? 'running' : 'last 90 s'}`, { back: false }), ...askEls,
    pane('Now', `${env.agentsNow().length} agent${env.agentsNow().length === 1 ? '' : 's'}`, lanes, steer),
    pane('Rounds', 'thousand characters per round', rs.length ? bars : note('No rounds yet.')),
    pane('Tracks', 'last 90 s', tm.lanes.length ? tracks : note('Nothing ran in the last 90 seconds.')),
    details,
    pane('Claims landing', `${W.claims.length} in the store`, feed.length ? feed : note('No claims yet.')),
    scores.length ? pane('Scores', 'latest checks', scores) : null,
    note('Every slice opens what it did: a round as a notebook page, a check as its diff, the permuter as its best rewrite.'),
    h('div', { style: { display: 'flex', gap: '8px', padding: '0 12px 12px', flexWrap: 'wrap' } }, h('button.btn', { onclick: () => { S.paused = !S.paused; env.redrawAll(); } }, S.paused ? 'Resume' : 'Pause'), h('button.btn', { onclick: () => env.closeSheet() }, 'Back to the chat'))];
}

// ================================================================ EXPLORE
let exploreTimer = null, exploreFocus = false;
export function explorePage(env) {
  const q = env.tabState('wbq') || '';
  // results as you type (after a pause), and the field keeps focus across the redraw
  const inp = h('input.in', { value: q, placeholder: 'find: words, kind:fn, unit:…, unmatched, size:>200, or a ref', oninput: (ev) => { clearTimeout(exploreTimer); const v = ev.target.value.trim(); exploreTimer = setTimeout(() => { exploreFocus = true; env.setTabState('wbq', v); }, 350); }, onkeydown: (ev) => { if (ev.key === 'Enter') { clearTimeout(exploreTimer); const v = ev.target.value.trim(); if (/^[a-z]+:\S+$/.test(v) && !/^(kind|calls|size):/.test(v)) env.open(v); else env.setTabState('wbq', v); } } });
  if (exploreFocus) { exploreFocus = false; setTimeout(() => { try { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } catch {} }, 0); }
  const search = h('div', { style: { padding: '10px 12px', borderBottom: '1px solid var(--line)' } }, inp);
  let results = null;
  if (q) {
    const r = load(env, 'find|' + q, () => env.verb('find', q));
    results = !r.done ? waitNote('the matches') : r.error ? note(r.error) : pane('Found', r.value.summary, h('div', { style: { padding: '6px 0' } }, r.value.output.split('\n').map((l) => /^\S/.test(l) ? h('div.ph', { style: { height: '24px', borderTop: '1px solid var(--line)' } }, h('span', l)) : h('div', { style: { padding: '3px 12px', fontSize: '11.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, linkify(env, l.trim())))));
  }
  const W = env.wb.claims;
  const recent = []; for (let i = W.visits.length - 1; i >= 0 && recent.length < 12; i--) for (const r of W.visits[i].refs) if (!recent.includes(r) && /^(fn|type|unit|cmd):/.test(r)) recent.push(r);
  const pins = W.userEvents.filter((e) => e.t === 'pin').map((e) => e.subj).filter((x, i, a) => a.indexOf(x) === i).slice(-8).reverse();
  const list = (refs) => refs.map((r) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto' } }, refEl(env, r, null, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }), h('span.dim', { style: { fontSize: '10.5px' } }, W.current(r, { deep: true }).length ? `${W.current(r, { deep: true }).length} claims` : '')));
  const t = env.target();
  return [top(env, 'Explore', { back: false }), search, results,
    pins.length ? pane('Pinned', String(pins.length), list(pins)) : null,
    pane('Where the agents looked', 'most recent first', recent.length ? list(recent) : note('Nothing yet. Search above, or open Progress.')),
    t ? pane('Start from', '', list(['unit:buyingplinthscreen.cpp', 'type:BuyingPlinthScreen', 'fn:BuyingPlinthScreen::ValidateInteraction', 'cmd:SellItemsInBuyingPlinth'].filter((r) => !recent.includes(r)))) : note('Load the binary first (Library › Settings).')];
}

/** Lenses per kind, as the canvas draws them. */
const LENSES = {
  fn: [['card', 'Card'], ['code', 'Code'], ['graph', 'Graph'], ['calls', 'Calls'], ['similar', 'Similar'], ['history', 'History']],
  type: [['card', 'Card'], ['bytes', 'Bytes'], ['fields', 'Fields'], ['vtable', 'Vtable'], ['header', 'Header'], ['history', 'History']],
  unit: [['card', 'Card'], ['functions', 'Functions'], ['commands', 'Commands'], ['deps', 'Deps'], ['doc', 'Doc']],
  cmd: [['card', 'Card'], ['bytes', 'Bytes'], ['senders', 'Senders']],
};
/** Tours: a tour's stops in order. Older tours were sometimes stored on the ref they are about (a unit, a type): they count too. */
export const tourName = (subj) => { const m = /^(\w+):(.*)$/.exec(subj); if (!m) return subj; if (m[1] === 'tour') return m[2]; return m[2].split(/::|\//).pop().replace(/\.\w+$/, '').replace(/[+#@].*$/, ''); };
export function tourClaims(W) { const by = new Map(); for (const c of W.claims) if (c.form === 'tour' && W.stateOf(c) !== 'superseded') by.set(tourName(c.subj), c); return by; }
export function tourStops(body) { return String(body || '').split('\n').map((l) => /^\s*(?:[-*]|\d+[.)])?\s*([a-z]+:\S+)\s*[-–—:]?\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ ref: m[1].replace(/[.,;]$/, ''), note: m[2] })); }
function tourPage(env, name) {
  const c = tourClaims(env.wb.claims).get(name);
  if (!c) return [top(env, 'tour:' + name), note('No tour is called that yet. Agents write one with `write tour:' + name + ' tour` and a `=== body` of stops, one ref per line with a note.')];
  const stops = tourStops(c.value); const key = 'tourStep:' + name; const step = Math.min(stops.length - 1, +(env.tabState(key) ?? -1));
  const go = (i) => env.setTabState(key, String(i));
  const intro = String(c.value).split('\n').filter((l) => l.trim() && !tourStops(l).length).join('\n');
  const head = [top(env, 'tour:' + name), h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderBottom: '1px solid var(--line)', fontSize: '12px' } },
    h('button.chip', { disabled: step < 0, onclick: () => go(step - 1) }, '←'),
    h('span', { style: { flexGrow: 1, textAlign: 'center' } }, step < 0 ? `${stops.length} stops` : `stop ${step + 1} of ${stops.length}`),
    h('button.chip', { disabled: step >= stops.length - 1, onclick: () => go(step + 1) }, step < 0 ? 'Start →' : '→'))];
  if (step < 0) return [...head,
    intro ? h('div', { style: { padding: '10px 12px', fontSize: '12.5px', lineHeight: 1.5, whiteSpace: 'pre-wrap' } }, linkify(env, intro)) : null,
    pane('Stops', `${c.by}, ${env.wb.claims.confOf(c)}${c.ev?.[0] ? ' · about ' + c.ev[0] : ''}`, stops.length ? stops.map((s, i) => h('div.wrow', { style: { gridTemplateColumns: '26px minmax(0,1fr)', padding: '7px 12px', cursor: 'pointer' }, onclick: () => go(i) },
      h('span.m.dim', String(i + 1)), h('div', refEl(env, s.ref), s.note ? h('div.dim', { style: { fontSize: '11.5px', marginTop: '2px' } }, linkify(env, s.note)) : null))) : [note('This tour has no stops in a form I can read (one `kind:name` ref per line).')])];
  const s = stops[step];
  return [...head,
    h('div', { style: { padding: '10px 12px', borderBottom: '1px solid var(--line)' } }, h('div', { style: { fontSize: '13px' } }, refEl(env, s.ref)), s.note ? h('div', { style: { fontSize: '12.5px', lineHeight: 1.5, marginTop: '6px' } }, linkify(env, s.note)) : null),
    pane('At this stop', 'tap the ref above to open it fully', cardText(env, 'card|' + s.ref, s.ref))];
}
export function refPage(env, ref) {
  const p = parseRef(ref);
  if (p.kind === 'round') return roundPage(env, p.name);
  if (p.kind === 'tour') return tourPage(env, p.name);
  // names resolve against the class model, built once per binary (in steps, so the page stays responsive)
  const cdb = load(env, 'cdb|' + (env.target()?.sha || ''), () => env.classDBAsync());
  if (!cdb.done) return [top(env, crumbOf(ref)), waitNote('the class model (once per binary)')];
  let r = env.resolve(ref);
  if (r.error) return [top(env, ref), note(r.error + (r.near?.length ? '. Did you mean: ' : '')), h('div', { style: { padding: '0 12px' } }, (r.near || []).map((n) => h('div', refEl(env, n))))];
  const lenses = LENSES[r.kind] || [['card', 'Card'], ['history', 'History']];
  const key = 'lens:' + r.kind; const lens = env.tabState(key) || 'card';
  const head = [top(env, crumbOf(r.ref)), lensBar(lenses, lens, (id) => env.setTabState(key, id))];
  let body;
  try {
    if (r.kind === 'fn') body = fnLens(env, r, lens);
    else if (r.kind === 'type') body = typeLens(env, r, lens);
    else if (r.kind === 'unit') body = unitLens(env, r, lens);
    else if (r.kind === 'cmd') body = cmdLens(env, r, lens);
    else if (r.kind === 'lib' && lens === 'card') body = libLens(env, r);
    else body = lens === 'history' ? historyOf(env, r.ref) : genericCard(env, r);
  } catch (e) { body = [note('This view hit an error: ' + e.message)]; }
  return [...head, ...[].concat(body)];
}
/** A library: its card, then its source files with a check per file, and a check of every file in turn. */
const libJobs = new Map();
function libLens(env, r) {
  const id = r.name; const job = libJobs.get(id);
  // tests, examples, other platforms' ports and optional back ends are not in the game's build
  const offBuild = /(^|\/)(tests?|examples?|contrib|fuzz|demo|win32\w*|wince|msvc|vms|amiga|os2|plugins?|lwsws|test-server|plugin-standalone|projects|scripts)(\/|$)|(^|\/)(example|pngtest|ansi2knr|ckconfig|cjpeg|djpeg|jpegtran|rdjpgcom|wrjpgcom|minigzip|pcretest|pcregrep|pcredemo|dftables|pcre16_\w+|pcre32_\w+)\.c$|lws-plat-(win|mbed3|esp8266)|\/(libuv|libev)\.c$/i;
  const files0 = load(env, 'libfiles|' + id + '|' + (job?.fetched || 0), () => env.libFiles(id));
  const files = files0.done && files0.value ? { ...files0, value: files0.value.filter((p) => !offBuild.test(p)), skipped: files0.value.filter((p) => offBuild.test(p)).length } : files0;
  const checked = env.libChecked(); const perFile = new Map();
  for (const v of Object.values(checked)) if (v.lib === id) { const e = perFile.get(v.file) || { n: 0, exact: 0 }; e.n++; if (v.exact) e.exact++; perFile.set(v.file, e); }
  const runOne = async (file) => { const res = await env.verb('check', `lib:${id} ${file}`); forget('card|lib:' + id); return res; };
  const all = async () => {
    const j = { i: 0, n: files.value.length, stop: false, log: [] }; libJobs.set(id, j); env.redraw();
    for (const f of files.value) { if (j.stop) break; j.cur = f; env.redraw(); try { const res = await runOne(f); j.log.unshift(`${f}: ${res.summary}`); } catch (e) { j.log.unshift(`${f}: ${String(e.message).split('\n')[0]}`); } j.i++; }
    j.cur = null; j.done = true; env.redraw();
  };
  const fetchSrc = async () => { const j = { fetching: true, log: [] }; libJobs.set(id, j); env.redraw(); try { const res = await env.verb('look', `lib:${id} fetch`); j.log.unshift(res.output.split('\n')[0]); } catch (e) { j.log.unshift(e.message); } j.fetching = false; j.fetched = Date.now(); env.redraw(); };
  const actions = !files.done ? waitNote('the stored source') : files.error ? note(files.error) : !files.value
    ? h('div', { style: { padding: '8px 12px' } }, h('button.btn', { disabled: !!job?.fetching, onclick: fetchSrc }, job?.fetching ? 'Downloading…' : 'Download the source'), h('div.dim', { style: { fontSize: '11px', marginTop: '6px' } }, 'The pinned upstream version, every file checked against its expected hash, kept on this device.'))
    : [h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 12px' } },
        job && !job.done && job.n ? [h('span', { style: { flexGrow: 1, fontSize: '12px' } }, `Checking ${job.i + 1}/${job.n}: ${job.cur || ''}`), h('button.chip', { onclick: () => { job.stop = true; } }, 'Stop')]
          : [h('span', { style: { flexGrow: 1, fontSize: '12px' } }, `${files.value.length} source files${files.skipped ? ` (${files.skipped} tests, examples and other platforms left out)` : ''}`), h('button.btn', { onclick: all }, 'Check every file')]),
      job?.log?.length ? h('pre.m', { style: { margin: 0, padding: '4px 12px 8px', fontSize: '10.5px', color: 'var(--tx2)', whiteSpace: 'pre-wrap' } }, job.log.slice(0, 8).join('\n')) : null,
      files.value.slice(0, 300).map((f) => { const e = perFile.get(f); return h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto auto', padding: '5px 12px', gap: '8px' } }, h('span.m', { style: { fontSize: '11px', overflowWrap: 'anywhere' } }, f), h('span.m.dim', { style: { fontSize: '10.5px' } }, e ? `${e.exact}/${e.n}` : ''), h('button.chip', { disabled: !!(job && !job.done && job.n), onclick: async () => { const j = libJobs.get(id) || { log: [] }; j.log = j.log || []; libJobs.set(id, j); j.log.unshift(`${f}: checking…`); env.redraw(); try { const res = await runOne(f); j.log[0] = `${f}: ${res.summary}`; } catch (err) { j.log[0] = `${f}: ${String(err.message).split('\n')[0]}`; } env.redraw(); } }, 'check')); }),
      files.value.length > 300 ? note(`… ${files.value.length - 300} more files: check them by name with \`check lib:${id} <file>\`.`) : null];
  return [genericCard(env, r), pane('Source', 'original compiler and flags', actions)];
}
function verbText(env, key, verb, args) {
  const v = load(env, key, () => env.verb(verb, args));
  if (!v.done) return waitNote('it');
  if (v.error) return note(v.error);
  return h('pre.m', { style: { margin: 0, padding: '8px 12px', fontSize: '11px', lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--tx2)' } }, linkify(env, v.value.output.replace(/\n\nharness:[\s\S]*$/, '')));
}
/** A `look` card drawn as a card: a header (the ref and its headline facts), then label/value rows. The agent-facing
 *  parts are left out: claims and questions have their own panes with chips, and `more:` hints are for agents. */
export function cardView(env, text) {
  const lines = String(text || '').replace(/\n\nharness:[\s\S]*$/, '').split('\n'); const rows = []; let skip = false; let head = null; const facts = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; if (!raw.trim()) continue; const ind = /^\s/.test(raw); const l = raw.trim();
    if (!ind) skip = /^(claims|questions|more|last):/.test(l) || /^more:/.test(l);
    if (skip) continue;
    if (!head) { head = l; continue; }
    const m = /^([a-z][\w ()/.-]{0,28}?):\s+(.*)$/.exec(l);
    if (m && !/^(fn|type|unit|cmd|msg|lib|tour|page|term|q|str|idiom|tab|rec|round):/.test(l)) rows.push([m[1], m[2]]);
    else if (ind && rows.length) rows[rows.length - 1][1] += '\n' + l;
    else if (!rows.length) facts.push(l); else rows.push(['', l]);
  }
  const parts = (head || '').split(/\s{2,}/); const ref = parts[0] || ''; const name = ref.replace(/^\w+:/, '').split('::').slice(-2).join('::');
  return h('div',
    h('div', { style: { padding: '10px 12px 8px', borderBottom: '1px solid var(--line)' } },
      h('div', { style: { fontSize: '15px', fontWeight: 600, color: 'var(--tx)', overflowWrap: 'anywhere' } }, name || ref),
      h('div.m', { style: { fontSize: '11px', color: 'var(--dim)', marginTop: '2px', overflowWrap: 'anywhere' } }, linkify(env, [ref, ...parts.slice(1)].join('  '))),
      facts.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginTop: '6px' } }, facts.map((x) => h('span.m', { style: { fontSize: '11px', color: 'var(--tx2)', overflowWrap: 'anywhere' } }, linkify(env, x.replace(/\s{2,}/g, '  '))))) : null),
    rows.map(([k, v]) => h('div', { style: { display: 'grid', gridTemplateColumns: k ? '88px minmax(0,1fr)' : 'minmax(0,1fr)', gap: '10px', padding: '5px 12px', borderBottom: '1px solid var(--line)', alignItems: 'baseline' } },
      k ? h('span', { style: { fontSize: '11px', color: 'var(--dim)' } }, k) : null,
      h('span.m', { style: { fontSize: '11.5px', lineHeight: 1.45, color: 'var(--tx2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, linkify(env, v)))));
}
/** Code from a lens (a header, a struct): coloured, lines kept whole, scrolled sideways. The intro line before the code is prose. */
function codeVerb(env, key, args) {
  const v = load(env, key, () => env.verb('look', args));
  if (!v.done) return waitNote('it'); if (v.error) return note(v.error);
  const text = v.value.output.replace(/\n\nharness:[\s\S]*$/, ''); const k = text.search(/^(#|namespace|struct|class|\/\/)/m);
  const intro = k > 0 ? text.slice(0, k).trim() : ''; const code = k > 0 ? text.slice(k) : text;
  return h('div', intro ? h('div', { style: { padding: '8px 12px', fontSize: '12px', color: 'var(--tx2)', borderBottom: '1px solid var(--line)' } }, linkify(env, intro)) : null,
    h('pre.m', { style: { margin: 0, padding: '8px 12px', fontSize: '11px', lineHeight: 1.5, whiteSpace: 'pre', overflowX: 'auto' } }, raw(cppHtml(code), 'span')));
}
function cardText(env, key, args) {
  const v = load(env, key, () => env.verb('look', args));
  if (!v.done) return waitNote('it');
  if (v.error) return note(v.error);
  return cardView(env, v.value.output);
}
/** Markdown as written by agents (pages, tours, idioms): headings, lists, code, [[ref]] links. */
export function mdView(env, text) {
  const out = []; let code = null; let tbl = null;
  // a markdown table: a real table, scrolled sideways on a phone, the last column wrapping
  const flushTbl = () => { if (!tbl) return; const [hd, ...rows] = tbl; tbl = null; const cell = (x, i, n, th) => h(th ? 'th' : 'td', { style: { textAlign: 'left', padding: '3px 8px 3px 0', borderBottom: '1px solid var(--line)', verticalAlign: 'top', whiteSpace: i === n - 1 ? 'normal' : 'nowrap', color: th ? 'var(--dim)' : 'var(--tx2)', fontWeight: th ? 500 : 400, minWidth: i === n - 1 ? '160px' : 0 } }, linkify(env, x.replace(/`/g, '')));
    out.push(h('div', { style: { overflowX: 'auto', margin: '6px 0' } }, h('table.m', { style: { borderCollapse: 'collapse', fontSize: '11px' } }, h('tr', hd.map((x, i) => cell(x, i, hd.length, true))), rows.map((r) => h('tr', r.map((x, i) => cell(x, i, r.length, false))))))); };
  for (const line of String(text || '').split('\n')) {
    if (/^```/.test(line)) { if (code) { out.push(h('pre.m', { style: { margin: '6px 0', padding: '8px 10px', background: 'var(--p2)', fontSize: '11px', overflowX: 'auto' } }, raw(cppHtml(code.join('\n')), 'span'))); code = null; } else code = []; continue; }
    if (code) { code.push(line); continue; }
    if (/^\s*\|/.test(line)) { const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim()); if (!cells.every((x) => /^:?-+:?$/.test(x))) (tbl ||= []).push(cells); continue; }
    flushTbl();
    const hm = /^(#{1,3})\s+(.*)$/.exec(line);
    const md = (x) => linkify(env, x.replace(/\[\[([a-z]+:[^\]]+)\]\]/g, '$1'));
    if (hm) out.push(h('div', { style: { fontSize: hm[1].length === 1 ? '15px' : '13px', fontWeight: 600, margin: '10px 0 4px', color: 'var(--tx)' } }, md(hm[2])));
    else if (/^\s*[-*]\s+/.test(line)) out.push(h('div', { style: { paddingLeft: '14px', textIndent: '-10px', margin: '2px 0' } }, '• ', md(line.replace(/^\s*[-*]\s+/, ''))));
    else if (line.trim()) out.push(h('div', { style: { margin: '4px 0' } }, md(line.replace(/^[*_]+|[*_]+$/g, '').replace(/`([^`]+)`/g, '$1'))));
  }
  flushTbl(); if (code) out.push(h('pre.m', code.join('\n')));
  return h('div', { style: { padding: '6px 12px 10px', fontSize: '12.5px', lineHeight: 1.55, color: 'var(--tx2)' } }, out);
}
/** A vtable as a table: slot, method, and whether this class overrides it. */
function vtableView(env, r) {
  const db = env.classDB(); if (!db) return waitNote('the class model');
  let c = null; try { c = db.resolve(r.name.replace(/[+#].*$/, '')); } catch {}
  const slots = c ? db.slots(c) : [];
  if (!slots.length) return note('No vtable: the class has no virtual methods of its own.');
  const own = slots.filter((x) => x.owner === 'own').length;
  return pane('Vtable', `${slots.length} slots · ${own} own`, slots.map((x) => {
    const nm = String(x.text || '').replace(/turbulenz::boundless::/g, '').replace(/std::__1::/g, 'std::');
    const inh = /^inherited from /.test(x.owner) ? x.owner.slice(15).replace(/turbulenz::boundless::/g, '') : null;
    return h('div', { style: { display: 'grid', gridTemplateColumns: '28px minmax(0,1fr) auto', gap: '8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', alignItems: 'baseline', opacity: inh ? 0.62 : 1 } },
      h('span.m.dim', { style: { fontSize: '10.5px' } }, String(x.i)),
      x.fn ? refEl(env, 'fn:' + nm.replace(/\(.*$/, '').split('::').slice(-2).join('::'), nm.replace(/^[\w:~<>]*::(?=[~\w]+\()/, ''), { textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' }) : h('span.m.dim', nm),
      h('span', { style: { fontSize: '10.5px', color: x.owner === 'own' ? 'var(--teal)' : 'var(--dim)' } }, x.owner === 'own' ? 'own' : x.owner === 'pure' ? 'pure' : inh ? inh.split('::').pop() : x.owner));
  }));
}
function genericCard(env, r) {
  // written forms (a page, a tour, an idiom) are shown as the document they are
  const W = env.wb.claims; const form = ['page', 'tour', 'idiom'].includes(r.kind) ? W.value(r.ref, r.kind, r.kind) : null;
  if (form) return [pane(r.kind === 'page' ? 'Page' : r.kind === 'idiom' ? 'Idiom' : 'Tour', `${form.by} · ${W.confOf(form)}`, mdView(env, form.value)), form.pattern ? pane('Pattern', 'asm lines it matches', h('pre.m', { style: { margin: 0, padding: '8px 12px', fontSize: '11px' } }, raw(asmHtml(form.pattern), 'span'))) : null, pane('Claims', '', claimRows(env, r.ref))];
  return [pane('Card', r.kind, cardText(env, 'card|' + r.ref + '|' + W.seq, r.ref)), pane('Claims', '', claimRows(env, r.ref)), questionRows(env, r.ref).length ? pane('Questions', '', questionRows(env, r.ref)) : null];
}
function genericCardOld(env, r) { return [pane('Card', r.kind, verbText(env, 'card|' + r.ref, 'look', r.ref)), pane('Claims', '', claimRows(env, r.ref)), questionRows(env, r.ref).length ? pane('Questions', '', questionRows(env, r.ref)) : null]; }
function historyOf(env, ref) {
  const h0 = env.wb.claims.touching(ref, 40); const d = (at) => new Date(at).toISOString().slice(5, 16).replace('T', ' ');
  return [pane('History', `${h0.length} events`, h0.length ? h0.map((x) => h('div', { style: { display: 'grid', gridTemplateColumns: '78px minmax(0,1fr)', gap: '8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', fontSize: '11.5px' } }, h('span.m.dim', { style: { fontSize: '10.5px' } }, d(x.at)),
    h('span', x.kind === 'claim' ? [x.c.by, ' said ', refEl(env, x.c.subj, x.c.subj.replace(ref, '') || 'it'), ' ', h('span.dim', x.c.pred), ' ', short(x.c.value, 60), ' ', chip(env, x.c)] : x.kind === 'score' ? [`check ${x.s.exact ? 'MATCHED ✓' : pct(x.s.ratio)}`, x.s.round ? [' in ', refEl(env, x.s.round)] : ''] : x.kind === 'visit' ? [`${x.v.by || 'agent'} looked`, x.v.round ? [' in ', refEl(env, x.v.round)] : ''] : x.kind === 'ask' ? [`q:${x.q.q} asked: ${x.q.text}`] : [`you ${x.kind}`, x.u?.text ? ': ' + x.u.text : '']))) : note('Nothing has touched it yet.'))];
}

// ---------------------------------------------------------------- function lenses
function fnLens(env, r, lens) {
  const t = env.target(); const f = r.obj || t.resolveFunction(r.name);
  if (lens === 'code') return codeLens(env, r, f);
  if (lens === 'graph') return graphLens(env, r, f);
  if (lens === 'calls') {
    // Sourcetrail's layout, stacked for a phone: who calls it, then what it calls; game code first, library calls dimmed
    const st = (g) => env.S.project.fns[g.name]; const row = (g, extra) => { const lib = env.libOf?.(g); const s2 = st(g);
      return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: '8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', alignItems: 'baseline', opacity: lib ? 0.6 : 1 } },
        refEl(env, env.fnRef(g), null, { textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: '12px' }),
        h('span.m.dim', { style: { fontSize: '10.5px' } }, lib ? lib : s2?.status === 'matched' ? '✓' : s2?.best ? Math.round(s2.best * 100) + '%' : ''),
        h('span.m.dim', { style: { fontSize: '10.5px' } }, extra || `${g.size} B`)); };
    let callers = env.callersOf(f);
    if (callers == null) { const x = load(env, 'xrefs', () => env.verb('look', r.ref + ' callers')); if (x.done) callers = env.callersOf(f) || []; }
    const seen = new Set(); const callees = []; for (const c of t.callees(f)) { const g = t.fnByName.get(c.name); if (g && !seen.has(g)) { seen.add(g); callees.push(g); } }
    callees.sort((a, b) => !!env.libOf?.(a) - !!env.libOf?.(b));
    return [pane('Callers', callers == null ? 'working out' : String(callers.length), callers == null ? waitNote('the call graph') : callers.length ? callers.slice(0, 40).map((g) => row(g)) : note('No direct callers: it is reached through a vtable or a function pointer.')),
      pane('Callees', String(callees.length), callees.length ? callees.slice(0, 60).map((g) => row(g)) : note('Calls nothing.'))];
  }
  if (lens === 'similar') {
    const stored = load(env, 'fpstored', () => env.fpStored());
    if (!env.fpReady() && !env.tabState('wantFP') && !(stored.done && stored.value)) return [pane('Similar', 'twins, lookalikes, remembered blocks', note('Finding lookalikes compares this function with all 13,000 game functions, so it first fingerprints them: about a minute on a phone, once per session. The agents’ harness does this by itself when it needs it.'), h('div', { style: { padding: '0 12px 10px' } }, h('button.btn.amb', { onclick: () => env.setTabState('wantFP', true) }, 'Fingerprint now')))];
    return [pane('Similar', 'twins, lookalikes, remembered blocks', verbText(env, 'sim|' + r.ref + '|' + env.fpReady(), 'look', r.ref + ' similar'))];
  }
  if (lens === 'history') return historyOf(env, r.ref);
  const st = env.S.project.fns[f.name];
  return [pane('Card', `${f.size} B`, cardText(env, 'card|' + r.ref + '|' + (st?.best || 0) + '|' + env.wb.claims.seq, r.ref)),
    pane('Claims', '', claimRows(env, r.ref)), questionRows(env, r.ref).length ? pane('Questions', '', questionRows(env, r.ref)) : null,
    h('div', { style: { display: 'flex', gap: '8px', padding: '10px 12px', flexWrap: 'wrap' } }, h('button.btn', { onclick: () => env.wb.claims.pin(r.ref).then(() => env.toast('Pinned: the agent sees it at the top of its next results.')) }, 'Pin for the agent'), h('button.btn', { onclick: () => env.prompt('A note on ' + r.ref).then((v) => v && env.wb.claims.note(r.ref, v).then(() => env.redraw())) }, 'Note'), h('button.btn', { onclick: () => env.prompt('Ask a question about ' + r.ref).then((v) => v && env.wb.claims.ask(r.ref, v, 'user').then(() => env.redraw())) }, 'Ask'))];
}
/** Compiler Explorer's source bands + objdiff's aligned columns + the harness's diagnosis. */
function codeLens(env, r, f, { wide = false } = {}) {
  const src = env.sourceOf(f); const st = env.S.project.fns[f.name];
  if (!src) {
    const d = load(env, 'disasm|' + f.name, () => env.target().disasm(f));
    return [pane('Source', 'none yet', note('No source for this function yet. Below: the target only.')), pane('Target', `${f.size} B`, d.done ? h('div', { style: { padding: '4px 8px' } }, (d.value || []).slice(0, 400).map((i) => raw(`<span style="color:var(--dim);display:inline-block;width:34px;text-align:right;margin-right:8px">+${i.off.toString(16)}</span>${asmHtml(niceAsm(env.target(), i.text))}`, 'div', { font: '10.5px/17px var(--mono)', whiteSpace: 'nowrap' }))) : waitNote('the disassembly'))];
  }
  const m = load(env, 'code|' + f.name + '|' + src.length, () => env.codeModel(f, src));
  if (!m.done) return [pane('Source', 'compiling…', waitNote('the diff'))];
  if (m.error || m.value?.error) return [pane('Source', 'does not compile', h('pre.m', { style: { margin: 0, padding: '8px 12px', fontSize: '11px', whiteSpace: 'pre-wrap', color: 'var(--ef)' } }, m.error || m.value.error))];
  const M = m.value;
  const bandBg = (b) => (b == null ? 'transparent' : BANDS[b] + '2B');
  const srcRows = M.lines.map((l) => h('div', { style: { display: 'grid', gridTemplateColumns: '3px 26px minmax(0,1fr)', gap: '0 6px', background: bandBg(l.band), padding: '2px 0' } }, h('span', { style: { background: l.band == null ? 'transparent' : BANDS[l.band] } }), h('span.m', { style: { fontSize: '10px', color: 'var(--dim)', textAlign: 'right' } }, l.n), raw(cppHtml(l.text), 'span', { font: '11.5px var(--mono)', whiteSpace: wide ? 'pre' : 'pre-wrap', overflowWrap: 'anywhere', paddingRight: '8px' })));
  const fs = wide ? 10.5 : 9.5;
  const mk = { '-': ['−', 'var(--delt)'], '+': ['+', 'var(--inst)'], '~': ['≠', 'var(--rept)'], '=': ['', 'var(--dim)'] };
  // pair a '-' with the '+' that follows as a replacement (≠)
  const rows = []; for (let i = 0; i < M.rows.length; i++) { const a = M.rows[i], b = M.rows[i + 1]; if (a.op === '-' && b?.op === '+') { rows.push({ ...a, op: '~', o: b.o, ooff: b.ooff, band: b.band ?? a.band }); i++; } else rows.push(a); }
  const diff = rows.map((x) => h('div', { style: { display: 'grid', gridTemplateColumns: `3px 26px minmax(0,1fr) 12px minmax(0,1fr)`, gap: '0 5px', alignItems: 'center', height: '17px', font: `${fs}px var(--mono)` } },
    h('span', { style: { height: '100%', background: x.band == null ? 'transparent' : BANDS[x.band] } }), h('span', { style: { color: 'var(--dim)', fontSize: (fs - 1) + 'px', textAlign: 'right' } }, x.toff != null && x.op !== '+' ? '+' + x.toff.toString(16) : ''),
    raw(x.op !== '+' ? asmHtml(x.t) : '', 'span', { background: x.op === '-' ? 'var(--del)' : x.op === '~' ? 'var(--rep)' : 'transparent', padding: '0 3px', whiteSpace: 'nowrap', overflow: 'hidden' }),
    h('span', { style: { color: mk[x.op][1], textAlign: 'center' } }, mk[x.op][0]),
    raw(x.op !== '-' ? asmHtml(x.o) : '', 'span', { background: x.op === '+' ? 'var(--ins)' : x.op === '~' ? 'var(--rep)' : 'transparent', padding: '0 3px', whiteSpace: 'nowrap', overflow: 'hidden' })));
  const per = env.S.project.fns[f.name]?.permuted;
  const hn = [...M.diagnosis.map((d) => [d.kind, d.say, 'var(--rept)']), per && per.score > (st?.best || 0) - 1e-9 && per.steps?.length ? ['permuter', `${per.tried} rewrites: ${pct(per.score)} with ${per.steps.join(' + ')}.`, 'var(--inst)'] : null].filter(Boolean);
  const harness = hn.length ? pane('Harness', '', h('div', { style: { display: 'grid', gridTemplateColumns: '72px minmax(0,1fr)', gap: '6px 8px', padding: '8px 12px', fontSize: '11.5px', lineHeight: 1.4 } }, hn.map(([k, s, c]) => [h('span.m', { style: { color: c } }, k), h('span.tx2', linkify(env, s))])), per?.best && per.score > (st?.best || 0) - 1e-9 ? h('div', { style: { padding: '0 12px 10px' } }, h('button.btn', { onclick: () => env.push({ kind: 'text', id: 'Best rewrite of ' + r.ref, text: per.best }) }, 'See the rewrite')) : null) : null;
  return [pane('Source', `${st?.status === 'matched' ? 'matched' : 'draft'} · ${M.lines.length} lines`, h('div', { style: { padding: '4px 0' } }, srcRows)),
    pane('Target · ours', `${M.aligned} / ${M.total} aligned · ${M.exact ? 'MATCH ✓' : pct(M.ratio)}`, h('div', { style: { display: 'grid', gridTemplateColumns: '3px 26px minmax(0,1fr) 12px minmax(0,1fr)', gap: '0 5px', fontSize: '10px', color: 'var(--dim)', padding: '4px 0', fontFamily: 'var(--mono)' } }, h('span'), h('span'), h('span', 'target'), h('span'), h('span', 'ours')), h('div', { style: { padding: '0 6px 6px 4px' } }, diff)),
    harness];
}
/** Binary Ninja's graph: syntax-coloured blocks, edges by branch outcome, a minimap. */
function graphLens(env, r, f, { wide = false } = {}) {
  const G = cfgModel(env.target(), f);
  const sel = env.tabState('cfgSel'); const selB = G.blocks.find((b) => b.off === sel) || null;
  const colors = { true: 'var(--et)', false: 'var(--ef)', always: 'var(--eu)' };
  const svg = `<svg aria-hidden="true" width="${G.w}" height="${G.h}" style="position:absolute;left:0;top:0"><defs>${['true', 'false', 'always'].map((k) => `<marker id="ah-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${colors[k]}"/></marker>`).join('')}</defs>${G.edges.map((e) => `<path d="${edgePath(e)}" stroke="${colors[e.kind]}" stroke-width="1.6" fill="none" marker-end="url(#ah-${e.kind})"/>`).join('')}</svg>`;
  const box = h('div', { style: { position: 'relative', width: G.w + 'px', height: G.h + 'px', margin: wide ? '14px auto 0' : '6px 12px 0' } }, raw(svg, 'div'),
    G.blocks.map((b) => h('button', { onclick: () => env.setTabState('cfgSel', b.off), style: { position: 'absolute', left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', background: 'var(--p2)', border: `1px solid ${b.off === sel ? 'var(--amb)' : 'var(--line2)'}`, borderRadius: '3px', font: '10.5px/15px var(--mono)', overflow: 'hidden' } },
      h('div', { style: { height: '18px', display: 'flex', alignItems: 'center', gap: '6px', padding: '0 6px', background: 'var(--hl)', borderBottom: '1px solid var(--line2)', fontSize: '9.5px', color: 'var(--dim)' } }, '+0x' + b.off.toString(16)),
      h('div', { style: { padding: '4px 6px' } }, b.ins.map((i) => raw(asmHtml(i.text), 'div', { whiteSpace: 'nowrap', overflow: 'hidden', height: '15px' }))))));
  const sc = 64 / G.w; const mini = h('div', { role: 'img', 'aria-label': 'Overview of the graph', style: { position: 'relative', width: '64px', height: Math.min(120, G.h * sc) + 'px', border: '1px solid var(--line2)', borderRadius: '3px', background: 'var(--bg)', flexShrink: 0 } }, G.blocks.map((b) => h('span', { style: { position: 'absolute', left: (b.x * sc).toFixed(0) + 'px', top: (b.y * sc).toFixed(0) + 'px', width: Math.max(3, b.w * sc).toFixed(0) + 'px', height: Math.max(3, b.h * sc).toFixed(0) + 'px', background: b.off === sel ? 'var(--amb)' : 'var(--line2)', borderRadius: '1px' } })));
  const legend = h('div', { style: { display: 'flex', gap: '12px', fontSize: '11px', color: 'var(--dim)', flexWrap: 'wrap' } }, [['var(--et)', 'branch taken'], ['var(--ef)', 'not taken'], ['var(--eu)', 'always']].map(([c, t]) => h('span', { style: { display: 'flex', alignItems: 'center', gap: '5px' } }, h('span', { style: { width: '14px', height: '2px', background: c } }), t)));
  const selText = selB ? [selB.calls.length ? ['Calls ', selB.calls.map((c, i) => [i ? ', ' : '', h('span.m', { style: { color: 'var(--sym)' } }, c.replace(NS, '').replace(/\(.*$/, ''))])] : 'No calls', `; ${selB.ins.length} instructions; ends with `, h('span.m', selB.ins[selB.ins.length - 1]?.text.split(' ')[0] || ''), '. ', h('button.btn', { style: { height: '24px', marginLeft: '4px' }, onclick: () => env.setTabState('lens:fn', 'code') }, 'See it in Code')] : 'Tap a block.';
  return [pane('Control flow', `${G.total} blocks · ${G.n} instructions · ${f.size} B`, h('div', { style: { overflowX: 'auto' } }, box), G.more ? note(`${G.more} more blocks not drawn: `, h('button.ref', { onclick: () => env.setTabState('lens:fn', 'code') }, 'see them in Code')) : null,
    h('div', { style: { display: 'flex', gap: '12px', alignItems: 'flex-end', padding: '10px 12px' } }, h('div', { style: { flexGrow: 1 } }, legend), mini)),
    pane('Selected' + (selB ? ' · block +0x' + selB.off.toString(16) : ''), '', note(selText))];
}

// ---------------------------------------------------------------- type lenses: ImHex pattern view
function typeLens(env, r, lens) {
  if (lens === 'history') return historyOf(env, r.ref);
  if (lens === 'vtable') return [vtableView(env, r)];
  if (lens === 'header') return [pane('Header', 'from the facts, or the written struct', codeVerb(env, 'hdr|' + r.ref + '|' + env.wb.claims.seq, r.ref + ' header'))];
  const B = load(env, 'bytes|' + r.ref + '|' + env.wb.claims.seq + '|' + env.typesReady(), async () => { const db = await env.classDBAsync(); const votes = await env.fieldVotesFor(env.fullType(r.name)); return bytesModel(db, votes, env.wb.claims, env.fullType(r.name), r.ref.replace(/[+#@].*$/, '')); });
  if (lens === 'card') return [pane('Card', '', cardText(env, 'card|' + r.ref + '|' + env.wb.claims.seq, r.ref.replace(/[+#].*$/, ''))), pane('Claims', '', claimRows(env, r.ref.replace(/[+#].*$/, ''))), questionRows(env, r.ref).length ? pane('Questions', '', questionRows(env, r.ref)) : null];
  if (!B.done) return [waitNote('the layout from the code')];
  if (B.error) return [note(B.error)];
  const M = B.value; const selOff = env.tabState('fieldSel') ?? (posOffset(r.pos) ?? null);
  const wide = (window.innerWidth || 390) >= 900; const per = wide ? 16 : 8;
  const typed = M.fields.filter((x) => x.type || x.name);
  if (lens === 'fields') return [pane('Fields', `${M.fields.length} offsets · ${typed.length} typed or named`, patternTable(env, r, M, M.fields, selOff)), selOff != null ? fieldDetail(env, r, M, selOff) : null];
  // bytes: a window around the selection or the first typed field
  const first = selOff ?? typed[0]?.off ?? 0; const start = Math.max(0, (first - 0x20) & ~(per - 1)); const end = Math.min(Math.max(M.size, first + 8), start + (wide ? 0x200 : 0x120));
  const at = (b) => M.fields.find((x) => b >= x.off && b < x.off + x.size);
  const grid = [];
  grid.push(h('div.grid8', { style: { gridTemplateColumns: `52px repeat(${per}, minmax(0,1fr))`, fontSize: '9px', color: 'var(--dim)', paddingBottom: '2px' } }, h('span'), [...Array(per)].map((_, i) => h('span', { style: { textAlign: 'center' } }, i.toString(16).toUpperCase().padStart(2, '0')))));
  for (let r0 = start; r0 < end; r0 += per) grid.push(h('div.grid8', { style: { gridTemplateColumns: `52px repeat(${per}, minmax(0,1fr))`, alignItems: 'center' } }, h('span', { style: { fontSize: '9.5px', color: 'var(--dim)' } }, r0.toString(16).padStart(6, '0')),
    [...Array(per)].map((_, i) => { const b = r0 + i; const x = at(b); const c = x?.color; const first2 = x && b === x.off; const on = x && x.off === selOff;
      return h('button', { onclick: () => x && env.setTabState('fieldSel', x.off), style: { height: '16px', background: x ? (c ? c + (on ? '66' : '33') : 'rgba(126,137,153,.14)') : 'transparent', borderTop: x ? `1px solid ${c || 'var(--line2)'}` : '0', borderLeft: first2 ? `2px solid ${c || 'var(--dim)'}` : '0', fontSize: '8.5px', color: x ? c || 'var(--tx2)' : '#3A4554', display: 'flex', alignItems: 'center', justifyContent: 'center', outline: on ? '1px solid var(--tx)' : 'none' } }, '··'); })));
  return [pane('Layout', `+${hex(start)} … +${hex(end - 1)} of ${hex(M.size)}`, h('div', { style: { padding: '8px 10px 8px 12px', display: 'flex', flexDirection: 'column', gap: '1px' } }, grid),
    h('div', { style: { display: 'flex', gap: '8px', padding: '0 12px 8px' } }, h('button.btn', { disabled: start === 0, onclick: () => env.setTabState('fieldSel', Math.max(0, start - 0x80)) }, '‹ earlier'), h('button.btn', { onclick: () => env.setTabState('fieldSel', Math.min(M.size, end + 0x20)) }, 'later ›'))),
    pane('Pattern', `${typed.length} fields typed from call prototypes or named`, patternTable(env, r, M, typed, selOff)),
    selOff != null ? fieldDetail(env, r, M, selOff) : null,
    note('Colour is the field’s type, as in a hex editor’s pattern view. Names come from claims and constructor strings; the rest are typed but unnamed. Tap a byte or a row: the same field is selected everywhere.')];
}
function patternTable(env, r, M, list, selOff) {
  const base = r.ref.replace(/[+#@].*$/, '');
  return [h('div', { style: { display: 'grid', gridTemplateColumns: '10px minmax(0,1.2fr) minmax(0,1fr) 44px 30px', gap: '0 6px', font: '10px var(--mono)', color: 'var(--dim)', padding: '6px 12px', borderBottom: '1px solid var(--line)' } }, h('span'), h('span', 'name'), h('span', 'type'), h('span', 'offset'), h('span', 'votes')),
    list.slice(0, 80).map((x) => h('button.wrow' + (x.off === selOff ? '.hl' : ''), { onclick: () => env.setTabState('fieldSel', x.off), style: { gridTemplateColumns: '10px minmax(0,1.2fr) minmax(0,1fr) 44px 30px', gap: '0 6px', height: '22px', font: '10.5px var(--mono)', width: '100%' } },
      h('span', { style: { width: '8px', height: '8px', borderRadius: '1px', background: x.color || 'var(--line2)' } }), h('span', { style: { color: x.name ? 'var(--tx)' : 'var(--dim)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', borderBottom: x.conf === 'guess' ? '1px dashed var(--amb)' : 0 } }, x.name || 'f_' + x.off.toString(16)),
      h('span', { style: { color: x.color || 'var(--dim)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, (x.type || `${x.size} B`).replace(NS, '')), h('span', { style: { color: 'var(--off)' } }, hex(x.off)), h('span', { style: { color: 'var(--tx2)', textAlign: 'right' } }, x.votes || ''))),
    list.length > 80 ? note(`${list.length - 80} more: `, refEl(env, base, 'see them in Fields')) : null];
}
/** Linked selection: the field's users, its claims, and a one-line way to name it. */
function fieldDetail(env, r, M, off) {
  const x = M.fields.find((y) => y.off === off); if (!x) return null; const base = r.ref.replace(/[+#@].*$/, ''); const sref = `${base}${hexOff(off)}`;
  const users = x.users.map((n) => env.target().fnByName.get(n)).filter(Boolean);
  return pane('Selected · ' + hexOff(off), `${x.size} B · ${x.reads}r ${x.writes}w`, kv('type', x.type ? `${x.type}${x.others.length ? `  (also ${x.others.join(', ')})` : ''}` : 'unknown'), kv('name', x.name || '—'),
    users.length ? h('div', { style: { padding: '6px 12px', fontSize: '11.5px', display: 'flex', flexWrap: 'wrap', gap: '4px 10px' } }, h('span.dim', `used by ${users.length}:`), users.slice(0, 10).map((g) => refEl(env, env.fnRef(g), env.fnRef(g).slice(3).split('::').pop()))) : null,
    claimRows(env, sref, { deep: false }),
    h('div', { style: { display: 'flex', gap: '8px', padding: '8px 12px' } }, h('button.btn', { onclick: () => env.prompt(`Name ${sref}`).then((v) => v && env.wb.claims.say([{ subj: sref, pred: 'name', value: v.trim(), conf: 'confirmed', by: 'user' }]).then(() => { forget('bytes|'); env.redraw(); })) }, 'Name it'), h('button.btn', { onclick: () => env.prompt(`Ask about ${sref}`).then((v) => v && env.wb.claims.ask(sref, v, 'user').then(() => env.redraw())) }, 'Ask')));
}

// ---------------------------------------------------------------- unit lenses; commands as packets (Wireshark)
function unitLens(env, r, lens) {
  if (lens === 'functions') {
    const u = env.units().find((x) => x.file === r.name); const fs = u?.game || [];
    if (!fs.length) return [pane('Functions', 'source order', verbText(env, 'fns|' + r.ref, 'look', r.ref + ' progress n=200'))];
    const st = (g) => env.S.project.fns[g.name]; const done = fs.filter((g) => st(g)?.status === 'matched').length;
    return [pane('Functions', `${done} of ${fs.length} matched · source order`, fs.map((g) => { const s2 = st(g); const pc = s2?.status === 'matched' ? 1 : s2?.best || 0;
      return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 44px 52px', gap: '8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', alignItems: 'center' } },
        refEl(env, env.fnRef(g), (g.pretty || g.name).replace(/turbulenz::boundless::/g, '').replace(/\(.*$/, '').split('::').slice(-1)[0], { textAlign: 'left', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
        h('div', { style: { height: '4px', background: 'var(--line)', borderRadius: '2px' } }, h('div', { style: { height: '4px', width: Math.round(pc * 100) + '%', borderRadius: '2px', background: pc >= 1 ? 'var(--teal)' : 'var(--amb)' } })),
        h('span.m', { style: { fontSize: '10.5px', textAlign: 'right', color: pc >= 1 ? 'var(--teal)' : 'var(--dim)' } }, pc >= 1 ? '✓' : pc ? Math.round(pc * 100) + '%' : `${g.size} B`)); }))];
  }
  if (lens === 'deps') return [pane('Deps', '', verbText(env, 'deps|' + r.ref, 'look', r.ref + ' deps'))];
  if (lens === 'doc') { const v = load(env, 'doc|' + r.ref + '|' + env.wb.claims.seq, () => env.verb('look', r.ref + ' doc')); return [pane('Doc', 'generated from facts and claims', !v.done ? waitNote('the page') : v.error ? note(v.error) : mdView(env, v.value.output.replace(/\n\nharness:[\s\S]*$/, '')))]; }
  if (lens === 'commands') return commandsPanes(env, r);
  return [pane('Card', '', cardText(env, 'card|' + r.ref + '|' + env.wb.claims.seq, r.ref)), pane('Claims', '', claimRows(env, r.ref))];
}
function commandsPanes(env, r, want = null) {
  const t = env.target(); const all = env.commands();
  const u = env.units().find((x) => x.file === r.name); const set = new Set(u?.game || []);
  const mine = all.filter((c) => (env.callersOf(c.fn) || []).some((g) => set.has(g)));
  if (!mine.length) return [note('This file sends no client commands.')];
  const sel = (want && !env.tabState('pktSel|' + want) ? want : env.tabState('pktSel')) || mine[0].name; const c = mine.find((x) => x.name === sel) || mine[0];
  const senderOf = (x) => (env.callersOf(x.fn) || []).find((g) => set.has(g));
  const plist = [h('div', { style: { display: 'grid', gridTemplateColumns: '18px 38px minmax(0,1fr) 24px', gap: '0 6px', padding: '5px 10px', font: '10px var(--mono)', color: 'var(--dim)', borderBottom: '1px solid var(--line)' } }, h('span', '#'), h('span', 'code'), h('span', 'command · sender'), h('span', 'len')),
    mine.map((x, i) => h('button', { onclick: () => { if (want) env.setTabState('pktSel|' + want, '1'); env.setTabState('pktSel', x.name); }, style: { display: 'grid', gridTemplateColumns: '18px 38px minmax(0,1fr) 24px', gap: '0 6px', alignItems: 'center', padding: '4px 10px', font: '11px var(--mono)', background: x === c ? 'var(--sel)' : 'rgba(242,165,65,.10)', borderBottom: '1px solid var(--line)', width: '100%' } }, h('span.dim', i + 1), h('span', { style: { color: 'var(--imm)' } }, commandCode(x) != null ? hex(commandCode(x)) : '?'), h('span', { style: { overflow: 'hidden' } }, h('span', x.name), h('br'), h('span', { style: { fontSize: '9.5px', color: 'var(--dim)' } }, (senderOf(x)?.pretty || '').replace(NS, '').replace(/\(.*$/, '').split('::').pop())), h('span.tx2', x.size)))];
  // field tree and bytes for the selected command
  const size = c.size || 2; const parts = []; for (let o = 0; o < size;) { const hb = c.header.find((b) => b.off === o); if (hb) { parts.push({ o, n: 1, k: o === 0 ? 'kind' : 'code', v: hex(hb.val), g: 0 }); o++; continue; } const f2 = c.fields.find((x) => x.off === o); const nx = Math.min(size, ...c.fields.filter((x) => x.off > o).map((x) => x.off), ...c.header.filter((b) => b.off > o).map((b) => b.off)); parts.push({ o, n: nx - o, k: f2 ? f2.type : `bytes ${o}–${nx - 1}`, v: f2 ? `Pack<${f2.type}>` : 'not packed', g: f2 ? 1 : 2, open: !f2 }); o = nx; }
  const fsel = env.tabState('pktField'); const tr = (d, content, on, onclick) => h('button', { onclick, style: { display: 'block', width: '100%', padding: `3px 10px 3px ${10 + d * 14}px`, font: '11px var(--mono)', whiteSpace: 'pre', background: on ? 'var(--sel)' : 'transparent' } }, content);
  const tree = [tr(0, `▾ ${c.name}, ${size} bytes`), ...parts.map((p, i) => tr(1, [h('span.dim', p.k + ': '), h('span', { style: { color: p.g === 0 ? 'var(--imm)' : p.g === 2 ? 'var(--amb)' : 'var(--tx)' } }, p.v), p.n > 1 ? h('span.dim', `  (${p.n} B at +${p.o})`) : ''], fsel === i, () => env.setTabState('pktField', i)))];
  const cells = []; for (const [i, p] of parts.entries()) for (let k = 0; k < p.n; k++) cells.push({ s: p.g === 0 ? (c.header.find((b) => b.off === p.o)?.val ?? 0).toString(16).padStart(2, '0') : (p.g === 1 ? 'f' : 'u') + k, g: p.g, i });
  const hexp = [h('div', { style: { display: 'flex', gap: '10px', padding: '8px 10px', font: '11.5px var(--mono)' } }, h('span.dim', '0000'), h('span', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 6px' } }, cells.map((x) => h('button', { onclick: () => env.setTabState('pktField', x.i), style: { padding: '0 2px', background: fsel === x.i ? 'var(--sel)' : 'transparent', color: x.g === 0 ? 'var(--imm)' : fsel === x.i ? 'var(--tx)' : 'var(--tx2)' } }, x.s)))),
    note('Bytes after the header vary per message, so they show as the field they belong to: f = a packed field, u = bytes nothing packs.')];
  return [pane('Commands sent', `${mine.length} of ${all.length}`, plist), pane('Fields', refEl(env, 'cmd:' + c.name), h('div', { style: { padding: '4px 0' } }, tree)), pane('Bytes', `${size} B`, hexp)];
}
function cmdLens(env, r, lens) {
  if (lens === 'senders') return [pane('Senders', '', verbText(env, 'snd|' + r.ref, 'look', r.ref + ' senders')), pane('Flow', '', verbText(env, 'flow|' + r.ref, 'look', r.ref + ' flow'))];
  if (lens === 'bytes') { const c = env.commands().find((x) => x.name === r.name); const u = c && env.units().find((x) => x.game.includes(env.callersOf(c.fn)?.[0])); return u ? commandsPanes(env, { name: u.file, ref: 'unit:' + u.file }, r.name) : [pane('Bytes', '', verbText(env, 'cb|' + r.ref, 'look', r.ref + ' bytes'))]; }
  return [pane('Card', '', cardText(env, 'card|' + r.ref, r.ref)), pane('Claims', '', claimRows(env, r.ref))];
}

// ================================================================ PROGRESS (decomp.dev)
export function progressPage(env) {
  const fam = env.tabState('progFam') || 'Screens'; const by0 = env.tabState('progBy') || 'typed'; const by = env.typesReady() || env.tabState('wantTypes') ? by0 : 'matched';
  const units = env.units(); const t = env.target();
  if (!t) return [top(env, 'Progress', { back: false }), note('Load the binary first.')];
  const ready = env.typesReady(); const want = ready || env.tabState('wantTypes');
  const U = load(env, `units|${fam}|${Object.keys(env.S.project.fns).length}|${!!want}|${ready}`, async () => { const db = await env.classDBAsync(); const votes = want ? await env.fieldVotes() : null; return unitsModel(units, { db, votes, isMatched: (f) => env.S.project.fns[f.name]?.status === 'matched', family: fam === 'All' ? null : fam }); });
  const W = env.wb.claims;
  // totals depend only on the project's matches and the claims: computed once per change, not per frame
  const agg = memoSync(`agg|${Object.keys(env.S.project.fns).length}|${W.seq}|${units.length}`, () => { const all = units.flatMap((u) => u.game); return { total: all.length, matched: all.filter((f) => env.S.project.fns[f.name]?.status === 'matched').length, named: new Set(W.claims.filter((c) => c.pred === 'name' && /^type:.*\+0x/.test(c.subj)).map((c) => c.subj)).size }; });
  const allFns = { length: agg.total }; const matched = agg.matched; const named = agg.named;
  let twins = null; try { twins = env.fpStats(); } catch {}
  const big = (n, l, c = 'var(--tx)') => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, h('span.m', { style: { fontSize: '20px', fontWeight: 600, color: c } }, n), h('span', { style: { fontSize: '10.5px', color: 'var(--dim)', lineHeight: 1.3 } }, l));
  const famChips = h('div', { style: { display: 'flex', gap: '6px', padding: '8px 12px', overflowX: 'auto' } }, ['Screens', ...FAMILIES.map((x) => x[0]).filter((x) => x !== 'Screens'), 'Core', 'All'].filter((x, i, a) => a.indexOf(x) === i).map((x) => h('button.chip', { style: { height: '24px', padding: '0 8px', color: x === fam ? 'var(--amb)' : 'var(--dim)', borderColor: x === fam ? 'var(--amb)' : 'var(--line2)' }, onclick: () => env.setTabState('progFam', x) }, x)));
  let grid = waitNote('how much of each file is understood'), list = null, tot = null;
  if (U.done && !U.error) {
    const rows = U.value; const share = (x) => (by === 'matched' ? x.matched / Math.max(1, x.fns) : x.typed / Math.max(1, x.obs));
    const ramp = (x) => `rgba(67,198,172,${(0.12 + 0.88 * Math.min(1, x / 0.5)).toFixed(2)})`;
    const focus = env.focusUnit();
    grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0,1fr))', gap: '3px', padding: '10px 12px' } }, rows.slice(0, 200).map((x) => h('button', { title: x.file, 'aria-label': `${x.file}: ${(share(x) * 100).toFixed(0)}%`, onclick: () => env.open('unit:' + x.file), style: { aspectRatio: '1', borderRadius: '2px', background: ramp(share(x)), outline: x.file === focus ? '2px solid var(--amb)' : 'none', outlineOffset: '1px' } })));
    tot = rows.reduce((a, x) => ({ typed: a.typed + x.typed, obs: a.obs + x.obs }), { typed: 0, obs: 0 });
    const topR = rows.slice().sort((a, b) => (by === 'matched' ? b.matched - a.matched : b.typed - a.typed)).slice(0, 10);
    list = topR.map((x) => h('button.wrow', { onclick: () => env.open('unit:' + x.file), style: { gridTemplateColumns: 'minmax(0,1fr) 90px 60px', gap: '8px', height: '24px', font: '11px var(--mono)', width: '100%' } }, h('span', { style: { color: x.file === focus ? 'var(--amb)' : 'var(--tx)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, x.file.replace(/\.(cpp|mm)$/, '')), h('span', { style: { height: '5px', background: 'var(--hl)', borderRadius: '1px', overflow: 'hidden' } }, h('span', { style: { display: 'block', width: (share(x) * 100).toFixed(0) + '%', height: '100%', background: 'var(--teal)' } })), h('span.tx2', { style: { textAlign: 'right' } }, by === 'matched' ? `${x.matched}/${x.fns}` : `${x.typed}/${x.obs}`)));
  } else if (U.error) grid = note(U.error);
  const meas = [['Matched', matched, allFns.length, 'var(--teal)'], ['Fields typed', tot?.typed || 0, tot?.obs || 0, 'var(--teal)'], ['Fields named', named, tot?.obs || 0, 'var(--amb)'], twins ? ['Twins found', twins.twinFunctions, twins.functions, 'var(--eu)'] : null].filter(Boolean);
  const mbars = meas.map(([l, a, b, c]) => h('div', { style: { display: 'grid', gridTemplateColumns: '84px minmax(0,1fr) 100px', gap: '8px', alignItems: 'center', height: '22px', padding: '0 12px' } }, h('span.tx2', { style: { fontSize: '11.5px' } }, l), h('span', { style: { height: '6px', background: 'var(--hl)', borderRadius: '1px', overflow: 'hidden' } }, h('span', { style: { display: 'block', width: Math.max(0.4, b ? a / b * 100 : 0).toFixed(1) + '%', height: '100%', background: c } })), h('span.m.dim', { style: { fontSize: '10.5px', textAlign: 'right' } }, `${fmt(a)} / ${fmt(b)}`)));
  const saved = Object.entries(env.S.project.savedQueries || {});
  return [top(env, `Progress · ${fam}`, { back: false }),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '12px', padding: '12px' } }, big(fmt(matched), 'functions matched'), big(tot && tot.obs ? `${Math.round(tot.typed / tot.obs * 100)}%` : '—', `${fam === 'All' ? '' : fam.toLowerCase() + ' '}fields typed by the harness`, 'var(--teal)'), big(U.done && !U.error ? fmt(U.value.length) : '…', `${fam === 'All' ? '' : fam.toLowerCase() + ' '}source files`)),
    pane('Measures', fam === 'All' ? 'whole game' : `whole game · ${fam.toLowerCase()}`, h('div', { style: { padding: '6px 0' } }, mbars)), famChips,
    !want ? pane('Field types', 'whole game', note('Typing every field from call prototypes reads all 13,000 game functions: about a minute on a phone, once (it is kept on this device). Until then, files are coloured by matches.'), h('div', { style: { padding: '0 12px 10px' } }, h('button.btn.amb', { onclick: () => env.setTabState('wantTypes', true) }, 'Work it out now'))) : null,
    pane('Files by size', `colour = share of ${by === 'matched' || !want ? 'functions matched' : 'fields typed'}`, grid, h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px 10px', fontSize: '10.5px', color: 'var(--dim)' } }, '0%', h('span', { style: { flexGrow: 1, height: '6px', borderRadius: '1px', background: 'linear-gradient(90deg, rgba(67,198,172,.12), rgba(67,198,172,1))' } }), '50%+', h('button.chip', { style: { marginLeft: '8px', height: '20px' }, onclick: () => env.setTabState('progBy', by === 'matched' ? 'typed' : 'matched') }, by === 'matched' ? 'by fields' : 'by matches'))),
    list ? pane(by === 'matched' ? 'Most matched' : 'Most fields typed', by === 'matched' ? 'matched / functions' : 'typed / observed field offsets', list) : null,
    saved.length ? pane('Saved queries', 'live tiles', saved.map(([n, q]) => { const v = load(env, `sql|${n}|${env.wb.claims.seq}`, () => env.verb('sql', n)); return h('div', { style: { borderBottom: '1px solid var(--line)' } }, h('div', { style: { padding: '6px 12px 2px', fontSize: '11.5px', fontWeight: 600 } }, n), h('pre.m', { style: { margin: 0, padding: '2px 12px 8px', fontSize: '10px', color: 'var(--tx2)', whiteSpace: 'pre', overflowX: 'auto' } }, v.done ? (v.error || v.value.output.split('\n').slice(0, 8).join('\n')) : '…')); })) : null];
}

// ================================================================ LIBRARY (Diátaxis) + review + export
export function libraryPage(env) {
  const W = env.wb.claims; const sec = env.tabState('libSec') || 'review';
  const conflicts = W.conflicts(); const stale = W.stale(); const proposed = W.claims.filter((c) => c.by === 'harness' && W.stateOf(c) === 'current' && !W.status.get(c.seq));
  const forms = (form) => [...new Map(W.claims.filter((c) => c.form === form && W.stateOf(c) !== 'superseded').map((c) => [c.subj, c])).values()];
  const items = { review: 'Review', tours: 'Tours', libs: 'Libraries', playbook: 'Playbook', reference: 'Reference', explanations: 'Pages', more: 'More' };
  const head = [top(env, 'Library', { back: false }), lensBar(Object.entries(items), sec, (id) => env.setTabState('libSec', id))];
  const listOf = (cs, empty) => (cs.length ? cs.map((c) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto', padding: '6px 12px' } }, h('div', refEl(env, c.subj), h('div.dim', { style: { fontSize: '11px' } }, short(String(c.value).split('\n').find((l) => l.trim()) || '', 90))), chip(env, c))) : [note(empty)]);
  if (sec === 'libs') {
    let rows = []; try { rows = env.libRows(); } catch (e) { return [...head, note(e.message)]; }
    const row = (r) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto', padding: '7px 12px' } },
      h('div', refEl(env, r.ref), h('div.dim', { style: { fontSize: '11px' } }, `${r.name} ${r.version}`), r.compiler ? h('div.dim', { style: { fontSize: '10.5px' } }, r.compiler) : null),
      h('div.m', { style: { textAlign: 'right', fontSize: '11px' } }, `${r.reproduced}/${r.fns}`, h('div.dim', { style: { fontSize: '10px' } }, r.kind === 'closed' ? 'closed' : r.on_device ? `${r.on_device} here` : 'reproduced')));
    const by = (k) => rows.filter((r) => r.kind === k).sort((a, b) => b.fns - a.fns);
    return [...head, pane('Open source', 'reproduced / in the binary', by('source').map(row)), pane('Closed source', 'no source to compile', by('closed').map(row)), pane('Compiler output', 'from the game\'s own code', by('runtime').map(row))];
  }
  if (sec === 'tours') { const ts = [...tourClaims(W)]; return [...head, pane('Tours', 'tap one, then Start', ts.length ? ts.map(([n, c]) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto', padding: '6px 12px' } }, h('div', refEl(env, 'tour:' + n), h('div.dim', { style: { fontSize: '11px' } }, `${tourStops(c.value).length} stops${c.subj.startsWith('tour:') ? '' : ' · about ' + c.subj}`)), chip(env, c))) : [note('No tours yet: agents write them with `write tour:<name> tour`.')])]; }
  if (sec === 'playbook') return [...head, pane('Idioms', 'how to match: patterns and the source behind them', listOf(forms('idiom'), 'No idioms yet.')), pane('Translation memory', `${env.tmSize()} blocks remembered`, note('Every matched function’s blocks, with the source lines that produced them. The harness offers them when the same block appears elsewhere.'))];
  if (sec === 'explanations') return [...head, pane('Explanations', 'how the game works', listOf(forms('page'), 'No pages yet: agents write them with `write page:<name> page`.'))];
  if (sec === 'reference') {
    const units = env.units(); const fams = new Map(); for (const u of units) { const f = familyOf(u.file); fams.set(f, (fams.get(f) || 0) + 1); }
    const fam = env.tabState('refFam') || 'Screens';
    return [...head, h('div', { style: { display: 'flex', gap: '6px', padding: '8px 12px', overflowX: 'auto' } }, [...fams].map(([f, n]) => h('button.chip', { style: { height: '24px', padding: '0 8px', color: f === fam ? 'var(--amb)' : 'var(--dim)', borderColor: f === fam ? 'var(--amb)' : 'var(--line2)' }, onclick: () => env.setTabState('refFam', f) }, `${f} ${n}`))),
      pane('Reference', 'one page per file, generated from facts and claims', units.filter((u) => familyOf(u.file) === fam).slice(0, 120).map((u) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto' } }, refEl(env, 'unit:' + u.file), h('button.chip', { onclick: () => { env.setTabState('lens:unit', 'doc'); env.open('unit:' + u.file); } }, 'doc'))))];
  }
  if (sec === 'more') return [...head, pane('Workspace', '', [['Settings', '@settings'], ['Game files', 'assets'], ['Headers', 'headers'], ['Agents', 'agents'], ['Tasks', 'tasks'], ['Tool wishes', 'wishes'], ['Keep running', 'keeprunning'], ['Device checks', 'checks'], ['Profiler', 'profiler'], ['Data tables', 'gamedata'], ['GUI layouts', 'layouts']].map(([l, id]) => h('button.wrow', { style: { gridTemplateColumns: '1fr auto', height: '36px', width: '100%' }, onclick: () => env.push(id === '@settings' ? { kind: 'settings', id: 'settings' } : { kind: 'sub', id }) }, h('span', l), h('span.dim', '›')))),
    pane('Export', 'markdown, claims and activity, to this device', note('A folder that mirrors the game’s source tree: one markdown file per file, type and command, plus claims.jsonl, activity.jsonl and the matched sources. It stays on this device: save it wherever you keep private files, never in the public tools repo.'), h('div', { style: { padding: '0 12px 12px' } }, (() => { const j = env.exportState(); return j?.state === 'building' ? [h('div', { style: { fontSize: '12px', marginBottom: '6px' } }, `Preparing… ${Math.round((j.f || 0) * 100)}% · ${j.label}`), h('div', { style: { height: '4px', background: 'var(--line)', borderRadius: '2px' } }, h('div', { style: { height: '4px', width: `${Math.round((j.f || 0) * 100)}%`, background: 'var(--amb)', borderRadius: '2px' } }))]
      : j?.state === 'ready' ? h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('button.btn.amb', { onclick: () => env.exportSave() }, 'Save ' + j.name), h('span.dim', { style: { fontSize: '11px' } }, `${(j.size / 1024).toFixed(0)} KB`), h('button.chip', { onclick: () => env.exportAll() }, 'Again'))
      : [j?.state === 'failed' ? h('div', { style: { color: 'var(--ef)', fontSize: '12px', marginBottom: '6px' } }, 'Failed: ' + j.error) : null, h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, h('button.btn.amb', { onclick: () => env.exportAll(false) }, 'Export to this device'), h('button.btn', { onclick: () => env.exportAll(true) }, 'With generated pages (slow)'))]; })()))];
  // review: conflicts, stale claims, harness proposals, guesses expired into questions, questions for the user
  const confl = conflicts.map((cs) => h('div', { style: { padding: '8px 12px', borderBottom: '1px solid var(--line)' } }, h('div', { style: { fontSize: '12px', marginBottom: '4px' } }, refEl(env, cs[0].subj), ' ', h('span.dim', cs[0].pred)), cs.map((c) => h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '2px 0' } }, h('span', { style: { flexGrow: 1, color: 'var(--ef)' } }, short(c.value, 60)), chip(env, c), h('button.chip', { onclick: () => W.say([{ subj: c.subj, pred: c.pred, value: c.value, conf: 'confirmed', by: 'user' }]).then(() => env.redraw()) }, 'this one')))));
  const prop = proposed.slice(0, 20).map((c) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: '6px', padding: '5px 12px' } }, h('span', refEl(env, c.subj), ' ', short(c.value, 40)), h('button.chip', { onclick: () => W.setStatus(c.seq, 'confirmed').then(() => env.redraw()) }, '✓'), h('button.chip', { onclick: () => W.setStatus(c.seq, 'rejected').then(() => env.redraw()) }, '✕')));
  const st = stale.slice(0, 20).map((c) => h('div.wrow', { style: { gridTemplateColumns: 'minmax(0,1fr) auto', padding: '5px 12px' } }, h('span', refEl(env, c.subj), ' ', h('span.dim', c.pred), ' ', short(c.value, 40)), chip(env, c)));
  const qs = W.open().slice(0, 20);
  const legacy = env.kbReviewCount();
  return [...head,
    pane('Conflicts', String(conflicts.length), confl.length ? confl : note('No two agents disagree.')),
    pane('Proposed by the harness', String(proposed.length), prop.length ? prop : note('Nothing proposed.')),
    pane('Stale', String(stale.length), st.length ? st : note('No claim’s evidence has changed.')),
    pane('Open questions', String(qs.length), qs.length ? questionRows(env, '') : note('None open.')),
    legacy ? pane('Earlier store', `${legacy} to review`, h('div', { style: { padding: '8px 12px' } }, h('button.btn', { onclick: () => env.push({ kind: 'sub', id: 'review-old' }) }, 'Open the earlier review'))) : null];
}

// ================================================================ HISTORY (replay, blame, compare, progress over time)
export function historyPage(env) {
  const W = env.wb.claims; const agent = env.tabState('histAgent') || 'all'; const view = env.tabState('histView') || 'rounds';
  const agents = [...new Set(W.rounds.map((r) => r.agent))];
  const head = [top(env, 'History', { back: false }), lensBar([['rounds', 'Rounds'], ['claims', 'Claims'], ['compare', 'Compare'], ['progress', 'Over time']], view, (id) => env.setTabState('histView', id)),
    agents.length > 1 ? h('div', { style: { display: 'flex', gap: '6px', padding: '8px 12px' } }, ['all', ...agents].map((a) => h('button.chip', { style: { height: '24px', padding: '0 8px', color: a === agent ? 'var(--amb)' : 'var(--dim)' }, onclick: () => env.setTabState('histAgent', a) }, a))) : null];
  const d = (at) => new Date(at).toISOString().slice(5, 16).replace('T', ' ');
  if (view === 'claims') return [...head, pane('Claims', `${W.claims.length}`, W.claims.slice(-80).reverse().filter((c) => agent === 'all' || c.by === agent).map((c) => h('div', { style: { display: 'grid', gridTemplateColumns: '78px minmax(0,1fr) auto', gap: '8px', padding: '5px 12px', borderBottom: '1px solid var(--line)', fontSize: '11.5px', alignItems: 'baseline' } }, h('span.m.dim', { style: { fontSize: '10.5px' } }, d(c.at)), h('span', refEl(env, c.subj), ' ', h('span.dim', c.form ? 'write ' + c.form : c.pred), ' ', c.form ? '' : short(c.value, 50)), chip(env, c))))];
  if (view === 'compare') {
    const days = Number(env.tabState('cmpDays') || 7); const since = Date.now() - days * 864e5;
    const added = W.claims.filter((c) => c.at >= since && (agent === 'all' || c.by === agent)); const byKind = new Map(); for (const c of added) { const k = c.subj.split(':')[0]; byKind.set(k, (byKind.get(k) || 0) + 1); }
    const matchedNow = W.scores.filter((s) => s.exact && s.at >= since).length;
    return [...head, h('div', { style: { display: 'flex', gap: '6px', padding: '8px 12px' } }, [1, 7, 30].map((n) => h('button.chip', { style: { height: '24px', padding: '0 8px', color: n === days ? 'var(--amb)' : 'var(--dim)' }, onclick: () => env.setTabState('cmpDays', n) }, n === 1 ? 'today' : `${n} days`))),
      pane('Learned', `since ${d(since)}`, kv('claims', String(added.length)), kv('matched', String(matchedNow)), [...byKind].map(([k, n]) => kv(k, String(n)))),
      pane('New', '', added.slice(-30).reverse().map((c) => h('div', { style: { padding: '4px 12px', borderBottom: '1px solid var(--line)', fontSize: '11.5px' } }, refEl(env, c.subj), ' ', h('span.dim', c.pred), ' ', c.form ? '' : short(c.value, 50))))];
  }
  if (view === 'progress') {
    const byDay = new Map(); const seen = new Set();
    for (const s of W.scores) { if (!s.exact || seen.has(s.fn)) continue; seen.add(s.fn); const k = new Date(s.at).toISOString().slice(0, 10); byDay.set(k, (byDay.get(k) || 0) + 1); }
    const names = new Map(); for (const c of W.claims) if (c.pred === 'name' && /\+0x/.test(c.subj)) { const k = new Date(c.at).toISOString().slice(0, 10); names.set(k, (names.get(k) || 0) + 1); }
    const days = [...new Set([...byDay.keys(), ...names.keys()])].sort().slice(-30); let cm = 0, cn = 0; const pts = days.map((k) => ({ k, m: (cm += byDay.get(k) || 0), n: (cn += names.get(k) || 0) }));
    const max = Math.max(1, ...pts.map((p) => Math.max(p.m, p.n))); const Wd = Math.min(window.innerWidth || 390, 900) - 24; const Ht = 120;
    const line = (key, c) => pts.map((p, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, pts.length - 1) * (Wd - 20) + 10).toFixed(1)} ${(Ht - 10 - p[key] / max * (Ht - 20)).toFixed(1)}`).join(' ');
    return [...head, pane('Over time', 'matched functions and named fields, cumulative', pts.length ? raw(`<svg width="${Wd}" height="${Ht}" role="img" aria-label="Progress over time"><path d="${line('m')}" stroke="#43C6AC" stroke-width="2" fill="none"/><path d="${line('n')}" stroke="#F2A541" stroke-width="2" fill="none"/></svg>`, 'div', { padding: '8px 12px' }) : note('Nothing yet.'), h('div', { style: { display: 'flex', gap: '12px', padding: '0 12px 10px', fontSize: '11px', color: 'var(--dim)' } }, h('span', { style: { color: 'var(--teal)' } }, `matched ${cm}`), h('span', { style: { color: 'var(--amb)' } }, `fields named ${cn}`)))];
  }
  const rs = W.rounds.filter((r) => agent === 'all' || r.agent === agent).slice(-60).reverse();
  return [...head, pane('Rounds', `${W.rounds.length}`, rs.length ? rs.map((r) => { const made = W.claims.filter((c) => c.round === `round:${r.agent}/${r.n}`).length; return h('button.wrow', { onclick: () => env.push({ kind: 'round', id: `${r.agent}/${r.n}` }), style: { gridTemplateColumns: '78px 70px minmax(0,1fr) auto', gap: '8px', padding: '6px 12px', width: '100%' } }, h('span.m.dim', { style: { fontSize: '10.5px' } }, d(r.at)), h('span.m', `${r.agent}/${r.n}`), h('span.tx2', { style: { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, r.cmds.map((c) => c.tool).join(' ')), h('span.dim', { style: { fontSize: '10.5px' } }, `${made ? made + ' claims · ' : ''}${((r.chars || 0) / 1000).toFixed(1)}k`)); }) : note('No rounds yet.'))];
}
/** A round as a notebook page: each command, its output (kept once) and the claims it produced. */
export function roundPage(env, id) {
  const W = env.wb.claims; const [agent, n] = String(id).includes('/') ? String(id).split('/') : ['lead', id]; const r = W.rounds.find((x) => String(x.n) === String(n) && (x.agent === agent || !String(id).includes('/')));
  if (!r) return [top(env, 'round:' + id), note('No such round.')];
  const made = W.claims.filter((c) => c.round === `round:${r.agent}/${r.n}`);
  return [top(env, [h('span.dim', 'round › '), `${r.agent}/${r.n}`]), note(`${new Date(r.at).toLocaleString('en-GB')} · ${r.cmds.length} commands · ${((r.chars || 0) / 1000).toFixed(1)}k characters · ${((r.ms || 0) / 1000).toFixed(1)} s`),
    ...r.cmds.map((c, i) => { const o = c.out ? load(env, 'out|' + c.out, () => env.outputOf(c.out)) : null; const open = env.tabState('rnd' + i);
      return pane(`${c.tool}`, c.error ? 'error' : c.summary, h('div.m', { style: { padding: '6px 12px', fontSize: '11px', color: 'var(--tx2)', overflowWrap: 'anywhere' } }, linkify(env, c.args)), c.error ? note(c.error) : null,
        o ? (open ? h('pre.m', { style: { margin: 0, padding: '6px 12px', fontSize: '10.5px', lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--tx2)', maxHeight: '420px', overflowY: 'auto' } }, o.done ? linkify(env, o.value || '(not kept)') : '…') : h('div', { style: { padding: '0 12px 8px' } }, h('button.btn', { onclick: () => env.setTabState('rnd' + i, '1') }, 'Show the output'))) : null); }),
    pane('Claims made', String(made.length), made.length ? made.map((c) => h('div', { style: { padding: '4px 12px', borderBottom: '1px solid var(--line)', fontSize: '11.5px' } }, refEl(env, c.subj), ' ', h('span.dim', c.pred), ' ', c.form ? '' : short(c.value, 60), ' ', chip(env, c))) : note('None.'))];
}
export function blamePage(env, id) {
  const [subj, pred] = String(id).split('|'); const hs = env.wb.claims.history(subj).filter((c) => !pred || c.pred === pred);
  return [top(env, [h('span.dim', 'blame › '), subj]), pane('Every claim', `${subj} ${pred || ''}`, hs.map((c) => h('div', { style: { padding: '8px 12px', borderBottom: '1px solid var(--line)', fontSize: '12px', minWidth: 0 } }, h('div', { style: { fontSize: '13px', color: 'var(--tx)' } }, c.pred === 'name' || c.pred === 'type' ? h('span.m', short(c.value, 200)) : short(c.value, 200)), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 8px', marginTop: '4px', alignItems: 'center', minWidth: 0 } }, chip(env, c), h('span.dim', { style: { fontSize: '10.5px' } }, env.wb.claims.stateOf(c) + ' · ' + new Date(c.at).toISOString().slice(5, 16).replace('T', ' ')), c.round ? refEl(env, c.round) : null), (c.ev || []).length ? h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', marginTop: '4px', minWidth: 0 } }, h('span.dim', { style: { fontSize: '10.5px' } }, 'evidence'), (c.ev || []).map((e) => refEl(env, e, null, { whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'left' }))) : null)))];
}
export function textPage(env, title, text) { return [top(env, title), h('pre.m', { style: { margin: 0, padding: '10px 12px', fontSize: '11px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, raw(cppHtml(text), 'span'))]; }
export function attachPage(env, seq) { const c = env.wb.claims.byId.get(Number(seq)); if (!c) return [top(env, 'attachment'), note('Gone.')]; return [top(env, [h('span.dim', `${c.form} › `), c.subj]), h('div', { style: { padding: '8px 12px', display: 'flex', gap: '6px' } }, chip(env, c), refEl(env, c.subj)), h('pre.m', { style: { margin: 0, padding: '10px 12px', fontSize: '11px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, c.form === 'struct' || c.form === 'source' || c.form === 'header' || c.form === 'idiom' ? raw(cppHtml(String(c.value)), 'span') : linkify(env, String(c.value)))]; }

// ================================================================ WIDE: the workbench side by side
export function widePage(env, ref) {
  const t = env.target(); const r = ref ? env.resolve(ref) : null; const f = r?.kind === 'fn' ? r.obj || t.resolveFunction(r.name) : null;
  const units = env.units(); const cur = f ? units.find((u) => u.game.includes(f)) : r?.kind === 'unit' ? units.find((u) => u.file === r.name) : null;
  const fam = cur ? familyOf(cur.file) : 'Screens';
  const U = load(env, `wunits|${fam}|${Object.keys(env.S.project.fns).length}|${env.typesReady()}`, async () => unitsModel(units, { db: await env.classDBAsync(), votes: env.typesReady() ? await env.fieldVotes() : null, isMatched: (g) => env.S.project.fns[g.name]?.status === 'matched', family: fam }));
  let list = U.done && !U.error ? U.value.slice(0, 60) : [];
  if (cur && U.done && !U.error && !list.some((x) => x.file === cur.file)) { const me = U.value.find((x) => x.file === cur.file); if (me) list = [me, ...list]; }
  const side = h('div.scroll', list.map((x) => { const sel = cur && x.file === cur.file; const share = x.obs ? x.typed / x.obs : x.matched / Math.max(1, x.fns);
    return [h('button', { onclick: () => env.open('unit:' + x.file), style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 46px 34px', gap: '6px', alignItems: 'center', height: '22px', padding: '0 10px', font: '11px var(--mono)', width: '100%', background: sel ? 'var(--hl)' : 'transparent' } }, h('span', { style: { color: sel ? 'var(--amb)' : 'var(--tx2)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, x.file.replace(/\.(cpp|mm)$/, '')), h('span', { style: { height: '4px', background: 'var(--line2)', borderRadius: '1px', overflow: 'hidden' } }, h('span', { style: { display: 'block', width: (share * 100).toFixed(0) + '%', height: '100%', background: 'var(--teal)' } })), h('span.dim', { style: { textAlign: 'right' } }, x.fns)),
      sel ? x.unit.game.map((g) => h('button', { onclick: () => env.open(env.fnRef(g)), style: { display: 'grid', gridTemplateColumns: '8px minmax(0,1fr) 40px', gap: '6px', alignItems: 'center', height: '20px', padding: '0 10px 0 22px', font: '10.5px var(--mono)', width: '100%', background: g === f ? 'var(--sel)' : 'transparent' } }, h('span', { style: { width: '6px', height: '6px', borderRadius: '3px', boxSizing: 'border-box', background: env.S.project.fns[g.name]?.status === 'matched' ? 'var(--teal)' : g === f ? 'var(--amb)' : 'transparent', border: g === f || env.S.project.fns[g.name]?.status === 'matched' ? 0 : '1px solid var(--dim)' } }), h('span', { style: { color: g === f ? 'var(--tx)' : 'var(--tx2)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, (g.pretty || g.name).replace(/\(.*$/, '').split('::').pop()), h('span.dim', { style: { textAlign: 'right' } }, g.size))) : null]; }));
  const ph = (title, meta) => h('div.ph', { style: { height: '28px' } }, h('span', title), meta ? h('span.meta', meta) : null);
  const mid = f ? graphLens(env, r, f, { wide: true }) : r && !r.error ? refPage(env, ref).slice(1) : env.tabState('wbq') ? explorePage(env).slice(1) : [note('Pick a file or a function on the left, or search above.')];
  // the third column: the code for a function; the bytes beside a type's other lenses; else what happened to it
  let right = [];
  try { right = f ? codeLens(env, r, f, { wide: true }) : r && !r.error && r.kind === 'type' ? typeLens(env, r, (env.tabState('lens:type') || 'card') === 'bytes' ? 'fields' : 'bytes') : r && !r.error ? historyOf(env, r.ref) : []; } catch (e) { right = [note(e.message)]; }
  // the trace strip along the bottom
  const tm = tracksModel(env.wb.claims.rounds, env.wb.slices(), {}); const Wd = Math.max(600, (window.innerWidth || 1440) - 40); const sc = (Wd - 150) / tm.span; const X = (t2) => 150 + (t2 - tm.t0) * sc;
  const strip = h('div', { style: { position: 'relative', height: (16 + Math.max(1, Math.min(4, tm.lanes.length)) * 26) + 'px', margin: '4px 0' } }, tm.lanes.slice(0, 4).map((ln, i) => [h('div', { style: { position: 'absolute', left: '12px', top: (8 + i * 26) + 'px', height: '22px', display: 'flex', alignItems: 'center', fontSize: '11px', color: 'var(--tx2)' } }, ln.name), ln.slices.map((s) => h('div', { style: { position: 'absolute', left: X(s.a) + 'px', top: (10 + i * 26) + 'px', width: Math.max(2, (s.b - s.a) * sc - 1) + 'px', height: '18px', background: s.kind === 'waiting' ? 'rgba(242,165,65,.22)' : s.kind === 'model' ? '#3C4A5E' : s.kind === 'tools' ? '#2F5578' : '#38615A', borderRadius: '2px', fontSize: '10px', color: 'var(--tx)', padding: '0 5px', overflow: 'hidden', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' } }, (s.b - s.a) * sc > 40 ? s.label : ''))]));
  return [h('header.top', { style: { height: '40px' } }, env.canBack() ? h('button.back', { 'aria-label': 'Back', onclick: () => env.back() }, svgi('back', 18)) : null, h('span.m', { style: { color: 'var(--amb)', fontSize: '12px', fontWeight: 600, padding: '0 6px' } }, 'mac-decomp'), h('div.crumb', ref ? crumbOf(r?.ref || ref) : 'workbench'), h('input.in', { style: { width: '280px', height: '28px', padding: '4px 8px' }, value: env.tabState('wbq') || '', placeholder: 'find  kind:fn unmatched size:<200, or a ref', onkeydown: (ev) => { if (ev.key !== 'Enter') return; const v = ev.target.value.trim(); if (/^[a-z]+:\S+$/.test(v) && !/^(kind|unit|calls|size|lib):/.test(v)) env.open(v); else { env.setTabState('wbq', v); env.go('explore'); } } }), pill(env)),
    h('div.wgrid', h('section', ph('Units', fam), side), h('section', h('div.scroll', mid)), h('section', h('div.scroll', right)),
      h('section', { style: { gridColumn: '1 / 4' } }, ph('Trace', 'agents and the harness · last 90 s'), strip))];
}
