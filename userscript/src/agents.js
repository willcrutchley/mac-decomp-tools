// Several agents on one binary. The page you have open (the hub) is the lead's chat; other agents are Arena chats
// opened in frames on the same page, so on an iPhone they all run while this one page is in front. They share one
// engine and one knowledge store: a frame sends its commands here, the hub runs them as that agent and returns the
// results. Agents coordinate through tasks, claims (a lease on an entry while an agent works on it), and short
// messages to each other; they can ask the user a question (through Hark when it is set up, otherwise in the
// workspace) and leave wishes for tooling that would have helped.
import { kvGet, kvSet } from './store.js';

export const ROLES = {
  lead: { label: 'Lead', about: 'plans the work, hands out tasks, reviews what others write and settles clashes', area: [] },
  network: { label: 'Network', about: 'messages, flows, state machines, endpoints and their payload formats', area: ['message', 'flow', 'states', 'endpoint'] },
  render: { label: 'Render', about: 'render passes, techniques, shaders and the frame graph', area: ['pass', 'technique'] },
  ecs: { label: 'ECS', about: 'components, systems and their update order', area: ['component', 'system'] },
  formats: { label: 'Formats', about: 'file formats (Kaitai), game data schemas and GUI layouts', area: ['format', 'schema', 'layout'] },
  types: { label: 'Types', about: 'classes, structs and enums: layouts, vtables and headers', area: ['type', 'header'] },
  code: { label: 'Code', about: 'matching decompilation of functions into readable C++', area: ['function', 'file'] },
  free: { label: 'General', about: 'whatever the lead hands out', area: [] },
};

export const AG = { list: [], tasks: [], claims: {}, wishes: [], asks: [], inbox: {}, seq: 1, onChange: () => {} };
let key = 'agents:default';
export async function loadAgents(projectId) {
  key = 'agents:' + projectId;
  const s = (await kvGet(key).catch(() => null)) || {};
  Object.assign(AG, { list: s.list || [], tasks: s.tasks || [], claims: s.claims || {}, wishes: s.wishes || [], asks: s.asks || [], inbox: s.inbox || {}, seq: s.seq || 1 });
  if (!AG.list.some((a) => a.id === 'lead')) AG.list.unshift({ id: 'lead', name: 'Lead', role: 'lead', path: null, status: {}, created: Date.now() });
  // wishes are kept for the user across projects as well
  const w = (await kvGet('wishes').catch(() => null)) || [];
  for (const x of w) if (!AG.wishes.some((y) => y.id === x.id)) AG.wishes.push(x);
}
let saveT = null;
export function saveAgents() { clearTimeout(saveT); saveT = setTimeout(() => { const { onChange, ...s } = AG; kvSet(key, JSON.parse(JSON.stringify(s))).catch(() => {}); kvSet('wishes', AG.wishes).catch(() => {}); }, 300); AG.onChange(); }

