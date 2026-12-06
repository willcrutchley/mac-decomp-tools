/* Stand-in for <AppKit/AppKit.h> (mac-decomp-tools, MIT): the AppKit classes, functions and constants the game
 * and its launcher use, with Apple's signatures. Anything missing: declare it in a project header. */
#ifndef _DC_APPKIT_H
#define _DC_APPKIT_H
#include <Foundation/Foundation.h>
#include <OpenGL/OpenGL.h>
#define APPKIT_EXTERN FOUNDATION_EXTERN
typedef double NSAppKitVersion;
APPKIT_EXTERN const NSAppKitVersion NSAppKitVersionNumber;
#define NSAppKitVersionNumber10_7 1138
#define NSAppKitVersionNumber10_8 1187
#define NSAppKitVersionNumber10_9 1265
#define NSAppKitVersionNumber10_10 1343
#define NSAppKitVersionNumber10_11 1404
#define NSAppKitVersionNumber10_12 1504
#define NSAppKitVersionNumber10_13 1561
#define NSAppKitVersionNumber10_14 1671

typedef NS_ENUM(NSUInteger, NSCompositingOperation) {
  NSCompositingOperationClear = 0, NSCompositingOperationCopy = 1, NSCompositingOperationSourceOver = 2, NSCompositingOperationSourceIn = 3,
  NSCompositingOperationSourceOut = 4, NSCompositingOperationSourceAtop = 5, NSCompositingOperationDestinationOver = 6
};
#define NSCompositeClear NSCompositingOperationClear
#define NSCompositeCopy NSCompositingOperationCopy
#define NSCompositeSourceOver NSCompositingOperationSourceOver
typedef NS_OPTIONS(NSUInteger, NSWindowStyleMask) {
  NSWindowStyleMaskBorderless = 0, NSWindowStyleMaskTitled = 1 << 0, NSWindowStyleMaskClosable = 1 << 1, NSWindowStyleMaskMiniaturizable = 1 << 2,
  NSWindowStyleMaskResizable = 1 << 3, NSWindowStyleMaskTexturedBackground = 1 << 8, NSWindowStyleMaskUnifiedTitleAndToolbar = 1 << 12,
  NSWindowStyleMaskFullScreen = 1 << 14, NSWindowStyleMaskFullSizeContentView = 1 << 15
};
#define NSBorderlessWindowMask NSWindowStyleMaskBorderless
#define NSTitledWindowMask NSWindowStyleMaskTitled
#define NSClosableWindowMask NSWindowStyleMaskClosable
#define NSMiniaturizableWindowMask NSWindowStyleMaskMiniaturizable
#define NSResizableWindowMask NSWindowStyleMaskResizable
#define NSFullScreenWindowMask NSWindowStyleMaskFullScreen
typedef NS_OPTIONS(NSUInteger, NSWindowCollectionBehavior) {
  NSWindowCollectionBehaviorDefault = 0, NSWindowCollectionBehaviorCanJoinAllSpaces = 1 << 0, NSWindowCollectionBehaviorMoveToActiveSpace = 1 << 1,
  NSWindowCollectionBehaviorManaged = 1 << 2, NSWindowCollectionBehaviorTransient = 1 << 3, NSWindowCollectionBehaviorStationary = 1 << 4,
  NSWindowCollectionBehaviorParticipatesInCycle = 1 << 5, NSWindowCollectionBehaviorIgnoresCycle = 1 << 6,
  NSWindowCollectionBehaviorFullScreenPrimary = 1 << 7, NSWindowCollectionBehaviorFullScreenAuxiliary = 1 << 8, NSWindowCollectionBehaviorFullScreenNone = 1 << 9
};
typedef NS_ENUM(NSUInteger, NSBackingStoreType) { NSBackingStoreRetained = 0, NSBackingStoreNonretained = 1, NSBackingStoreBuffered = 2 };
typedef NS_OPTIONS(NSUInteger, NSTrackingAreaOptions) {
  NSTrackingMouseEnteredAndExited = 0x01, NSTrackingMouseMoved = 0x02, NSTrackingCursorUpdate = 0x04, NSTrackingActiveWhenFirstResponder = 0x10,
  NSTrackingActiveInKeyWindow = 0x20, NSTrackingActiveInActiveApp = 0x40, NSTrackingActiveAlways = 0x80, NSTrackingAssumeInside = 0x100,
  NSTrackingInVisibleRect = 0x200, NSTrackingEnabledDuringMouseDrag = 0x400
};
typedef NS_OPTIONS(NSUInteger, NSEventModifierFlags) {
  NSEventModifierFlagCapsLock = 1 << 16, NSEventModifierFlagShift = 1 << 17, NSEventModifierFlagControl = 1 << 18, NSEventModifierFlagOption = 1 << 19,
  NSEventModifierFlagCommand = 1 << 20, NSEventModifierFlagNumericPad = 1 << 21, NSEventModifierFlagHelp = 1 << 22, NSEventModifierFlagFunction = 1 << 23,
  NSEventModifierFlagDeviceIndependentFlagsMask = 0xffff0000UL
};
#define NSAlphaShiftKeyMask NSEventModifierFlagCapsLock
#define NSShiftKeyMask NSEventModifierFlagShift
#define NSControlKeyMask NSEventModifierFlagControl
#define NSAlternateKeyMask NSEventModifierFlagOption
#define NSCommandKeyMask NSEventModifierFlagCommand
#define NSNumericPadKeyMask NSEventModifierFlagNumericPad
#define NSFunctionKeyMask NSEventModifierFlagFunction
#define NSDeviceIndependentModifierFlagsMask NSEventModifierFlagDeviceIndependentFlagsMask
typedef NS_ENUM(NSUInteger, NSEventType) {
  NSEventTypeLeftMouseDown = 1, NSEventTypeLeftMouseUp = 2, NSEventTypeRightMouseDown = 3, NSEventTypeRightMouseUp = 4, NSEventTypeMouseMoved = 5,
  NSEventTypeLeftMouseDragged = 6, NSEventTypeRightMouseDragged = 7, NSEventTypeMouseEntered = 8, NSEventTypeMouseExited = 9, NSEventTypeKeyDown = 10,
  NSEventTypeKeyUp = 11, NSEventTypeFlagsChanged = 12, NSEventTypeScrollWheel = 22, NSEventTypeOtherMouseDown = 25, NSEventTypeOtherMouseUp = 26, NSEventTypeOtherMouseDragged = 27
};
typedef NS_ENUM(NSUInteger, NSAlertStyle) { NSAlertStyleWarning = 0, NSAlertStyleInformational = 1, NSAlertStyleCritical = 2 };
#define NSWarningAlertStyle NSAlertStyleWarning
#define NSInformationalAlertStyle NSAlertStyleInformational
#define NSCriticalAlertStyle NSAlertStyleCritical
typedef NSInteger NSModalResponse;
enum { NSAlertFirstButtonReturn = 1000, NSAlertSecondButtonReturn = 1001, NSAlertThirdButtonReturn = 1002 };
typedef NS_ENUM(NSUInteger, NSApplicationTerminateReply) { NSTerminateCancel = 0, NSTerminateNow = 1, NSTerminateLater = 2 };
typedef NS_ENUM(NSInteger, NSApplicationActivationPolicy) { NSApplicationActivationPolicyRegular, NSApplicationActivationPolicyAccessory, NSApplicationActivationPolicyProhibited };
typedef NS_OPTIONS(NSUInteger, NSApplicationPresentationOptions) {
  NSApplicationPresentationDefault = 0, NSApplicationPresentationAutoHideDock = 1 << 0, NSApplicationPresentationHideDock = 1 << 1,
  NSApplicationPresentationAutoHideMenuBar = 1 << 2, NSApplicationPresentationHideMenuBar = 1 << 3, NSApplicationPresentationFullScreen = 1 << 10
};
typedef uint32_t NSOpenGLPixelFormatAttribute;
enum {
  NSOpenGLPFAAllRenderers = 1, NSOpenGLPFATripleBuffer = 3, NSOpenGLPFADoubleBuffer = 5, NSOpenGLPFAAuxBuffers = 7, NSOpenGLPFAColorSize = 8,
  NSOpenGLPFAAlphaSize = 11, NSOpenGLPFADepthSize = 12, NSOpenGLPFAStencilSize = 13, NSOpenGLPFAAccumSize = 14, NSOpenGLPFAMinimumPolicy = 51,
  NSOpenGLPFAMaximumPolicy = 52, NSOpenGLPFASampleBuffers = 55, NSOpenGLPFASamples = 56, NSOpenGLPFAAuxDepthStencil = 57, NSOpenGLPFAColorFloat = 58,
  NSOpenGLPFAMultisample = 59, NSOpenGLPFASupersample = 60, NSOpenGLPFASampleAlpha = 61, NSOpenGLPFARendererID = 70, NSOpenGLPFANoRecovery = 72,
  NSOpenGLPFAAccelerated = 73, NSOpenGLPFAClosestPolicy = 74, NSOpenGLPFABackingStore = 76, NSOpenGLPFAScreenMask = 84,
  NSOpenGLPFAAllowOfflineRenderers = 96, NSOpenGLPFAAcceleratedCompute = 97, NSOpenGLPFAOpenGLProfile = 99, NSOpenGLPFAVirtualScreenCount = 128
};
enum { NSOpenGLProfileVersionLegacy = 0x1000, NSOpenGLProfileVersion3_2Core = 0x3200, NSOpenGLProfileVersion4_1Core = 0x4100 };
typedef NS_ENUM(NSInteger, NSOpenGLContextParameter) { NSOpenGLContextParameterSwapInterval = 222, NSOpenGLContextParameterSurfaceOrder = 235, NSOpenGLContextParameterSurfaceOpacity = 236, NSOpenGLContextParameterSurfaceBackingSize = 304 };
#define NSOpenGLCPSwapInterval NSOpenGLContextParameterSwapInterval
#define NSOpenGLCPSurfaceOrder NSOpenGLContextParameterSurfaceOrder
#define NSOpenGLCPSurfaceOpacity NSOpenGLContextParameterSurfaceOpacity

