// 3.3: Today lanes, one source for counts, Later / Done here, app-own dialogs, feedback, settings cleanup.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const today = read('renderer/js/today.js'), shell = read('renderer/js/shell.js'), core = read('renderer/js/core.js'), html = read('renderer/index.html'), main = read('main.js');
const js = fs.readdirSync(path.join(APP, 'renderer/js')).map((f) => read('renderer/js/' + f)).join('\n');

// Lanes in a fixed order; lane counts drive the sidebar badges (and the sync's numbers only when Today's are stale).
const order = [...today.matchAll(/\{ k: '(\w+)', name: '/g)].map((m) => m[1]);
assert.deepStrictEqual(order, ['calls', 'texts', 'faxes', 'rxnt', 'emails']);
assert.ok(/for \(const L of LANES\) navBadge\(LANE_BADGE\[L\.k\], counts\[L\.k\]\)/.test(today), 'lane counts set the badges');
assert.ok(/laneCounts\.at < 5 \* 60000/.test(shell), 'sidebar keeps Today\'s numbers while fresh');

// Never counted: spam, done/answered, outgoing. Texts need a reply, calls are due, faxes are new (not spam/done).
assert.ok(/texts\.filter\(\(x\) => x\.needs\)/.test(today));
assert.ok(/calls\.filter\(\(x\) => x\.due\)/.test(today));
assert.ok(/x\.status === 'new' && !x\.referral/.test(today));
assert.ok(/m\.from\.email !== SENDER/.test(read('gmailapi.js')), 'our own emails are not in the Emails lane');

// Later hides; Done here hides until it changes (key carries the count); snoozed/done-here never in lanes or badges.
assert.ok(/const visible = items\.filter\(\(i\) => !\(i\.key && snoozed\[i\.key\]\)\)/.test(today));
assert.ok(/key: `todo:\$\{k\}:\$\{rc\[k\]\}`/.test(today) && /todo:\$\{k\}:\$\{n\}/.test(read('renderer/js/rx.js')), 'same Done-here keys on Today and RxNT');
assert.ok(/Next Week/.test(today) && /Pick a Time/.test(today) && /Done Here/.test(today));

// Lanes: min width (wrap, never squeeze), up to 5 items, full names, two-line previews.
const css = read('renderer/styles.css');
assert.ok(/\.lane \{ flex: 1 1 230px; min-width: 230px;/.test(css));
assert.ok(/\.slice\(0, 5\)/.test(today));
assert.ok(/\.ln-item p \{[^}]*-webkit-line-clamp: 2/.test(css));
assert.ok(/See all \$\{n\} →/.test(today));

// The app's own dialogs only (no system confirm/prompt boxes in the renderer).
assert.ok(!/[^.\w|](confirm|prompt|alert)\(/.test(js.replace(/askConfirm\(|confirmAndSend\(|confirmStep\(/g, '')), 'no window.confirm/prompt/alert');
assert.ok(/function askConfirm/.test(core) && /function askText/.test(core));

// Feedback: background actions and toasts say done or didn't work, with the time.
assert.ok(/toast\(bad \? `\$\{label\}: didn't work/.test(core));
assert.ok(/function stampOf/.test(core));
assert.ok(/lastFail/.test(main), 'diagnostics remember a failed send and when');

// Settings: always opens at login and keeps running; Export wording; no "More" fold.
assert.ok(/openAtLogin: true/.test(main) && /if \(!quitting\) \{ e\.preventDefault\(\); win\.hide\(\); \}/.test(main));
assert.ok(!/class="set-more"/.test(html) && /id="b-now">Back Up Now/.test(html) && /id="b-contacts">Export/.test(html));
assert.ok(/<span class="nl">Contacts<\/span>/.test(html));
console.log('v330 ok');
