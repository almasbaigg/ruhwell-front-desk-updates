// Backups: a daily automatic copy in the data folder's "Backups" folder (encrypted for this
// computer's login, last 14 days kept) plus manual password-protected backup files.
const fs = require('fs');
const path = require('path');
const store = require('./store');
const checklist = require('./checklist');
const tracking = require('./tracking');
const faxRecords = require('./faxrecords');

const DIR = 'Backups', KEEP = 14;
const { ymd } = require('./shared');

function snapshot() {
  const s = { ...store.settings.get() }; delete s.rxntConnected; delete s.currentProfile;
  return {
    v: 3, createdAt: new Date().toISOString(), settings: s, patients: store.patients.all(), history: store.log.all(),
    inbound: store.inbound.get(), ringrxHistory: store.ringrxHistory.get(), calls: store.calls.get(),
    ringrxContacts: store.ringrxContacts.get(), callbacks: store.callbacks.get(), tracking: tracking.get(), personal: checklist.exportAll((s.profiles || []).map((x) => x.id)),
    // 3.9.8: also what's waiting or unsure in the outbox, email templates and saved email files.
    // 3.9.9 (review 6): also sends in progress at that moment, and texts sent right away that hadn't finished (from the
    // send journal); all come back as "check this one".
    outbox: [...((store.raw.readSecure('outbox.bin', { items: [] }) || {}).items || []).filter((x) => ['scheduled', 'uncertain', 'sending'].includes(x.status)),
      ...Object.entries((store.raw.readSecure('sendjournal.bin', { ops: {} }) || {}).ops || {}).flatMap(([opId, op]) => { const open = (op.items || []).filter((x) => ['sending', 'waiting'].includes(x.state));
        return open.length ? [{ id: `jr-${opId}`, kind: 'text', label: 'Sending when the backup was made', to: open.length === 1 ? open[0].name : `${open.length} patients`, status: 'uncertain', createdAt: op.at,
          payload: { items: open.map(({ state, ...x }) => x) }, error: 'This was being sent when the backup was made. Check Sent before sending again.' }] : []; })],
    faxRecords: faxRecords.snapshot(store),   // which faxes were filed or finished (3.14.3), never the faxes themselves
    emailTemplates: store.emailTemplates.get(),
    savedFiles: (store.raw.readSecure('saved-files.bin', []) || []).map((m) => ({ ...m, b64: store.raw.readSecure(`savedfile-${m.id}.bin`, null) })).filter((m) => m.b64),
  };
}

// Merges a backup into current data: nothing already saved is deleted.
// Settings that belong to this computer, never taken from a backup made on another one (3.9.6): which computer sends
// scheduled texts, who uses it, its window and start-up, sign-in state and the app's own bookkeeping.
const THIS_COMPUTER = ['rxntConnected', 'currentProfile', 'sendsScheduledTexts', 'userName', 'openAtLogin', 'loginItem', 'startHidden', 'windowBounds', 'windowMax', 'macZoom', 'signedOut', 'minimizeToTray',
  'ghDiag', 'lastVersion', 'prevVersion', 'versionAt', 'lastRunVersion', 'schemaVersion', 'cacheClearedFor', 'setupDone', 'siteCacheTrimAt', 'siteCacheTrimV', 'chat', 'dayTextSent'];