#ifdef __OBJC__
@class NSApplication, NSWindow, NSView, NSEvent, NSMenu, NSMenuItem, NSColor, NSImage, NSCursor, NSScreen, NSTrackingArea, NSOpenGLContext, NSOpenGLPixelFormat, NSGraphicsContext, NSNib, NSTextField, NSButton;
APPKIT_EXTERN id NSApp;
APPKIT_EXTERN int NSApplicationMain(int argc, const char *argv[]);
APPKIT_EXTERN void NSRectFill(NSRect rect);
APPKIT_EXTERN void NSRectFillUsingOperation(NSRect rect, NSCompositingOperation op);
APPKIT_EXTERN void NSBeep(void);
APPKIT_EXTERN NSString *const NSApplicationDidBecomeActiveNotification, *const NSApplicationDidResignActiveNotification, *const NSWindowDidResizeNotification;

@interface NSResponder : NSObject <NSCoding>
@property (assign) NSResponder *nextResponder;
- (BOOL)acceptsFirstResponder;
- (BOOL)becomeFirstResponder;
- (BOOL)resignFirstResponder;
- (void)mouseDown:(NSEvent *)event;
- (void)rightMouseDown:(NSEvent *)event;
- (void)otherMouseDown:(NSEvent *)event;
- (void)mouseUp:(NSEvent *)event;
- (void)rightMouseUp:(NSEvent *)event;
- (void)otherMouseUp:(NSEvent *)event;
- (void)mouseMoved:(NSEvent *)event;
- (void)mouseDragged:(NSEvent *)event;
- (void)scrollWheel:(NSEvent *)event;
- (void)rightMouseDragged:(NSEvent *)event;
- (void)otherMouseDragged:(NSEvent *)event;
- (void)mouseEntered:(NSEvent *)event;
- (void)mouseExited:(NSEvent *)event;
- (void)keyDown:(NSEvent *)event;
- (void)keyUp:(NSEvent *)event;
- (void)flagsChanged:(NSEvent *)event;
- (void)cursorUpdate:(NSEvent *)event;
@end

