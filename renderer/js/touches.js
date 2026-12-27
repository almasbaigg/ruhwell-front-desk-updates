/* Small touches (3.14.1, Almas, Dec 26). What they do is here; how they move is in styles/motion.css, how they look in
   styles/theme/base.css, their sizes in styles/components.css. They work in both looks.
   1. A switch stretches a little as it slides.             4. A button turns into its own progress bar.
   2. Hold a button to confirm (delete, send at odd hours). 5. A menu grows from the button that opened it.
   3. Grey placeholders hand over to the real rows. */
const touchCalm = matchMedia('(prefers-reduced-motion: reduce)');
const oneShot = (el, cls, ms) => { if (!el || touchCalm.matches) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); clearTimeout(el['_' + cls]); el['_' + cls] = setTimeout(() => el.classList.remove(cls), ms); };

/* 1 */
document.addEventListener('change', (e) => { const s = e.target.closest && e.target.matches('input[type=checkbox]') && e.target.closest('.switch'); if (s) oneShot(s, 'squash', 300); });

/* 2. fn runs once, only after the button (or Space / Enter) was held for the whole time. Letting go, moving off it or
   leaving the window stops it. A screen reader's press can't be held, so it asks in a window instead. */
const HOLD_MS = 900;
function holdConfirm(b, fn, { ask = 'Are you sure?', ok = 'Yes', danger = false, did = '' } = {}) {
  if (!b) return;
  let t = null, fired = false, byKey = false;
  b.classList.add('hold'); b.title = 'Press and hold';
  const stop = () => { clearTimeout(t); t = null; byKey = false; b.classList.remove('holding'); };
  const start = () => { if (t || fired || b.disabled) return; b.classList.add('holding'); t = setTimeout(() => { stop(); go(); }, HOLD_MS); };
  const go = () => { if (fired || b.disabled || !b.isConnected) return; fired = true; setTimeout(() => { fired = false; }, 1200);
    if (typeof FB !== 'undefined') { FB.btn = b; FB.at = Date.now(); FB.label = did || ok; }   // the button shows the result, as after a click
    fn(); };
  b.addEventListener('pointerdown', (e) => { if (e.button === 0) start(); });
  for (const x of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(x, stop);
  addEventListener('blur', stop);
  b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { byKey = true; start(); } } });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (byKey) stop(); } });
  b.onclick = async (e) => {
    if (fired) return;
    if (e.detail === 0) { if (await askConfirm(ask, { ok, danger })) go(); return; }
    oneShot(b, 'hold-hint', 500);   // a quick click: a small nudge shows it wants holding
  };
}

/* 3. The placeholder rows, and the soft hand-over when real content takes their place. */
const skeletonRows = (n = 4) => '<div class="sk-row" aria-hidden="true"><div class="sk circle"></div><div><div class="sk l1"></div><div class="sk l2"></div></div><div class="sk btn"></div></div>'.repeat(n);
(() => {
  const hosts = ['visit-list', 'today-lanes', 'tx-list', 'ca-list', 'em-list', 'fx-list', 'rx-groups', 'p-list', 'pm-list', 'hi-list'].map((id) => document.getElementById(id)).filter(Boolean);
  const isSk = (n) => n.nodeType === 1 && (n.matches('.sk-row') || !!n.querySelector('.sk-row'));
  for (const h of hosts) {
    if (!h.children.length && !['visit-list', 'today-lanes'].includes(h.id)) h.innerHTML = skeletonRows(h.id === 'rx-groups' ? 3 : 5);   // first opening: rows to come, not an empty page
    new MutationObserver((ms) => { if (ms.some((m) => [...m.removedNodes].some(isSk)) && h.children.length && !h.querySelector('.sk-row')) oneShot(h, 'handoff', 420); }).observe(h, { childList: true });
  }
})();

/* 4. set(0–1, words): how far it really is. done() only after the sender or RxNT confirmed it. */
function progressButton(b, words) {
  if (typeof FB !== 'undefined' && FB.btn === b) FB.btn = null;   // this button reports for itself
  const w = b.offsetWidth; b.disabled = true; b.classList.add('prog'); b.style.minWidth = w + 'px'; b.setAttribute('aria-busy', 'true');
  b.innerHTML = '<i class="prog-fill"></i><span class="prog-l" role="status"></span>';
  const put = (f, t) => { if (f != null) b.style.setProperty('--done', Math.max(0, Math.min(1, f))); if (t) b.querySelector('.prog-l').textContent = t; };
  put(0, words);
  return { set: put, here: () => b.isConnected && b.getClientRects().length > 0,
    done: (t) => { put(1, t); b.classList.add('prog-ok'); b.removeAttribute('aria-busy'); } };
}

/* 5. Where the last press was is where the next menu grows from. */
(() => {
  let from = null;
  document.addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest('button, .btn, input, [data-f]'); if (b && !b.closest('.popover, .more-menu, .later-pop')) { const r = b.getBoundingClientRect(); from = { x: r.left + r.width / 2, y: r.top + r.height / 2, at: Date.now() }; } }, true);
  const aim = (m) => {
    if (!m.classList || m.classList.contains('hidden')) return;
    const r = m.getBoundingClientRect(), near = from && Date.now() - from.at < 1500; if (!r.width) return;
    const x = near ? Math.max(0, Math.min(100, (from.x - r.left) / r.width * 100)) : 100, y = near && from.y > r.top + r.height / 2 ? 100 : 0;
    const v = `${Math.round(x)}% ${y}%`; if (m.style.getPropertyValue('--from') !== v) m.style.setProperty('--from', v);
  };
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'attributes') { if (m.target.matches('.popover, .more-menu')) aim(m.target); } else m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.matches('.later-pop')) requestAnimationFrame(() => aim(n)); }); } })
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
})();
