/* Stand-in for <CoreAudio/CoreAudio.h> (mac-decomp-tools, MIT): HAL property access and the stream/buffer types. */
#ifndef _DC_COREAUDIO_H
#define _DC_COREAUDIO_H
#include <CoreFoundation/CoreFoundation.h>
CF_EXTERN_C_BEGIN
typedef UInt32 AudioObjectID, AudioDeviceID, AudioObjectPropertySelector, AudioObjectPropertyScope, AudioObjectPropertyElement, AudioFormatID, AudioFormatFlags;
typedef struct AudioObjectPropertyAddress { AudioObjectPropertySelector mSelector; AudioObjectPropertyScope mScope; AudioObjectPropertyElement mElement; } AudioObjectPropertyAddress;
struct AudioStreamBasicDescription { Float64 mSampleRate; AudioFormatID mFormatID; AudioFormatFlags mFormatFlags; UInt32 mBytesPerPacket; UInt32 mFramesPerPacket; UInt32 mBytesPerFrame; UInt32 mChannelsPerFrame; UInt32 mBitsPerChannel; UInt32 mReserved; };
typedef struct AudioStreamBasicDescription AudioStreamBasicDescription;
struct AudioBuffer { UInt32 mNumberChannels; UInt32 mDataByteSize; void *mData; };
typedef struct AudioBuffer AudioBuffer;
struct AudioBufferList { UInt32 mNumberBuffers; AudioBuffer mBuffers[1]; };
typedef struct AudioBufferList AudioBufferList;
struct SMPTETime { SInt16 mSubframes; SInt16 mSubframeDivisor; UInt32 mCounter; UInt32 mType; UInt32 mFlags; SInt16 mHours; SInt16 mMinutes; SInt16 mSeconds; SInt16 mFrames; };
typedef struct SMPTETime SMPTETime;
struct AudioTimeStamp { Float64 mSampleTime; UInt64 mHostTime; Float64 mRateScalar; UInt64 mWordClockTime; SMPTETime mSMPTETime; UInt32 mFlags; UInt32 mReserved; };
typedef struct AudioTimeStamp AudioTimeStamp;
enum { kAudioFormatLinearPCM = 'lpcm' };
enum { kAudioFormatFlagIsFloat = (1U << 0), kAudioFormatFlagIsBigEndian = (1U << 1), kAudioFormatFlagIsSignedInteger = (1U << 2), kAudioFormatFlagIsPacked = (1U << 3),
       kAudioFormatFlagIsAlignedHigh = (1U << 4), kAudioFormatFlagIsNonInterleaved = (1U << 5), kAudioFormatFlagIsNonMixable = (1U << 6),
       kAudioFormatFlagsNativeEndian = 0, kAudioFormatFlagsNativeFloatPacked = kAudioFormatFlagIsFloat | kAudioFormatFlagsNativeEndian | kAudioFormatFlagIsPacked,
       kLinearPCMFormatFlagIsFloat = kAudioFormatFlagIsFloat, kLinearPCMFormatFlagIsSignedInteger = kAudioFormatFlagIsSignedInteger, kLinearPCMFormatFlagIsPacked = kAudioFormatFlagIsPacked,
       kLinearPCMFormatFlagIsNonInterleaved = kAudioFormatFlagIsNonInterleaved };
enum { kAudioObjectUnknown = 0, kAudioObjectSystemObject = 1 };
enum { kAudioObjectPropertyScopeGlobal = 'glob', kAudioObjectPropertyScopeInput = 'inpt', kAudioObjectPropertyScopeOutput = 'outp', kAudioObjectPropertyScopePlayThrough = 'ptru',
       kAudioObjectPropertyElementMaster = 0, kAudioObjectPropertyName = 'lnam', kAudioObjectPropertyManufacturer = 'lmak' };
enum { kAudioHardwarePropertyDevices = 'dev#', kAudioHardwarePropertyDefaultInputDevice = 'dIn ', kAudioHardwarePropertyDefaultOutputDevice = 'dOut',
       kAudioHardwarePropertyDefaultSystemOutputDevice = 'sOut' };
enum { kAudioDevicePropertyDeviceUID = 'uid ', kAudioDevicePropertyStreamConfiguration = 'slay', kAudioDevicePropertyNominalSampleRate = 'nsrt',
       kAudioDevicePropertyBufferFrameSize = 'fsiz', kAudioDevicePropertyBufferFrameSizeRange = 'fsz#', kAudioDevicePropertyDeviceNameCFString = 'lnam',
       kAudioDevicePropertyStreams = 'stm#', kAudioDevicePropertyLatency = 'ltnc', kAudioDevicePropertyVolumeScalar = 'volm', kAudioDevicePropertyMute = 'mute',
       kAudioDevicePropertyPreferredChannelsForStereo = 'dch2', kAudioDevicePropertyPreferredChannelLayout = 'srnd', kAudioDevicePropertyDeviceIsAlive = 'livn',
       kAudioDevicePropertyTransportType = 'tran' };
typedef OSStatus (*AudioObjectPropertyListenerProc)(AudioObjectID inObjectID, UInt32 inNumberAddresses, const AudioObjectPropertyAddress *inAddresses, void *inClientData);
Boolean AudioObjectHasProperty(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress);
OSStatus AudioObjectGetPropertyDataSize(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 *outDataSize);
OSStatus AudioObjectGetPropertyData(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 *ioDataSize, void *outData);
OSStatus AudioObjectSetPropertyData(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, UInt32 inQualifierDataSize, const void *inQualifierData, UInt32 inDataSize, const void *inData);
OSStatus AudioObjectAddPropertyListener(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, AudioObjectPropertyListenerProc inListener, void *inClientData);
OSStatus AudioObjectRemovePropertyListener(AudioObjectID inObjectID, const AudioObjectPropertyAddress *inAddress, AudioObjectPropertyListenerProc inListener, void *inClientData);
CF_EXTERN_C_END
#endif