export const agentById = (id) => AG.list.find((a) => a.id === id) || null;
export const agentByName = (n) => { const s = String(n || '').replace(/^@/, '').replace(/^["']|["']$/g, '').trim().toLowerCase(); return AG.list.find((a) => a.name.toLowerCase() === s || a.id === s) || null; };
/**
 * An agent named at the start of `text` ("@Network 2 hello", "@\"Network 2\" hello", "Network 2 hello"): the longest
 * agent name that fits, so names with spaces work. Returns {agent, rest} or null.
 */
export function leadingAgent(text) {
  const t = String(text || '').trim().replace(/^@/, '');
  const q = /^["']([^"']+)["']\s*([\s\S]*)$/.exec(t);
  if (q) { const a = agentByName(q[1]); return a ? { agent: a, rest: q[2] } : null; }
  const byLen = [...AG.list].sort((x, y) => y.name.length - x.name.length);
  for (const a of byLen) { const n = a.name.toLowerCase(); const lt = t.toLowerCase(); if (lt === n || lt.startsWith(n + ' ') || lt.startsWith(n + '\n') || lt.startsWith(n + ':') || lt.startsWith(n + ',')) return { agent: a, rest: t.slice(a.name.length).replace(/^[:,]?\s*/, '') }; }
  const w = /^(\S+)\s*([\s\S]*)$/.exec(t); const a = w && agentByName(w[1]); return a ? { agent: a, rest: w[2] } : null;
}
export const workers = () => AG.list.filter((a) => a.id !== 'lead');
/** Agents on the same part; the team lead is the one marked, else the oldest. */
export const teamOf = (role) => AG.list.filter((a) => a.id !== 'lead' && a.role === role);
export const teamLead = (role) => { const t = teamOf(role); return t.length < 2 ? null : t.find((a) => a.teamLead) || t[0]; };
export const isTeamLead = (a) => !!a && teamLead(a.role)?.id === a.id;
export function setTeamLead(id) { const a = agentById(id); if (!a) return; for (const x of teamOf(a.role)) x.teamLead = x.id === id; saveAgents(); }
export function addAgent(role = 'free', name = null) {
  const base = name || ROLES[role]?.label || 'Agent';
  let n = base, i = 2; while (AG.list.some((a) => a.name.toLowerCase() === n.toLowerCase())) n = base + ' ' + i++;
  const a = { id: 'a' + AG.seq++, name: n, role, path: null, status: {}, created: Date.now(), paused: false };
  AG.list.push(a); saveAgents(); return a;
}
export function removeAgent(id) {
  if (id === 'lead') return;
  AG.list = AG.list.filter((a) => a.id !== id);
  for (const [k, c] of Object.entries(AG.claims)) if (c.agent === id) delete AG.claims[k];
  for (const t of AG.tasks) if (t.agent === id && t.state !== 'done') { t.agent = null; t.state = 'open'; }
  saveAgents();
}

// ---------------------------------------------------------------- claims
const liveClaim = (id, now = Date.now()) => { const c = AG.claims[id]; return c && c.until > now ? c : null; };
export const claimsOf = (agentId) => Object.entries(AG.claims).filter(([, c]) => c.agent === agentId && c.until > Date.now()).map(([id, c]) => ({ id, ...c }));
const hhmm = (t) => new Date(t).toTimeString().slice(0, 5);
/**
 * The knowledge store calls this before an agent writes `id`: another agent's live claim refuses the write;
 * otherwise the writer gets (or renews) a 20-minute claim, so the next agent sees who is working on it.
 */
export function guardWrite(actor, id) {
  if (!actor || !id) return;
  const c = liveClaim(id);
  if (c && c.agent !== actor) {
    const who = agentById(c.agent)?.name || c.agent;
    throw new Error(`${id} is being worked on by ${who} until ${hhmm(c.until)}${c.note ? ` (${c.note})` : ''}. Send them a note with \`tell @${who} …\`, pick another task, or ask the lead.`);
  }
  if (AG.list.length > 1) { AG.claims[id] = { agent: actor, until: Math.max(c?.until || 0, Date.now() + 20 * 60e3), note: c?.note || '', at: c?.at || Date.now() }; saveAgents(); }
}

// ---------------------------------------------------------------- deliveries to an agent (with its next results)
export function deliver(agentId, text) { (AG.inbox[agentId] ||= []).push({ at: Date.now(), text }); saveAgents(); }
export function takeInbox(agentId) { const m = AG.inbox[agentId] || []; if (!m.length) return ''; AG.inbox[agentId] = []; saveAgents(); return m.map((x) => x.text).join('\n\n'); }

// ---------------------------------------------------------------- tools for the agents
/** ctx: {actor() → agent id, hark() → hark client or null, needYou(text) → tell the user} */
export function makeAgentTools(ctx) {
  const me = () => agentById(ctx.actor() || 'lead') || AG.list[0];
  const taskRow = (t) => `#${t.n} [${t.state}${t.agent ? ' · ' + (agentById(t.agent)?.name || t.agent) : ''}] ${t.title}${t.entity ? ' → ' + t.entity : ''}${t.note ? ' — ' + t.note : ''}`;
  const findTask = (s) => AG.tasks.find((t) => t.n === Number(String(s).replace(/^#/, '')));
  return {
    agents: async () => {
      const lines = AG.list.map((a) => { const cl = claimsOf(a.id); return `${a.name}${a.id === me().id ? ' (you)' : ''} — ${ROLES[a.role]?.label || a.role}: ${ROLES[a.role]?.about || ''}\n   now: ${a.status?.state || 'idle'}${a.status?.current ? ' · ' + a.status.current : ''}${cl.length ? `\n   working on: ${cl.map((c) => c.id).join(', ')}` : ''}`; });
      return { output: `${AG.list.length} agent${AG.list.length === 1 ? '' : 's'} share this binary and its knowledge store:\n` + lines.join('\n'), summary: `${AG.list.length} agents` };
    },
    claim: async ({ args }) => {
      const [verb, ...rest] = String(args || '').trim().split(/\s+/);
      if (!verb) { const all = Object.entries(AG.claims).filter(([, c]) => c.until > Date.now()); return { output: all.length ? all.map(([id, c]) => `${id} — ${agentById(c.agent)?.name || c.agent} until ${hhmm(c.until)}${c.note ? ' · ' + c.note : ''}`).join('\n') : 'Nothing is claimed.', summary: `${all.length} claimed` }; }
      if (verb === 'release') { let n = 0; for (const id of rest) if (AG.claims[id]?.agent === me().id) { delete AG.claims[id]; n++; } saveAgents(); return { output: `Released ${n}.`, summary: 'released' }; }
      const id = verb; const mins = Math.max(5, Math.min(90, Number(rest[0]) || 30)); const note = rest.slice(Number(rest[0]) ? 1 : 0).join(' ');
      const c = liveClaim(id);
      if (c && c.agent !== me().id) return { output: `Not claimed: ${agentById(c.agent)?.name || c.agent} holds ${id} until ${hhmm(c.until)}.`, summary: 'rejected' };
      AG.claims[id] = { agent: me().id, until: Date.now() + mins * 60e3, note, at: Date.now() }; saveAgents();
      return { output: `${id} is yours until ${hhmm(AG.claims[id].until)}. Others cannot write it until then; writing it renews the claim.`, summary: 'claimed' };
    },
    task: async ({ args, sections }) => {
      const s = String(args || '').trim(); const [verb, ...rest] = s.split(/\s+/); const tail = rest.join(' ');
      if (!verb || verb === 'list') {
        const open = AG.tasks.filter((t) => t.state !== 'done'); const doneN = AG.tasks.length - open.length;
        return { output: open.length ? open.map(taskRow).join('\n') + (doneN ? `\n(${doneN} done)` : '') : 'No open tasks. ' + (me().role === 'lead' ? 'Plan some with `task add`.' : 'Ask the lead, or pick from `todo`.'), summary: `${open.length} open` };
      }
      if (verb === 'add') {
        let rest = tail; let entity = null;
        const em = /\s+((?:\w+):\S+)\s*$/.exec(rest); if (em) { entity = em[1]; rest = rest.slice(0, em.index); }
        let who = null; const at = rest.lastIndexOf(' @');
        if (at >= 0) { const la = leadingAgent(rest.slice(at + 1)); if (!la || la.rest.trim()) throw new Error(`No agent called ${rest.slice(at + 2)}. \`agents\` lists them.`); who = la.agent; rest = rest.slice(0, at); }
        const title = rest.trim(); if (!title) throw new Error('task add <title> [@agent] [kind:name]');
        const m = [null, title, null, entity];
        const t = { n: (AG.tasks.reduce((x, y) => Math.max(x, y.n), 0) + 1), title, entity: m[3] || null, agent: who?.id || null, state: who ? 'assigned' : 'open', by: me().id, at: Date.now(), note: sections?.text || '' };
        AG.tasks.push(t); if (who && who.id !== me().id) deliver(who.id, `**${me().name} gave you task #${t.n}:** ${t.title}${t.entity ? ` (${t.entity})` : ''}${t.note ? '\n' + t.note : ''}`); saveAgents();
        return { output: 'Added ' + taskRow(t), summary: 'task #' + t.n };
      }
      if (verb === 'delete' || verb === 'rm') {
        const ns = rest.map((x) => Number(x.replace(/^#/, ''))).filter(Boolean); if (!ns.length) throw new Error('task delete <n> [<n>…]');
        const gone = AG.tasks.filter((t) => ns.includes(t.n)); AG.tasks = AG.tasks.filter((t) => !ns.includes(t.n)); saveAgents();
        return { output: gone.length ? `Deleted ${gone.map((t) => '#' + t.n).join(', ')}.` : 'No such task.', summary: `deleted ${gone.length}` };
      }
      const t = findTask(rest[0]); if (!t) throw new Error('No such task. `task` lists them.');
      const why = rest.slice(1).join(' ');
      if (verb === 'take') { if (t.agent && t.agent !== me().id && t.state !== 'open') return { output: `#${t.n} belongs to ${agentById(t.agent)?.name}.`, summary: 'rejected' }; t.agent = me().id; t.state = 'doing'; }
      else if (verb === 'done') { t.state = 'done'; t.note = why || t.note; t.doneAt = Date.now(); const lead = 'lead'; if (me().id !== lead) deliver(lead, `**${me().name} finished task #${t.n}:** ${t.title}${why ? ' — ' + why : ''}`); if (t.entity && AG.claims[t.entity]?.agent === me().id) delete AG.claims[t.entity]; }
      else if (verb === 'release' || verb === 'drop') { t.agent = null; t.state = 'open'; t.note = why || t.note; }
      else if (verb === 'assign') { const la = leadingAgent(rest.slice(1).join(' ')); const who = la?.agent; if (!who) throw new Error('task assign <n> @agent'); t.agent = who.id; t.state = 'assigned'; deliver(who.id, `**${me().name} gave you task #${t.n}:** ${t.title}${t.entity ? ` (${t.entity})` : ''}`); }
      else throw new Error('task [list] | add <title> [@agent] [kind:name] | take <n> | done <n> [note] | release <n> | delete <n>… | assign <n> @agent');
      saveAgents();
      return { output: taskRow(t), summary: verb };
    },
    tell: async ({ args, sections }) => {
      const raw = String(args || '').trim();
      const all = /^@?all\b\s*([\s\S]*)$/i.exec(raw);
      const la = all ? null : leadingAgent(raw);
      if (!all && !la) throw new Error(`No agent called ${raw.split(/\s+/)[0]}. \`agents\` lists them; names with spaces work as @Network 2 or @"Network 2".`);
      const text = ((all ? all[1] : la.rest) || sections?.text || '').trim(); if (!text) throw new Error('Nothing to say.');
      const targets = all ? AG.list.filter((a) => a.id !== me().id) : [la.agent];
      for (const a of targets) deliver(a.id, `**Note from ${me().name}:** ${text}`);
      return { output: `Delivered to ${targets.map((a) => a.name).join(', ')} with their next results.`, summary: 'sent' };
    },
    ask: async ({ args, sections }) => {
      const m = /^(yes|text|approve)\s+([\s\S]+)$/i.exec(String(args || '').trim()) || [null, 'text', String(args || '').trim()];
      const q = (m[2] + (sections?.text ? '\n' + sections.text : '')).trim(); if (!q) throw new Error('ask yes|text|approve <question>');
      const type = { yes: 'yes_no', text: 'text', approve: 'approval' }[m[1].toLowerCase()];
      const a = { id: 'q' + Date.now().toString(36), agent: me().id, q, type, at: Date.now(), status: 'pending', eventId: null, via: 'workspace' };
      const hk = ctx.hark?.();
      if (hk) { try { a.eventId = await hk.notify({ title: `${me().name} asks`, body: q, ask: type, minutes: 720, tag: a.id }); a.via = 'hark'; } catch (e) { a.err = e.message; } }
      AG.asks.push(a); saveAgents(); ctx.needYou?.(`${me().name} asks: ${q}`);
      return { output: `Asked the user${a.via === 'hark' ? ' on their phone' : ' in the workspace'}. The answer comes back with a later result; carry on with other work meanwhile.`, summary: 'asked' };
    },
    wish: async ({ args, sections }) => {
      const title = String(args || '').trim();
      if (!title) { return { output: AG.wishes.length ? AG.wishes.map((w, i) => `${i + 1}. ${w.title} (${agentById(w.agent)?.name || w.agent}, ${new Date(w.at).toLocaleDateString('en-GB')})`).join('\n') : 'No wishes yet.', summary: `${AG.wishes.length} wishes` }; }
      const clean = title.replace(/\s*===\s*\w*\s*$/, '').trim();
      const text = (sections?.text || '').slice(0, 4000);
      // the same wish again (a retry, or the same block run twice): keep one, with the longer description
      const key = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
      const dup = AG.wishes.find((x) => x.agent === me().id && key(x.title) === key(clean));
      if (dup) { if (text.length > (dup.text || '').length) dup.text = text; saveAgents(); return { output: 'Already on the wish list; kept the fuller description.', summary: 'wish noted' }; }
      const w = { id: 'w' + Date.now().toString(36), title: clean.slice(0, 200), text, agent: me().id, at: Date.now() };
      AG.wishes.push(w); saveAgents();
      return { output: 'Noted on the wish list for the people who build these tools. Thank you; carry on with what you have.', summary: 'wish noted' };
    },
  };
}

/** Questions waiting on the user; poll Hark for answers and deliver them. Returns how many were answered. */
export async function pollAsks(hark) {
  let n = 0;
  for (const a of AG.asks) {
    if (a.status !== 'pending' || !a.eventId || !hark) continue;
    if (a.polled && Date.now() - a.polled < 15000) continue;
    a.polled = Date.now();
    try { const r = await hark.answer(a.eventId); if (r.status !== 'pending') { answerAsk(a.id, r.status, r.text); n++; } } catch {}
  }
  return n;
}
export function answerAsk(id, status, text = null) {
  const a = AG.asks.find((x) => x.id === id); if (!a || a.status !== 'pending') return;
  a.status = status; a.answer = text; a.answeredAt = Date.now();
  const said = status === 'replied' ? `“${text}”` : status === 'expired' ? 'no answer (the question expired)' : status;
  deliver(a.agent, `**The user answered your question** “${a.q.slice(0, 200)}”: ${said}`);
}
export const pendingAsks = () => AG.asks.filter((a) => a.status === 'pending');

/** What an agent is told about its part, appended to the brief. */
export function roleBrief(a) {
  const r = ROLES[a.role] || ROLES.free;
  const others = AG.list.filter((x) => x.id !== a.id).map((x) => `${x.name} (${ROLES[x.role]?.label || x.role}${isTeamLead(x) ? ' team lead' : ''})`).join(', ');
  const common = `\n\n## You are one of several agents\nYou are **${a.name}**${a.role === 'lead' ? ', the lead' : ''}. ${others ? `Working alongside you: ${others}.` : ''} You share one binary and one knowledge store.\n- \`agents\` shows who is doing what; \`task\` lists the plan; \`task take <n>\` / \`task done <n> <note>\` keep it current.\n- Writing an entry claims it for 20 minutes; an entry another agent holds is refused until they finish. \`claim <id> [minutes]\` before longer work.\n- \`tell @name <message>\` reaches another agent with their next results; \`tell @all …\` reaches everyone.\n- \`ask yes|text <question>\` asks the user (on their phone when set up); the answer arrives later — keep working meanwhile.\n- \`wish <title>\` with \`=== text\` records tooling that would have made this job easier (a missing tool, a better output, a check that would have caught a mistake). Be specific; the list goes to the people who build these tools.`;
  if (a.role === 'lead') return common + `\n\n## As the lead\nPlan the work as tasks (\`task add <title> @name [kind:name]\`), one clear outcome each, sized for an hour or less. Where several agents share a part, the first of them is its **team lead**: give that part's larger pieces of work to the team lead, who splits them for the team. Read what finished tasks produced (\`kb get\`, \`activity\` in results), send back what is wrong with \`tell\`, and settle overlaps. Keep everyone busy: when someone finishes, give them the next task.`;
  const team = teamOf(a.role); const tl = teamLead(a.role);
  const teamText = team.length < 2 ? '' : isTeamLead(a)
    ? `\n\n## You lead the ${r.label} team\nYour team: ${team.filter((x) => x.id !== a.id).map((x) => x.name).join(', ')}. When you get a larger piece of work, split it into subtasks with one clear outcome each and hand them out (\`task add <subtask> @name [kind:name]\`), keep a share for yourself, review what they record, and report to the lead with \`task done\` when the whole piece is finished. When a teammate is idle, give them the next subtask.`
    : `\n\n## Your team\n${tl.name} leads the ${r.label} team and hands you subtasks: take what they assign, report with \`task done <n> <note>\`, and ask them (\`tell @${tl.name}\`) rather than the lead when you need the next one.`;
  return common + teamText + `\n\n## Your part\n${r.label}: ${r.about}.${r.area.length ? ` Your entries are mainly ${r.area.join(', ')}; you may read anything, and write elsewhere when a task needs it.` : ''} Start with \`task\`: take what is assigned to you, else the next open task in your area, else ask ${team.length > 1 && !isTeamLead(a) ? `your team lead with \`tell @${tl.name}\`` : 'the lead with \`tell @Lead\`'}.`;
}
