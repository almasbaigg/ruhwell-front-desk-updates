/* Texts: one conversation per number (patients, parents, new callers), answered right here. */
let txFilter = fixFilter(recall('tx-filter', 'needs'), ['needs', 'all', 'sent', 'spam']), txData = [], txOpen = null;
const WHO_TAG = { unknown: ['info', 'Not a Patient'], pending: ['soon', 'Not in RxNT Yet'], contact: ['', 'RingRx contact'], shared: ['', 'Shared number'] };
const whoTag = (w) => (WHO_TAG[w.kind] ? `<span class="pill ${WHO_TAG[w.kind][0]}">${WHO_TAG[w.kind][1]}</span>` : '');
const whoName = (w, phone) => w.name || fmtPhone(phone);
const whoInitials = (w) => w.kind === 'unknown' ? I.phone : esc(initials({ first: (w.name || '').split(' ')[0], last: (w.name || '').split(' ')[1] }));

// "Answered · called back 3:40" / "texted back" / "handled"
const answerLabel = (a) => `${{ 'texted back': 'Replied', 'called back': 'Called back' }[a.how] || 'Handled'} ${fmtTime(new Date(a.at))}`;
// Spam: patients' numbers ask first. Shared by Texts and Calls (one list).
async function markSpamFlow(t, after) {
  const force = ['patient', 'pending', 'shared'].includes(t.who.kind);
  const doIt = async () => {
    closeModal(); await window.api.markSpam(t.phone, true, force);
    toast('Marked as spam. Future calls and texts from this number go to Spam.', async () => { await window.api.markSpam(t.phone, false); after && after(); });
    after && after();
  };
  if (['patient', 'pending', 'shared'].includes(t.who.kind)) {
    openModal(`<h2>This is a patient's number</h2><p>${esc(whoName(t.who, t.phone))} · ${esc(fmtPhone(t.phone))}. Mark it as spam anyway?</p><div class="actions"><button class="btn" id="sp-no">Cancel</button><button class="btn danger" id="sp-yes">Mark as Spam</button></div>`);
    $('sp-no').onclick = closeModal; $('sp-yes').onclick = doIt; return;
  }
  doIt();
}
async function loadTexts(keep) {
  // Only the newest read fills the list (3.10, review 7: a slow older read could put back rows a newer one had cleared).
  const seq = loadTexts.seq = (loadTexts.seq || 0) + 1;
  const days = +$('tx-range').value;
  $('tx-range-label').textContent = `${new Date(Date.now() - days * 864e5).toLocaleDateString([], { month: 'short', day: 'numeric' })} – today`;
  const list = await loading(() => window.api.textThreads(days));
  // Put on Later (from Today): not in To Do until it comes back.
  { const sn = await window.api.snoozes().catch(() => ({})); list.forEach((t) => { if (t.needs && sn['t:' + t.phone]) { t.needs = false; t.laterUntil = sn['t:' + t.phone]; } }); }
  if (seq !== loadTexts.seq || days !== +$('tx-range').value) return;
  txData = list;
  if (!patients.length) { patients = await window.api.patients(); indexPatients(patients); }
  filterCounts('tx-filter', { needs: txData.filter((t) => t.needs).length, unread: txData.filter((t) => !t.spam && t.unread).length });
  renderTextList();
  if (txOpen && keep) openThread(txOpen, true);
  else if (!txOpen) $('tx-pane').innerHTML = `<div class="empty-state">${I.msg}<h3>Select a conversation</h3><p>Texts from patients, and the texts you send from here or the RingRx app.</p></div>`;
}
function renderTextList() {
  const q = $('tx-search').value.trim().toLowerCase(), qd = digits(q);
  // Needs reply: waiting on us. Inbox: what patients sent (latest first). Sent: what we sent.
  const pick = { needs: (t) => !t.spam && t.needs && t.last, unread: (t) => !t.spam && t.unread && t.lastIn, all: (t) => !t.spam && t.last, sent: (t) => t.lastSent, spam: (t) => t.spam && t.last }[txFilter] || ((t) => t.last);
  const match = (t) => !q || (t.who.name || '').toLowerCase().includes(q) || (qd.length >= 3 && t.phone.includes(qd));
  const list = txData.filter((t) => pick(t) && match(t)).sort((a, b) => new Date(pick(b).at) - new Date(pick(a).at));
  renderTextList.list = list;   // as shown, for Done & Next
  // Grouped by day so a long list reads in chunks; in Needs reply, how long they've waited is colored by urgency.
  let lastDay = '';
  $('tx-list').innerHTML = list.length ? list.map((t) => { const m = txFilter === 'needs' ? t.last : pick(t);
    const day = dayLabel(m.at), sep = day !== lastDay ? `<p class="list-day">${esc(day)}</p>` : ''; lastDay = day;
    const h = hoursSince(m.at), wait = txFilter === 'needs' && m.inbound ? `<span class="wait u-${h >= 4 ? 'red' : h >= 1 ? 'amber' : 'green'}">${esc(waitLabel(m.at))}</span>` : `<span class="when">${esc(shortWhen(m.at))}</span>`;
    return `${sep}
    <button class="trow-btn ${txOpen === t.phone ? 'active' : ''} ${t.unread ? 'unread' : ''}" data-p="${t.phone}">
      <span class="avatar ${t.who.kind === 'unknown' ? 'unk' : ''}">${whoInitials(t.who)}</span>
      <span class="mid"><b class="nm-line"><span class="nm">${esc(whoName(t.who, t.phone))}</span>${t.unread ? '<i class="dot-new"></i>' : ''}${t.lastIn && !t.spam ? (t.needs ? (txFilter === 'needs' ? '' : '<span class="rstat wait">Needs Reply</span>') : t.answer ? `<span class="rstat ok">${esc(answerLabel(t.answer))}</span>` : '') : ''}</b><span class="prev">${txFilter === 'sent' || (txFilter === 'needs' && !t.last.inbound) ? 'You: ' : ''}${esc(String(m.body || '').slice(0, 60))}</span></span>
      ${wait}
    </button>`; }).join('') : ($('tx-search').value.trim() ? `<div class="all-clear small-clear no-match"><b>No matches for “${esc($('tx-search').value.trim())}”</b><span>Try part of the name or number.</span></div>` : '') || `<div class="all-clear small-clear">${I.check}<b>${{ needs: 'Nothing waiting for a reply', all: 'No texts in this range', sent: 'Nothing sent in this range', unread: 'Nothing unread', spam: 'No spam numbers' }[txFilter]}</b></div>`;
  $('tx-list').querySelectorAll('.trow-btn').forEach((b) => (b.onclick = () => openThread(b.dataset.p)));
}

