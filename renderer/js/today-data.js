// Today screen, part 1 of 3: what is on Today (gathering, loading, freshness). The three today-*.js files load in order and share one scope (split from today.js in 3.9.4, no change).
let todayFaxes = [];
const FAX_IC = '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="9" rx="2"/><path d="M7 14h10v6H7z"/></svg>';
let todayHadItems = false;
// Done on Today: one click counts once; if saving fails the row comes back and says so.
const recentlyDone = new Map();   // key → when it was marked done here (to notice one that comes back)
async function markTodayDone(it, btn, row) {
  if (btn.disabled) return; btn.disabled = true; btn.classList.add('ticked'); row.classList.add('leaving');
  // "Done here": hidden until it changes in RxNT. A count-only RxNT group ("3 labs") can't tell which items are which,
  // so it comes back the next morning even if the number is the same (3.9.7).
  const doIt = it.done || (() => window.api.snooze(it.key, /^todo:/.test(it.key || '') ? (() => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(6, 0, 0, 0); return t.getTime(); })() : DONE_HERE()));
  let ok = true; try { const r = await doIt(); if (r === false || (r && r.error)) ok = false; } catch { ok = false; }
  if (!ok) { btn.disabled = false; btn.classList.remove('ticked'); row.classList.remove('leaving'); toast("Couldn't mark that done. It's still on your list."); return false; }
  if (it.key) recentlyDone.set(it.key, Date.now());
  bumpDone(); setTimeout(() => { laneForce = true; loadToday(); }, 320);
  if (it.key) toast(it.done ? 'Marked done' : 'Dismissed here. Still open in RxNT.', async () => { if (it.done) await window.api.undoDone(it.key); else await window.api.snooze(it.key, 0); bumpDone(-1); (laneForce = true, loadToday()); });
  return true;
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
  if (i.sec === 'unsure') return 'red';
  if (i.sec === 'fix') return (new Date(i.at) - Date.now()) / 864e5 <= 2 ? 'amber' : 'green';
  return 'green';
}

