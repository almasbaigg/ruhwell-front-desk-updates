// Today screen, part 3 of 3: Your day, done count, banners, schedule changes, missed-visit texts. The three today-*.js files load in order and share one scope (split from today.js in 3.9.4, no change).
// Your Day: schedule things to handle (changes, reminders to send, missing info), then one timeline of the day:
// visits, texts and emails scheduled to go out, checklist times and the wrap-up. A light day also shows tomorrow.
// Patients Today (Almas, Dec 1): two parts only. (1) One "To send" line: what we owe patients in writing
// (welcomes, new-time offers, reminders, review requests), reviewed and sent from one list. (2) The visits, in
// time order, each with at most two small tags; seen and cancelled fold into one line each. After office hours
// it shows the next day with visits ("Patients Tomorrow").
let dayFold = { seen: false, gone: false };
async function paintDay(d, dayItems) {
  const range = d.range, el = $('today-visits');
  const [eh, em] = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number), endToday = new Date(); endToday.setHours(eh, em || 0, 0, 0);
  const tdItems = (k) => ((range[k] || {}).items || []);
  let day = ymd();
  // Always today (Almas, Dec 2: no jumping to another day). After the last visit, a small line points to the next day with visits.
  const nextDay = Object.keys(range).sort().find((k) => k > ymd() && tdItems(k).some((v) => category(v) !== 'cancelled'));
  const isT = day === ymd(), lab = isT ? 'Today' : day === addDays(ymd(), 1) ? 'Tomorrow' : '· ' + parseYmd(day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const h2 = document.querySelector('.yourday .ph'); if (h2) h2.lastChild.textContent = 'Visits & Follow-ups';
  const vs = tdItems(day).slice().sort((a, b) => new Date(a.start) - new Date(b.start));
  linkMoves(vs, Object.values(range).flatMap((x) => x.items || []));
  // (1) To send
  const KINDS = [['welcome', 'welcome', 'welcomes', (it) => /^New booking/.test(it.title)], ['offer', 'new-time offer', 'new-time offers', (it) => it.sec === 'schedule' && /^Cancel|^No.?show|^Moved|^Resched/i.test(it.title)],
    ['newpt', 'new patient', 'new patients', (it) => it.tag === 'New Patient'], ['remind', 'reminder', 'reminders', (it) => /^send:tm:/.test(it.key || '')], ['review', 'review request', 'review requests', (it) => /^send:rv:/.test(it.key || '')],
    ['other', 'other', 'others', (it) => it.sec === 'schedule' || it.sec === 'send']];
  const used = new Set(), groups = KINDS.map(([k, one, many, f]) => { const list = dayItems.filter((it) => it.sec !== 'fix' && !used.has(it) && f(it)); list.forEach((x) => used.add(x)); return { k, one, many, list }; }).filter((g) => g.list.length);
  const countOf = (g) => (g.k === 'remind' || g.k === 'review' ? (+((g.list[0].title.match(/\d+/) || [])[0]) || g.list.length) : g.list.length);
  const sendLine = groups.length ? `<div class="pt-send"><span class="pt-sl">${I.send || I.msg}<b>To send</b></span><span class="pt-what">${groups.map((g) => { const n = countOf(g); return `${n} ${n > 1 ? g.many : g.one}`; }).join(' · ')}</span><button class="btn primary small" id="pt-review">Review &amp; Send</button></div>`
    : `<div class="pt-send quiet"><span class="pt-sl">${I.check}<b>Nothing to send</b></span></div>`;
  // (2) Visits with at most two tags
  const fixFor = {}; for (const it of dayItems.filter((x) => x.sec === 'fix')) fixFor[(it.key || '').slice(4)] = /phone/i.test(it.sub) ? 'no phone on file' : 'parent not set';
  const STATE_TAG = { notin: 'not checked in', seen: 'checked in', confirmed: 'confirmed', booked: '' };
  const active = vs.filter((v) => category(v) !== 'cancelled' && !v.movedTo), gone = vs.filter((v) => category(v) === 'cancelled' || v.movedTo);
  const seen = isT ? active.filter((v) => v.cat === 'seen' || stateOf(v) === 'seen') : [], upcoming = active.filter((v) => !seen.includes(v));
  const nextUp = isT ? active.find((v) => new Date(v.start) > Date.now()) : null;
  const row = (v) => { const st = stateOf(v), r = recordFor(v) || {}, tags = [];
    if (STATE_TAG[st]) tags.push([STATE_TAG[st], st === 'notin' ? 'warn' : st === 'seen' ? 'ok' : '']);
    if (fixFor[r.key]) tags.push([fixFor[r.key], 'warn']);
    if (/new|intake|initial/i.test(v.visitType || '')) tags.push(['first visit', '']);
    const past = isT && new Date(v.start) < Date.now(), nxt = isT && v === nextUp;
    return `<button class="pt-row ${past ? 'past' : ''} ${nxt ? 'next' : ''}" data-day="${day}"><time>${esc(fmtTime(v.start))}</time><b>${esc(fullName(v))}</b>${tags.slice(0, 2).map(([t, c]) => `<i class="pt-tag ${c}">${esc(t)}</i>`).join('')}</button>`; };
  const fold = (k, n, label, list) => n ? `<button class="pt-fold" data-f="${k}">${esc(`${n} ${label}`)}<i class="chev ${dayFold[k] ? 'up' : ''}"></i></button>${dayFold[k] ? `<div class="pt-folded">${list}</div>` : ''}` : '';
  el.innerHTML = sendLine + `<div class="pt-list">${upcoming.length ? nowLine(upcoming, isT, row) : `<div class="dl-quiet">${active.length ? 'Everyone has been seen' : `No visits ${lab.toLowerCase()}`}</div>`}</div>`
    + (!upcoming.length && nextDay ? `<button class="pt-next" data-day="${nextDay}">Next visits: ${esc(nextDay === addDays(ymd(), 1) ? 'tomorrow' : parseYmd(nextDay).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))} · ${tdItems(nextDay).filter((v) => category(v) !== 'cancelled').length}<span>→</span></button>` : '')
    + fold('seen', seen.length, 'seen', seen.map(row).join(''))
    + fold('gone', gone.length, gone.some((v) => v.movedTo) ? 'cancelled or moved' : 'cancelled', gone.map((v) => `<button class="pt-row x" data-day="${day}"><time>${esc(fmtTime(v.start))}</time><b>${esc(fullName(v))}</b><i class="pt-tag">${esc(v.movedTo ? movedLabel(v.movedTo, v.start).replace(/^Cancelled · moved/, 'moved') : 'cancelled')}</i></button>`).join(''));
  el.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { go('visits'); loadDay(b.dataset.day); }));
  el.querySelectorAll('.pt-fold').forEach((b) => (b.onclick = () => { dayFold[b.dataset.f] = !dayFold[b.dataset.f]; paintDay(d, dayItems); }));
  if ($('pt-review')) $('pt-review').onclick = () => sendList(groups, d, dayItems);
}
// A thin terracotta "now" line between visits at the current time (like a calendar's), today only.
function nowLine(list, isT, row) {
  if (!isT) return list.map(row).join('');
  let out = '', placed = false; const now = Date.now(), line = `<div class="pt-now"><time>${esc(fmtTime(new Date()))}</time><i></i></div>`;
  for (const v of list) { if (!placed && new Date(v.start) > now) { out += line; placed = true; } out += row(v); }
  return placed ? out : out + line;
}
// "Review & Send": every item we owe, grouped, each with its own action (texts always open their review first).
function sendList(groups, d, dayItems) {
  const all = groups.flatMap((g) => g.list);
  openModal(`<div class="send-head"><h2>To send</h2><button class="icon-btn" id="sl-x">${I.x}</button></div>
    <div class="sl-groups">${groups.map((g) => `<div class="sl-g"><p class="sec-label">${esc(g.many[0].toUpperCase() + g.many.slice(1))}</p>${g.list.map((it) => `<div class="dl-item" data-n="${all.indexOf(it)}"><span class="dl-ic">${it.icon || ''}</span><div class="dl-w"><b>${esc(it.title.replace(/^New booking: /, ''))}</b><small>${esc(it.sub || '')}</small></div><div class="dl-acts">${it.action ? `<button class="btn soft small act">${esc(it.action[0])}</button>` : ''}${it.done || it.key ? `<button class="btn ghost small dn">${it.done ? 'Mark Done' : 'Not Needed'}</button>` : ''}</div></div>`).join('')}</div>`).join('')}</div>
    <div class="actions"><span style="flex:1"></span><button class="btn" id="sl-close">Close</button></div>`);
  $('sl-x').onclick = $('sl-close').onclick = closeModal;
  $('modal').querySelectorAll('.dl-item').forEach((r) => { const it = all[+r.dataset.n];
    const a = r.querySelector('.act'); if (a) a.onclick = () => { closeModal(); setTimeout(() => it.action[1](it), 200); };
    // The row goes only once "done" is saved; if saving fails it stays (3.9.8).
    const dn = r.querySelector('.dn'); if (dn) dn.onclick = async (e) => { const ok = await markTodayDone(it, e.currentTarget, r); if (!ok) return; setTimeout(() => { r.remove(); if (!$('modal').querySelector('.dl-item')) { closeModal(); loadToday(); } }, 160); }; });
}

