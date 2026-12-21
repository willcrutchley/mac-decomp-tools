#!/usr/bin/env node
// mdt: the device's compiler and differ, for an agent's sandbox. The device sends a kit (the target's
// instructions for some functions, the project headers); here, the same Apple clang 10 (WebAssembly) compiles
// your source and scores it against the kit exactly as the device would, in seconds, as often as you like.
// Bring the winner back to the device with `check` in a dc block: only the device records a match.
//
//   node mdt.mjs setup                       download the engine (once per sandbox, ~15 MB)
//   node mdt.mjs kit [kit.json]              what the kit holds; writes its headers to ./include (edit them there)
//   node mdt.mjs dis <fn> [grep]             the target's instructions
//   node mdt.mjs check <src.cpp> [fn…] [--opt -Os] [--sweep N] [--search N] [--full] [--json]
//   node mdt.mjs ir <src.cpp> <fn> [--raw] [--out f.ll]    the function's LLVM IR (after -O3, or raw); values named
//   node mdt.mjs check-ir <f.ll> <fn> --src <src.cpp> [--opt]  compile edited IR and score it (codegen only / -O3)
//   node mdt.mjs passes <src.cpp> <fn> [pass name]   the passes that ran, or the function after one
//   node mdt.mjs frame|layout <src.cpp> <fn>          stack frame / block order of ours against the target
//
// The kit defaults to the newest mdt-kit-*.json in /home/user/uploads (where Arena puts attachments) or ./
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { Engine } from '../engine/src/engine.js';
import { SliceTarget } from '../engine/src/slice.js';
import { untar } from '../engine/src/tar.js';
import { expandSweep, sweepEffects, parseSweep } from '../userscript/src/wb/sweep.js';
import { frameReport, layoutReport, irNameAll, climb, structure } from '../engine/src/lab.js';

const HOME = process.env.MDT_HOME || path.join(os.homedir(), '.mdt');
const ENGINE = path.join(HOME, 'engine');
const BASE = process.env.MDT_ENGINE_URL || 'https://github.com/willcrutchley/mac-decomp-tools/releases/download/engine/';
const PARTS = ['iced.wasm.gz', 'cxxfilt.wasm.gz', 'sysroot.tar.gz', 'clang.wasm.gz'];
const pct = (r) => (r * 100).toFixed(1) + '%';
const die = (m) => { console.error(m); process.exit(1); };

async function setup(args) {
  fs.mkdirSync(ENGINE, { recursive: true });
  const from = args[0] && fs.existsSync(args[0]) ? args[0] : null; // a folder with the files, instead of the network
  const get = async (n) => { if (from) return fs.readFileSync(path.join(from, n)); const r = await fetch(BASE + n); if (!r.ok) throw new Error(`${n}: HTTP ${r.status} from ${BASE}`); return Buffer.from(await r.arrayBuffer()); };
  const manifest = JSON.parse((await get('manifest.json')).toString());
  for (const n of PARTS) {
    const p = path.join(ENGINE, n); const want = manifest.files[n]?.sha256;
    if (fs.existsSync(p) && crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') === want) { console.log(`${n}: have it`); continue; }
    const b = await get(n); const sum = crypto.createHash('sha256').update(b).digest('hex');
    if (want && sum !== want) throw new Error(`${n}: checksum mismatch`);
    fs.writeFileSync(p, b); console.log(`${n}: ${(b.length / 1048576).toFixed(1)} MB`);
  }
  fs.writeFileSync(path.join(ENGINE, 'manifest.json'), JSON.stringify(manifest));
  console.log('Engine ready. Next: node mdt.mjs kit');
}

let ENG = null;
async function engine(kit) {
  if (ENG) return ENG;
  if (!fs.existsSync(path.join(ENGINE, 'clang.wasm.gz'))) die('No engine yet: run `node mdt.mjs setup` first.');
  const gun = (n) => zlib.gunzipSync(fs.readFileSync(path.join(ENGINE, n)));
  const sysFiles = untar(gun('sysroot.tar.gz'), '/sys');
  ENG = await new Engine().init({ iced: gun('iced.wasm.gz'), cxxfilt: await WebAssembly.compile(gun('cxxfilt.wasm.gz')), clang: await WebAssembly.compile(gun('clang.wasm.gz')), sysFiles });
  ENG.target = new SliceTarget(kit);
  return ENG;
}

function kitPath(explicit) {
  if (explicit) return explicit;
  const dirs = ['/home/user/uploads', '.'].filter((d) => fs.existsSync(d));
  const all = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => /^mdt-kit.*\.json$/.test(f)).map((f) => path.join(d, f)));
  if (!all.length) die('No kit: ask the device for one with `look <fn|unit> kit` in a dc block (it arrives as an attachment).');
  return all.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}
