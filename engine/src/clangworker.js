// Runs the compiler off the page's main thread, so the interface stays responsive while clang works.
// Messages in: {t:'sys', key, files, base} (a header tree: base names another tree it extends), {t:'mod', key, mod},
// {t:'run', id, mod, sys, files, args}. Out: {id, code, stdout, stderr, obj, ms} or {id, error}.
import { runWasi, buildTree, overlay, readFile } from './wasi.js';

const trees = new Map(), mods = new Map(), raw = new Map();
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.t === 'sys') { const files = m.base ? { ...raw.get(m.base), ...m.files } : m.files; raw.set(m.key, files); trees.set(m.key, buildTree(files)); return; }
    if (m.t === 'mod') { mods.set(m.key, m.mod); return; }
    if (m.t === 'drop') { mods.delete(m.key); return; }
    if (m.t === 'run') {
      const mod = mods.get(m.mod); const tree = trees.get(m.sys);
      if (!mod || !tree) { self.postMessage({ id: m.id, error: `worker lacks ${!mod ? 'the compiler' : 'the headers'}` }); return; }
      const r = await runWasi(mod, m.args, { root: overlay(tree, m.files) });
      const obj = readFile(r.root, '/work/unit.o');
      const out = { id: m.id, code: r.code, stdout: r.stdout, stderr: r.stderr, ms: r.ms, obj: obj ? obj.slice() : null };
      self.postMessage(out, out.obj ? [out.obj.buffer] : []);
    }
  } catch (err) { self.postMessage({ id: m.id, error: String(err?.message || err) }); }
};
