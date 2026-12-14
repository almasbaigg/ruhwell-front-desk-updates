// 3.8.0: feedback for every action, activity pill, Later tabs, heartbeat, layout.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const pre = read('preload.js'), fb = read('renderer/js/feedback.js'), html = read('renderer/index.html'), core = read('renderer/js/core.js'), main = require('./main-src')();

// Every bridge call that changes something reports start and end (so the pressed button, the pill and a card show it).
const names = [...pre.matchAll(/^  (\w+): \(/gm)].map((m) => m[1]);
const READS = new RegExp(pre.match(/const READS = \/(.+)\/;/)[1]);
const actions = names.filter((n) => !READS.test(n));
for (const must of ['sendBatch', 'portalSend', 'faxFile', 'markDone', 'emailArchive', 'outboxAdd', 'backupNow', 'ghReport', 'setSettings', 'snooze', 'checklistAdd', 'rxntSignIn', 'emailSpam', 'faxMark', 'timerStart'])
  assert.ok(actions.includes(must), `${must} gives feedback`);
for (const read of ['portalList', 'emailList', 'syncStatus', 'usage', 'faxPdf', 'getSettings', 'onSync']) assert.ok(!actions.includes(read), `${read} is a read, no feedback`);
assert.ok(/contextBridge\.exposeInMainWorld\('api', wrapped\)/.test(pre), 'the wrapped bridge is the one exposed');
assert.ok(!/detail: JSON\.stringify\(\{[^}]*\ba\b/.test(pre), 'never passes call arguments to the page');
// The pressed button: locked while it works, then says what happened; failures always get a card.
assert.ok(/b\.disabled = true/.test(fb) && /fb-ok/.test(fb) && /fb-bad/.test(fb) && /· Try again/.test(fb));
assert.ok(/ok === false && FB\.badAt < op\.t0\) fbCard/.test(fb), 'failure card unless the screen already said why');
assert.ok(/fbCard\(String\(msg\)/.test(core), 'every toast is a card under the pill');
// The activity pill replaces the sidebar status + Sync Now.
assert.ok(/id="act-pill"/.test(html) && /id="status-line"/.test(html.slice(html.indexOf('act-pill'), html.indexOf('act-pill') + 700)), 'sync status lives in the pill');
assert.ok(!/side-sync-row/.test(html) && !/new-split/.test(html), 'sidebar: no sync row, no New Text / New Email');
// Later tab in each section.
for (const f of ['tx-filter', 'pm-filter', 'em-filter', 'ca-filter', 'fx-filter', 'rx-filter']) assert.ok(new RegExp(`id="${f}"[^]*?data-f="later"`).test(html), `${f} has Later`);
// Heartbeat + background attention.
assert.ok(/function heartbeat/.test(fb) && /function attention/.test(main) && /dock\.bounce\('informational'\)/.test(main) && /flashFrame\(true\)/.test(main));
// Today: inbox lanes on top (no RxNT), RxNT Tasks in the bottom row.
assert.ok(/const LANES = LANES_ALL\.filter\(\(L\) => L\.k !== 'rxnt'\)/.test(read('renderer/js/today.js')) && /class="panel pad rxpanel"/.test(html));
console.log('v380 ok');
