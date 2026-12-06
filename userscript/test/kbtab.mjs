// Smoke test: the Knowledge tab renders overview, lists, a type page with its ruler, a page with links, and activity.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement });
const { knowledgeTab } = await import('../src/kbtab.js');
const { KB, memoryBackend } = await import('../src/kb/store.js');
const kb = new KB(memoryBackend()); await kb.load();
await kb.put({ kind: 'type', name: 'SolidView', image: 'boundless', data: { lang: 'objc', kind: 'class', size: 176, bases: [{ name: 'NSView' }], fields: [{ off: 152, size: 1, type: 'BOOL', name: 'hovering' }, { off: 160, size: 8, type: 'NSColor *', name: 'background' }] }, evidence: [{ type: 'objc', ref: '_OBJC_CLASS_$_SolidView' }] }, { by: 'import' });
await kb.put({ kind: 'page', name: 'launcher', data: { text: 'The launcher draws [[type:SolidView]] buttons.' }, evidence: [{ type: 'link', ref: 'SolidView' }] }, { by: 'agent' });
let root = null; const ctx = { kb, toast: () => {}, redraw: () => { root = knowledgeTab(ctx); } };
const text = () => root.filter(Boolean).map((e) => e.textContent).join(' | ');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const click = (re) => { const all = root.filter(Boolean).flatMap((e) => [e, ...e.querySelectorAll('button,a,div')]); const b = all.find((x) => (x.tagName === 'BUTTON' || x.tagName === 'A') && re.test(x.textContent)); if (!b) throw new Error('no button ' + re); b.click(); };
ctx.redraw();
ok(/2 entries/.test(text()) && /created page:launcher/.test(text()) && /Export as zip/.test(text()), 'overview');
click(/^Types 1/); ok(/SolidView/.test(text()), 'list by kind');
const item = root.filter(Boolean).flatMap((e) => [...e.querySelectorAll('button.item')])[0]; item.click();
ok(/Layout · 176 bytes · Objective-C/.test(text()) && /inherited from NSView/.test(text()) && /hovering/.test(text()) && /← launcher/.test(text()), 'type page with ruler and backlink');
click(/← launcher/); ok(/draws/.test(text()) && /SolidView/.test(text()), 'page with links');
click(/Overview/); click(/^Revert$/); await new Promise((r) => setTimeout(r, 20)); ok(!kb.getKind('page', 'launcher'), 'revert from activity');
click(/All changes/); ok(/reverted/.test(text()), 'activity list');
// ECS matrix and message views
await kb.put({ kind: 'component', name: 'Position', data: { networked: true, systems: ['MoveSystem'] }, evidence: [{ type: 'fn', ref: 'x' }] }, { by: 'import' });
await kb.put({ kind: 'system', name: 'MoveSystem', data: { uses: ['Position'], writes: ['Position'] }, evidence: [{ type: 'fn', ref: 'y' }] }, { by: 'import' });
await kb.put({ kind: 'message', name: 'HANDSHAKE', data: { direction: 'both' }, evidence: [{ type: 'fn', ref: 'z' }] }, { by: 'import' });
click(/Overview/); click(/ECS: systems/); ok(/1 systems/.test(text()) && /Move/.test(text()) && /Position/.test(text()), 'ECS matrix');
click(/Overview/); click(/^Network messages$/); ok(/HANDSHAKE/.test(text()) && /both ways/.test(text()), 'message catalogue');
// a format page parses a sample and draws the hex overlay
const fs = await import('node:fs');
const code = fs.readFileSync(process.env.KSC || '/tmp/ks/node_modules/kaitai-struct-compiler/kaitai-struct-compiler.js', 'utf8');
ctx.kaitai = { fetchText: async () => code };
ctx.getAsset = async (p) => ({ f: { name: p }, b: new Uint8Array([0x56, 0x5a, 1, 0, 2, 0x68, 0x69, 0xee]) });
await kb.put({ kind: 'format', name: 'hdr', data: { ksy: 'meta: {id: hdr, endian: le}\nseq:\n  - {id: magic, contents: [0x56, 0x5a]}\n  - {id: count, type: u2}\n  - {id: items, type: item, repeat: expr, repeat-expr: count}\ntypes:\n  item:\n    seq:\n      - {id: len, type: u1}\n      - {id: name, type: str, size: len, encoding: ascii}\n', samples: ['assets/x.bin'] }, evidence: [{ type: 'compile', ref: 'hdr' }] }, { by: 'agent' });
click(/Overview/); click(/^Data formats 1/); root.filter(Boolean).flatMap((e) => [...e.querySelectorAll('button.item')])[0].click();
click(/^x\.bin$/); await new Promise((r) => setTimeout(r, 1500));
ok(/Parsed · 88% of 8 bytes covered/.test(text()) && /000000/.test(text()) && /name = "hi"/.test(text()), 'format page: parse tree and hex overlay');
