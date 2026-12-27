/* Sending: message window, one-step send with timer, live progress. */
// Message any visit / patient / alert subject in a modal (optionally pre-filled with a template).
function messageModal(src, preset) {
  const p = { ...src, text: src.draftText || '', templateId: src.draftTpl || null };
  p.rec = src.rec || recordFor(src) || null;
  p.greet = greetName(p, p.rec || src);
  if (p.rec && p.rec.dnt) return toast('This patient is marked do not text.');
  const show = () => {
    openModal(`${channelTabs('text', p)}<div class="compose-top"><div class="avatar">${esc(initials(p))}</div><div><h2>${esc(fullName(p))}</h2><p class="muted small">${esc(fmtPhone(p.phone) || 'No phone')}${p.start ? ' · ' + esc(fmtDateShort(p.start)) + ', ' + esc(fmtTime(p.start)) : ''}${p.cat ? ' · ' + esc(CAT[p.cat]) : ''}</p></div></div>
      <div class="meta">${phoneBadge(p, p.rec)}${minorBadge(p, p.rec, false)}</div>
      <div id="mm-comp">${composerHTML(p)}</div>
      <div id="mm-wel">${welcomeRow(p)}</div>
      <div class="actions"><span class="from-chip">${sendFrom ? `${I.phone}From ${esc(fmtPhone(sendFrom))}` : ''}</span><span style="flex:1"></span><button class="btn" id="mm-cancel">Cancel</button><button class="btn" id="mm-later">${I.clock}Send Later</button><button class="btn primary" id="mm-send">${I.send}Send</button></div>`);
    // The welcome-packet line follows the chosen template (it was left behind, still ticked, after switching away).
    const rebind = () => { $('mm-comp').innerHTML = composerHTML(p); bindComposer($('mm-comp'), p, rebind); if ($('mm-wel')) $('mm-wel').innerHTML = welcomeRow(p); };
    bindComposer($('mm-comp'), p, rebind);
    $('mm-cancel').onclick = closeModal;
    bindChannelTabs(p);
    const mmSubId = `ob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;   // one per open window, kept for retries
    const build = () => {
      if (digits(p.phone).length !== 10) { toast('No 10-digit phone number on file.'); return null; }
      if (!finalMessage(p)) { toast('Write a message first.'); return null; }
      const it = itemFor(p);
      if (it.blocked) { toast(it.blocked); return null; }
      if ($('mm-wemail') && $('mm-wemail').checked) it.welcomeEmail = { to: emailOf(p), who: { key: (p.rec || {}).key || '', first: (p.rec || p).first || p.first, last: (p.rec || p).last || p.last, phone: p.phone } };
      return it;
    };
    $('mm-send').onclick = () => { const it = build(); if (it) confirmAndSend([it], () => { if (view === 'visits') refreshAlready(); }); };
    window.api.outboxSender().then((ok) => { if (!ok && $('mm-later')) $('mm-later').remove(); }).catch(() => {});   // texts that wait go from one computer
    $('mm-later').onclick = async () => {
      const it = build(); if (!it) return;
      const btn = $('mm-later'); if (btn.disabled) return; btn.disabled = true;   // one click = one scheduled text
      const d = await pickSendTime(); btn.disabled = false; if (!d) return;
      btn.disabled = true; const r = await scheduleTexts([it], d, true, mmSubId);
      closeModal(); toast(`Scheduled for ${fmtWhen(r.sendAt)}`); if (view === 'visits') refreshAlready();
    };
    setTimeout(() => $('mm-comp').querySelector('textarea')?.focus(), 50);
  };
  const t = preset && tplById(preset);
  if (t && templatesFor(ctxFor(p)).includes(t)) {
    (async () => { if (/\{slots\}/i.test(t.text)) p.slots = await loading(() => openSlots()); p.templateId = t.id; p.text = fill(t.text, p); show(); })();
  } else show();
}

// One Message window for a patient: Text and Email are two tabs of the same thing, everywhere in the app.
function channelTabs(on, p) {
  const e = emailOf(p), g = lastSync && lastSync.gmail && lastSync.gmail.connected && lastSync.gmail.hasKey;
  return `<div class="chan-tabs" role="tablist"><button role="tab" data-ch="text" class="${on === 'text' ? 'on' : ''}" ${digits(p.phone).length === 10 ? '' : 'disabled title="No phone number"'}>${I.msg}Text</button><button role="tab" data-ch="email" class="${on === 'email' ? 'on' : ''}" ${e && g ? '' : `disabled title="${e ? 'Connect Gmail in Settings' : 'No email for this patient'}"`}>${I.mail}Email</button></div>`;
}
function bindChannelTabs(p) {
  document.querySelectorAll('.chan-tabs button').forEach((b) => (b.onclick = () => {
    if (b.classList.contains('on') || b.disabled) return;
    if (b.dataset.ch === 'email') { const e = emailOf(p), r = p.rec || recordFor(p) || p; closeModal(); emailCompose({ to: e, who: { ...r, first: r.first || p.first, last: r.last || p.last, phone: p.phone, email: e } }); }
    else { closeModal(); messageModal({ ...p, text: '' }); }
  }));
}
// Welcome texts can also email the welcome packet (from hello@ruhwellmed.com) when RxNT has the patient's email.
const emailOf = (p) => { const r = p.rec || recordFor(p) || {}; return String(r.emailTyped || r.email || p.email || '').trim(); };
function welcomeRow(p) {
  if (!/welcome/i.test(p.templateId || '') && !/welcome/i.test(String(p.text || '').slice(0, 60))) return '';
  const e = emailOf(p), ok = lastSync && lastSync.gmail && lastSync.gmail.connected && lastSync.gmail.hasKey;
  if (!e) return `<p class="muted small welcome-row">${I.mail}No email for this patient in RxNT, so only the text will go.</p>`;
  if (!ok) return `<p class="muted small welcome-row">${I.mail}Connect Gmail in Settings to also email the welcome packet.</p>`;
  return `<label class="welcome-row on">${I.mail}<input type="checkbox" id="mm-wemail" checked><span>Also email the <b>welcome packet</b> to ${esc(e)}</span></label>`;
}
async function queueWelcomeEmail(we, when, respectQuiet, id) {
  const tpls = await window.api.emailTemplates(), t = tpls.find((x) => x.id === 'welcome-email') || tpls.find((x) => /welcome/i.test(x.name));
  if (!t || !we.to) return null;
  const sig = settings.emailSignature || '';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">${cleanHtml(fillEmail(t.html, we.who) + (sig ? `<div><br>${sig}</div>` : ''))}</div>`;
  const name = `${we.who.first || ''} ${we.who.last || ''}`.trim();
  return window.api.outboxAdd({ id: id || `we-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, kind: 'email', label: t.subject, to: name ? `${name} <${we.to}>` : we.to, sendAt: when ? new Date(when).toISOString() : undefined, respectQuiet,
    payload: { to: we.to, subject: t.subject, html, files: [], packet: !!t.packet, patientKey: we.who.key || '', name, phone: we.who.phone || '', templateId: t.id, templateName: t.name } });
}
// Texts later: one outbox entry for the whole batch.
async function scheduleTexts(items, when, respectQuiet = true, subId) {
  const clean = items.map(({ warn, blocked, welcomeEmail, ...x }) => x);
  const r = await window.api.outboxAdd({ id: subId || `ob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind: 'text', label: [...new Set(items.map((i) => i.templateName))].join(', ') || 'Text', to: items.length === 1 ? items[0].name : `${items.length} patients`, payload: { items: clean }, sendAt: new Date(when).toISOString(), respectQuiet });
  if (!r || r.error) { toast(r && r.error ? r.error : "Couldn't schedule it."); throw Object.assign(new Error('not scheduled'), { quiet: true }); }
  // The welcome email that goes with a text: if it couldn't be scheduled, say so (the texts are scheduled either way; 3.9.7).
  let mailFailed = 0;
  for (const [k, i] of items.entries()) if (i.welcomeEmail) { const m = await queueWelcomeEmail(i.welcomeEmail, when, respectQuiet, `${r.id}:email:${k}`).catch((e) => ({ error: e.message })); if (!m || m.error) mailFailed++; }
  if (mailFailed) toast(`Texts scheduled, but ${mailFailed === 1 ? 'the welcome email' : `${mailFailed} welcome emails`} couldn't be scheduled. Send it from Emails.`);
  return r;
}

/* ---------- Confirm → countdown ring → live progress → summary ---------- */
const RING_C = 2 * Math.PI * 40;
const ring = (offset, inner, cls = '', style = '') => `<div class="ring-wrap"><div class="ring ${cls}"><svg viewBox="0 0 92 92"><circle class="bg" cx="46" cy="46" r="40"/><circle class="fg" id="m-arc" cx="46" cy="46" r="40" stroke-dasharray="${RING_C}" stroke-dashoffset="${offset}" style="${style}"/></svg><b id="m-count">${inner}</b></div></div>`;
// Several texts: the actual words each person gets, people with identical words grouped under one bubble.
function groupsHTML(items) {
  const g = new Map(); for (const i of items) { if (!g.has(i.message)) g.set(i.message, []); g.get(i.message).push(i); }
  return `<div class="send-groups">${[...g].map(([msg, list]) => `<div class="sg"><div class="msg-preview"><div class="mp-bubble">${esc(msg)}</div></div><div class="lines">${list.map((i) => `<div class="line"><div><strong>${esc(i.name)}</strong>${i.warn.length ? `<div class="warnline">${esc(i.warn.join(' · '))}</div>` : ''}</div><span class="r">${esc(fmtPhone(i.phone))}</span></div>`).join('')}</div></div>`).join('')}</div>`;
}
// Review, then an explicit Send. Nothing goes out on its own.
async function confirmAndSend(items, after) {
  const blocked = items.find((i) => i.blocked);
  if (blocked) return toast(items.length > 1 ? `One of the patients: ${blocked.blocked}` : blocked.blocked);
  const q = await window.api.outboxQuiet(), canWait = await window.api.outboxSender().catch(() => true);   // only one computer sends texts that wait
  const flagged = items.filter((i) => i.warn.length), single = items.length === 1, quietNow = !q.allowedNow;
  let stop = false;
  openModal(`<div class="send-head"><h2>${single ? `Send to ${esc(items[0].name)}?` : `Send ${items.length} texts?`}</h2><button class="icon-btn" id="m-x" aria-label="Cancel">${I.x}</button></div>
    <p class="muted small">${single ? `To ${esc(fmtPhone(items[0].phone))} · ${esc(items[0].templateName)}` : esc([...new Set(items.map((i) => i.templateName))].join(', '))}${sendFrom ? ` · from ${esc(fmtPhone(sendFrom))}` : ''}</p>
    ${single ? `<div class="msg-preview"><div class="mp-bubble" id="m-bubble">${esc(items[0].message)}</div><div class="mp-meta">${items[0].message.length} characters${items[0].message.length > 160 ? ` · sent as ${Math.ceil(items[0].message.length / 153)} parts` : ''}</div></div>` : groupsHTML(items)}
    ${flagged.length ? `<div class="warnbox">${I.bell}<span>${single ? esc(items[0].warn.join(' · ')) : `Check ${flagged.length === 1 ? 'the flagged patient' : `the ${flagged.length} flagged patients`} first.`}</span></div>` : ''}
    ${single ? `<label class="follow-row">${I.bell}<span>Remind Me If No Reply</span><select id="m-follow">${[['', 'Off'], ['4', 'In 4 Hours'], ['t', 'Tomorrow 9 AM'], ['48', 'In 2 Days']].map(([v, l]) => `<option value="${v}"${(items[0].follow || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    ${items.some((i) => i.welcomeEmail) ? `<div class="quiet-line">${I.mail}<span>Also emails the welcome packet${single ? ` to ${esc(items[0].welcomeEmail.to)}` : ''}.</span></div>` : ''}
    ${quietNow ? `<div class="quiet-line">${I.moon}<span>It's ${esc(fmtTime(new Date()))}, outside sending hours. ${canWait ? `It can wait until ${esc(fmtWhen(q.next))}.` : "Texts that wait go from Maria's Mac."}</span></div>` : ''}
    <div class="send-foot"><button class="btn ghost" id="m-cancel">Cancel</button><span style="flex:1"></span>
      ${quietNow ? `<button class="btn" id="m-now">Hold to Send Now Anyway</button>${canWait ? `<button class="btn primary" id="m-wait">${I.clock}Schedule for ${esc(fmtWhen(q.next))}</button>` : ''}`
        : `${canWait ? `<button class="btn" id="m-later">${I.clock}Send Later</button>` : ''}<button class="btn primary" id="m-now">${I.send}${flagged.length ? 'Send Anyway' : single ? 'Send Now' : `Send ${items.length} Texts`}</button>`}</div>`);
  // One choice per window (3.9.6): the first of Send / Schedule / Cancel wins and every other button is switched off at
  // once (mouse or keyboard), so a text can't be both sent and scheduled, and "Nothing was sent" is only said when true.
  const lock = () => { stop = true; ['m-now', 'm-wait', 'm-later', 'm-cancel', 'm-x'].forEach((id) => { const b = $(id); if (b) b.disabled = true; }); };
  const cancel = () => { if (stop) return; stop = true; closeModal(); toast('Cancelled. Nothing was sent.'); };
  if ($('m-follow')) $('m-follow').onchange = (e) => { items[0].follow = e.target.value; };
  $('m-x').onclick = $('m-cancel').onclick = cancel;
  const sendNow = () => { if (stop) return; if (doSend.busy) { toast('Another send is still going. Try again in a moment.'); return; }   // this window stays usable (3.9.7)
    lock(); doSend.anyway = quietNow; doSend(items, after); };
  if (quietNow) holdConfirm($('m-now'), sendNow, { ask: 'Send now, outside sending hours?', ok: 'Send Now', did: 'Send' }); else $('m-now').onclick = sendNow;
  const subId = `ob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;   // the same for every click on this window
  const unlock = () => { stop = false; ['m-now', 'm-wait', 'm-later', 'm-cancel', 'm-x'].forEach((id) => { const b = $(id); if (b) b.disabled = false; }); };
  const later = async (when, rq) => { if (stop) return; lock(); let r; try { r = await scheduleTexts(items, when, rq, subId); } catch { unlock(); return; }   // not scheduled: says why, the window stays usable
    closeModal(); toast(`Scheduled for ${fmtWhen(r.sendAt)}`); if (after) after([], 'scheduled'); };
  if ($('m-later')) $('m-later').onclick = async () => { if (stop) return; const d = await pickSendTime(); if (d) later(d, true); };
  if ($('m-wait')) $('m-wait').onclick = () => later(q.next, true);
  setTimeout(() => { const h = $('modal').querySelector('.send-head h2'); if (h) { h.tabIndex = -1; h.focus(); } }, 50);   // review starts at its heading, not on Send
}
async function doSend(items, after) {
  if (doSend.busy) return; doSend.busy = true;   // one confirmed send = one operation; free again when it has finished (3.9.6)
  try { return await doSendNow(items, after); } finally { doSend.busy = false; }
}
async function doSendNow(items, after) {
  const opId = `op-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  // One text from the preview window: stay on it, show "Sending…" on the button, then the message flies off.
  const inPlace = items.length === 1 && $('m-bubble');
  if (inPlace) { $('modal').classList.add('sending'); const b = $('m-now'); if (b) b.innerHTML = '<span class="spinner"></span>Sending…'; }
  // A batch sends in the background: the window closes, progress shows in the corner (Activity), the result comes back there.
  // The Send button turns into the progress bar (3.14.1); closing the window ("Keep Working") changes nothing about the sending.
  let job = null, bar = null;
  if (!inPlace) {
    const b = $('m-now');
    if (b && b.getClientRects().length) { bar = progressButton(b, `Sending 0 of ${items.length}`); for (const id of ['m-cancel', 'm-x']) { const c = $(id); if (c) { c.disabled = false; c.onclick = closeModal; } } if ($('m-cancel')) $('m-cancel').textContent = 'Keep Working'; }
    else closeModal();
    job = jobStart('send', `Sending ${items.length} text${items.length > 1 ? 's' : ''}`, null); jobStep(job, `0 of ${items.length} sent`); sendJob = { job, total: items.length, ok: 0, bar }; }
  sendBar.start(items.length > 1 ? `Sending 0 of ${items.length} texts` : 'Sending text…', items.length); sendBar.total = items.length;
  const anyway = !!doSend.anyway;
  const results = await window.api.sendBatch(items, opId, { respectQuiet: !anyway, opId });
  doSend.anyway = false;
  // "Remind me if no reply" is made by the sender itself once the text went (3.11), also for scheduled ones; a reminder
  // that couldn't be saved is only mentioned, the text still counts as sent.
  if (results.some((r) => r.ok && r.followFailed)) toast("Text sent. Couldn't save the follow-up reminder.");
  try { if (results.some((r) => r.ok && r.follow) && typeof loadChecklist === 'function') loadChecklist(); } catch {}
  for (let k = 0; k < results.length; k++) if (results[k].ok && items[k] && items[k].welcomeEmail) {
    const r = await queueWelcomeEmail(items[k].welcomeEmail, null, !anyway, `${opId}:email:${k}`);   // follows sending hours unless Send Now Anyway was chosen (3.9.6)
    if (r && r.status !== 'sent' && r.status !== 'scheduled') toast(`Text sent, but the welcome email didn't go: ${r.error || 'error'}`);
  }
  const ok = results.filter((r) => r.ok).length, out = results.find((r) => r.code === 'SIGNED_OUT'), all = ok === items.length;
  // A text that may have gone out is never called "didn't send" (that invites a second send; 3.9.9).
  const unsure = results.filter((r) => r.code === 'UNCERTAIN').length;
  sendBar.end(all, items.length > 1 ? (all ? `${ok} texts sent` : `${ok} of ${items.length} sent${unsure ? ` · ${unsure} not sure, check Sent` : ''}`) : all ? 'Text sent' : unsure ? "Couldn't confirm it went out. Check Sent" : "Text didn't send");
  if (out) paintConnections();
  if (all && items.length === 1) {
    if (inPlace && !matchMedia('(prefers-reduced-motion: reduce)').matches) { $('m-bubble').classList.add('fly'); await new Promise((r) => setTimeout(r, 420)); }
    $('modal').classList.remove('sending'); closeModal(); toast(`Text sent · ${fmtTime(new Date())}`, null, 'ok'); if (after) after(results); return;
  }
  $('modal').classList.remove('sending');
  const showResults = () => openModal(`<div class="center-text">${ring(RING_C * (1 - ok / items.length), all ? I.check.replace('<svg', '<svg style="width:34px;height:34px;transform:none"') : ok, '', all ? '' : 'stroke:var(--amber)')}
    <h2>${all ? `${ok} sent` : `${ok} of ${items.length} sent`}</h2></div>
    <div class="send-list">${results.map((r) => `<div class="send-item"><strong>${esc(r.name)}</strong><span class="st ${r.ok ? 'ok' : 'bad'}">${r.ok ? I.check + 'Sent' : esc(r.error)}</span></div>`).join('')}</div>
    ${out ? '<p class="bad small">RingRx signed you out. Sign in again in Settings, then retry.</p>' : ''}
    <div class="actions"><button class="btn primary" id="m-done">Done</button></div>`) || ($('m-done').onclick = closeModal);
  sendJob = null;
  if (job) { jobEnd(job, all ? 'ok' : 'failed', all ? `${ok} sent` : `${ok} of ${items.length} sent${out ? ' · RingRx needs sign-in' : ''}`, ['See Results', showResults]); toast(all ? `${ok} text${ok > 1 ? 's' : ''} sent` : `${ok} of ${items.length} sent. Details in Activity (bottom right).`); }
  else showResults();
  if (bar && bar.here()) { if (all) { bar.done(`${ok} sent`); setTimeout(() => { if (bar.here()) closeModal(); }, 1100); } else showResults(); }
  if (after) after(results);
}
let sendJob = null;
window.api.onSendProgress((d) => {
  if (sendJob) { if (d.last && d.last.ok) sendJob.ok++; if (sendJob.bar) sendJob.bar.set(d.done / d.total * .96, `Sending ${d.done} of ${d.total}`); jobStep(sendJob.job, `${sendJob.ok} of ${sendJob.total} sent${d.done < d.total ? ' · sending…' : ''}`); }
  if ($('m-bar')) $('m-bar').style.width = `${(d.done / d.total) * 100}%`;
  if (d.total > 1) sendBar.step(d.done, d.total, `Sending ${d.done} of ${d.total} texts`);
  const done = $('si-' + (d.done - 1)); if (done) done.querySelector('.st').outerHTML = d.last.ok ? `<span class="st ok">${I.check}Sent</span>` : `<span class="st bad">${esc(d.last.error || 'Failed')}</span>`;
  const next = $('si-' + d.done); if (next) next.querySelector('.st').innerHTML = '<span class="spinner"></span>Sending';
});

