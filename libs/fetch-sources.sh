#!/bin/bash
# Fetch the pinned upstream sources of the bundled C libraries into $1 (default ./src).
set -euo pipefail
D=${1:-src}; mkdir -p "$D"; cd "$D"
get() { # name repo ref
  [ -d "$1" ] && return
  mkdir "$1"; curl -sSL "https://codeload.github.com/$2/tar.gz/$3" | tar xz -C "$1" --strip-components=1
}
get zlib    madler/zlib  refs/tags/v1.2.7
get libpng  glennrp/libpng refs/tags/v1.6.18
get lz4     lz4/lz4      refs/tags/v1.7.5
get lmdb    LMDB/lmdb    860527f66e461bd34c53e48e8525e11f6652a8b7
cp libpng/scripts/pnglibconf.h.prebuilt libpng/pnglibconf.h
[ -d msdk ] || { git clone -q https://github.com/tinygo-org/macos-minimal-sdk.git msdk; git -C msdk checkout -q f692f37; }
