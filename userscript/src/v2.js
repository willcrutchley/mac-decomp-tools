// The workspace as redesigned (design canvas, page "Redesign"): five sections (Now, Explore, Map, Review, Settings)
// and object pages that gather everything known about one thing. Values here are the design's tokens, so the
// build and the boards match. Older screens (ws.js, wsagents.js) are still reachable as detail pages.
import { h } from './ui.js';
import * as WS from './ws.js';
import { inlineNamesOf, inlineStrings, fieldsFromInlineNames } from './inlinestrings.js';
import { senders, commandCode, systemOrder } from './protomap.js';
import { layoutModel, layoutKind } from './kb/gamedata.js';
import { ecsMatrix } from './kb/catalogue.js';

export const V2_CSS = `
.v2{--bg:#0D1015;--card:#151A21;--raised:#1C232C;--line:#262E39;--text:#E7ECF2;--text2:#C9D2DC;--muted:#95A1AF;--amber:#F2A541;--amberbg:#2A2112;--amberline:#5A4320;--teal:#43C6AC;--tealbg:#12201D;--red:#EF6B6B;--redbg:#2A1616;--ink:#1A1200;--empty:#12171D;
 --sans:Inter,-apple-system,BlinkMacSystemFont,system-ui,sans-serif;--mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;
 background:var(--bg);color:var(--text);font:14px/normal var(--sans);display:flex;flex-direction:column;height:100%;min-height:100%}
:host(:not([data-theme=dark])) .v2.follow{--bg:#F4F5F7;--card:#FFFFFF;--raised:#EEF0F3;--line:#DCE0E5;--text:#14181D;--text2:#2E3640;--muted:#5C6673;--amber:#A85F00;--amberbg:#FFF1DC;--amberline:#E9C793;--teal:#0B7F6A;--tealbg:#DDF3EE;--red:#B3261E;--redbg:#FBE4E2;--ink:#FFFFFF;--empty:#E8EBEF}
.v2 *{box-sizing:border-box}
.v2 a,.v2 button{font:inherit;color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent;cursor:pointer}
.v2 button{background:none;border:0;padding:0;text-align:left}
.v2 .vb{flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch}
.v2 header.vh{padding:16px 16px 10px;display:flex;align-items:flex-start;gap:12px;border:0}
.v2 .vbrow{display:flex;align-items:center;gap:8px;margin-bottom:6px}.v2 .vbrow .vback{margin:0;flex-grow:1}
.v2 .vh .g{flex-grow:1;min-width:0}
.v2 .vback{display:flex;align-items:center;gap:2px;font-size:14px;color:var(--muted);margin-bottom:6px}
.v2 .vkind{font:11px var(--mono);letter-spacing:.06em;color:var(--amber);margin-bottom:2px}
.v2 h1{margin:0;font-size:22px;font-weight:700;letter-spacing:-.01em;line-height:1.2;overflow-wrap:anywhere}
.v2 h1.m{font-family:var(--mono)}
.v2 .vsub{font:12px/1.4 var(--mono);color:var(--muted);margin-top:3px}
.v2 .vmain{padding:2px 16px 12px;display:flex;flex-direction:column;gap:12px}
.v2 .vmain>*{flex-shrink:0}
.v2 .vsegw{padding:0 16px 10px}
.v2 .vseg{display:flex;gap:2px;padding:3px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.v2 .vseg button{flex:1 1 0;height:36px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:13.5px;font-weight:500;color:var(--muted)}
.v2 .vseg button.on{font-weight:600;color:var(--text);background:var(--raised)}
.v2 .vcard{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.v2 .vcard.list{gap:2px;padding:12px 14px 4px}
.v2 .vsec{display:flex;align-items:baseline;gap:8px}
.v2 .vsec h2{margin:0;flex-grow:1;font-size:14px;font-weight:600}
.v2 .vsec span{font:11px var(--mono);color:var(--muted)}
.v2 .vtag{font:11px var(--mono);border-radius:6px;padding:2px 6px;white-space:nowrap;flex-shrink:0;color:var(--muted);background:var(--raised)}
.v2 .vtag.teal{color:var(--teal);background:var(--tealbg)}.v2 .vtag.amber{color:var(--amber);background:var(--amberbg)}.v2 .vtag.red{color:var(--red);background:var(--redbg)}
.v2 .vkb{font:10.5px var(--mono);letter-spacing:.04em;color:var(--muted);width:56px;flex-shrink:0}
.v2 .vrow{display:flex;align-items:center;gap:10px;min-height:60px;padding:8px 0;border-top:1px solid var(--line);width:100%;color:var(--text)}
.v2 .vrow.first{border-top:0}
.v2 .vrow .g{flex-grow:1;min-width:0}
.v2 .vrow .t{font-size:14px;overflow-wrap:anywhere}.v2 .vrow .t.m{font:13px var(--mono)}
.v2 .vrow .s{font-size:12px;color:var(--muted);margin-top:2px;line-height:1.35}
.v2 .vbtn{flex:1 1 0;height:44px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:500;background:var(--raised);color:var(--text);border:1px solid var(--line)}
.v2 .vbtn.p{background:var(--amber);color:var(--ink);font-weight:600;border-color:var(--amber)}
.v2 .vbtns{display:flex;gap:8px}
.v2 .vtog{width:44px;height:26px;border-radius:13px;background:var(--raised);border:1px solid var(--line);position:relative;flex-shrink:0}
.v2 .vtog i{position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:10px;background:var(--muted)}
.v2 .vtog.on{background:var(--teal);border-color:var(--teal)}.v2 .vtog.on i{left:auto;right:2px;background:var(--text)}
.v2 .vchips{display:flex;gap:6px;overflow-x:auto;margin:0 -16px;padding:0 16px;scrollbar-width:none}
.v2 .vchips.wrap{flex-wrap:wrap;overflow:visible;margin:0;padding:0}
.v2 .vchip{height:32px;padding:0 11px;border-radius:16px;border:1px solid var(--line);display:inline-flex;align-items:center;gap:4px;font-size:13px;white-space:nowrap;flex-shrink:0;background:var(--card);color:var(--text2)}
.v2 .vchip span{font:11px var(--mono);color:var(--muted)}
.v2 .vchip.on{background:var(--amber);color:var(--ink);border-color:var(--amber)}.v2 .vchip.on span{color:var(--ink)}
.v2 .vtiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.v2 .vtile{background:var(--raised);border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:2px;color:var(--text)}
.v2 .vtile .l,.v2 .vtile .s{font-size:11.5px;color:var(--muted)}.v2 .vtile .v{font-size:16px;font-weight:600}
.v2 .vmtile{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 12px;display:flex;flex-direction:column;gap:3px;min-height:72px;color:var(--text)}
.v2 .vmtile b{font-size:14px;font-weight:600}.v2 .vmtile .v{font:12px var(--mono);color:var(--text2)}.v2 .vmtile .s{font-size:11.5px;color:var(--muted)}
.v2 .vin{height:44px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text);padding:0 14px;font:15px var(--sans);width:100%;-webkit-appearance:none}
.v2 .vmono{font-family:var(--mono)}
.v2 .vmute{color:var(--muted)}.v2 .vtealc{color:var(--teal)}.v2 .vamberc{color:var(--amber)}
.v2 .vnote{font-size:12px;color:var(--muted);line-height:1.45}
.v2 .vgrid3{display:grid;grid-template-columns:56px minmax(0,1fr) auto;gap:8px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:12.5px}
.v2 .vkv{display:grid;grid-template-columns:92px minmax(0,1fr);gap:8px;font-size:12.5px}.v2 .vkv>span:first-child{color:var(--muted)}.v2 .vkv>span:last-child{font-family:var(--mono);color:var(--text2);overflow-wrap:anywhere}
.v2 .vbar{display:flex;height:30px;border-radius:8px;overflow:hidden;border:1px solid var(--line)}
.v2 .vbar div{background:#232C37;color:var(--muted);font:10.5px var(--mono);display:flex;align-items:center;padding:0 5px;white-space:nowrap;overflow:hidden;min-width:0}
.v2 .vticks{display:flex;justify-content:space-between;font:10.5px var(--mono);color:var(--muted)}
.v2 .vnav{display:flex;padding:6px 8px max(22px,env(safe-area-inset-bottom,0px));border-top:1px solid var(--line);background:var(--bg);flex-shrink:0}
.v2 .vnav button{position:relative;flex:1 1 0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:11px;color:var(--muted);min-height:44px}
.v2 .vnav button.on{color:var(--amber)}
.v2 .vnav .bd{position:absolute;top:-4px;left:50%;margin-left:6px;min-width:18px;height:18px;border-radius:9px;background:var(--amber);color:var(--ink);font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 5px}
.v2 .vtree a{display:flex;align-items:center;gap:6px;height:23px;padding:0 6px;color:var(--text);border-radius:6px}
.v2 .vtree a.part{color:var(--muted)}.v2 .vtree a.on{background:var(--amberbg);outline:1px solid var(--amber);color:var(--amber)}
.v2 .vtree .n{font:12px var(--mono);flex-shrink:0}.v2 .vtree .k{font-size:11.5px;color:var(--muted);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex-grow:1}
.v2 .vdot{width:7px;height:7px;border-radius:4px;background:var(--teal);flex-shrink:0}
.v2 .vcode{font:12px/1.45 var(--mono);color:var(--text2)}
.v2 .vcode>div{display:grid;grid-template-columns:40px minmax(0,1fr);gap:8px;padding:3px 0}
.v2 .vcode .o{color:var(--muted)}.v2 .vcode .a{color:var(--teal)}
.v2 .vpill{display:block;height:22px;border-radius:6px;background:var(--empty);font:700 11px/22px var(--mono);text-align:center}
.v2 .vpill.w{background:var(--amber);color:var(--ink)}.v2 .vpill.r{background:var(--tealbg);color:var(--teal)}.v2 .vpill.u{background:var(--raised);color:var(--muted);font-size:10px;font-weight:400}
.v2 .vgroup{display:flex;flex-direction:column;gap:6px}
.v2 .vgroup h2{margin:0 4px;font-size:12px;font-weight:600;color:var(--muted);letter-spacing:.06em;text-transform:uppercase}
.v2 .vgroup>div{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:0 14px}
.v2 .vold{padding:0 12px 12px}
.v2 .vlink{font-size:13px;color:var(--amber)}
`;

