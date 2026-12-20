// Engine facade: holds the target binary, the compiler, and the headers; compiles and compares.
import { Target } from './target.js';
import { ObjectFile } from './object.js';
import { initX86 } from './x86.js';
import { runWasi, buildTree, overlay, readFile } from './wasi.js';
import { report } from './diff.js';
import { COMPAT_HEADERS } from './compat.js';
import { diagnose } from './diagnose.js';
import { structure, irFunction, irDefined, passDump, passNames } from './lab.js';

/**
 * The original game's build: Apple clang 10.0.0 (Xcode 10.0/10.1), -O3, Objective-C++ / C++14,
 * flags from turbulenz_build platform_macosx.mk. This is the exact -cc1 line the clang driver
 * produces for those flags.
 */
const C_DROP = new Set(['-stdlib=libc++', '-std=c++14', '-fcxx-exceptions', '-fexceptions', '-fobjc-exceptions', '-fvisibility-inlines-hidden',
  '-fencode-extended-block-signature', '-fobjc-runtime=macosx-10.9.0', '-Wdeprecated-objc-isa-usage', '-Werror=deprecated-objc-isa-usage', '-fasm-blocks', '-fpascal-strings', '-faligned-alloc-unavailable']);

export function cc1Args({ input = '/work/unit.cpp', output = '/work/unit.o', lang = 'objective-c++', extra = [] } = {}) {
  const all = cc1Base({ input, output, lang, extra });
  if (extra.includes('-O0')) all.splice(all.indexOf('-o'), 0, '-mrelax-all'); // what the Apple clang driver passes at -O0
  if (lang === 'objective-c') {
    // A .m file: the game's flags without the C++ ones (the driver keeps -fexceptions for -fobjc-exceptions).
    const CXX_ONLY = new Set(['-stdlib=libc++', '-std=c++14', '-fcxx-exceptions', '-fvisibility-inlines-hidden', '-fno-threadsafe-statics', '-fdeprecated-macro']);
    const out = [];
    for (let i = 0; i < all.length; i++) {
      if (CXX_ONLY.has(all[i])) continue;
      if (all[i] === '-isystem' && all[i + 1] === '/sys/libcxx/include/c++/v1') { i++; continue; }
      out.push(all[i]);
    }
    out.splice(out.indexOf('-o'), 0, '-std=gnu99');
    return out;
  }
  if (lang !== 'c') return all;
  // Plain C (third-party libraries): drop the C++/Objective-C switches and the libc++ include path.
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (C_DROP.has(all[i])) continue;
    if (all[i] === '-stack-protector') { i++; continue; } // the third-party libraries were built without a stack protector
    if (all[i] === '-isystem' && all[i + 1] === '/sys/libcxx/include/c++/v1') { i++; continue; }
    out.push(all[i]);
  }
  out.splice(out.indexOf('-o'), 0, '-std=gnu99');
  return out;
}

function cc1Base({ input, output, lang, extra }) {
  return [
    'clang', '-cc1', '-triple', 'x86_64-apple-macosx10.9.0',
    '-Wdeprecated-objc-isa-usage', '-Werror=deprecated-objc-isa-usage',
    '-emit-obj', '-disable-free', '-disable-llvm-verifier', '-discard-value-names',
    '-main-file-name', input.split('/').pop(),
    '-mrelocation-model', 'pic', '-pic-level', '2', '-mthread-model', 'posix',
    '-mdisable-fp-elim', '-masm-verbose', '-munwind-tables', '-faligned-alloc-unavailable',
    '-target-cpu', 'core2', '-target-feature', '+sse3', '-target-feature', '+ssse3',
    '-dwarf-column-info', '-debugger-tuning=lldb',
    '-nostdsysteminc', '-nobuiltininc', '-resource-dir', '/sys/clang',
    '-isystem', '/sys/libcxx/include/c++/v1',
    '-isystem', '/sys/clang/include',
    '-isystem', '/sys/sdk/usr/include',
    '-isystem', '/sys/sdk',
    '-I', '/proj/include',
    '-D', 'MACOSX=1', '-D', 'NDEBUG',
    '-stdlib=libc++', '-O3', '-std=c++14', '-fdeprecated-macro',
    '-fdebug-compilation-dir', '/work', '-ferror-limit', '19', '-fmessage-length', '0',
    '-fvisibility', 'hidden', '-fvisibility-inlines-hidden', '-stack-protector', '1',
    '-fblocks', '-fencode-extended-block-signature', '-fno-threadsafe-statics',
    '-fobjc-runtime=macosx-10.9.0', '-fobjc-exceptions', '-fcxx-exceptions', '-fexceptions',
    '-fpascal-strings', '-fmax-type-align=16', '-fdiagnostics-show-option', '-fasm-blocks',
    '-vectorize-loops', '-vectorize-slp',
    ...extra,
    '-o', output, '-x', lang, input,
  ];
}

