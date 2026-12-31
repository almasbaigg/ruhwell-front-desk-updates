// Reads today's schedule from RxNT using the app's own signed-in browser session.
// RxNT's scheduler page already holds each appointment (name, phones, age, status)
// in memory, so we read it straight from the page — no clicking through charts.
const { BrowserWindow, session, net } = require('electron');
const store = require('./store');
const { diag } = require('./diag');
const fs = require('fs');

const partitionFor = (pid) => `persist:rxnt-${pid}`;
const SCHEDULER = 'https://app2.rxnt.com/SchedulerV2/#/appointment';

// Runs inside the RxNT scheduler page. `target` is YYYY-MM-DD. `view` is 'appointment' (default) or
// 'availabilitycalendar': visits a patient confirmed through the portal (PNF) only show on Availability.
function readSchedule(target, view) {
  view = view || 'appointment';
  if (location.host.includes('auth.rxnt.com') || /\/login/i.test(location.pathname)) return { state: 'login' };
  if (!location.href.includes('SchedulerV2')) return { state: 'elsewhere', url: location.href };
  if (location.hash.indexOf('#/' + view) !== 0) { location.hash = '#/' + view; window.__rmNav = null; return { state: 'navigating' }; }
  const calEl = document.querySelector('.fc');
  if (!calEl || !window.angular) return { state: 'loading' };
  let cal = null;
  try { cal = angular.element(document.body).injector().get('uiCalendarConfig').calendars.myCalendar; } catch (e) {}
  if (!cal || !cal.fullCalendar) return { state: 'loading' };
  const shown = cal.fullCalendar('getDate').format('YYYY-MM-DD');
  if (target && shown !== target) {
    // RxNT can refuse some days (e.g. weekends hidden). After a few tries, report the day as closed.
    const nav = (window.__rmNav && window.__rmNav.target === target) ? window.__rmNav : (window.__rmNav = { target, n: 0, t: Date.now() });
    nav.n++;
    if (nav.n > 4 && Date.now() - nav.t > 1500) {
      let inView = false;
      try { const v = cal.fullCalendar('getView'); inView = v.start.format('YYYY-MM-DD') <= target && target < v.end.format('YYYY-MM-DD'); } catch (e) {}
      // Only weekends (which RxNT hides) count as closed. Any other day RxNT won't open is "couldn't read",
      // never an empty day, or every visit on it would look cancelled.
      const dow = new Date(target + 'T12:00:00').getDay();
      if (!inView) return dow === 0 || dow === 6 ? { state: 'ok', pending: 0, date: target, closed: true, dateLabel: '', items: [], blocks: [] } : { state: 'navfail' };
    }
    cal.fullCalendar('gotoDate', target); return { state: 'navigating' };
  }
  window.__rmNav = null;
  const scope = angular.element(calEl).isolateScope();
  if (!scope || !scope.eventSources) return { state: 'loading' };
  const local = (v) => String(v || '').replace(/Z$/, '');   // RxNT labels local clock time with "Z"
  const ageFrom = (dob) => {
    const d = new Date(local(dob)); if (isNaN(d) || d.getFullYear() < 1900) return null;
    const t = new Date(); let a = t.getFullYear() - d.getFullYear();
    if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) a--;
    return a;
  };
  const out = {}, blocks = {};
  for (const src of scope.eventSources) {
    for (const e of Object.values(src || {})) {
      if (!e || typeof e !== 'object') continue;
      if (!e.Appointment) {
        if (view !== 'appointment') continue;   // Availability shows open slots here, not "Not available" blocks
        // Provider blocks such as "Maria Baig, PA-C - Not Available - Out of Office"
        const title = String(e.title || e.Title || '');
        const bs = local(e.StartDateTime || e.Start || (e.start && e.start.format && e.start.format()));
        if (!title || !bs || (target && bs.slice(0, 10) !== target)) continue;
        const parts = title.split(' - ').map((x) => x.trim()).filter(Boolean);
        const k = bs + '|' + title;
        if (!blocks[k]) blocks[k] = { who: parts[0] || '', label: parts.slice(1).join(' · ') || title, start: bs, end: local(e.EndDateTime || e.End || (e.end && e.end.format && e.end.format())) };
        continue;
      }
      const A = e.Appointment;
      const start = local(e.StartDateTime || e.Start);
      if (target && start.slice(0, 10) !== target) continue;
      const apptId = e.AppointmentId || A.AppointmentId;   // the inner Appointment.AppointmentId is often 0
      if (!apptId || out[apptId]) continue;
      const P = A.Patient || {}, per = P.Person || {}, pi = per.PersonInfo || {};
      const parts = String(e.PatientName || '').split(',');
      const st = A.AppointmentStatusType || {};
      out[apptId] = {
        appointmentId: apptId, patientId: e.PatientId || A.PatientId || P.PatientId, chart: P.ChartNumber || '',
        dob: String(per.DOB || pi.DOB || '').replace(/Z$/, '').slice(0, 10),
        last: (parts[0] || '').trim(), first: (parts.slice(1).join(',') || '').trim(),
        age: ageFrom(per.DOB || pi.DOB),
        cell: pi.CellPhone || '', home: pi.HomePhone || '', preferred: pi.PreferedNumber || '',
        email: ((roots) => { const seen = new Set(), ok = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) && !/@ruhwellmed\.com$/i.test(v.trim()); let out = ''; const skip = /guarant|responsib|guardian|parent|emergency|relation|provider|doctor|physician|practice|staff|user|employer|pharmac|insur|referr/i; const go = (o, d) => { if (out || !o || typeof o !== 'object' || d > 4 || seen.has(o)) return; seen.add(o); for (const [k, v] of Object.entries(o)) if (!out && /mail/i.test(k) && ok(v)) out = v.trim(); for (const [k, v] of Object.entries(o)) if (!out && v && typeof v === 'object' && !skip.test(k)) go(v, d + 1); }; roots.forEach((r) => go(r, 0)); return out; })([pi, per, typeof P !== 'undefined' ? P : null, typeof p !== 'undefined' ? p : null]),
        statusCode: st.Code || '', statusText: st.Description || '',
        start, end: local(e.EndDateTime || e.End),
        visitType: (A.CompanyAppointmentTemplate || {}).Name || '',
      };
    }
  }
  const h = document.querySelector('.fc-toolbar h2, .fc-center h2');
  let pending = -1; try { pending = angular.element(document.body).injector().get('$http').pendingRequests.length; } catch (e) {}   // -1 = unknown (not "done")
  return { state: 'ok', pending, date: shown, dateLabel: h ? h.innerText.trim() : '', items: Object.values(out), blocks: Object.values(blocks) };
}
const scriptFor = (target, view) => `(${readSchedule.toString()})(${JSON.stringify(target || '')}, ${JSON.stringify(view || 'appointment')})`;
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const { sleep } = require('./shared');

