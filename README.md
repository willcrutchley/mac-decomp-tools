# mac-decomp-tools

Tools for a matching decompilation of a macOS x86-64 game dylib, driven from an AI chat in the browser.

Nothing from the game itself is stored here: no binaries, no disassembly, no symbol lists.

## Layout
- `tools/score.py` compiles-and-compares: scores each function in compiled `.o` files against the same function in the original dylib (address-normalised instruction diff).
- `tools/compile-flags.txt` the original build's compiler flags.
- `docs/findings.md` what we know about the toolchain and bundled libraries.
