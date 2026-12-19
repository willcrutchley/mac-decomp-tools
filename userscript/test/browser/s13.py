# in-page latency: pointer event → DOM replaced → next frame, at 4x CPU slowdown; plus a CPU profile of the taps
import time as T
cdp = pg.context.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
pg.locator('button.launcher').click(); pg.wait_for_timeout(2500)
pg.evaluate("""() => { const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.querySelector('.wb')); const root=h.shadowRoot; window.__lat=[];
 let t0=null; root.addEventListener('click', (e)=>{ t0=performance.now(); }, true);
 new MutationObserver(()=>{ if(t0==null) return; const a=t0; t0=null; const tm=performance.now(); requestAnimationFrame(()=>setTimeout(()=>window.__lat.push([Math.round(tm-a), Math.round(performance.now()-a)]),0)); }).observe(root,{childList:true,subtree:true}); }""")
def tap(sel, text):
    pg.locator(sel, has_text=text).first.click(timeout=120000); pg.wait_for_timeout(700)
    l = pg.evaluate('window.__lat.splice(0)'); print(f'{text:10s} dom {l[0][0] if l else "-":>5} ms  frame {l[0][1] if l else "-":>5} ms')
tap('nav.wtabs button', 'Explore'); tap('nav.wtabs button', 'Explore')
inp = pg.locator('.wb input.in').first; inp.fill('fn:BuyingPlinthScreen::ValidateInteraction'); inp.press('Enter'); pg.wait_for_timeout(9000); pg.evaluate('window.__lat.splice(0)')
cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 100}); cdp.send('Profiler.start')
for l in ['Code', 'Graph', 'Calls', 'History', 'Card']: tap('.wb .lens button', l)
for t in ['Progress', 'Library', 'History', 'Trace', 'Explore']: tap('nav.wtabs button', t)
prof = cdp.send('Profiler.stop')['profile']
nodes = {n['id']: n for n in prof['nodes']}; parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
inc = {}; selft = {}
for s_, d in zip(prof['samples'], prof['timeDeltas']):
    cf = nodes[s_]['callFrame']; k0 = f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']}"; selft[k0] = selft.get(k0, 0) + d
    seen = set(); x = s_
    while x is not None:
        cf = nodes[x]['callFrame']; k = f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']}"
        if k not in seen: inc[k] = inc.get(k, 0) + d; seen.add(k)
        x = parent.get(x)
print('--- self'); [print(f'{v/1000:7.0f} ms  {k}') for k, v in sorted(selft.items(), key=lambda x: -x[1])[:18]]
print('--- inclusive'); [print(f'{v/1000:7.0f} ms  {k}') for k, v in sorted(inc.items(), key=lambda x: -x[1])[:45]]
