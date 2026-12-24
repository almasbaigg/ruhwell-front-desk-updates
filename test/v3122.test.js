// 3.12.2 Tracking: the 24-hour policy, reviewer matching, clearer lists.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const src = R('renderer/js/tracking.js'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const c = { fmtDateShort: (d) => String(d) }; vm.runInNewContext(cut('function rvMatch', '\nconst ATT_HOURS').replace(/\/\/ The practice's policy[\s\S]*/, '') + cut('const ATT_HOURS', 'const TRK_KIND') + ';this.f={attNotice,attSummary,attWhy,segHTML,rvMatch};', c);
const { attNotice, attSummary, attWhy, segHTML, rvMatch } = c.f;
const ev = (o) => ({ id: 'x', apptId: '1', kind: 'cancelled', status: 'open', start: '2026-11-24T16:00:00Z', at: '2026-11-20T16:00:00Z', ...o });
assert.strictEqual(attNotice(ev()), 'intime', '4 days ahead never counts');
assert.strictEqual(attNotice(ev({ at: '2026-11-23T16:00:00Z' })), 'intime', 'exactly 24 hours is enough');
assert.strictEqual(attNotice(ev({ at: '2026-11-24T10:00:00Z' })), 'check', 'short gap: a person decides, never an automatic charge');
assert.strictEqual(attNotice(ev({ kind: 'noshow' })), 'late'); assert.strictEqual(attNotice(ev({ kind: 'latecancel' })), 'late');
assert.strictEqual(attNotice(ev({ kind: 'rescheduled' })), 'check', 'old rows without the original time');
assert.strictEqual(attNotice(ev({ kind: 'rescheduled', was: '2026-11-24T16:00:00Z', start: '2026-12-30T16:00:00Z', at: '2026-11-24T12:00:00Z' })), 'check', 'uses the original time, not the new one');
assert.strictEqual(attNotice(ev({ notice: 'late' })), 'late');
// Two early cancellations: nobody is charged (they were, before 3.12.2).
let s = attSummary([ev({ id: 'a' }), ev({ id: 'b', start: '2026-12-01T16:00:00Z' })]);
assert.deepStrictEqual([s.counted.length, s.charge.length, s.check.length], [0, 0, 0]);
// First no-show is the courtesy, the second is a charge, an early cancellation in between doesn't use it up.
s = attSummary([ev({ id: 'a' }), ev({ id: 'b', kind: 'noshow', start: '2026-12-01T16:00:00Z' }), ev({ id: 'c', kind: 'noshow', start: '2026-12-08T16:00:00Z' })]);
assert.strictEqual(s.charge.map((e) => e.id).join(), 'c'); assert.strictEqual(s.counted[0].id, 'b');
assert.ok(/doesn’t know when/.test(attWhy(ev({ kind: 'rescheduled' }))));
assert.ok(!segHTML('i', [['a', 'Open', 0]], 'a').includes('<i>'), 'no empty count, so the tab is even on both sides');
// Reviewer names: full name, one person only; a parent counts.
const L = [{ first: 'Jane', last: 'Doe', key: 1 }, { first: 'Kid', last: 'Roe', guardianFirst: 'Ann', guardianLast: 'Roe', key: 2 }, { first: 'Sam', last: 'Lee', key: 3 }, { first: 'Sam', last: 'Lee', key: 4 }];
assert.strictEqual(rvMatch('Jane M. Doe', L).key, 1); assert.strictEqual(rvMatch('Ann Roe', L).key, 2);
for (const n of ['Sam Lee', 'Jane D', 'jane', 'Jane Smith']) assert.strictEqual(rvMatch(n, L), null, n);
const { reviewer } = require('../main/history'), g = (subject, email = 'businessprofile-noreply@google.com', snippet = '') => reviewer({ subject, snippet, from: { email } });
assert.strictEqual(g('Jane Doe left a review for Ruhwell Med'), 'Jane Doe');
assert.strictEqual(g('New review', undefined, 'Good news. Jane Doe wrote a new review'), 'Jane Doe');
assert.strictEqual(g('Jane Doe left a review', 'x@notgoogle.com'), ''); assert.strictEqual(g('Get more reviews this week'), '');
// A reschedule keeps the original time; no follow-up buttons on a computer that doesn't send.
assert.strictEqual((R('watcher.js').match(/kind: 'rescheduled', was: /g) || []).length, 3);
assert.ok(src.includes("const acts = !trkFu.sender ? ''"));
console.log('v3122 ok');
