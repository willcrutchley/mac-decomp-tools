// `sql`: read-only SQLite (sql.js, WebAssembly, loaded on first use) over tables of facts, claims and rounds.
// The tables are rebuilt when what they show has changed. Results are capped at 30 rows.
export const SQL_VERSION = '1.13.0';
export const SQL_URLS = { js: `https://cdn.jsdelivr.net/npm/sql.js@${SQL_VERSION}/dist/sql-wasm.js`, wasm: `https://cdn.jsdelivr.net/npm/sql.js@${SQL_VERSION}/dist/sql-wasm.wasm` };
export const MAX_ROWS = 30;

/** The tables, with their columns, for `help sql` and the brief. */
export const TABLES = {
  libs: 'ref, name, version, kind, compiler, fns, reproduced, on_device, best_open  (kind: source, closed or runtime; reproduced = byte-identical, offline or on this device)',
  fns: 'ref, name, addr, size, unit, cls, status, score, lib, callers, callees  (status: matched, attempted or empty)',
  calls: 'caller, callee, n  (refs; game code and library callees)',
  fields: 'type, off, size, reads, writes, users  (offsets the code uses, per class)',
  fieldtypes: 'type, off, ctype, votes, agree  (types from call prototypes)',
  types: 'ref, name, size, base, vtable_slots, own_slots, methods, matched',
  units: 'ref, file, family, fns, matched, bytes, name  (name = file)',
  cmds: 'ref, name, code, size, sender',
  strings: 'text, fn  (strings referenced from code, one row per user)',
  claims: 'seq, subj, pred, value, conf, by, round, at, status, ev, ref, body  (ref = subj, body = value)',
  questions: 'q, subj, text, by, round, answered',
  rounds: 'n, agent, chat, at, ms, chars, cmds',
  visits: 'round, ref',
  scores: 'fn, ratio, exact, round, at',
};

/** loader() → initSqlJs (the module). sources: {name: () => rows[]} for each table; version() → a key that changes with the data. */
export function makeSql({ loader, sources, version }) {
  let SQL = null, db = null, built = null; const filled = new Set();
  /** Only the tables a query names are filled (a table nobody asks about costs nothing). */
  async function ensure(q = '') {
    if (!SQL) SQL = await loader();
    const v = version();
    if (!db || built !== v) {
      db?.close(); db = new SQL.Database(); filled.clear(); built = v;
      for (const [name, cols] of Object.entries(TABLES)) { const names = cols.split('  (')[0].split(',').map((c) => c.trim().split(' ')[0]); db.run(`CREATE TABLE ${name} (${names.map((c) => `"${c}"`).join(', ')})`); }
    }
    for (const [name, cols] of Object.entries(TABLES)) {
      if (filled.has(name) || !new RegExp(`\\b${name}\\b`, 'i').test(q)) continue; filled.add(name);
      const names = cols.split('  (')[0].split(',').map((c) => c.trim().split(' ')[0]);
      const rows = (await sources[name]?.()) || [];
      if (!rows.length) continue;
      const st = db.prepare(`INSERT INTO ${name} VALUES (${names.map(() => '?').join(', ')})`);
      db.run('BEGIN');
      for (const r of rows) st.run(names.map((c) => { const v = r[c]; return v == null ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v; }));
      db.run('COMMIT'); st.free();
      if (name === 'calls') db.run('CREATE INDEX i_calls_callee ON calls(callee)'); if (name === 'claims') db.run('CREATE INDEX i_claims_subj ON claims(subj)'); if (name === 'fields') db.run('CREATE INDEX i_fields ON fields(type, off)');
    }
    return db;
  }
  /** → {cols, rows, more} or throws. Only SELECT/WITH/EXPLAIN/PRAGMA table_info. */
  async function query(text) {
    const q = String(text || '').trim().replace(/;\s*$/, '');
    if (!/^(select|with|explain)\b/i.test(q) && !/^pragma\s+table_info/i.test(q)) throw new Error('sql is read-only: start with SELECT (or WITH). `help sql` lists the tables.');
    if (/;\s*\S/.test(q)) throw new Error('one statement per sql command.');
    const d = await ensure(q);
    const st = d.prepare(q); const cols = st.getColumnNames(); const rows = []; let more = 0;
    while (st.step()) { if (rows.length < MAX_ROWS) rows.push(st.get()); else more++; }
    st.free();
    return { cols, rows, more };
  }
  return { query, ensure };
}

/** Rows as aligned text; a column whose values are references keeps them first so a line can be pasted back. */
export function table({ cols, rows, more }) {
  if (!rows.length) return '(no rows)';
  const s = (v) => (v == null ? '' : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(3) : String(v).replace(/\s+/g, ' '));
  const w = cols.map((c, i) => Math.min(48, Math.max(c.length, ...rows.map((r) => s(r[i]).length))));
  const fit = (v, n) => (v.length > n ? v.slice(0, n - 1) + '…' : v.padEnd(n));
  const out = [cols.map((c, i) => fit(c, w[i])).join('  ').trimEnd(), ...rows.map((r) => r.map((v, i) => fit(s(v), w[i])).join('  ').trimEnd())];
  if (more) out.push(`… ${more} more rows (results stop at ${MAX_ROWS}: add WHERE or LIMIT/OFFSET)`);
  return out.join('\n');
}

/** Load sql.js in the browser: the script and the wasm, downloaded once and cached. */
export async function loadSqlJs({ fetchText, fetchBytes, cache }) {
  let js = await cache.get('sqljs-' + SQL_VERSION + '.js'); let wasm = await cache.get('sqljs-' + SQL_VERSION + '.wasm');
  if (!js) { js = await fetchText(SQL_URLS.js); await cache.set('sqljs-' + SQL_VERSION + '.js', js); }
  if (!wasm) { wasm = await fetchBytes(SQL_URLS.wasm); await cache.set('sqljs-' + SQL_VERSION + '.wasm', wasm); }
  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  const init = new Function('module', 'exports', js + '\n;return module.exports || initSqlJs;')(module, module.exports);
  const initSqlJs = typeof init === 'function' ? init : init.default || module.exports;
  return initSqlJs({ wasmBinary: wasm instanceof Uint8Array ? wasm : new Uint8Array(wasm) });
}