// One line before each visit: what's still open for this patient, and when they were last seen.
let todayItems = [], todaySync = null;
// Sources that failed or haven't worked recently (during office hours, an hour is too long).
// What Today can't vouch for right now: any account that needs the user, can't confirm its data, or is offline
// (from the one status the app keeps per account). While any is listed, Today never says "All caught up".
function staleSources(st) {
  if (!st || !st.accounts) return [];
  const N = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity faxes' };
  return Object.entries(st.accounts).filter(([, a]) => a && ['needs', 'unconfirmed', 'offline'].includes(a.state))
    .map(([k, a]) => ({ name: N[k] || k, since: a.at ? Date.parse(a.at) : null, rxnt: k === 'rxnt', why: a.why }));
}
function visitBrief(v) {
  // Only what surely belongs to this patient (3.9.8): a prescription by name only if no other patient has that name,
  // texts and calls by number only if no other patient shares it.
  const d0 = digits(v.phone), name = fullName(v).toLowerCase(), out = [];
  // 3.9.9 (review 6): the one patient with that number (or name) must be this visit's own patient (same RxNT id or
  // chart); an unshared number that belongs to someone else, or a name with no matching record, adds nothing.
  const own = (p) => !!p && ((v.patientId && String(p.patientId || '') === String(v.patientId)) || (v.chart && String(p.chart || '') === String(v.chart)));
  const d = d0 && idx.phoneN[d0] === 1 && own(idx.byPhone[d0]) ? d0 : '';
  const named = patients.filter((p) => `${p.first || ''} ${p.last || ''}`.trim().toLowerCase() === name);
  const nameSure = named.length === 1 && own(named[0]);
  for (const it of todayItems) {
    if (nameSure && it.sec === 'rx' && it.rxItem && String(it.rxItem.patient || '').toLowerCase() === name) out.push(it.rxItem.kind === 'refill' ? 'refill pending' : it.rxItem.kind === 'failed' ? 'Prescription didn\'t send' : 'Rx pending');
    else if (d && it.phone === d && it.kind === 'text') out.push(`texted ${ago(it.at)}`);
    else if (d && it.phone === d && it.kind === 'call') out.push(`missed call ${ago(it.at)}`);
  }
  const rec = v.rec || recordFor(v), last = rec && rec.lastVisit && new Date(rec.lastVisit) < parseYmd(ymd()) ? new Date(rec.lastVisit) : null;
  if (last) out.push(`last seen ${last.toLocaleDateString([], { month: 'short', day: 'numeric' })}`);
  else if (/new/i.test(v.visitType || '')) out.push('first visit');
  return [...new Set(out)].slice(0, 3).join(' · ');
}

