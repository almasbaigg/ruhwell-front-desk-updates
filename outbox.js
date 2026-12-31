// Outbox: texts and emails that go out later ("Send later", or held by quiet hours).
// Kept encrypted on this computer. Sent only while the app is running; if the computer was asleep, they go out
// when it wakes, but never inside quiet hours. Nothing is ever sent twice: an item is marked "sending" before it
// goes, and one that was mid-send when the app closed is shown as "Check this one" instead of being re-sent.
const store = require('./store');
const FILE = 'outbox.bin';
let senders = {}, onChange = () => {}, timer = null, busy = false, canSend = () => true;

const inFlight = new Set();   // ids being sent right now (so a stuck one can be told apart)
const all = () => store.raw.readSecure(FILE, { items: [] }).items || [];
// The same list without emails' text and attachments, for counts and lists (3.14.3): kept until the file changes, so a badge
// or a sync doesn't unlock megabytes of attachments each time.
let lightKept = null;
function light() {
  let k = ''; try { const s = require('fs').statSync(store.raw.file(FILE)); k = `${s.mtimeMs}|${s.size}`; } catch {}
  if (k && lightKept && lightKept.k === k) return lightKept.items;
  const items = all().map((x) => ({ ...x, payload: x.kind === 'email' ? { subject: x.payload && x.payload.subject } : x.payload }));
  lightKept = k && items.length ? { k, items } : null; return items;
}
const save = (items) => { lightKept = null; saveNow(items); };
const saveNow = (items) => { store.raw.writeSecure(FILE, { items }); onChange(); };
const quiet = () => ({ start: 8, end: 20, days: [1, 2, 3, 4, 5, 6], ...(store.settings.get().quietHours || {}) });

// Allowed to send at this moment? (start/end in hours, local time; days 0 = Sunday)
function allowed(d = new Date(), q = quiet()) {
  const h = d.getHours() + d.getMinutes() / 60;
  return q.days.includes(d.getDay()) && h >= q.start && h < q.end;
}
// The next moment sending is allowed, at or after d.
function nextAllowed(d = new Date(), q = quiet()) {
  if (allowed(d, q)) return d;
  const t = new Date(d);
  for (let i = 0; i < 8; i++) {
    const start = new Date(t); start.setHours(Math.floor(q.start), Math.round((q.start % 1) * 60), 0, 0);
    if (q.days.includes(start.getDay()) && start > d) return start;
    t.setDate(t.getDate() + 1); t.setHours(0, 0, 0, 0);
  }
  return d;   // no allowed days configured: don't hold forever
}

function add(item) {
  const items = all();
  // The same submission (double click, a retried call) is only ever queued once.
  if (item.id) { const dup = items.find((x) => x.id === item.id); if (dup) return dup; }
  const at = new Date(item.sendAt || Date.now());
  const it = { id: item.id ? String(item.id).slice(0, 80) : `ob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), status: 'scheduled',
    kind: item.kind, label: String(item.label || '').slice(0, 120), to: String(item.to || '').slice(0, 200), payload: item.payload,
    sendAt: (item.respectQuiet === false ? at : nextAllowed(at)).toISOString(), respectQuiet: item.respectQuiet !== false };
  items.push(it); save(items); kick();
  return it;
}
// A send the app can't be sure about (it closed mid-send): shown as "Check this one", never sent by itself (3.9.8).
function addUncertain(item) {
  const items = all(); if (item.id && items.some((x) => x.id === item.id)) return null;
  const it = { id: item.id || `un-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), kind: item.kind || 'text', label: String(item.label || '').slice(0, 120), to: String(item.to || '').slice(0, 200),
    payload: item.payload || {}, sendAt: new Date().toISOString(), respectQuiet: true, status: 'uncertain', error: item.error || 'Not sure this went out. Check Sent before sending again.', doneAt: new Date().toISOString() };
  items.push(it); save(items); return it;
}
function update(id, fields) { const items = all(); const i = items.findIndex((x) => x.id === id); if (i < 0) return null; items[i] = { ...items[i], ...fields }; save(items); return items[i]; }
function cancel(id) { const it = all().find((x) => x.id === id); if (!it || it.status !== 'scheduled') return false; update(id, { status: 'cancelled', cancelledAt: new Date().toISOString() }); return true; }
function sendNow(id) { const it = all().find((x) => x.id === id); if (!it || it.status !== 'scheduled') return false; update(id, { sendAt: new Date().toISOString(), respectQuiet: false }); kick(); return true; }
function reschedule(id, when) { const it = all().find((x) => x.id === id); if (!it || it.status !== 'scheduled') return false; update(id, { sendAt: nextAllowed(new Date(when)).toISOString(), respectQuiet: true }); return true; }
// Shown in the Scheduled list: everything waiting, plus the last 7 days of results.
function list() {
  const week = Date.now() - 7 * 864e5;
  return light().filter((x) => x.status === 'scheduled' || x.status === 'uncertain' || new Date(x.doneAt || x.createdAt) > week)
    .map(({ payload, ...x }) => ({ ...x, preview: payload && (payload.subject || (payload.items && payload.items[0] && payload.items[0].message) || '') }))
    .sort((a, b) => (a.status === 'scheduled') - (b.status === 'scheduled') || new Date(a.sendAt) - new Date(b.sendAt));
}
// Counts messages, not jobs: a batch of three scheduled texts counts as 3.
const size = (x) => (x.kind !== 'email' && x.payload && Array.isArray(x.payload.items) ? x.payload.items.filter((i) => !i.sentAt && !i.uncertainAt && !i.skippedAt).length : 1);   // still to go (3.9.6; skipped duplicates aren't, 3.11)
// All three counts from one read of the outbox (3.10, review 7: six reads of the same file per change).
function counts() { const sch = light().filter((x) => x.status === 'scheduled'); const n = (f) => sch.filter(f).reduce((a, x) => a + size(x), 0);
  return { pending: n(() => true), email: n((x) => x.kind === 'email'), text: n((x) => x.kind !== 'email') }; }
