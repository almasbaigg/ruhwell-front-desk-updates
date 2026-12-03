// Synthetic data for screenshots (made-up people).
module.exports = (APP) => {
  const st = require(APP + '/store');
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date(), ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, today = ymd(now);
  const at = (h, m) => `${today}T${pad(h)}:${pad(m)}:00`;
  const ppl = [['Avery', 'Stone', '5125550101', 'avery.stone@example.com'], ['Jordan', 'Reyes', '5125550102', 'jreyes@example.com'], ['Casey', 'Nolan', '5125550103', ''], ['Riley', 'Brooks', '5125550104', 'riley.b@example.com'], ['Morgan', 'Ellis', '5125550105', 'morgan.ellis@example.com'], ['Taylor', 'Quinn', '5125550106', 'tq@example.com']];
  st.settings.set({ ...st.settings.get(), currentProfile: 'demo', rxntConnected: { demo: true }, name: 'Maria' });
  st.patients.upsert(ppl.map(([f, l, ph, e], i) => ({ patientId: 'p' + i, chart: String(1000 + i), first: f, last: l, cell: ph, email: e, dob: `19${80 + i}-0${1 + (i % 9)}-1${i}` })));
  const visits = [[9, 0, 0, 'Follow Up', 'CHK', 'Checked In'], [11, 20, 1, 'Follow Up', 'BOO', 'Booked'], [15, 0, 2, 'New Patient', 'PNF', 'Patient Confirmed'], [16, 40, 3, 'Follow Up', 'BOO', 'Booked']];
  const items = visits.map(([h, m, i, vt, code, txt], k) => ({ appointmentId: 500 + k, patientId: 'p' + i, chart: String(1000 + i), first: ppl[i][0], last: ppl[i][1], start: at(h, m), end: at(h, m + 20 > 59 ? 59 : m + 20), visitType: vt, statusCode: code, statusText: txt, phone: ppl[i][2], cell: ppl[i][2], dob: '1990-01-01' }));
  st.raw.writeSecure('daycache.bin', { [today]: { items, blocks: [], at: Date.now() } });
  const iso = (mins) => new Date(Date.now() - mins * 60000).toISOString();
  st.watchState.set({ ...st.watchState.get(), alerts: [
    { id: 'a1', kind: 'new', at: iso(3), appt: { ...items[2] }, text: 'New appointment' },
    { id: 'a2', kind: 'new', at: iso(700), appt: { ...items[2] }, text: 'New appointment' },
    { id: 'a3', kind: 'cancelled', at: iso(90), appt: { ...items[3], appointmentId: 777, start: `${today}T13:00:00` }, text: 'Cancelled' },
  ] });
  st.ringrxHistory.set({ items: [
    { id: 't1', kind: 'text', inbound: true, phone: '5125550104', at: iso(25), body: 'Hi, can I move my appointment to Thursday afternoon?', unread: true },
    { id: 't2', kind: 'text', inbound: true, phone: '5125550199', at: iso(300), body: 'Thank you so much!', unread: false },
    { id: 't3', kind: 'text', inbound: false, phone: '5125550101', at: iso(60), body: 'Your refill was sent this morning.' },
  ], at: new Date().toISOString(), v: 2 });
  st.calls.set({ items: [{ id: 'c1', inbound: true, phone: '5125550105', at: iso(45), secs: 32, answered: false, missed: true, toMailbox: true, voicemail: true, vmId: 'v1', vmSecs: 14, transcription: 'Hi, this is Morgan, calling about my prescription.' }], vms: [], at: new Date().toISOString(), v: 2 });
  try { const fx = require(APP + '/faxes'); } catch {}
  st.raw.writeSecure('google-key.bin', { clientId: 'x.apps.googleusercontent.com', secret: 's' }); st.raw.writeSecure('google-token.bin', { refresh: 'r' });
};
