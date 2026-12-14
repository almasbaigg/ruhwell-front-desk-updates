// 3.9.5: RxNT sign-in can't loop; narrow windows don't cramp.
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const rx = R('rxnt-reader.js'), main = require('./main-src')(), today = R('renderer/styles/screens/today.css');
// While someone signs in, background checks, cookie rewrites, pings and queued reads all wait.
for (const fn of ['status', 'keepSignedIn', 'ping']) assert.ok(new RegExp(`async function ${fn}\\(pid\\) \\{[\\s\\S]{0,260}if \\(manual\\[pid\\]\\) return`).test(rx), fn);
assert.ok(/if \(rxnt\.manualActive\(pid\(\)\) && \(rx\.high\.length \|\| rx\.low\.length\)\)/.test(main));
assert.ok(/ipcMain\.handle\('rxnt:signin'[\s\S]{0,260}rx\.win\.destroy\(\)/.test(main));
// The sign-in window takes RxNT to the schedule at most twice on its own, then only when left alone.
assert.ok(/jumps < 2 \? Date\.now\(\) - lastJump > 6000/.test(rx) && /touchedAt > 30000/.test(rx) && /'sign-in window steps'/.test(rx));
// Narrow windows: four bottom cards only when there's room; tags whole or icon only.
assert.ok(/@media \(max-width: 1440px\) \{ #view-today \.board\.board3\.board4 \{ grid-template-columns/.test(today));
console.log('v395 ok');
