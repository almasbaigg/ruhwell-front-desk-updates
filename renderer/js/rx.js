/* RxNT page: everything unfinished in RxNT, grouped the way RxNT groups it (Clinical, Prescriptions, Billing).
   Within each group the most urgent is first (red, then amber). Prescriptions are time-sensitive and show how
   long they've waited. Read-only: every item opens RxNT, where the work is done. */
let rxData = { items: [] };
const RX_KIND = { pending: 'Pending', refill: 'Refill request', failed: 'Failed to send', sent: 'Sent', voided: 'Voided' };
const RANK = { red: 0, amber: 1, green: 2 };

let rxSnoozed = {};
// "Done here": for RxNT items this app can't clear, hide them here and on Today until they change in RxNT
// (the key includes what they say, e.g. the count), the same as Done here on Today.
const rxDoneHere = (key) => () => window.api.snooze(key, Date.now() + 10 * 365 * 864e5);
async function loadRx(force) {
  const [rx, portal, sn] = await Promise.all([loading(() => (force ? window.api.rxRefresh() : window.api.rxList())), window.api.portalList(), window.api.snoozes()]);
  rxData = rx; rxSnoozed = sn || {};
  renderWork(rx, portal);
}

// How urgent a prescription is: failed = red now; otherwise amber after 1 hour, red after 3 (or once office hours end).
function rxUrgency(i) {
  if (i.kind === 'failed') return 'red';
  if (!i.at) return 'amber';
  const h = hoursSince(i.at), end = (settings.sync || {}).busyEnd || '17:00', now = new Date();
  const pastClose = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` >= end;
  return h >= 3 || (pastClose && h >= 1) ? 'red' : h >= 1 ? 'amber' : 'green';
}
function visitToday(name) {
  const n = String(name || '').toLowerCase(); if (!n) return null;
  const v = (((dayStore[ymd()] || {}).items) || []).find((a) => `${a.first} ${a.last}`.toLowerCase() === n || `${a.last}, ${a.first}`.toLowerCase() === n);
  return v ? fmtTime(v.start) : null;
}

function groups(rx, portal) {
  const c = rx.counts || {};
  const count = (n, one, many, sub, urg, open, k) => (n > 0 ? [{ urg, icon: I.check, title: `${n} ${n > 1 ? many : one}`, sub, open, key: k ? `todo:${k}:${n}` : '', doneHere: !!k }] : []);
  const clinical = [
    ...((rx.unsigned || []).length && c.unsigned ? rx.unsigned.map((n) => ({ urg: 'red', icon: I.edit, title: `${n.first} ${n.last}`.trim() || 'Patient', tag: 'Note to sign', wait: n.at, sub: [n.at && `Visit ${fmtDateShort(n.at)}`, n.complaint].filter(Boolean).join(' · ') || 'Waiting for your signature', open: 'unsigned' }))
      : count(c.unsigned, 'encounter to sign', 'encounters to sign', 'Notes waiting for your signature', 'red', 'unsigned')),
    ...count(c.labs, 'lab result to review', 'lab results to review', 'New results waiting', 'red', 'todo', 'labs'),
    ...count(c.documents, 'document to review', 'documents to review', 'Outside records, forms and faxes waiting in RxNT', 'amber', 'todo', 'documents'),
    ...count(c.referrals, 'referral', 'referrals', 'Referrals waiting in RxNT', 'amber', 'todo', 'referrals'),
    ...[].filter(() => false).map((m) => ({   // portal messages have their own section now (RxNT Portal Messages) urg: hoursSince(m.at) >= 4 ? 'red' : 'amber', icon: I.msg, title: m.title, tag: 'Portal message', wait: m.at,
      sub: `“${String(m.excerpt || '').slice(0, 110)}”`, open: 'messages', done: () => window.api.portalDone(m.id) })),
    ...count(c.tasks, 'patient task', 'patient tasks', 'Tasks and requests from patients', 'amber', 'todo', 'tasks'),
  ];
  const prescriptions = (rx.items || []).map((i) => {
    const v = visitToday(i.patient);
    return { urg: rxUrgency(i), icon: I.pill, title: i.patient || 'Patient', tag: RX_KIND[i.kind], wait: i.at, c2: i.c2,
      sub: [i.med, i.pharmacy, v && `Visit today ${v}`].filter(Boolean).join(' · ') || i.detail || 'Waiting in RxNT', open: 'rx' };
  });
  const flags = rx.flags || [];
  const billing = [
    ...count(c.awaiting, 'visit awaiting billing', 'visits awaiting billing', 'Finish the encounter so the biller can bill it', 'amber', 'todo', 'awaiting'),
    ...(c.unposted > 0 ? [{ urg: (rx.payments || []).some((p) => p.at && hoursSince(p.at) >= 7 * 24) ? 'red' : 'amber', icon: I.check, title: `${c.unposted} payment${c.unposted > 1 ? 's' : ''} to post`,
      sub: `Card charged, not applied to a visit yet${(rx.payments || []).length ? ` · oldest ${waitLabel(rx.payments.reduce((a, p) => (p.at && p.at < a ? p.at : a), new Date().toISOString()))} ago` : ''}`, open: 'billing', key: `todo:unposted:${c.unposted}`, doneHere: true }] : []),
    ...flags.map((f) => ({ urg: 'amber', icon: I.check, title: f.patient, tag: 'Review payment', pay: true, sub: payWords(f), open: 'billing', key: `flag:${f.patient}:${f.payments.map((p) => p.amount + '@' + p.date).join(',')}`, doneHere: true })),
  ];
  const live = (l) => l.filter((r) => !(r.key && rxSnoozed[r.key]));
  const sort = (l) => live(l).sort((a, b) => RANK[a.urg] - RANK[b.urg] || (b.wait ? hoursSince(b.wait) : 0) - (a.wait ? hoursSince(a.wait) : 0));
  return [
    { key: 'clinical', label: 'Clinical', rows: sort(clinical), info: '' },
    { key: 'rx', label: 'Prescriptions', rows: sort(prescriptions), info: '' },
    { key: 'billing', label: 'Billing', rows: sort(billing), info: c.unbilled ? `Biller's queue: ${c.unbilled} unbilled` : '' },
  ];
}

