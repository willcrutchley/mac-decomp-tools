// Smoke test: the whole userscript in jsdom on an arena.ai page; open the workspace and visit every section.
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM('<!doctype html><body><main></main></body>', { url: 'https://arena.ai/c/test', pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
w.indexedDB = globalThis.indexedDB; w.IDBKeyRange = globalThis.IDBKeyRange;
w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const errors = []; w.addEventListener('error', (e) => errors.push(e.message)); w.console.error = (...a) => errors.push(a.join(' '));
w.eval(fs.readFileSync('dist/mac-decomp.user.js', 'utf8'));
await new Promise((r) => setTimeout(r, 1500));
const hosts = () => [...w.document.querySelectorAll('*')].filter((e) => e.shadowRoot);
const find = (sel, re) => { for (const hst of hosts()) for (const el of hst.shadowRoot.querySelectorAll(sel)) if (!re || re.test(el.textContent)) return el; return null; };
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const launcher = find('button.launcher'); ok(!!launcher, 'launcher button'); launcher?.click();
await new Promise((r) => setTimeout(r, 300));
ok(!!find('.ws') && /Set up the engine|Load the game binary/.test(find('.ws').textContent), 'workspace opens on Home (setup prompt with no engine)');
for (const label of ['Agent activity']) {}
for (const [label, re] of [['Code', /Code|Set up the engine|Load the game binary/], ['Types', /Documented[\s\S]*Classes[\s\S]*ECS/], ['Network', /Messages[\s\S]*Flows[\s\S]*States/], ['More', /Explore[\s\S]*Search everything[\s\S]*Settings/]]) {
  find('.bnav button', new RegExp(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(re.test(find('.ws').textContent), 'section ' + label);
}
for (const label of ['Search everything', 'Formats', 'Game data', 'GUI layouts', 'Render', 'Assets', 'Console commands', 'Strings', 'Audio events', 'HTTP endpoints', 'Knowledge', 'Headers', 'Settings']) {
  find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100));
  [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(/‹ Back/.test(find('.ws').textContent) && !/hit an error/.test(find('.ws').textContent), 'More → ' + label);
}
// reset: armed by the first tap, done by the second
find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100));
[...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith('Settings'))?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /^Reset agent work$/)?.click(); await new Promise((r) => setTimeout(r, 100));
ok(!!find('.ws button', /Tap again to remove it all/), 'reset asks for a second tap');
find('.ws button', /Tap again to remove it all/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Agent work removed/.test(w.document.body.innerHTML + hosts().map((x) => x.shadowRoot.innerHTML).join('')), 'reset ran');
ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
process.exit(process.exitCode || 0);
