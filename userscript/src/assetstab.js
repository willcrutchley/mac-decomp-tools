// DC → Assets: sign in to Steam, pick app / branch / depot / manifest, list files, download code first, then anything on request.
import { makeZip } from './zip.js';
import { h } from './ui.js';
import * as SS from './steam/session.js';
import { isDir } from './steam/manifest.js';
import { depotLabel } from './steam/client.js';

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
      h('div', { style: { margin: '8px 0 4px' } }, h('input', { type: 'text', placeholder: 'Steam account name', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, autocomplete: 'username', value: ui.user, oninput: (e) => { ui.user = e.target.value; } })),
      h('div', h('input', { type: ui.show ? 'text' : 'password', placeholder: 'Password', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, autocomplete: 'current-password', value: ui.pass, oninput: (e) => { ui.pass = e.target.value; } })),
      h('label.switch', h('input', { type: 'checkbox', checked: !!ui.show, onchange: (e) => { ui.show = e.target.checked; redraw(); } }), h('span.small', 'Show what I typed (to check it)')),
      h('div.row', { style: { marginTop: '8px' } }, h('button.primary', { disabled: busy, onclick: () => {
        const u = ui.user.trim(), p = ui.pass;
        if (!u || !p) return toast('Enter your Steam account name and password first.');
        ui.pass = '';
        bg(SS.signIn(u, p, (g) => new Promise((resolve) => { S.guard = { ...g, resolve }; redraw(); })), toast).finally(() => { S.guard = null; redraw(); });
      } }, 'Sign in')),
      h('div.small.muted', { style: { marginTop: '6px' } }, 'Your password is sent only to Steam, encrypted with Steam’s own key, and never saved. After sign-in the device keeps a Steam login token (not the password) so it can reconnect; “Forget” deletes it. A throwaway account that owns the game is safest.'));
  }
  acct.append(h('div.row', { style: { marginTop: '8px' } }, h('button.small', { disabled: busy, onclick: () => { S.diag = []; redraw(); bg(SS.testConnection().then(redraw), toast); } }, 'Test connection to Steam')));
  if (S.diag && S.diag.length) acct.append(h('div.small', { style: { marginTop: '6px' } }, S.diag.map((s) => h('div', { style: { color: s.ok ? 'var(--ok)' : 'var(--bad)' } }, (s.ok ? '✓ ' : '✗ ') + s.msg))));
  out.push(acct);

  // ---- depot keys and app info come from the helper on steamcommunity.com
  const g = h('div.section', h('h3', 'Game'));
  g.append(h('div.card',
    h('div.small', S.app ? `${S.app.name || 'App ' + S.app.appId}: ${S.app.depots.length} depots, ${Object.keys(S.keys).filter((k) => S.keys[k]).length} keys` + (S.bridgeAt ? ` (from the Steam tab, ${new Date(S.bridgeAt).toLocaleString('en-GB')})` : '') : 'Depot keys come from Steam itself, which only hands them out to its own websites. Open the Steam tab, sign in there and tap “Get keys and app info”; they appear here automatically.'),
    h('div.row', { style: { marginTop: '8px' } }, h('button.primary', { onclick: () => SS.openSteamTab() }, 'Open the Steam tab'), h('button.small', { onclick: () => SS.importBridge().then(redraw) }, 'Check for keys now'))));
  if (S.app) g.append(h('div.small.muted', { style: { margin: '8px 0 4px' } }, 'Tap a depot to use it:'),
    h('div', S.app.depots.map((d) => { const m = d.manifests[S.branch] || Object.values(d.manifests)[0]; return h('button.small' + (d.id === S.depotId ? '.primary' : ''), { style: { margin: '0 6px 6px 0' }, onclick: () => { SS.setTarget({ depotId: d.id, manifestId: m ? m.gid : S.manifestId }); redraw(); } }, `${depotLabel(d)} · ${d.id}${S.keys[d.id] ? ' 🔑' : ''}`); })));
  const num = (v, fn) => (e) => { fn(e.target.value.trim()); };
  g.append(
    h('div.row', h('label.small.muted', { style: { width: '84px' } }, 'App ID'), h('input', { type: 'text', inputmode: 'numeric', value: String(S.appId), onchange: num(0, (v) => { SS.setTarget({ appId: parseInt(v, 10) || SS.DEFAULT_APP }); redraw(); }) })),
    h('div.row', { style: { marginTop: '6px' } }, h('label.small.muted', { style: { width: '84px' } }, 'Depot ID'), h('input', { type: 'text', inputmode: 'numeric', placeholder: 'e.g. 324512', value: S.depotId ? String(S.depotId) : '', onchange: num(0, (v) => { SS.setTarget({ depotId: parseInt(v, 10) || 0 }); redraw(); }) })),
    h('div.row', { style: { marginTop: '6px' } }, h('label.small.muted', { style: { width: '84px' } }, 'Manifest ID'), h('input', { type: 'text', inputmode: 'numeric', placeholder: 'from SteamDB → depot → manifests', value: S.manifestId, onchange: num(0, (v) => { SS.setTarget({ manifestId: v }); redraw(); }) })),
    h('div.row', { style: { marginTop: '6px' } }, h('label.small.muted', { style: { width: '84px' } }, 'Branch'), h('input', { type: 'text', value: S.branch, onchange: num(0, (v) => { SS.setTarget({ branch: v || 'public' }); redraw(); }) })),
    h('div.row', { style: { marginTop: '6px' } }, h('label.small.muted', { style: { width: '84px' } }, 'Depot key'), h('input', { type: 'text', autocapitalize: 'none', placeholder: '64 hex characters', value: S.keys[S.depotId] || '', onchange: num(0, (v) => { if (S.depotId) SS.setKey(S.depotId, v).then(redraw); }) })),
    h('div.small.muted', { style: { marginTop: '6px' } }, 'An older build: paste its manifest ID from SteamDB (depot → Manifests).'),
    h('div.row', { style: { marginTop: '8px' } }, h('button.primary', { disabled: busy || !S.depotId || !S.manifestId || !(S.keys[S.depotId] || '').trim() || !(S.remembered || S.signedIn), onclick: () => bg(SS.fetchManifest().then(redraw), toast) }, S.manifest && S.manifest.id === S.manifestId ? 'Open file list' : 'Fetch file list'),
      S.manifest ? h('button.small', { disabled: busy, onclick: () => bg(SS.fetchManifest({ force: true }).then(redraw), toast) }, 'Refresh from Steam') : null));
  out.push(g);

  // ---- progress / errors
  if (S.busy) out.push(h('div.section', h('div.small.muted', S.busy + (S.progress ? ' ' + S.progress.label : '') + (S.queued ? ` · ${S.queued} more waiting` : '')), S.progress ? h('div.bar', h('i', { style: { width: Math.round(S.progress.f * 100) + '%' } })) : null));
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
        macho ? h('button.small.primary', { onclick: async () => { const b = await SS.readFile(f.name); if (b) useBinary(f.name.split('/').pop(), b); } }, 'Use as main binary') : null,
        macho ? h('button.small', { onclick: async () => { const b = await SS.readFile(f.name); if (b) ctx.addImage(f.name.split('/').pop(), b); } }, 'Add as extra binary') : null,
        have ? h('button.small', { onclick: () => saveToPhone(f.name, toast) }, 'Save to phone') : null,
        have ? h('button.small.ghost', { onclick: () => SS.deleteFile(f.name).then(redraw) }, 'Delete') : null)));
    }
    sec.append(list);
    if (hits.length > ui.limit) sec.append(h('button.small', { style: { marginTop: '6px' }, onclick: () => { ui.limit += 120; redraw(); } }, `Show more (${hits.length - ui.limit} left)`));
    if (!hits.length) sec.append(h('div.small.muted', ui.query ? 'No paths match.' : 'No files.'));
    // hand-over: what to attach to a chat when someone (or an agent in another session) needs real game files
    const share = h('div.section', h('h3', 'Hand-over bundle'),
      h('div.small.muted', 'To give files to someone else: first save the file list (small), they pick what they need, then zip the matching files here.'),
      h('div.row', { style: { margin: '8px 0' } },
        h('button.small', { onclick: () => saveBlob('file-list.txt', new TextEncoder().encode(files.map((f) => `${f.size}\t${f.name}`).join('\n')), toast) }, `Save the file list (${files.length.toLocaleString()} paths)`),
        h('button.small.primary', { disabled: busy || !re || !hits.length, onclick: () => bg(zipHits(hits, ctx), toast) }, re && hits.length ? `Zip the ${hits.length} files matching the search (${mb(hits.reduce((a, f) => a + f.size, 0))})` : 'Zip the files matching the search')),
      ui.zip ? h('div.card', h('div.small', ui.zip.msg), ui.zip.file ? h('div.row', { style: { marginTop: '6px' } }, h('button.primary', { onclick: () => shareFile(ui.zip.file, toast) }, 'Share the zip')) : null) : null,
      h('div.small.muted', 'Missing files are downloaded first. Limit 250 MB per zip; narrow the search if it is bigger.'));
    out.push(share);
    sec.append(h('div.small.muted', { style: { marginTop: '8px' } }, 'The AI can also search and request files itself with the assets, asset and assetfetch tools, so you rarely need to pick by hand.'));
    out.push(sec);
  }
  if (S.log.length) out.push(h('div.section', h('h3', 'Log'), h('pre.small', { style: { maxHeight: '140px' } }, S.log.slice(-25).join('\n'))));
  return out;
}

