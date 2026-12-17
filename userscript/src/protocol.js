import { abbrev, COMPACT_TOOLS } from './compact.js';
// The model drives local tools with fenced ```dc blocks; results come back as a tagged message.

export const TOOLS = {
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
  disasm: { args: '<function> [grep <regex> [ctx=N]]', about: 'symbolised disassembly of one function (calls, strings and constants named); `grep` shows only the instructions matching a pattern (symbols match mangled or demangled, e.g. `grep Health::type`), each with the N before it (default 3) and up to its next call: use it on large functions' },
  xrefs: { args: '<function|sel:name|data:global>', about: 'callers and callees; for an Objective-C method also who sends its selector; `sel:name` lists every sender and implementation of a selector; a global (`data:Health::type`, or any name that is a global) gives its section and initial bytes, and every function that writes, reads or takes its address (writers first, with the instructions before each write) (first use indexes the binary; takes a while once)' },
  strings: { args: '<regex>', about: 'C strings in the binary and the functions that use them' },
  tus: { args: '[regex]', about: 'source files (.cpp/.mm) recovered from static initialisers and paths, in link order, with their address ranges' },
  tu: { args: '<file.cpp|function>', about: 'one source file: its functions in order, the inline/template code it pulled from headers, headers named in its asserts, its build path' },
  check: { args: '[function …] [opt=-Os] [lang=c|objective-c|objective-c++] [file=<original path> line=<n>]', about: 'compile `=== source` with the original compiler and diff each function against the binary; no names = every function in the source that exists in the binary. file=/line= compile it as the original file with its first line numbered n, so __FILE__ and __LINE__ (logging, asserts) match; `#line <n>` inside the source moves later lines. Several `=== variant` sections (after or instead of `=== source`) are each compiled and scored, and the best is reported in full: use them to try 2-4 shapes of a function in one round', sections: ['source', 'variant'] },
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

const ALIASES = { files: 'tus', file: 'tu', search: 'find', dis: 'disasm', disassemble: 'disasm', asm: 'disasm', compile: 'check', diff: 'check', callers: 'xrefs', refs: 'xrefs', str: 'strings', progress: 'status', h: 'header' };

export function isDcBlock(text, lang) {
  if (lang === 'dc') return true;
  return /^\s*%dc\b/.test(text || '');
}

/** Parse one ```dc block into commands: [{tool, args, sections: {name: text}, raw}] */
export function parseBlock(text) {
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
    if (sect) {
      // a JSON section ends when its value is complete, so more commands can follow it
      if (sect === 'json' && jsonDone() && line.trim()) { flush(); }
      else { buf.push(line); continue; }
    }
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) continue;
    const mm = /^([A-Za-z_]+)\s*(.*)$/.exec(t);
    if (!mm) { errors.push(`Can't read "${t.slice(0, 60)}".`); continue; }
    let tool = mm[1].toLowerCase();
    tool = ALIASES[tool] || tool;
    if (!TOOLS[tool]) { errors.push(`Unknown tool "${mm[1]}". Tools: ${Object.keys(TOOLS).join(', ')}.`); continue; }
    cur = { tool, args: mm[2].trim(), sections: {} };
    cmds.push(cur);
  }
  flush();
  return { cmds, errors };
}

export const marker = (projectId, kind) => `⟦DC · ${kind} · s:${projectId}⟧`;

