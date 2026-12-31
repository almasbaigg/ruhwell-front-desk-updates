/* Faxes: received in Doximity, filed into the patient's RxNT chart.
   The app never guesses the patient: Maria picks one, sees that chart's name, DOB and chart number read
   fresh from RxNT, confirms, and only then is the fax uploaded (then checked in the chart). */
let fxFilter = fixFilter(recall('fx-filter', 'needs'), ['needs', 'all', 'done', 'spam']), fxData = [], fxOpen = null, fxUrl = null, fxSeq = 0, fxCat = '';
const FX_ORDER = ['Prior authorization', 'Pharmacy', 'Lab results', 'Records', 'Referral', 'Insurance', 'Other', 'Unreadable', 'Notice'];
const FX_CATS = ['Other', 'Consults', 'Lab Results', 'Imaging', 'Patient Chart', 'Insurance Scan', 'External CCR/CCD Documents', 'Advanced Directives', 'Patient Consent'];
const fxWhen = (iso, f) => { if (f && f.dateUnknown && f.sentAt) iso = f.sentAt; else if (f && f.dateUnknown) return 'date unavailable'; const d = new Date(iso); return isNaN(d) ? '' : `${dayLabel(iso)} · ${fmtTime(d)}`; };
// Sender: Doximity often shows only a city ("Bryan TX"); when the cover page says who sent it, show that instead.
const fxFrom = (f) => { const city = !f.from || /^[A-Z][a-z]+(?: [A-Z][a-z]+)* [A-Z]{2}$|^Doximity$/.test(f.from); return (city && f.senderName) || f.from || (f.number ? fmtPhone(digits(f.number)) || f.number : 'Unknown sender'); };
const dobText = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[2]}/${m[3]}/${m[1]}` : ''; };

const sugName = (x) => { const p = patients.find((q) => q.key === x.key); return p ? `${p.first || ''} ${String(p.last || '').slice(0, 1)}.`.trim() : 'a patient'; };
// Background sorting: draw the first pages of each new fax and have the app read them (OCR on this computer).
let fxSorting = false;
async function sortPending() {
  if (fxSorting || !window.pdfjsLib) return; fxSorting = true;
  try {
    const todo = (await window.api.faxList()).filter((f) => f.download === 'done' && (!f.ocrAt || (f.ocrV || 0) < 2));   // v2 also reads the patient named on the fax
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
    ? `<div class="empty-state"><h3>Doximity isn't signed in on this computer</h3><p>The app has its own Doximity sign-in. Sign in once and new faxes come in here by themselves.</p><button class="btn primary" id="fx-signin">Sign in to Doximity</button></div>`
    : `<div class="empty-state">${fxData.some((f) => f.status === 'new') ? I.printer : I.check}<h3>${fxData.some((f) => f.status === 'new') ? 'Select a fax' : 'No faxes waiting'}</h3><p>New faxes from Doximity show up here. Pick one to file it into a patient's chart.</p></div>`;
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
      <span class="mid"><b>${esc(fxFrom(f))}${f.status === 'new' && !f.readAt ? '<i class="dot-new"></i>' : ''}</b><span class="prev">${miss ? '<i class="fx-miss">Not downloaded · </i>' : ''}${f.category ? `<i class="fx-cat-tag c-${esc(f.category.toLowerCase().replace(/[^a-z]/g, ''))}">${esc(f.category)}</i>` : ''}${esc(f.dateUnknown ? day : day === 'Today' ? fmtTime(new Date(f.at)) : new Date(f.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}${f.pages && !miss ? ` · ${f.pages} page${f.pages > 1 ? 's' : ''}` : ''}</span>${(f.suggest || []).length && f.status === 'new' ? `<span class="fx-sug">Possibly ${esc(sugName(f.suggest[0]))}</span>` : ''}</span>${tag}</button>`;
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
// Fax preview: pages drawn by the bundled PDF viewer (pdf.js), straight from memory. Zoom and rotate.
// Everything the preview holds belongs to one fax (fxView.id). A file that arrives late, for a fax that is no longer open,
// is dropped, never stored: it could otherwise be printed or turned under another fax's name.
let fxView = { id: null, zoom: 'fit', rot: 0, doc: null, bytes: null }, fxPrinting = false;
function disposeFaxPreview(keepView) {
  if (fxView.lazy) fxView.lazy.disconnect();
  document.querySelectorAll('#fx-pages canvas').forEach((c) => c._free && c._free());
  if (fxView.doc) try { fxView.doc.destroy(); } catch {}
  fxView = { id: keepView ? fxView.id : null, zoom: keepView ? fxView.zoom : 'fit', rot: keepView ? fxView.rot : 0, doc: null, bytes: null };
}
// Leaving Faxes frees the open document (it's drawn again on return), unless something is still being done with it.
function leaveFaxes() {
  const sh = $('fx-sheet'); if (!fxOpen || fxPrinting || fxBusy.size || (sh && sh.classList.contains('open'))) return;
  ++fxSeq; disposeFaxPreview(true); fxShown = null; $('fx-pane').innerHTML = '<div class="fx-loading"><span class="spin"></span>Opening fax…</div>';
}
async function previewHTML(f) {
  const file = await window.api.faxPdf(f.id);
  if (fxUrl) { URL.revokeObjectURL(fxUrl); fxUrl = null; }
  if (!file) return { html: `<div class="fx-noprev">${f.download === 'failed' ? `This fax isn't on this computer yet. ${esc(fxWhyNot(f))}` : f.download === 'pending' ? 'Downloading from Doximity…' : "This fax couldn't be loaded."} <div class="row-gap">${f.download !== 'done' ? '<button class="btn small" id="fx-retry-dl">Retry download</button>' : ''}<button class="btn small" id="fx-dox">Open in Doximity</button></div></div>` };
  if (file.mime !== 'application/pdf') return { html: '<div class="fx-noprev">This fax came as a TIF image, which can\'t be previewed here. It can still be added to the chart. <button class="btn small" id="fx-dox">Open in Doximity</button></div>' };
  return { bytes: Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)), html: `<div class="fx-tools"><button class="icon-btn" id="fx-zo" title="Zoom out">−</button><span id="fx-zv">Fit</span><button class="btn small" id="fx-fit">Fit Width</button><button class="icon-btn" id="fx-zi" title="Zoom in">+</button><button class="icon-btn" id="fx-rot" title="Rotate">⟳</button><span class="muted small" id="fx-pg"></span></div><div class="fx-pages" id="fx-pages"><div class="fx-loading"><span class="spin"></span>Opening the fax…</div></div>` };
}
async function drawPages(seq) {
  const host = $('fx-pages'); if (!host || !window.pdfjsLib || !fxView.bytes || fxView.id !== fxOpen) return;
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
    const doc = fxView.doc && fxView.docFor === fxOpen ? fxView.doc : await pdfjsLib.getDocument({ data: fxView.bytes.slice(), isEvalSupported: false }).promise;
    if (seq !== fxSeq) { if (doc !== fxView.doc) try { doc.destroy(); } catch {} return; }
    fxView.doc = doc; fxView.docFor = fxOpen;
    if (fxView.lazy) fxView.lazy.disconnect();
    const lazy = fxView.lazy = new IntersectionObserver((es) => es.forEach((e) => { if (seq !== fxSeq) return; if (e.isIntersecting) e.target._draw(); else e.target._free(); }), { root: host.closest('.fx-pages') || host, rootMargin: '1600px 0px' });
    host.innerHTML = ''; $('fx-pg').textContent = `${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n); if (seq !== fxSeq) return;
      // Keep the page's own rotation (faxes are often stored turned), plus any turn Maria adds. Default: fit width.
      const rot = ((page.rotate || 0) + fxView.rot) % 360, base = page.getViewport({ scale: 1, rotation: rot });
      const fit = Math.max(0.3, (host.clientWidth - 48) / base.width), scale = fxView.zoom === 'fit' ? fit : fxView.zoom;
      if (n === 1) $('fx-zv').textContent = `${Math.round(scale * 100)}%`;
      const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1), rotation: rot });
      // Speed: every page gets its space at once, but only pages on (or near) screen are drawn; the rest as you scroll.
      // Pages far from the screen give their picture back (a page is about 10 MB on a Retina screen) and are drawn again when near.
      const c = document.createElement('canvas'); c.width = c.height = 1; c.style.width = `${vp.width / (window.devicePixelRatio || 1)}px`; c.style.height = `${vp.height / (window.devicePixelRatio || 1)}px`; c.className = 'fx-page-wait';
      c._draw = () => { if (c._task) return c._task.promise.catch(() => {}); c.width = vp.width; c.height = vp.height; const t = c._task = page.render({ canvasContext: c.getContext('2d'), viewport: vp }); return t.promise.then(() => { if (c._task === t) c.classList.remove('fx-page-wait'); }).catch(() => {}); };
      c._free = () => { if (!c._task) return; try { c._task.cancel(); } catch {} c._task = null; c.width = c.height = 1; c.classList.add('fx-page-wait'); };
      host.appendChild(c);
      if (n <= 2) { await c._draw(); if (seq !== fxSeq) return; }
      lazy.observe(c);
    }
  } catch (e) { if (seq === fxSeq) host.innerHTML = `<div class="fx-noprev">The preview couldn't draw this fax. <button class="btn small" id="fx-dox3">Open in Doximity</button></div>`; const b = $('fx-dox3'); if (b) b.onclick = () => window.api.faxOpen(fxOpen); }
}
async function openFax(id, keep) {
  const seq = ++fxSeq;   // only the latest open may draw (clicking quickly must never show another fax's controls)
  if (fxOpen !== id) disposeFaxPreview();   // each fax opens upright, fit to width
  fxOpen = id; renderFaxList();
  const f = fxData.find((x) => x.id === id); if (!f) return fxEmpty();
  // Opening a fax marks it read (with the time), like texts and emails.
  if (!f.readAt && !keep) { const was = f.readAt; f.readAt = new Date().toISOString(); window.api.faxRead(f.id, true).then((ok) => { if (ok === false) { f.readAt = was; renderFaxList(); toast("Couldn't save that this fax was read."); } }); renderFaxList(); filterCounts('fx-filter', { needs: fxData.filter((x) => x.status === 'new').length, unread: fxData.filter((x) => x.status === 'new' && !x.readAt).length }); }
  // The previous fax's controls go away at once while this one loads (Print or Save can never act on the wrong fax).
  if (!fxShown || fxShown.id !== id) $('fx-pane').innerHTML = '<div class="fx-loading"><span class="spin"></span>Opening fax…</div>';
  const prev = await previewHTML(f);
  if (seq !== fxSeq || fxOpen !== id) return;
  fxView.id = id; fxView.bytes = prev.bytes || null;   // only now: this fax is still the one that's open
  const done = f.status !== 'new';
  // Header: who sent it and when; one primary action (Add to chart), Done, and the rest under ⋯.
  // The patient picker opens as a side sheet over the document, so the fax gets the full width.
  const meta = [f.number, f.pages ? `${f.pages} page${f.pages > 1 ? 's' : ''}` : '', `received ${fxWhen(f.at, f)}`].filter(Boolean).join(' · ');
  const filedNote = f.status === 'filed' ? `<span class="fx-filed">${I.check}Filed to chart ${esc((f.filed || {}).chart || '')}</span>` : '';
  fxShown = { id: f.id, status: f.status, download: f.download }; const pane = ++fxPane;
  $('fx-pane').innerHTML = `
    <div class="fx-head"><div class="fx-title"><h2>${esc(fxFrom(f))}</h2><p class="muted small">${esc(meta)}</p>${fxTimes(f)}</div>
      <div class="row-gap">${filedNote}${done ? '' : `<button class="btn primary small" id="fx-add">Save to Chart</button><button class="btn small" id="fx-done" title="For faxes that don't belong in a chart (notices, confirmations)">${I.check}Done · No Chart Needed</button>`}${['pending', 'failed'].includes(f.download) ? '' : `<button class="btn small" id="fx-print" title="Print this fax (all pages)">${I.printer || I.fax || ''}Print</button>`}<div class="more-wrap"><button class="icon-btn row-more" id="fx-more" title="More">⋯</button><div class="more-menu hidden" id="fx-menu">
        <div class="mm-group">File</div>${!['pending', 'failed'].includes(f.download) ? `<button id="fx-save">Download PDF</button>` : ''}<button id="fx-dox2">Open in Doximity</button>
        ${done ? (f.status !== 'filed' ? '<div class="mm-group">Sort</div><button id="fx-back">Move Back to To Do</button>' : '') : `<div class="mm-group">Sort</div>${f.referral ? '' : '<button id="fx-ref-m">Mark as New Referral</button>'}<button id="fx-unread">Mark as Unread</button><div class="mm-group">Junk</div><button id="fx-spam" title="Ads and junk faxes; hidden from To Do">Move to Spam</button>`}</div></div></div></div>
    <div class="fx-body"><div class="fx-prev">${prev.html}</div>
      <aside class="fx-sheet" id="fx-sheet" inert><button class="icon-btn fx-sheet-x" id="fx-sheet-x" title="Close">${I.x}</button><div class="fx-side" id="fx-side"></div></aside></div>`;
  // Closed sheet is inert (no keyboard focus inside it); closing returns focus to Add to chart.
  let focusT = null;
  const sheet = (open) => { const sh = $('fx-sheet'); if (!sh) return; sh.classList.toggle('open', open); sh.inert = !open; clearTimeout(focusT);
    if (open) focusT = setTimeout(() => { if (sh.classList.contains('open') && $('fx-q')) $('fx-q').focus(); }, 260); else if ($('fx-add')) $('fx-add').focus(); };
  $('fx-sheet-x').onclick = () => sheet(false);
  if ($('fx-add')) $('fx-add').onclick = () => sheet(true);
  drawPages(seq);
  if ($('fx-zo')) { const cur = () => (fxView.zoom === 'fit' ? (parseInt($('fx-zv').textContent, 10) || 100) / 100 : fxView.zoom);
    $('fx-zo').onclick = () => { fxView.zoom = Math.max(0.4, cur() - 0.15); drawPages(++fxSeq); }; $('fx-zi').onclick = () => { fxView.zoom = Math.min(3, cur() + 0.15); drawPages(++fxSeq); }; $('fx-fit').onclick = () => { fxView.zoom = 'fit'; drawPages(++fxSeq); }; $('fx-rot').onclick = () => { fxView.rot = (fxView.rot + 90) % 360; drawPages(++fxSeq); }; }
  if ($('fx-retry-dl')) $('fx-retry-dl').onclick = () => { $('fx-retry-dl').disabled = true; fxRetry(f.id); };
  if ($('fx-print')) $('fx-print').onclick = () => printFax();
  if ($('fx-save')) $('fx-save').onclick = async () => { const r = await window.api.faxSave(f.id); if (r && r.ok) toast('Saved to ' + r.path.split(/[\\/]/).pop()); else if (r && r.error) toast("This fax isn't downloaded yet."); };
  const dox = () => window.api.faxOpen(f.id);
  if ($('fx-dox')) $('fx-dox').onclick = dox; $('fx-dox2').onclick = dox;
  // The list only changes once the mark is saved; Undo puts back exactly what it was.
  const mark = async (st, msg) => { const prev = f.status; if (!(await window.api.faxMark(f.id, st))) return toast("Couldn't save that. The fax stays where it was."); toast(msg, async () => { await window.api.faxMark(f.id, prev); loadFaxes(); }); fxOpen = null; loadFaxes(); };
  if ($('fx-done')) $('fx-done').onclick = () => mark('done', 'Done · no chart needed');
  if ($('fx-more')) $('fx-more').onclick = (e) => { e.stopPropagation(); $('fx-menu').classList.toggle('hidden'); };
  if ($('fx-unread')) $('fx-unread').onclick = async () => { const ok = await window.api.faxRead(f.id, false); if (ok === false) return toast("Couldn't mark it unread. It stays as it was."); f.readAt = null; fxOpen = null; toast('Marked unread'); loadFaxes(); };
  if ($('fx-ref-m')) $('fx-ref-m').onclick = async () => { await window.api.faxReferral(f.id, true); toast('Marked as a new referral'); fxData = await window.api.faxList(); openFax(f.id, true); };
  if ($('fx-spam')) $('fx-spam').onclick = () => mark('spam', 'Marked as spam');
  if ($('fx-back')) $('fx-back').onclick = async () => { await window.api.faxMark(f.id, 'new'); loadFaxes(); };
  if (done) return;
  pickPatientStep(f, pane);
  // A fax with a likely patient opens the sheet straight away (only when Maria opens it, not on a refresh).
  if ((f.suggest || []).length && !keep) sheet(true);
}
// Step 1: Maria picks the patient. Nothing is pre-selected or guessed.
function pickPatientStep(f, pane = fxPane) {
  const weekAgo = Date.now() - 7 * 864e5, weekOut = Date.now() + 7 * 864e5;
  // Patients seen in the last week or booked in the next week come first (from the schedule the app has read).
  const recent = (p) => [p.lastVisit, p.nextVisit].some((v) => { const t = v ? new Date(v).getTime() : 0; return t > weekAgo && t < weekOut; });
  const when = (p) => { const n = p.nextVisit && new Date(p.nextVisit) > Date.now() - 864e5 ? p.nextVisit : null; return n ? `next visit ${new Date(n).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : p.lastVisit ? `seen ${new Date(p.lastVisit).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''; };
  // Suggestions first: the patient the fax itself names (and the closest matches in your patient list), each
  // with how strong the match is; then a search over everyone.
  const fd = f.found || null, nn = (x) => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  const fdLast = fd && fd.name ? nn(fd.name.split(' ').pop()) : '', fdFirst = fd && fd.name ? nn(fd.name.split(' ')[0]) : '';
  const strength = (p) => { const dobOk = fd && fd.dob && String(p.dob || '').slice(0, 10) === fd.dob, nameOk = fdLast && nn(p.last) === fdLast && (!fdFirst || nn(p.first).startsWith(fdFirst.slice(0, 3)));
    return dobOk && nameOk ? 'strong' : nameOk ? 'name' : dobOk ? 'dob' : null; };
  const pool = new Map();
  (f.suggest || []).forEach((x) => { const p = patients.find((q) => q.key === x.key); if (p) pool.set(p.key, p); });
  if (fd) patients.filter((p) => strength(p)).forEach((p) => pool.set(p.key, p));
  const rank = { strong: 0, name: 1, dob: 2 };
  const fromOcr = (p) => { const w = ((f.suggest || []).find((x) => x.key === p.key) || {}).why || ''; return /name/.test(w) && /DOB/.test(w) ? 'strong' : /DOB/.test(w) ? 'dob' : 'name'; };
  const sug = [...pool.values()].map((p) => ({ p, s: strength(p) || fromOcr(p) })).sort((a, b) => rank[a.s] - rank[b.s]).slice(0, 4);
  const LBL = { strong: ['Name and DOB match', 'ok'], name: ['Name only · check DOB', 'soon'], dob: ['DOB only · check name', 'soon'] };
  const ref = f.referral || null;
  $('fx-side').innerHTML = `<h3 class="fx-q">Which patient is this for?</h3>
    ${fd ? `<div class="fx-found"><span class="eyebrow">From the fax</span><b>${esc(fd.name || 'Name not readable')}</b><span>${fd.dob ? 'DOB ' + esc(dobText(fd.dob)) : 'No DOB found'}</span></div>` : ''}
    ${sug.length ? `<div class="fx-sugs"><p class="sec-label">Suggestions</p>${sug.map((x) => `<button class="fx-pt sug s-${x.s}" data-k="${esc(x.p.key)}"><span class="fp-main"><b>${esc(fullName(x.p))}</b><span>DOB ${esc(dobText(x.p.dob) || '—')}</span></span><em class="match ${LBL[x.s][1]}">${LBL[x.s][0]}</em></button>`).join('')}</div>`
      : fd && fd.name && !ref ? `<div class="fx-nomatch"><b>No verified patient match</b><span>The name read from the fax may be wrong. Search by name or date of birth below. A new patient? ⋯ → Mark as New Referral.</span></div>`
      : fd && fd.name ? `<div class="fx-referral"><b>Marked as a new referral</b><span>Add the patient in RxNT; the app will tell you when the fax can be saved.</span>
        ${ref ? `<span class="ref-state">${ref.status === 'ready' ? 'Patient found in RxNT' : 'Marked as new referral · checking RxNT'}</span><div class="row-gap"><button class="btn small" id="fx-ref-check">Check RxNT Now</button><button class="link-btn" id="fx-ref-undo">Not a Referral</button></div>` : `<button class="btn primary small" id="fx-ref">Mark as New Referral</button>`}</div>` : ''}
    <p class="sec-label">Everyone</p>
    <label class="search-box"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="fx-q" placeholder="Type a name or date of birth" autocomplete="off"></label>
    <div class="fx-results" id="fx-results"></div>`;
  if ($('fx-ref')) $('fx-ref').onclick = async () => { await window.api.faxReferral(f.id, true); toast('Marked as a new referral. Add the patient in RxNT; the app will check.'); fxData = await window.api.faxList(); openFax(f.id, true); };
  if ($('fx-ref-undo')) $('fx-ref-undo').onclick = async () => { await window.api.faxReferral(f.id, false); fxData = await window.api.faxList(); openFax(f.id, true); };
  if ($('fx-ref-check')) $('fx-ref-check').onclick = async (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Checking…'; const r = await bg('Looking for a new patient in RxNT', () => window.api.faxReferralCheck(f.id), (x) => (x && x.found ? 'Found in RxNT' : 'Not in RxNT yet')); patients = await window.api.patients(); fxData = await window.api.faxList(); toast(r && r.ready ? 'Found in RxNT' : 'Not in RxNT yet'); openFax(f.id, true); };
  const draw = () => {
    const q = $('fx-q').value.trim().toLowerCase(), qd = q.replace(/[^\d]/g, '');
    let hits = patients.filter((p) => p.first || p.last);
    if (q) hits = hits.filter((p) => `${p.first || ''} ${p.last || ''}`.toLowerCase().includes(q) || `${p.last || ''}, ${p.first || ''}`.toLowerCase().includes(q) || (qd.length >= 4 && dobText(p.dob).replace(/\D/g, '').includes(qd)));
    else hits = hits.filter(recent);
    hits = hits.sort((a, b) => (recent(b) - recent(a)) || String(a.last).localeCompare(String(b.last))).slice(0, 40);
    $('fx-results').innerHTML = (q || !hits.length ? '' : '<p class="muted small">This week\'s patients. Type to search everyone.</p>') + (hits.map((p) => `<button class="fx-pt" data-k="${esc(p.key)}"><b>${esc(fullName(p))}</b><span>DOB ${esc(dobText(p.dob) || '—')}${when(p) ? ` · ${esc(when(p))}` : ''}</span></button>`).join('') || `<p class="muted small">${q ? 'No matches. Try the last name or the date of birth (MM/DD/YYYY).' : 'No visits this week yet. Type a name or date of birth to search everyone.'}</p>`);
    $('fx-results').querySelectorAll('.fx-pt').forEach((b) => (b.onclick = () => confirmStep(f, patients.find((p) => p.key === b.dataset.k), pane)));
  };
  $('fx-side').querySelectorAll('.fx-sugs .fx-pt').forEach((b) => (b.onclick = () => confirmStep(f, patients.find((p) => p.key === b.dataset.k), pane)));
  $('fx-q').oninput = draw; draw();
}
// Step 2: read that patient's chart fresh from RxNT and show it next to the fax. She must confirm.
async function confirmStep(f, p, pane = fxPane) {
  if (!p) return;
  // Only the fax still on screen (same pane) may be touched by a late answer from RxNT.
  const live = () => fxOpen === f.id && fxPane === pane;
  if (!live()) return;
  $('fx-side').innerHTML = `<div class="fx-loading"><span class="spin"></span>Opening ${esc(fullName(p))}'s chart in RxNT…</div>`;
  const r = await window.api.faxFindChart(p.key, f.id);
  if (!live()) return;
  if (!r || !r.patient) {
    const why = { signin: 'RxNT needs you to sign in (Settings → Connections).', several: 'RxNT has more than one chart that matches. Open RxNT to add this fax.', notfound: "Couldn't find this patient's chart in RxNT.", mismatch: "The chart RxNT opened didn't match this patient (name, date of birth or chart number), so nothing will be added." }[(r || {}).error] || "Couldn't open the chart in RxNT.";
    $('fx-side').innerHTML = `<div class="fx-warn">${esc(why)}</div><div class="row-gap"><button class="btn" id="fx-again">Pick a different patient</button></div>`;
    $('fx-again').onclick = () => pickPatientStep(f, pane); return;
  }
  const c = r.patient;
  $('fx-side').innerHTML = `<h3 class="fx-q">Is this the right patient?</h3>
    <div class="fx-chart"><p class="muted small">From RxNT, just now</p><b>${esc(`${c.last}, ${c.first}`)}</b><span>DOB <strong>${esc(c.dobText || dobText(c.dob))}</strong></span><span>Chart # <strong>${esc(c.chart || '—')}</strong></span></div>
    <label class="fx-cat">Save as <select id="fx-cat">${FX_CATS.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label class="fx-field">Title<input id="fx-title" maxlength="120" placeholder="Title in RxNT"></label>
    <label class="fx-field">Description<textarea id="fx-desc" rows="2" maxlength="250" placeholder="Description in RxNT"></textarea></label>
    <label class="check fx-ack"><input type="checkbox" id="fx-ack"><span></span>I checked the name and date of birth on the fax</label>
    <div class="row-gap"><button class="btn" id="fx-no">No, pick again</button><button class="btn primary" id="fx-yes" disabled>${I.check}Yes, add to this chart</button></div>`;
  if (!c.chart) { $('fx-ack').closest('label').insertAdjacentHTML('beforebegin', '<div class="fx-warn">RxNT didn\'t return a chart number. Open the chart in RxNT to check it; this fax can\'t be filed from here until it does.</div>'); $('fx-ack').disabled = true; }
  window.api.faxTitleFor(f.id).then((t) => { if (!t || !live()) return; if (!$('fx-title').value) $('fx-title').value = t.title; if (!$('fx-desc').value) $('fx-desc').value = t.description; }).catch(() => {});
  $('fx-ack').onchange = (e) => { $('fx-yes').disabled = !e.target.checked || !c.chart; };
  $('fx-no').onclick = () => pickPatientStep(f, pane);
  $('fx-yes').onclick = async () => {
    const cat = $('fx-cat').value, title = $('fx-title').value.trim(), description = $('fx-desc').value.trim(), who = `${c.first} ${c.last}`;
    // Filing runs in the background: the sheet closes and Maria keeps working. Progress shows in the corner
    // (Activity); the result comes back as a pop-up and in the list.
    const job = jobStart('fax', `Filing fax to ${who}'s chart`, () => { go('faxes'); openFax(f.id); });
    fxBusy.add(f.id);
    // The button turns into the progress bar (3.14.1): each step RxNT really reached. Everything else on the sheet is locked.
    const bar = progressButton($('fx-yes'), 'Starting…');
    ['fx-no', 'fx-cat', 'fx-title', 'fx-desc', 'fx-ack'].forEach((x) => { if ($(x)) $(x).disabled = true; });
    $('fx-yes').closest('.row-gap').insertAdjacentHTML('afterend', '<p class="muted small">You can keep working. You\'ll get a pop-up when it\'s done.</p>');
    const stepOff = (d) => { if (d && d.id === f.id) { jobStep(job, d.step); bar.set(FX_STEPS[d.step], `${d.step}…`); } };
    fxStepWatch.add(stepOff);
    let res = await window.api.faxFile({ id: f.id, internalId: c.internalId, chart: c.chart, category: cat, confirmed: true, title, description }).catch(() => ({ error: 'uncertain' }));   // a lost reply is never treated as "nothing happened"
    fxStepWatch.delete(stepOff);
    if (res && res.ok && live() && bar.here()) { bar.done(res.already ? 'Already in the chart' : 'Saved to the chart'); await new Promise((r) => setTimeout(r, 1100)); }   // only after RxNT showed it in the chart
    fxBusy.delete(f.id);
    if (res && res.ok) { jobEnd(job, 'ok', res.already ? 'Already in the chart (not uploaded again)' : "Filed and checked it's in the chart"); toast(`Fax saved to the chart · ${fmtTime(new Date())}`, null, 'ok'); loadFaxes(); return; }
    const reopen = () => { go('faxes'); openFax(f.id).then(() => { $('fx-add') && $('fx-add').click(); }); };
    if (res && res.error === 'notfound-after') { jobEnd(job, 'needs', res.unknownPrecheck ? "Couldn't check whether it's already in the chart. Look in RxNT first." : "An earlier try isn't in the chart. Look in RxNT first.", ['Open', reopen]); if (!live()) return; }
    else if (!live()) { jobEnd(job, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.", ['Open', reopen]); return; }
    else jobEnd(job, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.", ['Open', reopen]);
    if (!(res && res.ok) && !(res && res.error === 'notfound-after')) toast(res && res.error === 'uncertain' ? "Fax: not sure it saved. Check the chart before trying again." : `Fax not saved: ${FX_WHY[(res || {}).error] || 'nothing was added'}`, null, 'bad');
    if (res && res.error === 'notfound-after') {   // an earlier try didn't show up in the chart: ask before uploading again
      const again = await new Promise((done) => { $('fx-side').innerHTML = `<div class="fx-warn">${res.unknownPrecheck ? "RxNT didn't let the app check whether this fax is already in the chart (maybe filed from the other computer)" : `An earlier try didn't show up in this chart${res.waitMin ? ` yet. RxNT can be slow, so uploading again is possible in ${res.waitMin} min` : ''}`}. Look in RxNT first. Upload it again only if it's really not there.</div><div class="row-gap"><button class="btn" id="fx-look">Open in RxNT</button><button class="btn" id="fx-cancel">Cancel</button><button class="btn primary" id="fx-again2">It's not there. Upload again</button></div>`; $('fx-look').onclick = () => window.api.openRxnt('todo'); $('fx-cancel').onclick = () => done(false); $('fx-again2').onclick = () => done(true); });
      if (!again || !live()) return live() && openFax(f.id);
      const job2 = jobStart('fax', `Filing fax to ${who}'s chart (again)`, () => { go('faxes'); openFax(f.id); });
      $('fx-side').innerHTML = `<div class="fx-loading"><span class="spin"></span>Adding the fax, then checking it's there…</div>`;
      res = await window.api.faxFile({ id: f.id, internalId: c.internalId, chart: c.chart, category: cat, confirmed: true, again: true, title, description }).catch(() => ({ error: 'uncertain' }));
      if (res && res.ok) { jobEnd(job2, 'ok', "Filed and checked it's in the chart"); toast(`Fax saved to the chart · ${fmtTime(new Date())}`, null, 'ok'); loadFaxes(); return; }
      jobEnd(job2, res && res.error === 'uncertain' ? 'uncertain' : 'failed', FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.");
      if (!live()) return;
    }
    const why = FX_WHY[(res || {}).error] || "Didn't upload. Nothing was added.";
    $('fx-side').innerHTML = `<div class="fx-warn">${esc(why)}</div><div class="row-gap"><button class="btn" id="fx-retry">Try Again</button><button class="btn" id="fx-rx">Open in RxNT</button></div>`;
    $('fx-retry').textContent = (res || {}).error === 'uncertain' ? 'Check the chart' : 'Try Again';
    $('fx-retry').onclick = () => confirmStep(f, p, pane);   // after an uncertain result the next confirm only checks the chart (main.js)
    $('fx-rx').onclick = () => window.api.openRxnt('todo');
  };
}
const FX_STEPS = { 'Opening the chart': .2, 'Attaching the fax': .45, 'Saving in RxNT': .7, "Checking it's in the chart": .9 };
const FX_WHY = { signin: 'RxNT needs you to sign in.', uncertain: "RxNT didn't confirm it yet. Pressing the button again will only check the chart, not upload a second copy.", chart: 'RxNT opened a different chart, so nothing was uploaded.', already: 'This fax is already filed.', 'previous-chart': "An earlier try for this fax went to a different chart and isn't confirmed yet. Check that chart in RxNT first.", busy: 'Another fax is being filed. Try again in a moment.', confirm: 'Please pick the patient and confirm again.', nochart: "RxNT didn't return a chart number, so nothing was filed.", notready: "RxNT's form didn't take the file, so nothing was saved." };
const fxBusy = new Set(), fxStepWatch = new Set();
window.api.onFaxStep((d) => fxStepWatch.forEach((fn) => fn(d)));
document.querySelectorAll('#fx-filter button').forEach((x) => x.classList.toggle('on', x.dataset.f === fxFilter));
document.querySelectorAll('#fx-filter button').forEach((b) => (b.onclick = () => { fxFilter = b.dataset.f; remember('fx-filter', fxFilter); document.querySelectorAll('#fx-filter button').forEach((x) => x.classList.toggle('on', x === b)); fxOpen = null; renderFaxList(); fxEmpty(); }));
$('fx-refresh').onclick = async () => { await syncEverything(['faxes']); loadFaxes(); };
window.api.onFaxes(() => { if (view === 'faxes') loadFaxes(); sortPending(); });
setTimeout(sortPending, 8000);

// Print: the pages already drawn in the preview, one per sheet, through the normal print window.
// Print: every page, drawn fresh from this fax's file (not whatever the preview has mounted), and the page count is
// checked before the print window opens.
async function printFax() {
  const id = fxOpen, f = fxData.find((x) => x.id === id);
  if (!f || !fxShown || fxShown.id !== id) { toast('The fax is still loading. Try again in a moment.', null, 'bad'); return; }
  let srcs = []; fxPrinting = true;
  try {
    if (window.pdfjsLib && fxView.bytes && fxView.id === id) {
      const doc = fxView.doc && fxView.docFor === id ? fxView.doc : await pdfjsLib.getDocument({ data: fxView.bytes.slice(), isEvalSupported: false }).promise;
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), rot = ((page.rotate || 0) + fxView.rot) % 360, vp = page.getViewport({ scale: 2, rotation: rot });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; srcs.push(c.toDataURL('image/png'));
        if (fxOpen !== id) return;
      }
      if (srcs.length !== doc.numPages) throw new Error('pages');
    } else {
      const imgs = [...document.querySelectorAll('#fx-pane .fx-prev img')];
      await Promise.all(imgs.map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
      srcs = imgs.map((im) => im.src).filter(Boolean);
    }
  } catch { srcs = []; } finally { fxPrinting = false; }
  if (!srcs.length) { toast("Couldn't prepare the fax for printing. Try again.", null, 'bad'); return; }
  let box = document.getElementById('print-only'); if (!box) { box = document.createElement('div'); box.id = 'print-only'; document.body.appendChild(box); }
  box.innerHTML = srcs.map((u) => `<div class="pp"><img src="${u}" alt=""></div>`).join('');
  await Promise.all([...box.querySelectorAll('img')].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
  document.body.classList.add('printing');
  try { window.print(); } finally { setTimeout(() => { document.body.classList.remove('printing'); box.innerHTML = ''; }, 500); }
}