const ZIP_CAP = 250e6;
// The zip is built in steps with visible progress, then handed over by a separate button: iOS only opens the share sheet
// from a tap, and a tap that started a long download is long gone by the time the zip is ready.
async function zipHits(hits, ctx) {
  const { toast, redraw } = ctx;
  const say = (msg, file = null) => { ui.zip = { msg, file }; redraw(); };
  const total = hits.reduce((a, f) => a + f.size, 0);
  if (total > ZIP_CAP) { say(`That is ${mb(total)}; narrow the search below 250 MB.`); return; }
  say('Starting…');
  const todo = hits.filter((f) => !S.have[f.name]);
  if (todo.length) {
    say(`Downloading ${todo.length} files from Steam (${mb(todo.reduce((a, f) => a + f.size, 0))})…`);
    const r = await SS.downloadFiles(todo.map((f) => f.name));
    if (r.failed.length) { say(`${r.failed.length} files failed: ${r.failed[0]}`); return; }
  }
  const entries = [];
  for (let i = 0; i < hits.length; i++) {
    if (i % 20 === 0) { say(`Reading files ${i} of ${hits.length}…`); await new Promise((r) => setTimeout(r, 0)); }
    const b = await SS.readFile(hits[i].name); if (b) entries.push({ name: hits[i].name, bytes: b });
  }
  if (!entries.length) { say('Nothing could be read from the device storage.'); return; }
  say(`Packing ${entries.length} files…`); await new Promise((r) => setTimeout(r, 0));
  const bytes = makeZip(entries); const name = `game-files-${entries.length}.zip`;
  say(`Ready: ${name} (${mb(bytes.length)}, ${entries.length} of ${hits.length} files).`, new File([bytes], name, { type: 'application/zip' }));
  toast('The zip is ready: tap Share the zip.');
}
async function shareFile(file, toast) { // called straight from a tap
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: file.name }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); toast('Saved as ' + file.name + ' (check Downloads in the Files app)');
}
async function saveBlob(name, bytes, toast, type = 'application/octet-stream') { return shareFile(new File([bytes], name, { type }), toast); }

// The downloaded files live in the script's own storage; this hands one to the phone (share sheet → Save to Files, or a normal download).
async function saveToPhone(path, toast) {
  const bytes = await SS.readFile(path);
  if (!bytes) { toast('That file is not stored here.'); return; }
  const name = path.split('/').pop() || 'file';
  const file = new File([bytes], name, { type: 'application/octet-stream' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Saved as ' + name + ' (check Downloads in the Files app)');
}