function makeWindow(pid, show, parent) {
  return require('./winbits').addControls(new BrowserWindow({
    show, parent, modal: require('./winbits').modalFor(parent), width: 1200, height: 850,
    title: 'Sign in to RxNT', autoHideMenuBar: true,
    webPreferences: { partition: partitionFor(pid), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  }));
}

async function evaluate(win, target, view) {
  try { return await win.webContents.executeJavaScript(scriptFor(target, view), true); }
  catch { return { state: 'loading' }; }
}

// Poll until RxNT has loaded the target day: no HTTP requests in flight for two
// checks in a row (usually under a second). Falls back to "unchanged for 3s".
async function waitForSchedule(win, target, timeoutMs = 45000, view) {
  const end = Date.now() + timeoutMs;
  let last = null, stableSince = 0, idle = 0, okSince = 0, loginSince = 0;
  while (Date.now() < end) {
    if (win.isDestroyed()) return { state: 'closed' };
    const r = await evaluate(win, target, view);
    // 3.11: RxNT's scheduler passes through its sign-in address on the way in (and comes straight back when the
    // session is good). Only a sign-in page that stays for 8 s means signed out; it was counted at once before.
    if (r.state === 'login') { if (!loginSince) loginSince = Date.now(); if (Date.now() - loginSince >= 8000) return r; await sleep(1000); continue; }
    loginSince = 0;
    if (r.state === 'elsewhere' && String(r.url || '').startsWith('https://app2.rxnt.com/')) { win.loadURL(SCHEDULER).catch(() => {}); await sleep(2000); continue; }
    if (r.state === 'navigating') { last = null; idle = 0; okSince = 0; await sleep(250); continue; }
    if (r.state === 'ok' && r.closed) return r;
    if (r.state === 'navfail') return r;
    if (r.state === 'ok') {
      if (!okSince) okSince = Date.now();
      idle = r.pending === 0 ? idle + 1 : 0;
      if (idle >= 2 && Date.now() - okSince >= 400) return r;
      const sig = r.items.map((i) => i.appointmentId + i.statusCode + i.start).sort().join('|') + '#' + (r.blocks || []).length;
      if (sig !== last) { last = sig; stableSince = Date.now(); }
      // "Unchanged for 3 s" only counts when RxNT isn't still loading, or visits are already showing:
      // an empty screen with requests still going is not a confirmed empty day.
      // If RxNT won't say how many requests are open (-1), an empty screen must stay unchanged a little longer.
      else if (Date.now() - stableSince > 3000 && (r.pending === 0 || r.items.length || (r.pending < 0 && Date.now() - stableSince > 6000))) return r;
    }
    await sleep(250);
  }
  return { state: 'timeout' };
}

function pickPhone(i) {
  for (const [src, v] of [['Cell', i.cell], ['Preferred', i.preferred], ['Home', i.home]]) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length >= 10 && !/^0+$/.test(d)) return { phone: d.slice(-10), phoneSource: src };
  }
  return { phone: '', phoneSource: '' };
}

// Reads one day. Pass `reuse` (a hidden window from openReader) to avoid reloading RxNT.
async function fetchDay(pid, date, reuse) {
  const target = date || localDate();
  const win = reuse || makeWindow(pid, false);
  try {
    if (!reuse || !win.webContents.getURL().includes('SchedulerV2')) await win.loadURL(SCHEDULER).catch(() => {});
    let r = await waitForSchedule(win, target, 30000);
    if (r.state === 'timeout') { await win.loadURL(SCHEDULER).catch(() => {}); r = await waitForSchedule(win, target, 45000); }
    if (r.state === 'login') return { needsLogin: true };
    if (r.state === 'navfail') return { error: `RxNT wouldn't open ${target}.` };
    if (r.state !== 'ok') return { error: 'RxNT was slow to answer. Trying again shortly.' };
    // Second source: the Availability calendar. Visits a patient confirmed through the RxNT portal disappear
    // from the Appointments view but stay here. Cancelled visits only show on Appointments, so that view wins.
    let avail = null, sources = ['appointments'], incomplete = [];
    if (!r.closed) {
      const r2 = await waitForSchedule(win, target, 30000, 'availabilitycalendar');
      if (r2.state === 'ok') { avail = r2; sources.push('availability'); } else incomplete.push('availability');   // the caller keeps visits only that view had
      win.webContents.executeJavaScript("location.hash = '#/appointment'", true).catch(() => {});
    }
    const byId = {};
    for (const i of r.items) byId[i.appointmentId] = { ...i, seenIn: ['appointments'] };
    for (const i of (avail ? avail.items : [])) {
      if (byId[i.appointmentId]) byId[i.appointmentId].seenIn.push('availability');
      else byId[i.appointmentId] = { ...i, seenIn: ['availability'] };
    }
    const items = Object.values(byId)
      .map((i) => ({ ...i, ...pickPhone(i) }))
      .sort((a, b) => String(a.start).localeCompare(String(b.start)));
    return { date: r.date, closed: !!r.closed, dateLabel: r.dateLabel, items, sources, incomplete, blocks: (r.blocks || []).sort((a, b) => a.start.localeCompare(b.start)) };
  } finally {
    if (!reuse && !win.isDestroyed()) win.destroy();
  }
}
// Hidden reader window. Links that would open a new window load in this one instead.
function openReader(pid) {
  const win = makeWindow(pid, false);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/[\w.-]*rxnt\.com\//.test(url)) win.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  return win;
}

