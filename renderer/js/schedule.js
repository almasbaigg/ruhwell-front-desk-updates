/* Schedule: Day timeline (visits) and Week calendar. */
/* ---------- Visits ---------- */
const dayMode = () => currentDate > ymd() ? 'future' : currentDate === ymd() ? 'today' : 'past';
function buildVisit(it, prev) {
  const rec = recordFor(it), cat = category(it);
  // The number that will actually be texted (a typed correction wins) is the one checked for earlier texts,
  // reviews and confirmations (3.9.8: these used RxNT's number even when a corrected one was used).
  const phone = rec && rec.phoneSource === 'Typed' && rec.phone ? rec.phone : it.phone;
  const v = { ...it, phone, cat, rec, already: sentSince(phone, currentDate), review: lastReview(phone), confirmed: isConfirmed(phone, `${it.first || ''} ${it.last || ''}`.trim(), it.appointmentId) || statusOf(it) === 'confirmed' };
  v.greet = greetName(v, rec);
  const mode = dayMode(), canText = digits(v.phone).length === 10 && !(rec && rec.dnt);
  let tid = null;
  if (cat === 'seen') tid = settings.defaultTemplate && audienceOf(tplById(settings.defaultTemplate) || {}) === 'after' ? settings.defaultTemplate : (templatesFor('after')[0] || {}).id;
  else if (cat === 'pending' && mode === 'future') tid = (tplById('reminder') && audienceOf(tplById('reminder')) === 'upcoming') ? 'reminder' : (templatesFor('upcoming')[0] || {}).id;
  // On a refresh, what was typed or picked is kept, but who needs a text is worked out again from the new status.
  const t = prev ? tplById(prev.templateId) : tid && tplById(tid);
  // The visit moved (new time or date) and the text wasn't edited by hand: the text is filled in again with the new
  // details, and the tick is cleared so it's looked at again (3.9.8: the old time could stay in a reminder).
  const moved = prev && (prev.start !== it.start || prev.end !== it.end);
  const untouched = prev && t && prev.text === fill(t.text, prev);
  v.templateId = prev ? prev.templateId : t ? t.id : null; v.text = prev && !(moved && untouched) ? prev.text : t ? fill(t.text, v) : '';
  const already = v.already.some((h) => h.templateId === v.templateId);
  // Nothing is ticked on its own; "Select All Who Need a Text" ticks these in one tap.
  v.eligible = !!t && canText && !already && (cat === 'seen' ? mode !== 'future' && !(v.review && audienceOf(t) === 'after') : cat === 'pending' && mode === 'future' && !v.confirmed);
  v.why = !v.eligible ? '' : cat === 'seen' ? `${currentDate === ymd() ? 'Seen today' : 'Seen'} · no Google review asked yet` : `${currentDate === ymd(new Date(Date.now() + 864e5)) ? 'Tomorrow' : 'Upcoming'} · not confirmed`;
  v.selected = !!(prev && prev.selected && canText && cat !== 'cancelled' && !moved);   // a visit that changed to cancelled is never left ticked
  if (prev) Object.assign(v, { open: prev.open, editing: prev.editing });
  return v;
}
function applyDay(d) {
  const prev = Object.fromEntries(visits.map((v) => [v.appointmentId, v]));
  knownDays[d.date || currentDate] = (d.items || []).filter((v) => category(v) !== 'cancelled').length; knownCancels[d.date || currentDate] = (d.items || []).some((v) => category(v) === 'cancelled'); dayStore[d.date || currentDate] = d;
  visits = (d.items || []).map((it) => buildVisit(it, prev[it.appointmentId])).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  visits.blocks = d.blocks || []; visits.closed = !!d.closed; visits.loaded = true;
  renderVisits();
}
function paintDayHeader() {
  const d = parseYmd(currentDate), mode = dayMode();
  $('day-label').textContent = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  $('day-eyebrow').textContent = mode === 'today' ? 'Today' : currentDate === addDays(ymd(), 1) ? 'Tomorrow' : currentDate === addDays(ymd(), -1) ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long' });
  $('day-title').textContent = d.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
  $('day-today').disabled = mode === 'today';
}
// Week strip under the Day header: Mon–Sun with each day's date and visit count; one click jumps to that day.
async function paintWeekStrip(date) {
  const el = $('week-strip'); if (!el) return;
  const mon = mondayOf(date), days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const draw = () => { el.innerHTML = days.map((d) => { const dt = parseYmd(d), n = knownDays[d]; return `<button class="ws-day ${d === date ? 'on' : ''} ${d === ymd() ? 'today' : ''} ${knownCancels[d] ? 'has-cancel' : ''}" data-d="${d}"><span>${dt.toLocaleDateString([], { weekday: 'short' })}</span><b>${dt.getDate()}</b><em>${n == null ? '·' : n ? `${n} visit${n > 1 ? 's' : ''}` : 'None'}</em></button>`; }).join('');
    el.querySelectorAll('.ws-day').forEach((b) => (b.onclick = () => loadDay(b.dataset.d))); };
  draw();
  try { const r = await window.api.rxntRange(mon, 7); for (const [d, v] of Object.entries(r || {})) { knownDays[d] = (v.items || []).filter((x) => category(x) !== 'cancelled').length; knownCancels[d] = (v.items || []).some((x) => category(x) === 'cancelled'); } draw(); } catch {}
}
// Opens the Schedule on a day, with one read (go() loads the current day itself).
function openDay(d) { currentDate = d; go('visits'); }
async function loadDay(date, force) {
  currentDate = date; paintDayHeader(); paintWeekStrip(date); paintDayChanges();
  const seq = (loadDay.seq = (loadDay.seq || 0) + 1);
  const base = await Promise.all([window.api.history(), window.api.patients(), window.api.confirmed(), refreshCallsCache().catch(() => {})]);
  if (seq !== loadDay.seq) return;   // another day was picked meanwhile: leave its page alone
  [history, patients, confirmed] = base;
  indexPatients(patients);
  if (!force) {
    visits = []; $('summary').innerHTML = '';
    $('visit-list').innerHTML = '<div class="loading-line"><span class="spinner"></span>Loading visits from RxNT…</div>' + skeletonRows(4);
    updateBar();
  }
  $('refresh').classList.add('spin');
  const r = await loading(() => window.api.rxntDay(date, !!force));
  if (seq !== loadDay.seq) return;
  $('refresh').classList.remove('spin');
  if (r.needsLogin) {
    paintConnections();
    $('visit-list').innerHTML = `<div class="empty-state">${emptyArt('key')}<h3>RxNT signed you out</h3><p style="margin:6px 0 14px">Sign in again to continue.</p><button class="btn primary" id="relogin">Sign in to RxNT</button></div>`;
    $('relogin').onclick = async () => { if (await window.api.rxntSignIn()) { paintConnections(); loadDay(currentDate, true); } };
    return;
  }
  if (r.error) {
    if (!loadDay.retried) { loadDay.retried = true; return loadDay(date, true); }
    loadDay.retried = false;
    $('visit-list').innerHTML = `<div class="empty-state"><h3>RxNT is slow to respond</h3><p style="margin:6px 0 14px">Give it a moment and try again.</p><button class="btn" id="retry-day">Try Again</button></div>`;
    $('retry-day').onclick = () => loadDay(currentDate, true);
    return;
  }
  loadDay.retried = false;
  if (!force) visits = [];
  applyDay(r);
}
window.api.onDay((d) => {
  knownDays[d.date] = (d.items || []).filter((v) => category(v) !== 'cancelled').length; knownCancels[d.date] = (d.items || []).some((v) => category(v) === 'cancelled'); dayStore[d.date] = d;
  if (d.date === currentDate && view === 'visits' && visits.loaded && !document.activeElement?.closest?.('.item textarea')) applyDay(d);
  if (weekStart && d.date >= weekStart && d.date <= addDays(weekStart, 6)) { weekData[d.date] = d; dayStore[d.date] = d; if (view === 'calendar') renderWeek(); }
});
$('refresh').onclick = () => loadDay(currentDate, true);
$('day-prev').onclick = () => loadDay(addDays(currentDate, -1));
$('day-next').onclick = () => loadDay(addDays(currentDate, 1));
$('day-today').onclick = () => loadDay(ymd());

