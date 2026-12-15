// Calls & texts: everything the practice line sends and receives, from RingRx, organized into one
// conversation per phone number, plus what still needs a reply or a callback.
const store = require('./store');
const ringrx = require('./ringrx');

const DAY = 864e5;
const { phone10: d10 } = require('./shared');   // a full number or ''
const { STOP_RE } = require('./shared');   // shared with the last check before a send (3.9.7)
const CONFIRM_RE = /^\s*(c|confirm|confirmed|yes|y)\s*[.!]*\s*$/i;
let running = false;

// A call is a voicemail only when RingRx has the message. Each message is matched to at most one call and
// each call to at most one message: a mailbox call from the same number that started up to 15 minutes before
// the message, and only when that pairing is the closest both ways. Anything else gets its own voicemail row.
function attachVoicemails(list, vms) {
  const cands = [];
  for (const v of vms) {
    const t = new Date(v.at).getTime();
    for (const c of list) {
      if (!c.inbound || !c.toMailbox || c.phone !== v.phone) continue;
      const d = t - new Date(c.at).getTime();
      if (d >= -2 * 60000 && d <= 15 * 60000) cands.push({ v, c, d: Math.abs(d) });
    }
  }
  const usedV = new Set(), usedC = new Set();
  for (const x of cands.sort((a, b) => a.d - b.d)) {
    if (usedV.has(x.v.id) || usedC.has(x.c.id)) continue;
    const closerForCall = cands.some((y) => y.c === x.c && y.v !== x.v && !usedV.has(y.v.id) && y.d < x.d);
    const closerForVm = cands.some((y) => y.v === x.v && y.c !== x.c && !usedC.has(y.c.id) && y.d < x.d);
    if (closerForCall || closerForVm) continue;
    usedV.add(x.v.id); usedC.add(x.c.id);
    Object.assign(x.c, { voicemail: true, missed: true, transcription: x.v.transcription, vmId: x.v.id, media: x.v.media, vmSecs: x.v.secs || 0, vmAt: x.v.at, vmUnread: x.v.unread !== false });
  }
  for (const v of vms) if (!usedV.has(v.id)) list.push({ id: 'vm-' + v.id, inbound: true, phone: v.phone, at: v.at, secs: 0, answered: false, voicemail: true, missed: true, transcription: v.transcription, vmId: v.id, media: v.media, vmSecs: v.secs || 0, vmAt: v.at, vmUnread: v.unread !== false });
  for (const c of list) if (c.toMailbox && !c.voicemail) c.noMessage = true;   // went to voicemail, no message left
  return list;
}

// Pull texts, voicemails, calls and contacts from RingRx (last 90 days). Returns new inbound texts for reply handling.
async function sync(pid) {
  bust();
  if (running || !pid || !ringrx.status(pid).connected) return { skipped: true };
  running = true;
  const since = Date.now() - 90 * DAY, keep = (x) => new Date(x.at) >= since, readStart = Date.now();
  const prevTexts = store.ringrxHistory.get(), prevCalls = store.calls.get();
  let fresh = [], ok = true, textsOk = false;
  try {
    const [msgs, calls, contacts] = await Promise.all([
      ringrx.messages(pid, new Date(since).toISOString()), ringrx.calls(pid, 90), ringrx.contacts(pid).catch(() => null),
    ]);
    if (msgs === null) { ok = false; store.ringrxHistory.set({ ...prevTexts, error: 'unavailable', failedAt: new Date().toISOString() }); }
    else {
      const texts = msgs.filter((m) => m.kind === 'text');
      // "New" = not yet processed for STOP/START/YES (kept separately from the text history, so a crash between
      // saving the history and handling a reply can't skip a STOP). Starts from what was already in the history.
      const ib = store.inbound.get();
      if (!Array.isArray(ib.processed)) store.inbound.set({ ...ib, processed: (prevTexts.items || []).filter((m) => m.inbound).map((m) => m.id).slice(-8000) });
      const done = new Set(store.inbound.get().processed || []);
      fresh = texts.filter((m) => m.inbound && !done.has(m.id));
      store.ringrxHistory.set({ items: texts.filter(keep), at: new Date().toISOString(), error: null, v: 2 });
      textsOk = true;
    }
    if (calls === null) { ok = false; store.calls.set({ ...prevCalls, error: 'unavailable', failedAt: new Date().toISOString() }); }
    else {
      const list = calls.filter(keep);
      const vms = msgs === null ? (prevCalls.vms || []) : (msgs || []).filter((m) => m.kind === 'voicemail' && keep(m)).map((m) => ({ id: m.id, phone: m.phone, at: m.at, transcription: m.transcription || '', media: m.media || '', secs: m.secs || 0, unread: !!m.unread }));
      attachVoicemails(list, vms);
      store.calls.set({ items: list, vms, at: new Date().toISOString(), error: null, v: 2 });
    }
    if (contacts) store.ringrxContacts.set({ items: contacts.filter((c) => c.type !== 'directory'), at: new Date().toISOString() });
  } catch (e) {
    ok = false;
    try { store.ringrxHistory.set({ ...store.ringrxHistory.get(), error: 'failed', failedAt: new Date().toISOString() }); } catch {}
  } finally { running = false; bust(); }
  // A failed pull keeps the old texts/calls but says so (their "at" stays at the last success).
  try { spamCleanup(); } catch {}
  return { fresh, ok, textsOk, readStart };
}

