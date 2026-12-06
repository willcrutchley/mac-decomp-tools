# Findings

## Compiler
Test: compile the ImGui fork the game bundles with public clang releases, using the original flags (`tools/compile-flags.txt`), and score ~500 functions against the dylib.

| clang | exact | avg similarity |
|---|---|---|
| 7.1 | 248/499 | 91.1% |
| 8.0.1 | 193/499 | 86.4% |
| 9.0.1 | 153/499 | 83.5% |
| 11.0.0 | 145/499 | 80.8% |
| 12.0.0 | 123/498 | 75.9% |

Apple's own builds (from `.github/workflows/apple-clang-native.yml`):

| Apple clang | source tag | exact | avg similarity |
|---|---|---|---|
| **10.0.0 (Xcode 10.0/10.1)** | swift-4.2.1-RELEASE | **473/499** | **99.4%** |
| 10.0.1 (Xcode 10.2/10.3) | swift-5.0.1-RELEASE | 244/499 | 90.7% |

**The compiler is Apple clang 10.0.0, from Apple's swift-4.2 branch.**

The 26 remaining differences are not the compiler:
- 13 are `lea reg,[rip+x]` in the dylib vs `mov reg,[rip+x]` (GOT load) in the `.o`. The linker rewrites these when it links the dylib, so they match after linking.
- 9 call `ImGui::MemFree` where our build inlines it (ImVector destructors, ImDrawList, ImGuiState). The shipped ImGui was built with a slightly different allocator setup or translation-unit split.
- 4 load a float constant differently (SliderBehavior, DragBehavior, RoundScalar, CalcWordWrapPositionA) or similar, which points to a small source difference from the published branch.

## Bundled libraries (audited from the binary)

| Library | Version | Evidence | Source | Match with Apple clang 10.0.0 |
|---|---|---|---|---|
| Dear ImGui | 1.48, Turbulenz fork | symbols, source build | turbulenz/imgui `boundless_imgui` | 475 / 498 identical |
| OpenSSL | 1.1.1b | `OpenSSL 1.1.1b  26 Feb 2019`, build path `openssl-1.1.1b-macosx-x86_64` | turbulenz/openssl `OpenSSL_1_1_1b-tblz` | not compiled (needs Configure) |
| libcurl | 7.62.0 | `libcurl/7.62.0` | curl tag `curl-7_62_0` | not compiled (needs curl_config.h) |
| libpng | 1.6.18 | `libpng version 1.6.18 - July 23, 2015` | glennrp/libpng `v1.6.18` | 116 / 427 at -O2 |
| zlib | 1.2.7 | `deflate 1.2.7 Copyright 1995-2012` | madler/zlib `v1.2.7` | 17 / 64 at -O2 |
| LZ4 | 1.7.5 | `LZ4_versionNumber` = 0x29d1, `LZ4_versionString` = "1.7.5" | lz4/lz4 `v1.7.5` | 118 / 153 at **-O0** (built unoptimised) |
| LMDB | 0.9.70, 19 Dec 2015 | `LMDB 0.9.70: (December 19, 2015)`; not a release tag | LMDB/lmdb commit `860527f6` | 12 / 13 at -O3 |
| IJG libjpeg | 8 | `jpeg_CreateCompress` checks version 0x50 (80), struct size 0x248, arithmetic coder present | ijg.org `jpegsrc.v8*` | not compiled |
| libwebsockets | 2.1.0 (Turbulenz) | `lws_get_library_version` = "2.1.0 turbulenz@imac-dev.local-" | turbulenz/libwebsockets `v2.1-tblz-2` (`-3` differs only in the Windows file) | not compiled |
| jsoncpp | 1.8.4-tz1 | of the three Turbulenz candidates only 1.8.4 defines no function missing from the binary (394/394; 1.6.0: 369/382, 1.9.3: 370/404) | turbulenz/jsoncpp `1.8.4-tz1` | 18 / 459 identical, build options differ |
| MPack | v0.8–v1.0 (unconfirmed), compiled as C++ | `mpack_*` symbols | ludocode/mpack | 12 / 95 (v1.0) |
| rg_etc1 | unconfirmed | `rg_etc1::` symbols | richgel999/rg-etc1 (not public in the form used) | — |
| PCRE / pcrecpp | 8.37 | `pcrecpp.cc` static initialiser, `_pcre_*` | pcre.org | — |
| Audiokinetic Wwise | bank version 128 (2017.x) | `ProcessBankHeader` accepts bank version 0x80 | **closed source** | cannot be matched |
| libc++ | Apple Xcode 10 (LLVM 6) | `NSt3__1` mangling | llvmorg-6.0.1 headers | follows from game code |

