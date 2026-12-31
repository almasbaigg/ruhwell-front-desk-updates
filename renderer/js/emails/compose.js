/* Emails: writing one. */
/* ---------- Composer ---------- */
const COLORS = [['#005758', 'Teal'], ['#45818e', 'Soft teal'], ['#93c47d', 'Green'], ['#a3b18a', 'Sage'], ['#e4926e', 'Terracotta'], ['#1f2a2a', 'Black']];
let savedFiles = [];
async function emailCompose(o = {}) {
  const st = await window.api.emailStatus();
  if (!st.connected) { toast('Connect Gmail first (Settings → Email).'); go('settings'); return; }
  emTemplates = emTemplates || await window.api.emailTemplates();
  const packet = await window.api.emailPacketInfo();
  savedFiles = await window.api.filesList().catch(() => []);
  const sig = settings.emailSignature || '';
  const c = { to: o.to || '', cc: o.cc || '', subject: o.subject || '', files: [], saved: [], packet: false, threadId: o.threadId || '', inReplyTo: o.inReplyTo || '', refs: o.refs || '', who: o.who || {}, templateId: null, templateName: o.threadId ? 'Reply' : 'Email' };
  const body0 = (o.html || '<p><br></p>') + (sig ? `<div data-sig="1"><br>${sig}</div>` : '');
  openModal(`<div class="em-compose">
    ${o.who && o.who.phone && !o.threadId ? channelTabs('email', { ...o.who, rec: o.who }) : ''}
    <div class="send-head"><h2>${o.threadId ? 'Reply' : o.who && o.who.first ? esc(`${o.who.first} ${o.who.last || ''}`.trim()) : 'New Email'}</h2><button class="icon-btn" id="ec-x">${I.x}</button></div>
    <div class="ec-fields">
      <label><span>From</span><b class="ec-from">${esc(st.sendAs && st.sendAs.email || 'hello@ruhwellmed.com')}</b>${!st.error && st.at && !(st.sendAs && st.sendAs.ok) ? '<em class="bad small">not set up as a Send-as address in Gmail</em>' : ''}</label>
      <label><span>To</span><div class="ec-to-wrap"><input id="ec-to" value="${esc(c.to)}" placeholder="Patient name or email" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="ec-sugg"><div class="ec-sugg hidden" id="ec-sugg" role="listbox"></div></div><button class="linkbtn" id="ec-ccbtn">Cc</button></label>
      <label class="${c.cc ? '' : 'hidden'}" id="ec-ccrow"><span>Cc</span><input id="ec-cc" value="${esc(c.cc)}"></label>
      <label><span>Subject</span><input id="ec-subject" value="${esc(c.subject)}" placeholder="What is this about?"></label>
      ${emTemplates.length ? `<div class="ec-tplrow"><span>Templates</span><div class="ec-tplchips">${emTemplates.map((t) => `<button type="button" class="tpl-chip" data-t="${esc(t.id)}">${I.plus}${esc(t.name)}</button>`).join('')}</div></div>` : ''}
    </div>
    <div class="ec-tools">
      <button data-c="bold" title="Bold"><b>B</b></button><button data-c="italic" title="Italic"><i>I</i></button><button data-c="underline" title="Underline"><u>U</u></button>
      <span class="sep"></span>${COLORS.map(([v, n]) => `<button class="sw" data-color="${v}" title="${n}" style="--c:${v}"></button>`).join('')}
      <span class="sep"></span><button data-c="h" title="Heading"><svg viewBox="0 0 24 24"><path d="M6 5v14M18 5v14M6 12h12"/></svg></button><button data-c="insertOrderedList" title="Numbered list"><svg viewBox="0 0 24 24"><path d="M10 6h10M10 12h10M10 18h10M4 6h1v4M4 10h2M4 14.5c.6-.6 2-.6 2 .5 0 .8-2 1.6-2 3h2.2"/></svg></button><button data-c="insertUnorderedList" title="Bullet list"><svg viewBox="0 0 24 24"><path d="M10 6h10M10 12h10M10 18h10"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/></svg></button><button data-c="link" title="Add a link"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></button><button data-c="removeFormat" title="Clear formatting"><svg viewBox="0 0 24 24"><path d="M6 5h12M12 5l-3 14M15 15l5 5M20 15l-5 5"/></svg></button>
    </div>
    <div class="ec-body" id="ec-body" contenteditable="true">${cleanHtml(body0)}</div>
    <div class="ec-files" id="ec-files"></div>
    <div class="actions"><button class="btn" id="ec-attach">${I.plus}Attach</button><button class="btn" id="ec-preview">Preview</button><span style="flex:1"></span><button class="btn" id="ec-later">${I.clock}Send Later</button><button class="btn primary" id="ec-send">${I.send}Send</button></div>
  </div>`);
  const body = $('ec-body');
  if (o.who && o.who.phone) bindChannelTabs({ ...o.who, rec: o.who });
  const paintFiles = () => {
    const savedChips = c.saved.map((id) => savedFiles.find((x) => x.id === id)).filter(Boolean).map((f) => `<span class="file-chip saved">${I.mail.replace('<svg', '<svg class="fc-ic"')}<b>${esc(f.name)}</b><em>${esc(fmtSize(f.size))}</em><button type="button" title="Remove" data-s="${esc(f.id)}">×</button></span>`).join('');
    $('ec-files').innerHTML = savedChips + (c.packet ? [{ name: packet.name, size: packet.size, packet: true }] : []).concat(c.files).map((f, i) => `<span class="file-chip">${I.mail.replace('<svg', '<svg class="fi"')}<b>${esc(f.name)}</b><em>${esc(fmtSize(f.size || 0))}</em><button data-i="${f.packet ? 'p' : i - (c.packet ? 1 : 0)}" title="Remove">${I.x}</button></span>`).join('');
    $('ec-files').querySelectorAll('button').forEach((b) => (b.onclick = () => { if (b.dataset.s) c.saved = c.saved.filter((x) => x !== b.dataset.s); else if (b.dataset.i === 'p') c.packet = false; else c.files.splice(+b.dataset.i, 1); paintFiles(); }));
  };
  const useTemplate = (t) => {
    const who = c.who.first ? c.who : onlyPatient($('ec-to').value) || {};
    if (!o.threadId || !$('ec-subject').value.trim()) $('ec-subject').value = t.subject;   // a reply keeps its "Re:" subject
    body.innerHTML = cleanHtml(fillEmail(t.html, who) + (sig ? `<div data-sig="1"><br>${sig}</div>` : ''));
    c.packet = !!t.packet; c.saved = (t.files || []).filter((id) => savedFiles.some((x) => x.id === id)); c.templateId = t.id; c.templateName = t.name; paintFiles();
    // Remember who this text was filled in for: if the recipient changes afterwards, the email must not go out
    // with the first patient's name and details in it.
    c.filledFor = who.first ? String($('ec-to').value || who.email || '').trim().toLowerCase() : '';
    checkFilledFor();
  };
  const checkFilledFor = () => {
    const cur = $('ec-to').value.trim().toLowerCase(), stale = !!(c.filledFor && cur && cur !== c.filledFor);
    let w = $('ec-refill');
    if (!stale) { if (w) w.remove(); return false; }
    if (!w) { $('ec-to').closest('.ec-row, .field, label, div').insertAdjacentHTML('afterend', `<div class="ec-refill" id="ec-refill">${I.bell}<span>This email was filled in for a different recipient. Fill it in again for the new one before sending.</span>${c.templateId ? '<button class="btn soft" id="ec-refill-go">Fill In Again</button>' : ''}<button class="btn link" id="ec-refill-ok">I Checked It</button></div>`); w = $('ec-refill');
      $('ec-refill-ok').onclick = () => { c.filledFor = $('ec-to').value.trim().toLowerCase(); checkFilledFor(); };
      const go = $('ec-refill-go'); if (go) go.onclick = () => { const t = emTemplates.find((x) => x.id === c.templateId); if (t) useTemplate(t); }; }
    return true;
  };
  if (o.templateId) { const t = emTemplates.find((x) => x.id === o.templateId); if (t) useTemplate(t); }
  paintFiles();
  document.querySelectorAll('.em-compose .tpl-chip').forEach((b) => (b.onclick = () => useTemplate(emTemplates.find((t) => t.id === b.dataset.t))));
  $('ec-ccbtn').onclick = () => $('ec-ccrow').classList.remove('hidden');
  // The patient Maria picks stays picked; typing a different address clears it; a typed address only
  // counts as a patient when exactly one patient has it.
  recipientPicker($('ec-to'), $('ec-sugg'), (p) => { c.who = p; setTimeout(checkFilledFor, 0); });
  const sameAddr = () => c.who.email && c.who.email.toLowerCase() === $('ec-to').value.trim().toLowerCase();
  $('ec-to').addEventListener('input', () => { if (!sameAddr()) c.who = {}; });
  $('ec-to').onchange = () => { if (!sameAddr()) c.who = onlyPatient($('ec-to').value) || {}; checkFilledFor(); };
  $('ec-to').addEventListener('input', () => checkFilledFor());
  document.querySelectorAll('.ec-tools button').forEach((b) => (b.onmousedown = (e) => {
    e.preventDefault(); body.focus();
    if (b.dataset.color) return document.execCommand('foreColor', false, b.dataset.color);
    const k = b.dataset.c;
    if (k === 'h') return document.execCommand('formatBlock', false, 'h3');
    if (k === 'link') { const sel = window.getSelection(); if (!sel || sel.isCollapsed) return toast('Select the words to link first.'); const sel0 = window.getSelection(), rng = sel0 && sel0.rangeCount ? sel0.getRangeAt(0).cloneRange() : null; askText('Link address (https://…, mailto: or tel:)', 'https://', { ok: 'Add Link' }).then((u) => { if (!u || !/^(https?:|mailto:|tel:)/i.test(u.trim())) { if (u) toast('Links start with https://, mailto: or tel:'); return; } const s2 = window.getSelection(); if (rng) { s2.removeAllRanges(); s2.addRange(rng); } document.execCommand('createLink', false, u.trim()); }); return; }
    document.execCommand(k);
  }));
  body.addEventListener('paste', (e) => { const h = e.clipboardData.getData('text/html'); if (h) { e.preventDefault(); document.execCommand('insertHTML', false, cleanHtml(h)); } });
  // Attach: from the saved files library, or any file on this computer.
  $('ec-attach').onclick = async (e) => {
    if (!savedFiles.length) { const f = await window.api.emailPickFiles(); c.files.push(...f); paintFiles(); return; }
    const P = $('popover'), r = e.currentTarget.getBoundingClientRect();
    // Saved files grouped by category, with a search box when there are many.
    const cats = [...new Set(savedFiles.map((f) => f.category || 'Other'))].sort((x, y) => (x === 'Other') - (y === 'Other') || x.localeCompare(y));
    const rows = (q) => cats.map((ct) => { const fs = savedFiles.filter((f) => (f.category || 'Other') === ct && (!q || f.name.toLowerCase().includes(q))); return fs.length ? `<div class="mm-group">${esc(ct)}</div>` + fs.map((f) => `<button data-s="${esc(f.id)}" ${c.saved.includes(f.id) ? 'disabled' : ''}>${esc(f.name)}<em>${esc(fmtSize(f.size))}</em></button>`).join('') : ''; }).join('') || '<p class="muted small" style="padding:6px 12px">No match</p>';
    P.innerHTML = `<div class="menu attach-menu"><div class="menu-title">Attach a Saved File</div>${savedFiles.length > 6 ? '<input id="at-q" placeholder="Search files" autocomplete="off">' : ''}<div class="at-list">${rows('')}</div><div class="menu-sep"></div><button data-pc="1">From This Computer…</button></div>`;
    P.style.left = `${r.left}px`; P.style.top = `${Math.max(8, r.top - 8 - Math.min(380, 60 + savedFiles.length * 36 + cats.length * 26 + 50))}px`; P.style.width = '300px'; P.classList.remove('hidden');
    const bindS = () => P.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { c.saved.push(b.dataset.s); hidePopover(); P.style.width = ''; paintFiles(); }));
    bindS(); if ($('at-q')) { $('at-q').oninput = () => { P.querySelector('.at-list').innerHTML = rows($('at-q').value.trim().toLowerCase()); bindS(); }; setTimeout(() => $('at-q').focus(), 30); }
    P.querySelector('[data-pc]').onclick = async () => { hidePopover(); P.style.width = ''; const f = await window.api.emailPickFiles(); c.files.push(...f); paintFiles(); };
  };
  const collect = () => {
    const to = $('ec-to').value.trim(), cc = ($('ec-cc') || {}).value || '', subject = $('ec-subject').value.trim();
    const html = cleanHtml(body.innerHTML.replace(/<div data-sig="1">/, '<div>'));
    if (!to || !to.split(/[,;]/).every((x) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(x.trim()))) { toast('Check the email address.'); return null; }
    if (!subject) { toast('Add a subject.'); return null; }
    if (/\{first\}|Hello\s+_,/i.test(html)) { toast('The greeting still has a blank name.'); return null; }
    if (checkFilledFor()) { toast('This email was filled in for someone else. Fill it in again or edit it first.'); return null; }
    const who = c.who.email && c.who.email.toLowerCase() === to.toLowerCase() ? c.who : onlyPatient(to) || {};
    return { to, cc: cc.trim(), subject, html: `<style>@import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap');h1,h2,h3{font-family:'DM Serif Display',Georgia,serif;font-weight:400}</style><div style="font-family:'Plus Jakarta Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#102b2a">${html}</div>`, files: c.files, savedFiles: c.saved, packet: c.packet, threadId: c.threadId, inReplyTo: c.inReplyTo, refs: c.refs,
      patientKey: who.key || '', name: who.first ? `${who.first || ''} ${who.last || ''}`.trim() : '', phone: who.phone || '', templateId: c.templateId, templateName: c.templateName };
  };
  $('ec-preview').onclick = () => {
    const p = collect(); if (!p) return;
    const w = document.createElement('div'); w.className = 'ec-prev-wrap';
    w.innerHTML = `<div class="ec-prev"><div class="ec-prev-head"><b>${esc(p.subject)}</b><span class="muted small">From ${esc(st.sendAs && st.sendAs.email || 'hello@ruhwellmed.com')} · To ${esc(p.to)}${p.packet || p.files.length ? ` · ${(p.packet ? 1 : 0) + p.files.length} attachment${(p.packet ? 1 : 0) + p.files.length > 1 ? 's' : ''}` : ''}</span></div><iframe sandbox="" id="ec-prev-frame"></iframe><div class="actions"><button class="btn primary">Back to editing</button></div></div>`;
    document.body.append(w); w.querySelector('iframe').srcdoc = `<!doctype html><meta charset="utf-8"><body style="margin:18px;background:#fff">${p.html}</body>`;
    w.querySelector('button').onclick = () => w.remove();
  };
  // One window = one email: a double click or a repeated request can never queue it twice.
  let subId = `em-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, busy = false;
  const go2 = async (when, respectQuiet) => {
    const p = collect(); if (!p || busy) return; busy = true;
    $('ec-send').disabled = $('ec-later').disabled = true; $('ec-send').innerHTML = when ? 'Scheduling…' : '<span class="spinner"></span>Sending…';
    if (!when) sendBar.start('Sending email…');
    const r = await window.api.outboxAdd({ id: subId, kind: 'email', label: p.subject, to: p.name ? `${p.name} <${p.to}>` : p.to, payload: p, sendAt: when ? when.toISOString() : undefined, respectQuiet });
    $('ec-send').disabled = $('ec-later').disabled = false; $('ec-send').innerHTML = `${I.send}Send`;
    if (!when) sendBar.end(r.status === 'sent', r.status === 'sent' ? 'Email sent' : r.status === 'uncertain' ? 'Email: check Sent' : "Email didn't send");
    if (r.status === 'sent') { closeModal(); toast(`Email sent · ${fmtTime(new Date())}`, null, 'ok'); if (o.after) o.after(); if (view === 'emails') loadEmails(); return; }
    if (r.status === 'scheduled') { closeModal(); toast(`Scheduled for ${fmtWhen(r.sendAt)}`); if (o.after) o.after(); return; }
    busy = false;
    if (r.status === 'uncertain') { closeModal(); toast(r.error || 'Not sure it went out. Check Sent in Emails.', null, 'bad'); return; }
    subId = `em-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;   // it did not go: trying again is a new attempt
    toast(r.error || 'Not sent.');
  };
  $('ec-send').onclick = async () => { if (!collect()) return; const q = await quietCheck(); if (!q) return; go2(q.when, q.respectQuiet); };
  $('ec-later').onclick = async () => { if (!collect()) return; const d = await pickSendTime(); if (d) go2(d, true); };
  // Anything changed since the box opened (recipient, subject, text, attachments) counts as a draft worth asking about.
  const snapOf = () => JSON.stringify([$('ec-to').value, $('ec-cc') ? $('ec-cc').value : '', $('ec-subject').value, body.innerHTML, (c.files || []).length, (c.saved || []).length, !!c.packet]);
  const snap0 = snapOf();
  $('ec-x').onclick = async () => { if (snapOf() !== snap0 && !(await askConfirm('Close without sending? The draft will be lost.', { ok: 'Discard Draft', cancel: 'Keep Writing', danger: true }))) return; closeModal(); };
  setTimeout(() => (c.to ? body : $('ec-to')).focus(), 50);
}
// Welcome email for a patient (from Today / the visit card / the text window).
function welcomeEmail(p) {
  const rec = recordFor(p) || p, email = (rec.emailTyped || rec.email || '').trim();
  emailCompose({ to: email, who: { ...rec, first: rec.first || p.first, last: rec.last || p.last, email }, templateId: 'welcome-email' });
}
