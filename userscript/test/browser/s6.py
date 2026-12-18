import time as T
def shot(n): pg.screenshot(path=f'/tmp/{n}.png')
pg.evaluate("""() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); window.__rc = 0; window.__rt = 0; const o = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function (...a) { if (this.getRootNode() instanceof ShadowRoot) { window.__rc++; const t = performance.now(); const r = o.apply(this, a); window.__rt += performance.now() - t; return r; } return o.apply(this, a); }; }""")
def rc(): return pg.evaluate('(() => { const l = window.__lt.splice(0); return [window.__rc, Math.round(window.__rt), l.length, Math.max(0, ...l)]; })()')
def settle(label, maxs=120):
    t0 = T.time()
    while T.time() - t0 < maxs:
        txt = pg.locator('.wb').first.inner_text()
        if 'Working out' not in txt and 'compiling' not in txt.lower() : break
        pg.wait_for_timeout(250)
    print(f'{label}: {T.time()-t0:.1f}s', rc())
def click(sel, text=None, t=300):
    t0 = T.time(); loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(1500)
print('idle start', rc()); pg.wait_for_timeout(8000); print('after 8s idle on Trace', rc())
click('nav.wtabs button', 'Explore')
inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); inp.press('Enter')
settle('fn card'); shot('d1-card')
for lens in ['Code', 'Graph', 'Calls', 'Similar', 'History']:
    click('.wb .lens button', lens); settle(lens); shot('d2-' + lens)
pg.wait_for_timeout(5000); print('5s idle on fn', rc())
# scroll test: does a redraw reset scroll?
click('.wb .lens button', 'Graph'); pg.evaluate("() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wbody')); const b=h.shadowRoot.querySelector('.wbody'); b.scrollTop = 300; window.__sh=[b.scrollHeight,b.clientHeight,b.scrollTop] }"); print('sh', pg.evaluate('window.__sh'))
pg.locator('.wb button', has_text='+0x2e').first.click(); pg.wait_for_timeout(600)
print('scrollTop kept after selecting a block (want 300)', pg.evaluate("() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wbody')); return h.shadowRoot.querySelector('.wbody').scrollTop }"))
click('.wb header.top button.back'); settle('back')
inp = None
click('nav.wtabs button', 'Explore'); 
inp = pg.locator('.wb input.in').first; inp.fill('type:BuyingPlinthScreen'); inp.press('Enter'); settle('type card'); shot('d3-type')
for lens in ['Bytes', 'Fields', 'Vtable', 'Header']:
    click('.wb .lens button', lens); settle(lens, 180); shot('d4-' + lens)
click('nav.wtabs button', 'Progress'); settle('progress', 240); shot('d5-progress')
click('nav.wtabs button', 'History'); settle('history'); shot('d6-history')
click('nav.wtabs button', 'Trace'); settle('trace'); shot('d7-trace')
