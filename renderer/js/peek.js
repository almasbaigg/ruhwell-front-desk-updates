/* Patient side panel (3.14.3): click a patient's name anywhere (Today, Schedule, Texts, Portal, Calls, Emails, RxNT) and
   their details slide in beside what you're doing. It only shows what's already on this computer and changes nothing;
   "Open Contact" goes to the full page. Built from shared parts; its styles are in renderer/looks/new. */
let peekKey = null, peekSeq = 0, peekFrom = null;
// Only for a patient we're sure of: by record, or by a name only one patient has.
const peekAttr = (rec) => (rec && rec.key ? ` class="peek-name" data-peek="${esc(rec.key)}" role="button" tabindex="0" title="Show patient details"` : '');
const recByName = (name) => { const raw = String(name || '').trim().toLowerCase(), m = /^([^,]+),\s*(.+)$/.exec(raw), n = m ? `${m[2]} ${m[1]}` : raw; if (!n || (idx.nameN || {})[n] !== 1) return null; return patients.find((p) => `${p.first || ''} ${p.last || ''}`.trim().toLowerCase() === n) || null; };

function closePeek() {
  const el = $('peek'); if (!el || el.hidden) return;
  peekKey = null; peekSeq++; el.classList.remove('open'); clearTimeout(closePeek.t); closePeek.t = setTimeout(() => { if (!peekKey) { el.hidden = true; el.innerHTML = ''; } }, 220);
  if (peekFrom && peekFrom.isConnected && el.contains(document.activeElement)) peekFrom.focus(); peekFrom = null;
}
async function openPeek(key, from) {
  const p = patients.find((x) => x.key === key), el = $('peek'); if (!p || !el) return;
  if (peekKey === key) return closePeek();
  const seq = ++peekSeq, was = !!peekKey; peekKey = key; peekFrom = from || null; clearTimeout(closePeek.t);
  const day = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${fmtTime(d)}`; };
  const next = p.nextVisit && new Date(p.nextVisit) > Date.now() ? p.nextVisit : null, last = p.lastVisit && new Date(p.lastVisit) < Date.now() ? p.lastVisit : null;
  const now = visitBrief({ ...p, rec: p }).split(' · ').filter((x) => x && !/^last seen|^first visit|never$/.test(x));
  const row = (l, v) => (v ? `<div class="pt-row"><span class="pt-l">${l}</span><span class="pk-v">${v}</span></div>` : '');
  el.innerHTML = `<div class="pk-head"><div class="avatar">${esc(initials(p))}</div><div class="pt-id"><h2 id="pk-title">${esc(fullName(p))}</h2><p class="muted small">${[p.dob ? 'DOB ' + esc(p.dob) : '', p.age != null ? esc(p.age) + ' yrs' : '', p.chart ? 'Chart ' + esc(p.chart) : ''].filter(Boolean).join(' · ')}</p></div>
      <button class="icon-btn ghost" id="pk-x" title="Close (Esc)" aria-label="Close">${I.x}</button></div>
    <div class="pk-body">
      ${p.dnt || p.pending || now.length ? `<div class="pt-tags">${p.dnt ? '<span class="pill red">Do Not Text</span>' : ''}${p.pending ? '<span class="pill blue">Not in RxNT yet</span>' : ''}${now.map((x) => `<span class="pill amber">${esc(x[0].toUpperCase() + x.slice(1))}</span>`).join('')}</div>` : ''}
      <div class="pk-rows">${row('Next visit', next ? esc(day(next)) : '<span class="muted">None booked</span>')}${row('Last visit', last ? esc(day(last)) : '')}${row('Phone', p.phone ? esc(fmtPhone(p.phone)) : '<span class="muted">No phone</span>')}${p.contactType === 'parent' ? row('Texts go to', esc(p.contactName ? `${p.contactName} (parent)` : 'Parent')) : ''}${row('Email', p.email || p.emailTyped ? `<span class="pk-mail">${esc(p.emailTyped || p.email)}</span>` : '')}</div>
      <p class="sec-label">Recent</p><div class="tl" id="pk-tl"><p class="muted small">Loading…</p></div></div>
    <div class="pk-foot"><button class="btn" id="pk-open">Open Contact</button>${p.dnt || !p.phone ? '' : `<button class="btn primary" id="pk-msg">${I.send}Message</button>`}</div>`;
  el.hidden = false; if (!was) void el.offsetWidth; el.classList.add('open');
  $('pk-x').onclick = closePeek; $('pk-open').onclick = () => { closePeek(); openPatient(p); };
  if ($('pk-msg')) $('pk-msg').onclick = () => { closePeek(); messageModal({ ...p, rec: p }); };
  if (from && from.matches(':focus-visible')) $('pk-x').focus();
  const list = await window.api.patientTimeline(key).catch(() => null);
  if (seq !== peekSeq || !$('pk-tl')) return;   // another patient was opened meanwhile
  $('pk-tl').innerHTML = !list ? '<p class="muted small">Couldn\'t load the history.</p>' : list.slice(0, 12).map((e) => `<div class="tl-row k-${esc(e.kind)}"><span class="tl-ic">${(TL_ICON[e.kind] || TL_ICON.change)()}</span><div><b>${esc(e.title)}</b>${e.detail ? `<p>${esc(e.detail)}</p>` : ''}</div><time>${esc(new Date(e.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</time></div>`).join('') || '<p class="muted small">Nothing in the last six months.</p>';
}
// A click on a name opens the panel and nothing else; a click elsewhere works as usual and closes it.
document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-peek]'); if (n) { e.preventDefault(); e.stopPropagation(); return openPeek(n.dataset.peek, n); }
  if (peekKey && !e.target.closest('#peek')) closePeek();
}, true);
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-peek]')) { e.preventDefault(); e.stopPropagation(); return openPeek(e.target.dataset.peek, e.target); }
  if (e.key === 'Escape' && peekKey && $('overlay').classList.contains('hidden')) { e.stopPropagation(); closePeek(); }
}, true);
