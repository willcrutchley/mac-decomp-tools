// Export the knowledge store as plain files for the GitHub repo: headers, Kaitai specs, the protocol as YAML,
// one Markdown page per entity, an index and the full store as JSON. Everything here is the agent's own
// reconstruction (names, layouts, prose, addresses): no game bytes are ever written.
import { KINDS, refsOf, typeHeader, typeDeps, typeHeaderPath } from './model.js';

const safe = (s) => String(s).replace(/::/g, '/').replace(/[^\w./+-]/g, '_').replace(/^\/+/, '');
const hex = (n) => (typeof n === 'number' ? '0x' + n.toString(16) : String(n));

function yaml(v, ind = '') {
  if (v == null) return 'null';
  if (Array.isArray(v)) return v.length ? '\n' + v.map((x) => `${ind}- ${typeof x === 'object' && x ? yaml(x, ind + '  ').trimStart() : yaml(x, ind + '  ')}`).join('\n') : '[]';
  if (typeof v === 'object') { const ks = Object.keys(v).filter((k) => v[k] !== undefined); return ks.length ? '\n' + ks.map((k) => `${ind}${k}: ${typeof v[k] === 'object' && v[k] ? yaml(v[k], ind + '  ') : yaml(v[k], ind + '  ')}`).join('\n') : '{}'; }
  if (typeof v === 'string') return /^[\w./:@+-]+$/.test(v) && !/^(true|false|null|\d)/.test(v) ? v : JSON.stringify(v);
  return String(v);
}

export function pagePath(e) { return `docs/${e.kind}/${safe(e.name)}.md`; }

/** One entity as Markdown: title, confidence, its data, evidence, links in and out. */
export function entityMarkdown(kb, e) {
  const L = [`# ${e.title || e.name}`, '', `*${KINDS[e.kind]?.label || e.kind}* · ${e.confidence}${e.image && e.image !== 'main' ? ` · image ${e.image}` : ''} · updated ${new Date(e.updated).toISOString().slice(0, 10)} by ${e.by}`, ''];
  const d = e.data || {};
  if (e.kind === 'page') L.push(d.text || '');
  else if (e.kind === 'type') {
    if (d.fields?.length) {
      L.push('| Offset | Size | Type | Name | Note |', '|---|---|---|---|---|');
      for (const f of [...d.fields].sort((a, b) => a.off - b.off)) L.push(`| ${hex(f.off)} | ${f.size ?? ''} | \`${f.type || ''}\` | ${f.name || ''} | ${[f.guess ? 'guess' : '', f.note || ''].filter(Boolean).join(': ')} |`);
      L.push('');
    }
    L.push('```' + (d.lang === 'objc' ? 'objc' : 'cpp'), typeHeader(d, e.name).trim(), '```');
  } else {
    for (const [k, v] of Object.entries(d)) {
      if (v == null || v === '') continue;
      if (typeof v === 'string' && v.includes('\n')) L.push(`**${k}**`, '', '```', v, '```', '');
      else L.push(`- **${k}**: ${typeof v === 'object' ? '`' + JSON.stringify(v) + '`' : v}`);
    }
  }
  if (e.evidence?.length) { L.push('', '## Evidence'); for (const x of e.evidence) L.push(`- ${x.type}: \`${x.ref}\`${x.note ? ' — ' + x.note : ''}`); }
  if (e.warnings?.length) { L.push('', '## Open questions'); for (const w of e.warnings) L.push(`- ${w}`); }
  const out = refsOf(e).filter((r) => r.kind !== 'fn');
  const back = kb.backlinks(e.id);
  if (out.length || back.length) {
    L.push('', '## Links');
    for (const r of out) { const t = kb.resolve(r.kind === '*' ? r.target : `${r.kind}:${r.target}`) || kb.resolve(r.target, r.kind === '*' ? null : r.kind); L.push(`- ${r.field} → ${t ? `[${t.name}](/${pagePath(t)})` : r.target}`); }
    for (const b of back) L.push(`- linked from [${b.name}](/${pagePath(b)}) (${b.kind})`);
  }
  return L.join('\n') + '\n';
}

/** All files: {path: text}. */
export function exportFiles(kb) {
  const files = {};
  const all = kb.list().sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  for (const e of all) {
    files[pagePath(e)] = entityMarkdown(kb, e);
    if (e.kind === 'type') files[typeHeaderPath(e.name)] = typeHeader(e.data || {}, e.name, { includes: typeDeps(e.data || {}, e.name, (id) => kb.resolve(id, 'type')).filter((x) => x.data.lang !== 'objc').map((x) => typeHeaderPath(x.name)) });
    if (e.kind === 'header' && e.data?.text) files[`include/${safe(e.data.path || e.name)}`] = e.data.text;
    if (e.kind === 'format' && e.data?.ksy) files[`formats/${safe(e.name)}.ksy`] = e.data.ksy;
  }
  const msgs = all.filter((e) => e.kind === 'message');
  if (msgs.length) files['protocol/messages.yaml'] = '# Network messages, reconstructed from the client binary\nmessages:' + yaml(msgs.map((m) => ({ name: m.name, ...m.data, confidence: m.confidence })), '  ') + '\n';
  const flows = all.filter((e) => e.kind === 'flow');
  if (flows.length) files['protocol/flows.yaml'] = 'flows:' + yaml(flows.map((f) => ({ name: f.name, steps: f.data?.steps || [] })), '  ') + '\n';
  const eps = all.filter((e) => e.kind === 'endpoint');
  if (eps.length) files['protocol/endpoints.yaml'] = 'endpoints:' + yaml(eps.map((x) => ({ name: x.name, ...x.data })), '  ') + '\n';
  const st = kb.stats();
  const idx = ['# Boundless: reconstructed documentation', '', `${st.total} entries: ${Object.entries(st.kinds).map(([k, n]) => `${n} ${KINDS[k]?.label.toLowerCase() || k}${n > 1 ? 's' : ''}`).join(', ')}. Confidence: ${st.confidence.verified} verified, ${st.confidence.partial} partial, ${st.confidence.unverified} unverified.`, ''];
  for (const k of Object.keys(KINDS)) {
    const es = all.filter((e) => e.kind === k); if (!es.length) continue;
    idx.push(`## ${KINDS[k].label}s`, '', ...es.map((e) => `- [${e.title || e.name}](${pagePath(e).slice(5)}) · ${e.confidence}`), '');
  }
  files['docs/index.md'] = idx.join('\n');
  files['kb.json'] = JSON.stringify(all.map(({ id, kind, name, title, image, data, evidence, warnings, confidence, updated, by }) => ({ id, kind, name, title, image, data, evidence, warnings, confidence, updated, by })), null, 1);
  return files;
}
