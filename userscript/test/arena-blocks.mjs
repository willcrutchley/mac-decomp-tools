// node test/arena-blocks.mjs <arena page capture .html>  (run where jsdom is installed; the capture is not committed)
// The AI's reply has a "Thought for 12s" toggle next to its text: its dc block must still count as the AI's.
import { JSDOM } from 'jsdom'; import fs from 'node:fs';
const html = fs.readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM(html, { url: 'https://arena.ai/c/x', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });
dom.window.HTMLElement.prototype.getClientRects = function () { return [{}]; };
const d = dom.window.document;
const msgs = [...d.querySelectorAll('[data-agent-transcript-message]')].filter((m) => !m.querySelector('[data-user-message-layout]'));
const last = msgs[msgs.length - 1];
const box = last.querySelector('pre').closest('.flex.flex-col.gap-2') || last.querySelector('pre').parentElement.parentElement;
const btn = d.createElement('button'); btn.setAttribute('aria-expanded', 'false'); btn.textContent = 'Thought for 12s'; box.prepend(btn);
const prose = d.createElement('div'); prose.innerHTML = '<p>I\'ll start by getting oriented.</p><pre><code class="language-dc">info\nstatus\ntodo</code></pre>'; box.append(prose);
const A = await import('../src/arena.js');
const { isDcBlock } = await import('../src/protocol.js');
const blocks = A.codeBlocks().filter((b) => isDcBlock(b.text, b.lang));
const found = blocks.some((b) => /^info\nstatus\ntodo/.test(b.text));
console.log(found ? 'ok   dc block in a reply with a thinking toggle is the AI\'s' : 'FAIL block not found', blocks.length);
