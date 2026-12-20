# Drive the built userscript in real Chromium at iPhone size: fake arena page, GM shims, local engine files, the real binary.
import sys, os, json, time, mimetypes
from playwright.sync_api import sync_playwright
DIST = os.environ.get('DIST', os.path.join(os.path.dirname(__file__), '../../dist/mac-decomp.user.js'))
EF = os.environ.get('ENGINE_DIR', '/tmp/ef'); BIN = os.environ['BIN']
W, H = int(os.environ.get('VW', 390)), int(os.environ.get('VH', 844))
SHIM = """
window.GM = { getValue: async (k, d) => { const v = localStorage.getItem('gm:' + k); return v == null ? d : JSON.parse(v); }, setValue: async (k, v) => localStorage.setItem('gm:' + k, JSON.stringify(v)),
  xmlHttpRequest: (o) => { fetch(o.url, { method: o.method || 'GET', headers: o.headers, body: o.data }).then(async (r) => { const buf = await r.arrayBuffer(); const res = { status: r.status, statusText: r.statusText, response: o.responseType === 'arraybuffer' ? buf : o.responseType === 'blob' ? new Blob([buf]) : new TextDecoder().decode(buf), responseText: o.responseType ? '' : new TextDecoder().decode(buf), responseHeaders: [...r.headers].map(([k, v]) => k + ': ' + v).join('\\r\\n'), finalUrl: o.url }; o.onload && o.onload(res); }).catch((e) => o.onerror && o.onerror(e)); return { abort() {} }; } };
"""
PAGE = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#fff;font:15px system-ui}</style></head><body><main>' + ''.join(f'<p>Arena chat message {i}. Lorem ipsum dolor sit amet.</p>' for i in range(80)) + '</main></body></html>'
# ARENA_HTML: a saved Arena page (never committed) instead of the placeholder page
if os.environ.get('ARENA_HTML'): PAGE = open(os.environ['ARENA_HTML']).read()
URL = os.environ.get('ARENA_URL', 'https://arena.ai/c/test')
def route(r):
    u = r.request.url
    if 'releases/download/wasm-clang/' in u or 'releases/download/engine/' in u or 'github.io/mac-decomp-tools/engine/' in u:
        name = u.split('/')[-1].split('?')[0]
        return r.fulfill(path=os.path.join(EF, name), headers={'access-control-allow-origin': '*'})
    if u.startswith('https://arena.ai/'):
        return r.fulfill(body=PAGE, content_type='text/html')
    if 'cdn.jsdelivr.net/npm/sql.js' in u:
        p = os.path.join(os.path.dirname(__file__), '../../node_modules/sql.js/dist/') + u.split('/')[-1]
        return r.fulfill(path=p, headers={'access-control-allow-origin': '*'})
    return r.abort()
def main(script):
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(os.environ.get('PROFILE_DIR', '/tmp/mac-decomp-browser-profile'), executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--js-flags=--max-old-space-size=4096'], viewport={'width': W, 'height': H}, device_scale_factor=2, is_mobile=W < 900, has_touch=W < 900, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' if W < 900 else None)
        ctx.route('**/*', route)
        pg = ctx.new_page()
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append('pageerror: ' + str(e)))
        pg.goto(URL)
        pg.add_script_tag(content=SHIM)
        pg.add_script_tag(content=open(DIST).read())
        pg.wait_for_timeout(1500)
        exec(open(script).read(), {'pg': pg, 'logs': logs, 'BIN': BIN, 'json': json, 'time': time, 'W': W})
        print('\n'.join(logs[-30:]))
        ctx.close()
main(sys.argv[1])
