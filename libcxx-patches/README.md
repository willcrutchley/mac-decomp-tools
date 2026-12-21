# libc++ patches

The sysroot's libc++ headers are upstream `llvmorg-6.0.1`. Apple's Xcode 10 toolchain shipped libc++ 6 with
some later upstream commits cherry-picked; each one the game's code shows is applied here, by
`tools/assemble-engine.sh`, in name order.

| Patch | Upstream | Evidence |
|---|---|---|
| `db0ba448-function-unset-before-destroy.patch` | r330885 (2018-04-25, Apple, rdar://32836603): `std::function::operator=(nullptr_t)` and move assignment clear the pointer before destroying the target | Every `std::function` reset in the game stores null before the destroy call. The whole upstream tree at that date doesn't fit: its `std::string::__move_assign` change (r326986, 2018-03-08) breaks six string functions that match with libc++ 6, so Apple's library has this commit but not that one. |

To test a candidate: build a sysroot copy with the change, run every matched unit against both, and keep the
change only if it fixes functions and breaks none.