// ---------- Full patient directory (RxNT "Search Patients", A to Z) ----------
function searchStep(letter) {
  // Types a last-name prefix into RxNT's top search box and presses Enter.
  const ln = [...document.querySelectorAll('input')].find((i) => i.placeholder === 'Last Name');
  const fn = [...document.querySelectorAll('input')].find((i) => i.placeholder === 'First Name');
  if (!ln) return { state: 'loading' };
  const setv = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (fn) setv(fn, '');
  setv(ln, letter);
  ['keydown', 'keypress', 'keyup'].forEach((t) => ln.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', keyCode: 13, which: 13, bubbles: true })));
  return { state: 'sent' };
}
function searchRead(letter) {
  const L = letter.toLowerCase();
  if (location.host.includes('auth.rxnt.com')) return { state: 'login' };
  const digitsOnly = (v) => String(v || '').replace(/\D/g, '');
  if (location.hash.includes('patientdashboard')) return { state: 'dashboard' };   // single match opened the chart
  if (!location.hash.includes('searchpatients')) return { state: 'loading' };
  const total = +((document.body.innerText.match(/Total items:?\s*([\d,]+)/i) || [])[1] || 'x').replace(/,/g, '');
  if (isNaN(total)) return { state: 'loading' };
  const hdr = [...document.querySelectorAll('.dx-header-row td')].map((td) => td.innerText.trim());
  const col = (n) => hdr.indexOf(n);
  const rows = [...document.querySelectorAll('.dx-data-row')].map((r) => {
    const c = (n) => (r.children[col(n)]?.innerText || '').trim();
    return { last: c('Last Name'), first: c('First Name'), dob: c('DOB'), chart: c('Chart #'), listedPhone: digitsOnly(c('Phone')) };
  });
  if (rows.length !== total) return { state: 'loading' };
  if (rows.some((r) => !r.last.toLowerCase().startsWith(L))) return { state: 'loading' };   // still showing the previous letter
  return { state: 'ok', rows, total };
}
// From an open chart back to the search results (only ever within RxNT's scheduler page).
function goBack() { if (!location.hash.includes('patientdashboard') || history.length < 2) return { ok: false }; history.back(); return { ok: true }; }
function openRow(i) {
  const r = document.querySelectorAll('.dx-data-row')[i];
  if (!r) return { state: 'missing' };
  const b = r.children[0].querySelector('.dx-button') || r.children[0].querySelector('.dx-icon');
  if (!b) return { state: 'missing' };
  b.click(); return { state: 'sent' };
}
function readDash(expectChart) {
  if (!location.hash.includes('patientdashboard')) return { state: 'loading' };
  let sc = null;
  document.querySelectorAll('.ng-scope').forEach((el) => { const s = angular.element(el).scope(); if (s && s.pd && s.pd.patient && s.pd.patient.Person) sc = s; });
  if (!sc) return { state: 'loading' };
  const p = sc.pd.patient, per = p.Person || {}, pi = per.PersonInfo || {}, info = p.PatientInfo || {};
  const chart = String(info.ChartNumber || '');
  if (expectChart && chart !== String(expectChart)) return { state: 'loading' };   // previous patient still on screen, or no chart number yet: not proof
  let first = '', last = '';
  const nm = document.body.innerText.match(/([A-Za-z'’.\- ]+),\s*([A-Za-z'’.\- ]+)\s*\n[^\n]*DOB/);
  if (nm) { last = nm[1].trim(); first = nm[2].trim(); }
  // Parent/guardian: best-effort search of the chart for a guarantor, responsible party, guardian or emergency contact.
  let guardian = null;
  try {
    const seen = new Set();
    const nameOf = (o) => { const pp = o.Person || o; const f = pp.FirstName || pp.FName || '', l = pp.LastName || pp.LName || ''; return f || l ? { first: String(f).trim(), last: String(l).trim() } : null; };
    const walk = (o, depth, hint) => {
      if (!o || typeof o !== 'object' || depth > 5 || seen.has(o) || guardian) return; seen.add(o);
      if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1, hint)); return; }
      const rel = String(o.RelationshipType?.Description || o.Relationship?.Description || o.RelationDescription || o.Relationship || '');
      if ((hint || /mother|father|parent|guardian/i.test(rel)) && o.PersonId !== p.PersonId) {
        const n = nameOf(o); if (n && (n.first || n.last) && !(n.first === pi.FirstName && n.last === pi.LastName)) { guardian = { ...n, rel: rel || hint }; return; }
      }
      for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') walk(v, depth + 1, /guarant|responsib|guardian|parent|emergency|relation/i.test(k) ? k : hint);
    };
    walk(p, 0, '');
  } catch {}
  // 3.12 new-account follow-ups: does RxNT's own data for this chart list any appointments? Best effort: only a list
  // whose name says appointments counts, and only its dates are read. "Read" with none found is what lets a follow-up
  // go out by itself; anything unclear waits for Maria.
  let apptsRead = false; const apptDates = [], apptKeys = [];
  try {
    const seen2 = new Set();
    const walk2 = (o, d) => {
      if (!o || typeof o !== 'object' || d > 4 || seen2.has(o)) return; seen2.add(o);
      for (const [k, v] of Object.entries(o)) {
        if (/^(upcoming|future|past|previous|patient|scheduled)?appointments?(list)?$/i.test(k) && Array.isArray(v)) {
          apptsRead = true; if (apptKeys.length < 6) apptKeys.push(k);
          for (const a of v) { if (!a || typeof a !== 'object') { apptDates.push('?'); continue; } let got = false; for (const [k2, v2] of Object.entries(a)) if (/(start|date|time)/i.test(k2) && typeof v2 === 'string' && !isNaN(Date.parse(v2))) { apptDates.push(v2.slice(0, 19)); got = true; break; } if (!got) apptDates.push('?'); }
        } else if (v && typeof v === 'object' && !Array.isArray(v)) walk2(v, d + 1);
      }
    };
    walk2(sc.pd, 0);
  } catch {}
  return { state: 'ok', patient: {
    apptsRead, apptDates: apptDates.slice(0, 20), apptKeys, apptReadAt: Date.now(),
    guardianFirst: guardian ? guardian.first : '', guardianLast: guardian ? guardian.last : '', guardianRel: guardian ? String(guardian.rel).slice(0, 40) : '',
    patientId: p.PatientId, chart, first, last, age: typeof per.Age === 'number' && per.Age > 0 ? per.Age : null,
    dob: String(pi.DOB || per.DOB || '').replace(/Z$/, '').slice(0, 10),
    cell: pi.CellPhone || '', home: pi.HomePhone || '', preferred: pi.PreferedNumber || '', emailChecked: true,
    // The chart's phone fields were really read (filled or blank), so a number removed in RxNT can be removed here too.
    phonesRead: !!pi && ['CellPhone', 'HomePhone', 'PreferedNumber'].some((k) => k in pi),
    // Only a chart that actually has an email field (filled or blank) can say the email was removed.
    emailRead: [pi, per].some((o) => o && Object.keys(o).some((k) => /mail/i.test(k))),
    email: ((roots) => { const seen = new Set(), ok = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) && !/@ruhwellmed\.com$/i.test(v.trim()); let out = ''; const skip = /guarant|responsib|guardian|parent|emergency|relation|provider|doctor|physician|practice|staff|user|employer|pharmac|insur|referr/i; const go = (o, d) => { if (out || !o || typeof o !== 'object' || d > 4 || seen.has(o)) return; seen.add(o); for (const [k, v] of Object.entries(o)) if (!out && /mail/i.test(k) && ok(v)) out = v.trim(); for (const [k, v] of Object.entries(o)) if (!out && v && typeof v === 'object' && !skip.test(k)) go(v, d + 1); }; roots.forEach((r) => go(r, 0)); return out; })([pi, per, typeof P !== 'undefined' ? P : null, typeof p !== 'undefined' ? p : null]),
  } };
}
// Runs a function inside the RxNT page. Arguments are written out as code, so an empty (undefined) one must be
// spelled out, or the call becomes invalid code and every read silently fails.
const argCode = (args) => args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',');
const call = (win, fn, ...args) => win.webContents.executeJavaScript(`(${fn.toString()})(${argCode(args)})`, true).catch(() => ({ state: 'loading' }));

