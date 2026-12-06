import protobuf from 'protobufjs/light.js';
import schema from './proto.gen.json' with { type: 'json' };

export const root = protobuf.Root.fromJSON(schema);
export const T = n => root.lookupType(n);
// Longs come back as decimal strings so ids survive JSON, IndexedDB and the structured clone.
export const enc = (name, obj) => { const t = T(name); const m = t.fromObject(obj); return t.encode(m).finish(); };
export const dec = (name, bytes) => { const t = T(name); return t.toObject(t.decode(bytes), { longs: String, enums: Number, defaults: true, arrays: true }); };
export const decBytes = (name, bytes) => { const t = T(name); return t.toObject(t.decode(bytes), { longs: String, enums: Number, defaults: true, arrays: true }); };
