// RxNT: Faxes into a chart: the one thing the app writes to RxNT.
// Split out of rxnt-reader.js in 3.9.9 (no change in behaviour). h is what it shares with rxnt-reader.js.
module.exports = function (h) {
  const sleep = (...a) => h.sleep(...a);
  const call = (...a) => h.call(...a);
  const openReader = (...a) => h.openReader(...a);
  const openEhr = (...a) => h.openEhr(...a);
  const argCode = (...a) => h.argCode(...a);
  const readPending = (...a) => h.readPending(...a);

  /* ---------- Faxes into a chart: the ONE thing the app writes to RxNT ----------
     Approved by Almas (2026-11-20): one fax at a time, only after Maria picked the patient and confirmed the
     name, DOB and chart number read fresh from RxNT. Then the app checks the chart to see the file arrived. */
  const patientDashUrl = (internalId, hash = '') => `https://app2.rxnt.com/ehrv9/legacy/patientDashboard?PatientId=${Buffer.from(String(internalId)).toString('base64')}#/${hash}`;
  function readChartHeader() {
    if (/auth\.rxnt\.com/.test(location.href)) return { state: 'login' };
    const f = [...document.querySelectorAll('iframe')].find((x) => /PatientDashboard/.test(x.src));
    const d = f && f.contentDocument, w = f && f.contentWindow; if (!d || !w || !w.angular) return { state: 'wait' };
    let us = null;
    d.querySelectorAll('.ng-scope').forEach((el) => { try { const s = w.angular.element(el).scope(); if (s && s.UserSession && s.UserSession.Patient && s.UserSession.Patient.Person) us = s.UserSession; } catch (e) {} });
    if (!us) return { state: 'wait' };
    const P = us.Patient, per = P.Person;
    return { state: 'ok', patient: { internalId: P.PatientId, chart: String(P.ChartNumber || ''), first: String(per.FirstName || '').trim(), last: String(per.LastName || '').trim(), dob: String(per.DOB || '').replace(/Z$/, '').slice(0, 10), dobText: per.DOBString || '' } };
  }
  async function chartHeader(win, ms = 20000) {
    const until = Date.now() + ms;
    while (Date.now() < until && !win.isDestroyed()) {
      await sleep(700);
      const r = await call(win, readChartHeader);
      if (r.state === 'login') return { needsLogin: true };
      if (r.state === 'ok') return { patient: r.patient };
    }
    return { error: 'timeout' };
  }
  // EHR patient search: rows are RxNT's patient objects. Pick the one whose chart number is the app's
  // patient id (the scheduler's PatientId is the EHR "Chart #"), else the one with the same name and DOB.
  function readSearchRows() {
    if (/auth\.rxnt\.com/.test(location.href)) return { state: 'login' };
    if (/patientDashboard/i.test(location.href)) return { state: 'dashboard' };
    const f = [...document.querySelectorAll('iframe')].find((x) => /PrescriberDashboardV2/.test(x.src) && /search/.test(x.src));
    const d = f && f.contentDocument; if (!d || !d.body) return { state: 'wait' };
    const rows = [];
    for (const r of d.querySelectorAll('.ag-center-cols-container .ag-row')) {
      const k = Object.getOwnPropertyNames(r).find((x) => x.startsWith('__AG_')); const x = k && r[k].renderedRow && r[k].renderedRow.rowNode && r[k].renderedRow.rowNode.data;
      if (x) rows.push({ internalId: x.PatientId, chart: String(x.ChartNumber || ''), first: String((x.Person || {}).FirstName || '').trim(), last: String((x.Person || {}).LastName || '').trim(), dob: String((x.Person || {}).DOB || '').replace(/Z$/, '').slice(0, 10) });
    }
    if (!rows.length && !/No Rows To Show/i.test(d.body.innerText || '')) return { state: 'wait' };
    return { state: 'ok', rows };
  }
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
  // Finds the chart for a patient the user picked and reads its header fresh from RxNT (for the confirm screen).
  // The chart must be this patient: same chart number (the app's patient id), or same name AND date of birth.
  // Anything missing or conflicting fails closed.
  function sameChart(p, who) {
    if (!p) return false;
    const chartOk = who.patientId && p.chart ? String(p.chart) === String(who.patientId) : null;
    if (chartOk === false) return false;
    // Any clear conflict stops it, even when the chart number matches: a different DOB, or a different name.
    const nm = (v) => String(v || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}]/gu, '');
    const bothName = nm(p.last) && nm(who.last), nameOk = !!bothName && nm(p.last) === nm(who.last) && (!nm(p.first) || !nm(who.first) || nm(p.first) === nm(who.first));
    const bothDob = !!who.dob && !!p.dob, dobOk = bothDob && p.dob === String(who.dob).slice(0, 10);
    if ((bothDob && !dobOk) || (bothName && !nameOk)) return false;
    return chartOk === true ? nameOk || dobOk : nameOk && dobOk;
  }
  async function findChart(pid, who) {
    const win = openReader(pid);
    try {
      const o = await openEhr(win); if (o === 'login') return { needsLogin: true };
      const q = `lname=${encodeURIComponent(String(who.last || '').slice(0, 30))}${who.first ? '&fname=' + encodeURIComponent(String(who.first).slice(0, 1)) : ''}`;
      await win.loadURL('https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/search?' + q).catch(() => {});
      for (let i = 0; i < 30 && !win.isDestroyed(); i++) {
        await sleep(700);
        const r = await call(win, readSearchRows);
        if (r.state === 'login') return { needsLogin: true };
        if (r.state === 'dashboard') {   // RxNT jumped straight into a chart: it must be this patient
          const h = await chartHeader(win); if (h.needsLogin) return h;
          return h.patient && sameChart(h.patient, who) ? { patient: h.patient } : { error: 'mismatch' };
        }
        if (r.state !== 'ok') continue;
        await sleep(900); const r2 = await call(win, readSearchRows);   // let the list settle; it must read the same twice
        if (r2.state !== 'ok' || r2.rows.length !== r.rows.length) continue;
        const matches = r2.rows.filter((x) => sameChart(x, who));
        if (matches.length !== 1) return { error: matches.length > 1 ? 'several' : 'notfound' };
        const pick = matches[0];
        await win.loadURL(patientDashUrl(pick.internalId, 'PatientDocuments')).catch(() => {});
        const h = await chartHeader(win); if (h.needsLogin) return h;
        if (!h.patient || String(h.patient.internalId) !== String(pick.internalId) || !sameChart(h.patient, who)) return { error: 'mismatch' };
        return { patient: h.patient };
      }
      return { error: 'notfound' };
    } finally { if (!win.isDestroyed()) win.destroy(); }
  }
  // Runs in the patient chart (PatientDashboard iframe). Steps: open the Add form, fill it, save.
  function uploadStep(step, b64, fileName, title, category, docDate, expectId, mime, desc) {
    const f = [...document.querySelectorAll('iframe')].find((x) => /PatientDashboard/.test(x.src));
    const d = f && f.contentDocument, w = f && f.contentWindow; if (!d || !w) return { state: 'wait' };
    let us = null; d.querySelectorAll('.ng-scope').forEach((el) => { try { const s = w.angular.element(el).scope(); if (s && s.UserSession && s.UserSession.Patient) us = s.UserSession; } catch (e) {} });
    if (!us || String(us.Patient.PatientId) !== String(expectId)) return { state: 'wrongpatient' };   // never upload into any other chart
    const fi = d.getElementById('fileupload');
    if (step === 'open') {
      if (fi && fi.offsetParent) return { state: 'open' };
      if (!/PatientDocuments/.test(w.location.hash)) { w.location.hash = '#/PatientDocuments'; return { state: 'wait' }; }
      const plus = d.querySelector('[ng-click^="vm.patientDocumentsConfigAdd"], [title="Add Patient Documents"]');
      if (plus) { plus.click(); return { state: 'wait' }; }
      return { state: 'wait' };
    }
    if (step === 'fill') {
      if (!fi) return { state: 'wait' };
      const form = fi.closest('form');
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      // Objects from the chart page's own window, so RxNT's upload code accepts them.
      const file = new w.File([bytes], fileName, { type: mime || 'application/pdf' });
      const dt = new w.DataTransfer(); dt.items.add(file); fi.files = dt.files;
      fi.dispatchEvent(new w.Event('change', { bubbles: true }));
      // input + change + blur: some RxNT fields (the date picker) only update their model when the field is left.
      const setv = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); el.dispatchEvent(new w.Event('blur', { bubbles: true })); };
      const t = form.querySelector('[ng-model="vm.PatientDocumentsInfo.Title"]'); if (t) setv(t, title);
      const ds = form.querySelector('[ng-model="vm.PatientDocumentsInfo.Description"]'); if (ds) setv(ds, desc || 'Fax received by Doximity, filed by Ruhwell Front Desk');
      const dd = form.querySelector('[ng-model="vm.PatientDocumentsInfo.DocumentDate"]'); if (dd) setv(dd, docDate);
      const sel = form.querySelector('select[name="CategoryId"]');
      if (sel) { const o = [...sel.options].find((x) => x.text.trim().toLowerCase() === String(category).toLowerCase()) || [...sel.options].find((x) => x.text.trim() === 'Other'); if (o) { sel.value = o.value; sel.dispatchEvent(new w.Event('change', { bubbles: true })); } }
      return { state: 'filled' };
    }
    if (step === 'ready') {   // everything really in place: one file of the right size, title, category, valid form, Save enabled
      if (!fi) return { state: 'wait' };
      const form = fi.closest('form'), n = fi.files ? fi.files.length : 0, size = n ? fi.files[0].size : 0;
      const t = form.querySelector('[ng-model="vm.PatientDocumentsInfo.Title"]'), sel = form.querySelector('select[name="CategoryId"]');
      const save = [...form.querySelectorAll('input[type=button], button')].find((b) => /^save$/i.test((b.value || b.innerText || '').trim()));
      const ok = n === 1 && size === Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0) && t && t.value === title && sel && sel.selectedIndex > 0 && !/ng-invalid/.test(form.className) && save && !save.disabled;
      // Which fields RxNT still calls invalid (field names only, never values), so the log says exactly what's missing.
      const invalid = [...form.querySelectorAll('.ng-invalid[ng-model], .ng-invalid[name]')].map((el) => String(el.getAttribute('ng-model') || el.getAttribute('name') || '').replace(/^vm\.PatientDocumentsInfo\./, '').toLowerCase().slice(0, 30)).slice(0, 6).join('+');
      return ok ? { state: 'ready' } : { state: 'wait', why: { n, sizeOk: size === Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0), title: !!(t && t.value === title), cat: !!(sel && sel.selectedIndex > 0), valid: !/ng-invalid/.test(form.className), save: !!(save && !save.disabled), invalid } };
    }
    if (step === 'save') {   // re-check right before the single click: right chart (checked above), one file, title, valid form, Save enabled
      if (!fi) return { state: 'wait' };
      if (window.__rmSaveClicked) return { state: 'saved' };   // never a second click
      const form = fi.closest('form'), t = form.querySelector('[ng-model="vm.PatientDocumentsInfo.Title"]');
      const save = [...form.querySelectorAll('input[type=button], button')].find((b) => /^save$/i.test((b.value || b.innerText || '').trim()));
      if (!(fi.files && fi.files.length === 1 && t && t.value === title && !/ng-invalid/.test(form.className) && save && !save.disabled)) return { state: 'notready' };
      window.__rmSaveClicked = 1; save.click(); return { state: 'saved' };
    }
    if (step === 'check') {   // the form closed and a row with our title is in the chart's documents
      if (fi && fi.offsetParent) return { state: 'wait' };
      const rf = d.querySelector('[ng-click="vm.noteChange()"]'); if (rf && !window.__rmRefreshed) { window.__rmRefreshed = 1; rf.click(); return { state: 'wait' }; }
      const found = [...d.querySelectorAll('table tbody tr td')].some((td) => (td.innerText || '').trim() === title);   // exact title, in this chart
      return { state: found ? 'ok' : 'wait' };
    }
    return { state: 'wait' };
  }
  // Look for the document in the chart (exact title). Used after Save, and on its own after a crash or an uncertain result.
  async function verifyInChart(pid, internalId, title) {
    const win = openReader(pid);
    try {
      const o = await openEhr(win); if (o === 'login') return { needsLogin: true };
      for (let k = 0; k < 2; k++) {
        await win.loadURL(patientDashUrl(internalId, 'PatientDocuments')).catch(() => {});
        const h = await chartHeader(win); if (h.needsLogin) return h; if (!h.patient || String(h.patient.internalId) !== String(internalId)) return { unknown: true };
        let read = false;
        for (let i = 0; i < 14 && !win.isDestroyed(); i++) {
          await sleep(800);
          const r = await call(win, uploadStep, 'check', '', '', title, '', '', internalId, '');
          if (r.state === 'ok') return { found: true };
          if (r.state === 'wait') read = await call(win, () => { const f = [...document.querySelectorAll('iframe')].find((x) => /PatientDashboard/.test(x.src)); const d = f && f.contentDocument; return !!(d && d.querySelectorAll('table tbody tr').length); }) === true;
        }
        if (!read) return { unknown: true };   // couldn't read the documents list: that proves nothing
      }
      return { found: false };   // read the intended chart's documents twice and the title isn't there
    } finally { if (!win.isDestroyed()) win.destroy(); }
  }
  async function uploadToChart(pid, internalId, pdfBase64, { fileName, title, description, category, docDate, mime, onSaving, onStep }) {
    const step = (x) => { try { onStep && onStep(x); } catch {} };
    const win = openReader(pid);
    try {
      step('Opening the chart');
      const o = await openEhr(win); if (o === 'login') return { needsLogin: true };
      await win.loadURL(patientDashUrl(internalId, 'PatientDocuments')).catch(() => {});
      const h = await chartHeader(win); if (h.needsLogin) return h; if (!h.patient || String(h.patient.internalId) !== String(internalId)) return { error: 'chart' };
      const run = async (step, n = 25) => { for (let i = 0; i < n && !win.isDestroyed(); i++) { const r = await call(win, uploadStep, step, ['fill', 'ready'].includes(step) ? pdfBase64 : '', fileName, title, category, docDate, internalId, mime, description); if (r.state === 'wrongpatient') return r; if (!['wait', 'loading'].includes(r.state)) return r; await sleep(700); } return { state: 'timeout' }; };
      let r = await run('open'); if (r.state !== 'open') return { error: r.state === 'wrongpatient' ? 'chart' : 'form', step: 'open' };
      await sleep(500);
      step('Attaching the fax');
      r = await run('fill'); if (r.state !== 'filled') return { error: r.state === 'wrongpatient' ? 'chart' : 'form', step: 'fill' };
      r = await run('ready', 20);
      if (r.state !== 'ready' && r.state !== 'wrongpatient') {   // one more fill (a slow form can drop the first one), then decide
        await run('fill'); r = await run('ready', 15);
      }
      if (r.state !== 'ready') return { error: r.state === 'wrongpatient' ? 'chart' : 'notready', step: 'ready', why: r.why };   // nothing saved
      step('Saving in RxNT');
      if (onSaving) onSaving();   // from here on the result is uncertain until the chart shows it
      // Save: only a definite answer from the page counts. "notready"/"wait" mean the page itself said nothing was
      // clicked, so it's safe to look again (up to 6 times). A lost reply (page reloaded, navigation, timeout) might
      // have followed a click, so it's uncertain and is never retried here.
      r = { state: 'notready' };
      for (let i = 0; i < 6 && !win.isDestroyed(); i++) {
        r = await win.webContents.executeJavaScript(`(${uploadStep.toString()})(${argCode(['save', '', fileName, title, category, docDate, internalId, mime, description])})`, true).catch(() => ({ state: 'lost' }));
        if (!['notready', 'wait'].includes(r.state)) break;
        await sleep(700);
      }
      if (['notready', 'wait'].includes(r.state)) return { error: 'notready' };   // the page confirmed: nothing clicked
      if (r.state !== 'saved') return { error: 'uncertain', step: 'save', why: { reply: r.state } };
      step("Checking it's in the chart");
      await sleep(2500);
      r = await run('check', 15); if (r.state === 'ok') return { ok: true };
      return { error: 'uncertain', step: 'check' };   // never press Save again on our own: check the chart instead
    } finally { if (!win.isDestroyed()) win.destroy(); }
  }

  // One read in a throwaway hidden window, capped at 150 seconds.
  let rxBusy = false, rxWin = null, rxAbort = null;
  async function readPendingOnce(pid) {
    if (rxBusy) return { error: 'busy' };
    rxBusy = true;
    let win, timer;
    try {
      win = rxWin = openReader(pid);   // inside try, so a failure here can't leave rxBusy stuck
      return await Promise.race([readPending(win), new Promise((r) => { rxAbort = r; timer = setTimeout(() => r({ error: 'timeout' }), 210000); })]);
    } finally { clearTimeout(timer); rxBusy = false; rxAbort = null; rxWin = null; if (win && !win.isDestroyed()) win.destroy(); }
  }
  // Called when the app gives up on a prescriptions read (time limit, wake): end it now and free the reader.
  function abortPending() { if (rxAbort) rxAbort({ error: 'cancelled' }); if (rxWin && !rxWin.isDestroyed()) rxWin.destroy(); }

  return { abortPending, sameChart, verifyInChart, findChart, uploadToChart, readPendingOnce };
};
