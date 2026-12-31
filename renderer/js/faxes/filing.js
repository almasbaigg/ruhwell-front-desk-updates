/* Faxes: choosing the patient, confirming, and saving to the RxNT chart (the only place in Faxes that does). */
// Step 1: Maria picks the patient. Nothing is pre-selected or guessed.
function pickPatientStep(f, pane = fxPane) {
  const weekAgo = Date.now() - 7 * 864e5, weekOut = Date.now() + 7 * 864e5;
  // Patients seen in the last week or booked in the next week come first (from the schedule the app has read).
  const recent = (p) => [p.lastVisit, p.nextVisit].some((v) => { const t = v ? new Date(v).getTime() : 0; return t > weekAgo && t < weekOut; });
  const when = (p) => { const n = p.nextVisit && new Date(p.nextVisit) > Date.now() - 864e5 ? p.nextVisit : null; return n ? `next visit ${new Date(n).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : p.lastVisit ? `seen ${new Date(p.lastVisit).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''; };
  // Suggestions first: the patient the fax itself names (and the closest matches in your patient list), each
  // with how strong the match is; then a search over everyone.
  const fd = f.found || null, nn = (x) => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  const fdLast = fd && fd.name ? nn(fd.name.split(' ').pop()) : '', fdFirst = fd && fd.name ? nn(fd.name.split(' ')[0]) : '';
  const strength = (p) => { const dobOk = fd && fd.dob && String(p.dob || '').slice(0, 10) === fd.dob, nameOk = fdLast && nn(p.last) === fdLast && (!fdFirst || nn(p.first).startsWith(fdFirst.slice(0, 3)));
    return dobOk && nameOk ? 'strong' : nameOk ? 'name' : dobOk ? 'dob' : null; };
  const pool = new Map();
  (f.suggest || []).forEach((x) => { const p = patients.find((q) => q.key === x.key); if (p) pool.set(p.key, p); });
  if (fd) patients.filter((p) => strength(p)).forEach((p) => pool.set(p.key, p));
  const rank = { strong: 0, name: 1, dob: 2 };
  const fromOcr = (p) => { const w = ((f.suggest || []).find((x) => x.key === p.key) || {}).why || ''; return /name/.test(w) && /DOB/.test(w) ? 'strong' : /DOB/.test(w) ? 'dob' : 'name'; };
  const sug = [...pool.values()].map((p) => ({ p, s: strength(p) || fromOcr(p) })).sort((a, b) => rank[a.s] - rank[b.s]).slice(0, 4);
  const LBL = { strong: ['Name and DOB match', 'ok'], name: ['Name only · check DOB', 'soon'], dob: ['DOB only · check name', 'soon'] };
  const ref = f.referral || null;
  $('fx-side').innerHTML = `<h3 class="fx-q">Which patient is this for?</h3>
    ${fd ? `<div class="fx-found"><span class="eyebrow">From the fax</span><b>${esc(fd.name || 'Name not readable')}</b><span>${fd.dob ? 'DOB ' + esc(dobText(fd.dob)) : 'No DOB found'}</span></div>` : ''}
    ${sug.length ? `<div class="fx-sugs"><p class="sec-label">Suggestions</p>${sug.map((x) => `<button class="fx-pt sug s-${x.s}" data-k="${esc(x.p.key)}"><span class="fp-main"><b>${esc(fullName(x.p))}</b><span>DOB ${esc(dobText(x.p.dob) || '—')}</span></span><em class="match ${LBL[x.s][1]}">${LBL[x.s][0]}</em></button>`).join('')}</div>`
      : fd && fd.name && !ref ? `<div class="fx-nomatch"><b>No verified patient match</b><span>The name read from the fax may be wrong. Search by name or date of birth below. A new patient? ⋯ → Mark as New Referral.</span></div>`
      : fd && fd.name ? `<div class="fx-referral"><b>Marked as a new referral</b><span>Add the patient in RxNT; the app will tell you when the fax can be saved.</span>
        ${ref ? `<span class="ref-state">${ref.status === 'ready' ? 'Patient found in RxNT' : 'Marked as new referral · checking RxNT'}</span><div class="row-gap"><button class="btn small" id="fx-ref-check">Check RxNT Now</button><button class="link-btn" id="fx-ref-undo">Not a Referral</button></div>` : `<button class="btn primary small" id="fx-ref">Mark as New Referral</button>`}</div>` : ''}
    <p class="sec-label">Everyone</p>
    <label class="search-box"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="fx-q" placeholder="Type a name or date of birth" autocomplete="off"></label>
    <div class="fx-results" id="fx-results"></div>`;
  if ($('fx-ref')) $('fx-ref').onclick = async () => { await window.api.faxReferral(f.id, true); toast('Marked as a new referral. Add the patient in RxNT; the app will check.'); fxData = await window.api.faxList(); openFax(f.id, true); };
  if ($('fx-ref-undo')) $('fx-ref-undo').onclick = async () => { await window.api.faxReferral(f.id, false); fxData = await window.api.faxList(); openFax(f.id, true); };
  if ($('fx-ref-check')) $('fx-ref-check').onclick = async (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Checking…'; const r = await bg('Looking for a new patient in RxNT', () => window.api.faxReferralCheck(f.id), (x) => (x && x.found ? 'Found in RxNT' : 'Not in RxNT yet')); patients = await window.api.patients(); fxData = await window.api.faxList(); toast(r && r.ready ? 'Found in RxNT' : 'Not in RxNT yet'); openFax(f.id, true); };
  const draw = () => {
    const q = $('fx-q').value.trim().toLowerCase(), qd = q.replace(/[^\d]/g, '');
    let hits = patients.filter((p) => p.first || p.last);
    if (q) hits = hits.filter((p) => `${p.first || ''} ${p.last || ''}`.toLowerCase().includes(q) || `${p.last || ''}, ${p.first || ''}`.toLowerCase().includes(q) || (qd.length >= 4 && dobText(p.dob).replace(/\D/g, '').includes(qd)));
    else hits = hits.filter(recent);
    hits = hits.sort((a, b) => (recent(b) - recent(a)) || String(a.last).localeCompare(String(b.last))).slice(0, 40);
    $('fx-results').innerHTML = (q || !hits.length ? '' : '<p class="muted small">This week\'s patients. Type to search everyone.</p>') + (hits.map((p) => `<button class="fx-pt" data-k="${esc(p.key)}"><b>${esc(fullName(p))}</b><span>DOB ${esc(dobText(p.dob) || '—')}${when(p) ? ` · ${esc(when(p))}` : ''}</span></button>`).join('') || `<p class="muted small">${q ? 'No matches. Try the last name or the date of birth (MM/DD/YYYY).' : 'No visits this week yet. Type a name or date of birth to search everyone.'}</p>`);
    $('fx-results').querySelectorAll('.fx-pt').forEach((b) => (b.onclick = () => confirmStep(f, patients.find((p) => p.key === b.dataset.k), pane)));
  };
  $('fx-side').querySelectorAll('.fx-sugs .fx-pt').forEach((b) => (b.onclick = () => confirmStep(f, patients.find((p) => p.key === b.dataset.k), pane)));
  $('fx-q').oninput = draw; draw();
}
// Step 2: read that patient's chart fresh from RxNT and show it next to the fax. She must confirm.
async function confirmStep(f, p, pane = fxPane) {
  if (!p) return;
  // Only the fax still on screen (same pane) may be touched by a late answer from RxNT.
  const live = () => fxOpen === f.id && fxPane === pane;
  if (!live()) return;
  $('fx-side').innerHTML = `<div class="fx-loading"><span class="spin"></span>Opening ${esc(fullName(p))}'s chart in RxNT…</div>`;
  const r = await window.api.faxFindChart(p.key, f.id);
  if (!live()) return;
  if (!r || !r.patient) {
    const why = { signin: 'RxNT needs you to sign in (Settings → Connections).', several: 'RxNT has more than one chart that matches. Open RxNT to add this fax.', notfound: "Couldn't find this patient's chart in RxNT.", mismatch: "The chart RxNT opened didn't match this patient (name, date of birth or chart number), so nothing will be added." }[(r || {}).error] || "Couldn't open the chart in RxNT.";
    $('fx-side').innerHTML = `<div class="fx-warn">${esc(why)}</div><div class="row-gap"><button class="btn" id="fx-again">Pick a different patient</button></div>`;
    $('fx-again').onclick = () => pickPatientStep(f, pane); return;
  }
  const c = r.patient;
  $('fx-side').innerHTML = `<h3 class="fx-q">Is this the right patient?</h3>
    <div class="fx-chart"><p class="muted small">From RxNT, just now</p><b>${esc(`${c.last}, ${c.first}`)}</b><span>DOB <strong>${esc(c.dobText || dobText(c.dob))}</strong></span><span>Chart # <strong>${esc(c.chart || '—')}</strong></span></div>
    <label class="fx-cat">Save as <select id="fx-cat">${FX_CATS.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label class="fx-field">Title<input id="fx-title" maxlength="120" placeholder="Title in RxNT"></label>
    <label class="fx-field">Description<textarea id="fx-desc" rows="2" maxlength="250" placeholder="Description in RxNT"></textarea></label>
    <label class="check fx-ack"><input type="checkbox" id="fx-ack"><span></span>I checked the name and date of birth on the fax</label>
    <div class="row-gap"><button class="btn" id="fx-no">No, pick again</button><button class="btn primary" id="fx-yes" disabled>${I.check}Yes, add to this chart</button></div>`;
  if (!c.chart) { $('fx-ack').closest('label').insertAdjacentHTML('beforebegin', '<div class="fx-warn">RxNT didn\'t return a chart number. Open the chart in RxNT to check it; this fax can\'t be filed from here until it does.</div>'); $('fx-ack').disabled = true; }
  window.api.faxTitleFor(f.id).then((t) => { if (!t || !live()) return; if (!$('fx-title').value) $('fx-title').value = t.title; if (!$('fx-desc').value) $('fx-desc').value = t.description; }).catch(() => {});
  $('fx-ack').onchange = (e) => { $('fx-yes').disabled = !e.target.checked || !c.chart; };
  $('fx-no').onclick = () => pickPatientStep(f, pane);
  $('fx-yes').onclick = async () => {
    const cat = $('fx-cat').value, title = $('fx-title').value.trim(), description = $('fx-desc').value.trim(), who = `${c.first} ${c.last}`;
    // Filing runs in the background: the sheet closes and Maria keeps working. Progress shows in the corner
    // (Activity); the result comes back as a pop-up and in the list.
    const job = jobStart('fax', `Filing fax to ${who}'s chart`, () => { go('faxes'); openFax(f.id); });
    fxBusy.add(f.id);
    // The button turns into the progress bar (3.14.1): each step RxNT really reached. Everything else on the sheet is locked.
    const bar = progressButton($('fx-yes'), 'Starting…');
    ['fx-no', 'fx-cat', 'fx-title', 'fx-desc', 'fx-ack'].forEach((x) => { if ($(x)) $(x).disabled = true; });
    $('fx-yes').closest('.row-gap').insertAdjacentHTML('afterend', '<p class="muted small">You can keep working. You\'ll get a pop-up when it\'s done.</p>');
    const stepOff = (d) => { if (d && d.id === f.id) { jobStep(job, d.step); bar.set(FX_STEPS[d.step], `${d.step}…`); } };
    fxStepWatch.add(stepOff);
    let res = await window.api.faxFile({ id: f.id, internalId: c.internalId, chart: c.chart, category: cat, confirmed: true, title, description }).catch(() => ({ error: 'uncertain' }));   // a lost reply is never treated as "nothing happened"
    fxStepWatch.delete(stepOff);
    if (res && res.ok && live() && bar.here()) { bar.done(res.already ? 'Already in the chart' : 'Saved to the chart'); await new Promise((r) => setTimeout(r, 1100)); }   // only after RxNT showed it in the chart
    fxBusy.delete(f.id);
    if (res && res.ok) { jobEnd(job, 'ok', res.already ? 'Already in the chart (not uploaded again)' : "Filed and checked it's in the chart"); toast(`Fax saved to the chart · ${fmtTime(new Date())}`, null, 'ok'); loadFaxes(); return; }
    const reopen = () => { go('faxes'); openFax(f.id).then(() => { $('fx-add') && $('fx-add').click(); }); };
    if (res && res.error === 'notfound-after') { jobEnd(job, 'needs', res.unknownPrecheck ? "Couldn't check whether it's already in the chart. Look in RxNT first." : "An earlier try isn't in the chart. Look in RxNT first.", ['Open', reopen]); if (!live()) return; }
    else if (!live()) { jobEnd(job, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.", ['Open', reopen]); return; }
    else jobEnd(job, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.", ['Open', reopen]);
    if (!(res && res.ok) && !(res && res.error === 'notfound-after')) toast(res && res.error === 'uncertain' ? "Fax: not sure it saved. Check the chart before trying again." : `Fax not saved: ${FX_WHY[(res || {}).error] || 'nothing was added'}`, null, 'bad');
    if (res && res.error === 'notfound-after') {   // an earlier try didn't show up in the chart: ask before uploading again
      const again = await new Promise((done) => { $('fx-side').innerHTML = `<div class="fx-warn">${res.unknownPrecheck ? "RxNT didn't let the app check whether this fax is already in the chart (maybe filed from the other computer)" : `An earlier try didn't show up in this chart${res.waitMin ? ` yet. RxNT can be slow, so uploading again is possible in ${res.waitMin} min` : ''}`}. Look in RxNT first. Upload it again only if it's really not there.</div><div class="row-gap"><button class="btn" id="fx-look">Open in RxNT</button><button class="btn" id="fx-cancel">Cancel</button><button class="btn primary" id="fx-again2">It's not there. Upload again</button></div>`; $('fx-look').onclick = () => window.api.openRxnt('todo'); $('fx-cancel').onclick = () => done(false); $('fx-again2').onclick = () => done(true); });
      if (!again || !live()) return live() && openFax(f.id);
      const job2 = jobStart('fax', `Filing fax to ${who}'s chart (again)`, () => { go('faxes'); openFax(f.id); });
      $('fx-side').innerHTML = `<div class="fx-loading"><span class="spin"></span>Adding the fax, then checking it's there…</div>`;
      res = await window.api.faxFile({ id: f.id, internalId: c.internalId, chart: c.chart, category: cat, confirmed: true, again: true, title, description }).catch(() => ({ error: 'uncertain' }));
      if (res && res.ok) { jobEnd(job2, 'ok', "Filed and checked it's in the chart"); toast(`Fax saved to the chart · ${fmtTime(new Date())}`, null, 'ok'); loadFaxes(); return; }
      jobEnd(job2, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.");
      if (!live()) return;
    }
    const why = FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.";
    $('fx-side').innerHTML = `<div class="fx-warn">${esc(why)}</div><div class="row-gap"><button class="btn" id="fx-retry">Try Again</button><button class="btn" id="fx-rx">Open in RxNT</button></div>`;
    $('fx-retry').textContent = (res || {}).error === 'uncertain' ? 'Check the chart' : 'Try Again';
    $('fx-retry').onclick = () => confirmStep(f, p, pane);   // after an uncertain result the next confirm only checks the chart (main.js)
    $('fx-rx').onclick = () => window.api.openRxnt('todo');
  };
}
const FX_STEPS = { 'Opening the chart': .2, 'Attaching the fax': .45, 'Saving in RxNT': .7, "Checking it's in the chart": .9 };
const FX_WHY = { signin: 'RxNT needs you to sign in.', uncertain: "RxNT didn't confirm it yet. Pressing the button again will only check the chart, not upload a second copy.", chart: 'RxNT opened a different chart, so nothing was uploaded.', already: 'This fax is already filed.', 'previous-chart': "An earlier try for this fax went to a different chart and isn't confirmed yet. Check that chart in RxNT first.", busy: 'Another fax is being filed. Try again in a moment.', confirm: 'Please pick the patient and confirm again.', nochart: "RxNT didn't return a chart number, so nothing was filed.", notready: "RxNT's form didn't take the file, so nothing was saved." };
const fxBusy = new Set(), fxStepWatch = new Set();
window.api.onFaxStep((d) => fxStepWatch.forEach((fn) => fn(d)));
