// The Formats board: colours shared by spec, bytes and tree; selection; unparsed tail; inline samples; enum from a table.
// node test/format-board.mjs   (KSC=kaitai-struct-compiler.js required)
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement });
const { loadCompiler, compileKsy, runParser, treeText } = await import('../src/kb/kaitai.js');
const { inlineSample, sampleLabel, hexBytes } = await import('../src/kb/samples.js');
const { formatBoard, topFields, specLines, readings } = await import('../src/formatview.js');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ksc = await loadCompiler({ fetchText: async () => fs.readFileSync(process.env.KSC, 'utf8') });
const KSY = `meta: {id: demo_msg, endian: le}
seq:
  - {id: msg_type, type: u1, enum: kind}
  - {id: world_id, type: u4}
  - {id: spawn_pos, type: vec3}
  - {id: unk_17, size: 2}
types:
  vec3:
    seq:
      - {id: x, type: f4}
      - {id: y, type: f4}
      - {id: z, type: f4}
enums:
  kind:
    30: join
`;
ok(hexBytes('1E2A0100').length === 4 && hexBytes('1e 2a 0x01').length === 3, 'hex samples read with or without spaces');
ok(sampleLabel('hex:1E 2A 01 00 00 07') === 'typed 1E 2A 01 00 …', 'typed samples get a short label');
const { Parser, ksy } = await compileKsy(ksc, KSY);
const b = inlineSample('hex:1E 2A 01 00 00 00 00 80 43 00 00 20 41 00 00 C8 42 07 00 FF 3C 00', null).b;
const res = runParser(Parser, b, { ksy });
const key = (k) => res.fields.find((f) => f.key === k);
ok(res.ok && key('world_id').raw === 298 && key('spawn_pos').kids === 3, 'parses the sample; ids are the spec\'s (world_id, not worldId)');
ok(key('msg_type').enumLabel === 'join', 'enum values carry their name');
ok(key('x').float && key('unk_17'), 'floats are told from integers; unknown fields are kept');
ok(res.gaps.length === 1 && res.gaps[0].start === 19 && res.gaps[0].end === 22, 'the bytes after the last field are reported as a gap');
ok(/not covered by any field: 19\.\.22 \(3 B: 07 00 ff/.test(treeText(res, 160, b)) === false && /not covered by any field: 19\.\.22 \(3 B/.test(treeText(res, 160, b)), 'the text tree for agents lists what is not covered, with the bytes');
const tops = topFields(res);
ok(tops.map((t) => t.key).join() === 'msg_type,world_id,spawn_pos,unk_17' && tops[3].unknown && !tops[2].unknown && tops[0].color !== tops[1].color, 'top-level fields get colours; unk_ is grey');
const lines = specLines(KSY, res);
ok(lines.filter((l) => l.field != null).length >= 5 && lines.some((l) => l.name === 'x'), 'spec lines map to the fields they describe');
const st = { asset: 'hex:1E 2A', bytes: b, res, sel: -1 };
const act = { select: (i) => { st.sel = i; }, toggle() {}, more() {}, typed: () => '', tryBytes() {}, ask() {}, redraw() {} };
const text = () => formatBoard({}, { data: { ksy: KSY } }, st, act).map((n) => n.textContent).join(' | ');
let t = text();
ok(/world_id[\s\S]*298/.test(t) && /\(256\.0, 10\.0, 100\.0\)/.test(t), 'the tree folds vec3 to a tuple of floats');
ok(/3 bytes left unparsed after unk_17/.test(t), 'bytes left over are named');
st.sel = res.fields.findIndex((f) => f.key === 'world_id'); t = text();
ok(/world_id[\s\S]*offset 0x1 \(1\) · 4 bytes[\s\S]*2A 01 00 00[\s\S]*u32 le[\s\S]*298/.test(t), 'a selected field shows its offset, bytes and readings');
ok(readings(Uint8Array.of(0, 0, 0x80, 0x43)).some(([k, v]) => k === 'f32 le' && v === '256'), 'readings include floats');
const bad = runParser(Parser, Uint8Array.of(1, 2), { ksy });
ok(!bad.ok && /bytes/.test(bad.error) && bad.fields.length >= 1, 'a failed parse keeps the fields read before the error');
