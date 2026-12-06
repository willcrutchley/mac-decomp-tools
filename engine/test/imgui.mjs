// End-to-end: compile the game's ImGui with clang.wasm through the engine, score every function.
import fs from 'node:fs';
import { Engine } from '../src/engine.js';
import { readDirInto } from './load-sys.mjs';

const [, , dylib, clangWasm, cxxfiltWasm, sysClang, sysLibcxx, sysSdk, imguiDir] = process.argv;
const sysFiles = {};
readDirInto(sysFiles, sysClang, '/sys/clang');
readDirInto(sysFiles, sysLibcxx, '/sys/libcxx/include');
readDirInto(sysFiles, sysSdk, '/sys/sdk');
const t0 = Date.now();
const eng = await new Engine().init({
  iced: fs.readFileSync(new URL('../vendor/iced_x86_bg.wasm', import.meta.url)),
  clang: await WebAssembly.compile(fs.readFileSync(clangWasm)),
  cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)),
  sysFiles,
});
console.log('init', Date.now() - t0, 'ms;', Object.keys(sysFiles).length, 'sys files');
const t1 = Date.now();
const target = await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
console.log('target', target.info(), 'load+demangle', Date.now() - t1, 'ms');
console.log('sample', target.functions.slice(0, 3).map((f) => f.pretty));
const headers = {};
for (const f of fs.readdirSync(imguiDir)) if (/\.h$/.test(f)) headers[f] = fs.readFileSync(imguiDir + '/' + f, 'utf8');
let exact = 0, total = 0, sum = 0;
const best = new Map(); // a function emitted by both files (inline templates) counts once, at its best
for (const file of ['imgui.cpp', 'imgui_draw.cpp']) {
  const r = await eng.check(fs.readFileSync(imguiDir + '/' + file, 'utf8'), [], { headers });
  if (!r.ok) { console.log('compile failed', r.errors.slice(0, 2000)); process.exit(1); }
  console.log(file, 'compiled in', r.ms, 'ms;', r.results.length, 'functions compared');
  for (const x of r.results) {
    if (x.missing || x.targetCount < 4) continue;
    const o = best.get(x.fn.name);
    if (!o || x.ratio > o.ratio) best.set(x.fn.name, x);
  }
}
const misses = [];
for (const x of best.values()) { total++; sum += x.ratio; if (x.exact) exact++; else misses.push(x); }
console.log(`exact ${exact}/${total}, avg ${(100 * sum / total).toFixed(1)}%`);
misses.sort((a, b) => b.ratio - a.ratio);
for (const m of misses.slice(0, +(process.env.N || 4))) console.log('---', m.fn.pretty, (m.ratio * 100).toFixed(1) + '%\n' + m.text.split('\n').slice(0, +(process.env.L || 10)).join('\n'));
