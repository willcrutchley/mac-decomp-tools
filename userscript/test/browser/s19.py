# Library › Libraries list and a library page; screenshots to /tmp
def click(sel, text=None, t=500):
    loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(8000)
click('nav.wtabs button', 'Library'); click('.wb .lens button', 'Libraries', 3000)
pg.screenshot(path='/tmp/s19-libs.png'); print(pg.locator('.wb').first.inner_text()[:900])
click('.wb button.ref', 'lib:zlib', 4000)
pg.screenshot(path='/tmp/s19-zlib.png'); print('----'); print(pg.locator('.wb').first.inner_text()[:1200])
click('nav.wtabs button', 'Library'); click('.wb .lens button', 'Tours', 800); print('----'); print(pg.locator('.wb').first.inner_text()[:300])
