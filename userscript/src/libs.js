import { gunzipSync } from '../../engine/src/tar.js';
import { LIB_MANIFEST_GZ, LIB_FILES_GZ } from './libmanifest.gen.js';
import LMDB_CXX_PATCH from './lmdb-cxx-patch.json' with { type: 'json' };

let fileLists = null;
/** {lib: {repo, ref, sha, files:[paths], extra:{path: text}}}: each library's source pinned to a commit. */
export function libFiles() {
  if (fileLists) return fileLists;
  try {
    const bin = atob(LIB_FILES_GZ); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    fileLists = JSON.parse(new TextDecoder().decode(gunzipSync(u8)));
  } catch { fileLists = {}; }
  return fileLists;
}

/** Where each library's public headers live in its source tree (what the game's include paths pointed at). */
export const LIB_INCLUDE = {
  imgui: [''], openssl: ['include'], curl: ['include'], libpng: [''], libjpeg: [''], lz4: ['lib'],
  lmdb: ['libraries/liblmdb'], lws: ['lib', ''], jsoncpp: ['include'], mpack: ['src/mpack', 'src'],
  etc1: [''], hsluv: ['src'], pcre: [''],
  // zlib: the macOS SDK's <zlib.h> declares the same API, so it is not mapped automatically
};
let headerIndex = null;
/** include spelling (e.g. "openssl/ssl.h", "imgui.h") -> library id */
export function libHeaderIndex() {
  if (headerIndex) return headerIndex;
  headerIndex = new Map();
  const files = libFiles();
  for (const [id, dirs] of Object.entries(LIB_INCLUDE)) {
    const pin = files[id]; if (!pin) continue;
    for (const f of [...pin.files, ...Object.keys(pin.extra || {})]) {
      if (!/\.(h|hpp|inl|inc)$/i.test(f)) continue;
      for (const d of dirs) {
        const key = d ? (f.startsWith(d + '/') ? f.slice(d.length + 1) : null) : (f.includes('/') ? null : f);
        if (key && !headerIndex.has(key)) headerIndex.set(key, id);
      }
    }
  }
  return headerIndex;
}

let manifest = null;
/** {lib: {build, builds, members:[names], exact:[names]}} measured offline against this binary. */
export function libManifest() {
  if (manifest) return manifest;
  try {
    const bin = atob(LIB_MANIFEST_GZ); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    manifest = JSON.parse(new TextDecoder().decode(gunzipSync(u8)));
  } catch { manifest = {}; }
  manifest.memberOf ||= new Map(Object.entries(manifest).flatMap(([lib, v]) => (v.members || []).map((n) => [n, lib])));
  manifest.exactSet ||= new Set(Object.values(manifest).flatMap((v) => v.exact || []));
  return manifest;
}
/** 'reproduced' if this library function was rebuilt byte-for-byte from upstream source, else null. */
export const libReproduced = (name) => (libManifest().exactSet.has(name) ? 'reproduced' : null);

// Library knowledge for boundless.dylib: what is vendored, which version, where the source is, and
// which functions in the binary belong to it. Pure data + one classifier (no DOM, runs in Node too).

