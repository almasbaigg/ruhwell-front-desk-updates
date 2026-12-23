/* Ruhwell Front Desk — Tracking: Google reviews, no-shows & reschedules (one-time courtesy), billing notes.
   Everything here stays encrypted on this computer. Built only from shared components and theme values. */
let trk = { attendance: [], reviews: {}, billing: [] }, trkTab = recall('trk-tab', 'reviews'), trkSub = recall('trk-sub', 'ask'), trkBill = recall('trk-bill', 'open');
if (!['reviews', 'noshows', 'billing', 'newaccts'].includes(trkTab)) trkTab = 'reviews';
let trkFu = { rows: [] };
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
}
function trkRow({ p, title, sub, tag, tagTone, acts }) {
  return `<div class="trk-row"><div class="avatar">${esc(initials(p || {}))}</div><div class="trk-main"><strong>${esc(title)}</strong>${tag ? `<span class="trk-tag tone-${tagTone || 'info'}">${esc(tag)}</span>` : ''}<div class="muted small">${sub}</div></div><div class="trk-acts">${acts || ''}</div></div>`;
}
function renderTracking() {
  const q = ($('trk-q').value || '').trim().toLowerCase(), hit = (s) => !q || String(s).toLowerCase().includes(q);
  const L = $('trk-list'), sub = $('trk-sub');
  let html = '', subHtml = '', foot = '';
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
    subHtml = `<div class="seg-toggle small" id="trk-rv">${[['ask', 'To Ask'], ['asked', 'Asked'], ['done', 'Reviewed']].map(([v, l]) => `<button data-v="${v}" class="${trkSub === v ? 'on' : ''}">${l} <i>${n[v] || ''}</i></button>`).join('')}</div>`;
    const ask = (k, label = 'Ask for Review') => `<button class="btn small outline-teal trk-ask" data-k="${esc(k)}">${I.send}${label}</button>`;
    const left = (k) => `<button class="btn small trk-left" data-k="${esc(k)}">${I.check}Left a Review</button>`;
    if (trkSub === 'ask') html = toAsk.filter((p) => hit(fullName(p) + p.phone)).map((p) => trkRow({ p, title: fullName(p), sub: `Seen ${esc(fmtDateShort(p.lastSeenAt))} · ${esc(fmtPhone(p.phone))}`, acts: left(p.key) + ask(p.key) })).join('');
    if (trkSub === 'asked') html = askedL.filter((a) => hit((a.r ? fullName(a.r) : a.name || '') + a.phone)).map((a) => trkRow({ p: a.r || { first: a.name }, title: a.r ? fullName(a.r) : a.name || fmtPhone(a.phone), sub: `Asked ${esc(fmtDateShort(a.last))}${a.at.length > 1 ? ` · ${a.at.length} times` : ''} · ${esc(fmtPhone(a.phone))}`, tag: Date.now() - new Date(a.last) > 30 * 864e5 ? 'No review yet' : '', tagTone: 'soon', acts: (Date.now() - new Date(a.last) > 14 * 864e5 && a.r && !a.r.dnt ? ask(a.k, 'Ask Again') : '') + left(a.k) })).join('');
    if (trkSub === 'done') html = done.filter((d) => hit((d.r ? fullName(d.r) : '') + (d.phone || ''))).map((d) => trkRow({ p: d.r || {}, title: d.r ? fullName(d.r) : fmtPhone(d.phone), sub: `Review marked ${esc(fmtDateShort(d.at))}`, tag: 'Reviewed', tagTone: 'done', acts: `<button class="btn small trk-unleft" data-k="${esc(d.k)}">Undo</button>` })).join('');
    foot = trkSub === 'ask' ? 'Patients checked in during the last 4 months who haven’t been asked yet (filled in as visits are checked in).' : trkSub === 'asked' ? 'Google doesn’t tell the app who reviewed: mark them when you see the review.' : '';
  } else if (trkTab === 'noshows') {
    // Per patient: the first one is the courtesy; any after that is a charge (until marked charged or waived).
    const groups = {};
    for (const x of trk.attendance) { const r = trkWho(x), k = (r && r.key) || x.key || x.patientId || `${x.first}|${x.last}|${x.dob}|${x.phone}`; (groups[k] = groups[k] || { r, x, list: [] }).list.push(x); }
    const G = Object.values(groups).map((g) => {
      const list = g.list.sort((a, b) => String(a.start || a.at).localeCompare(String(b.start || b.at)));
      const counted = list.filter((e) => e.status !== 'waived' && e.status !== 'corrected' && !(e.corrected && e.status === 'open')), charge = counted.slice(1).filter((e) => e.status === 'open');
      return { ...g, list, counted, charge, last: list[list.length - 1] };
    }).sort((a, b) => (b.charge.length - a.charge.length) || String(b.last.start || b.last.at).localeCompare(String(a.last.start || a.last.at)));
    const shown = G.filter((g) => trkSub !== 'charge' || g.charge.length);
    const n = { all: G.length, charge: G.filter((g) => g.charge.length).length };
    if (!['all', 'charge'].includes(trkSub)) trkSub = 'all';
    subHtml = `<div class="seg-toggle small" id="trk-ns">${[['all', 'Everyone'], ['charge', 'To Charge']].map(([v, l]) => `<button data-v="${v}" class="${trkSub === v ? 'on' : ''}">${l} <i>${n[v] || ''}</i></button>`).join('')}</div><button class="btn small" id="trk-ns-add">${I.plus}Add</button>`;
    html = shown.filter((g) => hit(fullName(g.r || g.x) + (g.x.phone || ''))).map((g) => {
      const tag = g.charge.length ? `Charge · ${g.charge.length}` : g.counted.length ? 'Courtesy used' : g.list.some((e) => e.corrected) ? 'Corrected' : 'Waived';
      const events = g.list.map((e, i) => { const isCharge = g.charge.includes(e), st = e.corrected ? (e.status === 'charged' ? ' · charged, but RxNT corrected it' : ' · corrected in RxNT') : e.status === 'charged' ? ' · charged' : e.status === 'waived' ? ' · waived' : i === g.list.indexOf(g.counted[0]) ? ' · courtesy' : '';
        return `<span class="trk-ev ${isCharge ? 'tone-gone' : ''}">${esc(TRK_KIND[e.kind] || e.kind)} ${esc(fmtDateShort(e.start || e.at))}${st}<button class="trk-ev-x" data-id="${esc(e.id)}" title="Not right? Remove">${I.x}</button></span>`; }).join('');
      const acts = g.charge.length ? `<button class="btn small trk-waive" data-ids="${esc(g.charge.map((e) => e.id).join(','))}">Waive</button><button class="btn small primary trk-charged" data-ids="${esc(g.charge.map((e) => e.id).join(','))}">${I.check}Charged</button>` : '';
      return `<div class="trk-row tall"><div class="avatar">${esc(initials(g.r || g.x))}</div><div class="trk-main"><strong>${esc(fullName(g.r || g.x))}</strong><span class="trk-tag tone-${g.charge.length ? 'gone' : 'soon'}">${esc(tag)}</span><div class="trk-evs">${events}</div></div><div class="trk-acts">${acts}</div></div>`;
    }).join('');
    foot = 'Filled in from RxNT schedule changes. The first one is the courtesy; any after that shows under To Charge.';
  } else if (trkTab === 'newaccts') {
    // New-account follow-ups (3.12): RxNT accounts that never booked. Filled in by the computer that sends texts.
    const FU = { active: 'In progress', waiting: 'Needs your OK', ready: 'Ready to close', booked: 'Booked', replied: 'Got in touch', stopped: 'Stopped', closed: 'Closed' };
    const groups = { now: ['active', 'waiting'], ok: ['waiting'], ready: ['ready'], done: ['booked', 'replied', 'stopped', 'closed'] };
    if (!groups[trkSub]) trkSub = 'now';
    const rows = (trkFu.rows || []).map((r) => ({ ...r, p: patients.find((x) => x.key === r.key) || { first: 'Chart', last: r.chart } }));
    const n = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, rows.filter((r) => g.includes(r.status)).length]));
    subHtml = `<div class="seg-toggle small" id="trk-fu">${[['now', 'In Progress'], ['ok', 'Needs OK'], ['ready', 'Ready to Close'], ['done', 'Done']].map(([v, l]) => `<button data-v="${v}" class="${trkSub === v ? 'on' : ''}">${l} <i>${n[v] || ''}</i></button>`).join('')}</div>${trkSub === 'ready' && n.ready ? '<button class="btn small" id="fu-closed-all">Mark All Closed</button>' : ''}`;
    const tone = { waiting: 'soon', ready: 'gone', active: 'info', booked: 'done', replied: 'done', closed: 'done' };
    html = rows.filter((r) => groups[trkSub].includes(r.status) && hit(fullName(r.p) + (r.chart || ''))).sort((a, b) => String(b.firstSeenAt).localeCompare(String(a.firstSeenAt))).map((r) => {
      const sent = r.steps.map((x) => `<span class="trk-ev">${x.n} of 3 · ${esc(x.via)} · ${esc(fmtDateShort(x.at))}${x.state === 'scheduled' ? ' (waiting for sending hours)' : x.state === 'uncertain' ? ' (check this one)' : x.state === 'failed' ? ' (didn’t send)' : ''}</span>`).join('');
      const lines = [`Account seen ${esc(fmtDateShort(r.firstSeenAt))}${r.chart ? ` · chart ${esc(r.chart)}` : ''}`, r.manual ? `${r.manual} earlier text${r.manual > 1 ? 's' : ''} from you` : '', r.next && ['active', 'waiting'].includes(r.status) ? `Next: ${r.next.n} of 3 ${new Date(r.next.due) > Date.now() ? 'on ' + esc(fmtDateShort(r.next.due)) : 'now'}` : '', r.closeOn ? `File closes ${esc(fmtDateShort(r.closeOn))}` : '', r.why ? esc(r.why) : ''].filter(Boolean).join(' · ');
      const acts = r.status === 'waiting' ? `<button class="btn small primary fu-ok" data-k="${esc(r.key)}">${I.send}Send ${r.waiting} of 3</button><button class="btn small fu-stop" data-k="${esc(r.key)}">Stop</button>`
        : r.status === 'active' ? `<button class="btn small fu-stop" data-k="${esc(r.key)}">Stop</button>`
        : r.status === 'ready' ? `<button class="btn small fu-rx">Open in RxNT</button><button class="btn small primary fu-closed" data-k="${esc(r.key)}">${I.check}Closed</button>`
        : r.status === 'stopped' ? `<button class="btn small fu-resume" data-k="${esc(r.key)}">Resume</button>` : '';
      return `<div class="trk-row tall"><div class="avatar">${esc(initials(r.p))}</div><div class="trk-main"><strong>${esc(fullName(r.p))}</strong><span class="trk-tag tone-${tone[r.status] || 'info'}">${esc(FU[r.status] || r.status)}</span><div class="muted small">${lines}</div>${sent ? `<div class="trk-evs">${sent}</div>` : ''}</div><div class="row-gap">${acts}</div></div>`;
    }).join('');
    foot = !trkFu.sender ? 'Follow-ups are sent and tracked on the computer that sends scheduled texts (Maria’s Mac).' : !trkFu.on ? 'New-account follow-ups are off (Settings → Messages).'
      : trkSub === 'ready' ? 'No reply after the last note. Make them inactive in RxNT (the app doesn’t change RxNT), then mark them closed here.'
      : 'People who made an RxNT account but haven’t booked. Follow-ups at about 3 days, 2 weeks and 4 weeks, in sending hours; they stop when someone books, texts or calls, or replies STOP.';
  } else {
    const open = trk.billing.filter((b) => !b.done), done = trk.billing.filter((b) => b.done);
    if (!['open', 'done'].includes(trkBill)) trkBill = 'open';
    subHtml = `<div class="seg-toggle small" id="trk-bl">${[['open', 'Open', open.length], ['done', 'Resolved', done.length]].map(([v, l, c]) => `<button data-v="${v}" class="${trkBill === v ? 'on' : ''}">${l} <i>${c || ''}</i></button>`).join('')}</div><button class="btn small primary" id="trk-bl-add">${I.plus}New Note</button>`;
    html = (trkBill === 'open' ? open : done).filter((b) => hit(`${b.name} ${b.text}`)).map((b) => `<div class="trk-row tall"><div class="avatar">${esc(b.name ? initials({ first: b.name.split(' ')[0], last: b.name.split(' ').slice(-1)[0] }) : '$')}</div><div class="trk-main"><strong>${esc(b.name || 'General')}</strong><div class="trk-note">${esc(b.text)}</div><div class="muted small">${esc(fmtDateShort(b.at))}${b.by ? ' · ' + esc(b.by) : ''}${b.done && b.doneAt ? ' · resolved ' + esc(fmtDateShort(b.doneAt)) : ''}</div></div><div class="trk-acts"><button class="icon-btn ghost trk-bl-edit" data-id="${esc(b.id)}" title="Edit">${I.edit}</button><button class="btn small trk-bl-done" data-id="${esc(b.id)}">${b.done ? 'Reopen' : `${I.check}Resolved`}</button></div></div>`).join('');
    foot = 'Billing notes stay on this computer, encrypted, and are never in reports or logs.';
  }
  sub.innerHTML = subHtml;
  L.innerHTML = html || `<div class="all-clear small-clear">${I.check}<b>${q ? 'No matches' : 'Nothing here'}</b></div>`;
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
  if ($('fu-closed-all')) $('fu-closed-all').onclick = async () => { const keys = (trkFu.rows || []).filter((r) => r.status === 'ready').map((r) => r.key); if (!(await askConfirm(`Mark ${keys.length} as closed? Do this after making them inactive in RxNT.`, { ok: 'Mark Closed' }))) return; fuDo(() => window.api.fuClosed(keys), 'Marked closed'); }; seg('trk-ns', (v) => { trkSub = v; remember('trk-sub', v); }); seg('trk-bl', (v) => { trkBill = v; remember('trk-bill', v); });
  const recOf = (k) => (k.startsWith('ph:') ? trkWho({ phone: k.slice(3) }) : patients.find((p) => p.key === k));
  L.querySelectorAll('.trk-ask').forEach((b) => (b.onclick = () => { const r = recOf(b.dataset.k); if (!r) return toast('No contact for this number.'); messageModal({ ...r, rec: r, cat: 'seen' }, 'review'); }));
  L.querySelectorAll('.trk-left').forEach((b) => (b.onclick = async () => { const k = b.dataset.k; re(await window.api.trackUpdate('review', k, {})); toast('Marked as reviewed', async () => re(await window.api.trackUpdate('review', k, null))); }));
  L.querySelectorAll('.trk-unleft').forEach((b) => (b.onclick = async () => re(await window.api.trackUpdate('review', b.dataset.k, null))));
  const setAll = async (ids, status, msg) => { let t; for (const id of ids) t = await window.api.trackUpdate('attendance', id, { status }); re(t); toast(msg, async () => { let u; for (const id of ids) u = await window.api.trackUpdate('attendance', id, { status: 'open' }); re(u); }); };
  L.querySelectorAll('.trk-charged').forEach((b) => (b.onclick = () => setAll(b.dataset.ids.split(','), 'charged', 'Marked charged')));
  L.querySelectorAll('.trk-waive').forEach((b) => (b.onclick = () => setAll(b.dataset.ids.split(','), 'waived', 'Waived')));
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
      <div class="actions">${x ? '<button class="btn danger" id="bn-del">Delete</button><span style="flex:1"></span>' : ''}<button class="btn" id="bn-c">Cancel</button><button class="btn primary" id="bn-ok">${I.check}Save</button></div>`);
    const keep = () => { draft = $('bn-t').value; if (!x) billNote.draft = draft; };
    $('bn-c').onclick = () => { billNote.draft = ''; closeModal(); };
    $('bn-pick').onclick = () => { keep(); trkPick('Billing note for', (p) => { who = { key: p.key, name: fullName(p) }; show(); }); };
    if ($('bn-clear')) $('bn-clear').onclick = () => { keep(); who = null; show(); };
    if ($('bn-del')) $('bn-del').onclick = async () => { if (!(await askConfirm('Delete this billing note?', { ok: 'Delete', danger: true }))) return; closeModal(); trk = await window.api.trackUpdate('billing', x.id, null); renderTracking(); };
    $('bn-ok').onclick = async () => { const text = $('bn-t').value.trim(); if (!text) return toast('Write the note first.'); billNote.draft = ''; closeModal();
      trk = await window.api.trackUpdate('billing', x ? x.id : null, { text, key: who ? who.key : '', name: who ? who.name : '', by: (settings || {}).userName || '' }); renderTracking(); toast('Saved'); };
    setTimeout(() => $('bn-t').focus(), 50);
  };
  show();
}
document.querySelectorAll('#trk-tabs button').forEach((b) => (b.onclick = () => { trkTab = b.dataset.t; remember('trk-tab', trkTab); trkSub = trkTab === 'reviews' ? 'ask' : trkTab === 'newaccts' ? 'now' : 'all'; document.querySelectorAll('#trk-tabs button').forEach((x) => x.classList.toggle('on', x === b)); renderTracking(); }));
$('trk-q').oninput = renderTracking;
window.api.onTracking(() => { if (view === 'tracking') loadTracking(); });
