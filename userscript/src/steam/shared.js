// Values shared between the script's copies on different sites (Arena and steamcommunity.com): userscript-manager storage.
/* global GM */
const has = () => typeof GM !== 'undefined' && GM.getValue && GM.setValue;
export async function sharedGet(k) {
  try { if (has()) { const v = await GM.getValue(k); return v == null ? null : (typeof v === 'string' ? JSON.parse(v) : v); } } catch (e) { console.warn('[DC] shared get', e); }
  return null;
}
export async function sharedSet(k, v) {
  if (!has()) throw new Error('This userscript manager does not give the script shared storage (GM.setValue)');
  await GM.setValue(k, JSON.stringify(v));
}
export const BRIDGE_KEY = 'dc-steam-bridge';
export const BRIDGE_AUTH = 'dc-steam-cm-auth';
