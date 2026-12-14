// 3.9.8: saved data moves to the new keychain calls (Electron 46 removes the old ones) without losing anything:
// notes, checklist, history, faxes; originals kept; a refused keychain locks, never replaces, the key.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfd-crypto-'));
let keyDenied = false, badFile = null;
const enc = (t) => Buffer.from('X' + Buffer.from(t).toString('base64')), dec = (b) => Buffer.from(String(b).slice(1), 'base64').toString();
const fake = { app: { getPath: () => dir, isPackaged: true }, safeStorage: {
  isEncryptionAvailable: () => true, encryptString: enc, decryptString: dec,
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (t) => enc(t),
  decryptStringAsync: async (b) => { const t = dec(b); if (keyDenied && /^[A-Za-z0-9+/=]{44}$/.test(t)) throw new Error('keychain denied'); if (badFile && t.includes(badFile)) throw new Error('bad'); return { result: t, shouldReEncrypt: false }; },
} };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fake : orig.call(this, r, ...a); };
const fresh = () => { delete require.cache[require.resolve('../store')]; return require('../store'); };
// An older version's data folder.
const put = (rel, v) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), Buffer.concat([Buffer.from('RFE1'), enc(JSON.stringify(v))])); };
const notes = { pages: { '2026-12-14': { text: 'Call pharmacy back' } } }, list = [{ id: 'a', text: 'Fax check', done: false }];
put('notes-maria.bin', notes); put('checklist-maria.bin', list); put(path.join('History', '2026-12.bin'), [{ at: 'x', phone: '1' }]); put('broken.bin', { mark: 'BROKEN' });
fs.mkdirSync(path.join(dir, 'Cache'), { recursive: true }); fs.writeFileSync(path.join(dir, 'Cache', 'x'), 'RFE1chromium');
(async () => {
  badFile = 'BROKEN';
  let store = fresh(); const r = await store.raw.unlock();
  assert.ok(r.ok && r.moved === 3 && r.failed === 1, JSON.stringify(r));
  const head = (rel) => fs.readFileSync(path.join(dir, rel)).subarray(0, 4).toString();
  assert.strictEqual(head('notes-maria.bin'), 'RFE3'); assert.strictEqual(head(path.join('History', '2026-12.bin')), 'RFE3');
  assert.deepStrictEqual(store.raw.readSecure('notes-maria.bin', null), notes, 'notes kept');
  assert.deepStrictEqual(store.raw.readSecure('checklist-maria.bin', null), list, 'checklist kept');
  assert.ok(!fs.readFileSync(path.join(dir, 'notes-maria.bin')).includes('pharmacy'), 'not plain text');
  // A file that couldn't move stays as it was and still opens; Chromium's own files are never touched.
  assert.strictEqual(head('broken.bin'), 'RFE1'); assert.deepStrictEqual(store.raw.readSecure('broken.bin', null), { mark: 'BROKEN' });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'Cache', 'x'), 'utf8'), 'RFE1chromium');
  // Originals kept in the upgrade backup.
  assert.strictEqual(fs.readFileSync(path.join(dir, 'Encryption upgrade backup', 'notes-maria.bin')).subarray(0, 4).toString(), 'RFE1');
  // New saves use the new format; a later start opens with the same key.
  store.raw.writeSecure('checklist-maria.bin', [...list, { id: 'b', text: 'New' }]);
  assert.strictEqual(head('checklist-maria.bin'), 'RFE3');
  const key0 = fs.readFileSync(path.join(dir, 'datakey.bin'));
  badFile = null; store = fresh(); const r2 = await store.raw.unlock();
  assert.ok(r2.ok && r2.moved === 1, 'the left-over file moves on the next start');
  assert.strictEqual(store.raw.readSecure('checklist-maria.bin', []).length, 2);
  assert.ok(fs.readFileSync(path.join(dir, 'datakey.bin')).equals(key0), 'same key');
  // Keychain says no: everything locked, nothing saved over, the key never replaced; Try again opens it.
  keyDenied = true; store = fresh(); const r3 = await store.raw.unlock();
  assert.ok(!r3.ok && r3.keyLocked);
  assert.strictEqual(store.raw.readSecure('notes-maria.bin', null), null);
  assert.ok(store.raw.lockedFiles().includes('notes-maria.bin'));
  assert.throws(() => store.raw.writeSecure('notes-maria.bin', {}), /locked/);
  assert.throws(() => store.raw.writeSecure('new.bin', {}), /not saved/, 'no new data without the key');
  assert.ok(fs.readFileSync(path.join(dir, 'datakey.bin')).equals(key0), 'key not replaced');
  keyDenied = false; const opened = await store.raw.retryKey();
  assert.ok(opened.includes('notes-maria.bin')); assert.deepStrictEqual(store.raw.readSecure('notes-maria.bin', null), notes);
  // A damaged (tampered) file is locked, not read as empty.
  const f = path.join(dir, 'notes-maria.bin'), b = fs.readFileSync(f); b[b.length - 1] ^= 1; fs.writeFileSync(f, b);
  assert.strictEqual(store.raw.readSecure('notes-maria.bin', null), null); assert.ok(store.raw.lockedFiles().includes('notes-maria.bin'));
  // 3.9.9 (review 6) ---------------------------------------------------------------
  // C5: the key file is missing but files locked with a key exist: no new key; everything locked; nothing new saved.
  fs.renameSync(path.join(dir, 'datakey.bin'), path.join(dir, 'datakey.away'));
  store = fresh(); const r4 = await store.raw.unlock();
  assert.ok(!r4.ok && r4.keyLocked && store.raw.keyState().keyMissing, JSON.stringify(r4));
  assert.ok(!fs.existsSync(path.join(dir, 'datakey.bin')), 'no new key made');
  assert.throws(() => store.raw.writeSecure('new2.bin', {}), /not saved/);
  fs.renameSync(path.join(dir, 'datakey.away'), path.join(dir, 'datakey.bin'));
  // C8: a start where the key won't open never deletes the upgrade backup, even 30+ days later.
  { const mk = path.join(dir, 'encryption.json'), m = JSON.parse(fs.readFileSync(mk)); m.firstAt = m.cleanAt = new Date(Date.now() - 40 * 864e5).toISOString(); fs.writeFileSync(mk, JSON.stringify(m)); }
  keyDenied = true; store = fresh(); await store.raw.unlock(); keyDenied = false;
  assert.ok(fs.existsSync(path.join(dir, 'Encryption upgrade backup', 'notes-maria.bin')), 'backup kept while locked');
  // C6: a file that was never opened this session and won't open is not written over.
  store = fresh(); await store.raw.unlock();
  fs.writeFileSync(path.join(dir, 'packet.bin'), Buffer.concat([Buffer.from('RFE3'), Buffer.alloc(40, 7)]));
  assert.throws(() => store.raw.writeSecure('packet.bin', { x: 1 }), /locked/);
  assert.ok(fs.readFileSync(path.join(dir, 'packet.bin')).subarray(4).equals(Buffer.alloc(40, 7)), 'original bytes kept');
  // M2: a very old file with no header (old encryption) moves over too.
  fs.writeFileSync(path.join(dir, 'ancient.bin'), enc(JSON.stringify({ old: true })));
  // C7: if the moved copy doesn't check out, the original stays in place.
  put('c7.bin', { keep: 'me' });
  store = fresh(); const r5 = await store.raw.unlock();
  assert.deepStrictEqual(store.raw.readSecure('ancient.bin', null), { old: true });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'ancient.bin')).subarray(0, 4).toString(), 'RFE3');
  assert.deepStrictEqual(store.raw.readSecure('c7.bin', null), { keep: 'me' });
  assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.mig')), 'no candidate files left');
  console.log('e-crypto OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
