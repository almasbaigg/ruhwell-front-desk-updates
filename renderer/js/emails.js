let emSnoozed = {};
/* Emails: the practice Gmail (read, reply, write), the email composer (formatting, templates, attachments,
   preview, signature), "Send Later" + quiet hours for texts and emails, and the Scheduled list.
   Patients always get email from hello@ruhwellmed.com. */
// When an email was opened here (Gmail doesn't keep that), so "Read 9:42 PM" works like texts and faxes.
const emReadAt = (() => { try { return JSON.parse(localStorage.getItem('rfd-em-read') || '{}'); } catch { return {}; } })();
const saveReadAt = () => { try { const k = Object.keys(emReadAt); if (k.length > 2000) k.slice(0, k.length - 2000).forEach((x) => delete emReadAt[x]); localStorage.setItem('rfd-em-read', JSON.stringify(emReadAt)); } catch {} };
// Gmail previews come with HTML codes (&#39; &amp;): show them as the characters they stand for.
const decodeEnt = (t) => { const d = document.createElement('textarea'); d.innerHTML = String(t || ''); return d.value; };
const initialsOf = (n) => String(n || '?').replace(/[^\p{L}\s@.]/gu, '').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';
// A patient for an address only when exactly one patient has it (families can share an address).
const onlyPatient = (addr) => { const a = String(addr || '').trim().toLowerCase(); const m = a ? patientEmails().filter((p) => p.email.toLowerCase() === a) : []; return m.length === 1 ? m[0] : null; };
const ours = (e) => /@ruhwellmed\.com$/i.test(String(e || ''));
let emFolder = fixFilter(recall('em-folder', 'needs'), ['needs', 'all', 'sent', 'spam']), emData = { items: [], next: '' }, emOpen = null, emSeq = 0, emOpenSeq = 0, emTemplates = null;