@interface NSApplication : NSResponder
+ (NSApplication *)sharedApplication;
@property (assign) id delegate;
@property (readonly, retain) NSMenu *mainMenu;
@property (readonly, getter=isActive) BOOL active;
@property (readonly) NSWindow *keyWindow;
@property (readonly) NSWindow *mainWindow;
@property NSApplicationPresentationOptions presentationOptions;
- (void)run;
- (void)stop:(id)sender;
- (void)terminate:(id)sender;
- (void)hide:(id)sender;
- (void)unhide:(id)sender;
- (void)activateIgnoringOtherApps:(BOOL)flag;
- (BOOL)setActivationPolicy:(NSApplicationActivationPolicy)activationPolicy;
- (NSModalResponse)runModalForWindow:(NSWindow *)window;
- (void)stopModal;
- (void)orderFrontStandardAboutPanel:(id)sender;
- (NSEvent *)nextEventMatchingMask:(unsigned long long)mask untilDate:(NSDate *)expiration inMode:(NSRunLoopMode)mode dequeue:(BOOL)deqFlag;
- (void)sendEvent:(NSEvent *)event;
- (void)updateWindows;
- (void)finishLaunching;
- (void)setMainMenu:(NSMenu *)mainMenu;
@end

@protocol NSApplicationDelegate <NSObject>
@optional
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender;
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender;
- (void)applicationWillFinishLaunching:(NSNotification *)notification;
- (void)applicationDidFinishLaunching:(NSNotification *)notification;
- (void)applicationWillTerminate:(NSNotification *)notification;
- (void)applicationDidBecomeActive:(NSNotification *)notification;
- (void)applicationDidResignActive:(NSNotification *)notification;
- (void)applicationWillHide:(NSNotification *)notification;
- (void)applicationDidUnhide:(NSNotification *)notification;
@end

