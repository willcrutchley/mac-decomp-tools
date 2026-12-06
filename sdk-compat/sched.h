/* Minimal sched.h for the macOS SDK subset (libc++ __threading_support needs it). */
#ifndef _SCHED_H_
#define _SCHED_H_
#ifdef __cplusplus
extern "C" {
#endif
struct sched_param { int sched_priority; int __opaque[4]; };
int sched_yield(void);
int sched_get_priority_min(int);
int sched_get_priority_max(int);
#define SCHED_OTHER 1
#define SCHED_FIFO  4
#define SCHED_RR    2
#ifdef __cplusplus
}
#endif
#endif
