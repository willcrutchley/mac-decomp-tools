// Arena page integration, ported from LearnHarness for Arena (same selectors and send strategy).

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

/** Our own UI (shadow hosts) is never treated as Arena's. */
export const isOurs = (el) => !!el?.closest?.('[data-dc-host]');

export function visible(el) {
  if (!el?.isConnected || el.closest('[hidden],[aria-hidden="true"]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}
const usable = (el) => visible(el) || !!el?.closest?.('[data-dc-owned]');

const EDITOR_SEL = [
  'form .tiptap.ProseMirror[contenteditable="true"]',
  '.tiptap.ProseMirror[contenteditable="true"]',
  '.ProseMirror[contenteditable="true"]',
  '[contenteditable="true"][role="textbox"]',
  'form textarea:not([readonly]):not([disabled])',
  'textarea:not([readonly]):not([disabled])',
].join(',');

// the message box, remembered for a moment: one scan asks for it several times
let edMemo = null, edAt = 0;
export function findEditor() {
  const now = performance.now();
  if (now - edAt < 400 && (edMemo === null || edMemo.isConnected)) return edMemo;
  edAt = now; return (edMemo = findEditorNow());
}
function findEditorNow() {
  const all = [...document.querySelectorAll(EDITOR_SEL)].filter((e) => usable(e) && !isOurs(e) && !e.closest('[role="dialog"],.grecaptcha-badge'));
  if (!all.length) return null;
  const pm = all.filter((e) => e.classList.contains('ProseMirror'));
  const list = pm.length ? pm : all;
  list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  return list[0];
}

const isTextarea = (el) => el?.tagName === 'TEXTAREA' || el?.tagName === 'INPUT';
export function readEditor(el) {
  if (!el) return '';
  if (isTextarea(el)) return el.value;
  return (el.innerText || el.textContent || '').replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/** Arena sometimes swaps the composer for a "Was this task successful?" prompt. */
const keepWorkingButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Keep working' && visible(b) && !isOurs(b)) || null;
export function composerBlocked() {
  return keepWorkingButton() ? 'Arena is asking “Was this task successful?” in place of its message box. Tap Keep working (or answer it), then try again.' : null;
}
export async function clearBlocker(timeout = 5000) {
  const b = keepWorkingButton();
  if (!b) return true;
  b.click();
  const t = Date.now();
  while (Date.now() - t < timeout) {
    await sleep(120);
    if (!keepWorkingButton() && findEditor()) return true;
  }
  return !keepWorkingButton();
}

export const arenaMode = () => document.querySelector('button[aria-label="Mode"]')?.textContent.trim() || null;
/**
 * On a new chat, switch Arena's Mode selector (Chat / Agent) to Agent. It is a Radix select: open it with pointer
 * events and pick the option; the hidden native <select> is the fallback. Resolves true once it reads Agent.
 */
export async function ensureAgentMode(timeout = 8000) {
  const t0 = Date.now();
  const isAgent = () => /^agent/i.test(arenaMode() || '');
  while (Date.now() - t0 < timeout) {
    if (isAgent()) return true;
    const btn = document.querySelector('button[aria-label="Mode"]');
    if (btn) {
      const ev = (type, C = PointerEvent) => btn.dispatchEvent(new C(type, { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0 }));
      try { ev('pointerdown'); ev('mousedown', MouseEvent); ev('pointerup'); ev('mouseup', MouseEvent); ev('click', MouseEvent); } catch {}
      await sleep(400);
      const opt = [...document.querySelectorAll('[role="option"]')].find((o) => /^\s*agent/i.test(o.textContent || ''));
      if (opt) {
        for (const type of ['pointerdown', 'pointerup', 'click']) { try { opt.dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0 })); } catch {} }
        await sleep(400);
        if (isAgent()) return true;
      }
      const sel = btn.parentElement?.querySelector('select') || document.querySelector('select option[value="work"]')?.parentElement;
      if (sel && !isAgent()) {
        try { const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(sel, 'work'); sel.dispatchEvent(new Event('change', { bubbles: true })); } catch {}
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await sleep(400);
      }
    }
    await sleep(500);
  }
  return isAgent();
}

// A page-world script talks to Arena's TipTap editor instance (not reachable from the content world).
const BRIDGE = `(() => {
  if (window.__dcBridge) return; window.__dcBridge = 1;
  document.addEventListener('dc-bridge-set', (e) => {
    let d = {}, ok = false, err = '', how = '';
    try {
      d = JSON.parse(e.detail);
      const els = [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].filter((x) => x.editor && (x.getBoundingClientRect().height > 0 || x.closest('[data-dc-owned]')));
      els.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      const ed = els[0] && els[0].editor;
      if (!ed) throw new Error('no TipTap editor on the page');
      if (d.markdown && ed.markdown && typeof ed.markdown.parse === 'function') {
        const doc = ed.markdown.parse(String(d.text));
        if (doc && doc.type === 'doc') { ed.chain().setContent(doc, { emitUpdate: true }).focus('end').run(); how = 'tiptap-markdown'; ok = true; }
      }
      if (ok) throw null;
      const blocks = String(d.text).split(/\\n{2,}/);
      const withBreaks = { type: 'doc', content: blocks.map((b) => ({ type: 'paragraph', content: b.split('\\n').flatMap((ln, i) => [].concat(i ? [{ type: 'hardBreak' }] : [], ln ? [{ type: 'text', text: ln }] : [])) })) };
      const perLine = { type: 'doc', content: String(d.text).split('\\n').map((ln) => ({ type: 'paragraph', content: ln ? [{ type: 'text', text: ln }] : [] })) };
      try { ed.chain().setContent(withBreaks, { emitUpdate: true }).focus('end').run(); how = 'tiptap'; }
      catch (x) { ed.chain().setContent(perLine, { emitUpdate: true }).focus('end').run(); how = 'tiptap-lines'; }
      ok = true;
    } catch (x) { if (x !== null) err = String((x && x.message) || x); }
    document.dispatchEvent(new CustomEvent('dc-bridge-result', { detail: JSON.stringify({ id: d.id, ok, err, how }) }));
  });
})();`;
let bridgeInstalled = false;
function installBridge() {
  if (bridgeInstalled) return;
  bridgeInstalled = true;
  try {
    const s = document.createElement('script');
    s.textContent = BRIDGE;
    (document.head || document.documentElement).append(s);
    s.remove();
  } catch {}
}
function bridgeSet(text, markdown) {
  installBridge();
  return new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const onResult = (e) => {
      let d;
      try { d = JSON.parse(e.detail); } catch { return; }
      if (d.id !== id) return;
      document.removeEventListener('dc-bridge-result', onResult);
      clearTimeout(timer);
      resolve(d);
    };
    const timer = setTimeout(() => { document.removeEventListener('dc-bridge-result', onResult); resolve({ ok: false, err: 'bridge timeout' }); }, Math.min(12000, 1500 + String(text).length / 8));
    document.addEventListener('dc-bridge-result', onResult);
    document.dispatchEvent(new CustomEvent('dc-bridge-set', { detail: JSON.stringify({ id, text, markdown: !!markdown }) }));
  });
}

