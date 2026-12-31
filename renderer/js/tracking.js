/* Ruhwell Front Desk — Tracking: Google reviews, no-shows & reschedules (one-time courtesy), billing notes.
   Everything here stays encrypted on this computer. Built only from shared components and theme values. */
let trk = { attendance: [], reviews: {}, billing: [] }, trkTab = recall('trk-tab', 'reviews'), trkSub = recall('trk-sub', 'ask'), trkBill = recall('trk-bill', 'open');
if (!['reviews', 'noshows', 'billing', 'newaccts'].includes(trkTab)) trkTab = 'reviews';
let trkFu = { rows: [] }, trkRv = [];
// One contact (or a child's parent) with exactly this first and last name; two people with it, or a partial name = no match.
function rvMatch(name, list) {
  const nz = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().split(/\s+/).filter(Boolean);
  const w = nz(name); if (w.length < 2) return null;
  const same = (f, l) => { const a = nz(f)[0], b = nz(l).slice(-1)[0]; return !!a && !!b && b.length > 1 && a === w[0] && b === w[w.length - 1]; };
  const m = list.filter((p) => same(p.first, p.last) || same(p.guardianFirst, p.guardianLast)); return m.length === 1 ? m[0] : null;
}
// The practice's policy, as written in the welcome packet: cancel at least 24 hours ahead; late cancellations and no-shows
// are $75; the first is waived. (Until 3.12.2 every cancellation and reschedule counted, however early it was made.)
const ATT_HOURS = 24, ATT_FEE = 75;
// 'late' counts, 'intime' doesn't, 'check' = a person decides. The app only knows when it NOTICED a change, which can be
// after the patient called, so a short gap is never treated as late by itself; a long one is certainly enough notice.
function attNotice(e) {
  if (e.notice === 'late' || e.notice === 'intime') return e.notice;
  if (e.status === 'charged') return 'late';
  if (e.kind === 'noshow' || e.kind === 'latecancel') return 'late';
  if (String(e.apptId || '').startsWith('manual-')) return 'late';   // added by hand to be counted
  const visit = new Date(e.kind === 'rescheduled' ? e.was : e.start).getTime(), seen = new Date(e.at).getTime();
  if (isNaN(visit) || isNaN(seen)) return 'check';
  return visit - seen >= ATT_HOURS * 36e5 ? 'intime' : 'check';
}
function attWhy(e) {
  const v = new Date(e.kind === 'rescheduled' ? e.was : e.start), s = new Date(e.at), h = Math.round((v - s) / 36e5);
  const moved = e.kind === 'rescheduled', did = moved ? 'moved' : 'cancelled';
  const know = isNaN(v) ? `They moved a visit to ${fmtDateShort(e.start || e.at)}. The app doesn’t know when the first one was.`
    : `They ${did} the ${fmtDateShort(v)} visit. The app saw it ${h > 0 ? `about ${h} hour${h === 1 ? '' : 's'} before` : 'only afterwards'}, but they may have told you sooner.`;
  return `Did they tell you at least ${ATT_HOURS} hours ahead? ${know}`;
}
function attSummary(list0) {
  const list = list0.slice().sort((a, b) => String(a.was || a.start || a.at).localeCompare(String(b.was || b.start || b.at)));
  const live = list.filter((e) => e.status !== 'waived' && e.status !== 'corrected' && !(e.corrected && e.status === 'open'));
  const counted = live.filter((e) => attNotice(e) === 'late');
  return { list, counted, check: live.filter((e) => attNotice(e) === 'check'), charge: counted.slice(1).filter((e) => e.status === 'open'), last: list[list.length - 1] };
}
const segHTML = (id, tabs, on) => `<div class="seg-toggle small" id="${id}">${tabs.map(([v, l, c]) => `<button data-v="${v}" class="${on === v ? 'on' : ''}">${l}${c ? ` <i>${c}</i>` : ''}</button>`).join('')}</div>`;
const TRK_KIND = { noshow: 'No-show', latecancel: 'Late cancellation', cancelled: 'Cancelled', rescheduled: 'Rescheduled' };
const trkKey = (r, phone) => (r && r.key) || 'ph:' + digits(phone);
// Who an entry belongs to, never guessed from a number two patients share: its own patient key, then the RxNT
// patient id, then the phone only if exactly one contact has it.
function trkWho({ key, patientId, phone }) {
  if (key) { const r = patients.find((p) => p.key === key); if (r) return r; }
  if (patientId) { const r = patients.find((p) => String(p.patientId) === String(patientId)); if (r) return r; }
  const d = digits(phone); if (d.length !== 10) return null;
  const m = patients.filter((p) => digits(p.phone) === d || (p.otherPhones || []).includes(d));
  return m.length === 1 ? m[0] : null;
}

