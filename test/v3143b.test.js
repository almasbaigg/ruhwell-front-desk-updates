// 3.14.3: from the second ChatGPT review. RxNT reads are shared, never doubled, and one part can't close another's window.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const Module = require('module');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const reads = []; const h = {};
const win = () => ({ isDestroyed: () => false, destroy() {}, webContents: { on() {}, isCrashed: () => false } });
const rxnt = { openReader: win, manualActive: () => false, blockedAuth: () => false, fetchDay: async (_id, date) => { reads.push(date); await wait(25); return { date, items: [] }; } };
const store = { raw: { readSecure: () => ({}), writeSecure() {} }, patients: { all: () => ({}), upsert() {} }, syncState: { get: () => ({}), set() {} } };
const rd = require('../main/reader')({ app: { whenReady: () => Promise.resolve() }, attended: () => false, cxOrMissed: () => false, diag() {}, ipcMain: { handle: (k, f) => { h[k] = f; } }, isMac: false, pid: () => 'p', rxnt, rxntSignedOut() {}, rxtasks: { extras: () => ({}) }, send() {}, setRxntFlag() {}, store, userOut: () => false, ymd, syncStatus: () => ({}), isDozing: () => false, recentMacInput: () => true });
(async () => {
  // The same day asked for by the background and by a click: one read, both get it.
  const [a, b] = await Promise.all([rd.loadDay('2027-01-05', 'low'), rd.loadDay('2027-01-05', 'high')]); assert.ok(a.items && b.items); assert.strictEqual(reads.filter((x) => x === '2027-01-05').length, 1);
  // A click on a day waiting in the slow lane moves it ahead of the others.
  reads.length = 0; const all = ['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'].map((d) => rd.loadDay(d, 'low')); all.push(rd.loadDay('2027-01-09', 'high')); await Promise.all(all);
  assert.deepStrictEqual(reads, ['2027-01-06', '2027-01-09', '2027-01-07', '2027-01-08']);
  // Clicking through days: only the newest read-ahead plan goes on.
  reads.length = 0; const p1 = rd.preload('2027-03-01'); await wait(5); const p2 = rd.preload('2027-04-01'); await Promise.all([p1, p2]); assert.strictEqual(reads.filter((x) => x < '2027-03-15').length, 1, 'the old plan stopped'); assert.strictEqual(reads.filter((x) => x > '2027-03-15').length, 8);
  // Who has the window is known, so a schedule time-out never closes it on Contacts.
  let who = ''; await rd.rxQueue(async () => { who = rd.rx.owner; }); assert.strictEqual(who, ''); assert.ok(/schedule: \(\) => \{ if \(rx\.busy && !\/\^schedule\/\.test\(rx\.owner \|\| ''\)\) return;/.test(R('main/sync.js')));
  // Screens: the fax preview belongs to one fax; notes are saved under the day on screen; a stale day never paints.
  const fx = require('./src-of')('renderer/js/faxes.js'); assert.ok(!/fxView\.bytes = Uint8Array/.test(fx) && /if \(seq !== fxSeq \|\| fxOpen !== id\) return;\n  fxView\.id = id; fxView\.bytes = prev\.bytes/.test(fx) && /fxView\.bytes && fxView\.id === id/.test(fx));
  const pad = R('renderer/js/pad.js'); assert.ok(/ntPending = \{ day: ntShown \|\| ntDay/.test(pad) && /if \(want !== ntShown\) box\.readOnly = true;/.test(pad));
  assert.ok(/if \(seq !== loadDay\.seq\) return;[^\n]*\n  \[history, patients, confirmed\] = base;/.test(R('renderer/js/schedule.js')));
  assert.ok(!/go\('visits'\); loadDay/.test(['schedule', 'shell', 'today'].map((f) => R(`renderer/js/${f}.js`)).join('')), 'one read when a day is opened');
  const dox = R('faxes.js'); assert.ok(/if \(fetching\.has\(f\.id\)/.test(dox) && /fetching\.add\(id\); const win = makeWindow/.test(dox), 'one download per fax at a time');
  console.log('v3143b ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