function selectAll(el) {
  el.focus({ preventScroll: true });
  if (isTextarea(el)) { el.setSelectionRange(0, el.value.length); return; }
  const r = document.createRange();
  r.selectNodeContents(el);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}
const squash = (s) => String(s).replace(/\s+/g, '');
const alnum = (s) => String(s).replace(/[^\p{L}\p{N}]+/gu, '');
function editorHas(el, text, loose) {
  const have = squash(readEditor(el)), want = squash(text);
  if (!want) return !have;
  if (loose) {
    const h = alnum(have), w = alnum(want);
    return h.includes(w.slice(0, 40)) && h.includes(w.slice(-40)) && h.length >= w.length * 0.85;
  }
  return have.includes(want.slice(0, 60)) && have.includes(want.slice(-60)) && have.length >= want.length * 0.9 && have.length <= want.length * 1.15 + 20;
}
function codeOnlyMatch(el, text) {
  const have = alnum(readEditor(el)), want = alnum(text);
  if (el.querySelectorAll(':scope > pre').length === 1 && el.children.length <= 2 && !/^\s*```/.test(text)) return false;
  return have.includes(want.slice(-30)) && have.length >= want.length * 0.6;
}
const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function pasteInto(el, text) {
  if (typeof DataTransfer !== 'function' || typeof ClipboardEvent !== 'function') return false;
  selectAll(el);
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  const html = text.split(/\n{2,}/).map((p) => `<p>${p.split('\n').map(esc).join('<br>')}</p>`).join('');
  dt.setData('text/html', `<meta charset="utf-8"><div data-pm-slice="0 0 []">${html}</div>`);
  const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: dt });
  if (!ev.clipboardData) try { Object.defineProperty(ev, 'clipboardData', { value: dt }); } catch {}
  el.dispatchEvent(ev);
  return true;
}

export let lastWriteMethod = '';
export async function writeEditor(el, text, method = 'auto', { markdown = false } = {}) {
  if (!el) return false;
  if (isTextarea(el)) {
    el.focus({ preventScroll: true });
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    await frames(2);
    lastWriteMethod = 'textarea';
    return editorHas(el, text);
  }
  const methods = method === 'auto' ? (markdown ? ['editor', 'editor-plain'] : ['editor', 'paste', 'type']) : [method];
  for (const m of methods) {
    if (m === 'editor' || m === 'editor-plain') {
      const r = await bridgeSet(text, m === 'editor' && markdown);
      if (!r.ok) continue;
      await frames(3);
      const md = r.how === 'tiptap-markdown';
      if (editorHas(el, text, md) || (md && codeOnlyMatch(el, text))) { lastWriteMethod = md ? 'editor (markdown)' : 'editor'; return true; }
      continue;
    }
    if (m === 'paste') pasteInto(el, text);
    else { selectAll(el); document.execCommand('delete', false); document.execCommand('insertText', false, text); }
    await frames(3);
    if (editorHas(el, text)) { lastWriteMethod = m; return true; }
  }
  return false;
}

const label = (b) => [b.getAttribute('aria-label'), b.getAttribute('title'), b.getAttribute('data-testid'), b.textContent].filter(Boolean).join(' ').replace(/[_-]+/g, ' ').trim();
const isStop = (b) => /^stop\b/i.test(b.getAttribute('aria-label') || '') || /\bstop (generat|respond|response|stream)/i.test(label(b));
/** Click Arena's stop button on the open chat, if a reply is being written. True when it was clicked. */
export function stopGeneration() {
  const b = [...document.querySelectorAll('[data-perf-target="send"],button[aria-label],button')].find((x) => isStop(x) && usable(x) && !isOurs(x) && !x.disabled);
  if (b) { b.click(); return true; }
  return false;
}

export function composerBox(editor = findEditor()) {
  if (!editor) return null;
  const f = editor.closest('form') || editor.closest('[data-perf-target="composer"]');
  if (f) return f;
  for (let p = editor.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.querySelector('button[aria-label="Mode"],button[aria-label^="Add files"],[data-perf-target="model_picker"]')) return p;
  }
  return null;
}

export function findSendButton(editor) {
  const box = composerBox(editor);
  const ok = (b) => usable(b) && !isStop(b) && !isOurs(b) && !/rerun|retry|regenerat/i.test(label(b));
  const perf = [...document.querySelectorAll('[data-perf-target="send"]')].filter(ok).find((b) => box && box.contains(b));
  if (perf) return perf;
  if (box) {
    const b = [...box.querySelectorAll('button,[role="button"]')].find((x) => ok(x) && /\b(send|submit)\b/i.test(label(x)));
    if (b) return b;
  }
  let p = editor;
  for (let i = 0; i < 7 && p && (p = p.parentElement); i++) {
    const b = [...p.querySelectorAll('button,[role="button"]')].filter((x) => usable(x) && !isOurs(x)).find((x) => /\b(send|submit)\b/i.test(label(x)) && !isStop(x) && !/rerun|retry/i.test(label(x)));
    if (b) return b;
    if (p.tagName === 'FORM') break;
  }
  return null;
}

/** True while the model is generating (a Stop button is showing). */
export function isBusy() {
  const box = composerBox();
  if (box && [...box.querySelectorAll('button,[role="button"]')].some((b) => isStop(b) && usable(b))) return true;
  if ([...document.querySelectorAll('[data-perf-target="send"]')].some((b) => isStop(b) && usable(b))) return true;
  return [...document.querySelectorAll('button[aria-label]')].some((b) => !isOurs(b) && isStop(b) && visible(b));
}

const disabled = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
export const markdownComposer = () => /^\/agent(\/|$)/.test(chatPath()) || /agent/i.test(arenaMode() || '');

/** Attach files to Arena's composer through its own file input (they reach an agent's sandbox in /home/user/uploads).
 *  files: [{name, type, text}]. Waits until each file's name shows in the composer (the upload has started). */
export async function attachFiles(files) {
  const box = composerBox(); const scope = box || document;
  const input = [...scope.querySelectorAll('input[type="file"]'), ...document.querySelectorAll('input[type="file"]')].find((i) => !isOurs(i) && (!i.accept || /json|text\/plain/.test(i.accept)));
  if (!input) return { ok: false, reason: 'no file input in the message box' };
  try {
    const dt = new DataTransfer(); for (const f of files) dt.items.add(new File([f.text], f.name, { type: f.type || 'application/json' }));
    input.files = dt.files; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch (e) { return { ok: false, reason: 'the browser refused: ' + e.message }; }
  const shown = () => files.every((f) => (box || document.body).innerText.includes(f.name.replace(/\.json$/, '')));
  for (let i = 0; i < 80; i++) { if (shown()) { await sleep(800); return { ok: true }; } await sleep(250); }
  return { ok: true, reason: 'attached (not seen in the composer yet)' };
}

/** Put text in Arena's composer and (optionally) press Send. */
export async function sendToArena(text, { autoSend = true, method = 'auto' } = {}) {
  await dismissTaskPrompt(); // the task-feedback prompt can block the composer
  const ed = findEditor();
  if (!ed) return { ok: false, sent: false, reason: composerBlocked() ? 'blocked' : 'no-editor', message: composerBlocked() };
  if (isBusy()) {
    for (let i = 0; i < 40 && isBusy(); i++) await sleep(250);
    if (isBusy()) return { ok: false, sent: false, reason: 'busy', message: 'The model is still replying. Wait for it to finish (or tap Stop), then try again.' };
  }
  if (!(await writeEditor(ed, text, method, { markdown: markdownComposer() }))) return { ok: false, sent: false, reason: 'write-failed' };
  if (!autoSend) return { ok: true, sent: false, reason: 'manual' };
  await sleep(600); // let Arena's own state catch up with the editor before Send reads it
  if (!editorHas(ed, text, markdownComposer()) && !(markdownComposer() && codeOnlyMatch(ed, text))) return { ok: false, sent: false, reason: 'text vanished before send' };
  let btn = null;
  for (let i = 0; i < 25 && !((btn = findSendButton(ed)) && !disabled(btn)); i++) await sleep(80);
  if (btn && !disabled(btn)) btn.click();
  else ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    const e2 = findEditor();
    if (!e2 || squash(readEditor(e2)).length < squash(text).length * 0.3 || isBusy()) return { ok: true, sent: true };
  }
  return { ok: true, sent: false, reason: btn ? 'send-not-confirmed' : 'no-send-button' };
}

/** Outermost <pre> for nested code-block wrappers. */
const outerPre = (pre) => { let o = pre; for (let p = pre.parentElement?.closest('pre'); p; p = p.parentElement?.closest('pre')) o = p; return o; };

/** True for elements in a user's own message (code there is never executed). */
export function inUserMessage(el) {
  if (el.closest('.bg-surface-raised,[data-user-message-layout]')) return true;
  // The message container decides when there is one: Arena marks every message with data-chat-message-id and
  // user messages with data-user-message-layout inside it. (A collapsible "thinking" toggle in the AI's reply
  // must not make its blocks look like the user's.)
  const msg = el.closest('[data-chat-message-id],[data-agent-transcript-message]');
  if (msg) return !!msg.querySelector('[data-user-message-layout]') || msg.matches('[data-user-message-layout]');
  let n = 0;
  for (let p = el.parentElement; p && n < 12 && !p.matches('[data-perf-target="transcript"],[data-agent-transcript-message],main,body'); p = p.parentElement, n++) {
    for (const c of p.children) if (c.tagName === 'BUTTON' && c.hasAttribute('aria-expanded') && !c.contains(el)) return true;
  }
  return false;
}

export function codeText(pre) {
  const code = pre.querySelector('code') || pre;
  const lines = code.querySelectorAll(':scope > .line');
  return lines.length > 1 && !code.textContent.includes('\n') ? [...lines].map((l) => l.textContent).join('\n') : code.textContent;
}

export function codeLang(pre) {
  const tag = (pre.querySelector('[data-code-block]') || pre.closest('[data-code-block]'))?.querySelector(':scope > div span');
  if (tag && tag.textContent.trim()) return tag.textContent.trim().toLowerCase();
  const code = pre.querySelector('code');
  const m = /language-([\w-]+)/.exec(`${code?.className || ''} ${pre.className || ''}`);
  return m ? m[1].toLowerCase() : (pre.getAttribute('data-language') || code?.getAttribute('data-language') || '').toLowerCase();
}

const shown = (el) => { const p = el?.parentElement; return !p || p.getClientRects().length > 0; };

/**
 * Sort elements top-to-bottom, left-to-right. The transcript is in document order unless Arena lays it out
 * reversed, so: the order of the document, reversed when two elements' places on screen say it runs backwards.
 * (Measuring every element forced a layout of the whole chat on every scan.)
 */
export function sortChrono(list, get = (x) => x) {
  if (list.length < 2) return list.slice();
  const doc = list.slice().sort((a, b) => { const x = get(a), y = get(b); if (x === y) return 0; const p = x.compareDocumentPosition(y); return p & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : p & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0; });
  const ra = get(doc[0]).getBoundingClientRect(), rb = get(doc[doc.length - 1]).getBoundingClientRect();
  return ra.height && rb.height && ra.top > rb.top ? doc.reverse() : doc;
}

/** All code blocks in model replies, in order: [{el, text, lang}]. Blocks of earlier messages are read once:
 * only the newest message can still be streaming. */
const blockMemo = new WeakMap();
export function codeBlocks() {
  const ed = findEditor();
  const msgs = document.querySelectorAll(MSG_SEL); const last = msgs[msgs.length - 1] || null;
  const seen = new Set(), out = [];
  for (const pre of document.querySelectorAll('pre')) {
    if (isOurs(pre) || (ed && (ed.contains(pre) || pre.contains(ed)))) continue;
    const o = outerPre(pre);
    if (seen.has(o)) continue;
    seen.add(o);
    const m = blockMemo.get(o);
    const settled = m && last && !last.contains(o);
    if (settled) { if (m.skip) continue; out.push({ el: o, text: m.text, lang: m.lang }); continue; }
    const skip = inUserMessage(o) || !shown(o);
    const text = skip ? '' : codeText(o), lang = skip ? '' : codeLang(o);
    blockMemo.set(o, { skip, text, lang });
    if (!skip) out.push({ el: o, text, lang });
  }
  return sortChrono(out, (x) => x.el);
}

// ⟦DC · kind · s:project⟧ tags mark messages the harness sent for the user.
export const MARKER_RE = /(?:⟦|\\?\[)?\s*DC\s*·\s*([^⟧\]\n]*?)\s*·\s*s:([a-z0-9_-]{4,})\s*(?:⟧|\\?\]|$)?/i;
export function parseMarker(text) {
  const s = String(text || '');
  const m = MARKER_RE.exec(s.slice(0, 700)) || (s.length > 700 ? MARKER_RE.exec(s.slice(-700)) : null);
  return m ? { kind: m[1].replace(/\s+/g, ' ').trim(), id: m[2] } : null;
}
const hasMarker = (el) => !!parseMarker((el.textContent || '').replace(/[​ ]/g, ' '));

/** How many results messages for this project are in the transcript (used to confirm a send went through). */
export function resultBubbleCount(projectId) {
  let n = 0;
  for (const b of markerBubbles()) { const m = parseMarker((b.textContent || '').replace(/[\u200b\u00a0]/g, ' ')); if (m && /results/i.test(m.kind) && (!projectId || m.id === projectId)) n++; }
  return n;
}

/** User bubbles that carry a DC marker (to fold them). */
export function markerBubbles(root = document.body) {
  const out = new Set();
  const ed = findEditor();
  const ok = (el) => el && !isOurs(el) && !(ed && (ed.contains(el) || el.contains(ed)));
  for (const s of root.querySelectorAll('.bg-surface-raised, [data-user-message-layout], [data-user-message-body-row]')) {
    const b = s.matches('.bg-surface-raised') ? s : s.querySelector('.bg-surface-raised') || s.querySelector('.prose');
    if (b && ok(b) && !b.parentElement?.closest('.bg-surface-raised') && !b.closest('button,header') && hasMarker(b)) out.add(b);
  }
  const transcript = document.querySelector('[data-perf-target="transcript"]');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/⟦DC|\[DC/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  for (let n; (n = walker.nextNode());) {
    let el = n.parentElement;
    if (!ok(el) || el.closest('pre,code,textarea,[contenteditable="true"],button,a,header,[role="menu"],[aria-haspopup]') || (transcript && !transcript.contains(el)) || [...out].some((b) => b.contains(el))) continue;
    for (let i = 0; i < 4 && el && !hasMarker(el); i++) el = el.parentElement;
    if (!el || !hasMarker(el)) continue;
    let top = el;
    for (let i = 0; i < 6; i++) {
      const p = top.parentElement;
      if (!p || p === document.body || p.matches('main,article,[role="article"],[role="log"],[data-agent-transcript-message],[data-perf-target="transcript"]') || !hasMarker(p) || p.querySelector('button,[role="button"],pre,img,[data-dc-host],textarea')) break;
      top = p;
    }
    out.add(top);
  }
  return sortChrono([...out].filter(shown));
}

export function detectTheme() {
  const h = document.documentElement;
  if (h.classList.contains('dark') || h.dataset.theme === 'dark') return 'dark';
  if (h.classList.contains('light') || h.dataset.theme === 'light') return 'light';
  for (const el of [document.body, h]) {
    const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor || '');
    if (!m) continue;
    const [r, g, b, a] = m[1].split(/[\s,/]+/).map(Number);
    if (a === 0) continue;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45 ? 'dark' : 'light';
  }
  try { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}

export const chatPath = () => location.pathname.replace(/\/+$/, '') || '/';
export const isConversation = (p = chatPath()) => /^\/(c|agent)\/[\w-]{6,}$/.test(p);


// ---------- Arena's "Was this task successful?  Yes / No / Keep working" prompt ----------

const TASK_PROMPT = /^\s*Was this task successful\?\s*$/;
/** The prompt's container (the smallest ancestor holding the question and its buttons), or null. */
export function findTaskPrompt() {
  // from its "Keep working" button (a few hundred buttons) rather than every text node of the chat
  for (const b of document.querySelectorAll('button')) {
    if (!/^\s*keep working\s*$/i.test(b.textContent || '') || isOurs(b)) continue;
    let el = b.parentElement;
    for (let i = 0; el && i < 7; i++, el = el.parentElement) {
      if (el.querySelector('textarea, input, [contenteditable]:not([contenteditable="false"])')) break;
      if (/Was this task successful\?/.test(el.textContent || '')) return { box: el, keep: b };
    }
  }
  return null;
}
/** Arena swaps its message box for this prompt, so hiding it hides the box. Answer "Keep working" instead (never Yes/No). */
let lastKeep = 0, undoneHiding = false;
export function hideTaskPrompt() {
  // undo hiding done by earlier builds: only elements that are (or hold) the prompt (once a page)
  if (!undoneHiding) for (const el of (undoneHiding = true, document.querySelectorAll('[data-dc-hidden]'))) {
    if (/Was this task successful\?/.test(el.textContent || '') && el.querySelectorAll('button').length <= 5) { el.removeAttribute('data-dc-hidden'); el.style.removeProperty('display'); }
  }
  const p = findTaskPrompt();
  if (p?.keep && Date.now() - lastKeep > 1500) { lastKeep = Date.now(); p.keep.click(); }
  return p;
}
/** If the prompt is holding the conversation, answer "Keep working" (never Yes/No). */
export async function dismissTaskPrompt() {
  const p = findTaskPrompt();
  if (!p?.keep) return false;
  p.keep.click();
  await sleep(300);
  return true;
}

// ---- the transcript as messages (Arena gives each one a stable data-chat-message-id) ----
const MSG_SEL = '[data-agent-transcript-message],[data-chat-message-id]';
/** A cheap fingerprint of the transcript: how many messages, the newest one's id and length. */
export function transcriptSig() {
  const ms = document.querySelectorAll(MSG_SEL); const last = ms[ms.length - 1];
  return ms.length ? `${ms.length}|${last.getAttribute('data-chat-message-id') || last.id}|${(last.textContent || '').length}` : '';
}
/** The message element containing el, or null. */
export const messageOf = (el) => el?.closest?.(MSG_SEL) || null;
/** Messages in order: [{el, id, user, text}]. Empty when Arena's layout has no message ids. */
export function transcriptMessages() {
  const out = [];
  for (const el of document.querySelectorAll(MSG_SEL)) {
    if (isOurs(el) || el.parentElement?.closest(MSG_SEL)) continue;
    const id = el.getAttribute('data-chat-message-id') || el.id;
    if (!id) continue;
    const user = !!el.querySelector('[data-user-message-layout],[data-user-message-body-row]') || el.matches('[data-user-message-layout]');
    out.push({ el, id, user });
  }
  return out;
}
