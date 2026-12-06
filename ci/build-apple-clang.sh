#!/usr/bin/env bash
# build-apple-clang.sh <llvm source dir> <build dir> <out dir> [ninja target...]
# Builds an old LLVM/clang source drop (Apple's clang-6xx..8xx, or public LLVM) with a modern
# clang and libc++ (Apple built these with clang + libc++, so that is the closest host setup).
# The same script runs on the GitHub runner (Ubuntu 24.04) and locally, so a drop is only pushed
# to CI once it has built here.
set -euo pipefail
SRC=$(cd "$1" && pwd); mkdir -p "$2" "$3"; B=$(cd "$2" && pwd); OUT=$(cd "$3" && pwd); shift 3
TARGETS=${*:-clang}
CC=${CC:-clang-18}; CXX=${CXX:-clang++-18}
command -v "$CC" >/dev/null || { CC=clang; CXX=clang++; }

# --- source fixes (idempotent) ---
mkdir -p "$OUT"
# the libc++ headers that shipped with this compiler, then drop the runtime projects (not needed, and
# Apple's drops lack their test dirs, which CMake insists on)
if [ -d "$SRC/projects/libcxx/include" ] && [ ! -d "$OUT/libcxx-include" ]; then cp -r "$SRC/projects/libcxx/include" "$OUT/libcxx-include"; fi
rm -rf "$SRC"/projects/{libcxx,libcxxabi,compiler-rt,lldb,test-suite,dragonegg,openmp}
# Mac-only dsymutil sources missing from its CMake list: mark them optional (other tools reuse dsymutil's files)
for f in "$SRC"/tools/*dsymutil*/CMakeLists.txt; do
  [ -f "$f" ] && ! grep -q LLVM_OPTIONAL_SOURCES "$f" && sed -i '1i file(GLOB LLVM_OPTIONAL_SOURCES RELATIVE ${CMAKE_CURRENT_SOURCE_DIR} *.c *.cpp)' "$f"
done
python3 "$(dirname "$0")/fix-old-llvm.py" "$SRC"

# --- configure + build ---
mkdir -p "$B"; cd "$B"
if [ ! -f build.ninja ]; then
  cmake -G Ninja "$SRC" -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_COMPILER="$CC" -DCMAKE_CXX_COMPILER="$CXX" \
    -DCMAKE_CXX_FLAGS="-stdlib=libc++ -std=gnu++11 -w -Wno-error -Wno-register -Wno-c++11-narrowing -fno-delayed-template-parsing" \
    -DCMAKE_C_FLAGS="-w" \
    -DCMAKE_EXE_LINKER_FLAGS="-stdlib=libc++" \
    -DCMAKE_SHARED_LINKER_FLAGS="-stdlib=libc++" \
    -DLLVM_TARGETS_TO_BUILD=X86 -DLLVM_ENABLE_ASSERTIONS=OFF \
    -DLLVM_INCLUDE_TESTS=OFF -DLLVM_INCLUDE_EXAMPLES=OFF -DLLVM_INCLUDE_DOCS=OFF -DLLVM_BUILD_TOOLS=OFF \
    -DLLVM_ENABLE_TERMINFO=OFF -DLLVM_ENABLE_ZLIB=OFF -DLLVM_ENABLE_LIBXML2=OFF -DLLVM_ENABLE_LIBEDIT=OFF \
    -DCLANG_ENABLE_ARCMT=OFF -DCLANG_ENABLE_STATIC_ANALYZER=OFF -DLLVM_ENABLE_WERROR=OFF >cmake.log 2>&1 \
    || { tail -40 cmake.log; exit 1; }
fi
ninja -k 0 $TARGETS 2>&1 | tee build.log | grep -E '^FAILED|error:' | head -200 || true
if [ ! -x bin/clang ]; then
  echo "clang was not built; the first failed commands and their full output:"
  grep -n -m1 -A60 '^FAILED' build.log | cut -c1-400
  grep -n 'undefined reference\|multiple definition\|undefined symbol\|cannot find' build.log | head -30 | cut -c1-300
  exit 1
fi

mkdir -p "$OUT/bin" "$OUT/lib"
cp -L bin/clang "$OUT/bin/clang"; strip "$OUT/bin/clang" || true
rm -rf "$OUT/lib/clang"; cp -r lib/clang "$OUT/lib/clang"
./bin/clang --version > "$OUT/VERSION"
cat "$OUT/VERSION"
