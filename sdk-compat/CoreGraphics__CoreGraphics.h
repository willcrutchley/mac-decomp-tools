/* Stand-in for <CoreGraphics/CoreGraphics.h> (mac-decomp-tools, MIT): geometry, displays, events used by the game. */
#ifndef _DC_COREGRAPHICS_H
#define _DC_COREGRAPHICS_H
#include <CoreFoundation/CoreFoundation.h>
#include <mach/boolean.h>
CF_EXTERN_C_BEGIN
typedef double CGFloat;
#define CGFLOAT_IS_DOUBLE 1
#define CGFLOAT_DEFINED 1
struct CGPoint { CGFloat x; CGFloat y; };
typedef struct CGPoint CGPoint;
struct CGSize { CGFloat width; CGFloat height; };
typedef struct CGSize CGSize;
struct CGVector { CGFloat dx; CGFloat dy; };
typedef struct CGVector CGVector;
struct CGRect { CGPoint origin; CGSize size; };
typedef struct CGRect CGRect;
struct CGAffineTransform { CGFloat a, b, c, d, tx, ty; };
typedef struct CGAffineTransform CGAffineTransform;
extern const CGPoint CGPointZero; extern const CGSize CGSizeZero; extern const CGRect CGRectZero, CGRectNull, CGRectInfinite;
CF_INLINE CGPoint CGPointMake(CGFloat x, CGFloat y) { CGPoint p; p.x = x; p.y = y; return p; }
CF_INLINE CGSize CGSizeMake(CGFloat w, CGFloat h) { CGSize s; s.width = w; s.height = h; return s; }
CF_INLINE CGRect CGRectMake(CGFloat x, CGFloat y, CGFloat w, CGFloat h) { CGRect r; r.origin.x = x; r.origin.y = y; r.size.width = w; r.size.height = h; return r; }
CGFloat CGRectGetMinX(CGRect rect); CGFloat CGRectGetMidX(CGRect rect); CGFloat CGRectGetMaxX(CGRect rect);
CGFloat CGRectGetMinY(CGRect rect); CGFloat CGRectGetMidY(CGRect rect); CGFloat CGRectGetMaxY(CGRect rect);
CGFloat CGRectGetWidth(CGRect rect); CGFloat CGRectGetHeight(CGRect rect);
bool CGRectEqualToRect(CGRect a, CGRect b); bool CGRectContainsPoint(CGRect rect, CGPoint point); bool CGRectIsEmpty(CGRect rect);
CGRect CGRectInset(CGRect rect, CGFloat dx, CGFloat dy); CGRect CGRectIntersection(CGRect a, CGRect b); CGRect CGRectUnion(CGRect a, CGRect b);

typedef int32_t CGError;
enum { kCGErrorSuccess = 0, kCGErrorFailure = 1000, kCGErrorIllegalArgument = 1001 };
typedef uint32_t CGDirectDisplayID;
typedef uint32_t CGOpenGLDisplayMask;
typedef uint32_t CGDisplayCount;
typedef struct CGDisplayMode *CGDisplayModeRef;
typedef struct CGColorSpace *CGColorSpaceRef;
typedef struct CGColor *CGColorRef;
typedef struct CGContext *CGContextRef;
typedef struct CGImage *CGImageRef;
typedef struct __CGEvent *CGEventRef;
typedef struct __CGEventSource *CGEventSourceRef;
#define kCGNullDirectDisplay ((CGDirectDisplayID)0)
CGDirectDisplayID CGMainDisplayID(void);
CGRect CGDisplayBounds(CGDirectDisplayID display);
size_t CGDisplayPixelsWide(CGDirectDisplayID display);
size_t CGDisplayPixelsHigh(CGDirectDisplayID display);
CGOpenGLDisplayMask CGDisplayIDToOpenGLDisplayMask(CGDirectDisplayID display);
CGDirectDisplayID CGOpenGLDisplayMaskToDisplayID(CGOpenGLDisplayMask mask);
CGError CGGetActiveDisplayList(uint32_t maxDisplays, CGDirectDisplayID *activeDisplays, uint32_t *displayCount);
CGDisplayModeRef CGDisplayCopyDisplayMode(CGDirectDisplayID display);
double CGDisplayModeGetRefreshRate(CGDisplayModeRef mode);
void CGDisplayModeRelease(CGDisplayModeRef mode);
CGError CGAssociateMouseAndMouseCursorPosition(boolean_t connected);
CGError CGWarpMouseCursorPosition(CGPoint newCursorPosition);
CGError CGDisplayHideCursor(CGDirectDisplayID display);
CGError CGDisplayShowCursor(CGDirectDisplayID display);
CGError CGDisplayMoveCursorToPoint(CGDirectDisplayID display, CGPoint point);
void CGGetLastMouseDelta(int32_t *deltaX, int32_t *deltaY);
CGEventRef CGEventCreate(CGEventSourceRef source);
CGPoint CGEventGetLocation(CGEventRef event);
CF_EXTERN_C_END
#endif
