# mac-decomp-tools

A matching-decompilation toolkit for a macOS x86-64 game dylib that runs **on an iPhone**, driven by an AI chat on [Arena](https://arena.ai). Arena's model calls local tools (disassemble, search, cross-reference, compile with the original compiler, diff) through a userscript, and the results go back to it automatically.

Nothing from the game is stored in this repository: no binaries, disassembly or symbol lists.

## What runs where
- **Userscript** (`userscript/`, built to `mac-decomp.user.js`): runs in Safari on arena.ai through the Userscripts app. It finds ```` ```dc ```` tool blocks in the model's replies, runs them, and sends the results back. It also adds a **DC** panel with Setup, Functions and Headers tabs.
- **Engine** (`engine/`): Mach-O parsing, symbolised x86-64 disassembly (iced-x86), Apple clang 10.0.0 compiled to WebAssembly and run under an in-memory WASI, and a function-level diff. The same code runs in Node for tests.
- **Engine files** (built by `.github/workflows/wasm-clang.yml`, artifact `engine-files`): `clang.wasm.gz`, `cxxfilt.wasm.gz`, `iced.wasm.gz`, `sysroot.tar.gz` (clang builtin headers, libc++ 6.0.1 headers, open-source macOS SDK headers) and `manifest.json`.

## Using it
1. Install `mac-decomp.user.js` in the Userscripts app, and enable it for arena.ai.
2. On arena.ai, tap **DC → Setup → Load engine files**, then pick all five engine files at once. If GitHub Pages is enabled for this repo, **Download** fetches them instead.
3. **Load binary**: pick the game's dylib.
4. **Test compiler**, then **Start in this chat**. That sends the model a brief covering its role, the compiler, the tools and the workflow.
5. The model replies with ```` ```dc ```` blocks. They run automatically, and the results come back as a folded message tagged `⟦DC · results⟧`. The loop pauses after 30 automatic rounds; you can change that in Setup.

## Tools the model can call
`info`, `find <regex>`, `disasm <fn>`, `xrefs <fn>`, `strings <regex>`, `check [fn…]` + `=== source`, `header <name.h>` (+ `=== content`), `headers`, `source <fn>`, `note <fn>` + `=== text`, `status`, `more` (next page of long output; nothing is truncated).

Workspace: the DC panel is a full-screen workspace with Home (loop state, a task box, coverage, next up, recent findings), Code (files, functions, console commands), Types (documented types, classes, ECS matrix), Network (messages, flows, endpoints) and More (search, knowledge and export, formats, render, assets, headers, settings).

Knowledge store (the main output): `kb [search | get | set <kind> <name> | rm | kinds]`, `type [name | set <name> | header <name>]`, `xref <Type.field>`, `doc [page | set <page>]`, `todo`, `export`, `catalogue`, `vtable <class>`, `ksy [set|test]`. Every entry of every kind can be patched with `kb set` (merging), including the first-scan catalogue estimates. Entries (files, types, components, systems, messages, flows, formats, endpoints, passes, threads, commands, pages) carry evidence and a confidence; writes are checked against the binary (field accesses, Objective-C metadata, a compiled header with offset asserts, function references, page links). The **Knowledge** tab shows coverage, lists, entity pages with a byte-ruler layout, the agent's changes with revert, and exports everything as a zip of plain files (headers, Kaitai specs, protocol YAML, Markdown, kb.json).

Objective-C and other binaries: `objc [name]` (exact `@interface` from the runtime metadata: ivars with offsets, properties, protocols, method types), `xrefs sel:<selector>` (every sender and implementation), `image [name] [opt=…] [lang=…]` (switch between the game dylib, the launcher executable and `libsteam_api.dylib`; each has its own build settings).

Classes: `classes [pattern]`, `class <name>` (bases, derived classes, vtable slots, field offsets, methods, header skeleton), `hierarchy <name>`, `templates [pattern]`.
Libraries: `libs`, `lib <id>`, `libfetch <id>`, `libcheck <id> <file> [opt=…]`.

## What counts as work
Every function is tagged: **game** code, a third-party **library** (with pinned version and upstream source), **std** (libc++ template instantiations) or **runtime** (compiler-generated: static initialisers, thunks, guard variables, block helpers). Only game code is listed by `find`, counted in progress, and scored by `check`; the rest follows from correct game source and headers.

## Classes
The class model is rebuilt from the binary: RTTI where present, vtables (slot order, which class each implementation comes from), base classes inferred from constructors (base constructors run before the vtable pointer store) and from inherited vtable slots, field offsets seen in each class's methods, and template families. The **Classes** tab draws the inheritance chain and children, a memory-layout bar of the fields, the vtable and the methods, and can hand the class to the model.

## Objective-C and the app's other binaries
Disassembly names selector, class, super and `@"…"` references (`@selector(set)`, `[NSBundle class]`, `super(SolidView)`, `@"png"`) the same way in the binary and in compiled objects, so they diff cleanly, and annotates each `objc_msgSend` with the receiver and selector it can track (`; [[NSBundle mainBundle] pathForResource:ofType:]`). Universal (fat) binaries are read through their x86-64 slice. Extra binaries are added in Setup or from the Assets tab; the launcher was built at `-Os` (Xcode's Release default), the dylib at `-O3`, and `check` uses the right one for the active image. Plain Objective-C (`lang=objective-c`) is supported alongside Objective-C++ and C.

`check` can `#import` Foundation, AppKit, Cocoa, CoreFoundation, CoreGraphics, OpenGL (core up to 4.1 plus EXT_framebuffer_object), CGL, CoreAudio, AudioUnit, AudioToolbox, Carbon (keyboard layouts and key codes), IOKit and `mach/mach.h`. Apple's own headers can't be redistributed, so these are stand-ins written from what the game and launcher actually import and send, with Apple's types and signatures (`sdk-compat/`, compiled into `engine/src/compat.js` by `tools/gen-compat.py`). The OpenGL header is trimmed from Khronos's MIT-licensed `glcorearb.h`. Missing declarations go in a project header.

## The compiler
Apple clang 10.0.0 (Xcode 10.0/10.1, Apple's `swift-4.2.1-RELEASE` sources). It was identified by compiling the game's bundled ImGui fork with candidate compilers and comparing the output (see `docs/findings.md`). The WebAssembly build's output is byte-identical to the native build's. Through the engine, 480 of 498 ImGui functions are identical to the shipped dylib. The prebuilt C libraries were built with older Xcodes; see `docs/findings.md` and the `Old Apple clang` workflow.

## Development
```
cd engine && npm ci
node test/imgui.mjs <dylib> <clang.wasm> <cxxfilt.wasm> <clang-include-dir> <libcxx-include-dir> <sdk-dir> <imgui-dir>
cd ../userscript && npm ci && npm run build      # -> dist/mac-decomp.user.js
node test/tools.mjs <dylib> <clang.wasm> <cxxfilt.wasm> <sysroot-dir>
node test/kb.mjs <dylib> <launcher> <clang.wasm> <cxxfilt.wasm> <sysroot-dir>
node test/objc.mjs <dylib> <launcher> <libsteam_api.dylib> <clang.wasm> <cxxfilt.wasm> <sysroot-dir>
```

Licences: iced-x86 (MIT), Khronos glcorearb.h and khrplatform.h (MIT), browser_wasi_shim (MIT/Apache-2.0), LLVM/clang/libc++ (Apache-2.0 with LLVM exception), macOS headers (APSL 2.0). The userscript adapts LearnHarness for Arena's Arena integration and is therefore AGPL-3.0-or-later; the engine is MIT.


## Several agents, keeping them running, lock screen status (0.14)

- **Agents** (bottom bar): the page you open is the lead's chat; *Add an agent* opens another Arena chat in a frame on the same page (Network, Render, ECS, Formats, Types, Code or General). Every agent's commands run in the one engine as that agent. Agents coordinate with `task`, `claim`, `tell @name` and `agents`; writing an entry claims it for 20 minutes so two agents never overwrite each other.
- **ask / wish**: agents can `ask yes|text <question>` (answered on the phone through Hark, or on Home) and `wish <title>` for tooling that would have helped. More → Tool wishes collects them, with Copy all.
- **Keep running** (More): holds the screen on while agents work, a black night screen after two minutes, stop after N hours, and a 12-hour timeline of when the agents ran or were asleep. iOS stops page scripts when the phone locks; nothing here pretends otherwise.
- **Status on the lock screen** (More): paste a Hark webhook (`https://hark.fyi/hooks/whk_…`) to get a Live Activity with the agents' state, notifications when something needs you, and questions you can answer from the notification.
- **Device checks** (More): whether Arena opens in a frame on this device, how long the page sleeps when locked (with and without a silent sound), whether a second tab keeps running, and a Hark test.
