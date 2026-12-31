// 3.9.8: Today, Schedule, Contacts, Texts and the timer (screen code; the main-process parts run in e-sending / e-faxes / e-review4).
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const today = R('renderer/js/today.js'), data = R('renderer/js/today-data.js'), lanes = R('renderer/js/today-lanes.js'), core = R('renderer/js/core.js');
// Visit briefings use only sure matches: a shared number or a shared name adds nothing.
assert.ok(/phoneN: \{\}, nameN: \{\}/.test(core) && /idx\.phoneN\[d0\] === 1 && own\(idx\.byPhone\[d0\]\)/.test(today) && /nameSure && it\.sec === 'rx'/.test(today));
// A To-send row goes only after "done" is saved; only the newest refresh paints; focus is kept.
assert.ok(/const ok = await markTodayDone\(it, e\.currentTarget, r\); if \(!ok\) return;/.test(today));
assert.ok(/if \(seq !== loadToday\.seq\) return;/.test(data) && /function morphLanesNow/.test(lanes));
// Schedule: a moved visit refills an untouched text and is unticked; the typed number is used for history.
const sch = R('renderer/js/schedule.js');
assert.ok(/moved && untouched/.test(sch) && /&& !moved\);/.test(sch) && /sentSince\(phone, currentDate\)/.test(sch));
// Gmail: a partly read To Do list counts as not checked.
assert.ok(/todoFailed: !todoL \|\| partial/.test(R('gmailapi.js')));
// Contacts: every patient is listed (no 600 cut).
assert.ok(!/list\.slice\(0, 600\)/.test(R('renderer/js/patients.js')));
// Reduce Motion: the timer wedge never waits on an animation.
assert.ok(/reduced-motion: reduce\)'\)\.matches \? 1 : \(Date/.test(require('./src-of')('renderer/js/shell.js')));
// "Not sure" sends stay on Today, red, and open Scheduled; they are never sent by themselves.
assert.ok(/status === 'uncertain'\)\) \{/.test(data) && /sec: 'unsure'/.test(data) && /if \(i\.sec === 'unsure'\) return 'red';/.test(data));
// Morning readiness line and the end-of-day checkout (the evening pop-up opens it).
assert.ok(/function paintReady\(d, sync\)/.test(data) && /async function openCheckout\(\)/.test(data));
assert.ok(/send\('nav', 'checkout'\)/.test(require('./main-src')()) && /v === 'checkout'/.test(require('./src-of')('renderer/js/shell.js')));
assert.ok(/id="today-ready"/.test(R('renderer/index.html')) && /id="today-checkout"/.test(R('renderer/index.html')));
// Texts: no spinner flash on a quick open, the old conversation can't be used while the new one loads.
const tx = R('renderer/js/texts.js');
assert.ok(/pane\.inert = true/.test(tx) && /pane\.inert = false/.test(tx) && /, 260\)/.test(tx));
console.log('v398 OK');