function restore(b) {
  const cur = store.settings.get(), keep = Object.fromEntries(THIS_COMPUTER.filter((k) => k in cur).map((k) => [k, cur[k]]));
  const from = { ...(b.settings || {}) }; for (const k of THIS_COMPUTER) delete from[k];
  store.settings.set({ ...cur, ...from, ...keep });
  // Patients: what's on this computer now always wins (a newer do-not-text, a typed number or email); the backup only
  // fills in fields that are missing here, and adds patients this computer doesn't have.
  { const cur = store.raw.readSecure('patients.bin', {}), add = {};
    for (const [k, p] of Object.entries(b.patients || {})) {
      if (!p || typeof p !== 'object') continue;
      const here = cur[k] || Object.values(cur).find((x) => (p.patientId && x.patientId === p.patientId) || (p.chart && x.chart === p.chart));
      if (!here) { add[k] = p; continue; }
      for (const [f, v] of Object.entries(p)) if (!(f in here) && v !== undefined && v !== null && v !== '' && !(/^dnt/.test(f) && !v)) here[f] = v;   // a do-not-text from the backup is kept; an old "texts allowed" never undoes one
      // Do-not-text is merged on the safe side (3.9.6): a "do not text" in either copy stays, even if this computer has dnt:false.
      if (p.dnt === true && here.dnt !== true) { here.dnt = true; for (const [f, v] of Object.entries(p)) if (/^dnt./.test(f) && v != null) here[f] = v; }
    }
    store.raw.writeSecure('patients.bin', { ...cur, ...add }); }
  if (b.tracking) {   // merge: keep what's here, add what's missing
    const cur = tracking.get(), ids = (l) => new Set(l.map((x) => x.id));
    // The same RxNT event recorded on two computers has different row ids: match automatic ones by what happened to
    // which appointment, so a restore never creates a second (chargeable) copy. Manual ones match by id.
    const same = (x) => (x.manual ? `m|${x.id}` : `${x.kind}|${x.apptId}`), ha = new Set(cur.attendance.map(same)), hb = ids(cur.billing);
    store.raw.writeSecure('tracking.bin', { ...cur, attendance: [...cur.attendance, ...(b.tracking.attendance || []).filter((x) => !ha.has(same(x)))], billing: [...cur.billing, ...(b.tracking.billing || []).filter((x) => !hb.has(x.id))], reviews: { ...(b.tracking.reviews || {}), ...cur.reviews } });
  }
  const have = new Set(store.log.all().map((h) => h.at + h.phone));
  const byMonth = {};
  for (const h of b.history || []) { if (have.has(h.at + h.phone)) continue; const k = String(h.at).slice(0, 7); (byMonth[k] = byMonth[k] || []).push(h); }
  fs.mkdirSync(store.raw.file('History'), { recursive: true });
  for (const [k, list] of Object.entries(byMonth)) { const n = path.join('History', `${k}.bin`); store.raw.writeSecure(n, [...store.raw.readSecure(n, []), ...list]); }
  if (b.ringrxHistory && (b.ringrxHistory.items || []).length) {
    const now = store.ringrxHistory.get(), map = {};
    [...(b.ringrxHistory.items || []), ...(now.items || [])].forEach((m) => { map[m.id] = m; });
    store.ringrxHistory.set({ ...now, items: Object.values(map) });
  }
  if (b.calls && (b.calls.items || []).length) {
    const now = store.calls.get(), map = {};
    [...(b.calls.items || []), ...(now.items || [])].forEach((m) => { map[m.id] = m; });
    store.calls.set({ ...now, items: Object.values(map) });
  }
  if (b.callbacks) {   // spam list, listened marks, done marks: merge, newest wins
    const now = store.callbacks.get(), o = b.callbacks;
    store.callbacks.set({ ...o, ...now, spam: { ...(o.spam || {}), ...(now.spam || {}) }, heard: { ...(o.heard || {}), ...(now.heard || {}) }, seen: { ...(o.seen || {}), ...(now.seen || {}) }, done: [...new Set([...(o.done || []), ...(now.done || [])])].slice(-3000), ignored: [...new Set([...(o.ignored || []), ...(now.ignored || [])])] });
  }
  if (b.ringrxContacts && (b.ringrxContacts.items || []).length) {
    const now = store.ringrxContacts.get(), map = {};
    [...(b.ringrxContacts.items || []), ...(now.items || [])].forEach((c) => { map[c.id] = c; });
    store.ringrxContacts.set({ ...now, items: Object.values(map) });
  }
  if (b.inbound) {   // reply history: STOP/confirm processing and confirmations
    const now = store.inbound.get();
    // STOPs merge by number: a STOP in either copy stays, unless that number opted back in after it.
    const optIn = { ...(b.inbound.optIn || {}), ...(now.optIn || {}) }, optOut = {};
    for (const [ph, v] of [...Object.entries(b.inbound.optOut || {}), ...Object.entries(now.optOut || {})]) {
      const back = optIn[ph] && v && v.at && new Date(optIn[ph].at) > new Date(v.at);
      if (!back && (!optOut[ph] || new Date((v && v.at) || 0) > new Date(optOut[ph].at || 0))) optOut[ph] = v || { at: new Date().toISOString() };
    }
    store.inbound.set({ ...b.inbound, ...now, optOut, optIn, confirmed: { ...(b.inbound.confirmed || {}), ...(now.confirmed || {}) } });
  }
  if (b.personal) checklist.importAll(b.personal);
  faxRecords.restore(store, b.faxRecords);
  // Outbox items from a backup never send on their own: each comes back as "check this one" (it may have gone out
  // after the backup was made, or may still be needed), added only if this computer doesn't have it (3.9.8).
  if (Array.isArray(b.outbox) && b.outbox.length) {
    const ob = store.raw.readSecure('outbox.bin', { items: [] }) || { items: [] }, have = new Set((ob.items || []).map((x) => x.id));
    const add = b.outbox.filter((x) => x && x.id && !have.has(x.id)).map((x) => ({ ...x, status: 'uncertain', doneAt: new Date().toISOString(),
      error: x.status === 'scheduled' ? 'Restored from a backup. It was waiting to go then: send it again only if it is still needed.' : x.status === 'sending' ? 'Restored from a backup. It was being sent then: check Sent before sending again.' : (x.error || 'Not sure this went out. Check Sent before sending again.') }));
    if (add.length) store.raw.writeSecure('outbox.bin', { items: [...(ob.items || []), ...add] });
  }
  if (Array.isArray(b.emailTemplates) && b.emailTemplates.length) {   // templates this computer doesn't have are added
    const cur = store.emailTemplates.get() || [], have = new Set(cur.map((t) => t.id));
    const add = b.emailTemplates.filter((t) => t && t.id && !have.has(t.id)); if (add.length) store.emailTemplates.set([...cur, ...add]);
  }
  if (Array.isArray(b.savedFiles) && b.savedFiles.length) {   // saved email files: added if missing
    const idx = store.raw.readSecure('saved-files.bin', []) || [], have = new Set(idx.map((m) => m.id)), add = [];
    for (const f of b.savedFiles) { if (!f || !f.id || have.has(f.id) || !f.b64 || !/^[\w-]+$/.test(f.id)) continue; const { b64, ...meta } = f; store.raw.writeSecure(`savedfile-${f.id}.bin`, b64); add.push(meta); }
    if (add.length) store.raw.writeSecure('saved-files.bin', [...idx, ...add]);
  }
  return { patients: Object.keys(b.patients || {}).length, history: (b.history || []).length };
}

