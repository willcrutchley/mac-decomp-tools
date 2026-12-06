# What Turbulenz changed in the libraries Boundless bundles

Each Turbulenz fork was diffed against the upstream release or branch it was based on
(`git diff` of the fork ref against the upstream tag, then each Turbulenz-authored commit read
individually). Upstream bug-fix commits that a fork merely picked up are listed as a base, not as
changes. "Why" is inference from the code, the commit messages and the shipped binary; it is marked
as such.

Summary: **almost every change is either a portability fix for a console build, a crash fix, or
warning clean-up.** The only change that alters the Mac binary's behaviour or data layout is
Dear ImGui's 32-bit draw index.

| Library | Fork (ref) | Base | Turbulenz changes | Affects the Mac binary? |
|---|---|---|---|---|
| Dear ImGui | `turbulenz/imgui` `boundless_imgui` | ocornut master of 2016-02-11 ("1.48 WIP") | 32-bit `ImDrawIdx`; NULL-check crash fix; warning fixes; demo removed | **Yes**: index type, crash fix |
| OpenSSL | `turbulenz/openssl` `OpenSSL_1_1_1b-tblz` | tag `OpenSSL_1_1_1b` | new `BSDembedded-x86_64` target and `OPENSSL_BSD_EMBEDDED` guards | No (guards are off on macOS) |
| libwebsockets | `turbulenz/libwebsockets` `v2.1-tblz-2` | `v2.1-stable` branch (Jan 2017), not the `v2.1.0` tag | OpenSSL 1.1 initialisation; custom cipher list | Init: yes. Cipher list: no (dead macro) |
| jsoncpp | `turbulenz/jsoncpp` `1.8.4-tz1` (a branch) | tag `1.8.4` | deprecation attributes removed | No code change |
| MPack | none public | tag `v0.8.2` | two extra struct fields (seen only in the binary) | Yes: struct layout |
| LMDB | none (upstream `mdb.master` 7edf504) | — | compiled as C++ (needs 44 casts) | Yes: C++ name mangling |
| HSLuv (hsluv-c) | none | commit e8757fa (2018-12-17) | local edit: `xyz2luv` skips its divisions when X or Y is exactly 0 | Yes (2 functions) |
| PCRE 8.37 + pcrecpp | none | release 8.37 | none: stock, built with Apple clang 7.x | Yes (19/21 C, 63/67 C++) |
| zlib 1.2.7, libpng 1.6.18, libjpeg 8d, LZ4 1.7.5, curl 7.62.0, rg_etc1 1.04 | none | stock | none found | — |

## Dear ImGui (`boundless_imgui`)

Turbulenz authors: Luca Deltodesco, Duncan Tebbs.

- **`imconfig.h`: `#define ImDrawIdx uint32_t`** (2018-05-11, "Up to uint32 index data").
  Upstream uses 16-bit indices, so one draw list cannot hold more than 65,536 vertices. *Why
  (inferred):* Boundless's debug and editor UIs (large tables, graphs, text-heavy panels) overflowed
  that and asserted or rendered garbage. **Matching impact:** every `ImDrawList`/`ImDrawCmd`
  index buffer is 4 bytes per element. Game code that fills or reads index buffers must use
  `uint32_t`, and the struct offsets after `IdxBuffer` differ from stock 1.48.
