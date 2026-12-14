// Phase E (3.9.4): pop-up reminders run for real (main/reminders.js). Pop-ups never carry a patient's name,
// fire once, and skip cancelled visits.
const assert = require('assert');
const { ymd } = require('../shared');
const timers = []; const realSI = global.setInterval; global.setInterval = (f) => { timers.push(f); return 0; };
const setup = require('../main/reminders');
const NAMES = ['Zelda', 'Quixote', 'Ophelia', 'Marchbanks'];
const now = Date.now(), at = (min) => new Date(now + min * 60000).toISOString(), today = ymd(new Date()), hm = (d) => d.toTimeString().slice(0, 5);
const visits = [
  { appointmentId: 'a1', first: 'Zelda', last: 'Quixote', start: at(-20), end: at(10), statusText: 'Check-In Completed', visitType: 'Follow up' },
  { appointmentId: 'a2', first: 'Ophelia', last: 'Marchbanks', start: at(4), end: at(34), statusText: 'Confirmed', visitType: 'New patient' },
  { appointmentId: 'a3', first: 'Zelda', last: 'Marchbanks', start: at(-31), end: at(-1), statusText: 'Booked' },
  { appointmentId: 'a4', first: 'Ophelia', last: 'Quixote', start: at(-31), end: at(-1), statusText: 'Canceled' },
];
const pops = [], events = [];
const settings = { summary: { on: true, time: '00:00' }, nudge: { on: true, time: '00:00' }, rxntConnected: { acct: true },
  alertPrefs: { nudge: { desk: true }, soon: { desk: true, minutes: 4 } }, sync: { busyEnd: hm(new Date()) } };
setup({ addDays: (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return ymd(x); }, dayCache: { [today]: { items: visits } },
  loadDay: async () => ({ items: visits }), notify: (t, b) => pops.push(t + ' | ' + b), openRxntIn() {}, pid: () => 'acct',
  rxtasks: { list: () => ({ counts: { unsigned: 2, labs: 1 } }), status: () => ({ count: 3 }) }, send() {}, showWindow() {},
  store: { settings: { get: () => settings } }, syncStatus: () => ({ needs: { texts: 1, calls: 0 } }),
  watcher: { alerts: () => [{ kind: 'new', at: at(-60) }], addEvents: (e) => events.push(...e) }, ymd });
global.setInterval = realSI;
assert.strictEqual(timers.length, 4);
(async () => {
  for (let k = 0; k < 2; k++) { settings.sync.busyEnd = hm(new Date()); await timers[0](); timers[1](); timers[2](); timers[3](); await new Promise((r) => setTimeout(r, 20)); }
  const titles = pops.map((p) => p.split(' | ')[0]);
  // Charting nudge for the visit that just ended, never for the cancelled one; wrap-up before the next visit; each once.
  assert.strictEqual(titles.filter((t) => t === 'Chart this visit?').length, 1, pops.join('\n'));
  assert.strictEqual(titles.filter((t) => t === 'Wrap up').length, 1, pops.join('\n'));
  if (new Date().getHours() < 23) { assert.strictEqual(titles.filter((t) => t === 'Good morning').length, 1); assert.strictEqual(titles.filter((t) => t === "Tomorrow's reminders").length, 1); }
  const wd = new Date().getDay(); if (wd >= 1 && wd <= 5 && pops.length) assert.strictEqual(titles.filter((t) => t === 'Before you go').length, 1);
  // No names, in any pop-up.
  for (const p of pops) for (const n of NAMES) assert.ok(!p.includes(n), 'name in pop-up: ' + p);
  // The "starts soon" heads-up goes to the in-app list (which may show the name), once.
  assert.strictEqual(events.filter((e) => e.kind === 'soon').length, 1);
  console.log('e-reminders ok');
})().catch((e) => { console.error(e); process.exit(1); });
