#ifndef _SYS_SEM_H_
#define _SYS_SEM_H_
#include <sys/ipc.h>
#ifdef __cplusplus
extern "C" {
#endif
struct sembuf { unsigned short sem_num; short sem_op; short sem_flg; };
struct semid_ds { struct ipc_perm sem_perm; int sem_base; unsigned short sem_nsems; long sem_otime; int sem_pad1; long sem_ctime; int sem_pad2; int sem_pad3[4]; };
union semun { int val; struct semid_ds *buf; unsigned short *array; };
#define SEM_UNDO 010000
#define GETPID 4
#define GETVAL 5
#define GETALL 6
#define GETNCNT 3
#define GETZCNT 7
#define SETVAL 8
#define SETALL 9
int semctl(int, int, int, ...);
int semget(key_t, int, int);
int semop(int, struct sembuf *, size_t);
#ifdef __cplusplus
}
#endif
#endif
