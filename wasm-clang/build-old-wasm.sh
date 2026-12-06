#!/bin/bash
# build-old-wasm.sh <llvm-src-with-tools/clang> <wasi-sdk> <native-tblgen-bin> <build-dir> [ninja targets]
# Cross-compiles an old Apple clang drop (clang-602..800, LLVM 3.6-3.9) to wasm32-wasi.
# Version-independent: no per-version patches; missing POSIX calls are stubbed by compat/ headers
# (forced-include wasi_old_compat.h), and code that needs processes/signals fails at run time only.
# The same script runs locally and in .github/workflows/wasm-clang.yml.
set -euo pipefail
SRC=$(cd "$1" && pwd); SDK=$(cd "$2" && pwd); TBL=$(cd "$3" && pwd); mkdir -p "$4"; OUT=$(cd "$4" && pwd); shift 4
TARGETS=${*:-clang}
HERE=$(cd "$(dirname "$0")" && pwd)
rm -rf "$SRC"/projects/{libcxx,libcxxabi,compiler-rt,lldb,test-suite,dragonegg,openmp}
for f in "$SRC"/tools/*dsymutil*/CMakeLists.txt; do
  [ -f "$f" ] && ! grep -q LLVM_OPTIONAL_SOURCES "$f" && sed -i '1i file(GLOB LLVM_OPTIONAL_SOURCES RELATIVE ${CMAKE_CURRENT_SOURCE_DIR} *.c *.cpp)' "$f"
done
python3 "$HERE/../ci/fix-old-llvm.py" "$SRC"
python3 "$HERE/port-old-llvm.py" "$SRC"
F="-isystem $HERE/compat-old -isystem $HERE/compat -include $HERE/compat-old/wasi_old_compat.h -D_WASI_EMULATED_MMAN -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS -D_WASI_EMULATED_GETPID -fno-exceptions -w -Wno-error"
CXXF="$F -std=gnu++11 -Wno-register -Wno-c++11-narrowing -fno-delayed-template-parsing"
cd "$OUT"
if [ ! -f build.ninja ]; then
cmake -G Ninja "$SRC" -DUNIX=1 \
 ${CCACHE:+-DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache} \
 -DCMAKE_TOOLCHAIN_FILE="$SDK/share/cmake/wasi-sdk.cmake" -DWASI_SDK_PREFIX="$SDK" \
 -DCMAKE_BUILD_TYPE=MinSizeRel -DCMAKE_C_FLAGS="$F" -DCMAKE_CXX_FLAGS="$CXXF" \
 -DCMAKE_EXE_LINKER_FLAGS="-lwasi-emulated-mman -lwasi-emulated-signal -lwasi-emulated-process-clocks -lwasi-emulated-getpid -Wl,--max-memory=4294967296 -Wl,-z,stack-size=8388608" \
 -DLLVM_TARGETS_TO_BUILD=X86 -DLLVM_TARGET_ARCH=X86 -DLLVM_HOST_TRIPLE=wasm32-unknown-wasi -DLLVM_DEFAULT_TARGET_TRIPLE=x86_64-apple-macosx10.9 \
 -DLLVM_TABLEGEN="$TBL/llvm-tblgen" -DCLANG_TABLEGEN="$TBL/clang-tblgen" \
 -DLLVM_ENABLE_THREADS=OFF -DLLVM_ENABLE_PIC=OFF -DLLVM_ENABLE_BACKTRACES=OFF -DLLVM_ENABLE_CRASH_OVERRIDES=OFF \
 -DLLVM_ENABLE_TERMINFO=OFF -DLLVM_ENABLE_ZLIB=OFF -DLLVM_ENABLE_LIBXML2=OFF -DLLVM_ENABLE_LIBEDIT=OFF -DLLVM_ENABLE_LIBPFM=OFF \
 -DLLVM_INCLUDE_TESTS=OFF -DLLVM_INCLUDE_EXAMPLES=OFF -DLLVM_INCLUDE_BENCHMARKS=OFF -DLLVM_INCLUDE_UTILS=OFF -DLLVM_INCLUDE_DOCS=OFF -DLLVM_BUILD_TOOLS=OFF \
 -DLLVM_ENABLE_PLUGINS=OFF -DLLVM_ENABLE_RTTI=OFF -DLLVM_ENABLE_EH=OFF -DLLVM_ENABLE_ASSERTIONS=OFF -DLLVM_ENABLE_WERROR=OFF \
 -DCLANG_ENABLE_ARCMT=OFF -DCLANG_ENABLE_STATIC_ANALYZER=OFF -DCLANG_BUILD_TOOLS=OFF -DCLANG_INCLUDE_TESTS=OFF -DCLANG_INCLUDE_DOCS=OFF \
 -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -Wno-dev > cmake.log 2>&1 || { tail -40 cmake.log; exit 1; }
fi
ninja -k 0 $TARGETS 2>&1 | tee build.log | grep -E '^FAILED|error:|undefined symbol' | head -300 || true
