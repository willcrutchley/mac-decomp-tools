// Small DOM helpers, shadow hosts and the stylesheet.
import { count } from './profiler.js';

export function h(tag, attrs = {}, ...kids) {
  count('dom nodes built');
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = {}; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}

export const CSS = `
:host{all:initial;display:block;font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;color:var(--fg);-webkit-text-size-adjust:100%;
 --bg:#fff;--fg:#1d1d1f;--muted:#6e6e73;--line:rgba(0,0,0,.12);--soft:rgba(0,0,0,.045);--accent:#b8700f;--ok:#1f8a4c;--bad:#c33;--warn:#a86b00;--amber:#d98a1f;--amber-ink:#fff;--teal:#1f8a7a;--red:#c33;--card:#fff;--pill:#fff;--mono:ui-monospace,"SF Mono",Menlo,monospace}
:host([data-theme=dark]){--bg:#1c1c1e;--fg:#f2f2f7;--muted:#9a9aa0;--line:rgba(255,255,255,.14);--soft:rgba(255,255,255,.06);--accent:#F2A541;--ok:#4cc47c;--bad:#ff6b6b;--warn:#e0a640;--amber:#F2A541;--amber-ink:#1A1206;--teal:#43C6AC;--red:#F28B82;--card:#151A21;--pill:#151A21}
*{box-sizing:border-box}
button{font:inherit;color:inherit;background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:7px 12px;cursor:pointer;-webkit-tap-highlight-color:transparent}
button.primary{background:var(--amber);color:var(--amber-ink);border-color:transparent;font-weight:600}
button.small{padding:4px 9px;font-size:12.5px;border-radius:8px}
button.ghost{background:none;border-color:transparent;color:var(--accent);padding:4px 6px}
button:disabled{opacity:.45}
input[type=text],input[type=search],input[type=number],textarea{font:inherit;color:inherit;background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:8px 10px;width:100%}
textarea{font:12.5px/1.4 var(--mono);min-height:240px;resize:vertical}
pre,code{font:12px/1.4 var(--mono)}
pre{margin:0;white-space:pre;overflow:auto;-webkit-overflow-scrolling:touch;background:var(--soft);border-radius:10px;padding:8px 10px;max-height:55vh}
.card{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:10px 12px;margin:8px 0}
.card.dashed{border-style:dashed}
.dcchip{font:700 11px/1 var(--mono);color:var(--amber-ink);background:var(--amber);border-radius:5px;padding:3px 6px;text-transform:none;letter-spacing:0}
.dchead{display:flex;align-items:center;gap:8px}
.dchead .t{font-size:13px;font-weight:600;flex:1;min-width:0}
.dchead .t.dim{font-weight:400;color:var(--muted)}
.dchead .st{font-size:12px;color:var(--teal);white-space:nowrap}
.dchead .st.warn{color:var(--amber)}
.dccmds{font:12px/1.6 var(--mono);margin-top:8px;color:var(--fg);opacity:.9}
.dccmds div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dccmds .ok{color:var(--teal)}.dccmds .bad{color:var(--red)}.dccmds .warn{color:var(--amber)}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.row.end{justify-content:flex-end}
.grow{flex:1;min-width:0}
.muted{color:var(--muted)}
.small{font-size:12.5px}
.tag{font:600 11px/1 var(--mono);letter-spacing:.04em;text-transform:uppercase;padding:3px 6px;border-radius:6px;background:var(--soft);color:var(--muted)}
.tag.ok{color:var(--ok)}.tag.bad{color:var(--bad)}.tag.run{color:var(--accent)}.tag.warn{color:var(--warn)}
.cmd{font:12.5px var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.d-del{color:var(--bad)}.d-add{color:var(--ok)}
.fold{display:flex;gap:8px;align-items:center;margin-left:auto;max-width:300px;text-align:left;background:var(--soft);border:0;border-radius:14px;padding:10px 12px;font-size:13px}
.fold .tag{font:700 11px/1 var(--mono);text-transform:none;letter-spacing:0;background:none;border:1px solid var(--line);color:var(--muted);padding:1px 5px;border-radius:5px}
.fold .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foldraw{white-space:pre-wrap;overflow-wrap:anywhere;font:11.5px/1.45 var(--mono);margin:6px 0 0 auto;max-width:100%;box-sizing:border-box;max-height:50vh;overflow:auto;background:var(--soft);border-radius:10px;padding:10px 12px}
.launcher{position:fixed;right:16px;bottom:var(--dc-launch-bottom,calc(96px + env(safe-area-inset-bottom)));z-index:2147483000;height:44px;padding:0 14px;border-radius:22px;display:flex;align-items:center;gap:8px;background:var(--pill);color:var(--fg);border:1px solid var(--line);box-shadow:0 6px 20px rgba(0,0,0,.4);font:13px/1 -apple-system,system-ui,sans-serif}
.launcher b{font-weight:600}.launcher .rd{font-size:12px;color:var(--muted)}
.launcher .dot{width:8px;height:8px;border-radius:4px;background:var(--teal)}.launcher .dot.load{background:var(--amber)}.launcher .dot.off{background:var(--muted)}
.sheet{position:fixed;left:0;right:0;bottom:0;z-index:2147483001;max-height:88vh;height:88vh;background:var(--bg);border-radius:18px 18px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.3);display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom)}
.ws{position:fixed;inset:0;z-index:2147483001;background:var(--bg);display:flex;flex-direction:column;padding-top:env(safe-area-inset-top)}
.ws header{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line)}
.ws .seg{display:flex;gap:4px;padding:8px 12px 0;overflow-x:auto}
.ws .seg button{border:none;background:var(--soft);border-radius:8px;padding:6px 12px;font-size:13px;color:var(--muted);font-weight:600}
.ws .seg button.on{background:var(--accent);color:#fff}
.bnav{display:flex;border-top:1px solid var(--line);padding:4px 4px calc(4px + env(safe-area-inset-bottom));background:var(--bg)}
.bnav button{flex:1;display:flex;flex-direction:column;align-items:center;gap:1px;border:none;background:none;padding:4px 0;font-size:10.5px;color:var(--muted)}
.bnav button .ic{font-size:16px;line-height:1.2}
.bnav button.on{color:var(--accent)}
.sheet header{display:flex;align-items:center;gap:6px;padding:10px 12px;border-bottom:1px solid var(--line)}
.tabs{display:flex;gap:4px;flex:1;overflow-x:auto}
.tabs button{border:none;background:none;padding:6px 10px;border-radius:8px;color:var(--muted);font-weight:600}
.tabs button.on{background:var(--soft);color:var(--fg)}
.body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:12px}
.section{margin:0 0 16px}
.section h3{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:0 0 8px}
.list .item{display:block;width:100%;text-align:left;border:none;border-bottom:1px solid var(--line);border-radius:0;background:none;padding:9px 2px}
.list .item .n{font:12.5px/1.35 var(--mono);word-break:break-all}
.bar{height:6px;border-radius:3px;background:var(--soft);overflow:hidden}.bar>i{display:block;height:100%;background:var(--accent)}
.toast{position:fixed;left:12px;right:12px;bottom:calc(150px + env(safe-area-inset-bottom));z-index:2147483002;background:#222;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 8px 30px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center;font-size:13.5px}
.toast button{background:rgba(255,255,255,.15);color:#fff;border:none}
label.switch{display:flex;align-items:center;gap:10px;padding:6px 0}
`;

