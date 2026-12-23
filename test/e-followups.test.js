// 3.12 new-account follow-ups: the planner rules and one run of the real module with fakes.
const assert = require('assert');
const FU = require('../main/followups');
const DAY = 864e5, now = Date.parse('2026-12-22T15:00:00');
const p = (o = {}) => ({ key: 'ch:9', chart: '9', first: 'SAM', last: 'Lee', firstSeenAt: new Date(now - 4 * DAY).toISOString(), apptsRead: true, apptDates: [], apptReadAt: now - 1000, ...o });
const K = (o = {}) => ({ booked: false, heard: false, dnt: false, reachable: true, manual: 0, manualAt: 0, ...o });
const d = FU.decide;

// Timing: nothing before day 3; step 1 after; step 2 at two weeks; step 3 at four weeks with a closing date; ready after it.
assert.strictEqual(d(now, p({ firstSeenAt: new Date(now - 2 * DAY).toISOString() }), K()).act, 'none');
assert.strictEqual(d(now, p(), K()).act, 'send'); assert.strictEqual(d(now, p(), K()).n, 1);
const one = { steps: [{ n: 1, at: new Date(now - 1 * DAY).toISOString() }] };
assert.strictEqual(d(now, p(), K(), one).act, 'none', 'step 2 waits for two weeks');
const seen15 = p({ firstSeenAt: new Date(now - 15 * DAY).toISOString() }), one12 = { steps: [{ n: 1, at: new Date(now - 12 * DAY).toISOString() }] };
assert.deepStrictEqual([d(now, seen15, K(), one12).act, d(now, seen15, K(), one12).n], ['send', 2]);
const seen30 = p({ firstSeenAt: new Date(now - 30 * DAY).toISOString() }), two = { steps: [{ n: 1, at: new Date(now - 27 * DAY).toISOString() }, { n: 2, at: new Date(now - 15 * DAY).toISOString() }] };
const r3 = d(now, seen30, K(), two); assert.strictEqual(r3.act, 'send'); assert.strictEqual(r3.n, 3); assert.ok(r3.closeOn > now + 14 * DAY, 'closing date is two weeks or more away');
const three = { steps: [...two.steps, { n: 3, at: new Date(now - 20 * DAY).toISOString() }], closeOn: new Date(now - DAY).toISOString() };
assert.strictEqual(d(now, seen30, K(), three).act, 'ready');
assert.strictEqual(d(now, seen30, K(), { ...three, status: 'ready' }).act, 'none', 'ready is reported once');
// Stops: booked (a visit anywhere, or RxNT lists an appointment), got in touch, STOP, finished states.
assert.strictEqual(d(now, p(), K({ booked: true })).act, 'booked');
assert.strictEqual(d(now, p({ apptDates: ['2027-01-05T10:00:00'] }), K()).act, 'booked');
assert.strictEqual(d(now, p(), K({ heard: true })).act, 'replied');
assert.strictEqual(d(now, p(), K({ dnt: true })).act, 'stopped');
for (const s of ['booked', 'replied', 'stopped', 'closed']) assert.strictEqual(d(now, p(), K(), { status: s }).act, 'none');
// Safety: never by itself unless RxNT's appointment list was just read and is empty.
assert.strictEqual(d(now, p({ apptReadAt: now - 7 * 36e5 }), K()).act, 'check', 'an old read is checked again first');
assert.strictEqual(d(now, p({ apptsRead: false }), K()).act, 'needsOk', "RxNT didn't show an appointment list: Maria decides");
assert.strictEqual(d(now, p({ apptsRead: false }), K(), { approved: true }).act, 'send', 'after her OK it goes');
assert.strictEqual(d(now, p({ apptsRead: false }), K(), { waiting: 1 }).act, 'none', 'waiting for her, nothing repeats');
// Texts she sent herself count as earlier follow-ups.
const m = d(now, seen15, K({ manual: 1, manualAt: now - 12 * DAY }));
assert.deepStrictEqual([m.act, m.n], ['send', 2]);
// Words: warm, short, no reason for the visit; minors go to the parent; STOP on the first one; the date on the last.
const w1 = FU.words(1, p()), w3 = FU.words(3, p(), Date.parse('2027-02-01T17:00:00')), wk = FU.words(1, p({ age: 12 }));
assert.ok(w1.text.startsWith('Hi Sam, this is Ruhwell Med.') && /Reply STOP/.test(w1.text));
assert.ok(/February 1/.test(w3.text) && /always welcome back/.test(w3.text));
assert.ok(wk.text.includes("about Sam's new patient account"));
for (const n of [1, 2, 3]) { const t = FU.words(n, p(), now + 20 * DAY).text; assert.ok(t.length < 320, `text ${n} is short`); assert.ok(!/psych|therap|medic|mental/i.test(t), 'nothing about why they reached out'); }

// One run of the real module: queues through the outbox (once), on the sending computer only, pop-ups without names.
const files = {}, added = [], pops = [];
const pats = { 'ch:9': p({ phone: '5125550100', firstSeenAt: new Date(Date.now() - 4 * DAY).toISOString(), apptReadAt: Date.now() - 1000 }),
  'ch:8': p({ key: 'ch:8', chart: '8', first: 'Old', phone: '5125550101', firstSeenAt: new Date(Date.now() - 4 * DAY).toISOString(), lastVisit: '2026-12-20T10:00:00', apptReadAt: Date.now() - 1000 }),
  'ch:7': p({ key: 'ch:7', chart: '7', first: 'Pat', phone: '5125550102', firstSeenAt: new Date(Date.now() - 5 * DAY).toISOString(), apptsRead: false, apptReadAt: Date.now() - 1000 }) };
let sender = true;
const store = { settings: { get: () => ({}) }, patients: { all: () => pats, update: (k, f) => Object.assign(pats[k], f) }, ringrxHistory: { get: () => ({ items: [] }) }, calls: { get: () => ({ items: [] }) },
  raw: { readSecure: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f), writeSecure: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); }, lockedFiles: () => [] } };
const outbox = { add: (it) => { if (!added.some((x) => x.id === it.id)) added.push(it); return it; }, list: () => added.map((x) => ({ id: x.id, status: 'scheduled' })) };
const mod = FU({ store, outbox, notify: (t, b) => pops.push(t + ' ' + b), send() {}, diag() {}, sendsScheduledTexts: () => sender, dayCache: {}, showWindow() {} });
(async () => {
  sender = false; await mod.tick(); assert.strictEqual(added.length, 0, 'not on the computer that doesn\'t send texts');
  sender = true; await mod.tick(); await mod.tick();
  assert.deepStrictEqual(added.map((x) => x.id), ['fu-ch:9-1'], 'only the new account, only once; the seen patient is left alone');
  assert.strictEqual(added[0].kind, 'text'); assert.strictEqual(added[0].payload.items[0].key, 'ch:9');
  assert.strictEqual(files['followups.bin'].people['ch:8'].status, 'booked');
  assert.strictEqual(files['followups.bin'].people['ch:7'].status, 'waiting');
  assert.ok(pops.length === 1 && !/Pat|Sam|Lee/.test(pops[0]), 'one pop-up, no names');
  const rep = mod.report(); assert.ok(rep.rows.find((r) => r.key === 'ch:9').steps[0].state === 'scheduled');
  console.log('e-followups OK');
})().catch((e) => { console.error(e); process.exit(1); });