const loadKit = (p) => JSON.parse(fs.readFileSync(kitPath(p), 'utf8'));

// headers: the kit's, with anything in ./include on top (edit headers there)
function headersOf(kit) {
  const h = { ...(kit.headers || {}) };
  const walk = (d, p = '') => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), p + e.name + '/'); else h[p + e.name] = fs.readFileSync(path.join(d, e.name), 'utf8'); } };
  walk('include');
  // headers edited here and not in the kit: the device has the kit's, so its score will differ until they are sent
  const changed = Object.keys(h).filter((n) => kit.headers?.[n] !== h[n]);
  if (changed.length && !headersOf.told) { headersOf.told = true; console.log(`note: ${changed.length} header${changed.length === 1 ? '' : 's'} differ from the kit (${changed.slice(0, 4).join(', ')}${changed.length > 4 ? '…' : ''}). The device scores with its own: send each with \`write unit:<name> header\` before your \`check\`, or the scores will not agree.`); }
  return h;
}

function kitInfo(args) {
  const p = kitPath(args[0]); const kit = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const [n, t] of Object.entries(kit.headers || {})) { const f = path.join('include', n); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); } }
  console.log(`${p}: made ${kit.made}`);
  console.log(`functions (${kit.fns.length}):`); for (const f of kit.fns) console.log(`  0x${f.addr.toString(16)}  ${f.size} B  ${(f.pretty || f.name).replace(/turbulenz::boundless::/g, '')}`);
  console.log(`headers: ${Object.keys(kit.headers || {}).length} written to ./include (edit them there; a check uses ./include over the kit's)`);
  if (kit.sources) for (const [n, s] of Object.entries(kit.sources)) { const f = `src/${n}`; fs.mkdirSync('src', { recursive: true }); if (!fs.existsSync(f)) fs.writeFileSync(f, s); console.log(`source: ${f}`); }
  if (kit.notes) console.log('\n' + kit.notes);
}

function dis(args) {
  const kit = loadKit(process.env.MDT_KIT); const t = new SliceTarget(kit); const f = t.resolveFunction(args[0]); const re = args[1] ? new RegExp(args[1], 'i') : null;
  console.log(`${f.pretty || f.name}  0x${f.addr.toString(16)}  ${f.size} B`);
  for (const i of f._ins) if (!re || re.test(i.text)) console.log(`${('+' + i.off.toString(16)).padStart(6)}  ${i.text}`);
}

