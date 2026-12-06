/* Stand-in for <objc/NSObject.h> (mac-decomp-tools, MIT): the NSObject protocol and root class. */
#ifndef _DC_OBJC_NSOBJECT_H
#define _DC_OBJC_NSOBJECT_H
#include <objc/objc.h>
#include <objc/runtime.h>
#ifdef __OBJC__
@class NSString, NSMethodSignature, NSInvocation;
struct _NSZone;
@protocol NSObject
- (BOOL)isEqual:(id)object;
@property (readonly) unsigned long hash;
@property (readonly) Class superclass;
- (Class)class;
- (instancetype)self;
- (id)performSelector:(SEL)aSelector;
- (id)performSelector:(SEL)aSelector withObject:(id)object;
- (id)performSelector:(SEL)aSelector withObject:(id)object1 withObject:(id)object2;
- (BOOL)isProxy;
- (BOOL)isKindOfClass:(Class)aClass;
- (BOOL)isMemberOfClass:(Class)aClass;
- (BOOL)conformsToProtocol:(Protocol *)aProtocol;
- (BOOL)respondsToSelector:(SEL)aSelector;
- (instancetype)retain;
- (oneway void)release;
- (instancetype)autorelease;
- (unsigned long)retainCount;
- (struct _NSZone *)zone;
@property (readonly, copy) NSString *description;
@optional
@property (readonly, copy) NSString *debugDescription;
@end

OBJC_ROOT_CLASS
@interface NSObject <NSObject> {
  Class isa;
}
+ (void)load;
+ (void)initialize;
- (instancetype)init;
+ (instancetype)new;
+ (instancetype)allocWithZone:(struct _NSZone *)zone;
+ (instancetype)alloc;
- (void)dealloc;
- (void)finalize;
- (id)copy;
- (id)mutableCopy;
+ (BOOL)instancesRespondToSelector:(SEL)aSelector;
+ (BOOL)conformsToProtocol:(Protocol *)protocol;
- (IMP)methodForSelector:(SEL)aSelector;
- (void)doesNotRecognizeSelector:(SEL)aSelector;
- (void)performSelectorOnMainThread:(SEL)aSelector withObject:(id)arg waitUntilDone:(BOOL)wait;
- (void)performSelector:(SEL)aSelector withObject:(id)anArgument afterDelay:(double)delay;
+ (Class)superclass;
+ (Class)class;
+ (NSString *)description;
- (BOOL)isEqualTo:(id)object;
@end

#endif
#endif
