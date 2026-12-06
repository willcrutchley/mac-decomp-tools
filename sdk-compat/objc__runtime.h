/* Stand-in for <objc/runtime.h> (mac-decomp-tools, MIT). */
#ifndef _DC_OBJC_RUNTIME_H
#define _DC_OBJC_RUNTIME_H
#include <objc/objc.h>
typedef struct objc_method *Method;
typedef struct objc_ivar *Ivar;
typedef struct objc_property *objc_property_t;
#ifdef __OBJC__
@class Protocol;
#else
typedef struct objc_object Protocol;
#endif
struct objc_super { id receiver; Class super_class; };
#ifdef __cplusplus
extern "C" {
#endif
id objc_getClass(const char *name);
id objc_getMetaClass(const char *name);
id objc_lookUpClass(const char *name);
Class objc_getRequiredClass(const char *name);
Protocol *objc_getProtocol(const char *name);
Class objc_allocateClassPair(Class superclass, const char *name, size_t extraBytes);
void objc_registerClassPair(Class cls);
id objc_constructInstance(Class cls, void *bytes);
const char **objc_copyClassNamesForImage(const char *image, unsigned int *outCount);
Class object_getClass(id obj);
Class object_setClass(id obj, Class cls);
const char *class_getName(Class cls);
Class class_getSuperclass(Class cls);
size_t class_getInstanceSize(Class cls);
Method class_getInstanceMethod(Class cls, SEL name);
Method class_getClassMethod(Class cls, SEL name);
IMP class_getMethodImplementation(Class cls, SEL name);
BOOL class_respondsToSelector(Class cls, SEL sel);
BOOL class_addMethod(Class cls, SEL name, IMP imp, const char *types);
IMP class_replaceMethod(Class cls, SEL name, IMP imp, const char *types);
BOOL class_addIvar(Class cls, const char *name, size_t size, uint8_t alignment, const char *types);
Ivar class_getInstanceVariable(Class cls, const char *name);
ptrdiff_t ivar_getOffset(Ivar v);
IMP method_getImplementation(Method m);
IMP method_setImplementation(Method m, IMP imp);
void method_exchangeImplementations(Method m1, Method m2);
const char *method_getTypeEncoding(Method m);
id objc_getAssociatedObject(id object, const void *key);
void objc_setAssociatedObject(id object, const void *key, id value, uintptr_t policy);
void *objc_autoreleasePoolPush(void);
void objc_autoreleasePoolPop(void *ctx);
#ifdef __cplusplus
}
#endif
#endif
