// Thread entry points of an image: functions whose address is taken by code that starts a thread (std::thread,
// pthread_create) and the callable behind each std::thread trampoline, described by what they call.
const STARTER = /std::__1::thread::thread<|^_pthread_create$|^_pthread_create_suspended_np$|__thread_proxy/;
const KINDS = [
  ['sleeps', /sleep_for|SleepTime|_usleep|_nanosleep/], ['mutex', /mutex::(lock|unlock)/], ['waits on a condition variable', /condition_variable::wait/],
  ['pops a work queue', /Queue<.*>::Pop/], ['pushes a work queue', /Queue<.*>::Push/], ['serves sockets (libwebsockets)', /_lws_service/],
  ['hands work back to the main run loop', /RunLoop::Schedule/], ['database (LMDB)', /_mdb_/], ['file I/O', /_fopen|_fread|_fwrite|_open$|_read$|_write$/], ['logs', /Log::tz_/],
];
export function threadEntries(t, x) {
  const entries = new Map();
  const add = (f, by, how) => { const e = entries.get(f.name) || { f, by: new Set(), how: new Set() }; if (by) e.by.add(by); e.how.add(how); entries.set(f.name, e); };
  for (const [n, ks] of Object.entries(x.taken || {})) {
    const f = t.fnByName.get(n); if (!f || /^_+cxx_|^_curl/.test(n)) continue;
    for (const k of ks) { const c = t.functions[k]; if (t.callees(c).some((q) => STARTER.test(q.name) || STARTER.test(t.pretty(q.name)))) add(f, c, 'address taken where a thread is started'); }
  }
  for (const f of t.functions) {
    if (!/__thread_proxy/.test(f.pretty || f.name)) continue;
    // the trampoline names its callable in its template arguments: the callee whose own name appears there
    const gs = t.callees(f).map((q) => t.fnByName.get(q.name)).filter((g) => g && !/^(std::|__|Json::|operator )/.test(g.pretty || g.name));
    const hit = gs.find((g) => { const nm = (g.pretty || '').replace(/\(.*$/, '').split('::').pop(); return nm && (f.pretty || '').includes('::' + nm) && !/^(~|operator)/.test(nm); });
    const pick = hit || gs.find((g) => /Thread|Run|Loop|Main|Worker|Entry|Poll/.test(g.pretty || ''));
    if (pick) add(pick, f, 'called by the std::thread trampoline');
  }
  return [...entries.values()].filter((e) => !/(^|::)~|^std::|^void\*? ?std::|__thread_proxy|__sort/.test(e.f.pretty || e.f.name) && e.f.size >= 64).map((e) => {
    const cal = t.callees(e.f).map((q) => ({ ...q, pretty: t.pretty(q.name) }));
    const does = KINDS.filter(([, re]) => cal.some((q) => re.test(q.pretty) || re.test(q.name))).map(([k]) => k);
    const by = [...e.by].map((c) => (c.pretty || c.name).replace(/^void\* std::.*?tuple<.*$/, 'std::thread').replace(/\(.*$/, ''));
    return { name: e.f.pretty || e.f.name, short: (e.f.pretty || e.f.name).replace(/\(.*$/, '').replace(/^turbulenz::(boundless::)?/, ''), fn: e.f.name, size: e.f.size, by, how: [...e.how], does, calls: cal.length };
  }).sort((a, b) => a.short.localeCompare(b.short));
}