Findings about build settings:

* Third-party C libraries were built **outside** the game build (`external_turbulenz/build/...`), without a stack protector, with frame pointers kept, and with differing optimisation levels (LZ4 at -O0, LMDB at -O3, libpng/zlib closest at -O2). At -O0 the Apple driver passes `-mrelax-all` (long jumps); the engine does the same.
* The game's own code and ImGui, jsoncpp and MPack use the game flags (`tools/compile-flags.txt`).
* `__GLOBAL__sub_I_<file>.cpp` symbols give the exact source file name of ~820 translation units of the game, which is the best map of the original source tree.

## WebAssembly build (verified)
`.github/workflows/wasm-clang.yml` builds Apple clang 10.0.0 for wasm32-wasi (50 MB `clang.wasm`).
Run under Node's WASI (`wasm-clang/run-under-node.mjs`) on ImGui with the exact `-cc1` command the native compiler uses:
- `imgui.cpp.o` and `imgui_draw.cpp.o` are **byte-identical** to the native Apple clang's output (so the score is the same 473/499).
- ~6 s for imgui.cpp, ~4 s for imgui_draw.cpp.
Notes: WASI has no processes, so run `-cc1` directly (the driver can't spawn it). Not yet tested in Safari.

## Update: Apple's own Xcode 6–8 compilers, and the three unconfirmed libraries (2026-12-06)

| Library | Version | Compiler | Exact |
|---|---|---|---|
| libpng | 1.6.18 | Apple clang 6.1 (Xcode 6.3, clang-602.0.53), -O2 | 420 / 428 |
| libjpeg | IJG 8d | Apple clang 6.1 (Xcode 6.3, clang-602.0.53), -O2 | 307 / 308 |
| libwebsockets | 2.1 (Turbulenz) | Apple clang 8.0 (Xcode 8.2, clang-800.0.42.1), -O3 | 218 / 223 |
| rg_etc1 | v1.04 (commit 083da9b) | game compiler, -O3 | 23 / 23 |
| HSLuv | hsluv-c e8757fa (2018-12-17) | game compiler, -O3, as C++, with Turbulenz's zero guards | 6 / 6 |
| PCRE | 8.37 | Apple clang 7.0-7.2 (clang-700), -O2, hidden visibility; pcrecpp as C++98 | 19 / 21 C, 63 / 67 C++ |

Apple's compilers are built from apple-oss-distributions/clang with `ci/build-apple-clang.sh` (clang 18 + libc++,
one backported fix for clang-600). `libs/old-clang-prelude.h` lets their era of compiler parse the modern SDK
headers; it is verified to leave generated code unchanged. See also docs/turbulenz-changes.md.


## The launcher executable (Contents/MacOS/boundless)
- 122 functions, three Objective-C classes (`AppDelegate`, `GameWindow`, `SolidView`) plus a `main` that calls `NSApplicationMain`. It links `boundless.dylib` and `libsteam_api.dylib`; `GameWindow` hosts the dylib's `NativeEntryView` (an `NSOpenGLView`, the dylib's only Objective-C class) through the `NativeEntryView`/`TZViewer` protocols.
- Built at **-Os** (Xcode's Release default), unlike the dylib's -O3: `-[SolidView drawRect:]` is identical at -Os and 84% at -O3/-O2; 10 of 10 SolidView methods tried match at -Os. Manual retain/release (no `objc_release`/`objc_storeStrong` imports); the `__arclite_*` functions come from Apple's libarclite, linked by Xcode, and are tagged as compiler runtime.
- Minimum macOS 10.8 (the dylib: 10.9); the -triple version made no difference to the SolidView code.
- `libsteam_api.dylib` is a universal i386/x86_64 build of Valve's prebuilt Steamworks library (1,186 functions); tagged `steamworks` and excluded from the work.
- Fixed while doing this: the dyld bind-opcode parser did not wrap `BIND_OPCODE_ADD_ADDR_ULEB` at 2^64, so binds after a backwards step were lost (the launcher's class refs, and some dylib binds). ImGui stays 480/498 identical after the fix.
