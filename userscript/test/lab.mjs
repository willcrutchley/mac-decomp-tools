// The lab toolbox: structure score, frame and layout reports, IR naming, pass dumps, hill climbing (pure),
// then, with the binary and the compiler, the tools behind `look fn:X ir|frame|layout|passes` and
// `check … === ir` / `search=N`, round-tripped on a one-line function.
// node test/lab.mjs [boundless.dylib clang.wasm cxxfilt.wasm sysroot-dir]
import fs from 'node:fs';
import { diagnose } from '../../engine/src/diagnose.js';
import { shapeOf, structure, frameOf, frameReport, blocksOf, layoutReport, irFunction, irDefined, irNameAll, passDump, passNames, climb } from '../../engine/src/lab.js';

let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('FAIL', m); } else console.log('ok  ', m); };
const ins = (lines) => lines.map((text, k) => ({ off: k * 4, text, norm: text }));

// structure masks registers, frame offsets and branch targets
ok(shapeOf({ text: 'mov rax, [rbp-0x30]' }) === shapeOf({ text: 'mov rbx, [rbp-0x48]' }), 'shape masks registers and frame slots');
ok(shapeOf({ text: 'jne L+0x40' }) === shapeOf({ text: 'jne L+0x9c' }), 'shape masks branch targets');
ok(shapeOf({ text: 'call foo' }) !== shapeOf({ text: 'call bar' }), 'shape keeps call targets');
const A = ins(['push rbp', 'mov rbp, rsp', 'mov eax, [rdi+0x8]', 'ret']), B = ins(['push rbp', 'mov rbp, rsp', 'mov ecx, [rsi+0x8]', 'ret']);
ok(structure(A, B).ratio === 1 && structure(A, B).changed === 0, 'register-only difference scores 100% on structure');
ok(structure(A, ins(['push rbp', 'mov rbp, rsp', 'ret'])).ratio < 1, 'a missing instruction still shows');

// unity hint: the original calls a library template that yours inlined
{ const R = '__ZNSt3__16vectorIcNS_9allocatorIcEEE6resizeEm';
  const T = ins(['push rbp', 'call ' + R, 'ret']).map((i) => i.text.startsWith('call') ? { ...i, ref: { norm: R } } : i);
  const M = ins(['push rbp', 'call _memcpy', 'ret']).map((i) => i.text.startsWith('call') ? { ...i, ref: { norm: '_memcpy' } } : i);
  const d = diagnose(T, M, (n) => n === R ? 'std::__1::vector<char, std::__1::allocator<char> >::resize(unsigned long)' : n);
  ok(d.some((x) => x.kind === 'unity' && /stand-in/.test(x.say)), 'diagnose: an inlined library call suggests unity stand-ins');
  ok(!diagnose(M, T).some((x) => x.kind === 'unity'), 'diagnose: no unity hint when yours keeps the call'); }

// frame
const F1 = ins(['push rbp', 'mov rbp, rsp', 'push r15', 'push rbx', 'sub rsp, 0x28', 'mov [rbp-0x20], rdi', 'mov rax, [rbp-0x20]', 'mov [rbp-0x30], 1']);
const F2 = ins(['push rbp', 'mov rbp, rsp', 'push r15', 'push rbx', 'sub rsp, 0x18', 'mov [rbp-0x20], rdi', 'mov rax, [rbp-0x20]']);
const fa = frameOf(F1);
ok(fa.size === 0x28 && fa.saved.join() === 'r15,rbx' && fa.slots.length === 2 && fa.slots.find((s) => s.off === -0x20).uses === 2, 'frameOf: size, saved registers, slots and uses');
const fr = frameReport(F1, F2);
ok(!fr.same && /0x28, ours 0x18/.test(fr.text) && /-0x30 +original +1 +ours +- +←/.test(fr.text), 'frameReport: size difference and the extra slot');

// blocks and layout: the same two blocks in swapped order
const T = ins(['cmp edi, 0x1', 'je L+0x10', 'call foo', 'ret', 'call bar', 'ret']);
const M = ins(['cmp edi, 0x1', 'jne L+0x10', 'call bar', 'ret', 'call foo', 'ret']);
const bt = blocksOf(T);
ok(bt.length === 3 && bt[0].succ.join() === '16,8', 'blocksOf: split at targets and after branches, with successors');
const lr = layoutReport(T, M);
ok(lr.moved === 1 && /3\* 2|3 2\*/.test(lr.text), 'layoutReport: the swapped block shows as moved (the inverted branch block has no exact twin)');