/**
 * Adjust the game's cc1 line for a library built outside the game target.
 * visibility: 'default' drops -fvisibility hidden (and the inline variant); stackProtector: true/false
 * forces it on/off; sysPrefix: where another compiler's own builtin and libc++ headers live.
 */
export function editArgs(args, { visibility, stackProtector, sysPrefix } = {}) {
  let a = args.slice();
  if (visibility === 'default') {
    const i = a.indexOf('-fvisibility'); if (i >= 0 && a[i + 1] === 'hidden') a.splice(i, 2);
    a = a.filter((x) => x !== '-fvisibility-inlines-hidden');
  }
  if (stackProtector === false) { const i = a.indexOf('-stack-protector'); if (i >= 0) a.splice(i, 2); }
  if (stackProtector === true && !a.includes('-stack-protector')) a.splice(a.indexOf('-o'), 0, '-stack-protector', '1');
  if (sysPrefix) a = a.map((x) => (x === '/sys/clang' ? sysPrefix + '/clang' : x === '/sys/clang/include' ? sysPrefix + '/clang/include' : x === '/sys/libcxx/include/c++/v1' ? sysPrefix + '/libcxx/include' : x));
  return a;
}

export class Engine {
  /**
   * assets: {iced: Uint8Array, clang: WebAssembly.Module, cxxfilt: WebAssembly.Module, sysFiles: {path: Uint8Array}}
   */
  async init(assets) {
    await initX86(assets.iced);
    this.clang = assets.clang || null;
    // the compiler (50 MB of WebAssembly) is compiled on first use and let go after two idle minutes: on a phone its
    // machine code alone is hundreds of MB, and Safari closes a tab that holds too much
    this.clangLoad = assets.clangLoad || null; this._clangP = null; this._clangIdle = null;
    this.cxxfilt = assets.cxxfilt || null;
    this.sysFilesRaw = assets.sysFiles || {};
    this.images = new Map();
    this.sysTree = assets.sysFiles ? buildTree(assets.sysFiles) : new Map();
    this._sysTrees = {};
    this.sysPaths = new Set(Object.keys(assets.sysFiles || {}));
    // Other Apple clang versions (the prebuilt libraries were built with older Xcodes):
    // {name: {label, load: async () => WebAssembly.Module, loadSys?: async () => {relPath: bytes}}};
    // loaded on first use. loadSys gives the compiler's own headers: clang/include/..., libcxx/include/...
    this.extraCompilers = assets.extraCompilers || {};
    this.workerSource = assets.workerSource || null; // the bundled clangworker.js, as text (browser only)
    this._extraMods = {};
    this._dropArgs = {}; // per compiler: cc1 flags it does not know
    return this;
  }

  async _compilerModule(name) {
    if (!name || name === 'default') {
      if (!this.clang && this.clangLoad) this.clang = await (this._clangP ||= this.clangLoad().finally(() => { this._clangP = null; }));
      this._touchClang(); return this.clang;
    }
    if (this._extraMods[name]) return this._extraMods[name];
    const c = this.extraCompilers[name];
    if (!c) throw new Error(`Unknown compiler "${name}" (have: ${this.compilers().join(', ')})`);
    return (this._extraMods[name] = await c.load());
  }

