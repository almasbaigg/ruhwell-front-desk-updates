// Phase E (3.9.4): the text sender, run for real (main/sending.js) with fake RingRx, store and outbox.
// Checks what it does, not how the code is written.
const assert = require('assert'), path = require('path');
const setup = require('../main/sending'), textSender = require('../outbox-text'), changes = require('../changes');

function rig(o = {}) {
  const handlers = {}, sent = [], logs = [], added = [], ready = [];
  const patients = o.patients || {}, inbound = { optOut: { ...(o.optOut || {}) } };
  let locked = o.locked || [];
  const ringrx = { sendSms: async (id, phone, msg, before) => {
    if (o.duringSend) o.duringSend({ inbound, patients });
    if (o.hang) { before(); return new Promise(() => {}); }   // the app "dies" while RingRx has it
    if (o.retryOnce && !ringrx.retried) { ringrx.retried = true; throw Object.assign(new Error('retry'), { code: 'RETRY' }); }
    if (before) before(); if (o.unsure) throw Object.assign(new Error("Couldn't confirm"), { code: 'UNCERTAIN' }); sent.push(phone); return { ok: true };
  } };
  const outbox = { allowed: () => !o.afterHours, nextAllowed: () => new Date(Date.now() + 3600e3), pending: () => 0,
    add: (it) => { const x = { ...it, id: 'ob1', sendAt: it.sendAt }; added.push(x); return x; }, addUncertain: (it) => { added.push({ ...it, status: 'uncertain' }); return it; }, list: () => added, start: (cfg) => { rig.cfg = cfg; }, tick: async () => {} };
  const store = { patients: { all: () => patients }, inbound: { get: () => inbound },
    raw: { lockedFiles: () => locked, readSecure: (f, d) => (o.disk && f in o.disk ? JSON.parse(o.disk[f]) : d), writeSecure: (f, v) => { if (o.journalFails && f === 'sendjournal.bin') throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); if (o.disk) o.disk[f] = JSON.stringify(v); } }, log: { add: (x) => { if (o.logFails) throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); logs.push(x); } } };
  const $ = { activity: { add() {} }, app: { whenReady: () => ({ then: (f) => ready.push(f) }) }, changes, comms: { bust() {} }, diag() {}, gapi: o.gapi || {},
    ipcMain: { handle: (c, f) => { handlers[c] = f; } }, outbox, packet: o.packet || (() => ({})), pid: () => 'acct', powerMonitor: { on() {} }, ringrx,
    savedLoad: o.savedLoad || (() => ({})), send() {}, sendOps: new Map(), sendsScheduledTexts: () => o.sender !== false, store, syncStatus: () => ({}), textSender,
    watcher: { alerts: () => [], handle() {} } };
  setup($); ready.forEach((f) => f());
  const ev = { sender: { send() {} } };
  return { add: (item) => handlers['outbox:add']({}, item), batch: (items, opId) => handlers['send:batch'](ev, items, opId, {}), sent, logs, added, inbound, cfg: () => rig.cfg, lock: (l) => { locked = l; } };
}
const it1 = (phone, extra) => ({ phone, message: 'Hi', name: 'P', ...extra });

