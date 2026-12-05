/* WASI has no statvfs; always fail. */
#pragma once
#include <errno.h>
struct statvfs { unsigned long f_bsize, f_frsize, f_blocks, f_bfree, f_bavail, f_files, f_ffree, f_favail, f_fsid, f_flag, f_namemax; };
static inline int statvfs(const char *p, struct statvfs *b) { (void)p; (void)b; errno = ENOSYS; return -1; }
static inline int fstatvfs(int fd, struct statvfs *b) { (void)fd; (void)b; errno = ENOSYS; return -1; }