// Merge identical blocks (e.g. Maria and the Virtual Room both closed 10–11) into one line.
function mergedBlocks(blocks) {
  const m = {};
  (blocks || []).forEach((b) => {
    const kind = String(b.label || '').replace(/^not available\s*·?\s*/i, '').trim() || 'Not available';
    const k = `${b.start}|${b.end}|${kind}`;
    (m[k] = m[k] || { ...b, kind, whos: [] }).whos.push(b.who);
  });
  return Object.values(m).map((b) => ({ ...b, who: [...new Set(b.whos.filter(Boolean).map((w) => w.replace(/,.*$/, '')))].join(' and ') }));
}
function emptyReason(blocks, H) {
  const span = H.end - H.start; if (!blocks.length || span <= 0) return null;
  const cov = blocks.reduce((t, b) => t + Math.max(0, Math.min(minsOf(b.end), H.end) - Math.max(minsOf(b.start), H.start)), 0);
  const who = (blocks[0].whos || [blocks[0].who])[0] || ''; const first = String(who).split(/[ ,]/)[0];
  const ooo = blocks.some((b) => /out of office/i.test(b.label));
  if (cov >= span * 0.9) return `${first || 'The provider'} is ${ooo ? 'out of office' : 'unavailable'} all day`;
  if (cov >= span * 0.5) return `${first || 'The provider'} is ${ooo ? 'out' : 'unavailable'} most of the day`;
  return null;
}
const NOTIN_HELP = '<i class="info" tabindex="0" data-tip="The visit time has passed, but nobody pressed check-in in RxNT, so the app can’t tell if they came. Check them in there, or mark them as seen here (this app only).">i</i>';
async function setSeen(v, on) {
  const day = currentDate, r = await window.api.visitSeen(day, v.appointmentId, on); if (r && r.error) return toast(r.error);
  const it = visits.find((x) => x.appointmentId === v.appointmentId); if (it && currentDate === day) loadDay(day, false);
  toast(on ? 'Marked as seen in this app. RxNT isn’t changed.' : 'Back to Booked', on ? () => setSeen(v, false) : null);
}
function renderVisits() {
  const L = $('visit-list'), mode = dayMode(), H = inferHours();
  linkMoves(visits);
  const n = (fn) => visits.filter(fn).length;
  const elig = visits.filter((v) => v.eligible && !v.selected).length;
  $('summary').innerHTML = (visits.length ? [
    // Active visits only (cancelled and moved are counted on their own below), matching the day strip.
    [n((v) => v.cat !== 'cancelled' && !v.movedTo) === 1 ? 'visit' : 'visits', n((v) => v.cat !== 'cancelled' && !v.movedTo), ''], ['seen', n((v) => v.cat === 'seen'), 'seen'], ['booked', n((v) => stateOf(v) === 'booked' || stateOf(v) === 'confirmed'), 'pending'],
    ['still booked in RxNT', n((v) => stateOf(v) === 'notin'), 'notin'], ['cancelled', n((v) => v.cat === 'cancelled' && !v.movedTo), 'cancelled'], ['cancelled & moved', n((v) => !!v.movedTo), 'moved'], ['messaged', n((v) => v.already.length), 'sent'],
  ].filter(([, c], i) => i < 2 || c).map(([l, c, k]) => `<span class="sum ${k}">${k ? '<i></i>' : ''}<b>${c}</b>${l}</span>`).join('') : '') + (elig ? `<button class="btn small" id="sel-elig">${I.check}Select All Who Need a Text (${elig})</button>` : '');
  if ($('sel-elig')) $('sel-elig').onclick = () => { visits.forEach((v) => { if (v.eligible) v.selected = true; }); renderVisits(); };
  const blocks = mergedBlocks(visits.blocks);
  // One timeline: blocks and visits in time order.
  const rows = [...blocks.map((b) => ({ t: 'block', start: b.start, b })), ...visits.map((v) => ({ t: 'visit', start: v.start, v }))]
    .sort((a, b) => String(a.start).localeCompare(String(b.start)) || (a.t === 'block' ? -1 : 1));
  if (!visits.length) {
    const why = visits.closed ? 'Closed' : emptyReason(blocks, H) || 'No visits';
    L.innerHTML = rows.map((r) => `<div class="trow">${rowHTML(r)}</div>`).join('') + `<div class="empty-state">${emptyArt('day')}<h3>${esc(why)}</h3><p>${visits.closed ? 'RxNT doesn\'t show this day on the schedule.' : 'Nothing booked in RxNT for this day.'}</p></div>`;
    updateBar(); return;
  }
  L.innerHTML = '';
  for (const r of rows) {
    const wrap = document.createElement('div'); wrap.className = 'trow';
    if (r.t === 'block') { wrap.innerHTML = rowHTML(r); L.appendChild(wrap); continue; }
    const v = r.v, st = stateOf(v);
    // Moved to another time the same day: shown once, at the new time ("Moved from 2:20"); the old slot isn't listed.
    if (v.movedTo && new Date(v.movedTo).toDateString() === new Date(v.start).toDateString()) continue;
    // Two real visits for the same patient today: the later one says so.
    const twin = rows.filter((x) => x.v && !x.v.movedTo && x.v.cat !== 'cancelled' && (x.v.patientId || fullName(x.v)) === (v.patientId || fullName(v)));
    if (twin.length > 1 && twin[0].v !== v && !v.why) v.why = '2nd visit today';
    if (v.movedTo) {   // cancelled and booked again: muted, compact, nothing to send
      wrap.innerHTML = `<div class="tcol"><b>${esc(fmtTime(v.start))}</b></div><div class="item moved-item"><span></span><div class="avatar">${esc(initials(v))}</div><div class="main"><p class="name"><span${peekAttr(v.rec || recordFor(v))}>${esc(fullName(v))}</span> ${typeTag(v.visitType)}</p><p class="sub-line"><span class="moved-tag">${esc(movedLabel(v.movedTo, v.start))}</span></p></div><div class="actions"></div></div>`;
      L.appendChild(wrap); continue;
    }
    const dnt = !!(v.rec && v.rec.dnt), hasPhone = digits(v.phone).length === 10;
    const selectable = !!v.templateId && !dnt && hasPhone && (v.cat === 'seen' ? mode !== 'future' : v.cat === 'pending' && mode === 'future');
    const dur = Math.round((new Date(v.end) - new Date(v.start)) / 60000);
    const sentThis = !v.resend && v.templateId && v.already.find((h) => h.templateId === v.templateId);
    wrap.innerHTML = `<div class="tcol"><b>${esc(fmtTime(v.start))}</b>${dur > 0 ? `<span>${dur} min</span>` : ''}</div>
      <div class="item st-${st}${v.selected ? ' selected' : ''}${dnt ? ' muted-item' : ''}">
        ${selectable ? `<label class="check"><input type="checkbox" ${v.selected ? 'checked' : ''}><span></span></label>` : '<span></span>'}
        <div class="avatar">${esc(initials(v))}</div>
        <div class="main">
          <p class="name"><span${peekAttr(v.rec || recordFor(v))}>${esc(fullName(v))}</span> ${typeTag(v.visitType)}</p>
          <p class="sub-line">${hasPhone ? `<span class="phone">${esc(fmtPhone(v.phone))}</span>` : `<span class="phone"><input placeholder="Add a phone number" value="${esc(v.phone)}"></span>`}${stateTag(v.confirmed && st === 'booked' ? 'confirmed' : st === 'seen' && VisitStatus.rxntStatus(v) !== 'seen' ? 'came' : st)}${st === 'notin' ? NOTIN_HELP + `<button class="link-btn act-seen">Mark as Seen</button>` : v.seenHere && VisitStatus.rxntStatus(v) !== 'seen' ? `<i class="info" tabindex="0" data-tip="${v.seenHere === 'signed' ? 'RxNT still says Booked, but the visit note is signed.' : 'Marked as seen here. RxNT still says Booked.'}">i</i>${v.seenHere === 'staff' ? '<button class="link-btn act-unseen">Undo</button>' : ''}` : ''}</p>
          ${v.movedFrom ? `<div class="why-line">Moved from ${esc(new Date(v.movedFrom).toDateString() === new Date(v.start).toDateString() ? fmtTime(v.movedFrom) : fmtDateShort(v.movedFrom))}</div>` : ''}${v.why ? `<div class="why-line">${esc(v.why)}</div>` : ''}<div class="meta">${v.encounter && !v.encounter.started && /check-?in completed/i.test(v.statusText || '') ? '<span class="pill red">Chart not started</span>' : ''}${st === 'notin' && v.noteOpen ? '<span class="pill">Note started</span>' : ''}${phoneBadge(v, v.rec)}${minorBadge(v, v.rec)}${dnt ? '<span class="pill red">Do Not Text</span>' : ''}${(() => { const c = lastCall(v.phone); return c && new Date(c.at) >= parseYmd(currentDate) ? `<span class="pill">${I.phone}${c.missed ? 'Missed call' : c.inbound ? 'Called in' : 'Called'} ${esc(fmtTime(c.at))}</span>` : ''; })()}${v.review ? `<span class="pill teal">Google review asked ${esc(v.review.toLocaleDateString([], { month: 'short', day: 'numeric' }))}</span>` : ''}</div>
          ${v.editing ? composerHTML(v) : v.open ? `<div class="preview">${esc(finalMessage(v)) || '<span class="muted">No message</span>'}</div>` : ''}
          ${v.editing ? '<div class="row-actions"><button class="link-btn act-done">Done</button></div>' : ''}
        </div>
        <div class="actions">${dnt ? '' : sentThis && !v.editing
          ? `<span class="sent-note">${I.check}${esc((tplById(v.templateId) || {}).name || 'Message')} sent ${esc(fmtTime(sentThis.at))}</span><button class="type-btn act-type" title="Send something else">${I.down}</button>`
          : v.templateId || v.text
            // A suggested message: the main button sends exactly that; the arrow offers the others.
            ? `<div class="send-split quiet"><button class="btn send-btn act-send" title="Review and send: ${esc(v.templateId ? ((tplById(v.templateId) || {}).name || 'Message') : 'your message')}">${tplIcon(v.templateId)}<span>${esc(tplShort(v.templateId))}</span></button><button class="type-btn act-type" title="Send a different message">${I.down}</button></div>`
            // Nothing suggested yet: one plain button that opens the list (no second arrow doing the same thing).
            : `<button class="btn choose-btn act-type">${I.send}<span>Choose Template</span>${I.down}</button>`}</div>
      </div>`;
    const q = (x) => wrap.querySelector(x);
    const cb = q('input[type=checkbox]'); if (cb) cb.onchange = (e) => { v.selected = e.target.checked; q('.item').classList.toggle('selected', v.selected); updateBar(); };
    const pi = q('.phone input'); if (pi) pi.onchange = async (e) => { const d = digits(e.target.value); if (d.length !== 10) return toast('Enter a 10-digit number.'); v.phone = d; if (v.rec) { await window.api.updatePatient(v.rec.key, { phone: d, phoneSource: 'Typed' }); v.rec.phone = d; v.rec.phoneSource = 'Typed'; } renderVisits(); };
    if (q('.act-parent')) q('.act-parent').onclick = () => parentModal(v.rec, () => { v.greet = greetName(v, v.rec); if (v.templateId && !v.editing) v.text = fill(tplById(v.templateId).text, v); renderVisits(); });
    if (q('.act-done')) q('.act-done').onclick = () => { v.editing = false; v.open = true; renderVisits(); };
    if (v.editing && q('.composer')) bindComposer(wrap, v, renderVisits);
    if (q('.act-seen')) q('.act-seen').onclick = () => setSeen(v, true);
    if (q('.act-unseen')) q('.act-unseen').onclick = () => setSeen(v, false);
    if (q('.act-type')) q('.act-type').onclick = (e) => typeMenu(e.currentTarget, v);
    if (q('.act-send')) q('.act-send').onclick = async () => {
      if (!hasPhone) return toast('Add a phone number for this visit first.');
      if (!v.templateId && !v.text) return typeMenu(q('.act-type'), v);
      if (!finalMessage(v)) { v.editing = true; renderVisits(); return toast('Write a message first.'); }
      confirmAndSend([itemFor(v)], (r, m) => { refreshAlready(r, m); setTimeout(paintDayChanges, 400); });
    };
    L.appendChild(wrap);
  }
  const free = currentDate >= ymd() ? freeRanges(currentDate, dayStore[currentDate], H) : [];
  // Only open time after the last visit of the day (a gap between visits is never shown after them).
  const lastEnd = Math.max(0, ...((dayStore[currentDate] || {}).items || []).filter((v) => category(v) !== 'cancelled').map((v) => minsOf(v.end || v.start)));
  const tail = free.length && free[free.length - 1][1] >= H.end - H.slot && free[free.length - 1][0] >= lastEnd ? free[free.length - 1] : null;
  if (tail) { const t = document.createElement('div'); t.className = 'trow'; t.innerHTML = `<div class="tcol muted-t"><b>${esc(hm(tail[0]))}</b></div><div class="open-line">Open until ${esc(hm(tail[1]))}</div>`; L.appendChild(t); }
  updateBar();
}
function rowHTML(r) {
  const b = r.b;
  return `<div class="tcol"><b>${esc(fmtTime(b.start))}</b><span>${Math.round((new Date(b.end) - new Date(b.start)) / 60000)} min</span></div>
    <div class="block-line">${blockIcon(b.label)}<b>${esc(b.kind)}</b><span>${esc(fmtTime(b.start))}–${esc(fmtTime(b.end))}${b.who ? ' · ' + esc(b.who) : ''}</span></div>`;
}
// Message control next to Send: pick a template, or edit the message.
function typeMenu(anchor, v) {
  const tpls = templatesFor(ctxFor(v)), P = $('popover');
  // Pick a template, or edit the words (starts from the chosen template, or blank).
  P.innerHTML = `<div class="menu">${tpls.map((t) => `<button data-t="${esc(t.id)}" class="${v.templateId === t.id ? 'on' : ''}">${v.templateId === t.id ? I.check : '<i></i>'}${esc(t.name)}</button>`).join('')}<hr>
    <button data-a="edit" class="${!v.templateId && v.text ? 'on' : ''}">${!v.templateId && v.text ? I.check : I.edit}${v.text ? 'Edit message' : 'Write my own'}</button></div>`;
  const r = anchor.getBoundingClientRect(); P.style.top = `${r.bottom + 6}px`; P.style.left = `${Math.max(12, r.right - 220)}px`; P.style.width = '220px'; P.classList.remove('hidden');
  P.querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    hidePopover(); P.style.width = ''; v.resend = true;
    if (b.dataset.a === 'edit') { v.editing = true; v.open = false; return renderVisits(); }
    const t = tplById(b.dataset.t);
    if (/\{slots\}/i.test(t.text)) v.slots = await loading(() => openSlots());
    v.templateId = t.id; v.text = fill(t.text, v); renderVisits();
  }));
}
function updateBar() {
  const sel = visits.filter((v) => v.selected), n = sel.length;
  const kinds = [...new Set(sel.map((v) => (tplById(v.templateId) || {}).name || 'message'))];
  $('sel-count').textContent = n ? `${n} selected` : '';
  $('bulk-send').innerHTML = `${I.send}${n ? (kinds.length === 1 ? `Send ${n} ${kinds[0].toLowerCase()}${n > 1 ? 's' : ''}` : `Send ${n} messages`) : 'Send'}`;
  $('actionbar').classList.toggle('show', n > 0);
}
$('sel-clear').onclick = () => { visits.forEach((v) => (v.selected = false)); renderVisits(); };
$('bulk-send').onclick = () => {
  const sel = visits.filter((v) => v.selected);
  for (const v of sel) {
    if (digits(v.phone).length !== 10) return toast('Add a phone number for this visit first.');
    if (!finalMessage(v)) return toast('Write a message for this visit first.');
  }
  confirmAndSend(sel.map(itemFor), refreshAlready);
};
async function refreshAlready() {
  history = await window.api.history();
  visits.forEach((v) => { v.already = sentSince(v.phone, currentDate); v.review = lastReview(v.phone); if (v.already.some((h) => h.templateId === v.templateId)) v.selected = false; });
  renderVisits();
}

