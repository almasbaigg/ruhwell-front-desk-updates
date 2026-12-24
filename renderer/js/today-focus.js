/* Ruhwell Front Desk — Focus mode on Today (3.12.1, Almas, Dec 23).
   One switch at the top. On: every Today box (Calls, Messages, Faxes, Emails, Visits, RxNT Tasks, Checklist, Notes)
   is covered by its own big icon and one count, so only Next Up shows in full. Click a box to open just that one while
   you work on it. If more comes in under a cover, its count turns red; nothing opens by itself.
   Off again the next morning. Works over whatever Today draws (it never changes the lists themselves). */
const FOCUS_BOXES = [
  ['calls', '#today-lanes .ln-calls', 'Calls', (el) => el.querySelector('.ln-head em')],
  ['texts', '#today-lanes .ln-texts', 'Messages', (el) => el.querySelector('.ln-head em')],
  ['faxes', '#today-lanes .ln-faxes', 'Faxes', (el) => el.querySelector('.ln-head em')],
  ['emails', '#today-lanes .ln-emails', 'Emails', (el) => el.querySelector('.ln-head em')],
  ['visits', '#view-today .panel.yourday', 'visits left', (el) => el.querySelectorAll('#today-visits .pt-row:not(.past):not(.x)').length],
  ['rx', '#view-today .panel.rxpanel', 'RxNT Tasks', () => $('rxp-n')],
  ['checklist', '#view-today .panel.checklist', 'Checklist', () => $('cl-left')],
  ['notes', '#view-today .panel.notes', 'Notes', () => null],
];
let focusOn = recall('focus-day', '') === ymd(), focusOpen = new Set(), focusBase = {}, focusBusy = false;
const focusNum = (v) => { if (v == null) return null; if (typeof v === 'number') return v; const n = parseInt(String(v.textContent || '').replace(/\D/g, ''), 10); return isNaN(n) ? null : n; };

function applyFocus() {
  if (focusBusy) return; focusBusy = true;
  try {
    if (focusOn && recall('focus-day', '') !== ymd()) { focusOn = false; focusOpen.clear(); }   // a new day starts uncovered
    $('view-today').classList.toggle('focus-mode', focusOn);
    paintFocusSwitch();
    for (const [k, sel, label, countOf] of FOCUS_BOXES) {
      const el = document.querySelector(sel); if (!el) continue;
      const covered = focusOn && !focusOpen.has(k);
      let cv = el.querySelector(':scope > .fcover');
      if (!covered) { if (cv) cv.remove(); el.classList.remove('covered'); continue; }
      const n = focusNum(countOf(el)), ic = (el.querySelector('.ln-ic svg, .ph svg') || {}).outerHTML || '';
      if (!(k in focusBase) || (n != null && n < focusBase[k])) focusBase[k] = n || 0;
      const hot = n != null && n > focusBase[k];
      const sig = `${n}|${hot}`;
      el.classList.add('covered');
      if (cv && cv.dataset.sig === sig) continue;
      if (!cv) { cv = document.createElement('button'); cv.className = 'fcover'; cv.type = 'button'; cv.onclick = (e) => { e.stopPropagation(); focusOpen.add(k); applyFocus(); }; el.appendChild(cv); }
      cv.dataset.sig = sig; cv.classList.toggle('hot', hot);
      cv.title = `Open ${label}`;
      cv.innerHTML = `<span class="fc-ic">${ic}</span>${n != null ? `<b>${n}</b>` : ''}<span class="fc-l">${esc(label)}${hot ? ' · new' : ''}</span>`;
    }
  } finally { focusBusy = false; }
}
function paintFocusSwitch() {
  const b = $('today-focusmode'); if (!b) return;
  b.checked = focusOn;
  b.parentElement.title = focusOn ? 'Focus mode is on: boxes are covered. Click to show everything.' : 'Focus mode: cover every box except Next Up';
  const again = $('today-coverall'); if (again) again.classList.toggle('hidden', !(focusOn && focusOpen.size));
}
function setFocus(on) {
  focusOn = !!on; focusOpen.clear(); focusBase = {};
  remember('focus-day', focusOn ? ymd() : '');
  applyFocus();
  toast(!focusOn ? 'Focus mode off' : lookNew() ? 'Focus mode on' : 'Focus mode on. Click a box to open it.');
}
if ($('today-focusmode')) $('today-focusmode').onchange = (e) => setFocus(e.target.checked);
if ($('today-coverall')) $('today-coverall').onclick = () => { focusOpen.clear(); focusBase = {}; applyFocus(); };
// Today redraws its boxes often: cover them again after each redraw (only our own covers change here).
{
  let raf = 0; const mo = new MutationObserver(() => { if (focusBusy || raf) return; raf = requestAnimationFrame(() => { raf = 0; applyFocus(); }); });
  const root = $('view-today'); if (root) mo.observe(root, { childList: true, subtree: true });
  setInterval(applyFocus, 60000);   // the day changes at midnight
  applyFocus();
}
