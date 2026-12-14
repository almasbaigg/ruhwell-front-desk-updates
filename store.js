// Local storage. Anything with patient info or credentials is encrypted with the
// operating system's keychain (Windows DPAPI / macOS Keychain) via safeStorage.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = () => app.getPath('userData');
const file = (name) => path.join(dir(), name);

// Saving is crash-safe: write a temporary copy next to the file, then swap it in, so a crash or power
// loss mid-save can never leave a half-written file behind.
function atomicWrite(f, data, mode) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.tmp-${process.pid}`;
  try {
    const fd = fs.openSync(tmp, 'w', mode || 0o644);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }   // on disk before the swap
    fs.renameSync(tmp, f);
  } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}
function readPlain(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}
// Settings that exist but can't be read (damaged) are not the same as no settings (3.9.6): the damaged file is kept aside
// once, and scheduled sending waits (sending hours could otherwise fall back to the defaults) until settings read again.
// 3.9.7: every save also keeps a last-good copy; damaged settings are read from it (nothing falls back to defaults), and
// with no good copy, the app's own bookkeeping can't save over them (only a save the person makes in Settings can).
let settingsBroken = false;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function readSettingsFile() {
  const f = file('settings.json'), good = file('settings.good.json');
  if (!fs.existsSync(f)) { settingsBroken = false; return {}; }
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); if (!isObj(v)) throw new Error('not settings'); settingsBroken = false; return v; }
  catch {
    if (!settingsBroken) { try { fs.copyFileSync(f, `${f}.unreadable-${Date.now()}`); } catch {} }
    try { const g = JSON.parse(fs.readFileSync(good, 'utf8')); if (isObj(g)) { settingsBroken = false; settingsFromGood = true; return g; } } catch {}
    settingsBroken = true; return {};
  }
}
let settingsFromGood = false;
let writes = 0;   // bumped on every save, so caches elsewhere know when data changed
function writePlain(name, data) {
  writes++; atomicWrite(file(name), JSON.stringify(data, null, 2)); }

/* Encrypted files. Patient data is never saved unencrypted, and data that can't be unlocked is never
   treated as empty: if a file exists but can't be decrypted (for example the Mac Keychain refused access
   after an update), it's marked locked, reads return nothing, and saving over it is refused until access
   comes back.
   3.9.8 (Electron's old one-step keychain calls go away in Electron 46): the app keeps one random data key,
   itself locked by the Mac Keychain / Windows (datakey.bin, using the new keychain calls). Every file is
   locked with that key: "RFE3" + iv + tag + AES-256-GCM. Files from older versions ("RFE1", or no header) are
   moved over once at start-up; each original is kept in "Encryption upgrade backup" for 30 days, and a file
   that can't be moved stays as it was and is still read the old way. */
const crypto = require('crypto');
const ENC = Buffer.from('RFE1'), ENC3 = Buffer.from('RFE3'), DEV = Buffer.from('RFP1');
const KEYFILE = 'datakey.bin', MARK = 'encryption.json', UPBAK = 'Encryption upgrade backup';
const locked = new Set();
const devMode = () => !app.isPackaged;   // tests and development only: no OS keychain there
let dataKey = null, keyLocked = false, keyMissing = false;
const syncOld = () => typeof safeStorage.decryptString === 'function';   // gone in Electron 46
function seal(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', dataKey, iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([ENC3, iv, c.getAuthTag(), body]);
}
function open3(buf) {
  if (!dataKey) throw new Error('no key');
  const iv = buf.subarray(4, 16), tag = buf.subarray(16, 32), d = crypto.createDecipheriv('aes-256-gcm', dataKey, iv);
  d.setAuthTag(tag); return Buffer.concat([d.update(buf.subarray(32)), d.final()]).toString('utf8');
}
function readSecure(name, fallback) {
  const f = file(name);
  let buf;
  try { buf = fs.readFileSync(f); }
  catch (e) { if (e.code === 'ENOENT') return fallback; locked.add(name); return fallback; }   // only "no file yet" means empty; other read errors lock it
  if (!buf.length) { locked.add(name); return fallback; }   // an existing but empty file is damaged, not 'no data'
  try {
    let text;
    const head = buf.subarray(0, 4);
    if (head.equals(ENC3)) text = open3(buf);
    else if (head.equals(ENC)) { if (!syncOld()) throw new Error('old format'); text = safeStorage.decryptString(buf.subarray(4)); }
    else if (head.equals(DEV)) text = buf.subarray(4).toString('utf8');
    else {   // older file without a header
      try { text = syncOld() && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8'); }
      catch { text = buf.toString('utf8'); }
    }
    const v = JSON.parse(text);
    locked.delete(name); verified.add(name);
    return v;
  } catch (e) {
    locked.add(name);
    return fallback;
  }
}
// Can this file be read? (without marking it locked: for checks like "is today's backup still good?")
function peekSecure(name) {
  const was = locked.has(name), v = readSecure(name, undefined), ok = v !== undefined;
  if (!was) locked.delete(name);
  return { exists: fs.existsSync(file(name)), ok };
}
const verified = new Set();   // files that opened (or were written) this session
function writeSecure(name, data) {
  writes++;
  // 3.9.9 (review 6): a file that exists but hasn't been opened yet this session is opened first; one that won't
  // open is locked and never written over (before, only a file that had been read was protected).
  if (!verified.has(name) && !locked.has(name) && fs.existsSync(file(name))) readSecure(name, undefined);
  if (locked.has(name)) throw Object.assign(new Error(`Saved data (${name}) is locked, not overwriting it.`), { code: 'LOCKED' });
  const text = JSON.stringify(data);
  let out;
  if (dataKey) out = seal(text);
  // Safety net while Electron 45 still has the old calls: if the new keychain calls aren't available on this
  // computer (and no key exists), save the old way rather than not at all; it moves over on a later start.
  else if (!keyLocked && !fs.existsSync(file(KEYFILE)) && syncOld() && safeStorage.isEncryptionAvailable()) out = Buffer.concat([ENC, safeStorage.encryptString(text)]);
  else if (devMode() && !keyLocked) out = Buffer.concat([DEV, Buffer.from(text, 'utf8')]);
  else throw Object.assign(new Error('Encryption is not available, so patient data was not saved.'), { code: 'NOENC' });
  atomicWrite(file(name), out, 0o600); verified.add(name);
}
// Unlock at start-up, before anything reads saved data (main.js makes app.whenReady wait for this).
// A key file that exists but can't be opened is never replaced: everything stays locked until it opens.
async function loadKey() {
  const kf = file(KEYFILE);
  if (typeof safeStorage.isAsyncEncryptionAvailable !== 'function') return false;
  if (!(await safeStorage.isAsyncEncryptionAvailable())) { keyLocked = fs.existsSync(kf); return false; }
  if (fs.existsSync(kf)) {
    try {
      const r = await safeStorage.decryptStringAsync(fs.readFileSync(kf)), k = Buffer.from(r.result, 'base64');
      if (k.length !== 32) throw new Error('bad key');
      dataKey = k; keyLocked = false;
      if (r.shouldReEncrypt) { try { atomicWrite(kf, await safeStorage.encryptStringAsync(r.result), 0o600); } catch {} }
      return true;
    } catch { keyLocked = true; return false; }
  }
  // 3.9.9 (review 6): no key file but files locked with a key: the key file is missing (partial copy or restore).
  // A new key would never open them, so everything stays locked and nothing new is saved until the key is back.
  if (scan(ENC3).length) { keyLocked = true; keyMissing = true; return false; }
  const k = crypto.randomBytes(32), enc = await safeStorage.encryptStringAsync(k.toString('base64'));
  const back = await safeStorage.decryptStringAsync(enc);   // check it opens before using it
  if (Buffer.from(back.result, 'base64').compare(k) !== 0) throw new Error('key check failed');
  atomicWrite(kf, enc, 0o600); dataKey = k; keyLocked = false; return true;
}
// Older files ("RFE1") move to the new format once. Each is checked after writing; any that fails stays as it was.
const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Local Storage', 'Session Storage', 'IndexedDB', 'Service Worker', 'blob_storage', 'Partitions', 'Network', 'Shared Dictionary', 'Crashpad', 'WebStorage', 'shared_proto_db', 'VideoDecodeStats', 'databases', UPBAK]);
// Files by their first 4 bytes. want: a header, or 'legacy' for our own .bin files with no known header (very old saves).
const KNOWN = [ENC, ENC3, DEV];
function scan(want, rel = '', out = []) {
  let ents = []; try { ents = fs.readdirSync(file(rel), { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const r = rel ? path.join(rel, e.name) : e.name;
    if (e.isDirectory()) { if (!SKIP.has(e.name) && r.split(path.sep).length < 4) scan(want, r, out); continue; }
    if (!e.isFile() || e.name === KEYFILE || /\.tmp-|\.mig$/.test(e.name)) continue;
    try { const fd = fs.openSync(file(r), 'r'), h = Buffer.alloc(4), n = fs.readSync(fd, h, 0, 4, 0); fs.closeSync(fd);
      if (want === 'legacy' ? (n === 4 && e.name.endsWith('.bin') && !KNOWN.some((k) => h.equals(k))) : h.equals(want)) out.push(r); } catch {}
  }
  return out;
}
// 3.9.9 (review 6): the new copy is written next to the file and checked before it takes the file's place; if the
// file in place then doesn't check out, the original comes back from the upgrade backup. Very old files with no
// header (and plain ones) are moved too, so nothing depends on the old calls once Electron 46 removes them.
async function oldText(buf, legacy) {
  if (!legacy) return (await safeStorage.decryptStringAsync(buf.subarray(4))).result;
  try { const t = (await safeStorage.decryptStringAsync(buf)).result; JSON.parse(t); return t; } catch {}
  return buf.toString('utf8');   // plain (unencrypted) old file
}
async function migrate() {
  const res = { moved: 0, failed: 0 };
  const todo = [...scan(ENC).map((r) => [r, false]), ...scan('legacy').map((r) => [r, true])];
  for (const [rel, legacy] of todo) {
    const f = file(rel), cand = `${f}.mig`, bak = path.join(dir(), UPBAK, rel);
    try {
      const buf = fs.readFileSync(f), text = await oldText(buf, legacy);
      JSON.parse(text);   // must be real saved data
      if (!fs.existsSync(bak)) { fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.copyFileSync(f, bak); }
      if (!fs.readFileSync(bak).equals(buf)) throw new Error('backup differs');
      atomicWrite(cand, seal(text), 0o600);
      if (open3(fs.readFileSync(cand)) !== text) throw new Error('check failed');
      fs.renameSync(cand, f);
      if (open3(fs.readFileSync(f)) !== text) { fs.copyFileSync(bak, f); throw new Error('check failed after move'); }
      locked.delete(rel); res.moved++;
    } catch { res.failed++; try { fs.unlinkSync(cand); } catch {} }
  }
  return res;
}
let unlockResult = null;
async function unlock() {
  if (unlockResult) return unlockResult;
  try {
    const ok = await loadKey();
    const res = ok ? await migrate() : { moved: 0, failed: 0 };
    // Anything read before the key was open (and so marked locked) is read again now.
    if (ok) retryLocked();
    const m = readPlain(MARK, {});
    // The 30 days count from the first start where everything moved over with the key open (3.9.9: a start where the
    // Keychain said no counted as "nothing failed" and could delete the backup).
    const clean = ok && !res.failed && !scan(ENC).length && !scan('legacy').length;
    const cleanAt = clean ? (m.cleanAt || new Date().toISOString()) : null;
    writePlain(MARK, { v: 3, firstAt: m.firstAt || new Date().toISOString(), cleanAt, at: new Date().toISOString(), moved: (m.moved || 0) + res.moved, failed: res.failed, keyLocked, keyMissing });
    if (clean && m.cleanAt && Date.now() - Date.parse(m.cleanAt) > 30 * 864e5) { try { fs.rmSync(path.join(dir(), UPBAK), { recursive: true, force: true }); } catch {} }
    unlockResult = { ok, keyLocked, ...res };
  } catch (e) { unlockResult = { ok: false, keyLocked: !dataKey && fs.existsSync(file(KEYFILE)), error: String(e && e.message || e) }; }
  return unlockResult;
}
// Files that exist but couldn't be unlocked. Clearing lets the app try again (e.g. after "Always Allow").
const lockedFiles = () => [...locked];
// Try every locked file again, one by one. A file is unlocked only when it actually opened (readSecure does that),
// never by clearing the list; returns the names that opened, so the app can reload them before saving anything.
const openedFns = [];
const onOpened = (fn) => openedFns.push(fn);   // told which files opened after being locked (3.9.9: to finish work that waited on them)
const retryLocked = () => { const opened = []; for (const n of [...locked]) { readSecure(n, null); if (!locked.has(n)) opened.push(n); } if (opened.length) for (const f of openedFns) { try { f(opened); } catch {} } return opened; };
// "Try again" after the Keychain said no: open the key again (async), then the files.
async function retryKey() { const before = [...locked]; if (!dataKey) { unlockResult = null; await unlock(); } retryLocked(); return before.filter((n) => !locked.has(n)); }

const REVIEW = `Hi {first}, this is Ruhwell Med!

