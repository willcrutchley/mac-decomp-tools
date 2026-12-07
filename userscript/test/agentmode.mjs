// ensureAgentMode against a mock of Arena's Radix Mode select (Chat / Agent).
import { JSDOM } from 'jsdom';
const dom = new JSDOM(`<!doctype html><body><div><button aria-label="Mode"><span><p>Chat</p></span></button><select aria-hidden="true"><option value="chat" selected>Chat</option><option value="work">Agent</option></select></div></body>`, { url: 'https://arena.ai/' });
const w = dom.window; Object.assign(globalThis, { document: w.document, PointerEvent: w.MouseEvent, MouseEvent: w.MouseEvent, Event: w.Event, KeyboardEvent: w.KeyboardEvent, HTMLSelectElement: w.HTMLSelectElement, location: w.location, getComputedStyle: w.getComputedStyle });
const btn = w.document.querySelector('button');
btn.addEventListener('pointerdown', () => { if (w.document.querySelector('[role=option]')) return; const l = w.document.createElement('div'); l.innerHTML = '<div role="option">ChatCompare and test</div><div role="option">AgentLet agents get work done</div>'; w.document.body.append(l);
  l.querySelectorAll('[role=option]')[1].addEventListener('click', () => { btn.querySelector('p').textContent = 'Agent'; l.remove(); }); });
const A = await import('../src/arena.js');
const ok = await A.ensureAgentMode(4000);
console.log(ok && A.arenaMode() === 'Agent' ? 'ok   switched to Agent' : 'FAIL ' + A.arenaMode());
process.exit(ok ? 0 : 1);
