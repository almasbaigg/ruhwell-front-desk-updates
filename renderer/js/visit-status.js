/* One place for what an RxNT visit status means, used by the app's back end (require) and its screens (<script>).
   RxNT statuses: Completed, Check-In Completed, Called, Intake Completed, Rescheduled, Pending, Waitlist, Booked,
   Canceled, Deleted, No Show, Confirmed, Missed, Late Cancellation. When RxNT gives only a code: NS/MIS no-show,
   CAN/CNL/CXL/CC/DEL/LC cancelled, CKC/COM/CMP seen, PNF confirmed (often through the RxNT portal). */
(function (root) {
  // RxNT often stays on Booked after a visit (nobody pressed check-in). v.seenHere says it happened anyway: the visit's
  // note is signed in RxNT ('signed') or someone here marked it seen ('staff'). A cancel or no-show in RxNT always wins.
  function statusOf(v) { const s = rxntStatus(v); return (s === 'booked' || s === 'confirmed') && v && v.seenHere ? 'seen' : s; }
  function rxntStatus(v) {
    const t = String((v && v.statusText) || '').trim().toLowerCase(), c = String((v && v.statusCode) || '').toUpperCase();
    if (/no.?show|missed/.test(t) || (!t && /^(NS|MIS)/.test(c))) return 'noshow';
    if (/cancel|delet/.test(t) || (!t && /^(CAN|CNL|CXL|CC|DEL|LC)/.test(c))) return 'cancelled';
    if (/resched/.test(t)) return 'moved';
    if (/^(completed|check-?in completed)$/.test(t) || (!t && /^(CKC|COM|CMP)/.test(c))) return 'seen';
    if (/confirm/.test(t) || (!t && c === 'PNF')) return 'confirmed';
    return 'booked';   // Pending, Booked, Waitlist, Called, Intake Completed
  }
  const VS = {
    statusOf, rxntStatus,
    isCancel: (v) => statusOf(v) === 'cancelled',
    isNoShow: (v) => statusOf(v) === 'noshow',
    attended: (v) => statusOf(v) === 'seen',
    cxOrMissed: (v) => ['cancelled', 'noshow'].includes(statusOf(v)),
    isLateCancel: (v) => /late/i.test(String((v && v.statusText) || '')) || /^LC/i.test(String((v && v.statusCode) || '')),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VS; else root.VisitStatus = VS;
})(typeof window !== 'undefined' ? window : globalThis);
