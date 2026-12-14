// Tracking lists, kept encrypted on this computer only (never in logs or reports):
//  - attendance: no-shows, late cancellations, cancellations and reschedules per patient, so the front desk knows
//    who has used their one-time courtesy and who to charge next time;
//  - reviews: who was asked for a Google review (from the text log) and who has left one (marked by hand);
//  - billing: billing notes (financial information), optionally tied to a patient.
const store = require('./store');
const FILE = 'tracking.bin';
const KINDS = ['noshow', 'latecancel', 'cancelled', 'rescheduled'];
const rid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const d10 = (x) => String(x || '').replace(/\D/g, '').slice(-10);

function get() {
  const t = store.raw.readSecure(FILE, null) || {};
  return { attendance: Array.isArray(t.attendance) ? t.attendance : [], reviews: t.reviews && typeof t.reviews === 'object' ? t.reviews : {}, billing: Array.isArray(t.billing) ? t.billing : [], backfilled: !!t.backfilled };
}
const put = (t) => store.raw.writeSecure(FILE, t);   // everything is kept (no cap: an old open note or an earlier courtesy must never disappear)

// One appointment counts once per kind (RxNT can report the same change more than once).
function kindOf(ev) {
  const a = ev.appt || {}, t = String(a.statusText || '').toLowerCase();
  if (ev.kind === 'noshow') return 'noshow';
  if (ev.kind === 'rescheduled') return 'rescheduled';
  if (ev.kind === 'cancelled' && !ev.removed) return /late/.test(t) || /^LC/i.test(String(a.statusCode || '')) ? 'latecancel' : 'cancelled';
  return null;
}
const isCancel = (a) => /cancel|delet/i.test(a.statusText || '') || (!a.statusText && /^(CAN|CNL|CXL|CC|DEL|LC)/i.test(a.statusCode || ''));
const isNoShow = (a) => /no.?show|missed/i.test(a.statusText || '') || (!a.statusText && /^(NS|MIS)/i.test(a.statusCode || ''));
// RxNT corrected it (the visit is back on the schedule): the entry stops counting toward the courtesy. One that was
// already marked charged or waived keeps its mark and shows "corrected" so a person can review it.
function correct(t, apptId) {
  let n = 0;
  for (const x of t.attendance) if (x.apptId === apptId && ['noshow', 'latecancel', 'cancelled'].includes(x.kind) && !x.corrected) { x.corrected = new Date().toISOString(); if (x.status === 'open') x.status = 'corrected'; n++; }
  return n;
}
// Against the latest schedule: any no-show/cancellation whose appointment now shows as booked again.
function reconcile(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return 0;
  const t = get(); let n = 0;
  for (const x of t.attendance) { const a = snapshot[x.apptId]; if (a && !isCancel(a) && !isNoShow(a)) n += correct(t, x.apptId); }
  if (n) put(t); return n;
}
function fromEvents(events) {
  const t = get(); let added = 0;
  for (const ev of events || []) if (ev.kind === 'correction' && ev.appt && ev.appt.appointmentId) added += correct(t, String(ev.appt.appointmentId));
  const have = new Set(t.attendance.map((x) => `${x.kind}|${x.apptId}`));
  for (const ev of events || []) {
    const kind = kindOf(ev); if (!kind) continue;
    const a = ev.appt || {}, apptId = String(a.appointmentId || `${a.patientId}|${a.start}`);
    if (have.has(`${kind}|${apptId}`)) continue; have.add(`${kind}|${apptId}`);
    t.attendance.unshift({ id: rid(), kind, apptId, patientId: clip(a.patientId, 40), first: clip(a.first || a.firstName, 40), last: clip(a.last || a.lastName, 40), dob: clip(a.dob, 12), phone: d10(a.phone), start: clip(a.start, 40), at: ev.at || new Date().toISOString(), status: 'open' });
    added++;
  }
  if (added) put(t);
  return added;
}
// Once: fill from the schedule changes the app already saw (last 500).
function backfill(alerts) { const t = get(); if (t.backfilled) return; fromEvents(alerts); const n = get(); n.backfilled = true; put(n); }

function update(kind, id, patch) {
  const t = get();
  if (kind === 'attendance') {
    const x = t.attendance.find((r) => r.id === id); if (!x) return get();
    if (patch === null) t.attendance = t.attendance.filter((r) => r !== x);
    else { if ('status' in patch && ['open', 'charged', 'waived', 'corrected'].includes(patch.status)) { x.status = patch.status; x.statusAt = new Date().toISOString(); } if ('note' in patch) x.note = clip(patch.note, 300); }
  } else if (kind === 'attendance-add') {
    const k = KINDS.includes(patch.kind) ? patch.kind : 'noshow';
    t.attendance.unshift({ id: rid(), kind: k, apptId: `manual-${rid()}`, patientId: clip(patch.patientId, 40), key: clip(patch.key, 80), first: clip(patch.first, 40), last: clip(patch.last, 40), dob: clip(patch.dob, 12), phone: d10(patch.phone), start: clip(patch.start, 40), at: new Date().toISOString(), status: 'open', manual: true, note: clip(patch.note, 300) });
  } else if (kind === 'review') {
    const k = clip(id, 80); if (!k) return get();
    if (patch === null) delete t.reviews[k]; else t.reviews[k] = { leftAt: clip(patch.leftAt || new Date().toISOString(), 40) };
  } else if (kind === 'billing') {
    if (!id) { t.billing.unshift({ id: rid(), key: clip(patch.key, 80), name: clip(patch.name, 80), text: clip(patch.text, 4000), at: new Date().toISOString(), by: clip(patch.by, 30), done: false }); }
    else { const x = t.billing.find((r) => r.id === id); if (!x) return get();
      if (patch === null) t.billing = t.billing.filter((r) => r !== x);
      else { if ('text' in patch) x.text = clip(patch.text, 4000); if ('done' in patch) { x.done = !!patch.done; x.doneAt = x.done ? new Date().toISOString() : null; } if ('key' in patch) { x.key = clip(patch.key, 80); x.name = clip(patch.name, 80); } x.editedAt = new Date().toISOString(); } }
  }
  put(t); return get();
}
module.exports = { get, update, fromEvents, backfill, reconcile, KINDS };