Thank you for choosing Ruhwell Med! We're grateful for the opportunity to provide your care.

As a growing practice, your feedback means a lot to us and helps others learn about our services. If you'd like to share your experience, you're welcome to leave us a Google review here: {review_link}

Please avoid sharing personal health information in your public review.`;
const REMINDER = `Hi {first}, this is a reminder of your appointment with Ruhwell Med tomorrow, {date} at {time}. Reply C to confirm or call us if you need to reschedule.`;
const WELCOME = `Hi {first}, welcome to Ruhwell Med! Your appointment is set for {date} at {time}. We look forward to meeting you. Reply here if you have any questions.`;
const RESCHEDULE = `Hi {first}, we're sorry we missed you. We'd be happy to find a new time. We have openings {slots}. Reply with what works best, or let us know another day.`;
// Maria's own texts (Nov 2026). Missed-call wording adapted from her voicemail text.
const MISSED = `Hello! This is Ruhwell Med. We saw we missed your call and wanted to follow up. How can we help you today?

If you'd like to schedule an appointment or have any questions, you're welcome to reply directly to this text. We're happy to assist you here!
If you'd prefer a phone call, simply reply CALL, and we'll give you a call back.
We look forward to helping you!
— Ruhwell Med
ruhwellmed.com`;
const VOICEMAIL = `Hello! This is Ruhwell Med. We received your voicemail and wanted to follow up. How can we help you today?

