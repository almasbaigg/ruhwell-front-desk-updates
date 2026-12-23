// New-account follow-ups (3.12, Almas, Dec 22): patients who made an RxNT account but never booked.
// The app notices new charts (firstSeenAt, set when a chart appears in RxNT after the app started watching), and if
// there's no visit and no word from them, follows up kindly:
//   1. a few days after the account appeared: a warm welcome and how to book;
//   2. about two weeks after: a gentle check-in;
//   3. about four weeks after: a last friendly note with a date (two weeks later) when their new-patient file is closed.
// It stops by itself when they book (a visit shows anywhere), text or call us, reply STOP, or Maria stops it.
// A follow-up only goes out by itself when RxNT's own data for that chart was just read and lists no appointments;
// if that can't be confirmed, it waits for Maria's OK in Tracking → New Accounts. Every text and email goes through the
// outbox: sending hours, do-not-text, never twice. Runs only on the computer that sends scheduled texts (Maria's Mac).
// RxNT stays read-only: "ready to close" people are listed for Maria to make inactive in RxNT herself.
// Everything is kept encrypted on this computer. Pop-ups never name anyone.
const { d10 } = require('../shared');
const FILE = 'followups.bin';
const DAY = 864e5;
const WINDOW = 120 * DAY;   // only accounts that appeared in the last 4 months
const STEP_AT = [3, 14, 28];          // days after the account appeared
const STEP_GAP = [0, 10, 13];         // and at least this many days after the previous follow-up
const CLOSE_AFTER = 14;               // days after the last note
const CHECK_FRESH = 36e5 * 6;         // RxNT's appointment list must have been read in the last 6 hours