@interface NSView : NSResponder
- (instancetype)initWithFrame:(NSRect)frameRect;
@property NSRect frame;
@property NSRect bounds;
@property (readonly, assign) NSWindow *window;
@property (readonly, assign) NSView *superview;
@property (copy) NSArray *subviews;
@property (getter=isHidden) BOOL hidden;
@property BOOL needsDisplay;
@property NSUInteger autoresizingMask;
@property BOOL autoresizesSubviews;
@property BOOL wantsLayer;
@property BOOL wantsBestResolutionOpenGLSurface;
@property (readonly, getter=isOpaque) BOOL opaque;
@property (readonly) BOOL canDraw;
@property (readonly, copy) NSArray *trackingAreas;
- (void)addSubview:(NSView *)view;
- (void)removeFromSuperview;
- (void)viewDidMoveToWindow;
- (void)viewWillMoveToWindow:(NSWindow *)newWindow;
- (void)drawRect:(NSRect)dirtyRect;
- (void)setNeedsDisplay:(BOOL)flag;
- (void)setNeedsDisplayInRect:(NSRect)invalidRect;
- (BOOL)needsToDrawRect:(NSRect)rect;
- (BOOL)shouldDrawColor;
- (void)display;
- (void)setFrameSize:(NSSize)newSize;
- (void)setFrameOrigin:(NSPoint)newOrigin;
- (NSPoint)convertPoint:(NSPoint)point fromView:(NSView *)view;
- (NSPoint)convertPoint:(NSPoint)point toView:(NSView *)view;
- (NSRect)convertRect:(NSRect)rect toView:(NSView *)view;
- (NSRect)convertRectToBacking:(NSRect)rect;
- (NSRect)convertRectFromBacking:(NSRect)rect;
- (NSSize)convertSizeToBacking:(NSSize)size;
- (void)addTrackingArea:(NSTrackingArea *)trackingArea;
- (void)removeTrackingArea:(NSTrackingArea *)trackingArea;
- (void)updateTrackingAreas;
- (void)addCursorRect:(NSRect)rect cursor:(NSCursor *)object;
- (void)discardCursorRects;
- (void)resetCursorRects;
- (BOOL)acceptsFirstMouse:(NSEvent *)event;
- (BOOL)mouse:(NSPoint)point inRect:(NSRect)rect;
@end