If you'd like to schedule an appointment or have any questions, you're welcome to reply directly to this text. We're happy to assist you here!
If you'd prefer a phone call, simply reply CALL, and we'll give you a call back.
We look forward to helping you!
— Ruhwell Med
ruhwellmed.com`;
const REFERRAL = `Hello! This is Ruhwell Med. We received a referral for you from your healthcare provider and wanted to reach out to help you get established with our practice.

We're a Texas-based telepsychiatry clinic providing psychiatric evaluations and medication management for children, adolescents, and adults, all from the comfort of home.

If you'd like to schedule your initial appointment, you can:
• Schedule online: ruhwellmed.com and click Get an appointment
• Call us at 979-205-5460
• Reply to this message, and we'd be happy to help you find a convenient time.

If you have any questions about our services, insurance, or the new patient process, please let us know. We look forward to meeting you!

— Ruhwell Med
ruhwellmed.com`;
const WAITING = `Hi {first}, this is Maria from Ruhwell Med. I'm online and ready for our scheduled appointment. Please join using the link below when you're ready.`;
// audience: after = checked-in visits · upcoming = booked, not yet seen · cancelled = cancelled/no-show · any = everywhere
const DEFAULT_TEMPLATES = [
  { id: 'review', name: 'Ask for a Google Review', text: REVIEW, audience: 'after' },
  { id: 'reminder', name: 'Visit Reminder', text: REMINDER, audience: 'upcoming' },
  { id: 'welcome', name: 'Welcome, New Patient', text: WELCOME, audience: 'upcoming' },
  { id: 'reschedule', name: 'Offer a New Time', text: RESCHEDULE, audience: 'cancelled' },
  { id: 'missed-call', name: 'Sorry We Missed You', text: MISSED, audience: 'missed', noSig: true },
  { id: 'voicemail-text', name: 'Got Your Voicemail', text: VOICEMAIL, audience: 'missed', forVoicemail: true, noSig: true },
  { id: 'referral-outreach', name: 'Referral Introduction', text: REFERRAL, audience: 'any', noSig: true },
  { id: 'waiting-room', name: 'Join the Waiting Room', text: WAITING, audience: 'upcoming', noSig: true },
];

const DEFAULT_SETTINGS = {
  // One shared desk. currentProfile is only the storage key for logins and personal files.
  profiles: [{ id: 'almas', name: 'Ruhwell Med' }],
  currentProfile: 'almas',
  rxntConnected: {},
  watch: { enabled: true, daysAhead: 3, smsTo: '' },
  sync: { busyStart: '08:00', busyEnd: '17:00' },   // office hours for smart sync (weekdays)
  summary: { on: true, time: '07:30' },
  nudge: { on: true, time: '17:00' },
  historyKeep: 'forever',
  // Per-event alerts: desk = notification on this computer, text = text to your cell (watch.smsTo).
  alertPrefs: {
    schedule: { desk: true, text: true },   // new bookings, cancellations, no-shows, reschedules
    reply: { desk: true, text: true },      // patient texts and RxNT portal messages
    newpatient: { desk: true, text: true },
    rx: { desk: true, text: true },         // prescriptions waiting over an hour
    fax: { desk: true, text: true },        // new faxes (Doximity); texts say only "New fax"
    nudge: { desk: true },                   // wrap-up and chart-this-visit pop-ups
    task: { desk: true, text: true }, soon: { desk: true, text: true, minutes: 15 },
  },

  autoBackup: true,
  signature: '- Ruhwell Med',
  signatureOn: true,
  openAtLogin: true,
  closeToTray: true,
  minimizeToTray: false,
  sound: true,
  reviewLink: 'https://g.page/r/CW229TaZjdKhEBM/review',
  defaultTemplate: 'review',
  templates: DEFAULT_TEMPLATES,
  defaultByType: { missed: 'missed-call' },   // the template each type starts with (★ in Settings)
};

const WELCOME_EMAIL_HTML = `<p>Hello {first},</p>
<p>Welcome to <b><span style="color:#93c47d">Ruhwell Med!</span></b> We're glad you've chosen us for your care and look forward to meeting you.</p>
<p>Attached is your <b><u><span style="color:#45818e">New Patient Welcome Packet</span></u></b>, which walks you through everything you need to know before your first appointment.</p>
<p><b><span style="color:#45818e">Before your visit, please:</span></b></p>
<ol>
<li><span style="color:#45818e">Look for an email from RXNT to activate your patient portal.</span></li>
<li><span style="color:#45818e">Complete your intake and consent forms.</span></li>
<li><span style="color:#45818e">Upload your photo ID and insurance card through the portal.</span></li>
</ol>
<p>Please review the attached packet for additional details about your appointment, telehealth instructions, and office policies.</p>
<p>If you have any questions or need assistance, feel free to reply to this email or text us at <a href="tel:+19792055460">(979) 205-5460</a>.</p>`;
const OLD_NAMES = {"review": ["Google Review Request", "Ask for a Google Review"], "reminder": ["Appointment reminder", "Visit Reminder"], "welcome": ["Welcome", "Welcome, New Patient"], "reschedule": ["Reschedule offer", "Offer a New Time"], "missed-call": ["Missed Call", "Sorry We Missed You"], "voicemail-text": ["Voicemail", "Got Your Voicemail"], "referral-outreach": ["Referral Outreach", "Referral Introduction"], "waiting-room": ["Waiting Room Message", "Join the Waiting Room"], "welcome-email": ["Welcome", "Welcome & Next Steps"]};
const DEFAULT_EMAIL_TEMPLATES = [{ id: 'welcome-email', name: 'Welcome & Next Steps', subject: 'Welcome to Ruhwell Med | Next Steps Before Your Appointment', html: WELCOME_EMAIL_HTML, packet: true }];
module.exports = {
  dataDir: dir,
  settings: {
    broken: () => settingsBroken,
    get: () => {
      const saved = readSettingsFile();
      const out = { ...DEFAULT_SETTINGS, ...saved };
      for (const k of ['watch', 'summary', 'nudge', 'sync']) out[k] = { ...DEFAULT_SETTINGS[k], ...(saved[k] || {}) };
      out.alertPrefs = Object.fromEntries(Object.entries(DEFAULT_SETTINGS.alertPrefs).map(([k, v]) => [k, { ...v, ...((saved.alertPrefs || {})[k] || {}) }]));
      // 3.4.3: clearer template names, only where the old built-in name was never changed.
      if (Array.isArray(out.templates)) out.templates = out.templates.map((t) => (OLD_NAMES[t.id] && t.name === OLD_NAMES[t.id][0] ? { ...t, name: OLD_NAMES[t.id][1] } : t));
      return out;
    },
    set: (s, opts = {}) => {
      if (settingsBroken && !opts.byPerson) return false;   // damaged, no good copy: never save defaults over it
      writePlain('settings.json', s); try { writePlain('settings.good.json', s); } catch {}
      settingsBroken = false; settingsFromGood = false; return true;
    },   // (one-time 3.4.3/3.6.0 upgrade flags retired in 3.9.4: both computers ran them)
  },
  // Email templates (HTML). The Welcome one matches the practice's Gmail welcome email.
  emailTemplates: {
    get: () => { const t = readSecure('email-templates.bin', null); return Array.isArray(t) && t.length ? t.map((x) => (OLD_NAMES[x.id] && x.name === OLD_NAMES[x.id][0] ? { ...x, name: OLD_NAMES[x.id][1] } : x)) : DEFAULT_EMAIL_TEMPLATES; },
    set: (v) => writeSecure('email-templates.bin', (v || []).slice(0, 50).map((t) => ({ id: String(t.id || ''), name: String(t.name || '').slice(0, 60), subject: String(t.subject || '').slice(0, 200), html: String(t.html || '').slice(0, 100000), packet: !!t.packet, files: Array.isArray(t.files) ? t.files.map(String).slice(0, 20) : [] }))),
  },
  ringrx: {
    get: (pid) => readSecure(`ringrx-${pid}.bin`, null),
    set: (pid, v) => writeSecure(`ringrx-${pid}.bin`, v),
    clear: (pid) => { try { fs.unlinkSync(file(`ringrx-${pid}.bin`)); } catch {} },
  },
  watchState: {
    get: () => readSecure('watch-state.bin', { snapshot: null, alerts: [] }),
    set: (v) => writeSecure('watch-state.bin', v),
  },
  // Patient directory: synced from RxNT (search + charts + schedules), keyed by chart number.
  patients: {
    all: () => readSecure('patients.bin', {}),
    upsert(list) {
      const db = readSecure('patients.bin', {});
      const byPid = {}, byChart = {};
      for (const [k, v] of Object.entries(db)) { if (v.patientId) byPid[v.patientId] = k; if (v.chart) byChart[v.chart] = k; }
      for (const p of list) {
        const key = (p.key && db[p.key] && p.key) || (p.chart && byChart[p.chart]) || (p.patientId && byPid[p.patientId])
          || (p.chart ? `ch:${p.chart}` : p.patientId ? `rx:${p.patientId}` : `ph:${String(p.phone || '').replace(/\D/g, '')}`);
        const cur = db[key] || {};
        const m = { ...cur };
        const { visitAt, seenAt, ...rest } = p;
        if (seenAt && (!cur.lastSeenAt || new Date(seenAt) > new Date(cur.lastSeenAt))) m.lastSeenAt = seenAt;   // a visit that really happened
        for (const [k, v] of Object.entries(rest)) if (v !== undefined && v !== null && v !== '') m[k] = v;
        // A chart actually read with no email on it: the email was removed in RxNT, so drop the old one
        // (an address typed in this app is kept separately as emailTyped and isn't touched).
        if (p.emailRead && p.email === '' && cur.email) delete m.email;
        delete m.emailRead;
        // Phones: a chart actually read with a number blank means it was removed in RxNT, so it's removed here too
        // (a number typed in this app is kept; it's marked Typed).
        if (p.phonesRead) { for (const f of ['cell', 'home', 'preferred']) m[f] = p[f] || ''; }
        const phonesCleared = !!p.phonesRead;
        delete m.phonesRead;
        // Last visit = most recent appointment that has already started; next visit = earliest one still ahead.
        if (visitAt) {
          const t = new Date(visitAt), now = new Date();
          if (!isNaN(t)) {
            if (t <= now) { if (!cur.lastVisit || new Date(cur.lastVisit) < t || new Date(cur.lastVisit) > now) { m.lastVisit = visitAt; m.lastVisitType = p.visitType || m.lastVisitType; } }
            else if (!cur.nextVisit || new Date(cur.nextVisit) > t || new Date(cur.nextVisit) < now) { m.nextVisit = visitAt; m.nextVisitType = p.visitType || ''; }
          }
        }
        if (m.lastVisit && new Date(m.lastVisit) > new Date()) { if (!m.nextVisit || new Date(m.lastVisit) < new Date(m.nextVisit)) m.nextVisit = m.lastVisit; delete m.lastVisit; }
        if (m.nextVisit && new Date(m.nextVisit) < new Date(Date.now() - 864e5)) delete m.nextVisit;
        delete m.visitType;
        // Best number to text: cell, then preferred, then the listed phone, then home. A number typed in the app wins.
        {
          const d = (v) => { const x = String(v || '').replace(/\D/g, '').slice(-10); return x.length === 10 && !/^0+$/.test(x) ? x : ''; };
          const opts = [['Cell', m.cell], ['Preferred', m.preferred], ['Listed', m.listedPhone], ['Home', m.home]];
          const hit = opts.find(([, v]) => d(v));
          m.rxPhone = hit ? d(hit[1]) : ''; m.rxPhoneSource = hit ? hit[0] : '';
          if (m.phoneSource !== 'Typed') { m.phone = m.rxPhone || (phonesCleared && !m.listedPhone ? '' : d(m.phone)); m.phoneSource = m.rxPhone ? m.rxPhoneSource : (m.phone ? 'Saved' : ''); }
        }
        if ((m.age == null || m.age === '') && m.dob) {
          const dt = new Date(String(m.dob).includes('/') ? m.dob : m.dob + 'T00:00:00');
          if (!isNaN(dt)) { const t = new Date(); let a = t.getFullYear() - dt.getFullYear(); if (t < new Date(t.getFullYear(), dt.getMonth(), dt.getDate())) a--; m.age = a; }
        }
        // Minors: if RxNT lists a parent/guardian and nobody set one in the app, texts go to that parent.
        if (m.guardianFirst && !m.contactSetInApp && m.age != null && m.age < 18) { m.contactType = 'parent'; m.contactName = m.guardianFirst; m.contactSource = 'RxNT'; }
        m.key = key; m.updatedAt = new Date().toISOString();
        // A patient added in the app before they were in RxNT links up once RxNT has them (same phone).
        // Only when it is clearly the same person: exactly one pending record on that number, and its name (when
        // it has one) matches. Siblings sharing a parent's phone stay separate, to be linked by hand.
        if (m.chart && m.phone) {
          const nmz = (v) => String(v || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}]/gu, '');
          const onNum = Object.entries(db).filter(([k2, q]) => k2 !== key && q.pending && (q.phone === m.phone || (q.otherPhones || []).includes(m.phone)));
          const sameWho = (q) => (!nmz(q.last) || nmz(q.last) === nmz(m.last)) && (!nmz(q.first) || nmz(q.first) === nmz(m.first)) && (!q.dob || !m.dob || String(q.dob).slice(0, 10) === String(m.dob).slice(0, 10));
          for (const [k2, q] of onNum.length === 1 && sameWho(onNum[0][1]) ? onNum : []) {
            for (const f of ['contactType', 'contactName', 'contactSetInApp', 'dnt', 'dntReason']) if (q[f] !== undefined && m[f] === undefined) m[f] = q[f];
            m.otherPhones = [...new Set([...(m.otherPhones || []), ...(q.otherPhones || [])])];
            delete db[k2];
          }
        }
        if (m.chart) delete m.pending;
        db[key] = m;
        if (m.patientId) byPid[m.patientId] = key; if (m.chart) byChart[m.chart] = key;
      }
      writeSecure('patients.bin', db);
      return db;
    },
    remove(key) { const db = readSecure('patients.bin', {}); delete db[key]; writeSecure('patients.bin', db); },
    update(key, fields) {
      const db = readSecure('patients.bin', {});
      if (!db[key]) return false;
      db[key] = { ...db[key], ...fields, updatedAt: new Date().toISOString() };
      writeSecure('patients.bin', db);
      return true;
    },
  },
  syncState: {
    get: () => readPlain('sync-state.json', {}),
    set: (v) => writePlain('sync-state.json', { ...readPlain('sync-state.json', {}), ...v }),
  },
  log: {
    // History/YYYY-MM.bin — one encrypted file per month, newest first when read.
    monthFile: (d) => path.join('History', `${d.slice(0, 7)}.bin`),
    all() {
      const hdir = file('History');
      let months = [];
      try { months = fs.readdirSync(hdir).filter((f) => /^\d{4}-\d{2}\.bin$/.test(f)).sort().reverse(); } catch {}
      return months.flatMap((f) => readSecure(path.join('History', f), [])).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    },
    add(entry) {
      const at = new Date().toISOString();
      const local = new Date(); const key = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}`;
      fs.mkdirSync(file('History'), { recursive: true });
      const name = path.join('History', `${key}.bin`);
      const list = readSecure(name, []);
      let by = ''; try { by = String(module.exports.settings.get().userName || '').slice(0, 30); } catch {}
      list.push({ ...(by ? { by } : {}), ...entry, at });
      writeSecure(name, list);
    },
    migrate() {
      // v1 kept everything in history.bin; split it into monthly files once.
      const old = readSecure('history.bin', null);
      if (!old || !old.length) return;
      fs.mkdirSync(file('History'), { recursive: true });
      const by = {};
      for (const e of old) { const d = new Date(e.at); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; (by[k] = by[k] || []).push(e); }
      // Safe to run again after an interrupted run: entries already in a month's file aren't added twice.
      for (const [k, list] of Object.entries(by)) { const n = path.join('History', `${k}.bin`), have = readSecure(n, []), seen = new Set(have.map((e) => `${e.at}|${e.phone}|${e.message}`)); writeSecure(n, [...have, ...list.filter((e) => !seen.has(`${e.at}|${e.phone}|${e.message}`))]); }
      try { fs.renameSync(file('history.bin'), file('history.v1-migrated.bin')); } catch {}
    },
    prune(keep) {
      if (!keep || keep === 'forever') return;
      const years = keep === '1y' ? 1 : 2;
      const cut = new Date(); cut.setFullYear(cut.getFullYear() - years);
      const ck = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, '0')}`;
      try { fs.readdirSync(file('History')).forEach((f) => { if (/^\d{4}-\d{2}\.bin$/.test(f) && f.slice(0, 7) < ck) fs.unlinkSync(file(path.join('History', f))); }); } catch {}
    },
  },
  // Inbound replies seen (STOP opt-outs, C confirmations) so each is handled once.
  calls: {
    get: () => readSecure('ringrx-calls.bin', { items: [], at: null, error: null }),
    set: (v) => writeSecure('ringrx-calls.bin', v),
  },
  callbacks: {
    // Encrypted since 3.9.3 (it holds phone numbers and work-item keys); the old plain file is moved over once,
    // read back, and only then deleted.
    get: () => {
      const v = readSecure('callbacks.bin', null); if (v) return v;
      if (locked.has('callbacks.bin') || !fs.existsSync(file('callbacks.json'))) return { done: [] };
      const old = readPlain('callbacks.json', { done: [] });
      try { writeSecure('callbacks.bin', old); if (readSecure('callbacks.bin', null)) fs.unlinkSync(file('callbacks.json')); } catch {}
      return old;
    },
    set: (v) => writeSecure('callbacks.bin', v),
  },
  ringrxContacts: {
    get: () => readSecure('ringrx-contacts.bin', { items: [], at: null }),
    set: (v) => writeSecure('ringrx-contacts.bin', v),
  },
  ringrxHistory: {
    get: () => readSecure('ringrx-history.bin', { items: [], at: null, error: null }),
    set: (v) => writeSecure('ringrx-history.bin', v),
  },
  inbound: {
    get: () => readSecure('inbound.bin', { seen: [], confirmed: {} }),
    set: (v) => writeSecure('inbound.bin', v),
  },
  // Raw access for backup/restore.
  raw: { version: () => writes, readSecure, peekSecure, writeSecure, readPlain, writePlain, file, lockedFiles, retryLocked, retryKey, unlock, onOpened, keyState: () => ({ key: !!dataKey, keyLocked, keyMissing }) },
  DEFAULT_TEMPLATES,
};