(async () => {
  // Plain send works and is written to history.
  { const r = rig(); const res = await r.batch([it1('5125550101')]); assert.ok(res[0].ok); assert.deepStrictEqual(r.sent, ['5125550101']); assert.strictEqual(r.logs.length, 1); }
  // Do-not-text blocks every number the patient has, not just the main one.
  { const r = rig({ patients: { a: { dnt: true, phone: '5125550100', home: '(512) 555-0199' } } });
    const res = await r.batch([it1('+1 512-555-0199')]); assert.strictEqual(res[0].code, 'DNT'); assert.strictEqual(r.sent.length, 0); }
  // A number that replied STOP is never texted.
  { const r = rig({ optOut: { '5125550102': 1 } }); const res = await r.batch([it1('5125550102')]); assert.strictEqual(res[0].code, 'DNT'); assert.strictEqual(r.sent.length, 0); }
  // A STOP that arrives while the text is on its way (before RingRx gets it) still stops it.
  { const r = rig({ duringSend: ({ inbound }) => { inbound.optOut['5125550103'] = 1; } });
    const res = await r.batch([it1('5125550103')]); assert.strictEqual(res[0].ok, false); assert.strictEqual(r.sent.length, 0); }
  // A retry is checked again too.
  { const r = rig({ retryOnce: true, duringSend: ({ inbound }) => { inbound.optOut['5125550104'] = 1; } });
    const res = await r.batch([it1('5125550104')]); assert.strictEqual(res[0].ok, false); assert.strictEqual(r.sent.length, 0); }
  // Locked saved data: nothing sent, and the batch stops there.
  { const r = rig({ locked: ['patients.bin'] }); const res = await r.batch([it1('5125550105'), it1('5125550106')]);
    assert.strictEqual(res.length, 1); assert.strictEqual(res[0].code, 'LOCKED'); assert.strictEqual(r.sent.length, 0); }
  // A history write that fails never turns a sent text into a failed one.
  { const r = rig({ logFails: true }); const res = await r.batch([it1('5125550107')]); assert.ok(res[0].ok && res[0].historyNotSaved); }
  // After sending hours: held for the morning on the sending computer…
  { const r = rig({ afterHours: true }); const res = await r.batch([it1('5125550108')]);
    assert.strictEqual(r.sent.length, 0); assert.strictEqual(r.added.length, 1); assert.ok(/^Will send/.test(res[0].error)); }
  // …and on the other computer it says so instead of queueing.
  { const r = rig({ afterHours: true, sender: false }); const res = await r.batch([it1('5125550109')]);
    assert.strictEqual(r.added.length, 0); assert.ok(/Maria's Mac/.test(res[0].error)); }
  // The same request twice (double click) sends once.
  { const r = rig(); await Promise.all([r.batch([it1('5125550110')], 'op1'), r.batch([it1('5125550110')], 'op1')]); assert.strictEqual(r.sent.length, 1); }
  // Scheduled texts: the other computer never sends them; a number no longer on the patient's contact is held.
  { const r = rig({ sender: false }); assert.strictEqual(r.cfg().canSend('text'), false); assert.strictEqual(r.cfg().canSend('email'), true); }
  { const r = rig({ patients: { a: { phone: '5125550111' } } });
    const out = await r.cfg().senders.text({ items: [it1('5125550199', { key: 'a' })] }, { id: 'q1' }).catch((e) => e);
    assert.strictEqual(r.sent.length, 0, 'changed number must not be texted'); assert.ok(out);
    const ok = rig({ patients: { a: { phone: '5125550111' } } }); await ok.cfg().senders.text({ items: [it1('5125550111', { key: 'a' })] }, { id: 'q2' }).catch(() => {});
    assert.deepStrictEqual(ok.sent, ['5125550111']); }
  // Scheduled email: a saved file that can't be opened, or a changed welcome packet, means nothing is sent.
  { const mails = []; const gapi = { send: async (m) => { mails.push(m); return { id: 'm1' }; } };
    const r = rig({ gapi, savedLoad: (f) => (f === 'gone' ? null : { name: f }), packet: () => ({ b64: 'NEW' }) });
    const e = r.cfg().senders.email;
    assert.strictEqual((await e({ to: 'p@x.com', savedFiles: ['ok', 'gone'] })).code, 'ATTACH');
    assert.strictEqual((await e({ to: 'p@x.com', packet: true, packetHash: 'old-hash' })).code, 'ATTACH');
    assert.strictEqual(mails.length, 0);
    const ok = await e({ to: 'p@x.com', savedFiles: ['ok'], subject: 's' }); assert.ok(ok.ok); assert.strictEqual(mails[0].files.length, 1); }
  // Gmail failure is reported, not retried here.
  { const r = rig({ gapi: { send: async () => { throw Object.assign(new Error('no'), { code: 'SEND_AS' }); } } });
    assert.strictEqual((await r.cfg().senders.email({ to: 'p@x.com' })).code, 'SEND_AS'); }
  // Patient email only from hello@: Gmail must list it as accepted, primary, or (no status) on the same domain.
  { const Module = require('module'), orig = Module._load; Module._load = function (q, ...a) { return q === 'electron' ? { app: { getPath: () => require('os').tmpdir() }, safeStorage: { isEncryptionAvailable: () => false }, shell: {} } : orig.call(this, q, ...a); };
    const { sendAsOk } = require('../gmailapi'); Module._load = orig;
    const H = (x) => ({ sendAsEmail: 'hello@ruhwellmed.com', ...x });
    assert.ok(sendAsOk(H({ verificationStatus: 'accepted' }), 'admin@ruhwellmed.com'));
    assert.ok(sendAsOk(H({ isPrimary: true }), 'hello@ruhwellmed.com'));
    assert.ok(sendAsOk(H({}), 'admin@ruhwellmed.com'));
    assert.ok(!sendAsOk(H({ verificationStatus: 'pending' }), 'admin@ruhwellmed.com'));
    assert.ok(!sendAsOk(H({}), 'someone@gmail.com'));
    assert.ok(!sendAsOk({ sendAsEmail: 'hello@other.com', verificationStatus: 'accepted' }, 'admin@ruhwellmed.com')); }
  // C4: the same text to the same number twice in one batch goes once.
  { const r = rig(); const res = await r.batch([it1('5125550120'), it1('5125550120')]); assert.deepStrictEqual(r.sent, ['5125550120']); assert.strictEqual(res[1].code, 'DUPLICATE'); }
  // C5: a scheduled text whose patient record is gone is held, unless exactly one patient owns the number.
  { const r = rig({ patients: {} }); await r.cfg().senders.text({ items: [it1('5125550130', { key: 'gone' })] }, { id: 'q3' }).catch(() => {}); assert.strictEqual(r.sent.length, 0, 'missing patient: held'); }
  { const r = rig({ patients: { 'ch:C7': { chart: 'C7', phone: '5125550131' } } }); await r.cfg().senders.text({ items: [it1('5125550131', { key: 'rx:old' })] }, { id: 'q4' }).catch(() => {}); assert.strictEqual(r.sent.length, 0, 'a different patient now on that number: held (3.9.7)'); }
  { const r = rig({ patients: { 'ch:C8': { chart: 'C8', phone: '5125550132' } } }); await r.cfg().senders.text({ items: [it1('5125550132', { key: 'ch:C8-old' })] }, { id: 'q5' }).catch(() => {}); assert.strictEqual(r.sent.length, 0, 'different chart: held'); }
  { const r = rig({ patients: { 'rx:9': { chart: 'C9', patientId: '9', phone: '5125550133' } } }); await r.cfg().senders.text({ items: [it1('5125550133', { key: 'ch:C9' })] }, { id: 'q6' }).catch(() => {}); assert.deepStrictEqual(r.sent, ['5125550133'], 'same chart under a new key: sends'); }
  // C3 (3.9.7): twins are removed before a scheduled batch is saved, so no retry can send one again.
  { const r = rig(); await r.add({ kind: 'text', label: 't', to: 'x', sendAt: new Date(Date.now() + 864e5).toISOString(), payload: { items: [it1('5125550140'), it1('+1 (512) 555-0140'), it1('5125550141')] } });
    assert.strictEqual(r.added[0].payload.items.length, 2); assert.ok(r.added[0].payload.items.every((x) => x.rid)); }
  // 3.9.8: an immediate text that was going when the app closed shows as "Check this one" at the next start, never re-sent.
  { const disk = {}; const r = rig({ disk, hang: true }); r.batch([it1('5125550150', { name: 'P' })], 'opJ'); await new Promise((x) => setTimeout(x, 30));
    const j = JSON.parse(disk['sendjournal.bin']); assert.strictEqual(Object.values(j.ops)[0].items[0].state, 'sending');
    const r2 = rig({ disk });   // next start
    assert.strictEqual(r2.added.length, 1); assert.strictEqual(r2.added[0].status, 'uncertain'); assert.strictEqual(r2.sent.length, 0);
    assert.deepStrictEqual(JSON.parse(disk['sendjournal.bin']).ops, {}); }
  // 3.9.9 (review 6): the note can't be saved before sending: nothing goes, and the batch stops.
  { const r = rig({ disk: {}, journalFails: true }); const res = await r.batch([it1('5125550160'), it1('5125550161')]); assert.strictEqual(r.sent.length, 0); assert.strictEqual(res[0].code, 'JOURNAL'); assert.strictEqual(res.length, 1); }
  // A "not sure" immediate text is kept in the outbox to check, and only then leaves the journal.
  { const disk = {}; const r = rig({ disk, unsure: true }); const res = await r.batch([it1('5125550170', { name: 'Q' })], 'opU');
    assert.strictEqual(res[0].code, 'UNCERTAIN'); assert.ok(r.added.some((x) => /^jr-/.test(x.id) && x.status === 'uncertain')); assert.deepStrictEqual(JSON.parse(disk['sendjournal.bin']).ops, {}); }
  // The app closed between recipients: the one going is "not sure", the ones never reached are listed as not sent.
  { const disk = { 'sendjournal.bin': JSON.stringify({ ops: { opW: { items: [{ phone: '1', name: 'A', state: 'sent' }, { phone: '2', name: 'B', state: 'sending' }, { phone: '3', name: 'C', state: 'waiting' }] } } }) };
    const r = rig({ disk }); assert.ok(r.added.some((x) => x.id === 'jr-opW')); assert.ok(r.added.some((x) => x.id === 'jw-opW' && x.payload.items[0].phone === '3')); assert.strictEqual(r.sent.length, 0); }
  console.log('e-sending ok'); process.exit(0);   // the double-click guard keeps a 10-minute timer
})().catch((e) => { console.error(e); process.exit(1); });
