#!/usr/bin/env python3
"""gen-lib-files.py <libs.json> <out.json>
Pins each library's source to an exact commit and lists its source files (same filter as the
userscript's pickSources), so the phone can fetch them one by one from raw.githubusercontent.com,
which allows cross-site requests (GitHub's tarball endpoints do not)."""
import json, re, subprocess, sys, tempfile, os
libs = json.load(open(sys.argv[1])); out = {}
SRC = re.compile(r'\.(c|h|cc|cpp|cxx|hpp|inc|inl|def|in|prebuilt|sample)$', re.I)
SKIP = re.compile(r'(^|/)(test|tests|docs?|examples?|contrib|fuzz|apps|demos?|msvc|projects|win32|android|build|autotools|cmake|scripts/(?!pnglibconf))(/|$)', re.I)
KEEP = re.compile(r'^(lib|src|include|crypto|ssl)/')
for lib in libs:
    m = re.match(r'https://codeload\.github\.com/([^/]+)/([^/]+)/tar\.gz/(?:refs/(?:heads|tags)/)?(.+)$', lib.get('archive') or '')
    if not m: continue
    owner, repo, ref = m.groups()
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(['git', 'init', '-q', d], check=True)
        subprocess.run(['git', '-C', d, 'fetch', '-q', '--depth', '1', '--filter=blob:none', f'https://github.com/{owner}/{repo}.git', ref], check=True)
        sha = subprocess.run(['git', '-C', d, 'rev-parse', 'FETCH_HEAD^{commit}'], check=True, capture_output=True, text=True).stdout.strip()
        # "<mode> blob <id>\t<path>": the blob id is git's SHA-1 of the file, known without fetching it
        tree = subprocess.run(['git', '-C', d, 'ls-tree', '-r', 'FETCH_HEAD'], check=True, capture_output=True, text=True).stdout
    files, blobs = [], []
    for line in tree.splitlines():
        meta, path = line.split('\t', 1)
        if meta.split()[1] != 'blob': continue
        if not SRC.search(path): continue
        if SKIP.search(path) and not KEEP.match(path): continue
        files.append(path); blobs.append(meta.split()[2])
    out[lib['id']] = {'repo': f'{owner}/{repo}', 'ref': ref, 'sha': sha, 'files': files, 'blobs': blobs}
    print(lib['id'], sha[:10], len(files), 'files', file=sys.stderr)
# files the original build generated (configure output) that are not in the repository
here = os.path.dirname(os.path.abspath(__file__))
# libs/generated/<id>/<path>: configure output made with the original build's settings (see docs)
gen = os.path.join(here, '..', 'libs', 'generated')
for lid in out:
    root = os.path.join(gen, lid)
    for dp, _, fs in os.walk(root):
        for f in fs:
            full = os.path.join(dp, f)
            out[lid].setdefault('extra', {})[os.path.relpath(full, root)] = open(full, encoding='utf-8').read()
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
