// 3.13: website clean-up on real folders, action log, the day's schedule by text, chat sending.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
(async () => {
  // Clean-up: runs on a computer whose last clean was days ago with the old version; cookies and sign-ins stay.
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd-313-')), P = path.join(ud, 'Partitions'), put = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'.repeat(5000)); };
  for (const p of ['rxnt-me', 'doximity']) for (const f of ['Cache/Cache_Data/a', 'Code Cache/js/b', 'DawnWebGPUCache/c', 'Network/Cookies', 'Local Storage/leveldb/d', 'IndexedDB/e', 'Preferences']) put(path.join(P, p, f));
  let S = { siteCacheTrimAt: new Date().toISOString(), siteCacheTrimV: 2, keep: 1 }; const logs = [], cleared = [];
  const ses = (n) => ({ clearCache: async () => cleared.push(n), clearCodeCaches: async () => {}, clearStorageData: async (o) => cleared.push(`${n}:${o ? o.storages : 'all'}`) });
  const C = require('../main/cleanup')({ app: { getPath: () => ud }, diag: (...a) => logs.push(a), fs, partitionFor: (x) => `persist:rxnt-${x}`, path, pid: () => 'Me', session: { fromPartition: ses }, store: { settings: { get: () => S, set: (v) => (S = v) } } });
  let r = await C.atStart(); assert.ok(r.ran && r.after < r.before);
  for (const p of ['rxnt-me', 'doximity']) { for (const f of ['Cache', 'Code Cache', 'DawnWebGPUCache']) assert.ok(!fs.existsSync(path.join(P, p, f)), f); for (const f of ['Network/Cookies', 'Local Storage/leveldb/d', 'IndexedDB/e', 'Preferences']) assert.ok(fs.existsSync(path.join(P, p, f)), f); }
  assert.ok(S.keep === 1 && S.siteCacheTrimV === 3 && logs.length === 1);
  assert.strictEqual((await C.atStart()).ran, false, 'not again the same day'); S.siteCacheTrimAt = new Date(Date.now() - 8 * 864e5).toISOString(); assert.ok((await C.atStart()).ran, 'weekly');
  assert.strictEqual((await C.whileRunning()).ran, false, 'under the limit');
  fs.mkdirSync(path.join(P, 'rxnt-old')); cleared.length = 0; assert.strictEqual(await C.oldLogins(), 1); assert.deepStrictEqual(cleared, ['persist:rxnt-old:all'], 'never the current login');
  const main = R('main.js'); assert.ok(main.indexOf('await cleanup.atStart()') < main.indexOf('  createWindow();\n'.trimEnd()) || /await cleanup\.atStart\(\)[\s\S]*createWindow\(\);/.test(main), 'before any window');

  // Action log: names, times and results only; reads stay quiet; repeats are counted.
  const H = {}, out = []; let T = 0; const ipc = { handle: (c, f) => (H[c] = f) };
  require('../main/actionlog')(ipc, (p, w, i) => out.push([p, w, i]), () => T);
  ipc.handle('texts:send', async (_e, m) => ({ ok: true, m })); ipc.handle('patients:list', () => [1]); ipc.handle('x:save', () => ({ error: 'Not signed in' })); ipc.handle('x:boom', () => { throw new Error('bad'); });
  assert.deepStrictEqual(await H['texts:send']({}, 'Hi Jane'), { ok: true, m: 'Hi Jane' }, 'the answer is unchanged');
  assert.deepStrictEqual(await H['patients:list']({}), [1]); await H['x:save']({}); await assert.rejects(H['x:boom']({}), /bad/);
  assert.deepStrictEqual(out.map((x) => x[1]), ['texts:send', 'x:save', 'x:boom']); assert.ok(!JSON.stringify(out).includes('Jane'), 'never what was in it');
  await H['texts:send']({}, ''); await H['texts:send']({}, ''); assert.strictEqual(out.length, 3); T = 61000; await H['texts:send']({}, ''); assert.strictEqual(out[3][2].alsoSince, 2);

  // The day's schedule by text.
  const D = require('../main/daytext'), at = (h, m = 0, d = 23) => new Date(2026, 11, d, h, m);
  const V = [{ first: 'Jane', last: 'Doe', start: at(14).toISOString(), end: at(14, 30).toISOString() }, { first: 'Al', start: at(13, 40).toISOString() }, { first: 'No', start: at(9).toISOString(), statusText: 'Canceled' }];
  const msg = D.message(V, 'morning'); assert.ok(msg.startsWith('Good morning! 2 visits today, first at 1:40')); assert.ok(!/Jane|Doe|Al\b/.test(msg), 'no names'); assert.strictEqual(D.message([], 'evening'), 'Good evening! No visits tomorrow.');
  assert.strictEqual(D.due(+at(7), { time: '07:30' }), null); assert.strictEqual(D.due(+at(7, 31), { time: '07:30' }).key, 'morning:2026-12-23'); assert.strictEqual(D.due(+at(11), { time: '07:30' }), null, 'not hours late');
  assert.strictEqual(D.due(+at(20, 5), { text: 'evening' }).key, 'evening:2026-12-24'); assert.strictEqual(D.due(+at(8), { text: 'off' }), null);
  let set = { summary: { time: '07:30' }, other: 1 }, sent = [], sender = true, fail = null;
  const mk = () => D({ diag() {}, loadDay: async () => ({ items: V }), pid: () => 1, ringrx: { alertNumber: async () => '5125550100', sendSms: async (_p, to, m) => { if (fail) throw fail; sent.push(m); } }, sendsScheduledTexts: () => sender, store: { settings: { get: () => set, set: (v) => (set = v) } } });
  let t = mk(); sender = false; await t.tick(+at(7, 31)); assert.strictEqual(sent.length, 0, "not from Almas's PC"); sender = true;
  fail = Object.assign(new Error('x'), { code: 'SEND_FAILED' }); await t.tick(+at(7, 31)); fail = null; await t.tick(+at(7, 32)); assert.strictEqual(sent.length, 0, 'waits before trying again'); await t.tick(+at(7, 45)); await t.tick(+at(7, 46)); await mk().tick(+at(7, 50)); assert.strictEqual(sent.length, 1, 'once, also after a restart'); assert.strictEqual(set.other, 1);
  set = { summary: {} }; fail = Object.assign(new Error('x'), { code: 'UNCERTAIN' }); t = mk(); await t.tick(+at(7, 31)); fail = null; await t.tick(+at(8)); assert.strictEqual(sent.length, 1, 'maybe sent: never again');

  // Chat: a retry uses the same id; sounds follow the setting; motion respects Reduce Motion.
  const c = R('renderer/js/chat.js'); assert.ok(c.includes('window.api.chatPost(p.text, p.id)') && c.includes(".sound === false) return"));
  assert.ok(/no-preference\) \{\r?\n  \.bubble-row\.ch-fly/.test(R('renderer/styles/motion.css')));
  console.log('v313 ok');
})().catch((e) => { console.error(e); process.exit(1); });
