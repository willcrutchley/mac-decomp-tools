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
for (const [label, re] of [['Code', /Code|Set up the engine|Load the game binary/], ['Types', /Documented[\s\S]*Classes[\s\S]*ECS/], ['Agents', /Agents[\s\S]*Lead[\s\S]*Add an agent/], ['More', /Explore[\s\S]*Search everything[\s\S]*Settings/]]) {
  find('.bnav button', new RegExp(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(re.test(find('.ws').textContent), 'section ' + label);
}
for (const label of ['Network', 'Keep running', 'Status on the lock screen', 'Device checks', 'Tool wishes', 'Search everything', 'Formats', 'Game data', 'GUI layouts', 'Render', 'Assets', 'Console commands', 'Strings', 'Audio events', 'HTTP endpoints', 'Knowledge', 'Headers', 'Settings']) {
  find('.bnav button', /More/)?.click(); await new Promise((r) => setTimeout(r, 100));
  [...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-list > button')]).find((b) => b.textContent.startsWith(label))?.click(); await new Promise((r) => setTimeout(r, 200));
  ok(/‹ Back/.test(find('.ws').textContent) && !/hit an error/.test(find('.ws').textContent), 'More → ' + label);
}
// agents: add one, open its page, open Tasks
find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /Use frames instead/)?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /\+ Network/)?.click(); await new Promise((r) => setTimeout(r, 400));
ok(/Network[\s\S]*(starting|not open)/.test(find('.ws').textContent), 'adding an agent lists it');
ok(!!w.document.querySelector('[data-dc-host=frames] iframe'), 'its chat opens in a frame');
[...hosts()].flatMap((hst) => [...hst.shadowRoot.querySelectorAll('.ws .x-card.tight')]).find((c) => /^Network/.test(c.textContent.trim()))?.click(); await new Promise((r) => setTimeout(r, 200));
ok(/Its part[\s\S]*Holding/.test(find('.ws').textContent), 'agent page');
find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 100)); find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 200));
find('.ws button', /^Tasks/)?.click(); await new Promise((r) => setTimeout(r, 200));
ok(/Tasks[\s\S]*Needs you/.test(find('.ws').textContent), 'tasks page');
// the frame protocol: hello → role with the brief; status; notes
{
  const f = w.document.querySelector('[data-dc-host=frames] iframe'); const fw = f.contentWindow; const got = [];
  fw.postMessage = (m) => got.push(m);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data, origin: 'https://arena.ai', source: fw }));
  send({ dc: 'hello', path: '/' }); await new Promise((r) => setTimeout(r, 100));
  ok(!got.some((m) => m.dc === 'role') && got.some((m) => m.dc === 'waiting'), 'a frame waits for its part until the binary is loaded');
  send({ dc: 'status', state: 'thinking', current: 'disasm Foo', round: 3, path: '/c/abcdef123' }); await new Promise((r) => setTimeout(r, 100));
  find('.bnav button', /Agents/)?.click(); await new Promise((r) => setTimeout(r, 700));
  ok(/thinking[\s\S]*disasm Foo/.test(find('.ws').textContent), 'its status shows on the Agents screen');
  send({ dc: 'run', rid: 7, cmd: { tool: 'agents', args: '' } }); await new Promise((r) => setTimeout(r, 200));
  ok(got.some((m) => m.dc === 'reply' && m.rid === 7), 'a command from the frame gets a reply');
  send({ dc: 'inbox', rid: 8 }); await new Promise((r) => setTimeout(r, 100));
  ok(got.some((m) => m.dc === 'reply' && m.rid === 8), 'its notes can be collected');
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
