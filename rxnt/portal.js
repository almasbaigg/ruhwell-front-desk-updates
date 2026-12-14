// RxNT: Patient portal messages (the Messaging sidebar).
// Split out of rxnt-reader.js in 3.9.9 (no change in behaviour). h is what it shares with rxnt-reader.js.
const { session } = require('electron');
module.exports = function (h) {
  const partitionFor = (...a) => h.partitionFor(...a);
  const makeWindow = (...a) => h.makeWindow(...a);
  const sleep = (...a) => h.sleep(...a);

  /* ---------- RxNT patient portal messages (the Messaging sidebar) ----------
     RxNT's sidebar chat runs on messaging.rxnt.com. Opening any RxNT page signs that in with the same login,
     after which its conversation list can be read. Read-only: replies happen in RxNT. */
  const MSG = 'https://messaging.rxnt.com/';
  async function msgGet(pid, pathname) {
    const r = await session.fromPartition(partitionFor(pid)).fetch(MSG + pathname, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(45000) })   // never hang the portal read;
    if (r.status !== 200) return null;
    const t = await r.text();
    try { return JSON.parse(t); } catch { return null; }   // a sign-in page instead of data
  }
  const strip = (h) => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
  const msgSeen = {};
  async function readMessages(pid) {
    let me = await msgGet(pid, 'api/users/me');
    if (!me) {   // not signed in to messaging yet: open RxNT's dashboard once so it signs in
      const win = makeWindow(pid, false);
      try { await win.loadURL('https://app2.rxnt.com/dashboard/').catch(() => {}); for (let i = 0; i < 12 && !me; i++) { await sleep(1500); me = await msgGet(pid, 'api/users/me'); } }
      finally { if (!win.isDestroyed()) win.destroy(); }
    }
    if (!me) return { error: 'unavailable' };
    // A failed list read is "couldn't read", never an empty inbox.
    const raw = await msgGet(pid, 'api/conversations');
    const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.data) ? raw.data : null;
    if (!list) return { error: 'unavailable' };
    const out = [], recent = Date.now() - 60 * 864e5;
    // 3.9.8: all unread or recent conversations are read, however far down the list; only old, read ones past the first 300
    // are left out. If RxNT says there are more pages, the result is marked incomplete (what was known is kept).
    const convs = list.filter((x) => !x.is_room), keepAll = (c, i) => i < 300 || !c.is_read || new Date(c.last_message_at) >= recent;
    const more = !!(raw && !Array.isArray(raw) && ((raw.links && raw.links.next) || raw.next_page_url || (raw.meta && raw.meta.last_page > (raw.meta.current_page || 1))));
    for (const c of convs.filter(keepAll)) {
      const fromPatient = !/^You:/i.test(c.excerpt || '');
      // Read, older conversations are listed without opening them (saves dozens of requests).
      if (c.is_read && new Date(c.last_message_at) < recent) { out.push({ id: c.id, title: c.title || 'Patient', unread: false, needsReply: false, at: c.last_message_at, excerpt: String(c.excerpt || '').replace(/^You:\s*/i, '') }); continue; }
      const item = { id: c.id, title: c.title || 'Patient', unread: !c.is_read, needsReply: fromPatient, at: c.last_message_at, excerpt: String(c.excerpt || '').replace(/^You:\s*/i, '') };
      // Speed: a conversation whose last message hasn't changed since the last read isn't opened again.
      const seen = msgSeen[c.id];
      if (fromPatient && seen && seen.stamp === c.last_message_at) { Object.assign(item, seen.got); out.push(item); continue; }
      if (fromPatient) {
        const m = await msgGet(pid, `api/conversations/${c.id}/messages`);
        const msgs = (m && m.data) || [];
        const last = msgs.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).pop();
        if (last) { item.excerpt = strip(last.html).slice(0, 300); item.at = last.created_at; item.needsReply = last.created_by_id !== me.id; }
        if (m && m.data) msgSeen[c.id] = { stamp: c.last_message_at, got: { excerpt: item.excerpt, at: item.at, needsReply: item.needsReply } };
      }
      out.push(item);
    }
    return { me: { id: me.id, name: (me.profile && me.profile.name) || '' }, conversations: out, incomplete: more };
  }

  /* RxNT Portal Messages (Maria's idea, Almas approved in-app replies Dec 2). Reading a thread uses the same messaging
     API as the inbox read. Sending is the second RxNT write the app may do (after fax upload), only after the person
     reviews and confirms. After sending, the thread is read again and the reply must be there; otherwise it says it
     didn't go (never guesses). Statuses are logged, never message text. */
  async function msgThread(pid, id) {
    const me = await msgGet(pid, 'api/users/me'); if (!me) return { error: 'RxNT messaging is signed out. Sign in to RxNT and try again.' };
    const m = await msgGet(pid, `api/conversations/${encodeURIComponent(id)}/messages`);
    if (!m || !Array.isArray(m.data)) return { error: "Couldn't open this conversation." };
    const msgs = m.data.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map((x) => ({ id: x.id, mine: x.created_by_id === me.id, text: strip(x.html || x.body || x.text || ''), at: x.created_at, by: (x.created_by && (x.created_by.name || (x.created_by.profile && x.created_by.profile.name))) || '' }));
    return { messages: msgs };
  }
  async function msgSend(pid, id, text) {
    const body = String(text || '').trim(); if (!body) return { error: 'Write a reply first.' };
    const before = await msgThread(pid, id); if (before.error) return before;
    const ses = session.fromPartition(partitionFor(pid));
    let xsrf = ''; try { const ck = await ses.cookies.get({ url: MSG }); const t = ck.find((c) => /xsrf|csrf/i.test(c.name)); if (t) xsrf = decodeURIComponent(t.value); } catch {}
    const html = body.split(/\n/).map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>');
    let status = 0, shape = '';
    try {
      const r = await ses.fetch(`${MSG}api/conversations/${encodeURIComponent(id)}/messages`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(xsrf ? { 'X-XSRF-TOKEN': xsrf, 'X-CSRF-TOKEN': xsrf } : {}) }, body: JSON.stringify({ html, body, text: body }), cache: 'no-store', signal: AbortSignal.timeout(30000) });
      status = r.status; try { const j = await r.json(); shape = Object.keys(j || {}).slice(0, 8).join(','); } catch {}
    } catch (e) { status = 0; }
    // It counts as sent only when the thread now has this reply from us.
    for (let i = 0; i < 3; i++) {
      await sleep(1500);
      const after = await msgThread(pid, id);
      if (!after.error && after.messages.some((x) => x.mine && !before.messages.some((b) => b.id === x.id) && x.text.replace(/\s+/g, ' ').trim() === body.replace(/\s+/g, ' ').trim())) return { ok: true, status, messages: after.messages };
    }
    // RxNT said no (a 4xx): not sent. Anything else (no answer, a 2xx/5xx and the thread didn't show it yet): it may
    // have gone, so it's "not confirmed" and the app won't offer a plain retry.
    if (status >= 400 && status < 500) return { error: "RxNT didn't take the reply. It wasn't sent.", status, shape };
    return { uncertain: true, error: "RxNT didn't confirm the reply yet. Check the conversation before sending again.", status, shape };
  }

  return { msgThread, msgSend, readMessages };
};
