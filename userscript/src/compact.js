// Leaner tool output. Every character a tool returns stays in the chat's context for every later turn, so the
// read tools print names the short way: `tb::` for turbulenz::boundless::, std:: without its inline namespace,
// std::string and the default allocators spelled as people write them. Input accepts the same short forms.
// Tools whose output the model copies into source (check, source, header, type, kb) are left as they are.
export const COMPACT_TOOLS = new Set(['look', 'sql', 'check', 'find', 'class', 'classes', 'disasm', 'xrefs', 'xref', 'tu', 'tus', 'vtable', 'hierarchy', 'templates', 'strings', 'todo', 'objc', 'inline', 'senders', 'systems', 'threads', 'rendertargets', 'parsers', 'dossier', 'catalogue', 'status', 'more']);

const STR = 'std::basic_string<char, std::char_traits<char>, std::allocator<char> >';
export function abbrev(s) {
  if (!s) return s;
  let o = String(s).replace(/std::__1::/g, 'std::');
  o = o.split(STR).join('std::string');
  // std::vector<T, std::allocator<T> > → std::vector<T> (and the other single-allocator containers)
  for (let i = 0; i < 3; i++) o = o.replace(/std::(vector|deque|list|forward_list)<([^<>]+(?:<[^<>]*>)?), std::allocator<\2 ?> ?>/g, 'std::$1<$2>');
  o = o.replace(/turbulenz::boundless::/g, 'tb::');
  return o;
}
/** `tb::` in a command's arguments means turbulenz::boundless::. */
export const expandArgs = (a) => (typeof a === 'string' ? a.replace(/(^|[^\w:])tb::/g, '$1turbulenz::boundless::') : a);

const OPS = { __Znwm: 'operator new(unsigned long)', __Znam: 'operator new[](unsigned long)', __ZdlPv: 'operator delete(void*)', __ZdaPv: 'operator delete[](void*)' };
/** One disassembly line made readable: mangled call/jump targets demangled, the comment dropped when it repeats them. */
// Calls are shown as Class::method(…): the parameters only when the name is overloaded (the signature is one
// `find` away), which halves a typical disassembly.
const overloads = (t) => {
  if (t._ovl) return t._ovl; const m = new Map();
  for (const f of t.functions) { const k = (f.pretty || '').replace(/\(.*$/, ''); if (k) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(f.pretty); } }
  return (t._ovl = m);
};
export function shortCall(t, pretty) {
  const base = pretty.replace(/\(.*$/, ''); if (base === pretty) return abbrev(pretty);
  const n = overloads(t).get(base)?.size || 1; const name = abbrev(base).replace(/^tb::/, '');
  return n > 1 ? abbrev(pretty).replace(/^tb::/, '') : name + (/\(\)( const)?$/.test(pretty) ? '()' : '(…)');
}
export function disasmLine(t, text, pm) {
  // a global's mangled name in an operand: its demangled name, and the comment that repeats it goes
  if (pm) text = text.replace(/\[rip\+(_{1,3}Z\w+)\](\s*;\s*.*)?$/, (m, sym, c) => { const p = pm.get(sym); return p && p !== sym ? `[rip+${abbrev(p)}]` : m; });
  return text.replace(/^(call|jmp)\s+(_{1,3}Z\w+)(\s*;\s*(.*))?$/, (m, op, sym, _c, comment) => {
    if (OPS[sym]) return `${op} ${OPS[sym].replace(/\(.*$/, '')}`;
    const p = comment || (t.pretty && t.pretty(sym)) || null;
    return p ? `${op} ${shortCall(t, p)}` : m;
  });
}
