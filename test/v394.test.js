// 3.9.4: audit Phase A (least privilege, safe file opening, own pages only) and later phases' shared rules.
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const main = require('./main-src')(), cap = R('preload-capture.js'), capJs = R('renderer/js/capture.js');
// The quick-capture window gets only the three things it uses.
const capApis = [...cap.matchAll(/^\s{2}(\w+): /gm)].map((m) => m[1]).sort();
assert.deepStrictEqual(capApis, ['captureClose', 'checklistAdd', 'checklistParse']);
for (const used of new Set([...capJs.matchAll(/window\.api\.(\w+)/g)].map((m) => m[1]))) assert.ok(capApis.includes(used), `capture uses ${used}`);
assert.ok(/preload: path\.join\(__dirname, 'preload-capture\.js'\)/.test(main));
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
console.log('v394 ok');