  /** The header tree a compiler sees, and where its own headers are (null: the game compiler's). */
  async _compilerSys(name) {
    const c = name && name !== 'default' ? this.extraCompilers[name] : null;
    if (!c?.loadSys) return { tree: this.sysTree, prefix: null };
    if (!this._sysTrees[name]) {
      const { files: own, prefix } = await this._extraOwn(name);
      this._sysTrees[name] = { tree: buildTree({ ...this.sysFilesRaw, ...own }), prefix };
    }
    return this._sysTrees[name];
  }
  /** An extra compiler's own headers, at their place in the tree. */
  async _extraOwn(name) {
    const c = this.extraCompilers[name]; const prefix = '/sys/x-' + name.replace(/[^\w.-]/g, '_');
    if (!c?.loadSys) return { files: {}, prefix: null };
    const own = await c.loadSys(); const files = {};
    for (const [p, b] of Object.entries(own)) files[prefix + '/' + p.replace(/^\/+/, '')] = b;
    return { files, prefix };
  }

  // ---- the compiler in a Web Worker (browser): the page stays responsive while clang runs
  _worker() {
    if (this._w !== undefined) return this._w;
    this._w = null;
    if (!this.workerSource || typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
    try {
      const url = URL.createObjectURL(new Blob([this.workerSource], { type: 'text/javascript' }));
      const w = new Worker(url); const pending = new Map(); let seq = 0;
      w.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
      // a worker that dies (out of memory, most likely) is replaced, not abandoned: falling back to the page's
      // thread would put clang's memory in the tab itself, which Safari then closes
      w.onerror = (e) => { for (const p of pending.values()) p({ error: 'worker failed: ' + (e.message || 'error') }); pending.clear(); };
      const sent = { sys: new Set(), mod: new Map() };
      const self = this; let runs = 0;
      this._w = {
        w, get busy() { return pending.size > 0; }, get runs() { return runs; },
        async run(compiler, mod, files, args) {
          const key = compiler || 'default';
          if (!sent.sys.has('default')) { const base = { ...self.sysFilesRaw }; for (const [n, t] of Object.entries(COMPAT_HEADERS)) base['/sys/sdk/usr/include/' + n] = t; w.postMessage({ t: 'sys', key: 'default', files: base }); sent.sys.add('default'); }
          if (key !== 'default' && !sent.sys.has(key)) { const { files: own } = await self._extraOwn(key); w.postMessage({ t: 'sys', key, base: 'default', files: own }); sent.sys.add(key); }
          if (sent.mod.get(key) !== mod) { w.postMessage({ t: 'mod', key, mod }); sent.mod.set(key, mod); }
          const id = ++seq; runs++;
          return new Promise((res) => { pending.set(id, res); w.postMessage({ t: 'run', id, mod: key, sys: key, files, args }); });
        },
        drop(key) { sent.mod.delete(key); w.postMessage({ t: 'drop', key }); },
      };
    } catch { this._w = null; }
    return this._w;
  }

  /**
   * End the worker: every WebAssembly memory its compiles left behind goes with it at once. Each compile
   * instantiates clang afresh with a memory of hundreds of MB; garbage collection frees them late, and on an
   * iPhone a sweep's worth of them is enough for Safari to close the tab. The next compile starts a new worker.
   */
  _retire() { clearTimeout(this._wIdle); if (this._w?.w) { try { this._w.w.terminate(); } catch {} } this._w = undefined; }
  _afterRun() {
    const W = this._w; if (!W || W.busy) return;
    if (W.runs >= (this.workerRuns || 4)) this._retire();
    else { clearTimeout(this._wIdle); this._wIdle = setTimeout(() => this._retire(), 30000); this._wIdle.unref?.(); }
  }

  compilers() { return ['default', ...Object.keys(this.extraCompilers)]; }

  setClang(mod) { this.clang = mod; }
  get hasCompiler() { return !!(this.clang || this.clangLoad); }
  _touchClang() {
    if (!this.clangLoad) return; clearTimeout(this._clangIdle);
    this._clangIdle = setTimeout(() => { this.clang = null; this._retire(); }, 120000); this._clangIdle.unref?.();
  }
  setSysFiles(files) { this.sysTree = buildTree(files); }

  /** Load the main binary (it becomes the active image). */
  async loadTarget(u8, { demangled = null, sha = null, name = 'main' } = {}) {
    const t = await this._image(u8, { demangled, sha, name: 'main' });
    this.images.set('main', t);
    this.target = t;
    return t;
  }

  /** Load another binary of the same app (the launcher, a helper dylib) without making it active. */
  async addImage(name, u8, { demangled = null, sha = null } = {}) {
    if (name === 'main') throw new Error('"main" is the game binary\'s name');
    const t = await this._image(u8, { demangled, sha, name });
    this.images.set(name, t);
    return t;
  }

  /** Make one loaded image the one every tool works on. */
  useImage(name) {
    const t = this.images.get(name);
    if (!t) throw new Error(`No image "${name}" (loaded: ${[...this.images.keys()].join(', ')})`);
    this.target = t;
    return t;
  }

  removeImage(name) { const t = this.images.get(name); this.images.delete(name); if (this.target === t) this.target = this.images.get('main') || null; }

  async _image(u8, { demangled, sha, name }) {
    this.images ||= new Map();
    const t = new Target(u8);
    t.sha = sha; t.imageName = name;
    if (demangled && demangled.length === t.functions.length) t.setDemangled(demangled);
    else if (this.cxxfilt) t.setDemangled(await this.demangle(t.functions.map((f) => f.name)));
    // imported names (std::, operator new, …) read as C++ too
    if (this.cxxfilt) { const names = [...t.importNames].filter((n) => /^_Z|^__Z/.test(n)); if (names.length) { const out = await this.demangle(names); t.importPretty = new Map(names.map((n, i) => [n, out[i] && out[i] !== n ? out[i] : n])); } }
    return t;
  }

  /** Demangle a batch of Mach-O names (leading underscore) with llvm-cxxfilt. */
  async demangle(names) {
    if (!this.cxxfilt) return names;
    const r = await runWasi(this.cxxfilt, ['llvm-cxxfilt', '-_'], { stdin: names.join('\n') + '\n' });
    const out = r.stdout.split('\n');
    return names.map((n, i) => out[i] ?? n);
  }

  /**
   * Compile one translation unit. headers: {"name.h": text} placed in /proj/include.
   * Returns {ok, obj (ObjectFile), errors (stderr), ms}.
   */
  /** One compile at a time: commands in a block run together, and two clang instances at once double the memory. */
  compile(source, opts = {}) { const p = (this._cq || Promise.resolve()).then(() => this._compile(source, opts)); this._cq = p.catch(() => {}); return p; }
  async _compile(source, { headers = {}, lang = 'objective-c++', extra = [], compiler = 'default', dropArgs = [], visibility, stackProtector, emit = 'obj', input = 'source', irOpt = false } = {}) {
    if (!this.hasCompiler) throw new Error('The compiler is not loaded yet (Setup → Download engine).');
    const mod = await this._compilerModule(compiler);
    const W = this._worker();
    const sys = W ? { prefix: compiler && compiler !== 'default' && this.extraCompilers[compiler]?.loadSys ? '/sys/x-' + compiler.replace(/[^\w.-]/g, '_') : null } : await this._compilerSys(compiler);
    // input 'ir': the source is LLVM IR (compiled alone: codegen only, or the whole -O3 pipeline with irOpt)
    const isIR = input === 'ir'; const files = { [isIR ? '/work/unit.ll' : '/work/unit.cpp']: source };
    if (!W) for (const [n, t] of Object.entries(COMPAT_HEADERS)) files['/sys/sdk/usr/include/' + n] = t; // headers the sysroot lacks (the worker has them already)
    for (const [n, t] of Object.entries(headers)) files['/proj/include/' + n.replace(/^\/+/, '')] = t;
    const run = async (use) => {
      for (let w = W; w && (this._wFails || 0) < 3; w = this._worker()) {
        const x = await w.run(compiler, mod, files, use);
        this._afterRun();
        if (!x.error) return x;
        if (/lacks/.test(x.error)) { this._retire(); continue; }
        if ((this._wFails || 0) >= 3) break; // three dead workers: give up on workers
        this._retire(); this._wFails = (this._wFails || 0) + 1;
      }
      const s2 = await this._compilerSys(compiler); const fs2 = { ...files }; for (const [n, t] of Object.entries(COMPAT_HEADERS)) fs2['/sys/sdk/usr/include/' + n] ??= t;
      const r0 = await runWasi(mod, use, { root: overlay(s2.tree, fs2) });
      return { code: r0.code, stdout: r0.stdout, stderr: r0.stderr, ms: r0.ms, obj: readFile(r0.root, '/work/unit.o') };
    };
    // Xcode 6 compilers predate nullability annotations, which the SDK headers use: they change no code, so they go
    const oldExtra = compiler && compiler !== 'default' && /xcode6/.test(compiler) ? ['-D', '_Nonnull=', '-D', '_Nullable=', '-D', '_Null_unspecified=', '-D', '__nullable=', '-D', '__nonnull='] : [];
    let args = editArgs(cc1Args({ lang, extra: [...oldExtra, ...extra] }), { visibility, stackProtector, sysPrefix: sys.prefix });
    // emit 'ir': the optimized IR of the unit (value names kept); 'ir-raw': as clang produced it, before any pass
    if (emit === 'ir' || emit === 'ir-raw') { args = args.filter((x) => x !== '-emit-obj' && x !== '-discard-value-names'); args.splice(args.indexOf('-o'), 0, '-emit-llvm', ...(emit === 'ir-raw' ? ['-disable-llvm-passes'] : [])); }
    if (isIR) { const k = args.indexOf('-x'); args[k + 1] = 'ir'; args[k + 2] = '/work/unit.ll'; args = args.filter((x) => !['-std=gnu++14', '-std=c++14', '-std=gnu99'].includes(x)); if (!irOpt) args.splice(args.indexOf('-o'), 0, '-disable-llvm-optzns'); }
    // Older compilers reject cc1 flags that newer ones know: drop each one they name and retry.
    const drop = (this._dropArgs[compiler] ||= new Set());
    let r;
    for (let tries = 0; ; tries++) {
      // a dropped flag takes its value with it (`-mthread-model posix`), else the value is read as an input file
      const use = []; for (let i = 0; i < args.length; i++) { const a = args[i]; if (drop.has(a) || dropArgs.includes(a)) { if (i + 1 < args.length && !args[i + 1].startsWith('-') && args[i - 1] !== '-o' && args[i + 1] !== '-o') i++; continue; } use.push(a); }
      r = await run(use);
      const m = /unknown argument: '([^']+)'/.exec(r.stderr || '');
      if (r.code === 0 || !m || drop.has(m[1]) || tries > 8) break;
      drop.add(m[1]);
    }
    const obj = r.obj;
    const errors = (r.stderr || '').replace(/\/work\/unit\.cpp/g, 'unit.cpp').replace(/\/proj\/include\//g, '').trim();
    if (r.code !== 0 || !obj) return { ok: false, errors: errors || `compiler exited with ${r.code}`, ms: r.ms, stdout: r.stdout || '' };
    if (emit !== 'obj') return { ok: true, text: new TextDecoder().decode(obj), errors, ms: r.ms, stdout: r.stdout || '', stderr: r.stderr || '' };
    return { ok: true, stderr: r.stderr || '', obj: new ObjectFile(obj), objBytes: obj, errors, ms: r.ms, stdout: r.stdout || '' };
  }