// kind: 'source' = upstream source is public (compile it); 'closed' = no public source; 'runtime' = compiler/STL template code.
// match: what we measured compiling the pinned source with Apple clang 10.0.0 against this binary.
export const LIBS = [
  { id: 'imgui', name: 'Dear ImGui (Turbulenz fork)', version: '1.48-tz', kind: 'source',
    source: 'https://github.com/turbulenz/imgui  (branch boundless_imgui)', archive: 'https://codeload.github.com/turbulenz/imgui/tar.gz/refs/heads/boundless_imgui', lang: 'objective-c++', opt: '-O3', flags: '-O3 (game flags)',
    match: '475 of 498 functions byte-identical (95%)', changes: 'Turbulenz fork of ocornut master 2016-02-11 (1.48 WIP): ImDrawIdx is uint32_t (imconfig.h), so index buffers are 4 bytes per index; NULL checks after strchr in single-line text rendering; an uninitialised ImGuiState field fixed; warning clean-up; imgui_demo.cpp removed.', notes: 'Built with the game flags. Public debug UI (DUI) code in the game calls it.' },
  { id: 'openssl', name: 'OpenSSL', version: '1.1.1b (26 Feb 2019)', compiler: 'xcode92', visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/turbulenz/openssl  (branch OpenSSL_1_1_1b-tblz); upstream https://github.com/openssl/openssl tag OpenSSL_1_1_1b', archive: 'https://codeload.github.com/turbulenz/openssl/tar.gz/refs/heads/OpenSSL_1_1_1b-tblz', lang: 'c', opt: '-O3',
    flags: 'Built 18 Mar 2019 (the "compiler:" string is in the binary): Configure darwin64-x86_64-cc zlib, -O3, with Apple clang 9.0 (Xcode 9.2)', match: '6,527 of 6,642 functions reproduced byte-for-byte (Apple clang 9.0, -O3), hand-written assembly included',
    changes: 'Turbulenz fork adds a BSDembedded-x86_64 target (very likely PS4) behind OPENSSL_BSD_EMBEDDED; none of it is compiled on macOS, so the Mac build is stock 1.1.1b. Build-info strings: built on Mon Mar 18 13:02:14 2019 UTC, platform darwin64-x86_64-cc.', notes: 'Includes hand-written asm (aesni, sha*, ecp_nistz256, bn) which cannot be matched from C.' },
  { id: 'curl', name: 'libcurl', version: '7.62.0', compiler: 'xcode92', visibility: 'default', stackProtector: true, cflags: ['-DHAVE_CONFIG_H', '-DBUILDING_LIBCURL', '-DCURL_HIDDEN_SYMBOLS'], kind: 'source',
    source: 'https://github.com/curl/curl tag curl-7_62_0', archive: 'https://codeload.github.com/curl/curl/tar.gz/refs/tags/curl-7_62_0', lang: 'c', opt: '-Os', flags: '-Os, Apple clang 9.0 (Xcode 9.2); configured like autotools on macOS (TLS-SRP and NTLM delegation on), SDK zlib 1.2.11 headers', match: '582 of 676 reproduced byte-for-byte', notes: '' },
  { id: 'libpng', name: 'libpng', version: '1.6.18 (23 Jul 2015)', compiler: 'xcode63', visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/glennrp/libpng tag v1.6.18', archive: 'https://codeload.github.com/glennrp/libpng/tar.gz/refs/tags/v1.6.18', lang: 'c', opt: '-O2', deps: ['zlib'], copies: { 'pnglibconf.h': 'scripts/pnglibconf.h.prebuilt' }, aliases: { 'pnglibconf.h': 'scripts/pnglibconf.h.prebuilt' }, flags: '-O2, Apple clang 6.1 (Xcode 6.3, clang-602.0.53, built from Apple\'s source)', match: '420 of 428 reproduced byte-for-byte', notes: '' },
  { id: 'zlib', name: 'zlib', version: '1.2.7 (2012)', compiler: 'xcode73', visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/madler/zlib tag v1.2.7', archive: 'https://codeload.github.com/madler/zlib/tar.gz/refs/tags/v1.2.7', lang: 'c', opt: '-O3', flags: '-O3, Apple clang 7.3 (Xcode 7.3), stack protector on', match: '62 of 65 reproduced byte-for-byte', notes: 'The strings "1.2.8" and "1.2.11" in the binary belong to other libraries.' },
  { id: 'lz4', name: 'LZ4', version: '1.7.5', compiler: 'xcode73', visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/lz4/lz4 tag v1.7.5', archive: 'https://codeload.github.com/lz4/lz4/tar.gz/refs/tags/v1.7.5', lang: 'c', opt: '-O0', flags: '-O0 (unoptimised), Apple clang 7.3 (Xcode 7.3)', match: '137 of 143 reproduced byte-for-byte', notes: 'xxhash is embedded as LZ4_XXH_*.' },
  { id: 'lmdb', name: 'LMDB', version: 'mdb.master commit 7edf504 (17 Jan 2019; reports itself as 0.9.70 of 19 Dec 2015)', kind: 'source',
    source: 'https://github.com/LMDB/lmdb commit 7edf504 (libraries/liblmdb), with 44 casts so it compiles as C++ (applied automatically by libfetch)', archive: 'https://codeload.github.com/LMDB/lmdb/tar.gz/7edf504106c61639a89b9a4e5987242598196932', lang: 'objective-c++', opt: '-O3',
    flags: 'game build: Apple clang 10.0.0, game flags, compiled as C++ (its static functions are C++-mangled)', match: '76 of 79 functions byte-identical', changes: 'Not a fork: upstream mdb.master compiled as C++/Objective-C++ in the game target (mangled names), which needs 44 casts (applied by libfetch).', notes: 'The version string never changed on the mdb.master branch; the code (MDB_PROBLEM, error paths, IDL sizes) pins it to Jan 2018 – Jan 2019, and 7edf504 is the latest commit of that plateau. Use: libcheck lmdb libraries/liblmdb/mdb.c',
    cflags: ['-Wno-reserved-user-defined-literal'],
    patches: LMDB_CXX_PATCH },
  { id: 'libjpeg', name: 'IJG libjpeg', version: '8d (15-Jan-2012)', compiler: 'xcode63', visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/winlibs/libjpeg tag libjpeg-8d (IJG release 8d)', archive: 'https://codeload.github.com/winlibs/libjpeg/tar.gz/refs/tags/libjpeg-8d', lang: 'c', opt: '-O2', flags: '-O2, Apple clang 6.1 (Xcode 6.3, clang-602.0.53, built from Apple\'s source); jconfig.h as configure writes it on macOS', match: '307 of 308 reproduced byte-for-byte', notes: 'Has the arithmetic coder, so it is IJG 8, not libjpeg-turbo. jpeg_compress_struct is 0x248 bytes.' },
  { id: 'lws', name: 'libwebsockets', version: '2.1.0 (Turbulenz build)', compiler: 'xcode82', deps: ['openssl', 'zlib'], visibility: 'default', stackProtector: true, kind: 'source',
    source: 'https://github.com/turbulenz/libwebsockets tag v2.1-tblz-2 (v2.1-tblz-3 is identical on macOS: it only changes the Windows file)', archive: 'https://codeload.github.com/turbulenz/libwebsockets/tar.gz/refs/tags/v2.1-tblz-2', lang: 'c', opt: '-O3', flags: '-O3 (CMake Release), Apple clang 8.0 (Xcode 8.2, clang-800.0.42.1)', match: '218 of 223 reproduced byte-for-byte', changes: 'Turbulenz fork of the v2.1-stable branch (Jan 2017, includes ~15 upstream fixes after v2.1.0): OpenSSL 1.1 initialisation in lib/ssl.c; CIPHERS_LIST_STRING changed, but v2.1 never uses that macro, so it has no effect.', notes: 'lws_get_library_version returns "2.1.0 turbulenz@imac-dev.local-".' },
  { id: 'jsoncpp', name: 'jsoncpp (amalgamated)', version: '1.8.4-tz1 (Turbulenz fork)', compiler: 'xcode92', visibility: 'default', stackProtector: true, cxx: { lang: 'c++', cflags: ['-std=c++11'] }, kind: 'source',
    source: 'https://github.com/turbulenz/jsoncpp branch/tag 1.8.4-tz1 (run amalgamate.py for dist/jsoncpp.cpp)', archive: 'https://codeload.github.com/turbulenz/jsoncpp/tar.gz/refs/heads/1.8.4-tz1', lang: 'c++', opt: '-O0', flags: '-O0 (unoptimised), Apple clang 9.0 (Xcode 9.2), libc++ headers of LLVM 4.0, compiled as dist/jsoncpp.cpp', match: '390 of 467 jsoncpp functions reproduced (std:: instantiations excluded); all Turbulenz branches were compared: 1.8.4/1.8.4-tz1 fit best', changes: 'Turbulenz branch removes the JSONCPP_DEPRECATED attributes from include/json/config.h (the game still uses Json::Reader/FastWriter); no code change.', notes: 'Built into the game as jsoncpp.cpp.' },
  { id: 'mpack', name: 'MPack (MessagePack), Turbulenz-modified', version: 'v0.8.2 + Turbulenz changes', kind: 'source',
    source: 'https://github.com/ludocode/mpack tag v0.8.2, with two fields Turbulenz added (applied automatically by libfetch)', archive: 'https://codeload.github.com/ludocode/mpack/tar.gz/refs/tags/v0.8.2', lang: 'objective-c++', opt: '-O3',
    flags: 'game build (Apple clang 10, game flags), compiled as C++', match: '97 of 101 functions byte-identical with the reconstructed changes (v0.8.2 unmodified: 68)',
    changes: 'Two fields Turbulenz added (offsets 0x0 and 0x18, unknown purpose; not in any public fork), applied by libfetch.', notes: 'Turbulenz added an 8-byte field at the start of mpack_node_data_t and one after tree->context; their purpose is unknown, so they are named tz_unknown0/tz_unknown18. Use: libcheck mpack src/mpack/mpack.c.',
    copies: { 'src/mpack/mpack-config.h': 'src/mpack-config.h.sample' },
    patches: [
      { file: 'src/mpack/mpack-node.h', find: 'struct mpack_node_data_t {\n    mpack_type_t type;', replace: 'struct mpack_node_data_t {\n    void* tz_unknown0; /* Turbulenz addition (8 bytes before type) */\n    mpack_type_t type;' },
      { file: 'src/mpack/mpack-node.h', find: '    void* context;                  /* Context for tree callbacks */\n', replace: '    void* context;                  /* Context for tree callbacks */\n    void* tz_unknown18;             /* Turbulenz addition */\n' },
    ],
    unity: 'src/mpack/mpack-common.c src/mpack/mpack-expect.c src/mpack/mpack-node.c src/mpack/mpack-platform.c src/mpack/mpack-reader.c src/mpack/mpack-writer.c' },
  { id: 'etc1', name: 'rg_etc1 (ETC1 encoder)', version: 'v1.04 (initial release, May 2012)', kind: 'source',
    source: 'https://github.com/richgel999/rg-etc1 commit 083da9b (the first commit; the 2013 "gcc compiler problem fix" does not fit)', archive: 'https://codeload.github.com/richgel999/rg-etc1/tar.gz/083da9b30000b63fa21be4d4f3babac65460dfb2', lang: 'objective-c++', opt: '-O3',
    flags: '-O3, game flags (compiled in the game target with Apple clang 10)', match: '23 of 23 reproduced byte-for-byte', changes: 'None found.', notes: 'Used by turbulenz::DdsLoader::ConvertToETC1/DecodeToETC1.' },
  { id: 'pcre', name: 'PCRE / pcrecpp', version: '8.37 (April 2015)', compiler: 'xcode7', visibility: 'hidden', stackProtector: true, cxx: { lang: 'c++', cflags: ['-std=c++98'] }, cflags: ['-DHAVE_CONFIG_H'], kind: 'source',
    source: 'PCRE1 history mirror https://github.com/svn2github/pcre commit b704201 (release 8.37). 8.36 fits clearly worse (12 of 21 C functions against 19 of 21). The error-message table alone only narrowed it to 8.36/8.37.', archive: 'https://codeload.github.com/svn2github/pcre/tar.gz/b7042013ea4bd7596bcf110b30450e4aa861adca', lang: 'c', opt: '-O2',
    flags: 'Apple clang 7.0-7.2 (Xcode 7: clang-700.0.72 and 700.1.81 score identically), -O2 (not -O3), hidden symbol visibility (-fvisibility=hidden); C library configured without UTF or Unicode-property support, LINK_SIZE 2, default limits; pcrecpp is built as C++98 (-std=c++98) with that Xcode\'s libc++ headers and -fvisibility-inlines-hidden; config.h defines HAVE_STRTOQ (the binary calls strtoq)', match: 'C files 19 of 21 byte-identical (the other two, compile_branch and match, are 99.9% and differ only in the name the linker gives a local data symbol); pcrecpp 63 of 67',
    changes: 'None: stock PCRE 8.37 with this configuration.', notes: 'Only pcre_compile/compile2/config/exec/fullinfo and pcrecpp are linked. config.h, pcre.h, pcrecpparg.h and pcre_stringpiece.h are provided as configured to match the binary.' },
  { id: 'hsluv', name: 'HSLuv colour conversion (hsluv-c)', version: 'commit e8757fa (2018-12-17), just before "max_safe_chroma_for_l: Optimize"', kind: 'source',
    source: 'https://github.com/hsluv/hsluv-c commit e8757fa', archive: 'https://codeload.github.com/hsluv/hsluv-c/tar.gz/e8757fadb9e926ffcda3306b894ef7a47ef0d2b8', lang: 'objective-c++', opt: '-O3',
    flags: '-O3, compiled as C++ in the game target (its static helpers have C++ mangled names, e.g. __ZL17max_chroma_for_lhdd)', match: 'all 6 reproduced byte-for-byte (with the Turbulenz zero guards in xyz2luv)',
    changes: 'Turbulenz edit in xyz2luv: var_u and var_v are 0 when X (resp. Y) is exactly 0, instead of dividing (avoids 0/0 = NaN for pure black). Applied automatically by libfetch.', notes: 'The game wraps it in turbulenz::boundless::ToHSLuv/ToSRGB etc.',
    patches: [
      { file: 'src/hsluv.c', find: 'double var_u = (4.0 * in_out->a) / (in_out->a + (15.0 * in_out->b) + (3.0 * in_out->c));\n    double var_v = (9.0 * in_out->b) / (in_out->a + (15.0 * in_out->b) + (3.0 * in_out->c));', replace: 'double var_u = 0.0, var_v = 0.0;\n    if (in_out->a != 0.0) var_u = (4.0 * in_out->a) / (in_out->a + (15.0 * in_out->b) + (3.0 * in_out->c)); /* Turbulenz: avoid 0/0 */\n    if (in_out->b != 0.0) var_v = (9.0 * in_out->b) / (in_out->a + (15.0 * in_out->b) + (3.0 * in_out->c)); /* Turbulenz: avoid 0/0 */' },
    ] },
  { id: 'wwise', name: 'Audiokinetic Wwise SDK', version: '2017.2.x (soundbank format 128 = AK_SOUNDBANK_VERSION of 2017.2; point release not recorded in the binary)', kind: 'closed',
    source: 'Closed source; excluded until a source is found. Public 2017.2.7 headers: github.com/os-vector/wire-os-victor (3rd/wwise/2017.2.7_a/include).', flags: 'prebuilt by Audiokinetic',
    match: 'excluded from the work', notes: 'Covers the sound engine, music engine, memory/stream managers, CommunicationCentral (BaseChannel, Serializer, Network…: the authoring-tool connection), the Vorbis decoder, the effect plug-ins (Delay, StereoDelay, Meter, RoomVerb, PeakLimiter, PitchShifter, ParametricEQ) and the SDK sample file I/O (CAkFilePackageLowLevelIO…, whose source ships with the SDK). Found by Audiokinetic class and namespace names, then by growing over the contiguous blocks Wwise is linked as. AK::AllocHook and AK::FreeHook are written by the game (the SDK requires it), so they stay game code, as does turbulenz::boundless::Wwise.' },
  { id: 'steamworks', name: 'Steamworks API (libsteam_api.dylib)', version: 'Valve, shipped prebuilt with the game', kind: 'closed',
    source: 'Valve Steamworks SDK: prebuilt and closed-source (the SDK only ships headers and this dylib)', flags: '—', match: 'excluded from the work: a separate prebuilt library, never rebuilt by Turbulenz',
    notes: 'The game calls it through its flat C API (SteamAPI_Init, SteamAPI_RunCallbacks, SteamUser(), …). Use it to name the game\'s Steam calls, not to decompile.' },
  { id: 'std', name: 'C++ standard library (libc++)', version: 'Apple libc++ from Xcode 10 (LLVM 6)', kind: 'runtime',
    source: 'Headers: https://github.com/llvm/llvm-project tag llvmorg-6.0.1 (libcxx/include)', flags: 'follows the code that instantiates it', match: 'not scored: it follows from correct game source', notes: 'std:: template instantiations (std::vector<Game type>…, std::function wrappers). They are emitted from the headers when game code uses them, so they are never decompiled or checked on their own.' },
  { id: 'runtime', name: 'Compiler-generated code', version: 'Apple clang', kind: 'runtime',
    source: 'Generated by clang: static initialisers (__GLOBAL__sub_I_*, __cxx_global_var_init), this-adjusting thunks, guard variables, block copy/destroy helpers, ObjC .cxx_construct/.cxx_destruct, __clang_call_terminate.', flags: '—', match: 'not scored: follows from the game source (global definitions, class layouts)', notes: '' },
];

// The Wwise SDK makes the game define these (memory and assert hooks): they are game code.
const WWISE_GAME_HOOKS = /^AK::(AllocHook|FreeHook|VirtualAllocHook|VirtualFreeHook|ReallocHook|PlatformAssertHook|g_pAssertHook)\b/;
// Third-party code with no public source that is linked as whole blocks: neighbours without a game
// namespace inside such a block belong to it (e.g. Wwise's Comm classes Serializer, Network, BaseChannel).
const BLOCK_LIBS = new Set(['wwise']);

const RUNTIME = /^(__ZL\d+__(?:arclite|ARCLite)_|___arclite_|___cxx_global_var_init|__GLOBAL__sub_I_|___clang_call_terminate|___copy_helper_block|___destroy_helper_block|___Block_byref_object_(copy|dispose)_|_OUTLINED_FUNCTION_|___cxx_global_array_dtor|___dtor_|__ZT[hvcWH]|__ZGV|___cxa_|___gxx_)/;
const STD = /^__Z(N[KVRO]*)?(St|NSt|9__gnu_cxx|N9__gnu_cxx|10__cxxabiv1|N10__cxxabiv1)|^__ZNK?St|^__ZSt/;

const RULES = [
  ['runtime', (n, p) => RUNTIME.test(n) || /\.cxx_(destruct|construct)\]$/.test(n) || /^(non-virtual|virtual|covariant return) thunk to /.test(p || '')],
  ['imgui', (n, p) => /^__ZN?[KV]*\d*(5ImGui|\d*Im(Draw|Font|Gui|Color|Vec|Bit|Storage)\w*)/.test(n) || /^(ImGui::|Im(Draw|Font|Gui|Color|Vec)[A-Za-z]*::)/.test(p || '') ],
  ['jsoncpp', (n, p) => /^__ZN?K?4Json/.test(n) || /^(\w[\w ]* )?Json::/.test(p || '') || n === '__GLOBAL__sub_I_jsoncpp.cpp'],
  ['hsluv', (n) => /^_(hsluv2rgb|hpluv2rgb|rgb2hsluv|rgb2hpluv|hsluv_|hpluv_)/.test(n)],
  ['etc1', (n) => /^__ZN7rg_etc1/.test(n) || /rg_etc1/.test(n)],
  ['pcre', (n, p) => /^__?pcre/.test(n) || /^__ZN?K?\d*(pcrecpp|pcre)/i.test(n) || /pcrecpp/.test(n) || /^_(php_)?pcre_/.test(n)],
  ['wwise', (n, p) => {
    // Audiokinetic code: its classes/namespaces (AK::, CAk*, Ak*) as the function's own scope, not its parameters.
    if (/turbulenz::|^-\[|^\+\[/.test(p || '') || /turbulenz/.test(n)) return false;
    if (WWISE_GAME_HOOKS.test(p || '')) return false; // hooks the SDK requires the game to implement
    const q = (p || '').replace(/^[^(]*? (?=[\w:~<>]+\()/, ''); // drop a template function's return type
    return /^(AK::|CAk[A-Z_]|Ak[A-Z_]|AK[A-Z_])/.test(q) || /^__ZN?K?\d+(CAk|Ak)[A-Z]/.test(n) || /^__ZN?K?2AK/.test(n) || /^__GLOBAL__sub_I_(Ak|InitAk)/.test(n) || /^_Ak[A-Z]/.test(n);
  }],
  ['mpack', (n) => /^_mpack_/.test(n) || /^__ZL\d+mpack_/.test(n)],
  ['lz4', (n) => /^_(LZ4|XXH|LZ4_XXH)/.test(n)],
  ['lmdb', (n, p) => /^_mdb_?/.test(n) || /^_(mdb|mdb_)/.test(n)],
  ['libpng', (n) => /^_png_/.test(n)],
  ['libjpeg', (n) => /^_(jpeg_|jinit_|jcopy_|jdiv_round|jround_up|jzero_far|jdct|jsimd|jset_|jcopy|jtransform|jpeg|jmemmgr|jpool|jvirt|jfree|jmem|jcm|jdm|jc[a-z_]*|jd[a-z_]*)/.test(n) && !/^_jd_|^_jc_/.test(n) && /^_(j(peg|init|copy|div|round|zero|set|cosx|pool|mem|free)|jinit|jpeg)/.test(n)],
  ['lws', (n) => /^_(_)?(lws|libwebsocket)/.test(n) || /^_(lws_|libwebsockets|_libwebsocket|lextable|lws)/.test(n) || /^_lws/.test(n)],
  ['curl', (n) => /^_(Curl_|curl_|_curl|curlx_|Curl)/i.test(n) && !/^_curlx?_(?!x)/.test('') ],
  ['zlib', (n) => /^_(deflate|inflate|adler32|crc32|compress|uncompress|zlib|zError|zcalloc|zcfree|gz(open|read|write|close|seek|tell|eof|error|clearerr|printf|puts|putc|getc|gets|flush|rewind|setparams|offset|dopen|buffer|direct|ungetc)|get_crc_table|_tr_|_length_code|_dist_code|z_)/.test(n) || /^__(tr_|length_code|dist_code|z_)/.test(n) || /^_?_tr_/.test(n)],
  ['openssl', (n) => /^_(SSL|TLS|DTLS|X509|X509V3|EVP|BN|BIO|ASN1|CRYPTO|ERR|RSA|DSA|DH|EC|ECDSA|ECDH|ECPARAMETERS|ECPKPARAMETERS|ECDSA_SIG|OPENSSL|OBJ|PEM|PKCS\d+|PKCS7|PKCS12|CMS|CT|SCT|OCSP|SHA\d*|MD\d|AES|DES|RAND|RC\d|HMAC|CONF|NCONF|ENGINE|UI|DSO|OSSL|ossl|tls1|tls13|tls_|ssl3|ssl|dtls1|bn|ec|ecp|ed25519|ED25519|X25519|X448|aesni|gcm|poly1305|chacha|CHACHA|siphash|SIPHASH|rsa|dh|dsa|asn1|cmac|CMAC|bio|i2d|d2i|i2a|a2i|i2o|o2i|v2i|i2v|v3|X509|x509|pkcs\d+|pkey|PKEY|ec_|EC_|lh_|OPENSSL_LH|BUF|COMP|CRYPTO|DIST|GENERAL|AUTHORITY|BASIC|NETSCAPE|ISSUING|NAME_CONSTRAINTS|POLICY|PROXY|TLS_FEATURE|USERNOTICE|EXTENDED_KEY_USAGE|SXNET|NOTICEREF|OTHERNAME|EDIPARTYNAME|ACCESS_DESCRIPTION|CERTIFICATEPOLICIES|PBE|PBEPARAM|PBKDF2PARAM|PBE2PARAM|SCRYPT|SCRYPT_PARAMS|ADMISSIONS|CRL|NAMING|DIRECTORYSTRING|DISPLAYTEXT|ASIdOrRange|ASIdentifiers|IPAddress|sha\d+|SHA\d+|md\d+|MD\d+|poly|chacha20|x25519|ed448|ossl|cmac|private_|public_|aria|ARIA|camellia|Camellia|CAMELLIA|seed|SEED|bf|BF|cast|CAST|idea|IDEA|rc2|rc4|rc5|whirlpool|WHIRLPOOL|ripemd|RIPEMD|blake|mdc2|MDC2|des|des_|DES|ecdh|ecdsa|dso|DSO|ocsp|rand|RAND|rsa_|RSA|dsa_|dh_|sm|SM\d|xor|tls|TLS|SRP|srp|PKCS|X942|PROFESSION|NAMING|ISSUER|ESS|TS_|CMS_|BN_|OBJ_|i2t|MD|UI_|OPENSSL_|DEFINE|ACCESS|d2i|ENGINE_|ERR_|EVP_|FIPS)[A-Za-z0-9_]*/.test(n) && !/^_(Curl|curl|png|LZ4|mdb|lws|jpeg|mpack|inflate|deflate)/.test(n)],
];

/** Return 'runtime', 'std', a library id, or null for the game's own code. */
export function classify(name, pretty) {
  const known = libManifest().memberOf.get(name); // compiled from the library's own sources
  if (known) return known;
  for (const [id, test] of RULES) { try { if (test(name, pretty)) return id; } catch {} }
  if (STD.test(name)) return 'std';
  return null;
}

/** What a category means to the user and the model. */
export const CATEGORY = (id) => (id === 'std' ? 'C++ standard library' : id === 'runtime' ? 'compiler-generated' : id ? 'library' : 'game');

/**
 * Tag every function. Plain-C functions with no recognisable prefix (static helpers such as `_match`,
 * `_compile_branch`) take the library of their neighbours in the binary, because each library is linked
 * as one contiguous block.
 * functions: [{name, pretty, addr}] -> Map(name -> libId)
 */
export function classifyAll(functions) {
  const order = [...functions].sort((a, b) => a.addr - b.addr);
  const tag = new Array(order.length).fill(null);
  const isPlainC = (f) => !f.name.startsWith('__Z') && !f.name.startsWith('-[') && !f.name.startsWith('+[') && !f.name.startsWith('__GLOBAL__') && !f.name.startsWith('___cxx') && /^_[A-Za-z0-9_$.]+$/.test(f.name);
  order.forEach((f, i) => { tag[i] = classify(f.name, f.pretty); });
  // fill gaps of plain-C functions bracketed by the same library on both sides
  for (let i = 0; i < order.length; i++) {
    if (tag[i] || !isPlainC(order[i])) continue;
    let a = i - 1; while (a >= 0 && !tag[a] && isPlainC(order[a])) a--;
    let b = i + 1; while (b < order.length && !tag[b] && isPlainC(order[b])) b++;
    if (a >= 0 && b < order.length && tag[a] && tag[a] === tag[b] && isPlainC(order[a]) && isPlainC(order[b])) tag[i] = tag[a];
  }
  // Block libraries: grow over adjacent functions that carry no game namespace, then let whole classes
  // follow (a class with one library method is a library class).
  const gameish = (f) => /turbulenz::|boundless::|^-\[|^\+\[/.test(f.pretty || '') || /turbulenz/.test(f.name) || WWISE_GAME_HOOKS.test(f.pretty || '') || !f.name.startsWith('__Z'); // plain C names are never absorbed
  for (const lib of BLOCK_LIBS) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < order.length; i++) {
        if (tag[i] !== lib) continue;
        for (const dir of [-1, 1]) {
          let j = i + dir;
          while (j >= 0 && j < order.length) {
            const t = tag[j];
            if (t === lib) break;
            if (t === 'std' || t === 'runtime') { j += dir; continue; } // compiler/STL code inside the block keeps its tag
            if (t || gameish(order[j])) break;
            tag[j] = lib; j += dir;
          }
        }
      }
      const scopeOf = (f) => { const p = f.pretty || ''; const k = p.lastIndexOf('::', p.indexOf('(') >= 0 ? p.indexOf('(') : p.length); return k > 0 ? p.slice(0, k).replace(/^.* /, '') : null; };
      const libScopes = new Set();
      order.forEach((f, i) => { if (tag[i] === lib) { const sc = scopeOf(f); if (sc && !/^(std|turbulenz)/.test(sc)) libScopes.add(sc); } });
      order.forEach((f, i) => { if (!tag[i] && !gameish(f)) { const sc = scopeOf(f); if (sc && libScopes.has(sc)) tag[i] = lib; } });
    }
  }
  const m = new Map();
  order.forEach((f, i) => { if (tag[i]) m.set(f.name, tag[i]); });
  return m;
}

/**
 * The Apple compilers the bundled libraries were built with, as WebAssembly builds published on the
 * wasm-clang release (wasm-old-clang.yml / wasm-clang.yml). Downloaded on first use of a library.
 * headers: the release also has clang-<tag>-headers.tar.gz with that compiler's builtin and libc++ headers.
 */
export const COMPILERS = {
  xcode63: { label: 'Apple clang 6.1 (Xcode 6.3, clang-602.0.53)', tag: 'aclang-602.0.53', headers: true, sha256: '3cdf2e56ff8d4068ce10767d0943080716a7bd545428cddb5e529514421be505', headersSha256: '7c832496948b2ec47453a6ce603a7cf3a39c9d5270faa6f1448ecac5dca0829a' },
  xcode7: { label: 'Apple clang 7.0 (Xcode 7.0-7.2, clang-700.1.81)', tag: 'aclang-700.1.81', headers: true, sha256: 'f45f9f51c08a729331fb389f56847b7a94f01fba5c86ee470c2d3eab8aff01b9', headersSha256: 'e5870961e2bf62dd7d64872cb0e1c829fec7bf15f1881db55d54709a9b50ad25' },
  xcode73: { label: 'Apple clang 7.3 (Xcode 7.3, clang-703.0.31)', tag: 'aclang-703.0.31', headers: true, sha256: '0669c93d48c27089d0450ec412be0c59cb0cb0f37b6eadeb90fcfcbc59e3a046', headersSha256: '7a06952a7a3625b80feff8f8848e27068be307163c3d01f316f1706a96fd461c' },
  xcode82: { label: 'Apple clang 8.0 (Xcode 8.2, clang-800.0.42.1)', tag: 'aclang-800.0.42.1', headers: true, sha256: '883face0ef890804554063e5822c6a82aabab2e7783b8ef1ec3ffdcc1d13aa02', headersSha256: '9d2056b61998ee7a3671457c932185533a4a1d84093d4bdf09974177e656ea9c' },
  xcode92: { label: 'Apple clang 9.0 (Xcode 9.2, swift-4.0.3)', tag: 'swift-4.0.3-RELEASE', headers: false, sha256: 'ba8dd4562e5103ddfd1aeb7b75e922c5323e2fbc04c5733dcc7d0a27e2ddc7b4' },
};
export const COMPILER_BASE = 'https://github.com/willcrutchley/mac-decomp-tools/releases/download/wasm-clang/';

export const libById = (id) => LIBS.find((l) => l.id === id);

/** Which library each function belongs to (cached on the target), and how many functions are the game's own. */
export const libTagsOf = (t) => (t.libTags ||= classifyAll(t.functions));
export const gameTotal = (t) => t.functions.length - [...libTagsOf(t).values()].length;
