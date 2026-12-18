// The private export: a folder that mirrors the game's source tree, one markdown file per source file, type and
// command, plus claims.jsonl, activity.jsonl and the matched sources. It is saved on this device only.
import { makeZip } from '../zip.js';

const safe = (s) => String(s).replace(/[^\w.\-]+/g, '_').slice(0, 120);
/** Where a source file lives in the game's tree: the part of its build path after src/, else its family folder. */
export function treePath(u, familyOf) { const p = u.path || ''; const m = /\/src\/(.+)$/.exec(p) || /\/(game|engine|native)\/(.+)$/.exec(p); return m ? (m[2] ? m[1] + '/' + m[2] : m[1]) : `${familyOf(u.file).toLowerCase()}/${u.file}`; }

/** deps: {claims, verbs, units(), familyOf, fnRefOf, project, onProgress} → Uint8Array (zip) */
export async function buildExport({ claims, verbs, units, familyOf, fnRefOf, project, onProgress = () => {} }) {
  const enc = new TextEncoder(); const files = [];
  const add = (name, text) => files.push({ name: 'boundless-workbench/' + name, bytes: enc.encode(text) });
  const touched = new Set([...claims.bySubj.keys()].map((s) => s.replace(/[+#@].*$/, '')));
  for (const v of claims.visits) for (const r of v.refs) touched.add(r.replace(/[+#@].*$/, ''));
  const us = units().filter((u) => touched.has('unit:' + u.file) || u.game.some((f) => touched.has(fnRefOf(f)) || project.fns[f.name]?.status));
  let i = 0;
  for (const u of us) {
    onProgress(`Writing ${u.file}…`, i++ / Math.max(1, us.length));
    try { const r = await verbs.look({ args: `unit:${u.file} doc`, quiet: true }); add(`src/${treePath(u, familyOf)}.md`, r.output); } catch {}
    for (const f of u.game) { const s = project.fns[f.name]; if (s?.status === 'matched' && s.source) add(`sources/${treePath(u, familyOf).replace(/\.(cpp|mm)$/, '')}/${safe((f.pretty || f.name).replace(/\(.*$/, '').split('::').pop())}.cpp`, s.source); }
  }
  const types = [...touched].filter((r) => r.startsWith('type:'));
  for (const t of types) { try { const card = await verbs.look({ args: t, quiet: true }); const fields = await verbs.look({ args: t + ' fields n=400', quiet: true }); const hdr = await verbs.look({ args: t + ' header', quiet: true }); add(`types/${safe(t.slice(5).replace(/::/g, '/'))}.md`, `# ${t}\n\n\`\`\`\n${card.output}\n\`\`\`\n\n## Fields\n\n\`\`\`\n${fields.output}\n\`\`\`\n\n## Header\n\n\`\`\`cpp\n${hdr.output}\n\`\`\`\n`); } catch {} }
  for (const c of [...touched].filter((r) => r.startsWith('cmd:'))) { try { const r = await verbs.look({ args: c, quiet: true }); add(`protocol/${safe(c.slice(4))}.md`, `# ${c}\n\n\`\`\`\n${r.output}\n\`\`\`\n`); } catch {} }
  for (const form of ['page', 'tour', 'idiom', 'ksy', 'schema', 'struct', 'header']) for (const c of claims.claims.filter((x) => x.form === form && claims.stateOf(x) === 'current')) add(`${form}s/${safe(c.subj)}.${form === 'ksy' ? 'ksy' : form === 'schema' ? 'json' : form === 'struct' || form === 'header' ? 'h' : 'md'}`, String(c.value));
  add('claims.jsonl', claims.rows().map((r) => JSON.stringify(r)).join('\n') + '\n');
  add('activity.jsonl', claims.rounds.map((r) => JSON.stringify(r)).join('\n') + '\n');
  add('questions.jsonl', claims.questions.map((q) => JSON.stringify({ q: q.q, subj: q.subj, text: q.text, by: q.by, answer: q.answer?.value ?? null })).join('\n') + '\n');
  add('README.md', `# Boundless workbench export\n\nExported ${new Date().toISOString()}. ${claims.claims.length} claims, ${claims.rounds.length} rounds, ${Object.values(project.fns).filter((x) => x.status === 'matched').length} matched functions.\n\nThis contains game data: keep it private, never in the public tools repository.\n`);
  onProgress('', 1);
  return makeZip(files);
}
