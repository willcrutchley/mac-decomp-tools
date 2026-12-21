import { abbrev, COMPACT_TOOLS } from './compact.js';
import { VERBS } from './wb/verbdefs.js';
// The model drives local tools with fenced ```dc blocks; results come back as a tagged message.

/** The tools behind the verbs (lenses of `look`, filters of `find`); the agent never names these. */
export const INTERNAL_TOOLS = {
  info: { args: '', about: 'binary facts, compiler, project progress' },
  image: { args: '[name] [opt=-Os] [lang=objective-c]', about: 'the app\'s binaries loaded on the device (game dylib, launcher executable, …) and how each was built; a name switches every tool to that binary (`image main` goes back); opt=/lang= change the active image\'s build settings' },
  find: { args: '<regex|name|0xaddr>', about: 'search functions (demangled names); shows address, size and status' },
  classes: { args: '[pattern]', about: 'search classes (recovered from vtables, RTTI, constructors and method names)' },
  class: { args: '<name> [header]', about: 'one class: bases, derived classes, vtable slots, inferred field offsets, methods, and a header skeleton' },
  objc: { args: '[name|regex]', about: 'Objective-C classes, categories and protocols defined in the binary; a name gives its exact @interface (ivars with offsets, properties, protocols, method types) and each method\'s status' },
  atlas: { args: '[family|file]', about: 'every source file family (Screens, GUI, World, …) with files, functions, size and matched count; a family or part of a file name lists its files by size' },
  deps: { args: '<file.cpp|function>', about: 'a file story: family, size, purpose (from the store), its functions in source order with sizes, and the files it calls into and that call it, with call counts' },
  calltree: { args: '<function> [depth=3] [up]', about: 'callees as a tree (functions of other files are leaves; commands sent are marked), or callers with `up`; says when the root is only reached through a vtable' },
  flow: { args: '<CommandName|function>', about: 'how a client command is reached: the caller chain from the entry point to each sender, then each sender\'s calls into other files and the SEND, in code order with offsets' },
  hot: { args: '[pattern] [n=25]', about: 'game functions with the most distinct callers (library code left out); a pattern filters by name or file. Documenting these first makes the most code readable' },
  similar: { args: '<function>', about: 'functions with identical code (twins) and lookalikes by shape (registers and offsets ignored), matched ones marked, plus the common blocks it shares with many functions' },
  fieldtypes: { args: '<Class>', about: 'field types read from the prototypes of the functions each field is passed to (votes = call sites), embedded objects, and sizes implied by runs of the same embedded type' },
  vtables: { args: '<BaseClass>', about: 'a matrix of the direct subclasses × vtable slots: who overrides which slot (O), inherits (·) or leaves it pure (P), with each slot\'s name and override count. Shows the methods a new subclass must define' },
  fieldmap: { args: '<Class> [n=30]', about: 'the busiest field offsets × the methods that touch them, with size, reads, writes and known names: a method\'s working set and a field\'s users at a glance' },
  cfg: { args: '<function>', about: 'basic blocks in address order: size, branch targets (↺ = back edge, a loop), the calls in each with commands sent marked and exception cleanup flagged. A map before reading a long disasm' },
  wire: { args: '[CommandName]', about: 'byte diagrams of client commands: header, each Pack<T> field and the bytes nothing packs (to read in the sender)' },
  mddoc: { args: '<file.cpp|Class>', about: 'a full markdown document for one source file: purpose, classes (bases, overrides, field table), functions, a mermaid call graph, mermaid sequence diagrams for each command it sends, wire layouts, dependencies and open questions. For people; exported with the docs' },
  glossary: { args: '[term]', about: 'the game\'s own vocabulary from the store (kind term): definition, category, where it appears, evidence. Add terms with `kb set term <Name>`' },
  tour: { args: '[name]', about: 'an ordered walk through a feature (files, classes, functions, flows), each stop with its state; a fresh chat can start from a tour. Add one with `kb set tour <name>` and {about, stops:[{ref, note}]}' },
  dossier: { args: '<Class>', about: 'one class in one round: bases, vtable (own slots), every field offset with which are named (from constructor strings), documented or open, names it builds in registers, its GUI layout, the commands it sends with their codes, helpers it uses, its strings and methods. Start here for any class or screen' },
  study: { args: '<function>', about: 'everything for writing one function in one round: its disassembly (calls named, inline strings spelled out), callers, its class’s documented layout, notes and source file. Use it instead of separate disasm/xrefs/type' },
  help: { args: '[tool]', about: 'the full description of a tool (the brief lists them by name)' },
  senders: { args: '[pattern]', about: 'client → server commands read from each Protocol::SendCommand*: message size, header bytes (0x10 COMMAND + one-byte code) and each Pack<T> field offset; with a pattern, who sends it' },
  systems: { args: '', about: 'ECS systems in SystemId order (the slot each RegisterSystem<T> gets in its file’s static initialiser): the update order' },
  inline: { args: '<Class> [name,name,...]', about: 'names a class builds in registers that `strings` cannot see (short std::string stores): layout object and scope names, ids, keys; optional names mark which match a layout file' },
  parsers: { args: '[pattern]', about: 'for each Protocol::_parse_* function: the payload bytes it reads (offset, size) and which std::function slot it calls; the starting point for a message spec and for matching the parser' },
  threads: { args: '', about: 'every thread entry point found from std::thread / pthread_create / SetThreadName use: who starts it, what it waits on (mutex, condition variable, queue, socket, sleep), and whether it hands work back to the main run loop' },
  rendertargets: { args: '', about: 'who creates render targets (callers of CreateRenderTarget grouped by owning class), with texture and depth-buffer counts: the starting point for the passes x targets table' },
  hierarchy: { args: '<name>', about: 'the inheritance tree around a class' },
  templates: { args: '[pattern]', about: 'template families and their instantiations' },
  libs: { args: '', about: 'third-party libraries in the binary with versions, function counts and whether their source is on the device' },
  lib: { args: '<id>', about: 'version evidence, upstream source, build flags and match rate for one library' },
  libfetch: { args: '<id>', about: 'download that library\'s pinned upstream source onto the device' },
  libcheck: { args: '<id> <file> [opt=-O0]', about: 'compile one library source file with the original compiler and compare to the binary' },
  more: { args: '', about: 'the next part of an earlier output that was too long for one message (nothing is lost, it is just paged)' },
  disasm: { args: '<function> [grep <regex> [ctx=N]]', about: 'symbolised disassembly of one function (calls, strings and constants named); `grep` shows only the instructions matching a pattern (symbols match mangled or demangled, e.g. `grep Health::type`), each with the N before it (default 3) and what follows up to the next call: use it on large functions' },
  xrefs: { args: '<function|sel:name|data:global>', about: 'callers and callees; for an Objective-C method also who sends its selector; `sel:name` lists every sender and implementation of a selector; a global (`data:Health::type`, or any name that is a global) gives its section and initial bytes, and every function that writes, reads or takes its address (writers first, with the instructions before each write) (first use indexes the binary; takes a while once)' },
  strings: { args: '<regex>', about: 'C strings in the binary and the functions that use them' },
  tus: { args: '[regex]', about: 'source files (.cpp/.mm) recovered from static initialisers and paths, in link order, with their address ranges' },
  tu: { args: '<file.cpp|function>', about: 'one source file: its functions in order, the inline/template code it pulled from headers, headers named in its asserts, its build path' },
  check: { args: '[function …] [opt=-Os] [lang=c|objective-c|objective-c++] [file=<original path> line=<n>]', about: 'compile `=== source` with the original compiler and diff each function against the binary; no names = every function in the source that exists in the binary. file=/line= compile it as the original file with its first line numbered n, so __FILE__ and __LINE__ (logging, asserts) match; `#line <n>` inside the source moves later lines. Several `=== variant` sections (after or instead of `=== source`) are each compiled and scored, and the best is reported in full: use them to try 2-4 shapes of a function in one round. `search=N` hill-climbs over the source\'s {{a || b}} choices by structure when there are too many for a sweep. `=== ir` compiles LLVM IR instead (codegen only; ir=opt runs the -O3 pipeline on it first)', sections: ['source', 'variant', 'ir'] },
  irview: { args: '<function> [raw] [n=…] [grep <re>]', about: 'the LLVM IR of one function from our saved source (or `=== source`): after the -O3 pipeline (what codegen sees), or raw (as clang emits it); values and blocks named so blocks can be moved by hand', sections: ['source'] },
  ircheck: { args: '<function> [ir=opt]', about: 'compile edited IR (`=== ir`, one function or a whole module) alone and diff it: codegen only, or ir=opt through the -O3 pipeline; finds the IR the original came from before hunting for its C++', sections: ['ir'] },
  frame: { args: '<function>', about: 'the stack frame of ours against the original: frame size, saved registers, every rbp slot with its use count; a slot more or less is a temporary kept apart or merged by stack colouring', sections: ['source'] },
  layout: { args: '<function> [n=…]', about: 'the basic blocks of the original in order, each matched to ours by shape or by what it calls and reads; ours listed by original block number with moved ones starred: block placement differences at a glance', sections: ['source'] },
  afterpass: { args: '<function> [pass name]', about: 'the function after one LLVM pass (IR or machine IR: "Merge disjoint stack slots", "Branch Probability Basic Block Placement", "Greedy Register Allocator", "CodeGen Prepare" …); no name lists the passes that ran', sections: ['source'] },
  header: { args: '<name.h>', about: 'show a project header, or create/replace it with `=== content` (shared by every check)', sections: ['content'] },
  headers: { args: '', about: 'list project headers' },
  source: { args: '<function>', about: 'the best source saved so far for a function' },
  note: { args: '<function>', about: 'attach `=== text` to a function (what it is, struct layouts, open questions)', sections: ['text'] },
  status: { args: '', about: 'progress: matched / attempted / total' },
  kb: { args: '[search] | get <id> | set <kind> <name> | mv <id> <name> | rm <id> | kinds', about: 'the knowledge store: every documented entity (files, headers, types, functions, components, systems, messages, flows, formats, schemas, endpoints, passes, techniques, threads, commands, settings, GUI layouts, strings, audio events, libraries, pages) with evidence and confidence; `set` takes `=== json`, merges into an existing entry and is checked before it is saved', sections: ['json'] },
  type: { args: '[name] | set <name> | header <name>', about: 'a documented type with its layout (byte ruler), or what the binary shows for an undocumented one; `set` takes `=== json` {kind, size, bases, fields:[{off,size,type,name,note,guess}]} and checks it against the code\'s field accesses and by compiling a header with offset asserts; an array field is "type": "float[3]" (or "count": 3), and other namespaces\' types used by pointer, reference or in methods are forward-declared', sections: ['json'] },
  catalogue: { args: '', about: 'build the ECS component, system, network message and HTTP endpoint catalogues from the binary (once; your own edits are kept)' },
  ksy: { args: '[set <name> | test <name> <asset path>]', about: 'Kaitai Struct specs for the game\'s binary formats: `set` takes `=== ksy` (YAML) and must compile; `test` parses a game file with it and returns the parse tree, the bytes it covers and the first error', sections: ['ksy', 'json'] },
  vtable: { args: '<class>', about: 'virtual slots in order, which class each implementation comes from, and which derived classes override each slot' },
  xref: { args: '<Type.field | function | 0xaddr>', about: 'every function that reads or writes a field (C++ or Objective-C ivar), or callers/callees of a function' },
  doc: { args: '[page] | set <page>', about: 'prose pages linking entries with [[kind:name]]; links must resolve', sections: ['text'] },
  wish: { args: '[<title>]', about: 'record tooling that would have made your job easier (a missing tool, a better output, a check that would have caught a mistake); `=== text` for details; no title lists the wishes', sections: ['text'] },
  ask: { args: 'yes|text|approve <question>', about: 'ask the user (on their phone when set up); the answer arrives with a later result, so keep working', sections: ['text'] },
  agents: { args: '', about: 'when several agents work on this binary: who they are, their parts and what each is doing' },
  task: { args: '[list] | add <title> [@agent] [kind:name] | take <n> | done <n> [note] | release <n> | delete <n>… | assign <n> @agent', about: 'the shared plan between agents', sections: ['text'] },
  claim: { args: '[<id> [minutes] [note] | release <id>…]', about: 'hold an entry while you work on it (writing one claims it for 20 minutes); no argument lists claims' },
  tell: { args: '@agent|@all <message> (names with spaces: @Network 2 or @"Network 2")', about: 'a short note to another agent, delivered with their next results', sections: ['text'] },
  todo: { args: '', about: 'what is least documented, ranked by size and how central it is: pick work here when no task is given' },
  export: { args: '', about: 'list the files the store exports (headers, Kaitai specs, protocol YAML, Markdown pages)' },
  steam: { args: '', about: 'Steam sign-in state, the chosen app/branch/depot/manifest and how many game files are on the device' },
  assets: { args: '[regex]', about: 'the game\'s files from Steam: no argument = overview by type and folder; a regex = matching paths with sizes (✓ = already on the device)' },
  asset: { args: '<path> [info|hex <off> <len>|text <line> <n>|strings <min>|json|msgpack]', about: 'read one game file (downloads it from Steam first if needed): text, JSON, msgpack, hex dump, or strings' },
  assetfetch: { args: '<regex|code>', about: 'download every matching game file to the device (up to 400 MB per request)' },
};

