#!/usr/bin/env python3
"""Regenerate engine/src/compat.js from sdk-compat/*.h (headers the minimal macOS SDK lacks)."""
import os, json
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
d = os.path.join(root, 'sdk-compat')
m = {f.replace('__', '/'): open(os.path.join(d, f)).read() for f in sorted(os.listdir(d)) if f.endswith('.h')}
with open(os.path.join(root, 'engine', 'src', 'compat.js'), 'w') as out:
    out.write('// Generated from sdk-compat/*.h by tools/gen-compat.py. Headers the minimal macOS SDK lacks: what libc++ needs, and stand-ins for the Apple frameworks the game uses (Foundation, AppKit, CoreFoundation, OpenGL, CoreAudio...).\n')
    out.write('export const COMPAT_HEADERS = ' + json.dumps(m, indent=1) + ';\n')
