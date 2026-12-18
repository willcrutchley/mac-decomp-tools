def click(sel, text=None, t=400):
    loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(1200)
click('nav.wtabs button', 'Explore'); click('nav.wtabs button', 'Explore')
inp = pg.locator('.wb input.in').first; inp.fill('type:BuyingPlinthScreen'); inp.press('Enter'); pg.wait_for_timeout(8000)
pg.screenshot(path='/tmp/e0.png'); print(pg.locator('.wb').first.inner_text()[:500]); click('.wb .lens button', 'Fields', 4000)
js = "() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wbody')); const b=h.shadowRoot.querySelector('.wbody'); return [b.scrollHeight,b.clientHeight,b.scrollTop] }"
pg.evaluate("() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wbody')); h.shadowRoot.querySelector('.wbody').scrollTop = 700 }")
print('before', pg.evaluate(js))
pg.locator('.wb button.wrow').nth(25).click(); pg.wait_for_timeout(800)
print('after selecting a field', pg.evaluate(js))
pg.screenshot(path='/tmp/e1.png')
# tap speed: tab switches
import time
for tname in ['Trace','Explore','Progress','Library','History','Explore']:
    t0=time.time(); pg.locator('nav.wtabs button', has_text=tname).first.click(); pg.wait_for_function("(n) => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('nav.wtabs')); return h.shadowRoot.querySelector('nav.wtabs button.on')?.textContent.includes(n) }", arg=tname); print(tname, round((time.time()-t0)*1000), 'ms')
