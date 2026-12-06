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
print(f'port-old-llvm: {n} edits')