// Contacts as a spreadsheet (CSV) that opens in Excel or imports into Google/iPhone contacts.
// Patients (and their parent contact) plus RingRx contacts. Not encrypted.
function contactsCsv() {
  const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const fmt = (d) => (d && d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d || '');
  const rows = [['Name', 'Phone', 'Other phones', 'Type', 'Texts go to', 'Do not text', 'Date of birth', 'Chart']];
  for (const p of Object.values(store.patients.all())) {
    rows.push([`${p.first || ''} ${p.last || ''}`.trim(), fmt(p.phone), (p.otherPhones || []).map(fmt).join('; '), p.pending ? 'New patient (not in RxNT yet)' : 'Patient',
      p.contactType === 'parent' ? `Parent${p.contactName ? ': ' + p.contactName : ''}` : 'Patient', p.dnt ? 'Yes' : '', p.dob || '', p.chart || '']);
  }
  for (const c of store.ringrxContacts.get().items || []) rows.push([c.name, fmt(c.numbers[0]), c.numbers.slice(1).map(fmt).join('; '), 'RingRx contact', '', '', '', '']);
  return { csv: '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n'), count: rows.length - 1 };
}

function list() {
  try {
    return fs.readdirSync(store.raw.file(DIR)).filter((f) => /^auto-\d{4}-\d{2}-\d{2}\.bin$/.test(f)).sort().reverse()
      .map((f) => ({ file: f, date: f.slice(5, 15), size: fs.statSync(store.raw.file(path.join(DIR, f))).size }));
  } catch { return []; }
}

// Once a day (called on launch and hourly). Skips if today's backup exists and opens.
// Never backs up while saved data is locked (the backup would be empty). Every outcome is recorded,
// so a failing backup shows up in Settings and the status line instead of failing quietly.
const STATUS = 'backup-status.json';
const status = () => store.raw.readPlain(STATUS, {});
// force: "Back up now" and before an update. The new copy is built and checked first; only then does it replace
// today's file (an atomic write), so a failed attempt never removes the backup that was there.
function autoDaily(force) {
  if (!force && store.settings.get().autoBackup === false) return false;
  const name = `auto-${ymd()}.bin`, rel = path.join(DIR, name);
  try {
    const today = store.raw.peekSecure(rel);
    if (!force && today.exists && today.ok) return false;
    // Today's copy exists but can't be read (e.g. the Mac keychain was unavailable): keep it aside, never write over it.
    if (today.exists && !today.ok) fs.renameSync(store.raw.file(rel), store.raw.file(path.join(DIR, `kept-unreadable-${ymd()}-${Date.now()}.bin`)));
    const before = store.raw.lockedFiles().length, snap = snapshot();
    if (before || store.raw.lockedFiles().length) throw new Error('Your saved data is locked right now, so no backup was made.');
    const tmp = path.join(DIR, `new-${name}`);
    store.raw.writeSecure(tmp, snap);
    if (!store.raw.readSecure(tmp, null)) throw new Error('The backup could not be read back.');
    fs.renameSync(store.raw.file(tmp), store.raw.file(rel));
    if (!store.raw.readSecure(rel, null)) throw new Error('The backup could not be read back.');
    list().slice(KEEP).forEach((b) => { try { fs.unlinkSync(store.raw.file(path.join(DIR, b.file))); } catch {} });
    store.raw.writePlain(STATUS, { at: new Date().toISOString(), ok: true });
    return true;
  } catch (e) {
    store.raw.writePlain(STATUS, { ...status(), failedAt: new Date().toISOString(), ok: false, error: String(e.message || e).slice(0, 200) });
    return false;
  }
}
function restoreAuto(file) {
  if (!/^auto-\d{4}-\d{2}-\d{2}\.bin$/.test(file)) throw new Error('Unknown backup.');
  const b = store.raw.readSecure(path.join(DIR, file), null);
  if (!b) throw new Error('This backup can\'t be opened on this computer.');
  return restore(b);
}

module.exports = { snapshot, restore, list, autoDaily, restoreAuto, contactsCsv, status };
