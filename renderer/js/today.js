let todayFaxes = [];
const FAX_IC = '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="9" rx="2"/><path d="M7 14h10v6H7z"/></svg>';
let todayHadItems = false;
// Done on Today: one click counts once; if saving fails the row comes back and says so.
async function markTodayDone(it, btn, row) {
  if (btn.disabled) return; btn.disabled = true; btn.classList.add('ticked'); row.classList.add('leaving');
  const doIt = it.done || (() => window.api.snooze(it.key, DONE_HERE()));   // "Done here": hidden until it changes in RxNT
  let ok = true; try { const r = await doIt(); if (r === false || (r && r.error)) ok = false; } catch { ok = false; }
  if (!ok) { btn.disabled = false; btn.classList.remove('ticked'); row.classList.remove('leaving'); toast("Couldn't mark that done. It's still on your list."); return; }
  bumpDone(); setTimeout(() => { laneForce = true; loadToday(); }, 320);
  if (it.key) toast(it.done ? 'Marked done' : 'Dismissed here. Still open in RxNT.', async () => { if (it.done) await window.api.undoDone(it.key); else await window.api.snooze(it.key, 0); bumpDone(-1); (laneForce = true, loadToday()); });
}   // so clearing the last item gets a small celebration, but opening to an empty list doesn't
/* Today: the home screen. The day at a glance, what needs attention, today's visits, checklist and notes. */
const ALERT = {
  new: { label: 'New booking', icon: '<path d="M12 5v14M5 12h14"/>', action: ['welcome', 'Send Welcome'] },
  rescheduled: { label: 'Rescheduled', icon: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>' },
  cancelled: { label: 'Cancelled', icon: '<path d="M6 6l12 12M18 6L6 18"/>', action: ['reschedule', 'Offer New Time'] },
  noshow: { label: 'No-show', icon: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>', action: ['reschedule', 'Offer New Time'] },
  optout: { label: 'Opted out', icon: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>' },
  confirmed: { label: 'Confirmed', icon: '<path d="M5 12l5 5L20 7"/>' },
  reply: { label: 'New Text', icon: '<path d="M4 20l1.2-4A8 8 0 1 1 8 19z"/>' },
  newpatient: { label: 'New Patient', icon: '<circle cx="10" cy="8" r="4"/><path d="M3 21c.8-4 3.6-6 7-6s6.2 2 7 6M19 8v6M16 11h6"/>', action: ['open', 'Open Patient'] },
  rebooked: { label: 'Rebooked', icon: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5"/>' },
  soon: { label: 'Starting soon', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
};
// Greetings that fit the moment, with the person's name. Picked once per hour so the opening screen and the Today
// header say the same thing; varied so it doesn't feel canned. Never mentions patients.
let lastOpenGapDays = 0;
try { const lo = Number(localStorage.getItem('lastOpenAt') || 0); lastOpenGapDays = lo ? (Date.now() - lo) / 864e5 : 0; localStorage.setItem('lastOpenAt', String(Date.now())); } catch {}
function smartHello() {
  const d = new Date(), h = d.getHours(), wd = d.getDay(), n = ((settings || {}).userName || '').trim(), nm = n ? `, ${n}` : '';
  const pick = (arr) => arr[(d.getDate() * 24 + h) % arr.length];
  if (lastOpenGapDays >= 3 && h >= 5) return `Welcome back${nm}`;
  if (h < 5) return pick([`Burning the midnight oil${nm}?`, `Up late${nm}?`, `Still at it${nm}?`]);
  if (h < 7) return pick([`Early start${nm}`, `Up with the sun${nm}`]);
  if (h < 12) return wd === 5 ? `Happy Friday${nm}` : wd === 1 ? pick([`Good morning${nm}`, `Fresh week${nm}`]) : pick([`Good morning${nm}`, `Morning${nm}`]);
  if (h < 17) return wd === 5 ? pick([`Happy Friday${nm}`, `Good afternoon${nm}`]) : `Good afternoon${nm}`;
  if (h < 21) return pick([`Good evening${nm}`, `Evening${nm}`]);
  return pick([`Working late${nm}?`, `Night owl hours${nm}`, `Good evening${nm}`]);
}
const hello = () => smartHello();

const byAge = (iso, amberH, redH) => { const h = hoursSince(iso); return h >= redH ? 'red' : h >= amberH ? 'amber' : 'green'; };
function urgency(i) {
  if (i.sec === 'rx') return i.rxItem ? rxUrgency(i.rxItem) : 'amber';
  if (i.sec === 'patients') return byAge(i.at, 1, 4);
  if (i.sec === 'callers') return byAge(i.at, 4, 48) === 'red' ? 'amber' : 'green';
  if (i.sec === 'schedule') { if (!i.apptStart) return 'amber'; const d = (new Date(new Date(i.apptStart).toDateString()) - new Date(new Date().toDateString())) / 864e5; return d <= 1 ? 'red' : 'amber'; }
  if (i.sec === 'fix') return (new Date(i.at) - Date.now()) / 864e5 <= 2 ? 'amber' : 'green';
  return 'green';
}

// Shortens at a word boundary and says so with …
const clip = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 15)).replace(/[\s,.;:–-]+$/, '') + '…'; };
const DONE_HERE_MIN = 2 * 365 * 864e5, DONE_HERE = () => Date.now() + 10 * 365 * 864e5;
async function gatherToday() {
  const today = ymd(), tomorrow = addDays(today, 1);
  const [texts, calls, alerts, hist, pats, range, rx, st, snoozed, portal, woke, laterN] = await Promise.all([
    window.api.textThreads(7), window.api.callList(7), window.api.watchAlerts(), window.api.history(), window.api.patients(),
    window.api.rxntRange(today, 8), window.api.rxList(), window.api.syncStatus(), window.api.snoozes(), window.api.portalList(), window.api.woke ? window.api.woke() : {}, window.api.laterCounts ? window.api.laterCounts() : {},
  ]);
  history = hist; patients = pats; indexPatients(patients); Object.assign(dayStore, range);
  const items = [];
  const WEEK = 7 * 864e5;
  // Texts and calls: patients first; numbers not in your patients get their own group (older than a week drop off here, still in Texts/Calls)
  for (const t of texts.filter((x) => x.needs)) {
    const unk = t.who.kind === 'unknown'; if (unk && Date.now() - new Date(t.needsAt) > WEEK) continue;
    items.push({ key: 't:' + t.phone, lane: 'texts', phone: t.phone, unk, sec: unk ? 'callers' : 'patients', at: t.needsAt, kind: 'text', icon: I.msg, title: t.who.name || fmtPhone(t.phone), sub: `“${clip(t.last.body, 90)}” · ${ago(t.needsAt)}`, action: ['Text Back', () => { go('texts'); openThread(t.phone); }, 'msg'], open: () => { go('texts'); openThread(t.phone); }, done: () => window.api.markDone('t', t.phone) });
  }
  for (const c of calls.filter((x) => x.due)) {
    const unk = c.who.kind === 'unknown'; if (unk && Date.now() - new Date(c.at) > WEEK) continue;
    items.push({ key: 'c:' + c.phone, lane: 'calls', phone: c.phone, voicemail: !!c.voicemail, unk, sec: unk ? 'callers' : 'patients', at: c.at, kind: 'call', icon: I.phone, title: c.who.name || fmtPhone(c.phone), sub: `${c.voicemail ? 'Voicemail' + (c.transcription ? `: “${clip(c.transcription, 70)}”` : '') : 'Missed call'} · ${ago(c.at)}`, action: ['Text Back', () => { go('texts'); openThread(c.phone); }, 'phone'], open: () => focusCall(c.phone), done: () => window.api.markDone('c', c.phone) });
  }
  // Nothing hidden for good: calls and texts from numbers marked spam this week are counted once, so a wrong spam
  // mark gets noticed. "Done here" or Later hides this count; a new one comes back.
  { const sc = calls.filter((c) => c.spam && c.inbound).length, stx = texts.filter((t) => t.spam && t.lastIn && Date.now() - new Date(t.lastIn.at) < WEEK).length;
    if (sc + stx) { const parts = [sc && `${sc} call${sc > 1 ? 's' : ''}`, stx && `${stx} text${stx > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
      const look = () => { go(sc ? 'calls' : 'texts'); setTimeout(() => { const b = document.querySelector(`#${sc ? 'ca' : 'tx'}-filter button[data-f="spam"]`); if (b) b.click(); }, 200); };
      items.push({ key: `spamwk:${sc}:${stx}`, lane: sc ? 'calls' : 'texts', doneHere: true, info: true, sec: 'callers', at: new Date().toISOString(), kind: sc ? 'call' : 'text', icon: I.phone, urg: 'green',
        title: `${parts} from spam numbers`, sub: 'This week · check none were marked spam by mistake', action: ['Look', look, 'eye'], open: look }); } }
  // Emails Gmail sorted out of To Do (updates, promotions, social) are counted, never silently dropped.
  { const n = st && st.gmail && st.gmail.connected ? st.gmail.todoOthers || 0 : 0;
    if (n) { const look = () => { go('emails'); setTimeout(() => { const b = document.querySelector('#em-filter button[data-f="all"]'); if (b) b.click(); }, 200); };
      items.push({ key: `emo:${n}`, lane: 'emails', doneHere: true, info: true, sec: 'emails', at: new Date(Date.now() - 864e5).toISOString(), kind: 'email', icon: I.mail, urg: 'green',
        title: `${n} other email${n > 1 ? 's' : ''}`, sub: 'Updates, promotions, social · last 2 weeks', action: ['Look', look, 'mail'], open: look }); } }
  // RxNT portal messages from patients (the RxNT sidebar chat); replies happen in RxNT
  for (const c of (portal.conversations || []).filter((x) => x.needsReply && !x.done)) {
    items.push({ key: 'p:' + c.id, lane: 'texts', chan: 'portal', sec: 'rx', at: c.at, kind: 'portal', icon: I.msg, title: c.title, sub: `“${clip(c.excerpt, 90)}” · ${ago(c.at)}`, action: ['Reply', () => { go('portal'); setTimeout(() => openPortal(c.id), 150); }, 'msg'], open: () => { go('portal'); setTimeout(() => openPortal(c.id), 150); }, done: () => window.api.portalDone(c.id) });
  }
  // Prescriptions needing action in RxNT (pended for the prescriber, refill requests, failed sends)
  // Time-sensitive: they show how long they've waited; Schedule II ones say they need Dr. Baig.
  for (const r of rx.items || []) items.push({ key: `rx:${r.kind}:${r.patient}:${r.med || ''}`, lane: 'rxnt', doneHere: true, rxItem: r, sec: 'rx', at: r.at || new Date().toISOString(), kind: 'rx', icon: I.pill, title: r.patient || 'Patient',
    tag: r.c2 ? 'Schedule II' : { refill: 'Refill request', pending: 'Pending Rx', failed: 'Failed to send' }[r.kind],
    sub: [r.c2 && 'Needs Dr. Baig', r.at && `waiting ${waitLabel(r.at)}`, r.med, r.pharmacy].filter(Boolean).join(' · ') || r.detail || 'Waiting in RxNT', action: ['Open in RxNT', () => window.api.openRxnt(), 'link'], open: (it) => { go('rx'); focusRx(it.title); } });
  // Duplicate-charge flags (same as the RxNT page's Billing list).
  for (const f of rx.flags || []) items.push({ key: `flag:${f.patient}:${f.payments.map((p) => p.amount + '@' + p.date).join(',')}`, lane: 'rxnt', doneHere: true, urg: 'amber', sec: 'rx', at: new Date().toISOString(), kind: 'rx', icon: I.check, title: f.patient, tag: 'Review payment',
    sub: `Charged twice in 2 days: ${f.payments.map((p) => '$' + p.amount).join(' + ')}`, action: ['Open in RxNT', () => window.api.openRxnt('billing'), 'link'], open: (it) => { go('rx'); focusRx(it.title); } });
  // RxNT To-Do, only the critical ones and only when there's something
  const rc = rx.counts || {};
  const TODO = [['labs', 'lab result to review', 'lab results to review', 'red', 'RxNT To-Do'], ['unsigned', 'encounter to sign', 'encounters to sign', 'red', 'RxNT To-Do'],
    ['documents', 'document to review', 'documents to review', 'amber', 'RxNT To-Do'], ['referrals', 'referral', 'referrals', 'amber', 'RxNT To-Do'], ['tasks', 'patient task', 'patient tasks', 'amber', 'RxNT To-Do'],
    ['awaiting', 'visit awaiting billing', 'visits awaiting billing', 'amber', 'Billing'], ['unposted', 'payment to post', 'payments to post', 'amber', 'Billing']];
  // Unsigned notes, one per note, oldest first, with how long each has waited (red: they can't wait).
  const unsigned = (st && st.unsigned) || [];
  if (rc.unsigned > 0 && unsigned.length) {
    for (const n of unsigned.slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
      const age = n.at ? Math.floor((Date.now() - new Date(n.at)) / 864e5) : null;
      items.push({ key: 'note:' + n.id, lane: 'rxnt', urg: 'red', sec: 'rx', at: n.at || new Date().toISOString(), kind: 'rx', icon: I.edit, title: `Sign note: ${n.first} ${n.last}`.trim(), tag: 'Unsigned',
        sub: [n.at && `visit ${fmtDateShort(n.at)}`, age === 0 ? 'from today' : age === 1 ? 'from yesterday' : age > 1 ? `${age} days` : '', n.complaint].filter(Boolean).join(' · '), action: ['Open in RxNT', () => window.api.openRxnt('unsigned'), 'link'], open: () => window.api.openRxnt('unsigned') });
    }
  }
  // New faxes waiting to be filed into a chart.
  const fx = (st && st.faxes) || {};
  todayFaxes = await window.api.faxList().catch(() => []);
  // New referrals from faxes: first "add the patient in RxNT", then (once the app finds them) "save the fax".
  for (const f of (todayFaxes || []).filter((x) => x.referral && x.status === 'new')) {
    const ready = f.referral.status === 'ready';
    items.push({ key: 'ref:' + f.id, lane: 'faxes', urg: ready ? 'red' : 'amber', sec: 'faxes', at: f.referral.readyAt || f.referral.at, kind: 'fax', icon: FAX_IC,
      title: ready ? 'Referred patient is in RxNT now' : 'New referral: add patient in RxNT', tag: 'Referral',
      sub: ready ? 'Save their fax to the chart' : `${f.found && f.found.name ? 'Named on the fax · ' : ''}the app checks RxNT every 20 min`,
      action: ready ? ['Save to Chart', () => { go('faxes'); setTimeout(() => openFax(f.id), 300); }] : ['Open in RxNT', () => window.api.openRxnt ? window.api.openRxnt('patients') : go('faxes')] });
  }
  // Each new fax on its own (newest first); referrals above already have their own card.
  const openFx = (id) => { go('faxes'); setTimeout(() => openFax(id), 300); };
  for (const f of (todayFaxes || []).filter((x) => x.status === 'new' && !x.referral)) {
    const h = hoursSince(f.at);
    items.push({ key: 'fx:' + f.id, lane: 'faxes', urg: h >= 72 ? 'red' : h >= 24 ? 'amber' : 'green', sec: 'faxes', at: f.at || new Date().toISOString(), kind: 'fax', icon: FAX_IC, title: typeof fxFrom === 'function' ? fxFrom(f) : (f.from || 'Fax'),
      tag: f.category || '', sub: [f.pages && `${f.pages} page${f.pages > 1 ? 's' : ''}`, f.at && ago(f.at)].filter(Boolean).join(' · '), action: ['Open Fax', () => openFx(f.id), 'fax'], open: () => openFx(f.id) });
  }
  // The newest inbox emails (the Emails lane); Later hides one, replying or archiving happens in Emails.
  for (const m of ((st && st.gmail && st.gmail.connected && st.gmail.top) || [])) {
    items.push({ key: 'em:' + m.id, lane: 'emails', sec: 'emails', at: m.at, kind: 'email', icon: I.mail, title: m.from, sub: hideSecrets(m.subject + (m.snippet ? ` · ${m.snippet}` : '')), unread: m.unread,
      urg: byAge(m.at, 24, 72) === 'green' ? 'green' : 'amber', action: ['Reply', () => { go('emails'); setTimeout(() => typeof openEmail === 'function' && openEmail(m.id), 300); }, 'mail'], open: () => { go('emails'); setTimeout(() => typeof openEmail === 'function' && openEmail(m.id), 300); } });
  }
  for (const [k, one, many, lvl, tag] of TODO) {
    if (k === 'unsigned' && unsigned.length) continue;   // listed one by one above
    if (rc[k] > 0) items.push({ key: `todo:${k}:${rc[k]}`, lane: 'rxnt', doneHere: true, urg: lvl, sec: 'rx', at: new Date().toISOString(), kind: 'rx', icon: I.check, title: `${rc[k]} ${rc[k] > 1 ? many : one}`, tag,
      sub: { awaiting: 'Finish the encounter so the biller can bill it', unposted: 'Card charged, not applied to a visit yet' }[k] || 'Waiting in RxNT', action: ['Open in RxNT', () => window.api.openRxnt(tag === 'Billing' ? (k === 'awaiting' ? 'todo' : 'billing') : 'todo'), 'link'], open: (it) => { go('rx'); focusRx(it.title); } });
  }
  // Schedule changes that call for a message
  // A cancellation and a new booking for the same patient at the same time is RxNT moving the visit: not news.
  // One card per kind of news per appointment (older duplicates are folded in and marked done together).
  const openAll = alerts.filter((x) => !x.handled && !x.quiet && ALERT[x.kind] && ALERT[x.kind].action && Date.now() - new Date(x.at) < WEEK), dupIds = {};
  const open = openAll.filter((x) => { const k = x.appt && x.appt.appointmentId ? `${x.kind}|${x.appt.appointmentId}` : x.id; if (dupIds[k]) { dupIds[k].push(x.id); return false; } dupIds[k] = [x.id]; return true; });
  const handleAll = (a) => Promise.all((dupIds[a.appt && a.appt.appointmentId ? `${a.kind}|${a.appt.appointmentId}` : a.id] || [a.id]).map((id) => window.api.watchHandle(id)));
  const slot = (x) => `${(x.appt || {}).patientId}|${(x.appt || {}).start}`;
  const newSlots = new Set(open.filter((x) => x.kind === 'new').map(slot)), cxSlots = new Set(open.filter((x) => x.kind === 'cancelled').map(slot));
  const pool = Object.values(range || {}).flatMap((x) => x.items || []);
  const rebooked = (appt) => pool.some((v) => category(v) !== 'cancelled' && samePatient(v, appt) && v.appointmentId !== appt.appointmentId && Math.abs(new Date(v.start) - new Date(appt.start)) <= 14 * 864e5);
  for (const a of open.filter((x) => !((x.kind === 'new' && cxSlots.has(slot(x))) || (x.kind === 'cancelled' && (newSlots.has(slot(x)) || rebooked(x.appt || {})))))) {
    const A = ALERT[a.kind];
    if (a.kind === 'newpatient') { const p = patients.find((x) => x.key === a.key); items.push({ key: 'a:' + a.id, lane: 'day', sec: 'schedule', at: a.at, kind: 'change', icon: `<svg viewBox="0 0 24 24">${A.icon}</svg>`, title: a.text.replace('New patient in RxNT: ', ''), tag: 'New Patient', sub: `Registered in RxNT · ${ago(a.at)}`, action: p ? ['Open Patient', () => { go('patients'); openPatient(p); }] : null, done: () => window.api.watchHandle(a.id) }); continue; }
    const appt = a.appt || {}, rec = recordFor(appt);
    if (rec && rec.dnt) continue;
    items.push({ key: 'a:' + a.id, lane: 'day', apptStart: appt.start, sec: 'schedule', at: a.at, kind: 'change', icon: `<svg viewBox="0 0 24 24">${A.icon}</svg>`, title: `${A.label}: ${fullName(appt)}`, sub: `${appt.start ? fmtDateShort(appt.start) + ', ' + fmtTime(appt.start) : ''} · ${ago(a.at)}`,
      action: digits(appt.phone).length === 10 ? [A.action[1], () => messageModal({ ...appt, rec, cat: a.kind === 'new' ? 'pending' : 'cancelled' }, A.action[0])] : null, done: () => handleAll(a) });
  }
  // Batches: tomorrow's reminders, today's review requests
  const sentSinceDay = (phone, day) => history.some((h) => h.ok && digits(h.phone) === digits(phone) && new Date(h.at) >= parseYmd(day).getTime() - 864e5);
  const textable = (v) => { const r = recordFor(v); return digits((r && r.phoneSource === 'Typed' && r.phone) || v.phone).length === 10 && !(r && r.dnt); };
  const tm = ((range[tomorrow] || {}).items || []).filter((v) => ['booked', 'confirmed'].includes(stateOf(v)) && textable(v) && !sentSinceDay(v.phone, today));
  if (tm.length) items.push({ key: 'send:tm:' + ymd(), lane: 'day', sec: 'send', at: new Date().toISOString(), kind: 'batch', icon: I.bell, title: `Send ${tm.length} reminder${tm.length > 1 ? 's' : ''} for tomorrow`, sub: tm.slice(0, 4).map(fullName).join(', ') + (tm.length > 4 ? ` +${tm.length - 4}` : ''), action: ['Review and send', () => { go('visits'); loadDay(tomorrow); }] });
  const td = (range[today] || {}).items || [];
  const rv = td.filter((v) => statusOf(v) === 'seen' && textable(v) && !lastReview(v.phone) && !sentSinceDay(v.phone, today));
  if (rv.length) items.push({ key: 'send:rv:' + ymd(), lane: 'day', sec: 'send', at: new Date().toISOString(), kind: 'batch', icon: I.check, title: `Send ${rv.length} Google Review Request${rv.length > 1 ? "s" : ""}`, sub: rv.slice(0, 4).map(fullName).join(', ') + (rv.length > 4 ? ` +${rv.length - 4}` : ''), action: ['Review and send', () => { go('visits'); loadDay(today); }] });
  // Fixes for this week's patients
  const seen = new Set();
  for (const d of Object.keys(range).sort()) for (const v of (range[d].items || [])) {
    if (seen.has(v.patientId) || category(v) === 'cancelled') continue; seen.add(v.patientId);
    const r = recordFor(v); if (!r || r.dnt) continue;
    const fix = !digits(r.phone) ? 'No phone number' : (r.age != null && r.age < 18 && r.contactType !== 'parent') ? 'Minor · parent not set' : null;
    if (fix) items.push({ key: 'fix:' + r.key, lane: 'day', sec: 'fix', at: v.start, kind: 'fix', icon: I.edit, title: fullName(r), sub: `${fix} · visit ${fmtDateShort(v.start)}`, action: ['Fix', () => openPatient(r)] });
  }
  items.sort((a, b) => new Date(b.at) - new Date(a.at));   // newest first within each group
  // Color by urgency (red: now, amber: today, green: when you can), hide snoozed, red first.
  // Later hides an item until its time; "Done here" (a snooze years ahead) hides it until it changes in RxNT
  // (its key includes what it says, e.g. the count), since some RxNT items can't be cleared from this app.
  const visible = items.filter((i) => !(i.key && snoozed[i.key]));
  const later = items.filter((i) => i.key && snoozed[i.key] && snoozed[i.key] < Date.now() + DONE_HERE_MIN).map((i) => ({ ...i, until: snoozed[i.key] })).sort((a, b) => a.until - b.until);
  visible.forEach((i) => { const L = i.key && laterN && laterN[i.key]; if (L) i.laterN = L.n;
    if (i.key && woke && woke[i.key]) { i.woke = true; i.tag = L && L.n > 1 ? `Back · put off ${L.n}×` : 'Back from Later'; if (L && L.n > 1) i.sub = `${i.sub} · first put off ${new Date(L.first).toLocaleDateString([], { weekday: 'short' })}`; } });
  visible.forEach((i) => { i.urg = i.urg || urgency(i); });
  const RANK = { red: 0, amber: 1, green: 2 };
  visible.sort((a, b) => RANK[a.urg] - RANK[b.urg] || new Date(b.at) - new Date(a.at));
  return { items: visible, later, alerts, range, texts, calls, rx, st };
}

async function loadToday() {
  $('today-hello').textContent = hello();
  $('today-date').textContent = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  loadChecklist(); loadNotes();
  if (!$('today-lanes').children.length) $('today-lanes').innerHTML = '<div class="loading-line"><span class="spinner"></span>Getting your day ready…</div>';
  const d = await loading(gatherToday);
  todayItems = d.items; todayLater = d.later || []; todaySync = await window.api.syncStatus();
  const doneN = await window.api.doneGet().catch(() => 0);
  paintToday(d, doneN);
  paintNeeds(todaySync); paintStale(todaySync); paintChanges(d.alerts); paintFresh(todaySync);
  window.api.watchRead();
}

// Each panel says how fresh it is. While a part is being re-read and what's on screen is older than 10 minutes,
// the panel is dimmed and says "Updating…", so old information never passes for current. It repaints when done.
function paintFresh(st) {
  if (!st || !st.fresh) return;
  const one = (id, keys) => {
    const el = $(id); if (!el) return;
    const ts = keys.map((k) => st.fresh[k]).filter(Boolean), at = ts.length ? Math.min(...ts) : null, run = keys.some((k) => st.running && st.running[k]);
    const old = !at || Date.now() - at > 10 * 60000, panel = el.closest('.panel');
    if (panel) panel.classList.toggle('refreshing', run && old);
    el.className = 'fresh' + (run ? ' run' : !at || Date.now() - at > 30 * 60000 ? ' old' : '');
    el.innerHTML = run ? '<span class="spinner"></span>Updating…' : at ? `Updated ${esc(fmtTime(new Date(at)))}` : 'Not read yet';
    el.title = at ? `Last read ${new Date(at).toLocaleString()}` : '';
  };
  one('fresh-attn', ['comms', 'rx', 'portal']); one('fresh-visits', ['schedule']);
}
let freshPrev = {}, freshT = null;
window.api.onSync((st) => {
  if (view !== 'today') { freshPrev = (st && st.running) || {}; return; }
  paintFresh(st);
  const finished = Object.keys(freshPrev).some((k) => freshPrev[k] && !(st.running || {})[k]);
  freshPrev = (st && st.running) || {};
  if (finished) { clearTimeout(freshT); freshT = setTimeout(loadToday, 400); }
});

// Why prescriptions aren't showing, in plain words.
const rxProblem = (rx) => (rx.error === 'signin' ? 'Sign in to RxNT' : rx.error ? 'Couldn\'t read RxNT · retrying' : 'Checking RxNT…');

/* ---------- Today: Next up, the five lanes, focus meter, all caught up ---------- */
// Lanes always in this order. Counts here are the sidebar badges too (one source, so they never disagree).
// Lanes open their section on To Do (whatever filter was left on), and an item opens that exact item.
const FILTER_OF = { calls: 'ca-filter', texts: 'tx-filter', emails: 'em-filter', faxes: 'fx-filter', portal: 'pm-filter' };
function goTodo(v) { go(v); const f = FILTER_OF[v]; if (!f) return; const b = document.querySelector(`#${f} [data-f="needs"]`); if (b && !b.classList.contains('on')) setTimeout(() => b.click(), 30); }
function focusCall(phone) { goTodo('calls'); let n = 0; const t = setInterval(() => { const r = document.querySelector(`#view-calls .call-row[data-phone="${phone}"]`); if (r || ++n > 20) { clearInterval(t); if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); } } }, 150); }
// Same order as the sidebar (Almas, Dec 2): Calls, Messages (Texts | Patient Portal), Faxes, Emails, RxNT Tasks.
const LANES_ALL = [
  { k: 'calls', name: 'Calls', ic: () => I.phone, view: 'calls' },
  { k: 'texts', name: 'Messages', ic: () => I.msg, view: 'texts' },
  { k: 'faxes', name: 'Faxes', ic: () => FAX_IC, view: 'faxes' },
  { k: 'emails', name: 'Emails', ic: () => I.mail, view: 'emails' },
  { k: 'rxnt', name: 'RxNT Tasks', ic: () => I.pill, view: 'rx' },
];
// Top row = the inbox (what came in). RxNT Tasks is our own work, so it sits in the bottom row with Patients Today.
const LANES = LANES_ALL.filter((L) => L.k !== 'rxnt');
let msgTab = null, lnSwPrev = null;   // Messages lane: 'text' or 'portal' (null = whichever has the longest wait)
const LANE_BADGE = { calls: 'nb-calls', texts: 'nb-texts', faxes: 'nb-faxes', rxnt: 'nb-rx', emails: 'nb-emails' };
// Rough minutes each kind of item takes, for "about 15 min to catch up" (rounded so it feels doable).
const MINS = { call: 3, text: 2, email: 3, fax: 1.5, rx: 2, portal: 2, change: 2, batch: 3, fix: 2 };
let laneForce = false, laneCounts = null, todayLater = [], laneHold = null, lanePending = null;
function laneCountsFrom(d) {
  const by = {}; for (const L of LANES_ALL) by[L.k] = d.items.filter((i) => i.lane === L.k && !i.info).length;   // info lines (spam count, other emails) never count
  // Emails: everything in the inbox (not only the newest few shown), less what's on Later.
  const G = (d.st || {}).gmail || {};
  if (G.connected && G.todo != null) by.emails = Math.max(by.emails, G.todo - d.later.filter((i) => i.lane === 'emails').length);
  by.portal = d.items.filter((i) => i.chan === 'portal' && !i.info).length; by.textsOnly = (by.texts || 0) - by.portal;
  return by;
}
const aboutMins = (m) => (m <= 0 ? '' : m < 5 ? 'a few minutes' : m < 60 ? `about ${Math.round(m / 5) * 5} min` : `about ${Math.floor(m / 60)} h${Math.round((m % 60) / 15) * 15 ? ` ${Math.round((m % 60) / 15) * 15} min` : ''}`);
function paintToday(d, doneN) {
  const counts = laneCountsFrom(d); laneCounts = { at: Date.now(), ...counts };
  for (const L of LANES_ALL) navBadge(LANE_BADGE[L.k], counts[L.k]); msgCounts.texts = counts.textsOnly; msgCounts.portal = counts.portal; paintMsgSwitch();
  const dayItems = d.items.filter((i) => i.lane === 'day');   // fixes count only as tags on the visit (not in the totals)
  const total = LANES_ALL.reduce((n, L) => n + counts[L.k], 0) + dayItems.filter((i) => i.sec !== 'fix').length;
  navBadge('nb-today', total);
  paintFocus(d, counts, total, doneN);
  // Lanes repaint only when the mouse isn't over them (nothing moves under your cursor); a waiting repaint runs on leave.
  const lanesEl = $('today-lanes');
  try { paintRxPanel(d, counts); } catch (e) { console.error(e); }
  if (lanesEl.matches(':hover') && lanesEl.dataset.ready && !laneForce) { lanePending = () => paintLanes(d, counts); clearTimeout(laneHold); laneHold = setTimeout(() => { if (lanePending) { const f = lanePending; lanePending = null; f(); } }, 20000); }
  else paintLanes(d, counts);
  laneForce = false;
  paintNext(d);
  paintLaterLine();
  paintDay(d, dayItems);
}
lanesHoverInit();
function lanesHoverInit() { const el = $('today-lanes'); if (el) el.addEventListener('mouseleave', () => { if (lanePending) { const f = lanePending; lanePending = null; clearTimeout(laneHold); setTimeout(f, 250); } }); }

// Focus meter: done today out of done + left, and how long the rest should take.
function paintFocus(d, counts, total, doneN) {
  const el = $('today-focus'); el.classList.remove('hidden');
  const mins = d.items.reduce((m, i) => m + (MINS[i.kind] || 2), 0) + Math.max(0, counts.emails - d.items.filter((i) => i.lane === 'emails').length) * MINS.email;
  const done = doneN || 0, all = done + total, pct = all ? done / all : 1;
  const C = 2 * Math.PI * 18; $('fm-fg').style.strokeDasharray = `${C}`; $('fm-fg').style.strokeDashoffset = `${C * (1 - pct)}`;
  $('fm-n').textContent = all ? `${done}/${all}` : '✓';
  // Never "All caught up" while a source is out of date or still being checked (same words as the lanes).
  const stl = staleSources(todaySync), chk = Object.values((todaySync || {}).accounts || {}).some((a) => a && ['checking', 'retrying'].includes(a.state));
  $('fm-left').textContent = total ? `${total} thing${total > 1 ? 's' : ''} left` : stl.length ? `${stl.map((x) => x.name).join(', ')} not updated` : chk ? 'Checking…' : 'All caught up';
  const putOff = d.items.filter((i) => (i.laterN || 0) >= 2).length;
  if (putOff) $('fm-left').textContent += ` · ${putOff} put off twice`;
  const td = ((d.range[ymd()] || {}).items || []).filter((v) => category(v) !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const nextV = td.find((v) => new Date(v.start) > Date.now());
  $('fm-sub').textContent = td.length ? `${td.length} visit${td.length > 1 ? 's' : ''} today${nextV ? ` · next at ${fmtTime(new Date(nextV.start))}` : ` · last was ${fmtTime(new Date(td[td.length - 1].start))}`}` : 'No visits today';
  // Click: what the "things left" are, by section; each line opens that section's To Do.
  el.title = 'What\'s left';
  el.onclick = (e) => { e.stopPropagation(); const P = $('popover'), r = el.getBoundingClientRect();
    const rows = [['Calls', counts.calls, 'calls'], ['Messages', (counts.texts || 0), 'texts'], ['Faxes', counts.faxes, 'faxes'], ['Emails', counts.emails, 'emails'], ['RxNT Tasks', counts.rxnt, 'rx'], ['Schedule changes', d.items.filter((i) => i.lane === 'day').length, 'visits']].filter(([, n]) => n);
    P.innerHTML = `<div class="menu left-menu"><div class="menu-title">Left today</div>${rows.map(([l, n, v]) => `<button data-v="${v}"><span>${l}</span><b>${n}</b></button>`).join('') || '<p class="muted small" style="padding:8px 10px">Nothing left.</p>'}</div>`;
    P.style.width = '230px'; P.style.left = `${Math.min(r.left, innerWidth - 242)}px`; P.style.top = `${r.bottom + 6}px`; P.classList.remove('hidden');
    P.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { hidePopover(); P.style.width = ''; goTodo(b.dataset.v); })); };
}

