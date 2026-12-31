/* Faxes: printing. */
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
