/* Emails and texts: when to send, sending hours, the Scheduled list, and the recipient suggestions. */
/* ---------- When to send: quick picks, custom time, quiet hours ---------- */
// A small dialog on top of whatever is open (the composer keeps its text and buttons underneath).
function subDialog(html) { const w = document.createElement('div'); w.className = 'sub-overlay'; w.innerHTML = `<div class="modal sub-modal">${html}</div>`; document.body.append(w); return w; }
async function pickSendTime(title = 'Send Later') {
  const q = await window.api.outboxQuiet();
  const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; };
  const mon = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(9, 0, 0, 0); return d; })();
  const picks = [['In 1 hour', new Date(Date.now() + 36e5)], ['Tomorrow 9 AM', at(1, 9)], ['Tomorrow 1 PM', at(1, 13)], ['Monday 9 AM', mon]];
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const hrs = (h) => fmtTime(new Date(2000, 0, 1, Math.floor(h), (h % 1) * 60));
  // What each quick pick really means once sending hours are applied ("In 1 hour" at 9:45 PM → tomorrow 8 AM).
  const eff = await Promise.all(picks.map(([, d2]) => window.api.outboxNextAllowed(d2.toISOString()).then((x) => new Date(x))));
  picks.forEach((pk, i) => { pk[2] = eff[i]; });
  return new Promise((resolve) => {
    let w = null; const done = (v) => { w.remove(); resolve(v); };
    w = subDialog(`<div class="send-head"><h2>${esc(title)}</h2><button class="icon-btn" id="pk-x">${I.x}</button></div>
      <div class="pick-grid">${picks.map(([l, d], i) => `<button class="pick" data-i="${i}">${picks[i][2] - d > 60000 ? `<b>${esc(fmtWhen(picks[i][2]))}</b><span>${esc(l)} · adjusted for sending hours</span>` : `<b>${esc(l)}</b><span>${esc(fmtWhen(picks[i][2]))}</span>`}</button>`).join('')}</div>
      <label class="pick-custom">${I.cal}<span>Pick a date and time</span><input type="datetime-local" id="pk-dt" min="${local(new Date())}" value="${local(at(1, 9))}"></label>
      <p class="muted small" id="pk-note">Sending hours: ${esc(hrs(q.start))}–${esc(hrs(q.end))}, ${esc(q.days.length === 6 && !q.days.includes(0) ? 'Mon–Sat' : q.days.length === 5 && !q.days.includes(0) && !q.days.includes(6) ? 'Mon–Fri' : 'set in Settings')}. Anything outside them waits for the next allowed time.</p>
      <div class="actions"><button class="btn" id="pk-cancel">Back</button><button class="btn primary" id="pk-ok">${I.clock}Schedule</button></div>`);
    let chosen = null;
    // Only the newest choice counts: an older lookup finishing late can't replace it; Schedule waits for it.
    let pickSeq = 0;
    const note = async (d) => { const my = ++pickSeq; $('pk-ok').disabled = true;
      const n = new Date(await window.api.outboxNextAllowed(d.toISOString())); if (my !== pickSeq) return;
      $('pk-ok').innerHTML = `${I.clock}Schedule for ${esc(fmtWhen(n))}`; chosen = n; $('pk-ok').disabled = false; };
    document.querySelectorAll('.pick').forEach((b) => (b.onclick = () => { document.querySelectorAll('.pick').forEach((x) => x.classList.toggle('on', x === b)); note(picks[b.dataset.i][1]); }));
    $('pk-dt').onchange = () => { document.querySelectorAll('.pick').forEach((x) => x.classList.remove('on')); const d = new Date($('pk-dt').value); if (!isNaN(d)) note(d); };
    note(picks[1][1]); document.querySelector('.pick[data-i="1"]').classList.add('on');
    $('pk-x').onclick = $('pk-cancel').onclick = () => done(null);
    $('pk-ok').onclick = () => done(chosen);
  });
}
// Outside sending hours: ask, with "wait until morning" first.
async function quietCheck() {
  const q = await window.api.outboxQuiet();
  if (q.allowedNow) return { when: null, respectQuiet: true };
  return new Promise((resolve) => {
    let w = null; const done = (v) => { w.remove(); resolve(v); };
    w = subDialog(`<div class="center-text"><div class="quiet-ic">${I.moon}</div><h2>It's outside sending hours</h2>
      <p class="muted">It's ${esc(fmtTime(new Date()))}. Patients won't be messaged at odd hours unless you choose to.</p></div>
      <div class="actions col"><button class="btn primary" id="qt-wait">${I.clock}Send ${esc(fmtWhen(q.next))}</button><button class="btn" id="qt-now">Hold to Send Now Anyway</button><button class="btn ghost" id="qt-back">Back</button></div>`);
    $('qt-wait').onclick = () => done({ when: new Date(q.next), respectQuiet: true });
    holdConfirm($('qt-now'), () => done({ when: null, respectQuiet: false }), { ask: "Send it now, outside sending hours?", ok: 'Send Now', did: 'Send' });
    $('qt-back').onclick = () => done(null);
  });
}

