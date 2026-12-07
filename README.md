# mac-decomp-tools

A matching-decompilation toolkit for a macOS x86-64 game dylib that runs **on an iPhone**, driven by AI agents on [Arena](https://arena.ai). The agents call local tools (disassemble, search, cross-reference, compile with the original compiler, diff, document) through a userscript, and the results go back to them automatically.

Nothing from the game is stored in this repository: no binaries, disassembly or symbol lists.

## What runs where
- **Userscript** (`userscript/`, built to `mac-decomp.user.js`, ~1.1 MB): runs in Safari on arena.ai through the Userscripts app. It runs the ```` ```dc ```` tool blocks in the lead agent's replies, runs the extra agents in the background, and adds the **DC** workspace.
- **Page helper** (`userscript/tools/mac-decomp-page.user.js`): a small second userscript that runs inside Arena's page. The extra agents need it: it gets the reCAPTCHA token Arena wants with each message and reads Arena's live-updates stream.
- **Engine** (`engine/`): Mach-O parsing, symbolised x86-64 disassembly (iced-x86), Apple clang 10.0.0 compiled to WebAssembly under an in-memory WASI, and a function-level diff. The same code runs in Node for the tests.
- **Engine files** (built by `.github/workflows/wasm-clang.yml`): `clang.wasm.gz`, `cxxfilt.wasm.gz`, `iced.wasm.gz`, `sysroot.tar.gz` and `manifest.json`, kept in the browser after the first download.

## Using it
1. Install `mac-decomp.user.js` (and, for several agents, `mac-decomp-page.user.js`) in the Userscripts app, enabled for arena.ai.
2. On arena.ai: **DC → More → Settings → Load engine files** (or Download), then **Load binary**.
3. Open an Agent chat and tap **Start in this chat**: the lead gets the brief, and its ```` ```dc ```` blocks run automatically, with the results sent back as a folded `⟦DC · results⟧` message.
4. **Agents → + Network / Render / ECS…** adds agents that work alongside the lead.

## The workspace
Five sections in a bottom bar, each with a stack of pages and Back:
- **Home**: the loop, anything that needs you (questions from agents), the agents, coverage, next up, recent findings.
- **Agents**: each agent's status, part, claims and tasks; tasks; Arena's remaining allowance, the runner's requests and **Copy diagnostics**; **Start over** (move the lead to a new chat, or hard reset).
- **Code**: the binary as a treemap by library, runtime threads, files, function pages (graph, disassembly, match).
- **Types**: documented types, classes (inheritance, layout bar, vtable), the ECS matrix.
- **More**: search, network, formats (Kaitai, with a hex overlay), game data, GUI layouts, render, console commands, assets (Steam), keep running, lock screen status, device checks, tool wishes, headers, settings.

## Tools the agents call
- **Code**: `info`, `find`, `disasm`, `xrefs`, `strings`, `check [fn…]` + `=== source`, `header`, `headers`, `source`, `note`, `status`, `more` (the next page of long output: nothing is truncated).
- **Knowledge store** (the main output): `kb [search | get | set <kind> <name> | rm | kinds]`, `type [name | set | header]`, `xref <Type.field>`, `doc`, `todo`, `export`, `catalogue`, `vtable`, `ksy [set | test]`. Entries of every kind carry evidence and a confidence and are checked against the binary where they can be (field accesses, Objective-C metadata, a compiled header with offset asserts). Generated headers declare the constructors and destructor the binary defines, methods recorded with `type set`, the includes they need, and engine templates documented once.
- **Several agents**: `agents`, `task [add | take | done | release | delete | assign]`, `claim`, `tell @name` (names with spaces work), `ask yes|text <question>` (answered on your phone through Hark, or on Home), `wish <title>` (tooling that would have helped; More → Tool wishes collects them).
- **Objective-C and other binaries**: `objc`, `xrefs sel:<selector>`, `image [name] [opt=…] [lang=…]`.
- **Classes and libraries**: `classes`, `class`, `hierarchy`, `templates`, `libs`, `lib`, `libfetch`, `libcheck`.

## Several agents
The page you have open is the lead's chat. Every other agent is an Arena Agent chat that this page runs without drawing it (`userscript/src/apiagents.js`): it starts the chat, listens to its live updates, rebuilds each finished reply from them, runs its tool blocks in the shared engine as that agent, and sends the results back. Reading a whole chat is only a fallback. Arena limits each kind of request separately and its headers show only one limit at a time, so the runner keeps every window it has seen, uses half of what is left, and never goes faster than a fixed ceiling per kind (a chat read every 15 s, for all agents together). Arena's check-ins are answered only when a run stalls without one. If Arena refuses to start a chat in the background, the agent's page can start it through Arena's own message box, or use a chat you paste.

Writing an entry claims it for 20 minutes, so two agents never overwrite each other; agents on the same part form a team whose first member splits the work.

## Keeping it running
iOS stops a page's scripts when the phone locks or Safari isn't in front, so the agents pause then and carry on when you come back. **Keep running** holds the screen on while they work, shows a black night screen, stops after a set time, and draws a timeline of when they ran. **Status on the lock screen** sends the state to the Hark app (a Live Activity, notifications, and questions you can answer from the notification).

## What counts as work
Every function is tagged **game**, a third-party **library** (pinned version and upstream source), **std** (libc++ instantiations) or **runtime** (compiler-generated). Only game code is listed by `find`, counted in progress and scored by `check`.

## Objective-C and the app's other binaries
Disassembly names selector, class, super and `@"…"` references the same way in the binary and in compiled objects, so they diff cleanly, and annotates each `objc_msgSend` with the receiver and selector it can track. Universal binaries are read through their x86-64 slice. The launcher was built at `-Os`, the dylib at `-O3`; `check` uses the right one for the active image.

`check` can `#import` Foundation, AppKit, Cocoa, CoreFoundation, CoreGraphics, OpenGL (core up to 4.1), CGL, CoreAudio, AudioUnit, AudioToolbox, Carbon, IOKit and `mach/mach.h`: stand-ins written from what the binaries import (`sdk-compat/`, compiled into `engine/src/compat.js` by `tools/gen-compat.py`; Apple's own headers can't be redistributed).

## The compiler
Apple clang 10.0.0 (Xcode 10.0/10.1), identified by compiling the game's bundled ImGui fork with candidate compilers (see `docs/findings.md`). The WebAssembly build's output is byte-identical to the native build's; through the engine, 480 of 498 ImGui functions are identical to the shipped dylib.

## Development
```
cd engine && npm ci
node tools/gen-iced-esm.mjs        # after updating vendor/iced_x86.cjs: the tree-shakable ES module the bundle uses
cd ../userscript && npm ci && npm run build      # -> dist/mac-decomp.user.js
BIN=… LAUNCHER=… STEAMLIB=… CLANG=… CXXFILT=… SYSROOT=… KSC=… sh test/run-all.sh
```
`test/run-all.sh` runs every suite; without the binaries and engine files it runs the ones that don't need them. `userscript/tools/arena-netcap.user.js` records Arena's own requests, for when Arena changes them.

Licences: iced-x86 (MIT), Khronos glcorearb.h and khrplatform.h (MIT), browser_wasi_shim (MIT/Apache-2.0), LLVM/clang/libc++ (Apache-2.0 with LLVM exception), macOS headers (APSL 2.0). The userscript adapts LearnHarness and is therefore AGPL-3.0-or-later; the engine is MIT.
