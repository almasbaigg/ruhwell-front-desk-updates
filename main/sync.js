// Sync planner: what to read when (schedule, prescriptions, portal, texts, faxes, patients), retries, sleep/wake, and the status shown in the app.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { activity, app, backups, comms, dayCache, diag, faxes, ipcMain, isMac, mail, net, outbox, pid, powerMonitor, powerSaveBlocker, refreshRx, ringrx, rx, rxQueue, rxnt, rxntSignedOut, rxtasks, send, store, userOut, watcher, ymd } = $;
  // ---------- Sync status + patient directory sync ----------
  let patientSync = { running: false, progress: null };
  function syncStatus(oc0) {
    const st = store.syncState.get(), id = pid(), all = Object.values(store.patients.all()), oc = oc0 && typeof oc0.pending === "number" ? oc0 : outbox.counts();
    return {
      rxnt: !!store.settings.get().rxntConnected?.[id],
      ringrx: id ? ringrx.status(id).connected : false,
      patients: { ...(st.patients || {}), total: all.length, noPhone: all.filter((p) => !p.phone).length, running: patientSync.running, progress: patientSync.progress },
      schedule: st.schedule || null,
      alerts: watcher.status(),
      gmail: mail.status(),
      outbox: oc.pending, outboxEmail: oc.email, outboxText: oc.text,
      // What each part last read and whether it's reading right now (Today shows "Updated 9:42" / "Updating…").
      fresh: { schedule: (dayCache[ymd(new Date())] || {}).at || null, comms: Date.parse(store.ringrxHistory.get().at || '') || null, rx: lastOk.rx || null, gmail: lastOk.gmail || null, faxes: lastOk.faxes || null, portal: lastOk.portal || null },
      running: { ...syncRunning },
      rx: rxtasks.status(),
      needs: (() => { try { return comms.counts(); } catch { return { texts: 0, calls: 0 }; } })(),
      messages: comms.status(),
      portal: { at: $.portalNow().at, error: $.portalNow().error, waiting: $.portalNow().conversations.filter((c) => c.needsReply && !comms.doneSince('p:' + c.id, c.at)).length },
      faxUser: (() => { try { const c = faxes.savedLogin(); return c && c.u ? String(c.u) : ''; } catch { return ''; } })(),
      rxntUser: (() => { try { const u = rxnt.loginUser(pid()); if (u) return u; } catch {} const a = rxtasks.extras().account; return a && a.name ? [a.practice, `${a.name}${a.cred ? ', ' + a.cred : ''}`].filter(Boolean).join(' · ') : ''; })(),
      unsigned: rxtasks.extras().unsigned,
      locked: store.raw.lockedFiles().length > 0,
      health: Object.fromEntries(Object.keys(PLAN).filter((k) => k !== 'patients').map((k) => [k, { ok: lastOk[k] || null, failing: (fails[k] || 0) > 0 }])),
      accounts: accountHealth(),
      every: (() => { try { return Object.fromEntries(Object.keys(PLAN).map((k) => [k, normalEvery(k)])); } catch { return {}; } })(),   // minutes between checks right now, shown in Settings
      scheduleStale: scheduleStale(),
      faxes: faxes.status(),
      backup: backups.status(),
    };
  }
  async function syncPatientsNow() {
    const id = pid();
    if (patientSync.running || !id || !store.settings.get().rxntConnected?.[id]) return { skipped: patientSync.running ? 'already running' : 'RxNT not connected' };
    patientSync = { running: true, progress: { done: 0, total: 26, count: 0 } }; send('sync', syncStatus());
    const db = store.patients.all();
    const byChart = {}; Object.values(db).forEach((p) => { if (p.chart) byChart[p.chart] = p; });
    const knownCharts = new Set(Object.keys(byChart));
    const FRESH = 14 * 864e5;
    // Details are re-read every 14 days, and once for anyone whose email hasn't been looked for yet.
    const needsDetail = (row) => { const c = byChart[row.chart]; return !c || !c.detailAt || !c.emailChecked || Date.now() - c.detailAt > FRESH || (row.listedPhone && row.listedPhone !== c.listedPhone); };
    let count = 0, error = null;
    let pass = null;   // what this run has finished so far, kept even if it stops on an error
    try {
      const started = Date.now(), LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
      // Picks up where the last run stopped (a slow day can't keep skipping the later letters), and letters that
      // timed out last time are tried again first. A full pass is complete only when every letter really loaded.
      const prevState = store.syncState.get().patients || {};
      const startAt = Math.max(0, LETTERS.indexOf(prevState.cursor || 'A'));
      const doneLetters = new Set(prevState.cursor ? prevState.doneLetters || [] : []), missed = [];
      // Only letters still outstanding in this pass (missed ones first); finished letters aren't read again.
      const order = [...new Set([...(prevState.missed || []), ...LETTERS.slice(startAt), ...LETTERS.slice(0, startAt)])].filter((L) => !doneLetters.has(L));
      let pendingCharts = 0; pass = { doneLetters, missed, LETTERS };
      let cursor = null, streak = 0;
      for (const [i, L] of order.entries()) {
        if (Date.now() - started > 30 * 60000) { error = 'took too long; continues next time'; cursor = L; diag('patients', 'time limit', { letter: L }); break; }
        let list = await rxQueue((w) => rxnt.listLetter(w, L));
        if (list.needsLogin) { if (await rxntSignedOut(id)) { error = 'RxNT signed out'; cursor = L; break; } list = await rxQueue((w) => rxnt.listLetter(w, L)); }   // signed back in: read this letter again
        if (list.needsLogin || list.timedOut) {
          missed.push(L); streak++; diag('patients', 'letter not loaded', { letter: L, why: list.needsLogin ? 'signin' : 'timeout' });
          // Three in a row means RxNT isn't answering (signed out or very slow): stop here and pick up from this
          // letter next time, instead of failing all 26.
          if (streak >= 3) { error = list.needsLogin ? 'RxNT signed out' : 'RxNT is slow right now; continues next time'; cursor = missed[missed.length - streak]; missed.splice(missed.length - streak, streak); break; }
          continue;
        }
        streak = 0;
        const quick = [];
        for (const [ri, row] of list.rows.entries()) {
          if (row.done || !needsDetail(row)) { quick.push(row); continue; }
          let r = await rxQueue((w) => rxnt.openPatient(w, L, ri, row));   // one chart per job
          if (r.needsLogin) { if (await rxntSignedOut(id)) { error = 'RxNT signed out'; cursor = L; break; } r = await rxQueue((w) => rxnt.openPatient(w, L, ri, row)); }
          if (r.failed || r.needsLogin) { quick.push({ ...row, emailChecked: false }); pendingCharts++; continue; }   // chart didn't open or didn't match: retried next run
          if (r.patient) store.patients.upsert([r.patient]);
          count++;
        }
        if (quick.length) store.patients.upsert(quick);
        count += quick.length;
        if (error) break;
        doneLetters.add(L);
        patientSync.progress = { letter: L, done: i + 1, total: order.length, count }; send('sync', syncStatus());
      }
      const complete = !error && LETTERS.every((L) => doneLetters.has(L));
      store.syncState.set({ patients: { ...(store.syncState.get().patients || {}), pendingCharts, ...(complete ? { at: new Date().toISOString(), cursor: null, doneLetters: [] } : { cursor: cursor || LETTERS.find((L) => !doneLetters.has(L)) || 'A', doneLetters: [...doneLetters] }), missed, error: error || (missed.length ? `${missed.length} letter${missed.length > 1 ? 's' : ''} didn't load; tried again next time` : null) } });
      if (!error && missed.length) error = `${missed.length} letters didn't load`;
    } catch (e) { error = e.message; store.syncState.set({ patients: { ...(store.syncState.get().patients || {}), ...(pass && pass.doneLetters.size ? { doneLetters: [...pass.doneLetters], missed: pass.missed, cursor: pass.LETTERS.find((L) => !pass.doneLetters.has(L)) || 'A' } : {}), error } }); }
    patientSync = { running: false, progress: null }; send('sync', syncStatus());
    // Patients sign themselves up through the RxNT portal: alert on anyone new since the last check. Also after a read
    // that stopped early: the new charts it found are real, and the next read would count them as already known.
    if (knownCharts.size) {
      const freshE = Object.entries(store.patients.all()).filter(([, p]) => p.chart && !knownCharts.has(p.chart)), fresh = freshE.map(([k, p]) => ({ ...p, key: p.key || k }));
      const nowIso = new Date().toISOString(); for (const [k] of freshE) store.patients.update(k, { firstSeenAt: nowIso });   // "New" tag in Contacts for a week (3.9.6: was set in the wrong place)
      if (fresh.length) watcher.addEvents(fresh.slice(0, 10).map((p) => ({ kind: 'newpatient', key: p.key, text: `New patient in RxNT: ${`${p.first || ''} ${p.last || ''}`.trim() || 'chart ' + p.chart}` })));
    }
    return error ? { error: String(error).slice(0, 120) } : { ok: true };
  }
  /* ---------- Smart sync ----------
     What matters most is fast: new / cancelled appointments and texts / calls. The rest is slower.
     Office hours (Settings → Sync, weekdays) use the busy rate; evenings and weekends the quiet rate.
     Opening or focusing the app catches up anything older than 15 minutes. */
  // Every run is also the real connection check for its account (a pill only turns green on a successful read).
  const PLAN = {           // minutes: [busy, quiet]
    schedule: [5, 10],     // RxNT appointments: new, cancelled, rescheduled
    comms: [5, 10],        // RingRx texts and calls
    portal: [10, 20],      // RxNT portal messages
    gmail: [10, 30],
    rx: [10, 30],          // prescriptions and RxNT To-Do
    faxes: [5, 10],        // Doximity fax inbox
    patients: [240, 720],  // patient list (portal sign-ups)
  };
  const lastSync = { schedule: 0, comms: 0, portal: 0, gmail: 0, rx: 0, faxes: 0, patients: Date.now() };
  function busyNow(d = new Date()) {
    const s = store.settings.get().sync || {}, hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return d.getDay() >= 1 && d.getDay() <= 5 && hm >= (s.busyStart || '08:00') && hm < (s.busyEnd || '17:00');
  }
  // Every part returns what this attempt proved: { ok: true } (real data read), { error } / { needsLogin }
  // (failed), or { skipped } (busy, not connected, checked a moment ago: proves nothing either way).
  const RUN = {
    schedule: () => watcher.check(),
    comms: () => $.syncComms(true),
    portal: async () => { const r = await $.refreshPortal(); return r.skipped ? r : r.error ? { error: r.error } : { ok: true }; },
    gmail: async () => { const st = await mail.check(); send('sync', syncStatus()); if (st && st.connected && !st.error && st.todoFailed) return { error: "the To Do list didn't load" }; return st && st.error ? { error: st.error === 'signin' ? 'sign-in needed' : st.error, needsLogin: st.error === 'signin' } : st && st.connected ? { ok: true } : { error: 'not connected' }; },
    rx: () => refreshRx(),
    patients: () => syncPatientsNow(),
    faxes: async () => { const r = await $.syncFaxes(); return r && (r.busy || r.off) ? { skipped: r.busy ? 'already running' : 'off' } : r; },
  };
  // Longest a part may take before it counts as failed (and is retried); nothing can hold "Syncing…" forever.
  const DEADLINE_MIN = { schedule: 4, comms: 3, portal: 3, gmail: 2, rx: 5, faxes: 8, patients: 35 };
  // The user can switch a source off in Settings → Connections (Faxes only for now).
  const sourceOn = (k) => { if (k !== 'faxes') return true; const f = store.settings.get().faxes || {}; return f.enabled !== false && !userOut('faxes') && (!!f.signedIn || !!faxes.savedLogin()); };
  // Did a run work? A failure is retried within minutes (3, then 6, 12…) instead of waiting the full interval.
  const lastOk = {}, fails = {}, syncRunning = {}, lastErr = {};
  // A short, plain reason for a failed run (shown in Accounts and the sync card, and written to the diagnostics log).
  function whyFailed(k, r) {
    if (r && r.needsLogin) return 'sign-in needed';
    if (r && r.error) return String(r.error).slice(0, 120);
    if (r === false) return 'no answer';
    if (k === 'rx' && rxtasks.list().available === false) return (rxtasks.list().error || 'prescriptions page did not load');
    if (k === 'gmail' && mail.status().error) return mail.status().error;
    return '';
  }
  // Only an explicit success counts. Skipped, busy, empty or unknown answers never move "last checked".
  function outcomeOf(k, r) {
    if (r && (r.skipped || r.busy)) return { kind: 'skipped', why: String(r.skipped || 'already running') };
    if (r && r.ok === true && !r.error && !r.needsLogin) return { kind: 'verified' };
    return { kind: 'failed', why: whyFailed(k, r) || 'no confirmed result' };
  }
  const normalEvery = (k) => (busyNow() ? PLAN[k][0] : PLAN[k][1]);
  // One run per part at a time: the timer, Sync now, wake and the sync card all share it and get its real result.
  const inflight = {}, runGen = {};   // runGen: bumped when a run starts or times out; late results from an older run are dropped
  // When a part gives up (time limit or a long sleep), its hidden window is closed so the next run isn't "busy".
  const ABORT = { rx: () => rxnt.abortPending(), faxes: () => faxes.abort(), schedule: () => { if (rx.busy && !/^schedule/.test(rx.owner || '')) return;   // Contacts or another read has the window: not ours to close
    if (rx.win && !rx.win.isDestroyed()) rx.win.destroy(); rx.win = null; } };
  // Signing RxNT out or in: reads already running belong to the old session and would wait out their time limit
  // (4 min seen Dec 1). They're ended at once (not counted as failures) so fresh reads can start right away.
  function restartRxntReads(why) { for (const k of ['schedule', 'rx', 'portal']) { const m = runMeta[k]; if (m && m.expire) { diag(k, 'stopped', { why }); m.expire(why, true); } } }
  // Keep macOS from napping the app while a sync runs (App Nap froze hidden windows for minutes).
  let napBlock = null;
  function napGuard() { const busy = Object.keys(inflight).length > 0; if (busy && napBlock === null) napBlock = powerSaveBlocker.start('prevent-app-suspension'); else if (!busy && napBlock !== null) { try { powerSaveBlocker.stop(napBlock); } catch {} napBlock = null; } }
  const runMeta = {};   // k -> { t0, expire } so a wall-clock check can end runs that a sleep froze
  function runPart(k, how = 'timer') {
    if (SOURCE_OF[k] === 'RxNT' && (userOut('rxnt') || rxnt.blockedAuth(pid()))) return Promise.resolve({ kind: 'skipped', why: 'RxNT sign-in needed' });
    // 3.11.1: while the saved data is still locked (Mac keychain not answered yet), Gmail and Faxes can't read their
    // saved sign-ins. That's a wait, not a failure (Maria's Dec 15 and 17 "gmail: nokey" + "faxes: failed").
    if ((k === 'gmail' || k === 'faxes') && store.raw.keyState && store.raw.keyState().keyLocked) return Promise.resolve({ kind: 'skipped', why: 'saved data still locked' });
    if (inflight[k]) return inflight[k];
    syncRunning[k] = true; lastSync[k] = Date.now(); runGen[k] = (runGen[k] || 0) + 1;
    const t0 = Date.now(); let timer;
    const deadline = new Promise((res) => {
      let expired = false;
      const expire = (why, quiet) => {
        if (expired || runMeta[k]?.expire !== expire) return;
        expired = true;
        runGen[k] = (runGen[k] || 0) + 1;
        res(quiet ? { skipped: why } : { error: why });
        try { ABORT[k]?.(); } catch {}
      };
      runMeta[k] = { t0, expire };
      timer = setTimeout(() => expire(`timed out after ${DEADLINE_MIN[k]} min`), DEADLINE_MIN[k] * 60000);
    });
    diag(k, 'start', { how });
    inflight[k] = Promise.race([Promise.resolve().then(RUN[k]).catch((e) => ({ error: String((e && e.message) || e || 'error').slice(0, 120) })), deadline]).then((r) => {
      clearTimeout(timer); delete runMeta[k];
      if (r?.ok && Date.now() - t0 >= DEADLINE_MIN[k] * 60000) {
        r = { error: 'result arrived after deadline' };
      }
      const o = outcomeOf(k, r), every = normalEvery(k);
      syncRunning[k] = false; delete inflight[k];
      if (o.kind === 'skipped') {
        diag(k, 'skipped', { how, why: o.why, ms: Date.now() - t0 });
        if (/running|busy/.test(o.why)) lastSync[k] = Date.now() - every * 60000 + 60000;   // busy: look again in a minute (not signed in: the normal interval)
      } else if (o.kind === 'verified') {
        lastOk[k] = Date.now(); fails[k] = 0; lastErr[k] = '';
        activity.add(SOURCE_OF[k], 'sync', { part: k, ...(how === 'timer' ? {} : { manual: true }) }, true);
        diag(k, 'ok', { how, ms: Date.now() - t0 });
      } else {
        lastErr[k] = o.why; fails[k] = (fails[k] || 0) + 1;
        activity.add(SOURCE_OF[k], 'sync', { part: k, ...(how === 'timer' ? {} : { manual: true }) }, false);
        diag(k, 'failed', { how, ms: Date.now() - t0, why: o.why, tries: fails[k] });
        // Quick first retry (most failures are a slow page or a session settling), then backing off. Based on the
        // normal interval, so a forced run (wake, Sync now) keeps its short retry.
        const retry = Math.min([0.67, 2, 5, 10][Math.min(fails[k], 4) - 1], every) * 60000;
        lastSync[k] = Date.now() - every * 60000 + retry;
      }
      send('sync', syncStatus()); napGuard();
      return o;
    });
    napGuard();
    return inflight[k];
  }
  // Wall-clock check (timers pause while a Mac sleeps): any run older than its limit ends now, so a wake never
  // leaves everything hanging for 15 minutes. Also notices when timers were frozen (sleep or App Nap).
  let sleptAt = 0;
  let lastTick = Date.now(), dozing = false;   // dozing: went to sleep and nobody has used the computer since
  const isDozing = () => dozing;   // read outside the sync planner
  function recentMacInput() {
    try { return powerMonitor.getSystemIdleState(120) === 'active'; }
    catch { return false; }
  }
  function staleRunCheck(reason) {
    const now = Date.now();
    if (now - lastTick > 60000) {
      diag('app', 'timers were paused', { s: Math.round((now - lastTick) / 1000), reason });
      if (isMac && !recentMacInput()) dozing = true;
    }
    lastTick = now;
    for (const [k, m] of Object.entries(runMeta)) if (now - m.t0 > DEADLINE_MIN[k] * 60000) { diag(k, 'ended stale run', { reason, min: Math.round((now - m.t0) / 60000) }); m.expire(`stopped after a sleep (${reason})`); }
  }
  setInterval(() => {
    staleRunCheck('tick');
    if (dozing && recentMacInput() && net.isOnline()) {
      dozing = false;
      syncDue(2);
    }
  }, 15000);
  function syncDue(maxAgeMin) {
    staleRunCheck('dispatch');   // the planner timer can fire before the watchdog after wake
    if (!net.isOnline()) return;   // offline: nothing to read; saved data stays on screen and catch-up runs when it's back
    if (dozing) return;            // after a sleep, wait for a real wake (see catchUp)
    const busy = busyNow(), now = Date.now();
    for (const [k, [b, q]] of Object.entries(PLAN)) {
      if (inflight[k] || !sourceOn(k) || (SOURCE_OF[k] === 'RxNT' && (userOut('rxnt') || rxnt.blockedAuth(pid())))) continue;   // never two runs of the same source at once
      // After wake / back online (maxAgeMin given), every part that's overdue is read now, not just a few.
      const every = maxAgeMin != null && k !== 'patients' ? Math.min(maxAgeMin, b) : busy ? b : q;
      if (now - lastSync[k] < every * 60000) continue;
      runPart(k, maxAgeMin != null ? 'catch-up' : 'timer');
    }
  }
  setInterval(() => syncDue(), 20000);
  const SOURCE_OF = { schedule: 'RxNT', rx: 'RxNT', portal: 'RxNT', patients: 'RxNT', comms: 'RingRx', gmail: 'Gmail', faxes: 'Doximity' };
  // Why a part didn't work, in plain words.
  function partReason(k) {
    const id = pid();
    if (SOURCE_OF[k] === 'RxNT' && !store.settings.get().rxntConnected?.[id]) return 'sign-in needed';
    if (k === 'comms' && !(id && ringrx.status(id).connected)) return 'sign-in needed';
    if (k === 'gmail' && mail.status().error === 'signin') return 'sign-in needed';
    if (k === 'faxes' && faxes.status().error === 'signin') return 'sign-in needed';
    if (k === 'faxes' && faxes.status().error === 'code') return 'needs a code';
    if (!net.isOnline()) return 'no internet';
    return lastErr[k] ? `couldn't load: ${lastErr[k]}` : "couldn't load";
  }
  // Manual "Sync" / "Check everything": runs one part now and reports how it went (the sync card shows each).
  ipcMain.handle('sync:part', async (_e, k) => {
    if (!RUN[k] || k === 'patients') return { ok: false, reason: 'unknown' };
    if (!sourceOn(k)) return { ok: true, off: true };
    if (partReason(k) === 'sign-in needed') { fails[k] = (fails[k] || 0) + 1; return { ok: false, reason: 'sign-in needed' }; }
    // Joins a run already in progress and reports that run's real result.
    let o = await runPart(k, 'manual');
    // One quiet retry before showing a problem (RxNT is often just slow on the first read after a restart);
    // sign-in problems are shown at once, since a retry can't fix them.
    if (o.kind === 'failed' && !/sign|password|code|step/i.test(o.why || '')) o = await runPart(k, 'retry');
    if (o.kind === 'verified') return { ok: true, reason: '' };
    if (o.kind === 'skipped') return { ok: false, soft: true, reason: o.why === 'already running' ? 'still checking' : o.why };
    return { ok: false, reason: partReason(k) };
  });
  // Health for each account: green only when the last real read is fresh; amber when stale; red when sign-in is needed.
  // One status per account, worked out here only; Settings, the sidebar, Today and the sync card all show this.
  //   ok         Working · checked 9:42           (every part had a verified read recently)
  //   retrying   Retrying                         (one failed read; the last verified data is still shown)
  //   needs      Needs you · exact step           (sign in / code / a page to click / password changed)
  //   unconfirmed Can't confirm · last checked X   (two or more failed reads, or nothing verified for too long)
  //   offline    Offline · showing saved information
  // `level` (green/grey/red/amber/off) and `why` are kept for the existing screens; `short` is the one-line text.
  function accountHealth() {
    const w = watcher.status() || {}; if (w.lastRun && !w.lastError) lastOk.schedule = Math.max(lastOk.schedule || 0, Date.parse(w.lastRun) || 0);
    const busy = busyNow(), id = pid(), now = Date.now(), online = net.isOnline();
    const NAMES = { schedule: 'schedule', rx: 'prescriptions', portal: 'portal messages', comms: 'texts and calls', gmail: 'email', faxes: 'faxes' };
    const t = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const NEED = { signin: 'sign-in needed', code: 'needs a verification code', step: 'needs you to finish signing in', password: 'saved password stopped working', account: 'signed in to the wrong account' };
    const lvl = (name, keys, need) => {
      const at = Math.min(...keys.map((k) => lastOk[k] || 0)), atIso = at ? new Date(at).toISOString() : null;
      if (need) return { level: 'red', state: 'needs', action: need, why: NEED[need], short: `${name} ${NEED[need]}`, at: atIso };
      if (!online) return { level: 'grey', state: 'offline', why: 'offline · showing saved information', short: 'Offline · showing saved information', at: atIso };
      // Too old = about three missed reads at the normal pace (and at least an hour in office hours, four after).
      const tooOld = (k) => now - (lastOk[k] || 0) > Math.max(3 * normalEvery(k) * 60000, (busy ? 1 : 4) * 3600e3);
      const bad = keys.filter((k) => (fails[k] || 0) >= 2), retrying = keys.filter((k) => (fails[k] || 0) === 1);
      const stale = keys.filter((k) => lastOk[k] && tooOld(k));
      if (bad.length || stale.length) {
        const which = (bad.length ? bad : stale).map((k) => NAMES[k] || k).join(' and ');
        const why = bad.length ? `${which} couldn't load${lastErr[bad[0]] ? ' · ' + lastErr[bad[0]] : ''}` : `${which} not confirmed lately`;
        return { level: 'amber', state: 'unconfirmed', why, brief: `${name} is late`, short: `${name}: can't confirm ${which}${at ? ' · last checked ' + t(at) : ''}`, at: atIso };
      }
      if (retrying.length) return { level: 'grey', state: 'retrying', why: 'retrying…', short: `${name}: retrying`, at: atIso };
      const waiting = keys.filter((k) => !lastOk[k]);
      // Never confirmed since the app opened, for longer than about three checks: can't confirm (not "checking" forever).
      const overdue = waiting.filter((k) => now - appStarted > Math.max(3 * normalEvery(k) * 60000, 15 * 60000));
      if (overdue.length) { const which = overdue.map((k) => NAMES[k] || k).join(' and '); return { level: 'amber', state: 'unconfirmed', why: `${which} not confirmed yet${lastErr[overdue[0]] ? ' · ' + lastErr[overdue[0]] : ''}`, brief: `${name} is late`, short: `${name}: can't confirm ${which} yet`, at: atIso }; }
      if (waiting.length) return { level: 'grey', state: 'checking', why: `checking ${waiting.map((k) => NAMES[k] || k).join(', ')}…`, short: `${name}: checking…`, at: atIso };
      return { level: 'green', state: 'ok', why: '', short: `${name} · checked ${t(at)}`, at: atIso };
    };
    const g = mail.status(), fx = faxes.status(), rr = id ? ringrx.status(id) : { connected: false };
    const rxOn = !!store.settings.get().rxntConnected?.[id];
    const fxSet = (store.settings.get().faxes || {}).signedIn || faxes.savedLogin();
    // RxNT is read in parts; Settings shows each one (3.14.3).
    const need = rxnt.blockedAuth(id) || (rxOn ? '' : $.rxntNeeds || 'signin'), part = (k, label) => { const l = lvl(label, [k], need); return { key: k, label, level: l.level, state: l.state, at: l.at }; };
    return {
      rxnt: { ...lvl('RxNT', ['schedule', 'rx', 'portal'], need), parts: [part('schedule', 'Schedule'), part('rx', 'Prescriptions'), part('portal', 'Portal messages')] },
      ringrx: lvl('RingRx', ['comms'], rr.connected ? '' : rr.needsCode ? 'code' : 'signin'),
      gmail: lvl('Gmail', ['gmail'], g.error === 'signin' || (!g.connected && !lastOk.gmail) ? 'signin' : ''),
      doximity: userOut('faxes') ? { level: 'off', state: 'off', why: 'signed out', short: '' } : !fxSet ? { level: 'off', state: 'off', why: 'not set up', short: '' }
        : sourceOn('faxes') ? lvl('Doximity', ['faxes'], fx.error === 'code' || $.faxCodeWaiting() ? 'code' : fx.error === 'signin' ? 'signin' : '') : { level: 'off', state: 'off', why: 'off', short: '' },
    };
  }
  // The schedule hasn't been read for 20+ minutes in office hours: Today shows a banner.
  function scheduleStale() { const w = watcher.status() || {}; const last = Math.max(lastOk.schedule || 0, !w.lastError && w.lastRun ? Date.parse(w.lastRun) || 0 : 0); return busyNow() && pid() && store.settings.get().rxntConnected !== undefined && Date.now() - last > 20 * 60000 && Date.now() - appStarted > 20 * 60000 ? (last ? new Date(last).toISOString() : 'never') : null; }
  const appStarted = Date.now();

  // Waking from sleep or getting the internet back: catch up right away (schedule, texts and portal first).
  let wasOnline = true;
  // After waking or Wi-Fi coming back, wait until the internet actually answers (up to a minute) before syncing.
  function catchUp(why = 'wake') {
    staleRunCheck(why);
    diag('app', 'wake/online: catching up', { why });
    const t0 = Date.now();
    // Wait until the internet is actually back; while offline, keep waiting (saved sign-ins are untouched).
    // Once online: everything not read in the last 2 minutes.
    // A Mac can wake briefly with the lid closed (Power Nap): don't start syncing then. Wait until someone is
    // actually using the computer (idle under 2 minutes) or the screen is unlocked.
    const active = recentMacInput;
    const tryNow = () => { if (net.isOnline() && active()) { dozing = false; setTimeout(() => syncDue(2), 3000); } else if (Date.now() - t0 < 30 * 60000) setTimeout(tryNow, Date.now() - t0 > 60000 ? 15000 : 3000); };
    setTimeout(tryNow, 4000);
  }
  app.whenReady().then(() => {
    powerMonitor.on('resume', () => catchUp('resume'));
    powerMonitor.on('unlock-screen', () => { staleRunCheck('unlock'); dozing = false; diag('app', 'unlocked'); syncDue(15); });
    powerMonitor.on('suspend', () => { dozing = true; sleptAt = Date.now(); diag('app', 'sleep'); });
    powerMonitor.on('resume', () => { if (sleptAt) diag('app', 'woke', { mins: Math.round((Date.now() - sleptAt) / 60000) }); sleptAt = 0; });
    // How heavy the app is over the day (memory and CPU, totals only), every 15 minutes.
    // 3.11.1: memory split by kind of process (app, pages, graphics, helpers) and how many windows are open (shown and
    // hidden), so a peak can be traced to the hidden RxNT/Doximity readers or to the app itself. Counts only.
    // Between those: the highest point, looked at every 20 seconds, and which reads were running then (3.14.3).
    let peak = { mb: 0, during: '' }; setInterval(() => { try { const t = Math.round(app.getAppMetrics().reduce((n, x) => n + ((x.memory && x.memory.workingSetSize) || 0), 0) / 1024); if (t > peak.mb) peak = { mb: t, during: Object.keys(inflight).join('+') || 'idle' }; } catch {} }, 20000).unref?.();
    setInterval(() => { try { if (peak.mb) { diag('app', 'peak', { peakMB: peak.mb, during: peak.during }); peak = { mb: 0, during: '' }; } const m = app.getAppMetrics(), mb = (l) => Math.round(l.reduce((n, x) => n + ((x.memory && x.memory.workingSetSize) || 0), 0) / 1024);
      const wins = require('electron').BrowserWindow.getAllWindows(), shown = wins.filter((w) => !w.isDestroyed() && w.isVisible()).length;
      diag('app', 'usage', { memMB: mb(m), cpu: Math.round(m.reduce((n, x) => n + ((x.cpu && x.cpu.percentCPUUsage) || 0), 0)), pagesMB: mb(m.filter((x) => x.type === 'Tab')), pages: m.filter((x) => x.type === 'Tab').length, gpuMB: mb(m.filter((x) => x.type === 'GPU')), appMB: mb(m.filter((x) => x.type === 'Browser')), windows: wins.length, hidden: wins.length - shown }); } catch {} }, 15 * 60000);
    powerMonitor.on('lock-screen', () => diag('app', 'locked'));
    try { powerMonitor.on('user-did-become-active', () => { staleRunCheck('active'); dozing = false; syncDue(15); }); } catch {}
    setInterval(() => { const on = net.isOnline(); if (on && !wasOnline) catchUp(); wasOnline = on; }, 20000);
    // Mac: keep macOS from napping the app while its window is hidden during office hours, so checks
    // and alerts stay on time. Released outside office hours to save battery.
    if (process.platform === 'darwin') {
      let napBlock = null;
      const nap = () => {
        const want = busyNow();
        if (want && napBlock === null) napBlock = powerSaveBlocker.start('prevent-app-suspension');
        else if (!want && napBlock !== null) { powerSaveBlocker.stop(napBlock); napBlock = null; }
      };
      nap(); setInterval(nap, 5 * 60000);
    }
  });
  function syncSoon() { syncDue(15); }   // on open / focus
  return { runPart, syncStatus, accountHealth, busyNow, syncSoon, RUN, sourceOn, syncDue, restartRxntReads, syncPatientsNow, fails, lastErr, lastSync, isDozing, recentMacInput, runGen };
};
