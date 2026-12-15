// 3.9.9: review 6 fixes in screens and sign-ins (sending and saved data run in e-sending and e-crypto).
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const data = R('renderer/js/today-data.js'), lanes = R('renderer/js/today-lanes.js'), gm = R('gmailapi.js');
// H3: a backup keeps sends in progress and unfinished immediate texts, restored as "check this one".
assert.ok(/\['scheduled', 'uncertain', 'sending'\]/.test(R('backups.js')) && /sendjournal\.bin/.test(R('backups.js')));
// H4: a Gmail send re-checks hours and sign-in before the retry after a 401; H5: a stale check can't say "connected".
assert.ok(/beforeRetry: recheck/.test(gm) && /if \(opts\.beforeRetry\) opts\.beforeRetry\(\)/.test(gm) && /if \(stale\(\)\) return status\(\);/.test(gm));
// H6, H7: a sign-out closes a visible Doximity or RxNT sign-in and it never reports success.
assert.ok(/signGen\+\+; if \(closeManual\)/.test(R('faxes.js')) && /manualWins\[pid\]/.test(require('./rx-src')()));
// H8: an older Today refresh never replaces the patient list and index.
assert.ok(/if \(seq !== undefined && seq !== \(loadToday\.seq \|\| 0\)\) return null;\r?\n  Object.assign\(last, got\);\r?\n  history = hist;/.test(data));
// H9: read only once shown; a failed load frees the pane.
const tx = R('renderer/js/texts.js'); assert.ok(tx.indexOf('window.api.markSeen(phone)') > tx.indexOf('await window.api.thread(phone)') && /pane\.inert = false; pane\.classList\.remove\('opening'\);[\s\S]{0,200}pane\.innerHTML/.test(tx));
// H10, M1: Wrap Up waits for checks and counts a send to check once.
assert.ok(/!checking\.length/.test(data) && /unsureIn\('texts'\)/.test(data));
// H11: the evening pop-up uses the same Gmail To Do count as Today.
assert.ok(/st\.gmail\.todo != null \? st\.gmail\.todo/.test(R('main/reminders.js')));
// H12: a send to check can't be put off with Later.
assert.ok(/top\.key && !top\.unsure/.test(lanes) && /it\.key && !it\.unsure/.test(lanes) && /i\.unsure \|\| !\(i\.key && snoozed/.test(data));
console.log('v399 OK');