// IR
const mod = 'target triple = "x"\n\ndefine i32 @f(i32) {\n  %2 = add i32 %0, 1\n  br label %3\n\n; <label>:3:\n  ret i32 %2\n}\n\ndefine i32 @g() {\nentry:\n  ret i32 0\n}\n';
ok(irDefined(mod).join() === 'f,g', 'irDefined lists the definitions');
const f = irFunction(mod, 'f'); ok(f && f.startsWith('define i32 @f') && f.trim().endsWith('}') && !f.includes('@g'), 'irFunction cuts one definition');
const named = irNameAll(f);
ok(/\nv1:\n/.test(named) && /%v2 = add i32 %v0, 1/.test(named) && /@f\(i32 %v0\)/.test(named) && /br label %v3/.test(named) && /\nv3:/.test(named), 'irNameAll: the entry takes the number after unnamed parameters; values and labels named');
const dump = '# *** IR Dump After SROA ***:\ndefine void @f() {}\n# *** IR Dump After Merge disjoint stack slots ***:\n# Machine code for function f\n';
ok(passNames(dump).join('|') === 'SROA|Merge disjoint stack slots' && /Machine code/.test(passDump(dump, 'Merge disjoint stack slots')) && passDump(dump, 'nope') === null, 'pass dumps by name');

// climbing: a separable 3×3×3 space, best at 2,0,1
const target = [2, 0, 1];
const r = await climb([['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b', 'c']], (ch) => ch.join(','), async (s) => { const ch = s.split(',').map(Number); const hit = ch.filter((v, i) => v === target[i]).length; return hit === 3 ? 1 : hit / 4; }, { budget: 40 });
ok(r.score === 1 && r.best.join() === '2,0,1' && r.tried <= 27, `climb finds the match (${r.tried} tried)`);
const r2 = await climb([['a', 'b']], (ch) => ch.join(), async () => 0.5, { budget: 40 });
ok(r2.tried === 2, 'climb stops once every combination is tried');

// with the binary and the compiler: the tools end to end
const [, , dylib, clangWasm, cxxfiltWasm, sysDir] = process.argv;
if (dylib && clangWasm) {
  await import('fake-indexeddb/auto');
  const { Engine } = await import('../../engine/src/engine.js');
  const { readDirInto } = await import('../../engine/test/load-sys.mjs');
  const { makeTools } = await import('../src/tools.js');
  const { Project } = await import('../src/store.js');
  const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
  const eng = await new Engine().init({ iced: fs.readFileSync(process.env.ICED), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles });
  await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
  const project = new Project({ binary: { sha: 'lab' } });
  const tools = makeTools({ engine: eng, project, save: () => {}, onProgress: () => {} });
  const fn = 'turbulenz::boundless::GetBackerTierRank(turbulenz::boundless::BackerTier)';
  const src = 'namespace turbulenz { namespace boundless {\nenum class BackerTier : unsigned char {};\nint GetBackerTierRank(BackerTier t) { return (int)t; }\n} }\n';
  const ir = await tools.irview({ args: fn, sections: { source: src } });
  ok(/define .*GetBackerTierRank/.test(ir.data?.ir || '') && /after the -O3 pipeline/.test(ir.output), 'irview: the optimized IR of one function');
  const raw = await tools.irview({ args: fn + ' raw', sections: { source: src } });
  ok(/as clang emits it/.test(raw.output) && /alloca/.test(raw.data?.ir || ''), 'irview raw: before any pass (allocas still there)');
  const back = await tools.check({ args: fn, sections: { source: src, ir: ir.data.ir } });
  const base = await tools.check({ args: fn, sections: { source: src, noPermute: true } }); const pc = (o) => (/(\d+(?:\.\d+)?)%/.exec(o) || [])[1];
  ok(pc(back.output) && pc(back.output) === pc(base.output), `check === ir: the optimized IR scores what its C++ scores (${pc(back.output)}% / ${pc(base.output)}%)`);
  const backOpt = await tools.check({ args: fn + ' ir=opt', sections: { source: src, ir: raw.data.ir } });
  ok(pc(backOpt.output) === pc(base.output) && /-O3 pipeline/.test(backOpt.output), 'check === ir with ir=opt: raw IR through the pipeline scores the same');
  const fr2 = await tools.frame({ args: fn, sections: { source: src } }); ok(/frame: original sub rsp/.test(fr2.output), 'frame report');
  const ly = await tools.layout({ args: fn, sections: { source: src } }); ok(/structure \d/.test(ly.output) && /blocks: original \d+, ours \d+/.test(ly.output), 'layout report');
  const ps = await tools.afterpass({ args: fn, sections: { source: src } }); ok(/SROA/.test(ps.output), 'afterpass lists the passes');
  const pd = await tools.afterpass({ args: fn + ' Instruction Selection', sections: { source: src } }); ok(/Machine code|IR Dump After/.test(pd.output), 'afterpass dumps one pass');
  const sv = await tools.check({ args: fn + ' search=6', sections: { source: src.replace('return (int)t;', '{{ return (int)t + 1; || return (int)t; || return 0; }}') } });
  ok(/search: 3 combinations of 3/.test(sv.output) && /=== the best combination ===/.test(sv.output), 'check search=N tries the space and reports the best');
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