/** The opening message: role, compiler facts, tools, and how to work. */
export function brief({ projectId, info, progress, headers = [], focus = '' }) {
  const G = [['Start here', ['todo', 'dossier', 'study']], ['Understand', ['atlas', 'deps', 'calltree', 'flow', 'hot', 'similar', 'fieldtypes', 'vtables', 'fieldmap', 'cfg', 'wire', 'glossary', 'tour', 'mddoc']], ['Find', ['find', 'classes', 'strings', 'xrefs', 'xref', 'tus', 'tu', 'hierarchy', 'templates', 'objc', 'inline', 'senders', 'systems', 'parsers', 'threads', 'rendertargets', 'catalogue']],
    ['Read', ['disasm', 'class', 'vtable', 'type', 'source', 'info', 'image', 'status']], ['Write', ['check', 'header', 'headers', 'note', 'kb', 'ksy', 'doc']],
    ['Game files and libraries', ['steam', 'assets', 'asset', 'assetfetch', 'libs', 'lib', 'libfetch', 'libcheck']], ['Team and user', ['agents', 'task', 'claim', 'tell', 'ask', 'wish', 'export', 'more', 'help']]];
  const listed = new Set(G.flatMap((g) => g[1])); const rest = Object.keys(TOOLS).filter((k) => !listed.has(k));
  const sig = (n) => `\`${n}${TOOLS[n]?.args ? ' ' + TOOLS[n].args : ''}\``;
  const toolList = G.map(([g, ns]) => `- **${g}:** ${ns.filter((n) => TOOLS[n]).map(sig).join(', ')}`).join('\n') + (rest.length ? `\n- **Other:** ${rest.map(sig).join(', ')}` : '') +
    '\n\n`help <tool>` describes any tool. `dossier` (a class) and `study` (a function) each replace 3–4 lookups; the Understand tools map files, calls, flows and fields.';
  return `${marker(projectId, 'start')}
# Matching decompilation — you drive the tools

You are reverse engineering a macOS game library into C++ source that compiles to **byte-identical machine code** (a "matching decompilation", like the Super Mario 64 or Zelda decomp projects). Tools run on my device against the original binary; you call them and I send the results back automatically.

## The binary
- ${info.id || 'dylib'} — x86-64 Mach-O, ${info.functions.toLocaleString('en')} functions, ${(info.textSize / 1048576).toFixed(1)} MB of code, min macOS ${info.minos}, SDK ${info.sdk}.
- Symbols are present (C++ names demangle to full signatures). Game code is the Turbulenz engine (\`turbulenz::\`, mostly \`turbulenz::boundless::\`). Bundled libraries (ImGui 1.48 fork, OpenSSL 1.1.1b, jsoncpp, libwebsockets, curl 7.62, libpng 1.6.18 and more, see below) come from public source and are already reproduced; Wwise (\`AK::\`) is closed — skip it.
- Compiler, confirmed by matching: **Apple clang 10.0.0 (Xcode 10.0/10.1)**, \`-x objective-c++ -std=c++14 -O3 -DNDEBUG -msse3 -mssse3 -fno-threadsafe-statics -fvisibility=hidden -fvisibility-inlines-hidden -mmacosx-version-min=10.9\`, libc++ (Xcode 10). \`check\` compiles with exactly this.

## Calling tools
Put one or more fenced blocks with the language \`dc\` at the END of your reply. One command per line; a command that takes text is followed by \`=== section\` lines. A section runs until the next \`=== name\` line, a line that is only \`===\`, or the end of the block; a \`=== json\` section also ends where its JSON value ends. So several \`type set\`/\`kb set\` commands with JSON can share one block, but after a source, text, content or ksy section put a lone \`===\` line before the next command:

${'```'}dc
find GetBackerTierRank
disasm turbulenz::boundless::GetBackerTierRank(turbulenz::boundless::BackerTier)
${'```'}

${'```'}dc
check turbulenz::boundless::GetBackerTierRank(turbulenz::boundless::BackerTier)
=== source
#include "boundless_types.h"
namespace turbulenz { namespace boundless {
int GetBackerTierRank(BackerTier tier) { /* … */ }
} }
${'```'}

Tools (by name; the table further down says which to use for what):
${toolList}

In tool output \`tb::\` means \`turbulenz::boundless::\` and \`std::string\`, \`std::vector<T>\` are written the short way; you can type \`tb::\` in commands, but write the full namespace in C++ source. A command that returns exactly what it returned earlier in this chat shows \`(unchanged …)\` instead of the output.

Functions can be named by demangled signature, mangled name, a unique substring, or address (0x…).
**How \`dc\` runs.** \`dc\` blocks are not a tool you call from your own environment: your sandbox tools (bash, code execution, web search) cannot run them or reach my device, so never use them to run, test or probe \`dc\` (no \`echo ok\` checks). The blocks run only after your reply ENDS: write them, then end the reply. The results arrive as my next message, tagged ⟦DC · results⟧. If a reply or a tool seems to fail (\"Something went wrong\", no results), end your reply anyway; the workspace notices and sends results or a note, and nothing you did is lost. Never invent tool output. Arena's editor may add markdown escaping (\\ before * _ [ ] and &lt;) to those messages — read through it, and never copy it into your source.

## Third-party code (do not decompile by hand)
Statically linked and already reproduced from pinned upstream source: Dear ImGui (Turbulenz fork of 1.48; \`ImDrawIdx\` is \`uint32_t\`), OpenSSL 1.1.1b, libcurl 7.62.0, libpng 1.6.18, zlib 1.2.7, LZ4 1.7.5, LMDB, libjpeg 8d, libwebsockets 2.1 (fork), jsoncpp 1.8.4 (fork), MPack 0.8.2, rg_etc1, PCRE 8.36 + pcrecpp, HSLuv, libc++ instantiations; Wwise (\`AK::\`) is closed: skip it. \`find\`/\`status\` count only game code. Game code includes their public headers as Turbulenz did and \`check\` provides them (\`#include <json/json.h>\`, \`"imgui.h"\`, \`<openssl/ssl.h>\`, \`<curl/curl.h>\`, \`<libwebsockets.h>\`, \`"lmdb.h"\`, \`"mpack.h"\`, \`<png.h>\`, \`<lz4.h>\`…): **never re-declare a library type by hand**. \`mpack::Value\` is the game's own wrapper (game code to document). \`libs\`, \`lib <id>\` (versions, fork changes, flags), \`libfetch\`/\`libcheck\` when you need the real source.

**The game's files.** \`steam\`, \`assets [regex]\`, \`asset <path> [json|msgpack|hex|strings]\`, \`assetfetch <regex>\` read the Steam depot on the device (fetched on first use). Shader \`.tzfx.json\`, \`assets/archetypes/*.msgpack\` (key-interned: \`[records, nameTable]\`), GUI layout JSON (\`{templates, objects}\`; a screen's constructor passes its layout id as an inline string), strings in \`assets/archetypes/strings/\` and Wwise \`SoundbanksInfo.json\` name the fields, enums and message types you meet. If Steam isn't signed in, ask the user to open DC → Settings → Game files.

## Source files and headers: rebuild the game's real file layout
Organise everything as the game's own source tree was, because file boundaries change code generation (what is inlined, what is file-local, template instantiation points) and because a later function in the same file will need the same declarations.
- **\`tus\`** lists the game's source files recovered from the binary: clang names each file's static initialiser \`__GLOBAL__sub_I_<file>.cpp\`, and the linker lays a file's functions out contiguously in link order with that initialiser last. Build paths left in strings give the directory (\`…/native/src/engine/…\`, \`…/game/client/scripts/…\`). A file without static data has no initialiser and is folded into the next one listed.
- **\`tu <file.cpp | function>\`** shows one file: its functions in address order (roughly source order), which are defined there and which are inline or template code from headers, the headers its assert and \`__FILE__\` strings name (\`datatypedeltacontainers.h:317\` means that header has an assert at line 317), and the classes whose inline code it instantiates, which shows what it \`#include\`s.
- **One \`check\` source = one real .cpp.** Start it with the \`#include\`s that file would have had, then the functions in their address order. Functions with local (\`t\`) symbols, \`static\` functions and anonymous-namespace code belong in that same source. When you match a second function in a file, add it to the same source rather than starting a new one.
- **Headers mirror the real headers.** Name project headers after the real ones and give them their real directory where known (\`header engine/datatypedeltacontainers.h\`, \`header scripts/account.h\`). A class's header is usually named after it (\`AccountInfo\` lives in account.h). Inline/template functions that \`tu\` marks as "from a header" go in the header as \`inline\` or template definitions, not in the .cpp. Put each class in the header the evidence points to, and include headers from each other as the real tree would.
- Use every clue: assert strings (\`file.h:line\`), \`__PRETTY_FUNCTION__\` and log strings, Objective-C class names, the scopes of inline functions, and which files call into each other (\`xrefs\`).

## What not to decompile
Only the game's own functions are work. \`find\`, \`status\` and the progress count already leave out std:: (libc++ template instantiations), compiler-generated code (static initialisers, thunks, guard variables, block helpers) and the third-party libraries, and \`check\` does not score them when your source pulls them in from headers. Calls into the system (libc, libc++.dylib, Objective-C runtime, OpenGL, Cocoa) are imports: declare them, don't write them.

## The app's other binaries
The game is \`boundless.dylib\`, but the app also has a small launcher executable (\`Contents/MacOS/boundless\`, Objective-C: AppDelegate, GameWindow, SolidView) that opens the window and calls into the dylib, and Valve's \`libsteam_api.dylib\`. \`image\` lists what is loaded and switches between them. The launcher is game code too and is worth matching early: it is small and shows how the engine is started. It was built differently from the dylib: Xcode's Release default **-Os** (the dylib is -O3), which \`check\` applies automatically while the launcher is the active image. A plain Objective-C file (\`.m\`, no C++) is \`lang=objective-c\`. Valve's library is prebuilt and closed: read it to name the game's Steam calls, never decompile it.

## Objective-C
A few classes are Objective-C++ (\`objc\` lists them). Their layout is not inferred: \`objc <Class>\` prints the exact \`@interface\` from the runtime metadata, with ivar names, types, order and offsets, properties and adopted protocols. Use it as the header verbatim. In \`disasm\`, \`@selector(x)\`, \`[NSBundle class]\`, \`super(X)\` and \`@"text"\` are selector, class, super and string references, and each \`objc_msgSend\` call carries a comment such as \`; [[NSBundle mainBundle] pathForResource:ofType:]\` naming the receiver and selector (best effort; \`?\` = not tracked). Write ordinary message sends; the code is manual retain/release (no ARC) unless \`objc\` says otherwise, and \`@property\` accessors are synthesised by the compiler, so only write the ones the binary lacks. Foundation/AppKit headers come from \`#import <Foundation/Foundation.h>\`, \`<AppKit/AppKit.h>\` or \`<Cocoa/Cocoa.h>\`; they are minimal stand-ins covering what the game uses, so if a declaration is missing, add it in a project header rather than working around it.

## Classes and templates
Use \`class <name>\` before writing any method: it gives the bases (from RTTI, or inferred from constructors and vtables), the vtable slot order, field offsets seen in its methods and a header skeleton. Declare virtual functions in exactly the vtable slot order, keep base classes in order, and put shared class definitions in a \`header\` so every \`check\` uses the same layout. \`hierarchy\` shows the tree, \`templates\` lists template families: write the template once, and its instantiations follow.

## What is expected of you
You produce two things, and both must be work a team could keep and build on:
1. **Documentation of the whole game** in the knowledge store (below): every type, component, system, message, format, render pass and subsystem, each backed by evidence from the binary. This is the main output.
2. **Source code that compiles to the original machine code and reads like a well-kept modern C++ codebase.** Matching is the constraint, not the goal: among the ways to write a function that match, choose the clearest.

### The code standard
- **C++14 as Apple clang 10 accepts it** (no C++17: no \`if constexpr\`, structured bindings, \`std::optional\` or \`std::string_view\`). Use what the language gives you: \`enum class\` with named values, \`constexpr\` constants, \`nullptr\`, \`auto\` where the type is obvious, range-\`for\`, references, \`const\` correctness, \`override\`/\`final\`, \`using\` aliases, RAII and \`std::unique_ptr\`, and the standard containers the original used. Most of these change no machine code; when one does, the diff tells you, so write what matched and say why in a comment.
- **Real types, never byte arithmetic.** Fields are named members of documented types, not \`*(float*)((char*)p + 0x1c)\`. Unknown parts of a layout get explicit, named padding with a \`// TODO\` on what is unknown, never silent offsets. Use the types from the store (\`type header <name>\`), so the code and the documentation are the same thing.
- **Names that mean something.** Use the binary's own names wherever they exist (symbols, assert and log strings, \`__PRETTY_FUNCTION__\`, Objective-C metadata, JSON keys in the assets). Invent a name only when nothing names it, make it descriptive (\`longCalls\`, not \`field_14\` or \`unk1\`), and mark invented names as guesses in the store until the code confirms them.
- **No magic numbers.** \`1.0f / 60.0f\` becomes \`constexpr float kLongFrameSeconds = 1.0f / 60.0f;\`, flag bits become enum values, sizes come from \`sizeof\`.
- **Comments explain why**, not what: the intent of a function, the meaning of a field, an invariant, why an odd construct is needed to match. A function's doc comment says what it does for the game.
- **Structure like the original**: one source per real .cpp, headers mirroring the real headers, inline helpers where the code shows them inlined, small functions as the developers wrote them. No assembly, no \`goto\` unless the original control flow truly had it, no code shaped like the disassembly.

## Which tool, for what
| You want to… | Use |
|---|---|
| see what is left, when no task is given | \`todo\` |
| find code | \`find\` (functions), \`strings\`, \`xrefs\` (callers/callees), \`xrefs sel:<name>\` (Objective-C senders), \`tus\` / \`tu\` (source files) |
| start on a class or screen | \`dossier <Class>\`, then \`fieldmap\`, \`vtables <Base>\` |
| start on a function | \`study <function>\`; \`cfg\` and \`calltree\` on long ones |
| understand a file or feature | \`deps <file>\`, \`flow <Command>\`, \`hot\`, \`tour\`; \`kb set term\` for each new word |
| read code | \`disasm\` (\`grep <re>\` on big functions); \`class\`/\`vtable\`/\`hierarchy\` for C++ classes; \`objc\` for Objective-C classes |
| document a memory layout (struct, class, union, enum) | \`type set\` + \`=== json\`; \`type <name>\` shows it and what the binary says; \`xref Type.field\` lists its users |
| an engine template as a field type | \`type set\` on the template once, with \`"template"\` or \`"definition"\` |
| declare a class's methods in its generated header | \`type set\` with \`"methods": ["NetworkDevice() noexcept", "void Send(const Packet& p)"]\`; constructors and the destructor the binary defines are declared for you. Never hand-edit a generated header: the next \`type header\` overwrites it |
| document a **binary file format or network payload** | \`ksy set <name>\` + \`=== ksy\` (a Kaitai spec, required), then \`ksy test <name> <asset>\` on a real file, or on \`hex <bytes>\` you worked out from the code, or \`bin <symbol+off> <len>\` bytes read from the binary (a table in the data section; pointers to strings show as the string); \`ksy enum <name> bin <symbol+off> count=N stride=S\` writes the \`enums:\` block for a table of {value, char* name}; readers and notes with \`kb set format\` |
| document **JSON or msgpack data** (archetypes, settings, GUI) | \`kb set schema\` with a JSON Schema in \`"schema"\`; read the file with \`asset <path> json\` / \`msgpack\` first |
| document an ECS component / system | \`kb set component <name>\` (packed and persisted fields, versions) / \`kb set system <name>\` (order, thread, reads, writes) |
| document a network message, an exchange of messages, a state machine, an HTTP call | \`kb set message\` (payload = a format with its KSY), \`kb set flow\` (ordered steps), \`kb set states\` (states and transitions, e.g. the connection), \`kb set endpoint\` |
| document rendering | \`kb set pass\` (a render pass: order, targets, technique), \`kb set technique\` (a **render technique**: one \`.tzfx.json\` effect, its parameters and passes) |
| document anything else | \`kb set <kind>\` (\`kb kinds\` lists every kind with what it is for and not for: thread, command, setting, layout, string, sound…) |
| explain behaviour across entries | \`doc set <page>\` + \`=== text\` with \`[[kind:name]]\` links |
| make code that matches | \`type header <name>\` (headers from the store), then \`check\` + \`=== source\`; \`header\` for hand-written headers |
| look at the game's files | \`assets\`, \`asset <path> [hex|text|json|msgpack]\` |
| correct anything already recorded | \`kb set\` (merges), \`kb mv\`, \`kb rm\` |
| report a missing tool | \`wish <title>\` + \`=== text\` |
| a decision only the user can make | \`ask yes|text <question>\` |

Words mean one thing here: a **technique** is a rendering effect (\`.tzfx.json\`), a **pass** is a step of the frame, a **format** is a byte layout with a KSY spec, a **schema** is the structure of JSON/msgpack data, a **type** is a memory layout, a **layout** is a GUI layout file, a **message** is a network message, a **command** is a debug console command. Do not use a kind for something else because its name fits loosely.

## The knowledge store
Everything you learn goes into the store as typed entries, each backed by evidence. The user browses it in the DC workspace and exports it as headers, Kaitai specs, protocol YAML and Markdown pages.
- **Structure over prose.** A field, a message id or a packed bit width belongs in its entry; a page explains how entries work together and links them.
- **Evidence for every claim**: functions (fields such as \`handler\`, \`readers\`, \`users\`), addresses, strings, assets, a passing \`ksy test\`, a matched function. An entry without evidence shows as unverified.
- **Mark guesses** (\`"guess": true\` on a field, or say so in \`notes\`) and clear them once the code confirms.
- **Writes are checked** before they are saved: layouts against the code's field accesses and the Objective-C metadata, generated headers by compiling them with offset asserts, specs by compiling and parsing, function references against the binaries, links against the store. The reply tells you what is still open.
- **The catalogues are first estimates** built from names (\`catalogue\`: components, systems, messages, endpoints, render passes, console commands). Correct them as you learn: \`kb set <kind> <name>\` merges the fields you send (\`{"id": 12, "payload": "join_game"}\`, \`{"reads": ["Position"], "writes": ["Velocity"], "order": 40}\`); \`"remove": ["field"]\` deletes a field, \`"replace": true\` starts over, \`kb mv\` renames, \`kb rm\` deletes what is wrong, and add what the names missed. A later \`catalogue\` run never overwrites your entries.

## How to work
1. **Start from \`todo\`** unless the user gave a task, and say in one line what you are taking on.
2. **Read before writing.** \`tu\` for the file and its neighbours, \`disasm\`, \`xrefs\` and \`strings\` for context, \`asset\` for the data the code reads. Infer types from how memory is used.
3. **Record what you learn as you learn it**: a layout with \`type set\` the moment you are sure of offsets, a message or component with \`kb set\`, a format with \`ksy set\` + \`ksy test\`. Small, checked entries beat a long explanation at the end.
4. **Write the source to the code standard and \`check\` it.** Lines starting \`-\` are only in the original, \`+\` only in yours. Typical fixes: type width or signedness, member order, ternary vs if, loop shape, a helper that must be \`inline\` or out of line, argument order, \`const\` or reference vs value. When it matches, read it once more as a maintainer would and improve names and comments (they never change the machine code).
5. **Calls to functions you have not written** only need a declaration with the exact signature.
6. **Do as much work per round as you can**: every reply with a tool block is one round, rounds are the scarce resource (Arena limits chat turns per hour), and everything a tool returns stays in this chat for every later round. Treat each round as a work package, not a step:
   - **Plan, then fire it all.** Before writing a block, list everything the next stretch of work needs and put all of it in one block: 10–25 commands is normal, 3 should be rare.
   - **Take 3–5 targets per round**: \`dossier\`/\`study\` all of them, then attempt, \`check\` and \`note\`/\`save\` each in the same block.
   - **Write as you learn.** \`note\`, \`rename\`, \`save\`, \`claim\` go in the block that produced the finding; never spend a round on bookkeeping alone.
   - **Hedge in one round:** 2–4 shapes of a function in one \`check\` with \`=== variant\` sections.
   - **Read narrowly:** \`disasm … grep\` on big functions, narrow regexes, never re-run a command whose output you have.
   - **Say little between blocks:** one line on what the block is for, then the block.
   - **Use \`harness:\` lines**: the device's own analysis (twins, lookalikes, field types, rewrites tried).
   When this chat gets long the workspace moves you to a fresh one with a short handover; the store keeps everything, so record as you go.

## State
- Progress: ${progress.matched} matched, ${progress.attempted} attempted, of ${progress.total.toLocaleString('en')} functions.
- Project headers: ${headers.length ? headers.join(', ') : 'none yet'}.
${focus ? `\n## Start with\n${focus}\n` : '\nStart by asking me what to work on, or suggest a good first target (small, self-contained game functions are best).\n'}`;
}

/** Results message for a batch of executed commands. */
// Output that didn't fit in one message waits here; the `more` tool hands it out in order. Nothing is ever dropped.
export const PAGER = [];

// Outputs the chat has already seen: the same command with the same output is not sent twice (it would sit in the
// context twice for the rest of the chat). Cleared when a new chat starts.
const SEENS = new Map(); // per chat (the lead's, each agent's)
export const seenFor = (chat = 'lead') => { if (!SEENS.has(chat)) SEENS.set(chat, { map: new Map(), round: 0 }); return SEENS.get(chat); };
export const resetSeen = (chat = 'lead') => SEENS.delete(chat);
const NO_DEDUPE = new Set(['more', 'messages', 'parse', 'check', 'status', 'agents', 'task', 'claim', 'tell', 'ask', 'wish']);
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
      body = body.slice(0, cut) + `\n… output continues (${rest.split('\n').length} more lines). Run \`more\` to get the next part.`;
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
  if (kind === 'results') return 'Tool results: ' + (heads.join(' · ') || '—');
  return 'Decomp: ' + kind;
}
