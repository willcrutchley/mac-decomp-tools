// Workspace screens for several agents, keeping them running, the lock screen status (Hark), the device checks
// and the agents' tool wishes. Built to the "Several agents · keep running" and "Status on the lock screen" rows
// of the design canvas.
import { h } from './ui.js';
import { ROLES, claimsOf, pendingAsks, isTeamLead, teamOf } from './agents.js';

const head = (title, sub, right = null) => h('div.x-head', h('div.x-grow', h('div.x-title', title), sub ? h('div.x-sub', sub) : null), right);
const card = (...kids) => h('div.x-card', ...kids);
const sec = (title, right = null) => h('div.x-sec', h('h4', title), right);
const chip = (t) => h('span.x-chip', t);
const tag = (t, tone = '') => h('span.x-tag' + (tone ? '.' + tone : ''), t);
const dot = (c) => h('span', { style: { width: '8px', height: '8px', borderRadius: '4px', background: c, flex: 'none' } });
const empty = (t) => h('div.x-t2', { style: { padding: '6px 0' } }, t);
const hhmm = (t) => new Date(t).toTimeString().slice(0, 5);
const ago = (t) => { const d = Date.now() - t; return d < 60e3 ? 'now' : d < 3600e3 ? Math.round(d / 60e3) + ' min' : Math.round(d / 3600e3) + ' h'; };

const STATE = {
  thinking: ['thinking', 'var(--teal)'], running: ['running tools', 'var(--teal)'], sending: ['sending results', 'var(--teal)'],
  idle: ['waiting on you', 'var(--amber)'], stopped: ['stopped', 'var(--red)'], paused: ['paused', 'var(--muted)'],
  starting: ['starting', 'var(--muted)'], offline: ['not open', 'var(--dim)'], waiting: ['waiting for Arena', 'var(--teal)'],
  limit: ['Arena limit, waiting', 'var(--amber)'], error: ['retrying after an error', 'var(--red)'], nohelper: ['needs the page helper', 'var(--red)'],
};
export const agentState = (env, a) => {
  if (a.paused || (a.id === 'lead' && env.S.paused)) return STATE.paused;
  if (a.id === 'lead' && env.leadStatus) a.status = env.leadStatus(); // the lead is the chat on screen: read its state live
  const s = a.status || {};
  if (a.id !== 'lead' && (!s.at || Date.now() - s.at > 60000)) return env.S.settings.agentFrames ? (env.agents.framesOn() ? STATE.starting : STATE.offline) : env.target() ? STATE.starting : STATE.offline;
  return STATE[s.state] || STATE.waiting;
};

