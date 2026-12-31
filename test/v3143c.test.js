// 3.14.3: the rest of the list. Faster Contacts lookups, closing the idle RxNT window, fax records in backups, "Seen" in
// Team Chat, light outbox counts, the patient panel and drawings.
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
(async () => {
  // ---- Contacts: a made-up RxNT with a search page and charts.
  { const src = R('rxnt-reader.js'), code = cut(src, 'async function sameList(', '\n// Visible window');
    const mk = (backWorks) => { const S = { page: 'results', L: 'A', rows: [{ chart: '1' }, { chart: '2' }, { chart: '3' }], open: null, searches: 0, wrong: false };
      const ctx = { sleep: async () => {}, searchRead: 'read', goBack: 'back', openRow: 'open', runSearch: async (_w, L) => { S.searches++; S.page = 'results'; S.L = L; return { state: 'ok', rows: S.rows }; },
        call: async (_w, fn, a) => { if (fn === 'read') return S.page === 'signedout' ? { state: 'login' } : S.page === 'chart' ? { state: 'dashboard' } : S.L === a ? { state: 'ok', rows: S.rows } : { state: 'loading' };
          if (fn === 'back') { if (backWorks) S.page = 'results'; else S.page = 'blank'; S.L = backWorks ? S.L : ''; return { ok: true }; }
          if (fn === 'open') { S.page = 'chart'; S.open = S.wrong ? '99' : (S.rows[a] || {}).chart; return { state: 'sent' }; } },
        waitDash: async (_w, chart) => (S.open === chart ? { chart, first: 'F', last: 'L' } : null), Date };
      vm.createContext(ctx); vm.runInContext(code + '\nthis.go = openPatient;', ctx); return { S, go: ctx.go }; };
    let t = mk(true), w = {}; for (const [i, r] of t.S.rows.entries()) { const x = await t.go(w, 'A', i, r); assert.strictEqual(x.patient.chart, r.chart); assert.ok(!x.failed); } assert.strictEqual(t.S.searches, 0, 'one letter, no repeat searches');
    t.S.wrong = true; let x = await t.go(w, 'A', 0, t.S.rows[0]); assert.ok(x.failed, 'a chart with another number is never used');
    t = mk(false); w = {}; for (let i = 0; i < 5; i++) await t.go(w, 'A', i % 3, t.S.rows[i % 3]); assert.strictEqual(w.backMiss, 2); assert.strictEqual(t.S.searches, 4, 'going back that does not work is given up, and it searches as before');
    t = mk(true); t.S.L = 'B'; await t.go({}, 'A', 0, t.S.rows[0]); assert.strictEqual(t.S.searches, 1, "another letter's list is never used");
    t = mk(true); t.S.page = 'signedout'; assert.ok((await t.go({}, 'A', 0, t.S.rows[0])).needsLogin);
  }
  // ---- The idle RxNT window.
  { let busy = false, inUse = false, made = 0, live = null; const state = {}; const win = () => { made++; const w = { dead: false, isDestroyed: () => w.dead, destroy() { w.dead = true; }, webContents: { on() {}, isCrashed: () => false } }; live = w; return w; };
    const rd = require('../main/reader')({ app: { whenReady: () => Promise.resolve() }, diag() {}, ipcMain: { handle() {} }, pid: () => 'p', rxnt: { openReader: win, manualActive: () => false, keepSignedIn: async () => {} }, rxtasks: { extras: () => ({}) }, send() {}, store: { raw: { readSecure: () => ({}), writeSecure() {} }, syncState: { get: () => state, set: (v) => Object.assign(state, v) } }, ymd: () => '2027-01-01', get busyNow() { return () => busy; }, inUse: () => inUse });
    await rd.rxQueue(async () => ({ ok: 1 })); assert.strictEqual(rd.closeIdle('idle'), false, 'just used'); rd.rx.lastUse -= 4 * 60000;
    busy = true; assert.strictEqual(rd.closeIdle('idle'), false, 'office hours'); busy = false; inUse = true; assert.strictEqual(rd.closeIdle('idle'), false, 'someone is in the app'); inUse = false;
    let tried = null; await rd.rxQueue(async () => { rd.rx.lastUse = 0; tried = rd.closeIdle('sleep'); }); assert.strictEqual(tried, false, 'never during a read'); rd.rx.lastUse = 0;
    assert.strictEqual(rd.closeIdle('idle'), true); assert.ok(live.dead); const r = await rd.rxQueue(async () => ({ needsLogin: true })); assert.ok(r.needsLogin); assert.strictEqual(made, 2);
    assert.ok(state.idleCloseOff > Date.now()); rd.rx.lastUse = 0; assert.strictEqual(rd.closeIdle('idle'), false, 'stops if closing meant a sign-in');
  }
  // ---- Fax records in backups.
  { const F = require('../faxrecords'); let ix = { v: 4, items: [
      { id: 'a', status: 'filed', at: '1', doneAt: '2', filed: { chart: '7', title: 't', at: '2' }, textHint: 'secret', found: { name: 'secret' }, suggest: [{ key: 'secret' }] }, { id: 'b', status: 'new', href: '/x', attempt: { state: 'saving', chart: '8', internalId: '80' } },
      { id: 'c', status: 'new' }, { id: 'd', status: 'spam', doneAt: '3' }] };
    const store = { raw: { readSecure: () => JSON.parse(JSON.stringify(ix)), writeSecure: (_n, v) => { ix = JSON.parse(JSON.stringify(v)); } } };
    const b = F.snapshot(store); assert.deepStrictEqual(b.map((x) => x.id), ['a', 'b', 'd']); assert.ok(!/secret/.test(JSON.stringify(b)), 'no fax text or names');
    ix = { v: 4, seeded: 's', items: [] }; F.restore(store, b); let m = Object.fromEntries(ix.items.map((x) => [x.id, x])); assert.strictEqual(ix.seeded, 's');
    assert.ok(m.a.status === 'filed' && m.a.pruned && m.a.filed.chart === '7'); assert.ok(m.b.status === 'new' && m.b.attempt.state === 'uncertain' && m.b.attempt.internalId === '80' && m.b.download === 'pending'); assert.strictEqual(m.d.status, 'spam');
    const once = JSON.stringify(ix); assert.strictEqual(F.restore(store, b), 0); assert.strictEqual(JSON.stringify(ix), once, 'restoring twice changes nothing');
    ix = { items: [{ id: 'a', status: 'new', download: 'done' }, { id: 'b', status: 'filed', filed: { chart: '9' } }, { id: 'd', status: 'new', doneAt: null }] }; F.restore(store, b); m = Object.fromEntries(ix.items.map((x) => [x.id, x]));
    assert.strictEqual(m.a.status, 'filed'); assert.strictEqual(m.b.filed.chart, '9', 'filed here stays as it is'); assert.strictEqual(F.restore(store, undefined), 0, 'older backups still restore');
    assert.ok(/faxRecords: faxRecords\.snapshot\(store\)/.test(R('backups.js')) && /faxRecords\.restore\(store, b\.faxRecords\)/.test(R('backups.js')) && /"faxrecords\.js"/.test(R('package.json')));
  }
  // ---- "Seen" in Team Chat: two people, one made-up Google Chat.
  { const msgs = [], eyes = {}; let refuse = 0; const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
    const person = (id, email) => { const files = { 'google-key.bin': { clientId: 'x', secret: 's' }, 'chat-token.bin': { refresh: 'r', email } }, set = { chat: { space: 'spaces/T', me: id, ids: { 'users/1': 'Almas', 'users/2': 'Maria' } } }, calls = [];
      const store = { settings: { get: () => JSON.parse(JSON.stringify(set)), set: (s) => Object.assign(set, s) }, raw: { readSecure: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f), writeSecure: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); } } };
      const fetchFn = async (url, o = {}) => { const m = o.method || 'GET', u = url.replace('https://chat.googleapis.com/v1/', ''); calls.push(`${m} ${u}`);
        if (/oauth2/.test(url)) return res(200, { access_token: 'a', expires_in: 3600 }); if (/\/reactions$/.test(u)) { if (refuse) return res(refuse, { error: { message: 'no' } }); eyes[u.replace('/reactions', '')] = 1; return res(200, {}); }
        if (/messages\?/.test(u)) { const f = new URL(url).searchParams.get('filter'), after = f ? f.match(/"(.+)"/)[1] : ''; return res(200, { messages: msgs.filter((x) => x.createTime > after).reverse() }); }
        const one = msgs.find((x) => x.name === u); return one ? res(200, { ...one, emojiReactionSummaries: eyes[u] ? [{ emoji: { unicode: '\u{1F440}' }, reactionCount: 1 }] : undefined }) : res(200, {}); };
      return { chat: require('../main/chat')({ store, shell: {}, fetchFn }), calls }; };
    const A = person('users/1', 'almas.baig@ruhwellmed.com'), M = person('users/2', 'admin@ruhwellmed.com'), say = (from, n) => msgs.push({ name: `spaces/T/messages/${n}`, text: n, createTime: `2027-01-01T00:00:0${n}Z`, sender: { name: from } });
    say('users/1', '1'); say('users/1', '2'); await A.chat.sync(); await M.chat.sync(); assert.strictEqual(await A.chat.checkSeen(), false); assert.ok(!A.chat.list().items.some((x) => x.seen));
    refuse = 403; assert.strictEqual(await M.chat.sendSeen(), false); refuse = 0; const M2 = person('users/2', 'admin@ruhwellmed.com'); await M2.chat.sync();
    assert.strictEqual(await M2.chat.sendSeen(), true); assert.strictEqual(await M2.chat.sendSeen(), false); assert.strictEqual(M2.calls.filter((c) => /reactions/.test(c)).length, 1, 'marked once'); assert.deepStrictEqual(Object.keys(eyes), ['spaces/T/messages/2'], 'only the newest');
    assert.strictEqual(await A.chat.checkSeen(), true); assert.deepStrictEqual(A.chat.list().items.map((x) => x.seen), [false, true]); const n = A.calls.length; assert.strictEqual(await A.chat.checkSeen(), false); assert.strictEqual(A.calls.length, n, 'nothing more to ask');
    say('users/1', '3'); await A.chat.sync(); assert.strictEqual(await A.chat.checkSeen(), false); assert.deepStrictEqual(A.chat.list().items.map((x) => x.seen), [false, true, false], 'a newer one is not seen yet');
    assert.ok(/if \(chatInFront\(\)\) chat\.sendSeen/.test(R('main.js')), 'only when the chat is really in front');
  }
  // ---- Outbox: badges and lists never carry attachments, and stay right after a change.
  { const src = R('outbox.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-')), file = path.join(dir, 'outbox.bin'); let reads = 0;
    const store = { raw: { file: () => file, readSecure: () => { reads++; return JSON.parse(fs.readFileSync(file, 'utf8')); } } }; fs.writeFileSync(file, JSON.stringify({ items: [{ id: '1', kind: 'email', status: 'scheduled', payload: { subject: 'S', html: 'H', attachments: [{ b64: 'x'.repeat(1000) }] } }] }));
    const ctx = { store, FILE: 'outbox.bin', require, JSON }; vm.createContext(ctx); vm.runInContext("const all = () => store.raw.readSecure(FILE).items || [];\n" + cut(src, 'let lightKept', 'const save = ') + cut(src, 'const size = ', '\nasync function tick') + '\nthis.light = light; this.counts = counts;', ctx);
    ctx.counts(); ctx.counts(); assert.strictEqual(reads, 1); assert.ok(!/xxx|"H"/.test(JSON.stringify(ctx.light())) && /"S"/.test(JSON.stringify(ctx.light())));
    fs.writeFileSync(file, JSON.stringify({ items: [] })); assert.strictEqual(ctx.counts().pending, 0, 'a change (a restore too) is read again'); fs.rmSync(dir, { recursive: true, force: true }); }
  // ---- Patient panel: only a patient we're sure of; it changes nothing.
  { const pk = R('renderer/js/peek.js'), ctx = { esc: (s) => String(s), $: () => null, document: { addEventListener() {} }, idx: { nameN: { 'nora bell': 1, 'sam reyes': 2 } }, patients: [{ key: 'k', first: 'Nora', last: 'Bell' }, { key: 'x', first: 'Sam', last: 'Reyes' }, { key: 'y', first: 'Sam', last: 'Reyes' }] };
    vm.createContext(ctx); vm.runInContext(pk + '\nthis.recByName = recByName; this.peekAttr = peekAttr;', ctx); assert.strictEqual(ctx.recByName(' nora BELL ').key, 'k'); assert.strictEqual(ctx.recByName('Sam Reyes'), null, 'two patients with one name: no guess'); assert.strictEqual(ctx.peekAttr(null), '');
    assert.deepStrictEqual([...new Set(pk.match(/window\.api\.\w+/g))], ['window.api.patientTimeline'], 'reads only'); }
  // ---- Drawings: every one asked for exists.
  { const art = R('renderer/looks/new/art.js'), ctx = {}; vm.createContext(ctx); vm.runInContext(art + '\nthis.ART = ART;', ctx); const used = new Set(); for (const f of require('./src-of').allJs()) for (const m of R('renderer/js/' + f).matchAll(/emptyArt\(([^;]*?)\)\}/g)) for (const k of m[1].matchAll(/\? '(\w+)' : '(\w+)'|^'(\w+)'$/g)) [k[1], k[2], k[3]].filter(Boolean).forEach((x) => used.add(x));
    assert.ok(used.size >= 6, [...used].join()); for (const k of used) assert.ok(/^<svg/.test(ctx.ART.empty[k] || ''), k); assert.ok(/^<svg/.test(ctx.ART.welcome)); }
  // ---- The split: every screen file is loaded once, and the unused styles are gone.
  { const html = R('renderer/index.html'); for (const f of require('./src-of').allJs()) if (f !== 'capture.js') assert.strictEqual(html.split(`js/${f}"`).length, 2, f); assert.ok(!/\.tile\b/.test(['components.css', 'motion.css', 'theme/base.css', 'theme/ios.css', 'theme/brand.css'].map((f) => R('renderer/styles/' + f)).join('')));
    assert.ok(!/readPending/.test(R('rxnt/chart-upload.js')) && typeof require('../rxnt/chart-upload') === 'function'); }
  console.log('v3143c ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