/* ---------- Calendar (week) ---------- */
function mondayOf(s) { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
async function loadWeek(start) {
  weekStart = start;
  renderWeek();
  weekData = { ...weekData, ...(await loading(() => window.api.rxntRange(start, 7))) }; Object.assign(dayStore, weekData);
  if (!history.length) history = await window.api.history();
  if (!patients.length) { patients = await window.api.patients(); indexPatients(patients); }
  confirmed = await window.api.confirmed();
  renderWeek();
}
function renderWeek() {
  const days = [...Array(7)].map((_, i) => addDays(weekStart, i)), today = ymd(), nowD = new Date();
  const s = parseYmd(days[0]), e = parseYmd(days[6]), sameMonth = s.getMonth() === e.getMonth();
  $('wk-title').textContent = `${s.toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${sameMonth ? e.getDate() : e.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${e.getFullYear()}`;
  $('wk-sub').textContent = days.includes(today) ? 'This Week' : days.includes(addDays(today, 7)) ? 'Next Week' : days.includes(addDays(today, -7)) ? 'Last Week' : days[0] > today ? 'Upcoming Week' : 'Past Week';
  const HH = inferHours();
  let lo = Math.min(HH.start, 9 * 60), hi = Math.max(HH.end, 17 * 60);
  days.forEach((d) => { const w = weekData[d]; if (!w) return; [...(w.items || []), ...(w.blocks || [])].forEach((x) => { const a = minsOf(x.start), z = minsOf(x.end); if (isFinite(a)) { lo = Math.min(lo, a); hi = Math.max(hi, (isFinite(z) ? z : a) + 20); } }); });
  const h0 = Math.floor(lo / 60), h1 = Math.min(24, Math.ceil(hi / 60)), PX = Math.max(52, Math.min(96, Math.floor((innerHeight - 260) / (h1 - h0)))), top = (m) => ((m - h0 * 60) / 60) * PX, H = (h1 - h0) * PX;
  const off = (d) => { const w = weekData[d]; return (w && w.closed) || !HH.days.includes(parseYmd(d).getDay()); };
  let head = '<div class="wk-head"><div></div>';
  days.forEach((d) => {
    const dt = parseYmd(d), w = weekData[d], cnt = w ? (w.items || []).length : 0;
    head += `<div class="wk-day ${d === today ? 'today' : ''} ${off(d) ? 'off' : ''}" data-d="${d}"><b>${dt.toLocaleDateString([], { weekday: 'short' })}, ${dt.toLocaleDateString([], { month: 'short', day: 'numeric' })}</b><em>${d === today ? '<i class="today-tag">Today</i>' : ''}${!w ? 'Loading…' : off(d) && !cnt ? 'Closed' : `${cnt} visit${cnt === 1 ? '' : 's'}`}</em></div>`;
  });
  head += '</div>';
  let times = `<div class="wk-times" style="height:${H}px">`; for (let h = h0; h < h1; h++) times += `<span style="top:${(h - h0) * PX}px">${new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })}</span>`; times += '</div>';
  let cols = '';
  days.forEach((d) => {
    let c = `<div class="wk-col ${d === today ? 'today' : ''} ${off(d) ? 'off' : ''}" style="height:${H}px">`;
    for (let h = h0; h < h1; h++) c += `<div class="wk-line" style="top:${(h - h0) * PX}px"></div><div class="wk-line half" style="top:${(h - h0) * PX + PX / 2}px"></div>`;
    const w = weekData[d];
    if (w && !w.closed) {
      const items = (w.items || []).filter((v) => isFinite(minsOf(v.start)));
      for (const [a, z] of freeRanges(d, w, HH)) c += `<div class="open-slot" style="top:${top(a) + 2}px;height:${top(z) - top(a) - 4}px" title="Open ${hm(a)}–${hm(z)}"></div>`;
      mergedBlocks((w.blocks || []).filter((b) => isFinite(minsOf(b.start)))).forEach((b) => { const a = minsOf(b.start), z = Math.max(minsOf(b.end || b.start) || 0, a + 15); c += `<div class="blk" style="top:${top(a)}px;height:${top(z) - top(a)}px" title="${esc(b.kind)} · ${esc(b.who)}"><em>${blockIcon(b.label)}${esc(b.kind)}</em></div>`; });
      // Cancelled and moved visits sit as a thin faded tab at the right edge, so a booked visit at the same time keeps
      // the full width (two real visits at one time share the width side by side).
      const live = items.filter((v) => category(v) !== 'cancelled'), lane = new Map();
      live.forEach((v) => { const a = minsOf(v.start), z = Math.max(minsOf(v.end || v.start) || 0, a + 20); const over = live.filter((o) => o !== v && minsOf(o.start) < z && Math.max(minsOf(o.end || o.start) || 0, minsOf(o.start) + 20) > a); lane.set(v, { n: over.length + 1, i: [v, ...over].sort((x, y) => String(x.appointmentId).localeCompare(String(y.appointmentId))).indexOf(v) }); });
      items.forEach((v) => {
        const a = minsOf(v.start), z = Math.max(minsOf(v.end || v.start) || 0, a + 20), st = stateOf(v), h = Math.max(top(z) - top(a) - 2, 20);
        const L = lane.get(v), place = !L ? 'left:auto;right:2px;width:22%;opacity:.55;z-index:0;' : L.n > 1 ? `left:calc(${(L.i / L.n) * 100}% + 2px);width:calc(${100 / L.n}% - 4px);right:auto;` : '';
        const t = fmtTime(v.start).replace(/ (AM|PM)/, '');
        c += `<div class="ev st-${st}${L ? '' : ' ev-x'}" data-d="${d}" data-id="${v.appointmentId}" style="${place}top:${top(a) + 1}px;height:${h}px" title="${esc(fmtTime(v.start))} · ${esc(fullName(v))} · ${esc(STATE[st].label)}">${h < 34 ? `<b>${I[STATE[st].icon]}${esc(t)} · ${esc(fullName(v))}</b>` : `<b>${I[STATE[st].icon]}${esc(fullName(v))}</b><span>${esc(fmtTime(v.start))}${v.visitType ? ' · ' + esc(v.visitType) : ''}</span>`}</div>`;
      });
    }
    if (d === today) { const m = nowD.getHours() * 60 + nowD.getMinutes(); if (m >= h0 * 60 && m <= h1 * 60) c += `<div class="wk-now" style="top:${top(m)}px"></div>`; }
    cols += c + '</div>';
  });
  $('week').innerHTML = head + `<div class="wk-body">${times}${cols}</div>`;
  $('week').querySelectorAll('.wk-day').forEach((x) => (x.onclick = () => openDay(x.dataset.d)));
  $('week').querySelectorAll('.ev').forEach((x) => (x.onclick = () => {
    const v = (weekData[x.dataset.d].items || []).find((i) => String(i.appointmentId) === x.dataset.id); if (!v) return;
    const rec = recordFor(v), cat = category(v);
    openModal(`<div class="compose-top"><div class="avatar">${esc(initials(v))}</div><div><h2>${esc(fullName(v))}</h2><p class="muted small">${esc(parseYmd(x.dataset.d).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))} · ${esc(fmtTime(v.start))}–${esc(fmtTime(v.end))}</p></div></div>
      <div class="meta">${stateTag(stateOf(v))}${v.encounter && !v.encounter.started && /check-?in completed/i.test(v.statusText || '') ? '<span class="pill red">Chart not started</span>' : ''}${v.visitType ? `<span class="pill">${esc(v.visitType)}</span>` : ''}${phoneBadge(v, rec)}${minorBadge(v, rec, false)}${rec && rec.dnt ? '<span class="pill red">Do Not Text</span>' : ''}${isConfirmed(v.phone, `${v.first || ''} ${v.last || ''}`.trim()) ? `<span class="pill green">${I.check}Confirmed</span>` : ''}</div>
      <p>${esc(fmtPhone(v.phone) || 'No phone in RxNT')}</p>
      <div class="actions"><button class="btn" id="ev-day">Open day</button>${rec && rec.dnt ? '' : `<button class="btn primary" id="ev-msg">${I.msg}Message</button>`}</div>`);
    $('ev-day').onclick = () => { closeModal(); openDay(x.dataset.d); };
    if ($('ev-msg')) $('ev-msg').onclick = () => messageModal({ ...v, cat, rec }, cat === 'cancelled' ? 'reschedule' : null);
  }));
}
$('wk-prev').onclick = () => loadWeek(addDays(weekStart, -7));
$('wk-next').onclick = () => loadWeek(addDays(weekStart, 7));
$('wk-today').onclick = () => loadWeek(mondayOf(ymd()));

// Arrow keys move a day (or a week) when nothing is being typed.
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, [contenteditable="true"], select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const step = e.key === 'ArrowLeft' ? -1 : 1;
  if (view === 'visits') { e.preventDefault(); loadDay(addDays(currentDate, step)); }
  else if (view === 'calendar') { e.preventDefault(); loadWeek(addDays(weekStart, step * 7)); }
});

