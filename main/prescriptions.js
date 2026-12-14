// Prescriptions: RxNT To-Do/prescription reads, waiting alerts, the portal-message learning step, and checklist reminders.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { checklist, diag, inapp, ipcMain, notify, pid, ringrx, rxnt, rxtasks, send, session, shell, showWindow, store, watcher } = $;
  ipcMain.handle('rx:list', () => rxtasks.list());
  ipcMain.handle('rx:refresh', async () => { await $.runPart('rx', 'manual'); return rxtasks.list(); });
  // "Open in RxNT": inside the app, already signed in (the app's own RxNT session).
  const RX_URLS = { todo: 'https://app2.rxnt.com/ehrv9/dashboard', billing: 'https://app2.rxnt.com/BillingV2/#/', messages: 'https://app2.rxnt.com/dashboard/', unsigned: 'https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/encounters/unsigned' };
  const openRxntIn = (url) => { watchMsgCalls(); return inapp.open('rxnt', rxnt.partitionFor(pid()), url, $.win) || shell.openExternal(url); };
  // Learning step for "start a new portal message": while RxNT is open in the app, note which address RxNT's own page
  // calls when a message is sent, and the names of the fields it sends. Never values, never text: address + field names.
  const msgWatched = new Set();
  function watchMsgCalls() {
    const part = rxnt.partitionFor(pid()); if (msgWatched.has(part)) return; msgWatched.add(part);
    const keys = (o, pre = '', out = []) => { if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) { if (!/^[\w$-]{1,40}$/.test(k)) continue; out.push(pre + k); if (out.length < 40 && v && typeof v === 'object' && !Array.isArray(v) && pre.split('.').length < 3) keys(v, pre + k + '.', out); } return out; };
    session.fromPartition(part).webRequest.onBeforeRequest({ urls: ['https://messaging.rxnt.com/*'] }, (d, cb) => {
      try {
        if (/^(POST|PUT|PATCH)$/.test(d.method)) {
          const u = new URL(d.url), where = u.pathname.replace(/\/[0-9a-f-]{6,}(?=\/|$)/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 120);
          let fields = '';
          try { const raw = (d.uploadData || []).map((x) => (x.bytes ? x.bytes.toString('utf8') : '')).join(''); fields = keys(JSON.parse(raw)).join(',').slice(0, 300); } catch { fields = (d.uploadData || []).length ? 'not-json' : 'none'; }
          diag('rxnt', 'msg call', { method: d.method, where, fields });
        }
      } catch {}
      cb({});
    });
  }
  ipcMain.handle('rx:open', (_e, where) => openRxntIn(RX_URLS[where] || RX_URLS.todo));
  async function refreshRx() {
    if (!store.settings.get().rxntConnected?.[pid()]) return { skipped: 'RxNT not connected' };
    // Its own hidden window, so prescriptions never hold up or reset the schedule reader.
    const r = await rxtasks.refresh(() => rxnt.readPendingOnce(pid()));
    rxWaitingAlerts();
    send('sync', $.syncStatus());
    return r;
  }
  // Prescriptions are time-sensitive: once one has waited an hour during office hours, alert (once per item).
  // Texts say only how many are waiting, never a name or a drug.
  function rxWaitingAlerts() {
    if (!watcher.officeHours()) return;
    // Which ones were already alerted is saved as a one-way hash (this file isn't encrypted, so no names or drugs in it);
    // older readable keys are converted the first time through.
    const hk = (x) => require('crypto').createHash('sha256').update(x).digest('hex').slice(0, 20);
    const st = store.syncState.get(), seen = {};
    for (const [k, t] of Object.entries(st.rxAlerted || {})) seen[k.includes('|') ? hk(k) : k] = t;
    const key = (i) => hk(`${i.kind}|${i.patient}|${i.med || ''}|${i.at || ''}`);
    // A failed send counts even when RxNT only gave a number (no row with a time).
    const due = rxtasks.list().items.filter((i) => ['pending', 'refill', 'failed'].includes(i.kind) && (i.kind === 'failed' || (i.at && Date.now() - new Date(i.at) >= 36e5)));
    const fresh = due.filter((i) => !seen[key(i)]);
    if (!fresh.length) { if (Object.keys(st.rxAlerted || {}).some((k) => k.includes('|'))) store.syncState.set({ rxAlerted: seen }); return; }
    fresh.forEach((i) => { seen[key(i)] = Date.now(); });
    for (const k of Object.keys(seen)) if (Date.now() - seen[k] > 14 * 864e5) delete seen[k];
    store.syncState.set({ rxAlerted: seen });
    const c2 = fresh.filter((i) => rxtasks.needsPhysician(i));
    const text = c2.length ? `${fresh.length} prescription${fresh.length > 1 ? 's' : ''} waiting (${c2.length} Schedule II, needs Dr. Baig)` : `${fresh.length} prescription${fresh.length > 1 ? 's' : ''} waiting over an hour`;
    watcher.deliver([{ kind: 'rx', text }]);
  }
  // Checklist reminders: desktop notification, and a text if chosen. Texts never include the task wording (it may name a patient).
  setInterval(() => {
    if (!pid()) return;
    const hits = checklist.dueNow(pid()); if (!hits.length) return;
    const pref = { desk: true, text: false, ...((store.settings.get().alertPrefs || {}).task || {}) };
    for (const i of hits) {
      if (pref.desk) notify('Reminder', 'A checklist reminder is due.', () => { showWindow(); send('nav', 'today'); });
      if (pref.text) {
        const at = new Date(i.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        ringrx.alertNumber(pid()).then((to) => to && ringrx.sendSms(pid(), to, `Ruhwell Front Desk: a checklist reminder is due (${at}).`)).catch(() => {});
      }
    }
    send('checklist-updated', true);
  }, 30000);
  return { refreshRx, openRxntIn, RX_URLS };
};