// The day as a strip: each visit its own block (colored by status), hour ticks, a "now" line, and free time
// labeled only when it's 30 minutes or more. Cancelled and moved visits are left out. Hidden when there's nothing to show.

// Progress: a running count of what's been finished today.
async function paintDone() {}   // the focus meter shows done today
async function bumpDone(n = 1) { await window.api.doneBump(n); if (view === 'today') paintDone(); }

$('tv-open').onclick = () => { go('visits'); loadDay(ymd()); };

$('today-refresh').onclick = async () => {
  $('today-refresh').classList.add('spin');
  await Promise.all([loading(() => window.api.watchCheck()), window.api.commsSync(), window.api.rxRefresh(), window.api.accounts()]);
  $('today-refresh').classList.remove('spin'); loadToday();
};
async function refreshTodayBadge() {
  try { const d = await gatherToday(loadToday.seq || 0); if (!d) return; todayLater = d.later || []; const c = laneCountsFrom(d); laneCounts = { at: Date.now(), ...c };
    for (const L of LANES_ALL) navBadge(LANE_BADGE[L.k], c[L.k]); msgCounts.texts = c.textsOnly; msgCounts.portal = c.portal; paintMsgSwitch(); navBadge('nb-today', LANES_ALL.reduce((n, L) => n + c[L.k], 0) + d.items.filter((i) => i.lane === 'day').length); } catch {}
}
setInterval(() => { if (view === 'today') loadToday(); else if (!$('shell').classList.contains('hidden')) refreshTodayBadge(); }, 3 * 60000);
window.api.onWatch((ev) => {
  if (ev.type === 'alerts') {
    const loud = ev.events.filter((e) => !e.quiet);
    // Pop-ups never name a patient (same rule as system notifications): what happened and when; names stay in the lists.
    const safe = (e) => { const L = { new: 'New booking', cancelled: 'Cancellation', noshow: 'No-show', rescheduled: 'Visit moved', rebooked: 'Rebooked', correction: 'Schedule correction', newpatient: 'New patient in RxNT', fax: e.text && /^\d+ new faxes|^New fax/.test(e.text) ? e.text : 'New fax', backon: 'Back on the schedule' }[e.kind] || 'Schedule change';
      const t = e.appt && e.appt.start ? ` · ${fmtDateShort(e.appt.start)}, ${fmtTime(new Date(e.appt.start))}` : ''; return L + t; };
    if (loud.length) toast(safe(loud[0]) + (loud.length > 1 ? ` (+${loud.length - 1} more)` : ''));
    if (view === 'today') loadToday(); else refreshTodayBadge();
    if (ev.events.some((e) => e.kind === 'optout' || e.kind === 'confirmed')) window.api.confirmed().then((c) => (confirmed = c));
  }
  if (ev.type === 'watch-status') paintSync();
});
window.api.onComms(() => { if (view === 'today') loadToday(); else if (view === 'texts') loadTexts(true); else if (view === 'calls') loadCalls(); });