// ---------------------------------------------------------------- Home additions
export function homeAgents(env) {
  const AG = env.AG; const out = [];
  const asks = pendingAsks();
  if (asks.length) out.push(h('div.x-card', { style: { borderColor: '#4A3A1E' } }, sec('Needs you', chip(String(asks.length))), asks.slice(0, 3).map((a) => askCard(env, a))));
  if (AG.list.length > 1) {
    out.push(h('div.x-card', { style: { cursor: 'pointer' }, onclick: () => env.go('agents') },
      h('div.x-row', dot('var(--teal)'), h('span', { style: { fontSize: '13px', fontWeight: 600, color: 'var(--teal)' } }, `${AG.list.length} agents`), h('span.x-grow'), h('span.x-m12', env.ka.screenHeld() ? 'screen kept on' : '')),
      AG.list.map((a) => { const [label, col] = agentState(env, a); return h('div.x-row', h('span', { style: { width: '72px', fontSize: '13px', fontWeight: 600 } }, a.name), h('span.x-m12.x-grow', { style: { color: col === 'var(--amber)' ? 'var(--amber)' : 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, a.status?.current && label !== 'paused' ? a.status.current : label)); })));
  }
  return out;
}
function askCard(env, a) {
  const who = env.AG.list.find((x) => x.id === a.agent)?.name || a.agent;
  const input = a.type === 'text' ? h('input', { type: 'text', placeholder: 'Your answer' }) : null;
  const btns = a.type === 'text' ? [['Send', () => input.value.trim() && env.agents.answer(a.id, 'replied', input.value.trim())]]
    : a.type === 'approval' ? [['Approve', () => env.agents.answer(a.id, 'approved')], ['Deny', () => env.agents.answer(a.id, 'denied')]]
      : [['Yes', () => env.agents.answer(a.id, 'yes')], ['No', () => env.agents.answer(a.id, 'no')]];
  return h('div', { style: { padding: '6px 0', borderBottom: '1px solid var(--line)' } },
    h('div.x-row', h('span', { style: { fontSize: '13px', fontWeight: 600 } }, who + ' asks'), h('span.x-grow'), h('span.x-m12', ago(a.at) + (a.via === 'hark' ? ' · on your phone' : ''))),
    h('div', { style: { fontSize: '13px', color: 'var(--text2)', margin: '4px 0 8px', whiteSpace: 'pre-wrap' } }, a.q),
    input, h('div.x-row', { style: { marginTop: input ? '8px' : 0 } }, btns.map(([l, fn], i) => h('button.x-btn.sm' + (i === 0 ? '.amber' : ''), { onclick: fn }, l))));
}

// ---------------------------------------------------------------- Agents
const helperState = { ok: null, asking: false };
let hardAt = 0; const hardArmed = () => Date.now() - hardAt < 8000;
export function agentsScreen(env) {
  const AG = env.AG; const ag = env.agents;
  const working = AG.list.filter((a) => ['thinking', 'running tools', 'sending results', 'waiting for Arena'].includes(agentState(env, a)[0])).length;
  const allPaused = env.S.paused && AG.list.every((a) => a.id === 'lead' || a.paused);
  const frame = env.tests.T.results.frame;
  const out = [head('Agents', `${AG.list.length} agent${AG.list.length === 1 ? '' : 's'} · side by side in this page`, h('span', { style: { fontSize: '12px', color: env.ka.screenHeld() ? 'var(--teal)' : 'var(--muted)', border: '1px solid var(--line)', borderRadius: '8px', padding: '5px 8px' } }, env.ka.screenHeld() ? 'Screen on' : 'Screen may sleep')),
    card(h('div.x-row', dot(allPaused ? 'var(--muted)' : 'var(--teal)'), h('span', { style: { fontSize: '13px', fontWeight: 600, color: allPaused ? 'var(--muted)' : 'var(--teal)' } }, allPaused ? 'All paused' : `${working} working`), h('span.x-grow'), h('span.x-m12', '1 engine, shared')),
      h('div.x-row', h('button.x-btn', { onclick: () => ag.pauseAll(!allPaused) }, allPaused ? 'Resume all' : 'Pause all'), h('button.x-btn.amber', { onclick: () => env.go('home') }, 'Give the lead a task')))];
  if (AG.list.length > 1 && !env.S.settings.agentFrames) {
    if (helperState.ok === null && !helperState.asking) { helperState.asking = true; env.agents.helperReady().then((v) => { helperState.ok = v; helperState.asking = false; env.redraw(); }); }
    if (helperState.ok === false) out.push(card(h('div', { style: { fontSize: '13px', color: 'var(--red)', lineHeight: 1.45 } }, 'Extra agents need the page helper script (mac-decomp-page.user.js) installed next to this one: it gets the token Arena asks for with each message. Install it, then reload this page.'), h('button.x-link', { onclick: () => { helperState.ok = null; env.redraw(); } }, 'Check again')));
    if (!env.target()) out.push(card(h('div.x-t2', 'Extra agents start once the binary is loaded in the workspace.')));
  }
  if (AG.list.length > 1 && !env.S.settings.agentFrames && env.agents.quota) {
    const q = env.agents.quota();
    if (q.length) out.push(card(sec('Arena allowance', chip(`agents use ${Math.round(env.agents.share() * 100)}% of what’s left`)),
      q.map((x) => h('div.x-row', h('span.x-grow', { style: { fontSize: '13px', color: x.held ? 'var(--amber)' : 'var(--text2)' } }, x.name + (x.held ? ' (holding off)' : '')), h('span.x-m12', `${x.remaining}${x.limit ? ' of ' + x.limit : ''} left until ${new Date(x.reset).toTimeString().slice(0, 5)} · at most every ${x.every} s`))),
      (() => { const st = env.agents.stats(); return st.streamed + st.reads ? h('div.x-m12', `replies picked up: ${st.streamed} from live updates (free), ${st.reads} by reading the chat`) : null; })(),
      (() => { const st = env.agents.stats(); return h('div.x-m12', st.review === 'always' ? `Arena’s check-ins: answered on every reply (a run didn’t start without one) · ${st.reviewAnswered} this session` : `Arena’s check-ins: answered only if a run stalls · ${st.reviewSkipped} skipped, ${st.reviewAnswered} answered this session`); })()));
  }
  if (AG.list.length > 1 && !env.S.settings.agentFrames && env.agents.netlog) {
    const log = env.agents.netlog(); const recent = log.filter((x) => Date.now() - x.t < 600e3);
    const by = {}; for (const x of recent) { const k = x.route; by[k] ||= { n: 0, bad: 0 }; by[k].n++; if (x.status >= 400 || x.status === 0) by[k].bad++; }
    out.push(card(sec('What the agents asked Arena', chip('last 10 min')),
      Object.keys(by).length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, Object.entries(by).map(([k, v]) => tag(`${k} ${v.n}${v.bad ? ` (${v.bad} failed)` : ''}`, v.bad ? 't-amber' : ''))) : empty('Nothing yet.'),
      log.slice(-6).reverse().map((x) => h('div.x-m12', `${new Date(x.t).toTimeString().slice(0, 8)}  ${x.route}  ${x.status}  ${x.ms} ms${x.size ? '  ' + x.size + ' chars' : ''}`)),
      h('div.x-row', h('button.x-btn.sm', { onclick: () => { const t = env.agents.diagnostics(); navigator.clipboard?.writeText(t).then(() => env.toast('Copied the diagnostics. Paste them to Claude.'), () => { const b = new Blob([t], { type: 'application/json' }); const u = URL.createObjectURL(b); const l = h('a', { href: u, download: 'agents-diagnostics.json' }); document.body.append(l); l.click(); l.remove(); }); } }, 'Copy diagnostics'))));
  }
  out.push(h('div.x-t2', { style: { margin: '0 4px 12px' } }, env.S.settings.agentFrames ? 'Extra agents run in frames (experimental).' : 'Extra agents are Arena Agent chats this page runs without opening them: only your lead’s chat is on screen.', ' ', h('button.x-link', { onclick: () => { env.S.settings.agentFrames = !env.S.settings.agentFrames; env.saveSettings(); env.redrawAll(); } }, env.S.settings.agentFrames ? 'Back to the default' : 'Use frames instead')));
    if (env.S.settings.agentFrames && frame && frame.ok === false) out.push(card(h('div', { style: { fontSize: '13px', color: 'var(--amber)' } }, 'On this phone Arena did not open inside a frame: ' + frame.text + '. Other agents cannot run here; the lead keeps working on its own.'), h('button.x-link', { onclick: () => env.go('more', 'checks') }, 'Device checks')));
  else if (env.S.settings.agentFrames && !frame && AG.list.length > 1) out.push(card(h('div.x-t2', 'Run the frame check once to confirm Arena opens inside a frame on this phone.'), h('button.x-btn.sm', { onclick: () => env.tests.run('frame') }, env.tests.T.running.frame || 'Run the check')));
  for (const a of AG.list) {
    const [label, col] = agentState(env, a); const cl = claimsOf(a.id);
    out.push(h('div.x-card.tight', { style: { cursor: 'pointer', borderColor: col === 'var(--amber)' ? '#4A3A1E' : 'var(--line)' }, onclick: () => env.push({ kind: 'agent', id: a.id }) },
      h('div.x-row', dot(col), h('span', { style: { fontSize: '15px', fontWeight: 600 } }, a.name), h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, ROLES[a.role]?.label === a.name ? (ROLES[a.role]?.about || '').split(',')[0] : ROLES[a.role]?.label || a.role), h('span.x-grow'), h('span', { style: { fontSize: '12.5px', color: col } }, label)),
      a.status?.current ? h('div.x-m13', { style: { color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, a.status.current) : null,
      h('div.x-row', { style: { gap: '6px' } }, isTeamLead(a) ? tag('team lead', 't-teal') : null, tag(`holds ${cl.length}`), tag(`round ${a.status?.round || 0}`), (env.AG.inbox[a.id] || []).length ? tag(`${env.AG.inbox[a.id].length} notes waiting`, 't-blue') : null)));
  }
  out.push(h('div', sec('Add an agent'), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' } }, Object.entries(ROLES).filter(([k]) => k !== 'lead').map(([k, r]) => h('button.x-btn.sm', { style: { flex: '0 0 auto' }, onclick: () => ag.add(k) }, '+ ' + r.label)))));
  out.push(h('div.x-row', { style: { margin: '0 4px 14px' } }, h('button.x-link', { onclick: () => env.push({ kind: 'sub', id: 'tasks' }) }, `Tasks (${AG.tasks.filter((t) => t.state !== 'done').length} open)`), h('span.x-grow'), h('button.x-link', { onclick: () => env.push({ kind: 'sub', id: 'wishes' }) }, `Tool wishes (${AG.wishes.length})`)));
  out.push(h('div', sec('Start over'), card(
    h('div.x-row', h('div.x-grow', h('div', { style: { fontSize: '14px', fontWeight: 600 } }, 'Move the lead to a new chat'), h('div', { style: { fontSize: '12px', color: 'var(--muted)' } }, 'Keeps everything; the new chat gets the brief and a handover (team, open tasks, last commands).')),
      h('button.x-btn.sm', { style: { flex: '0 0 auto' }, onclick: () => env.newLeadChat({ hard: false }) }, 'Move')),
    h('div', { style: { height: '1px', background: 'var(--line)' } }),
    h('div.x-row', h('div.x-grow', h('div', { style: { fontSize: '14px', fontWeight: 600, color: 'var(--red)' } }, 'Hard reset'), h('div', { style: { fontSize: '12px', color: 'var(--muted)' } }, 'Removes all agent work (back to the first scan), the extra agents, tasks and notes, then starts the lead in a new chat. Tool wishes are kept.')),
      h('button.x-btn.sm', { style: { flex: '0 0 auto', color: hardArmed() ? '#1A1206' : 'var(--red)', background: hardArmed() ? 'var(--red)' : '' }, onclick: () => { if (hardArmed()) { hardAt = 0; env.newLeadChat({ hard: true }); } else { hardAt = Date.now(); env.redraw(); setTimeout(() => env.redraw(), 8100); } } }, hardArmed() ? 'Tap again' : 'Reset')))));
  out.push(h('div.x-t2', { style: { margin: '0 4px 14px' } }, 'Each agent is an Arena chat in a frame on this page, sharing one engine and one knowledge store. They run while this page is open and in front; locking the phone pauses them at the end of their turn.'));
  return out;
}

export function agentPage(env, id) {
  const a = env.AG.list.find((x) => x.id === id); if (!a) return [empty('That agent was removed.')];
  const ag = env.agents; const [label, col] = agentState(env, a); const r = ROLES[a.role] || ROLES.free; const cl = claimsOf(a.id);
  const tasks = env.AG.tasks.filter((t) => t.agent === a.id && t.state !== 'done');
  const recent = env.kb.ready ? env.kb.history({ by: 'agent', limit: 200 }).filter((l) => (l.agent || 'lead') === a.id).slice(0, 6) : [];
  const say = h('input', { type: 'text', placeholder: `Tell ${a.name} something` });
  return [head(a.name, `${r.label} · round ${a.status?.round || 0}${a.path ? ' · ' + a.path.split('/').pop().slice(0, 8) : ''}`),
    card(h('div.x-row', dot(col), h('span', { style: { fontSize: '13px', color: col } }, label), a.status?.at ? h('span.x-m12', '· ' + ago(a.status.at)) : null, h('span.x-grow'), a.id !== 'lead' ? h('button.x-link', { style: { fontSize: '13px' }, onclick: () => ag.openChat(a.id) }, 'Open its chat') : null),
      a.status?.current ? h('div.x-m13', a.status.current) : null,
      a.status?.err ? h('div', { style: { fontSize: '12px', color: 'var(--red)' } }, a.status.err) : null,
      a.seen ? h('div.x-m12', `last check ${ago(a.seen.at)}${a.seen.check ? ' (' + a.seen.check + ')' : ''} · last read: ${a.seen.count} messages (${a.seen.pages} page${a.seen.pages === 1 ? '' : 's'}), newest ${a.seen.last}${a.seen.blocks != null ? `, ${a.seen.blocks} tool block${a.seen.blocks === 1 ? '' : 's'}` : ''}${a.seen.handled ? `, answered ${a.seen.handled}` : ''}${a.seen.events ? ', ' + a.seen.events : ''}`) : null,
      a.id !== 'lead' && ['error', 'limit', 'stopped', 'idle'].includes(a.status?.state) ? h('div.x-row', h('button.x-btn.sm', { onclick: () => env.agents.restart(a.id) }, 'Try now')) : null),
    a.id !== 'lead' && !env.S.settings.agentFrames ? (() => {
      const link = h('input', { type: 'text', placeholder: 'or paste an Agent chat link (arena.ai/agent/…)', autocapitalize: 'off', autocorrect: 'off', spellcheck: false });
      return card(sec(a.chatId ? 'Its chat' : 'Start its chat'),
        h('div', { style: { fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.4 } }, a.chatId ? 'To move it to another chat: start one here (this tab opens a new Agent chat, sends its brief, then comes back), or paste a chat you made.' : 'If starting its chat in the background fails (a captcha error), start it here: this tab opens a new Agent chat, sends the brief through Arena’s own message box, and comes back. Or make a chat yourself and paste its link.'),
        h('div.x-row', h('button.x-btn.sm.amber', { onclick: () => env.agents.startHere(a.id) }, 'Start its chat here')), link,
        h('div.x-row', h('button.x-btn.sm', { onclick: () => env.agents.useChat(a.id, link.value) }, 'Use this chat')));
    })() : null,
    card(sec('Its part'), h('div', { style: { fontSize: '13px', color: 'var(--text2)' } }, r.about + '.'), a.id !== 'lead' ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, Object.entries(ROLES).filter(([k]) => k !== 'lead').map(([k, rr]) => h('button.x-btn.sm' + (k === a.role ? '.teal' : ''), { style: { flex: '0 0 auto', height: '32px' }, onclick: () => ag.setRole(a.id, k) }, rr.label))) : null),
    teamOf(a.role).length > 1 ? card(sec(`${r.label} team`, isTeamLead(a) ? tag('team lead', 't-teal') : h('button.x-link', { onclick: () => ag.makeTeamLead(a.id) }, 'Make team lead')), h('div', { style: { fontSize: '13px', color: 'var(--text2)' } }, teamOf(a.role).map((x) => x.name + (isTeamLead(x) ? ' (leads)' : '')).join(', ') + '. The team lead splits larger work into subtasks for the others.')) : null,
    card(sec('Holding', chip(String(cl.length))), cl.length ? cl.map((c) => h('div.x-row', h('span.x-mono.x-grow', { style: { fontSize: '12.5px' } }, c.id), h('span.x-m12', 'until ' + hhmm(c.until)))) : empty('Nothing at the moment.')),
    tasks.length ? card(sec('Its tasks'), tasks.map((t) => h('div', { style: { fontSize: '13px' } }, `#${t.n} ${t.title}`))) : null,
    card(sec('Last entries it wrote'), recent.length ? recent.map((l) => h('div.x-row', h('span.x-mono.x-grow', { style: { fontSize: '12px', cursor: 'pointer' }, onclick: () => env.openEntity(l.id) }, l.id || l.cmd || ''), h('span.x-m12', l.rejected ? 'refused' : ago(l.at)))) : empty('None yet.')),
    card(say, h('div.x-row', h('button.x-btn.sm.amber', { onclick: () => { const v = say.value.trim(); if (v) { ag.say(a.id, v); say.value = ''; env.toast('It gets this with its next results.'); } } }, 'Send note'))),
    h('div.x-row', { style: { marginBottom: '14px' } }, h('button.x-btn', { onclick: () => ag.pause(a.id, !a.paused) }, a.paused ? 'Resume' : 'Pause'), a.id !== 'lead' ? h('button.x-btn', { onclick: () => { ag.remove(a.id); env.back(); } }, 'Remove') : null)];
}

export function tasksScreen(env) {
  const AG = env.AG; const ui = env.tabState('tasksSeg') || 'now';
  const name = (id) => AG.list.find((a) => a.id === id)?.name || 'free';
  const now = AG.tasks.filter((t) => t.state === 'doing' || t.state === 'assigned');
  const next = AG.tasks.filter((t) => t.state === 'open');
  const doneT = AG.tasks.filter((t) => t.state === 'done').slice(-30).reverse();
  const asks = pendingAsks();
  const row = (t) => h('div.x-card.tight', h('div.x-row', h('span', { style: { fontSize: '14px', fontWeight: 600, flex: 1 } }, `#${t.n} ${t.title}`), h('span', { style: { fontSize: '12px', color: t.agent ? 'var(--teal)' : 'var(--muted)' } }, t.agent ? name(t.agent) : 'free')), h('div.x-m12', [t.entity, t.state === 'done' ? 'done ' + ago(t.doneAt || t.at) : 'added ' + ago(t.at) + ' by ' + name(t.by), t.note].filter(Boolean).join(' · ')));
  const add = h('input', { type: 'text', placeholder: 'Add a task for the agents' });
  return [head('Tasks', `the lead’s plan · ${now.length + next.length} open`),
    h('div.x-seg', { style: { gridTemplateColumns: 'repeat(3,1fr)' } }, [['now', `Now ${now.length}`], ['next', `Next ${next.length}`], ['you', `Needs you ${asks.length}`]].map(([k, l]) => h('button' + (ui === k ? '.on' : ''), { onclick: () => env.setTabState('tasksSeg', k) }, l))),
    ...(ui === 'now' ? (now.length ? now.map(row) : [empty('Nobody has a task. The lead hands them out; you can add one below.')]) : ui === 'next' ? (next.length ? next.map(row) : [empty('Nothing waiting.')]) : (asks.length ? asks.map((a) => card(askCard(env, a))) : [empty('Nothing needs you.')])),
    ui !== 'you' ? card(add, h('div.x-row', h('button.x-btn.sm.amber', { onclick: () => { const v = add.value.trim(); if (v) { env.agents.addTask(v); add.value = ''; } } }, 'Add task'))) : null,
    doneT.length && ui === 'now' ? h('div', sec('Done', chip(String(AG.tasks.length - now.length - next.length))), doneT.slice(0, 8).map(row)) : null];
}

export function wishesScreen(env) {
  const W = [...env.AG.wishes].reverse();
  const name = (id) => env.AG.list.find((a) => a.id === id)?.name || id;
  const text = () => W.map((w, i) => `${i + 1}. ${w.title} — ${name(w.agent)}, ${new Date(w.at).toLocaleString('en-GB')}${w.text ? '\n   ' + w.text.replace(/\n/g, '\n   ') : ''}`).join('\n\n');
  return [head('Tool wishes', `${W.length} from the agents · tooling that would have helped`),
    h('div.x-row', { style: { marginBottom: '14px' } }, h('button.x-btn.amber', { onclick: () => { navigator.clipboard?.writeText(text()).then(() => env.toast('Copied the list.'), () => env.toast('Copy failed.')); } }, 'Copy all'), h('button.x-btn', { onclick: () => { const b = new Blob([text()], { type: 'text/plain' }); const u = URL.createObjectURL(b); const a = h('a', { href: u, download: 'tool-wishes.txt' }); document.body.append(a); a.click(); a.remove(); } }, 'Save as file')),
    ...(W.length ? W.map((w) => h('div.x-card.tight', h('div.x-row', h('span', { style: { fontSize: '14px', fontWeight: 600, flex: 1 } }, w.title), h('span.x-m12', name(w.agent) + ' · ' + ago(w.at))), w.text ? h('div', { style: { fontSize: '13px', color: 'var(--text2)', whiteSpace: 'pre-wrap' } }, w.text) : null, h('div.x-row', h('span.x-grow'), h('button.x-link', { onclick: () => env.agents.removeWish(w.id) }, 'Remove')))) : [empty('None yet. Agents add to this with the wish tool when something would have made the job easier.')])];
}

// ---------------------------------------------------------------- Keep running
const toggle = (label, sub, on, fn) => h('div.x-row', { style: { gap: '12px', cursor: 'pointer' }, onclick: fn },
  h('div.x-grow', h('div', { style: { fontSize: '14px', fontWeight: 500 } }, label), h('div', { style: { fontSize: '12px', color: 'var(--muted)' } }, sub)),
  h('span', { style: { width: '44px', height: '26px', borderRadius: '13px', background: on ? 'var(--teal)' : '#33404E', position: 'relative', flex: 'none' } }, h('span', { style: { position: 'absolute', top: '3px', [on ? 'right' : 'left']: '3px', width: '20px', height: '20px', borderRadius: '10px', background: '#E7ECF2' } })));
const line = () => h('div', { style: { height: '1px', background: 'var(--line)' } });

export function keepRunning(env) {
  const st = env.S.settings; const set = (k, v) => { st[k] = v; env.saveSettings(); env.redraw(); };
  const from = Date.now() - 12 * 3600e3; const tl = env.ka.timeline(from); const tot = env.ka.totals(tl);
  const COL = { run: 'var(--teal)', idle: '#2A3440', limit: 'var(--amber)', asleep: '#33404E', none: 'transparent' };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => new Date(from + f * 12 * 3600e3).toTimeString().slice(0, 5));
  const checks = env.tests.T.results; const nChecked = Object.keys(checks).length;
  return [head('Keep running', 'this iPhone'),
    card(h('div.x-row', dot(env.ka.screenHeld() ? 'var(--teal)' : 'var(--muted)'), h('span', { style: { fontSize: '13px', fontWeight: 600, color: env.ka.screenHeld() ? 'var(--teal)' : 'var(--muted)' } }, env.ka.screenHeld() ? 'Screen kept on' : 'Screen may sleep')),
      h('div', { style: { fontSize: '13px', color: 'var(--text2)', lineHeight: 1.45 } }, 'The agents work only while this Safari tab is in front: locking the phone, switching apps (Hark included) or tabs pauses them at the end of their turn, and they pick up the moment you come back.'),
      env.lockRefused() ? h('div', { style: { fontSize: '13px', color: 'var(--amber)', lineHeight: 1.45 } }, 'iOS refused to keep the screen on. Low Power Mode does this: turn it off, or set Settings → Display & Brightness → Auto-Lock to Never while the agents run.') : null),
    card(sec('For a long unattended run'), h('div', { style: { fontSize: '13px', color: 'var(--text2)', lineHeight: 1.5 } },
      '1. Plug the phone in and turn Low Power Mode off.', h('br'), '2. Open the Arena tab and leave it in front; the night screen takes over after two minutes.', h('br'), '3. Optional: Guided Access (Settings → Accessibility → Guided Access, then triple-click the side button) keeps Safari in front if the phone gets bumped.', h('br'), '4. Check progress on the night screen, or on a second device: anything that leaves Safari pauses the agents.')),
    card(toggle('Keep the screen on', 'While agents are working', st.keepAwake, () => set('keepAwake', !st.keepAwake)), line(),
      toggle('Night screen after 2 min', 'Black screen with one line per agent; saves power', st.nightScreen !== false, () => set('nightScreen', st.nightScreen === false)), line(),
      toggle(`Stop after ${st.stopAfterHours || 6} hours`, st.stopAfterHours ? 'Then pause every agent' : 'Off: run until you stop them', !!st.stopAfterHours, () => set('stopAfterHours', st.stopAfterHours ? 0 : 6)),
      st.stopAfterHours ? h('div.x-row', [2, 4, 6, 8, 12].map((n) => h('button.x-btn.sm' + (st.stopAfterHours === n ? '.teal' : ''), { style: { height: '32px' }, onclick: () => set('stopAfterHours', n) }, n + ' h'))) : null),
    card(sec('Last 12 hours', chip(`${ticks[0]} to now`)),
      h('div', { style: { display: 'flex', height: '18px', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--line)' } }, tl.map((s) => h('span', { title: `${s.s} ${new Date(s.a).toTimeString().slice(0, 5)}–${new Date(s.b).toTimeString().slice(0, 5)}`, style: { flex: `${s.b - s.a} 1 0`, background: COL[s.s] } }))),
      h('div.x-row', { style: { justifyContent: 'space-between' } }, ticks.map((t) => h('span.x-m12', { style: { fontSize: '10.5px' } }, t))),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '12px' } }, [['run', 'ran'], ['limit', 'Arena limit'], ['idle', 'idle'], ['asleep', 'locked or away']].filter(([k]) => tot[k]).map(([k, l]) => h('div.x-row', { style: { gap: '5px' } }, dot(COL[k]), h('span', { style: { fontSize: '12px', color: 'var(--text2)' } }, `${l} ${env.ka.dur(tot[k])}`))))),
    h('div.x-card.tight', { style: { cursor: 'pointer' }, onclick: () => env.go('more', 'lockstatus') }, h('div.x-row', h('span', { style: { fontSize: '14px', fontWeight: 600, flex: 1 } }, 'Status on the lock screen'), h('span.x-m12', env.S.settings.harkUrl ? 'Hark' : 'off'), h('span.t-muted', '›'))),
    h('div.x-card.tight', { style: { cursor: 'pointer' }, onclick: () => env.go('more', 'checks') }, h('div.x-row', h('span', { style: { fontSize: '14px', fontWeight: 600, flex: 1 } }, 'What this phone allows'), h('span.x-m12', `${nChecked} of ${env.tests.TESTS.length} checked`), h('span.t-muted', '›')))];
}

export function deviceChecks(env) {
  const T = env.tests.T;
  return [head('What this phone allows', 'checks run on this device'),
    h('div', { style: { fontSize: '13px', color: 'var(--text2)', margin: '0 4px 14px', lineHeight: 1.45 } }, 'The answers decide how agents run here. Run each once; results are kept.'),
    ...env.tests.TESTS.map((t) => { const r = T.results[t.id]; const running = T.running[t.id];
      return h('div.x-card.tight', h('div.x-row', h('span', { style: { fontSize: '14px', fontWeight: 600, flex: 1 } }, t.name), h('span', { style: { fontSize: '12.5px', color: running ? 'var(--blue)' : !r ? 'var(--muted)' : r.ok ? 'var(--teal)' : r.ok === false ? 'var(--amber)' : 'var(--muted)', textAlign: 'right', maxWidth: '55%' } }, running || (r ? r.text : 'not run'))),
        h('div', { style: { fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.4 } }, t.how),
        h('div.x-row', h('button.x-btn.sm', { style: { flex: '0 0 auto', height: '32px' }, disabled: !!running, onclick: () => env.tests.run(t.id) }, r ? 'Run again' : 'Run'), r ? h('span.x-m12', new Date(r.at).toLocaleString('en-GB')) : null)); })];
}

export function lockStatus(env) {
  const st = env.S.settings; const set = (k, v) => { st[k] = v; env.saveSettings(); env.redraw(); };
  const url = h('input', { type: 'text', placeholder: 'https://hark.fyi/hooks/whk_…', value: st.harkUrl || '', autocapitalize: 'off', autocorrect: 'off', spellcheck: false });
  const H = env.hark; const on = st.harkOn || {};
  const flag = (k, l) => h('button.x-btn.sm' + (on[k] !== false ? '.teal' : ''), { style: { flex: '0 0 auto', height: '30px', fontSize: '12px' }, onclick: () => { st.harkOn = { ...on, [k]: on[k] === false }; env.saveSettings(); env.redraw(); } }, l);
  return [head('Status on the lock screen', 'through the Hark app'),
    card(h('div', { style: { fontSize: '13px', color: 'var(--text2)', lineHeight: 1.45 } }, 'Install Hark from the App Store, create a webhook in it, and paste its address here. The agents’ status then shows on the lock screen and in the Dynamic Island, and questions from agents arrive as notifications you can answer.'),
      url, h('div.x-row', h('button.x-btn.sm.amber', { onclick: () => { const v = url.value.trim(); if (v && !/^https:\/\/[^/]+\/hooks\/whk_[\w-]+\/?$/.test(v)) return env.toast('That doesn’t look like a Hark webhook (…/hooks/whk_…).'); set('harkUrl', v.replace(/\/+$/, '')); env.toast(v ? 'Saved.' : 'Removed.'); } }, 'Save'), h('button.x-btn.sm', { onclick: () => env.tests.run('hark') }, 'Send a test')),
      H.lastErr ? h('div', { style: { fontSize: '12px', color: 'var(--red)' } }, 'Last error: ' + H.lastErr) : H.sent ? h('div.x-m12', `${H.sent} updates sent this session`) : null),
    card(sec('Send'), h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, flag('needs', 'needs you'), flag('paused', 'paused or locked'), flag('every', `every ${st.harkEvery || 5} min`), flag('asks', 'agent questions')),
      h('div.x-row', [2, 5, 10, 15].map((n) => h('button.x-btn.sm' + ((st.harkEvery || 5) === n ? '.teal' : ''), { style: { height: '30px', fontSize: '12px' }, onclick: () => set('harkEvery', n) }, n + ' min')))),
    h('div', { style: { fontSize: '12.5px', color: 'var(--muted)', margin: '0 4px 14px', lineHeight: 1.45 } }, 'Nothing updates while the phone is locked or Safari is in the background: the lock screen shows the last state and when it was sent. As the page goes to sleep it tries to send “Paused: phone locked”. Answers to questions wait in Hark until the page wakes.')];
}