  /**
   * Compile `source` and compare one or more functions against the target.
   * fnRefs: names (mangled or demangled) or addresses. If empty, every function in the object that
   * exists in the target is compared.
   */
  async check(source, fnRefs = [], opts = {}) {
    const t = this.target;
    if (!t) throw new Error('No binary loaded (Setup → Load binary).');
    const c = await this.compile(source, opts);
    if (!c.ok) return { ok: false, errors: c.errors, ms: c.ms, results: [] };
    const obj = c.obj;
    const wanted = fnRefs.length ? fnRefs.map((r) => t.resolveFunction(r)) : obj.functions.map((f) => t.fnByName.get(f.name)).filter(Boolean);
    const results = [];
    for (const tf of wanted) {
      const names = [tf.name, ...(tf.aliases || [])];
      const mf = names.map((n) => obj.functionByName(n)).find(Boolean);
      if (!mf) {
        results.push({ fn: tf, missing: true, have: obj.functions.map((f) => f.name) });
        continue;
      }
      const ti = t.disasm(tf), mi = obj.disasm(mf, t);
      const rep = report(ti, mi, opts.report);
      results.push({ fn: tf, ...rep, structure: rep.exact ? null : structure(ti, mi), diagnosis: rep.exact ? [] : diagnose(ti, mi, (n) => t.pretty(n) || n), ...(opts.keepIns ? { ti, mi } : {}) });
    }
    return { ok: true, errors: c.errors, ms: c.ms, results, objFunctions: obj.functions.map((f) => f.name) };
  }