// Next up: the single most urgent thing, with its channel shown by the icon (message, phone, envelope, fax).
const ACT_IC = { msg: () => I.msg, phone: () => I.phone, mail: () => I.mail, fax: () => FAX_IC, link: () => I.ext || '' };
function paintNext(d) {
  const el = $('today-next'), top = d.items.find((i) => i.lane !== 'day' && !i.info) || null;
  if (!top) { el.innerHTML = ''; el.dataset.sig = ''; return; }
  const quick = MINS[top.kind] && MINS[top.kind] <= 2 ? 'about 2 min' : '';
  const waited = top.at && hoursSince(top.at) >= 2 ? `waiting ${waitLabel(top.at)}` : '';
  const sig = [top.key, top.title, top.sub, waited || quick, !!top.action, !!top.done, !!top.doneHere].join('|');
  if (el.dataset.sig === sig && el.firstElementChild) return; el.dataset.sig = sig;
  el.innerHTML = `<div class="next-strip u-${top.urg}"><span class="ns-tag">Next up</span><span class="ns-ic">${top.icon || ''}</span><div class="ns-w"><div class="ns-top"><b>${esc(top.title)}</b>${quick || waited ? `<em>${esc(waited || quick)}</em>` : ''}</div><span>${esc(top.sub.replace(/ · \d+\s?\w+ ago$/, ''))}</span></div>
    <div class="ns-acts">${top.action ? `<button class="btn primary act">${(ACT_IC[top.action[2]] || (() => ''))()}${esc(top.action[0])}</button>` : ''}${top.key ? `<button class="btn soft later">${I.clock || ''}Later</button>` : ''}${top.done || top.doneHere ? `<button class="btn soft done">${I.check}${top.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}</div></div>`;
  if (top.action) el.querySelector('.act').onclick = top.action[1];
  if (top.key) el.querySelector('.later').onclick = (e) => laterMenu(e.currentTarget, top);
  if (top.done || top.doneHere) el.querySelector('.done').onclick = (e) => markTodayDone(top, e.currentTarget, el.firstElementChild);
}

// The lanes: fixed order; an empty lane becomes a slim "✓ clear" chip in its place; each shows up to 5 items
// (full names, two-line previews) and "See all N" opens the section. Everything clear → "All caught up".
function paintLanes(d, counts) {
  const el = $('today-lanes'), stale = staleSources(todaySync), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const first = !el.dataset.ready; el.dataset.ready = '1';
  const busy = LANES.filter((L) => counts[L.k] > 0);
  const checking = Object.entries((todaySync || {}).accounts || {}).filter(([, a]) => a && ['checking', 'retrying'].includes(a.state)).length;
  if (!busy.length) {
    el.className = 'lanes all-clear-mode';
    if (stale.length || checking) { el.innerHTML = `<div class="caught partial"><div class="cu-ic">${I.clock || I.bell}</div><div class="cu-t"><b>Nothing waiting so far</b><p>${stale.length ? `Couldn't check ${esc(stale.map((x) => x.name).join(', '))} yet. The app keeps trying.` : 'Still checking a few places.'}</p></div></div>`; return; }
    paintCaughtUp(el, d);
    return;
  }
  el.className = 'lanes';
  const prevKeys = new Set([...el.querySelectorAll('.ln-item')].map((x) => x.dataset.key));
  const html = groupChips(LANES.map((L, li) => {
    const n = counts[L.k];
    if (!n) return `<button class="lane-chip lc-${L.k}" data-view="${L.view}"><span class="lc-ic">${I.check}</span>${esc(L.name)} clear</button>`;
    let all = d.items.filter((i) => i.lane === L.k), sw = '', view = L.view;
    // Messages: texts and portal messages never mixed; a switch shows one kind (opens on the longest wait).
    if (L.k === 'texts') { const tx = all.filter((i) => i.chan !== 'portal'), pm = all.filter((i) => i.chan === 'portal');
      const oldest = (a) => Math.min(...a.filter((i) => !i.info).map((i) => +new Date(i.at || Date.now())), Infinity);
      const tab = msgTab || (pm.length && (!tx.length || oldest(pm) < oldest(tx)) ? 'portal' : 'text');
      all = tab === 'portal' ? pm : tx; view = tab === 'portal' ? 'portal' : 'texts';
      sw = `<div class="ln-switch" role="tablist" data-on="${lnSwPrev || tab}" data-to="${tab}"><button data-tab="text" class="${tab === 'text' ? 'on' : ''}">Texts <i>${tx.filter((i) => !i.info).length}</i></button><button data-tab="portal" class="${tab === 'portal' ? 'on' : ''}">Portal <i>${pm.length}</i></button></div>`; }
    const list = all.sort((a, b) => (a.info ? 1 : 0) - (b.info ? 1 : 0)).slice(0, 10);
    const emptyTab = L.k === 'texts' && !list.length ? `<div class="ln-empty">${I.check}<span>${view === 'portal' ? 'No portal messages waiting' : 'No texts waiting'}</span></div>` : '';   // trimmed to what fits after drawing (fitLanes)
    const shown = all.filter((i) => !i.info).length;
    return `<section class="lane ln-${L.k}" style="--i:${li}"><button class="ln-head" data-view="${view}"><span class="ln-ic">${L.ic()}</span><b>${esc(L.name)}</b><em>${n}</em></button>${sw}
      <div class="ln-items">${emptyTab}${list.map((it) => laneItemHTML(it, prevKeys)).join('')}</div>
      <button class="ln-more" data-view="${view}" data-n="${shown}">View all ${shown} →</button></section>`;
  }));
  morphLanes(el, html);
  requestAnimationFrame(fitLanes);
  if (first && !reduce) el.classList.add('enter');
  el.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => goTodo(b.dataset.view)));
  el.querySelectorAll('.ln-switch [data-tab]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); if (b.classList.contains('on')) return; msgTab = b.dataset.tab; laneForce = true; paintLanes(d, counts);
    const items = el.querySelector('.ln-texts .ln-items, [data-lane="texts"] .ln-items'); if (items) { items.classList.remove('swap-in'); void items.offsetWidth; items.classList.add('swap-in'); } }));
  // The thumb starts where it was and slides to the chosen tab (same motion as every other switch).
  el.querySelectorAll('.ln-switch[data-to]').forEach((w) => { lnSwPrev = w.dataset.to; if (w.dataset.on !== w.dataset.to) requestAnimationFrame(() => requestAnimationFrame(() => { w.dataset.on = w.dataset.to; })); });
  bindLaneItems(el, d);
}

// Refresh in place: cards that didn't change stay the same elements (so a card under the mouse keeps its hover
// and its open preview); only changed or new ones are swapped in. A different set of lanes redraws as before.
function morphLanes(el, html) {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const sig = (root) => [...root.children].map((c) => c.className.replace(/\s+(enter|swap-in)\b/g, '')).join('|');
  if (!el.children.length || sig(el) !== sig(tpl.content)) { el.innerHTML = html; return; }
  const clean = (n) => { const c = n.cloneNode(true); c.classList.remove('new', 'beat2'); c.removeAttribute('data-hb'); c.removeAttribute('style'); return c.outerHTML; };
  [...tpl.content.children].forEach((nu, i) => {
    const old = el.children[i];
    if (!nu.classList.contains('lane') || old.children.length !== nu.children.length) { if (old.outerHTML !== nu.outerHTML) old.replaceWith(nu); return; }
    // Everything but the cards: head, switch and "View all" are small, so they're replaced only if different.
    [...nu.children].forEach((part, j) => { if (part.classList.contains('ln-items')) return; const o = old.children[j]; if (o && o.outerHTML !== part.outerHTML) o.replaceWith(part); });
    const oi = old.querySelector('.ln-items'), ni = nu.querySelector('.ln-items'); if (!oi || !ni) return;
    const byKey = new Map([...oi.children].filter((c) => c.dataset.key).map((c) => [c.dataset.key, c]));
    const next = [...ni.children].map((c) => { const o = c.dataset.key && byKey.get(c.dataset.key); return o && clean(o) === clean(c) ? o : c; });
    if (next.length !== oi.children.length || next.some((c, k) => c !== oi.children[k])) oi.replaceChildren(...next);
  });
}
// One card look for every lane (and the RxNT Tasks panel): name, one tag, how long it waited, a one-line preview.
function laneItemHTML(it, prevKeys) {
  return `<div class="ln-item ${it.woke && Date.now() - (window.beatWokeAt || 0) < 20000 ? 'beat2' : ''} u-${it.urg} ${it.info ? 'info' : ''} ${prevKeys.size && !prevKeys.has(it.key) ? 'new' : ''}" data-key="${esc(it.key || '')}" role="button" tabindex="0">
        <div class="lni-t"><b>${esc(it.title)}</b>${it.tag ? `<i class="lni-tag">${tagIcon(it.tag)}${esc(it.tag)}</i>` : ''}${ageTag(it)}</div><p>${esc(ageTag(it) ? String(it.sub).replace(/\s*·\s*(\d+\s?(m|min|h|d|w)|just now|yesterday)( ago)?$/i, '') : it.sub)}</p>
        ${it.key || it.done || it.doneHere ? `<button class="lni-more" title="More" aria-label="More options">⋯</button>` : ''}</div>`;
}
function bindLaneItems(scope, d) {
  // Hover (after a short pause): if the name or preview is cut off, an exact copy of the card opens over it and
  // grows to show everything; on leaving it shrinks back to the card's size and only then disappears, so there's
  // never a fade with two layers of text showing through each other.
  scope.querySelectorAll('.ln-item:not([data-hb])').forEach((row) => {
    row.dataset.hb = '1';
    let t = null, pk = null;
    const close = () => { clearTimeout(t); const el = pk; pk = null; if (!el) return;
      el.classList.remove('open'); el.style.height = el.dataset.h + 'px'; el.style.top = el.dataset.top + 'px';
      const done = () => el.remove(); el.addEventListener('transitionend', done, { once: true }); setTimeout(done, 300); };
    row.onmouseenter = () => { close(); t = setTimeout(() => {
      const p = row.querySelector('p'), b = row.querySelector('.lni-t b'); if (!p || !row.isConnected || !row.matches(':hover')) return;
      if (p.scrollWidth <= p.clientWidth + 1 && (!b || b.scrollWidth <= b.clientWidth + 1)) return;
      const r = row.getBoundingClientRect(); pk = row.cloneNode(true); pk.classList.add('lni-peek'); pk.removeAttribute('data-key');
      Object.assign(pk.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      pk.dataset.h = r.height; pk.dataset.top = r.top;
      document.body.appendChild(pk);
      const m = pk.cloneNode(true); m.classList.add('measure'); m.style.visibility = 'hidden'; document.body.appendChild(m); const full = m.offsetHeight; m.remove(); void pk.offsetHeight;   // measured on a hidden copy, so the real one only ever animates between two fixed heights
      const room = innerHeight - 10, top = r.top + full > room ? Math.max(10, room - full) : r.top;
      requestAnimationFrame(() => { if (!pk) return; pk.classList.add('open'); pk.style.height = full + 'px'; pk.style.top = top + 'px'; });
    }, 380); };
    row.onmouseleave = close; row.addEventListener('mousedown', () => { clearTimeout(t); if (pk) { pk.remove(); pk = null; } });
  });
  scope.querySelectorAll('.ln-item').forEach((row) => {
    const it = d.items.find((x) => x.key === row.dataset.key); if (!it) return;
    row.onclick = (e) => { if (e.target.closest('.lni-more')) return; (it.open || (it.action && it.action[1]) || (() => {}))(it); };
    row.onkeydown = (e) => { if (e.key === 'Enter') row.onclick(e); };
    // One always-visible ⋯ per card (Later / Mark Done or Dismiss Here) instead of hover buttons over the text.
    const mo = row.querySelector('.lni-more'); if (mo) mo.onclick = (e) => { e.stopPropagation(); const btn = e.currentTarget, P = $('popover'), r = btn.getBoundingClientRect();
      P.innerHTML = `<div class="menu lni-menu">${it.key ? '<button data-a="later">Later…</button>' : ''}${it.done || it.doneHere ? `<button data-a="done">${it.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}${it.action ? `<button data-a="act">${esc(it.action[0])}</button>` : ''}</div>`;
      P.style.width = '190px'; P.style.left = `${Math.max(8, Math.min(r.right - 190, innerWidth - 198))}px`; P.style.top = `${r.bottom + 4}px`; P.classList.remove('hidden');
      P.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { const a = b.dataset.a; hidePopover(); P.style.width = '';
        if (a === 'later') setTimeout(() => laterMenu(btn, it), 30); else if (a === 'done') markTodayDone(it, btn, row); else it.action[1](it); })); };
  });
}
// RxNT Tasks (bottom row): the same calm cards; overdue ones still go to Next Up.
function paintRxPanel(d, counts) {
  const box = $('today-rx'); if (!box) return;
  const all = d.items.filter((i) => i.lane === 'rxnt'), n = counts.rxnt || 0;
  $('rxp-n').textContent = n ? `${n} waiting` : '';
  $('rxp-all').onclick = () => goTodo('rx');
  const prevKeys = new Set([...box.querySelectorAll('.ln-item')].map((x) => x.dataset.key));
  box.innerHTML = all.length ? all.slice(0, 12).map((it) => laneItemHTML(it, prevKeys)).join('') : `<div class="rxp-empty">${I.check}<b>RxNT Tasks clear</b><span>Refill requests and RxNT to-dos show up here.</span></div>`;
  bindLaneItems(box, d);
}

