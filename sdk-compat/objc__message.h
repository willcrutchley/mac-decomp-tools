/* Stand-in for <objc/message.h> (mac-decomp-tools, MIT). Cast before calling, as with Apple's strict prototypes. */
#ifndef _DC_OBJC_MESSAGE_H
#define _DC_OBJC_MESSAGE_H
#include <objc/runtime.h>
#ifdef __cplusplus
extern "C" {
#endif
#if defined(OBJC_OLD_DISPATCH_PROTOTYPES) && OBJC_OLD_DISPATCH_PROTOTYPES
id objc_msgSend(id self, SEL op, ...);
id objc_msgSendSuper(struct objc_super *super, SEL op, ...);
id objc_msgSendSuper2(struct objc_super *super, SEL op, ...);
void objc_msgSend_stret(id self, SEL op, ...);
long double objc_msgSend_fpret(id self, SEL op, ...);
#else
void objc_msgSend(void);
void objc_msgSendSuper(void);
void objc_msgSendSuper2(void);
void objc_msgSend_stret(void);
void objc_msgSend_fpret(void);
#endif
#ifdef __cplusplus
}
#endif
#endif
