# The compiler runs in a worker: the page keeps painting while it compiles (long tasks on the main thread)
pg.evaluate("""() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false });
  const W = window.Worker; window.__workers = 0; window.__wres = []; window.Worker = function (...a) { window.__workers++; const w = new W(...a); w.addEventListener('message', (e) => window.__wres.push({ code: e.data.code, ms: e.data.ms, obj: e.data.obj ? e.data.obj.byteLength : 0, err: e.data.error || (e.data.stderr || '').slice(0, 200) })); const pm = w.postMessage.bind(w); w.postMessage = (m, tr) => { window.__wres.push({ sent: m.t }); return pm(m, tr); }; return w; }; }""")
def click(sel, text=None, t=500):
    loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(8000)
click('nav.wtabs button', 'Library'); click('.wb .lens button', 'More'); click('.wb button.wrow', 'Settings'); click('.wb button.vrow', 'Engine', 800)
for i in range(3):
    pg.evaluate("() => { window.__lt = []; }")
    t0 = time.time(); click('.wb button', 'Test compiler', 200)
    for k in range(240):
        r = pg.evaluate('window.__wres.filter((x) => x.code !== undefined || (x.err && !x.sent))')
        if len(r) > i: break
        pg.wait_for_timeout(100)
    print(f'run {i}: {time.time() - t0:.1f}s', r[-1] if r else '?', 'workers', pg.evaluate('window.__workers'), 'long tasks', pg.evaluate('window.__lt'), [x.get('sent') for x in pg.evaluate('window.__wres') if x.get('sent')])
    pg.wait_for_timeout(9500)