// Who is behind a number: RxNT patient(s) (main phone or a linked extra number), else a RingRx contact.
function directory() {
  const byPhone = {};
  for (const p of Object.values(store.patients.all())) {
    for (const ph of [p.phone, ...(p.otherPhones || [])].map(d10).filter(Boolean)) (byPhone[ph] = byPhone[ph] || []).push(p);
  }
  const contacts = {};
  for (const c of store.ringrxContacts.get().items || []) for (const n of c.numbers) contacts[n] = c;
  return (phone) => {
    const hits = byPhone[phone] || [];
    if (hits.length === 1) { const p = hits[0]; return { kind: p.pending ? 'pending' : 'patient', name: `${p.first || ''} ${p.last || ''}`.trim() || phone, key: p.key, dnt: !!p.dnt }; }
    if (hits.length > 1) return { kind: 'shared', name: hits.map((p) => p.first || p.last).filter(Boolean).slice(0, 3).join(', '), keys: hits.map((p) => p.key), count: hits.length, dnt: hits.some((p) => p.dnt) || optedOut(phone) };
    if (contacts[phone]) return { kind: 'contact', name: contacts[phone].name, org: contacts[phone].org };
    return { kind: 'unknown', name: '' };
  };
}

// One timeline per phone number: texts both ways (Front Desk and RingRx app) plus calls and voicemails.
// The combined timeline is read from several encrypted files; it is kept for a few seconds so the badges,
// Today and the lists don't each decrypt everything again. Anything that changes it clears it (bust).
let evCache = null;
const bust = () => { evCache = null; };
function events() { const ver = store.raw.version(); if (evCache && evCache.ver === ver && Date.now() - evCache.at < 4000) return evCache.v; const v = buildEvents(); evCache = { at: Date.now(), ver, v }; return v; }
function buildEvents() {
  const local = store.log.all().filter((h) => h.ok && h.channel !== 'email').map((h) => ({ id: 'fd-' + h.at + h.phone, type: 'text', inbound: false, phone: d10(h.phone), at: h.at, body: h.message || '', via: 'Front Desk', by: h.sentBy || '', template: h.template || '' }));
  const rr = (store.ringrxHistory.get().items || []).filter((m) => m.v !== undefined || m.kind || true).map((m) => ({ id: m.id, type: 'text', inbound: !!m.inbound, phone: m.phone, at: m.at, body: m.body || '', via: m.inbound ? '' : 'RingRx', unread: m.unread }));
  // A text sent from Front Desk also shows up in RingRx's sent folder: keep the Front Desk copy.
  // Same number, same words, within 10 minutes; each Front Desk copy hides at most one RingRx copy.
  const nb = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(), used = new Set();
  const outRR = rr.filter((m) => {
    if (m.inbound) return false;
    const h = local.find((x) => !used.has(x.id) && x.phone === m.phone && nb(x.body) === nb(m.body) && Math.abs(new Date(x.at) - new Date(m.at)) < 10 * 60000);
    if (h) { used.add(h.id); return false; }
    return true;
  });
  const calls = (store.calls.get().items || []).map((c) => ({ ...c, type: c.voicemail ? 'voicemail' : 'call' }));
  return [...local, ...outRR, ...rr.filter((m) => m.inbound), ...calls].filter((e) => e.phone);
}

