#!/usr/bin/env python3
"""Source fixes that let old LLVM/clang drops (3.4-era to Apple clang-800) build with clang 18 + libc++.
Each fix is a (file glob, old, new) text substitution; a fix that does not apply is skipped.
Every fix here was found by building the drops locally (ci/build-apple-clang.sh)."""
import sys, glob, os
SRC = sys.argv[1]
FIXES = [
    # LLVM 3.5 / clang-600: the converting move constructor writes S.Obj of another instantiation;
    # modern clang enforces access there. Later LLVM added this friend declaration.
    ('include/llvm/ADT/IntrusiveRefCntPtr.h',
     '    T* Obj;\n    typedef IntrusiveRefCntPtr this_type;\n  public:',
     '    T* Obj;\n    typedef IntrusiveRefCntPtr this_type;\n    template <typename X> friend class IntrusiveRefCntPtr;\n  public:'),
    # LLVM 3.5 / clang-600: calls msan hooks whenever <sanitizer/msan_interface.h> exists (it does on
    # the CI runner, not locally), without linking the sanitizer runtime. Later LLVM checks the feature.
    ('include/llvm/Support/Compiler.h',
     '#if defined(HAVE_SANITIZER_MSAN_INTERFACE_H)',
     '#if defined(HAVE_SANITIZER_MSAN_INTERFACE_H) && __has_feature(memory_sanitizer)'),
]
n = 0
for pat, old, new in FIXES:
    for f in glob.glob(os.path.join(SRC, pat), recursive=True):
        s = open(f, encoding='utf-8', errors='surrogateescape').read()
        if old in s and new not in s:
            open(f, 'w', encoding='utf-8', errors='surrogateescape').write(s.replace(old, new)); n += 1
print(f'fix-old-llvm: {n} edits')
