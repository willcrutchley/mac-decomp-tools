// Parser for Valve's text KeyValues (what PICS app info buffers contain). Duplicate keys: last wins.
export function parseKV(text) {
  let i = 0;
  const n = text.length;
  function ws() {
    for (;;) {
      while (i < n && text.charCodeAt(i) <= 32) i++;
      if (text[i] === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; } else break;
    }
  }
  function str() {
    ws();
    if (text[i] === '"') {
      i++; let s = '';
      while (i < n && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < n) {
          i++; const c = text[i];
          s += c === 'n' ? '\n' : c === 't' ? '\t' : c === '\\' ? '\\' : c === '"' ? '"' : '\\' + c;
        } else s += text[i];
        i++;
      }
      i++; return s;
    }
    const st = i; while (i < n && text.charCodeAt(i) > 32 && text[i] !== '{' && text[i] !== '}') i++;
    return text.slice(st, i);
  }
  function obj() {
    const o = {};
    for (;;) {
      ws();
      if (i >= n || text[i] === '}') { i++; return o; }
      const k = str();
      ws();
      if (text[i] === '{') { i++; o[k] = obj(); } else o[k] = str();
    }
  }
  const out = {};
  for (;;) {
    ws();
    if (i >= n) break;
    const k = str(); ws();
    if (text[i] === '{') { i++; out[k] = obj(); } else out[k] = str();
  }
  return out;
}