// How long it has waited, as a small tag: terracotta only when overdue (the card itself stays the same).
function ageTag(it) {
  if (it.info || !it.at) return ''; const m = (Date.now() - new Date(it.at)) / 60000; if (m < 30 || it.kind === 'rx') return '';
  const t = m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
  return `<i class="lni-age a-${it.urg || 'green'}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 1.5"/></svg>${t}</i>`;
}
// Each lane shows as many items as fit in its half of the page (no empty gaps, nothing cut off); the rest are behind "See all".
function fitLanes() {
  document.querySelectorAll('#today-lanes .lane').forEach((ln) => {
    const box = ln.querySelector('.ln-items'); if (!box) return; const bottom = box.getBoundingClientRect().bottom;
    const items = [...box.children]; items.forEach((x) => (x.style.display = ''));
    items.forEach((x, i) => { if (i >= 4 || (i > 0 && x.getBoundingClientRect().bottom > bottom + 1)) x.style.display = 'none'; });   // at most 4, never cut off
    // "View N more" only when something is actually hidden; the heading still opens the section.
    const more = ln.querySelector('.ln-more'); if (more) { const n = +more.dataset.n || 0, shown = items.filter((x) => x.style.display !== 'none' && !x.classList.contains('info')).length, hid = n - shown;
      more.textContent = hid > 0 ? `View ${hid} more →` : ''; more.style.visibility = hid > 0 ? '' : 'hidden'; }
  });
}
addEventListener('resize', () => { if (view === 'today') requestAnimationFrame(fitLanes); });
// How many items a lane shows so Today fits one window: more on tall screens, fewer when lanes wrap to two rows.
function laneCap(nBusy) { const w = ($('today-lanes').clientWidth || innerWidth), perRow = Math.max(1, Math.floor((w + 14) / (184 + 14))), rows = Math.ceil(nBusy / perRow);
  const h = innerHeight; return rows > 1 ? 2 : h >= 1050 ? 4 : h >= 860 ? 3 : 2; }
