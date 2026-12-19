#!/usr/bin/env python3
"""Text fixes so old LLVM drops (3.6-3.9) build for wasm32-wasi; idempotent, skipped where they do not apply."""
import sys, os
SRC = sys.argv[1]
n = 0
def wrap(rel, wasi_text):
    """Put a WASI replacement in front of a whole file: #ifdef __wasi__ <replacement> #else <original> #endif"""
    global n
    f = os.path.join(SRC, rel)
    if not os.path.exists(f): return
    s = open(f, encoding='utf-8', errors='surrogateescape').read()
    if 'WASI-PORT' in s: return
    open(f, 'w', encoding='utf-8', errors='surrogateescape').write(f'#ifdef __wasi__ /* WASI-PORT */\n{wasi_text}\n#else\n{s}\n#endif\n'); n += 1

# WASI's libc++ has no threads, so no <future>: thread pools run each task at once on the caller.
wrap('include/llvm/Support/ThreadPool.h', r'''
#ifndef LLVM_SUPPORT_THREAD_POOL_H
#define LLVM_SUPPORT_THREAD_POOL_H
#include <functional>
#include <utility>
namespace llvm {
struct ThreadPoolReadyFuture { void wait() const {} void get() const {} };
class ThreadPool {
public:
  ThreadPool() {}
  ThreadPool(unsigned) {}
  ~ThreadPool() {}
  template <typename Function, typename... Args>
  ThreadPoolReadyFuture async(Function &&F, Args &&... ArgList) { std::bind(std::forward<Function>(F), std::forward<Args>(ArgList)...)(); return {}; }
  template <typename Function> ThreadPoolReadyFuture async(Function &&F) { F(); return {}; }
  void wait() {}
};
}
#endif''')
wrap('lib/Support/ThreadPool.cpp', '')
# wasi-libc defines the LFS64 names (fopen64, stat64...) as macros for the plain ones; in
# TargetLibraryInfo they are enumerators of their own, so the macros make duplicate enumerators.
import glob
UNDEF = '#ifdef __wasi__ /* WASI-LFS64 */\n' + ''.join(f'#undef {x}\n' for x in
  'fopen64 fseeko64 fstat64 fstatvfs64 ftello64 lstat64 open64 stat64 statvfs64 tmpfile64'.split()) + '#endif\n'
for f in glob.glob(os.path.join(SRC, 'include/llvm/**/TargetLibraryInfo.*'), recursive=True):
    t = open(f, encoding='utf-8', errors='surrogateescape').read()
    if 'WASI-LFS64' in t: continue
    if f.endswith('.def'):
        t = UNDEF + t
    else:  # after the includes, before the enum
        k = t.find('namespace llvm')
        t = t[:k] + UNDEF + t[k:]
    open(f, 'w', encoding='utf-8', errors='surrogateescape').write(t); n += 1

# Small text edits: (file, old, new), applied where the old text is present.
def edit(rel, old, new):
    global n
    f = os.path.join(SRC, rel)
    if not os.path.exists(f): return
    s = open(f, encoding='utf-8', errors='surrogateescape').read()
    if old not in s: return
    open(f, 'w', encoding='utf-8', errors='surrogateescape').write(s.replace(old, new)); n += 1
# LLVM 3.7 (Xcode 7.0): an implicit unique_ptr -> bool conversion newer clangs reject
edit('include/llvm/IR/ValueMap.h', 'bool hasMD() const { return MDMap; }', 'bool hasMD() const { return bool(MDMap); }')
# LLVM 3.9 (Xcode 8.2): an ELF linker flag wasm-ld does not know
for root, _, files in os.walk(SRC):
    for fn in files:
        if fn == 'CMakeLists.txt' or fn.endswith('.cmake'):
            rel = os.path.relpath(os.path.join(root, fn), SRC)
            edit(rel, '-Wl,-allow-shlib-undefined', ''); edit(rel, '-Wl,--allow-shlib-undefined', '')
print(f'port-old-llvm: {n} edits')