let txSeq = 0;
function nextNeeding(phone) {
  const l = renderTextList.list || [], i = l.findIndex((t) => t.phone === phone), rest = [...l.slice(i + 1), ...l.slice(0, Math.max(0, i))];
  return rest.find((t) => t.phone !== phone && t.needs && !t.spam) || null;
}
// Drafts by number (3.10; 3.11 review 8): kept as you type, under the number the reply box belongs to (not whichever
// conversation is selected), with a revision count so a late "sent" only clears the text that was actually sent.
const txDrafts = {};
document.addEventListener('input', (e) => {
  const c = e.target && e.target.closest && e.target.closest('#tx-comp'); if (!c || e.target.tagName !== 'TEXTAREA' || !c.dataset.phone) return;
  const d = txDrafts[c.dataset.phone] || { rev: 0 }; txDrafts[c.dataset.phone] = { text: e.target.value, rev: d.rev + 1 };
});
async function openThread(phone, keepDraft) {
  if (view !== 'texts') { go('texts'); await new Promise((r) => setTimeout(r, 60)); }
  // The draft for this number (kept as typed); the pane is cleared right away when another conversation opens, so the
  // previous conversation's reply box can't be used while the new one loads.
  const prevDraft = (txDrafts[phone] || {}).text || '';
  const seq = ++txSeq;
  // Smoother open (3.9.8): the previous conversation dims and can't be used at once (inert), and "Opening…"
  // shows only if loading takes longer than a moment, so a quick open never flashes a spinner.
  // "same" = a refresh of the conversation that is on screen (not merely selected: while B loads, A's reply box is still
  // there, and it must never be kept under B; review 8).
  const pane = $('tx-pane'), same = !!keepDraft && pane.dataset.shown === phone && txOpen === phone, wasAtEnd = (() => { const b = $('tx-body'); return !b || b.scrollHeight - b.scrollTop - b.clientHeight < 40; })(), keepTop = same && $('tx-body') ? $('tx-body').scrollTop : null;
  if (!same) { pane.inert = true; pane.classList.add('opening'); setTimeout(() => { if (seq === txSeq && pane.classList.contains('opening')) pane.innerHTML = '<div class="fx-loading"><span class="spin"></span>Opening conversation…</div>'; }, 260); }
  txOpen = phone;
  renderTextList();
  const t = txData.find((x) => x.phone === phone) || { phone, who: { kind: 'unknown', name: '' }, needs: null };
  // 3.9.9 (review 6): a conversation counts as read only once it's on screen; if it can't load, the pane says so and works again.
  let msgs;
  try { msgs = await window.api.thread(phone); }
  catch {
    if (txOpen === phone && seq === txSeq) { pane.inert = false; pane.classList.remove('opening');
      if (same) toast("Couldn't refresh this conversation. Your reply is still here.");   // a failed refresh leaves everything as it was
      else { pane.innerHTML = `<div class="empty-state">${I.msg}<h3>Couldn't open this conversation</h3><p>Try again in a moment.</p></div>`; delete pane.dataset.shown; } }
    return;
  }
  if (txOpen !== phone || seq !== txSeq) return;   // another conversation (or a newer open of this one) came after
  const rec = recordFor({ phone });
  const draft = prevDraft;
  // The reply goes to the number of this conversation, even when it's a patient's second number.
  const p = rec ? { ...rec, rec, phone, text: draft, templateId: null } : { first: '', last: '', phone, text: draft, templateId: null };
  p.greet = greetName(p, rec);
  let lastDay = '';
  const bubbles = msgs.map((m) => {
    const d = new Date(m.at), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const sep = day !== lastDay ? `<div class="day-sep">${esc(day)}</div>` : ''; lastDay = day;
    return `${sep}<div class="bubble-row ${m.inbound ? 'in' : 'out'}"><div class="bubble">${esc(m.body)}</div><span class="meta-line">${esc(fmtTime(d))}${m.inbound ? '' : ` · ${esc(m.via === 'Front Desk' ? 'Front Desk' : 'RingRx app')}`}</span></div>`;
  }).join('');
  const unknown = t.who.kind === 'unknown';
  // The newest message from them that is on screen now: "Mark Done" covers up to this one only (3.11, review 8), so a
  // text that arrives while Maria is reading isn't marked done unseen.
  const seenIn = msgs.filter((m) => m.inbound).reduce((a, m) => Math.max(a, Date.parse(m.at) || 0), 0);
  // Refreshing the conversation on screen leaves the reply box where it is (3.11, review 8): it's never taken out of
  // the page, so typing, an input method, the cursor and the selection carry on. Only the header and messages change.
  const comp0 = $('tx-comp'), keep = same && !!comp0 && comp0.dataset.phone === phone && !(rec && rec.dnt);
  pane.inert = false; pane.classList.remove('opening'); pane.classList.toggle('refresh', same);   // a refresh of the open conversation doesn't fade in again
  const viewHTML = `
    <div class="convo-head"><${rec ? 'button class="ch-who" id="tx-patient" title="Open contact"' : 'div class="ch-who"'}><span class="avatar ${unknown ? 'unk' : ''}">${whoInitials(t.who)}</span>
      <div><h2>${esc(whoName(t.who, phone))} ${whoTag(t.who)}</h2>${unknown ? '' : `<p class="muted small">${esc(fmtPhone(phone))}</p>`}</div></${rec ? 'button' : 'div'}>
      <div class="row-gap">${t.lastIn && !t.spam ? (t.needs ? (nextNeeding(phone) ? '<button class="btn primary" id="tx-done-next" title="Mark done and open the next conversation that needs a reply">' + I.check + 'Done &amp; Next</button>' : `<button class="btn" id="tx-done">${I.check}Mark Done</button>`) : t.doneAt ? `<span class="done-pill">${I.check}Done</span>` : '') : ''}${unknown ? `<button class="btn" id="tx-who">${I.user}Link Contact</button>` : ''}<div class="more-wrap"><button class="btn" id="tx-more">More ▾</button><div class="more-menu hidden" id="tx-menu">${t.needs && t.lastIn && !t.spam && nextNeeding(phone) ? '<button id="tx-done">Mark Done (stay here)</button>' : ''}<button id="tx-unread">Mark Unread</button>${t.spam ? '<button id="tx-notspam">Not Spam</button><button id="tx-block">Block in RingRx</button>' : '<button id="tx-spam">Mark as Spam</button>'}</div></div></div></div>
    ${t.closer && !t.doneAt ? `<div class="receipt-line soft-hint">Probably no reply needed. <button class="link-btn" id="tx-closer-done">Mark Done</button></div>` : t.doneAt ? `<div class="receipt-line">${stamp('Done', t.doneAt)}</div>` : ''}
    <div class="convo-body" id="tx-body">${bubbles || '<p class="muted small center-text" style="margin-top:30px">No texts yet.</p>'}</div>`;
  const compHTML = `${rec && rec.dnt ? '<div class="convo-foot dnt-foot"><span class="muted small">Marked do not text.</span><button class="btn small" id="tx-undnt">Allow Texts Again</button></div>' : `<div class="convo-foot" id="tx-comp">${composerHTML(p, { rows: 3, placeholder: 'Write a reply…' })}<div class="row-gap foot-actions"><span class="from-chip">${sendFrom ? `${I.phone}From ${esc(fmtPhone(sendFrom))}` : ''}</span><label class="fu-chip" title="A checklist reminder that checks itself off when they reply"><input type="checkbox" id="tx-fu">Remind me tomorrow if they don&#39;t reply</label><span style="flex:1"></span><span class="to-chip">To ${esc(fmtPhone(phone))}</span><button class="btn primary" id="tx-send">${I.send}Send</button></div></div>`}`;
  let keptComp = false;
  if (keep && $('tx-view')) { $('tx-view').innerHTML = viewHTML; keptComp = true; }
  else pane.innerHTML = `<div id="tx-view" class="tx-view">${viewHTML}</div>${compHTML}`;
  pane.dataset.shown = phone; pane.dataset.seenIn = String(seenIn);
  if ($('tx-comp') && !keptComp) $('tx-comp').dataset.phone = phone;   // the reply box knows whose it is
  // New conversation or reading the newest: go to the end. Reading older texts in this one: stay put (3.9.8).
  { const tr = txData.find((x) => x.phone === phone); if (tr && tr.unread) { tr.unread = 0; window.api.markSeen(phone); renderTextList(); } }
  const body = $('tx-body'); body.scrollTop = same && !wasAtEnd && keepTop != null ? keepTop : body.scrollHeight;
  // Undo "do not text" right here; a number that replied STOP goes to its contact page, which asks first.
  if ($('tx-undnt')) $('tx-undnt').onclick = async () => {
    if (await window.api.optOutStatus(phone)) { go('patients'); openPatient(rec); return; }
    await window.api.updatePatient(rec.key, { dnt: false, dntReason: '' });
    const i = patients.findIndex((x) => x.key === rec.key); if (i >= 0) Object.assign(patients[i], { dnt: false, dntReason: '' });
    toast('Texts turned back on for this number', async () => { await window.api.updatePatient(rec.key, { dnt: true }); if (i >= 0) patients[i].dnt = true; openThread(phone); });
    openThread(phone);
  };
  // Done & Next (3.10): marks this one done (with Undo) and opens the next one waiting for a reply, in the order shown.
  // It never sends anything, and a conversation that arrives meanwhile isn't marked.
  // 3.11 (review 8): one press at a time; if Maria moved to another conversation meanwhile, it stays there; the next
  // one is worked out after the save, from the list as it is then. Done covers only what was on screen (seenIn).
  const doneThrough = () => Number(pane.dataset.seenIn) || seenIn || undefined;
  if ($('tx-done-next')) $('tx-done-next').onclick = async () => {
    const btn = $('tx-done-next'); if (btn.disabled) return; btn.disabled = true; const at = txSeq;
    await window.api.markDone('t', phone, doneThrough()); bumpDone();
    toast('Marked done', async () => { await window.api.undoDone('t:' + phone); loadTexts(true); });
    if (txOpen !== phone || txSeq !== at) { loadTexts(true); return; }
    const nx = nextNeeding(phone); if (nx) openThread(nx.phone); loadTexts(!nx);
  };
  if ($('tx-done')) $('tx-done').onclick = async () => { await window.api.markDone('t', phone, doneThrough()); bumpDone(); toast('Marked done'); loadTexts(true); };
  if ($('tx-closer-done')) $('tx-closer-done').onclick = async () => { await window.api.markDone('t', phone, doneThrough()); bumpDone(); toast('Marked done'); loadTexts(true); };
  if ($('tx-patient')) $('tx-patient').onclick = () => { go('patients'); openPatient(rec); };
  $('tx-more').onclick = (e) => { e.stopPropagation(); $('tx-menu').classList.toggle('hidden'); };
  $('tx-unread').onclick = async () => { await window.api.markUnseen(phone); txOpen = null; toast('Marked unread', async () => { await window.api.markSeen(phone); loadTexts(true); }); loadTexts(true); };
  if ($('tx-spam')) $('tx-spam').onclick = () => markSpamFlow(t, () => { txOpen = null; loadTexts(true); });
  if ($('tx-block')) $('tx-block').onclick = () => { window.api.openRingrx('block'); toast('Opened RingRx. Add the number to your block list there.'); };
  if ($('tx-notspam')) $('tx-notspam').onclick = async () => { await window.api.markSpam(phone, false); toast('Moved out of Spam'); loadTexts(true); };
  if ($('tx-who')) $('tx-who').onclick = () => whoIsThis(phone, () => loadTexts(true));
  if ($('tx-comp') && !keptComp) {
    const rebind = () => { $('tx-comp').querySelector('.composer').outerHTML = composerHTML(p, { rows: 3, placeholder: 'Write a reply…' }); bindComposer($('tx-comp'), p, rebind); };
    bindComposer($('tx-comp'), p, rebind);
    $('tx-send').onclick = () => {
      if (!finalMessage(p)) return toast('Write a message first.');
      // The reply box, the conversation on screen and the recipient must all be the same number (3.11, review 8).
      const comp = $('tx-comp');
      if (!comp || comp.dataset.phone !== phone || pane.dataset.shown !== phone || txOpen !== phone) { uiMismatch('texts', 'reply box and conversation differ'); toast("This reply doesn't match the open conversation. Nothing was sent."); return; }
      const sentRev = (txDrafts[phone] || {}).rev, sentVal = (comp.querySelector('textarea') || {}).value;
      // Only a reply that really went out clears the draft and marks the conversation done. A scheduled reply
      // leaves it in Needs you until it's sent; a failed one keeps the draft.
      // Follow up from the reply box (3.10): the same "remind me if no reply" as the send window, tomorrow at 9.
      const item = itemFor(p); if ($('tx-fu') && $('tx-fu').checked) item.follow = 't';
      confirmAndSend([item], async (results, mode) => {
        // The reload keeps whatever is in the box, so empty the box itself first.
        // Only the text that was sent is cleared: if something new was typed meanwhile, or the box now belongs to another
        // number, it's left alone (3.11). The follow-up tick goes with that one send.
        const clearBox = () => {
          const c = $('tx-comp'), ta = c && c.dataset.phone === phone ? c.querySelector('textarea') : null, d = txDrafts[phone] || {};
          if (d.rev !== undefined && sentRev !== undefined && d.rev !== sentRev) return;
          if (ta && ta.value !== sentVal) return;
          p.text = ''; delete txDrafts[phone]; if (ta) { ta.value = ''; ta.dispatchEvent(new Event('input')); delete txDrafts[phone]; }
          const fu = c && c.dataset.phone === phone ? c.querySelector('#tx-fu') : null; if (fu) fu.checked = false;
        };
        if (mode === 'scheduled') { clearBox(); loadTexts(true); return; }
        if (!results || !results.length || !results.every((r) => r.ok)) return;
        clearBox(); const sentText = results[0] && results[0].message;
        setTimeout(() => { const ta = $('tx-pane').querySelector('textarea'); if (ta && sentText && ta.value.trim() && ta.value.trim() === String(sentText).trim()) uiMismatch('texts', 'reply box still has the sent text'); }, 3000); await window.api.markDone('t', phone, doneThrough()); bumpDone(); window.api.commsSync().then(() => loadTexts(true)); history = await window.api.history(); loadTexts(true);
      });
    };
  }
}

