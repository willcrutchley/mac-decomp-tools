// More names than the strings table gives: keys read next to the field they are stored in, identifiers in log and
// assert format strings, names carried from a serialiser to its deserialiser, and return types from register use.
const NS = /\bturbulenz::boundless::/g;
const fieldOf = (text) => { const m = /\[(r\w+|e\w+)\+0x([0-9a-f]+)\]/.exec(text); return m && !/^r[bs]p$/.test(m[1]) ? parseInt(m[2], 16) : null; };
const strOf = (i) => (i.ref?.norm?.startsWith('str:') ? i.ref.norm.slice(4) : null);
const keyLike = (s) => /^[a-z_][A-Za-z0-9_]{1,40}$/.test(s);

/**
 * Proposals for one function's class: [{off, name, why, at}]. A key string loaded just before a call (a JSON/msgpack
 * getter) whose result is stored into a field within the next few instructions names that field.
 */
export function namesFromKeys(ins, callName = (n) => n) {
  const out = [];
  for (let k = 0; k < ins.length; k++) {
    const s = strOf(ins[k]); if (!s || !keyLike(s)) continue;
    // the call that takes the key, then a store of its result into [reg+off]
    let call = -1; for (let j = k + 1; j < Math.min(ins.length, k + 6); j++) if (/^call/.test(ins[j].text)) { call = j; break; }
    if (call < 0) continue;
    const callee = callName(ins[call].ref?.norm || '') || '';
    if (!/(Get|Read|get|read|Find|find|operator\[\]|Value|Deserial|Unpack|Load|load|As|as)/.test(callee) && !/Json|msgpack|Archive|Reader|Value/.test(callee)) continue;
    for (let j = call + 1; j < Math.min(ins.length, call + 8); j++) {
      const t = ins[j].text; if (/^call/.test(t)) break;
      if (/^mov[a-z]*\s+(?:\w+ ptr )?\[/.test(t) && /, (?:[re]?ax|al|xmm0|ax)\b/.test(t)) { const off = fieldOf(t); if (off != null) { out.push({ off, name: 'm_' + s.replace(/^m_/, ''), key: s, why: `key "${s}" read by ${callee.replace(NS, '').replace(/\(.*$/, '')} and stored here`, at: ins[j].off }); break; } }
    }
  }
  return out;
}

/** Identifiers that a log or assert string names next to a field load: "m_count", "count=%d". */
export function namesFromFormats(ins) {
  const out = [];
  for (let k = 0; k < ins.length; k++) {
    const s = strOf(ins[k]); if (!s || !/%|assert|[A-Za-z_]+\s*[=:]\s*%/.test(s)) continue;
    const ids = [...s.matchAll(/\b(m_[A-Za-z]\w*|[a-z][A-Za-z0-9]+)\s*[=:]\s*%[\w.]+/g)].map((m) => m[1]);
    if (!ids.length) continue;
    // the field loads between the string and the call that formats it, in argument order
    const loads = []; for (let j = k + 1; j < Math.min(ins.length, k + 12); j++) { if (/^call/.test(ins[j].text)) break; if (/^mov/.test(ins[j].text) && /, (?:\w+ ptr )?\[/.test(ins[j].text)) { const off = fieldOf(ins[j].text); if (off != null) loads.push({ off, at: ins[j].off }); } }
    ids.forEach((id, n) => { const l = loads[n]; if (l) out.push({ off: l.off, name: id.startsWith('m_') ? id : 'm_' + id, why: `format string "${s.slice(0, 40)}" names it`, at: l.at }); });
  }
  return out;
}

/** Field offsets in the order a function first touches them (for pairing a serialiser with its deserialiser). */
export const fieldOrder = (ins, write) => { const seen = new Set(), out = []; for (const i of ins) { const off = fieldOf(i.text); if (off == null || seen.has(off)) continue; const isWrite = /^mov[a-z]*\s+(?:\w+ ptr )?\[/.test(i.text); if (write === undefined || isWrite === write) { seen.add(off); out.push(off); } } return out; };

/** Serialise/Deserialise (Pack/Unpack, Write/Read, Save/Load) pairs of one class. */
export function serialPairs(methods) {
  const pairs = []; const by = new Map(methods.map((f) => [String(f.pretty || '').replace(/\(.*$/, '').split('::').pop(), f]));
  for (const [a, b] of [['Serialise', 'Deserialise'], ['Serialize', 'Deserialize'], ['Pack', 'Unpack'], ['Write', 'Read'], ['Save', 'Load'], ['Encode', 'Decode'], ['ToJson', 'FromJson']]) if (by.has(a) && by.has(b)) pairs.push([by.get(a), by.get(b)]);
  return pairs;
}

/** The return type a function's register use implies: what it writes to rax/eax/al or xmm0 before each ret. */
export function returnTypeOf(ins) {
  const kinds = new Set();
  for (let k = 0; k < ins.length; k++) {
    if (!/^ret/.test(ins[k].text)) continue;
    let kind = 'void';
    for (let j = k - 1; j >= Math.max(0, k - 12); j--) {
      const t = ins[j].text;
      if (/^(jmp|call)\b/.test(t) && j === k - 1) { kind = null; break; }
      if (/^(?:xor|mov|movzx|lea|setn?e|set\w+|and|or|sub|add|cmov\w+)\s+(al|eax|rax|xmm0)\b/.test(t)) { const r = RegExp.$1; kind = r === 'al' || /^set/.test(t) ? 'bool' : r === 'eax' ? 'int' : r === 'rax' ? 'pointer' : 'float'; break; }
      if (/^(?:movss|movsd|cvt\w+)\s+xmm0\b/.test(t)) { kind = /sd/.test(t) ? 'double' : 'float'; break; }
      if (/^pop\b|^add rsp/.test(t)) continue;
    }
    if (kind) kinds.add(kind);
  }
  if (!kinds.size) return null;
  if (kinds.size === 1) return [...kinds][0];
  if (kinds.has('bool') && kinds.has('int')) return 'bool';
  return [...kinds].filter((k) => k !== 'void')[0] || 'void';
}
export const cxxReturn = { bool: 'bool', int: 'int', pointer: 'void*', float: 'float', double: 'double', void: 'void' };
