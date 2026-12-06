/* Stand-in for <objc/objc.h> (mac-decomp-tools, MIT): the Objective-C 2 runtime types on x86-64 macOS. */
#ifndef _DC_OBJC_OBJC_H
#define _DC_OBJC_OBJC_H
#include <stdint.h>
#include <stddef.h>
typedef struct objc_class *Class;
typedef struct objc_object { Class isa; } *id;
typedef struct objc_selector *SEL;
typedef id (*IMP)(id, SEL, ...);
typedef signed char BOOL; /* x86-64 macOS: BOOL is signed char (encoded "c") */
#define OBJC_BOOL_IS_BOOL 0
#define YES ((BOOL)1)
#define NO ((BOOL)0)
#ifndef nil
#define nil ((id)0)
#endif
#ifndef Nil
#define Nil ((Class)0)
#endif
#define OBJC_EXPORT extern
#define OBJC_ROOT_CLASS __attribute__((objc_root_class))
#define NS_ROOT_CLASS OBJC_ROOT_CLASS
#ifdef __cplusplus
extern "C" {
#endif
const char *sel_getName(SEL sel);
SEL sel_registerName(const char *str);
SEL sel_getUid(const char *str);
BOOL sel_isEqual(SEL a, SEL b);
const char *object_getClassName(id obj);
id objc_retain(id); void objc_release(id); id objc_autorelease(id);
#ifdef __cplusplus
}
#endif
#endif
