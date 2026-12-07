import { JSDOM } from 'jsdom'; import fs from 'node:fs';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://arena.ai/agent/x', runScripts: 'outside-only' });
const w = dom.window;
const enc = new TextEncoder();
// a stream that sends a turn and then never closes (like Arena's)
w.fetch = async (url, o) => {
  const body = new ReadableStream({ start(c) {
    c.enqueue(enc.encode('event: batch\nid: 5,1,9\ndata: {"records":[{"seq_num":5,"body":"{\\"data\\":{\\"type\\":\\"start\\",\\"messageId\\":\\"m\\"}}"}]}\n\n'));
    if (/withend/.test(url)) setTimeout(() => c.enqueue(enc.encode('event: batch\nid: 6,1,9\ndata: {"records":[{"seq_num":6,"headers":[["trigger-control","turn-complete"]]}]}\n\n')), 200);
    o.signal?.addEventListener('abort', () => { try { c.error(new w.DOMException('aborted', 'AbortError')); } catch {} });
  } });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
w.Response = Response; w.ReadableStream = ReadableStream; w.TextDecoder = TextDecoder; w.AbortController = AbortController; w.Headers = Headers;
w.eval(fs.readFileSync(process.argv[2], 'utf8'));
const call = (op, args) => new Promise((res) => { const id = 'x' + Math.random(); w.document.addEventListener('dc-page-res', (e) => { const r = JSON.parse(e.detail); if (r.id === id) res(r); }); w.document.dispatchEvent(new w.CustomEvent('dc-page-req', { detail: JSON.stringify({ id, op, args }) })); });
let t = Date.now(); let r = await call('stream', { url: '/api/chat/a/events?withend', until: ['turn-complete'], maxMs: 5000 });
console.log(r.ok && r.result.ended === 'turn-complete' && Date.now() - t < 2000 ? 'ok   stops at turn-complete on a stream that never closes (' + (Date.now() - t) + ' ms)' : 'FAIL ' + JSON.stringify(r));
t = Date.now(); r = await call('stream', { url: '/api/chat/a/events', until: ['turn-complete'], maxMs: 1500 });
console.log(r.ok && r.result.ended === 'time' && r.result.text.includes('seq_num') && Date.now() - t < 3000 ? 'ok   gives up after its own time limit, keeping what arrived' : 'FAIL ' + JSON.stringify(r));
process.exit(0);
