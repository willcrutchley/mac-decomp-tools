#ifndef _SYS_UIO_H_
#define _SYS_UIO_H_
#include <sys/types.h>
#include <sys/_types/_iovec_t.h>
#ifdef __cplusplus
extern "C" {
#endif
ssize_t readv(int, const struct iovec *, int);
ssize_t writev(int, const struct iovec *, int);
#ifdef __cplusplus
}
#endif
#endif
