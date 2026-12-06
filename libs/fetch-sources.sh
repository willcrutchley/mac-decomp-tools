#!/bin/bash
# Fetch the pinned upstream sources of the bundled C libraries into $1 (default ./src).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
D=${1:-src}; mkdir -p "$D"; cd "$D"
get() { # name repo ref
  [ -d "$1" ] && return
  mkdir "$1"; curl -sSL "https://codeload.github.com/$2/tar.gz/$3" | tar xz -C "$1" --strip-components=1
}
get zlib    madler/zlib  refs/tags/v1.2.7
get libpng  glennrp/libpng refs/tags/v1.6.18
get lz4     lz4/lz4      refs/tags/v1.7.5
get lmdb    LMDB/lmdb    860527f66e461bd34c53e48e8525e11f6652a8b7
get jsoncpp turbulenz/jsoncpp refs/heads/1.8.4-tz1
[ -f jsoncpp/dist/jsoncpp.cpp ] || (cd jsoncpp && python3 amalgamate.py >/dev/null)
# libc++ headers of the LLVM releases the Xcodes of 2016-2019 shipped (jsoncpp instantiates std:: code)
for v in 4.0.1 5.0.2 6.0.1; do
  [ -d "libcxx-$v" ] && continue
  git clone -q --depth 1 --branch "llvmorg-$v" --filter=blob:none --sparse https://github.com/llvm/llvm-project.git lp
  git -C lp sparse-checkout set libcxx/include >/dev/null
  mv lp/libcxx "libcxx-$v"; rm -rf lp
done
[ -e libcxx ] || ln -s libcxx-6.0.1 libcxx
# Apple's libc++ source releases for macOS 10.13/10.14 (closest to the Xcode 9/10 headers), when reachable
for v in 400.9 400.9.4; do
  [ -d "libcxx-apple-$v" ] && continue
  if curl -fsSL --max-time 120 "https://opensource.apple.com/tarballs/libcxx/libcxx-$v.tar.gz" -o lcx.tgz; then
    mkdir -p "libcxx-apple-$v" && tar xzf lcx.tgz -C "libcxx-apple-$v" --strip-components=1 && rm lcx.tgz
  else echo "libcxx-$v not reachable"; fi
done
get openssl turbulenz/openssl refs/heads/OpenSSL_1_1_1b-tblz
get curl    curl/curl    refs/tags/curl-7_62_0
get libjpeg winlibs/libjpeg refs/tags/libjpeg-8d
get lws     turbulenz/libwebsockets refs/tags/v2.1-tblz-2
cp "$HERE/jconfig-mac.h" libjpeg/jconfig.h
# PCRE 8.36 / 8.37 (svn2github mirror commits) with the configured headers the binary was built with
for pv in "8.36 1d25aec" "8.37 b704201"; do
  set -- $pv
  [ -d "pcre-$1" ] && continue
  git clone -q https://github.com/svn2github/pcre.git "pcre-$1"; git -C "pcre-$1" checkout -q "$2"
  cp "$HERE"/generated/pcre/* "pcre-$1/"
done
if [ ! -d macsdk ]; then
  git clone -q --depth 1 --filter=blob:none --sparse https://github.com/phracker/MacOSX-SDKs.git macsdk
  git -C macsdk sparse-checkout set MacOSX10.14.sdk/usr/include >/dev/null
fi
cp libpng/scripts/pnglibconf.h.prebuilt libpng/pnglibconf.h
[ -d msdk ] || { git clone -q https://github.com/tinygo-org/macos-minimal-sdk.git msdk; git -C msdk checkout -q f692f37; }
