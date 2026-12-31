// 3.2: background jobs, fax title/description, templates, History, diagnostics to GitHub, greetings.
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const main = require('./main-src')(), st = read('store.js') + read('defaults.js'), core = read('renderer/js/core.js'), shell = require('./src-of')('renderer/js/shell.js');
const faxes = require('./src-of')('renderer/js/faxes.js'), settings = read('renderer/js/settings.js'), html = read('renderer/index.html'), today = require('./today-src')();
// Fax filing runs in the background and takes a title and description; the pre-check looks for both titles.
assert.ok(/fx-title/.test(faxes) && /fx-desc/.test(faxes) && /You can keep working/.test(faxes));
assert.ok(/description/.test(main) && /fax:titleFor/.test(main));
// Background jobs with an indicator.
assert.ok(/function jobStart/.test(core) && /function bg\(/.test(core) && /jobs-dot/.test(core));
// Ready-made templates, default per type.
for (const id of ['missed-call', 'voicemail-text', 'referral-outreach', 'waiting-room']) assert.ok(st.includes(`'${id}'`), id);
assert.ok(/defaultByType/.test(st) && /defaultByType/.test(settings));
// History with search and CSV export.
assert.ok(fs.existsSync(path.join(APP, 'renderer/js/history.js')) && /history:all/.test(main) && /history:export/.test(main));
// Diagnostics to a private GitHub repo only; token stored encrypted.
assert.ok(/private/.test(main.slice(main.indexOf('ghCheck'), main.indexOf('ghCheck') + 1500)));
assert.ok(/gh-diag\.bin/.test(main));
// Greetings: once a day, never right before a visit, switchable, no patient names in the line.
assert.ok(/briefDay/.test(shell) && /function visitSoon/.test(shell) && /settings\.greetings !== false/.test(shell));
assert.ok(/id="s-greet"/.test(html));
const line = shell.slice(shell.indexOf('function dayLine'), shell.indexOf('function greet('));
assert.ok(!/\.name\b/.test(line), 'brief line has no names');
// Needs Attention is not collapsible.
assert.ok(!/attn-toggle/.test(today));
console.log('v320 ok');
