/* Forced-include shims for POSIX calls LLVM 6 uses that WASI lacks. */
#pragma once
#ifdef __wasi__
#include <sys/types.h>
#include <errno.h>
#include <unistd.h>
#ifdef __cplusplus
extern "C" {
#endif
static inline uid_t wasi_compat_getuid(void) { return 0; }
#define getuid wasi_compat_getuid
#define geteuid wasi_compat_getuid
static inline int wasi_compat_chmod(const char *p, mode_t m) { (void)p; (void)m; return 0; }
#define chmod wasi_compat_chmod
static inline int wasi_compat_fchmod(int fd, mode_t m) { (void)fd; (void)m; return 0; }
#define fchmod wasi_compat_fchmod
static inline mode_t wasi_compat_umask(mode_t m) { (void)m; return 022; }
#define umask wasi_compat_umask
#ifdef __cplusplus
}
#endif
#endif
