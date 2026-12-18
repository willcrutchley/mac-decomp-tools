// A fresh chat starts from a note built from the activity log, not from the old chat's text: the current focus,
// claims made in the last rounds, open questions on that focus, scores in progress and claimed tasks.
import { short } from './claims.js';
import { refsIn } from './refs.js';

export function handoverNote(claims, { tasks = [], agentName = (id) => id, rounds = 8, team = [] } = {}) {
  const last = claims.rounds.slice(-rounds);
  const lastN = last.length ? last[0].n : claims.roundNo + 1;
  const recentClaims = claims.claims.filter((c) => c.round && +String(c.round).split('/').pop() >= lastN);
  // focus: the references visited most in those rounds
  const count = new Map(); for (const v of claims.visits.filter((x) => x.round && +String(x.round).split('/').pop() >= lastN)) for (const r of v.refs) count.set(r, (count.get(r) || 0) + 1);
  const focus = [...count].sort((a, b) => b[1] - a[1]).map((x) => x[0]).filter((r) => /^(fn|type|unit|cmd):/.test(r)).slice(0, 5);
  const scores = new Map(); for (const s of claims.scores) scores.set(s.fn, s); const inProgress = [...scores.values()].filter((s) => !s.exact && s.at > (last[0]?.at || 0)).sort((a, b) => b.ratio - a.ratio).slice(0, 8);
  const qs = claims.open().filter((q) => !focus.length || focus.some((f) => q.subj.startsWith(f.replace(/[+#].*$/, '')))).slice(0, 6);
  const L = ['', '## Carrying on', 'A fresh chat for the same project. The store holds everything recorded so far: `look <ref>` shows it.'];
  if (team.length) L.push(`Team: ${team.join(', ')}.`);
  if (focus.length) L.push(`Focus in the last ${last.length} rounds: ${focus.join(', ')}.`);
  if (recentClaims.length) L.push('Recorded in those rounds:', ...recentClaims.slice(-12).map((c) => `- ${c.subj} ${c.form ? 'write ' + c.form : c.pred} ${c.form ? '' : short(c.value, 60)} (${c.by})`));
  if (inProgress.length) L.push('Scores in progress:', ...inProgress.map((s) => `- fn ${s.fn}: ${(s.ratio * 100).toFixed(1)}% (\`look\` its \`diff\`)`));
  if (qs.length) L.push('Open questions:', ...qs.map((q) => `- q:${q.q} ${q.subj} ${short(q.text, 80)}`));
  const open = tasks.filter((t) => t.state !== 'done'); if (open.length) L.push('Tasks:', ...open.slice(0, 8).map((t) => `- #${t.n} [${t.state} · ${agentName(t.agent) || 'free'}] ${t.title}${t.entity ? ' → ' + t.entity : ''}`));
  const lr = last[last.length - 1]; if (lr) L.push(`Last round (round:${lr.agent}/${lr.n}): ${lr.cmds.map((c) => `${c.tool} ${c.args}`.trim().slice(0, 60) + (c.error ? ' ✗' : '')).join(' · ')}`);
  L.push('Start with `todo`, then carry on.');
  return L.join('\n');
}
export { refsIn };
