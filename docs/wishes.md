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