async function runSearch(win, L) {
  for (let t = 0; t < 40; t++) {
    const chk = await call(win, readSchedule, '');
    if (chk.state === 'login') return { needsLogin: true };
    const s = await call(win, searchStep, L);
    if (s.state === 'sent') break;
    await sleep(500);
  }
  const end = Date.now() + 20000, started = Date.now();
  while (Date.now() < end) {
    await sleep(600);
    const r = await call(win, searchRead, L);
    if (r.state === 'login') return { needsLogin: true };
    if (r.state === 'dashboard') return { dashboard: true };
    if (r.state === 'ok' && (r.rows.length || Date.now() - started > 3500)) return r;
  }
  return { rows: [], timedOut: true };   // not the same as "no patients for this letter"
}
async function waitDash(win, expectChart) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    await sleep(500);
    const r = await call(win, readDash, expectChart || '');
    if (r.state === 'ok') return r.patient;
  }
  return null;
}

// Patient directory, in small steps so clicks in the app never wait long:
// listLetter() searches one letter; openPatient() opens one chart for its phone numbers.
async function listLetter(win, L) {
  if (!win.webContents.getURL().includes('SchedulerV2')) await win.loadURL(SCHEDULER).catch(() => {});
  const r = await runSearch(win, L);
  if (r.needsLogin) return { needsLogin: true };
  if (r.dashboard) { const p = await waitDash(win); return p ? { rows: [{ ...p, detailAt: Date.now(), done: true }] } : { rows: [], timedOut: true }; }
  return { rows: r.rows || [], timedOut: !!r.timedOut };
}
// Searching the letter again for every chart is what made Contacts slow (3.14.3). The list on screen is used again when it
// is still this letter's and has this chart: right after listLetter(), and after going back from the chart before. If going
// back doesn't bring the list twice in a row, this window stops trying and searches as before. Either way the chart that
// opens must show this patient's chart number.
async function sameList(win, L, row) {
  if (!row.chart) return null;
  const has = (r) => r.state === 'ok' && r.rows.some((x) => x.chart === row.chart);
  let r = await call(win, searchRead, L);
  if (r.state === 'login') return { needsLogin: true };
  if (has(r)) return r;
  if (r.state !== 'dashboard' || (win.backMiss || 0) >= 2 || !(await call(win, goBack)).ok) return null;
  for (let t = 0; t < 8; t++) { await sleep(400); r = await call(win, searchRead, L); if (r.state === 'login') return { needsLogin: true }; if (has(r)) { win.backMiss = 0; return r; } }
  win.backMiss = (win.backMiss || 0) + 1; return null;
}
async function openPatient(win, L, i, row) {
  const r = (await sameList(win, L, row)) || await runSearch(win, L);
  if (r.needsLogin) return { needsLogin: true };
  // Landed straight on one chart: only use it if it's this patient's chart (never mix two people's details).
  if (r.dashboard) { const p = row.chart ? await waitDash(win, row.chart) : null; return p ? { patient: { ...row, ...p, detailAt: Date.now() } } : { patient: row, failed: true }; }
  const rows = r.rows || [];
  const at = rows.findIndex((x) => x.chart && x.chart === row.chart);
  const o = await call(win, openRow, at >= 0 ? at : i);
  const p = o.state === 'sent' && row.chart ? await waitDash(win, row.chart) : null;
  return p ? { patient: { ...row, ...p, first: row.first || p.first, last: row.last || p.last, detailAt: Date.now() } } : { patient: row, failed: true };
}

// Visible window: user signs in to RxNT once; the session cookie is kept in the
// app's persistent partition so later reads happen silently.
/* Saved RxNT sign-in (asked for, so nobody has to type it again): when you sign in, the app remembers the
   username and password, encrypted on this computer with the OS keychain. If RxNT signs the app out, it signs
   back in by itself in a hidden window. A verification-code step still needs you, so it asks then. */
const credFile = (pid) => `rxnt-login-${pid}.bin`;
const savedLogin = (pid) => { const c = store.raw.readSecure(credFile(pid), null); return c && c.u && c.p ? c : null; };
const saveLogin = (pid, u, p) => { if (store.settings.get().rememberRxnt === false || !u || !p) return; try { store.raw.writeSecure(credFile(pid), { u, p, at: new Date().toISOString() }); } catch {} };
// The sign-in name only (an email or username) — shown in Settings and on the portal page; never the password.
const loginUser = (pid) => { const c = store.raw.readSecure(credFile(pid), null); return c && c.u ? String(c.u) : ''; };
// 3.11: "wrong password" marks made by the older, too-broad check are cleared once (the narrower check will catch a
// real one again on the first try); a real one still stops quiet sign-in.
function clearOldBadMark(pid) { const c = savedLogin(pid); if (c && c.bad && Date.parse(c.bad) < Date.parse('2026-12-16T00:00:00Z')) { try { const { bad, ...rest } = c; store.raw.writeSecure(credFile(pid), rest); } catch {} if (blockedAuth(pid) === 'password') recordHumanStep(pid, ''); return true; } return false; }
const markLoginBad = (pid) => { const c = savedLogin(pid); if (c) try { store.raw.writeSecure(credFile(pid), { ...c, bad: new Date().toISOString() }); } catch {} };
// Removes the saved sign-in for good and reports whether it's really gone.
function forgetLogin(pid) {
  const f = store.raw.file(credFile(pid));
  try { fs.rmSync(f, { force: true }); } catch {}
  return !fs.existsSync(f);
}
/* Authenticator codes (asked for, for a seamless sign-in): the authenticator's setup key is saved encrypted on this
   computer like the password, and the app works out the same 6-digit code the phone app shows (RFC 6238). */
const totpFile = (pid) => `rxnt-totp-${pid}.bin`;
function parseTotpKey(raw) {
  let k = String(raw || '').trim();
  const m = k.match(/[?&]secret=([^&]+)/i); if (m) k = decodeURIComponent(m[1]);
  k = k.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  return /^[A-Z2-7]{16,}$/.test(k) ? k : '';
}
function base32(k) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const ch of k) { val = (val << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totpAt(key, ms = Date.now()) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(ms / 30000)));
  const h = require('crypto').createHmac('sha1', base32(key)).update(c).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const savedTotp = (pid) => { const c = store.raw.readSecure(totpFile(pid), null); return c && c.k ? c.k : ''; };
