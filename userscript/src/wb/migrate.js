// One-time migration of the earlier record kinds into claims and attachments. Nothing is dropped: a field that has
// no predicate is kept as a note on the same reference, and the counts are reported.
const KMAP = { component: 'comp', system: 'sys', message: 'msg', command: 'cmd', schema: 'tab', technique: 'fx', pass: 'pass', term: 'term', tour: 'tour', doc: 'page', page: 'page', string: 'str', file: 'unit', type: 'type', function: 'fn' };
const PURPOSE = ['summary', 'about', 'purpose', 'notes', 'description'];
const SKIP = new Set(['name', 'kind', 'lang', 'methods', 'fields', 'size', 'bases', 'ksy', 'schema', 'text', 'stops', 'definition', 'asset', 'screen', 'path', 'cxx', ...PURPOSE]);
const NS = /\bturbulenz::boundless::/g;

/** kb: the earlier store; project: {fns, headers}; hasCmd(name). → {events (claims to add), counts} */
export function migrationClaims(kb, project, { hasCmd = () => false, fnRef = (n) => 'fn:' + n } = {}) {
  const ev = []; const counts = { entities: 0, claims: 0, attachments: 0, notes: 0, sources: 0, headers: 0, skipped: 0 };
  const add = (subj, pred, value, extra = {}) => { if (value == null || value === '') return; ev.push({ subj, pred, value, conf: extra.conf || 'likely', by: extra.by || 'agent', ev: [], form: extra.form || null }); if (extra.form) counts.attachments++; else if (pred === 'note') counts.notes++; else counts.claims++; };
  for (const e of kb.list()) {
    if (e.by === 'import' && !['schema', 'layout'].includes(e.kind)) { counts.skipped++; continue; } // derived catalogues are facts now
    counts.entities++;
    const d = e.data || {}; const by = e.by === 'user' ? 'user' : 'agent'; const conf = e.confidence === 'verified' ? 'confirmed' : 'likely';
    let subj;
    if (e.kind === 'layout') subj = 'asset:' + (d.asset || e.name);
    else if (e.kind === 'format') subj = (hasCmd(e.name) ? 'cmd:' : 'msg:') + e.name;
    else if (e.kind === 'header') { add('unit:' + (d.path || e.name), 'header', d.text || '', { form: 'header', by }); counts.headers++; continue; }
    else if (KMAP[e.kind]) subj = `${KMAP[e.kind]}:${e.kind === 'type' ? e.name.replace(NS, '') : e.name}`;
    else subj = `page:${e.kind}-${e.name}`;
    for (const k of PURPOSE) if (typeof d[k] === 'string' && d[k].trim()) { add(subj, k === 'notes' ? 'note' : 'purpose', d[k], { by, conf }); break; }
    if (d.definition) add(subj, 'means', d.definition, { by, conf });
    if (e.title && e.title !== e.name) add(subj, 'name', e.title, { by, conf });
    if (d.ksy) add(subj, 'ksy', d.ksy, { form: 'ksy', by });
    if (d.schema) add(subj, 'schema', JSON.stringify(d.schema, null, 1), { form: 'schema', by });
    if (d.text) add(subj, 'page', d.text, { form: 'page', by });
    if (d.stops) add(subj, 'tour', d.stops.map((s) => `- ${s.ref} ${s.note || ''}`.trim()).join('\n'), { form: 'tour', by });
    if (d.cxx) add(subj, 'struct', d.cxx, { form: 'struct', by });
    if (e.kind === 'type' && Array.isArray(d.fields)) for (const f of d.fields) {
      if (f.off == null) continue; const fs = `${subj}+0x${Number(f.off).toString(16)}`; const c = f.guess ? 'guess' : conf;
      if (f.name) add(fs, 'name', f.name, { by, conf: c }); if (f.type) add(fs, 'type', f.type, { by, conf: c }); if (f.note) add(fs, 'note', f.note, { by });
    }
    if (e.kind === 'type' && d.size) add(subj, 'size', '0x' + Number(d.size).toString(16), { by, conf });
    const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !SKIP.has(k)));
    if (Object.keys(rest).length) add(subj, 'note', JSON.stringify(rest), { by });
    if (e.kind !== 'page' && e.kind !== 'doc' && !KMAP[e.kind] && !['layout', 'format', 'header'].includes(e.kind)) add(subj, 'page', `# ${e.kind} ${e.name}\n\n` + '```json\n' + JSON.stringify(d, null, 1) + '\n```', { form: 'page', by });
  }
  for (const [name, f] of Object.entries(project.fns || {})) {
    const ref = fnRef(name);
    if (f.status === 'matched' && f.source) { ev.push({ subj: ref, pred: 'source', form: 'source', value: f.source, conf: 'matched', by: 'agent', ev: [ref] }); counts.sources++; }
    if (f.note) add(ref, 'note', f.note);
  }
  for (const [path, text] of Object.entries(project.headers || {})) if (!ev.some((x) => x.subj === 'unit:' + path)) { add('unit:' + path, 'header', text, { form: 'header' }); counts.headers++; }
  return { events: ev, counts };
}
