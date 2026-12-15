// Calls, texts and RxNT portal messages: reading RingRx and the portal, marking read, snoozes and spam.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { activity, app, attention, checklist, comms, d10, diag, ipcMain, notify, pid, ringrx, runPart, rxnt, send, showWindow, store, syncStatus, watcher } = $;
  // ---------- Calls & texts (RingRx) ----------
  async function syncComms(force) {
    const st = comms.status();
    if (!force && st.at && Date.now() - new Date(st.at) < 4 * 60000) return { skipped: 'checked recently' };
    send('sync', syncStatus());
    const r = await comms.sync(pid());
    if (r && r.ok) setTimeout(retryRingrxReads, 1000);
    if (r && r.fresh) {
      comms.handleReplies(r.fresh, (ev) => watcher.addEvents(ev));
      // Replies up to the start of this read are processed and saved: the last check before a send only needs to look
      // at what came after (3.9.7: this was set when the list arrived, before the STOPs were handled).
      if (r.textsOk && r.readStart) try { store.inbound.set({ ...store.inbound.get(), stopCheckedAt: new Date(r.readStart).toISOString() }); } catch {}
      let n = 0; for (const m of r.fresh) n += checklist.resolveFollowUps(pid(), m.phone, m.at);
      if (n) send('checklist-updated', true);
    }
    send('sync', syncStatus()); send('comms-updated', true);
    if (!r) return { error: 'no answer' };
    if (r.skipped) return { skipped: 'not signed in or already running' };
    return r.ok ? { ok: true } : { error: r.error || "texts or calls didn't load" };
  }
  // Sent texts (Front Desk + RingRx app) used for "already messaged" and "review already asked" checks.
  function historyForChecks() {
    const local = store.log.all();
    const rr = (store.ringrxHistory.get().items || []).filter((m) => !m.inbound && !local.some((h) => h.phone === m.phone && Math.abs(new Date(h.at) - new Date(m.at)) < 10 * 60000))
      .map((m) => ({ at: m.at, phone: m.phone, ok: true, message: m.body, source: 'ringrx', template: 'Sent from RingRx' }));
    return [...local, ...rr].sort((a, b) => new Date(b.at) - new Date(a.at));
  }
  ipcMain.handle('comms:sync', async () => { const o = await runPart('comms', 'manual'); return o.kind === 'verified'; });
  ipcMain.handle('comms:texts', (_e, days) => comms.textThreads(days || 30));
  ipcMain.handle('comms:calls', (_e, days) => comms.callList(days || 30));
  ipcMain.handle('comms:thread', (_e, phone) => comms.thread(phone));
  ipcMain.handle('comms:seen', (_e, phone) => { const ph = String(phone || '').replace(/\D/g, '').slice(-10); comms.markSeen(ph); send('sync', syncStatus()); ringrxRead(comms.unreadRingrxTexts(ph)); return true; });
  // Read in the app → read in RingRx (in the background; if RingRx refuses, the app still shows it read).
  // Ones that don't go through (offline, RingRx busy) wait in a small list and are retried after each sync and restart.
  function ringrxRead(ids) {
    const id = pid(); if (!id || !ids || !ids.length) return;
    const cb = store.callbacks.get(); cb.rrPending = [...new Set([...(cb.rrPending || []), ...ids.map(String)])].slice(-5000); store.callbacks.set(cb);
    ringrx.markRead(id, ids).then((done) => {
      // Confirmed ones leave the list; the rest move to the back so one stubborn id can't block the others.
      const c2 = store.callbacks.get(), left = (c2.rrPending || []).filter((x) => !done.includes(x)), failed = new Set(ids.map(String).filter((x) => !done.includes(x)));
      c2.rrPending = [...left.filter((x) => !failed.has(x)), ...left.filter((x) => failed.has(x))]; store.callbacks.set(c2);
      if (done.length) { comms.setRingrxRead(done); send('sync', syncStatus()); }
      if (done.length < ids.length) activity.add('RingRx', 'mark-read', { waiting: ids.length - done.length }, false);
    }).catch(() => {});
  }
  function retryRingrxReads() { const p = store.callbacks.get().rrPending || []; if (p.length) ringrxRead(p.slice(0, 50)); }
  // RxNT portal messages (sidebar chat): read-only, alert on new patient messages.
  let portal = { at: null, error: null, me: null, conversations: [] };
  const portalNow = () => portal;   // read by the sync status
  // Speed: the last portal read is kept (encrypted, on this computer) so after a restart the list shows at once
  // instead of blank until RxNT answers.
  function loadPortalFile() { try { const v = store.raw.readSecure('portal.bin', null); if (v && Array.isArray(v.conversations) && (!portal.at || (v.at && v.at > portal.at))) portal = { ...v, error: null }; } catch {} }
  app.whenReady().then(loadPortalFile);
  const savePortal = () => { try { store.raw.writeSecure('portal.bin', { at: portal.at, me: portal.me, conversations: portal.conversations, seeded: portal.seeded }); } catch {} };
  async function refreshPortal() {
    const id = pid(); if (!id || !store.settings.get().rxntConnected?.[id]) return { skipped: 'RxNT not connected' };
    const gen = $.runGen.portal || 0;   // a read that timed out (or was replaced by a newer one) must not write over newer data
    try {
      const r = await rxnt.readMessages(id);
      if (gen !== ($.runGen.portal || 0)) return { skipped: 'superseded by a newer read' };
      // A failed read keeps what we knew (it's not an empty inbox) and says so.
      if (r.error) { portal = { ...portal, error: r.error, failedAt: new Date().toISOString() }; return portal; }
      const before = new Map(portal.conversations.map((c) => [c.id, c.at])), seeded = portal.seeded;
      // An incomplete read (more pages than RxNT gave) keeps conversations it didn't return, and says so (3.9.8).
      const convs = r.incomplete ? [...r.conversations, ...portal.conversations.filter((c) => !r.conversations.some((x) => x.id === c.id))] : r.conversations;
      portal = { at: new Date().toISOString(), error: null, me: r.me, conversations: convs, seeded: true, incomplete: !!r.incomplete };
      if (seeded) {   // after the first successful read, anything new or updated that needs a reply alerts (even if the inbox was empty before)
        const fresh = r.conversations.filter((c) => c.needsReply && c.unread && before.get(c.id) !== c.at);
      if (fresh.length) watcher.addEvents(fresh.map((c) => ({ kind: 'portal', text: `RxNT portal message from ${c.title}` })));
      }
      savePortal(); send('comms-updated', true); send('sync', syncStatus());
    } catch (e) { portal = { ...portal, error: 'failed', failedAt: new Date().toISOString() }; }
    return portal;
  }
  ipcMain.handle('portal:list', () => ({ ...portal, conversations: portal.conversations.map((c) => ({ ...c, done: comms.doneSince('p:' + c.id, c.at) })) }));
  ipcMain.handle('portal:done', (_e, id) => { comms.markDone('p', String(id)); return true; });
  ipcMain.handle('portal:thread', async (_e, id) => { try { return await rxnt.msgThread(pid(), String(id)); } catch (e) { return { error: "Couldn't open this conversation." }; } });
  ipcMain.handle('portal:send', async (_e, id, text) => {
    let r; try { r = await rxnt.msgSend(pid(), String(id), String(text || '').slice(0, 4000)); } catch (e) { r = { error: "Couldn't reach RxNT. It wasn't sent." }; }
    diag('portal', r.ok ? 'reply sent' : 'reply not sent', { status: r.status, shape: r.shape });   // never the text
    if (r.ok) { activity.add('RxNT', 'portal-reply', {}); comms.markDone('p', String(id)); setTimeout(() => runPart('portal', 'after reply').catch(() => {}), 1500); }
    return r;
  });
  ipcMain.handle('portal:refresh', async () => { const o = await runPart('portal', 'manual'); return o.kind === 'verified'; });
  ipcMain.handle('comms:laterCounts', () => comms.laterCounts());
  ipcMain.handle('comms:snooze', (_e, key, until) => { comms.snooze(String(key), Number(until)); return true; });
  ipcMain.handle('comms:snoozes', () => comms.snoozes());
  ipcMain.handle('comms:woke', () => comms.woke());
  // Every minute: anything snoozed whose time came back gets a pop-up (no names) and a "Back from Later" tag on Today.
  setInterval(() => { try {
    const n = comms.snoozeTick(); if (!n) return;
    diag('snooze', 'back from later', { n });
    notify(n === 1 ? 'Back from Later' : `${n} items back from Later`, 'Something you postponed is due now. Open Today to see it.', () => { showWindow(); send('nav', 'today'); });
    send('comms-updated'); send('back-from-later', n); attention();
  } catch {} }, 60000);
  ipcMain.handle('comms:ignore', (_e, phone, on) => { comms.ignore(String(phone || '').replace(/\D/g, '').slice(-10), on !== false); send('sync', syncStatus()); return true; });
  ipcMain.handle('comms:done', (_e, kind, phone, through) => { comms.markDone(kind, phone, through); try { const p = Object.values(store.patients.all()).find((x) => x.phone === String(phone).replace(/\D/g, '').slice(-10)); activity.add(kind === 'c' ? 'RingRx' : 'RingRx', kind === 'c' ? 'call-done' : 'text-done', { who_contact: p ? `${p.first || ''} ${p.last || ''}`.trim() : phone }); } catch {} send('sync', syncStatus()); return true; });
  ipcMain.handle('comms:spam', (_e, phone, on, force) => { const p = d10(phone); comms.markSpam(p, on !== false, !!force); activity.add('RingRx', on !== false ? 'marked-spam' : 'not-spam', { number: p }); send('sync', syncStatus()); send('comms-updated', true); return true; });
  ipcMain.handle('comms:spamList', () => comms.spamList());
  return { historyForChecks, ringrxRead, portalNow, syncComms, refreshPortal, loadPortalFile };
};