// Shortens at a word boundary and says so with …
const clip = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 15)).replace(/[\s,.;:–-]+$/, '') + '…'; };
const hk = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };   // short, one-way
const DONE_HERE_MIN = 2 * 365 * 864e5, DONE_HERE = () => Date.now() + 10 * 365 * 864e5;
async function gatherToday(seq) {
  const today = ymd(), tomorrow = addDays(today, 1);
  // Each read stands alone (3.10, review 7): one that fails keeps its last good answer (or nothing) and is named in
  // d.failed, so the rest of Today still updates and Wrap Up never gives an all-clear on a part it couldn't read.
  const last = gatherToday.last || (gatherToday.last = {}), failed = [];
  // 3.11 (review 8): a good answer is kept as "last good" only once this refresh is the newest (see below), so a late
  // older one can't replace it; every read that feeds the list has a name for Wrap Up.
  const got = {};
  const one = (name, label, fn, empty) => Promise.resolve().then(fn).then((v) => { got[name] = v; return v; }, () => { if (label) failed.push(label); return last[name] !== undefined ? last[name] : empty; });
  const [texts, calls, alerts, hist, pats, range, rx, st, snoozed, portal, woke, laterN] = await Promise.all([
    one('texts', 'Texts', () => window.api.textThreads(7), []), one('calls', 'Calls', () => window.api.callList(7), []), one('alerts', 'Schedule changes', () => window.api.watchAlerts(), []),
    one('hist', '', () => window.api.history(), []), one('pats', '', () => window.api.patients(), patients || []),
    one('range', 'Schedule', () => window.api.rxntRange(today, 8), {}), one('rx', 'Prescriptions', () => window.api.rxList(), {}), one('st', 'Account status', () => window.api.syncStatus(), {}),
    one('snoozed', '', () => window.api.snoozes(), {}), one('portal', 'Patient Portal', () => window.api.portalList(), {}),
    one('woke', '', () => (window.api.woke ? window.api.woke() : {}), {}), one('laterN', '', () => (window.api.laterCounts ? window.api.laterCounts() : {}), {}),
  ]);
  // An older refresh that finished after a newer one never replaces the shared patient list and index (3.9.9).
  if (seq !== undefined && seq !== (loadToday.seq || 0)) return null;
  Object.assign(last, got);
  history = hist; patients = pats; indexPatients(patients); Object.assign(dayStore, range);
  const items = [];
  const WEEK = 7 * 864e5;
  // Texts and calls: patients first; numbers not in your patients get their own group (older than a week drop off here, still in Texts/Calls)
  for (const t of texts.filter((x) => x.needs)) {
    const unk = t.who.kind === 'unknown'; if (unk && Date.now() - new Date(t.needsAt) > WEEK) continue;
    items.push({ key: 't:' + t.phone, lane: 'texts', phone: t.phone, unk, sec: unk ? 'callers' : 'patients', at: t.needsAt, kind: 'text', icon: I.msg, title: t.who.name || fmtPhone(t.phone), sub: `“${clip(t.last.body, 90)}” · ${ago(t.needsAt)}`, action: ['Text Back', () => { go('texts'); openThread(t.phone); }, 'msg'], open: () => { go('texts'); openThread(t.phone); }, done: () => window.api.markDone('t', t.phone, Date.parse((t.lastIn || {}).at || '') || undefined) });   // only up to the message shown (3.11)
  }
  for (const c of calls.filter((x) => x.due)) {
    const unk = c.who.kind === 'unknown'; if (unk && Date.now() - new Date(c.at) > WEEK) continue;
    items.push({ key: 'c:' + c.phone, lane: 'calls', phone: c.phone, voicemail: !!c.voicemail, unk, sec: unk ? 'callers' : 'patients', at: c.at, kind: 'call', icon: I.phone, title: c.who.name || fmtPhone(c.phone), sub: `${c.voicemail ? 'Voicemail' + (c.transcription ? `: “${clip(c.transcription, 70)}”` : '') : 'Missed call'} · ${ago(c.at)}`, action: ['Text Back', () => { go('texts'); openThread(c.phone); }, 'phone'], open: () => focusCall(c.phone), done: () => window.api.markDone('c', c.phone, Date.parse(c.at || '') || undefined) });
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
  // Keys for RxNT items name this one request (what, who, when it came in), hashed so no name is saved with them.
  for (const r of rx.items || []) { const k = 'rx:' + hk([r.kind, r.patient, r.med || '', r.at || ''].join('|')), old = `rx:${r.kind}:${r.patient}:${r.med || ''}`;
    if (snoozed[old] && !snoozed[k]) { snoozed[k] = snoozed[old]; window.api.snooze(k, snoozed[old]); window.api.snooze(old, 0); } r._k = k; }
  for (const r of rx.items || []) items.push({ key: r._k, lane: 'rxnt', doneHere: true, rxItem: r, sec: 'rx', at: r.at || new Date().toISOString(), kind: 'rx', icon: I.pill, title: r.patient || 'Patient',
    tag: r.c2 ? 'Schedule II' : { refill: 'Refill request', pending: 'Pending Rx', failed: 'Failed to send' }[r.kind],
    sub: [r.c2 && 'Needs Dr. Baig', r.at && `waiting ${waitLabel(r.at)}`, r.med, r.pharmacy].filter(Boolean).join(' · ') || r.detail || 'Waiting in RxNT', action: ['Open in RxNT', () => window.api.openRxnt(), 'link'], open: (it) => { go('rx'); focusRx(it.title); } });
  // Duplicate-charge flags (same as the RxNT page's Billing list).
  for (const f of rx.flags || []) { const old = `flag:${f.patient}:${f.payments.map((p) => p.amount + '@' + p.date).join(',')}`, k = 'flag:' + hk(old);
    if (snoozed[old] && !snoozed[k]) { snoozed[k] = snoozed[old]; window.api.snooze(k, snoozed[old]); window.api.snooze(old, 0); } f._k = k; }
  for (const f of rx.flags || []) items.push({ key: f._k, lane: 'rxnt', doneHere: true, urg: 'amber', sec: 'rx', at: f.at || new Date().toISOString(), aged: !!f.at, kind: 'rx', icon: I.check, title: f.patient, tag: 'Review payment',
    sub: payWords(f), action: ['Open in RxNT', () => window.api.openRxnt('billing'), 'link'], open: (it) => { go('rx'); focusRx(it.title); } });
  // RxNT To-Do, only the critical ones and only when there's something
  const rc = rx.counts || {};
  const oldestPay = (rx.payments || []).map((p) => p.at).filter(Boolean).sort()[0] || null;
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
    items.push({ key: 'fx:' + f.id, lane: 'faxes', urg: h >= 24 ? 'amber' : 'green', sec: 'faxes', at: f.at || new Date().toISOString(), kind: 'fax', icon: FAX_IC, title: typeof fxFrom === 'function' ? fxFrom(f) : (f.from || 'Fax'),
      tag: f.category || '', sub: [f.pages && `${f.pages} page${f.pages > 1 ? 's' : ''}`, f.at && ago(f.at)].filter(Boolean).join(' · '), action: ['Open Fax', () => openFx(f.id), 'fax'], open: () => openFx(f.id) });
  }
  // The newest inbox emails (the Emails lane); Later hides one, replying or archiving happens in Emails.
  for (const m of ((st && st.gmail && st.gmail.connected && st.gmail.top) || [])) {
    const dec = typeof decodeEnt === 'function' ? decodeEnt : (x) => x;   // Gmail sends &amp; and friends; show them as Emails does (3.9.7)
    items.push({ key: 'em:' + m.id, lane: 'emails', sec: 'emails', at: m.at, kind: 'email', icon: I.mail, title: dec(m.from), sub: hideSecrets(dec(m.subject) + (m.snippet ? ` · ${dec(m.snippet)}` : '')), unread: m.unread,
      urg: byAge(m.at, 24, 72) === 'green' ? 'green' : 'amber', action: ['Reply', () => { go('emails'); setTimeout(() => typeof openEmail === 'function' && openEmail(m.id), 300); }, 'mail'], open: () => { go('emails'); setTimeout(() => typeof openEmail === 'function' && openEmail(m.id), 300); } });
  }
  for (const [k, one, many, lvl, tag] of TODO) {
    if (k === 'unsigned' && unsigned.length) continue;   // listed one by one above
    if (rc[k] > 0) items.push({ key: `todo:${k}:${rc[k]}`, lane: 'rxnt', doneHere: true, urg: lvl, sec: 'rx', at: (k === 'unposted' && oldestPay) || new Date().toISOString(), aged: k === 'unposted' && !!oldestPay, noAge: !(k === 'unposted' && oldestPay), kind: 'rx', icon: I.check, title: `${rc[k]} ${rc[k] > 1 ? many : one}`, tag,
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
  // Sends the app isn't sure went out (it closed or lost the connection mid-send) stay on Today, red, until
  // checked in Scheduled: never sent again by themselves (3.9.8).
  const ob = await window.api.outboxList().catch(() => []);
  for (const x of (ob || []).filter((o) => o.status === 'uncertain')) {
    const email = x.kind === 'email';
    items.push({ key: 'ob:' + x.id, lane: email ? 'emails' : 'texts', urg: 'red', sec: 'unsure', unsure: true, at: x.doneAt || x.sendAt || new Date().toISOString(), kind: email ? 'email' : 'text', icon: I.bell,
      title: `Delivery unconfirmed: ${x.to || x.label || (email ? 'an email' : 'a text')}`, sub: 'Check Sent before sending again', action: ['Check', () => { schedKind = email ? 'email' : 'text'; scheduledModal(); }] });
  }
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
  // "Done here" on an RxNT item lasts while RxNT still shows it: once a good RxNT read no longer has it, the
  // dismissal goes, so a new request that looks the same is never hidden.
  if (rx && !rx.error && rx.at && rx.available !== false && Array.isArray(rx.items)) { const have = new Set(items.map((i) => i.key));
    for (const [k, t] of Object.entries(snoozed)) if (/^(rx|flag|todo):/.test(k) && t > Date.now() + DONE_HERE_MIN && !have.has(k)) { delete snoozed[k]; window.api.snooze(k, 0); } }
  const visible = items.filter((i) => i.unsure || !(i.key && snoozed[i.key]));   // a send to check can't be put off or hidden (3.9.9)
  const later = items.filter((i) => i.key && snoozed[i.key] && snoozed[i.key] < Date.now() + DONE_HERE_MIN).map((i) => ({ ...i, until: snoozed[i.key] })).sort((a, b) => a.until - b.until);
  visible.forEach((i) => { const L = i.key && laterN && laterN[i.key]; if (L) i.laterN = L.n;
    if (i.key && woke && woke[i.key]) { i.woke = true; i.tag = L && L.n > 1 ? `Back · put off ${L.n}×` : 'Back from Later'; if (L && L.n > 1) i.sub = `${i.sub} · first put off ${new Date(L.first).toLocaleDateString([], { weekday: 'short' })}`; } });
  visible.forEach((i) => { i.urg = i.urg || urgency(i); });
  // Calmer Today (3.12.1, Almas, Dec 23): red is for what matters today. Anything waiting over a week goes quiet
  // ("older", grey, at the end, not in "things left") — except a patient's own call or text (amber at most) and a send to check.
  for (const i of visible) if (!i.info && !i.unsure && i.lane !== 'day' && i.at && hoursSince(i.at) > 7 * 24) {
    if (i.sec === 'patients') { if (i.urg === 'red') i.urg = 'amber'; } else { i.old = true; i.urg = 'green'; } }
  const RANK = { red: 0, amber: 1, green: 2 };
  visible.sort((a, b) => (a.old ? 1 : 0) - (b.old ? 1 : 0) || RANK[a.urg] - RANK[b.urg] || new Date(b.at) - new Date(a.at));
  return { items: visible, later, alerts, range, texts, calls, rx, st, failed };
}

// Morning readiness (3.9.8): one quiet line under the greeting until the first visit starts (or noon):
// are all accounts signed in, how many visits, and anything that needs a look before patients.
function paintReady(d, sync) {
  const el = $('today-ready'); if (!el) return;
  const td = ((d.range[ymd()] || {}).items || []).filter((v) => category(v) !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const first = td[0] && new Date(td[0].start), now = new Date();
  const morning = now.getHours() >= 5 && (first ? now < first : now.getHours() < 12);
  if (!morning) { el.classList.add('hidden'); return; }
  const stl = staleSources(sync), chk = Object.values((sync || {}).accounts || {}).some((a) => a && ['checking', 'retrying'].includes(a.state));
  const unsure = d.items.filter((i) => i.sec === 'unsure').length, fixes = d.items.filter((i) => i.sec === 'fix').length;
  const parts = [stl.length ? `${stl.map((x) => x.name).join(', ')} need${stl.length > 1 ? '' : 's'} a look` : chk ? 'Checking accounts…' : 'All accounts ready',
    td.length ? `${td.length} visit${td.length > 1 ? 's' : ''}, first at ${fmtTime(first)}` : 'no visits today'];
  if (unsure) parts.push(`${unsure} send${unsure > 1 ? 's' : ''} to check`);
  if (fixes) parts.push(`${fixes} chart${fixes > 1 ? 's' : ''} missing info`);
  el.textContent = parts.join(' · '); el.classList.toggle('warn', !!(stl.length || unsure)); el.classList.remove('hidden');
}

// End-of-day checkout (3.9.8): one calm screen of what's still open, each line going to it, plus sends
// that need a check, what's scheduled to go out, accounts that couldn't be checked, and tomorrow at a glance.
let lastToday = null;
async function openCheckout() {
  if (!lastToday) await loadToday();   // opened before Today had loaded (evening pop-up at start-up): wait for it
  const d = lastToday; if (!d) return;
  // Couldn't read Scheduled: unknown, not empty (3.10, review 7); no all-clear then.
  const c = laneCountsFrom(d), ob = await window.api.outboxList().catch(() => null), obFailed = ob === null;
  const unsure = (ob || []).filter((x) => x.status === 'uncertain').length, sched = (ob || []).filter((x) => x.status === 'scheduled').length;
  // A send to check has its own line; it isn't counted again under Messages or Emails (3.9.9).
  const unsureIn = (lane) => d.items.filter((i) => i.unsure && i.lane === lane).length;
  const rows = [['Calls to return', c.calls, 'calls'], ['Texts', Math.max(0, c.textsOnly - unsureIn('texts')), 'texts'], ['Portal messages', c.portal, 'portal'], ['Faxes', c.faxes, 'faxes'], ['Emails', Math.max(0, c.emails - unsureIn('emails')), 'emails'], ['RxNT tasks', c.rxnt, 'rx'],
    ['Schedule changes', d.items.filter((i) => i.lane === 'day' && i.sec !== 'fix').length, 'visits']].filter(([, n]) => n);
  const stl = staleSources(todaySync);
  // Never "All done" while an account hasn't finished its check (3.9.9: Gmail's first check counted as done).
  const N = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity faxes' };
  const checking = Object.entries((todaySync || {}).accounts || {}).filter(([, a]) => a && ['checking', 'retrying'].includes(a.state)).map(([k]) => N[k] || k);
  const tm = addDays(ymd(), 1), tv = ((d.range[tm] || {}).items || []).filter((v) => category(v) !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const tomorrowKnown = !!d.range[tm];
  const unread = [...new Set([...(d.failed || []), ...(typeof partStatus === 'function' ? partStatus(todaySync).bad : []).map((x) => x.name)])];   // 3.11: parts that haven't updated count too
  const clear = !rows.length && !unsure && !stl.length && !checking.length && !obFailed && !unread.length && tomorrowKnown;   // 3.11: tomorrow too
  openModal(`<div class="send-head"><h2>${clear ? "You're all caught up" : !rows.length && !unsure && !stl.length ? 'A few things need checking' : 'Before you go'}</h2><button class="icon-btn" id="co-x">${I.x}</button></div>
    <div class="co-list">
      ${unsure ? `<button class="co-row bad" data-a="unsure"><span>${unsure} send${unsure > 1 ? 's' : ''} to check</span></button>` : ''}
      ${rows.map(([l, n, v]) => `<button class="co-row" data-v="${v}"><span>${esc(l)}</span><b>${n}</b></button>`).join('')}
      ${stl.length ? `<p class="co-note warn">Couldn't check ${esc(stl.map((x) => x.name).join(', '))}, so this list may be missing something.</p>` : ''}
      ${unread.length ? `<p class="co-note warn">Couldn't read ${esc(unread.join(', '))} just now, so this list may be missing something.</p>` : ''}
      ${obFailed ? `<p class="co-note warn">Couldn't read Scheduled, so sends waiting or to check aren't shown.</p>` : ''}
      ${checking.length ? `<p class="co-note">Still checking ${esc(checking.join(', '))}…</p>` : ''}
      ${clear ? '<p class="co-note">Nothing left waiting. Nice work.</p>' : ''}
      ${sched ? `<p class="co-note">${sched} scheduled send${sched > 1 ? 's' : ''} waiting to go out.</p>` : ''}
      <p class="co-note">${!tomorrowKnown ? "Tomorrow's schedule hasn't loaded yet" : tv.length ? `Tomorrow: ${tv.length} visit${tv.length > 1 ? 's' : ''}, first at ${esc(fmtTime(new Date(tv[0].start)))}` : 'No visits tomorrow'}</p>
    </div>
    <div class="actions"><span style="flex:1"></span><button class="btn primary" id="co-done">Close</button></div>`);
  $('co-x').onclick = $('co-done').onclick = closeModal;
  $('modal').querySelectorAll('.co-row').forEach((b) => (b.onclick = () => { closeModal(); if (b.dataset.a === 'unsure') { schedKind = ''; setTimeout(scheduledModal, 200); } else goTodo(b.dataset.v); }));
}

async function loadToday() {
  $('today-hello').textContent = hello();
  $('today-date').textContent = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  loadChecklist(); loadNotes();
  if (!$('today-lanes').children.length) $('today-lanes').innerHTML = '<div class="loading-line"><span class="spinner"></span>Getting your day ready…</div>' + skeletonRows(4);
  // Two refreshes at once (a timer and a click): only the newest one paints (3.9.8).
  const seq = loadToday.seq = (loadToday.seq || 0) + 1;
  const d = await loading(() => gatherToday(seq));
  if (!d) return;
  const sync = await window.api.syncStatus(), doneN = await window.api.doneGet().catch(() => 0);
  if (seq !== loadToday.seq) return;
  todayItems = d.items; todayLater = d.later || []; todaySync = sync;
  paintToday(d, doneN);
  paintReady(d, sync); lastToday = d;
  const [ce, cm] = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number), ct = new Date(); ct.setHours(ce, (cm || 0) - 30, 0, 0);
  if ($('today-checkout')) { $('today-checkout').classList.toggle('hidden', Date.now() < ct); $('today-checkout').onclick = () => openCheckout(); }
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

