// 3.12.1: calmer Today, Focus mode, Settings opens on Connections, Team Chat check loop.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const lanes = R('renderer/js/today-lanes.js'), data = R('renderer/js/today-data.js'), html = R('renderer/index.html');
// The same thing twice shows once with ×2.
const m = lanes.match(/function mergeDups\(list\) \{[\s\S]*?\n\}/)[0]; const ctx = {}; vm.runInNewContext(m + '; this.mergeDups = mergeDups;', ctx);
const out = ctx.mergeDups([{ lane: 'rxnt', title: 'A', sub: 'waiting 16 d' }, { lane: 'rxnt', title: 'A', sub: 'waiting 16 d' }, { lane: 'rxnt', title: 'B', sub: 'x' }]);
assert.strictEqual(out.length, 2); assert.strictEqual(out[0].dup, 2);
// Next Up isn't repeated in its box; over-a-week-old items are quiet and not in "things left".
assert.ok(lanes.includes('i.key !== topKey'));
assert.ok(/i\.old = true; i\.urg = 'green'/.test(data) && /hoursSince\(i\.at\) > 7 \* 24/.test(data));
assert.ok(lanes.includes("filter((i) => i.old && i.lane !== 'day')") && lanes.includes('- older)'));
assert.ok(!/next at \$\{fmtTime/.test(lanes), 'the next visit time is not repeated in the focus meter');
// Faxes: never red just for being old.
assert.ok(data.includes("urg: h >= 24 ? 'amber' : 'green', sec: 'faxes'"));
// Newsletters aren't To Do.
const g = R('gmailapi.js'); assert.ok(g.includes("metadataHeaders=List-Unsubscribe") && /if \(m\.bulk && !L\.includes\('STARRED'\)/.test(g));
// Focus mode: a switch at the top, its own file, loaded after Today; covers never change the lists.
assert.ok(html.includes('id="today-focusmode"') && html.indexOf('js/today.js') < html.indexOf('js/today-focus.js'));
const f = R('renderer/js/today-focus.js'); assert.ok(f.includes("recall('focus-day', '') === ymd()") && f.includes('focusOpen.add(k)'));
// Settings always opens on Connections; Team Chat doesn't ask for a new check from its own update.
assert.ok(require('./src-of')('renderer/js/shell.js').includes("showSettingsTab('connections'); return loadSettings();"));
assert.ok(R('renderer/js/chat.js').includes('if (!fromUpdate) window.api.chatViewing(true);'));
console.log('v3121 ok');