// Cleared lanes next to each other stack into one small column (in their place), so busy lanes get the width.
function groupChips(parts) { let out = '', run = []; const flush = () => { if (run.length) out += `<div class="chip-stack">${run.join('')}</div>`; run = []; };
  for (const p of parts) { if (p.startsWith('<button class="lane-chip')) run.push(p); else { flush(); out += p; } } flush(); return out; }
// All caught up: a calm card with today's totals and one encouraging line (rotates; never names patients).
const CHEERS = [
  "That's everything. Patients heard back fast today.", 'Inbox zero. Nicely done.', 'All handled. Take a breath.', 'Clear desk, clear head.',
  'Nothing waiting. Good time for a stretch.', 'Everyone has an answer. Well done.', 'Caught up. The next thing can wait for you.', 'All clear. Steady work today.',
];
async function paintCaughtUp(el, d) {
  const h = await window.api.historyAll({ days: 1 }).catch(() => []), today = new Date().toDateString();
  const done = h.filter((x) => new Date(x.at).toDateString() === today && x.ok && !x.sys);
  const n = { texts: done.filter((x) => x.cat === 'Texts' || x.cat === 'Reviews').length, faxes: done.filter((x) => /saved to chart|filed/i.test(x.title)).length, calls: done.filter((x) => x.cat === 'Calls').length, emails: done.filter((x) => x.cat === 'Emails').length };
  const line = CHEERS[(new Date().getDate() + new Date().getHours()) % CHEERS.length];
  const stats = [[n.texts, 'texts sent'], [n.faxes, 'faxes filed'], [n.calls, 'calls handled'], [n.emails, 'emails']].filter(([c]) => c);
  const cheer = todayHadItems && !matchMedia('(prefers-reduced-motion: reduce)').matches ? ' cheer' : '';
  el.innerHTML = `<div class="caught${cheer}"><div class="cu-ic">${I.check}</div><div class="cu-t"><b>All caught up</b><p>${esc(line)}</p></div>${stats.length ? `<div class="cu-stats">${stats.map(([c, l]) => `<button class="cu-stat"><em>${c}</em>${esc(l)}</button>`).join('')}</div>` : ''}</div>`;
  el.querySelectorAll('.cu-stat').forEach((b) => (b.onclick = () => go('history')));
  todayHadItems = false;
}

