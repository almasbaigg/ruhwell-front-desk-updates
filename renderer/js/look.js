/* The app's look: Classic or New (3.14, Almas, Dec 23). One choice per computer, asked once when the app opens and
   changeable in Settings → You & Alerts → Look. Classic loads nothing extra: the New look's files (renderer/looks/new:
   colors, layout, motion, drawings, behaviour) are added only when it's on, and switched off again when it isn't.
   Features don't know which look is on; they only call the small hooks at the bottom. */
const LOOK_DIR = 'looks/new/', LOOK_CSS = ['type.css', 'colors.css', 'layout.css', 'motion.css'], LOOK_JS = ['art.js', 'motion.js', 'shelf.js'];
let look = 'classic', lookLoad = null;
const lookNew = () => look === 'new';

function loadLook() {
  if (lookLoad) return lookLoad;
  const add = (tag, attrs) => new Promise((ok, no) => { const el = document.createElement(tag); Object.assign(el, attrs, { onload: () => ok(el), onerror: () => no(new Error(`Couldn't load ${attrs.href || attrs.src}`)) }); el.dataset.look = 'new'; document.head.appendChild(el); });
  lookLoad = (async () => {
    await Promise.all(LOOK_CSS.map((f) => add('link', { rel: 'stylesheet', href: LOOK_DIR + f })));
    for (const f of LOOK_JS) await add('script', { src: LOOK_DIR + f, async: false });
  })();
  lookLoad.catch(() => { lookLoad = null; document.querySelectorAll('head [data-look="new"]').forEach((x) => x.remove()); });
  return lookLoad;
}
async function setLook(name, { quiet } = {}) {
  const next = name === 'new' ? 'new' : 'classic';
  if (next === 'new') {
    try { await loadLook(); } catch (e) { console.error(e); if (!quiet) toast("The New look couldn't open, so nothing changed."); return false; }   // never leaves a half-dressed app
  }
  const swap = () => {
    look = next; document.documentElement.dataset.look = next;
    document.querySelectorAll('link[data-look="new"]').forEach((l) => { l.disabled = next !== 'new'; });
    if (typeof shelfOn === 'function') (next === 'new' ? shelfOn : shelfOff)();
    paintLookPicks();
    if (typeof segAll === 'function') segAll();
  };
  if (!quiet && document.startViewTransition && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) { try { await document.startViewTransition(swap).updateCallbackDone; } catch (e) { if (look !== next) swap(); } } else swap();
  return true;
}
async function chooseLook(name) {
  if (!(await setLook(name))) return;
  remember('look', look); if (settings) settings.look = look;
  await window.api.setSettings({ look }).catch(() => {});
  if (typeof uiLog === 'function') uiLog('look', { name: look });
}
const lookPicksHTML = () => `<div class="look-pick" role="group" aria-label="Look">${[['new', 'New', 'A shelf that fills up as you finish'], ['classic', 'Classic', "The look you're used to"]].map(([k, l, s]) =>
  `<button type="button" class="look-opt" data-look-pick="${k}"><img src="looks/${k}.svg" alt=""><b>${l}</b><span>${s}</span></button>`).join('')}</div>`;
function paintLookPicks() { document.querySelectorAll('[data-look-pick]').forEach((b) => { const on = b.dataset.lookPick === look; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
function bindLookPicks(root) { root.querySelectorAll('[data-look-pick]').forEach((b) => (b.onclick = () => chooseLook(b.dataset.lookPick))); paintLookPicks(); }

// Asked when the app opens, until one is kept. Clicking a picture tries it on right away, behind the box.
function askLook() {
  if ((settings || {}).look || !(settings || {}).userName || $('greet') || !$('overlay').classList.contains('hidden') || $('shell').classList.contains('hidden')) return false;
  openModal(`<div class="look-ask"><h2>Pick a look</h2><p class="muted">Click one to try it. You can change it any time in Settings, under You &amp; Alerts.</p>${lookPicksHTML()}
    <div class="modal-actions"><button class="btn primary" id="look-keep">Keep This Look</button></div></div>`);
  bindLookPicks($('modal'));
  $('look-keep').onclick = () => { chooseLook(look); closeModal(); };
  return true;
}
// Called when the app has opened: the saved choice, or the question (after the greeting and "Who uses this computer?").
function lookStart() {
  const saved = (settings || {}).look || recall('look', '');
  if (saved) { if (saved !== look) setLook(saved, { quiet: true }); remember('look', saved); return; }
  let n = 0; const t = setInterval(() => { if ((settings || {}).look || askLook() || ++n > 150) clearInterval(t); }, 2000);
}
if ($('look-card')) { $('look-card').querySelector('.look-slot').innerHTML = lookPicksHTML(); bindLookPicks($('look-card')); }
if (recall('look', '') === 'new') setLook('new', { quiet: true });

/* Hooks the rest of the app calls; each does nothing in Classic. */
// A click that changes the page: the New look moves from what was clicked to where it opens.
function lookMove(fn, from) { if (lookNew() && typeof shelfMove === 'function') shelfMove(fn, from); else fn(); }
function lookView(v) { if (lookNew() && typeof shelfView === 'function') shelfView(v); }
function lookToday(d, counts) { if (lookNew() && typeof shelfToday === 'function') shelfToday(d, counts); }
