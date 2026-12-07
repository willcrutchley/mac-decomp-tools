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
ok(!!find('.ws') && /Set up the engine|Load the game binary/.test(find('.ws').textContent), 'workspace opens on Home (setup prompt with no engine)');
for (const label of ['Agent activity']) {}
for (const [label, re] of [['Code', /Code|Set up the engine|Load the game binary/], ['Types', /Documented[\s\S]*Classes[\s\S]*ECS/], ['Agents', /Agents[\s\S]*Lead[\s\S]*Add an agent/], ['More', /Explore[\s\S]*Search everything[\s\S]*Settings/]]) {
  find('.bnav button', new RegExp(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(re.test(find('.ws').textContent), 'section ' + label);
}
for (const label of ['Network', 'Keep running', 'Status on the lock screen', 'Device checks', 'Tool wishes', 'Search everything', 'Formats', 'Game data', 'GUI layouts', 'Render', 'Assets', 'Console commands', 'Strings', 'Audio events', 'HTTP endpoints', 'Knowledge', 'Headers', 'Settings']) {
  find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100));
  [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(/‹ More/.test(find('.ws').textContent) && !/hit an error/.test(find('.ws').textContent), 'More → ' + label);
}
// agents: add one, open its page, open Tasks
find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /\+ Network/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Network[\s\S]*(starting|not open)/.test(find('.ws').textContent), 'adding an agent lists it');
ok(!w.document.querySelector('iframe'), 'no frames: its chat runs in the background');
[...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-card.tight')]).find((c) => /^Network/.test(c.textContent.trim()))?.click(); await new Promise((r) => setTimeout(r, 200));
ok(['Its part', 'Holding', 'Start its chat here', 'Use this chat'].every((x) => find('.ws').textContent.includes(x)), 'agent page, with starting its chat here or using a pasted chat');
find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 100)); find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /^Tasks/)?.click(); await new Promise((r) => setTimeout(r, 200));
ok(/Tasks[\s\S]*Needs you/.test(find('.ws').textContent), 'tasks page');
// the Agents screen: allowance, request log, Start over
find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 200));
ok(/What the agents asked Arena[\s\S]*Copy diagnostics[\s\S]*Start over[\s\S]*Hard reset/.test(find('.ws').textContent), 'Agents screen: request log, diagnostics and start over');
// reset: armed by the first tap, done by the second
find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100));
[...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith('Settings'))?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /^Reset agent work$/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!!find('.ws button', /Tap again to remove it all/), 'reset asks for a second tap');
find('.ws button', /Tap again to remove it all/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Agent work removed/.test(w.document.body.innerHTML + hosts().map((x) => x.shadowRoot.innerHTML).join('')), 'reset ran');
// the profiler: record, use the panel, stop, read the summary
const openMore = async (label) => { if (!find('.ws')) { find('button.launcher')?.click(); await new Promise((r) => setTimeout(r, 100)); } find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100)); find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100)); [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith(label))?.click(); await new Promise((r) => setTimeout(r, 200)); };
await openMore('Profiler');
ok(/Profiler[\s\S]*No recording yet/.test(find('.ws')?.textContent || ''), 'profiler screen');
find('.ws button', /^Record 30 s$/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!find('.ws') && /Recording/.test(find('button', /Recording/)?.textContent || ''), 'recording: panel closed, pill shown');
for (let i = 0; i < 3; i++) { find('button.launcher')?.click(); await new Promise((r) => setTimeout(r, 150)); find('.bnav button', /Types/)?.click(); await new Promise((r) => setTimeout(r, 150)); find('button.launcher')?.click(); }
{ const t = Date.now(); while (Date.now() - t < 200); } // a stall that is not ours
await new Promise((r) => setTimeout(r, 1200));
find('button', /Recording .* Stop/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!find('button', /Recording .* Stop/), 'pill gone after stop');
await openMore('Profiler');
const pt = find('.ws')?.textContent || '';
ok(/Last recording[\s\S]*Stalls of 100 ms[\s\S]*Where our time went[\s\S]*sheet types/.test(pt), 'profiler summary lists the sheet draws');
ok(/Worst stalls[\s\S]*not us/.test(pt), 'the busy loop shows as a stall that was not us');
ok(/Counts[\s\S]*dom nodes built/.test(pt), 'counts');
ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
process.exit(process.exitCode || 0);
