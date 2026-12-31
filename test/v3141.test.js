// 3.14.1: small touches. Hold to confirm never fires early or twice; a progress button never says done by itself.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const src = R('renderer/js/touches.js').replace('HOLD_MS = 900', 'HOLD_MS = 60');
const cls = () => { const s = new Set(); return { add: (...x) => x.forEach((y) => s.add(y)), remove: (...x) => x.forEach((y) => s.delete(y)), contains: (x) => s.has(x) }; };
const el = () => { const h = {}, kids = {}; return { h, classList: cls(), style: { setProperty(k, v) { this[k] = v; } }, isConnected: true, disabled: false, offsetWidth: 90, setAttribute() {}, removeAttribute() {}, getClientRects: () => [1],
  querySelector: (q) => (kids[q] = kids[q] || {}), addEventListener: (t, f) => (h[t] = h[t] || []).push(f), fire(t, e = {}) { (h[t] || []).forEach((f) => f({ button: 0, preventDefault() {}, ...e })); } }; };
let asked = 0, answer = false;
const ctx = vm.createContext({ matchMedia: () => ({ matches: false }), setTimeout, clearTimeout, Date, Math, Object, String, addEventListener() {}, askConfirm: async () => { asked++; return answer; }, FB: { btn: null },
  MutationObserver: class { observe() {} }, document: { addEventListener() {}, getElementById: () => null, body: {} }, requestAnimationFrame: (f) => f() });
vm.runInContext(src + '\nthis.X = { holdConfirm, progressButton };', ctx); const { holdConfirm, progressButton } = ctx.X;
(async () => {
  let n = 0; const b = el(); holdConfirm(b, () => n++, { ok: 'Delete' });
  b.fire('pointerdown'); await wait(20); b.fire('pointerup'); await wait(90); assert.strictEqual(n, 0, 'letting go early does nothing');
  b.fire('pointerdown'); await wait(20); b.fire('pointerleave'); await wait(90); assert.strictEqual(n, 0, 'moving off does nothing');
  b.fire('pointerdown', { button: 2 }); await wait(90); assert.strictEqual(n, 0, 'right button does nothing');
  await b.onclick({ detail: 1 }); assert.strictEqual(n, 0, 'a quick click does nothing'); assert.strictEqual(asked, 0);
  b.fire('pointerdown'); await wait(90); b.fire('pointerup'); await b.onclick({ detail: 1 }); b.fire('pointerdown'); await wait(90); assert.strictEqual(n, 1, 'held: once, not twice');
  { let m = 0; const k = el(); holdConfirm(k, () => m++); k.fire('keydown', { key: ' ' }); await wait(20); k.fire('keyup', { key: ' ' }); await wait(80); assert.strictEqual(m, 0); k.fire('keydown', { key: ' ' }); k.fire('keydown', { key: ' ', repeat: true }); await wait(90); assert.strictEqual(m, 1, 'works from the keyboard'); }
  { let m = 0; const k = el(); holdConfirm(k, () => m++); await k.onclick({ detail: 0 }); assert.strictEqual(m, 0); assert.strictEqual(asked, 1); answer = true; await k.onclick({ detail: 0 }); assert.strictEqual(m, 1, 'a screen reader is asked instead'); }
  { let m = 0; const k = el(); k.disabled = true; holdConfirm(k, () => m++); k.fire('pointerdown'); await wait(90); assert.strictEqual(m, 0, 'a locked button stays locked'); }
  { const p = el(), g = progressButton(p, 'Sending 0 of 4'); assert.ok(p.disabled, 'cannot be pressed again'); g.set(9, 'x'); assert.ok(!p.classList.contains('prog-ok'), 'full is not done'); assert.strictEqual(+p.style['--done'], 1); g.done('4 sent'); assert.ok(p.classList.contains('prog-ok')); }
  // Where it's used, and done only after the answer.
  const send = R('renderer/js/send.js'), fax = require('./src-of')('renderer/js/faxes.js'), up = R('rxnt/chart-upload.js');
  assert.ok(send.indexOf('bar.done(') > send.indexOf('await window.api.sendBatch('), 'sent only after the sender answered'); assert.ok(/if \(all\) \{ bar\.done/.test(send));
  assert.ok(/if \(res && res\.ok && live\(\) && bar\.here\(\)\) \{ bar\.done/.test(fax));
  for (const s of ['Opening the chart', 'Attaching the fax', 'Saving in RxNT', "Checking it's in the chart"]) assert.ok(up.includes(s) && fax.includes(s), `the step "${s}" moves the bar`);
  assert.ok(/if \(quietNow\) holdConfirm\(\$\('m-now'\)/.test(send) && /holdConfirm\(\$\('qt-now'\)/.test(require('./src-of')('renderer/js/emails.js')) && /holdConfirm\(\$\('bn-del'\)/.test(R('renderer/js/tracking.js')) && /holdConfirm\(q\('\.t-del'\)/.test(R('renderer/js/settings.js')));
  assert.ok(!/#[0-9a-f]{3,6}\b|keyframes|cubic-bezier/i.test(R('renderer/js/touches.js')), 'behaviour only: movement and colours are in styles/');
  console.log('v3141 ok');
})().catch((e) => { console.error(e); process.exit(1); });
