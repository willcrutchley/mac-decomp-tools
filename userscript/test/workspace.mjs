// Smoke test: the whole userscript in jsdom on an arena.ai page; open the workspace and visit every section.
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM('<!doctype html><body><main></main></body>', { url: 'https://arena.ai/c/test', pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
w.indexedDB = globalThis.indexedDB; w.IDBKeyRange = globalThis.IDBKeyRange;
w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const errors = []; w.addEventListener('error', (e) => errors.push(e.message)); w.console.error = (...a) => errors.push(a.join(' '));
Object.assign(w, { TextDecoder, TextEncoder });
w.eval(fs.readFileSync('dist/mac-decomp.user.js', 'utf8'));
await new Promise((r) => setTimeout(r, 1500));
const hosts = () => [...w.document.querySelectorAll('*')].filter((e) => e.shadowRoot);
const find = (sel, re) => { for (const hst of hosts()) for (const el of hst.shadowRoot.querySelectorAll(sel)) if (!re || re.test(el.textContent)) return el; return null; };
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const launcher = find('button.launcher'); ok(!!launcher, 'launcher button'); launcher?.click();
await new Promise((r) => setTimeout(r, 300));
ok(!!find('.wb') && /Trace[\s\S]*Now[\s\S]*Rounds/.test(find('.wb').textContent), 'workspace opens on Trace');
const tab = async (label) => { if (!find('.wb')) { find('button.launcher')?.click(); await new Promise((r) => setTimeout(r, 100)); } find('nav.wtabs button', new RegExp(label))?.click(); await new Promise((r) => setTimeout(r, 150)); };
for (const [label, re] of [['Explore', /Explore[\s\S]*(Load the binary|Where the agents looked)/], ['Progress', /Load the binary/], ['Library', /Library[\s\S]*Conflicts[\s\S]*Proposed by the harness[\s\S]*Open questions/], ['History', /History[\s\S]*Rounds[\s\S]*No rounds yet/], ['Trace', /Rounds[\s\S]*Tracks/]]) {
  await tab(label); ok(re.test(find('.wb').textContent) && !/hit an error/.test(find('.wb').textContent), 'place ' + label);
}
// Library › More › Settings, and every Settings row that opens a page opens it, with Back
await tab('Library'); find('.wb .lens button', /^More$/)?.click(); await new Promise((r) => setTimeout(r, 150));
ok(/Export to this device/.test(find('.wb').textContent), 'Library › More: the private export');
const toSettings = async () => { await tab('Library'); await tab('Library'); find('.wb .lens button', /^More$/)?.click(); await new Promise((r) => setTimeout(r, 100)); find('.wb button.wrow', /^Settings/)?.click(); await new Promise((r) => setTimeout(r, 150)); };
await toSettings(); ok(/Settings[\s\S]*Target[\s\S]*Agent loop[\s\S]*Harness[\s\S]*Keep running[\s\S]*Game files[\s\S]*Knowledge/.test(find('.wb').textContent), 'Settings, with the harness group');
const setRow = async (label) => { await toSettings(); [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.wb .vgroup button.vrow')]).find((b) => b.textContent.startsWith(label))?.click(); await new Promise((r) => setTimeout(r, 200)); };
for (const label of ['No binary', 'Other binaries', 'Engine', 'Lock screen status', 'What this phone allows', 'Several agents', 'Steam', 'On this phone', 'Export', 'Headers', 'Diagnostics']) {
  await setRow(label);
  ok(!!find('.wb header.top .back') && !/hit an error/.test(find('.wb').textContent), 'Settings → ' + label);
}
// a toggle flips the setting
await toSettings();
const tog = () => [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.wb .vgroup .vtog')])[0];
const was = tog()?.classList.contains('on'); tog()?.click(); await new Promise((r) => setTimeout(r, 100));
ok(tog()?.classList.contains('on') === !was, 'Settings toggle flips'); tog()?.click(); await new Promise((r) => setTimeout(r, 100));
// agents: add one, open its page, open Tasks
await setRow('Several agents');
find('.wb button', /\+ Network/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Network[\s\S]*(starting|not open)/.test(find('.wb').textContent), 'adding an agent lists it');
ok(!w.document.querySelector('iframe'), 'no frames: its chat runs in the background');
[...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.wb .x-card.tight')]).find((c) => /^Network/.test(c.textContent.trim()))?.click(); await new Promise((r) => setTimeout(r, 200));
ok(['Its part', 'Holding', 'Start its chat here', 'Use this chat'].every((x) => find('.wb').textContent.includes(x)), 'agent page, with starting its chat here or using a pasted chat');
await setRow('Several agents');
find('.wb button', /^Tasks/)?.click(); await new Promise((r) => setTimeout(r, 200));
ok(/Tasks[\s\S]*Needs you/.test(find('.wb').textContent), 'tasks page');
await setRow('Several agents');
ok(/What the agents asked Arena[\s\S]*Copy diagnostics[\s\S]*Start over[\s\S]*Hard reset/.test(find('.wb').textContent), 'Agents screen: request log, diagnostics and start over');
// reset: armed by the first tap, done by the second
await setRow('Reset the store');
find('.wb button', /^Reset agent work$/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!!find('.wb button', /Tap again to remove it all/), 'reset asks for a second tap');
find('.wb button', /Tap again to remove it all/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Agent work removed/.test(w.document.body.innerHTML + hosts().map((x) => x.shadowRoot.innerHTML).join('')), 'reset ran');
// the profiler: record, use the panel, stop, read the summary
await setRow('Diagnostics');
ok(/Profiler[\s\S]*No recording yet/.test(find('.wb')?.textContent || ''), 'profiler screen');
find('.wb button', /^Record 30 s$/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!find('.wb') && /Recording/.test(find('button', /Recording/)?.textContent || ''), 'recording: panel closed, pill shown');
for (let i = 0; i < 3; i++) { find('button.launcher')?.click(); await new Promise((r) => setTimeout(r, 150)); find('nav.wtabs button', /Explore/)?.click(); await new Promise((r) => setTimeout(r, 150)); find('button.launcher')?.click(); }
{ const t = Date.now(); while (Date.now() - t < 200); } // a stall that is not ours
await new Promise((r) => setTimeout(r, 1200));
find('button', /Recording .* Stop/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!find('button', /Recording .* Stop/), 'pill gone after stop');
await setRow('Diagnostics');
const pt = find('.wb')?.textContent || '';
ok(/Last recording[\s\S]*Stalls of 100 ms[\s\S]*Where our time went[\s\S]*sheet explore/.test(pt), 'profiler summary lists the sheet draws');
ok(/Worst stalls[\s\S]*not us/.test(pt), 'the busy loop shows as a stall that was not us');
ok(/Counts[\s\S]*dom nodes built/.test(pt), 'counts');
ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
process.exit(process.exitCode || 0);
