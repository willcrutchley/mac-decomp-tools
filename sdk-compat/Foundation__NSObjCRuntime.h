/* Stand-in (mac-decomp-tools, MIT). */
#ifndef _DC_NSOBJCRUNTIME_H
#define _DC_NSOBJCRUNTIME_H
#include <objc/objc.h>
#include <objc/runtime.h>
#include <stdarg.h>
#include <stdint.h>
#include <limits.h>
#include <TargetConditionals.h>
#include <Availability.h>
#include <AvailabilityMacros.h>
typedef long NSInteger;
typedef unsigned long NSUInteger;
#define NSIntegerMax LONG_MAX
#define NSIntegerMin LONG_MIN
#define NSUIntegerMax ULONG_MAX
#define NSNotFound NSIntegerMax
#ifdef __cplusplus
#define FOUNDATION_EXTERN extern "C"
#else
#define FOUNDATION_EXTERN extern
#endif
#define FOUNDATION_EXPORT FOUNDATION_EXTERN
#define NS_INLINE static __inline__ __attribute__((always_inline))
#define NS_ENUM(_type, _name) enum _name : _type _name; enum _name : _type
#define NS_OPTIONS(_type, _name) enum _name : _type _name; enum _name : _type
#define NS_FORMAT_FUNCTION(F, A) __attribute__((format(__NSString__, F, A)))
#define NS_REQUIRES_NIL_TERMINATION __attribute__((sentinel(0, 1)))
#define NS_RETURNS_RETAINED __attribute__((ns_returns_retained))
#define NS_DESIGNATED_INITIALIZER
#define NS_UNAVAILABLE
#define NS_ASSUME_NONNULL_BEGIN
#define NS_ASSUME_NONNULL_END
#define API_AVAILABLE(...)
#define API_DEPRECATED(...)
#define NS_AVAILABLE_MAC(...)
#define NS_DEPRECATED_MAC(...)
#ifndef __has_feature
#define __has_feature(x) 0
#endif
#if !__has_feature(objc_arc)
#ifndef __unsafe_unretained
#define __unsafe_unretained
#endif
#ifndef __strong
#define __strong
#endif
#ifndef __weak
#define __weak
#endif
#endif
typedef NS_ENUM(NSInteger, NSComparisonResult) { NSOrderedAscending = -1L, NSOrderedSame, NSOrderedDescending };
typedef NS_OPTIONS(NSUInteger, NSEnumerationOptions) { NSEnumerationConcurrent = (1UL << 0), NSEnumerationReverse = (1UL << 1) };
#ifdef __OBJC__
@class NSString, Protocol;
FOUNDATION_EXPORT void NSLog(NSString *format, ...) NS_FORMAT_FUNCTION(1,2);
FOUNDATION_EXPORT void NSLogv(NSString *format, va_list args) NS_FORMAT_FUNCTION(1,0);
FOUNDATION_EXPORT NSString *NSStringFromSelector(SEL aSelector);
FOUNDATION_EXPORT SEL NSSelectorFromString(NSString *aSelectorName);
FOUNDATION_EXPORT NSString *NSStringFromClass(Class aClass);
FOUNDATION_EXPORT Class NSClassFromString(NSString *aClassName);
#endif
#endif
