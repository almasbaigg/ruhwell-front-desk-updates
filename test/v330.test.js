// 3.3: Today lanes, one source for counts, Later / Done here, app-own dialogs, feedback, settings cleanup.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const today = require('./today-src')(), shell = require('./src-of')('renderer/js/shell.js'), core = read('renderer/js/core.js'), html = read('renderer/index.html'), main = require('./main-src')();
const js = require('./src-of').allJs().map((f) => read('renderer/js/' + f)).join('\n');

// Lanes in a fixed order; lane counts drive the sidebar badges (and the sync's numbers only when Today's are stale).
const order = [...today.matchAll(/\{ k: '(\w+)', name: '/g)].map((m) => m[1]);
assert.deepStrictEqual(order, ['calls', 'texts', 'faxes', 'emails', 'rxnt']);
assert.ok(/function laneBadges\(c\) \{ for \(const L of LANES_ALL\) navBadge\(LANE_BADGE\[L\.k\], L\.k === 'texts' \? c\.textsOnly : c\[L\.k\]\); navBadge\('nb-portal', c\.portal\)/.test(today) && /laneBadges\(counts\)/.test(today), 'lane counts set the badges; Texts and Portal apart (3.15)');
assert.ok(/laneCounts\.at < 5 \* 60000/.test(shell), 'sidebar keeps Today\'s numbers while fresh');

// Never counted: spam, done/answered, outgoing. Texts need a reply, calls are due, faxes are new (not spam/done).
assert.ok(/texts\.filter\(\(x\) => x\.needs\)/.test(today));
assert.ok(/calls\.filter\(\(x\) => x\.due\)/.test(today));
assert.ok(/x\.status === 'new' && !x\.referral/.test(today));
assert.ok(read('gmailapi.js').includes("/@ruhwellmed\\.com$/i.test(String(m.from.email") && /TODO_Q = 'newer_than:14d -from:me/.test(read('gmailapi.js')), 'Emails to do: recent, not ours (any @ruhwellmed.com, like the list), not promotions');

// Later hides; Done here hides until it changes (key carries the count); snoozed/done-here never in lanes or badges.
assert.ok(/const visible = items\.filter\(\(i\) => i\.unsure \|\| !\(i\.key && snoozed\[i\.key\]\)\)/.test(today));
assert.ok(/key: `todo:\$\{k\}:\$\{rc\[k\]\}`/.test(today) && /todo:\$\{k\}:\$\{n\}/.test(read('renderer/js/rx.js')), 'same Done-here keys on Today and RxNT');
assert.ok(/Next Week/.test(today) && /Pick a Time/.test(today) && /Done Here/.test(today));

// Lanes: min width (wrap, never squeeze), up to 5 items, full names, two-line previews.
const css = read('renderer/styles/ORDER').trim().split(/\r?\n/).map((x) => x.trim()).map((f) => read('renderer/styles/' + f)).join('\n');
assert.ok(/\.lane \{ flex: 1 1 184px; min-width: 184px; \}/.test(css));
assert.ok(/function fitLanes/.test(today) && /requestAnimationFrame\(fitLanes\)/.test(today), 'lanes show what fits');
assert.ok(/\.lni-peek/.test(css), 'cut-off previews show in full on hover');
assert.ok(/View all \$\{shown\} →/.test(today));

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
// 3.3.1 (outside review): fax Print draws every page of the open fax; switching faxes clears the old controls;
// risky confirms start on Cancel and Enter acts on the focused button; lanes open To Do; menus stay on screen.
const fax = require('./src-of')('renderer/js/faxes.js');
assert.ok(/for \(let n = 1; n <= doc\.numPages; n\+\+\)[\s\S]{0,400}srcs\.push/.test(fax) && /srcs\.length !== doc\.numPages/.test(fax));
assert.ok(/Opening fax…/.test(fax));
assert.ok(/opts\.danger \|\| opts\.safe \? '\.ask-no' : '\.ask-ok'/.test(core) && /document\.activeElement/.test(core));
assert.ok(/function goTodo/.test(today) && /data-f="needs"/.test(today));
assert.ok(/MutationObserver\(\(\) => requestAnimationFrame\(fit\)\)/.test(core));
console.log('v330 ok');