// Done marks: "<phone>@<time>" — anything from them before that time is handled.
function doneMap() {
  const m = {};
  for (const d of store.callbacks.get().done || []) { const [k, at] = String(d).split('@'); if (at) m[k] = Math.max(m[k] || 0, Number(at)); }
  return m;
}
const recentOpen = (e, handledAt) => new Date(e.at).getTime() > (handledAt || 0) && Date.now() - new Date(e.at) < 14 * DAY;

// Texts tab: one conversation per number (texts only), newest first.
// "Needs reply" = their last text came after our last text, isn't STOP/confirm, and wasn't marked done.
const CLOSER_RE = /^(?:(?:ok(?:ay)?|k|kk|thanks?(?: (?:so much|you(?: so much| very much)?))?|thank you(?: so much| very much)?|thx|ty|great|perfect|awesome|sounds good|got it|will do|see you(?: then| soon)?|you too|have a (?:good|great) (?:day|one|weekend)|appreciate it|cool|yes thanks?|ok thanks?|ok thank you|okay thank you)[\s!.,]*(?:-\s*\w+)?|[\p{Extended_Pictographic}\s]+)$/iu;
function textThreads(days = 30) {
  const who = directory(), done = doneMap(), cbk = store.callbacks.get(), seen = cbk.seen || {}, force = cbk.unreadForce || {}, skip = ignored(), since = Date.now() - days * DAY, by = {};
  for (const e of events().filter((x) => x.type === 'text')) (by[e.phone] = by[e.phone] || []).push(e);
  const out = [];
  for (const [phone, list] of Object.entries(by)) {
    list.sort((a, b) => new Date(a.at) - new Date(b.at));
    const last = list[list.length - 1];
    if (new Date(last.at) < since) continue;
    const lastOut = [...list].reverse().find((e) => !e.inbound), lastIn = [...list].reverse().find((e) => e.inbound);
    const open = list.filter((e) => e.inbound && (!lastOut || new Date(e.at) > new Date(lastOut.at)) && !STOP_RE.test(e.body) && !CONFIRM_RE.test(e.body) && recentOpen(e, done['t:' + phone]));
    // "Thank you", "Ok", "👍", "Sounds good"... after we've texted them: a closer, not something to answer.
    const closer = lastOut && open.length && open.every((e) => CLOSER_RE.test(String(e.body || '').trim()));
    const w = who(phone), spam = isSpam(phone, w);
    const answer = lastIn && last.inbound ? answerOf(lastIn, list, done['t:' + phone]) : lastIn ? answerOf(lastIn, list, done['t:' + phone]) : null;
    out.push({ phone, who: w, spam, answer, last: { inbound: last.inbound, at: last.at, body: last.body },
      lastIn: lastIn ? { at: lastIn.at, body: lastIn.body } : null,
      lastSent: lastOut ? { at: lastOut.at, body: lastOut.body } : null, needs: open.length && !closer && !w.dnt && !skip.has(phone) && !spam ? 'reply' : null, closer: !!closer, ignored: skip.has(phone), needsAt: open.length ? open[open.length - 1].at : null, unread: spam ? 0 : Math.max(force[phone] ? 1 : 0, list.filter((e) => e.inbound && e.unread !== false && new Date(e.at) > (seen[phone] || 0)).length), readAt: seen[phone] || null, doneAt: done['t:' + phone] || null, count: list.length });
  }
  return out.sort((a, b) => new Date(b.last.at) - new Date(a.last.at));
}

