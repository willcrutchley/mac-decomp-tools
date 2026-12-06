#!/bin/bash
# build-libs.sh <clang> <srcdir> <outdir> [opts...]
# Compiles each bundled C library at each optimisation level with the given clang, like Xcode would
# (x86_64-apple-macosx10.9, no stack protector, frame pointers kept), into <outdir>/<lib>/<opt>/*.o
set -uo pipefail
CC=$1; S=$(cd "$2" && pwd); O=$3; shift 3
OPTS=${*:-"-O0 -O1 -O2 -O3 -Os"}

BI=$(ls -d "$(dirname "$(readlink -f "$CC")")"/../lib/clang/*/include 2>/dev/null | head -1)
[ -n "$BI" ] || BI=$(ls -d "$(dirname "$(readlink -f "$CC")")"/../lib-clang/*/include | head -1)
# headers the minimal SDK lacks (sdk-compat/a__b.h -> a/b.h)
C="$O/compat"; mkdir -p "$C/sys"
for f in "$(dirname "$0")"/../sdk-compat/*.h; do b=$(basename "$f"); cp "$f" "$C/${b//__//}"; done
lib() { # name dir extra-flags files...
  local n=$1 d=$2 x=$3; shift 3
  for opt in $OPTS; do
    mkdir -p "$O/$n/$opt"
    for f in "$@"; do
      local extra=""; [ "$opt" = "-O0" ] && extra="-mrelax-all"
      "$CC" -target x86_64-apple-macosx10.9 -isysroot "$S/msdk/src" -nostdinc $x -isystem "$BI" -isystem "$S/msdk/src/usr/include" -isystem "$C" \
        $opt $extra -fno-stack-protector -g0 -I"$S/$d" -c "$S/$d/$f" -o "$O/$n/$opt/$(basename "$f").o" 2>>"$O/errors.txt" \
        || echo "FAIL $n $opt $f" >>"$O/errors.txt"
    done
  done
}
lib zlib zlib "" adler32.c compress.c crc32.c deflate.c gzclose.c gzlib.c gzread.c gzwrite.c infback.c inffast.c inflate.c inftrees.c trees.c uncompr.c zutil.c
lib libpng libpng "-I$S/zlib" png.c pngerror.c pngget.c pngmem.c pngpread.c pngread.c pngrio.c pngrtran.c pngrutil.c pngset.c pngtrans.c pngwio.c pngwrite.c pngwtran.c pngwutil.c
lib lz4 lz4/lib "" lz4.c lz4hc.c lz4frame.c xxhash.c
lib lmdb lmdb/libraries/liblmdb "" mdb.c midl.c
lib jsoncpp jsoncpp/dist "-x c++ -std=c++11 -stdlib=libc++ -nostdinc++ -isystem $S/libcxx/include -fvisibility=hidden -fvisibility-inlines-hidden" jsoncpp.cpp
ls "$O"/*/*/*.o | wc -l