- **NULL checks after `strchr`** in single-line text rendering (2019-08-28, "fix segfault by strchr
  unchecked returns on non-wrapped very single-line text"): `if (!line_end) line_end = text_end;`
  in two places in `imgui.cpp`. *Why:* a real crash with long text that has no newline.
- **`SetNextWindowContentSizeCond = 0`** added to the `ImGuiState` constructor (an uninitialised field
  upstream had missed; upstream later fixed it the same way).
- **Warning clean-up**: unused variables in `stb_rect_pack.h`, zero-initialised `stb_truetype.h`
  structs, trailing whitespace. *Why:* Turbulenz built with warnings as errors.
- **`imgui_demo.cpp` deleted** (not shipped), plus a `.clang-tidy` file.

## OpenSSL (`OpenSSL_1_1_1b-tblz`)

Turbulenz author: Blake Maltby. Three commits, all for a new platform:

- **`Configurations/10-main.conf`: new target `BSDembedded-x86_64`**, inheriting `BSD-generic64`, with
  `-DOPENSSL_BSD_EMBEDDED -DNO_SYSLOG -DOPENSSL_NO_ASYNC -DOPENSSL_USE_IPV6=0` and the compiler taken
  from `$(OPENSSL_CC)`.
- **`include/internal/sockets.h`**: under `OPENSSL_BSD_EMBEDDED`, undefine `AF_INET6`, `AF_UNIX` and
  `AI_PASSIVE`; implement `readsocket`/`writesocket` with `recv`/`send(…, MSG_NOSIGNAL)`.
- **`crypto/threads_pthread.c`, `crypto/rand/rand_egd.c`, `apps/`**: the same platform excluded from
  Unix-only paths (fork handlers, EGD entropy, `_SC_CLK_TCK`, IPv6/Unix-socket code in `s_socket.c`).

*Why (inferred):* an "embedded BSD", x86-64, cross-compiled with its own compiler, without syslog,
IPv6 or Unix sockets, where a broken pipe must not raise SIGPIPE, matches the **PlayStation 4**
(its OS is FreeBSD-derived). Boundless shipped on PS4, and the macOS build uses the stock
`darwin64-x86_64-cc` target. Because none of the guards are on for macOS, **the Mac binary's
OpenSSL is byte-for-byte stock 1.1.1b**, which is why 98% of it matches. Its `OpenSSL_version()`
strings are `built on: Mon Mar 18 13:02:14 2019 UTC`, `platform: darwin64-x86_64-cc` and the compiler
line in `libs/generated/openssl/crypto/buildinf.h`.

## libwebsockets (`v2.1-tblz-2`)

Based on upstream's **`v2.1-stable` branch as of January 2017**, so it also contains about 15
upstream bug fixes made after the `v2.1.0` tag (client and SSL fixes by Andy Green and others).
Two Turbulenz commits:

- **`lib/ssl.c`: OpenSSL 1.1 initialisation** (2017-10-17). When built against OpenSSL ≥ 1.1.0,
  call `OPENSSL_init_ssl` and `OPENSSL_init_crypto(ADD_ALL_CIPHERS | ADD_ALL_DIGESTS)` instead of
  the removed 1.0 calls. *Why:* the move to OpenSSL 1.1. It is in the binary
  (`lws_context_init_ssl_library`).
- **`CIPHERS_LIST_STRING`** changed from `"DEFAULT"` to
  `"RC4-MD5:RC4-SHA:AES128-SHA:AES256-SHA:HIGH:!DSS:!aNULL"` (2017-01-06, "Custom ciphers").
  *Why (inferred):* compatibility with an old server or console TLS stack. **It has no effect:**
  v2.1 defines that macro but no `.c` file uses it, and the string is not in the binary. The ciphers
  actually used come from `info->ssl_cipher_list` (or OpenSSL's default if the game leaves it
  NULL), so whatever list Turbulenz wanted would have to be in game code.
- `lws_get_library_version()` returns `"2.1.0 turbulenz@imac-dev.local-"`: the build machine's
  user and host, not a code change (`libs/generated/lws/lws_config.h`).

`v2.1-tblz-3` only changes a Windows file, so the macOS build is identical.

## jsoncpp (`1.8.4-tz1`)

One commit (Blake Maltby, 2019-01-14, "Remove deprecated warnings for the time being"): deletes the
`JSONCPP_DEPRECATED` definitions from `include/json/config.h`, so the `Reader`/`FastWriter` APIs no
longer warn. *Why:* the game still uses the old `Json::Reader`/`Json::FastWriter` interfaces and
builds with warnings as errors. No generated code changes. Turbulenz's other jsoncpp branches were
compared earlier; `1.8.4`/`1.8.4-tz1` fit the binary best. It is built into the game as the
amalgamated `jsoncpp.cpp`.

## MPack 0.8.2 (no public fork)

The binary's `mpack_tree_t`/reader structures have **two fields that stock v0.8.2 lacks**, at
offsets 0x0 and 0x18 (`tz_unknown0`, `tz_unknown18` in the userscript's patch). *Why:* unknown. They
are presumably Turbulenz bookkeeping (a context or user pointer, an allocator or size). libfetch
applies the patch so MPack's own functions match.

## LMDB (not a fork)

Upstream `mdb.master` commit 7edf504 (reports 0.9.70). Turbulenz compiled `mdb.c` **as C++ or
Objective-C++**, not as C: its functions have C++ mangled names in the binary. C++ needs 44 explicit
casts that C does not, and libfetch adds them. *Why (inferred):* the file was simply added to the
game's own Xcode target, which compiles everything as Objective-C++.

## HSLuv (hsluv-c, one local edit)

The binary's copy is hsluv-c at commit **e8757fa (17 December 2018)**: the next commit
("max_safe_chroma_for_l: Optimize") no longer matches. It was compiled as C++ inside the game target
(its static helpers have C++ mangled names), at `-O3` with the game compiler.

**What changed:** `xyz2luv` computes `var_u` and `var_v` only when X (respectively Y) is non-zero;
otherwise they are 0. Upstream divides unconditionally. With the guards, all six functions match
byte-for-byte (`rgb2hsluv` and `rgb2hpluv` inline `xyz2luv`, which is why only they differed before).
*Why (inferred):* pure black gives X = Y = Z = 0, so upstream computes 0/0 = NaN; the guard keeps
colours finite. libfetch applies the edit automatically.

## PCRE (no fork)

The error-message table compiled into the binary existed unchanged in PCRE's history only between
2014-05-27 and 2015-06-14, which left releases 8.36 and 8.37. Building both with every Apple clang
(Xcode 6.0 to 8.2) settles it: **release 8.37**, built with **Apple clang from Xcode 7.0-7.2**
(clang-700.0.72 and 700.1.81 give identical results) at **-O2** with **hidden symbol visibility**.
Xcode 6 and 8 compilers reproduce almost nothing; 8.36 reproduces 12 of the 21 C functions, 8.37 19.

Configuration: no UTF or Unicode-property support, `LINK_SIZE 2`, default limits, `HAVE_STRTOQ`
(the binary's `parse_longlong_radix` calls `strtoq`). The C++ wrapper `pcrecpp.cc` is compiled as
C++98 against that Xcode's libc++ headers (63 of 67 functions byte-identical). The only remaining
differences are the symbol names that `lea` instructions use for local data, which the linker picks,
plus `__clang_call_terminate`, which depends on the libc++abi in use.
*Why (inferred):* PCRE came prebuilt as a static library from a 2015 Xcode 7 beta/GM era toolchain,
compiled separately from the game, like the other old libraries.

## Stock libraries

zlib 1.2.7, libpng 1.6.18, IJG libjpeg 8d, LZ4 1.7.5 and curl 7.62.0 show no source changes. Their
differences from a default build are build settings only: the compiler (Xcode 6.3 for libpng and
libjpeg; Xcode 7.3/8.2 for zlib, LZ4 and libwebsockets; Xcode 9.2 for OpenSSL, curl and jsoncpp),
optimisation level, and for curl, configure options (TLS-SRP and NTLM delegation on). See
`docs/findings.md`.
