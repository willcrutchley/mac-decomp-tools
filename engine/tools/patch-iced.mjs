// Turn iced-x86's Node build into a module that is initialised from wasm bytes,
// so the same code runs in Node and in a browser userscript.
import fs from 'node:fs';
const src = fs.readFileSync(process.argv[2], 'utf8');
const tail = /const wasmPath = [^\n]*\nconst wasmBytes = [^\n]*\nconst wasmModule = [^\n]*\nlet wasmInstance = [^\n]*\nlet wasm = [^\n]*\nwasm\.__wbindgen_start\(\);\s*$/;
if (!tail.test(src)) throw new Error('iced-x86 loader tail not found; package layout changed');
const out = src.replace(tail, `let wasm;
let __icedReady = false;
exports.initIced = async function (bytes) {
  if (__icedReady) return;
  const { instance } = await WebAssembly.instantiate(bytes, __wbg_get_imports());
  wasm = instance.exports;
  wasm.__wbindgen_start();
  __icedReady = true;
};
`);
fs.writeFileSync(process.argv[3], out);
console.log('wrote', process.argv[3], out.length, 'bytes');
