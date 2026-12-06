#!/bin/bash
# build-libs.sh <clang> <srcdir> <outdir> [opts...]
# Compiles each bundled C library at each optimisation level with the given clang, like Xcode would
# (x86_64-apple-macosx10.9, no stack protector, frame pointers kept), into <outdir>/<lib>/<opt>/*.o
set -uo pipefail
CC=$(readlink -f "$1"); S=$(cd "$2" && pwd); O=$(mkdir -p "$3" && cd "$3" && pwd); shift 3
OPTS=${*:-"-O0 -O1 -O2 -O3 -Os"}
PRE="$(cd "$(dirname "$0")" && pwd)/old-clang-prelude.h"  # _Nullable etc. for Xcode 6-era compilers

BI=$(ls -d "$(dirname "$(readlink -f "$CC")")"/../lib/clang/*/include 2>/dev/null | head -1)
[ -n "$BI" ] || BI=$(ls -d "$(dirname "$(readlink -f "$CC")")"/../lib-clang/*/include | head -1)
# headers the minimal SDK lacks (sdk-compat/a__b.h -> a/b.h)
C="$O/compat"; mkdir -p "$C/sys"
for f in "$(dirname "$0")"/../sdk-compat/*.h; do b=$(basename "$f"); cp "$f" "$C/${b//__//}"; done
lib() { # name dir extra-flags files...   -> $O/<name>/<opt>[-nosp]/*.o
  local n=$1 d=$2 x=$3; shift 3
  for opt in $OPTS; do
    for sp in "" "-nosp"; do
      [ -n "$sp" ] && [ -n "${NOSP_ONLY_DEFAULT:-}" ] && continue
      mkdir -p "$O/$n/$opt$sp"
      local extra=""; [ "$opt" = "-O0" ] && extra="-mrelax-all"
      [ "$sp" = "-nosp" ] && extra="$extra -fno-stack-protector"
      for f in "$@"; do
        ( cd "$S/$d" && "$CC" -target x86_64-apple-macosx10.9 -isysroot "$S/msdk/src" -nostdinc -include "$PRE" $x -isystem "$BI" -isystem "$S/msdk/src/usr/include" -isystem "$C" \
          $opt $extra -g0 -I"$S/$d" -c "$f" -o "$O/$n/$opt$sp/$(basename "$f").o" 2>>"$O/errors.txt" \
          || echo "FAIL $n $opt$sp $f" >>"$O/errors.txt" )
      done
    done
  done
}
lib zlib zlib "" adler32.c compress.c crc32.c deflate.c gzclose.c gzlib.c gzread.c gzwrite.c infback.c inffast.c inflate.c inftrees.c trees.c uncompr.c zutil.c
lib libpng libpng "-I$S/zlib" png.c pngerror.c pngget.c pngmem.c pngpread.c pngread.c pngrio.c pngrtran.c pngrutil.c pngset.c pngtrans.c pngwio.c pngwrite.c pngwtran.c pngwutil.c
lib lz4 lz4/lib "" lz4.c lz4hc.c lz4frame.c xxhash.c
lib lmdb lmdb/libraries/liblmdb "" mdb.c midl.c
lib libjpeg libjpeg "" jaricom.c jcapimin.c jcapistd.c jcarith.c jccoefct.c jccolor.c jcdctmgr.c jchuff.c jcinit.c jcmainct.c jcmarker.c jcmaster.c jcomapi.c jcparam.c jcprepct.c jcsample.c jctrans.c jdapimin.c jdapistd.c jdarith.c jdatadst.c jdatasrc.c jdcoefct.c jdcolor.c jddctmgr.c jdhuff.c jdinput.c jdmainct.c jdmarker.c jdmaster.c jdmerge.c jdpostct.c jdsample.c jdtrans.c jerror.c jfdctflt.c jfdctfst.c jfdctint.c jidctflt.c jidctfst.c jidctint.c jquant1.c jquant2.c jutils.c jmemmgr.c jmemnobs.c
# libjpeg with a 32-bit INT32 (the binary does int arithmetic then sign-extends in the DCTs)
OPTS_SAVE=$OPTS; OPTS="-O2 -O3 -Os"
lib libjpeg-int32 libjpeg "-DXMD_H -DINT32=int -DINT16=short" jaricom.c jcapimin.c jcapistd.c jcarith.c jccoefct.c jccolor.c jcdctmgr.c jchuff.c jcinit.c jcmainct.c jcmarker.c jcmaster.c jcomapi.c jcparam.c jcprepct.c jcsample.c jctrans.c jdapimin.c jdapistd.c jdarith.c jdatadst.c jdatasrc.c jdcoefct.c jdcolor.c jddctmgr.c jdhuff.c jdinput.c jdmainct.c jdmarker.c jdmaster.c jdmerge.c jdpostct.c jdsample.c jdtrans.c jerror.c jfdctflt.c jfdctfst.c jfdctint.c jidctflt.c jidctfst.c jidctint.c jquant1.c jquant2.c jutils.c jmemmgr.c jmemnobs.c
OPTS=$OPTS_SAVE
# PCRE (UTF-less, hidden visibility, as in the game) in the two candidate releases
PCF="pcre_compile.c pcre_exec.c pcre_fullinfo.c pcre_config.c pcre_newline.c pcre_tables.c pcre_globals.c pcre_study.c"
OPTS_SAVE=$OPTS; OPTS="-O1 -O2 -O3 -Os"
for v in 8.36 8.37; do [ -d "$S/pcre-$v" ] && lib "pcre$v" "pcre-$v" "-DHAVE_CONFIG_H -fvisibility=hidden" $PCF; done
OPTS=$OPTS_SAVE
# jsoncpp: built unoptimised; try each libc++ header version (file name as the original build saw it)
# plus this compiler's own libc++ (Apple clang source drops carry it) and Apple's libc++ releases
OWN="$(dirname "$CC")/../libcxx-include"; [ -d "$OWN" ] && { rm -rf "$S/libcxx-own"; mkdir -p "$S/libcxx-own"; cp -r "$OWN" "$S/libcxx-own/include"; }
for v in 4.0.1 5.0.2 6.0.1 own apple-400.9 apple-400.9.4; do
  [ -d "$S/libcxx-$v/include" ] || continue
  OPTS_SAVE=$OPTS; OPTS="-O0"
  lib "jsoncpp-libcxx$v" jsoncpp "-x c++ -std=c++11 -stdlib=libc++ -nostdinc++ -isystem $S/libcxx-$v/include -I$S/jsoncpp/dist" dist/jsoncpp.cpp
  # as part of the game build: Objective-C++, C++14 and the game's flags
  lib "jsoncpp-game-libcxx$v" jsoncpp "-x objective-c++ -std=c++14 -stdlib=libc++ -nostdinc++ -isystem $S/libcxx-$v/include -I$S/jsoncpp/dist -DMACOSX=1 -fpascal-strings -fasm-blocks -fstrict-aliasing -fno-threadsafe-statics -msse3 -mssse3 -fvisibility-inlines-hidden -fvisibility=hidden" dist/jsoncpp.cpp
  OPTS=$OPTS_SAVE
done
# pcrecpp (C++ wrapper): the C++98 dialect with the compiler's own libc++ headers, as an Xcode 6/7 build would
if [ -d "$S/libcxx-own/include" ]; then
  OPTS_SAVE=$OPTS; OPTS="-O2 -O3"
  for v in 8.36 8.37; do [ -d "$S/pcre-$v" ] && lib "pcrecpp$v" "pcre-$v" "-x c++ -std=c++98 -stdlib=libc++ -nostdinc++ -isystem $S/libcxx-own/include -DHAVE_CONFIG_H -fvisibility=hidden -fvisibility-inlines-hidden" pcrecpp.cc; done
  OPTS=$OPTS_SAVE
fi
ls "$O"/*/*/*.o 2>/dev/null | wc -l
