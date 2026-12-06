/* No processes in WASI: waiting always fails. */
#pragma once
#include <sys/types.h>
#include <errno.h>
#define WNOHANG 1
#define WUNTRACED 2
#define WEXITSTATUS(s) (((s) >> 8) & 0xff)
#define WTERMSIG(s) ((s) & 0x7f)
#define WIFEXITED(s) (WTERMSIG(s) == 0)
#define WIFSIGNALED(s) (((s) & 0x7f) != 0 && ((s) & 0x7f) != 0x7f)
#define WIFSTOPPED(s) (((s) & 0xff) == 0x7f)
#define WCOREDUMP(s) 0
#ifdef __cplusplus
extern "C" {
#endif
static inline pid_t waitpid(pid_t p, int *s, int o) { (void)p; (void)s; (void)o; errno = ECHILD; return -1; }
static inline pid_t wait(int *s) { (void)s; errno = ECHILD; return -1; }
static inline pid_t wait4(pid_t p, int *s, int o, void *r) { (void)p; (void)s; (void)o; (void)r; errno = ECHILD; return -1; }
#ifdef __cplusplus
}
#endif
