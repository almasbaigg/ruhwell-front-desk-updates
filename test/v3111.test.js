// 3.11.1: Today status line, website data breakdown and clean, memory by process kind.
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
assert.ok(/hasn't updated"\} \$\{t\(ps\.bad\[0\]\)\}/.test(R('renderer/js/today.js')), 'status line passes the item, not its time');
const main = R('main.js');
assert.ok(/f\.name\.toLowerCase\(\) !== cur\)/.test(main) && /cur = pid\(\) \? `rxnt-\$\{pid\(\)\}`\.toLowerCase\(\) : null/.test(main), 'only older RxNT logins are cleared, never the current one (or any when the login is unknown)');
assert.ok(/storages: \['cachestorage', 'shadercache', 'serviceworkers'\]/.test(main) && !/storages: \[[^\]]*cookies/.test(main), 'cookies and sign-ins kept');
assert.ok(/Website data: \$\{parts\}/.test(R('main/diagnostics.js')) && /pagesMB:/.test(R('main/sync.js')));
assert.ok(main.includes("appendSwitch('disk-cache-size', String(80 * 1048576))"), 'website caches capped');
console.log('v3111 OK');

// 3.11.1: feedback that can't be sent is kept and retried; every attempt is logged.
{
  const d = require('fs').readFileSync(require('path').join(__dirname, '..', 'main', 'diagnostics.js'), 'utf8');
  if (!d.includes("'reports-pending.bin'") || !d.includes('sendPendingReports()') || !d.includes("'report not sent'")) throw new Error('feedback retry missing');
}
{
  const s = require('fs').readFileSync(require('path').join(__dirname, '..', 'main', 'sync.js'), 'utf8');
  if (!s.includes("why: 'saved data still locked'")) throw new Error('locked skip missing');
}