// "3 waiting until later": opens the list, each with when it comes back and Bring Back Now.
function paintLaterLine() {
  const el = $('today-later'), L = todayLater;
  el.classList.toggle('hidden', !L.length); if (!L.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<button class="ll-btn">${I.clock || ''}${L.length} waiting until later</button>`;
  el.querySelector('.ll-btn').onclick = (e) => {
    const P = $('popover'), r = e.currentTarget.getBoundingClientRect();
    const when = (t) => (new Date(t).toDateString() === new Date().toDateString() ? fmtTime(new Date(t)) : new Date(t).toLocaleDateString([], { weekday: 'short' }) + ' ' + fmtTime(new Date(t)));
    P.innerHTML = `<div class="menu later-list"><div class="menu-title">Waiting until later</div>${L.map((it, i) => `<div class="ll-row"><span><b>${esc(it.title)}</b><small>Back ${esc(when(it.until))}</small></span><button class="btn soft small" data-i="${i}">Bring Back</button></div>`).join('')}</div>`;
    P.style.left = `${Math.max(12, r.left)}px`; P.style.top = `${r.bottom + 6}px`; P.style.width = '340px'; P.classList.remove('hidden');
    P.querySelectorAll('[data-i]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'Bringing back…'; await window.api.snooze(L[+b.dataset.i].key, 0); hidePopover(); P.style.width = ''; toast('Back on your list'); (laneForce = true, loadToday()); }));
  };
}

// "Later": snooze an item, or for numbers not in your patients, ignore them for good.
function laterMenu(anchor, it) {
  const P = $('popover'), inHours = (h) => Date.now() + h * 36e5;
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
  // Snoozing hides it for a while; "add to checklist" turns it into a task with a reminder and a link back.
  // "In 3 hours", or "Before closing" when closing comes sooner; each choice shows the exact time.
  const close = (() => { const [h, m] = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number); const d = new Date(); d.setHours(h, m - 30, 0, 0); return d.getTime(); })();
  const mid = close > inHours(1) && close < inHours(3) ? ['Before Closing', close] : ['In 3 Hours', inHours(3)];
  const at = (t) => `<small>${esc(fmtTime(new Date(t)))}</small>`;
  const nextWeek = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(8, 0, 0, 0); return d.getTime(); })();
  const n = it.laterN || 0;
  // Put off twice already: no more Later, just the ways to settle it. Once: no "Next week".
  if (n >= 2) P.innerHTML = `<div class="menu when-menu"><div class="menu-title">Put off ${n}× already</div>${it.action ? '<button data-now="1"><i></i>Do It Now</button>' : ''}<button data-cl="1"><i></i>Add to Checklist With a Time</button>${it.doneHere || it.done ? '<button data-dh="1"><i></i>Done</button>' : ''}${it.unk && it.phone ? '<button data-ignore="1"><i></i>Ignore This Number</button>' : ''}</div>`;
  else P.innerHTML = `<div class="menu when-menu"><div class="menu-title">Bring it back</div><button data-t="${inHours(1)}"><i></i>In 1 Hour${at(inHours(1))}</button><button data-t="${mid[1]}"><i></i>${mid[0]}${at(mid[1])}</button><button data-t="${tomorrow()}"><i></i>Tomorrow Morning<small>8:00 AM</small></button>${n >= 1 ? '' : `<button data-t="${nextWeek}"><i></i>Next Week<small>Mon 8:00 AM</small></button>`}<button data-pick="1"><i></i>Pick a Time…</button><hr><button data-cl="1"><i></i>Add to Checklist</button>${it.doneHere ? '<button data-dh="1"><i></i>Done Here<small>stays in RxNT</small></button>' : ''}${it.unk && it.phone ? '<button data-ignore="1"><i></i>Ignore This Number</button>' : ''}</div>`;
  const r = anchor.getBoundingClientRect(); P.style.top = `${r.bottom + 6}px`; P.style.left = `${Math.max(12, r.right - 270)}px`; P.style.width = '270px'; P.classList.remove('hidden');
  P.querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    hidePopover(); P.style.width = '';
    if (b.dataset.now) { it.action[1](); return; }
    if (b.dataset.dh && it.done) { markTodayDone(it, b, document.createElement('div')); return; }
    if (b.dataset.cl && (it.laterN || 0) >= 2) { whenMenu(anchor, async (due) => { await addToChecklist(it, due); await window.api.snooze(it.key, DONE_HERE()); laneForce = true; loadToday(); }); return; }
    if (b.dataset.cl) { await addToChecklist(it); await window.api.snooze(it.key, tomorrow()); (laneForce = true, loadToday()); return; }
    if (b.dataset.dh) { await window.api.snooze(it.key, DONE_HERE()); toast('Done here. It stays in RxNT, and comes back only if it changes.', async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); (laneForce = true, loadToday()); return; }
    if (b.dataset.pick) { pickLaterTime(it); return; }
    if (b.dataset.ignore) { await window.api.ignoreNumber(it.phone, true); toast('Number ignored. It won\'t show here again.'); }
    else { const until = Number(b.dataset.t); document.querySelectorAll(`[data-key="${CSS.escape(it.key || '')}"]`).forEach((r) => r.classList.add('leaving')); await window.api.snooze(it.key, until); toast(`Later · back ${fmtTime(new Date(until))}`, async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); }
    (laneForce = true, loadToday());
  }));
}

// Your Day: schedule things to handle (changes, reminders to send, missing info), then one timeline of the day:
// visits, texts and emails scheduled to go out, checklist times and the wrap-up. A light day also shows tomorrow.
// Patients Today (Almas, Dec 1): two parts only. (1) One "To send" line: what we owe patients in writing
// (welcomes, new-time offers, reminders, review requests), reviewed and sent from one list. (2) The visits, in
// time order, each with at most two small tags; seen and cancelled fold into one line each. After office hours
// it shows the next day with visits ("Patients Tomorrow").
let dayFold = { seen: false, gone: false };
async function paintDay(d, dayItems) {
  const range = d.range, el = $('today-visits');
  const [eh, em] = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number), endToday = new Date(); endToday.setHours(eh, em || 0, 0, 0);
  const tdItems = (k) => ((range[k] || {}).items || []);
  let day = ymd();
  // Always today (Almas, Dec 2: no jumping to another day). After the last visit, a small line points to the next day with visits.
  const nextDay = Object.keys(range).sort().find((k) => k > ymd() && tdItems(k).some((v) => category(v) !== 'cancelled'));
  const isT = day === ymd(), lab = isT ? 'Today' : day === addDays(ymd(), 1) ? 'Tomorrow' : '· ' + parseYmd(day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const h2 = document.querySelector('.yourday .ph'); if (h2) h2.lastChild.textContent = 'Visits & Follow-ups';
  const vs = tdItems(day).slice().sort((a, b) => new Date(a.start) - new Date(b.start));
  linkMoves(vs, Object.values(range).flatMap((x) => x.items || []));
  // (1) To send
  const KINDS = [['welcome', 'welcome', 'welcomes', (it) => /^New booking/.test(it.title)], ['offer', 'new-time offer', 'new-time offers', (it) => it.sec === 'schedule' && /^Cancel|^No.?show|^Moved|^Resched/i.test(it.title)],
    ['newpt', 'new patient', 'new patients', (it) => it.tag === 'New Patient'], ['remind', 'reminder', 'reminders', (it) => /^send:tm:/.test(it.key || '')], ['review', 'review request', 'review requests', (it) => /^send:rv:/.test(it.key || '')],
    ['other', 'other', 'others', (it) => it.sec === 'schedule' || it.sec === 'send']];
  const used = new Set(), groups = KINDS.map(([k, one, many, f]) => { const list = dayItems.filter((it) => it.sec !== 'fix' && !used.has(it) && f(it)); list.forEach((x) => used.add(x)); return { k, one, many, list }; }).filter((g) => g.list.length);
  const countOf = (g) => (g.k === 'remind' || g.k === 'review' ? (+((g.list[0].title.match(/\d+/) || [])[0]) || g.list.length) : g.list.length);
  const sendLine = groups.length ? `<div class="pt-send"><span class="pt-sl">${I.send || I.msg}<b>To send</b></span><span class="pt-what">${groups.map((g) => { const n = countOf(g); return `${n} ${n > 1 ? g.many : g.one}`; }).join(' · ')}</span><button class="btn primary small" id="pt-review">Review &amp; Send</button></div>`
    : `<div class="pt-send quiet"><span class="pt-sl">${I.check}<b>Nothing to send</b></span></div>`;
  // (2) Visits with at most two tags
  const fixFor = {}; for (const it of dayItems.filter((x) => x.sec === 'fix')) fixFor[(it.key || '').slice(4)] = /phone/i.test(it.sub) ? 'no phone on file' : 'parent not set';
  const STATE_TAG = { notin: 'not checked in', seen: 'checked in', confirmed: 'confirmed', booked: '' };
  const active = vs.filter((v) => category(v) !== 'cancelled' && !v.movedTo), gone = vs.filter((v) => category(v) === 'cancelled' || v.movedTo);
  const seen = isT ? active.filter((v) => v.cat === 'seen' || stateOf(v) === 'seen') : [], upcoming = active.filter((v) => !seen.includes(v));
  const nextUp = isT ? active.find((v) => new Date(v.start) > Date.now()) : null;
  const row = (v) => { const st = stateOf(v), r = recordFor(v) || {}, tags = [];
    if (STATE_TAG[st]) tags.push([STATE_TAG[st], st === 'notin' ? 'warn' : st === 'seen' ? 'ok' : '']);
    if (fixFor[r.key]) tags.push([fixFor[r.key], 'warn']);
    if (/new|intake|initial/i.test(v.visitType || '')) tags.push(['first visit', '']);
    const past = isT && new Date(v.start) < Date.now(), nxt = isT && v === nextUp;
    return `<button class="pt-row ${past ? 'past' : ''} ${nxt ? 'next' : ''}" data-day="${day}"><time>${esc(fmtTime(v.start))}</time><b>${esc(fullName(v))}</b>${tags.slice(0, 2).map(([t, c]) => `<i class="pt-tag ${c}">${esc(t)}</i>`).join('')}</button>`; };
  const fold = (k, n, label, list) => n ? `<button class="pt-fold" data-f="${k}">${esc(`${n} ${label}`)}<i class="chev ${dayFold[k] ? 'up' : ''}"></i></button>${dayFold[k] ? `<div class="pt-folded">${list}</div>` : ''}` : '';
  el.innerHTML = sendLine + `<div class="pt-list">${upcoming.length ? nowLine(upcoming, isT, row) : `<div class="dl-quiet">${active.length ? 'Everyone has been seen' : `No visits ${lab.toLowerCase()}`}</div>`}</div>`
    + (!upcoming.length && nextDay ? `<button class="pt-next" data-day="${nextDay}">Next visits: ${esc(nextDay === addDays(ymd(), 1) ? 'tomorrow' : parseYmd(nextDay).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))} · ${tdItems(nextDay).filter((v) => category(v) !== 'cancelled').length}<span>→</span></button>` : '')
    + fold('seen', seen.length, 'seen', seen.map(row).join(''))
    + fold('gone', gone.length, gone.some((v) => v.movedTo) ? 'cancelled or moved' : 'cancelled', gone.map((v) => `<button class="pt-row x" data-day="${day}"><time>${esc(fmtTime(v.start))}</time><b>${esc(fullName(v))}</b><i class="pt-tag">${esc(v.movedTo ? movedLabel(v.movedTo, v.start).replace(/^Cancelled · moved/, 'moved') : 'cancelled')}</i></button>`).join(''));
  el.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { go('visits'); loadDay(b.dataset.day); }));
  el.querySelectorAll('.pt-fold').forEach((b) => (b.onclick = () => { dayFold[b.dataset.f] = !dayFold[b.dataset.f]; paintDay(d, dayItems); }));
  if ($('pt-review')) $('pt-review').onclick = () => sendList(groups, d, dayItems);
}
// A thin terracotta "now" line between visits at the current time (like a calendar's), today only.
function nowLine(list, isT, row) {
  if (!isT) return list.map(row).join('');
  let out = '', placed = false; const now = Date.now(), line = `<div class="pt-now"><time>${esc(fmtTime(new Date()))}</time><i></i></div>`;
  for (const v of list) { if (!placed && new Date(v.start) > now) { out += line; placed = true; } out += row(v); }
  return placed ? out : out + line;
}
// "Review & Send": every item we owe, grouped, each with its own action (texts always open their review first).
function sendList(groups, d, dayItems) {
  const all = groups.flatMap((g) => g.list);
  openModal(`<div class="send-head"><h2>To send</h2><button class="icon-btn" id="sl-x">${I.x}</button></div>
    <div class="sl-groups">${groups.map((g) => `<div class="sl-g"><p class="sec-label">${esc(g.many[0].toUpperCase() + g.many.slice(1))}</p>${g.list.map((it) => `<div class="dl-item" data-n="${all.indexOf(it)}"><span class="dl-ic">${it.icon || ''}</span><div class="dl-w"><b>${esc(it.title.replace(/^New booking: /, ''))}</b><small>${esc(it.sub || '')}</small></div><div class="dl-acts">${it.action ? `<button class="btn soft small act">${esc(it.action[0])}</button>` : ''}${it.done || it.key ? `<button class="btn ghost small dn">${it.done ? 'Mark Done' : 'Not Needed'}</button>` : ''}</div></div>`).join('')}</div>`).join('')}</div>
    <div class="actions"><span style="flex:1"></span><button class="btn" id="sl-close">Close</button></div>`);
  $('sl-x').onclick = $('sl-close').onclick = closeModal;
  $('modal').querySelectorAll('.dl-item').forEach((r) => { const it = all[+r.dataset.n];
    const a = r.querySelector('.act'); if (a) a.onclick = () => { closeModal(); setTimeout(() => it.action[1](it), 200); };
    const dn = r.querySelector('.dn'); if (dn) dn.onclick = (e) => { markTodayDone(it, e.currentTarget, r); r.classList.add('leaving'); setTimeout(() => { r.remove(); if (!$('modal').querySelector('.dl-item')) { closeModal(); loadToday(); } }, 160); }; });
}
function paintVisits() {}   // replaced by Your Day (paintDay)

// One line before each visit: what's still open for this patient, and when they were last seen.
let todayItems = [], todaySync = null;
// Sources that failed or haven't worked recently (during office hours, an hour is too long).
// What Today can't vouch for right now: any account that needs the user, can't confirm its data, or is offline
// (from the one status the app keeps per account). While any is listed, Today never says "All caught up".
function staleSources(st) {
  if (!st || !st.accounts) return [];
  const N = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity faxes' };
  return Object.entries(st.accounts).filter(([, a]) => a && ['needs', 'unconfirmed', 'offline'].includes(a.state))
    .map(([k, a]) => ({ name: N[k] || k, since: a.at ? Date.parse(a.at) : null, rxnt: k === 'rxnt', why: a.why }));
}
function visitBrief(v) {
  const d = digits(v.phone), name = fullName(v).toLowerCase(), out = [];
  for (const it of todayItems) {
    if (it.sec === 'rx' && it.rxItem && String(it.rxItem.patient || '').toLowerCase() === name) out.push(it.rxItem.kind === 'refill' ? 'refill pending' : it.rxItem.kind === 'failed' ? 'Prescription didn\'t send' : 'Rx pending');
    else if (d && it.phone === d && it.kind === 'text') out.push(`texted ${ago(it.at)}`);
    else if (d && it.phone === d && it.kind === 'call') out.push(`missed call ${ago(it.at)}`);
  }
  const rec = v.rec || recordFor(v), last = rec && rec.lastVisit && new Date(rec.lastVisit) < parseYmd(ymd()) ? new Date(rec.lastVisit) : null;
  if (last) out.push(`last seen ${last.toLocaleDateString([], { month: 'short', day: 'numeric' })}`);
  else if (/new/i.test(v.visitType || '')) out.push('first visit');
  return [...new Set(out)].slice(0, 3).join(' · ');
}

// The day as a strip: each visit its own block (colored by status), hour ticks, a "now" line, and free time
// labeled only when it's 30 minutes or more. Cancelled and moved visits are left out. Hidden when there's nothing to show.
function timeStrip(td) {
  const live = td.filter((v) => category(v) !== 'cancelled'); if (!live.length) return '';
  const S = settings.sync || {}, base = parseYmd(ymd()), at = (hm) => { const [h, m] = hm.split(':').map(Number); const d = new Date(base); d.setHours(h, m, 0, 0); return d.getTime(); };
  const endOf = (v) => (v.end ? new Date(v.end).getTime() : new Date(v.start).getTime() + 30 * 60000);
  const from = Math.min(at(S.busyStart || '08:00'), new Date(live[0].start).getTime()), to = Math.max(at(S.busyEnd || '17:00'), Math.max(...live.map(endOf)));
  const span = to - from, pct = (t) => ((t - from) / span) * 100, now = Date.now();
  let html = '', cursor = from, gaps = [];
  for (const v of live) {
    const s = new Date(v.start).getTime(), e = endOf(v);
    if (s - cursor >= 30 * 60000) gaps.push([cursor, s]);
    const st = stateOf(v), cls = st === 'seen' ? 'in' : st === 'confirmed' || v.confirmed ? 'conf' : st === 'notin' ? 'notin' : 'booked';
    // Colour by status: teal = checked in / now, sage = done, terracotta = started but not checked in, neutral = upcoming.
    const late = s < now && st !== 'seen' ? ' late' : '', done = st === 'seen' && e < now ? ' done' : '';
    html += `<button class="ts-b ${cls}${late}${done} ${e < now ? 'past' : s <= now && now < e ? 'live' : ''}" style="left:calc(${pct(s)}% + 1px);width:calc(${Math.max(0.8, pct(e) - pct(s))}% - 2px)" title="${esc(fmtTime(v.start))} · ${esc(fullName(v))} · ${esc(({ seen: 'Checked In', confirmed: 'Confirmed', notin: 'Not Checked In', booked: 'Booked' })[cls === 'conf' ? 'confirmed' : st] || st)}"></button>`;
    cursor = Math.max(cursor, e);
  }
  if (to - cursor >= 30 * 60000) gaps.push([cursor, to]);
  const labels = gaps.filter(([a, b]) => pct(b) - pct(a) >= 22 && b > now).map(([a, b]) => `<span class="ts-free" style="left:${pct(a)}%;width:${pct(b) - pct(a)}%">${now >= a ? 'Free now' : 'Free'} until ${esc(fmtTime(new Date(b)).replace(':00', ''))}</span>`).join('');
  const ticks = []; for (let t = Math.ceil(from / 3600e3) * 3600e3; t <= to; t += 3600e3) { const h = new Date(t).getHours(); ticks.push(`<i class="ts-tick" style="left:${pct(t)}%"><em>${h % 12 || 12}</em></i>`); }
  const marker = now > from && now < to ? `<i class="ts-now" style="left:${pct(now)}%"></i>` : '';
  return `<div class="timestrip2"><div class="ts-track">${html}${labels}${marker}</div><div class="ts-ticks">${ticks.join('')}</div></div>`;
}

// Progress: a running count of what's been finished today.
async function paintDone() {}   // the focus meter shows done today
async function bumpDone(n = 1) { await window.api.doneBump(n); if (view === 'today') paintDone(); }

$('tv-open').onclick = () => { go('visits'); loadDay(ymd()); };

$('today-refresh').onclick = async () => {
  $('today-refresh').classList.add('spin');
  await Promise.all([loading(() => window.api.watchCheck()), window.api.commsSync(), window.api.rxRefresh(), window.api.accounts()]);
  $('today-refresh').classList.remove('spin'); loadToday();
};
async function refreshTodayBadge() {
  try { const d = await gatherToday(); todayLater = d.later || []; const c = laneCountsFrom(d); laneCounts = { at: Date.now(), ...c };
    for (const L of LANES_ALL) navBadge(LANE_BADGE[L.k], c[L.k]); msgCounts.texts = c.textsOnly; msgCounts.portal = c.portal; paintMsgSwitch(); navBadge('nb-today', LANES_ALL.reduce((n, L) => n + c[L.k], 0) + d.items.filter((i) => i.lane === 'day').length); } catch {}
}
setInterval(() => { if (view === 'today') loadToday(); else if (!$('shell').classList.contains('hidden')) refreshTodayBadge(); }, 3 * 60000);
window.api.onWatch((ev) => {
  if (ev.type === 'alerts') {
    const loud = ev.events.filter((e) => !e.quiet);
    if (loud.length) toast(loud[0].text + (loud.length > 1 ? ` (+${loud.length - 1} more)` : ''));
    if (view === 'today') loadToday(); else refreshTodayBadge();
    if (ev.events.some((e) => e.kind === 'optout' || e.kind === 'confirmed')) window.api.confirmed().then((c) => (confirmed = c));
  }
  if (ev.type === 'watch-status') paintSync();
});
window.api.onComms(() => { if (view === 'today') loadToday(); else if (view === 'texts') loadTexts(true); else if (view === 'calls') loadCalls(); });

// An account that needs a person (a code, a password, finishing a sign-in): stays on Today until it's fixed,
// says what has stopped and since when, and has one button. Nothing retries quietly meanwhile.
const NEEDS_PARTS = { rxnt: 'Schedule, prescriptions and portal messages', ringrx: 'Texts and calls', gmail: 'Email', doximity: 'Faxes' };
const NEEDS_NAME = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity' };
function paintNeeds(st) {
  const el = $('today-needs'); if (!el) return;
  const acc = (st && st.accounts) || {};
  const list = Object.keys(NEEDS_NAME).filter((k) => acc[k] && acc[k].state === 'needs');
  if (!list.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.innerHTML = list.map((k) => { const a = acc[k]; return `<div class="nb-row"><span class="nb-ic">${I.lock || I.bell}</span><div class="nb-t"><b>${esc(NEEDS_NAME[k])} ${esc(a.why || 'needs you to sign in')}</b><span>${esc(NEEDS_PARTS[k])} ${a.at ? 'last updated ' + esc(fmtWhen(a.at)) : 'not updated yet'} · paused until you finish signing in</span></div><button class="btn primary nb-go" data-k="${k}">Finish Sign-in</button></div>`; }).join('');
  el.querySelectorAll('.nb-go').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.k;
    if (k === 'rxnt') { b.disabled = true; b.textContent = 'Opening…'; await window.api.rxntSignIn().catch(() => {}); b.disabled = false; b.textContent = 'Finish Sign-in'; }
    else if (k === 'doximity' && window.api.faxSignIn) await window.api.faxSignIn().catch(() => {});
    else if (k === 'gmail' && window.api.gmailSignIn) await window.api.gmailSignIn().catch(() => {});
    else { go('settings'); }
    if (typeof syncEverything === 'function') syncEverything();
  }));
  el.classList.remove('hidden');
}
// The schedule hasn't been read for 20+ minutes in office hours: say so plainly, with a way to fix it.
function paintStale(st) {
  const el = $('today-stale'), v = st && st.scheduleStale;
  if (!v) { el.classList.add('hidden'); return; }
  const rx = ((st.accounts || {}).rxnt || {});
  el.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span><b>Schedule not checked ${v === 'never' ? 'yet' : 'since ' + esc(fmtTime(new Date(v)))}</b> · ${esc(rx.level === 'red' ? 'RxNT needs you to sign in' : 'changes may be missing')}</span><button class="btn small" id="stale-fix">${rx.level === 'red' ? 'Sign In' : 'Check now'}</button>`;
  el.classList.remove('hidden');
  $('stale-fix').onclick = () => (rx.level === 'red' ? go('settings') : syncEverything(['schedule']));
}
// Every schedule change seen today (quiet ones too), so nothing depends on catching a notification.
function paintChanges(alerts) {
  const el = $('today-changes'), today = new Date().toDateString();
  const SCHED = ['new', 'cancelled', 'noshow', 'rescheduled', 'correction', 'backon', 'rebooked', 'checkin', 'status'];
  const list = (alerts || []).filter((a) => SCHED.includes(a.kind) && new Date(a.at).toDateString() === today).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!list.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const wasOpen = el.open;
  // Coloured by what happened (new = teal, cancelled/removed/no-show = terracotta, checked in = sage); changes
  // found after the app was offline get a small marker instead of a repeated "While disconnected:".
  const tone = (k) => (['new', 'rebooked', 'backon'].includes(k) ? 'new' : ['cancelled', 'noshow'].includes(k) ? 'gone' : ['checkin'].includes(k) ? 'done' : 'info');
  el.innerHTML = `<summary>Changes Today <em>${list.length}</em></summary><div class="ch-list">${list.map((a) => `<div class="ch-row ${a.quiet ? 'quiet' : ''} t-${tone(a.kind)}"><time>${esc(fmtTime(new Date(a.at)))}</time><i class="ch-dot"></i><span>${esc(String(a.text || '').replace(/^While disconnected:\s*/, ''))}${a.late ? '<em class="ch-late" title="Found when the app reconnected">while offline</em>' : ''}</span></div>`).join('')}</div>`;
  el.open = wasOpen;
}

