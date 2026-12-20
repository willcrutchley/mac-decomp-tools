// A kit: the part of the target a check needs, so a check can run where the binary is not (an agent's sandbox).
// makeKit (on the device) records, for the chosen functions, the target's instructions and every symbol lookup
// that comparing them takes; SliceTarget answers the same lookups from the kit, so Engine.check scores the same.

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? String(x) : typeof x === 'function' ? undefined : x)));
const slim = (i) => ({ off: i.off, len: i.len, text: i.text, norm: i.norm, mnemonic: i.mnemonic, ...(i.ref ? { ref: plain(i.ref) } : {}) });

/**
 * engine: an Engine with the binary loaded. fns: target function objects. probes: sources to compile while
 * recording (a matched or best source), so the lookups the compiled side makes are in the kit too.
 */
export async function makeKit(engine, fns, { probes = [], headers = {}, include = [], extra = {} } = {}) {
  const t = engine.target;
  if (t._localSlotsPending) t._resolveLocalSlots();
  const kit = { kit: 'mac-decomp', v: 1, made: new Date().toISOString(), fns: [], byName: {}, imports: [], weak: [], got: [], resolve: {}, pretty: {}, headers, include, ...extra };
  const names = new Set();
  // record every resolveAddr and name lookup while the target and the probes are disassembled
  const realResolve = t.resolveAddr.bind(t);
  const resolveRec = (a, m = 0) => { const r = realResolve(a, m); kit.resolve[`${a}:${m}`] = r ? plain(r) : null; if (r?.norm) names.add(String(r.norm).replace(/\+0x[0-9a-f]+$/, '')); return r; };
  t.resolveAddr = resolveRec;
  try {
    for (const f of fns) {
      const ins = t._disasm(f).map(slim); // uncached, so every lookup is recorded
      kit.fns.push({ name: f.name, pretty: f.pretty || null, addr: f.addr, size: f.size, aliases: f.aliases || [], ins });
      names.add(f.name);
    }
    // the compiled side: let the object look things up through a recorder
    const rec = recorder(t, names);
    for (const src of probes) { try { const c = await engine.compile(src, { headers, extra: include }); if (c.ok) for (const mf of c.obj.functions) c.obj.disasm(mf, rec); } catch {} }
  } finally { t.resolveAddr = realResolve; }
  for (const n of names) {
    const d = t.byName.get(n); if (d) kit.byName[n] = d.addr;
    if (t.importNames.has(n)) kit.imports.push(n); if (t.weakNames?.has(n)) kit.weak.push(n); if (t.gotNames?.has(n)) kit.got.push(n);
    const p = t.pretty(n); if (p) kit.pretty[n] = p;
    // a symbol's own address resolved, for references to it with no addend
    if (d && !(`${d.addr}:0` in kit.resolve)) { const r = realResolve(d.addr, 0); kit.resolve[`${d.addr}:0`] = r ? plain(r) : null; }
  }
  return kit;
}

/** A target that records the names the compiled side asks about. */
function recorder(t, names) {
  const wrapMap = (m) => ({ get: (k) => { names.add(k); return m.get(k); }, has: (k) => { names.add(k); return m.has(k); } });
  const wrapSet = (s) => ({ has: (k) => { names.add(k); return !!s?.has(k); } });
  return { fnByName: wrapMap(t.fnByName), byName: wrapMap(t.byName), importNames: wrapSet(t.importNames), weakNames: wrapSet(t.weakNames), gotNames: wrapSet(t.gotNames), resolveAddr: (a, m) => t.resolveAddr(a, m), _localSlotsPending: false, _resolveLocalSlots() {}, pretty: (n) => t.pretty(n) };
}

/** The target as far as a kit knows it: enough for Engine.check and the object's disassembly. */
export class SliceTarget {
  constructor(kit) {
    if (kit?.kit !== 'mac-decomp') throw new Error('Not a mac-decomp kit.');
    this.kit = kit;
    this.functions = kit.fns.map((f) => ({ name: f.name, pretty: f.pretty, addr: f.addr, size: f.size, aliases: f.aliases, _ins: f.ins }));
    this.fnByName = new Map(); for (const f of this.functions) { this.fnByName.set(f.name, f); for (const a of f.aliases || []) this.fnByName.set(a, f); }
    this.byName = new Map(Object.entries(kit.byName).map(([n, a]) => [n, { name: n, addr: a }]));
    this.importNames = new Set(kit.imports); this.weakNames = new Set(kit.weak); this.gotNames = new Set(kit.got);
    this._localSlotsPending = false;
  }
  _resolveLocalSlots() {}
  pretty(n) { return this.kit.pretty[n] || this.fnByName.get(n)?.pretty || null; }
  resolveAddr(a, m = 0) { const k = `${a}:${m}`; if (k in this.kit.resolve) return this.kit.resolve[k]; const k0 = `${a}:0`; return k0 in this.kit.resolve ? this.kit.resolve[k0] : null; }
  disasm(f) { return f._ins; }
  /** By address (0x…), mangled name, demangled name, or the end of one ("Class::method"). */
  resolveFunction(ref) {
    const r = String(ref).trim().replace(/^fn:/, '');
    if (/^0x[0-9a-f]+$/i.test(r)) { const a = parseInt(r, 16); const f = this.functions.find((x) => x.addr === a); if (f) return f; }
    const hit = this.fnByName.get(r) || this.functions.find((f) => f.pretty === r || f.pretty?.startsWith(r + '(') || f.pretty?.replace(/\(.*$/, '').endsWith('::' + r) || (f.pretty || '').replace(/turbulenz::boundless::/g, '').startsWith(r));
    if (!hit) throw new Error(`"${ref}" is not in this kit (it has: ${this.functions.map((f) => f.pretty?.replace(/\(.*$/, '').replace(/turbulenz::boundless::/g, '') || f.name).join(', ')}).`);
    return hit;
  }
}