// Why a pasted key was refused, in plain words (and a shape for the log that never includes the key itself).
function totpProblem(raw) {
  const k = String(raw || '').trim().replace(/[\s-]/g, '');
  if (!k) return { why: 'Nothing was pasted.', shape: 'empty' };
  if (/^\d{6,8}$/.test(k)) return { why: "That's a 6-digit code from the phone app. The app needs the setup key instead: the long letters-and-numbers text RxNT shows under \"Can't scan?\" when you add the authenticator.", shape: 'code' };
  const bad = [...new Set(k.toUpperCase().replace(/=+$/, '').replace(/[A-Z2-7]/g, ''))].join(' ');
  const shape = `len=${k.length} other=${bad.replace(/[A-Za-z0-9]/g, (c) => (/\d/.test(c) ? 'digit' : 'letter')) || 'none'}`;
  if (k.length < 16) return { why: `That key is too short (${k.length} characters). Copy the whole setup key.`, shape };
  return { why: `That doesn't look like an authenticator setup key (it has ${bad ? `characters a key can't have: ${bad.length > 12 ? 'several' : bad}` : 'an unusual format'}). Copy the text under "Can't scan?" in RxNT, or send a Problem report.`, shape };
}
function saveTotp(pid, raw) { const k = parseTotpKey(raw); if (!k) return ''; store.raw.writeSecure(totpFile(pid), { k, at: new Date().toISOString() }); return savedTotp(pid) === k ? totpAt(k) : ''; }
function forgetTotp(pid) { const f = store.raw.file(totpFile(pid)); try { fs.rmSync(f, { force: true }); } catch {} return !fs.existsSync(f); }
// A code with at least 5 seconds left, so it never expires on the way in.
async function freshCode(pid) { const k = savedTotp(pid); if (!k) return ''; const left = 30000 - (Date.now() % 30000); if (left < 5000) await sleep(left + 300); return totpAt(k); }
// Runs in the RxNT code page: types the code (one box, or one box per digit) and submits it once.
function fillCode(code) {
  const vis = (el) => el && el.offsetParent !== null;
  const boxes = [...document.querySelectorAll('input')].filter((i) => vis(i) && !/password|hidden|checkbox|radio|submit|button/.test(i.type));
  if (!boxes.length) return { filled: false };
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const singles = boxes.filter((b) => b.maxLength === 1);
  if (singles.length >= 6) singles.slice(0, 6).forEach((b, i) => set(b, code[i]));
  else set(boxes.find((b) => b.autocomplete === 'one-time-code') || boxes.find((b) => /code|otp|token|verif/i.test(b.name + b.id + b.placeholder)) || boxes[0], code);
  const remember = [...document.querySelectorAll('input[type=checkbox]')].find((c) => vis(c) && /remember|trust|don.t ask/i.test((c.closest('label') || c.parentElement || {}).innerText || ''));
  if (remember && !remember.checked) remember.click();
  setTimeout(() => {
    const btn = [...document.querySelectorAll('button, input[type=submit]')].filter(vis).find((b) => /verify|submit|continue|sign in|log ?in|next|confirm/i.test(b.innerText || b.value || '') || b.type === 'submit');
    if (btn) btn.click(); else { const f = boxes[0].form; if (f) f.requestSubmit ? f.requestSubmit() : f.submit(); }
  }, 300);
  return { filled: true };
}
const AUTH_OK = /^https:\/\/([\w-]+\.)*rxnt\.com(\/|$)/i;   // only RxNT's own pages ever see the saved sign-in
// Runs in the RxNT login page: what's currently typed in the username/password boxes (read, never logged).
function readLoginBoxes() {
  const u = document.querySelector('input[autocomplete=username], input[type=email], #tenant-discovery-username, input[name*=user i], input[id*=user i]');
  const p = document.querySelector('input[type=password]');
  return { u: u && u.value ? u.value : '', p: p && p.value ? p.value : '' };
}
// Runs in the RxNT login page: fills the username/password boxes that are showing, without submitting (3.11).
function fillLoginOnly(u, pw) {
  const vis = (el) => el && el.offsetParent !== null;
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const user = [...document.querySelectorAll('input[autocomplete=username], input[type=email], #tenant-discovery-username, input[name*=user i], input[id*=user i], input[type=text]')].find(vis);
  const pass = [...document.querySelectorAll('input[type=password]')].find(vis);
  if (user && user.value !== u) set(user, u); if (pass) set(pass, pw);
  return { filled: !!(user || pass) };
}
// Runs in the RxNT login page: which step is showing, and fills + submits it once.
function autofillStep(u, pw, submit) {
  if (location.origin === 'https://app2.rxnt.com') return { step: 'in' };
  const vis = (el) => el && el.offsetParent !== null;
  const text = (document.body.innerText || '').toLowerCase();
  const pass = [...document.querySelectorAll('input[type=password]')].find(vis);
  // A code step first: "incorrect verification code" is about the code, never the saved password.
  if (!pass && /verification code|one-time|authenticator|enter the code|security code/.test(text)) return { step: 'code' };
  // "Wrong password" only from RxNT's own error message on the form (3.11, review 8): help text on the page
  // ("if your account is locked…") used to count, and stopped quiet sign-in for good.
  const errEls = [...document.querySelectorAll('[role=alert], [aria-live=assertive], .error, .errors, .alert-danger, .text-danger, .validation-summary-errors, .field-validation-error, [class*="error" i]')].filter(vis);
  const errText = errEls.map((el) => el.innerText || '').join(' ').toLowerCase();
  if (/incorrect (user ?name|password|login|credentials|email)|invalid (user|pass|login|cred|email)|wrong password|not recognized|account (is|has been) (locked|disabled)/.test(errText)) return { step: 'bad' };
  const user = [...document.querySelectorAll('input[autocomplete=username], input[type=email], #tenant-discovery-username, input[name*=user i], input[id*=user i], input[type=text]')].find(vis);
  if (!pass && /verification code|one-time|authenticator|enter the code|security code/.test(text)) return { step: 'code' };
  const step = pass ? 'password' : user ? 'username' : 'wait';
  if (!submit || step === 'wait') return { step };
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (user && user.value !== u) set(user, u);
  if (pass) set(pass, pw);
  const btn = [...document.querySelectorAll('button, input[type=submit]')].filter(vis).find((b) => /sign in|log ?in|continue|next|submit/i.test(b.innerText || b.value || '') || b.type === 'submit');
  if (btn) btn.click(); else { const f = (pass || user).form; if (f) f.requestSubmit ? f.requestSubmit() : f.submit(); }
  return { step, submitted: true };
}
// Sign back in without bothering anyone: each step (username, then password) is submitted at most once.
// A "wrong password" answer stops it at once and marks the saved sign-in as needing you, so it never retries
// and can't lock the account. Returns 'ok', 'code' (a verification code is needed), 'bad' or 'failed'.
// Quiet sign-in with the saved login. Only one attempt per account at a time (start-up, a sign-out noticed by a
// read, and the start-up timer all share it), so the saved password is never sent twice at once. After a code
// was asked for, it waits for the user instead of trying again and again. "ok" only after the schedule really loads.
// "A code was asked for" is saved (survives restarts) and only cleared when the user signs in themselves, so the
// saved password is never sent again while RxNT is waiting for a code.
const autoInflight = {};
function setCodeWait(pid, v) { const s = store.settings.get(), m = { ...(s.rxntCodeWait || {}) }; if (v) m[pid] = new Date().toISOString(); else delete m[pid]; store.settings.set({ ...s, rxntCodeWait: m }); }
// The timestamp used by older builds remains authoritative after an upgrade.
function blockedAuth(pid) {
  const s = store.settings.get();
  return s.rxntCodeWait?.[pid] ? 'code' : s.rxntHumanStep?.[pid] || '';
}
function recordHumanStep(pid, reason) {
  const s = store.settings.get(), byProfile = { ...(s.rxntHumanStep || {}) };
  if (reason) byProfile[pid] = reason;
  else delete byProfile[pid];
  store.settings.set({ ...s, rxntHumanStep: byProfile });
}
// A sign-in someone is doing by hand owns the account until it closes; quiet sign-in waits.
const manual = {};
const manualActive = (pid) => !!manual[pid];
function autoSignIn(pid) {
  if (manual[pid]) return Promise.resolve('failed');
  const blocked = blockedAuth(pid);
  if (blocked) return Promise.resolve(blocked === 'password' ? 'bad' : blocked);
  if (!autoInflight[pid]) autoInflight[pid] = autoSignInOnce(pid).then((r) => {
    if (r === 'code') setCodeWait(pid, true);
    if (r === 'bad') recordHumanStep(pid, 'password');
    return r;
  }).finally(() => { delete autoInflight[pid]; });
  return autoInflight[pid];
}
// Signed in for real = RxNT's scheduler shows a day (not just an RxNT address, which could be a notice page).
const hostOf = (u) => { try { return new URL(u).host + new URL(u).pathname.split('/').slice(0, 2).join('/'); } catch { return '?'; } };
async function proveSchedule(pid, win, trace) {
  // RxNT sometimes needs a moment after sign-in before the scheduler opens: try twice before deciding.
  // 3.11: when the scheduler sends this window back to RxNT's sign-in (the "back to sign-in with her email" page in
  // the diagnostics), the saved login is filled in right there, once, and the scheduler tried again. Still on the
  // sign-in page after that: 'redirect' (its own outcome; retried later), never 'wrong password'.
  let refilled = false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    await win.loadURL(SCHEDULER).catch(() => {});
    const r = await waitForSchedule(win, localDate(), 30000);
    trace.push(`proof${attempt}:${r.state}`);
    if (r.state === 'ok') { await keepSignedIn(pid); session_.okAt = Date.now(); return 'ok'; }
    if (r.state !== 'login') return 'step';   // signed in, but RxNT is showing something else first (security check, notice, "continue")
    if (!refilled) { refilled = true; const f = await refillHere(pid, win, trace); if (f === 'bad' || f === 'code') return f; continue; }
    await sleep(4000);
  }
  return 'redirect';
}
// Fills the saved login in a window that RxNT sent to its sign-in page (each step once), for up to 30 s.
async function refillHere(pid, win, trace) {
  const c = savedLogin(pid); if (!c || c.bad) return 'none';
  const done = new Set(), end = Date.now() + 30000;
  while (Date.now() < end && !win.isDestroyed()) {
    const url = win.webContents.getURL();
    if (!AUTH_OK.test(url)) return 'left';
    if (new URL(url).origin === 'https://app2.rxnt.com') { trace.push('refill:in'); return 'in'; }
    const look = await call(win, autofillStep, '', '', false);
    if (look.step === 'bad') { trace.push('refill:bad'); markLoginBad(pid); return 'bad'; }
    if (look.step === 'code') { trace.push('refill:code'); return 'code'; }
    if ((look.step === 'username' || look.step === 'password') && !done.has(look.step)) { done.add(look.step); trace.push('refill:' + look.step); await call(win, autofillStep, c.u, c.p, true); }
    await sleep(1500);
  }
  return 'timeout';
}
// Every step is written to the diagnostics log (page address without any details, step, result), so a failed
// quiet sign-in says exactly where it stopped.
async function autoSignInOnce(pid) {
  const trace = [], t0 = Date.now();
  // Taken at the very start (3.9.6): a sign-out or a sign-in by the person during the network wait cancels this one.
  const g0 = signGen[pid] || 0, out = () => (signGen[pid] || 0) !== g0 || !!manual[pid];
  // Right after the computer wakes, the network can take a moment: wait for it (up to 30 s) before trying.
  for (let i = 0; i < 15 && !net.isOnline() && !out(); i++) { if (!i) trace.push('waiting-for-network'); await sleep(2000); }
  if (out()) { trace.push('cancelled-before-start'); diag('rxnt', 'quiet sign-in steps', { result: 'failed', ms: Date.now() - t0, steps: trace.join(' > ') }); return 'failed'; }
  // Errors are written as a fixed kind only, never their text (3.11, review 8: free text could reach diagnostics).
  const kindOf = (e) => { const m = String((e && (e.code || e.message)) || ''); return /timeout|timed out/i.test(m) ? 'TIMEOUT' : /ERR_|net::|network/i.test(m) ? 'NETWORK' : /destroyed|closed/i.test(m) ? 'WINDOW_CLOSED' : /navigat|load/i.test(m) ? 'NAVIGATION' : 'UNKNOWN'; };
  const tryOnce = () => autoSignInSteps(pid, trace).catch((e) => { trace.push('error:' + kindOf(e)); return 'failed'; });
  let r = await tryOnce();
  // A page that didn't load, a sign-in page that never moved, or RxNT sending the scheduler back to sign-in: try
  // again, waiting longer each time (15 s, then 45 s). Never after "wrong password" or a code request.
  for (const wait of [15000, 45000]) {
    if (!(r === 'redirect' || (r === 'failed' && trace.some((x) => /^(load-error|gave-up|error:)/.test(x))))) break;
    trace.push('retry'); await sleep(wait); if (out() || manual[pid]) break; r = await tryOnce();
  }
  if (r === 'redirect') r = 'failed';
  if (out()) { trace.push('signed-out-meanwhile'); r = 'failed'; }
  diag('rxnt', 'quiet sign-in steps', { result: r, ms: Date.now() - t0, steps: trace.join(' > ').slice(0, 380) });
  return r;
}
const quietWins = {};   // hidden quiet sign-in windows per account, closed the moment the person starts signing in
async function autoSignInSteps(pid, trace) {
  const c = savedLogin(pid); if (!c || c.bad) { trace.push(c ? 'saved-login-marked-bad' : 'no-saved-login'); return 'failed'; }
  if (manual[pid]) { trace.push('person-signing-in'); return 'failed'; }
  const win = makeWindow(pid, false);
  (quietWins[pid] = quietWins[pid] || new Set()).add(win); win.on('closed', () => quietWins[pid] && quietWins[pid].delete(win));
  try {
    await win.loadURL('https://auth.rxnt.com/auth/login').catch((e) => trace.push('load-error:' + String((e && e.code) || '').slice(0, 30)));
    const end = Date.now() + 90000, done = new Set();
    let last = '', codeAt = 0;
    while (Date.now() < end && !win.isDestroyed()) {
      await sleep(1500);
      const url = win.webContents.getURL();
      if (!AUTH_OK.test(url)) { trace.push('left-rxnt:' + hostOf(url)); return 'failed'; }   // somewhere unexpected: never fill anything
      if (new URL(url).origin === 'https://app2.rxnt.com') { trace.push('landed'); await sleep(4000); return await proveSchedule(pid, win, trace); }   // 3.11: checked in this same window, after RxNT has settled   // await: the window must stay open while it checks
      const look = await call(win, autofillStep, '', '', false);
      const here = `${hostOf(url)}:${look.step}`; if (here !== last) { trace.push(here); last = here; }
      if (look.step === 'bad') { markLoginBad(pid); return 'bad'; }
      if (look.step === 'code') {
        if (!savedTotp(pid)) return 'code';
        if (!done.has('code')) { done.add('code'); codeAt = Date.now(); const code = await freshCode(pid); await call(win, fillCode, code); trace.push('code-filled'); continue; }
        if (Date.now() - codeAt > 12000) { trace.push('code-not-accepted'); return 'code'; }
        continue;
      }
      if (look.step === 'in') return await proveSchedule(pid, win, trace);
      if ((look.step === 'username' || look.step === 'password') && !done.has(look.step)) {
        done.add(look.step); await call(win, autofillStep, c.u, c.p, true);
      } else if (look.step === 'password' && done.has('password')) { await sleep(3000); const again = await call(win, autofillStep, '', '', false); if (again.step === 'bad') { markLoginBad(pid); return 'bad'; } /* still on the password page: slow, not wrong; keep waiting */ }
    }
    trace.push('gave-up-after-90s');
    return 'failed';
  } finally { if (!win.isDestroyed()) win.destroy(); }
}

