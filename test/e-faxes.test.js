// Phase E (3.9.4): filing a fax into an RxNT chart (the app's only RxNT write), run for real (main/faxes.js) with
// fake RxNT and fax store. Files only into the chart Maria was just shown, after she confirms, once, never twice.
const assert = require('assert');
const realSI = global.setInterval, realST = global.setTimeout;
global.setInterval = () => 0;
const setup = require('../main/faxes');

function rig(o = {}) {
  const handlers = {}, uploads = [], pops = [], checks = [];
  const fx = { id: 'fx-ABC12345-zz', at: '2026-12-10T15:00:00Z', from: 'Quest Diagnostics', status: 'new', ...(o.fax || {}) };
  const faxes = { list: () => [fx], pdf: () => ({ data: Buffer.from('%PDF'), mime: 'application/pdf' }), update: (id, patch) => { Object.assign(fx, patch); return fx; } };
  const rxnt = {
    findChart: async () => ({ patient: { internalId: 77, chart: 'C-1', first: 'Zelda', last: 'Quixote' } }),
    verifyInChart: async (p, iid, title) => { checks.push(title); return o.verify ? o.verify(title) : { found: false }; },
    uploadToChart: async (p, iid, data, opts) => { uploads.push({ iid, title: opts.title }); opts.onSaving(); if (o.slow) await new Promise((r) => realST(r, 30)); return o.upload || { ok: true }; },
  };
  const store = { patients: { all: () => ({ k1: { patientId: 'p1', first: 'Zelda', last: 'Quixote', dob: '1990-01-01' } }) },
    settings: { get: () => ({ rxntConnected: { acct: true }, userName: 'Maria', faxes: {} }), set() {} } };
  setup({ activity: { add() {} }, app: { whenReady: () => ({ then() {} }), on() {} }, busyNow: () => false, diag() {}, dialog: {}, faxes, fs: require('fs'),
    inapp: {}, ipcMain: { handle: (c, f) => { handlers[c] = f; }, on() {} }, notify: (t, b) => pops.push(t + ' ' + b), ocr: {}, path: require('path'), pid: () => 'acct',
    rxQueue: (f) => f(), rxnt, rxntSignedOut() {}, send() {}, setUserOut() {}, showWindow() {}, store, syncStatus: () => ({}), watcher: { addEvents() {}, alerts: () => [] } });
  const call = (c, ...a) => handlers[c]({}, ...a);
  return { call, uploads, pops, checks, fx, show: () => call('fax:findChart', 'k1', fx.id) };
}
const file = (r, x = {}) => r.call('fax:file', { id: r.fx.id, internalId: 77, confirmed: true, ...x });

(async () => {
  // Not confirmed, or never shown that chart, or a different chart than shown: nothing uploaded.
  { const r = rig(); assert.strictEqual((await file(r)).error, 'confirm'); await r.show();
    assert.strictEqual((await file(r, { confirmed: false })).error, 'confirm');
    assert.strictEqual((await file(r, { internalId: 78 })).error, 'confirm'); assert.strictEqual(r.uploads.length, 0); }
  // The normal path: uploaded once into the chart shown; a typed title gets the fax reference; pop-up has no names.
  { const r = rig(); await r.show(); const res = await file(r, { title: 'Labs' });
    assert.ok(res.ok); assert.strictEqual(r.uploads.length, 1); assert.strictEqual(r.uploads[0].iid, 77);
    assert.strictEqual(r.uploads[0].title, 'Labs · fax fxABC123'); assert.strictEqual(r.fx.status, 'filed');
    for (const p of r.pops) assert.ok(!/Zelda|Quixote|Quest/.test(p), p);
    await r.show(); assert.strictEqual((await file(r)).error, 'already'); assert.strictEqual(r.uploads.length, 1); }
  // Already in the chart (e.g. filed from the other computer): marked filed, nothing uploaded.
  { const r = rig({ verify: () => ({ found: true }) }); await r.show(); const res = await file(r);
    assert.ok(res.ok || res.already || r.fx.status === 'filed'); assert.strictEqual(r.uploads.length, 0); }
  // Two clicks at once: one filing, the other told it's busy.
  { const r = rig({ slow: true }); await r.show(); const [a, b] = await Promise.all([file(r), file(r)]);
    assert.strictEqual(r.uploads.length, 1); assert.ok([a.error, b.error].includes('busy')); }
  // RxNT didn't confirm the save: marked uncertain; the next try only checks the chart and never uploads by itself.
  { const r = rig({ upload: { error: 'uncertain' } }); await r.show(); assert.strictEqual((await file(r)).error, 'uncertain');
    assert.strictEqual(r.fx.attempt.state, 'uncertain'); await r.show();
    const again = await file(r); assert.strictEqual(again.error, 'notfound-after'); assert.strictEqual(r.uploads.length, 1);
    await r.show(); assert.strictEqual((await file(r, { again: true })).error, 'notfound-after', 'not before 15 minutes'); assert.strictEqual(r.uploads.length, 1); }
  // Couldn't read the chart after an uncertain try: never treated as "not there".
  { const r = rig({ fax: { attempt: { state: 'uncertain', internalId: '77', chart: 'C-1', title: 'T', at: new Date(0).toISOString() } }, verify: () => ({ unknown: true }) });
    await r.show(); assert.strictEqual((await file(r, { again: true })).error, 'uncertain'); assert.strictEqual(r.uploads.length, 0); }
  // An unsettled try in another chart blocks filing into this one.
  { const r = rig({ fax: { attempt: { state: 'saving', internalId: '99', chart: 'C-9', title: 'T', at: new Date().toISOString() } } });
    await r.show(); assert.strictEqual((await file(r)).error, 'previous-chart'); assert.strictEqual(r.uploads.length, 0); }
  // 3.9.8: couldn't check whether it's already in the chart: asks first (no upload); after the person says Upload, it goes once.
  { const r = rig({ verify: () => ({ unknown: true }) }); await r.show(); const a = await file(r);
    assert.strictEqual(a.error, 'notfound-after'); assert.ok(a.unknownPrecheck); assert.strictEqual(r.uploads.length, 0);
    await r.show(); const b = await file(r, { again: true }); assert.ok(b.ok); assert.strictEqual(r.uploads.length, 1); }
  global.setInterval = realSI;
  console.log('e-faxes ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
