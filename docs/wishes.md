# Wishes

Ideas that came up while using the tools. Done items are kept so the reason is not lost.

## Formats (found while documenting network messages)

Done in 0.21.0
- `ksy test <name> hex <bytes>`: test a spec on bytes worked out from the code, no capture needed.
- `ksy test <name> bin <symbol+off> <len>`: test on bytes read from the binary (tables in the data section); 8-byte values that point at a C string show the string.
- `ksy enum <name> bin <symbol+off> count=N stride=S`: turn a table of {value, char* name} into a Kaitai `enums:` block.
- The Formats screen is the board: one colour per field across the spec, the bytes and the parse tree; tap any of them to select the field; inspector with offset, bytes and readings; unparsed bytes underlined red; try-your-own-bytes box.

Not done
- `ksy suggest <function>`: draft a spec from the constant-offset loads in a `_parse_` function (`[reg+1]` as u4, `[reg+5]` as u1, a length-prefixed copy as a string).
- Check that byte 0 of a payload is the `Protocol::Command` value by reading the dispatcher; the specs assume it.
- Link a message to its payload spec automatically when `ksy set` is given the message name.
- Two samples side by side, highlighting the fields whose values differ.
- Scroll the spec to the selected field; fold nested `types:` blocks.
- Typed samples are not kept unless an agent tests them; a "keep this sample" button.
- Export `enums:` into the protocol YAML as well as the spec.

## 0.22.0 pass
- Imported names (std::, operator new…) now demangled in Calls/xrefs output.
- Wish: Console catalogue should record which handler implements each command (shows "handler not found yet").
- Wish: Render passes x targets needs real target data (kb set pass …).

## Found while reversing thread entry points (0.23.0)
- Built: `threads` tool and real thread lanes on Runtime; `parsers` tool for network message payload reads.
- Wish: `xrefs` on an overloaded name (e.g. `parallel::Context::Context`) must merge all overloads or list them; it silently picked the 0-caller one.
- Wish: main-thread identification (what the frame loop calls, in order) to replace the draft "main" lane; needs a "trace from entry" tool that follows calls and pointer-registered callbacks to a depth.
- Wish: per-thread measured timing (needs a profiler build; out of reach), so lane block widths stay unmeasured.
- Wish: `check` header scaffolding for std::function members (sizeof is 48 in this libc++, the call reads its pointer at +0x20).
- Wish: check could report "local stack slot is 8 bytes where yours is 4" as a hint to alignas(8) wrapper types (found on JOIN_GAME).

## 0.24.0 pass (game files from the Steam depot, 294 files, used locally only)

- **Key-interned msgpack.** Archetype tables are `[records, nameTable]` where the name table is an *array* id→name. Reading it first is what turns 120 files into real schemas; a schema tool should do this for any unknown msgpack automatically.
- **Layouts are templates, not coordinates.** `{templates, objects}` with `parent` as a name, so the Layout board's wireframe can only show nesting, not geometry. If real positions are wanted they come from running the game (or from the template content), so a "resolve template" step in the tool would help.
- **Expressions → code links.** Only some expression names exist as strings in the binary; the rest are built at runtime. The board links the ones it can and says so.
- **Effect files.** `.tzfx.json` files name techniques, programs, samplers and render states, which is what the Render board's Techniques tab and the passes list now show. Mapping a pass to its effect file is by class name (`HdrEffect` → `hdr`), a heuristic.
- **Systems reads/writes.** The ECS matrix can derive writes only for ~10 of 90 systems (the ones that pass a ComponentType immediate to `SetEntityComponentDirty`). Reads come from type-id use. A dataflow tool over component accessors would fill the rest.
- **Back label.** Detail pages now say where Back goes (‹ Types, ‹ More), as the design does.
- **Still wanted:** other-language string tables, the `atlas` png sheets, and the Wwise banks to join audio events to their sounds.

## 0.25.0 pass: reversing BuyingPlinthScreen to drive the Layout board

What the reversing found, and the tool it produced:
- **A layout is tied to code by names the string table cannot see.** `strings buying_plinth` returned nothing. The screen's constructor builds its layout id (`buyingPlinth`) and every element name it looks up (`inputsTabPanel`, `acknowledgeSaleDialog`…) as short std::strings assembled from `mov imm64` stores on the stack. New tool `inline <Class> [names]` reads those stores back; 9 of the 14 objects in `buying_plinth.json` turned up (the six tab panels, the root and two dialogs). The rest of the names in the code are template names (`panelTitleTpl`…, defined in common/) and scroll-list ids that are not layout objects at all.
- **Screens now find their layout through the same trick.** `screenIndex` maps `buying_plinth.json` → `BuyingPlinthScreen` via the camelCase id the constructor passes to `InteractionScreen`. Before, no layout had a screen.
- **Layout page** gets "Named by the code" (which objects the screen looks up, in which methods, through which call) and shows the English text under GUI_ scope values when the string table is on the device.
- **Voxel effect file:** 201 techniques in 4 big families (voxel ×66, blinn ×56, skinned ×56, portal ×12), variants flagged by name parts (alpha, cutout, special, gui, oblique, backalpha); 162 programs each carry glsl_120 and glsl_150 source (one is 126 KB). A flat list is the wrong shape for this; the Techniques tab now shows families with their variant flags.
- **Still wanted:** a template resolver (expand `scrollListTpl` etc. so the wireframe shows content of scroll lists), a per-technique view that diffs two variants, and `inline` for strings longer than 22 bytes (heap strings are built by a call, not stores).