// Calls tab: every call (and voicemail) with who it was, plus which still need a callback:
// a missed call or voicemail with no later call out or text to that number, not marked done.
function callList(days = 30) {
  const who = directory(), done = doneMap(), skip = ignored(), since = Date.now() - days * DAY, heard = store.callbacks.get().heard || {};
  const all = events();
  const calls = all.filter((e) => e.type !== 'text').sort((a, b) => new Date(b.at) - new Date(a.at));
  const dueSeen = new Set();
  return calls.filter((c) => new Date(c.at) >= since).map((c) => {
    let due = false; const w = who(c.phone), spam = isSpam(c.phone, w);
    if (c.missed && !spam && !skip.has(c.phone) && !dueSeen.has(c.phone) && recentOpen(c, done['c:' + c.phone])) {
      const t = new Date(c.at);
      const answered = all.some((x) => x.phone === c.phone && new Date(x.at) > t && (!x.inbound || (x.type === 'call' && x.answered)));
      if (!answered) { due = true; dueSeen.add(c.phone); }
    }
    const answer = c.inbound && (c.missed || c.voicemail) ? answerOf(c, all, done['c:' + c.phone]) : null;
    return { ...c, who: w, due, spam, answer, doneAt: c.inbound && (c.missed || c.voicemail) && done['c:' + c.phone] && done['c:' + c.phone] > new Date(c.at) ? done['c:' + c.phone] : null, heardAt: c.voicemail ? heard[c.id] || (c.vmUnread === false ? 'ringrx' : null) : null };
  });
}

function thread(phone) { return events().filter((e) => e.phone === phone && e.type === 'text').sort((a, b) => new Date(a.at) - new Date(b.at)); }
// kind: 't' (texts) or 'c' (calls)
// Snooze (hide an item until a time) and ignore (a number never needs attention: sales, spam).
// Each real "Later" (not "Done here", which is years ahead, and not Bring Back) is counted per item with when it was
// first put off, so it can come back saying "postponed 2×" and offer fewer ways to put it off again.
function snooze(key, until) { const c0 = store.callbacks.get(), now = Date.now();
  if (until > now && until < now + 365 * 864e5) { const L = c0.later || {}, p = L[key] || { n: 0, first: now }; L[key] = { n: p.n + 1, first: p.first, at: now };
    c0.later = Object.fromEntries(Object.entries(L).filter(([, v]) => now - v.at < 60 * 864e5)); store.callbacks.set(c0); }
  // Others whose time just came are left for snoozeTick (so their "Back from Later" notice isn't lost); only this key
  // (when cleared) and very old leftovers go.
  const c = store.callbacks.get(), s = { ...(c.snooze || {}), [key]: until };
  c.snooze = Object.fromEntries(Object.entries(s).filter(([k, t]) => (k === key ? t > Date.now() : t > Date.now() - 864e5))); store.callbacks.set(c); }
