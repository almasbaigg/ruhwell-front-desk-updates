/* ---------- Panel widths (Almas, Dec 31) ----------
   Drag the line beside the right panel, or the one between a list and the open item. Kept on this computer; a double click on a
   line (or Settings → App → Panel Widths) puts it back. The list keeps its share of the page, so it still fits when the window
   changes size. Arrow keys move a line too. Looks and movement: looks/new. */
const RZ = { pad: { css: '--pad-user', min: 230, max: () => Math.min(520, innerWidth * .36) }, list: { css: '--list-user', min: 260 } };
const rzRead = (k) => { const v = parseFloat((() => { try { return localStorage.getItem('rfd-w-' + k); } catch { return ''; } })()); return v > 0 ? v : 0; };
const rzClamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(Math.max(lo, hi), v)));
function rzApply() {
  const S = document.documentElement.style, p = rzRead('pad'), l = rzRead('list');
  if (p) S.setProperty('--pad-user', rzClamp(p, RZ.pad.min, RZ.pad.max()) + 'px'); else S.removeProperty('--pad-user');
  if (l) S.setProperty('--list-user', Math.min(65, Math.max(20, l)).toFixed(2) + '%'); else S.removeProperty('--list-user');
}
const rzKeep = (k, v) => { try { if (v) localStorage.setItem('rfd-w-' + k, String(v)); else localStorage.removeItem('rfd-w-' + k); } catch {} rzApply(); rzLabel(); };
function rzLabel() { const el = document.getElementById('w-line'), on = rzRead('pad') || rzRead('list'); if (el) el.textContent = on ? 'Your own widths. Double-click a line to reset just that one.' : 'Standard. Drag the line beside a panel to change it.'; const b = document.getElementById('w-reset'); if (b) b.disabled = !on; }
let rzStop = {};   // a reset glides back; taking hold of the line again stops it
function rzReset(kind) {
  if (typeof shelfTween !== 'function') return rzKeep(kind, 0);
  const S = document.documentElement.style, V = RZ[kind].css, pad = document.getElementById('sidepad'), sp = [...document.querySelectorAll('.split')].find((x) => x.offsetWidth), pane = sp && sp.querySelector('.list-pane');
  const size = () => (kind === 'pad' ? (pad && pad.offsetWidth) || 0 : pane && sp ? pane.offsetWidth / sp.offsetWidth * 100 : 0);
  if (rzStop[kind]) rzStop[kind](); const from = size(), old = S.getPropertyValue(V); rzKeep(kind, 0); const to = size();
  if (!from || !to || !old) return; const unit = kind === 'pad' ? 'px' : '%'; S.setProperty(V, from + unit);
  rzStop[kind] = shelfTween(from, to, (v) => S.setProperty(V, v.toFixed(2) + unit), () => { rzStop[kind] = null; if (!rzRead(kind)) S.removeProperty(V); });
}
function resetWidths() { rzReset('pad'); rzReset('list'); }
function rzLine(kind, host) {
  const h = document.createElement('div'); h.className = 'rz rz-' + kind; h.tabIndex = 0; h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical'); h.setAttribute('aria-label', kind === 'pad' ? 'Width of the checklist and notes' : 'Width of the list'); h.title = 'Drag to resize · double-click to reset';
  // Where the middle of the line is → the width that gives (the list ends 8 before it: half the gap).
  const put = (x) => { if (kind === 'pad') return rzKeep('pad', rzClamp(innerWidth - x, RZ.pad.min, RZ.pad.max()));
    const r = host.getBoundingClientRect(); rzKeep('list', rzClamp(x - 8 - r.left, RZ.list.min, r.width - 340) / r.width * 100); };
  let id = null, next = null, from = 0, moved = false, off = 0;
  h.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); if (rzStop[kind]) { rzStop[kind](); rzStop[kind] = null; rzApply(); } id = e.pointerId; from = e.clientX; { const b = h.getBoundingClientRect(); off = from - (b.left + b.width / 2); } moved = false; h.setPointerCapture(id); h.classList.add('on'); document.documentElement.classList.add('rz-now'); });
  h.addEventListener('pointermove', (e) => { if (id === null) return; if (!moved && Math.abs(e.clientX - from) < 3) return; moved = true; const x = e.clientX - off; if (next === null) requestAnimationFrame(() => { const v = next; next = null; if (id !== null) put(v); }); next = x; });
  const end = (e) => { if (id === null) return; if (moved && e.type === 'pointerup') put(e.clientX - off); id = null; h.classList.remove('on'); document.documentElement.classList.remove('rz-now'); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end); h.addEventListener('lostpointercapture', end);
  h.addEventListener('dblclick', () => rzReset(kind));
  h.addEventListener('keydown', (e) => { const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (d) { e.preventDefault(); const r = h.getBoundingClientRect(); put(r.left + r.width / 2 + d); } else if (e.key === 'Home') { e.preventDefault(); rzReset(kind); } });
  host.append(h);
}
{ rzApply(); addEventListener('resize', rzApply);
  const pad = document.getElementById('sidepad'); if (pad) rzLine('pad', pad);
  document.querySelectorAll('.split.comms, #view-patients .split').forEach((s) => rzLine('list', s));
  const b = document.getElementById('w-reset'); if (b) b.onclick = () => { resetWidths(); toast('Panel widths are back to standard'); }; rzLabel(); }