@interface NSWindow : NSResponder
- (instancetype)initWithContentRect:(NSRect)contentRect styleMask:(NSWindowStyleMask)style backing:(NSBackingStoreType)backingStoreType defer:(BOOL)flag;
@property (copy) NSString *title;
@property (retain) id contentView;
@property (assign) id delegate;
@property NSWindowStyleMask styleMask;
@property NSWindowCollectionBehavior collectionBehavior;
@property (readonly) NSRect frame;
@property NSSize contentMinSize;
@property NSSize contentMaxSize;
@property NSSize contentAspectRatio;
@property NSSize minSize;
@property NSSize maxSize;
@property BOOL acceptsMouseMovedEvents;
@property (readonly, getter=isKeyWindow) BOOL keyWindow;
@property (readonly, getter=isMainWindow) BOOL mainWindow;
@property (readonly, getter=isVisible) BOOL visible;
@property (readonly, getter=isZoomed) BOOL zoomed;
@property (readonly, retain) NSScreen *screen;
@property (readonly) CGFloat backingScaleFactor;
@property (getter=isReleasedWhenClosed) BOOL releasedWhenClosed;
@property (getter=isOpaque) BOOL opaque;
@property (copy) NSColor *backgroundColor;
@property NSInteger level;
- (void)setContentSize:(NSSize)size;
- (void)setFrame:(NSRect)frameRect display:(BOOL)flag;
- (void)setFrame:(NSRect)frameRect display:(BOOL)displayFlag animate:(BOOL)animateFlag;
- (void)setFrameOrigin:(NSPoint)point;
- (BOOL)setFrameAutosaveName:(NSString *)name;
- (NSRect)contentRectForFrameRect:(NSRect)frameRect;
- (NSRect)frameRectForContentRect:(NSRect)contentRect;
- (void)makeKeyAndOrderFront:(id)sender;
- (void)orderFront:(id)sender;
- (void)orderOut:(id)sender;
- (void)makeKeyWindow;
- (void)makeMainWindow;
- (BOOL)makeFirstResponder:(NSResponder *)responder;
- (void)close;
- (void)performClose:(id)sender;
- (void)miniaturize:(id)sender;
- (void)zoom:(id)sender;
- (void)center;
- (void)toggleFullScreen:(id)sender;
- (void)invalidateCursorRectsForView:(NSView *)view;
- (NSPoint)mouseLocationOutsideOfEventStream;
- (NSRect)convertRectToScreen:(NSRect)rect;
- (NSRect)convertRectFromScreen:(NSRect)rect;
@end

@protocol NSWindowDelegate <NSObject>
@optional
- (BOOL)windowShouldClose:(NSWindow *)sender;
- (NSSize)windowWillResize:(NSWindow *)sender toSize:(NSSize)frameSize;
- (void)windowDidResize:(NSNotification *)notification;
- (void)windowDidUpdate:(NSNotification *)notification;
- (void)windowDidBecomeKey:(NSNotification *)notification;
- (void)windowDidResignKey:(NSNotification *)notification;
- (void)windowDidBecomeMain:(NSNotification *)notification;
- (void)windowDidResignMain:(NSNotification *)notification;
- (void)windowWillClose:(NSNotification *)notification;
- (void)windowWillEnterFullScreen:(NSNotification *)notification;
- (void)windowDidEnterFullScreen:(NSNotification *)notification;
- (void)windowWillExitFullScreen:(NSNotification *)notification;
- (void)windowDidExitFullScreen:(NSNotification *)notification;
- (void)windowDidMiniaturize:(NSNotification *)notification;
- (void)windowDidDeminiaturize:(NSNotification *)notification;
- (void)windowDidChangeScreen:(NSNotification *)notification;
- (void)windowDidChangeBackingProperties:(NSNotification *)notification;
@end

