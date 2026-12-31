/* RxNT Portal Messages (Maria's idea, Dec 2): patient messages that come to the admin account in RxNT, in their own
   place, laid out and worded like Texts. Read the whole conversation here and reply: write → Send → confirm.
   The reply goes into RxNT only after that confirmation, and only counts as sent once RxNT shows it in the thread. */
const pmUnsure = {};   // conversation id → when a reply went unconfirmed (no plain retry until checked)
let pmFilter = 'needs', pmOpen = null, pmData = { conversations: [] }, pmTouched = false;
$('pm-filter').querySelectorAll('button').forEach((b) => (b.onclick = () => { pmTouched = true; pmFilter = b.dataset.f; $('pm-filter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); renderPortal(); }));
$('pm-search').oninput = () => renderPortal();
async function loadPortal(force) {
  window.api.syncStatus().then((st) => { window.__rxntUser = st.rxntUser || ''; const e = document.querySelector('#view-portal .eyebrow'); if (e) e.textContent = st.rxntUser && /@|^[\w.-]+$/.test(st.rxntUser) ? `RxNT portal · ${st.rxntUser}` : 'RxNT portal'; }).catch(() => {});
  if (force) await window.api.portalRefresh().catch(() => {});
  pmData = await window.api.portalList().catch(() => ({ conversations: [] }));
  // Nothing waiting: open on All so earlier conversations are right there (until you pick a tab yourself).
  const cs = pmData.conversations || [];
  if (!pmTouched && cs.length && !cs.some((c) => c.needsReply && !c.done) && pmFilter === 'needs') { pmFilter = 'all'; $('pm-filter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.f === 'all')); }
  renderPortal();
  if (pmOpen && !force) openPortal(pmOpen, true);
}
function renderPortal() {
  const q = $('pm-search').value.trim().toLowerCase();
  const all = (pmData.conversations || []).slice().sort((a, b) => new Date(b.at) - new Date(a.at));
  const list = all.filter((c) => (pmFilter === 'all' || (c.needsReply && !c.done)) && (!q || `${c.title} ${c.excerpt}`.toLowerCase().includes(q)));
  let lastDay = '';
  $('pm-list').innerHTML = pmData.error && !all.length ? `<div class="all-clear small-clear"><b>Couldn't read RxNT messages</b><span>Check that RxNT is signed in (Settings → Accounts).</span></div>`
    : list.length ? list.map((c) => { const day = dayLabel(c.at), sep = day !== lastDay ? `<p class="list-day">${esc(day)}</p>` : ''; lastDay = day;
      const h = hoursSince(c.at), wait = pmFilter === 'needs' ? `<span class="wait u-${h >= 24 ? 'red' : h >= 4 ? 'amber' : 'green'}">${esc(waitLabel(c.at))}</span>` : `<span class="when">${esc(shortWhen(c.at))}</span>`;
      return `${sep}<button class="trow-btn ${String(pmOpen) === String(c.id) ? 'active' : ''} ${c.unread ? 'unread' : ''}" data-id="${esc(c.id)}"><span class="avatar">${esc(pmInitials(c.title))}</span>
        <span class="mid"><b class="nm-line"><span class="nm">${esc(c.title)}</span>${c.unread ? '<i class="dot-new"></i>' : ''}${c.needsReply && !c.done ? '<span class="rstat wait">Needs Reply</span>' : ''}</b><span class="prev">${esc(String(c.excerpt || '').slice(0, 70))}</span></span>${wait}</button>`; }).join('')
    : q ? `<div class="all-clear small-clear no-match"><b>No matches for “${esc(q)}”</b><span>Try part of the name or message.</span></div>`
    : pmFilter === 'needs' && all.length ? `<div class="all-clear small-clear">${I.check}<b>Nothing waiting for a reply</b><span>Earlier conversations are under All.</span><button class="btn soft small" id="pm-see-all">Show All</button></div>`
    : `<div class="all-clear small-clear">${I.check}<b>${pmFilter === 'needs' ? 'Nothing waiting for a reply' : 'No portal messages yet'}</b></div>`;
  if ($('pm-see-all')) $('pm-see-all').onclick = () => document.querySelector('#pm-filter [data-f="all"]').click();
  $('pm-list').querySelectorAll('.trow-btn').forEach((b) => (b.onclick = () => openPortal(b.dataset.id)));
  if (!pmOpen) $('pm-pane').innerHTML = `<div class="empty-state">${emptyArt('pick')}<h3>Select a conversation</h3><p>Patient portal messages from RxNT. Open one to read and reply.</p>${OPEN_FIRST}</div>`;
}
const pmInitials = (t) => String(t || '?').split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
async function openPortal(id, keep) {
  // Ids come back from the list as text: compare as text (a number/text mismatch showed "Patient" and no Mark Done).
  const c = (pmData.conversations || []).find((x) => String(x.id) === String(id)) || { id, title: 'Patient' };
  const draft = keep && pmOpen === id && $('pm-text') ? $('pm-text').value : '';
  pmOpen = id; renderPortal();
  if (!keep) $('pm-pane').innerHTML = '<div class="fx-loading"><span class="spin"></span>Opening conversation…</div>';
  const t = await window.api.portalThread(id);
  if (pmOpen !== id) return;
  if (t.error) { $('pm-pane').innerHTML = `<div class="empty-state">${I.msg}<h3>${esc(t.error)}</h3><p><button class="btn" id="pm-retry">Try Again</button></p></div>`; $('pm-retry').onclick = () => openPortal(id); return; }
  let lastDay = '';
  const bubbles = t.messages.map((m) => { const d = new Date(m.at), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const sep = day !== lastDay ? `<div class="day-sep">${esc(day)}</div>` : ''; lastDay = day;
    return `${sep}<div class="bubble-row ${m.mine ? 'out' : 'in'}"><div class="bubble">${esc(m.text)}</div><span class="meta-line">${esc(fmtTime(d))}${m.mine ? ' · RxNT admin' : ''}</span></div>`; }).join('');
  $('pm-pane').innerHTML = `
    <div class="convo-head"><div class="ch-who"><span class="avatar">${esc(pmInitials(c.title))}</span><div><h2><span${peekAttr(recByName(c.title))}>${esc(c.title)}</span></h2><p class="muted small">RxNT portal</p></div></div>
      <div class="row-gap">${c.done || !c.needsReply ? `<span class="done-pill">${I.check}Done</span>` : `<button class="btn" id="pm-done" title="Already handled (in RxNT or elsewhere)">${I.check}Mark Done</button>`}</div></div>
    <div class="convo-body" id="pm-body">${bubbles || '<p class="muted small center-text" style="margin-top:30px">No messages yet.</p>'}</div>
    <div class="convo-foot"><textarea id="pm-text" rows="3" maxlength="4000" placeholder="Write a reply…"></textarea><div class="row-gap foot-actions"><span class="from-chip">${I.msg}Replies as ${esc(window.__rxntUser || 'your RxNT sign-in')}</span><span style="flex:1"></span><button class="btn primary" id="pm-review">${I.send}Send</button></div></div>`;
  $('pm-text').value = draft;
  const body = $('pm-body'); body.scrollTop = body.scrollHeight;
  if ($('pm-done')) $('pm-done').onclick = async () => { await window.api.portalDone(id); bumpDone(); toast('Marked done'); loadPortal(); };
  $('pm-review').onclick = () => reviewPortal(c, $('pm-text').value.trim());
}
// The same review step as texts: see exactly what goes out and to whom, then Send.
function reviewPortal(c, text) {
  if (!text) { $('pm-text').focus(); return; }
  openModal(`<div class="send-head"><h2>Send this reply?</h2></div>
    <p class="muted small">To ${esc(c.title)} · RxNT portal message</p>
    <div class="msg-preview"><div class="mp-bubble" id="pm-bubble">${esc(text)}</div></div>
    <div class="actions"><button class="btn" id="pm-cancel">Cancel</button><button class="btn primary" id="pm-send">${I.send}Send</button></div>`);
  setTimeout(() => { const h = $('modal').querySelector('.send-head h2'); if (h) { h.tabIndex = -1; h.focus(); } }, 50);
  $('pm-cancel').onclick = closeModal;
  $('pm-send').onclick = async () => {
    const b = $('pm-send'); if (b.disabled) return;
    // The last reply to this conversation wasn't confirmed: look first, so a reply never goes twice.
    if (pmUnsure[c.id] && Date.now() - pmUnsure[c.id] < 30 * 60000 && !(await askConfirm("Your last reply here wasn't confirmed by RxNT. Check the conversation first. Send this one anyway?", { ok: 'Send Anyway', safe: true }))) return;
    b.disabled = true; b.innerHTML = '<span class="spinner"></span>Sending…';
    sendBar.start('Sending reply to RxNT…');
    const r = await window.api.portalSend(c.id, text);
    sendBar.end(!!r.ok, r.ok ? 'Reply sent' : "Reply didn't send");
    if (r.ok) { delete pmUnsure[c.id]; closeModal(); toast(`Reply sent · ${fmtTime(new Date())}`, null, 'ok'); if ($('pm-text')) $('pm-text').value = ''; bumpDone(); loadPortal(); return; }
    if (r.uncertain) { pmUnsure[c.id] = Date.now(); closeModal(); toast(r.error, null, 'bad'); setTimeout(() => loadPortal(), 15000); return; }
    b.disabled = false; b.innerHTML = `${I.send}Send Reply`;
    $('modal').querySelector('.actions').insertAdjacentHTML('beforebegin', `<p class="bad small">${esc(r.error || "It wasn't sent.")} You can try again, or reply in RxNT.</p>`);
    if (!$('pm-open-rx')) $('pm-cancel').insertAdjacentHTML('afterend', '<button class="btn" id="pm-open-rx">Open in RxNT</button>');
    $('pm-open-rx').onclick = () => { closeModal(); window.api.openRxnt ? window.api.openRxnt('messages') : null; };
  };
}

// New conversation: for now it starts in RxNT (opened inside the app). While it's open the app notes how RxNT sends
// it (address and field names only), so a later update can start new messages right here.
$('pm-new').onclick = () => { window.api.openRxnt('messages'); toast('Opened RxNT messages. Start the new message there.'); };
