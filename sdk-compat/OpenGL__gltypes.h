/* Stand-in for <OpenGL/gltypes.h> (mac-decomp-tools, MIT): the same types as Khronos glcorearb.h. */
#ifndef _DC_GLTYPES_H
#define _DC_GLTYPES_H
#include <KHR/khrplatform.h>
typedef void GLvoid; typedef unsigned int GLenum; typedef khronos_float_t GLfloat; typedef int GLint; typedef int GLsizei; typedef unsigned int GLbitfield;
typedef double GLdouble; typedef unsigned int GLuint; typedef unsigned char GLboolean; typedef khronos_uint8_t GLubyte; typedef khronos_int8_t GLbyte;
typedef khronos_int16_t GLshort; typedef khronos_uint16_t GLushort; typedef char GLchar; typedef khronos_ssize_t GLsizeiptr; typedef khronos_intptr_t GLintptr;
typedef khronos_int64_t GLint64; typedef khronos_uint64_t GLuint64; typedef struct __GLsync *GLsync; typedef khronos_uint16_t GLhalf; typedef khronos_float_t GLclampf; typedef double GLclampd;
#endif