@interface NSWindowController : NSResponder <NSCoding>
- (instancetype)initWithWindow:(NSWindow *)window;
- (instancetype)initWithWindowNibName:(NSString *)windowNibName;
- (instancetype)initWithWindowNibName:(NSString *)windowNibName owner:(id)owner;
@property (retain) NSWindow *window;
@property (readonly, copy) NSString *windowNibName;
@property (assign) id owner;
- (void)windowWillLoad;
- (void)windowDidLoad;
- (void)loadWindow;
- (void)showWindow:(id)sender;
- (void)close;
@end

@interface NSScreen : NSObject
+ (NSScreen *)mainScreen;
+ (NSArray *)screens;
@property (readonly) NSRect frame;
@property (readonly) NSRect visibleFrame;
@property (readonly, copy) NSDictionary *deviceDescription;
@property (readonly) CGFloat backingScaleFactor;
@end

@interface NSEvent : NSObject <NSCopying>
@property (readonly) NSEventType type;
@property (readonly) NSEventModifierFlags modifierFlags;
@property (readonly) NSTimeInterval timestamp;
@property (readonly, assign) NSWindow *window;
@property (readonly) NSPoint locationInWindow;
@property (readonly) CGFloat deltaX;
@property (readonly) CGFloat deltaY;
@property (readonly) CGFloat deltaZ;
@property (readonly) CGFloat scrollingDeltaX;
@property (readonly) CGFloat scrollingDeltaY;
@property (readonly) BOOL hasPreciseScrollingDeltas;
@property (readonly) NSInteger buttonNumber;
@property (readonly) NSInteger clickCount;
@property (readonly, copy) NSString *characters;
@property (readonly, copy) NSString *charactersIgnoringModifiers;
@property (readonly, getter=isARepeat) BOOL ARepeat;
@property (readonly) unsigned short keyCode;
+ (NSPoint)mouseLocation;
+ (NSEventModifierFlags)modifierFlags;
@end

@interface NSTrackingArea : NSObject <NSCopying, NSCoding>
- (instancetype)initWithRect:(NSRect)rect options:(NSTrackingAreaOptions)options owner:(id)owner userInfo:(NSDictionary *)userInfo;
@property (readonly) NSRect rect;
@property (readonly) NSTrackingAreaOptions options;
@property (readonly, assign) id owner;
@property (readonly, copy) NSDictionary *userInfo;
@end

@interface NSColor : NSObject <NSCopying>
+ (NSColor *)colorWithCalibratedRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;
+ (NSColor *)colorWithDeviceRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;
+ (NSColor *)colorWithSRGBRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;
+ (NSColor *)colorWithCalibratedWhite:(CGFloat)white alpha:(CGFloat)alpha;
+ (NSColor *)blackColor; + (NSColor *)whiteColor; + (NSColor *)clearColor; + (NSColor *)grayColor; + (NSColor *)darkGrayColor; + (NSColor *)lightGrayColor;
+ (NSColor *)redColor; + (NSColor *)greenColor; + (NSColor *)blueColor; + (NSColor *)windowBackgroundColor; + (NSColor *)controlColor;
- (void)set;
- (void)setFill;
- (void)setStroke;
- (NSColor *)colorWithAlphaComponent:(CGFloat)alpha;
@end

@interface NSImage : NSObject <NSCopying>
+ (NSImage *)imageNamed:(NSString *)name;
- (instancetype)initWithSize:(NSSize)size;
- (instancetype)initWithContentsOfFile:(NSString *)fileName;
- (instancetype)initWithContentsOfURL:(NSURL *)url;
- (instancetype)initWithData:(NSData *)data;
@property NSSize size;
@end