/* ---------- Scheduled list (texts and emails) ---------- */
let schedKind = '';
// Recipient suggestions: our own list (not the browser's), name first, then email and next visit / DOB.
// Starts-with matches on first name, last name or email come first; top 6; arrow keys + Enter; our own addresses left out.
function recipientPicker(input, box, onPick) {
  let hits = [], at = -1;
  const visitOf = (p) => { const full = patients.find((x) => x.key === p.key) || {}; const n = full.nextVisit && new Date(full.nextVisit) > Date.now() - 864e5 ? full.nextVisit : null; return n ? `next visit ${new Date(n).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : full.dob ? `DOB ${dobText(full.dob)}` : ''; };
  const close = () => { box.classList.add('hidden'); input.setAttribute('aria-expanded', 'false'); at = -1; };
  const paint = () => {
    box.innerHTML = hits.map((p, i) => `<button type="button" role="option" class="${i === at ? 'on' : ''}" data-i="${i}"><span class="em-av">${esc(initialsOf(`${p.first || ''} ${p.last || ''}`))}</span><span class="sg-main"><b>${esc(`${p.first || ''} ${p.last || ''}`.trim() || p.email)}</b><span>${esc(p.email)}</span></span><em>${esc(visitOf(p))}</em></button>`).join('');
    box.classList.toggle('hidden', !hits.length); input.setAttribute('aria-expanded', String(!!hits.length));
    box.querySelectorAll('button').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); pick(hits[+b.dataset.i]); }));
  };
  const pick = (p) => { if (!p) return; input.value = p.email; onPick(p); close(); input.dispatchEvent(new Event('change')); };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase(); at = -1;
    if (q.length < 1) { hits = []; return paint(); }
    const score = (p) => { const f = (p.first || '').toLowerCase(), l = (p.last || '').toLowerCase(), e = p.email.toLowerCase(), full = `${f} ${l}`;
      return f.startsWith(q) || l.startsWith(q) || full.startsWith(q) ? 0 : e.startsWith(q) ? 1 : full.includes(q) || e.includes(q) ? 2 : 9; };
    hits = patientEmails().filter((p) => !ours(p.email)).map((p) => [score(p), p]).filter(([sc]) => sc < (q.length < 2 ? 2 : 9)).sort((a, b) => a[0] - b[0] || String(a[1].last).localeCompare(String(b[1].last))).slice(0, 6).map(([, p]) => p);
    paint();
  });
  input.addEventListener('keydown', (e) => {
    if (box.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; paint(); }
    else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); pick(hits[at]); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
}
async function scheduledModal(e) {
  if (e && e.currentTarget && e.currentTarget.dataset) schedKind = e.currentTarget.dataset.kind || '';
  const kind = schedKind;
  const list = (await window.api.outboxList()).filter((x) => !kind || (kind === 'email' ? x.kind === 'email' : x.kind !== 'email'));
  const ST = { scheduled: ['Scheduled', ''], sending: ['Sending', ''], sent: ['Sent', 'ok'], failed: ['Not sent', 'bad'], cancelled: ['Cancelled', 'muted'], uncertain: ['Check this one', 'bad'], checked: ['Checked', 'muted'] };
  openModal(`<div class="send-head"><h2>${kind === 'email' ? 'Scheduled emails' : kind ? 'Scheduled texts' : 'Scheduled'}</h2><button class="icon-btn" id="sc-x">${I.x}</button></div>
    ${list.length ? `<div class="sched-list">${list.map((x) => `<div class="sched-item s-${x.status}" data-id="${esc(x.id)}">
      <span class="sk">${x.kind === 'email' ? I.mail : I.msg}</span>
      <div class="sb"><b>${esc(x.to || x.label)}</b><span class="muted small">${esc(x.label)}${x.preview && x.preview !== x.label ? ' · ' + esc(String(x.preview).replace(/<[^>]+>/g, '').slice(0, 70)) : ''}</span>
        <span class="small ${ST[x.status][1]}">${esc(ST[x.status][0])} · ${esc(x.status === 'scheduled' ? fmtWhen(x.sendAt) : fmtWhen(x.doneAt || x.sendAt))}${x.error ? ' · ' + esc(x.error) : ''}</span></div>
      <div class="row-gap">${x.status === 'scheduled' ? '<button class="btn small sc-now">Send Now</button><button class="btn small sc-time">Change Time</button><button class="icon-btn sc-cancel" title="Cancel scheduled send" aria-label="Cancel scheduled send">' + I.x + '</button>' : x.status === 'uncertain' || x.status === 'failed' ? '<button class="btn small sc-ok">Dismiss Notice</button>' : ''}</div>
    </div>`).join('')}</div>` : '<p class="muted" style="padding:16px 4px">Nothing scheduled. Use <b>Send Later</b> on any text or email.</p>'}
    <div class="actions"><button class="btn primary" id="sc-done">Close</button></div>`);
  $('sc-x').onclick = $('sc-done').onclick = closeModal;
  // Refresh only if this Scheduled window is still the one open (never over a composer opened since).
  const mine = document.querySelector('.sched-list') || $('sc-done');
  const again = (ms) => setTimeout(() => { if (document.body.contains(mine)) scheduledModal(); }, ms);
  document.querySelectorAll('.sched-item').forEach((el) => {
    const id = el.dataset.id, q = (c) => el.querySelector(c);
    // Each action reports what actually happened (it may already be sending), then the list shows the real state.
    const gone = "Too late: it's already being sent. See its status below.";
    if (q('.sc-now')) q('.sc-now').onclick = async () => { if (!(await askConfirm(`Send to ${q('.sb b').textContent} now instead of ${q('.sb .small:last-child').textContent.split(' · ')[1] || 'its scheduled time'}?`, { ok: 'Send Now' }))) return; const ok = await window.api.outboxSendNow(id); toast(ok ? 'Sending now' : gone); again(ok ? 1500 : 0); };
    if (q('.sc-time')) q('.sc-time').onclick = async () => { const d = await pickSendTime('Change Time'); if (d) { const ok = await window.api.outboxReschedule(id, d.toISOString()); toast(ok ? `Moved to ${fmtWhen(d)}` : gone); } scheduledModal(); };
    if (q('.sc-cancel')) q('.sc-cancel').onclick = async () => { const ok = await window.api.outboxCancel(id); toast(ok ? 'Cancelled. It will not be sent.' : gone); again(0); };
    if (q('.sc-ok')) q('.sc-ok').onclick = async () => { await window.api.outboxDismiss(id); scheduledModal(); };
  });
}
// "Scheduled emails" in Emails, "Scheduled texts" in Texts; each opens only its own kind.
window.api.onOutbox(paintSchedCount);
