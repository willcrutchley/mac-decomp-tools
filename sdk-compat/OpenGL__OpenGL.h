/* Stand-in for <OpenGL/OpenGL.h> (CGL) (mac-decomp-tools, MIT). */
#ifndef _DC_OPENGL_H
#define _DC_OPENGL_H
#include <OpenGL/gltypes.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct _CGLContextObject *CGLContextObj;
typedef struct _CGLPixelFormatObject *CGLPixelFormatObj;
typedef struct _CGLRendererInfoObject *CGLRendererInfoObj;
typedef struct _CGLShareGroupObject *CGLShareGroupObj;
typedef int CGLError; enum { kCGLNoError = 0 };
typedef int CGLContextEnable; enum { kCGLCESwapRectangle = 201, kCGLCERasterization = 221, kCGLCEStateValidation = 301, kCGLCESurfaceBackingSize = 305, kCGLCEMPEngine = 313 };
typedef int CGLContextParameter; enum { kCGLCPSwapRectangle = 200, kCGLCPSwapInterval = 222, kCGLCPSurfaceOrder = 235, kCGLCPSurfaceOpacity = 236, kCGLCPCurrentRendererID = 309, kCGLCPGPUVertexProcessing = 310, kCGLCPGPUFragmentProcessing = 311 };
typedef int CGLRendererProperty; enum { kCGLRPRendererID = 70, kCGLRPVideoMemoryMegabytes = 131, kCGLRPTextureMemoryMegabytes = 132, kCGLRPRendererCount = 128, kCGLRPOnline = 129, kCGLRPAccelerated = 73 };
CGLContextObj CGLGetCurrentContext(void);
CGLError CGLSetCurrentContext(CGLContextObj ctx);
CGLError CGLEnable(CGLContextObj ctx, CGLContextEnable pname);
CGLError CGLDisable(CGLContextObj ctx, CGLContextEnable pname);
CGLError CGLSetParameter(CGLContextObj ctx, CGLContextParameter pname, const GLint *params);
CGLError CGLGetParameter(CGLContextObj ctx, CGLContextParameter pname, GLint *params);
CGLError CGLLockContext(CGLContextObj ctx);
CGLError CGLUnlockContext(CGLContextObj ctx);
CGLError CGLFlushDrawable(CGLContextObj ctx);
CGLError CGLQueryRendererInfo(GLuint display_mask, CGLRendererInfoObj *rend, GLint *nrend);
CGLError CGLDescribeRenderer(CGLRendererInfoObj rend, GLint rend_num, CGLRendererProperty prop, GLint *value);
CGLError CGLDestroyRendererInfo(CGLRendererInfoObj rend);
CGLShareGroupObj CGLGetShareGroup(CGLContextObj ctx);
#ifdef __cplusplus
}
#endif
#endif
