import time as T, json as J
cdp = pg.context.new_cdp_session(pg)
cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
def click_wait(sel, text):
    pg.evaluate("() => { window.__d = 0; }")
    t0 = T.time(); pg.locator(sel, has_text=text).first.click(timeout=60000)
    pg.wait_for_timeout(50)
    # wait until two animation frames pass without a sheet redraw pending
    pg.evaluate("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
    return round((T.time() - t0) * 1000)
pg.locator('button.launcher').click(); pg.wait_for_timeout(3000)
cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 200}); cdp.send('Profiler.start')
for t in ['Explore', 'Progress', 'Library', 'History', 'Trace', 'Explore', 'Trace']:
    print(t, click_wait('nav.wtabs button', t), 'ms')
prof = cdp.send('Profiler.stop')['profile']
# self time per function
nodes = {n['id']: n for n in prof['nodes']}; self_t = {}
dt = prof['timeDeltas']; samples = prof['samples']
for s, d in zip(samples, dt):
    n = nodes[s]; cf = n['callFrame']; k = f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']}"
    self_t[k] = self_t.get(k, 0) + d
tot = sum(self_t.values())
for k, v in sorted(self_t.items(), key=lambda x: -x[1])[:25]: print(f'{v/1000:8.0f} ms  {k}')
# inclusive by walking parents: approximate top-level callers

# inclusive time of named functions (stack walk)
parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
inc = {}
for s_, d in zip(samples, dt):
    seen = set(); x = s_
    while x is not None:
        cf = nodes[x]['callFrame']; k = f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']}"
        if k not in seen: inc[k] = inc.get(k, 0) + d; seen.add(k)
        x = parent.get(x)
print('--- inclusive')
for k, v in sorted(inc.items(), key=lambda x: -x[1])[:40]: print(f'{v/1000:8.0f} ms  {k}')
