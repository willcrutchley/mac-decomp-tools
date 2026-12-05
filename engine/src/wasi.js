// Run WASI command modules (clang -cc1, llvm-cxxfilt) against an in-memory file system.
import { WASI, File, OpenFile, PreopenDirectory, Directory, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

/** Build a nested Map<string, Inode> tree from {"/abs/path": Uint8Array|string}. */
export function buildTree(files, root = new Map()) {
  const enc = new TextEncoder();
  for (const [path, data] of Object.entries(files)) addFile(root, path, typeof data === 'string' ? enc.encode(data) : data);
  return root;
}

export function addFile(root, path, data) {
  const parts = path.split('/').filter(Boolean);
  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    let next = dir.get(parts[i]);
    if (!next) { next = new Directory(new Map()); dir.set(parts[i], next); }
    dir = next.contents;
  }
  dir.set(parts[parts.length - 1], new File(data));
}

export function readFile(root, path) {
  const parts = path.split('/').filter(Boolean);
  let node = { contents: root };
  for (const p of parts) {
    node = node.contents?.get(p);
    if (!node) return null;
  }
  return node.data || null;
}

/** Shallow copy of the top levels so per-run outputs don't accumulate in a shared tree. */
export function overlay(base, files) {
  const root = new Map(base);
  const enc = new TextEncoder();
  for (const [path, data] of Object.entries(files)) {
    const parts = path.split('/').filter(Boolean);
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const cur = dir.get(parts[i]);
      const copy = new Directory(new Map(cur ? cur.contents : []));
      dir.set(parts[i], copy);
      dir = copy.contents;
    }
    dir.set(parts[parts.length - 1], new File(typeof data === 'string' ? enc.encode(data) : data));
  }
  return root;
}

/**
 * Instantiate `module` (a compiled WebAssembly.Module) and run it.
 * Returns {code, stdout, stderr, root, ms}.
 */
export async function runWasi(module, args, { root = new Map(), stdin = null, env = [] } = {}) {
  const dec = new TextDecoder();
  let stdout = '', stderr = '';
  const fds = [
    new OpenFile(new File(stdin ? (typeof stdin === 'string' ? new TextEncoder().encode(stdin) : stdin) : new Uint8Array())),
    new ConsoleStdout((b) => { stdout += dec.decode(b, { stream: true }); }),
    new ConsoleStdout((b) => { stderr += dec.decode(b, { stream: true }); }),
    new PreopenDirectory('/', root),
  ];
  const wasi = new WASI(args, env, fds, { debug: false });
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
  const t = Date.now();
  let code;
  try {
    code = wasi.start(instance);
  } catch (e) {
    // A trap inside the compiler (out of memory, unreachable) ends up here.
    return { code: -1, stdout, stderr: stderr + `\n[engine] ${e && e.message ? e.message : e}`, root, ms: Date.now() - t };
  }
  return { code, stdout, stderr, root, ms: Date.now() - t };
}