  /** The LLVM IR of a unit: {ok, text, errors}. raw: before any optimization pass. fn: only that function (mangled or demangled name or address). */
  async emitIR(source, { raw = false, fn = null, ...opts } = {}) {
    const c = await this.compile(source, { ...opts, emit: raw ? 'ir-raw' : 'ir' });
    if (!c.ok) return c;
    if (!fn) return c;
    const name = this.target ? (() => { try { return this.target.resolveFunction(fn).name; } catch { return fn; } })() : fn;
    const f = irFunction(c.text, name) || irFunction(c.text, name.replace(/^_/, ''));
    return f ? { ...c, text: f, module: c.text } : { ok: false, errors: `no definition of ${name} in the IR (it was inlined everywhere, or the name differs). Defined: ${irDefined(c.text).slice(0, 20).join(', ')}`, module: c.text };
  }

  /** Compile LLVM IR alone and compare functions like check. opt: run the -O3 pipeline on it first (else codegen only). */
  checkIR(ll, fnRefs = [], { opt = false, ...opts } = {}) { return this.check(ll, fnRefs, { ...opts, input: 'ir', irOpt: opt }); }

  /** The function after a named pass (IR or machine IR), from -print-after-all: {ok, text, passes}. */
  async afterPass(source, fn, pass, opts = {}) {
    const name = (() => { try { return this.target.resolveFunction(fn).name; } catch { return fn; } })().replace(/^_/, '');
    const c = await this.compile(source, { ...opts, extra: [...(opts.extra || []), '-mllvm', '-print-after-all', '-mllvm', '-filter-print-funcs=' + name] });
    if (!c.ok) return { ok: false, errors: c.errors };
    const all = c.stderr || c.errors || ''; const passes = passNames(all);
    if (!pass) return { ok: true, text: '', passes };
    const t = passDump(all, pass); return t ? { ok: true, text: t, passes } : { ok: false, errors: `no dump after "${pass}". Passes run on it: ${passes.join(', ')}`, passes };
  }

  /** Our compile of one function next to the target's, as instruction arrays, for the lab's reports. */
  async pair(source, fn, opts = {}) {
    const r = await this.check(source, [fn], { ...opts, keepIns: true });
    if (!r.ok) return { ok: false, errors: r.errors };
    const x = r.results[0]; if (!x || x.missing) return { ok: false, errors: `${fn} is not in the object.` };
    return { ok: true, target: x.ti, mine: x.mi, result: x };
  }
}

export { Target, ObjectFile, report, diagnose };
export * as lab from './lab.js';
