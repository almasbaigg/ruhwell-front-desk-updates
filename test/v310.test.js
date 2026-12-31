// 3.1: patient-safety fixes and Maria's requests.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const main = require('./main-src')(), rr = read('ringrx.js'), gm = read('gmailapi.js'), rx = require('./rx-src')(), st = read('store.js') + read('defaults.js');
const texts = read('renderer/js/texts.js'), emails = require('./src-of')('renderer/js/emails.js'), today = require('./today-src')(), faxesR = require('./src-of')('renderer/js/faxes.js'), html = read('renderer/index.html');

// A history write that fails after RingRx accepted a text can't turn it into a failure (and a resend).
assert.ok(/try \{ store\.log\.add\(\{ name: it\.name[\s\S]{0,400}catch \(e\) \{ diag\('send', 'history write failed'/.test(main), 'history write guarded');
// Quiet hours are checked again right before a retried send.
assert.ok(/right\(\);   \/\/ re-check before the retry too/.test(main) && /const right = \(\) => \{ may\(\); hours\(\);/.test(main));
// RingRx: sign-in happens before the send, outside the "maybe sent" handling; only a new text confirms it went out.
assert.ok(/const auth = await token\(pid\);[\s\S]{0,2600}post\('\/messaging\/send_message', null, auth,/.test(rr));
assert.ok(/before \? !before\.has\(m\.id\)/.test(rr));
// Gmail: accepted without an id is "not sure", never "failed".
assert.ok(/if \(!r \|\| !r\.id\) throw new GmailError\(.*'UNCERTAIN'\)/.test(gm));
// Timer pop-ups never show the label (could be a patient's name on a lock screen).
assert.ok(!/Time's up: \$\{label\}/.test(main));
// Fax upload: a lost reply after Save is uncertain and never retried; nothing-clicked is a clean failure.
assert.ok(/catch\(\(\) => \(\{ state: 'lost' \}\)\)/.test(rx) && /if \(\['notready', 'wait'\]\.includes\(r\.state\)\) return \{ error: 'notready' \}/.test(rx));
// An unsettled try in one chart blocks a different chart; a fax already in the chart isn't uploaded again.
assert.ok(/return \{ error: 'previous-chart'/.test(main) && /already in chart, not uploaded again/.test(main));
// Every filing attempt is logged.
assert.ok(/diag\('fax', 'file start'/.test(main) && /'file stopped'/.test(main));
// Phones removed in RxNT are removed here too (charts actually read).
assert.ok(/phonesRead:/.test(rx) && /if \(p\.phonesRead\)/.test(st));
// Switching conversations clears the old message box right away; a newer open wins.
assert.ok(/Opening conversation…/.test(texts) && /seq !== txSeq/.test(texts));
// Email filled in for one recipient can't be sent to another without refilling or confirming.
assert.ok(/checkFilledFor\(\)\) \{ toast\('This email was filled in for someone else/.test(emails));
// Maria: add-task box below the list; Next Up alone with a toggle; missed-call text-back; fax Print.
assert.ok(html.indexOf('id="cl-list"') < html.indexOf('id="cl-form"'), 'add-task box below the checklist');
assert.ok(!/attn-toggle/.test(today) && /function textBackMissed/.test(today) && /audienceOf\(t\) === 'missed'/.test(today));
assert.ok(/id="fx-print"/.test(faxesR) && /function printFax/.test(faxesR));
// The needs-a-person banner and the one-time "who uses this computer".
assert.ok(/function paintNeeds/.test(today) && /function askWhoUses/.test(require('./src-of')('renderer/js/shell.js')));
console.log('3.1 OK');
