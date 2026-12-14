// 3.9.6: review 4 fixes that live in screens or Electron windows (checked in the source; the rest run in e-review4/e-sending).
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const send = R('renderer/js/send.js'), rx = require('./rx-src')(), main = require('./main-src')();
// One choice per preview window: Send/Schedule/Cancel switch each other off at once; the busy guard lasts as long as the send.
assert.ok(/const lock = \(\) => \{ stop = true; \['m-now', 'm-wait', 'm-later', 'm-cancel', 'm-x'\]/.test(send));
assert.ok(/\$\('m-now'\)\.onclick = \(\) => \{ if \(stop\) return;[^\n]*\n\s*lock\(\);/.test(send) && /const later = async \(when, rq\) => \{ if \(stop\) return; lock\(\);/.test(send));
assert.ok(/const cancel = \(\) => \{ if \(stop\) return;/.test(send), 'Cancel after Send never says nothing was sent');
assert.ok(/try \{ return await doSendNow\(items, after\); \} finally \{ doSend\.busy = false; \}/.test(send) && !/setTimeout\(\(\) => \{ doSend\.busy = false; \}, 3000\)/.test(send));
// The welcome email follows sending hours unless Send Now Anyway was chosen.
assert.ok(/queueWelcomeEmail\(items\[k\]\.welcomeEmail, null, !anyway,/.test(send));
// RxNT: a quiet sign-in is cancelled by a sign-out or the person signing in, even during its network wait; the person's
// sign-in closes any hidden quiet sign-in window.
assert.ok(/const g0 = signGen\[pid\] \|\| 0, out = \(\) => \(signGen\[pid\] \|\| 0\) !== g0 \|\| !!manual\[pid\];\s*\/\/[^\n]*\n\s*for \(let i = 0; i < 15 && !net\.isOnline\(\) && !out\(\)/.test(rx));
assert.ok(/manual\[pid\] = true;\s*\/\/[^\n]*\n\s*for \(const w of quietWins\[pid\] \|\| \[\]\)/.test(rx));
// Pop-ups on a computer that has none show in the app.
assert.ok(/if \(!Notification\.isSupported\(\)\) \{ send\('notice', \{ title, body \}\); return; \}/.test(main));
// A saved welcome packet that can't be opened is never swapped for the bundled one.
assert.ok(/lockedFiles\(\)\.includes\(PACKET\)\) throw Object\.assign/.test(main));
// Today: two-line previews that are cut off vertically open on hover too.
assert.ok(/p\.scrollHeight <= p\.clientHeight \+ 1/.test(R('renderer/js/today-lanes.js')));
console.log('v396 ok');
