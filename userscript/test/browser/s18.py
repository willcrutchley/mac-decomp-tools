import subprocess
def rss():
    out = subprocess.run(['ps', '-eo', 'rss,args'], capture_output=True, text=True).stdout
    return max(int(l.split()[0])//1024 for l in out.splitlines()[1:] if '--type=renderer' in l)
pg.wait_for_timeout(5000); print('arena page, panel never opened:', rss(), 'MB')
pg.locator('button.launcher').click(); pg.wait_for_timeout(12000); print('panel open, engine + binary loaded:', rss(), 'MB')
txt = pg.locator('.wb').first.inner_text(); print('engine state ok' if 'No binary' not in txt else txt[:200])
pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300); pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300)
inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); inp.press('Enter'); pg.wait_for_timeout(6000)
for l in ['Code', 'Graph', 'Calls', 'Similar', 'Card']: pg.locator('.wb .lens button', has_text=l).first.click(); pg.wait_for_timeout(2500)
print('after browsing a function:', rss(), 'MB')