// ---------------------------------------------------------------- components
const IC = { now: 'M3 12h4l3-7 4 14 3-7h4', explore: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15', review: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.5l2.5 2.5 5-5', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', chat: 'M4 5h16v11H8l-4 4z', chev: 'M9 6l6 6-6 6', back: 'M15 5l-7 7 7 7' };
export function icon(name, size = 22, color = 'currentColor', sw = '1.8') {
  const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', IC[name]); s.append(p); return s;
}
const chev = () => icon('chev', 16, 'var(--muted)', '2');
export const tag = (t, tone = '') => h('span.vtag' + (tone ? '.' + tone : ''), t);
const kb_ = (k) => h('span.vkb', k);
const mono = (t, cls = '') => h('span.vmono' + cls, t);
export function header(env, { title, sub, back, kind, right, monoTitle, size }) {
  const b = back ? h('div.vbrow', h('button.vback', { onclick: back.go || (() => env.back()) }, icon('back', 16), back.label), right || null) : null;
  return h('header.vh', h('div.g', b, kind ? h('div.vkind', kind) : null, h('h1' + (monoTitle ? '.m' : ''), { style: size ? { fontSize: size + 'px' } : {} }, title), sub ? h('div.vsub', sub) : null), back ? null : right || null);
}
export function seg(env, key, items, def) {
  const cur = env.tabState(key) || def || items[0][0];
  return h('div.vsegw', h('div.vseg', items.map(([id, label]) => h('button' + (id === cur ? '.on' : ''), { onclick: () => env.setTabState(key, id) }, label))));
}
const card = (...kids) => h('section.vcard', ...kids);
const lcard = (...kids) => h('section.vcard.list', ...kids);
const sec = (title, meta) => h('div.vsec', h('h2', title), meta != null && meta !== '' ? h('span', meta) : null);
function row({ title, sub, right, onclick, left, first, monoTitle, color }) {
  return h((onclick ? 'button' : 'div') + '.vrow' + (first ? '.first' : ''), { onclick, style: color ? { color } : {} }, left || null, h('div.g', h('div.t' + (monoTitle ? '.m' : ''), title), sub ? h('div.s', sub) : null), right === undefined ? (onclick ? chev() : null) : right);
}
const rows = (list) => list.map((r, i) => row({ ...r, first: i === 0 }));
const btn = (label, primary, onclick) => h('button.vbtn' + (primary ? '.p' : ''), { onclick }, label);
const toggle = (on, onclick) => h('button.vtog' + (on ? '.on' : ''), { onclick, 'aria-label': on ? 'on' : 'off', role: 'switch', 'aria-checked': on ? 'true' : 'false' }, h('i'));
const chip = (label, count, on, onclick) => h('button.vchip' + (on ? '.on' : ''), { onclick }, label, count != null ? h('span', count) : null);
const tile = (l, v, s, onclick) => h('button.vtile', { onclick }, h('span.l', l), h('span.v', v), h('span.s', s));
const main = (...kids) => h('main.vmain', ...kids);
const fmt = (n) => (n == null ? '?' : Number(n).toLocaleString('en-GB'));
const short = (n) => String(n || '').replace(/^turbulenz::boundless::/, '');
const last = (n) => String(n || '').replace(/\(.*$/, '').split('::').pop();
const hex = (n) => '0x' + Number(n).toString(16);
const hx2 = (v) => v.toString(16).padStart(2, '0');

export function nav(env, active, review, go) {
  const items = [['now', 'Now'], ['explore', 'Explore'], ['map', 'Map'], ['review', 'Review'], ['settings', 'Settings']];
  return h('nav.vnav', { 'aria-label': 'Sections' }, items.map(([id, label]) => h('button' + (active === id ? '.on' : ''), { onclick: () => go(id) }, icon(id), label, id === 'review' && review ? h('span.bd', String(review)) : null)));
}

// ---------------------------------------------------------------- object model (everything known about one class)
const OBJ = new WeakMap();
export function objModel(env, cls) {
  const t = env.target(); if (!t) return null;
  let cache = OBJ.get(t); if (!cache) OBJ.set(t, (cache = new Map()));
  let m = cache.get(cls);
  if (!m) {
    const methods = t.functions.filter((f) => (f.pretty || '').startsWith(cls + '::'));
    const set = new Set(methods.map((f) => f.name));
    const sends = new Set(); const helpers = new Map();
    for (const f of methods) { let cs = []; try { cs = t.callees(f); } catch {} for (const c of cs) { const p = t.pretty(c.name) || ''; const s = /Protocol::SendCommand(\w+)\(/.exec(p); if (s) sends.add(s[1]); const hp = /boundless::(\w+helpers)::/.exec(p); if (hp) helpers.set(hp[1], (helpers.get(hp[1]) || 0) + 1); } }
    let names = new Map(); try { names = inlineNamesOf(t, cls); } catch {}
    let fields = []; try { fields = fieldsFromInlineNames(t, cls); } catch {}
    const gui = []; const strs = t.xrefs?.strings; if (strs) { const idx = new Set(methods.map((f) => t.functions.indexOf(f))); for (const [k, v] of Object.entries(strs)) if (/^GUI_/.test(k) && v.some((i) => idx.has(i))) gui.push(k); }
    m = { cls, methods, set, bytes: methods.reduce((a, f) => a + f.size, 0), sends: [...sends].sort(), helpers: [...helpers].sort((a, b) => b[1] - a[1]), names, fields, gui: gui.sort() };
    cache.set(cls, m);
  }
  // parts that change as things load (class model, layout file, the store)
  const db = env.classDB(); let c = null; try { c = db ? db.resolve(cls) : null; } catch {}
  m.c = c; m.db = db;
  m.slots = c && db ? db.slots(c) : [];
  m.observed = c && db ? db.fields(c) : [];
  m.size = m.observed.length ? Math.max(...m.observed.map((a) => a.off + Math.max(1, ...a.sizes))) : 0;
  m.chain = []; { let cur = c; const seen = new Set(); while (cur && cur.bases?.length && m.chain.length < 6) { const b = cur.bases[0].name; if (seen.has(b)) break; seen.add(b); m.chain.push(b); cur = db.classes.get(b); } }
  m.layout = env.kb.ready ? env.kb.list('layout').find((l) => l.data?.screen === cls) || null : null;
  m.lay = null;
  if (m.layout) { const rec = env.recordsState('layout:' + m.layout.id); if (!rec && m.layout.data.asset) env.loadLayout(m.layout); if (rec?.root) m.lay = layoutModel(rec.root); }
  m.named = m.lay ? m.lay.objects.filter((o) => m.names.has(o.name)).length : 0;
  m.title = null; if (m.lay && env.stringText) for (const o of m.lay.objects) { const v = o.scope?.text; if (typeof v === 'string' && /^GUI_\w*TITLE$/.test(v)) { m.title = env.stringText(v); if (m.title) break; } }
  m.entry = env.kb.ready ? env.kb.resolve(cls, 'type') : null;
  return m;
}
const isScreen = (cls) => /Screen$/.test(cls);

// ---------------------------------------------------------------- NOW
export function now(env) {
  const { S, kb } = env; const t = env.target();
  const head = header(env, { title: 'Boundless', sub: `${(S.project.binary?.name || 'binary').replace(/^.*\//, '')} · ${env.branch()} · ${((S.project.binary?.size || 0) / 1048576).toFixed(1)} MB`, right: h('button', { onclick: () => env.closeSheet && env.closeSheet(), 'aria-label': 'Back to chat', style: { width: '44px', height: '44px', flexShrink: 0, borderRadius: '12px', background: 'var(--card)', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text)' } }, icon('chat', 20)) });
  if (!t) return [head, main(card(sec('Set up first'), h('div.vnote', 'The compiler, disassembler and the game’s dylib are needed before the agent can work.'), h('div.vbtns', btn('Open Settings', true, () => env.go('settings')))))];
  const state = S.paused ? ['Paused', 'var(--amber)'] : S.running ? ['Running', 'var(--teal)'] : ['Idle', 'var(--muted)'];
  const lastLog = (S.project.log || []).slice(-1)[0];
  const lines = lastLog ? lastLog.cmds.slice(0, 2).map((c) => h('div', '› ' + `${c.tool} ${c.args || ''}`.trim().slice(0, 40) + ' ', c.summary ? h('span.vtealc', String(c.summary).slice(0, 24)) : null)) : [h('div.vmute', 'no tools run yet')];
  const model = env.leadStatus?.()?.model || S.project.model || 'Arena';
  const agent = card(
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('span', { style: { width: '8px', height: '8px', borderRadius: '4px', background: state[1] } }), h('span', { style: { fontSize: '14px', fontWeight: 600, color: state[1] } }, state[0]), h('span', { style: { fontSize: '13px', color: 'var(--muted)' } }, `round ${S.project.autoSteps || 0}`), h('span', { style: { flexGrow: 1 } }), h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, model)),
    h('div', { style: { font: '12.5px/1.5 var(--mono)', color: 'var(--text2)' } }, lines),
    env.tabState('v2task') ? h('div', { style: { display: 'flex', gap: '8px' } }, h('input.vin', { id: 'v2task', placeholder: 'What should the agent do next?' }), h('button.vbtn.p', { style: { flex: '0 0 76px' }, onclick: async (ev) => { const v = ev.target.closest('div').querySelector('input').value.trim(); if (!v) return; const r = await env.send(v); if (r?.ok) { env.toast('Sent to the agent.'); env.setTabState('v2task', ''); } } }, 'Send')) : null,
    h('div.vbtns', btn(S.paused ? 'Resume' : 'Pause', false, () => { S.paused = !S.paused; env.redrawAll(); }), btn('Give a task', true, () => env.setTabState('v2task', env.tabState('v2task') ? '' : '1'))));
  const rv = kb.ready ? kb.toReview() : [];
  const kinds = {}; for (const l of rv) { const k = reviewKind(l); kinds[k] = (kinds[k] || 0) + 1; }
  const review = rv.length ? h('button', { onclick: () => env.go('review'), style: { display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--amberbg)', border: '1px solid var(--amberline)', borderRadius: '14px', padding: '12px 14px', color: 'var(--text)', width: '100%' } }, h('span', { style: { fontSize: '22px', fontWeight: 700, color: 'var(--amber)', width: '28px' } }, String(rv.length)), h('div', { style: { flexGrow: 1 } }, h('div', { style: { fontSize: '14px', fontWeight: 600 } }, rv.length === 1 ? 'change to review' : 'changes to review'), h('div', { style: { fontSize: '12px', color: 'var(--muted)', marginTop: '2px' } }, Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(' · '))), chev()) : null;
  const fcls = S.ui.focus || null; const m = fcls ? objModel(env, fcls) : null;
  const focus = m ? card(sec('Focus', last(fcls)), h('div.vtiles',
    tile('Layout', m.lay ? `${m.named} / ${m.lay.count}` : '–', m.lay ? 'objects named in code' : 'no layout linked', () => openObject(env, fcls, 'layout')),
    tile('Memory', `${m.fields.length} / ${new Set(m.observed.map((a) => a.off)).size || '?'}`, 'fields named', () => openObject(env, fcls, 'memory')),
    tile('Code', `${m.methods.filter((f) => env.S.project.fns?.[f.name]?.status === 'matched').length} / ${m.methods.length}`, 'methods matched', () => openObject(env, fcls, 'code')),
    tile('Network', String(m.sends.length), 'commands sent', () => m.sends[0] ? env.push({ kind: 'cmd', id: m.sends[0] }) : openObject(env, fcls)))) : null;
  const todo = env.homeTodo() || [];
  const kindOf = (l) => (/^page for Objective-C/.test(l) ? 'OBJC' : /^type\b/.test(l) ? 'TYPE' : /^file\b/.test(l) ? 'FILE' : /^component\b/.test(l) ? 'COMP' : /^message\b/.test(l) ? 'MSG' : 'NEXT');
  const next = todo.length ? lcard(sec('Next up'), rows(todo.slice(0, 3).map((l) => { const [a, ...b] = l.split(/: | — /); return { left: kb_(kindOf(l)), title: a.replace(/^(page for Objective-C class|type|file|component|message)\s+/, ''), sub: b.join(' — ').replace(/\s*→.*$/, '') || null, onclick: () => { env.S.ui.xq = a.replace(/^\S+\s+/, '').split(/\s/).pop(); env.go('explore'); } }; }))) : null;
  const extra = env.homeAgents ? env.homeAgents() : [];
  return [head, main(agent, ...extra, review, focus, next)];
}
function reviewKind(l) { const k = (l.after || l.before)?.kind; return { type: 'types', format: 'specs', message: 'specs', page: 'docs', field: 'names', component: 'types' }[k] || (l.cmd && /name/.test(l.cmd) ? 'names' : 'other'); }
export function openObject(env, cls, tab) { env.S.ui.focus = cls; if (tab) env.S.ui.obj = tab; else env.S.ui.obj = 'overview'; env.push({ kind: 'obj', id: cls }); }

// ---------------------------------------------------------------- EXPLORE
const EXI = new WeakMap();
function exploreIndex(env) {
  const t = env.target(); if (!t) return null; let x = EXI.get(t);
  if (!x) {
    const cls = new Map(); for (const f of t.functions) { if (!env.isGame(f)) continue; const m = /^(turbulenz::[\w:]+?)::~?\w+\(/.exec(f.pretty || ''); if (m && !/::(\w+)::\1$/.test(m[1] + '::x')) cls.set(m[1], (cls.get(m[1]) || 0) + 1); }
    x = { classes: [...cls].map(([n, c]) => ({ n, c })) }; EXI.set(t, x);
  }
  if (!x.cmds) { try { x.cmds = senders(t); } catch { x.cmds = []; } }
  return x;
}
export function explore(env) {
  const t = env.target(); const kb = env.kb; const X = exploreIndex(env);
  const q = (env.tabState('xq') || '').trim(); const ql = q.toLowerCase(); const kind = env.tabState('xk') || 'all';
  const list = (k) => (kb.ready ? kb.list(k) : []);
  const layouts = list('layout');
  const K = {
    screens: { label: 'Screens', items: (X?.classes || []).filter((c) => isScreen(c.n)), name: (c) => c.n, show: (c) => ({ left: kb_('SCREEN'), title: short(c.n), sub: `${c.c} methods · ${layouts.some((l) => l.data?.screen === c.n) ? 'layout linked' : 'layout not linked'}`, onclick: () => openObject(env, c.n) }) },
    classes: { label: 'Classes', items: (X?.classes || []).filter((c) => !isScreen(c.n)), name: (c) => c.n, show: (c) => ({ left: kb_('CLASS'), title: short(c.n), sub: `${c.c} methods`, onclick: () => openObject(env, c.n) }) },
    commands: { label: 'Commands', items: X?.cmds || [], name: (r) => r.name, show: (r) => ({ left: kb_('CMD'), title: r.name, sub: `${r.header.map((b) => hx2(b.val)).join(' ')} · ${r.size ?? '?'} bytes`, onclick: () => env.push({ kind: 'cmd', id: r.name }) }) },
    messages: { label: 'Messages', items: list('message'), name: (e) => e.name, show: (e) => ({ left: kb_('MSG'), title: e.name, sub: [e.data.direction, e.data.id != null ? 'id ' + e.data.id : ''].filter(Boolean).join(' · '), right: tag(e.confidence, e.confidence === 'verified' ? 'teal' : 'amber'), onclick: () => env.openEntity(e.id) }) },
    data: { label: 'Data', items: list('schema'), name: (e) => e.name, show: (e) => ({ left: kb_('DATA'), title: e.name, sub: e.data.records != null ? `${fmt(e.data.records)} records · ${e.data.fields} fields` : e.data.asset || '', onclick: () => env.push({ kind: 'data', id: e.id }) }) },
    layouts: { label: 'Layouts', items: layouts, name: (e) => e.name, show: (e) => ({ left: kb_('LAYOUT'), title: e.name, sub: `${e.data.objects ?? '?'} objects · ${e.data.screen ? 'loaded by ' + last(e.data.screen) : 'no screen yet'}`, onclick: () => (e.data.screen ? openObject(env, e.data.screen, 'layout') : env.openEntity(e.id)) }) },
    effects: { label: 'Effects', items: list('technique'), name: (e) => e.name, show: (e) => ({ left: kb_('EFFECT'), title: e.name, sub: `${(e.data.techniques || []).length} techniques`, onclick: () => env.openEntity(e.id) }) },
    systems: { label: 'Systems', items: list('system'), name: (e) => e.name, show: (e) => ({ left: kb_('SYSTEM'), title: last(e.name), sub: `${(e.data.uses || []).length} components`, onclick: () => env.openEntity(e.id) }) },
    console: { label: 'Console', items: list('command'), name: (e) => e.name, show: (e) => ({ left: kb_('CONSOLE'), title: e.name, sub: (e.data.help || '').split('\n')[0], onclick: () => env.openEntity(e.id) }) },
    strings: { label: 'Strings', items: list('string'), name: (e) => e.name, show: (e) => ({ left: kb_('STRING'), title: e.name, sub: env.stringText?.(e.name) ? `“${env.stringText(e.name)}”` : '', onclick: () => env.openEntity(e.id) }) },
  };
  const match = (k) => (ql ? K[k].items.filter((it) => K[k].name(it).toLowerCase().includes(ql)) : K[k].items);
  const keys = Object.keys(K).filter((k) => K[k].items.length);
  const order = ['screens', 'layouts', 'commands', 'messages', 'classes', 'data', 'strings', 'systems', 'effects', 'console'];
  let res = [];
  if (kind === 'all') { if (ql) for (const k of order) if (K[k].items.length) res.push(...match(k).slice(0, 6).map((it) => K[k].show(it))); }
  else res = match(kind).slice(0, 80).map((it) => K[kind].show(it));
  // a function search too, once there is something typed
  const fns = ql.length >= 3 && t && (kind === 'all') ? t.functions.filter((f) => env.isGame(f) && (f.pretty || '').toLowerCase().includes(ql) && !/::~/.test(f.pretty)).slice(0, 6) : [];
  for (const f of fns) res.push({ left: kb_('FN'), title: short(f.pretty.replace(/\(.*$/, '')), sub: `${fmt(f.size)} B`, onclick: () => env.openFunction(f.name) });
  const input = h('input.vin', { type: 'search', placeholder: 'Search names, strings, files', value: q, 'aria-label': 'Search', onkeydown: (e) => { if (e.key === 'Enter') env.setTabState('xq', e.target.value); } });
  const chips = h('div.vchips', chip('All', null, kind === 'all', () => env.setTabState('xk', 'all')), keys.map((k) => chip(K[k].label, fmt(K[k].items.length), kind === k, () => env.setTabState('xk', k))));
  const body = res.length ? lcard(sec(`${res.length} result${res.length === 1 ? '' : 's'}`, ql ? 'names, strings, files' : K[kind]?.label.toLowerCase()), rows(res.map((r) => ({ monoTitle: true, ...r })))) : card(h('div.vnote', ql ? `Nothing named like “${q}”.` : 'Type a name, a GUI_ id, a file or a command, then pick a kind to narrow it.'));
  return [header(env, { title: 'Explore', sub: t ? `${fmt(X.classes.length)} classes · ${fmt(t.functions.length)} functions` : 'no binary loaded' }), main(input, chips, body)];
}

// ---------------------------------------------------------------- OBJECT
export function objectPage(env, cls) {
  const m = objModel(env, cls); if (!m) return [header(env, { title: last(cls), back: env.backInfo() }), main(card(h('div.vnote', 'Load the binary first.')))];
  const tab = env.tabState('obj') || 'overview';
  const conf = m.entry ? m.entry.confidence : 'draft';
  const head = header(env, { title: last(cls), kind: isScreen(cls) ? 'SCREEN' : 'CLASS', back: env.backInfo(), sub: [m.title ? `“${m.title}”` : null, `${m.methods.length} methods`, m.size ? `${fmt(m.size)} B` : null].filter(Boolean).join(' · '), right: tag(conf, conf === 'verified' ? 'teal' : 'amber') });
  const s = seg(env, 'obj', [['overview', 'Overview'], ['layout', 'Layout'], ['memory', 'Memory'], ['code', 'Code']]);
  const body = tab === 'layout' ? objLayout(env, m) : tab === 'memory' ? objMemory(env, m) : tab === 'code' ? objCode(env, m) : objOverview(env, m);
  return [head, s, main(...body)];
}
function objOverview(env, m) {
  const conn = [];
  if (m.layout) conn.push({ left: kb_('LAYOUT'), title: mono(m.layout.name), sub: m.lay ? `${m.named} of ${m.lay.count} objects named in the screen’s code` : 'reading the layout file…', onclick: () => env.setTabState('obj', 'layout') });
  else if (isScreen(m.cls)) conn.push({ left: kb_('LAYOUT'), title: 'none linked', sub: 'import game files (Settings › Game files) to link layouts', onclick: () => env.go('settings') });
  if (m.chain.length) conn.push({ left: kb_('BASE'), title: mono(m.chain.map(last).join(' › ')), sub: m.slots.length ? `${m.slots.length} vtable slots · ${m.slots.filter((x) => x.owner === 'own' && !/~/.test(x.text)).length} overridden` : '', onclick: () => env.setTabState('obj', 'memory') });
  if (m.sends.length) conn.push({ left: kb_('SENDS'), title: mono(`${m.sends.length} command${m.sends.length === 1 ? '' : 's'}`), sub: m.sends.join(' · '), onclick: () => env.push({ kind: 'cmd', id: m.sends[0] }) });
  if (m.gui.length) conn.push({ left: kb_('TEXT'), title: mono(`${m.gui.length} GUI id${m.gui.length === 1 ? '' : 's'}`), sub: m.gui.slice(0, 3).map((g) => (env.stringText?.(g) ? `“${env.stringText(g)}”` : g)).join(' · '), onclick: () => { env.S.ui.xq = m.gui[0]; env.go('explore'); } });
  if (m.helpers.length) conn.push({ left: kb_('USES'), title: mono(`${m.helpers.length} helper namespace${m.helpers.length === 1 ? '' : 's'}`), sub: m.helpers.slice(0, 3).map(([n, c]) => `${n} ×${c}`).join(' · '), right: null });
  const facts = [];
  if (m.fields.length) { const types = [...new Set(m.fields.map((f) => f.type))]; facts.push([`${m.fields.length} field${m.fields.length === 1 ? '' : 's'} named from constructor strings, `, mono(types.join(', ')), ' at ', mono(`${hex(m.fields[0].off)}…${hex(m.fields[m.fields.length - 1].off)}`), ` (${[...new Set(m.fields.map((f) => f.fn))].join(', ')}).`]); }
  if (m.lay) { const dialogs = m.lay.objects.filter((o) => m.names.has(o.name) && /Dialog/.test(o.name)); if (dialogs.length) facts.push(['Dialogs it opens: ', dialogs.map((d, i) => [i ? ', ' : '', mono(d.name), (() => { const n = new Set(m.names.get(d.name).map((x) => x.fn)).size; return ` (${n} method${n === 1 ? '' : 's'})`; })()]), '.']); }
  { const bySender = new Map(); for (const s of m.sends) { const r = (exploreIndex(env)?.cmds || []).find((x) => x.name === s); const by = r ? (env.callersOf(r.fn) || []).filter((f) => m.set.has(f.name)).map((f) => last(f.pretty)) : []; const k = by.join(', ') || ''; if (!bySender.has(k)) bySender.set(k, []); bySender.get(k).push([s, r ? commandCode(r) : null]); }
    for (const [k, list] of bySender) facts.push([k ? [mono(k), ' sends '] : 'Sends ', list.map(([n, c], i) => [i ? (i === list.length - 1 ? ' and ' : ', ') : '', mono(n), c != null ? ` (${hex(c)})` : '']), '.']); }
  const doc = m.entry?.data?.summary || m.entry?.data?.notes;
  return [lcard(sec('Connected', 'from the binary and game files'), conn.length ? rows(conn) : h('div.vnote', { style: { paddingBottom: '8px' } }, 'Nothing linked yet.')),
    facts.length || doc ? card(sec('What the code shows'), doc ? h('div', { style: { fontSize: '13.5px', lineHeight: 1.45, color: 'var(--text2)' } }, doc) : null, facts.length ? h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '13.5px', lineHeight: 1.45, color: 'var(--text2)' } }, facts.slice(0, 5).map((f) => h('li', { style: { margin: '0 0 6px' } }, f))) : null, h('div.vnote', 'Sources: inline names · vtable · layout file · string table')) : null];
}
function objLayout(env, m) {
  if (!m.layout) return [card(h('div.vnote', isScreen(m.cls) ? 'No layout file is linked to this screen. Import the game files (Settings › Game files); layouts link to screens through the id the constructor passes up.' : 'Only screens load layouts.'))];
  if (!m.lay) return [card(h('div.vnote', env.recordsState('layout:' + m.layout.id)?.err || 'Reading ' + m.layout.name + '…'))];
  const flat = []; const walk = (n, d) => { flat.push({ n, d }); n.kids.forEach((k) => walk(k, d + 1)); }; m.lay.roots.forEach((r) => walk(r, 0));
  const sel = env.tabState('objSel') || (flat.find((x) => x.n.real && m.names.has(x.n.name) && /TabPanel/.test(x.n.name)) || flat[0])?.n.name;
  const tree = h('div.vtree', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } }, flat.slice(0, 120).map(({ n, d }) => h('a' + (n.name === sel ? '.on' : !n.real ? '.part' : ''), { style: { paddingLeft: 6 + d * 14 + 'px' }, onclick: () => env.setTabState('objSel', n.name) }, h('span.n', n.name), h('span.k', n.real ? layoutKind(n.o) : 'part'), m.names.has(n.name) ? h('span.vdot', { 'aria-label': 'named in code' }) : null)));
  const o = m.lay.objects.find((x) => x.name === sel); const uses = m.names.get(sel) || []; const fld = m.fields.find((f) => f.name === sel);
  const fnsOf = (re) => [...new Set(uses.filter((u) => re.test(u.call || '')).map((u) => u.fn))];
  const built = fnsOf(/ScrollController|::\w+::\w+$/); const other = [...new Set(uses.map((u) => u.fn))].filter((f) => !built.includes(f));
  const kv = (k, v) => (v ? h('div.vkv', h('span', k), h('span', v)) : null);
  const detail = o ? card(h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, mono(sel, ''), h('span', { style: { flexGrow: 1 } }), tag(layoutKind(o))),
    kv('Field', fld ? [h('a.vlink', { onclick: () => env.setTabState('obj', 'memory') }, '+' + hex(fld.off)), ' ', fld.type] : null),
    kv('Built in', built.length ? built.slice(0, 2).join(', ') : null), kv(built.length ? 'Shown by' : 'Used in', other.length ? other.slice(0, 3).join(', ') : null),
    kv('Text', typeof o.scope?.text === 'string' ? (env.stringText?.(o.scope.text) ? `“${env.stringText(o.scope.text)}”` : o.scope.text) : null),
    kv('Expression', (o.expressions || []).slice(0, 3).join(', ') || null),
    !uses.length ? h('div.vnote', 'Not named anywhere in this screen’s code (a template or the layout drives it).') : null) : null;
  return [card(sec(m.layout.name, [h('span.vtealc', '● '), `${m.named} of ${m.lay.count} named in code`]), tree), detail];
}
function objMemory(env, m) {
  if (!m.db) return [card(h('div.vnote', 'Building the class model…'))];
  const size = m.size || 8; const ownStart = m.fields[0]?.off; const ownEnd = m.fields.length ? m.fields[m.fields.length - 1].off + 8 : null;
  const rest = ownEnd != null ? m.observed.filter((a) => a.off >= ownEnd).length : m.observed.length;
  const segs = [];
  if (m.slots.length) segs.push(['vptr', '0 0 38px', '#2F3A47', 'var(--text2)']);
  if (ownStart != null) { segs.push(['bases', '1 1 0', '#232C37', 'var(--muted)']); segs.push([m.fields.length > 1 ? 'named' : 'field', '0 0 58px', 'var(--tealbg)', 'var(--teal)']); if (ownEnd < size) segs.push([`+${hex(ownEnd)}… · ${rest}`, '2 1 0', '#181E26', 'var(--muted)']); }
  else segs.push([`${m.observed.length} offsets used`, '1 1 0', '#181E26', 'var(--muted)']);
  const bar = h('div.vbar', segs.map(([t, f, bg, c]) => h('div', { style: { flex: f, background: bg, color: c } }, t)));
  const ticks = h('div.vticks', ['0x0', ownStart != null ? hex(ownStart) : '', size > 0x400 ? '0x400' : '', hex(size)].filter(Boolean).map((x) => h('span', x)));
  const named = new Set(m.fields.map((f) => f.off));
  const all = env.tabState('memAll') === '1';
  const open = m.observed.filter((a) => !a.vptr && !named.has(a.off) && a.off > 0).sort((a, b) => b.reads + b.writes - (a.reads + a.writes));
  const docFields = (m.entry?.data?.fields || []).filter((f) => !named.has(f.off));
  const fr = m.fields.map((f) => h('div.vgrid3', h('span.vmono.vmute', '+' + hex(f.off)), h('span', { style: { minWidth: 0 } }, mono(f.name), h('span.vmute', ' : ' + f.type)), tag('named', 'teal')));
  const dr = docFields.slice(0, 8).map((f) => h('div.vgrid3', h('span.vmono.vmute', '+' + hex(f.off)), h('span', mono(f.name || '?'), h('span.vmute', ' : ' + (f.type || (f.size ? f.size + ' B' : '?')))), tag('documented', 'teal')));
  const or = open.slice(0, all ? 60 : 3).map((a) => h('div.vgrid3', h('span.vmono.vmute', '+' + hex(a.off)), h('span.vmono.vmute', `${Math.max(1, ...a.sizes)} B · ${a.writes ? `${a.reads}r ${a.writes}w` : `${a.reads} reads`}`), tag('open', 'amber')));
  const own = m.slots.filter((x) => x.owner === 'own' && !/~/.test(x.text));
  return [card(sec('Layout', `${fmt(size)} bytes · ${new Set(m.observed.map((a) => a.off)).size} offsets used`), bar, ticks, h('div', fr, dr, or), open.length > 3 ? h('button.vlink', { onclick: () => env.setTabState('memAll', all ? '' : '1') }, all ? 'Show fewer' : `Show ${open.length - 3} more open offsets`) : null, m.fields.length ? h('div.vnote', 'Named from the strings passed to each constructor before the store.') : null),
    m.slots.length ? card(sec('Vtable', `${own.length} own of ${m.slots.length}`), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, own.map((x) => h('button', { onclick: () => x.name && env.openFunction(x.name), style: { font: '12px var(--mono)', color: 'var(--text2)', background: 'var(--raised)', borderRadius: '6px', padding: '4px 7px' } }, last(x.text))))) : null];
}
function objCode(env, m) {
  const st = (f) => env.S.project.fns?.[f.name]?.status;
  const list = m.methods.slice().sort((a, b) => b.size - a.size);
  return [lcard(sec('Methods', `${list.length} · ${fmt(m.bytes)} B`), rows(list.slice(0, 60).map((f) => ({ title: last(f.pretty) + '()', monoTitle: true, sub: `${fmt(f.size)} B`, right: st(f) === 'matched' ? tag('matched', 'teal') : st(f) ? tag('attempted', 'amber') : chev(), onclick: () => env.openFunction(f.name) }))))];
}

// ---------------------------------------------------------------- FUNCTION
export function functionPage(env, name) {
  const t = env.target(); const f = t?.fnByName.get(name) || t?.functions.find((x) => x.name === name);
  if (!f) return [header(env, { title: 'Function', back: env.backInfo() }), main(card(h('div.vnote', 'Not in this binary.')))];
  const p = f.pretty || f.name; const scope = p.replace(/\(.*$/, '').split('::').slice(0, -1).join('::'); const meth = last(p);
  const slot = env.vtableSlotOf(f.name); const st = env.S.project.fns?.[f.name];
  const tab = env.tabState('fn2') || 'code';
  const head = header(env, { title: meth + '()', monoTitle: true, size: 20, back: env.backInfo(), sub: [last(scope), `${fmt(f.size)} B`, slot != null ? `vtable slot ${slot}` : null].filter(Boolean).join(' · '), right: st?.status === 'matched' ? tag('matched', 'teal') : st ? tag(`best ${Math.round((st.best || 0) * 100)}%`, 'amber') : tag('not matched') });
  const s = seg(env, 'fn2', [['code', 'Code'], ['calls', 'Calls'], ['match', 'Match']]);
  if (tab === 'match') { env.S.ui.fn = 'match'; return [head, s, h('div.vold', WS.functionPage(env, name).slice(3))]; }
  if (tab === 'calls') {
    const callers = env.callersOf(f); const callees = t.callees(f);
    return [head, s, main(lcard(sec('Called by', callers ? String(callers.length) : '?'), callers ? (callers.length ? rows(callers.slice(0, 30).map((c) => ({ title: short(c.pretty.replace(/\(.*$/, '')), monoTitle: true, onclick: () => env.openFunction(c.name) }))) : h('div.vnote', { style: { paddingBottom: '8px' } }, slot != null ? `vtable slot ${slot}: called through the vtable` : 'No direct callers.')) : h('div', { style: { paddingBottom: '8px' } }, btn('Find callers (once)', false, () => env.indexCallers()))),
      lcard(sec('Calls', String(callees.length)), rows(callees.slice(0, 40).map((c) => ({ title: short((t.pretty(c.name) || c.name).replace(/\(.*$/, '')) + (c.count > 1 ? ` ×${c.count}` : ''), monoTitle: true, onclick: t.fnByName.get(c.name) ? () => env.openFunction(c.name) : undefined, right: t.fnByName.get(c.name) ? undefined : null })))))];
  }
  let ins = []; try { ins = t.disasm(f); } catch {}
  const strs = inlineStrings(ins); const at = new Map(strs.map((x) => [x.off, x]));
  const fields = scope ? (() => { try { return fieldsFromInlineNames(t, scope); } catch { return []; } })() : [];
  const fby = new Map(fields.map((x) => [x.off, x.name]));
  const ascii = (v) => { let s = ''; let n = BigInt(v); while (n > 0n) { const c = Number(n & 255n); if (c < 0x20 || c > 0x7e) return null; s += String.fromCharCode(c); n >>= 8n; } return s.length >= 3 ? s : null; };
  const ann = (i) => {
    let k;
    if (at.has(i.off)) return `"${at.get(i.off).text}"`;
    if ((k = /^mov \w+, (0x[0-9a-f]{6,16})$/.exec(i.text))) { const a = ascii(k[1]); if (a) return `“${a}”`; }
    if ((k = /^mov (?:qword ptr )?\[(r\w+)\+(0x[0-9a-f]+)\], \w+$/.exec(i.text)) && k[1] !== 'rbp' && k[1] !== 'rsp' && fby.has(Number(k[2]))) return '→ ' + fby.get(Number(k[2]));
    if ((k = /"([^"]{2,40})"/.exec(i.text))) return `"${k[1]}"`;
    return '';
  };
  const showAll = env.tabState('fnAll') === '1';
  // the annotated view follows names into fields: string pieces, the call they're handed to, the store that keeps the result
  const lines = []; let pend = [];
  ins.forEach((i, k) => { const a = ann(i); if (showAll) { lines.push({ i, a }); return; } if (a && !a.startsWith('→')) pend.push({ i, a }); else if (/^call/.test(i.text)) { if (pend.length) pend.push({ i, a: '' }); if (pend.length > 6) pend = pend.slice(-6); } else if (a.startsWith('→')) { lines.push(...pend, { i, a }); pend = []; } if (/^call/.test(i.text) && !(ins.slice(k + 1, k + 5).some((x) => ann(x).startsWith('→')))) pend = []; });
  if (!showAll && !lines.length) ins.forEach((i) => { const a = ann(i); if (a) lines.push({ i, a }); });
  const callText = (x) => { const n = (/^call\s+(\S+)/.exec(x) || [])[1]; const p2 = (t.pretty(n) || n || '').replace(/\(.*$/, '').replace(/^turbulenz::boundless::/, ''); const parts = p2.split('::'); return 'call ' + parts.slice(-2).join('::'); };
  const code = h('div.vcode', lines.slice(0, showAll ? 900 : 60).map(({ i, a }) => h('div', h('span.o', '+' + i.off.toString(16)), h('span', { style: { overflowWrap: 'anywhere' } }, /^call/.test(i.text) ? callText(i.text) : i.text.replace(/\s*;.*$/, ''), a && !/^call/.test(i.text) ? [h('br'), h('span.a', a)] : null))));
  const built = [...new Set(strs.map((x) => x.text))];
  const known = new Set(fields.map((x) => x.name));
  return [head, s, main(card(sec(showAll ? 'All instructions' : 'Annotated', showAll ? `${ins.length}` : 'names the strings table can’t see'), lines.length ? code : h('div.vnote', 'Nothing to annotate here: no inline names, field stores or strings.'), h('button.vlink', { onclick: () => env.setTabState('fnAll', showAll ? '' : '1') }, showAll ? 'Annotated only' : `All ${ins.length} instructions`)),
    built.length ? card(sec('Names built here', `${built.length}`), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, built.sort((a, b) => known.has(b) - known.has(a)).map((n) => tag(n, known.has(n) ? 'teal' : '')))) : null)];
}

// ---------------------------------------------------------------- COMMAND (client → server)
export function commandPage(env, name) {
  const t = env.target(); const r = (exploreIndex(env)?.cmds || []).find((x) => x.name === name);
  if (!r) return [header(env, { title: name, back: env.backInfo() }), main(card(h('div.vnote', 'No sender found for this command.')))];
  const by = (env.callersOf(r.fn) || []).map((f) => short(f.pretty.replace(/\(.*$/, '')));
  const spec = env.kb.ready ? env.kb.resolve(name, 'format') : null;
  const cells = []; const size = r.size || Math.max(2, ...r.header.map((b) => b.off + 1), ...r.fields.map((f) => f.off + 1));
  let o = 0; const fieldAt = new Map(r.fields.map((f) => [f.off, f]));
  while (o < size) {
    const hb = r.header.find((b) => b.off === o);
    if (hb) { cells.push({ v: hx2(hb.val), l: o === 0 ? 'id' : o === 1 && commandCode(r) != null ? 'cmd' : '', w: 1, bg: o === 0 ? 'var(--amberbg)' : 'var(--tealbg)', c: o === 0 ? 'var(--amber)' : 'var(--teal)' }); o++; continue; }
    const f = fieldAt.get(o); const nextOff = Math.min(size, ...r.fields.filter((x) => x.off > o).map((x) => x.off), ...r.header.filter((b) => b.off > o).map((b) => b.off));
    cells.push({ v: f ? f.type.toLowerCase() : '?', l: '', w: nextOff - o, bg: f ? '#232C37' : 'var(--empty)', c: f ? 'var(--text2)' : 'var(--muted)' }); o = nextOff;
  }
  const bmap = h('div', { style: { display: 'flex', gap: '3px' } }, cells.map((c) => h('div', { style: { flex: `${c.w} 1 0`, height: '46px', borderRadius: '8px', background: c.bg, color: c.c, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', font: '13px var(--mono)', minWidth: 0, overflow: 'hidden' } }, c.v, h('span', { style: { fontSize: '10px', color: 'var(--muted)' } }, c.l))));
  let oo = 0; const offs = h('div', { style: { display: 'flex', font: '10.5px var(--mono)', color: 'var(--muted)' } }, cells.map((c) => { const s = h('span', { style: { flex: `${c.w} 1 0` } }, c.w > 1 ? `+${oo} … +${oo + c.w - 1}` : `+${oo}`); oo += c.w; return s; }));
  const frow = (off, n, d, s, first) => h('div', { style: { display: 'grid', gridTemplateColumns: '30px minmax(0,1fr) auto', gap: '8px', padding: '8px 0', borderTop: first ? '0' : '1px solid var(--line)', fontSize: '13px' } }, h('span.vmono.vmute', off), h('span', mono(n), h('span.vmute', ' ' + d)), s);
  const code = commandCode(r);
  const flist = [];
  if (r.header[0]) flist.push(frow('+0', hex(r.header[0].val), r.header[0].val === 0x10 ? 'COMMAND message' : 'message id', tag('const', 'teal'), true));
  if (code != null) flist.push(frow('+1', hex(code), `command ${code}`, tag('const', 'teal')));
  for (const f of r.fields) { const nx = Math.min(size, ...r.fields.filter((x) => x.off > f.off).map((x) => x.off)); flist.push(frow('+' + f.off, f.type, `Pack<${f.type}>, ≤${nx - f.off} B`, tag('open', 'amber'))); }
  const sig = (x) => `${x.size}|${x.fields.map((f) => f.type).join(',')}`;
  const all = exploreIndex(env).cmds; const same = all.filter((x) => x !== r && sig(x) === sig(r) && commandCode(x) != null);
  return [header(env, { title: name, kind: 'COMMAND', monoTitle: true, size: 18, back: env.backInfo(), sub: `client → server · ${size} bytes${by.length ? ' · sent by ' + by.map(last).slice(0, 2).join(', ') : ''}`, right: spec ? tag('spec', 'teal') : tag('draft', 'amber') }),
    main(card(sec('Bytes', `from SendCommand${name}`), bmap, offs, h('div', flist)),
      same.length ? lcard(sec('Same shape', `${same.length + 1} of ${all.length} commands`), h('div.vnote', `${r.header[0]?.val === 0x10 ? '0x10, a one-byte code' : 'Same header'}, then ${r.fields.map((f) => f.type.toLowerCase()).join(', ') || 'nothing'}. Tap one to compare.`), rows(same.slice(0, 4).map((x) => ({ title: mono(x.name), sub: `code ${hex(commandCode(x))}`, onclick: () => env.push({ kind: 'cmd', id: x.name }), right: null })))) : null)];
}

// ---------------------------------------------------------------- DATA TABLE
export function dataPage(env, id) {
  const e = env.kb.get(id); if (!e) return [header(env, { title: 'Data', back: env.backInfo() }), main(card(h('div.vnote', 'That entry no longer exists.')))];
  const d = e.data || {}; const tab = env.tabState('data2') || 'schema';
  const head = header(env, { title: e.name, kind: 'DATA', monoTitle: true, size: 18, back: env.backInfo(), sub: [d.records != null ? `${fmt(d.records)} records` : null, d.fields != null ? `${d.fields} fields` : null, d.interned ? 'keys through a name table' : null].filter(Boolean).join(' · '), right: tag(e.by === 'import' ? 'inferred' : e.confidence, e.confidence === 'verified' ? 'teal' : '') });
  const s = seg(env, 'data2', [['schema', 'Schema'], ['records', 'Records'], ['code', 'Code']]);
  if (tab === 'records') { env.S.ui.schema = 'records'; return [head, s, h('div.vold', WS.schemaPage(env, e).slice(2))]; }
  const readers = d.readers || [];
  const readCard = lcard(sec('Read by', readers.length ? String(readers.length) : 'none found yet'), readers.length ? rows(readers.map((fn) => { const f = env.target()?.fnByName.get(fn); return { title: short((f?.pretty || fn).replace(/\(.*$/, '')), monoTitle: true, onclick: () => env.openFunction(fn) }; })) : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px' } }, h('div.vnote', 'The file name isn’t in the string table. Ask the agent to trace the loader, or search for a field name.'), (() => { const f0 = Object.keys(d.schema?.properties || d.schema?.items?.properties || {}).find((k) => k.length > 5); return f0 ? h('div.vbtns', btn(`Search “${f0}”`, false, () => { env.S.ui.xq = f0; env.go('explore'); })) : null; })()));
  if (tab === 'code') return [head, s, main(readCard)];
  const props = Object.entries(d.schema?.properties || d.schema?.items?.properties || {});
  const ty = (v) => [].concat(v.type || '?').join('|').replace('boolean', 'bool');
  const frs = props.slice(0, env.tabState('dataAll') ? 400 : 12).map(([k, v], i) => h('div', { style: { display: 'grid', gridTemplateColumns: '132px 54px minmax(0,1fr)', gap: '8px', padding: '7px 0', borderTop: i ? '1px solid var(--line)' : '0', fontSize: '12.5px', alignItems: 'baseline' } }, h('span.vmono', { style: { overflowWrap: 'anywhere' } }, k), h('span.vmono.vtealc', ty(v)), h('span.vmute', v.description || '')));
  return [head, s, main(card(sec('Fields', props.length > 12 && !env.tabState('dataAll') ? `12 of ${props.length}` : String(props.length)), props.length ? h('div', frs) : h('div.vnote', 'No fields documented yet.'), props.length > 12 ? h('button.vlink', { onclick: () => env.setTabState('dataAll', env.tabState('dataAll') ? '' : '1') }, env.tabState('dataAll') ? 'Show fewer' : `All ${props.length} fields`) : null), readCard)];
}

// ---------------------------------------------------------------- MAP
export function mapPage(env) {
  const t = env.target(); const kb = env.kb;
  if (!t) return [header(env, { title: 'Map', sub: 'no binary loaded' }), main(card(h('div.vnote', 'Load the binary in Settings.')))];
  const subs = WS.subsystems(env); const total = t.functions.filter((f) => env.isGame(f)).length; const done = subs.reduce((a, r) => a + r.done, 0);
  const pct = total ? Math.round((100 * done) / total) : 0; const mx = Math.max(1, ...subs.map((r) => r.done));
  const srow = subs.filter((r) => r.done).sort((a, b) => b.done - a.done).slice(0, 8).map((r) => h('div', { style: { display: 'grid', gridTemplateColumns: '120px minmax(0,1fr) 52px', gap: '8px', alignItems: 'center', fontSize: '12.5px' } }, h('span', r.name), h('span', { style: { height: '6px', borderRadius: '3px', background: 'var(--raised)', overflow: 'hidden' } }, h('span', { style: { display: 'block', height: '100%', width: Math.round((100 * r.done) / mx) + '%', background: 'var(--teal)' } })), h('span.vmono', { style: { fontSize: '11.5px', color: 'var(--muted)', textAlign: 'right' } }, fmt(r.done))));
  const L = (k) => (kb.ready ? kb.list(k).length : 0); const cmds = exploreIndex(env)?.cmds?.length || 0;
  const mt = (b, v, s, onclick) => h('button.vmtile', { onclick }, h('b', b), h('span.v', v), h('span.s', s));
  return [header(env, { title: 'Map', sub: `${(env.S.project.binary?.name || 'binary').replace(/^.*\//, '')} · ${fmt(total)} game functions` }),
    main(card(h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '6px' } }, h('span', { style: { fontSize: '24px', fontWeight: 700 } }, pct + '%'), h('span', { style: { fontSize: '12.5px', color: 'var(--muted)' } }, `${fmt(done)} of ${fmt(total)} game functions documented`)), h('div', { style: { height: '8px', borderRadius: '4px', background: 'var(--raised)', overflow: 'hidden' } }, h('div', { style: { height: '100%', width: pct + '%', background: 'var(--teal)' } })), srow),
      h('div.vtiles', mt('ECS', `${L('system')} systems`, t.xrefs?.callers ? 'in SystemId order' : 'components and systems', () => env.push({ kind: 'ecs' })), mt('Network', `${L('message')} msgs · ${cmds} cmds`, 'flows and states', () => env.push({ kind: 'sub', id: 'network' })),
        mt('Threads', 'entry points', 'one frame by thread', () => { env.S.ui.code = 'runtime'; env.push({ kind: 'sub', id: 'code' }); }), mt('Render', `${L('technique')} effect files`, 'passes and targets', () => env.push({ kind: 'sub', id: 'render' })),
        mt('Game files', `${L('schema')} tables · ${L('layout')} layouts`, 'formats and schemas', () => env.push({ kind: 'sub', id: 'formats' })), mt('Libraries', 'libc++ · OpenSSL · Wwise', 'and the rest by size', () => { env.S.ui.code = 'arch'; env.push({ kind: 'sub', id: 'code' }); })))];
}

// ---------------------------------------------------------------- ECS
const ABBR = { Attributes: 'Attr', Player: 'Plyr', Position: 'Pos', Health: 'Hlth', Hitbox: 'Hitbx', Rotation: 'Rot', Velocity: 'Vel' };
export function ecsPage(env) {
  const t = env.target(); const kb = env.kb; const tab = env.tabState('ecs2') || 'matrix';
  const hasX = !!t?.xrefs?.callers; const order = hasX ? systemOrder(t, t.xrefs) : [];
  const head = header(env, { title: 'ECS', back: env.backInfo(), sub: `${kb.ready ? kb.list('system').length : '?'} systems${order.length ? ' in SystemId order' : ''} · ${kb.ready ? kb.list('component').length : '?'} components` });
  const s = seg(env, 'ecs2', [['matrix', 'Matrix'], ['systems', 'Systems'], ['comps', 'Components']]);
  if (tab !== 'matrix') { env.S.ui.ecs = tab; return [head, s, h('div.vold', WS.types(env).slice(2))]; }
  if (!kb.ready) return [head, s];
  const M = ecsMatrix(kb); const pos = new Map(order.map((o, i) => [o.name, o.id ?? i]));
  const sys = M.systems.slice().sort((a, b) => (pos.get(last(a.name)) ?? 1e6) - (pos.get(last(b.name)) ?? 1e6) || a.name.localeCompare(b.name));
  const all = env.tabState('ecsAll') === '1'; const shown = sys.slice(0, all ? sys.length : 14);
  const cols = M.cols.map((c) => [c, shown.filter((x) => M.cell(x, c)).length]).sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
  const grid = 'display:grid;grid-template-columns:22px 104px repeat(6,minmax(0,1fr));gap:3px;align-items:center';
  const headRow = h('div', { style: `${grid};font:10px var(--mono);color:var(--muted)` }, h('span'), h('span'), cols.map((c) => h('button', { style: { textAlign: 'center', overflow: 'hidden', font: '10px var(--mono)', color: 'var(--muted)' }, onclick: () => env.openEntity('component:' + c) }, ABBR[c] || c.slice(0, 4))));
  const rws = shown.map((x, i) => h('div', { style: grid }, h('span.vmono', { style: { fontSize: '10.5px', color: 'var(--muted)' } }, String(pos.get(last(x.name)) ?? i + 1)), h('button.vmono', { style: { fontSize: '11.5px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', color: 'var(--text)' }, onclick: () => env.openEntity(x.id) }, last(x.name).replace(/System$/, '')), cols.map((c) => { const v = M.cell(x, c); return h('span.vpill' + (v ? '.' + v : ''), v === 'u' ? '●' : v.toUpperCase()); })));
  const withW = M.systems.filter((x) => (x.data.writes || []).length).length;
  return [head, s, main(card(sec('Who touches what', `${all ? sys.length : Math.min(14, sys.length)} of ${sys.length}`), headRow, h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } }, rws),
      h('div', { style: { display: 'flex', gap: '12px', fontSize: '12px', color: 'var(--muted)', flexWrap: 'wrap' } }, h('span', h('span.vtealc', 'R'), ' reads'), h('span', h('span.vamberc', 'W'), ' marks dirty'), h('span', '● uses, split not known')),
      sys.length > 14 ? h('button.vlink', { onclick: () => env.setTabState('ecsAll', all ? '' : '1') }, all ? 'Show 14' : `Show all ${sys.length}`) : null),
    h('div.vnote', { style: { fontSize: '12.5px', padding: '0 2px' } }, order.length ? `Order comes from the SystemId each RegisterSystem<T> gets in its file’s static initialiser. Writes are known for ${withW} systems so far.` : ['Order unknown until callers are indexed. ', h('button.vlink', { onclick: () => env.indexCallers() }, 'Find the update order')]))];
}

// ---------------------------------------------------------------- REVIEW
export function reviewPage(env) {
  const kb = env.kb; if (!kb.ready) return [header(env, { title: 'Review' })];
  const rv = kb.toReview().slice().reverse(); const f = env.tabState('rvk') || 'all';
  const kinds = {}; for (const l of rv) { const k = reviewKind(l); kinds[k] = (kinds[k] || 0) + 1; }
  const list = rv.filter((l) => f === 'all' || reviewKind(l) === f);
  const ago = (at) => { const s = (Date.now() - at) / 1000; return s < 60 ? 'now' : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`; };
  const val = (v) => (v == null ? '–' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 60));
  const cardOf = (l) => {
    const e = l.after || l.before; const k = reviewKind(l);
    const changed = l.after && l.before ? Object.keys(l.after.data || {}).filter((x) => JSON.stringify(l.after.data[x]) !== JSON.stringify(l.before.data?.[x])) : [];
    const diff = changed.length ? changed.slice(0, 3).map((x) => h('div', h('span.vmute', x + ' '), val(l.before.data?.[x]), ' → ', h('span.vtealc', val(l.after.data[x])))) : [h('div', l.before ? 'updated' : 'new entry', (l.after?.warnings || []).length ? h('span.vamberc', ' · open: ' + short(l.after.warnings[0]).replace(/turbulenz::boundless::/g, '').slice(0, 140)) : null)];
    const sym = (r) => { const m = /^_*Z(TV)?N(.*)E/.exec(r); if (!m) return null; const parts = []; let q = m[2]; while (/^\d/.test(q)) { const n = parseInt(q, 10); const d = String(n).length; parts.push(q.slice(d, d + n)); q = q.slice(d + n); } return (m[1] ? 'vtable ' : '') + parts.slice(-2).join('::'); };
    const tt = env.target(); const ev = (e?.evidence || []).slice(0, 2).map((x) => { const r = String(x.ref || ''); const pr = tt?.pretty(r); const p = /^_*Z/.test(r) ? (pr && pr !== r && !/^_/.test(pr) ? pr : sym(r) || r) : r; return `${x.type} ${short(p).replace(/\(.*$/, '').replace(new RegExp('^' + x.type + ' '), '')}`.slice(0, 70); }).join(' · ');
    return card(h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, tag(k, k === 'specs' ? 'teal' : 'amber'), h('span', { style: { flexGrow: 1 } }), h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, `${l.by || 'agent'} · ${ago(l.at)}`)),
      h('button', { style: { font: '500 14px var(--mono)', textAlign: 'left', overflowWrap: 'anywhere', color: 'var(--text)' }, onclick: () => kb.get(l.id) && env.openEntity(l.id) }, short(e?.name || l.id)),
      l.note ? h('div', { style: { fontSize: '13px', color: 'var(--text2)', lineHeight: 1.4 } }, l.note) : null,
      h('div', { style: { background: 'var(--bg)', borderRadius: '8px', padding: '8px 10px', font: '12px/1.5 var(--mono)', color: 'var(--text2)', overflowWrap: 'anywhere' } }, diff),
      ev ? h('div.vnote', 'Evidence: ' + ev) : null,
      h('div.vbtns', btn('Revert', false, async () => { await kb.revert(l.seq); env.toast('Reverted.'); env.redraw(); }), btn('Approve', true, async () => { await kb.approve(l.seq); env.redraw(); })));
  };
  return [header(env, { title: 'Review', sub: `${rv.length} change${rv.length === 1 ? '' : 's'} from agents · ${kb.rejectedLog(1000).length} rejected` }),
    main(h('div.vchips.wrap', chip('All', String(rv.length), f === 'all', () => env.setTabState('rvk', 'all')), Object.entries(kinds).map(([k, n]) => chip(k[0].toUpperCase() + k.slice(1), String(n), f === k, () => env.setTabState('rvk', k)))),
      list.length ? list.slice(0, 30).map(cardOf) : card(h('div.vnote', 'Nothing waiting for review. Agents’ unverified writes show up here.')),
      h('button.vlink', { style: { padding: '0 2px' }, onclick: () => env.push({ kind: 'sub', id: 'activity' }) }, 'All agent activity'))];
}

// ---------------------------------------------------------------- SETTINGS
export function settingsPage(env) {
  const { S } = env; const st = S.settings || {}; const t = env.target();
  const set = (k) => () => { st[k] = !st[k]; env.saveSettings(); env.redraw(); };
  const v = (x) => h('span', { style: { display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', color: 'var(--muted)', whiteSpace: 'nowrap' } }, x, chev());
  const sub = (id) => () => env.push({ kind: 'sub', id });
  const group = (title, list) => h('section.vgroup', h('h2', title), h('div', rows(list)));
  const imgs = (S.project.images || []);
  const engine = S.engineState === 'ready' ? tag('ready', 'teal') : S.engineState === 'error' ? tag('error', 'red') : tag(S.engineState || 'not set up', 'amber');
  const steam = env.steam?.S || {}; const stor = env.storage?.();
  const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB');
  return [header(env, { title: 'Settings', back: env.backInfo?.() || null }), h('main.vmain', { style: { gap: '18px' } },
    group('Target', [{ title: (S.project.binary?.name || 'No binary').replace(/^.*\//, ''), sub: t ? `${fmt(t.functions.length)} functions${t.m?.sdk ? ' · SDK ' + t.m.sdk : ''}` : 'load the game’s dylib', right: v(t ? 'main' : 'load'), onclick: sub('settings') },
      { title: 'Other binaries', sub: imgs.length ? imgs.map((i) => i.name).join(' · ') : 'the launcher, libsteam_api…', right: v(String(imgs.length)), onclick: sub('settings') },
      { title: 'Engine', sub: 'clang, demangler, disassembler, headers', right: engine, onclick: sub('settings') }]),
    group('Agent loop', [{ title: 'Run tools automatically', right: toggle(st.autoRun, set('autoRun')) }, { title: 'Send results automatically', right: toggle(st.autoSend, set('autoSend')) },
      { title: 'Answer when a reply has no tools', sub: 'keeps the loop from stopping', right: toggle(st.nudge, set('nudge')) },
      { title: 'Pause after', right: v(`${fmt(st.maxAutoSteps)} steps`), onclick: () => { const n = Number(prompt('Pause after how many automatic steps?', st.maxAutoSteps)); if (n > 0) { st.maxAutoSteps = n; env.saveSettings(); env.redraw(); } } },
      { title: 'Fresh chat when long', sub: `after ~${Math.round((st.freshChatChars || 320000) / 3600 / 1000)}k tokens of history, with a handover · this chat ~${Math.round((S.project.chatChars || 0) / 3600 / 1000)}k, ${S.project.chatRounds || 0} rounds`, right: toggle(st.freshChat, set('freshChat')) },
      { title: 'Results per message', sub: 'longer output is paged, never cut', right: v(`${fmt(st.resultBudget)} chars`), onclick: () => { const n = Number(prompt('Characters per results message?', st.resultBudget)); if (n >= 4000) { st.resultBudget = n; env.saveSettings(); env.redraw(); } } }]),
    group('Harness', [{ title: 'Context on every command', sub: 'twins, remembered blocks, field types, others’ claims: only what is new', right: toggle(st.harness !== false, () => { st.harness = st.harness === false; env.saveSettings(); env.redraw(); }) },
      { title: 'Permute close sources', sub: 'in each check, and between rounds while the agent thinks', right: toggle(st.autoPermute !== false, () => { st.autoPermute = st.autoPermute === false; env.saveSettings(); env.redraw(); }) },
      { title: 'Compiles between rounds', right: v(`${fmt(st.idlePermuteBudget || 120)}`), onclick: () => { const n = Number(prompt('How many rewrites may the harness compile per function between rounds?', st.idlePermuteBudget || 120)); if (n > 0) { st.idlePermuteBudget = n; env.saveSettings(); env.redraw(); } } },
      { title: 'Side-by-side workbench on wide screens', right: toggle(st.wideWorkbench !== false, () => { st.wideWorkbench = st.wideWorkbench === false; env.saveSettings(); env.redraw(); }) }]),
    group('Keep running', [{ title: 'Keep the screen awake', sub: 'while the loop runs', right: toggle(st.keepAwake, set('keepAwake')) }, { title: 'Lock screen status', right: v(env.hark?.configured?.() ? 'Hark' : 'off'), onclick: sub('lockstatus') }, { title: 'What this phone allows', right: v(''), onclick: sub('checks') }, { title: 'Several agents', sub: 'team, tasks, keep running', right: v(''), onclick: sub('agents') }]),
    group('Game files', [{ title: 'Steam', sub: steam.signedIn ? `${steam.account || ''} · ${steam.branch || 'public'}` : 'sign in to download game files', right: v(''), onclick: sub('assets') },
      { title: 'On this phone', right: v(stor?.usage ? `${mb(stor.usage)} of ${mb(stor.quota)}` : ''), onclick: sub('assets') }, { title: 'Import game files', sub: 'tables, layouts and effect files into the store', right: v(''), onclick: () => env.importGameData() }]),
    group('Chat', [{ title: 'Fold harness messages', right: toggle(st.fold, set('fold')) }, { title: 'Hide “Was this task successful?”', right: toggle(st.hideTaskPrompt, set('hideTaskPrompt')) }]),
    group('Knowledge', [{ title: 'Export', sub: 'headers, specs, docs as files', right: v(''), onclick: sub('knowledge') }, { title: 'Headers', sub: 'project headers used by check', right: v(''), onclick: sub('headers') }, { title: 'Diagnostics', sub: 'loop state, send log, profiler', right: v(''), onclick: sub('profiler') }, { title: 'Reset the store…', color: 'var(--red)', right: null, onclick: sub('settings') }]),
    h('div', { style: { font: '11.5px var(--mono)', color: 'var(--muted)', textAlign: 'center', padding: '4px 0 8px' } }, `mac-decomp ${env.version}`))];
}