// Two charges close together: "Charged twice" only when the amounts match; a small one plus a full one can be normal.
function payWords(f) {
  const P = f.payments || [], same = P.length > 1 && P.every((p) => Number(p.amount) === Number(P[0].amount)), d = (x) => String(x || '').replace(/\/\d{4}$/, ''), days = [...new Set(P.map((p) => d(p.date)).filter(Boolean))], when = days.length ? ` on ${days.join(' and ')}` : '';
  return same ? `Charged twice${when}: ${P.map((p) => '$' + p.amount).join(' + ')}` : `${P.length} charges${when}: ${P.map((p) => '$' + p.amount).join(' + ')}`;
}
let rxPayOpen = false;   // the payments to look at are folded under one line
function rxRowHTML(r, id) {
  return `<div class="rx-row u-${r.urg}" data-title="${esc(String(r.title || '').toLowerCase())}"><span class="ic">${r.icon}</span>
    <div class="body"><p class="t"><span${peekAttr(recByName(r.title))}>${esc(r.title)}</span>${r.tag ? `<span class="pill ${r.urg === 'red' ? 'red' : r.urg === 'amber' ? 'amber' : ''}">${esc(r.tag)}</span>` : ''}${r.c2 ? '<span class="pill c2">Schedule II · needs Dr. Baig, see patient first</span>' : ''}</p><p class="d">${esc(r.sub)}</p></div>
    ${r.wait ? `<span class="wait u-${r.urg}">waiting ${esc(waitLabel(r.wait))}</span>` : '<span></span>'}
    <div class="row-gap"><button class="btn soft" data-open="${r.open}">Open in RxNT</button>${r.done || r.doneHere ? `<button class="btn soft" title="${r.done ? 'Mark done' : 'Dismiss here (still open in RxNT)'}" data-done="${id}">${I.check}${r.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}</div></div>`;
}

function renderWork(rx, portal) {
  const c = rx.counts || {};
  if (!rx.available) {
    $('rx-sub').textContent = '';
    $('rx-groups').innerHTML = `<div class="empty-state">${emptyArt(rx.error === 'signin' ? 'key' : 'clear')}<h3>${rxProblem(rx)}</h3><p>${rx.error === 'signin' ? 'RxNT signed you out. Reconnect in Settings.' : rx.error ? 'RxNT didn\'t load in time. It tries again shortly, or press Check now.' : 'Unfinished RxNT work shows here.'}</p><button class="btn" id="rx-retry">Check now</button></div>`;
    $('rx-retry').onclick = () => loadRx(true); $('rx-history').classList.add('hidden'); return;
  }
  const gs = groups(rx, portal), all = gs.flatMap((g) => g.rows), done = [];
  // History (sent and voided) lives inside Prescriptions, folded into one line.
  const hist = rx.sent || [], sentL = hist.filter((i) => i.kind === 'sent'), voidedL = hist.filter((i) => i.kind === 'voided');
  const hblock = (label, list, total) => total ? `<p class="hist-label">${label} <span class="muted">${total}</span></p>` + list.map((i, k) => `<div class="hist-row"><b><i class="hist-n">${k + 1}</i>${esc(i.patient || 'Patient')}</b><span>${esc([i.med, i.pharmacy, i.detail].filter(Boolean).join(' · ').slice(0, 120))}</span></div>`).join('') : '';
  const histHTML = (c.sent || c.voided) ? `<details class="history rx-hist-inline"><summary><span>Sent &amp; voided</span><em>${c.sent || 0} sent · ${c.voided || 0} voided</em></summary><div class="hist-body">${hblock('Sent', sentL, c.sent) + hblock('Voided', voidedL, c.voided)}</div></details>` : '';
  $('rx-sub').textContent = `${all.length ? all.length + ' need you' : 'All caught up'} · updated ${minsAgo(rx.at)}`;
  const rows = (l) => l.map((r) => { if (r.done || r.doneHere) done.push(r.done || rxDoneHere(r.key)); return rxRowHTML(r, done.length - 1); }).join('');
  const payFold = (l) => (l.length < 3 ? rows(l) : `<details class="rx-fold"${rxPayOpen ? ' open' : ''}><summary><span>${l.length} payments to review</span><em>${esc(l.slice(0, 3).map((r) => String(r.title).split(',')[0]).join(', '))}${l.length > 3 ? '…' : ''}</em>${I.down}</summary><div class="list">${rows(l)}</div></details>`);
  const had = rxHad; rxHad = {}; gs.forEach((g) => { rxHad[g.key] = g.rows.length; });   // the last thing in a panel was just finished: its drawing comes in once
  $('rx-groups').innerHTML = gs.map((g) => {
    const red = g.rows.filter((r) => r.urg === 'red').length;
    const head = `<div class="group-title"><h2>${g.label}</h2>${g.rows.length ? `<span class="gcount ${red ? 'red' : 'amber'}">${g.rows.length}</span>` : `<span class="gclear">${I.check}All clear</span>`}${g.info ? `<em>${esc(g.info)}</em>` : ''}</div>`;
    return `<section class="rx-group g-${g.key}${g.rows.length ? '' : ' clear'}${!g.rows.length && had[g.key] ? ' just-clear' : ''}${g.rows.length > 2 && g.rows.length === Math.max(...gs.map((x) => x.rows.length)) ? ' most' : ''}">${head}${g.rows.length ? `<div class="list">${rows(g.rows.filter((r) => !r.pay))}${payFold(g.rows.filter((r) => r.pay))}</div>` : ''}${g.rows.length ? '' : `<div class="rx-end">${emptyArt('clear')}</div>`}${g.key === 'rx' ? histHTML : ''}</section>`;
  }).join('');
  $('rx-groups').querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => window.api.openRxnt(b.dataset.open)));
  $('rx-groups').querySelectorAll('[data-done]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.closest('.rx-row').classList.add('leaving'); const r = await done[+b.dataset.done]().catch(() => ({ error: true })); toast(r && r.error ? "Couldn't mark that done." : b.title.startsWith('Dismiss') ? 'Dismissed here. Still open in RxNT.' : 'Marked done', null, r && r.error ? 'bad' : 'ok'); setTimeout(loadRx, 280); }));
  const pf = $('rx-groups').querySelector('.rx-fold'); if (pf) pf.addEventListener('toggle', () => { rxPayOpen = pf.open; });
  $('rx-history').classList.add('hidden');   // now inside the Prescriptions group
}
$('rx-open').onclick = () => window.api.openRxnt();

// Opened from Today: scroll to that row and flash it.
let rxHad = {};
function focusRx(title) { const t = String(title || '').toLowerCase(); let n = 0; const iv = setInterval(() => { const r = [...document.querySelectorAll('#rx-groups .rx-row')].find((x) => x.dataset.title === t); if (r || ++n > 30) { clearInterval(iv); if (r) { const fo = r.closest('.rx-fold'); if (fo) fo.open = true; r.scrollIntoView({ block: 'center', behavior: glide() }); r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); } } }, 150); }
