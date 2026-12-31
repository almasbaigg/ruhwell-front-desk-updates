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
