/* Stand-in for <mach/mach_time.h> (mac-decomp-tools, MIT). */
#ifndef _DC_MACH_MACH_TIME_H
#define _DC_MACH_MACH_TIME_H
#include <stdint.h>
#include <mach/kern_return.h>
struct mach_timebase_info { uint32_t numer; uint32_t denom; };
typedef struct mach_timebase_info *mach_timebase_info_t;
typedef struct mach_timebase_info mach_timebase_info_data_t;
#ifdef __cplusplus
extern "C" {
#endif
kern_return_t mach_timebase_info(mach_timebase_info_t info);
uint64_t mach_absolute_time(void);
uint64_t mach_continuous_time(void);
kern_return_t mach_wait_until(uint64_t deadline);
#ifdef __cplusplus
}
#endif
#endif
