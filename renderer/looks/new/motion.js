/* NEW LOOK · motion helpers (the movements themselves are in motion.css). The box you click grows into its page and folds
   back again; a click is never made to wait: one that comes during a move ends that move at once. */
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
let moving = null;
function shelfMove(fn, from) {
  if (moving) { try { moving.skipTransition(); } catch {} moving = null; }
  if (!document.startViewTransition || document.hidden || calmMotion.matches) return fn();
  let ran = false; const run = () => { if (ran) return; ran = true; fn(); };
  if (from) from.classList.add('vt-opener');
  let t; try { t = document.startViewTransition(() => { if (from) from.classList.remove('vt-opener'); run(); const to = document.querySelector('.shelf-tab.on, .shelf-box.back'); if (from && to) to.classList.add('vt-opener'); }); } catch { if (from) from.classList.remove('vt-opener'); return run(); }
  moving = t;
  t.updateCallbackDone.catch(() => {}).finally(run); t.ready.catch(() => {});
  t.finished.catch(() => {}).finally(() => { document.querySelectorAll('.vt-opener').forEach((x) => x.classList.remove('vt-opener')); if (moving === t) moving = null; });
}
// Restarts a one-time movement (a class from motion.css) and takes the class off when it's over.
function shelfPlay(el, cls, ms = 700) { if (!el || calmMotion.matches) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); clearTimeout(el['t_' + cls]); el['t_' + cls] = setTimeout(() => el.classList.remove(cls), ms); }
// The quiet life on the shelf (leaves, steam, clouds, the cat) rests when nobody sees it or the battery is low.
let lowPower = false;
function shelfRest() { document.documentElement.classList.toggle('shelf-rest', document.hidden || lowPower); }
document.addEventListener('visibilitychange', shelfRest);
if (navigator.getBattery) navigator.getBattery().then((b) => { const f = () => { lowPower = !b.charging && b.level <= .3; shelfRest(); }; f(); b.addEventListener('chargingchange', f); b.addEventListener('levelchange', f); }).catch(() => {});
// The browser gives a click made during a move to the page as a whole, not to what's under the mouse. So: pressing the
// mouse ends the move at once, and that click is handed on, but only to the app's own tabs and to text boxes. A button that
// does something (Send, Delete, Done, Save to Chart, a checkbox) is never pressed for her: it takes a real click.
let pressed = null;
document.addEventListener('pointerdown', (e) => { pressed = null; if (!moving || e.button) return; try { moving.skipTransition(); } catch {} pressed = { x: e.clientX, y: e.clientY, at: Date.now() }; }, true);
document.addEventListener('click', (e) => {
  const p = pressed; pressed = null;
  if (!p || !e.isTrusted || e.target !== document.documentElement || Date.now() - p.at > 800 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) return;
  requestAnimationFrame(() => { const el = document.elementFromPoint(p.x, p.y); if (!el || el === document.documentElement) return; const f = el.closest('textarea, input:not([type=checkbox], [type=radio], [type=file], [type=button], [type=submit])'); if (f) return f.focus();
    const safe = el.closest('.nav, .shelf-tab, .shelf-box, .sh-back'); if (safe) safe.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: p.x, clientY: p.y })); });
}, true);
/* Lists that live (3.15): when a row is finished it folds away and the others close up; when one arrives it eases in with a
   warm glow that fades. Worked out from what the list shows before and after, so no screen has to ask for it, and nothing
   folds until the app has really taken the row off. The folding row is only a picture: it can't be clicked. */
(() => {
  const ROW = '.trow-btn, .em-row, .call-row, .rx-row', keyOf = (el) => el.dataset.id || el.dataset.p || el.dataset.phone || el.dataset.title || '';
  let switched = 0; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.seg-toggle, .cat-chip, .fx-chips, .shelf-tab, .nav')) switched = Date.now(); }, true);
  document.addEventListener('input', () => { switched = Date.now(); }, true);   // searching isn't finishing
  for (const id of ['tx-list', 'pm-list', 'em-list', 'fx-list', 'ca-due', 'ca-list', 'rx-groups']) {
    const h = document.getElementById(id); if (!h) continue; let was = null;
    const read = () => [...h.querySelectorAll(ROW)].filter((r) => !r.classList.contains('row-ghost')).map((el) => ({ el, key: keyOf(el), h: 0 }));
    // Heights are only read when a fold could need them, together, once per frame.
    let due = 0; const size = () => { if (due) return; due = requestAnimationFrame(() => { due = 0; if (!was || calmMotion.matches || document.hidden || was.length > 150 || !h.offsetParent) return; for (const r of was) r.h = r.el.offsetHeight; }); };
    new MutationObserver((ms) => {
      if (ms.every((m) => [...m.addedNodes, ...m.removedNodes].every((n) => n.classList && n.classList.contains('row-ghost')))) return;
      const now = read(), old = was; was = now; size();
      if (!old || !old.length || calmMotion.matches || document.hidden || now.length > 150 || Date.now() - switched < 900 || !h.offsetParent) return;
      const nk = new Set(now.map((r) => r.key)), ok = new Set(old.map((r) => r.key)), gone = old.filter((r) => r.key && !nk.has(r.key)), fresh = now.filter((r) => r.key && !ok.has(r.key));
      if (gone.length && gone.length <= 2 && !fresh.length) for (const g of gone) {
        const i = old.indexOf(g), next = old.slice(i + 1).map((x) => now.find((n) => n.key === x.key)).find(Boolean), prev = old.slice(0, i).reverse().map((x) => now.find((n) => n.key === x.key)).find(Boolean);
        const at = next ? next.el : prev ? prev.el.nextSibling : null, host = next ? next.el.parentNode : prev ? prev.el.parentNode : null; if (!host || !g.h) continue;
        const c = g.el.cloneNode(true); c.classList.add('row-ghost', 'fold-away'); c.setAttribute('aria-hidden', 'true'); c.inert = true; c.removeAttribute('id'); c.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); for (const a of ['data-id', 'data-p', 'data-phone', 'data-title', 'data-key']) c.removeAttribute(a);
        c.style.setProperty('--h', g.h + 'px'); host.insertBefore(c, at); setTimeout(() => c.remove(), 310);
      }
      if (fresh.length && fresh.length <= 2 && ok.size) for (const f of fresh) { f.el.classList.add('just-in'); setTimeout(() => f.el.classList.remove('just-in'), 2200); }
    }).observe(h, { childList: true, subtree: id === 'rx-groups' || id === 'ca-due' || id === 'ca-list' });
  }
})();
/* A list that goes from rows to "nothing found" (or back) softens instead of blinking. Only on that change, not on every letter. */
for (const id of ['tx-list', 'pm-list', 'em-list', 'fx-list', 'p-list', 'ca-list']) { const h = document.getElementById(id); if (!h) continue; let was = null;
  new MutationObserver(() => { const any = !!h.querySelector('.trow-btn, .em-row, .prow, .call-row'); if (was !== null && any !== was && !h.classList.contains('swap-in') && !document.hidden) shelfPlay(h, 'soften', 260); was = any; }).observe(h, { childList: true }); }
/* Puts a size back smoothly (the panel lines, on a double click or Reset): from → to, at the app's own --move speed. */
function shelfTween(from, to, put, done) {
  if (calmMotion.matches || document.hidden || Math.abs(from - to) < 2) return done(); const ms = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--move')) * 1000 || 240, t0 = performance.now(); let stop = false;
  const tick = (t) => { if (stop) return; const p = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - Math.pow(1 - p, 3); if (p >= 1) return done(); put(from + (to - from) * e); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return () => { stop = true; };
}
