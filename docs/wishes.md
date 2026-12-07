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