@interface NSCursor : NSObject <NSCoding>
+ (NSCursor *)currentCursor;
+ (NSCursor *)arrowCursor; + (NSCursor *)IBeamCursor; + (NSCursor *)pointingHandCursor; + (NSCursor *)crosshairCursor;
+ (NSCursor *)closedHandCursor; + (NSCursor *)openHandCursor; + (NSCursor *)resizeLeftRightCursor; + (NSCursor *)resizeUpDownCursor;
+ (void)hide; + (void)unhide;
+ (void)setHiddenUntilMouseMoves:(BOOL)flag;
- (instancetype)initWithImage:(NSImage *)newImage hotSpot:(NSPoint)point;
@property (readonly, retain) NSImage *image;
@property (readonly) NSPoint hotSpot;
- (void)set;
- (void)push;
- (void)pop;
@end

@interface NSMenu : NSObject <NSCopying, NSCoding>
- (instancetype)initWithTitle:(NSString *)title;
@property (copy) NSString *title;
@property (readonly, copy) NSArray *itemArray;
- (void)addItem:(NSMenuItem *)newItem;
- (NSMenuItem *)addItemWithTitle:(NSString *)string action:(SEL)selector keyEquivalent:(NSString *)charCode;
- (void)removeItem:(NSMenuItem *)item;
- (NSMenuItem *)itemWithTag:(NSInteger)tag;
- (NSMenuItem *)itemAtIndex:(NSInteger)index;
@end

@interface NSMenuItem : NSObject <NSCopying, NSCoding>
+ (NSMenuItem *)separatorItem;
- (instancetype)initWithTitle:(NSString *)string action:(SEL)selector keyEquivalent:(NSString *)charCode;
@property (copy) NSString *title;
@property (getter=isHidden) BOOL hidden;
@property (getter=isEnabled) BOOL enabled;
@property NSInteger state;
@property NSInteger tag;
@property SEL action;
@property (assign) id target;
@property (retain) NSMenu *submenu;
@property (assign) NSMenu *menu;
@end

@interface NSAlert : NSObject
+ (NSAlert *)alertWithError:(NSError *)error;
@property (copy) NSString *messageText;
@property (copy) NSString *informativeText;
@property NSAlertStyle alertStyle;
@property (retain) NSImage *icon;
@property (readonly, retain) id window;
- (NSButton *)addButtonWithTitle:(NSString *)title;
- (NSModalResponse)runModal;
@end

@interface NSWorkspace : NSObject
+ (NSWorkspace *)sharedWorkspace;
- (BOOL)openURL:(NSURL *)url;
- (BOOL)openFile:(NSString *)fullPath;
- (BOOL)selectFile:(NSString *)fullPath inFileViewerRootedAtPath:(NSString *)rootFullPath;
@end

@interface NSOpenGLPixelFormat : NSObject <NSCoding>
- (instancetype)initWithAttributes:(const NSOpenGLPixelFormatAttribute *)attribs;
- (void)getValues:(GLint *)vals forAttribute:(NSOpenGLPixelFormatAttribute)attrib forVirtualScreen:(GLint)screen;
@property (readonly) GLint numberOfVirtualScreens;
@property (readonly) CGLPixelFormatObj CGLPixelFormatObj;
@end

@interface NSOpenGLContext : NSObject
+ (NSOpenGLContext *)currentContext;
+ (void)clearCurrentContext;
- (instancetype)initWithFormat:(NSOpenGLPixelFormat *)format shareContext:(NSOpenGLContext *)share;
@property (assign) NSView *view;
@property (readonly) CGLContextObj CGLContextObj;
@property GLint currentVirtualScreen;
- (void)makeCurrentContext;
- (void)flushBuffer;
- (void)update;
- (void)clearDrawable;
- (void)setValues:(const GLint *)vals forParameter:(NSOpenGLContextParameter)param;
- (void)getValues:(GLint *)vals forParameter:(NSOpenGLContextParameter)param;
@end

@interface NSOpenGLView : NSView
+ (NSOpenGLPixelFormat *)defaultPixelFormat;
- (instancetype)initWithFrame:(NSRect)frameRect pixelFormat:(NSOpenGLPixelFormat *)format;
@property (retain) NSOpenGLContext *openGLContext;
@property (retain) NSOpenGLPixelFormat *pixelFormat;
- (void)clearGLContext;
- (void)update;
- (void)reshape;
- (void)prepareOpenGL;
@end
#endif /* __OBJC__ */
#endif