## 0.26.0: redesign (design canvas, page "Redesign") and the tools the reversing asked for

The redesign is object-first: five sections (Now, Explore, Map, Review, Settings) and one page per thing that gathers its evidence (layout file, fields, code, commands it sends, strings). Reversing BuyingPlinthScreen end to end drove it; the old screens split that evidence over five tabs and fourteen More items.

New tools, each found by reversing:
- `senders [pattern]`: every client → server command from its `Protocol::SendCommand*`: `new[N]` gives the size, the header store gives `0x10` (COMMAND) and a one-byte code, each `Pack<T>(…, offset)` gives a field. 112 of 132 commands start `0x10, code`; SellItemsInBuyingPlinth is `10 33` + timestamp, 7 bytes, sent by ProcessBuyingButton.
- `systems`: ECS update order. `CreateSystem<T>` has no callers; its address is taken by `EntitySystems::RegisterSystem<T>::RegisterSystem(SystemId)`, called from each system file's static initialiser with the SystemId in `esi`. Sorting by it gives BlockLink 1, TrapTrigger 2, MovementTrackingInit 3…
- Field names from constructor strings (`fieldsFromInlineNames`): `new ScrollController("inputsTabPanel")` then `mov [r15+0x1f8], r14` names +0x1f8. Six BuyingPlinthScreen fields named this way; the Function page's annotated view follows exactly these chains.

Still wanted:
- Fields set by plain stores after a `Pack<T>` (TogglePlinthAdvertise is 8 bytes but only the timestamp is found).
- Command ↔ message link: the store has COMMAND_SELL_ITEMS_IN_BUYING_PLINTH messages; join them to `senders` by name.
- Template resolver for layouts, and the reader of each data table (no file names in the string table).

## 0.27.1 pass
- Brief rule 6 now asks for work packages: plan the whole stretch, 10-25 commands per block, 3-5 targets per round, notes written in the round that found them, one line between blocks. The no-block nudge asks for every command the agent can foresee.

## 0.28.0 pass: documentation and visualisation
- New Understand tools, the text side of the docs canvas: `atlas`, `deps`, `calltree`, `flow`, `hot`, `vtables`, `fieldmap`, `cfg`, `wire`, `glossary`, `tour`, `mddoc`.
- `mddoc <file>` writes a markdown document (tables, mermaid call graph and sequence diagrams, wire layouts, open questions).
- New store kinds `term` and `tour`.
- `Class::method` without the namespace now resolves to the method, not its lambdas.
- Next: the workspace screens for Atlas, File story, Vtable map, Field map and Control flow; mddoc in the export zip; per-method read/write split in `fieldmap`.

## 0.29.0 pass: algorithms on the device
- Fingerprints (engine/src/fingerprint.js): every game function normalised and MinHashed; identical twins, lookalikes by shape, recurring blocks.
- Field types from call prototypes (engine/src/typeflow.js): field types voted from the parameters of the functions each field is passed to, embedded objects, sizes from runs.
- Diagnosis (engine/src/diagnose.js): check names the kind of difference (order, registers, tail call, calls, offsets, frame) with the usual fix.
- Permuter (engine/src/permute.js): after a close check, the harness compiles source rewrites on the device and reports the best.
- Proactive context: the first disasm/cfg/calltree/check of a function in a chat appends what the harness found.
- Fix: a compiled function shorter than the target no longer reads into the next function of the object.
- Next: translation memory keyed by block (matched asm block to source lines via our own DWARF), layout checks with -fdump-record-layouts, more permuter rewrites, a decompiler draft lens.

## 0.30.0: the workbench, built to the design doc and the visual direction

- **Ten verbs replace seventy tools** (`look find sql check say write ask todo team help`); the old names are gone, with no aliases. Every earlier tool is a lens of `look`, a filter of `find` or a table for `sql`, and their hints are rewritten in verbs. The brief is ~8,500 characters (was 22,000).
- **References** (`kind:name` + position) everywhere; near misses suggest the right one.
- **Claims**: an append-only log on the device (claims, questions, rounds, visits, scores, the user's events). Conflicts, stale claims, guesses that expire into questions after 50 rounds; the user outranks agents. The earlier store is migrated once; unmapped data stays as notes.
- **`write <ref> struct`**: C++ laid out by clang (`-fdump-record-layouts`) and checked against field uses, call-prototype types, vtables and reach.
- **SQLite** (sql.js, loaded on first use) over facts, claims and rounds; only the tables a query names are built; `save as` gives live tiles.
- **Harness context on every command**, sent only when new: twins, lookalikes with matched source, translation-memory blocks, common blocks, field types, return types, names from keys and format strings, sibling slot overrides, callees' state, others' claims and questions.
- **Algorithms**: translation memory by block (DWARF line tables of matched compiles), header synthesis, return types from register use, names from keys/format strings/serialiser pairs, a broader permuter (29 rewrites) that also runs between rounds and learns which rewrites pay off, a work order for `todo`.
- **Interface** to the visual-direction canvas: Trace, Explore (Code with source bands + aligned diff, Graph, Bytes pattern view, commands as packets), Progress, Library (review, Diátaxis sections, private export to the device), History (replay, blame, compare, over time), and a side-by-side workbench on wide screens.
- Not built: the Ghidra decompiler in WebAssembly (`look fn:X draft` is a scaffold from the facts instead).
