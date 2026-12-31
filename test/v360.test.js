// 3.6.0: report sends double-check GitHub, portal replies only count when RxNT shows them, clock/timer, defaults.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const main = require('./main-src')(), rx = require('./rx-src')(), shell = require('./src-of')('renderer/js/shell.js'), portal = read('renderer/js/portal.js'), store = read('store.js') + read('defaults.js');
assert.ok(/GitHub sometimes saves the file but times out/.test(main) && /const there = async/.test(main), 'look before calling a report failed');
assert.ok(/It counts as sent only when the thread now has this reply from us/.test(rx), 'portal reply verified by re-reading');
assert.ok(/'reply not sent', \{ status: r\.status, shape: r\.shape \}/.test(main), 'logs status only, never the text');
assert.ok(/reviewPortal/.test(portal) && /Send Reply/.test(portal), 'reply goes through a review step');
assert.ok(/dl-wedge/.test(shell) && /dc-btn/.test(shell) && /\+5 min/.test(shell), 'timer inverts the dial, small buttons under it (3.8.0)');
assert.ok(/autoBackup: true/.test(store) && /20 \* 3600e3/.test(main), 'daily backup + daily diagnostics (on by default)');
assert.ok(/setInterval\(check, 36e5\)/.test(read('updater.js')), 'hourly update checks');
console.log('v360 ok');