// Missed-call text-back: pick who gets it (all ticked), see the message, then the usual review and send.
// Uses the template marked "Missed Calls" in Settings → Templates (a built-in one until you add yours).
const MISSED_DEFAULT = "Hi {first}, this is Ruhwell Med. Sorry we missed your call! How can we help? You can reply here or call us back.";
function missedTemplates() { return (settings.templates || []).filter((t) => audienceOf(t) === 'missed'); }
function fillMissed(text, phone) {
  const rec = recordFor({ phone }); const p = rec ? { ...rec, greet: greetName(rec, rec) } : { first: '' };
  return withSig(fill(text, p).replace(/\s+,/g, ',').replace(/\bHi\s*,/i, 'Hi,'));
}
function textBackMissed(list) {
  // Voicemails get the Voicemail template, missed calls the Missed Call one (★ default in Settings), each per caller.
  const tpls = missedTemplates(), dflt = tpls.find((t) => t.id === (settings.defaultByType || {}).missed) || tpls.find((t) => !t.forVoicemail) || tpls[0];
  const vmT = tpls.find((t) => t.forVoicemail) || dflt;
  let tid = dflt ? dflt.id : '';
  const textOf = () => (tid ? (tplById(tid) || {}).text : MISSED_DEFAULT) || MISSED_DEFAULT;
  openModal(`<h2>Text Back Missed Calls</h2>
    <p class="muted small">Everyone ticked gets this text. You'll see the full list once more before anything is sent.</p>
    ${tpls.length > 1 ? `<p class="muted small">Voicemails get the Voicemail text, missed calls the Missed Call text, unless you pick one for everyone:</p><label class="mb-tpl">Template <select id="mb-tpl">${tpls.map((t) => `<option value="${esc(t.id)}" ${t.id === tid ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
    <div class="mb-list">${list.map((c, i) => `<label class="mb-row"><input type="checkbox" data-i="${i}" checked><span class="mb-who"><b>${esc(c.title)}</b><em>${esc(c.sub)}</em></span></label>`).join('')}</div>
    <div class="msg-preview"><div class="mp-bubble" id="mb-prev"></div><div class="mp-meta" id="mb-meta"></div></div>
    ${tpls.length ? '' : '<p class="muted small">Using the built-in message. Add your own in Settings → Templates (choose "Missed Calls").</p>'}
    <div class="modal-actions"><button class="btn" id="mb-cancel">Cancel</button><button class="btn primary" id="mb-next">${I.send || ''}Review &amp; Send</button></div>`);
  const first = () => list[[...document.querySelectorAll('.mb-list input')].findIndex((x) => x.checked)] || list[0];
  const paint = () => { const f = first(); $('mb-prev').textContent = fillMissed(!chosen && f.voicemail && vmT ? vmT.text : textOf(), f.phone); const n = document.querySelectorAll('.mb-list input:checked').length; $('mb-meta').textContent = `Example for ${f.title} · ${n} selected`; $('mb-next').disabled = !n; };
  document.querySelectorAll('.mb-list input').forEach((x) => (x.onchange = paint));
  let chosen = false;
  if ($('mb-tpl')) $('mb-tpl').onchange = () => { tid = $('mb-tpl').value; chosen = true; paint(); };
  $('mb-cancel').onclick = closeModal;
  $('mb-next').onclick = () => {
    const picked = [...document.querySelectorAll('.mb-list input:checked')].map((x) => list[+x.dataset.i]);
    const t = tid ? tplById(tid) : null;
    const items = picked.map((c) => { const rec = recordFor({ phone: c.phone }); const tt = !chosen && c.voicemail && vmT ? vmT : t; return { name: rec ? `${rec.first || ''} ${rec.last || ''}`.trim() : fmtPhone(c.phone), phone: c.phone, message: fillMissed(tt ? tt.text : textOf(), c.phone), templateName: tt ? tt.name : 'Missed Call Text-Back', templateId: tt ? tt.id : 'missed-default', warn: [] }; });
    closeModal();
    confirmAndSend(items, (results) => { for (const r of results || []) if (r.ok) window.api.markDone('c', r.phone); loadToday(); });
  };
  paint();
}

// Pick a Time…: a date and time to bring the item back.
function pickLaterTime(it) {
  const d = new Date(Date.now() + 864e5); d.setHours(9, 0, 0, 0);
  const v = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal(`<h2>Bring it back</h2><label class="fx-field">When<input type="datetime-local" id="lt-when" value="${v}"></label><div class="modal-actions"><button class="btn" id="lt-cancel">Cancel</button><button class="btn primary" id="lt-ok">${I.clock || ''}Later</button></div>`);
  $('lt-cancel').onclick = closeModal;
  $('lt-ok').onclick = async () => { const t = new Date($('lt-when').value).getTime(); if (!(t > Date.now())) { toast('Pick a time in the future.'); return; } await window.api.snooze(it.key, t); closeModal(); toast(`Back ${new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${fmtTime(new Date(t))}`, async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); (laneForce = true, loadToday()); };
}

// Small line icons inside tags, only where they speed up recognising something.
const TAG_IC = [[/lab/i, '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>'], [/pharm|refill|rx|prescri/i, '<rect x="4" y="9" width="16" height="7" rx="3.5" transform="rotate(-45 12 12.5)"/><path d="M9.5 10l5 5"/>'],
  [/insur|prior auth|auth/i, '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'], [/bill|pay|\$|balance|invoice/i, '<path d="M12 3v18M16.5 7.5c-.8-1.2-2.4-2-4.5-2-2.5 0-4 1.3-4 3s1.5 2.6 4 3.2 4.5 1.4 4.5 3.3-1.8 3.2-4.5 3.2c-2.2 0-3.9-.9-4.7-2.3"/>'],
  [/referr/i, '<path d="M5 12h12M13 7l5 5-5 5"/>'], [/record|chart|form|doc/i, '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'], [/back|later/i, '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>'], [/new/i, '<path d="M12 5v14M5 12h14"/>']];
function tagIcon(tag) { const m = TAG_IC.find(([re]) => re.test(tag)); return m ? `<svg viewBox="0 0 24 24">${m[1]}</svg>` : ''; }

// Bottom-row headings open their section, like the lanes (Patients → Schedule, RxNT Tasks → RxNT Tasks).
document.querySelectorAll('#view-today .board4 .panel-head .ph').forEach((h) => { const p = h.closest('.panel');
  const v = p.classList.contains('yourday') ? 'visits' : p.classList.contains('rxpanel') ? 'rx' : null; if (v) { h.title = 'Open'; h.onclick = () => goTodo(v); } });
