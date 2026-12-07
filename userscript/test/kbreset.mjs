import { KB, memoryBackend } from '../src/kb/store.js';
const kb = new KB(memoryBackend()); await kb.load();
await kb.put({ kind: 'file', name: 'a.cpp', data: { functions: 3 }, evidence: [{ type: 'fn', ref: 'x' }] }, { by: 'import' });
await kb.put({ kind: 'message', name: 'HANDSHAKE', data: { direction: 'both' }, evidence: [{ type: 'fn', ref: 'y' }] }, { by: 'import' });
await kb.put({ kind: 'command', name: 'bind', data: { help: 'bind' }, evidence: [{ type: 'fn', ref: 'z' }] }, { by: 'import' });
await kb.put({ kind: 'command', name: 'forcing', data: { help: 'png' }, evidence: [] }, { by: 'import' });
await kb.remove('command:forcing', { by: 'import' }); // scan itself removed it
await kb.put({ kind: 'message', name: 'HANDSHAKE', data: { direction: 'both', id: 3 } }, { by: 'agent' }); // edited
await kb.remove('command:bind', { by: 'agent' }); // agent deleted an imported one
await kb.put({ kind: 'page', name: 'notes', data: { text: 'x' } }, { by: 'agent' }); // agent's own
const n = await kb.resetToBaseline();
const ok = kb.getKind('file', 'a.cpp') && kb.getKind('message', 'HANDSHAKE')?.data.id === undefined && kb.getKind('command', 'bind') && !kb.getKind('page', 'notes') && !kb.getKind('command', 'forcing') && kb.history().length === 0;
console.log(n, ok ? 'ok' : 'FAIL');
const kb2 = new KB(kb.backend); await kb2.load(); console.log('persisted', kb2.size === 3 ? 'ok' : 'FAIL ' + kb2.size);
