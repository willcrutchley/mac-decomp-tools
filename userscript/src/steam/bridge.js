// Runs on steamcommunity.com. Steam accepts CM WebSocket connections from its own sites (its web chat uses them),
// so this tab signs in over the CM, which is the only way to get depot keys and app info, and hands them to the
// Arena tab through the userscript manager's shared storage.
import { h, makeHost, toast } from '../ui.js';
import { Steam } from './client.js';
import { net } from './session.js';
import { hex } from './crypto.js';
import { sharedGet, sharedSet, BRIDGE_KEY, BRIDGE_AUTH } from './shared.js';

const B = { open: false, user: '', pass: '', show: false, code: '', guard: null, busy: '', err: '', log: [], diag: [], steam: null, appId: '324510', result: null, saved: null };
let host = null, launcher = null;
const note = (m) => { B.log.push(new Date().toLocaleTimeString('en-GB') + ' ' + m); if (B.log.length > 60) B.log.shift(); draw(); };

async function run(label, fn) {
  if (B.busy) return;
  B.busy = label; B.err = ''; draw();
  try { await fn(); } catch (e) { B.err = String(e.message || e); note('error: ' + B.err); } finally { B.busy = ''; draw(); }
}

function wsProbe(url, ms = 8000) {
  return new Promise((resolve) => {
    let ws, done = false;
    const fin = (r) => { if (!done) { done = true; clearTimeout(t); try { ws && ws.close(); } catch {} resolve(r); } };
    const t = setTimeout(() => fin({ ok: false, why: 'timed out' }), ms);
    try { ws = new WebSocket(url); } catch (e) { return fin({ ok: false, why: e.message }); }
    ws.onopen = () => fin({ ok: true });
    ws.onclose = (e) => fin({ ok: false, why: 'closed, code ' + e.code });
  });
}

const test = () => run('Testing…', async () => {
  B.diag = [];
  const c = new Steam({ net, log: () => {} });
  const eps = await c.cmList(0);
  B.diag.push({ ok: true, msg: `${eps.length} servers from ${c.listSource}` }); draw();
  for (const ep of eps.slice(0, 3)) {
    const r = await wsProbe('wss://' + ep + '/cmsocket/');
    B.diag.push({ ok: r.ok, msg: `WebSocket from ${location.host} to ${ep}: ${r.ok ? 'opened ✓' : r.why}` }); draw();
    if (r.ok) return;
  }
});

async function client() {
  if (B.steam && B.steam.loggedOn && B.steam.cm && B.steam.cm.ws) return B.steam;
  const saved = await sharedGet(BRIDGE_AUTH);
  if (saved && saved.refreshToken) {
    const c = new Steam({ net, log: note });
    try { await c.logonToken(saved.account, saved.refreshToken); B.steam = c; note('signed in as ' + saved.account + ' (saved sign-in)'); return c; }
    catch (e) { note('saved sign-in refused (' + e.message + '); sign in with your password'); c.logout(); }
  }
  throw new Error('Sign in first.');
}

const signIn = () => run('Signing in… (approve it in the Steam app if it asks)', async () => {
  const u = B.user.trim(), p = B.pass;
  if (!u || !p) throw new Error('Enter your Steam account name and password.');
  B.pass = '';
  if (B.steam) B.steam.logout();
  const c = new Steam({ net, log: note });
  note(`signing in as ${u} (password: ${[...p].length} characters)`);
  const a = await c.authenticate(u, p, { onGuard: (g) => new Promise((resolve) => { B.guard = { ...g, resolve }; draw(); }) });
  B.guard = null;
  await sharedSet(BRIDGE_AUTH, { account: a.account, refreshToken: a.refreshToken });
  await c.logonToken(a.account, a.refreshToken);
  B.steam = c;
  note('signed in as ' + a.account);
});

import { depotLabel } from './client.js';
const getKeys = () => run('Getting app info and depot keys…', async () => {
  const c = await client();
  const appId = parseInt(B.appId, 10);
  const app = await c.appInfo(appId);
  note(`${app.name || 'app ' + appId}: ${app.depots.length} depots`);
  const keys = {}, refused = {};
  const order = [...app.depots].sort((a, b) => (/mac/i.test(b.os) ? 1 : 0) - (/mac/i.test(a.os) ? 1 : 0));
  for (const d of order) {
    try { keys[d.id] = hex(await c.depotKey(appId, d.id)); note(`key for depot ${d.id} ✓`); }
    catch (e) { refused[d.id] = e.message; }
  }
  const codes = {};
  for (const d of order) for (const [bn, m] of Object.entries(d.manifests)) {
    if (!keys[d.id] || codes[d.id + ':' + m.gid]) continue;
    try { codes[d.id + ':' + m.gid] = { code: String(await c.manifestRequestCode(appId, d.id, m.gid, bn)), at: Date.now() }; } catch (e) { refused['code ' + d.id] = e.message; }
  }
  note(`${Object.keys(codes).length} manifest codes`);
  const prev = (await sharedGet(BRIDGE_KEY)) || {};
  const result = { at: Date.now(), account: c.account, app, keys: { ...(prev.app && prev.app.appId === appId ? prev.keys : {}), ...keys }, refused, codes };
  await sharedSet(BRIDGE_KEY, result);
  B.result = result;
  note(`${Object.keys(keys).length} keys saved for the Arena tab`);
});

