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

## Bundled libraries
- ImGui 1.48 WIP: turbulenz/imgui, branch `boundless_imgui` (same commit in monumentalco/imgui)
- OpenSSL 1.1.1b: turbulenz/openssl, branch `OpenSSL_1_1_1b-tblz`
- jsoncpp (amalgamated): turbulenz/jsoncpp, version unconfirmed (1.6.0-tblz / 1.8.4-tz1 / 1.9.3-tz1)
- libwebsockets: turbulenz/libwebsockets, tags v2.1-tblz-1 / -2, unconfirmed
- libcurl 7.62.0, libpng 1.6.18, LZ4, libjpeg, zlib: public upstream releases
- Wwise (AK::): closed source, cannot be matched

## WebAssembly build (verified)
`.github/workflows/wasm-clang.yml` builds Apple clang 10.0.0 for wasm32-wasi (50 MB `clang.wasm`).
Run under Node's WASI (`wasm-clang/run-under-node.mjs`) on ImGui with the exact `-cc1` command the native compiler uses:
- `imgui.cpp.o` and `imgui_draw.cpp.o` are **byte-identical** to the native Apple clang's output (so the score is the same 473/499).
- ~6 s for imgui.cpp, ~4 s for imgui_draw.cpp.
Notes: WASI has no processes, so run `-cc1` directly (the driver can't spawn it). Not yet tested in Safari.
