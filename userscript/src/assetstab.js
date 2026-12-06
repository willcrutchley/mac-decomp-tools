// DC → Assets: sign in to Steam, pick app / branch / depot / manifest, list files, download code first, then anything on request.
import { h } from './ui.js';
import * as SS from './steam/session.js';
import { isDir } from './steam/manifest.js';

const S = SS.S;
const mb = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(0) + ' KB' : n + ' B';
const ui = { user: '', pass: '', code: '', appId: '', query: '', limit: 80 };

const bg = (p, toast) => p.catch((e) => toast && toast(String(e.message || e)));

export function assetsTab(ctx) {
  const { toast, useBinary, redraw } = ctx;
  const busy = !!S.busy;
  const out = [];

  // ---- account
  const acct = h('div.section', h('h3', 'Steam account'));
  if (S.guard) {
    acct.append(h('div.card',
      h('div', S.guard.type === 'email' ? 'Steam emailed you a code.' : 'Enter your Steam Guard code from the Steam app.'),
      h('div.row', { style: { marginTop: '6px' } }, h('input', { type: 'text', inputmode: 'text', autocapitalize: 'characters', placeholder: 'Code', value: ui.code, oninput: (e) => { ui.code = e.target.value; }, style: { maxWidth: '140px' } }),
        h('button.primary', { onclick: () => { const g = S.guard; S.guard = null; g.resolve(ui.code.trim()); ui.code = ''; redraw(); } }, 'Submit')),
      S.guard.canApprove ? h('div.row', { style: { marginTop: '6px' } }, h('button.small', { onclick: () => { const g = S.guard; S.guard = null; g.resolve(''); redraw(); } }, 'I approved it in the Steam app instead')) : null));
  } else if (S.signedIn || (S.steam && S.steam.loggedOn)) {
    acct.append(h('div.row', h('span.tag.ok', 'signed in'), h('div.grow', S.account), h('button.small', { onclick: () => { SS.signOut(); redraw(); } }, 'Sign out')));
  } else {
    if (S.remembered) acct.append(h('div.row', h('div.grow.small', 'Saved sign-in for ', h('b', S.remembered.account)),
      h('button.small.primary', { disabled: busy, onclick: () => bg(SS.reconnect(), toast) }, 'Reconnect'), h('button.small', { disabled: busy, onclick: () => SS.forget().then(redraw) }, 'Forget')));
    acct.append(
      h('div', { style: { margin: '8px 0 4px' } }, h('input', { type: 'text', placeholder: 'Steam account name', autocapitalize: 'none', autocomplete: 'username', value: ui.user, oninput: (e) => { ui.user = e.target.value; } })),
      h('div', h('input', { type: 'text', placeholder: 'Password', autocapitalize: 'none', autocomplete: 'current-password', value: ui.pass, style: { WebkitTextSecurity: 'disc' }, oninput: (e) => { ui.pass = e.target.value; } })),
      h('div.row', { style: { marginTop: '8px' } }, h('button.primary', { disabled: busy || !ui.user, onclick: () => {
        const u = ui.user.trim(), p = ui.pass; ui.pass = '';
        bg(SS.signIn(u, p, (g) => new Promise((resolve) => { S.guard = { ...g, resolve }; redraw(); })), toast).finally(() => { S.guard = null; redraw(); });
      } }, 'Sign in')),
      h('div.small.muted', { style: { marginTop: '6px' } }, 'Your password is sent only to Steam, encrypted with Steam’s own key, and never saved. After sign-in the device keeps a Steam login token (not the password) so it can reconnect; “Forget” deletes it. A throwaway account that owns the game is safest.'));
  }
  acct.append(h('div.row', { style: { marginTop: '8px' } }, h('button.small', { disabled: busy, onclick: () => { S.diag = []; redraw(); bg(SS.testConnection().then(redraw), toast); } }, 'Test connection to Steam')));
  if (S.diag && S.diag.length) acct.append(h('div.small', { style: { marginTop: '6px' } }, S.diag.map((s) => h('div', { style: { color: s.ok ? 'var(--ok)' : 'var(--bad)' } }, (s.ok ? '✓ ' : '✗ ') + s.msg))));
  out.push(acct);

  // ---- game
  const g = h('div.section', h('h3', 'Game'));
  g.append(h('div.row', h('input', { type: 'text', inputmode: 'numeric', placeholder: 'App ID', value: ui.appId || String(S.appId), oninput: (e) => { ui.appId = e.target.value; }, style: { maxWidth: '120px' } }),
    h('button', { disabled: busy || !(S.remembered || S.signedIn), onclick: () => bg(SS.loadApp(parseInt(ui.appId || S.appId, 10)).then(redraw), toast) }, S.app ? 'Reload' : 'Load app'),
    h('div.grow.small.muted', S.app ? S.app.name : 'Boundless is 324510')));
  if (S.app) {
    const a = S.app;
    g.append(
      h('label.small.muted', 'Branch'),
      h('select', { onchange: (e) => { SS.choose({ branch: e.target.value }); redraw(); }, style: { width: '100%', padding: '8px', borderRadius: '10px' } },
        Object.entries(a.branches).map(([n, b]) => h('option', { value: n, selected: n === S.branch }, `${n}${b.buildid ? ' · build ' + b.buildid : ''}${b.pwd ? ' · password' : ''}`))),
      h('label.small.muted', { style: { display: 'block', marginTop: '8px' } }, 'Depot'),
      h('select', { onchange: (e) => { SS.choose({ depotId: parseInt(e.target.value, 10) }); redraw(); }, style: { width: '100%', padding: '8px', borderRadius: '10px' } },
        a.depots.map((d) => h('option', { value: d.id, selected: d.id === S.depotId }, `${d.id} · ${d.os || 'all'}${d.name ? ' · ' + d.name : ''}${d.manifests[S.branch] ? '' : ' · no build on this branch'}`))),
      h('label.small.muted', { style: { display: 'block', marginTop: '8px' } }, 'Manifest ID (from the branch; paste an older one from SteamDB to fetch that build)'),
      h('input', { type: 'text', inputmode: 'numeric', value: S.manifestId, onchange: (e) => { SS.choose({ manifestId: e.target.value }); redraw(); } }),
      h('div.row', { style: { marginTop: '8px' } }, h('button.primary', { disabled: busy || !S.manifestId, onclick: () => bg(SS.fetchManifest().then(redraw), toast) }, S.manifest && S.manifest.id === S.manifestId ? 'Open file list' : 'Fetch file list'),
        S.manifest ? h('button.small', { disabled: busy, onclick: () => bg(SS.fetchManifest({ force: true }).then(redraw), toast) }, 'Refresh from Steam') : null));
  }
  out.push(g);

  // ---- progress / errors
  if (S.busy) out.push(h('div.section', h('div.small.muted', S.busy + (S.progress ? ' ' + S.progress.label : '')), S.progress ? h('div.bar', h('i', { style: { width: Math.round(S.progress.f * 100) + '%' } })) : null));
  if (S.err) out.push(h('div.small', { style: { color: 'var(--bad)', margin: '0 0 12px', whiteSpace: 'pre-wrap' } }, S.err));

  // ---- files
  if (S.manifest) {
    const m = S.manifest, files = m.files.filter((f) => !isDir(f));
    const code = SS.codeFiles(), codeTodo = code.filter((f) => !S.have[f.name]);
    const sec = h('div.section', h('h3', 'Files'),
      h('div.small', `${files.length.toLocaleString()} files · ${mb(m.bytes)} on Steam · ${Object.keys(S.have).length} here (${mb(Object.values(S.have).reduce((a, b) => a + b, 0))})`),
      code.length ? h('div.row', { style: { margin: '8px 0' } }, h('button.primary', { disabled: busy || !codeTodo.length, onclick: () => bg(SS.downloadFiles(codeTodo.map((f) => f.name)).then((r) => { redraw(); if (r.failed.length) toast(r.failed[0]); }), toast) },
        codeTodo.length ? `Download the app’s code (${codeTodo.length} files, ${mb(codeTodo.reduce((a, f) => a + f.size, 0))})` : 'App code downloaded ✓')) : null,
      h('input', { type: 'search', placeholder: 'Search paths (regex)', value: ui.query, onchange: (e) => { ui.query = e.target.value; ui.limit = 80; redraw(); } }));
    let re = null;
    try { re = ui.query ? new RegExp(ui.query, 'i') : null; } catch { re = null; }
    const hits = (re ? files.filter((f) => re.test(f.name)) : (ui.query ? [] : code.length ? code : files.slice(0, 200)));
    const list = h('div.list', { style: { marginTop: '8px' } });
    for (const f of hits.slice(0, ui.limit)) {
      const have = !!S.have[f.name];
      const macho = have && (/\.dylib$/i.test(f.name) || /\/MacOS\//.test(f.name));
      list.append(h('div.item', h('div.n', f.name), h('div.row', h('span.small.muted.grow', mb(f.size) + (have ? ' · here' : '')),
        have ? null : h('button.small', { disabled: busy, onclick: () => bg(SS.downloadFiles([f.name]).then(redraw), toast) }, 'Download'),
        macho ? h('button.small.primary', { onclick: async () => { const b = await SS.readFile(f.name); if (b) useBinary(f.name.split('/').pop(), b); } }, 'Use as binary') : null,
        have ? h('button.small.ghost', { onclick: () => SS.deleteFile(f.name).then(redraw) }, 'Delete') : null)));
    }
    sec.append(list);
    if (hits.length > ui.limit) sec.append(h('button.small', { style: { marginTop: '6px' }, onclick: () => { ui.limit += 120; redraw(); } }, `Show more (${hits.length - ui.limit} left)`));
    if (!hits.length) sec.append(h('div.small.muted', ui.query ? 'No paths match.' : 'No files.'));
    sec.append(h('div.small.muted', { style: { marginTop: '8px' } }, 'The AI can also search and request files itself with the assets, asset and assetfetch tools, so you rarely need to pick by hand.'));
    out.push(sec);
  }
  if (S.log.length) out.push(h('div.section', h('h3', 'Log'), h('pre.small', { style: { maxHeight: '140px' } }, S.log.slice(-25).join('\n'))));
  return out;
}