function draw() {
  if (!launcher) { launcher = makeHost('launcher'); document.body.append(launcher.host); }
  launcher.box.replaceChildren(h('button.launcher', { onclick: () => { B.open = !B.open; draw(); } }, 'DC'));
  if (!B.open) { if (host) { host.host.remove(); host = null; } return; }
  if (!host) { host = makeHost('sheet'); document.body.append(host.host); }
  const busy = !!B.busy;
  const r = B.result;
  const body = [
    h('div.section', h('div.small.muted', 'Mac Decomp’s Steam helper. Steam only accepts the connection that hands out depot keys from its own sites, so this part runs here. Results are passed to the Arena tab automatically; you can close this tab afterwards.')),
    h('div.section', h('h3', 'Connection'), h('button.small', { disabled: busy, onclick: test }, 'Test connection'),
      B.diag.map((d) => h('div.small', { style: { color: d.ok ? 'var(--ok)' : 'var(--bad)' } }, (d.ok ? '✓ ' : '✗ ') + d.msg))),
    h('div.section', h('h3', 'Steam account'),
      B.guard ? h('div.card',
        h('div', B.guard.type === 'email' ? 'Steam emailed you a code.' : 'Enter the code from the Steam app (Steam Guard).'),
        h('div.row', { style: { marginTop: '6px' } }, h('input', { type: 'text', autocapitalize: 'characters', autocorrect: 'off', value: B.code, oninput: (e) => { B.code = e.target.value; }, style: { maxWidth: '140px' } }),
          h('button.primary', { onclick: () => { const g = B.guard; B.guard = null; g.resolve(B.code.trim()); B.code = ''; draw(); } }, 'Submit')),
        B.guard.canApprove ? h('button.small', { style: { marginTop: '6px' }, onclick: () => { const g = B.guard; B.guard = null; g.resolve(''); draw(); } }, 'I approved it in the Steam app instead') : null)
      : B.steam && B.steam.loggedOn ? h('div.row', h('span.tag.ok', 'signed in'), h('div.grow', B.steam.account))
      : [
        B.saved ? h('div.row', h('div.grow.small', 'Saved sign-in for ', h('b', B.saved.account)), h('button.small.primary', { disabled: busy, onclick: () => run('Reconnecting…', client) }, 'Reconnect')) : null,
        h('div', { style: { margin: '8px 0 4px' } }, h('input', { type: 'text', placeholder: 'Steam account name', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, value: B.user, oninput: (e) => { B.user = e.target.value; } })),
        h('div', h('input', { type: B.show ? 'text' : 'password', placeholder: 'Password', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, value: B.pass, oninput: (e) => { B.pass = e.target.value; } })),
        h('label.switch', h('input', { type: 'checkbox', checked: B.show, onchange: (e) => { B.show = e.target.checked; draw(); } }), h('span.small', 'Show what I typed')),
        h('button.primary', { disabled: busy, onclick: signIn }, 'Sign in'),
      ]),
    h('div.section', h('h3', 'Depot keys'),
      h('div.row', h('input', { type: 'text', inputmode: 'numeric', value: B.appId, style: { maxWidth: '120px' }, oninput: (e) => { B.appId = e.target.value; } }),
        h('button.primary', { disabled: busy, onclick: getKeys }, 'Get keys and app info')),
      r ? h('div', { style: { marginTop: '8px' } },
        h('div.small', `${r.app.name || 'App ' + r.app.appId} · saved for the Arena tab ${new Date(r.at).toLocaleTimeString('en-GB')}`),
        r.app.depots.map((d) => h('div.card',
          h('div.small', h('b', depotLabel(d)), ` · ${d.id}`, Object.entries(d.manifests).map(([b, m]) => h('div.small.muted', `${b}: manifest ${m.gid}`))),
          r.keys[d.id] ? h('div.row', h('code.grow', { style: { wordBreak: 'break-all', fontSize: '11px' } }, r.keys[d.id]), h('button.small', { onclick: () => navigator.clipboard.writeText(String(r.keys[d.id])).then(() => toast('Copied')) }, 'Copy'))
            : h('div.small', { style: { color: 'var(--bad)' } }, 'no key: ' + (r.refused[d.id] || 'not requested'))))) : null),
    B.busy ? h('div.small.muted', B.busy) : null,
    B.err ? h('div.small', { style: { color: 'var(--bad)', whiteSpace: 'pre-wrap' } }, B.err) : null,
    B.log.length ? h('div.section', h('h3', 'Log'), h('pre.small', { style: { maxHeight: '150px' } }, B.log.slice(-20).join('\n'))) : null,
  ];
  host.box.replaceChildren(h('div.sheet', h('header', h('div.grow', h('b', 'Mac Decomp · Steam')), h('button.small.ghost', { onclick: () => { B.open = false; draw(); } }, 'Close')), h('div.body', body)));
}

export async function bootBridge() {
  B.saved = await sharedGet(BRIDGE_AUTH);
  B.result = await sharedGet(BRIDGE_KEY);
  B.open = /[?&]dc=1\b/.test(location.search);
  draw();
}