const clearCodeWait = (pid) => { setCodeWait(pid, false); recordHumanStep(pid, ''); };
function signIn(pid, parent) {
  manual[pid] = true;
  // Only one sign-in at a time (3.9.6): a quiet sign-in already typing in a hidden window is stopped now.
  for (const w of quietWins[pid] || []) { try { if (!w.isDestroyed()) w.destroy(); } catch {} }
  return new Promise((resolve) => {
    const win = makeWindow(pid, true, parent);
    let done = false;
    // 3.9.9 (review 6): a sign-out while this window is open (or finishing) closes it and it never reports success.
    const g = signGen[pid] || 0;
    const finish = (ok) => { if (done) return; done = true; manual[pid] = false; if ((signGen[pid] || 0) !== g) ok = false; if (manualWins[pid] === win) delete manualWins[pid]; if (!win.isDestroyed()) win.destroy(); resolve(ok); };
    manualWins[pid] = win;
    win.on('closed', () => finish(false));
    // After sign-in the app takes RxNT to the schedule, but never fights the person: RxNT can show a page in
    // between (new terms, a password notice, choosing a practice). Twice at most on its own; after that only when
    // nobody has touched the window for 30 s and the last try was over 45 s ago (3.9.5: Maria was stuck in a loop).
    const steps = [], t0 = Date.now(); let jumps = 0, lastJump = 0, touchedAt = 0;
    const where = (u) => { try { const x = new URL(u); return x.host.replace('.rxnt.com', '') + x.pathname.slice(0, 40); } catch { return '?'; } };
    // Landing on the dashboard is progress (the page in between was dealt with): allowed again after 20 s.
    const mayJump = (why) => !done && !win.isDestroyed() && (jumps < 2 ? Date.now() - lastJump > 6000
      : why === 'dashboard' ? Date.now() - lastJump > 20000 : Date.now() - touchedAt > 30000 && Date.now() - lastJump > 45000);
    const jump = (why) => { if (!mayJump(why)) return false; jumps++; lastJump = Date.now(); steps.push('to-schedule:' + why); win.loadURL(SCHEDULER).catch(() => {}); return true; };
    win.webContents.on('did-navigate', (_e, url) => {
      if (steps.length < 40) steps.push(where(url));
      if (/app2\.rxnt\.com\/Dashboard/i.test(url)) jump('dashboard');
    });
    win.webContents.on('before-input-event', () => { touchedAt = Date.now(); });
    win.on('closed', () => diag('rxnt', 'sign-in window steps', { result: steps.includes('schedule-ok') ? 'signed in' : 'closed before the schedule opened', jumps, ms: Date.now() - t0, steps: steps.join(' > ').slice(0, 380) }));
    // F5 / Ctrl+R / Cmd+R reloads if a page gets stuck.
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r'))) win.webContents.reload();
    });
    win.webContents.setWindowOpenHandler(({ url }) => { win.loadURL(url); return { action: 'deny' }; });
    // Remember what's typed (in memory only) while on RxNT's own sign-in pages; it's saved, encrypted, only
    // after RxNT has actually let you in, so a typo never replaces a good saved sign-in.
    const typed = { u: '', p: '' };
    const peek = setInterval(async () => {
      if (done || win.isDestroyed() || !/^https:\/\/auth\.rxnt\.com\//i.test(win.webContents.getURL())) return;
      const v = await call(win, readLoginBoxes); if (v && v.u) typed.u = v.u; if (v && v.p) typed.p = v.p;
    }, 400);
    win.on('closed', () => clearInterval(peek));
    win.loadURL('https://auth.rxnt.com/auth/login').catch(() => {});
    (async () => {
      const end = Date.now() + 15 * 60 * 1000;
      let codeTried = 0; const autoDone = new Set();
      while (!done && Date.now() < end) {
        if (win.isDestroyed()) return;
        // 3.11: the saved sign-in is filled in here too, each step once, and sent by itself, so there's nothing to click.
        // If RxNT's last answer was "wrong password" it's only filled in, and waits for the person to press Sign In
        // (repeated wrong tries can lock the account). Never once the person has started typing.
        if (/^https:\/\/auth\.rxnt\.com\//i.test(win.webContents.getURL()) && !touchedAt) {
          const c = savedLogin(pid);
          if (c && c.u && c.p) { const look = await call(win, autofillStep, '', '', false);
            if ((look.step === 'username' || look.step === 'password') && !autoDone.has(look.step)) { autoDone.add(look.step); steps.push('auto:' + look.step + (c.bad ? ':fill-only' : ''));
              if (c.bad) await call(win, fillLoginOnly, c.u, c.p); else await call(win, autofillStep, c.u, c.p, true); } }
        }
        if (/^https:\/\/auth\.rxnt\.com\//i.test(win.webContents.getURL()) && savedTotp(pid) && Date.now() - codeTried > 20000) {
          const look = await call(win, autofillStep, '', '', false);
          if (look.step === 'code') { codeTried = Date.now(); await call(win, fillCode, await freshCode(pid)); }
        }
        const r = await evaluate(win);
        if (r.state === 'ok') { clearInterval(peek); saveLogin(pid, typed.u, typed.p); session_.okAt = Date.now(); steps.push('schedule-ok'); await sleep(800); return finish(true); }
        // Signed in but landed on another RxNT page (EHR, billing…): go to the scheduler.
        if (r.state === 'elsewhere' && String(r.url || '').startsWith('https://app2.rxnt.com/')) jump('elsewhere');
        await sleep(1000);
      }
      finish(false);
    })();
  });
}