// Unknown numbers: link to an RxNT patient, add as a new patient, or handle in RingRx.
function whoIsThis(phone, after) {
  openModal(`<h2>Who is ${esc(fmtPhone(phone))}?</h2>
    <div class="who-options">
      <button class="who-opt" data-a="link">${I.user}<b>An existing patient</b><span>A patient or parent texting from a new number. Links it to their record.</span></button>
      <button class="who-opt" data-a="new">${I.plus}<b>A new patient</b><span>Not in RxNT yet. Links up automatically once they're registered.</span></button>
      <button class="who-opt" data-a="contact">${I.edit}<b>Pharmacy, lab or office</b><span>Save the name in RingRx contacts so it shows everywhere.</span></button>
      <button class="who-opt" data-a="block">${I.x}<b>Spam</b><span>Moves it to Spam and mutes this number from now on.</span></button>
    </div>
    <div class="actions"><button class="btn" id="w-cancel">Cancel</button></div>`);
  $('w-cancel').onclick = closeModal;
  $('modal').querySelectorAll('.who-opt').forEach((b) => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'block') { closeModal(); return markSpamFlow({ phone, who: { kind: 'unknown' } }, after); }
    if (a === 'contact') { closeModal(); window.api.openRingrx('contacts'); toast('Opened RingRx contacts. Add the name there.'); return; }
    if (a === 'new') { closeModal(); return patientForm(async () => { closeModal(); toast('Saved as a new patient'); after && after(); }, { phone, pending: true }); }
    linkToPatient(phone, after);
  }));
}
function linkToPatient(phone, after) {
  openModal(`<h2>Link ${esc(fmtPhone(phone))} to a patient</h2>
    <label class="search-box"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="lk-q" placeholder="Search patient name" autocomplete="off"></label>
    <div id="lk-list" class="lines" style="max-height:260px;overflow:auto"></div>
    <div class="actions"><button class="btn" id="lk-cancel">Cancel</button></div>`);
  const draw = () => {
    const q = $('lk-q').value.trim().toLowerCase();
    const hits = patients.filter((p) => !q || `${p.first} ${p.last}`.toLowerCase().includes(q)).slice(0, 30);
    $('lk-list').innerHTML = hits.map((p) => `<div class="line"><div><strong>${esc(fullName(p))}</strong><div class="muted small">${esc(fmtPhone(p.phone) || 'No phone')}${p.chart ? ' · Chart ' + esc(p.chart) : ''}</div></div><button class="btn" data-k="${esc(p.key)}">Link</button></div>`).join('') || '<p class="muted small">No matches</p>';
    $('lk-list').querySelectorAll('button[data-k]').forEach((b) => (b.onclick = async () => {
      const rec = patients.find((p) => p.key === b.dataset.k);
      await window.api.updatePatient(rec.key, { otherPhones: [...new Set([...(rec.otherPhones || []), phone])] });
      patients = await window.api.patients(); indexPatients(patients);
      closeModal(); toast('Linked to the contact'); after && after();
    }));
  };
  $('lk-q').oninput = draw; draw(); $('lk-cancel').onclick = closeModal; setTimeout(() => $('lk-q').focus(), 50);
}

document.querySelectorAll('#tx-filter button').forEach((b) => (b.onclick = () => { txFilter = b.dataset.f; remember('tx-filter', txFilter); document.querySelectorAll('#tx-filter button').forEach((x) => x.classList.toggle('on', x === b)); renderTextList(); }));
$('tx-range').onchange = () => loadTexts(true);
$('tx-search').oninput = renderTextList;

// A notification click lands on the exact conversation.
window.api.onOpenThread(async (phone) => { if (!phone) return; go('texts'); await loadTexts(true); openThread(phone); });

document.querySelectorAll('#tx-filter button').forEach((x) => x.classList.toggle('on', x.dataset.f === txFilter));
