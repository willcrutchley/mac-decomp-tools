#!/bin/sh
# Every test suite, in one go. The engine suites need the binaries and the engine's wasm files, which are not in
# this public repository; point these at your copies (or leave one unset to skip the suites that need it):
#   BIN=boundless.dylib  LAUNCHER=boundless  STEAMLIB=libsteam_api.dylib
#   CLANG=clang.wasm  CXXFILT=cxxfilt.wasm  SYSROOT=sysroot-dir  KSC=kaitai-struct-compiler.js
# Run from userscript/: sh test/run-all.sh
cd "$(dirname "$0")/.." || exit 1
export ICED="${ICED:-$PWD/../engine/vendor/iced_x86_bg.wasm}"
fail=0; ran=0
t() { # name, command…
  name=$1; shift; ran=$((ran + 1))
  out=$("$@" 2>&1); code=$?
  bad=$(printf '%s\n' "$out" | grep -cE '^(FAIL|not ok)|Error:')
  if [ $code -ne 0 ] || [ "$bad" -ne 0 ]; then fail=$((fail + 1)); echo "FAIL $name"; printf '%s\n' "$out" | grep -E '^(FAIL|not ok)|Error' | head -5; else echo "ok   $name"; fi
}
node build.mjs >/dev/null || { echo 'build failed'; exit 1; }
# pure / simulated-page suites
for s in agents apiagents agentmode profiler workspace kbreset assetstab lzma steam-mock helper-stream; do
  case $s in helper-stream) t $s node test/helper-stream.mjs tools/mac-decomp-page.user.js ;; *) t $s node test/$s.mjs ;; esac
done
[ -n "$KSC" ] && t kbtab env KSC="$KSC" node test/kbtab.mjs
t lab node test/lab.mjs
t zip node test/zip.mjs
t gamedata node test/gamedata.mjs
t lean node test/lean.mjs
[ -n "$KSC" ] && t format-board env KSC="$KSC" node test/format-board.mjs
# engine suites (need the binary and the compiler)
if [ -n "$BIN" ] && [ -n "$CLANG" ] && [ -n "$CXXFILT" ] && [ -n "$SYSROOT" ]; then
  t kb node test/kb.mjs "$BIN" "$LAUNCHER" "$CLANG" "$CXXFILT" "$SYSROOT"
  [ -n "$LAUNCHER" ] && [ -n "$STEAMLIB" ] && t objc node test/objc.mjs "$BIN" "$LAUNCHER" "$STEAMLIB" "$CLANG" "$CXXFILT" "$SYSROOT"
  t lab-engine node test/lab.mjs "$BIN" "$CLANG" "$CXXFILT" "$SYSROOT"
  t block-profile node test/block-profile.mjs "$BIN" "$CLANG" "$CXXFILT" "$SYSROOT"
  t classes node test/classes.mjs "$BIN" "$CLANG" "$CXXFILT" "$SYSROOT"
  t tools node test/tools.mjs "$BIN" "$CLANG" "$CXXFILT" "$SYSROOT"
  t verbs node test/verbs.mjs "$BIN" "$CLANG" "$CXXFILT" "$SYSROOT"
  [ -n "$KSC" ] && t ws-screens node test/ws-screens.mjs "$BIN" "$CXXFILT" "$KSC"
fi
echo "$((ran - fail)) of $ran suites passed"
[ $fail -eq 0 ]