// An account that needs a person (a code, a password, finishing a sign-in): stays on Today until it's fixed,
// says what has stopped and since when, and has one button. Nothing retries quietly meanwhile.
const NEEDS_PARTS = { rxnt: 'Schedule, prescriptions and portal messages', ringrx: 'Texts and calls', gmail: 'Email', doximity: 'Faxes' };
const NEEDS_NAME = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity' };
function paintNeeds(st) {
  const el = $('today-needs'); if (!el) return;
  const acc = (st && st.accounts) || {};
  const list = Object.keys(NEEDS_NAME).filter((k) => acc[k] && acc[k].state === 'needs');
  if (!list.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.innerHTML = list.map((k) => { const a = acc[k]; return `<div class="nb-row"><span class="nb-ic">${I.lock || I.bell}</span><div class="nb-t"><b>${esc(NEEDS_NAME[k])} ${esc(a.why || 'needs you to sign in')}</b><span>${esc(NEEDS_PARTS[k])} ${a.at ? 'last updated ' + esc(fmtWhen(a.at)) : 'not updated yet'} · paused until you finish signing in</span></div><button class="btn primary nb-go" data-k="${k}">Finish Sign-in</button></div>`; }).join('');
  el.querySelectorAll('.nb-go').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.k;
    if (k === 'rxnt') { b.disabled = true; b.textContent = 'Opening…'; await window.api.rxntSignIn().catch(() => {}); b.disabled = false; b.textContent = 'Finish Sign-in'; }
    else if (k === 'doximity' && window.api.faxSignIn) await window.api.faxSignIn().catch(() => {});
    else if (k === 'gmail' && window.api.gmailSignIn) await window.api.gmailSignIn().catch(() => {});
    else { go('settings'); }
    if (typeof syncEverything === 'function') syncEverything();
  }));
  el.classList.remove('hidden');
}
// The schedule hasn't been read for 20+ minutes in office hours: say so plainly, with a way to fix it.
// Status by part (3.11, review 8): quiet while everything is current. When a part hasn't updated (or keeps failing),
// one line says which, since when, that the rest is current, and offers Retry (or Sign In when that's what's needed).
// Wrap Up uses the same list.
const PARTS = [['schedule', 'Schedule', 'rxnt'], ['comms', 'Texts and calls', 'ringrx'], ['portal', 'Patient Portal', 'rxnt'], ['rx', 'Prescriptions', 'rxnt'], ['gmail', 'Email', 'gmail'], ['faxes', 'Faxes', 'doximity']];
function partStatus(st) {
  const out = { bad: [], good: [] }; if (!st) return out;
  for (const [k, name, acct] of PARTS) {
    const a = (st.accounts || {})[acct]; if (!a || a.state === 'off') continue;
    const at = (st.fresh || {})[k] || null, every = Math.max(10, ((st.every || {})[k] || 10)), failing = !!((st.health || {})[k] || {}).failing;
    const late = !at || Date.now() - at > 3 * every * 60000;
    if ((late && failing) || (late && a.state === 'needs') || (k === 'schedule' && st.scheduleStale)) out.bad.push({ k, name, at, signin: a.state === 'needs' && a.level === 'red', acct });
    else if (a.state !== 'needs') out.good.push(name);   // a part whose account needs signing in isn't called current (its own banner says so)
  }
  return out;
}
function paintStale(st) {
  const el = $('today-stale'), ps = partStatus(st);
  if (!ps.bad.length) { el.classList.add('hidden'); return; }
  const t = (x) => (x.at ? `since ${fmtTime(new Date(x.at))}` : 'yet');
  const head = ps.bad.length === 1 ? `${ps.bad[0].name} ${ps.bad[0].k === 'schedule' ? "hasn't been checked" : "hasn't updated"} ${t(ps.bad[0].at)}` : `${ps.bad.map((x) => x.name).join(', ')} haven't updated`;
  const rest = ps.good.length ? `${ps.good.join(', ')} ${ps.good.length > 1 ? 'are' : 'is'} current.` : '';
  const signin = ps.bad.some((x) => x.signin);
  el.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span><b>${esc(head)}.</b> ${esc(rest)}</span><button class="btn small" id="stale-fix">${signin ? 'Sign In' : 'Retry'}</button>`;
  el.classList.remove('hidden');
  $('stale-fix').onclick = () => (signin ? go('settings') : syncEverything(ps.bad.map((x) => x.k)));
}
// Every schedule change seen today (quiet ones too), so nothing depends on catching a notification.
function paintChanges(alerts) {
  const el = $('today-changes'), today = new Date().toDateString();
  const SCHED = ['new', 'cancelled', 'noshow', 'rescheduled', 'correction', 'backon', 'rebooked', 'checkin', 'status'];
  const list = (alerts || []).filter((a) => SCHED.includes(a.kind) && new Date(a.at).toDateString() === today).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!list.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const wasOpen = el.open;
  // Coloured by what happened (new = teal, cancelled/removed/no-show = terracotta, checked in = sage); changes
  // found after the app was offline get a small marker instead of a repeated "While disconnected:".
  const tone = (k) => (['new', 'rebooked', 'backon'].includes(k) ? 'new' : ['cancelled', 'noshow'].includes(k) ? 'gone' : ['checkin'].includes(k) ? 'done' : 'info');
  el.innerHTML = `<summary>Changes Today <em>${list.length}</em></summary><div class="ch-list">${list.map((a) => `<div class="ch-row ${a.quiet ? 'quiet' : ''} t-${tone(a.kind)}"><time>${esc(fmtTime(new Date(a.at)))}</time><i class="ch-dot"></i><span>${esc(String(a.text || '').replace(/^While disconnected:\s*/, ''))}${a.late ? '<em class="ch-late" title="Found when the app reconnected">while offline</em>' : ''}</span></div>`).join('')}</div>`;
  el.open = wasOpen;
}

// Missed-call text-back: pick who gets it (all ticked), see the message, then the usual review and send.
// Uses the template marked "Missed Calls" in Settings → Templates (a built-in one until you add yours).
const MISSED_DEFAULT = "Hi {first}, this is Ruhwell Med. Sorry we missed your call! How can we help? You can reply here or call us back.";
function missedTemplates() { return (settings.templates || []).filter((t) => audienceOf(t) === 'missed'); }
function fillMissed(text, phone) {
  const rec = recordFor({ phone }); const p = rec ? { ...rec, greet: greetName(rec, rec) } : { first: '' };
  return withSig(fill(text, p).replace(/\s+,/g, ',').replace(/\bHi\s*,/i, 'Hi,'));
}
function textBackMissed(list) {
  // Voicemails get the Voicemail template, missed calls the Missed Call one (★ default in Settings), each per caller.
  const tpls = missedTemplates(), dflt = tpls.find((t) => t.id === (settings.defaultByType || {}).missed) || tpls.find((t) => !t.forVoicemail) || tpls[0];
  const vmT = tpls.find((t) => t.forVoicemail) || dflt;
  let tid = dflt ? dflt.id : '';
  const textOf = () => (tid ? (tplById(tid) || {}).text : MISSED_DEFAULT) || MISSED_DEFAULT;
  openModal(`<h2>Text Back Missed Calls</h2>
    <p class="muted small">Everyone ticked gets this text. You'll see the full list once more before anything is sent.</p>
    ${tpls.length > 1 ? `<p class="muted small">Voicemails get the Voicemail text, missed calls the Missed Call text, unless you pick one for everyone:</p><label class="mb-tpl">Template <select id="mb-tpl">${tpls.map((t) => `<option value="${esc(t.id)}" ${t.id === tid ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
    <div class="mb-list">${list.map((c, i) => `<label class="mb-row"><input type="checkbox" data-i="${i}" checked><span class="mb-who"><b>${esc(c.title)}</b><em>${esc(c.sub)}</em></span></label>`).join('')}</div>
    <div class="msg-preview"><div class="mp-bubble" id="mb-prev"></div><div class="mp-meta" id="mb-meta"></div></div>
    ${tpls.length ? '' : '<p class="muted small">Using the built-in message. Add your own in Settings → Templates (choose "Missed Calls").</p>'}
    <div class="modal-actions"><button class="btn" id="mb-cancel">Cancel</button><button class="btn primary" id="mb-next">${I.send || ''}Review &amp; Send</button></div>`);
  const first = () => list[[...document.querySelectorAll('.mb-list input')].findIndex((x) => x.checked)] || list[0];
  const paint = () => { const f = first(); $('mb-prev').textContent = fillMissed(!chosen && f.voicemail && vmT ? vmT.text : textOf(), f.phone); const n = document.querySelectorAll('.mb-list input:checked').length; $('mb-meta').textContent = `Example for ${f.title} · ${n} selected`; $('mb-next').disabled = !n; };
  document.querySelectorAll('.mb-list input').forEach((x) => (x.onchange = paint));
  let chosen = false;
  if ($('mb-tpl')) $('mb-tpl').onchange = () => { tid = $('mb-tpl').value; chosen = true; paint(); };
  $('mb-cancel').onclick = closeModal;
  $('mb-next').onclick = () => {
    const picked = [...document.querySelectorAll('.mb-list input:checked')].map((x) => list[+x.dataset.i]);
    const t = tid ? tplById(tid) : null;
    const items = picked.map((c) => { const rec = recordFor({ phone: c.phone }); const tt = !chosen && c.voicemail && vmT ? vmT : t; return { name: rec ? `${rec.first || ''} ${rec.last || ''}`.trim() : fmtPhone(c.phone), phone: c.phone, message: fillMissed(tt ? tt.text : textOf(), c.phone), templateName: tt ? tt.name : 'Missed Call Text-Back', templateId: tt ? tt.id : 'missed-default', warn: [] }; });
    closeModal();
    confirmAndSend(items, (results) => { for (const r of results || []) if (r.ok) window.api.markDone('c', r.phone); loadToday(); });
  };
  paint();
}

// Pick a Time…: a date and time to bring the item back.
function pickLaterTime(it) {
  const d = new Date(Date.now() + 864e5); d.setHours(9, 0, 0, 0);
  const v = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal(`<h2>Bring it back</h2><label class="fx-field">When<input type="datetime-local" id="lt-when" value="${v}"></label><div class="modal-actions"><button class="btn" id="lt-cancel">Cancel</button><button class="btn primary" id="lt-ok">${I.clock || ''}Later</button></div>`);
  $('lt-cancel').onclick = closeModal;
  $('lt-ok').onclick = async () => { const t = new Date($('lt-when').value).getTime(); if (!(t > Date.now())) { toast('Pick a time in the future.'); return; } await window.api.snooze(it.key, t); closeModal(); toast(`Back ${new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${fmtTime(new Date(t))}`, async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); (laneForce = true, loadToday()); };
}

// Small line icons inside tags, only where they speed up recognising something.
const TAG_IC = [[/lab/i, '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>'], [/pharm|refill|rx|prescri/i, '<rect x="4" y="9" width="16" height="7" rx="3.5" transform="rotate(-45 12 12.5)"/><path d="M9.5 10l5 5"/>'],
  [/insur|prior auth|auth/i, '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'], [/bill|pay|\$|balance|invoice/i, '<path d="M12 3v18M16.5 7.5c-.8-1.2-2.4-2-4.5-2-2.5 0-4 1.3-4 3s1.5 2.6 4 3.2 4.5 1.4 4.5 3.3-1.8 3.2-4.5 3.2c-2.2 0-3.9-.9-4.7-2.3"/>'],
  [/referr/i, '<path d="M5 12h12M13 7l5 5-5 5"/>'], [/record|chart|form|doc/i, '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'], [/back|later/i, '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>'], [/new/i, '<path d="M12 5v14M5 12h14"/>']];
function tagIcon(tag) { const m = TAG_IC.find(([re]) => re.test(tag)); return m ? `<svg viewBox="0 0 24 24">${m[1]}</svg>` : ''; }

// Bottom-row headings open their section, like the lanes (Patients → Schedule, RxNT Tasks → RxNT Tasks).
document.querySelectorAll('#view-today .board4 .panel-head .ph').forEach((h) => { const p = h.closest('.panel');
  const v = p.classList.contains('yourday') ? 'visits' : p.classList.contains('rxpanel') ? 'rx' : null; if (v) { h.title = 'Open'; h.onclick = () => goTodo(v); } });
