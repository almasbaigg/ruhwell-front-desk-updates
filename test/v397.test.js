// 3.9.7: review 5 fixes that live in screens (the rest run in e-review4 / e-sending).
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const lanes = R('renderer/js/today-lanes.js'), data = R('renderer/js/today-data.js'), main = require('./main-src')(), rr = R('ringrx.js');
// "All caught up" never covers newer work: the paint that started it must still be the newest.
assert.ok(/paintCaughtUp\(el, d, laneGen\)/.test(lanes) && /if \(gen !== undefined && gen !== laneGen\) return;/.test(lanes));
// "<Lane> clear" only when that service was actually read.
assert.ok(/not checked' : 'clear'/.test(lanes));
// Count-only RxNT groups come back the next morning.
assert.ok(/\/\^todo:\/\.test\(it\.key \|\| ''\) \?/.test(data));
// End of day: a 90-minute window (sleep-proof) and everything Today counts.
assert.ok(/mins > endMin \+ 90/.test(main) && /sends? to check|send\$\{unsure > 1/.test(main) && /couldn't check \$\{unchecked/.test(main));
// Only a Mac sends scheduled texts.
assert.ok(/function sendsScheduledTexts\(\) \{ if \(!isMac\) return false;/.test(main));
// One STOP definition, and the STOP check is the last read before the text goes.
assert.ok(/require\('\.\/shared'\)/.test(rr) && rr.indexOf('const inbox = await inboxSince') > rr.indexOf('const l0 = await messages'));
// Gmail checks sending hours right before it gets the email.
assert.ok(/if \(msg\.beforeSend\) msg\.beforeSend\(\);/.test(R('gmailapi.js')));
// Problem reports: short names, other alphabets, and nothing typed goes out if the patient list can't be checked.
assert.ok(/part\.length >= 2/.test(main) && /description kept on this computer/.test(main));
console.log('v397 ok');