// Compact send button (Dec 2): an icon for the kind of message and a short word; the full name is in the hover hint.
const TPL_SHORT = { review: 'Review request', reminder: 'Reminder', welcome: 'Welcome', reschedule: 'New time', 'missed-call': 'Missed call', 'voicemail-text': 'Voicemail reply', 'referral-outreach': 'Referral', 'waiting-room': 'Waiting room' };
const TPL_IC = { review: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>', reminder: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.6M9 3h6"/>', welcome: '<path d="M3.5 12.5 12 5l8.5 7.5M6 10.5V19h12v-8.5"/><path d="M10 19v-4.5h4V19"/>', reschedule: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M10 15h4m-2-2 2 2-2 2"/>', 'waiting-room': '<path d="M4 7h11v10H4zM15 10l5-3v10l-5-3"/>' };
function tplShort(id) { if (!id) return 'Review message'; const t = tplById(id) || {}; return TPL_SHORT[id] || (String(t.name || 'Message').split(/[,:]/)[0].slice(0, 22)); }
function tplIcon(id) { return TPL_IC[id] ? `<svg viewBox="0 0 24 24">${TPL_IC[id]}</svg>` : I.send; }

// Schedule changes (cancellations, no-shows, new bookings, moves) waiting to be cleared, right on the Schedule page.
// Texting the patient clears theirs automatically; Done clears one, Mark All Done clears the list.
const CHG_KINDS = ['new', 'cancelled', 'noshow', 'rescheduled', 'newpatient'];
async function paintDayChanges() {
  const b = $('day-changes'); if (!b) return;
  const all = (await window.api.watchAlerts()) || [];
  const open = all.filter((a) => !a.handled && !a.quiet && CHG_KINDS.includes(a.kind) && Date.now() - new Date(a.at) < 7 * 864e5).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  b.classList.toggle('hidden', !open.length); b.querySelector('.chg-n').textContent = open.length || '';
  b.onclick = (e) => {
    e.stopPropagation(); const P = $('popover'), r = b.getBoundingClientRect();
    const tone = (k) => (k === 'new' || k === 'newpatient' ? 'new' : k === 'rescheduled' ? 'info' : 'gone');
    P.innerHTML = `<div class="menu chg-menu"><div class="menu-title">Schedule changes</div>${open.map((a) => `<div class="ch-row t-${tone(a.kind)}"><time>${esc(fmtDateShort(a.at))}</time><i class="ch-dot"></i><span>${esc(String(a.text || '').replace(/^While disconnected:\s*/, ''))}</span><button class="btn small chg-done" data-id="${esc(a.id)}">Done</button></div>`).join('')}
      <div class="chg-foot"><span class="muted small">Texting a patient clears theirs.</span><button class="btn small" id="chg-all">${I.check}Mark All Done</button></div></div>`;
    P.style.width = '420px'; P.style.left = `${Math.max(8, Math.min(r.right - 420, innerWidth - 428))}px`; P.style.top = `${r.bottom + 6}px`; P.classList.remove('hidden');
    const after = () => { paintDayChanges(); if (typeof refreshTodayBadge === 'function') refreshTodayBadge(); };
    P.querySelectorAll('.chg-done').forEach((x) => (x.onclick = async (ev) => { ev.stopPropagation(); await window.api.watchHandle(x.dataset.id); x.closest('.ch-row').remove(); if (!P.querySelector('.chg-done')) { hidePopover(); P.style.width = ''; } after(); }));
    $('chg-all').onclick = async () => { const ids = open.map((a) => a.id); await Promise.all(ids.map((id) => window.api.watchHandle(id))); hidePopover(); P.style.width = '';
      toast(`Cleared ${ids.length} change${ids.length > 1 ? 's' : ''}`, async () => { await Promise.all(ids.map((id) => window.api.watchHandle(id, false))); after(); }); after(); };
  };
}
