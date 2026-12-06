/* WASI without exception handling has no setjmp/longjmp. LLVM only uses them to recover from a
   crash (CrashRecoveryContext), so setjmp always "returns 0" and longjmp aborts. */
#pragma once
#include <stdlib.h>
typedef long jmp_buf[8];
typedef long sigjmp_buf[8];
#define setjmp(b) 0
#define sigsetjmp(b, s) 0
#define longjmp(b, v) abort()
#define siglongjmp(b, v) abort()
#define _setjmp(b) 0
#define _longjmp(b, v) abort()