/* ---------- Small helpers ---------- */
const fmtWhen = (d) => { const x = new Date(d), t = new Date(), tm = new Date(); tm.setDate(t.getDate() + 1);
  const day = x.toDateString() === t.toDateString() ? 'today' : x.toDateString() === tm.toDateString() ? 'tomorrow' : x.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day} at ${fmtTime(x)}`; };
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
// Only simple formatting survives: no scripts, no styles from other sites, no event handlers.
function cleanHtml(html) {
  const t = document.createElement('template'); t.innerHTML = String(html || '');
  t.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach((n) => n.remove());
  t.content.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on') || !['href', 'style', 'color', 'target', 'data-sig', 'colspan', 'rowspan'].includes(n) || (/span$/.test(n) && !/^[1-9]\d?$/.test(a.value.trim()))) el.removeAttribute(a.name);
      else if (n === 'href' && !/^(https?:|mailto:|tel:)/i.test(a.value.trim())) el.removeAttribute(a.name);
      else if (n === 'style') el.setAttribute('style', a.value.split(';').filter((r) => /^\s*(color|font-weight|font-style|text-decoration|background-color)\s*:/i.test(r) && !/url\(|expression/i.test(r)).join(';'));
    }
    if (el.tagName === 'A') el.setAttribute('target', '_blank');
  });
  return t.innerHTML;
}
// A received email as plain, readable text. Newsletter-style emails are built from nested tables with fixed widths and
// colours; without their layout those fall apart into loose boxes. So: no colours or boxes of their own, no empty
// spacers, layout tables become one column. A real table (rows with two or more filled cells) stays a table.
function mailView(raw) {
  const t = document.createElement('template'); t.innerHTML = String(raw || '');
  // Hidden preview lines ("Having trouble viewing…"): hidden in Gmail too. cleanHtml drops the style that hides them.
  t.content.querySelectorAll('[style*="display" i]').forEach((n) => { if (/display\s*:\s*none/i.test(n.getAttribute('style'))) n.remove(); });
  t.innerHTML = cleanHtml(t.innerHTML); const root = t.content;
  const filled = (n) => /[^\s\u00a0\u200b-\u200f\u034f\u00ad\ufeff]/.test(n.textContent || '');
  root.querySelectorAll('img, svg, center:empty, hr + hr').forEach((n) => n.remove());   // pictures never load here
  root.querySelectorAll('[style], font[color]').forEach((n) => { n.removeAttribute('color'); const keep = (n.getAttribute('style') || '').split(';').filter((x) => /^\s*(font-weight|font-style|text-decoration)\s*:/i.test(x)).join(';'); if (keep) n.setAttribute('style', keep); else n.removeAttribute('style'); });
  // A real table is found first, before anything empty goes: an empty cell keeps its place, or "Booked" would slide under
  // another heading. Real: no table inside it, and at least two rows with two or more filled cells.
  root.querySelectorAll('table').forEach((tb) => { if (!tb.querySelector('table') && [...tb.rows].filter((x) => [...x.cells].filter(filled).length > 1).length > 1) tb.setAttribute('data-real', '1'); });
  [...root.querySelectorAll('table, tbody, thead, tr, td, th, div, p, span, a, ul, li, h1, h2, h3, h4')].reverse().forEach((n) => { if (n.closest('[data-real]') && /^(TD|TH|TBODY|THEAD|TABLE)$/.test(n.tagName)) return; if (!filled(n) && !n.querySelector('hr') && !(/^(P|DIV)$/.test(n.tagName) && n.querySelector('br'))) n.remove(); });
  [...root.querySelectorAll('table')].reverse().forEach((tb) => {
    if (tb.hasAttribute('data-real')) return;
    const rows = [...tb.rows], box = document.createElement('div');
    for (const row of rows) { const cells = [...row.cells].filter(filled); if (!cells.length) continue; const line = document.createElement('div'); line.setAttribute('data-row', '1'); for (const c of cells) { const d = document.createElement('div'); d.append(...c.childNodes); line.append(d); } box.append(line); }
    tb.replaceWith(box);
  });
  root.querySelectorAll('center').forEach((n) => { const d = document.createElement('div'); d.append(...n.childNodes); n.replaceWith(d); });
  // No more than one blank line in a row.
  root.querySelectorAll('br').forEach((b) => { let p = b.previousSibling, n = 0; while (p && (p.nodeName === 'BR' || (p.nodeType === 3 && !filled(p)))) { if (p.nodeName === 'BR') n++; p = p.previousSibling; } if (n >= 2) b.remove(); });
  return t.innerHTML;
}
const fillEmail = (html, who) => String(html || '').replace(/\{first\}/g, esc(who.first || '')).replace(/\{name\}/g, esc(`${who.first || ''} ${who.last || ''}`.trim())).replace(/Hello\s*,/, 'Hello,');
const patientEmails = () => patients.filter((p) => p.email || p.emailTyped).map((p) => ({ key: p.key, first: p.first, last: p.last, phone: p.phone, email: (p.emailTyped || p.email || '').trim() }));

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

/* ---------- Emails view ---------- */
async function loadEmails(more) {
  const st = await window.api.emailStatus();
  $('em-sub').textContent = st.connected ? ((st.sendAs && st.sendAs.email) || 'hello@ruhwellmed.com') : 'Gmail';
  if (!st.connected) { $('em-list').innerHTML = ''; $('em-pane').innerHTML = emConnectHTML(st); bindConnect(); return; }
  let q = $('em-search').value.trim(); const seq = ++emSeq;
  // A phone number (or part of one) finds that contact's emails: it's turned into their email address(es).
  const qd = q.replace(/\D/g, '');
  if (qd.length >= 4 && qd.length >= q.replace(/[\s()+.-]/g, '').length) { const em = (patients || []).filter((p) => String(p.phone || '').includes(qd)).map((p) => (p.emailTyped || p.email || '').trim()).filter(Boolean);
    if (em.length) q = em.slice(0, 5).map((e) => `from:${e} OR to:${e}`).join(' OR '); }
  const folder = { needs: 'todo', all: 'inbox', unread: 'unread', sent: 'sent', spam: 'spam' }[emFolder] || 'inbox';
  const r = await loading(() => window.api.emailList({ folder, q, pageToken: more ? emData.next : '' }));
  emSnoozed = await window.api.snoozes().catch(() => ({}));
  if (seq !== emSeq) return;
  if (r.error) {
    // Gmail busy (its per-minute limit): a calm note and an automatic retry, never Google's raw message.
    const busy = /busy|quota|rate/i.test(r.error);
    if (busy && emData.items && emData.items.length && !more) { toast('Gmail is busy. The list will refresh in a minute.'); setTimeout(() => view === 'emails' && loadEmails(), 60000); return; }
    $('em-list').innerHTML = `<div class="all-clear small-clear"><b>${busy ? 'Gmail is busy right now' : "Couldn't load email"}</b><span>${busy ? 'Trying again in a minute.' : esc(r.error)}</span><button class="btn small" id="em-retry">Try Again</button></div>`;
    $('em-retry').onclick = () => loadEmails();
    if (busy) setTimeout(() => view === 'emails' && loadEmails(), 60000);
    return;
  }
  emData = { items: more ? emData.items.concat(r.items) : r.items, next: r.next, others: r.others || 0, read: r.read || 0, missing: (more ? emData.missing || 0 : 0) + (r.missing || 0) };   // missing adds up across pages; Try again reloads from the top
  renderEmailList();
  if (!emOpen) $('em-pane').innerHTML = `<div class="empty-state">${I.mail}<h3>Select an email</h3><p>Or write a new one.</p></div>`;
}
function emConnectHTML(st) {
  return `<div class="em-setup"><div class="ic">${I.mail}</div><h2>Connect the practice Gmail</h2><p class="muted">Two steps, once on this computer. Patient emails go out from <b>hello@ruhwellmed.com</b>.</p>
    <ol class="steps"><li class="${st.hasKey ? 'done' : ''}"><b>Load the Google key file</b><span>The .json file downloaded from Google Cloud (kept encrypted on this computer).</span><button class="btn ${st.hasKey ? '' : 'primary'}" id="em-key">${st.hasKey ? 'Loaded · replace' : 'Choose file'}</button></li>
    <li><b>Sign in with Google</b><span>Opens Google in your browser. Sign in as admin@ruhwellmed.com and allow access.</span><button class="btn ${st.hasKey ? 'primary' : ''}" id="em-connect" ${st.hasKey ? '' : 'disabled'}>Sign in with Google</button></li></ol></div>`;
}
function bindConnect() {
  const k = $('em-key'), c = $('em-connect');
  if (k) k.onclick = async () => { const r = await window.api.emailLoadKey(); if (r.error) toast(r.error); else if (r.ok) toast('Key file loaded'); view === 'emails' ? loadEmails() : loadSettings(); };
  if (c) c.onclick = async () => { c.disabled = true; c.textContent = 'Waiting for Google…'; const r = await window.api.emailConnect(); c.disabled = false; c.textContent = 'Sign in with Google'; if (r.ok) { toast(`Gmail connected${r.account ? ' · ' + r.account : ''}`); paintConnections(); } else toast(r.error === 'timeout' ? 'Google sign-in timed out.' : `Sign-in didn't finish${r.error ? ' (' + r.error + ')' : ''}.`); view === 'emails' ? loadEmails() : loadSettings(); };
}
// Categories, worked out here on the computer from the sender and subject (nothing is sent anywhere).
// Appointments come first so booking emails (ZocDoc and the like) are never missed.
// Three categories (Almas): Appointments first, then Billing & Payments, then Other.
// Appointments means a real booking event: a patient booked, requested, moved or cancelled a visit, usually through
// a booking service (ZocDoc, Psychology Today, Headway…). Generic emails that merely mention a "schedule" don't count.
// Judged from the sender and subject only (not the preview text, which caused false matches).
const BOOKING_SENDERS = /zocdoc|psychologytoday|headway|\balma\b|helloalma|sondermind|growtherapy|grow therapy|rula|spring ?health|nirvana|simplepractice|therapyden|calendly|acuity|setmore|appointy/i;
const BOOKING_SUBJECT = /(new|upcoming|cancel(l?ed)?|resched\w*|confirm(ed)?|requested|request(ed)? (an? )?)\s*(appointment|appt|visit|booking|session|consultation)|appointment (request|booked|scheduled|cancel\w*|reschedul\w*|confirm\w*)|booked (an? )?(appointment|visit|session)|(has|just) (booked|scheduled|cancel\w*|reschedul\w*)|wants? to (be seen|schedule|book)|new patient (request|inquiry|booking)|booking (request|confirm\w*)|(resched\w*|cancel\w*|move|change|push back) (my |our |the |an? )?(appointment|appt|visit|session)/i;
const NOT_BOOKING = /webinar|newsletter|digest|unsubscribe|tips|marketing|promo|survey|tax|invoice|statement|payment/i;
const EM_CATS = [
  ['appt', 'Appointments', (m, from, subj) => !NOT_BOOKING.test(subj) && (BOOKING_SUBJECT.test(subj) || (BOOKING_SENDERS.test(from) && /appointment|appt|book|visit|session|patient|request|cancel|resched/i.test(subj)))],
  ['money', 'Billing & Payments', (m, from, subj) => /insurance|claim|\beob\b|remittance|\bera\b|billing|invoice|receipt|payment|paid|payout|deposit|refund|charge|statement|transaction|bank|credit card|card ending|payroll|\btax(es)?\b|1099|w-?2|subscription|renewal|balance|copay|deductible|superbill/i.test(subj) || /stripe|square|paypal|venmo|zelle|intuit|quickbooks|gusto|adp|chase|wellsfargo|bankofamerica|amex|americanexpress|capitalone|availity|officeally|waystar|aetna|cigna|bcbs|bluecross|uhc|unitedhealth|optum|humana|tricare|medicaid|medicare|rxnt.*bill/i.test(from)],
];
const bounced = (m) => /mailer-daemon|postmaster/i.test(m.from.email || '') || /delivery (status|incomplete|failure|has failed)|undeliverable|returned mail|couldn.t be delivered/i.test(decodeEnt(m.subject || ''));
function emCatOf(m) {
  if (m._cat) return m._cat;
  const from = `${m.from.name || ''} ${m.from.email || ''}`, subj = decodeEnt(m.subject || '');
  const hit = EM_CATS.find(([, , f]) => f(m, from, subj));
  return (m._cat = hit ? hit[0] : 'other');
}
let emCat = recall('em-cat', 'all');
const GM_CATS = [['primary', 'Primary'], ['updates', 'Updates'], ['promotions', 'Promotions'], ['social', 'Social'], ['forums', 'Forums']];
function renderEmailList() {
  // Needs you: Inbox threads where the last word is from someone else (archive = Done, like Gmail).
  const rows = emFolder === 'needs' ? emData.items.filter((m) => !ours(m.from.email) && !emSnoozed['em:' + m.id]) : emData.items;
  { const n = lastSync && lastSync.gmail && lastSync.gmail.todo, all = emData.items.filter((m) => !ours(m.from.email)).length;   // the list and Gmail's count should agree
    if (emFolder === 'needs' && !$('em-search').value.trim() && n != null && !emData.missing && Math.abs(all - n) > 2 && renderEmailList.warned !== `${all}/${n}`) { renderEmailList.warned = `${all}/${n}`; uiMismatch('emails', `to do list ${all} vs count ${n}`); } }
  filterCounts('em-filter', { needs: emFolder === 'needs' && !$('em-search').value.trim() ? rows.length : lastSync && lastSync.gmail && lastSync.gmail.todo != null ? lastSync.gmail.todo : 0, unread: (lastSync && lastSync.gmail && lastSync.gmail.unread) || 0 });
  // Newest first, grouped by day like Faxes; initials, the person's name (a patient's name when we know the address).
  // Category chips with counts (all visible, wrapping); "All" first, then Appointments.
  // Gmail's own categories (the same tabs as in Gmail).
  const counts = {}; rows.forEach((m) => { const c = m.cat || 'primary'; counts[c] = (counts[c] || 0) + 1; });
  const chips = [['all', 'All', rows.length], ...GM_CATS.map(([k, l]) => [k, l, counts[k] || 0])].filter(([k, , n]) => k === 'all' || n);
  if (!chips.some(([k]) => k === emCat)) emCat = 'all';
  $('em-cats').innerHTML = chips.map(([k, l, n]) => `<button class="cat-chip c-${k} ${emCat === k ? 'on' : ''}" data-c="${k}">${esc(l)}<em>${n}</em></button>`).join('');
  $('em-cats').querySelectorAll('.cat-chip').forEach((b) => (b.onclick = () => { emCat = b.dataset.c; remember('em-cat', emCat); renderEmailList(); }));
  const sorted = rows.filter((m) => emCat === 'all' || (m.cat || 'primary') === emCat).sort((x, y) => new Date(y.at) - new Date(x.at));
  const dayOf = (iso) => { const d = new Date(iso), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : Date.now() - d < 6 * 864e5 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
  const nameFor = (a) => { const p = onlyPatient(a.email); return p ? `${p.first || ''} ${p.last || ''}`.trim() : a.name || a.email; };
  let lastDay = '';
  $('em-list').innerHTML = sorted.length ? sorted.map((m) => {
    const who = emFolder === 'sent' ? nameFor(m.to) : nameFor(m.from), day = dayOf(m.at), head = day !== lastDay ? `<div class="em-day">${esc(day)}</div>` : ''; lastDay = day;
    return `${head}<button class="em-row ${m.unread ? 'unread' : ''} ${emOpen === m.id ? 'on' : ''}" data-id="${esc(m.id)}">
      <span class="em-av">${esc(initialsOf(who))}</span>
      <span class="em-main"><span class="tr-top"><b>${emFolder === 'sent' ? '<em class="to">To</em> ' : ''}${esc(who)}</b>${m.count > 1 ? `<em class="cnt">${m.count}</em>` : ''}<span class="t">${esc(shortWhen(m.at))}</span></span>
      <span class="em-subj">${emCatOf(m) === 'appt' ? '<i class="em-flag appt">Appointment</i>' : bounced(m) ? '<i class="em-flag bounce">Not Delivered</i>' : ''}${esc(hideSecrets(decodeEnt(m.subject)))}</span><span class="tr-snip">${esc(hideSecrets(decodeEnt(m.snippet)))}</span></span></button>`;
  }).join('')
    : emData.missing ? '' : `<div class="all-clear small-clear">${I.check}<b>${{ needs: emData.next ? 'Nothing waiting in these emails' : 'Nothing waiting for you', sent: 'Nothing sent', spam: 'No spam' }[emFolder] || 'No emails'}</b></div>`;
  if (emData.next) $('em-list').insertAdjacentHTML('beforeend', '<button class="btn small em-more" id="em-loadmore">Load Older Emails</button>');
  // To Do never hides mail silently: the rest of the last 14 days is counted, one click away.
  if (emFolder === 'needs' && (emData.others || emData.read)) {
    const gu = lastSync && lastSync.gmail && lastSync.gmail.unread != null ? `Gmail shows ${lastSync.gmail.unread} unread. ` : '';
    const n = (emData.read || 0) + (emData.others || 0);
    $('em-list').insertAdjacentHTML('beforeend', `<div class="stale-line">${I.mail}<span>${gu}To Do shows unread and starred email from the last 2 weeks. About ${n} other${n > 1 ? 's' : ''} (already read, or updates and promotions) ${n > 1 ? 'are' : 'is'} in Inbox. <button class="linkbtn" id="em-others">Show in Inbox</button></span></div>`);
    $('em-others').onclick = () => document.querySelector('#em-filter button[data-f="all"]').click(); }
  // Never a quietly shorter list: say when some emails didn't load.
  if (emData.missing) $('em-list').insertAdjacentHTML('afterbegin', `<div class="stale-line">${I.bell}<span>${emData.missing} email${emData.missing > 1 ? 's' : ''} didn't load from Gmail. <button class="linkbtn" id="em-reload">Try Again</button></span></div>`);
  if ($('em-reload')) $('em-reload').onclick = () => loadEmails();
  $('em-list').querySelectorAll('.em-row').forEach((b) => (b.onclick = () => openEmail(b.dataset.id)));
  if ($('em-loadmore')) $('em-loadmore').onclick = () => loadEmails(true);
}
// Email text that's too light to read on white (pale teal/green/grey) is darkened, keeping its hue; bright blue
// links become teal. The email's layout is untouched.
function readable(html) {
  const lum = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const darken = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); const mix = (i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.45 + [16, 43, 42][i / 2] * 0.55).toString(16).padStart(2, '0'); return '#' + mix(0) + mix(2) + mix(4); };
  return String(html || '')
    .replace(/(color\s*:\s*)(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi, (m, p, c) => (lum(c) > 0.3 && lum(c) < 0.9 ? p + darken(c) : m))
    .replace(/(color\s*:\s*)(#1155cc|#0000ee|#0563c1|blue)\b/gi, '$1#005758');
}
let emResize = null;
async function openEmail(id) {
  emOpen = id; renderEmailList();
  // Clear the previous thread straight away so its buttons can't be used while this one loads.
  $('em-pane').innerHTML = '<div class="fx-loading"><span class="spin"></span>Opening…</div>';
  const seq = ++emOpenSeq, live = () => seq === emOpenSeq && emOpen === id;
  const t = await window.api.emailThread(id);
  if (!live()) return;
  if (t.error) { $('em-pane').innerHTML = `<p class="muted" style="padding:20px">Couldn't open this email: ${esc(t.error)}</p>`; return; }
  const row = emData.items.find((x) => x.id === id), msgs = t.messages, lastIn = [...msgs].reverse().find((m) => !m.sent) || msgs[msgs.length - 1];
  if (row && row.unread) { row.unread = false; renderEmailList(); const ok = await window.api.emailRead(id, true); if (ok && ok.error) { row.unread = true; renderEmailList(); toast("Couldn't mark it read in Gmail."); } if (!live()) return; }
  // Read time belongs to the newest message (a new reply in an old thread gets its own time).
  const rk = msgs[msgs.length - 1].id || id;
  if (!emReadAt[rk]) { emReadAt[rk] = Date.now(); saveReadAt(); }
  // One clean reading surface: subject as the title, each message flowing at its natural height.
  const canDone = row && row.inbox !== false && emFolder !== 'sent' && emFolder !== 'spam';
  $('em-pane').innerHTML = `<div class="em-read-head">
      <h2>${esc(decodeEnt(msgs[0].subject) || '(no subject)')}</h2>
      <div class="row-gap">${emFolder === 'spam' ? '<button class="btn small" id="em-notspam">Not Spam</button>' : `${canDone ? `<button class="btn small soft em-done" id="em-archive" title="Archives it in Gmail">${I.check}Archive</button>` : ''}<div class="more-wrap"><button class="icon-btn row-more" id="em-more" title="More">⋯</button><div class="more-menu hidden" id="em-menu"><button id="em-unread">Mark Unread</button><button id="em-spam">Report Spam</button></div></div>`}<button class="btn primary small" id="em-reply">${I.msg}Reply</button></div></div>
    <div class="em-thread">${msgs.map((m, i) => `<article class="em-msg ${i < msgs.length - 1 ? 'old' : ''}" data-i="${i}">
      <button type="button" class="em-mh" aria-expanded="${i < msgs.length - 1 ? 'false' : 'true'}"><span class="em-av">${esc(initialsOf(m.from.name || m.from.email))}</span><span class="em-from"><b>${esc(m.from.name || m.from.email)}</b><span class="muted small">${esc(m.from.email)}</span></span><span class="t muted small" title="${emReadAt[rk] && i === msgs.length - 1 ? 'Read ' + esc(fmtWhen(new Date(emReadAt[rk]))) : ''}">${esc(fmtWhen(m.at))}</span></button>
      <iframe sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" class="em-frame" title="Email"></iframe>
      ${m.files.length ? `<div class="ec-files">${m.files.map((f, k) => `<button class="file-chip dl" data-k="${k}"><b>${esc(f.name)}</b><em>${esc(fmtSize(f.size))}</em></button>`).join('')}</div>` : ''}</article>`).join('')}</div>`;
  $('em-pane').querySelectorAll('.em-msg').forEach((el) => {
    const m = msgs[+el.dataset.i], fr = el.querySelector('iframe');
    const html = m.html ? mailView(m.html) : `<pre style="white-space:pre-wrap;font:14px Arial">${esc(m.text)}</pre>`;
    fr.srcdoc = `<!doctype html><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;overflow:hidden}body{padding:4px 2px 8px;max-width:680px;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#102b2a}a{color:#005758}img{max-width:100%;height:auto}[data-row]{margin:0 0 10px}h1,h2,h3{font-size:16px;line-height:1.4;margin:12px 0 6px}table{max-width:100%;border-collapse:collapse;margin:8px 0}td,th{padding:5px 14px 5px 0;border-bottom:1px solid #e3dbcd;text-align:left;vertical-align:top;font-size:14px}blockquote,.gmail_quote blockquote{margin:6px 0 6px 4px!important;padding:0 0 0 10px!important;border-left:2px solid #d9e4e2!important;color:#4d6260}.rw-q{display:none}.rw-q.on{display:block}.rw-qbtn{display:inline-flex;align-items:center;gap:6px;margin:6px 0;padding:3px 10px;border:1px solid #d9e4e2;border-radius:999px;background:#f6f3ee;color:#005758;font:600 12px -apple-system,Segoe UI,sans-serif;cursor:pointer}</style><body>${readable(html)}</body>`;
    // The message takes its natural height (no box with its own scrollbar); the pane scrolls as a whole.
    // Measured on the text itself, not on the frame: a frame never reports less than its own height, so it kept growing.
    const fit = () => { try { const h = Math.ceil(fr.contentDocument.body.getBoundingClientRect().height) + 4 + 'px'; if (fr.style.height !== h) fr.style.height = h; } catch { fr.style.height = '480px'; } };
    // Shown only once it has its real height, so the message doesn't grow downward after it appears.
    el.classList.add('fitting');
    // Earlier replies quoted at the bottom ("On Tue … wrote:") fold behind one small button, so each message
    // shows only what it adds; nested quotes no longer squeeze the text into a thin column.
    const foldQuotes = () => { try { const doc = fr.contentDocument; if (!doc || doc.body.dataset.q) return; doc.body.dataset.q = 1;
      const q = doc.querySelector('.gmail_quote, blockquote[type="cite"], .yahoo_quoted, #divRplyFwdMsg, #appendonsend') || [...doc.querySelectorAll('blockquote')].pop();
      if (!q) return; const box = doc.createElement('div'); box.className = 'rw-q'; q.parentNode.insertBefore(box, q);
      let n = q; const move = []; while (n) { move.push(n); n = n.nextSibling; } move.forEach((x) => box.appendChild(x));
      // the "On … wrote:" line just before the quote goes inside too
      const prev = box.previousElementSibling; if (prev && /wrote:\s*$/i.test(prev.textContent || '')) box.prepend(prev);
      const b = doc.createElement('button'); b.className = 'rw-qbtn'; b.textContent = '••• Show earlier messages'; box.parentNode.insertBefore(b, box);
      b.onclick = () => { const on = box.classList.toggle('on'); b.textContent = on ? 'Hide earlier messages' : '••• Show earlier messages'; fit(); };
    } catch {} };
    fr.onload = () => { foldQuotes(); fit(); requestAnimationFrame(() => { fit(); el.classList.remove('fitting'); }); setTimeout(fit, 300); setTimeout(fit, 1200); };
    setTimeout(() => el.classList.remove('fitting'), 1500);
    el._fit = fit;
    el.querySelectorAll('.file-chip.dl').forEach((b) => (b.onclick = async () => { const r = await window.api.emailSaveAttachment(m.id, m.files[+b.dataset.k]); if (r.ok) toast('Saved to ' + r.path.split(/[\\/]/).pop()); else if (r.error) toast(r.error); }));
    const mh = el.querySelector('.em-mh');
    if (el.classList.contains('old')) mh.onclick = () => { const open = el.classList.toggle('old') === false; mh.setAttribute('aria-expanded', String(open)); if (open) requestAnimationFrame(fit); };
    else mh.tabIndex = -1;
  });
  $('em-pane').scrollTop = 0; const th = $('em-pane').querySelector('.em-thread'); if (th) th.scrollTop = 0;   // always from the sender's line
  // Re-measure when the pane changes width (window resized), so long emails are never clipped.
  if (emResize) emResize.disconnect();
  emResize = new ResizeObserver(() => $('em-pane').querySelectorAll('.em-msg').forEach((el) => el._fit && el._fit()));
  emResize.observe($('em-pane'));
  if ($('em-more')) $('em-more').onclick = (e) => { e.stopPropagation(); $('em-menu').classList.toggle('hidden'); };
  if ($('em-spam')) $('em-spam').onclick = async () => { const r = await window.api.emailSpam(id, true); if (r && r.error) return toast(r.error); emData.items = emData.items.filter((x) => x.id !== id); emOpen = null; renderEmailList(); $('em-pane').innerHTML = ''; toast('Moved to Spam', async () => { await window.api.emailSpam(id, false); loadEmails(); }); };
  if ($('em-notspam')) $('em-notspam').onclick = async () => { const r = await window.api.emailSpam(id, false); if (r && r.error) return toast(r.error); emOpen = null; toast('Moved to Inbox'); loadEmails(); };
  if ($('em-unread')) $('em-unread').onclick = async () => { const r = await window.api.emailRead(id, false); if (r && r.error) return toast(r.error); delete emReadAt[rk]; saveReadAt(); if (row) row.unread = true; emOpen = null; renderEmailList(); $('em-pane').innerHTML = ''; toast('Marked unread'); };
  if ($('em-archive')) $('em-archive').onclick = async () => { const r = await window.api.emailArchive(id); if (r && r.error) return toast(r.error); emData.items = emData.items.filter((x) => x.id !== id); emOpen = null; renderEmailList(); $('em-pane').innerHTML = ''; toast('Archived in Gmail', async () => { await window.api.emailArchive(id, true); loadEmails(); }); };
  $('em-reply').onclick = () => {
    const to = lastIn.sent ? (lastIn.to || '') : lastIn.from.email, subj = /^re:/i.test(msgs[0].subject) ? msgs[0].subject : `Re: ${msgs[0].subject}`;
    const p = onlyPatient(to);
    emailCompose({ to, subject: subj, threadId: id, inReplyTo: lastIn.msgId, refs: lastIn.refs, who: p || {}, html: '<p><br></p>', after: () => openEmail(id) });
  };
}
document.querySelectorAll('#em-filter button').forEach((b) => { b.classList.toggle('on', b.dataset.f === emFolder); b.onclick = () => { emFolder = b.dataset.f; remember('em-folder', emFolder); emOpen = null; document.querySelectorAll('#em-filter button').forEach((x) => x.classList.toggle('on', x === b)); loadEmails(); }; });
let emSearchT = null;
$('em-search').oninput = () => { clearTimeout(emSearchT); emSearchT = setTimeout(() => loadEmails(), 450); };
$('em-new').onclick = () => emailCompose();
document.querySelectorAll('.sched-count').forEach((b) => (b.onclick = scheduledModal));
