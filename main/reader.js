// RxNT reading: one shared hidden RxNT window with a job queue, and loading a day's schedule (with the saved copy for a fast start).
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { app, attended, cxOrMissed, diag, ipcMain, isMac, pid, rxnt, rxntSignedOut, rxtasks, send, setRxntFlag, store, userOut, ymd } = $;
  // ---------- One shared RxNT reader window, with a queue so jobs never collide ----------
  const rx = { win: null, pid: null, high: [], low: [], busy: false };
  function reader() {
    const id = pid();
    if (!rx.win || rx.win.isDestroyed() || rx.pid !== id) {
      if (rx.win && !rx.win.isDestroyed()) rx.win.destroy();
      rx.win = rxnt.openReader(id); rx.pid = id;
      // If the hidden page crashes or hangs, throw it away so the next job gets a fresh one (same saved session).
      const w = rx.win, drop = (why) => { diag('rxnt', 'reader rebuilt', { why }); if (rx.win === w) rx.win = null; if (!w.isDestroyed()) w.destroy(); };
      w.webContents.on('render-process-gone', (_e, d) => drop((d && d.reason) || 'crashed'));
      w.webContents.on('unresponsive', () => drop('unresponsive'));
    }
    return rx.win;
  }
  // Two lanes: things you click ("high") always run before background work ("low").
  function rxQueue(job, priority = 'low', owner = '') {
    const lane = priority === 'high' ? 'high' : 'low';
    return new Promise((resolve, reject) => { rx[lane].push({ job, resolve, reject, priority: lane, owner }); pump(); });
  }
  async function pump() {
    if (rx.busy) return;
    // Hold RxNT reads while someone is signing in to RxNT (3.9.5); they carry on right after.
    if (rxnt.manualActive(pid()) && (rx.high.length || rx.low.length)) { clearTimeout(rx.holdT); rx.holdT = setTimeout(pump, 2000); return; }
    const next = rx.high.shift() || rx.low.shift();
    if (!next) return;
    rx.busy = true; rx.current = next.priority; rx.owner = next.owner;
    send('rx-busy', { high: rx.high.length + (next.priority === 'high' ? 1 : 0), low: rx.low.length + (next.priority === 'low' ? 1 : 0) });
    let timer;
    const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('RxNT took too long. Retrying shortly.')), 90000); });
    try {
      const r = await Promise.race([next.job(reader()), limit]);
      // The first read after an idle close was asked to sign in: closing isn't worth that, so it stops for a week.
      if (rx.reopened) { rx.reopened = false; if (r && r.needsLogin) { store.syncState.set({ idleCloseOff: Date.now() + 7 * 864e5 }); diag('rxnt', 'idle close off', { why: 'signin after it' }); } }
      next.resolve(r);
    }
    catch (e) {
      // A stuck page: throw away the hidden RxNT window so the next job starts fresh.
      if (rx.win && !rx.win.isDestroyed() && (/too long/.test(e.message) || rx.win.webContents.isCrashed())) { rx.win.destroy(); rx.win = null; }
      next.reject(e);
    }
    clearTimeout(timer);
    rx.busy = false; rx.owner = ''; rx.lastUse = Date.now();
    if (!rx.high.length && !rx.low.length) send('rx-busy', { high: 0, low: 0 });
    pump();
  }
  /* The hidden RxNT window is a whole web page kept in memory. Outside office hours, with nobody in the app and nothing
     waiting, it's closed after 3 quiet minutes (and when the computer goes to sleep); the next read opens a fresh one with the
     same saved session. Never during a read. */
  const IDLE = 3 * 60000;
  function closeIdle(why) {
    if (!rx.win || rx.win.isDestroyed() || rx.busy || rx.high.length || rx.low.length) return false;
    if (((store.syncState.get() || {}).idleCloseOff || 0) > Date.now() || rxnt.manualActive(pid())) return false;
    if (why !== 'sleep' && (Date.now() - (rx.lastUse || 0) < IDLE || !$.busyNow || $.busyNow() || ($.inUse && $.inUse()))) return false;
    if (rxnt.keepSignedIn) Promise.resolve(rxnt.keepSignedIn(pid())).catch(() => {});
    const w = rx.win; rx.win = null; rx.reopened = true; w.destroy(); return true;
  }
  const idleT = setInterval(() => { try { closeIdle('idle'); } catch {} }, 60000); if (idleT.unref) idleT.unref();
  const inFlight = {};

  // Day cache: visits + provider blocks per date, refreshed in the background.
  // Days read from RxNT. The last good copy of the coming week is kept (encrypted) so the app opens with the
  // schedule right away, marked with when it was read, while it refreshes.
  const dayCache = {};
  let dayCacheTimer = null;
  function saveDayCache() { clearTimeout(dayCacheTimer); dayCacheTimer = setTimeout(() => { try { const from = ymd(new Date(Date.now() - 864e5)), out = {}; for (const [d, v] of Object.entries(dayCache)) if (d >= from && d <= addDays(ymd(new Date()), 8) && v.items) out[d] = { items: v.items, blocks: v.blocks, at: v.at }; store.raw.writeSecure('daycache.bin', out); } catch {} }, 2000); }
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d + n); return ymd(x); };
  function loadDayCacheFile() { try { const saved = store.raw.readSecure('daycache.bin', {}); const keepFrom = ymd(new Date(Date.now() - 864e5)); for (const [d, v] of Object.entries(saved || {})) if (d >= keepFrom && v && v.items && !dayCache[d]) dayCache[d] = { ...v, saved: true }; } catch {} }
  app.whenReady().then(loadDayCacheFile);
  async function loadDay(date, priority = 'low') {
    if (userOut('rxnt') || rxnt.blockedAuth(pid())) return { needsLogin: true };
    if (isMac && $.isDozing() && !$.recentMacInput()) return { error: 'waiting for wake' };
    // One read per day at a time, shared by the background and by a click. A click on a day still waiting in the slow lane
    // moves it to the front.
    const key = `${pid()}|${date}`, owner = `schedule:${date}`;
    if (inFlight[key]) { if (priority === 'high') { const i = rx.low.findIndex((x) => x.owner === owner); if (i >= 0) { const [q] = rx.low.splice(i, 1); q.priority = 'high'; rx.high.push(q); } } return inFlight[key]; }
    return (inFlight[key] = loadDayNow(date, priority).finally(() => delete inFlight[key]));
  }
  const dropSeen = {};   // date -> when a sudden drop was first seen (believed on the next read)
  async function loadDayNow(date, priority) {
    const id = pid();
    let r = await rxQueue((w) => rxnt.fetchDay(id, date, w), priority, `schedule:${date}`);
    if (r.needsLogin) { rxntSignedOut(id); return r; }
    // Check the day before it replaces what's on screen.
    if (r.items && r.date && r.date !== date) return { error: `RxNT showed ${r.date} instead of ${date}` };
    if (r.items) {
      const prev = dayCache[date];
      // Availability view didn't load: keep the visits only it had shown, so portal-confirmed visits don't vanish.
      if ((r.incomplete || []).includes('availability') && prev && prev.items) {
        const have = new Set(r.items.map((i) => String(i.appointmentId)));
        const keep = prev.items.filter((i) => !have.has(String(i.appointmentId)) && (i.seenIn || []).length === 1 && i.seenIn[0] === 'availability');
        if (keep.length) r = { ...r, items: [...r.items, ...keep].sort((a, b) => String(a.start).localeCompare(String(b.start))) };
      }
      // Compare the same sources on both sides. dayCache already includes today's EHR rows.
      if (date === ymd(new Date())) mergeEhrToday(r);
      // A day that suddenly lost most of its visits is read again before it's believed (a half-loaded page looks the same).
      // Believed only when a second read shows exactly the same visits as the first suspicious one.
      const before = prev && prev.items ? prev.items.length : 0, ids = r.items.map((i) => String(i.appointmentId)).sort().join(',');
      if (!r.closed && before >= 2 && r.items.length <= Math.floor(before / 2)) {
        const seen = dropSeen[date];
        if (!(seen && Date.now() - seen.at < 20 * 60000 && seen.ids === ids)) {
          dropSeen[date] = { at: Date.now(), ids }; diag('schedule', 'sudden drop held', { from: before, to: r.items.length, day: Math.round((new Date(date) - new Date(ymd(new Date()))) / 864e5), sched: r.items.filter((i) => !(i.seenIn || []).includes('ehr') || (i.seenIn || []).length > 1).length, ehrOnly: r.items.filter((i) => (i.seenIn || []).length === 1 && i.seenIn[0] === 'ehr').length, availOnly: r.items.filter((i) => (i.seenIn || []).length === 1 && i.seenIn[0] === 'availability').length });
          return { error: 'fewer visits than before; checking again before showing it' };
        }
      }
      delete dropSeen[date];
    }
    if (r.items) {
      markSeenHere(r.items);
      if (!userOut('rxnt')) setRxntFlag(id, true);   // a read that finishes after a sign-out doesn't sign back in
      dayCache[date] = { ...r, at: Date.now() }; saveDayCache();
      store.patients.upsert(r.items.filter((i) => i.patientId).map((i) => ({
        patientId: i.patientId, chart: i.chart, first: i.first, last: i.last, dob: i.dob, age: i.age,
        cell: i.cell, home: i.home, preferred: i.preferred, email: i.email, visitType: i.visitType,
        // A visit counts as "last visit" only once it really happened (checked in / completed); a cancelled or missed one
        // never does. Upcoming ones still set the next visit.
        ...(attended(i) ? { visitAt: i.start, seenAt: i.start } : new Date(i.start) > Date.now() && !cxOrMissed(i) ? { visitAt: i.start } : {}),
      })));
      store.syncState.set({ schedule: { at: new Date().toISOString() } });
      send('day', { date, ...dayCache[date] }); send('sync', $.syncStatus());
    }
    return r;
  }
  // Visits that happened though RxNT still says Booked: ids only (no names), kept 120 days on this computer.
  const seenMap = () => (store.syncState.get() || {}).seenHere || {};
  function keepSeen(apptId, how) {
    const id = String(apptId || ''), m = seenMap(); if (!id || !how || (m[id] && m[id].how === how)) return;
    if (m[id] && m[id].how === 'staff') return;
    const cut = Date.now() - 120 * 864e5; store.syncState.set({ seenHere: { ...Object.fromEntries(Object.entries(m).filter(([, x]) => x && x.at > cut)), [id]: { how, at: Date.now() } } });
  }
  function markSeenHere(items) {
    const notes = rxtasks.extras().unsigned || [];
    for (const i of items || []) if (i.encounter && i.encounter.signed) keepSeen(i.appointmentId, 'signed');
    const m = seenMap();
    for (const i of items || []) {
      const x = m[String(i.appointmentId)]; if (x && new Date(i.start) < new Date()) i.seenHere = x.how; else delete i.seenHere;
      // A note started for that person on that day (not signed yet) is shown, but isn't proof they came (it can be started ahead).
      i.noteOpen = !!((i.encounter && i.encounter.started && !i.encounter.signed) || notes.some((n) => n.chart && String(n.chart) === String(i.chart || '') && n.at && ymd(new Date(n.at)) === ymd(new Date(i.start))));
    }
  }
  // "Mark as Seen" (this app only; nothing is written to RxNT).
  ipcMain.handle('visit:seen', (_e, date, apptId, on) => {
    const id = String(apptId || ''), c = dayCache[date], v = c && (c.items || []).find((i) => String(i.appointmentId) === id); if (!v) return { error: 'That visit is no longer on this day.' };
    if (on) keepSeen(id, 'staff'); else { const m = { ...seenMap() }; delete m[id]; store.syncState.set({ seenHere: m }); }
    markSeenHere(c.items); saveDayCache(); diag('schedule', on ? 'marked seen' : 'unmarked seen', {}); send('day', { date, ...c });
    return { ok: true };
  });
  // Third source for today: the EHR's "Today's Appointments" (read with prescriptions). A visit any source lists
  // is real; one only the EHR has is added, so a portal-confirmed visit never looks cancelled.
  function mergeEhrToday(r) {
    const t = rxtasks.extras().today;
    if (!t || t.date !== ymd(new Date()) || Date.now() - new Date(t.at) > 30 * 60000) return;
    const have = new Map(r.items.map((i) => [String(i.appointmentId), i]));
    for (const e of t.items) {
      const x = have.get(String(e.appointmentId));
      if (x) { x.seenIn = [...new Set([...(x.seenIn || []), 'ehr'])]; if (!x.statusText && e.statusText) x.statusText = e.statusText; if (e.encounter) { x.encounter = e.encounter; keepSeen(e.appointmentId, e.encounter.signed ? 'signed' : ''); } continue; }
      const rec = Object.values(store.patients.all()).find((p) => String(p.patientId) === String(e.patientId));
      const phone = String(e.preferred || (rec && (rec.cell || rec.preferred || rec.home)) || '').replace(/\D/g, '').slice(-10);
      r.items.push({ ...e, chart: (rec && rec.chart) || '', cell: (rec && rec.cell) || '', home: (rec && rec.home) || '', phone, phoneSource: phone ? 'Preferred' : '' });
    }
    r.items.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }
  // Reading ahead (not needed for alerts): only the newest plan runs, so clicking through days doesn't pile them up.
  let plan = 0;
  async function preload(center) {
    const mine = ++plan;
    const c = center || ymd(new Date());
    const order = [0, 1, -1, 2, -2, 3, -3, 4];   // nearest days first
    for (const n of order) { if (mine !== plan) return; const d = addDays(c, n); if (!dayCache[d] || Date.now() - dayCache[d].at > 5 * 60000) await loadDay(d); }
  }
  ipcMain.handle('rxnt:day', async (_e, date, force) => {
    const c = dayCache[date];
    if (c && !force) {
      if (Date.now() - c.at > 3 * 60000) loadDay(date, 'high');   // stale: show cached, refresh quietly
      setTimeout(() => preload(date), 500);
      return { ...c, cached: true };
    }
    const r = await loadDay(date, 'high');
    setTimeout(() => preload(date), 500);
    return r.items ? { ...dayCache[date] } : r;
  });
  ipcMain.handle('rxnt:range', async (_e, from, days) => {
    const out = {};
    for (let i = 0; i < days; i++) { const d = addDays(from, i); if (dayCache[d]) out[d] = dayCache[d]; }
    // Fill gaps right away (ahead of background work); each finished day is pushed to the window.
    for (let i = 0; i < days; i++) { const d = addDays(from, i); if (!dayCache[d] || Date.now() - dayCache[d].at > 5 * 60000) loadDay(d, 'high'); }
    return out;
  });

  return { closeIdle, dayCache, rx, rxQueue, addDays, loadDay, preload, loadDayCacheFile };
};
