/* Forced-include shims so old LLVM (3.6-3.9) Unix support code compiles for wasm32-wasi.
   Each call does nothing or fails with ENOSYS: clang runs as a single -cc1 process here. */
#pragma once
#include "wasi_compat.h"
#ifdef __wasi__
#include <sys/types.h>
#include <errno.h>
#include <signal.h>
#include <stddef.h>
#include <time.h>
#ifndef CLOCK_PROCESS_CPUTIME_ID
#define CLOCK_PROCESS_CPUTIME_ID CLOCK_MONOTONIC
#endif
#ifdef __cplusplus
extern "C" {
#endif
/* signals: sigaction and masks (wasi-libc's emulated signals only have signal() and raise()) */
#ifndef SIG_BLOCK
typedef unsigned long wasi_old_sigset_t;
#define sigset_t wasi_old_sigset_t
#define SIG_BLOCK 0
#define SIG_UNBLOCK 1
#define SIG_SETMASK 2
#endif
#ifndef SA_RESTART
#define SA_NOCLDSTOP 1
#define SA_SIGINFO 4
#define SA_ONSTACK 0x08000000
#define SA_RESTART 0x10000000
#define SA_NODEFER 0x40000000
#define SA_RESETHAND 0x80000000
#endif
typedef struct { int si_signo, si_errno, si_code; void *si_addr; } wasi_old_siginfo_t;
#define siginfo_t wasi_old_siginfo_t
struct sigaction { void (*sa_handler)(int); void (*sa_sigaction)(int, siginfo_t *, void *); sigset_t sa_mask; int sa_flags; };
typedef struct { void *ss_sp; int ss_flags; size_t ss_size; } wasi_old_stack_t;
#define stack_t wasi_old_stack_t
#ifndef SS_DISABLE
#define SS_ONSTACK 1
#define SS_DISABLE 2
#endif
#ifndef MINSIGSTKSZ
#define MINSIGSTKSZ 2048
#define SIGSTKSZ 8192
#endif
static inline int sigaction(int s, const struct sigaction *a, struct sigaction *o) { (void)s; (void)a; if (o) { o->sa_handler = 0; o->sa_sigaction = 0; o->sa_mask = 0; o->sa_flags = 0; } return 0; }
static inline int sigemptyset(sigset_t *s) { *s = 0; return 0; }
static inline int sigfillset(sigset_t *s) { *s = ~0ul; return 0; }
static inline int sigaddset(sigset_t *s, int n) { *s |= 1ul << (n & 63); return 0; }
static inline int sigdelset(sigset_t *s, int n) { *s &= ~(1ul << (n & 63)); return 0; }
static inline int sigismember(const sigset_t *s, int n) { return (int)((*s >> (n & 63)) & 1); }
static inline int sigprocmask(int h, const sigset_t *s, sigset_t *o) { (void)h; (void)s; if (o) *o = 0; return 0; }
static inline int pthread_sigmask(int h, const sigset_t *s, sigset_t *o) { return sigprocmask(h, s, o); }
static inline int sigaltstack(const stack_t *s, stack_t *o) { (void)s; if (o) { o->ss_sp = 0; o->ss_flags = SS_DISABLE; o->ss_size = 0; } return 0; }
static inline int kill(pid_t p, int s) { (void)p; (void)s; errno = ENOSYS; return -1; }
/* host name (LockFileManager names its lock files after it): wasi-libc declares nothing to link against */
#include <unistd.h>
#include <string.h>
static inline int wasi_old_gethostname(char *n, size_t len) { if (len) { strncpy(n, "wasm", len); n[len - 1] = 0; } return 0; }
#define gethostname wasi_old_gethostname
/* processes */
static inline pid_t fork(void) { errno = ENOSYS; return -1; }
static inline pid_t vfork(void) { errno = ENOSYS; return -1; }
static inline int execve(const char *p, char *const a[], char *const e[]) { (void)p; (void)a; (void)e; errno = ENOSYS; return -1; }
static inline int execv(const char *p, char *const a[]) { (void)p; (void)a; errno = ENOSYS; return -1; }
static inline int execvp(const char *p, char *const a[]) { (void)p; (void)a; errno = ENOSYS; return -1; }
static inline pid_t getsid(pid_t p) { (void)p; return 1; }
static inline pid_t getppid(void) { return 1; }
static inline unsigned alarm(unsigned s) { (void)s; return 0; }
static inline int dup2(int a, int b) { (void)a; (void)b; errno = ENOSYS; return -1; }
static inline int pipe(int f[2]) { (void)f; errno = ENOSYS; return -1; }
#ifdef __cplusplus
}
#endif
#endif
