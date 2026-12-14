// 3.9.6: fixes from the 4th review (ChatGPT, Dec 14), tested by what they do: real store/outbox/ringrx/backups in a
// temp folder, fake providers.
const Module = require('module'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd396-'));
const fake = { app: { getPath: () => dir, isPackaged: false, getVersion: () => 'test' }, safeStorage: { isEncryptionAvailable: () => false }, shell: {}, BrowserWindow: function () {}, session: { fromPartition: () => ({}) }, net: { isOnline: () => true } };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fake : orig.call(this, r, ...a); };
const APP = path.join(__dirname, '..');
const store = require(APP + '/store'), outbox = require(APP + '/outbox'), rr = require(APP + '/ringrx');
const FILE_OB = 'outbox.bin';
const json = (d, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(d), json: async () => d });

(async () => {
  // C1: the STOP check must actually happen. If RingRx's inbox can't be read, nothing is sent.
  store.ringrx.set('p1', { username: 'u', refreshToken: 'r' });
  let posted = 0;
  global.fetch = async (url) => { const u = String(url);
    if (u.includes('/auth/refresh')) return json({ access_token: 'a', expires_in: 3600 });
    if (u.includes('/send_message')) { posted++; return json({ ok: true }); }
    if (u.includes('/voicemails') && u.includes('inbox')) return json({ error: 'down' }, 500);
    return json([]); };
  await assert.rejects(rr.sendSms('p1', '5125550123', 'hi'), (e) => e.code === 'NO_STOP_CHECK');
  assert.strictEqual(posted, 0, 'no inbox read, no send');
  // 3.9.9: replies checked 3 days ago (the Mac was asleep since): the check reaches back that far.
  store.inbound.set({ ...store.inbound.get(), stopCheckedAt: new Date(Date.now() - 3 * 864e5).toISOString() });
  // C2: a STOP from two days ago (Mac asleep, never processed) is found: the check reaches back past 10 minutes.
  const twoDays = new Date(Date.now() - 2 * 864e5).toISOString();
  let since = null;
  global.fetch = async (url) => { const u = String(url);
    if (u.includes('/send_message')) { posted++; return json({ ok: true }); }
    if (u.includes('/voicemails') && u.includes('inbox')) { since = new URL(u).searchParams.get('since'); return json(Date.parse(since) <= Date.parse(twoDays) ? [{ id: 1, caller: '+15125550123', message: 'STOP', created_at: twoDays, message_type: 'sms' }] : []); }
    return json([]); };
  await assert.rejects(rr.sendSms('p1', '5125550123', 'hi'), (e) => e.code === 'DNT');
  assert.strictEqual(posted, 0, 'old unprocessed STOP: not sent');
  // 3.9.7: a STOP that arrives during the history read is caught (the STOP check is the last read before sending),
  // and "STOP!!" counts the same as "STOP".
  { let reads = 0; global.fetch = async (url) => { const u = String(url);
      if (u.includes('/send_message')) { posted++; return json({ ok: true }); }
      if (u.includes('/voicemails') && u.includes('inbox')) { reads++; return json(reads > 1 ? [{ id: 9, caller: '5125550123', message: 'STOP!!', created_at: new Date().toISOString() }] : []); }
      return json([]); };
    await assert.rejects(rr.sendSms('p1', '5125550123', 'hi'), (e) => e.code === 'DNT'); assert.strictEqual(posted, 0); }
  // H1: signed out while the history was being read: not sent.
  let hold; global.fetch = async (url) => { const u = String(url);
    if (u.includes('/send_message')) { posted++; return json({ ok: true }); }
    if (u.includes('/voicemails') && u.includes('inbox')) { await new Promise((r) => (hold = r)); return json([]); }
    return json([]); };
  const p = rr.sendSms('p1', '5125550123', 'hi').catch((e) => e);
  await new Promise((r) => setTimeout(r, 30)); rr.logout('p1'); hold();
  const e1 = await p; assert.ok(e1 instanceof Error && e1.code === 'SIGNED_OUT', 'signed out mid-send: ' + (e1 && e1.code)); assert.strictEqual(posted, 0);

  // C7: "send now anyway" is for that moment only; an automatic retry follows sending hours again.
  let calls = 0;
  outbox.start({ senders: { text: async () => { calls++; return { ok: false, code: 'SIGNED_OUT', error: 'signed out' }; } }, onChange() {} });
  const it = outbox.add({ kind: 'text', label: 't', to: 'x', payload: { items: [{ phone: '5125550123', message: 'a' }] }, respectQuiet: false });
  await outbox.tick();
  const after = outbox.get(it.id);
  assert.strictEqual(after.status, 'scheduled'); assert.strictEqual(after.respectQuiet, true, 'retry respects sending hours');
  // M3: counts what's still to go, not rows already sent.
  const it2 = outbox.add({ kind: 'text', label: 't', to: 'x', sendAt: new Date(Date.now() + 864e5).toISOString(), payload: { items: [{ phone: '1', message: 'a', sentAt: 'x' }, { phone: '2', message: 'b', uncertainAt: 'x' }, { phone: '3', message: 'c' }] } });
  assert.strictEqual(outbox.pending('text') >= 1 && outbox.list().find((x) => x.id === it2.id) && outbox.pending('text'), outbox.pending('text'));
  const before = outbox.pending('text'); outbox.cancel(it2.id); assert.strictEqual(before - outbox.pending('text'), 1, 'a batch with 1 left counts 1');
  // H7: a "sending" item nobody is working on (its result couldn't be saved) becomes "not sure" on the next tick, never re-sent.
  const it3 = outbox.add({ kind: 'email', label: 'e', to: 'x', sendAt: new Date(Date.now() + 864e5).toISOString(), payload: {} });
  { const raw = store.raw.readSecure(FILE_OB, { items: [] }); raw.items.find((x) => x.id === it3.id).status = 'sending'; store.raw.writeSecure(FILE_OB, raw); }
  await outbox.tick();
  assert.strictEqual(outbox.get(it3.id).status, 'uncertain');

  // C6 + H6: a backup keeps a do-not-text even over a local dnt:false, and never brings another computer's settings.
  store.patients.upsert([{ chart: 'C1', first: 'A', last: 'B', phone: '5125550101', dnt: false }]);
  store.settings.set({ ...store.settings.get(), sendsScheduledTexts: false, userName: 'Almas' });
  const key = Object.keys(store.patients.all())[0];
  const backups = require(APP + '/backups');
  backups.restore({ v: 3, settings: { sendsScheduledTexts: true, userName: 'Maria', quietHours: { start: 9, end: 17, days: [1, 2, 3, 4, 5] } }, patients: { [key]: { chart: 'C1', dnt: true, dntAt: '2026-12-01' } } });
  assert.strictEqual(store.patients.all()[key].dnt, true, 'do-not-text from the backup survives');
  const s = store.settings.get();
  assert.strictEqual(s.sendsScheduledTexts, false, 'this computer still does not send scheduled texts');
  assert.strictEqual(s.userName, 'Almas', 'who uses this computer is kept');
  assert.strictEqual(s.quietHours.start, 9, 'shared settings do come back');

  // H15: settings that exist but can't be read hold scheduled sending (and the damaged file is kept aside).
  // 3.9.7: with a last-good copy, damaged settings read from it (no defaults); without one, nothing but a save by the
  // person can write over them, and scheduled sending waits.
  fs.writeFileSync(store.raw.file('settings.json'), '{ broken');
  assert.strictEqual(store.settings.get().quietHours.start, 9, 'damaged: the last good copy is used'); assert.ok(!store.settings.broken());
  fs.writeFileSync(store.raw.file('settings.json'), '[1,2]'); fs.unlinkSync(store.raw.file('settings.good.json'));
  store.settings.get(); assert.ok(store.settings.broken(), 'valid JSON that is not settings counts as damaged');
  assert.strictEqual(store.settings.set({ lastVersion: 'x' }), false, 'bookkeeping cannot save defaults over it');
  assert.ok(fs.readdirSync(path.dirname(store.raw.file('settings.json'))).some((f) => /settings\.json\.unreadable-/.test(f)));
  let sent4 = 0; outbox.start({ senders: { email: async () => { sent4++; return { ok: true }; } }, onChange() {} });
  outbox.add({ kind: 'email', label: 'e', to: 'x', payload: {}, respectQuiet: false }); await outbox.tick();
  assert.strictEqual(sent4, 0, 'nothing scheduled goes while settings are unreadable');
  fs.writeFileSync(store.raw.file('settings.json'), JSON.stringify(s)); store.settings.get(); assert.ok(!store.settings.broken());

  // 3.9.8: backups carry what's waiting in the outbox (back as "check this one", never sent by itself), templates and saved files.
  { const backups = require(APP + '/backups');
    const snap = { v: 3, settings: {}, patients: {}, outbox: [{ id: 'bk1', kind: 'text', status: 'scheduled', label: 'x', to: 'y', payload: { items: [] }, sendAt: new Date().toISOString() }],
      emailTemplates: [{ id: 'tpl-x', name: 'From backup', subject: 's', html: 'h' }], savedFiles: [{ id: 'f1', name: 'a.pdf', size: 3, mime: 'application/pdf', b64: 'QUJD' }] };
    backups.restore(snap);
    const got = outbox.get('bk1'); assert.ok(got && got.status === 'uncertain' && /Restored from a backup/.test(got.error));
    assert.ok(store.emailTemplates.get().some((t) => t.id === 'tpl-x'));
    assert.ok((store.raw.readSecure('saved-files.bin', []) || []).some((m) => m.id === 'f1') && store.raw.readSecure('savedfile-f1.bin', null) === 'QUJD');
    const snap2 = backups.snapshot ? backups.snapshot() : null; if (snap2) assert.ok(Array.isArray(snap2.outbox) && Array.isArray(snap2.savedFiles)); }
  console.log('e-review4 ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
