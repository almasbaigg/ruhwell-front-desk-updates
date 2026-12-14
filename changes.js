// Which open schedule changes a sent text answers.
// A text that went out answers that patient's own open schedule change: matched by appointment, then patient,
// and by number only when the number belongs to one patient and has one open change (a family sharing a number
// is never guessed). Alerts that came in after the text was sent stay open.
function toClear(results, alerts, pats, sentAt = Date.now()) {
  const d = (x) => String(x || '').replace(/\D/g, '').slice(-10), KINDS = ['new', 'cancelled', 'noshow', 'rescheduled', 'newpatient'];
  const out = new Set(), open = (alerts || []).filter((a) => !a.handled && KINDS.includes(a.kind) && new Date(a.at) <= sentAt);
  for (const r of results || []) {
    if (!r || !r.ok) continue;
    let hit = r.apptId ? open.filter((a) => a.appt && String(a.appt.appointmentId) === String(r.apptId)) : [];
    if (!hit.length && r.patientId) hit = open.filter((a) => a.appt && String(a.appt.patientId) === String(r.patientId));
    if (!hit.length && r.key) hit = open.filter((a) => a.key === r.key || (a.appt && pats.some((p) => p.key === r.key && p.patientId && String(p.patientId) === String(a.appt.patientId))));
    if (!hit.length && !r.apptId && !r.patientId && !r.key) {
      const ph = d(r.phone), owners = pats.filter((p) => [p.phone, ...(p.otherPhones || [])].map(d).includes(ph));
      const byPhone = open.filter((a) => a.appt && d(a.appt.phone) === ph);
      if (owners.length <= 1 && byPhone.length === 1) hit = byPhone;
    }
    for (const a of hit) out.add(a.id);
  }
  return [...out];
}
module.exports = { toClear };
