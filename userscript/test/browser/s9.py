def click(sel, text=None, t=500):
    loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(1500)
ov = "() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wb')); const r=h.shadowRoot; const W=innerWidth; return [...r.querySelectorAll('.wb *')].filter(e=>{const b=e.getBoundingClientRect(); return b.width>0 && b.right>W+1 && !e.closest('[style*=overflow]')}).slice(0,5).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right)) }"
for t in ['Trace','Explore','Progress','Library','History']:
    click('nav.wtabs button', t); click('nav.wtabs button', t, 1500)
    pg.screenshot(path=f'/tmp/w{W}-{t}.png'); print(W, t, pg.evaluate(ov), pg.locator('nav.wtabs').first.bounding_box()['height'])
click('nav.wtabs button', 'Explore'); inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); inp.press('Enter'); pg.wait_for_timeout(6000)
pg.screenshot(path=f'/tmp/w{W}-fn.png'); print(W, 'fn', pg.evaluate(ov))