function firstName(p) { const f = String(p.first || '').trim(); return f ? f[0].toUpperCase() + f.slice(1).toLowerCase() : ''; }
const minor = (p) => typeof p.age === 'number' && p.age < 18;
const fmtDay = (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

// The words (warm, short, nothing about why they reached out).
function words(n, p, closeOn) {
  const nm = firstName(p), kid = minor(p);
  const hi = kid ? `Hi, this is Ruhwell Med reaching out about ${nm || 'your child'}'s new patient account.` : `Hi${nm ? ' ' + nm : ''}, this is Ruhwell Med.`;
  const text = [
    `${hi} Thank you for creating ${kid ? 'the' : 'your'} account with us! Whenever you're ready, just reply here and we'll help you book a first visit at a time that works for you. Reply STOP to opt out.`,
    `${hi} Just checking in. We'd love to help ${kid ? 'get started' : 'you get started'} whenever the time is right. Reply here and we'll find a time that works.`,
    `${hi} We haven't heard back, and that's completely okay. If now isn't the right time, we'll close the new-patient file on ${fmtDay(closeOn)}. You're always welcome back, and if you'd like to book before then, just reply here. Wishing you well!`,
  ][n - 1];
  const subject = ['Welcome to Ruhwell Med', 'Checking in from Ruhwell Med', 'Your Ruhwell Med account'][n - 1];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const body = text.replace(' Reply STOP to opt out.', '').replace(/reply here/g, 'reply to this email');
  const html = `<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f3a3a"><p>${esc(body)}</p><p>Warmly,<br>Ruhwell Med</p></div>`;
  return { text, subject, html };
}

// Everything the planner needs to know about one person, gathered by the runner.
//   p: the patient record; known: { booked, heard, dnt } from visits, texts and calls; st: saved follow-up state.
// Returns what to do now: { act: 'none' | 'booked' | 'replied' | 'stopped' | 'ready' | 'check' | 'send' | 'needsOk', n, closeOn }
function decide(now, p, known, st = {}) {
  if (['booked', 'replied', 'stopped', 'closed'].includes(st.status)) return { act: 'none' };
  if (known.booked) return { act: 'booked' };
  if (known.heard) return { act: 'replied' };
  if (known.dnt || !known.reachable) return { act: 'stopped', why: known.dnt ? 'do not text' : 'no phone or email' };
  const steps = st.steps || [], done = Math.max(steps.length, Math.min(known.manual || 0, 2));
  const lastAt = Math.max(...steps.map((x) => Date.parse(x.at) || 0), known.manualAt || 0, 0);
  const seen = Date.parse(p.firstSeenAt);
  if (done >= 3) { const closeOn = Date.parse(st.closeOn) || lastAt + CLOSE_AFTER * DAY; return now >= closeOn ? (st.status === 'ready' ? { act: 'none' } : { act: 'ready' }) : { act: 'none' }; }
  const n = done + 1, due = Math.max(seen + STEP_AT[n - 1] * DAY, lastAt ? lastAt + STEP_GAP[n - 1] * DAY : 0);
  if (now < due) return { act: 'none', n, due };
  if (st.waiting === n && !st.approved) return { act: 'none', n, due };   // waiting for Maria
  // RxNT's appointment list for this chart: freshly read and empty, or it isn't safe to send by itself.
  const fresh = p.apptReadAt && now - p.apptReadAt < CHECK_FRESH;
  if (!fresh && !st.approved) return { act: 'check', n, due };
  if (p.apptsRead && (p.apptDates || []).length) return { act: 'booked' };
  if (!(fresh && p.apptsRead) && !st.approved) return { act: 'needsOk', n, due };
  const closeOn = n === 3 ? new Date(Math.max(now, due) + CLOSE_AFTER * DAY + 2 * DAY).setHours(17, 0, 0, 0) : null;   // a little extra for sending hours
  return { act: 'send', n, due, closeOn };
}

module.exports = function setup($) {
  const { store, outbox, notify, send, diag, sendsScheduledTexts, rxQueue, rxnt, dayCache, showWindow, ipcMain } = $;
  const load = () => { try { return store.raw.readSecure(FILE, { people: {} }) || { people: {} }; } catch { return null; } };
  const save = (s) => { try { store.raw.writeSecure(FILE, s); return true; } catch { return false; } };
  const on = () => store.settings.get().followUps !== false;
  const phonesOf = (p) => [p.phone, p.cell, p.home, p.preferred, p.listedPhone, ...(p.otherPhones || [])].map(d10).filter((x) => x && x.length === 10);
  const textPhone = (p) => [p.cell, p.preferred, p.phone].map(d10).find((x) => x && x.length === 10) || '';

  const firstStepAt = (key) => { const S = load(); const st = S && S.people[key]; const t = st && st.steps && st.steps[0] && Date.parse(st.steps[0].at); return t ? t - 60000 : Infinity; };
  // What we know about each new account: visits anywhere, any text or call from them, manual texts to them.
  function knowledge(p) {
    const since = Date.parse(p.firstSeenAt) || 0, ph = new Set(phonesOf(p));
    const inVisits = Object.values(dayCache || {}).some((d) => (d.items || []).some((v) => (p.patientId && String(v.patientId) === String(p.patientId)) || (p.chart && String(v.chart) === String(p.chart))));
    const booked = !!(p.lastVisit || p.nextVisit || p.lastSeenAt || inVisits);
    const texts = (store.ringrxHistory.get().items || []), calls = (store.calls.get().items || []);
    const heard = texts.some((m) => m.inbound && ph.has(d10(m.phone)) && Date.parse(m.at) > since) || calls.some((c) => c.inbound && ph.has(d10(c.phone)) && Date.parse(c.at) > since);
    // Texts Maria sent them herself since the account appeared (counted as earlier follow-ups, one per day).
    const outDays = new Set(); let manualAt = 0;
    const until = firstStepAt(p.key);   // our own follow-ups aren't counted as hers
    for (const m of texts) { const t = Date.parse(m.at); if (!m.inbound && ph.has(d10(m.phone)) && t > since && t < until) { outDays.add(String(m.at).slice(0, 10)); manualAt = Math.max(manualAt, t); } }
    const email = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(p.email || '').trim());
    return { booked, heard, dnt: !!p.dnt, reachable: !!textPhone(p) || email, manual: outDays.size, manualAt };   // STOP means stop everything, email too
  }
  const people = () => {
    const now = Date.now();
    return Object.entries(store.patients.all() || {}).map(([k, p]) => ({ ...p, key: p.key || k }))
      .filter((p) => p.firstSeenAt && now - Date.parse(p.firstSeenAt) < WINDOW && (p.chart || p.patientId));
  };

  function queue(p, n, closeOn) {
    const w = words(n, p, closeOn), id = `fu-${p.key}-${n}`, phone = !p.dnt && textPhone(p), name = `${p.first || ''} ${p.last || ''}`.trim();
    if (phone) outbox.add({ id, kind: 'text', label: `New-account follow-up ${n} of 3`, to: name, payload: { items: [{ key: p.key, phone, name, message: w.text, rid: `fu${n}`, templateName: 'New-account follow-up' }] } });
    else outbox.add({ id, kind: 'email', label: `New-account follow-up ${n} of 3`, to: p.email, payload: { to: String(p.email).trim(), subject: w.subject, html: w.html, patientKey: p.key, name, templateName: 'New-account follow-up' } });
    return { n, at: new Date().toISOString(), via: phone ? 'text' : 'email', id };
  }

  let running = false;
  async function tick() {
    if (running || !on() || !sendsScheduledTexts()) return { skipped: true };
    if (store.raw.lockedFiles && store.raw.lockedFiles().length) return { skipped: 'locked' };
    running = true;
    try {
      const S = load(); if (!S) return { skipped: 'locked' };
      const now = Date.now(); let checks = 0, changed = false, waitingNew = 0;
      for (const p0 of people()) {
        let p = p0; const st = S.people[p.key] || { steps: [], status: 'active', since: p.firstSeenAt };
        let d = decide(now, p, knowledge(p), st);
        if (d.act === 'check' && checks < 3 && rxQueue && rxnt) {
          checks++;
          try { const r = await rxQueue((w) => rxnt.openPatient(w, String(p.last || '').trim(), 0, { chart: p.chart, first: p.first, last: p.last }), 'low');
            if (r && r.patient && String(r.patient.chart) === String(p.chart)) { store.patients.update(p.key, { apptsRead: !!r.patient.apptsRead, apptDates: r.patient.apptDates || [], apptReadAt: Date.now() }); p = { ...p, ...r.patient, apptReadAt: Date.now() };
              if (diag) diag('followups', 'chart checked', { listFound: !!r.patient.apptsRead, keys: (r.patient.apptKeys || []).join(',') }); }
          } catch {}
          d = decide(Date.now(), p, knowledge(p), st);
          if (d.act === 'check') d = { ...d, act: 'needsOk' };   // couldn't read it now: Maria decides
        }
        if (d.act === 'none' || d.act === 'check') { if (!S.people[p.key] && d.n) { S.people[p.key] = st; changed = true; } continue; }
        if (d.act === 'send') { st.steps = [...(st.steps || []), queue(p, d.n, d.closeOn)]; st.waiting = null; st.approved = false; if (d.closeOn) st.closeOn = new Date(d.closeOn).toISOString(); st.status = 'active'; }
        else if (d.act === 'needsOk') { if (st.waiting !== d.n) waitingNew++; st.waiting = d.n; st.status = 'waiting'; }
        else { st.status = d.act; st.statusAt = new Date().toISOString(); st.waiting = null; if (d.why) st.why = d.why; }
        S.people[p.key] = st; changed = true;
      }
      if (changed) save(S);
      if (waitingNew) notify('New-account follow-ups need your OK', `${waitingNew} waiting. Open Tracking → New Accounts.`, () => { showWindow(); send('nav', 'tracking'); });
      weekly(S);
      send('tracking');
      return { ok: true };
    } finally { running = false; }
  }
  // Monday morning (or the first time the app runs after it): a short report pop-up, counts only.
  function weekly(S) {
    const d = new Date(); if (d.getDay() !== 1 || d.getHours() < 9) return;
    const wk = d.toISOString().slice(0, 10); if (S.reportFor === wk) return;
    const all = Object.values(S.people), n = (s) => all.filter((x) => x.status === s).length;
    if (all.length) notify('New-account follow-ups: weekly report', `${n('active')} in progress · ${n('waiting')} need your OK · ${n('ready')} ready to close`, () => { showWindow(); send('nav', 'tracking'); });
    S.reportFor = wk; save(S);
  }

  // For Tracking → New Accounts.
  function report() {
    const S = load() || { people: {} }, pts = store.patients.all() || {}, ob = outbox.list();
    const rows = [];
    for (const p of people()) {
      const st = S.people[p.key] || { steps: [], status: 'active' }, k = knowledge(p), d = decide(Date.now(), p, k, st);
      rows.push({ key: p.key, chart: p.chart || '', firstSeenAt: p.firstSeenAt, status: ['booked', 'replied', 'stopped', 'ready'].includes(d.act) ? d.act : st.status || 'active', why: st.why || d.why || '', closeOn: st.closeOn || null, waiting: st.waiting || null, manual: k.manual,
        steps: (st.steps || []).map((x) => ({ ...x, state: (ob.find((o) => o.id === x.id) || {}).status || 'sent' })), next: d.n && d.due ? { n: d.n, due: new Date(d.due).toISOString() } : null });
    }
    for (const [key, st] of Object.entries(S.people)) if (!rows.some((r) => r.key === key) && pts[key] && st.status === 'ready') rows.push({ key, chart: pts[key].chart || '', firstSeenAt: st.since, status: st.status, steps: st.steps || [], closeOn: st.closeOn });
    return { rows, sender: sendsScheduledTexts(), on: on() };
  }
  function setState(key, f) { const S = load(); if (!S) return { error: "Saved data is locked. Try again in a moment." }; S.people[key] = { steps: [], ...(S.people[key] || {}), ...f(S.people[key] || {}) }; return save(S) ? { ok: true } : { error: "Couldn't save." }; }
  if (ipcMain) {
    ipcMain.handle('fu:report', () => report());
    ipcMain.handle('fu:approve', (_e, key) => { const r = setState(String(key), () => ({ approved: true, status: 'active' })); tick().catch(() => {}); return r; });
    ipcMain.handle('fu:stop', (_e, key) => setState(String(key), () => ({ status: 'stopped', why: 'stopped by Maria', statusAt: new Date().toISOString(), waiting: null })));
    ipcMain.handle('fu:resume', (_e, key) => setState(String(key), () => ({ status: 'active', why: '' })));
    ipcMain.handle('fu:closed', (_e, keys) => { let r = { ok: true }; for (const k of [].concat(keys || [])) r = setState(String(k), () => ({ status: 'closed', statusAt: new Date().toISOString() })); send('tracking'); return r; });
  }
  return { tick, report, decide, words, knowledge };
};
module.exports.decide = decide;
module.exports.words = words;
