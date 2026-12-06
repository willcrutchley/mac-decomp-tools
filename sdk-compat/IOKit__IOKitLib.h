/* Stand-in for <IOKit/IOKitLib.h> (mac-decomp-tools, MIT). */
#ifndef _DC_IOKITLIB_H
#define _DC_IOKITLIB_H
#include <CoreFoundation/CoreFoundation.h>
#include <mach/mach.h>
CF_EXTERN_C_BEGIN
typedef mach_port_t io_object_t;
typedef io_object_t io_connect_t, io_iterator_t, io_registry_entry_t, io_service_t;
typedef kern_return_t IOReturn;
#define kIOReturnSuccess KERN_SUCCESS
extern const mach_port_t kIOMasterPortDefault;
CFMutableDictionaryRef IOServiceMatching(const char *name);
CFMutableDictionaryRef IOServiceNameMatching(const char *name);
kern_return_t IOServiceGetMatchingServices(mach_port_t masterPort, CFDictionaryRef matching, io_iterator_t *existing);
io_service_t IOServiceGetMatchingService(mach_port_t masterPort, CFDictionaryRef matching);
io_object_t IOIteratorNext(io_iterator_t iterator);
kern_return_t IOObjectRelease(io_object_t object);
kern_return_t IOServiceOpen(io_service_t service, task_port_t owningTask, uint32_t type, io_connect_t *connect);
kern_return_t IOServiceClose(io_connect_t connect);
kern_return_t IOConnectCallScalarMethod(mach_port_t connection, uint32_t selector, const uint64_t *input, uint32_t inputCnt, uint64_t *output, uint32_t *outputCnt);
kern_return_t IOConnectCallStructMethod(mach_port_t connection, uint32_t selector, const void *inputStruct, size_t inputStructCnt, void *outputStruct, size_t *outputStructCnt);
CFTypeRef IORegistryEntryCreateCFProperty(io_registry_entry_t entry, CFStringRef key, CFAllocatorRef allocator, uint32_t options);
CF_EXTERN_C_END
#endif
