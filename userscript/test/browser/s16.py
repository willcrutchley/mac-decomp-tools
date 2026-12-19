import subprocess, time as T
def rss():
    out = subprocess.run(['ps', '-eo', 'rss,args'], capture_output=True, text=True).stdout
    r = [int(l.split()[0]) for l in out.splitlines()[1:] if '--type=renderer' in l]
    return max(r) // 1024 if r else 0
cdp = pg.context.new_cdp_session(pg); cdp.send('Performance.enable')
def heap():
    m = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    return int(m['JSHeapUsedSize'] / 1e6), int(m['JSHeapTotalSize'] / 1e6)
def mark(l): print(f'{l:34s} renderer RSS {rss():5d} MB   JS heap used/total {heap()}')
mark('page loaded')
pg.locator('button.launcher').click(); pg.wait_for_timeout(4000); mark('sheet open (engine + binary)')
pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300); pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(500)
inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); inp.press('Enter'); pg.wait_for_timeout(6000); mark('function card')
for l in ['Code', 'Graph', 'Calls', 'Similar']:
    pg.locator('.wb .lens button', has_text=l).first.click(); pg.wait_for_timeout(3000); mark('lens ' + l)
b = pg.locator('.wb button', has_text='Fingerprint now')
if b.count(): b.first.click(); pg.wait_for_timeout(60000); mark('after fingerprinting')
pg.locator('nav.wtabs button', has_text='Progress').first.click(); pg.wait_for_timeout(3000); mark('progress')
b = pg.locator('.wb button', has_text='Work it out now')
if b.count(): b.first.click(); pg.wait_for_timeout(90000); mark('after whole-game field types')
pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300); pg.locator('nav.wtabs button', has_text='Explore').first.click(); pg.wait_for_timeout(300)
inp = pg.locator('.wb input.in').first; inp.fill('type:BuyingPlinthScreen'); inp.press('Enter'); pg.wait_for_timeout(5000)
for l in ['Bytes', 'Fields', 'Header']:
    pg.locator('.wb .lens button', has_text=l).first.click(); pg.wait_for_timeout(3000); mark('type ' + l)
cdp.send('HeapProfiler.collectGarbage'); pg.wait_for_timeout(1000); mark('after GC')
