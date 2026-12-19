import time as T
cdp = pg.context.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
pg.locator('button.launcher').click(); pg.wait_for_timeout(2500)
pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300); pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(500)
cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 200}); cdp.send('Profiler.start')
inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); t0 = T.time(); inp.press('Enter')
while 'Working out' in pg.locator('.wb').first.inner_text() or 'CARD' not in pg.locator('.wb').first.inner_text(): pg.wait_for_timeout(100)
print('open fn ready', round(T.time()-t0, 2))
prof = cdp.send('Profiler.stop')['profile']
nodes = {n['id']: n for n in prof['nodes']}; parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
inc = {}
for s_, d in zip(prof['samples'], prof['timeDeltas']):
    seen = set(); x = s_
    while x is not None:
        cf = nodes[x]['callFrame']; k = f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']}"
        if k not in seen: inc[k] = inc.get(k, 0) + d; seen.add(k)
        x = parent.get(x)
[print(f'{v/1000:7.0f} ms  {k}') for k, v in sorted(inc.items(), key=lambda x: -x[1])[:30]]
