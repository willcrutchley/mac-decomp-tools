// Run clang.wasm under Node's WASI. Usage: node run.mjs <cc1 args...>   (cwd and / are preopened)
import { WASI } from 'node:wasi';
import fs from 'node:fs';
const args = process.argv.slice(2);
const wasi = new WASI({ version: 'preview1', args: ['clang', ...args], env: {}, preopens: { '/': '/' }, returnOnExit: true });
const mod = await WebAssembly.compile(fs.readFileSync((process.env.CLANG_WASM || './bin/clang.wasm')));
const inst = await WebAssembly.instantiate(mod, wasi.getImportObject());
const t = Date.now();
const rc = wasi.start(inst);
console.error(`exit ${rc} in ${((Date.now()-t)/1000).toFixed(1)}s`);
process.exitCode = rc;
