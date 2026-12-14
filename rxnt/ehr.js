// RxNT: EHR extras (read-only): who is signed in, today's appointments, unsigned notes.
// Split out of rxnt-reader.js in 3.9.9 (no change in behaviour). h is what it shares with rxnt-reader.js.
module.exports = function (h) {
  const sleep = (...a) => h.sleep(...a);
  const call = (...a) => h.call(...a);
  const localDate = (...a) => h.localDate(...a);
  const EHR_DASH = h.EHR_DASH;

  /* ---------- EHR extras (read-only): who is signed in, today's appointments, unsigned notes ---------- */
  // The signed-in account as RxNT shows it in its own account menu (name, credentials, practice).
  function readAccountMenu(step) {
    const name = document.querySelector('h6[class*="-name"]');
    if (name) {
      const caps = [...name.parentElement.querySelectorAll('span[class*="caption"]')].map((x) => x.textContent.trim()).filter(Boolean);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const bd = document.querySelector('.MuiBackdrop-root'); if (bd) bd.click();
      return { state: 'ok', name: name.textContent.trim(), cred: caps[0] || '', practice: caps[caps.length - 1] || '' };
    }
    if (step) return { state: 'wait' };
    const b = [...document.querySelectorAll('header button')].filter((x) => x.querySelector('img, .MuiAvatar-root')).pop();
    if (!b) return { state: 'wait' };
    b.click(); return { state: 'clicked' };
  }
  // Grid rows (ag-grid) in the prescriber dashboard iframe, as RxNT's own data objects.
  function readGridData(hashPart) {
    if (/auth\.rxnt\.com/.test(location.href)) return { state: 'login' };
    const f = [...document.querySelectorAll('iframe')].find((x) => /PrescriberDashboardV2/.test(x.src));
    const d = f && f.contentDocument; if (!d || !d.body || !String(f.src).includes(hashPart)) return { state: 'wait' };
    const anyRow = d.querySelector('.ag-row'); const empty = /No Rows To Show/i.test(d.body.innerText || '');
    if (!anyRow && !empty) return { state: 'wait' };
    const out = [], seen = new Set();
    for (const r of d.querySelectorAll('.ag-center-cols-container .ag-row')) {
      const k = Object.getOwnPropertyNames(r).find((x) => x.startsWith('__AG_'));
      const node = k && r[k].renderedRow && r[k].renderedRow.rowNode; if (!node || !node.data || seen.has(node.id)) continue;
      seen.add(node.id); out.push(node.data);
    }
    return { state: 'ok', rows: out };
  }
  async function gridRows(win, url, hashPart, ms = 15000) {
    await win.loadURL(url).catch(() => {});
    const until = Date.now() + ms; let last = null;
    while (Date.now() < until && !win.isDestroyed()) {
      await sleep(700);
      const r = await call(win, readGridData, hashPart);
      if (r.state === 'login') return { needsLogin: true };
      if (r.state === 'ok') { if (last && last === r.rows.length) return { rows: r.rows }; last = r.rows.length; }
    }
    return { error: 'timeout' };
  }
  const localISO = (v) => String(v || '').replace(/Z$/, '');
  // Today's appointments from the EHR (third schedule source: it lists portal-confirmed visits correctly).
  function ehrAppt(x) {
    const A = x.AppointmentDetails || {}, st = A.AppointmentStatusType || {};
    const [last, first] = String(x.PatientName || '').split(',').map((v) => (v || '').trim());
    return {
      appointmentId: x.AppointmentId || A.AppointmentId, patientId: x.PatientId, first, last,
      dob: localISO(x.PatientDOB).slice(0, 10), start: localISO(x.StartDateTime), end: localISO(x.EndDateTime),
      statusCode: st.Code || '', statusText: st.Description || '', visitType: (A.CompanyAppointmentTemplate || {}).Name || '',
      preferred: x.PatientPreferredPhoneNumber || '', ehrPatientId: (x.PatientVisitInfo || {}).PatientId || null, seenIn: ['ehr'],
      // RxNT shows a "+" for a checked-in visit with no encounter yet (EncounterId 0).
      encounter: (x.PatientVisitInfo || {}).PatientVisit ? { started: !!x.PatientVisitInfo.PatientVisit.EncounterId, signed: !!x.PatientVisitInfo.PatientVisit.IsSigned } : null,
    };
  }
  function unsignedNote(x) {
    const [last, first] = String(x.PatientName || '').split(',').map((v) => (v || '').trim());
    return { id: x.EncounterId, at: localISO(x.EncounterDate), first, last, chart: String(x.ChartNumber || ''), status: x.EncounterStatus || '', complaint: String(x.ChiefComplaint || '').slice(0, 80) };
  }
  async function readEhrExtras(win, counts) {
    const out = {};
    try {   // account name: open RxNT's account menu, read it, close it
      await win.loadURL(EHR_DASH).catch(() => {});
      for (let i = 0; i < 20 && !win.isDestroyed(); i++) {
        await sleep(600);
        const r = await call(win, readAccountMenu, i > 0 && out.clicked);
        if (r.state === 'clicked') out.clicked = true;
        if (r.state === 'ok') { out.account = { name: r.name, cred: r.cred, practice: r.practice }; break; }
      }
      delete out.clicked;
    } catch {}
    try {
      const a = await gridRows(win, 'https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/appt', 'dashboard/appt');
      if (a.rows) out.today = { date: localDate(), items: a.rows.map(ehrAppt).filter((x) => x.appointmentId) };
    } catch {}
    if (counts && counts.unsigned > 0) {
      try {
        const u = await gridRows(win, 'https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/encounters/unsigned', 'encounters/unsigned');
        if (u.rows) out.unsigned = u.rows.map(unsignedNote);
      } catch {}
    }
    return out;
  }

  return { readEhrExtras };
};
