// The workbench as the userscript runs it: the claim log on the device, the translation memory, the verbs built
// once per binary and project, rounds recorded as activity, the user's events delivered to the agent, and the
// harness's work between rounds.
import { ClaimLog, kvBackend } from './claims.js';
import { makeVerbs } from './verbs.js';
import { migrationClaims } from './migrate.js';
import { loadSqlJs } from './sql.js';
import { TranslationMemory } from '../../../engine/src/tm.js';

const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + s.length.toString(36); };

/** deps: {S, KBASE, kvGet, kvSet, blobGet, blobSet, net (SteamSession.net), assets() → paths, agentNames()} */
export function makeWorkbench(deps) {
  const { S, KBASE, kvGet, kvSet, blobGet, blobSet } = deps;
  const claims = new ClaimLog(kvBackend(kvGet, kvSet, 'wb'));
  let tm = null; let tmDirty = null;
  const tmHolder = {
    get() { return tm || (tm = new TranslationMemory()); },
    save() { clearTimeout(tmDirty); tmDirty = setTimeout(() => kvSet('wb:tm', tm.toJSON()).catch(() => {}), 1500); },
  };
  const ready = (async () => { await claims.load(); try { const d = await kvGet('wb:tm'); tm = new TranslationMemory(d); } catch { tm = new TranslationMemory(); } })();
  const cur = { rounds: new Map(), chats: new Map() };
  const slices = [];
  const who = () => deps.actor?.() || 'lead';
  const seenByChat = new Map();
  const seen = (chat) => { const k = chat || 'lead'; if (!seenByChat.has(k)) { const saved = S.project?.harnessCtx?.[k]; seenByChat.set(k, new Map(saved || [])); } return seenByChat.get(k); };
  const sqlLoader = () => loadSqlJs({
    fetchText: async (u) => { const r = await deps.net.get(u); if (r.status !== 200) throw new Error('HTTP ' + r.status + ' for sql.js'); return new TextDecoder().decode(r.data); },
    fetchBytes: async (u) => { const r = await deps.net.get(u); if (r.status !== 200) throw new Error('HTTP ' + r.status + ' for sql.js'); return new Uint8Array(r.data); },
    cache: { get: (k) => blobGet(k), set: (k, v) => blobSet(k, v) },
  });
  let built = null; let builtFor = null;
  /** The verbs over the current internal tools (rebuilt when the binary or the project changes). */
  function verbsFor(internal, agentTools, { actor, chat }) {
    const key = `${S.engine?.target?.sha || S.engine?.target?.imageName || ''}|${S.project?.id}`;
    if (!built || builtFor !== key) {
      built = makeVerbs({
        internal, claims, kb: KBASE, get project() { return S.project; }, get settings() { return S.settings; }, engine: S.engine,
        actor: who, round: () => cur.rounds.get(who()) || null, seen: () => seen(cur.chats.get(who()) || who()), agentTools, sqlLoader,
        save: () => deps.save(), onProgress: deps.onProgress, assets: deps.assets, tm: tmHolder, agentNames: deps.agentNames, harnessOn: () => S.settings?.harness !== false, onSlice: (x) => { slices.push(x); if (slices.length > 60) slices.shift(); (S.project.harnessSlices = slices.slice(-30)); deps.onChange?.(); },
      });
      builtFor = key;
    }
    // the internal tools are rebuilt per call (cheap); the verbs keep their caches, so point them at the newest
    return built;
  }
  /** A round starts: every claim and score it makes cites it. */
  function startRound(agent = 'lead', chat = 'lead') { const r = `round:${agent}/${claims.roundNo + 1 + [...cur.rounds.values()].length}`; cur.rounds.set(agent, r); cur.chats.set(agent, chat); return r; }
  const inRound = (agent) => cur.rounds.has(agent);
  /** A round ends: commands, summaries, outputs (kept once, by hash) and its size. */
  async function endRound({ agent = 'lead', chat = 'lead', results = [], ms = 0, chars = 0 }) {
    const cmds = [];
    for (const r of results) {
      let h = null; if (r.output) { h = hashOf(r.output); blobSet('out:' + h, r.output.slice(0, 60000)).catch(() => {}); }
      cmds.push({ tool: r.tool, args: String(r.args || '').slice(0, 200), summary: r.summary || '', error: r.error ? String(r.error).slice(0, 200) : '', out: h });
    }
    const n = +String(cur.rounds.get(agent) || '').split('/').pop() || null; cur.rounds.delete(agent);
    const e = await claims.round({ agent, chat, cmds, ms, chars, ...(n ? { n } : {}) });
    // the harness's per-chat memory survives a reload
    const m = seen(chat); (S.project.harnessCtx ||= {})[chat] = [...m].slice(-1500);
    return e;
  }
  /** The user's confirmations, rejections, pins, notes and answers since this chat last saw them. */
  function userLines(chat = 'lead') {
    const k = (S.project.userSeq ||= {}); const since = k[chat] ?? claims.seq; const lines = claims.userSince(since); k[chat] = claims.seq; return lines;
  }
  /** Work between rounds (the permuter); stops as soon as a round needs the engine. */
  let idleP = null; let stopIdle = false;
  function startIdle() { if (idleP || !built) return; stopIdle = false; idleP = built._wb.idleWork(() => stopIdle).catch(() => null).finally(() => { idleP = null; }); }
  async function stopIdleWork() { stopIdle = true; if (idleP) await idleP; }
  /** Migrate the earlier store once. */
  async function migrate(hasCmd = () => false, fnRef = (n) => 'fn:' + n) {
    await ready; await KBASE.load();
    if (await kvGet('wb:migrated')) return null;
    const { events, counts } = migrationClaims(KBASE, S.project || {}, { hasCmd, fnRef });
    if (events.length) await claims.say(events);
    for (const [name, f] of Object.entries(S.project?.fns || {})) if (f.best && f.status !== 'matched') await claims.score(name, f.best, false, null, 'agent');
    await kvSet('wb:migrated', { at: Date.now(), counts });
    return counts;
  }
  const outputOf = (h) => blobGet('out:' + h);
  return { verbs: () => built, claims, slices: () => (slices.length ? slices : S.project?.harnessSlices || []), ready, tmHolder, verbsFor, startRound, inRound, endRound, userLines, startIdle, stopIdleWork, migrate, outputOf, seen, cur };
}
