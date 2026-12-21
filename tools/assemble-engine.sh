#!/bin/bash
# Assemble the five engine files the userscript loads.
# Usage: assemble-engine.sh <clang-pkg-dir (bin/clang.wasm, bin/cxxfilt.wasm, lib-clang/)> <out-dir>
set -euo pipefail
PKG=$1; OUT=$2
HERE=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
git clone -q --depth 1 --filter=blob:none --sparse --branch llvmorg-6.0.1 https://github.com/llvm/llvm-project.git "$WORK/llvm6"
(cd "$WORK/llvm6" && git sparse-checkout set libcxx/include)
git clone -q https://github.com/tinygo-org/macos-minimal-sdk.git "$WORK/msdk"
(cd "$WORK/msdk" && git checkout -q f692f37)
SYS="$WORK/sys"
mkdir -p "$SYS/clang" "$SYS/libcxx/include/c++" "$SYS/sdk"
cp -r "$PKG/lib-clang/6.0.1/include" "$SYS/clang/include"
cp -r "$WORK/llvm6/libcxx/include" "$SYS/libcxx/include/c++/v1"
rm -f "$SYS/libcxx/include/c++/v1/CMakeLists.txt"
# Apple's Xcode 10 libc++ is libc++ 6 plus cherry-picks; apply the ones the game's code shows (see libcxx-patches/README.md)
for p in "$HERE"/libcxx-patches/*.patch; do (cd "$SYS/libcxx/include/c++/v1" && patch -p2 -s < "$p"); done
cp -r "$WORK/msdk/src/." "$SYS/sdk/"
cp "$WORK/msdk/README.markdown" "$SYS/sdk/README-macos-minimal-sdk.md"
# headers the minimal SDK lacks but libc++ (<istream>, <thread>, <locale>) includes
cp "$(dirname "$0")"/../sdk-compat/*.h "$SYS/sdk/usr/include/"
mkdir -p "$OUT"
gzip -9 -c "$PKG/bin/clang.wasm" > "$OUT/clang.wasm.gz"
gzip -9 -c "$PKG/bin/cxxfilt.wasm" > "$OUT/cxxfilt.wasm.gz"
gzip -9 -c "$HERE/engine/vendor/iced_x86_bg.wasm" > "$OUT/iced.wasm.gz"
tar --format=ustar -C "$SYS" -czf "$OUT/sysroot.tar.gz" .
python3 - "$OUT" <<'PY'
import hashlib, json, os, sys, time
out = sys.argv[1]
files = {}
for n in sorted(os.listdir(out)):
    if n == 'manifest.json': continue
    p = os.path.join(out, n)
    files[n] = {'size': os.path.getsize(p), 'sha256': hashlib.sha256(open(p, 'rb').read()).hexdigest()}
m = {'version': os.environ.get('GITHUB_SHA', 'local')[:10], 'built': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
     'compiler': 'Apple clang 10.0.0 (swift-4.2.1-RELEASE), wasm32-wasi', 'files': files}
json.dump(m, open(os.path.join(out, 'manifest.json'), 'w'), indent=1)
print(json.dumps(m, indent=1))
PY
rm -rf "$WORK"
