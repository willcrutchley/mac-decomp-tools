#!/bin/bash
# build-ssl-curl.sh <clang> <srcdir> <outdir>
# OpenSSL 1.1.1b (Turbulenz branch) configured like the original build (its "compiler:" string is in
# the binary: darwin64-x86_64-cc zlib -O3), and libcurl 7.62.0 via CMake, both with the full
# macOS 10.14 SDK headers. Objects go to <outdir>/openssl/-O3 and <outdir>/curl/<opt>.
set -uo pipefail
CC=$(readlink -f "$1"); S=$(cd "$2" && pwd); O=$(mkdir -p "$3" && cd "$3" && pwd)
BI=$(ls -d "$(dirname "$CC")"/../lib/clang/*/include 2>/dev/null | head -1)
[ -n "$BI" ] || BI=$(ls -d "$(dirname "$CC")"/../lib-clang/*/include | head -1)
SDK="$S/macsdk/MacOSX10.14.sdk"
PRE="$(cd "$(dirname "$0")" && pwd)/old-clang-prelude.h"  # _Nullable etc. for Xcode 6-era compilers
W="$O/cc-wrapper"
cat > "$W" <<EOW
#!/bin/bash
args=(); skip=0
for a in "\$@"; do if [ \$skip = 1 ]; then skip=0; continue; fi; if [ "\$a" = "-arch" ]; then skip=1; continue; fi; args+=("\$a"); done
exec "$CC" -target x86_64-apple-macosx10.9 -isysroot "$SDK" -nostdinc -include "$PRE" -isystem "$BI" -isystem "$SDK/usr/include" \$( [ -z "\$NOZLIB" ] && echo -I"$S/zlib" ) \$EXTRA "\${args[@]}"
EOW
chmod +x "$W"

# --- OpenSSL
B="$O/build-openssl"; rm -rf "$B"; cp -r "$S/openssl" "$B"
( cd "$B" && perl Configure darwin64-x86_64-cc zlib --prefix=/Users/turbulenz/Development/bmaltby/external_turbulenz/build/openssl/openssl-1.1.1b-macosx-x86_64/output -mmacosx-version-min=10.9 >/dev/null 2>&1
  make -k -j"$(nproc)" build_libs CC="$W" >"$O/openssl.log" 2>&1 || make -k -j"$(nproc)" build_libs CC="$W" >>"$O/openssl.log" 2>&1 || true )
mkdir -p "$O/openssl/-O3"
( cd "$B" && find crypto ssl -name '*.o' | while read -r f; do cp "$f" "$O/openssl/-O3/$(echo "$f" | tr / _)"; done )
OSSL_INC="$O/openssl-include"; rm -rf "$OSSL_INC"; cp -r "$B/include" "$OSSL_INC"; rm -rf "$B"

# --- curl
for opt in -O2 -Os; do
  B="$O/build-curl"; rm -rf "$B"; mkdir -p "$B"
  cat > "$B/tc.cmake" <<EOT
set(CMAKE_SYSTEM_NAME Darwin)
set(CMAKE_SYSTEM_PROCESSOR x86_64)
set(CMAKE_C_COMPILER $W)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)
set(CMAKE_OSX_SYSROOT "")
set(CMAKE_OSX_ARCHITECTURES "")
EOT
  ( export NOZLIB=1; cd "$B" && cmake "$S/curl" -DCMAKE_TOOLCHAIN_FILE=tc.cmake -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release \
      -DCMAKE_C_FLAGS_RELEASE="$opt -DNDEBUG" -DBUILD_SHARED_LIBS=OFF -DCMAKE_USE_OPENSSL=ON \
      -DOPENSSL_INCLUDE_DIR="$OSSL_INC" -DOPENSSL_CRYPTO_LIBRARY=/dev/null -DOPENSSL_SSL_LIBRARY=/dev/null \
      -DBUILD_CURL_EXE=OFF -DBUILD_TESTING=OFF -DCURL_ZLIB=ON -DZLIB_INCLUDE_DIR="$SDK/usr/include" -DZLIB_LIBRARY=/dev/null \
      -DHAVE_POSIX_STRERROR_R=1 -DHAVE_POSIX_STRERROR_R__TRYRUN_OUTPUT= -DHAVE_GLIBC_STRERROR_R=0 -DHAVE_GLIBC_STRERROR_R__TRYRUN_OUTPUT= \
      -DHAVE_POLL_FINE_EXITCODE=1 -DHAVE_POLL_FINE_EXITCODE__TRYRUN_OUTPUT= >"$O/curl-cmake.log" 2>&1
    # what curl's configure (autotools) enables on macOS but its 7.62 CMake build cannot: TLS-SRP and
    # NTLM delegation to winbind. Both change struct layouts (ssl_config_data, connectdata).
    printf '#define USE_TLS_SRP 1\n#define NTLM_WB_ENABLED 1\n#define NTLM_WB_FILE "/usr/bin/ntlm_auth"\n' >> lib/curl_config.h
    NOZLIB=1 make -k -j"$(nproc)" libcurl >"$O/curl$opt.log" 2>&1 || true )
  mkdir -p "$O/curl/$opt"; find "$B" -name '*.o' -exec cp {} "$O/curl/$opt/" \;
  rm -rf "$B"
done
# --- libwebsockets 2.1 (Turbulenz), CMake Release (-O3)
B="$O/build-lws"; rm -rf "$B"; mkdir -p "$B"; cp "$O/build-curl-tc.cmake" "$B/tc.cmake" 2>/dev/null || true
cat > "$B/tc.cmake" <<EOT
set(CMAKE_SYSTEM_NAME Darwin)
set(CMAKE_SYSTEM_PROCESSOR x86_64)
set(CMAKE_C_COMPILER $W)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)
set(CMAKE_OSX_SYSROOT "")
set(CMAKE_OSX_ARCHITECTURES "")
EOT
( cd "$B" && cmake "$S/lws" -DCMAKE_TOOLCHAIN_FILE=tc.cmake -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release \
    -DLWS_WITH_SHARED=OFF -DLWS_WITHOUT_TESTAPPS=ON -DLWS_OPENSSL_INCLUDE_DIRS="$OSSL_INC" -DLWS_OPENSSL_LIBRARIES="/dev/null;/dev/null" \
    -DLWS_ZLIB_INCLUDE_DIRS="$S/zlib" -DLWS_ZLIB_LIBRARIES=/dev/null >"$O/lws-cmake.log" 2>&1
  make -k -j"$(nproc)" websockets >"$O/lws.log" 2>&1 || true )
mkdir -p "$O/lws/-O3"; find "$B" -name '*.o' -exec cp {} "$O/lws/-O3/" \;
rm -rf "$B"
rm -f "$W"; rm -rf "$OSSL_INC"
ls "$O"/openssl/*/*.o "$O"/curl/*/*.o 2>/dev/null | wc -l