// Snoozes whose time has come: moved to "woke" so Today can tag them "Back from Later" for a few hours. Returns how many just woke.
function snoozeTick() {
  const c = store.callbacks.get(), now = Date.now(), due = Object.entries(c.snooze || {}).filter(([, t]) => t <= now);
  c.woke = Object.fromEntries(Object.entries(c.woke || {}).filter(([, t]) => now - t < 4 * 3600e3));
  if (!due.length) { store.callbacks.set(c); return 0; }
  for (const [k, t] of due) { delete c.snooze[k]; c.woke[k] = t; }
  store.callbacks.set(c); return due.length;
}
const woke = () => store.callbacks.get().woke || {};
const laterCounts = () => store.callbacks.get().later || {};
const snoozes = () => Object.fromEntries(Object.entries(store.callbacks.get().snooze || {}).filter(([, t]) => t > Date.now()));
function ignore(phone, on = true) { const c = store.callbacks.get(), set = new Set(c.ignored || []); on ? set.add(phone) : set.delete(phone); c.ignored = [...set]; store.callbacks.set(c); }
const ignored = () => new Set(store.callbacks.get().ignored || []);
// Spam: remembered for good (callbacks store is encrypted and backed up). A patient's number is never treated
// as spam: if a saved spam number turns out to be a patient's, it's taken off the list and flagged once.
const spamMap = () => store.callbacks.get().spam || {};
function markSpam(phone, on = true, force = false) { const c = store.callbacks.get(), m = { ...(c.spam || {}) }; if (on) m[phone] = force ? -Date.now() : Date.now(); else delete m[phone]; c.spam = m; store.callbacks.set(c); }   // negative time = she confirmed it even though it's a patient's number
function spamList() { const who = directory(); return Object.entries(spamMap()).map(([phone, at]) => ({ phone, at: Math.abs(at), forced: at < 0, who: who(phone) })).sort((a, b) => b.at - a.at); }
// Spam numbers that now belong to a patient: un-spam them and report them once.
function spamCleanup(who = directory()) {
  const m = spamMap(), hit = Object.keys(m).filter((ph) => m[ph] > 0 && ['patient', 'pending', 'shared'].includes(who(ph).kind));
  if (!hit.length) return [];
  const c = store.callbacks.get(); c.spam = Object.fromEntries(Object.entries(m).filter(([ph]) => !hit.includes(ph))); c.spamReview = [...new Set([...(c.spamReview || []), ...hit])]; store.callbacks.set(c);
  return hit;
}
const isSpam = (phone, w) => { const v = spamMap()[phone]; return !!v && (v < 0 || !['patient', 'pending', 'shared'].includes((w || {}).kind)); };
// Listened marks for voicemails: id -> time first played (or transcript opened).
function markHeard(id) { const c = store.callbacks.get(); if ((c.heard || {})[id]) return; c.heard = { ...(c.heard || {}), [id]: Date.now() }; const keys = Object.keys(c.heard); if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete c.heard[k]; store.callbacks.set(c); }
function unmarkHeard(id) { const c = store.callbacks.get(); if (c.heard) delete c.heard[id]; store.callbacks.set(c); }
// Mark unread sticks even when RingRx already has the text as read (cleared when it's opened again).
function unmarkSeen(phone) { const c = store.callbacks.get(); if (c.seen) delete c.seen[phone]; c.unreadForce = { ...(c.unreadForce || {}), [phone]: Date.now() }; store.callbacks.set(c); }
// How an incoming call/voicemail/text got answered: the first later call out, text out, or answered call back in.
function answerOf(e, all, handledAt) {
  const t = new Date(e.at);
  const nx = all.filter((x) => x.phone === e.phone && new Date(x.at) > t && (!x.inbound || (x.type === 'call' && x.answered && e.type !== 'text'))).sort((a, b) => new Date(a.at) - new Date(b.at))[0];
  if (nx) return { how: nx.type === 'text' ? 'texted back' : nx.inbound ? 'talked' : 'called back', at: nx.at };
  if (handledAt && handledAt > t.getTime()) return { how: 'handled', at: new Date(handledAt).toISOString() };
  return null;
}
// Read marks: opening a conversation clears its dot (it can still need a reply).
// RingRx ids still marked new, so reading in the app can mark them read in RingRx too.
function unreadRingrxTexts(phone) { return (store.ringrxHistory.get().items || []).filter((m) => m.inbound && m.unread && m.phone === phone).map((m) => m.id); }
function setRingrxRead(ids) {
  bust();
  const set = new Set(ids); if (!set.size) return;
  const h = store.ringrxHistory.get(); h.items = (h.items || []).map((m) => (set.has(m.id) ? { ...m, unread: false } : m)); store.ringrxHistory.set(h);
  const c = store.calls.get(); c.vms = (c.vms || []).map((v) => (set.has(v.id) ? { ...v, unread: false } : v)); c.items = (c.items || []).map((x) => (set.has(x.vmId) ? { ...x, vmUnread: false } : x)); store.calls.set(c);
}
function markSeen(phone) { const c = store.callbacks.get(); c.seen = { ...(c.seen || {}), [phone]: Date.now() }; if (c.unreadForce) delete c.unreadForce[phone]; store.callbacks.set(c); }
// True when an item was marked done after the given time (used for RxNT portal conversations too).
// Undo a "done" (the last few seconds' click): forget when it was marked.
function unmarkDone(kind, id) { const k = `${kind}:${id}@`; const c = store.callbacks.get(); c.done = (c.done || []).filter((d) => !String(d).startsWith(k)); store.callbacks.set(c); }
const doneSince = (key, iso) => (doneMap()[key] || 0) > new Date(iso).getTime();
// through (3.11, review 8): the time of the newest message that was on screen; done covers up to it, so one that
// arrived while Maria was reading still counts as new.
function markDone(kind, phone, through) { const k = `${kind}:${phone}`; const c = store.callbacks.get(), prev = Math.max(0, ...(c.done || []).filter((d) => String(d).startsWith(k + '@')).map((d) => Number(String(d).split('@').pop()) || 0)); const at = Math.max(prev, Number(through) > 0 ? Math.min(Date.now(), Number(through) + 1) : Date.now()); c.done = [...(c.done || []).filter((d) => !String(d).startsWith(k + '@')), `${k}@${at}`].slice(-3000); store.callbacks.set(c); }
// Texts badge = conversations with something unread that still needs a reply (drops as soon as you open one).
// One definition everywhere (sidebar, Today tiles, To do filters): texts needing a reply, calls needing a callback, last 30 days.
const counts = () => ({ texts: textThreads(30).filter((t) => t.needs).length, calls: callList(30).filter((c) => c.due).length });

