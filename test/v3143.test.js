// 3.14.3: a fax that doesn't come down says why, everywhere it matters; the list and Settings show it.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'), fx = R('faxes.js'), ui = require('./src-of')('renderer/js/faxes.js');
const fails = new Set([...fx.matchAll(/fail: (?:gone === true \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean));
assert.deepStrictEqual([...fails].sort(), ['button', 'gone', 'page', 'signin', 'timeout', 'type']);
for (const k of fails) assert.ok(new RegExp(`\\b${k}: ["']`).test(ui.slice(ui.indexOf('const FX_MISS'))), `the screen has words for "${k}"`);
// Behaviour of the download itself, with a made-up window.
const src = fx.slice(fx.indexOf('async function downloadPdf'), fx.indexOf('// Scroll the inbox list'));
const run = async ({ url, click, data, gone = false, tif = '' }) => {
  const ses = { l: null, on(_e, f) { this.l = f; }, removeListener() {}, fetch: async () => null };
  const wc = { session: ses, getURL: () => url, setWindowOpenHandler() {} };
  const win = { webContents: wc, loadURL: async () => {}, isDestroyed: () => false }; let n = 0;
  const call = async (_w, f) => { const t = String(f); if (t.includes('b.click()')) { if (!click) return false; if (data) { const item = { setSavePath() {}, once: (_x, cb) => setTimeout(() => cb({}, 'completed'), 0) }; ses.l({}, item, wc); } return true; } if (t.includes('Download TIF')) return tif; return gone; };
  const ctx = vm.createContext({ path, Date, Math, Promise, Buffer, AbortSignal, setTimeout, store: { raw: { file: () => '/tmp' } }, fs: { readFileSync: () => Buffer.from(data || ''), rmSync() {} }, call, sleep: () => new Promise((r) => setTimeout(r, n++ < 60 ? 1 : 5)), sniff: (d) => (Buffer.from(d, 'base64').toString().startsWith('%PDF') ? 'application/pdf' : null) });
  return vm.runInContext(`(${src.trim()})`, ctx)(win, '/inbox/faxes/1');
};
(async () => {
  const at = 'https://www.doximity.com/inbox/faxes/Fax::1';
  assert.strictEqual((await run({ url: at, click: true, data: '%PDF-1' })).mime, 'application/pdf', 'a good fax still comes through');
  assert.strictEqual((await run({ url: at, click: true, data: '<html>' })).fail, 'type');
  assert.strictEqual((await run({ url: at, click: true })).fail, 'timeout');
  assert.strictEqual((await run({ url: at })).fail, 'button'); assert.strictEqual((await run({ url: at, gone: true })).fail, 'gone');
  assert.strictEqual((await run({ url: 'https://auth.doximity.com/signin' })).fail, 'signin'); assert.strictEqual((await run({ url: 'https://www.doximity.com/' })).fail, 'page');
  // A failed one is never kept as a file, by the reader or by Retry.
  assert.ok(/if \(file && !file\.fail\) \{ fs\.mkdirSync/.test(fx) && /if \(!file \|\| file\.fail\) \{ update\(id/.test(fx));
  assert.ok(/Faxes not downloaded: \$\{miss\.length\}/.test(R('main/diagnostics.js')) && /fax\$\{lost > 1 \? 'es' : ''\} not downloaded/.test(R('renderer/js/settings.js')));
  // Today: a "Then" row only moves up; it never does the action.
  const t = R('renderer/js/today-lanes.js'); assert.ok(/ns-then button'\)\.forEach\(\(b\) => \(b\.onclick = \(\) => \{ nextPick = b\.dataset\.n; paintNext\(d\); \}\)\)/.test(t));
  // Save Changes hides only on Accounts, and only when nothing was changed.
  assert.ok(/toggle\('hidden', !setDirty && !!on && on\.dataset\.t === 'connections'\)/.test(R('renderer/js/settings.js')));
  assert.strictEqual(require('../ocr').found('From: (urative Provider\n').sender, 'Curative Provider'); assert.strictEqual(require('../ocr').found('From: Lakeside Clinic\n').sender, 'Lakeside Clinic');
  console.log('v3143 ok');
})().catch((e) => { console.error(e); process.exit(1); });
