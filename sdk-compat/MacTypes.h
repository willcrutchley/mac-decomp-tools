/* Stand-in for <MacTypes.h> (mac-decomp-tools, MIT). */
#ifndef _DC_MACTYPES_H
#define _DC_MACTYPES_H
#include <stdint.h>
typedef unsigned char UInt8; typedef signed char SInt8; typedef unsigned short UInt16; typedef signed short SInt16;
typedef unsigned int UInt32; typedef signed int SInt32; typedef signed long long SInt64; typedef unsigned long long UInt64;
typedef float Float32; typedef double Float64;
typedef unsigned char Boolean;
typedef UInt16 UniChar; typedef unsigned long UniCharCount; typedef unsigned char *StringPtr; typedef const unsigned char *ConstStringPtr; typedef unsigned char Str255[256];
typedef SInt16 OSErr; typedef SInt32 OSStatus; typedef UInt32 FourCharCode; typedef FourCharCode OSType; typedef FourCharCode ResType;
typedef void *Ptr; typedef Ptr *Handle; typedef long Size; typedef unsigned long ByteCount; typedef unsigned long ItemCount; typedef SInt32 Fixed;
typedef UInt32 OptionBits;
enum { noErr = 0 };
#ifndef NULL
#define NULL 0
#endif
#endif
