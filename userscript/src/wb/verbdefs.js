// The agent's verbs and the lenses of `look`, by kind of reference (shared by the parser, the brief and the verbs).
export const VERBS = {
  look: { args: '<ref> [lens] [grep <re>] [at +off] [depth n] [n rows]', about: 'any reference through any lens; no lens = its card (facts, claims, questions, neighbours). `look` alone: the project. `look more` pages a long output' },
  find: { args: '<words> [kind:fn] [unit:…] [calls:…] [unmatched] [size:>200] [lib:id]', about: 'one ranked search across names, strings, claims, notes, asset paths and data, grouped by kind' },
  sql: { args: 'select … [save as <name>]', about: 'read-only SQL over facts, claims and rounds (`help sql` for tables); 30 rows at most; `sql <saved name>` reruns a saved query' },
  check: { args: '<fn|unit> [more refs] [opt=-Os] [lang=…] [file=<path> line=<n>] [search=N] [ir=opt]', about: 'compile `=== source` (or several `=== variant`; or a sweep: `{{a || b}}` choices and `{{perm: s1 ;; s2}}` orders in the source, every combination ranked, `sweep=N` up to 64; `search=N` hill-climbs over the choices by structure when there are too many) and diff against the target: score, structure (the same with registers, stack slots and branch targets masked), the first differing region, diagnosis, idioms and remembered blocks that fit. `=== ir` compiles LLVM IR instead (from `look fn:X ir`, edited): codegen only, or ir=opt through the -O3 pipeline. A full match records the source by itself', sections: ['source', 'variant', 'ir'] },
  say: { args: '[<claim>] then one claim per line', about: 'record claims: `<ref> [predicate] <value> [~guess|likely|confirmed] [<- evidence refs]`; a bare word is a name, "quoted" a purpose, :T a type; `ok <ref> …` accepts a proposed name' },
  write: { args: '<ref> struct|ksy|schema|page|tour|idiom|header', about: 'store a long form from `=== body`: a C++ struct (checked against the binary with clang), a Kaitai spec (compiled and tested), a JSON schema, a page with [[ref]] links, a tour, an idiom (`=== pattern` asm lines + `=== body` source), a project header', sections: ['body', 'pattern'] },
  ask: { args: '<ref> <question> | user [yes|text|approve] <question> | tools <title>', about: 'open a question on a reference (answer it with `say q:N answers …`), ask the user, or ask for better tools' },
  todo: { args: '[scope ref]', about: 'next work ranked by value: code it unlocks, matched lookalikes, remembered blocks, open questions and claimed tasks' },
  team: { args: 'claim <ref> [min] [note] | release <ref> | tell @agent <msg> | task … | (nothing: who does what)', about: 'coordination between agents' },
  help: { args: '[verb|lens|kind|sql]', about: 'the full description of anything' },
};

/** Lenses by kind of reference: name → what it shows. */
export const LENSES = {
  fn: { kit: 'attach a kit for your sandbox (node mdt.mjs): the target instructions, headers and best source; `look fn:A kit fn:B unit:C` takes several', card: 'summary, state, calls, fields, claims, questions, lookalikes', code: 'disassembly (calls named, strings spelled out) and our best source', cfg: 'basic blocks and branches', calls: 'callees as a tree (depth n)', callers: 'callers as a tree', flow: 'how a command is reached from here', diff: 'our saved source compiled and diffed again', similar: 'twins, lookalikes, common blocks and remembered blocks', permuted: 'the best rewrite the harness found between rounds', ir: 'LLVM IR of our source after -O3 (`raw`: before any pass), values named; edit it and `check fn:X` with `=== ir`', frame: 'stack frame of ours vs the original: size, saved registers, every slot and its uses', layout: 'basic blocks of the original in order matched to ours; moved blocks starred', passes: 'the function after an LLVM pass (`look fn:X passes <pass name>`; no name lists them)', draft: 'a first C++ draft from the facts (signature, fields, calls)', history: 'claims, scores and visits' },
  type: { card: 'size, bases, vtable, fields known, sends, layout', fields: 'every field: offset, size, inferred type, name and source', bytes: 'the layout as bytes, 8 per row, coloured by field in the app', fieldmap: 'busiest offsets × the methods that touch them', vtable: 'slots in order with their owners', family: 'subclasses × slots: who overrides what', users: 'functions that use it (with at +off: one field)', header: 'a header from the facts, or the written struct', objc: 'the exact @interface (Objective-C)', history: 'claims and visits' },
  unit: { kit: 'attach a kit with all its functions for your sandbox (node mdt.mjs)', card: 'family, size, progress, classes, commands', functions: 'its functions in source order', deps: 'files it calls and that call it', doc: 'a full markdown document', progress: 'per-function state', history: 'claims and visits' },
  cmd: { card: 'code, size, sender, fields, spec', bytes: 'the byte diagram', senders: 'who sends it', flow: 'caller chain to each sender' },
  msg: { card: 'parser and payload', bytes: 'payload reads', handlers: 'parser and its slot' },
  asset: { card: 'path, size, kind, on device', tree: 'JSON or msgpack as a tree', bytes: 'hex (at +off, n rows; ksy=<name> parses)', text: 'text lines', strings: 'printable strings', fetch: 'download every match of a regex' },
  tab: { card: 'records, fields, readers', rows: 'records (where <key>=<value>)', links: 'what points at it' },
  sys: { card: 'order, file, reads, writes', order: 'every system in update order', access: 'components read and written' },
  comp: { card: 'fields, systems, persistence', access: 'systems that read or write it' },
  fx: { card: 'parameters, passes' }, pass: { card: 'order, targets, technique' },
  str: { card: 'text and users' }, data: { card: 'section, initial bytes, users' },
  term: { card: 'meaning and where it appears' }, page: { card: 'the page' }, tour: { card: 'the stops' }, idiom: { card: 'pattern and source' },
  q: { card: 'the question and its answer' }, round: { card: 'commands, outputs and claims of one round' }, agent: { card: 'what it is doing' }, task: { card: 'the task' },
  lib: { card: 'version, source, match rate', fetch: 'download its pinned source' }, image: { card: 'how it was built', use: 'switch every lens to it' },
};

