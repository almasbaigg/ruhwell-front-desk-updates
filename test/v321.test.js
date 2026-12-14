// 3.2.1: saved data carries forward across builds; Activity Log, Settings and other fixes.
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), Module = require('module');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');

// --- Data carry-forward: an old version's data folder, opened by this build, keeps everything ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd-'));
const fake = { app: { getPath: () => tmp, getVersion: () => '9.9.9' }, safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('X' + s), decryptString: (b) => String(b).slice(1) } };
const load0 = Module._load; Module._load = function (req, ...a) { return req === 'electron' ? fake : load0.call(this, req, ...a); };
const store = require(path.join(APP, 'store.js'));
// An older install: schema 3, its own templates and choices.
const mine = { id: 'my-own', name: 'My own template', text: 'Hi {first}', audience: 'any' };
store.settings.set({ ...store.settings.get(), schemaVersion: 3, templates: [mine], userName: 'Maria', signature: '- Ruhwell Med', alertPrefs: { reply: { desk: true, text: true } } });
store.patients.upsert([{ first: 'Test', last: 'Person', phone: '5125550100' }]);
const before = { settings: store.settings.get(), patients: Object.keys(store.patients.all()).length };
let backedUp = 0;
require(path.join(APP, 'migrations.js')).run(() => { backedUp++; }, '3.2.1');
const after = store.settings.get();
assert.strictEqual(backedUp, 1, 'a backup is made before upgrading saved data');
assert.ok(after.templates.find((t) => t.id === 'my-own'), 'own templates kept');
for (const id of ['missed-call', 'voicemail-text', 'referral-outreach', 'waiting-room']) assert.ok(after.templates.find((t) => t.id === id), 'ready-made added: ' + id);
assert.strictEqual(after.userName, 'Maria'); assert.strictEqual(after.signature, '- Ruhwell Med');
assert.ok(after.alertPrefs.reply.text, 'alert choices kept');
assert.strictEqual(Object.keys(store.patients.all()).length, before.patients, 'patients kept');
for (const k of Object.keys(before.settings)) assert.ok(k in after, 'setting not dropped: ' + k);
// Running again (next start) changes nothing and makes no second backup.
require(path.join(APP, 'migrations.js')).run(() => { backedUp++; }, '3.2.1');
assert.strictEqual(backedUp, 1);
Module._load = load0;

// --- Source checks ---
const main = require('./main-src')(), html = read('renderer/index.html'), hist = read('renderer/js/history.js'), settings = read('renderer/js/settings.js'), gm = read('gmailapi.js'), today = read('renderer/js/today.js');
assert.ok(/<span class="nl">Activity Log<\/span>/.test(html) && !/id="s-activity"/.test(html), 'Activity Log in the sidebar, not in Settings');
assert.ok(/hiSys/.test(hist) && /hiGroupRows/.test(hist), 'app activity hidden by default, repeats grouped');
assert.ok(/Date\.parse\(b\.at\)/.test(main), 'newest first by real time');
assert.ok(html.indexOf('data-view="calls"') < html.indexOf('data-view="texts"'), 'Calls above Texts');
assert.ok(/id="report-btn"/.test(html) && /diag:gh:report/.test(main) && /function scrubNote/.test(main), 'Report a Problem, names scrubbed');
assert.ok(/status === 429/.test(gm) && /metaCache/.test(gm), 'Gmail limit handled');
assert.ok(/function paintNext/.test(today) && /function paintLanes/.test(today), 'Today has Next up and lanes (3.3)');
assert.ok(!/class="icon-btn tpl-open"/.test(html), 'no settings button on Texts/Emails');
assert.ok(/id="tx-range"><option value="7" selected/.test(html) && /id="ca-range"><option value="7" selected/.test(html), '7 days by default');
console.log('v321 ok');