async function status(pid) {
  // While the person is signing in, nothing else touches RxNT (3.9.5): a background check loading RxNT pages, or
  // rewriting its cookies, in the middle of a sign-in can send the sign-in page round in a loop.
  if (manual[pid]) return { connected: false, unknown: true };
  const win = makeWindow(pid, false);
  try {
    await win.loadURL(SCHEDULER).catch(() => {});
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      const r = await evaluate(win);
      if (r.state === 'login') return { connected: false };
      if (r.state === 'ok') return { connected: true };
      await sleep(800);
    }
    return { connected: false, unknown: true };
  } finally { if (!win.isDestroyed()) win.destroy(); }
}

const manualWins = {};
const signGen = {};   // sign-out generation: a quiet sign-in that began before a sign-out never counts after it
async function logout(pid) {
  signGen[pid] = (signGen[pid] || 0) + 1;
  for (const w of quietWins[pid] || []) { try { if (!w.isDestroyed()) w.destroy(); } catch {} }   // a quiet sign-in under way stops now (3.9.7)
  { const w = manualWins[pid]; if (w) { try { if (!w.isDestroyed()) w.destroy(); } catch {} } }   // and a visible one (3.9.9)
  await session.fromPartition(partitionFor(pid)).clearStorageData();
}

/* ---------- Staying signed in ----------
   RxNT's sign-in lives in "session" cookies, which a browser throws away when it closes, so every
   restart or update signed you out. We keep them as saved cookies instead, and ping RxNT's own
   keep-alive page so the session doesn't time out between syncs. Signing out in Settings clears them. */