async function check(args) {
  const o = { opt: null, sweep: 24, search: 0, full: false, json: false }; const pos = [];
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--opt') o.opt = args[++i]; else if (a === '--sweep') o.sweep = Math.min(512, +args[++i]); else if (a === '--search') o.search = Math.min(1000, +args[++i]); else if (a === '--full') o.full = true; else if (a === '--json') o.json = true; else pos.push(a); }
  const [file, ...fns] = pos; if (!file) die('mdt check <src.cpp> [fn…]');
  const kit = loadKit(process.env.MDT_KIT); const eng = await engine(kit); const headers = headersOf(kit);
  const src = fs.readFileSync(file, 'utf8'); const extra = [...(kit.include || []), ...(o.opt && o.opt !== '-O3' ? [o.opt] : [])]; // the libraries' -I paths, as the device has them
  const score = async (s) => { const r = await eng.check(s, fns, { headers, extra, report: { context: o.full ? 400 : 3, maxLines: o.full ? 600 : 60 } }); if (!r.ok) return { ok: false, errors: r.errors, score: -1 }; const res = r.results.filter((x) => !x.missing); return { ok: true, r, score: res.length ? res.reduce((n, x) => n + (x.exact ? 1 : x.ratio || 0), 0) / res.length : 0, exact: res.length > 0 && res.every((x) => x.exact) }; };
  const show = (x) => {
    if (!x.ok) { console.log('compile error:\n' + String(x.errors).split('\n').filter((l) => /error/.test(l)).slice(0, 8).join('\n')); return; }
    for (const y of x.r.results) {
      if (y.missing) { console.log(`${y.fn.pretty || y.fn.name}: not in your source (it defines: ${y.have.slice(0, 8).join(', ')})`); continue; }
      console.log(`${(y.fn.pretty || y.fn.name).replace(/turbulenz::boundless::/g, '')}: ${y.exact ? 'MATCHES' : pct(y.ratio)}${y.structure ? `  (structure ${pct(y.structure.ratio)}, ${y.structure.changed} lines differ in shape)` : ''}`);
      if (!y.exact) { if (y.text) console.log(y.text); for (const d of y.diagnosis || []) console.log(`  diagnosis (${d.kind}): ${d.say}`); }
    }
  };
  if (o.search && src.includes('{{')) { // hill climbing over the choices, by structure first
    const ps = parseSweep(src); const axes = ps.axes.map((a) => a.options.map((x) => x.text));
    const build = (ch) => ps.parts.map((p) => (typeof p === 'string' ? p : ps.axes[p.axis].options[ch[p.axis]].text)).join('');
    const sc = async (code) => { const x = await score(code); if (!x.ok) return -1; const y = x.r.results.filter((z) => !z.missing); if (!y.length) return -1; return x.exact ? 1 : y.reduce((n, z) => n + (z.exact ? 1 : z.structure.ratio * 0.999 + z.ratio * 0.001), 0) / y.length; };
    const t0 = Date.now(); const r = await climb(axes, build, sc, { budget: o.search, onStep: (n, b) => process.stderr.write(`\rsearch ${n}/${b}`) });
    const label = (ch) => ch.map((v, i) => ps.axes[i].name + (+v + 1)).join(' ');
    console.log(`\nsearch: ${r.tried} of ${axes.reduce((n, a) => n * a.length, 1)} combinations in ${((Date.now() - t0) / 1000).toFixed(0)} s; best ${label(r.best)} (${r.score >= 1 ? 'MATCH' : 'structure ' + pct(Math.max(0, r.score))})`);
    console.log('steps: ' + r.log.map((x) => `${label(x.ch.split(','))} ${x.s >= 1 ? '✓' : pct(Math.max(0, x.s))}`).join(' → '));
    const out = file.replace(/(\.\w+)?$/, '.best$1'); fs.writeFileSync(out, r.source); console.log(`best written to ${out}\n`);
    show(await score(r.source)); return;
  }
  const sw = src.includes('{{') ? expandSweep(src, o.sweep) : null;
  if (!sw) { const x = await score(src); if (o.json) console.log(JSON.stringify({ score: x.score, exact: x.exact })); else show(x); return; }
  const runs = []; const t0 = Date.now();
  for (const v of sw.variants) { const x = await score(v.source); runs.push({ ...v, ...x }); if (x.exact) break; }
  const ranked = [...runs].sort((a, b) => b.score - a.score); const best = ranked[0];
  console.log(`sweep: ${runs.length} of ${sw.total} combinations in ${((Date.now() - t0) / 1000).toFixed(0)} s${best.exact ? ' — MATCH' : ''}`);
  for (const x of ranked.slice(0, 10)) console.log(`  ${x.score < 0 ? 'error ' : x.exact ? 'MATCH ' : pct(x.score).padStart(6)}  ${x.label}`);
  for (const a of sweepEffects(sw.axes, runs).sort((p, q) => q.spread - p.spread)) console.log(`  ${a.name} (${a.perm ? 'order' : 'choice'}, spread ${pct(a.spread)}): ` + a.per.filter((p) => p.mean != null).map((p) => `${a.perm ? '=' : ''}${p.label} ${pct(p.mean)}`).join(', '));
  fs.writeFileSync(file.replace(/(\.\w+)?$/, '.best$1'), best.source); console.log(`best (${best.label}) written to ${file.replace(/(\.\w+)?$/, '.best$1')}\n`);
  show(best);
}

