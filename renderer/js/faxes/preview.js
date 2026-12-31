/* Faxes: the page viewer. Everything it holds belongs to one fax, and is let go when that fax is left. Never files anything. */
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