async function loadTracking() {
  [trk, history, patients, trkFu] = await Promise.all([window.api.trackGet(), window.api.history(), window.api.patients(), window.api.fuReport().catch(() => ({ rows: [] }))]);
  indexPatients(patients);
  document.querySelectorAll('#trk-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === trkTab));
  renderTracking();
  window.api.trackGoogleReviews().then((l) => { if (Array.isArray(l) && l.length !== trkRv.length) { trkRv = l; if (trkTab === 'reviews') renderTracking(); } }).catch(() => {});
}
function trkRow({ p, title, sub, tag, tagTone, acts }) {
  return `<div class="trk-row"><div class="avatar">${esc(initials(p || {}))}</div><div class="trk-main"><strong>${esc(title)}</strong>${tag ? `<span class="trk-tag tone-${tagTone || 'info'}">${esc(tag)}</span>` : ''}<div class="muted small">${sub}</div></div><div class="trk-acts">${acts || ''}</div></div>`;
}
function renderTracking() {
  const q = ($('trk-q').value || '').trim().toLowerCase(), hit = (s) => !q || String(s).toLowerCase().includes(q);
  const L = $('trk-list'), sub = $('trk-sub');
  let html = '', subHtml = '', foot = '', note = '', help = '', empty = ['Nothing here', ''];
  if (trkTab === 'reviews') {
    // Asked = a review request in the text log; Reviewed = marked by hand (Google doesn't tell the app).
    const asked = {};
    for (const h of history) if (h.ok && h.direction !== 'in' && isReview(h)) { const r = trkWho(h), k = trkKey(r, h.phone); (asked[k] = asked[k] || { r, phone: h.phone, name: h.name, at: [] }).at.push(h.at); }
    const since = Date.now() - 120 * 864e5;
    const toAsk = patients.filter((p) => p.lastSeenAt && new Date(p.lastSeenAt) > since && new Date(p.lastSeenAt) <= Date.now() && !p.dnt && digits(p.phone).length === 10 && !asked[p.key] && !trk.reviews[p.key])
      .sort((a, b) => new Date(b.lastSeenAt) - new Date(a.lastSeenAt));
    const askedL = Object.entries(asked).filter(([k]) => !trk.reviews[k]).map(([k, v]) => ({ k, ...v, last: v.at.sort().slice(-1)[0] })).sort((a, b) => String(b.last).localeCompare(String(a.last)));
    const done = Object.entries(trk.reviews).map(([k, v]) => { const r = k.startsWith('ph:') ? trkWho({ phone: k.slice(3) }) : patients.find((p) => p.key === k); return { k, r, phone: k.startsWith('ph:') ? k.slice(3) : r && r.phone, at: v.leftAt }; }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const n = { ask: toAsk.length, asked: askedL.length, done: done.length };
if (!['ask', 'asked', 'done'].includes(trkSub)) trkSub = 'ask';
    subHtml = segHTML('trk-rv', [['ask', 'To Ask', n.ask], ['asked', 'Asked', n.asked], ['done', 'Reviewed', n.done]], trkSub);
    note = `${n.ask + n.asked + n.done} patients: ${n.ask} not asked yet, ${n.asked} asked with no review marked, ${n.done} reviewed.`;
    const ask = (k, label = 'Ask for Review') => `<button class="btn small outline-teal trk-ask" data-k="${esc(k)}">${I.send}${label}</button>`;
    const left = (k) => `<button class="btn small trk-left" data-k="${esc(k)}">${I.check}Left a Review</button>`;
    // Reviews Google emailed about, matched to a contact by full name: only a suggestion, a person confirms it.
    const sugg = trkRv.map((g) => ({ g, m: rvMatch(g.name, patients) })).filter((x) => x.m && !trk.reviews[x.m.key]);
    if (trkSub === 'ask') html = toAsk.filter((p) => !sugg.some((x) => x.m.key === p.key) && hit(fullName(p) + p.phone)).map((p) => trkRow({ p, title: fullName(p), sub: `Seen ${esc(fmtDateShort(p.lastSeenAt))} · ${esc(fmtPhone(p.phone))}`, acts: left(p.key) + ask(p.key) })).join('');
    if (trkSub === 'asked') html = askedL.filter((a) => hit((a.r ? fullName(a.r) : a.name || '') + a.phone)).map((a) => trkRow({ p: a.r || { first: a.name }, title: a.r ? fullName(a.r) : a.name || fmtPhone(a.phone), sub: `Asked ${esc(fmtDateShort(a.last))}${a.at.length > 1 ? ` · ${a.at.length} times` : ''} · ${esc(fmtPhone(a.phone))}`, tag: Date.now() - new Date(a.last) > 30 * 864e5 ? 'No review yet' : '', tagTone: 'soon', acts: (Date.now() - new Date(a.last) > 14 * 864e5 && a.r && !a.r.dnt ? ask(a.k, 'Ask Again') : '') + left(a.k) })).join('');
    if (trkSub === 'done') html = done.filter((d) => hit((d.r ? fullName(d.r) : '') + (d.phone || ''))).map((d) => trkRow({ p: d.r || {}, title: d.r ? fullName(d.r) : fmtPhone(d.phone), sub: `Review marked ${esc(fmtDateShort(d.at))}`, tag: 'Reviewed', tagTone: 'done', acts: `<button class="btn small trk-unleft" data-k="${esc(d.k)}">Undo</button>` })).join('');
    if (trkSub !== 'done') html = sugg.filter((x) => hit(fullName(x.m))).map(({ g, m }) => trkRow({ p: m, title: fullName(m), sub: `Google: “${esc(g.name)}” left a review ${esc(fmtDateShort(g.at))}. Same person?`, tag: 'Possible match', tagTone: 'soon', acts: `<button class="btn small primary trk-left" data-k="${esc(m.key)}">${I.check}Yes, Mark Reviewed</button>` })).join('') + html;
    foot = trkSub === 'ask' ? 'Patients checked in during the last 4 months who haven’t been asked yet (filled in as visits are checked in).' : trkSub === 'asked' ? 'Google only shows the name on the reviewer’s account. When it matches a contact, the app suggests it; otherwise mark it yourself.' : '';
  } else if (trkTab === 'noshows') {
    // Per patient, by the practice's policy (attNotice): only a no-show or a change with under 24 hours' notice counts.
    // The first one is waived as the courtesy; any after that is a charge (until marked charged or waived).
    const groups = {};
    for (const x of trk.attendance) { const r = trkWho(x), k = (r && r.key) || x.key || x.patientId || `${x.first}|${x.last}|${x.dob}|${x.phone}`; (groups[k] = groups[k] || { r, x, list: [] }).list.push(x); }
    const G = Object.values(groups).map((g) => ({ ...g, ...attSummary(g.list) })).sort((a, b) => String(b.last.start || b.last.at).localeCompare(String(a.last.start || a.last.at)));
    const inTab = { you: (g) => g.charge.length || g.check.length, used: (g) => g.counted.length && !g.charge.length && !g.check.length, ok: (g) => !g.counted.length && !g.check.length };
    if (!inTab[trkSub]) trkSub = 'you';
    subHtml = segHTML('trk-ns', [['you', 'Needs You'], ['used', 'Free One Used'], ['ok', 'No Charge']].map(([v, l]) => [v, l, G.filter(inTab[v]).length]), trkSub) + `<button class="btn small" id="trk-ns-add">${I.plus}Add</button>`;
    html = G.filter(inTab[trkSub]).filter((g) => hit(fullName(g.r || g.x) + (g.x.phone || ''))).map((g) => {
      const tag = g.check.length ? 'Needs an answer' : g.charge.length ? `$${ATT_FEE * g.charge.length} to charge` : g.counted.length ? 'Free one used' : 'No charge';
      const events = g.list.map((e) => { const isCharge = g.charge.includes(e), c = attNotice(e);
        const st = e.corrected ? 'corrected in RxNT' : e.status === 'charged' ? 'charged' : e.status === 'waived' ? 'waived' : c === 'intime' ? 'enough notice' : c === 'check' ? 'notice?' : e === g.counted[0] ? 'late, first one free' : `$${ATT_FEE} due`;
        return `<span class="trk-ev ${isCharge || (c === 'check' && g.check.includes(e)) ? 'tone-gone' : ''}">${esc(TRK_KIND[e.kind] || e.kind)} ${esc(fmtDateShort(e.was || e.start || e.at))} · ${st}<button class="trk-ev-x" data-id="${esc(e.id)}" title="This is wrong: remove it from the list">${I.x}</button></span>`; }).join('');
      const ids = (l) => esc(l.map((e) => e.id).join(','));
      const acts = g.check.length ? `<button class="btn small trk-intime" data-ids="${ids(g.check.slice(0, 1))}" title="They told you in time. Nothing to charge.">Yes, No Charge</button><button class="btn small trk-late" data-ids="${ids(g.check.slice(0, 1))}" data-n="${g.counted.length}" title="${g.counted.length ? `They already used the free one, so this is $${ATT_FEE}.` : 'Their first one is free, so nothing to charge yet.'}">No, It Was Late</button>`
        : g.charge.length ? `<button class="btn small trk-waive" data-ids="${ids(g.charge)}">Waive</button><button class="btn small primary trk-charged" data-ids="${ids(g.charge)}">${I.check}Mark as Charged</button>` : '';
      const ask = g.check.length ? `<div class="muted small trk-line">${esc(attWhy(g.check[0]))}</div>` : '';
      return `<div class="trk-row tall"><div class="avatar">${esc(initials(g.r || g.x))}</div><div class="trk-main"><strong>${esc(fullName(g.r || g.x))}</strong><span class="trk-tag tone-${g.charge.length || g.check.length ? 'gone' : g.counted.length ? 'info' : 'done'}">${esc(tag)}</span>${ask}<div class="trk-evs">${events}</div></div><div class="trk-acts">${acts}</div></div>`;
    }).join('');
    empty = trkSub === 'you' ? ['Nobody to charge', 'No-shows and late changes that need a decision show up here.'] : ['Nobody here', ''];
    note = `A no-show, or a change with less than ${ATT_HOURS} hours’ notice, costs $${ATT_FEE}. Everyone’s first one is free.`;
    help = { you: `The app can’t tell when they told you, so it asks. Once you answer, it works out whether there’s a charge. The app never charges a card: charge it in RxNT, then press Mark as Charged.`, used: `They had one no-show or late change, and it was free. The next one costs $${ATT_FEE}.`, ok: `They told you at least ${ATT_HOURS} hours ahead, so nothing counts against them.` }[trkSub];
  } else if (trkTab === 'newaccts') {
    // New-account follow-ups (3.12): RxNT accounts that never booked. Sent and recorded only by the computer that sends
    // texts (Maria's Mac); anywhere else this is a preview with no buttons, because a Stop here wouldn't reach the Mac.
    const FU = { active: 'Waiting to hear back', waiting: 'Needs your OK', ready: 'Ready to close', booked: 'Booked', replied: 'Got in touch', stopped: 'Stopped', closed: 'Closed' };
    const STEP = ['', 'Welcome', 'Check-in', 'Last note'];
    const groups = { you: ['waiting', 'ready'], now: ['active'], done: ['booked', 'replied', 'stopped', 'closed'] };
    const rows = (trkFu.rows || []).map((r) => ({ ...r, p: patients.find((x) => x.key === r.key) || { first: 'Chart', last: r.chart } }));
    const n = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, rows.filter((r) => g.includes(r.status)).length]));
    if (!groups[trkSub]) trkSub = trkFu.sender && n.you ? 'you' : 'now';
    subHtml = segHTML('trk-fu', [['you', 'Needs You', n.you], ['now', 'In Progress', n.now], ['done', 'Done', n.done]], trkSub);
    const tone = { waiting: 'soon', ready: 'gone', active: 'info', booked: 'done', replied: 'done', closed: 'done' };
    html = rows.filter((r) => groups[trkSub].includes(r.status) && hit(fullName(r.p) + (r.chart || ''))).sort((a, b) => String(b.firstSeenAt).localeCompare(String(a.firstSeenAt))).map((r) => {
      const sent = r.steps.map((x) => `<span class="trk-ev">${STEP[x.n]} ${esc(x.via)} · ${esc(fmtDateShort(x.at))}${x.state === 'scheduled' ? ' · waiting for sending hours' : x.state === 'uncertain' ? ' · check this one' : x.state === 'failed' ? ' · didn’t send' : ''}</span>`).join('');
      const nextName = r.next ? `${STEP[r.next.n]} message` : '';
      const line = r.status === 'waiting' ? `The app couldn’t confirm in RxNT that they have no visit. Send the ${STEP[r.waiting].toLowerCase()} message?`
        : r.status === 'ready' ? 'No reply to any message. Make them inactive in RxNT, then mark closed.'
        : r.status === 'active' ? (r.closeOn && !r.next ? `Last note sent. File closes ${esc(fmtDateShort(r.closeOn))} if they don’t reply` : r.next ? (new Date(r.next.due) > Date.now() ? `${nextName} goes out ${esc(fmtDateShort(r.next.due))}` : `${nextName} is due`) : '')
        : r.why ? esc(r.why) : '';
      const meta = [`Signed up ${esc(fmtDateShort(r.firstSeenAt))}`, r.manual ? `you texted ${r.manual === 1 ? 'once' : r.manual + ' times'}` : '', line].filter(Boolean).join(' · ');
      const acts = !trkFu.sender ? '' : r.status === 'waiting' ? `<button class="btn small fu-stop" data-k="${esc(r.key)}">Don’t Send</button><button class="btn small primary fu-ok" data-k="${esc(r.key)}">${I.send}Send</button>`
        : r.status === 'active' ? `<button class="btn small fu-stop" data-k="${esc(r.key)}">Stop</button>`
        : r.status === 'ready' ? `<button class="btn small fu-rx">Open in RxNT</button><button class="btn small primary fu-closed" data-k="${esc(r.key)}">${I.check}Mark Closed</button>`
        : r.status === 'stopped' ? `<button class="btn small fu-resume" data-k="${esc(r.key)}">Resume</button>` : '';
      return `<div class="trk-row tall"><div class="avatar">${esc(initials(r.p))}</div><div class="trk-main"><strong>${esc(fullName(r.p))}</strong>${groups[trkSub].length > 1 ? `<span class="trk-tag tone-${tone[r.status] || 'info'}">${esc(FU[r.status] || r.status)}</span>` : ''}<div class="muted small trk-line">${meta}</div>${sent ? `<div class="trk-evs">${sent}</div>` : ''}</div><div class="trk-acts">${acts}</div></div>`;
    }).join('');
    empty = trkSub === 'you' ? ['Nothing needs you', ''] : ['Nobody here', ''];
    note = !trkFu.sender ? 'Preview only. Maria’s Mac sends these messages and keeps the real record, so use her Mac to stop or approve one.' : !trkFu.on ? 'Follow-ups are off. Turn them on in Settings → Messages.' : '';
    foot = 'People who made an RxNT account but never booked. They get a welcome (3 days), a check-in (2 weeks) and a last note (4 weeks). It stops when they book, text, call or reply STOP.';
  } else {
    const open = trk.billing.filter((b) => !b.done), done = trk.billing.filter((b) => b.done);
    if (!['open', 'done'].includes(trkBill)) trkBill = 'open';
    subHtml = segHTML('trk-bl', [['open', 'Open', open.length], ['done', 'Resolved', done.length]], trkBill) + `<button class="btn small primary" id="trk-bl-add">${I.plus}New Note</button>`;
    html = (trkBill === 'open' ? open : done).filter((b) => hit(`${b.name} ${b.text}`)).map((b) => `<div class="trk-row tall"><div class="avatar">${esc(b.name ? initials({ first: b.name.split(' ')[0], last: b.name.split(' ').slice(-1)[0] }) : '$')}</div><div class="trk-main"><strong>${esc(b.name || 'General')}</strong><div class="trk-note">${esc(b.text)}</div><div class="muted small">${esc(fmtDateShort(b.at))}${b.by ? ' · ' + esc(b.by) : ''}${b.done && b.doneAt ? ' · resolved ' + esc(fmtDateShort(b.doneAt)) : ''}</div></div><div class="trk-acts"><button class="icon-btn ghost trk-bl-edit" data-id="${esc(b.id)}" title="Edit">${I.edit}</button><button class="btn small trk-bl-done" data-id="${esc(b.id)}">${b.done ? 'Reopen' : `${I.check}Resolved`}</button></div></div>`).join('');
    empty = trkBill === 'open' ? ['No open notes', 'Your own reminders about balances, refunds or insurance. They’re separate from RxNT billing: nothing here is read from it or sent to it.'] : ['Nothing resolved yet', ''];
    foot = 'Separate from RxNT billing. Notes stay on this computer, encrypted, and are never in reports or logs.';
  }
  // One (i) beside the tabs says what the chosen tab holds.
  if (!help) { help = foot; foot = ''; }
  sub.innerHTML = (help ? `<i class="info trk-help" tabindex="0" data-tip="${esc(help)}">i</i>` : '') + subHtml;
  L.innerHTML = html || `<div class="all-clear small-clear">${emptyArt(q ? 'none' : 'clear')}<b>${esc(q ? 'No matches' : empty[0])}</b>${!q && empty[1] ? `<span class="muted small">${esc(empty[1])}</span>` : ''}</div>`;
  $('trk-note').textContent = note; $('trk-note').classList.toggle('hidden', !note);
  $('trk-foot').textContent = foot;
  bindTracking();
  if (typeof segAll === 'function') segAll();
}
function bindTracking() {
  const L = $('trk-list'), re = (t) => { trk = t; renderTracking(); };
  const seg = (id, set) => { const el = $(id); if (el) el.querySelectorAll('button').forEach((b) => (b.onclick = () => { set(b.dataset.v); renderTracking(); })); };
  seg('trk-rv', (v) => { trkSub = v; remember('trk-sub', v); }); seg('trk-fu', (v) => { trkSub = v; remember('trk-sub', v); });
  const fuDo = async (fn, msg) => { const r = await fn(); if (r && r.error) return toast(r.error); trkFu = await window.api.fuReport().catch(() => trkFu); renderTracking(); if (msg) toast(msg); };
  L.querySelectorAll('.fu-ok').forEach((b) => (b.onclick = () => fuDo(() => window.api.fuApprove(b.dataset.k), 'OK. It goes out in sending hours.')));
  L.querySelectorAll('.fu-stop').forEach((b) => (b.onclick = () => fuDo(() => window.api.fuStop(b.dataset.k), 'Stopped. No more follow-ups for them.')));
  L.querySelectorAll('.fu-resume').forEach((b) => (b.onclick = () => fuDo(() => window.api.fuResume(b.dataset.k), 'Follow-ups resumed')));
  L.querySelectorAll('.fu-closed').forEach((b) => (b.onclick = () => fuDo(() => window.api.fuClosed([b.dataset.k]), 'Marked closed')));
  L.querySelectorAll('.fu-rx').forEach((b) => (b.onclick = () => window.api.openRxnt('todo')));
  seg('trk-ns', (v) => { trkSub = v; remember('trk-sub', v); }); seg('trk-bl', (v) => { trkBill = v; remember('trk-bill', v); });
  const recOf = (k) => (k.startsWith('ph:') ? trkWho({ phone: k.slice(3) }) : patients.find((p) => p.key === k));
  L.querySelectorAll('.trk-ask').forEach((b) => (b.onclick = () => { const r = recOf(b.dataset.k); if (!r) return toast('No contact for this number.'); messageModal({ ...r, rec: r, cat: 'seen' }, 'review'); }));
  L.querySelectorAll('.trk-left').forEach((b) => (b.onclick = async () => { const k = b.dataset.k; re(await window.api.trackUpdate('review', k, {})); toast('Marked as reviewed', async () => re(await window.api.trackUpdate('review', k, null))); }));
  L.querySelectorAll('.trk-unleft').forEach((b) => (b.onclick = async () => re(await window.api.trackUpdate('review', b.dataset.k, null))));
  const setAll = async (ids, status, msg) => { let t; for (const id of ids) t = await window.api.trackUpdate('attendance', id, { status }); re(t); toast(msg, async () => { let u; for (const id of ids) u = await window.api.trackUpdate('attendance', id, { status: 'open' }); re(u); }); };
  L.querySelectorAll('.trk-charged').forEach((b) => (b.onclick = () => setAll(b.dataset.ids.split(','), 'charged', 'Marked charged')));
  L.querySelectorAll('.trk-waive').forEach((b) => (b.onclick = () => setAll(b.dataset.ids.split(','), 'waived', 'Waived')));
  const setNotice = async (ids, v, msg) => { let t; for (const id of ids) t = await window.api.trackUpdate('attendance', id, { notice: v }); re(t); toast(msg, async () => { let u; for (const id of ids) u = await window.api.trackUpdate('attendance', id, { notice: '' }); re(u); }); };
  L.querySelectorAll('.trk-late').forEach((b) => (b.onclick = () => setNotice(b.dataset.ids.split(','), 'late', +b.dataset.n ? `Late. $${ATT_FEE} to charge.` : 'Late, but their first one is free')));
  L.querySelectorAll('.trk-intime').forEach((b) => (b.onclick = () => setNotice(b.dataset.ids.split(','), 'intime', 'No charge')));
  L.querySelectorAll('.trk-ev-x').forEach((b) => (b.onclick = async () => { if (!(await askConfirm('Remove this from the list?', { ok: 'Remove' }))) return; re(await window.api.trackUpdate('attendance', b.dataset.id, null)); }));
  if ($('trk-ns-add')) $('trk-ns-add').onclick = () => trkPick('Add a no-show or reschedule', (p) => {
    openModal(`<h2>${esc(fullName(p))}</h2><div class="field"><span>What happened</span><div class="seg-toggle small" id="ns-k">${Object.entries(TRK_KIND).map(([k, l], i) => `<button data-v="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div></div>
      <label class="field"><span>Visit date</span><input type="date" id="ns-d" value="${ymd()}"></label><div class="actions"><button class="btn" id="ns-c">Cancel</button><button class="btn primary" id="ns-ok">Add</button></div>`);
    let k = 'noshow'; $('ns-k').querySelectorAll('button').forEach((b) => (b.onclick = () => { k = b.dataset.v; $('ns-k').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); })); if (typeof segAll === 'function') segAll();
    $('ns-c').onclick = closeModal;
    $('ns-ok').onclick = async () => { const d = $('ns-d').value; closeModal(); re(await window.api.trackUpdate('attendance-add', null, { kind: k, key: p.key, patientId: p.patientId, first: p.first, last: p.last, dob: p.dob, phone: p.phone, start: d ? parseYmd(d).toISOString() : '' })); toast('Added'); };
  });
  if ($('trk-bl-add')) $('trk-bl-add').onclick = () => billNote();
  L.querySelectorAll('.trk-bl-edit').forEach((b) => (b.onclick = () => billNote(trk.billing.find((x) => x.id === b.dataset.id))));
  L.querySelectorAll('.trk-bl-done').forEach((b) => (b.onclick = async () => { const x = trk.billing.find((y) => y.id === b.dataset.id); re(await window.api.trackUpdate('billing', x.id, { done: !x.done })); }));
}
function trkPick(title, then) {
  openModal(`<h2>${esc(title)}</h2><label class="search-box"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="tp-q" placeholder="Search patient name" autocomplete="off"></label>
    <div id="tp-list" class="lines trk-pick"></div><div class="actions"><button class="btn" id="tp-c">Cancel</button></div>`);
  const draw = () => { const q = $('tp-q').value.trim().toLowerCase();
    const hits = patients.filter((p) => !q || `${p.first} ${p.last}`.toLowerCase().includes(q)).slice(0, 30);
    $('tp-list').innerHTML = hits.map((p) => `<div class="line"><div><strong>${esc(fullName(p))}</strong><div class="muted small">${esc(fmtPhone(p.phone) || 'No phone')}</div></div><button class="btn" data-k="${esc(p.key)}">Choose</button></div>`).join('') || '<p class="muted small">No match.</p>';
    $('tp-list').querySelectorAll('button[data-k]').forEach((b) => (b.onclick = () => then(patients.find((p) => p.key === b.dataset.k)))); };
  $('tp-q').oninput = draw; draw(); $('tp-c').onclick = closeModal; setTimeout(() => $('tp-q').focus(), 50);
}
function billNote(x) {
  let who = x && x.key ? { key: x.key, name: x.name } : null, draft = x ? x.text : (billNote.draft || '');   // typed text survives a patient change
  const show = () => {
    openModal(`<h2>${x ? 'Edit Billing Note' : 'New Billing Note'}</h2>
      <div class="field"><span>Patient</span><div class="row-gap"><span id="bn-who">${who ? esc(who.name) : '<span class="muted">General (no patient)</span>'}</span><button class="btn small" id="bn-pick">${who ? 'Change' : 'Choose Patient'}</button>${who ? '<button class="btn small" id="bn-clear">None</button>' : ''}</div></div>
      <textarea id="bn-t" rows="6" maxlength="4000" placeholder="Balance, payment plan, insurance issue, refund…">${esc(draft)}</textarea>
      <div class="actions">${x ? '<button class="btn danger" id="bn-del">Hold to Delete</button><span style="flex:1"></span>' : ''}<button class="btn" id="bn-c">Cancel</button><button class="btn primary" id="bn-ok">${I.check}Save</button></div>`);
    const keep = () => { draft = $('bn-t').value; if (!x) billNote.draft = draft; };
    $('bn-c').onclick = () => { billNote.draft = ''; closeModal(); };
    $('bn-pick').onclick = () => { keep(); trkPick('Billing note for', (p) => { who = { key: p.key, name: fullName(p) }; show(); }); };
    if ($('bn-clear')) $('bn-clear').onclick = () => { keep(); who = null; show(); };
    if ($('bn-del')) holdConfirm($('bn-del'), async () => { closeModal(); trk = await window.api.trackUpdate('billing', x.id, null); renderTracking(); }, { ask: 'Delete this billing note?', ok: 'Delete', danger: true });
    $('bn-ok').onclick = async () => { const text = $('bn-t').value.trim(); if (!text) return toast('Write the note first.'); billNote.draft = ''; closeModal();
      trk = await window.api.trackUpdate('billing', x ? x.id : null, { text, key: who ? who.key : '', name: who ? who.name : '', by: (settings || {}).userName || '' }); renderTracking(); toast('Saved'); };
    setTimeout(() => $('bn-t').focus(), 50);
  };
  show();
}
document.querySelectorAll('#trk-tabs button').forEach((b) => (b.onclick = () => { trkTab = b.dataset.t; remember('trk-tab', trkTab); trkSub = trkTab === 'reviews' ? 'ask' : trkTab === 'newaccts' ? '' : 'you'; document.querySelectorAll('#trk-tabs button').forEach((x) => x.classList.toggle('on', x === b)); renderTracking(); }));
$('trk-q').oninput = renderTracking;
window.api.onTracking(() => { if (view === 'tracking') loadTracking(); });
