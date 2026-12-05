// Execute dc commands against the engine and the project. Each returns {output, summary, data}.
import { kvGet, kvSet } from './store.js';
import { PAGER } from './protocol.js';

const hex = (n) => '0x' + n.toString(16);
const pct = (r) => (r * 100).toFixed(1) + '%';

export function makeTools(ctx) {
  // ctx: {engine, project, save(), onProgress(label, f)}
  const T = () => {
    if (!ctx.engine?.target) throw new Error('No binary loaded on the device yet (Setup → Load binary).');
    return ctx.engine.target;
  };
  const statusOf = (f) => {
    const s = ctx.project.fns[f.name];
    return s?.status === 'matched' ? 'MATCHED' : s?.status === 'attempted' ? `attempted ${pct(s.best || 0)}` : '';
  };
  const line = (f) => `${hex(f.addr)}  ${String(f.size).padStart(5)} B  ${f.pretty || f.name}${statusOf(f) ? '  [' + statusOf(f) + ']' : ''}`;

  async function ensureXrefs() {
    const t = T();
    if (t.xrefs) return t.xrefs;
    const key = 'xrefs:' + ctx.project.binary?.sha;
    const cached = await kvGet(key);
    if (cached) { t.xrefs = cached; return cached; }
    ctx.onProgress?.('Indexing calls and strings (once)…', 0);
    // Yield between chunks so the page stays responsive.
    const fns = t.functions, callers = new Map(), strings = new Map();
    for (let k = 0; k < fns.length; k++) {
      for (const i of t.disasm(fns[k])) {
        if (!i.ref) continue;
        const n = i.ref.norm;
        if (n.startsWith('str:')) { const s = n.slice(4); if (!strings.has(s)) strings.set(s, new Set()); strings.get(s).add(k); }
        else if (/^(call|jmp)\b/.test(i.text)) { if (!callers.has(n)) callers.set(n, new Set()); callers.get(n).add(k); }
      }
      if (k % 400 === 0) { ctx.onProgress?.('Indexing calls and strings (once)…', k / fns.length); await new Promise((r) => setTimeout(r, 0)); }
    }
    const x = { callers: {}, strings: {} };
    for (const [n, s] of callers) x.callers[n] = [...s];
    for (const [n, s] of strings) x.strings[n] = [...s];
    t.xrefs = x;
    await kvSet(key, x);
    ctx.onProgress?.('', 1);
    return x;
  }

  const tools = {
    async info() {
      const t = T(), i = t.info(), p = ctx.project.progress(t.functions.length);
      return {
        output: [
          `${i.id} (${i.kind}), min macOS ${i.minos}, SDK ${i.sdk}`,
          `code: ${(i.textSize / 1048576).toFixed(1)} MB, ${i.functions} functions, ${i.imports} imports`,
          `links: ${i.dylibs.map((d) => d.split('/').pop()).join(', ')}`,
          `compiler: Apple clang 10.0.0, -O3 objective-c++ c++14 (see brief)`,
          `progress: ${p.matched} matched, ${p.attempted} attempted`,
          `headers: ${Object.keys(ctx.project.headers).join(', ') || 'none'}`,
        ].join('\n'),
        summary: `${i.functions} functions`,
      };
    },

    async find({ args }) {
      if (!args) throw new Error('find needs a pattern.');
      const hits = T().find(args, 60);
      return { output: hits.length ? hits.map(line).join('\n') + (hits.length === 60 ? '\n… (first 60; narrow the pattern)' : '') : 'No matches.', summary: `${hits.length} hits` };
    },

    async more() {
      const p = PAGER.shift();
      if (!p) return { output: 'Nothing more is waiting.', summary: 'nothing pending' };
      return { output: `(continued from: ${p.tool})\n` + p.rest, summary: 'next part' };
    },

    async disasm({ args }) {
      const t = T(), f = t.resolveFunction(args);
      const ins = t.disasm(f);
      const st = ctx.project.fns[f.name];
      const head = [`${f.pretty || f.name}`, `mangled ${f.name}  at ${hex(f.addr)}  ${f.size} bytes  ${ins.length} instructions${st?.status ? '  [' + statusOf(f) + ']' : ''}`];
      if (f.aliases?.length) head.push('aliases: ' + f.aliases.join(', '));
      if (st?.note) head.push('note: ' + st.note);
      const body = ins.map((i) => `${('+' + i.off.toString(16)).padStart(6)}  ${i.text}`);
      return { output: head.join('\n') + '\n\n' + body.join('\n'), summary: `${ins.length} instructions`, data: { fn: f.name } };
    },

    async xrefs({ args }) {
      const t = T(), f = t.resolveFunction(args);
      const x = await ensureXrefs();
      const callerIdx = new Set([...(x.callers[f.name] || []), ...((f.aliases || []).flatMap((a) => x.callers[a] || []))]);
      const callers = [...callerIdx].map((k) => t.functions[k]).slice(0, 40);
      const callees = t.callees(f).slice(0, 60);
      return {
        output: `${f.pretty || f.name}\n\ncalled by (${callerIdx.size}):\n${callers.map((c) => '  ' + line(c)).join('\n') || '  (none found — maybe only via pointers/vtables)'}${callerIdx.size > 40 ? '\n  …' : ''}\n\ncalls (${callees.length}):\n${callees.map((c) => `  ${c.n > 1 ? c.n + '× ' : ''}${t.pretty(c.name)}`).join('\n') || '  (none)'}`,
        summary: `${callerIdx.size} callers, ${callees.length} callees`,
      };
    },

    async strings({ args }) {
      if (!args) throw new Error('strings needs a pattern.');
      const t = T(), x = await ensureXrefs();
      let re;
      try { re = new RegExp(args, 'i'); } catch { re = new RegExp(args.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const out = [];
      for (const [s, users] of Object.entries(x.strings)) {
        if (!re.test(s)) continue;
        out.push(`${JSON.stringify(s.length > 120 ? s.slice(0, 120) + '…' : s)}\n    used by: ${users.slice(0, 6).map((k) => t.functions[k].pretty || t.functions[k].name).join('; ')}${users.length > 6 ? ` (+${users.length - 6})` : ''}`);
        if (out.length >= 40) break;
      }
      return { output: out.join('\n') || 'No matching strings referenced from code.', summary: `${out.length} strings` };
    },

    async check({ args, sections }) {
      const source = sections.source;
      if (!source?.trim()) throw new Error('check needs `=== source` with the C++ to compile.');
      const t = T();
      const refs = args ? splitRefs(args) : [];
      ctx.onProgress?.('Compiling…', 0.2);
      const r = await ctx.engine.check(source, refs, { headers: ctx.project.headers, report: { context: 2, maxLines: 140 } });
      ctx.onProgress?.('', 1);
      if (!r.ok) return { output: `Compile failed (${r.ms} ms):\n${r.errors.slice(0, 6000)}`, summary: 'compile error', data: { ok: false } };
      const lines = [];
      if (r.errors) lines.push('Compiler warnings:\n' + r.errors.slice(0, 1500) + '\n');
      if (!r.results.length) lines.push(`Compiled, but none of its functions exist in the binary under these names. Your object defines:\n${r.objFunctions.slice(0, 30).map((n) => '  ' + n).join('\n')}\nCheck the namespaces, parameter types and const-ness: the mangled name must be identical.`);
      const sums = [];
      for (const x of r.results) {
        const name = x.fn.pretty || x.fn.name;
        if (x.missing) {
          lines.push(`✗ ${name}: not in your object. Expected mangled name ${x.fn.name}. Your object has:\n${x.have.slice(0, 20).map((n) => '  ' + n).join('\n')}`);
          sums.push('missing');
          continue;
        }
        ctx.project.recordCheck(x.fn.name, x.ratio, x.exact, source);
        if (x.exact) { lines.push(`✓ ${name}: MATCHES (${x.targetCount} instructions)`); sums.push('✓'); }
        else {
          lines.push(`≈ ${name}: ${pct(x.ratio)} (${x.equal} of ${x.targetCount} target instructions line up; yours has ${x.mineCount})\n-  only in the original   +  only in yours\n${x.text}`);
          sums.push(pct(x.ratio));
        }
      }
      ctx.save();
      lines.push(`\n(compiled in ${(r.ms / 1000).toFixed(1)} s)`);
      return { output: lines.join('\n'), summary: sums.join(' ') || 'no functions', data: { results: r.results.map((x) => ({ name: x.fn.name, pretty: x.fn.pretty, exact: x.exact, ratio: x.ratio, text: x.text, missing: x.missing })) } };
    },

    async header({ args, sections }) {
      const name = (args || '').trim().replace(/^["<]|[">]$/g, '');
      if (!/^[\w./-]+\.(h|hpp|hh|inc)$/.test(name)) throw new Error('header needs a file name like boundless_types.h');
      if (sections.content != null) {
        const was = ctx.project.headers[name];
        ctx.project.headers[name] = sections.content + '\n';
        ctx.save();
        return { output: `${was == null ? 'Created' : 'Replaced'} ${name} (${sections.content.split('\n').length} lines). #include "${name}" to use it.`, summary: was == null ? 'created' : 'replaced' };
      }
      const h = ctx.project.headers[name];
      if (h == null) throw new Error(`No header ${name}. Existing: ${Object.keys(ctx.project.headers).join(', ') || 'none'}`);
      return { output: h, summary: `${h.split('\n').length} lines` };
    },

    async headers() {
      const hs = Object.entries(ctx.project.headers);
      return { output: hs.map(([n, t]) => `${n}  (${t.split('\n').length} lines)`).join('\n') || 'No headers yet.', summary: `${hs.length} headers` };
    },

    async source({ args }) {
      const f = T().resolveFunction(args);
      const s = ctx.project.fns[f.name];
      if (!s?.source) return { output: `No source saved for ${f.pretty || f.name} yet.`, summary: 'none' };
      return { output: `// best: ${pct(s.best || 0)}${s.status === 'matched' ? ' (MATCHED)' : ''}\n${s.source}`, summary: s.status === 'matched' ? 'matched' : pct(s.best || 0) };
    },

    async note({ args, sections }) {
      const f = T().resolveFunction(args);
      if (!sections.text?.trim()) throw new Error('note needs `=== text`.');
      ctx.project.fn(f.name).note = sections.text.trim();
      ctx.save();
      return { output: `Noted on ${f.pretty || f.name}.`, summary: 'saved' };
    },

    async status() {
      const t = T(), p = ctx.project.progress(t.functions.length);
      const recent = Object.entries(ctx.project.fns).filter(([, v]) => v.status).sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0)).slice(0, 15);
      return {
        output: `${p.matched} matched, ${p.attempted} attempted, of ${p.total} functions.\n\nRecent:\n${recent.map(([n, v]) => `  ${v.status === 'matched' ? '✓' : pct(v.best || 0).padStart(6)}  ${t.pretty(n)}`).join('\n') || '  (none)'}`,
        summary: `${p.matched} matched`,
      };
    },
  };
  return tools;
}

/** Split "a(int, b) c" style lists: commas inside parentheses/templates don't split. */
export function splitRefs(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if ('(<['.includes(ch)) depth++;
    if (')>]'.includes(ch)) depth--;
    if (depth === 0 && (ch === ';' || ch === '\n')) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  // Space-separated plain names (no parentheses) are several refs.
  return out.flatMap((r) => (/[(<]/.test(r) ? [r] : r.split(/\s+/)));
}
