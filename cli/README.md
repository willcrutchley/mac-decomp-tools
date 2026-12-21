# mdt: the workbench's compiler in an agent's sandbox

The device holds the binary; an agent's sandbox (Arena's bash tool) does not. `look <fn|unit> kit` in a `dc`
block makes the device attach a kit to its results: the target's instructions for those functions, every
symbol lookup a check needs, the project headers and the best sources so far. `mdt` scores source against
that kit with the same Apple clang 10 (WebAssembly) and the same differ, so its scores equal the device's.

```sh
curl -sLO https://raw.githubusercontent.com/willcrutchley/mac-decomp-tools/main/cli/mdt.mjs
node mdt.mjs setup            # the engine, once per sandbox (~15 MB, from the `engine` release)
node mdt.mjs kit              # what the kit holds; headers to ./include, sources to ./src
node mdt.mjs dis <fn> [re]    # the target's instructions
node mdt.mjs check src.cpp [fn…] [--opt -Os] [--sweep 64] [--full] [--json]
node mdt.mjs check src.cpp fn --search 60   # hill-climb over {{a || b}} choices, scored by structure
node mdt.mjs ir src.cpp fn [--raw]           # the function's LLVM IR (after -O3, or raw), values named, to src.ll
node mdt.mjs check-ir src.ll fn --src src.cpp [--opt]   # compile edited IR alone and score it
node mdt.mjs passes src.cpp fn [pass name]   # passes that ran, or the function after one
node mdt.mjs frame src.cpp fn                # stack frame and slots, ours vs the target
node mdt.mjs layout src.cpp fn               # the target's blocks in order, ours matched, moved ones starred
```

Only the device records a match: send the winner back with `check` in a `dc` block.

`mdt.mjs` is built from `mdt.src.mjs` (do not edit it by hand):

```sh
npx esbuild cli/mdt.src.mjs --bundle --platform=node --format=esm --outfile=cli/mdt.mjs \
  --banner:js='// Built from cli/mdt.src.mjs by esbuild: one file, no dependencies. node mdt.mjs help'
```

`MDT_ENGINE_URL` points `setup` elsewhere; `node mdt.mjs setup <dir>` installs from a local folder holding
the release files. `MDT_KIT` names the kit; by default it is the newest `mdt-kit-*.json` in
`/home/user/uploads` or the current folder.
