// Two maps the code gives away when read the right way (found while reversing BuyingPlinthScreen):
//  * client → server commands: each Protocol::SendCommand<Name>(…) allocates the message with new[N], stores the
//    header (0x10 = COMMAND, then a one-byte command code) and packs each argument at an offset with Pack<T>;
//  * ECS update order: each system's file registers it with EntitySystems::RegisterSystem<T>(SystemId) from its
//    static initialiser; the SystemId is the slot, so sorting by it gives the order the world runs them in.
const num = (s) => Number(s);

/** One sender: {name, fn, size, header:[{off,val}], fields:[{off,type}]} or null when it isn't one. */
export function senderLayout(t, f) {
  const m = /Protocol::SendCommand(\w+)\(/.exec(f.pretty || ''); if (!m) return null;
  let ins; try { ins = t.disasm(f); } catch { return null; }
  let size = null; const header = []; const fields = []; let base = null; let lastEsi = null; let lastEdi = null;
  for (const i of ins) {
    const x = i.text; let k;
    if ((k = /^mov edi, (0x[0-9a-f]+|\d+)$/.exec(x))) { lastEdi = num(k[1]); continue; }
    if ((k = /^mov esi, (0x[0-9a-f]+|\d+)$/.exec(x))) { lastEsi = num(k[1]); continue; }
    if (/^call/.test(x)) {
      const callee = t.pretty((/call\s+(\S+)/.exec(x) || [])[1] || '') || x;
      if (size == null && /operator new\[\]|__Znam/.test(callee + x)) size = lastEdi;
      const p = /datatypes::Pack<(.+?)>\(/.exec(callee);
      if (p && lastEsi != null) fields.push({ off: lastEsi, type: p[1].replace(/^turbulenz::boundless::(datatypes::)?/, '') });
      lastEsi = null; continue;
    }
    if (!base && (k = /^mov (\w+), rax$/.exec(x)) && size != null) { base = k[1]; continue; }
    if (base && (k = /^mov (byte|word|dword) ptr \[(\w+)(?:\+(0x[0-9a-f]+|\d+))?\], (0x[0-9a-f]+|\d+)$/.exec(x)) && k[2] === base) {
      const w = { byte: 1, word: 2, dword: 4 }[k[1]]; const v = num(k[4]); const o = k[3] ? num(k[3]) : 0;
      for (let j = 0; j < w; j++) header.push({ off: o + j, val: (v >> (8 * j)) & 255 });
    }
  }
  header.sort((a, b) => a.off - b.off);
  return { name: m[1], fn: f, size, header, fields: fields.sort((a, b) => a.off - b.off) };
}

export function senders(t) {
  if (t._senders) return t._senders;
  const out = []; for (const f of t.functions) { if (!/Protocol::SendCommand\w+\(/.test(f.pretty || '')) continue; const r = senderLayout(t, f); if (r) out.push(r); }
  return (t._senders = out.sort((a, b) => a.name.localeCompare(b.name)));
}
/** The command code (second header byte) when the header starts 0x10. */
export const commandCode = (r) => (r.header[0]?.off === 0 && r.header[0].val === 0x10 && r.header[1]?.off === 1 ? r.header[1].val : null);

/** [{id, name, file}] sorted by SystemId; needs xrefs (callers). */
export function systemOrder(t, x) {
  if (t._sysorder) return t._sysorder;
  const out = [];
  for (const r of t.functions) {
    const m = /EntitySystems::RegisterSystem<turbulenz::boundless::(\w+)>::RegisterSystem\(/.exec(r.pretty || ''); if (!m) continue;
    for (const k of x.callers?.[r.name] || []) {
      const c = t.functions[k]; let d; try { d = t.disasm(c); } catch { continue; }
      for (let i = 0; i < d.length; i++) if (d[i].text.includes(r.name)) {
        let id = null; for (let j = i - 1; j >= Math.max(0, i - 6); j--) { const v = /^mov esi, (0x[0-9a-f]+|\d+)$/.exec(d[j].text); if (v) { id = num(v[1]); break; } }
        out.push({ id, name: m[1], file: (/__GLOBAL__sub_I_(.+)$/.exec(c.pretty || '') || [])[1] || c.pretty });
      }
    }
  }
  return (t._sysorder = out.sort((a, b) => (a.id ?? 1e9) - (b.id ?? 1e9)));
}
