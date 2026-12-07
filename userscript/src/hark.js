// Hark (hark.fyi): status on the iPhone lock screen and in the Dynamic Island (one Live Activity), notifications,
// and questions the user answers from the notification. Everything goes through the userscript manager's request
// API, which runs outside the page, so the last update usually still lands as the page goes to sleep.
//
// The webhook address (https://hark.fyi/hooks/whk_…) is the only setting; it carries the secret.

const SYMBOL = { run: 'terminal', you: 'warning', pause: 'code', stop: 'warning', done: 'success' };
const COLOUR = { run: '#43C6AC', you: '#F2A541', pause: '#95A1AF', stop: '#F28B82', done: '#43C6AC' };

export function makeHark({ net, getUrl, store }) {
  const H = {
    lastErr: '', sent: 0, activity: null, // {id, expiresAt, state, at}
    async call(method, path, body) {
      const base = (getUrl() || '').trim().replace(/\/+$/, '');
      if (!/^https:\/\/[^/]+\/hooks\/whk_[\w-]+$/.test(base)) throw new Error('No Hark webhook set (Settings → Status on the lock screen).');
      const r = await net.request(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const text = new TextDecoder().decode(r.data || new Uint8Array());
      let j = null; try { j = JSON.parse(text); } catch {}
      if (r.status >= 300) { H.lastErr = `HTTP ${r.status}${j?.error ? ': ' + (j.error.message || j.error) : ''}`; const e = new Error('Hark ' + H.lastErr); e.status = r.status; throw e; }
      H.sent++; H.lastErr = '';
      return j || {};
    },
    /** A notification. `ask`: 'approval' | 'yes_no' | 'text' makes it a question; returns the event id. */
    async notify({ title, body, ask = null, minutes = 240, tag = '' }) {
      const j = await H.call('POST', '', { title, body: String(body).slice(0, 1500), project: 'Boundless decomp', summary: title, ...(ask ? { response: { type: ask, expiresInSeconds: Math.max(30, Math.min(86400, minutes * 60)), correlationId: tag || undefined } } : {}) });
      return j.eventId || null;
    },
    /** A question's state: {status: pending|approved|denied|yes|no|replied|expired|canceled, text}. */
    async answer(eventId) {
      const j = await H.call('GET', '/events/' + encodeURIComponent(eventId));
      const r = j.event?.response || {};
      return { status: r.status || 'pending', text: r.text ?? null, action: r.action || null };
    },
    /**
     * The Live Activity: one per device. `state`: run | you | pause | stop | done. Starts one when there is none
     * or the last expired (8 hours), otherwise updates it.
     */
    async status({ state, status, detail = null, progress = null }) {
      const body = { status: String(status).slice(0, 60), detail: detail ? String(detail).slice(0, 240) : null, progress: progress == null ? null : Math.max(0, Math.min(1, progress)), symbol: SYMBOL[state] || 'terminal', accentColor: COLOUR[state] || COLOUR.run };
      const a = H.activity || (await store.get()) || null;
      const live = a && a.id && Date.parse(a.expiresAt || 0) > Date.now() + 60e3;
      if (live) {
        try { await H.call('PATCH', '/live-activities/' + a.id, body); H.activity = { ...a, state, at: Date.now() }; await store.set(H.activity); return H.activity; }
        catch (e) { if (e.status !== 404 && e.status !== 409 && e.status !== 410) throw e; }
      }
      const j = await H.call('POST', '/live-activities', { title: 'Boundless decomp', ...body, key: 'decomp', replace: true, expiresInSeconds: 28800, staleAfterSeconds: 1800 });
      H.activity = { id: j.activityId, expiresAt: j.expiresAt || new Date(Date.now() + 28800e3).toISOString(), state, at: Date.now() };
      await store.set(H.activity);
      return H.activity;
    },
    async end(status = 'Stopped') {
      const a = H.activity || (await store.get());
      if (!a?.id) return;
      try { await H.call('POST', `/live-activities/${a.id}/end`, { status, symbol: 'success', dismissAfterSeconds: 600 }); } catch {}
      H.activity = null; await store.set(null);
    },
  };
  return H;
}
