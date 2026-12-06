/* Stand-in for <mach/mach.h> (mac-decomp-tools, MIT): the minimal SDK lacks it. Port and task types, mach_task_self(). */
#ifndef _DC_MACH_MACH_H
#define _DC_MACH_MACH_H
#include <mach/boolean.h>
#include <mach/kern_return.h>
#include <mach/port.h>
#include <mach/message.h>
#include <mach/mach_time.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef mach_port_t task_t, task_name_t, thread_t, thread_act_t, ipc_space_t, host_t, host_name_port_t, task_port_t, thread_port_t, semaphore_t, clock_serv_t;
extern mach_port_t mach_task_self_;
#define mach_task_self() mach_task_self_
#define current_task() mach_task_self()
mach_port_t mach_host_self(void);
mach_port_t mach_thread_self(void);
kern_return_t mach_port_deallocate(ipc_space_t task, mach_port_name_t name);
kern_return_t semaphore_create(task_t task, semaphore_t *semaphore, int policy, int value);
kern_return_t semaphore_destroy(task_t task, semaphore_t semaphore);
kern_return_t semaphore_signal(semaphore_t semaphore);
kern_return_t semaphore_wait(semaphore_t semaphore);
#ifdef __cplusplus
}
#endif
#endif