// ---- the lab: IR, pass dumps, frame and block layout
function labSetup(args, need = 2) {
  const o = { raw: false, opt: false, out: null, src: null, n: 0 }; const pos = [];
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--raw') o.raw = true; else if (a === '--opt') o.opt = true; else if (a === '--out') o.out = args[++i]; else if (a === '--src') o.src = args[++i]; else if (a === '-n') o.n = +args[++i]; else pos.push(a); }
  if (pos.length < need) die('see `node mdt.mjs help`');
  return { o, pos };
}
async function labCtx(srcFile, kitp) { const kit = loadKit(kitp); const eng = await engine(kit); return { kit, eng, headers: headersOf(kit), extra: [...(kit.include || [])], src: fs.readFileSync(srcFile, 'utf8') }; }
async function ir(args) {
  const { o, pos } = labSetup(args); const [file, fn] = pos; const c = await labCtx(file, process.env.MDT_KIT);
  const r = await c.eng.emitIR(c.src, { raw: o.raw, fn, headers: c.headers, extra: c.extra });
  if (!r.ok) die(String(r.errors).slice(0, 3000));
  const text = irNameAll(r.text); const out = o.out || file.replace(/(\.\w+)?$/, o.raw ? '.raw.ll' : '.ll'); fs.writeFileSync(out, text);
  console.log(`${text.split('\n').length} lines of ${o.raw ? 'raw' : 'optimized'} IR written to ${out} (values and blocks named; edit it, then: node mdt.mjs check-ir ${out} ${fn} --src ${file}${o.raw ? ' --opt' : ''})`);
  if (!o.out) console.log(text.split('\n').slice(0, o.n || 60).join('\n'));
}
async function checkIr(args) {
  const { o, pos } = labSetup(args); const [llFile, fn] = pos; if (!o.src) die('check-ir <f.ll> <fn> --src <src.cpp> [--opt]: the source supplies the module around the function');
  const c = await labCtx(o.src, process.env.MDT_KIT); let ll = fs.readFileSync(llFile, 'utf8');
  if (!/^target triple/m.test(ll)) { const m = await c.eng.emitIR(c.src, { raw: o.opt, fn, headers: c.headers, extra: c.extra }); if (!m.ok) die('module: ' + String(m.errors).slice(0, 2000)); ll = m.module.replace(m.text, ll.trim() + '\n'); }
  const r = await c.eng.checkIR(ll, [fn], { opt: o.opt, headers: c.headers, extra: c.extra, report: { context: 3, maxLines: 80 } });
  if (!r.ok) die('IR compile failed:\n' + String(r.errors).slice(0, 3000));
  const y = r.results[0]; if (!y || y.missing) die(`${fn} is not defined by that IR`);
  console.log(`IR ${o.opt ? 'through -O3' : 'codegen only'}: ${y.exact ? 'MATCHES — now find the C++ that gives this IR' : `${pct(y.ratio)} (structure ${pct(y.structure.ratio)}, ${y.structure.changed} lines differ in shape)\n${y.text}`}`);
}
async function passes(args) {
  const { o, pos } = labSetup(args); const [file, fn, ...p] = pos; const c = await labCtx(file, process.env.MDT_KIT);
  const r = await c.eng.afterPass(c.src, fn, p.join(' '), { headers: c.headers, extra: c.extra });
  if (!p.length) { console.log((r.passes || []).join('\n')); return; }
  if (!r.ok) die(r.errors); const lines = r.text.split('\n'); console.log(lines.slice(0, o.n || 400).join('\n') + (lines.length > (o.n || 400) ? `\n… ${lines.length - (o.n || 400)} more (-n)` : ''));
}
async function frameOrLayout(kind, args) {
  const { o, pos } = labSetup(args); const [file, fn] = pos; const c = await labCtx(file, process.env.MDT_KIT);
  const p = await c.eng.pair(c.src, fn, { headers: c.headers, extra: c.extra }); if (!p.ok) die(String(p.errors).slice(0, 2000));
  const s = structure(p.target, p.mine); console.log(`${p.result.exact ? 'MATCHES' : pct(p.result.ratio)}, structure ${pct(s.ratio)}`);
  console.log((kind === 'frame' ? frameReport(p.target, p.mine) : layoutReport(p.target, p.mine, { max: o.n || 80 })).text);
}

const [cmd, ...rest] = process.argv.slice(2);
const cmds = { setup, kit: kitInfo, dis, check, ir, 'check-ir': checkIr, passes, frame: (a) => frameOrLayout('frame', a), layout: (a) => frameOrLayout('layout', a) };
const HELP = `mdt: the device's compiler and differ, in your sandbox. Same Apple clang 10, same scores as the device.
  node mdt.mjs setup                       download the engine (once per sandbox, ~15 MB)
  node mdt.mjs kit [kit.json]              list the kit's functions; write its headers to ./include and sources to ./src
  node mdt.mjs dis <fn> [regex]            the target's instructions
  node mdt.mjs check <src.cpp> [fn…] [--opt -Os] [--sweep N] [--full]
      {{a || b}} and {{perm: s1 ;; s2}} in the source sweep every combination; the best is written to <src>.best.cpp
      --search N hill-climbs over the choices instead (scored by structure), for spaces too big to sweep
  node mdt.mjs ir <src.cpp> <fn> [--raw] [--out f.ll]      the function's LLVM IR after -O3 (--raw: before any pass)
  node mdt.mjs check-ir <f.ll> <fn> --src <src.cpp> [--opt] compile edited IR alone and score it (--opt: through -O3)
  node mdt.mjs passes <src.cpp> <fn> [pass name]           passes that ran, or the function after one
  node mdt.mjs frame <src.cpp> <fn>                        stack frame, saved registers, slots: ours vs the target
  node mdt.mjs layout <src.cpp> <fn>                       the target's blocks in order, ours matched; moved ones starred
Every score line also gives the structure score (registers, stack slots, branch targets masked).
The kit is the newest mdt-kit-*.json in /home/user/uploads or ./ (or MDT_KIT=path). Only the device records a
match: bring the winner back with \`check\` in a dc block.`;
if (!cmds[cmd]) { console.log(HELP); process.exit(cmd ? 1 : 0); }
await cmds[cmd](rest);
