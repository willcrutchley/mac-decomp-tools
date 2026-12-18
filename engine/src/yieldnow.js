// Giving the page a turn: long builds call `await step()` often; it yields only when the current slice has run past
// its budget (8 ms), so a phone keeps answering taps while an index is built.
const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
let mc = null; const waiting = [];
function tick() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  // a timer, not a message: browsers let taps and frames in between timers, while a stream of messages can starve them
  return new Promise((r) => setTimeout(r, 0));
}
/** → step(): resolves at once while within budget, else after giving the page a turn. */
export function slicer(budget = 8) { let t = now(); return () => { if (now() - t < budget) return null; return tick().then(() => { t = now(); }); }; }
