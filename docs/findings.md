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

Older is better, so the real compiler is probably Apple clang 10 (Xcode 10.x), built from Apple's LLVM branch. Public 7.1 is the closest public release. Not yet tested: clang 10, and Apple's own build.

## Bundled libraries
- ImGui 1.48 WIP: turbulenz/imgui, branch `boundless_imgui` (same commit in monumentalco/imgui)
- OpenSSL 1.1.1b: turbulenz/openssl, branch `OpenSSL_1_1_1b-tblz`
- jsoncpp (amalgamated): turbulenz/jsoncpp, version unconfirmed (1.6.0-tblz / 1.8.4-tz1 / 1.9.3-tz1)
- libwebsockets: turbulenz/libwebsockets, tags v2.1-tblz-1 / -2, unconfirmed
- libcurl 7.62.0, libpng 1.6.18, LZ4, libjpeg, zlib: public upstream releases
- Wwise (AK::): closed source, cannot be matched
