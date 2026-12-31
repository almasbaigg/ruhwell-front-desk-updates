/* Emails: the list and the open email. */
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
  if (!emOpen) $('em-pane').innerHTML = `<div class="empty-state">${emptyArt('pick')}<h3>Select an email</h3><p>Or write a new one.</p>${OPEN_FIRST}</div>`;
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
    $('em-list').insertAdjacentHTML('beforeend', `<div class="stale-line calm" title="${esc(gu)}To Do shows unread and starred email from the last 2 weeks. The rest was already read, or is updates and promotions.">${I.mail}<span>About ${n} more email${n > 1 ? 's' : ''} in Inbox. <button class="linkbtn" id="em-others">Show in Inbox</button></span></div>`);
    $('em-others').onclick = () => document.querySelector('#em-filter button[data-f="all"]').click(); }
  // Never a quietly shorter list: say when some emails didn't load.
  if (emData.missing) $('em-list').insertAdjacentHTML('afterbegin', `<div class="stale-line">${I.bell}<span>${emData.missing} email${emData.missing > 1 ? 's' : ''} didn't load from Gmail. <button class="linkbtn" id="em-reload">Try Again</button></span></div>`);
  if ($('em-reload')) $('em-reload').onclick = () => loadEmails();
  $('em-list').querySelectorAll('.em-row').forEach((b) => (b.onclick = () => openEmail(b.dataset.id)));
  if ($('em-loadmore')) $('em-loadmore').onclick = () => loadEmails(true);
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
      <h2>${esc(decodeEnt(msgs[0].subject) || '(no subject)')}</h2>${(() => { const c = onlyPatient(lastIn.from && lastIn.from.email), r = c && patients.find((x) => x.key === c.key); return r ? `<span${peekAttr(r)}>${esc(fullName(r))}</span>` : ''; })()}
      <div class="row-gap">${emFolder === 'spam' ? '<button class="btn small" id="em-notspam">Not Spam</button>' : `${canDone ? `<button class="btn small soft em-done" id="em-archive" title="Archives it in Gmail">${I.check}Archive</button>` : ''}<div class="more-wrap"><button class="icon-btn row-more" id="em-more" title="More">⋯</button><div class="more-menu hidden" id="em-menu"><button id="em-unread">Mark Unread</button><button id="em-spam">Report Spam</button></div></div>`}<button class="btn primary small" id="em-reply">${I.msg}Reply</button></div></div>
    <div class="em-thread">${msgs.map((m, i) => `<article class="em-msg ${i < msgs.length - 1 ? 'old' : ''}" data-i="${i}">
      <button type="button" class="em-mh" aria-expanded="${i < msgs.length - 1 ? 'false' : 'true'}"><span class="em-av">${esc(initialsOf(m.from.name || m.from.email))}</span><span class="em-from"><b>${esc(m.from.name || m.from.email)}</b><span class="muted small">${esc(m.from.email)}</span></span><span class="t muted small" title="${emReadAt[rk] && i === msgs.length - 1 ? 'Read ' + esc(fmtWhen(new Date(emReadAt[rk]))) : ''}">${esc(fmtWhen(m.at))}</span></button>
      <iframe sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" class="em-frame" title="Email"></iframe>
      ${m.files.length ? `<div class="ec-files">${m.files.map((f, k) => `<button class="file-chip dl" data-k="${k}"><b>${esc(f.name)}</b><em>${esc(fmtSize(f.size))}</em></button>`).join('')}</div>` : ''}</article>`).join('')}</div>`;
  $('em-pane').querySelectorAll('.em-msg').forEach((el) => {
    const m = msgs[+el.dataset.i], fr = el.querySelector('iframe');
    const html = m.html ? mailView(m.html) : `<pre style="white-space:pre-wrap;font:14px Arial">${esc(m.text)}</pre>`;
    fr.srcdoc = `<!doctype html><meta charset="utf-8"><base target="_blank"><style>${EMAIL_READ_CSS}</style><body>${readable(html)}</body>`;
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
