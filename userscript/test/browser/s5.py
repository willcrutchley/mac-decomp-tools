import time as T
def shot(n): pg.screenshot(path=f'/tmp/{n}.png')
def click(sel, text=None, t=400):
    loc = pg.locator(sel, has_text=text).first if text else pg.locator(sel).first
    loc.click(); pg.wait_for_timeout(t)
pg.locator('button.launcher').click(); pg.wait_for_timeout(600)
click('nav.wtabs button', 'Library'); click('.wb .lens button', 'More'); click('.wb button.wrow', 'Settings')
click('.wb button.vrow', 'Engine', 800)
click('.wb button', 'Download', 1000)
for i in range(60):
    txt = pg.locator('.wb').first.inner_text()
    if 'NOT INSTALLED' not in txt and 'Downloading' not in txt and 'clang.wasm' not in txt[:300]: break
    pg.wait_for_timeout(2000)
print(txt[:300])
with pg.expect_file_chooser() as fc: pg.locator('.wb button', has_text='Load binary').first.click()
fc.value.set_files(BIN)
t0 = T.time()
for i in range(120):
    pg.wait_for_timeout(2000)
    txt = pg.locator('.wb').first.inner_text()
    if 'functions' in txt and 'Reading' not in txt: break
print('binary', round(T.time() - t0), txt[:400])
shot('c1-loaded')
# persist state: the IndexedDB holds the engine and the binary, so later runs reuse this profile
