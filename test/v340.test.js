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
