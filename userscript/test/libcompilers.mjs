// Compile library sources with the per-library Apple clangs (the wasm-clang release files, in OLDCLANG_DIR) and count
// byte-identical functions. node test/libcompilers.mjs <dylib> <clang.wasm> <cxxfilt.wasm> <sysroot> "zlib ALL" "libpng png.c" …
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import zlib from 'node:zlib';
const R = '/home/claude/mac-decomp-tools/';
const { Engine } = await import(R + 'engine/src/engine.js');
const { readDirInto } = await import(R + 'engine/test/load-sys.mjs');
const { untar } = await import(R + 'engine/src/tar.js');
const { makeTools } = await import(R + 'userscript/src/tools.js');
const { Project } = await import(R + 'userscript/src/store.js');
const { COMPILERS } = await import(R + 'userscript/src/libs.js');
const { libSourceGet } = await import(R + 'userscript/src/assets.js');
const [, , dylib, clangWasm, cxxfiltWasm, sysDir, ...jobs] = process.argv;
const sysFiles = {}; readDirInto(sysFiles, sysDir, '/sys');
const extraCompilers = {};
for (const [id, c] of Object.entries(COMPILERS)) { const f = `${process.env.OLDCLANG_DIR || '/tmp/oc'}/clang-${c.tag}.wasm.gz`; if (!fs.existsSync(f)) continue;
  extraCompilers[id] = { label: c.label, load: async () => WebAssembly.compile(zlib.gunzipSync(fs.readFileSync(f))),
    loadSys: async () => { const out = {}; for (const [p, b] of Object.entries(untar(zlib.gunzipSync(fs.readFileSync(`${process.env.OLDCLANG_DIR || '/tmp/oc'}/clang-${c.tag}-headers.tar.gz`))))) out[p.replace(/^(\.\/)+/, '').replace(/^\/+/, '')] = b; return out; } }; }
const eng = await new Engine().init({ iced: fs.readFileSync(R + 'engine/vendor/iced_x86_bg.wasm'), clang: await WebAssembly.compile(fs.readFileSync(clangWasm)), cxxfilt: await WebAssembly.compile(fs.readFileSync(cxxfiltWasm)), sysFiles, extraCompilers });
await eng.loadTarget(new Uint8Array(fs.readFileSync(dylib)));
const tools = makeTools({ engine: eng, project: new Project({ binary: { sha: 't' } }), save() {}, onProgress() {} });
const tot = {};
for (const j of jobs) { const [id, file0, ...rest] = j.split(' ');
  await tools.libfetch({ args: id, sections: {} }).catch((e) => console.log(id, 'fetch failed', e.message));
  const files = file0 === 'ALL' ? Object.keys((await libSourceGet(id)) || {}).filter((p) => /\.(c|cc|cpp)$/.test(p) && !/test|example|contrib|fuzz|demo|tools?\//i.test(p)) : [file0];
  for (const file of files) {
  try { const t0 = Date.now(); const r = await tools.libcheck({ args: [id, file, ...rest].join(' '), sections: {} }); const ex = r.data?.results || []; const k = id + ' ' + rest.join(' '); tot[k] ||= [0, 0]; tot[k][0] += ex.filter((x) => x.exact).length; tot[k][1] += ex.length; if (!r.data) console.log(`${id} ${file}: ${r.output.slice(0, +(process.env.N || 400)).replace(/\n/g, ' / ')}`); if (ex.length) console.log(`${id} ${file} ${rest.join(' ')} → ${ex.filter((x) => x.exact).length}/${ex.length}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) { console.log(`${id} ${file}: ERROR ${String(e.message).split('\n').slice(0, 3).join(' / ').slice(0, 300)}`); } } }
console.log('TOTALS', JSON.stringify(tot));
if (0) { for (const j of jobs) { const [id, file, ...rest] = j.split(' ');
  try { await tools.libfetch({ args: id, sections: {} }); const t0 = Date.now(); const r = await tools.libcheck({ args: [id, file, ...rest].join(' '), sections: {} }); console.log(`${id} ${file} ${rest.join(' ')} → ${r.output.split('\n').slice(0, 2).join(' | ')}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) { console.log(`${id} ${file}: ERROR ${String(e.message).slice(0, 400)}`); } }
}
