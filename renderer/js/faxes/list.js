/* Faxes: received in Doximity, filed into the patient's RxNT chart.
   The app never guesses the patient: Maria picks one, sees that chart's name, DOB and chart number read
   fresh from RxNT, confirms, and only then is the fax uploaded (then checked in the chart). */
let fxFilter = fixFilter(recall('fx-filter', 'needs'), ['needs', 'all', 'done', 'spam']), fxData = [], fxOpen = null, fxUrl = null, fxSeq = 0, fxCat = '';
const FX_ORDER = ['Prior authorization', 'Pharmacy', 'Lab results', 'Records', 'Referral', 'Insurance', 'Other', 'Unreadable', 'Notice'];
const FX_CATS = ['Other', 'Consults', 'Lab Results', 'Imaging', 'Patient Chart', 'Insurance Scan', 'External CCR/CCD Documents', 'Advanced Directives', 'Patient Consent'];
const fxWhen = (iso, f) => { if (f && f.dateUnknown && f.sentAt) iso = f.sentAt; else if (f && f.dateUnknown) return 'date unavailable'; const d = new Date(iso); return isNaN(d) ? '' : `${dayLabel(iso)} · ${fmtTime(d)}`; };
// Sender: Doximity often shows only a city ("Bryan TX"); when the cover page says who sent it, show that instead.
const goodSender = (s) => (s && !/^[a-z]/.test(s) ? s : '');   // a name missing its first letters is worse than the city
const fxFrom = (f) => { const city = !f.from || /^[A-Z][a-z]+(?: [A-Z][a-z]+)* [A-Z]{2}$|^Doximity$/.test(f.from); return (city && goodSender(f.senderName)) || f.from || (f.number ? fmtPhone(digits(f.number)) || f.number : 'Unknown sender'); };
const dobText = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[2]}/${m[3]}/${m[1]}` : ''; };

const sugName = (x) => { const p = patients.find((q) => q.key === x.key); return p ? `${p.first || ''} ${String(p.last || '').slice(0, 1)}.`.trim() : 'a patient'; };
// Background sorting: draw the first pages of each new fax and have the app read them (OCR on this computer).
let fxSorting = false;
async function sortPending() {
  if (fxSorting || !window.pdfjsLib) return; fxSorting = true;
  try {
    const todo = (await window.api.faxList()).filter((f) => f.download === 'done' && (!f.ocrAt || (f.ocrV || 0) < 2 || (f.ocrV < 3 && /^[a-z]/.test(f.senderName || ''))));   // v2 also reads the patient named on the fax
    for (const f of todo) {
      const file = await window.api.faxPdf(f.id); if (!file || file.mime !== 'application/pdf') { await window.api.faxSort(f.id, []); continue; }
      const pages = [];
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
        const doc = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)), isEvalSupported: false }).promise;
        for (let n = 1; n <= Math.min(3, doc.numPages); n++) {
          const pg = await doc.getPage(n), vp = pg.getViewport({ scale: 2, rotation: pg.rotate || 0 });
          const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
          await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          pages.push(c.toDataURL('image/png').split(',')[1]);
        }
        doc.destroy();
      } catch {}
      await window.api.faxSort(f.id, pages);
      if (view === 'faxes') { fxData = await window.api.faxList(); renderFaxList(); }
    }
  } finally { fxSorting = false; }
}
let fxShown = null, fxPane = 0;   // which fax the pane is showing, and a token that changes each time the pane is rebuilt
async function loadFaxes() {
  fxData = await window.api.faxList();
  { const sn = await window.api.snoozes().catch(() => ({})); fxData.forEach((f) => { f.laterUntil = sn['fx:' + f.id] || null; }); }
  if (!patients.length) { patients = await window.api.patients(); indexPatients(patients); }
  filterCounts('fx-filter', { needs: fxData.filter((f) => f.status === 'new' && !f.laterUntil).length, unread: fxData.filter((f) => f.status === 'new' && !f.readAt).length });
  renderFaxList();
  // A background refresh only redraws the open fax if it actually changed, so a patient pick or
  // confirmation in progress isn't thrown away.
  const cur = fxOpen && fxData.find((f) => f.id === fxOpen);
  if (cur) { if (fxBusy.has(cur.id) && fxShown && fxShown.id === cur.id) return;   // its progress is on screen
    if (!fxShown || fxShown.id !== cur.id || fxShown.status !== cur.status || fxShown.download !== cur.download) openFax(fxOpen, true); }
  else if (!fxOpen) fxEmpty();
}
function fxEmpty() {
  disposeFaxPreview();
  fxShown = null; fxPane++;
  const st = (window.__lastSync || {}).accounts || {};
  const dx = st.doximity || {}, needSign = dx.why === 'not set up' || dx.why === 'signed out' || dx.level === 'red';
  $('fx-pane').innerHTML = needSign
    ? `<div class="empty-state">${emptyArt('key')}<h3>Doximity isn't signed in on this computer</h3><p>The app has its own Doximity sign-in. Sign in once and new faxes come in here by themselves.</p><button class="btn primary" id="fx-signin">Sign in to Doximity</button></div>`
    : `<div class="empty-state">${emptyArt(fxData.some((f) => f.status === 'new') ? 'pick' : 'clear')}<h3>${fxData.some((f) => f.status === 'new') ? 'Select a fax' : 'No faxes waiting'}</h3><p>New faxes from Doximity show up here. Pick one to file it into a patient's chart.</p></div>`;
  if ($('fx-signin')) $('fx-signin').onclick = async () => { if (await window.api.faxSignIn()) { toast('Doximity connected'); await syncEverything(['faxes']); loadFaxes(); } };
}
// Read / Done times under each fax, like Calls.
const fxShort = (iso) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? fmtTime(d) : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${fmtTime(d)}`; };
function fxTimes(f) {
  const bits = [];
  if (f.readAt) bits.push(`Read ${fxShort(f.readAt)}`);
  if (f.doneAt && f.status !== 'new') bits.push(`${f.status === 'filed' ? 'Filed' : f.status === 'spam' ? 'Spam' : 'Done'} ${fxShort(f.doneAt)}`);
  return bits.length ? `<span class="fx-times">${esc(bits.join(' · '))}</span>` : '';
}
function renderFaxList() {
  // Needs you = still to deal with · Unread = never opened · Done = filed or handled here (Not patient-related, Done) · Spam.
  const F = { needs: (f) => f.status === 'new' && !f.laterUntil, unread: (f) => f.status === 'new' && !f.readAt, all: (f) => f.status !== 'spam', done: (f) => ['filed', 'done', 'notpatient'].includes(f.status), spam: (f) => f.status === 'spam' };
  const base = fxData.filter(F[fxFilter] || F.needs);
  const counts = {}; base.forEach((f) => { const c = f.category || 'Sorting…'; counts[c] = (counts[c] || 0) + 1; });
  const cats = [...FX_ORDER.filter((c) => counts[c]), ...(counts['Sorting…'] ? ['Sorting…'] : [])];
  if (fxCat && !counts[fxCat]) fxCat = '';
  // The three biggest groups (and the one that's picked) in one row or two; the rest behind More.
  const top3 = cats.filter((c) => c === fxCat || [...cats].sort((a, b) => counts[b] - counts[a]).slice(0, 3).includes(c));
  const chips = cats.length > 1 ? `<div class="fx-chips"><button class="${fxCat ? '' : 'on'}" data-c="">All <em>${base.length}</em></button>${(fxAllCats || cats.length <= 4 ? cats : top3).map((c) => `<button class="${fxCat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} <em>${counts[c]}</em></button>`).join('')}${cats.length > 4 ? `<button data-more="1">${fxAllCats ? 'Fewer' : 'More'}</button>` : ''}</div>` : '';
  const list = base.filter((f) => !fxCat || (f.category || 'Sorting…') === fxCat);
  $('fx-list').innerHTML = list.length ? list.map((f) => {
    const day = f.dateUnknown ? (f.sentAt ? dayLabel(f.sentAt) : 'No date') : dayLabel(f.at), miss = f.status === 'new' && f.download === 'failed';
    const h = hoursSince(f.at), tag = miss ? `<span class="fx-again" role="button" tabindex="0" title="${esc(fxWhyNot(f))}">Retry</span>` : f.status === 'new' && f.download === 'pending' ? '<span class="rstat">Downloading…</span>' : f.status === 'filed' ? '<span class="rstat ok">Filed to chart ✓</span>' : f.status === 'done' ? '<span class="rstat ok">Done</span>' : f.status === 'notpatient' ? '<span class="rstat">Done · No Chart Needed</span>' : f.status === 'spam' ? '<span class="rstat">Spam</span>' : `<span class="wait u-${h >= 24 ? 'red' : h >= 4 ? 'amber' : 'green'}">${esc(waitLabel(f.at))}</span>`;
    return `<button class="trow-btn ${fxOpen === f.id ? 'active' : ''} ${f.status === 'new' && !f.readAt ? 'unread' : ''}" data-id="${esc(f.id)}">
      <span class="avatar unk fx-av c-${esc((f.category || '').toLowerCase().replace(/[^a-z]/g, ''))}">${I.fax || '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="9" rx="2"/><path d="M7 14h10v6H7z"/></svg>'}</span>
      <span class="mid"><b>${esc(fxFrom(f))}${f.status === 'new' && !f.readAt ? '<i class="dot-new"></i>' : ''}</b><span class="prev">${f.category ? `<i class="fx-cat-tag c-${esc(f.category.toLowerCase().replace(/[^a-z]/g, ''))}">${esc(f.category)}</i>` : ''}${esc(f.dateUnknown ? day : day === 'Today' ? fmtTime(new Date(f.at)) : new Date(f.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}${f.pages && !miss ? ` · ${f.pages} page${f.pages > 1 ? 's' : ''}` : ''}${miss ? '<i class="fx-miss"> · Not downloaded</i>' : ''}</span>${(f.suggest || []).length && f.status === 'new' ? `<span class="fx-sug">Possibly ${esc(sugName(f.suggest[0]))}</span>` : ''}</span>${tag}</button>`;
  }).join('') : `<div class="all-clear small-clear">${I.check}<b>${{ needs: 'No faxes waiting', unread: 'Nothing unread', done: 'Nothing done yet', spam: 'No spam faxes' }[fxFilter] || 'No faxes'}</b></div>`;
  if (chips) $('fx-list').insertAdjacentHTML('afterbegin', chips);
  $('fx-list').querySelectorAll('.fx-chips button').forEach((b) => (b.onclick = () => { if (b.dataset.more) fxAllCats = !fxAllCats; else fxCat = b.dataset.c; renderFaxList(); }));
  $('fx-list').querySelectorAll('.trow-btn').forEach((b) => (b.onclick = () => openFax(b.dataset.id)));
  $('fx-list').querySelectorAll('.fx-again').forEach((b) => { const go = (e) => { e.stopPropagation(); e.preventDefault(); fxRetry(b.closest('.trow-btn').dataset.id, b); }; b.onclick = go; b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); }; });
}
let fxAllCats = false;
// Why a fax isn't here yet, in plain words (faxes.js says which step it stopped at).
const FX_MISS = { signin: 'Doximity asked to sign in again.', page: "Doximity's page didn't open.", button: "Doximity's page had no download button.", timeout: 'The download took too long.', type: "What came wasn't a PDF or TIF file.", gone: 'Doximity says this fax is no longer there.' };
const fxWhyNot = (f) => FX_MISS[f.dlWhy] || "It didn't download from Doximity.";
const fxRetrying = new Set();
async function fxRetry(id, b) {
  if (fxRetrying.has(id)) return; fxRetrying.add(id); if (b) { b.textContent = 'Trying…'; b.setAttribute('aria-disabled', 'true'); }
  const ok = await bg('Downloading a fax from Doximity', () => window.api.faxRetry(id).then((x) => (x ? { ok: true } : { error: "Couldn't download it" })), 'Downloaded').then((x) => !!(x && x.ok)).catch(() => false);
  fxRetrying.delete(id); await loadFaxes(); const f = fxData.find((x) => x.id === id) || {};
  toast(ok ? 'Downloaded' : `Still not downloaded. ${fxWhyNot(f)} You can open it in Doximity.`);
}
