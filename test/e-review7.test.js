// 3.10: review 7 findings as behaviour tests (modelled on ChatGPT's review.test.cjs, rewritten for this suite).
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), Module = require('module');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const part = (file, start, end = '\n}') => { const s = R(file), a = s.indexOf(start), b = s.indexOf(end, a); assert.ok(a >= 0 && b > a, 'not found: ' + start); return s.slice(a, b + end.length); };
const no = () => {};
(async () => {
  // A slow older Messages read can't replace a newer one.
  { let first; const p1 = new Promise((r) => { first = r; }); let i = 0;
    const ctx = { txData: [], txOpen: null, patients: [{}], $: () => ({ value: 7, textContent: '' }), filterCounts: no, renderTextList: no, I: {}, OPEN_FIRST: '', emptyArt: () => '', loading: (f) => f(),
      window: { api: { textThreads: () => (i++ ? Promise.resolve([]) : p1), snoozes: async () => ({}) } } };
    vm.runInNewContext(part('renderer/js/texts.js', 'async function loadTexts('), ctx);
    const a = ctx.loadTexts(); await ctx.loadTexts(); first([{ phone: '1' }]); await a;
    assert.strictEqual(ctx.txData.length, 0, 'older read put rows back'); }
  // Wrap Up: Scheduled couldn't be read, or Gmail is still checking: never "all caught up".
  const checkout = async (o) => { let html = ''; const el = { querySelectorAll: () => [] };
    const ctx = { lastToday: { items: o.items || [], range: { t: { items: [] } }, failed: o.failed }, laneCountsFrom: () => ({}), todaySync: { accounts: o.accounts || {} }, staleSources: () => [], ymd: () => '', addDays: () => 't', category: no,
      window: { api: { outboxList: o.obFail ? async () => { throw new Error('IPC'); } : async () => [] } }, $: () => el, closeModal: no, I: {}, esc: String, fmtTime: String, openModal: (s) => { html = s; }, loadToday: no };
    await vm.runInNewContext(part('renderer/js/today-data.js', 'async function openCheckout(') + '\nopenCheckout()', ctx); return html; };
  assert.ok(/all caught up/.test(await checkout({})), 'a real clear day says so');
  assert.ok(!/all caught up/.test(await checkout({ obFail: true })), 'Scheduled unreadable');
  assert.ok(!/all caught up/.test(await checkout({ accounts: { gmail: { state: 'checking' } } })), 'Gmail checking');
  assert.ok(!/all caught up/.test(await checkout({ failed: ['Texts'] })), 'a Today read failed');
  // Quick Capture: holding Return adds one task.
  { const t = { value: 'call pharmacy', focus: no }, h = { textContent: '' }; let calls = 0, done;
    vm.runInNewContext(R('renderer/js/capture.js'), { document: { getElementById: (id) => (id === 't' ? t : h) }, window: { addEventListener: no, api: { captureClose: no, checklistAdd: () => { calls++; return new Promise((r) => { done = r; }); } } }, setTimeout, clearTimeout });
    const a = t.onkeydown({ key: 'Enter', preventDefault: no }), b = t.onkeydown({ key: 'Enter', repeat: true, preventDefault: no }), c = t.onkeydown({ key: 'Enter', preventDefault: no });
    done(); await Promise.all([a, b, c]); assert.strictEqual(calls, 1, 'one task per Return'); }
  // Migration: the moved file is damaged right after it takes the file's place: the original comes back.
  { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd-r7-')), enc = (t) => Buffer.from('X' + Buffer.from(t).toString('base64')), dec = (b) => Buffer.from(String(b).slice(1), 'base64').toString();
    const fake = { app: { getPath: () => dir, isPackaged: true }, safeStorage: { isEncryptionAvailable: () => true, encryptString: enc, decryptString: dec, isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async (t) => enc(t), decryptStringAsync: async (b) => ({ result: dec(b) }) } };
    const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fake : orig.call(this, r, ...a); };
    fs.writeFileSync(path.join(dir, 'patients.bin'), Buffer.concat([Buffer.from('RFE1'), enc(JSON.stringify({ count: 1 }))]));
    const rn = fs.renameSync; fs.renameSync = (a, b) => { rn(a, b); if (b === path.join(dir, 'patients.bin')) fs.truncateSync(b, 32); };
    delete require.cache[require.resolve('../store')]; const store = require('../store'); const r = await store.raw.unlock();
    fs.renameSync = rn; Module._load = orig;
    assert.strictEqual(r.failed, 1); assert.deepStrictEqual(store.raw.readSecure('patients.bin', null), { count: 1 }, 'original back in place'); }
  // Reply box kept on refresh; drafts kept per conversation; outbox counted from one read.
  const tx = R('renderer/js/texts.js');
  assert.ok(/if \(keep && \$\('tx-view'\)\) \{ \$\('tx-view'\)\.innerHTML = viewHTML; keptComp = true; \}/.test(tx) && /if \(\$\('tx-comp'\) && !keptComp\)/.test(tx) && /txDrafts\[phone\]/.test(tx));
  assert.ok(/const c = outbox\.counts\(\); send\('outbox', c\); send\('sync', syncStatus\(c\)\)/.test(R('main/sending.js')));
  console.log('e-review7 OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