// Numbers that replied STOP. The number itself is blocked, for everyone who uses it (siblings, a parent's phone).
const optedOut = (phone) => !!((store.inbound.get().optOut || {})[String(phone || '').replace(/\D/g, '').slice(-10)]);
// Removing a STOP is remembered (optIn) so a backup restore can tell a deliberate removal from a lost record.
function clearOptOut(phones) { const st = store.inbound.get(), o = { ...(st.optOut || {}) }, inn = { ...(st.optIn || {}) }; phones.forEach((ph) => { delete o[ph]; inn[ph] = { at: new Date().toISOString() }; }); store.inbound.set({ ...st, optOut: o, optIn: inn }); }
const fullName = (p) => `${p.first || ''} ${p.last || ''}`.trim();

// Replies: STOP blocks the number (always); recent "C" replies confirm the visit that was actually reminded.
// On a number shared by several patients, nothing is pinned on one of them by guesswork.
function handleReplies(fresh, addEvents) {
  if (!fresh || !fresh.length) return;
  const st = store.inbound.get(), all = Object.values(store.patients.all()), events = [];
  const recent = (m) => Date.now() - new Date(m.at) < 3 * DAY;
  // Oldest first, so a later STOP always wins over an earlier START (and vice versa).
  for (const m of [...fresh].sort((a, b) => new Date(a.at) - new Date(b.at))) {
    const hits = all.filter((x) => x.phone === m.phone || (x.otherPhones || []).includes(m.phone)), p = hits.length === 1 ? hits[0] : null;
    const who = hits.length > 1 ? `${hits.map((x) => x.first || x.last).filter(Boolean).slice(0, 3).join(', ')} (shared number)` : p ? fullName(p) : m.phone;
    if (STOP_RE.test(m.body)) {
      const prev = (st.optOut || {})[m.phone];
      if (!prev || new Date(m.at) >= new Date(prev.at)) st.optOut = { ...(st.optOut || {}), [m.phone]: { at: m.at } };
      // A manual do-not-text stays exactly as Maria set it; STOP is recorded on the number (optOut) either way.
      for (const x of hits) if (!x.dnt) store.patients.update(x.key, { dnt: true, dntReason: 'Replied STOP', dntAt: new Date().toISOString() });
      if (!hits.length) store.patients.upsert([{ first: '', last: '', phone: m.phone, phoneSource: 'Typed', dnt: true, dntReason: 'Replied STOP' }]);
      if (recent(m)) events.push({ kind: 'optout', text: `Opted out: ${who} replied STOP`, appt: { first: p?.first, last: p?.last, phone: m.phone } });
    } else if (/^\s*(start|unstop)\s*[.!]?\s*$/i.test(m.body) && (st.optOut || {})[m.phone] && new Date(m.at) > new Date(st.optOut[m.phone].at)) {   // only a START sent after the STOP counts
      // They texted START: texts are allowed again on this number (the standard way to opt back in).
      const o = { ...(st.optOut || {}) }; delete o[m.phone]; st.optOut = o; st.optIn = { ...(st.optIn || {}), [m.phone]: { at: m.at } };
      // Read each contact fresh (a STOP earlier in this same batch already changed it); a block set by hand stays.
      const now = () => hits.map((x) => store.patients.all()[x.key] || x);
      for (const x of now()) if (x.dntReason === 'Replied STOP') store.patients.update(x.key, { dnt: false, dntReason: '' });
      const still = now().some((x) => x.dnt);
      if (recent(m)) events.push({ kind: 'reply', text: `${who} replied START (${still ? 'still marked do not text in the app; change it on the contact if they want texts' : 'texts allowed again'})`, appt: { first: p?.first, last: p?.last, phone: m.phone } });
    } else if (recent(m) && CONFIRM_RE.test(m.body)) {
      // Credit the confirmation to whoever was last texted on this number (the reminder), not just anyone on it.
      // Credit it only to an appointment reminder sent to this number in the last 4 days, and only when exactly
      // one person got one. Otherwise it needs Maria to look (shared numbers, or a YES to something else).
      const rem = store.log.all().filter((h) => h.ok && h.channel !== 'email' && h.phone === m.phone && (h.apptId || /remind/i.test(String(h.templateId || h.template || ''))) && new Date(h.at) <= new Date(m.at) && new Date(m.at) - new Date(h.at) < 4 * DAY);
      const people = [...new Set(rem.map((h) => h.name || ''))];
      if (people.length === 1 && (hits.length <= 1 || rem.every((h) => h.apptId))) {
        const sent = rem.sort((a, b) => new Date(b.at) - new Date(a.at))[0];
        st.confirmed = { ...(st.confirmed || {}), [m.phone]: { at: m.at, name: sent.name, apptId: sent.apptId || null } };
        events.push({ kind: 'confirmed', text: `Confirmed: ${sent.name || who} replied ${m.body.trim()}`, appt: { first: p?.first, last: p?.last, phone: m.phone } });
      } else events.push({ kind: 'reply', text: `Reply needs review: ${who} replied ${m.body.trim()}`, appt: { first: p?.first, last: p?.last, phone: m.phone } });
    } else if (recent(m)) {
      events.push({ kind: 'reply', text: `New text from ${who}`, appt: { first: p?.first, last: p?.last, phone: m.phone } });
    }
  }
  // Marked as handled only now, in the same save as the STOP itself: a crash before this point means the
  // reply is processed again on the next sync (STOP and START are safe to apply twice).
  st.processed = [...new Set([...(st.processed || []), ...fresh.map((m) => m.id)])].slice(-8000);
  store.inbound.set(st);
  if (events.length) addEvents(events);
}

const status = () => { const h = store.ringrxHistory.get(), c = store.calls.get(); return { running, at: h.at, error: h.error || c.error, texts: (h.items || []).length, calls: (c.items || []).length }; };

module.exports = { snoozeTick, woke, laterCounts, bust, unreadRingrxTexts, setRingrxRead, attachVoicemails, markSpam, spamList, spamCleanup, spamMap, markHeard, unmarkHeard, unmarkSeen, unmarkDone, optedOut, clearOptOut, sync, textThreads, callList, thread, markDone, doneSince, markSeen, snooze, snoozes, ignore, counts, handleReplies, status, events, directory, d10 };