async function keepSignedIn(pid) {
  if (manual[pid]) return;
  const ses = session.fromPartition(partitionFor(pid));
  try {
    const cookies = await ses.cookies.get({});
    const until = Math.floor(Date.now() / 1000) + 30 * 86400;
    // Every RxNT host (auth, app2, …): session-only cookies become 30-day cookies, so a restart doesn't sign out.
    for (const c of cookies.filter((x) => x.session && /(^|\.)rxnt\.com$/i.test(String(x.domain || '').replace(/^\./, '')))) {
      await ses.cookies.set({
        url: `https://${c.domain.replace(/^\./, '')}${c.path || '/'}`, name: c.name, value: c.value, path: c.path,
        domain: c.hostOnly ? undefined : c.domain, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: until,
      }).catch(() => {});
    }
    await ses.cookies.flushStore();
  } catch {}
}
// Keep-alive with its answer kept (3.11, review 8): it ignored the answer before, so a failing one looked fine.
const session_ = { okAt: 0, pingAt: 0, pingOkAt: 0, ping: '' };
async function ping(pid) {
  if (manual[pid]) return 'skipped';
  session_.pingAt = Date.now(); let out = 'unknown';
  try {
    const r = await session.fromPartition(partitionFor(pid)).fetch('https://app2.rxnt.com/ehrv8/SessionAlive.aspx', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    out = /^https:\/\/auth\.rxnt\.com/i.test(String(r.url || '')) || /\/login/i.test(String(r.url || '')) ? 'login_redirect' : r.ok ? 'ok' : `http_${r.status}`;
  } catch (e) { out = /timeout|abort/i.test(String(e && (e.name || e.message))) ? 'timeout' : 'network'; }
  if (out === 'ok') session_.pingOkAt = Date.now();
  if (out !== session_.ping) diag('rxnt', 'keep-alive', { result: out });   // only when it changes
  session_.ping = out; return out;
}
// For the sign-out record: how long since each thing last worked (minutes), no page or patient details.
const sessionFacts = () => { const m = (t) => (t ? Math.round((Date.now() - t) / 60000) : -1); return { sinceSignInMin: m(session_.okAt), sinceKeepAliveOkMin: m(session_.pingOkAt), keepAlive: session_.ping || 'none' }; };

// The rest of RxNT is in rxnt/ (split in 3.9.9 for easier changes): each part gets what it shares with this file.
const h = { sleep, call, localDate, openReader, argCode, partitionFor, makeWindow };
for (const part of ['prescriptions', 'ehr', 'chart-upload', 'portal']) Object.assign(h, require(`./rxnt/${part}`)(h));
const { abortPending, sameChart, verifyInChart, findChart, uploadToChart, readPendingOnce, msgThread, msgSend, readMessages } = h;
module.exports = { sessionFacts, clearOldBadMark, manualActive, loginUser, msgThread, msgSend, totpProblem, savedTotp, saveTotp, forgetTotp, totpAt, parseTotpKey, blockedAuth, abortPending, clearCodeWait, partitionFor, sameChart, verifyInChart, findChart, uploadToChart, autoSignIn, savedLogin, forgetLogin, argCode, readMessages, keepSignedIn, ping, fetchDay, openReader, listLetter, openPatient, signIn, status, logout, readPendingOnce };
