// Pop-up reminders: morning summary, evening nudge, visit-soon, wrap-up and charting nudges, and the end-of-day check.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { addDays, dayCache, loadDay, notify, openRxntIn, outbox, pid, rxtasks, send, showWindow, store, syncStatus, watcher, ymd } = $;
  // ---------- Morning summary and evening reminder nudge ----------
  const dayStamp = {};
  function hhmm(d = new Date()) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  async function dailyTasks() {
    const s = store.settings.get(), now = new Date(), today = ymd(now), t = hhmm(now);
    if (!pid() || !s.rxntConnected?.[pid()]) return;
    if (s.summary.on && t >= s.summary.time && dayStamp.summary !== today && t < '23:00') {
      dayStamp.summary = today;
      const r = await loadDay(today);
      if (r.items) {
        const items = r.items.filter((v) => !/cancel|deleted|no ?show|missed|rescheduled/i.test(v.statusText || '')), since = Date.now() - 24 * 36e5;
        const alerts = watcher.alerts().filter((a) => new Date(a.at) > since && !a.quiet && !a.handled);
        const nw = alerts.filter((a) => a.kind === 'new').length, cx = alerts.filter((a) => a.kind === 'cancelled' || a.kind === 'noshow').length;
        const first = items.map((v) => v.start).sort()[0];
        const day = items.length ? `${items.length} visit${items.length === 1 ? '' : 's'} today, first at ${new Date(first).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'No visits today.';
        const changes = [nw && `${nw} new booking${nw === 1 ? '' : 's'}`, cx && `${cx} cancellation${cx === 1 ? '' : 's'}`].filter(Boolean).join(', ');
        const body = changes ? `${day} Since yesterday: ${changes}.` : day;
        notify('Good morning', body, () => { showWindow(); send('nav-date', today); });
      }
    }
    if (s.nudge.on && t >= s.nudge.time && dayStamp.nudge !== today && t < '23:00') {
      dayStamp.nudge = today;
      const tm = addDays(today, 1), r = await loadDay(tm);
      const live = (r.items || []).filter((v) => !/cancel|deleted|no ?show|missed|rescheduled/i.test(v.statusText || ''));   // only visits that will happen (3.9.7)
      if (live.length && !r.closed) notify('Tomorrow\'s reminders', `${live.length} visit${live.length === 1 ? '' : 's'} tomorrow. Tap to send reminders.`, () => { showWindow(); send('nav-date', tm); });
    }
  }
  setInterval(() => dailyTasks().catch(() => {}), 60000);
  // "Starts in 15 minutes" heads-up for booked visits today (desktop and/or text, per Alert settings).
  const soonSent = new Set();
  function soonCheck() {
    const s = store.settings.get(), pref = (s.alertPrefs || {}).soon || {};
    if (!pref.desk && !pref.text) return;
    const day = dayCache[ymd(new Date())]; if (!day || !day.items) return;
    const lead = Number(pref.minutes) || 15, now = Date.now(), evs = [];
    for (const a of day.items) {
      const t = new Date(a.start).getTime(), mins = (t - now) / 60000;
      if (soonSent.has(a.appointmentId) || mins > lead || mins < lead - 2) continue;
      if (/cancel|delet|no.?show|missed|resched|complet/i.test(a.statusText || '')) continue;
      soonSent.add(a.appointmentId);
      const tm = new Date(a.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      evs.push({ kind: 'soon', appt: a, text: `Starts in ${lead} min: ${`${a.first || ''} ${a.last || ''}`.trim()} · ${tm}${a.visitType ? ' · ' + a.visitType : ''}` });
    }
    if (evs.length) watcher.addEvents(evs);
  }
  setInterval(soonCheck, 60000);

  // Wrap-up and charting nudges (pop-ups only, never texts):
  //  - 5 minutes before the next visit, while a visit is still going: "Wrap up".
  //  - Right after a visit ends: "Chart this visit?", which opens RxNT.
  const nudged = new Set();
  const liveVisit = (a) => !/cancel|delet|no.?show|missed|resched/i.test(a.statusText || '');
  function nudgeCheck() {
    const pref = (store.settings.get().alertPrefs || {}).nudge || { desk: true };
    if (!pref.desk) return;
    const day = dayCache[ymd(new Date())]; if (!day || !day.items) return;
    const now = Date.now(), visits = day.items.filter(liveVisit).sort((a, b) => new Date(a.start) - new Date(b.start));
    const tm = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const nm = (a) => `${a.first || ''} ${a.last || ''}`.trim();
    for (const a of visits) {
      const start = new Date(a.start).getTime(), end = a.end ? new Date(a.end).getTime() : start + 30 * 60000;
      const inVisit = visits.some((b) => b !== a && new Date(b.start).getTime() <= now && (b.end ? new Date(b.end).getTime() : new Date(b.start).getTime() + 30 * 60000) > now);
      const mins = (start - now) / 60000;
      if (inVisit && mins <= 5 && mins > 3 && !nudged.has('w' + a.appointmentId)) {
        nudged.add('w' + a.appointmentId);
        notify('Wrap up', `Next visit at ${tm(a.start)}.`, () => { showWindow(); send('nav-date', ymd(new Date())); });
      }
      const after = (now - end) / 60000;
      if (after >= 0 && after < 3 && !nudged.has('c' + a.appointmentId)) {
        nudged.add('c' + a.appointmentId);
        notify('Chart this visit?', `The ${tm(a.start)} visit ended.`, () => openRxntIn('https://app2.rxnt.com/ehrv9/dashboard'));
      }
    }
  }
  setInterval(nudgeCheck, 60000);

  // End of day: at closing time on weekdays, one check of what's still open (or a clear "all done").
  let eodStamp = '';
  function endOfDay() {
    const s = store.settings.get(), now = new Date(), end = (s.sync || {}).busyEnd || '17:00';
    // Once per weekday, at closing time or up to 90 minutes after (the Mac may have slept through the exact minute; 3.9.7).
    const [eh, em] = end.split(':').map(Number), mins = now.getHours() * 60 + now.getMinutes(), endMin = eh * 60 + (em || 0);
    if (now.getDay() < 1 || now.getDay() > 5 || mins < endMin || mins > endMin + 90 || eodStamp === ymd(now) || !pid()) return;
    eodStamp = ymd(now);
    const st = syncStatus(), c = (rxtasks.list().counts) || {}, N = st.needs || {};
    // Everything Today counts, not just part of it (3.9.7): portal messages, faxes, emails, sends that need checking, and
    // any account that couldn't be checked (then it never says "All done").
    const unsure = (() => { try { return outbox.list().filter((x) => x.status === 'uncertain').length; } catch { return 0; } })();
    const portalN = (st.portal && st.portal.waiting) || 0, faxN = (st.faxes && st.faxes.count) || 0, mailN = (st.gmail && (st.gmail.todo != null ? st.gmail.todo : st.gmail.unread)) || 0;   // the same To Do count as Today, starred included (3.9.9)
    const unchecked = Object.entries(st.accounts || {}).filter(([k, a]) => a && (['needs', 'unconfirmed', 'offline', 'checking', 'retrying'].includes(a.state) || (k === 'gmail' && st.gmail && st.gmail.todoFailed))).map(([k]) => ({ rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity' }[k] || k));
    const left = [
      unsure && `${unsure} send${unsure > 1 ? 's' : ''} to check`,
      portalN && `${portalN} portal message${portalN > 1 ? 's' : ''}`,
      faxN && `${faxN} new fax${faxN > 1 ? 'es' : ''}`,
      mailN && `${mailN} email${mailN > 1 ? 's' : ''} to do`,
      unchecked.length && `couldn't check ${unchecked.join(', ')}`,
      c.unsigned && `${c.unsigned} note${c.unsigned > 1 ? 's' : ''} to sign`,
      (rxtasks.status().count) && `${rxtasks.status().count} prescription${rxtasks.status().count > 1 ? 's' : ''} waiting`,
      N.texts && `${N.texts} text${N.texts > 1 ? 's' : ''} unanswered`,
      N.calls && `${N.calls} call${N.calls > 1 ? 's' : ''} to return`,
      c.labs && `${c.labs} lab${c.labs > 1 ? 's' : ''} to review`,
      c.unposted && `${c.unposted} payment${c.unposted > 1 ? 's' : ''} to post`,
    ].filter(Boolean);
    // Tomorrow at a glance, so the next day doesn't start with a surprise.
    const tm = new Date(now); tm.setDate(tm.getDate() + 1);
    const tv = ((dayCache[ymd(tm)] || {}).items || []).filter(liveVisit).sort((a, b) => new Date(a.start) - new Date(b.start));
    const tomorrow = tv.length ? `Tomorrow: first visit ${new Date(tv[0].start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${tv.length} visit${tv.length > 1 ? 's' : ''}${tv.filter((v) => /new/i.test(v.visitType || '')).length ? ` · ${tv.filter((v) => /new/i.test(v.visitType || '')).length} new` : ''}` : '';
    notify(left.length ? 'Before you go' : 'All done for today', [left.length ? left.join(' · ') : 'Nothing left waiting. Nice work.', tomorrow].filter(Boolean).join('\n'), () => { showWindow(); send('nav', 'checkout'); });
  }
  setInterval(endOfDay, 30000);
};
