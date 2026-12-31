// 3.11: review 8 findings as behaviour tests (modelled on ChatGPT's e-review8, rewritten for this suite).
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const part = (file, start, end = '\n}') => { const s = R(file), a = s.indexOf(start), b = s.indexOf(end, a); assert.ok(a >= 0 && b > a, 'not found: ' + start); return s.slice(a, b + end.length); };
const no = () => {};
(async () => {
  // Done covers only the messages that were on screen: one that arrived after is still new.
  { const cb = {}; const ctx = { store: { callbacks: { get: () => cb, set: (v) => Object.assign(cb, v) } }, Date };
    vm.runInNewContext(part('comms.js', 'function doneMap(') + '\n' + part('comms.js', 'function markDone(', '\n'), ctx);
    const seen = Date.now() - 60000; ctx.markDone('t', '5125550101', seen);
    const at = ctx.doneMap()['t:5125550101']; assert.ok(at <= seen + 1 && at > seen - 5, 'done stops at the last message seen');
    ctx.markDone('t', '5125550101', seen - 30000); assert.strictEqual(ctx.doneMap()['t:5125550101'], at, 'never moves back'); }
  // Skipped duplicates aren't counted as waiting.
  { const ctx = { light: () => [{ kind: 'text', status: 'scheduled', payload: { items: [{ skippedAt: 1 }, {}] } }] };
    assert.strictEqual(vm.runInNewContext(part('outbox.js', 'const size =', 'const pending =').replace(/const pending =$/, '') + ';counts().text', ctx), 1); }
  // Quick Capture: Return that picks an input-method suggestion isn't taken; more typed while saving stays.
  { const t = { value: 'x', focus: no }, h = { textContent: '' }; let calls = 0, done;
    vm.runInNewContext(R('renderer/js/capture.js'), { document: { getElementById: (id) => (id === 't' ? t : h) }, window: { addEventListener: no, api: { captureClose: () => { t.closed = true; }, checklistAdd: () => { calls++; return new Promise((r) => { done = r; }); } } }, setTimeout, clearTimeout });
    let cancelled = false; await t.onkeydown({ key: 'Enter', isComposing: true, preventDefault: () => { cancelled = true; } });
    assert.ok(!cancelled && calls === 0, 'IME Return left alone');
    const a = t.onkeydown({ key: 'Enter', preventDefault: no }); t.value = 'x and more'; done(); await a;
    assert.strictEqual(t.value, 'x and more'); assert.ok(!t.closed, 'stays open with the new text'); }
  // Wrap Up: tomorrow not loaded = no all-clear.
  { let html = ''; const el = { querySelectorAll: () => [] };
    const ctx = { lastToday: { items: [], range: {}, failed: [] }, laneCountsFrom: () => ({}), todaySync: { accounts: {} }, staleSources: () => [], ymd: () => '', addDays: () => 't', category: no,
      window: { api: { outboxList: async () => [] } }, $: () => el, closeModal: no, I: {}, esc: String, fmtTime: String, openModal: (s) => { html = s; }, loadToday: no };
    await vm.runInNewContext(part('renderer/js/today-data.js', 'async function openCheckout(') + '\nopenCheckout()', ctx);
    assert.ok(!/all caught up/.test(html) && /hasn't loaded yet/.test(html)); }
  // Follow-up reminders are made by the sender once RingRx accepted the text (now or scheduled), once per text.
  const snd = R('main/sending.js');
  assert.ok(/followUp\(res, `\$\{opts\.journal \|\| opts\.opId \|\| 'now'\}/.test(snd) && /followMade\.has\(key\)/.test(snd), 'sender makes the reminder');
  assert.ok(!/checklistAdd\(`Follow up: no reply/.test(R('renderer/js/send.js')), 'screen no longer makes it (a failure there stopped the "sent" screen)');
  // Conversation: the reply box carries its number; send refuses a mismatch; refresh leaves the box in the page.
  const tx = R('renderer/js/texts.js');
  assert.ok(/\$\('tx-comp'\)\.dataset\.phone = phone/.test(tx) && /comp\.dataset\.phone !== phone \|\| pane\.dataset\.shown !== phone \|\| txOpen !== phone/.test(tx));
  assert.ok(/keep = same && !!comp0 && comp0\.dataset\.phone === phone/.test(tx) && !/oldComp\.remove\(\)/.test(tx), 'reply box never taken out on refresh');
  // RxNT: errors as kinds only; redirect has its own outcome and is retried; keep-alive answer kept.
  const rx = require('./rx-src')();
  assert.ok(/trace\.push\('error:' \+ kindOf\(e\)\)/.test(rx) && !/String\(\(e && e\.message\) \|\| e\)\.slice/.test(rx), 'no free text in diagnostics');
  assert.ok(/return 'redirect';/.test(rx) && /r === 'redirect' \|\|/.test(rx) && /for \(const wait of \[15000, 45000\]\)/.test(rx));
  assert.ok(/session_\.ping = out; return out;/.test(rx) && /login_redirect/.test(rx));
  assert.ok(/if \(c\.bad\) await call\(win, fillLoginOnly, c\.u, c\.p\); else await call\(win, autofillStep, c\.u, c\.p, true\)/.test(rx), 'sign-in window fills (and sends unless marked wrong)');
  console.log('e-review8 OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
