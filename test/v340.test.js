// 3.4: authenticator codes, speed (lazy fax pages, unchanged portal conversations skipped, last reads kept), Later counts.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const rx = read('rxnt-reader.js'), main = read('main.js'), tasks = read('rxtasks.js'), fax = read('renderer/js/faxes.js'), today = read('renderer/js/today.js');

// RFC 6238 test vectors (SHA-1), 6 digits; setup keys pasted with spaces or as an otpauth link both work.
const i = rx.indexOf('function parseTotpKey'), j = rx.indexOf('const savedTotp');
const m = {}; new Function('m', 'require', rx.slice(i, j) + '; m.parse = parseTotpKey; m.at = totpAt;')(m, require);
const K = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
assert.strictEqual(m.at(K, 59000), '287082');
assert.strictEqual(m.at(K, 1111111109000), '081804');
assert.strictEqual(m.at(K, 2000000000000), '279037');
assert.strictEqual(m.parse('gezd gnbv gy3t qojq gezd gnbv gy3t qojq'), K);
assert.strictEqual(m.parse(`otpauth://totp/RxNT:x?secret=${K}&issuer=RxNT`), K);
assert.strictEqual(m.parse('123456'), '', 'a 6-digit code is not a setup key');
// The key is stored encrypted; the code is filled at most once per quiet sign-in, then it stops and asks.
assert.ok(/writeSecure\(totpFile\(pid\)/.test(rx));
assert.ok(/if \(!done\.has\('code'\)\) \{ done\.add\('code'\)/.test(rx) && /code-not-accepted'\); return 'code'/.test(rx));
assert.ok(/clearCodeWait\(id\)/.test(main), 'saving a key lifts the code wait');

// Speed.
assert.ok(/IntersectionObserver/.test(fax) && /n <= 2/.test(fax), 'fax pages after the 2nd drawn as they come on screen');
assert.ok(/seen\.stamp === c\.last_message_at/.test(rx), 'unchanged portal conversations are not reopened');
assert.ok(/readSecure\('portal\.bin'/.test(main) && /readSecure\('rxtasks\.bin'/.test(tasks), 'last portal and prescription reads shown after restart');

// Later: counted, gentle, and gone from section To Do lists.
assert.ok(/laterCounts/.test(today) && /put off/.test(today));
console.log('v340 ok');

// 3.4.2: To Do email = Gmail Primary, starred, Gmail-important (not promotions), a patient, or clinic business.
const gsrc = read('gmailapi.js'), gi = gsrc.indexOf('const CATS ='), gj = gsrc.indexOf('\nfunction walkParts');
const g = {}; new Function('g', gsrc.slice(gi, gj) + '; g.isTodo = isTodo; g.catOf = catOf; g.setKnown = setKnown;')(g);
g.setKnown(() => new Set(['pt@example.com']));
const em = (labels, from, subject = 'Hello', snippet = '') => ({ labels, from: { email: from }, subject, snippet, cat: g.catOf(labels) });
assert.strictEqual(g.catOf(['INBOX', 'CATEGORY_PROMOTIONS']), 'promotions');
assert.ok(g.isTodo(em(['INBOX', 'CATEGORY_PERSONAL'], 'a@b.com')), 'Primary');
assert.ok(g.isTodo(em(['INBOX', 'CATEGORY_UPDATES', 'IMPORTANT'], 'a@b.com')), 'important update');
assert.ok(!g.isTodo(em(['INBOX', 'CATEGORY_PROMOTIONS', 'IMPORTANT'], 'shop@b.com', '50% off')), 'important promo stays out');
assert.ok(g.isTodo(em(['INBOX', 'CATEGORY_UPDATES'], 'pt@example.com')), 'patient, any category');
assert.ok(g.isTodo(em(['INBOX', 'CATEGORY_UPDATES'], 'x@cvs.com', 'Prior authorization needed')), 'clinic business');
assert.ok(!g.isTodo(em(['INBOX', 'CATEGORY_PROMOTIONS'], 'x@shop.com', 'Pharmacy sale', 'Unsubscribe')), 'promo wording');
assert.ok(/others: items\.length - want\.length/.test(gsrc) && /read: want\.length - todo\.length/.test(gsrc), 'the rest is counted, not hidden');
// Key refusals explain themselves and are logged by shape only.
const ti = rx.indexOf('function totpProblem'), tj = rx.indexOf('function saveTotp');
const t = {}; new Function('t', rx.slice(ti, tj) + '; t.p = totpProblem;')(t);
assert.ok(/6-digit code/.test(t.p('123 456').why) && /too short/.test(t.p('ABCDEF').why));
assert.ok(!/ABCD/.test(t.p('ABCD0189ABCD0189ABCD').shape), 'log never has the key');
assert.ok(/authenticator key refused', \{ shape/.test(main));
// Reads from the old session end at once on sign-in/out; Mac sign-in windows have a close button and Back/Close bar.
assert.ok(/restartRxntReads\('signed in again'\)/.test(main) && /restartRxntReads\('signed out'\)/.test(main));
assert.ok(/!!parent && !isMac/.test(read('winbits.js')) && /winbits/.test(read('package.json')));
console.log('v342 ok');
