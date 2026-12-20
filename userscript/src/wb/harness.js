// The harness: context the device works out by itself and puts in front of the agent on every command, without
// being asked. Each item has a key; a chat is sent an item again only when its content changed, so repeated
// commands stay lean. Context covers the references a command touched and the ones related to them: a function's
// class, its callees, and the same vtable slot in sibling classes.
import { shortName, hexOff, scopeOf } from './refs.js';
import { short } from './claims.js';
import { namesFromKeys, namesFromFormats, returnTypeOf } from './names.js';

const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/**
 * H: {T, FPX, TYPES (async), CDB (async), tm(), claims, fnRef(f), isMatched(f), scoreOf(f), sourceOf(f), actor(),
 *     seen() → per-chat Map key → hash, permuted(fnName) → background permuter result, isGame(f)}
 */
export function makeHarness(H) {
  const callName = (n) => H.T().pretty(n) || n;
  const fieldsTouched = (ins) => new Set(ins.flatMap((i) => [...i.text.matchAll(/\[(?:rdi|rbx|r1[2-5]|r14)\+0x([0-9a-f]+)\]/g)].map((m) => parseInt(m[1], 16))));
  const clsOf = (f) => scopeOf(f.pretty);
  const byOthers = (c) => c.by !== H.actor() && c.by !== 'harness';

  /** Items for one function: [{key, text}] */
  async function fnItems(f, { related = false, light = false } = {}) {
    const t = H.T(), items = []; const ref = H.fnRef(f);
    const ln = H.libNote?.(f); if (ln) return [{ key: 'lib ' + ref, text: ln }];
    let ix = null; try { ix = await H.FPX(); } catch {}
    const ins = t.disasm(f); const done = H.isMatched(f);
    if (done && !related) related = 'matched';
    if (ix && !related && ins.length >= 6) {
      const tw = ix.twins(f);
      if (tw.length) items.push({ key: 'twins ' + ref, text: `${ref} has the same code as ${tw.length}: ${tw.slice(0, 4).map((g) => H.fnRef(g) + (H.isMatched(g) ? ' ✓' : '')).join(', ')}${tw.length > 4 ? ', …' : ''}` });
      const nn = ix.near(f, { min: 0.6, limit: 5 }).filter((r) => !tw.includes(r.fn));
      if (nn.length) items.push({ key: 'near ' + ref, text: `${ref} looks like: ${nn.map((r) => `${H.fnRef(r.fn)} ${Math.round(r.sim * 100)}%${H.isMatched(r.fn) ? ' ✓' : ''}`).join(', ')}` });
      const src = [...tw, ...nn.map((r) => r.fn)].find((g) => H.isMatched(g));
      if (src) { const s = (H.sourceOf(src) || '').split('\n'); items.push({ key: 'src ' + ref, text: `matched source of ${H.fnRef(src)} (start here):\n` + s.slice(0, 14).map((l) => '    ' + l).join('\n') + (s.length > 14 ? `\n    … ${s.length - 14} more lines: look ${H.fnRef(src)} code` : '') }); }
      const id = ix.idiomsIn(f, (g) => t.disasm(g), callName).slice(0, 2);
      if (id.length) items.push({ key: 'idioms ' + ref, text: `common blocks in ${ref}: ` + id.map((x) => `${hexOff(x.at[0])} ${x.len} ins, in ${x.fns} functions (${x.key.split(' ; ').slice(-1)[0].replace(/^call /, '→ ')})`).join('; ') });
    }
    const tm = H.tm();
    if (tm?.size && !related) {
      const sug = tm.suggest(ins, callName).filter((x) => x.from.some((n) => n !== f.name));
      if (sug.length) { const cov = sug.reduce((n, x) => n + x.len, 0) / Math.max(1, ins.length); items.push({ key: 'tm ' + ref, text: `translation memory: ${sug.length} block${sug.length === 1 ? '' : 's'} of ${ref} (${Math.round(cov * 100)}% of its instructions) came from source already matched:\n` + sug.slice(0, 5).map((x) => `    ${hexOff(x.at)} ${x.len} ins ← ${x.src.join(' ⏎ ').slice(0, 140)}  (${x.from.map((n) => H.fnRef(t.fnByName.get(n) || { name: n })).join(', ')})`).join('\n') }); }
    }
    const cls = clsOf(f);
    if (cls && !related) {
      try {
        const votes = await (H.TYPES_FOR ? H.TYPES_FOR(cls) : H.TYPES()); const { fieldTypesOf } = H; const ft = fieldTypesOf(votes, cls); const used = fieldsTouched(ins);
        const mine = ft.filter((x) => used.has(x.off));
        if (mine.length) items.push({ key: 'ftypes ' + ref, text: `field types ${ref} touches (from call prototypes): ` + mine.slice(0, 10).map((x) => `type:${shortName(cls)}${hexOff(x.off)} ${x.type}${x.others?.length ? ' (?)' : ''}`).join(', ') });
      } catch {}
      const props = [...namesFromKeys(ins, callName), ...namesFromFormats(ins)].filter((p) => !H.claims.value(`type:${shortName(cls)}${hexOff(p.off)}`, 'name'));
      if (props.length) items.push({ key: 'names ' + ref, text: `names found in ${ref} (accept with \`say ok …\`): ` + props.slice(0, 6).map((p) => `type:${shortName(cls)}${hexOff(p.off)} ${p.name} <- ${ref}${hexOff(p.at)}`).join('; ') });
    }
    if (!related && !light && !done && !H.claims.value(ref, 'type')) { const rt = returnTypeOf(ins); if (rt && rt !== 'void') items.push({ key: 'ret ' + ref, text: `${ref} returns ${rt === 'pointer' ? 'a pointer or 64-bit value' : rt} (in ${rt === 'float' || rt === 'double' ? 'xmm0' : rt === 'bool' ? 'al' : rt === 'int' ? 'eax' : 'rax'} at ret)` }); }
    // claims and questions other agents left on it, and on the fields it touches
    // a note that declares a ceiling is a hypothesis, and it steers everyone away: challenge it with the method
    if (!done) { const ceil = H.claims.current(ref, { deep: true }).find((c) => /\b(ceiling|irreducible|cannot match|can't match|do not (keep )?(rewrit|adopt|attack)|stop attacking)/i.test(String(c.value || ''))); if (ceil) items.push({ key: 'ceiling ' + ref, text: `${ref} has a note calling it a ceiling (${ceil.by}). Treat that as unproven: ceilings in this project have been matched later. Explain the remaining diff instruction by instruction, then sweep the shapes it could take ({{a || b}}, {{perm: …}}) in one check.` }); }
    const cl = H.claims.current(ref, { deep: true }).filter(byOthers);
    if (cls) { const used = fieldsTouched(ins); for (const off of used) cl.push(...H.claims.current(`type:${shortName(cls)}${hexOff(off)}`).filter(byOthers)); }
    if (cl.length) items.push({ key: 'claims ' + ref, text: `known about ${ref}: ` + cl.slice(0, 8).map((c) => `${c.subj} ${c.pred === 'name' ? '' : c.pred + ' '}${c.form ? '(' + c.form + ')' : short(c.value, 50)} (${H.claims.confOf(c)}, ${c.by})`).join('; ') });
    const qs = H.claims.open(ref); if (qs.length) items.push({ key: 'q ' + ref, text: `open questions: ` + qs.slice(0, 4).map((q) => `q:${q.q} ${q.subj} ${short(q.text, 70)}`).join('; ') });
    const per = H.permuted?.(f.name); if (per && per.score > per.from + 1e-9) items.push({ key: 'perm ' + ref, text: `between rounds the harness tried ${per.tried} rewrites of your source for ${ref}: ${per.score >= 1 ? 'MATCH' : (per.score * 100).toFixed(1) + '%'} (was ${(per.from * 100).toFixed(1)}%) with ${per.steps.join(' + ') || 'nothing better'}${per.score > per.from ? `: look ${ref} permuted` : ''}` });
    return items;
  }

  /** Related references: the class, game callees, the same slot in sibling classes. */
  async function relatedItems(f) {
    const t = H.T(), items = []; const ref = H.fnRef(f);
    const calls = t.callees(f).map((c) => t.fnByName.get(c.name)).filter((g) => g && H.isGame(g) && g !== f);
    { const libs = [...new Set(t.callees(f).map((c) => t.fnByName.get(c.name)).filter((g) => g && !H.isGame(g)).map((g) => H.libOf?.(g)).filter((id) => id && !['std', 'runtime'].includes(id)))]; if (libs.length) items.push({ key: 'libcalls ' + ref, text: `${ref} calls into ${libs.map((id) => 'lib:' + id).join(', ')}: include their real headers, never re-declare them.` }); }
    const done = calls.filter((g) => H.isMatched(g)); const part = calls.filter((g) => !H.isMatched(g) && H.scoreOf(g));
    if (done.length || part.length) items.push({ key: 'callees ' + ref, text: `callees of ${ref}: ` + [...done.slice(0, 4).map((g) => H.fnRef(g) + ' ✓'), ...part.slice(0, 3).map((g) => `${H.fnRef(g)} ${(H.scoreOf(g) * 100).toFixed(0)}%`)].join(', ') + (calls.length > done.length + part.length ? `; ${calls.length - done.length - part.length} not started` : '') });
    try {
      const db = await H.CDB(); const cls = clsOf(f); const c = cls && db.classes.get(cls);
      if (c?.bases?.length) {
        const slots = db.slots(c); const i = slots.findIndex((s) => s.fn === f.name);
        if (i >= 0) {
          const base = db.classes.get(c.bases[0].name); const sib = [];
          for (const d of base?.derived || []) { if (d === cls) continue; const dc = db.classes.get(d); const s = dc && db.slots(dc)[i]; if (s?.owner === 'own' && s.fn) { const g = t.fnByName.get(s.fn); if (g) sib.push(g); } }
          const m = sib.filter((g) => H.isMatched(g));
          if (sib.length) items.push({ key: 'slot ' + ref, text: `vtable slot #${i} of ${ref} is also overridden by ${sib.length} sibling${sib.length === 1 ? '' : 's'}${m.length ? `, ${m.length} matched: ${m.slice(0, 3).map((g) => H.fnRef(g) + ' ✓').join(', ')}` : ''}` });
        }
      }
    } catch {}
    return items;
  }

  /** Context for what a command touched. refs: resolved references [{kind, obj, ref}]. → text block or '' */
  async function context(refs, { verb = '' } = {}) {
    const seen = H.seen(); const out = []; const done = new Set();
    for (const r of refs.slice(0, 4)) {
      if (done.has(r.ref)) continue; done.add(r.ref);
      let items = [];
      try {
        if (r.kind === 'fn' && r.obj) { items = await fnItems(r.obj, { light: verb === 'todo' }); if (['look', 'check'].includes(verb)) items.push(...(await relatedItems(r.obj))); }
        else if (r.kind === 'lib') { const s = H.libSummary?.(r.name); if (s) items.push({ key: 'lib ' + r.ref, text: s }); }
        else if (r.kind === 'type') {
          const cl = H.claims.current(r.ref, { deep: true }).filter(byOthers);
          if (cl.length) items.push({ key: 'claims ' + r.ref, text: `known about ${r.ref}: ${cl.length} claim${cl.length === 1 ? '' : 's'} by others, e.g. ` + cl.slice(-5).map((c) => `${c.subj} ${c.form ? '(' + c.form + ')' : short(c.value, 40)}`).join('; ') });
          const qs = H.claims.open(r.ref); if (qs.length) items.push({ key: 'q ' + r.ref, text: 'open questions: ' + qs.slice(0, 4).map((q) => `q:${q.q} ${q.subj} ${short(q.text, 70)}`).join('; ') });
        } else {
          const cl = H.claims.current(r.ref, { deep: true }).filter(byOthers);
          if (cl.length) items.push({ key: 'claims ' + r.ref, text: `known about ${r.ref}: ` + cl.slice(-5).map((c) => `${c.subj} ${c.pred} ${c.form ? '(' + c.form + ')' : short(c.value, 50)}`).join('; ') });
        }
      } catch {}
      for (const it of items) { const h = hashOf(it.text); if (seen.get(it.key) === h) continue; seen.set(it.key, h); out.push(it.text); }
    }
    if (seen.size > 2000) { const ks = [...seen.keys()].slice(0, seen.size - 1500); for (const k of ks) seen.delete(k); }
    return out.length ? 'harness:\n' + out.map((l) => '  ' + l.replace(/\n/g, '\n  ')).join('\n') : '';
  }
  return { context, fnItems, relatedItems };
}