/** What the agent can call: the ten verbs. */
export const TOOLS = VERBS;

export function isDcBlock(text, lang) {
  if (lang === 'dc') return true;
  return /^\s*%dc\b/.test(text || '');
}

/** Parse one ```dc block into commands: [{tool, args, sections: {name: text}, raw}] */
export function parseBlock(text, { tools = TOOLS } = {}) {
  const TOOLS_ = tools;
  const lines = String(text || '').replace(/\r/g, '').replace(/^\s*%dc[^\n]*\n?/, '').split('\n');
  const cmds = [];
  const errors = [];
  let cur = null, sect = null, buf = [];
  const flush = () => { if (cur && sect) { const v = buf.join('\n').replace(/\s+$/, ''); if (sect === 'variant') (cur.sections.variants ||= []).push(v); else cur.sections[sect] = v; } sect = null; buf = []; };
  const jsonDone = () => { const t = buf.join('\n').trim(); if (!t || !/^[\[{]/.test(t)) return false; try { JSON.parse(t); return true; } catch { return false; } };
  for (const line of lines) {
    // a line that is only "===" (or "=== end") closes the current section
    if (sect && /^===\s*(end)?\s*$/i.test(line)) { flush(); continue; }
    const m = /^===\s*([\w-]+)\s*$/.exec(line);
    if (m && !/^end$/i.test(m[1])) {
      flush();
      if (!cur) { errors.push(`Section "=== ${m[1]}" has no command before it.`); continue; }
      sect = m[1].toLowerCase();
      continue;
    }
    // `=== <first line of the body>` on the opening line (agents often write it so): open the command's usual section
    const inl = !sect && cur && /^===\s+(\S.*)$/.exec(line);
    if (inl && !/^[\w-]+\s*$/.test(inl[1])) { sect = cur.tool === 'check' ? 'source' : ['ask', 'note', 'wish'].includes(cur.tool) ? 'text' : 'body'; buf = [inl[1]]; continue; }
    if (sect) {
      // a JSON section ends when its value is complete, so more commands can follow it
      if (sect === 'json' && jsonDone() && line.trim()) { flush(); }
      else { buf.push(line); continue; }
    }
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) continue;
    const mm = /^([A-Za-z_]+)\s*(.*)$/.exec(t);
    const first = mm ? mm[1].toLowerCase() : '';
    // `say` takes one claim per line and `sql` may run over several lines, until the next verb
    if (cur && !TOOLS_[first] && cur.tool === 'say') { (cur.sections.lines ||= []).push(t); continue; }
    if (cur && !TOOLS_[first] && cur.tool === 'sql') { cur.args = (cur.args + ' ' + t).trim(); continue; }
    if (!mm) { errors.push(`Can't read "${t.slice(0, 60)}".`); continue; }
    const tool = first;
    if (!TOOLS_[tool]) { errors.push(`Unknown verb "${mm[1]}". Verbs: ${Object.keys(TOOLS_).join(', ')}. Everything else is a lens: \`look <ref> <lens>\` (\`help look\`).`); continue; }
    cur = { tool, args: mm[2].trim(), sections: {} };
    cmds.push(cur);
  }
  flush();
  return { cmds, errors };
}

export const marker = (projectId, kind) => `⟦DC · ${kind} · s:${projectId}⟧`;

/** The opening message: role, compiler facts, the verbs, references, and how to work. About 8,000 characters. */
export function brief({ projectId, info, progress, headers = [], focus = '' }) {
  return `${marker(projectId, 'start')}
# Matching decompilation of Boundless

You turn a macOS game library into C++ that compiles to **byte-identical machine code**, and record what the game is and how it works. Your \`dc\` commands run on my device against the original binary; the results come back as my next message (⟦DC · results⟧).

## The binary and the compiler
- ${info.id || 'dylib'}: x86-64 Mach-O, ${info.functions.toLocaleString('en')} functions, ${(info.textSize / 1048576).toFixed(1)} MB of code, symbols present. Game code is \`turbulenz::boundless::\` (\`tb::\` in output).
- **Apple clang 10.0.0**, \`-x objective-c++ -std=c++14 -O3 -DNDEBUG -msse3 -mssse3 -fno-threadsafe-statics -fvisibility=hidden -fvisibility-inlines-hidden -mmacosx-version-min=10.9\`, libc++: \`check\` uses exactly this (the launcher, \`image:boundless\`, is -Os).
- Bundled libraries (ImGui 1.48, OpenSSL 1.1.1b, curl, jsoncpp, libwebsockets, libpng, zlib, LZ4, LMDB, MPack, PCRE…) are already reproduced: include their real headers, never re-declare or decompile them. Wwise (\`AK::\`) is closed. Only game code counts.

## Commands
Fenced \`dc\` blocks at the END of your reply, one command per line. A body goes in \`=== name\` sections; a lone \`===\` ends one. \`help <verb|lens|kind|sql>\` gives the full description of anything.
- \`look <ref> [lens] [grep re] [at +off] [n=N]\`: a reference's card, or a lens: functions \`code cfg calls callers flow similar diff permuted history kit\`; types \`fields bytes vtable header\`; units \`functions deps doc\`; commands \`bytes senders\`. \`look more\` pages long output
- \`find <words> [kind:fn] [unit:…] [unmatched] [size:>200]\`: ranked search over names, strings, claims and data
- \`sql select …\`: read-only SQL over facts, claims and rounds (\`help sql\` lists tables)
- \`check <fn|unit> [opt=-Os]\` + \`=== source\` (or several \`=== variant\`, best shown): compile and diff: score, first differing region, diagnosis. A full match records itself
- \`say\` + one claim per line: \`<ref> [predicate] <value> [~guess|likely|confirmed] [<- evidence]\`; a bare word is a name, "quoted" a purpose, \`:T\` a type
  \`\`\`
  say
  type:BuyingPlinthScreen+0x1b0 m_world :GameWorld* ~confirmed <- fn:BuyingPlinthScreen::ValidateInteraction+0x2e
  fn:BuyingPlinthScreen::ValidateInteraction "whether the player may use this plinth"
  \`\`\`
- \`write <ref> struct|page|tour|idiom|header|ksy|schema\` + \`=== body\`: a long form (a struct is checked against the binary with clang)
- \`ask <ref>|user|tools <question>\` · \`todo [ref]\` (next work, ranked) · \`team claim|release|tell @agent\`

References: \`kind:name\` plus a position: \`fn:Class::Method\`, \`fn:0xf00530\`, \`fn:X+0x4f\`, \`type:X+0x1e0\` (field), \`type:X#7\` (vtable slot), \`unit:file.cpp\`, \`cmd:Name\`, \`asset:…\`, \`term:\`, \`page:\`, \`tour:\`, \`idiom:\`, \`q:17\`, \`lib:zlib\`. Output lines start with the reference: paste it. Offsets are hex.

## Your sandbox: iterate there, record here
Your bash tool can run the device's compiler. \`look <fn|unit> kit\` attaches a kit (the target's instructions for those functions, the project headers, the best sources so far) to the results; then, in bash:
\`curl -sLO https://raw.githubusercontent.com/willcrutchley/mac-decomp-tools/main/cli/mdt.mjs && node mdt.mjs setup && node mdt.mjs kit\`
\`node mdt.mjs check src.cpp\` scores exactly as the device does, in about a second, with sweeps; \`node mdt.mjs dis <fn>\` lists the target. For the last few percent: \`ir\` / \`check-ir\` (edit the function's LLVM IR and score it, to find the IR before the C++), \`frame\`, \`layout\`, \`passes\`, and \`check --search N\` (\`node mdt.mjs help\`). Loop and script there as much as you like within one reply (generate variants, read the first difference, adjust), then send the winner with \`check\` here: only the device records a match, and your claims go through \`say\`. Only mdt agrees with the device: any other clang (apt, pip, your own build) is a different compiler, and its scores mean nothing here. If mdt and the device disagree, your inputs differ: usually a header you edited in ./include but did not send with \`write unit:X.h header\` before the \`check\`.

## Matching
- **One source = one real .cpp**: its \`#include\`s, then its functions in address order (\`look unit:X functions\`). Headers mirror the real ones; inline and template code goes in headers. Calls to code you have not written need only a declaration.
- **Sweeps**: choices in one source compile in every combination (24, \`sweep=64\`), ranked, with each choice's effect: \`{{Position3 || Vector3f}}\` picks one; \`{{perm: a; ;; b; ;; c;}}\` tries every order of up to 5 statements; choices nest.
- **Read the asm as compiler output** before editing: \`unpcklps\`+\`movlps\` = a struct passed or returned by value; a \`movaps\` spill of a float = a vector lane; \`lea r,[rip+X]\` then \`[r]\` = X read through the GOT: default visibility, defined in another file (declare it only); \`[rip+X]\` directly = defined in this file or hidden; when a load happens = when the source reads it.
- **Unity builds** (engine_unity.cpp, core/): the original calls a std:: or inline template out of line that yours inlines = the rest of the unity also calls it, so clang never saw this call as the template's last use. Add two stand-in functions at the end of the source that call it; leave the matched function alone (check's \`unity\` diagnosis says when).
- **When it won't match**: match the easiest sibling first and carry its shape over; fix the first difference, not the score; sweep statement order and local types. Never tune by score (visibility, casts, \`volatile\`). A ceiling is a hypothesis: cite the sweep that tried the shapes. Ceilings recorded here have been wrong.

## The code standard
C++14. Real types, never byte arithmetic; unknown parts are named padding with a TODO. Names from the binary (symbols, strings, keys), else descriptive ones. No magic numbers. Comments say why. Among shapes that match, the clearest.

## How to work
1. Start from \`todo\` unless I gave a task; say in one line what you take on.
2. **Rounds are scarce** (Arena limits turns; every output stays in this chat): fire everything a stretch needs in one block, 10–25 commands; 3–5 targets a round. Read narrowly (\`grep\`, \`at\`, \`n=\`).
3. Record as you learn, in the block that found it: the store is what survives a new chat. The harness records looks, scores and matches by itself, and adds \`harness:\` lines (lookalikes, remembered blocks, types, names, others' claims): read them first.
4. \`ask user …\` reaches me on my phone; keep working meanwhile.
5. Never invent device output: \`dc\` runs on my device after your reply ends. Arena may add markdown escapes to results; read through them.

## State
${progress.matched} matched, ${progress.attempted} attempted, of ${progress.total.toLocaleString('en')} game functions. Project headers: ${headers.length ? headers.join(', ') : 'none yet'}.
${focus ? `\n## Start with\n${focus}\n` : ''}`;
}

/** Results message for a batch of executed commands. */
// Output that didn't fit in one message waits here; the `more` tool hands it out in order. Nothing is ever dropped.
export const PAGER = [];

// Outputs the chat has already seen: the same command with the same output is not sent twice (it would sit in the
// context twice for the rest of the chat). Cleared when a new chat starts.
const SEENS = new Map(); // per chat (the lead's, each agent's)
export const seenFor = (chat = 'lead') => { if (!SEENS.has(chat)) SEENS.set(chat, { map: new Map(), round: 0 }); return SEENS.get(chat); };
export const resetSeen = (chat = 'lead') => SEENS.delete(chat);
const NO_DEDUPE = new Set(['messages', 'harness', 'parse', 'check', 'say', 'write', 'ask', 'team', 'todo']);
const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + ':' + s.length; };
export function resultsMessage(projectId, results, budget = 24000, chat = 'lead') {
  const SEEN = seenFor(chat); SEEN.round++;
  const parts = results.map((r) => {
    let body = r.output || ''; if (COMPACT_TOOLS.has(r.tool)) body = abbrev(body);
    const key = `${r.tool} ${r.args || ''}`; const hh = hashOf(body);
    if (!r.error && body.length > 300 && !NO_DEDUPE.has(r.tool)) { const was = SEEN.map.get(key); if (was && was.h === hh) body = `(unchanged: same output as round ${was.round} of this chat)`; else SEEN.map.set(key, { h: hh, round: SEEN.round }); }
    return { head: `### ${r.tool}${r.args ? ' ' + abbrev(r.args) : ''}`, body, error: r.error };
  });
  const fixed = parts.reduce((n, p) => n + p.head.length + 20, 0);
  let room = Math.max(1500, budget - fixed);
  const out = [marker(projectId, 'results')];
  parts.forEach((p, i) => {
    const share = Math.floor(room / (parts.length - i));
    let body = p.error ? `Error: ${p.error}` : p.body;
    if (body.length > share) {
      let cut = body.lastIndexOf('\n', share - 80);
      if (cut < share / 2) cut = share - 80;
      const rest = body.slice(cut + 1);
      body = body.slice(0, cut) + `\n… output continues (${rest.split('\n').length} more lines). Run \`look more\` to get the next part.`;
      PAGER.push({ tool: p.head.replace(/^### /, ''), rest });
    }
    room -= body.length;
    out.push(p.head, '```', body || '(no output)', '```');
  });
  return out.join('\n');
}

/** Summary line for a folded results message in the transcript. */
export function foldSummary(text) {
  const heads = [...String(text).matchAll(/^###[ \t]+(\w+)[ \t]*([^\n]*)/gm)].map((m) => `${m[1]} ${m[2]}`.trim().slice(0, 50));
  const kind = (/⟦DC\s*·\s*([^·⟧]+)/.exec(text) || [])[1]?.trim() || 'message';
  if (kind === 'start') return 'Decomp session brief (tools and compiler)';
  if (kind === 'results') {
    // the message as Arena shows it: headings may be rendered, so find the verbs at line starts
    const verbs = [...String(text).matchAll(/^(?:#+\s*)?(look|find|sql|check|say|write|ask|todo|team|help)\b/gm)].map((m) => m[1]);
    const n = new Map(); for (const v of verbs) n.set(v, (n.get(v) || 0) + 1);
    const matched = (String(text).match(/MATCHES/g) || []).length, errs = (String(text).match(/^Error:/gm) || []).length;
    const list = [...n].map(([v, k]) => (k > 1 ? `${v} ×${k}` : v)).join(', ');
    return `Results${verbs.length ? ` · ${list}` : heads.length ? ' · ' + heads.join(' · ') : ''}${matched ? ` · ${matched} matched` : ''}${errs ? ` · ${errs} error${errs === 1 ? '' : 's'}` : ''}`;
  }
  return 'Decomp: ' + kind;
}