const pending = (kind) => light().filter((x) => x.status === 'scheduled' && (!kind || (kind === 'email' ? x.kind === 'email' : x.kind !== 'email'))).reduce((n, x) => n + size(x), 0);

async function tick() {
  if (busy) return; busy = true;
  try {
    // A send whose final result couldn't be saved stays "sending" with nothing working on it: mark it "not sure" (never
    // re-sent) as soon as saving works again (3.9.6; before, it sat stuck until a restart).
    try { const stuck = all().filter((x) => x.status === 'sending' && !inFlight.has(x.id));
      for (const x of stuck) update(x.id, { status: 'uncertain', error: "The app couldn't save how this send ended. Check Sent before sending again.", doneAt: new Date().toISOString() }); } catch {}
    for (let guard = 0; guard < 100; guard++) {
      if (store.settings.broken && store.settings.broken()) break;   // sending hours unknown (settings damaged): hold everything
      const now = new Date();
      const due = all().find((x) => x.status === 'scheduled' && new Date(x.sendAt) <= now && canSend(x.kind));
      if (!due) break;
      // Quiet hours can start while an item waits (asleep through the evening): hold it to the next morning.
      if (due.respectQuiet !== false && !allowed(now)) { const n = nextAllowed(now); update(due.id, { sendAt: (n > now ? n : new Date(now.getTime() + 3600e3)).toISOString() }); continue; }
      const fn = senders[due.kind];
      if (!fn) { update(due.id, { status: 'failed', error: 'Unknown kind', doneAt: now.toISOString() }); continue; }
      // Claimed first, and the claim must be saved and read back as "sending": if this computer can't save it, nothing
      // is sent (a restart would otherwise find it still "scheduled" and send it again).
      let claimed = null; try { claimed = update(due.id, { status: 'sending', startedAt: now.toISOString() }); } catch { claimed = null; }
      const check = claimed && all().find((x) => x.id === due.id);
      if (!check || check.status !== 'sending') break;
      let r;
      inFlight.add(due.id);
      try { r = await fn(due.payload, due); } catch (e) { r = { ok: false, error: e.message, code: e.code }; }
      let saveFailed = false;
      try {
      // Offline / signed out: try again in 10 minutes (still scheduled), anything else is a real failure.
      if (!r.ok && r.code === 'HELD') { update(due.id, { status: 'scheduled', sendAt: nextAllowed(new Date(Date.now() + 60000)).toISOString() }); continue; }
      // An automatic retry never carries a "send now anyway" past sending hours: that choice was for that moment only (3.9.6).
      if (!r.ok && (r.code === 'OFFLINE' || r.code === 'SIGNED_OUT' || r.code === 'LOCKED') && (due.tries || 0) < 12) update(due.id, { status: 'scheduled', tries: (due.tries || 0) + 1, sendAt: new Date(Date.now() + 10 * 60000).toISOString(), error: r.error, respectQuiet: true });
      // The provider may already have it (a timeout or server error after submitting): never send again on our own.
      else if (!r.ok && r.code === 'UNCERTAIN') update(due.id, { status: 'uncertain', error: r.error || 'Not sure it went out. Check Sent before sending again.', doneAt: new Date().toISOString() });
      else update(due.id, { status: r.ok ? 'sent' : 'failed', error: r.ok ? '' : r.error || 'Failed', doneAt: new Date().toISOString(), result: r.partial || undefined });
      } catch { saveFailed = true; } finally { inFlight.delete(due.id); }
      if (saveFailed) break;   // couldn't save the result: picked up as "not sure" on the next tick (never re-sent)
    }
  } finally { busy = false; }
}
function kick() { setTimeout(() => tick().catch(() => {}), 200); }

function start(opts) {
  senders = opts.senders || {}; onChange = opts.onChange || (() => {}); if (opts.canSend) canSend = opts.canSend;
  // Anything caught mid-send when the app last closed: don't guess, ask.
  const items = all(); let changed = false;
  for (const x of items) if (x.status === 'sending') { x.status = 'uncertain'; x.error = 'The app closed while this was sending. Check whether it went out.'; changed = true; }
  // Keep 60 days.
  const keep = items.filter((x) => x.status === 'scheduled' || x.status === 'uncertain' || new Date(x.doneAt || x.createdAt) > Date.now() - 60 * 864e5);
  if (changed || keep.length !== items.length) save(keep);
  clearInterval(timer); timer = setInterval(() => tick().catch(() => {}), 30000);
  kick();
}

const get = (id) => all().find((x) => x.id === id) || null;
// Saved and read back; false if it didn't stick (the caller must not carry on as if it did).
function setPayload(id, payload) {
  const items = all(); const i = items.findIndex((x) => x.id === id); if (i < 0) return false;
  items[i].payload = payload;
  try { store.raw.writeSecure(FILE, { items }); } catch { return false; }
  const back = all().find((x) => x.id === id); return !!back && JSON.stringify(back.payload) === JSON.stringify(payload);
}
module.exports = { get, setPayload, start, add, addUncertain, cancel, sendNow, reschedule, list, pending, counts, allowed, nextAllowed, quiet, tick, dismiss: (id) => update(id, { status: 'checked', doneAt: new Date().toISOString() }) };
