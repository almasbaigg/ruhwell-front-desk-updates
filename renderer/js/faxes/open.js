/* Faxes: the open fax (header, buttons, side sheet) and the screen's own buttons. Loaded last. */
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
document.querySelectorAll('#fx-filter button').forEach((x) => x.classList.toggle('on', x.dataset.f === fxFilter));
document.querySelectorAll('#fx-filter button').forEach((b) => (b.onclick = () => { fxFilter = b.dataset.f; remember('fx-filter', fxFilter); document.querySelectorAll('#fx-filter button').forEach((x) => x.classList.toggle('on', x === b)); fxOpen = null; renderFaxList(); fxEmpty(); }));
$('fx-refresh').onclick = async () => { await syncEverything(['faxes']); loadFaxes(); };
window.api.onFaxes(() => { if (view === 'faxes') loadFaxes(); sortPending(); });
setTimeout(sortPending, 8000);
