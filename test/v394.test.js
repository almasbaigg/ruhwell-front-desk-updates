// 3.9.4: audit Phase A (least privilege, safe file opening, own pages only) and later phases' shared rules.
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const main = require('./main-src')(), cap = R('preload-capture.js'), capJs = R('renderer/js/capture.js');
// The quick-capture window gets only the three things it uses.
const capApis = [...cap.matchAll(/^\s{2}(\w+): /gm)].map((m) => m[1]).sort();
assert.deepStrictEqual(capApis, ['captureClose', 'checklistAdd', 'checklistParse']);
for (const used of new Set([...capJs.matchAll(/window\.api\.(\w+)/g)].map((m) => m[1]))) assert.ok(capApis.includes(used), `capture uses ${used}`);
assert.ok(/preload: path\.join\(__dirname, '\.\.', 'preload-capture\.js'\)/.test(main));
// Requests are answered only for the app's own pages.
assert.ok(/ipcMain\.handle = \(ch, fn\) => h\(ch, \(e, \.\.\.a\) => \{ if \(!allowed\(e, ch\)\) throw/.test(main) && main.indexOf('ipcMain.handle = ') < main.indexOf("ipcMain.handle('"), 'guard is installed before any handler');
// Saved files open only if they're documents or pictures.
const SAFE = new RegExp(main.match(/const SAFE_OPEN = \/(.+)\/i;/)[1], 'i');
for (const ok of ['a.pdf', 'b.JPG', 'c.docx', 'd.xlsx']) assert.ok(SAFE.test(ok), ok);
for (const bad of ['a.exe', 'b.command', 'c.app', 'd.sh', 'e.pdf.exe', 'f.js', 'g.bat', 'h']) assert.ok(!SAFE.test(bad), bad);
// Screens can't change the app's own bookkeeping settings.
assert.ok(/INTERNAL_SETTINGS = \[[^\]]*'ghDiag'[^\]]*'rxntConnected'/.test(main));
// AGENTS.md is CLAUDE.md with one header line.
assert.strictEqual(R('AGENTS.md').split('\n').slice(1).join('\n'), R('CLAUDE.md'));
// Phase B: one definition of what a visit status means, shared by the back end and the screens.
const VS = require('../shared');
const cases = { 'Completed': 'seen', 'Check-In Completed': 'seen', 'No Show': 'noshow', 'Missed': 'noshow', 'Canceled': 'cancelled',
  'Late Cancellation': 'cancelled', 'Deleted': 'cancelled', 'Rescheduled': 'moved', 'Confirmed': 'confirmed', 'Pending': 'booked', 'Intake Completed': 'booked' };
for (const [t, want] of Object.entries(cases)) assert.strictEqual(VS.statusOf({ statusText: t }), want, t);
assert.ok(VS.isNoShow({ statusCode: 'NS' }) && VS.isCancel({ statusCode: 'CC' }) && VS.attended({ statusCode: 'CKC' }) && VS.confirmed === undefined);
assert.ok(VS.cxOrMissed({ statusText: 'No Show' }) && !VS.isCancel({ statusText: 'No Show' }) && VS.isLateCancel({ statusText: 'Late Cancellation' }));
assert.strictEqual(VS.phone10('555'), ''); assert.strictEqual(VS.d10('+1 512 555 0101'), '5125550101');
const back = ['main.js', 'watcher.js', 'tracking.js', 'backups.js', 'comms.js', 'faxes.js', 'rxnt-reader.js'].map((f) => [f, R(f)]);
for (const [f, src] of back) {
  assert.ok(!/const (isCancel|isNoShow|attended|cxOrMissed|isSeen) = \(/.test(src), `${f} keeps its own status rule`);
  assert.ok(!/const (ymd|sleep) = \(/.test(src), `${f} keeps its own helper`);
}
assert.ok(/function statusOf/.test(R('renderer/js/visit-status.js')) && !/function statusOf/.test(R('renderer/js/core.js')));
assert.ok(!fs.existsSync(path.join(__dirname, '..', 'gmail.js')) && !/require\('\.\/gmail'\)/.test(main));
// Phase C: main.js parts live in main/*.js; each exports one setup function and is required from main.js.
const parts = fs.readdirSync(path.join(__dirname, '..', 'main')).filter((f) => f.endsWith('.js'));
assert.ok(parts.length >= 7);
const mainOnly = R('main.js');
for (const f of parts) { const m = require('../main/' + f); assert.strictEqual(typeof m, 'function', f); assert.ok(mainOnly.includes(`require('./main/${f.replace(/\.js$/, '')}')`), f + ' not used'); }
console.log('v394 ok');