/** An extra agent's Arena chat, read through Arena's chat request (it is never drawn by Arena itself). */
export function chatPage(env, id) {
  const a = env.AG.list.find((x) => x.id === id); if (!a) return [empty('That agent was removed.')];
  const v = env.agents.chatView(id);
  const head1 = head(a.name + '’s chat', a.chatId ? 'arena.ai/agent/' + a.chatId.slice(0, 8) + '…' : 'not started', h('button.x-link', { style: { fontSize: '14px' }, onclick: () => env.agents.reloadChat(id) }, 'Refresh'));
  if (!v || v.loading) return [head1, empty('Loading…')];
  if (v.err) return [head1, card(h('div', { style: { color: 'var(--red)', fontSize: '13px' } }, v.err))];
  const msgs = v.messages.slice(-30);
  return [head1, ...msgs.map((m) => {
    const text = (m.parts || []).filter((p) => p.type === 'text').map((p) => p.text).join('\n\n');
    const mine = m.role === 'user';
    return h('div.x-card.tight', { style: { background: mine ? 'var(--sunk)' : 'var(--card)' } }, h('div.x-row', h('span', { style: { fontSize: '12px', fontWeight: 600, color: mine ? 'var(--muted)' : 'var(--teal)' } }, mine ? 'Workspace' : a.name), h('span.x-grow'), h('span.x-m12', m.metadata?.timing?.completedAt ? new Date(m.metadata.timing.completedAt).toTimeString().slice(0, 5) : m.metadata?.pending ? 'writing…' : '')),
      h('div', { style: { fontSize: '12.5px', color: 'var(--text2)', whiteSpace: 'pre-wrap', maxHeight: '260px', overflow: 'auto', fontFamily: mine ? 'var(--mono)' : 'inherit' } }, text.length > 4000 ? text.slice(0, 4000) + '\n…' : text));
  }), a.chatId ? h('div.x-t2', { style: { margin: '0 4px 14px' } }, 'The full chat is also in your Arena history (Agent chats). Opening it in Safari pauses the agents while this tab is in the background.') : null];
}
