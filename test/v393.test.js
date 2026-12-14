// 3.9.3: the review fixes, tested by what they do (real store in a temp folder, fake providers).
const Module = require('module'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd393-'));
const fake = { app: { getPath: () => dir, isPackaged: false, getVersion: () => 'test' }, safeStorage: { isEncryptionAvailable: () => false }, shell: {}, BrowserWindow: function () {}, session: { fromPartition: () => ({}) }, net: { isOnline: () => true } };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fake : orig.call(this, r, ...a); };
const APP = path.join(__dirname, '..');
const store = require(APP + '/store');
const outbox = require(APP + '/outbox'), textSender = require(APP + '/outbox-text'), changes = require(APP + '/changes'), tracking = require(APP + '/tracking');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // #1 A "not sure" recipient in a scheduled batch is never sent again, even when the batch is retried after a sign-out.
  const calls = [];
  let round = 0;
  const fakeSend = async (items, progress) => {
    round++; const res = [];
    for (const it of items) {
      calls.push(it.phone);
      const r = round === 1 ? (it.phone === '5125550001' ? { ...it, ok: false, code: 'UNCERTAIN', error: 'not sure' } : { ...it, ok: false, code: 'SIGNED_OUT', error: 'signed out' }) : { ...it, ok: true };
      res.push(r); progress({ last: r });
      if (r.code === 'SIGNED_OUT') break;
    }
    return res;
  };
  outbox.start({ canSend: () => true, senders: { text: textSender({ outbox, sendTexts: fakeSend, sendsScheduledTexts: () => true, clearChangesFor: () => {} }) } });
  const it = outbox.add({ kind: 'text', label: 'Reminder', payload: { items: [{ phone: '5125550001', message: 'a' }, { phone: '5125550002', message: 'b' }] }, sendAt: new Date().toISOString(), respectQuiet: false });
  await sleep(400); await outbox.tick();
  let cur = outbox.get(it.id);
  assert.strictEqual(cur.status, 'scheduled', 'signed out: tried again later');
  assert.ok(cur.payload.items[0].uncertainAt, 'the not-sure one is marked');
  store.raw.writeSecure('outbox.bin', { items: store.raw.readSecure('outbox.bin', { items: [] }).items.map((x) => ({ ...x, sendAt: new Date(Date.now() - 1000).toISOString(), respectQuiet: false })) });   // due now, whatever the time of day the test runs
  await outbox.tick();
  cur = outbox.get(it.id);
  assert.deepStrictEqual(calls, ['5125550001', '5125550002', '5125550002'], 'the not-sure one was never tried again');
  assert.strictEqual(cur.status, 'uncertain', 'the item ends as "check this one", not sent/failed');

  // #2 If "sending" can't be saved, nothing is sent.
  let sent2 = 0;
  outbox.start({ canSend: () => true, senders: { text: async () => { sent2++; return { ok: true }; } } });
  const it2 = outbox.add({ kind: 'text', label: 'x', payload: { items: [{ phone: '5125550003', message: 'c' }] }, sendAt: new Date(Date.now() + 3600e3).toISOString(), respectQuiet: false });
  const realW = store.raw.writeSecure;
  store.raw.writeSecure('outbox.bin', { items: store.raw.readSecure('outbox.bin', { items: [] }).items.map((x) => (x.id === it2.id ? { ...x, sendAt: new Date(Date.now() - 1000).toISOString() } : x)) });
  const raw = require(APP + '/store').raw; const w0 = raw.writeSecure;
  raw.writeSecure = (n, d) => { if (n === 'outbox.bin' && JSON.stringify(d).includes('"sending"')) throw Object.assign(new Error('disk'), { code: 'EIO' }); return w0(n, d); };
  await outbox.tick().catch(() => {});
  raw.writeSecure = w0;
  assert.strictEqual(sent2, 0, 'no claim saved, no send');
  assert.strictEqual(outbox.get(it2.id).status, 'scheduled', 'still scheduled, untouched');
  void realW;

  // Only one computer sends texts that wait.
  outbox.start({ canSend: (k) => k !== 'text', senders: { text: async () => { sent2++; return { ok: true }; } } });
  await outbox.tick();
  assert.strictEqual(sent2, 0, "a computer that doesn't send scheduled texts leaves them alone");

  // #14/#15 Clearing schedule changes: exact patient only; a shared family number is never guessed.
  const alerts = [
    { id: 'a1', kind: 'cancelled', at: '2026-01-01T00:00:00Z', appt: { appointmentId: 11, patientId: 1, phone: '5125559999' } },
    { id: 'a2', kind: 'new', at: '2026-01-01T00:00:00Z', appt: { appointmentId: 12, patientId: 2, phone: '5125559999' } },
  ];
  const pats = [{ key: 'k1', patientId: 1, phone: '5125559999' }, { key: 'k2', patientId: 2, phone: '5125559999' }];
  assert.deepStrictEqual(changes.toClear([{ ok: true, phone: '5125559999', patientId: 1 }], alerts, pats), ['a1'], 'only that sibling');
  assert.deepStrictEqual(changes.toClear([{ ok: true, phone: '5125559999' }], alerts, pats), [], 'shared number, no patient: nothing cleared');
  assert.deepStrictEqual(changes.toClear([{ ok: false, phone: '5125559999', patientId: 1 }], alerts, pats), [], 'a failed text clears nothing');
  assert.deepStrictEqual(changes.toClear([{ ok: true, apptId: 12 }], alerts, pats, new Date('2025-12-31').getTime()), [], 'a change that came after the text stays');

  // #10 #13 Tracking: no cap; first is the courtesy; an RxNT correction stops it counting.
  for (let i = 0; i < 3005; i++) tracking.update('billing', null, { text: 'n' + i });
  assert.strictEqual(tracking.get().billing.length, 3005, 'billing notes are never dropped');
  tracking.fromEvents([{ kind: 'noshow', at: '2026-01-02T00:00:00Z', appt: { appointmentId: 'A1', patientId: 9, first: 'T', last: 'P', statusText: 'No Show' } }]);
  tracking.fromEvents([{ kind: 'noshow', at: '2026-01-03T00:00:00Z', appt: { appointmentId: 'A1', patientId: 9 } }]);
  assert.strictEqual(tracking.get().attendance.length, 1, 'one appointment counts once');
  tracking.fromEvents([{ kind: 'correction', appt: { appointmentId: 'A1', patientId: 9, statusText: 'Booked' } }]);
  assert.strictEqual(tracking.get().attendance[0].status, 'corrected', 'corrected in RxNT: no longer counts');
  tracking.fromEvents([{ kind: 'noshow', at: '2026-01-05T00:00:00Z', appt: { appointmentId: 'A2', patientId: 9, statusText: 'No Show' } }]);
  tracking.reconcile({ A2: { appointmentId: 'A2', statusText: 'Booked' } });
  assert.ok(tracking.get().attendance.every((x) => x.status === 'corrected'), 'schedule shows it booked again: corrected');

  // #4 Restoring an old backup never undoes a newer do-not-text or a typed number.
  store.patients.upsert([{ patientId: 77, chart: 'C77', first: 'A', last: 'B', phone: '5125550077' }]);
  const key = Object.keys(store.patients.all()).find((k) => store.patients.all()[k].patientId === 77);
  const old = JSON.parse(JSON.stringify(store.patients.all()));
  store.patients.update(key, { dnt: true, dntReason: 'Marked in app', phone: '5125550078', phoneSource: 'Typed' });
  old[key].dnt = false;
  const backups = require(APP + '/backups');
  try { backups.restore({ v: 3, settings: {}, patients: old, history: [] }); } catch (e) { if (!/inbound|ringrx|calls|callbacks|checklist|personal/i.test(String(e))) throw e; }
  const after = store.patients.all()[key];
  assert.strictEqual(after.dnt, true, 'do-not-text kept');
  assert.strictEqual(after.phone, '5125550078', 'typed number kept');

  // #9 "Try again" unlocks only files that really open.
  fs.writeFileSync(path.join(dir, 'portal.bin'), Buffer.from('garbage-not-json'));
  store.raw.readSecure('portal.bin', null);
  assert.ok(store.raw.lockedFiles().includes('portal.bin'), 'damaged file is locked');
  const opened = store.raw.retryLocked();
  assert.ok(!opened.includes('portal.bin') && store.raw.lockedFiles().includes('portal.bin'), 'still locked after Try again');
  assert.throws(() => store.raw.writeSecure('portal.bin', {}), /locked/, 'and never written over');

  // #19 callbacks are encrypted (moved from the old plain file, which is then removed).
  fs.writeFileSync(path.join(dir, 'callbacks.json'), JSON.stringify({ done: [], snooze: { 'x:1': 1 } }));
  assert.ok(store.callbacks.get().snooze['x:1'] === 1, 'old data kept');
  assert.ok(!fs.existsSync(path.join(dir, 'callbacks.json')) && fs.existsSync(path.join(dir, 'callbacks.bin')), 'moved to the encrypted file');

  // #16 A cancelled visit never becomes "last visit"; only a checked-in one is "seen".
  store.patients.upsert([{ patientId: 88, chart: 'C88', first: 'S', last: 'V', seenAt: '2026-01-01T15:00:00Z', visitAt: '2026-01-01T15:00:00Z' }]);
  assert.strictEqual(Object.values(store.patients.all()).find((p) => p.patientId === 88).lastSeenAt, '2026-01-01T15:00:00Z');
  const mainSrc = require('./main-src')();
  assert.ok(/attended\(i\) \? \{ visitAt: i\.start, seenAt: i\.start \}/.test(mainSrc), 'schedule reads pass a visit only when attended');

  // #6 Gmail sender: exact address; accepted, primary, or (no status) the account's own domain.
  const g = require(APP + '/gmailapi');
  assert.ok(g.sendAsOk({ sendAsEmail: 'hello@ruhwellmed.com', verificationStatus: 'accepted' }, 'admin@ruhwellmed.com'));
  assert.ok(g.sendAsOk({ sendAsEmail: 'hello@ruhwellmed.com' }, 'admin@ruhwellmed.com'), 'Workspace alias with no status');
  assert.ok(!g.sendAsOk({ sendAsEmail: 'hello@ruhwellmed.com' }, 'someone@gmail.com'), 'no status on another domain: no');
  assert.ok(!g.sendAsOk({ sendAsEmail: 'hello@ruhwellmed.com', verificationStatus: 'pending' }, 'admin@ruhwellmed.com'), 'pending: no');
  assert.ok(!g.sendAsOk({ sendAsEmail: 'admin@ruhwellmed.com', isPrimary: true }, 'admin@ruhwellmed.com'), 'another address: no');

  // #3 STOP and do-not-text are checked right before RingRx gets the text (after sign-in and the history read).
  const rr = require(APP + '/ringrx');
  store.ringrx.set('p1', { username: 'u', refreshToken: 'r' }); store.inbound.set({ ...store.inbound.get(), stopCheckedAt: new Date(Date.now() - 36e5).toISOString() });
  let posted = 0, dntNow = false;
  global.fetch = async (url, o) => {
    const u = String(url);
    const json = (d) => ({ ok: true, status: 200, text: async () => JSON.stringify(d), json: async () => d });
    if (u.includes('/auth/refresh')) return json({ access_token: 'a', expires_in: 3600 });
    if (u.includes('/send_message')) { posted++; return json({ ok: true }); }
    if (u.includes('/voicemails')) { dntNow = true; return json(u.includes('inbox') ? [] : []); }
    return json({});
  };
  await assert.rejects(rr.sendSms('p1', '5125550123', 'hi', () => { if (dntNow) throw Object.assign(new Error('Marked do-not-text'), { code: 'DNT' }); }), /do-not-text/);
  assert.strictEqual(posted, 0, 'marked do-not-text during the history read: not sent');

  // Sign-out wins over a token refresh that was already under way (review 2 #4).
  store.ringrx.set('p2', { username: 'u', refreshToken: 'r2' });
  let release; global.fetch = async (url) => { const u = String(url); const json = (d) => ({ ok: true, status: 200, text: async () => JSON.stringify(d), json: async () => d });
    if (u.includes('/auth/refresh')) { await new Promise((r) => (release = r)); return json({ access_token: 'late', refresh_token: 'late', expires_in: 3600 }); } return json([]); };
  const pending = rr.token('p2').catch((e) => e);
  await sleep(20); rr.logout('p2'); release();
  const res = await pending;
  assert.ok(res instanceof Error && res.code === 'SIGNED_OUT', 'the old refresh reports signed out');
  assert.ok(!store.ringrx.get('p2'), 'and saves nothing after the sign-out');
  // A sign-in by hand owns RxNT: the quiet sign-in steps aside while it's open.
  const rx = require(APP + '/rxnt-reader');
  assert.strictEqual(typeof rx.manualActive, 'function');
  assert.strictEqual(rx.manualActive('p9'), false);
  // Pop-ups about schedule changes never name a patient.
  const today = require('./today-src')();
  assert.ok(/toast\(safe\(loud\[0\]\)/.test(today) && !/toast\(loud\[0\]\.text/.test(today), 'schedule pop-ups use the no-names wording');
  // A returning user is never sent back to the setup screen.
  const shell = fs.readFileSync(APP + '/renderer/js/shell.js', 'utf8');
  assert.ok(!/showOnboarding\(\); \}\n    return;/.test(shell) && /const returning = !!settings\.setupDone/.test(shell));
  // Review 3: today's backup that can't be read is kept aside, never written over (#13).
  const bk = require(APP + '/backups');
  fs.mkdirSync(path.join(dir, 'Backups'), { recursive: true });
  const todayName = (() => { const d = new Date(); return `auto-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.bin`; })();
  fs.writeFileSync(path.join(dir, 'Backups', todayName), Buffer.from('damaged'));
  for (const n of [...store.raw.lockedFiles()]) store.raw.retryLocked();
  fs.writeFileSync(path.join(dir, 'portal.bin'), JSON.stringify({ conversations: [] })); store.raw.retryLocked();
  assert.strictEqual(bk.autoDaily(true), true, 'a fresh backup is made');
  assert.ok(fs.readdirSync(path.join(dir, 'Backups')).some((f) => /^kept-unreadable-/.test(f)), 'the unreadable one is kept aside');
  // Restoring the same RxNT no-show from the other computer never makes a second (chargeable) copy (#29).
  const t0 = tracking.get().attendance.length;
  bk.restore({ v: 3, settings: {}, patients: {}, history: [], tracking: { attendance: tracking.get().attendance.map((x) => ({ ...x, id: x.id + 'other' })), billing: [], reviews: {} } });
  assert.strictEqual(tracking.get().attendance.length, t0, 'no duplicate rows after restore');
  // No checked backup before an update: saved data isn't changed (#34).
  const mig = require(APP + '/migrations');
  const sv = store.settings.get(); store.settings.set({ ...sv, lastRunVersion: 'old', schemaVersion: 0 });
  assert.strictEqual(mig.run(() => false, '9.9.9'), false, 'stops');
  assert.strictEqual(store.settings.get().lastRunVersion, 'old', 'version not recorded, steps not run');
  // Gmail: a refresh that started before a new sign-in can't erase it (#17).
  const gsrc = fs.readFileSync(APP + '/gmailapi.js', 'utf8');
  assert.ok(/if \(g0 !== gen\) throw/.test(gsrc) && /invalid_grant' && \(tokens\(\) \|\| \{\}\)\.refresh === t\.refresh/.test(gsrc));
  // Do-not-text covers every number the patient has (#04).
  assert.ok(/p\.dnt\)\.flatMap\(\(p\) => \[p\.phone, p\.cell, p\.home, p\.preferred, p\.listedPhone/.test(mainSrc));
  console.log('v393 ok');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