let themeNow = 'light';
export function setTheme(t) { themeNow = t; for (const h of hosts) if (h.isConnected) h.dataset.theme = t; }
const hosts = new Set();

/** A shadow-DOM host so Arena's CSS can't touch our UI. */
export function makeHost(kind, tag = 'div') {
  const host = document.createElement(tag);
  host.setAttribute('data-dc-host', kind);
  host.dataset.theme = themeNow;
  const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', CSS));
  const box = h('div');
  root.append(box);
  hosts.add(host);
  return { host, root, box };
}

/** Coloured diff/pre block. */
export function diffPre(text) {
  const pre = h('pre');
  for (const ln of String(text).split('\n')) {
    const cls = ln.startsWith('- ') ? 'd-del' : ln.startsWith('+ ') ? 'd-add' : null;
    pre.append(cls ? h('span.' + cls, ln) : ln, '\n');
  }
  return pre;
}

let toastEl = null;
export function toast(msg, action = null, ms = 6000) {
  toastEl?.host.remove();
  const t = makeHost('toast');
  t.box.append(h('div.toast', h('div.grow', msg), action ? h('button.small', { onclick: () => { t.host.remove(); action.fn(); } }, action.label) : null, h('button.small', { onclick: () => t.host.remove() }, '✕')));
  document.body.append(t.host);
  toastEl = t;
  if (ms) setTimeout(() => t.host.remove(), ms);
}
