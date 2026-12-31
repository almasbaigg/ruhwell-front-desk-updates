/* NEW LOOK · behaviour. The wall and shelf at the top, six boxes on Today, the tabs when one is open, and Maria's list
   and notes in their own panel on the right. It only shows what Today already worked out (same counts as the sidebar);
   it never decides what needs doing. Drawings: art.js. Movement: motion.css, motion.js. */
const SHELF_BOXES = [['calls', 'Calls', 'calls', 'plant'], ['texts', 'Texts', 'texts', 'mug'], ['portal', 'Portal', 'portal', 'lamp'], ['faxes', 'Faxes', 'faxes', 'books'], ['emails', 'Emails', 'emails', 'vase'], ['rxnt', 'RxNT Tasks', 'rx', 'print']];
const TAB_NAME = { rxnt: 'RxNT' };   // the tabs are short on room
const shelfN = (c, k) => (k === 'texts' ? (c.textsOnly != null ? c.textsOnly : c.texts) : c[k]) || 0;
const SHELF_PAGES = { visits: 'schedule', calendar: 'schedule', patients: 'contacts', tracking: 'tracking', chat: 'chat', history: 'log', settings: 'settings' };
const TAB_OF = { calls: 'calls', texts: 'texts', portal: 'portal', faxes: 'faxes', emails: 'emails', rx: 'rxnt' };
let shelf = { counts: null, unsure: {}, done: null, sig: '', sky: '', day: '' }, shelfClock = null;

function shelfOn() {
  const S = $('shelf');
  S.innerHTML = `<div class="sh-bokeh">${ART.bokeh}</div><div class="sh-scene"><div class="sh-window" id="sh-window"></div>
      <div class="sh-row">${SHELF_BOXES.map(([k, , , o]) => `<span class="sh-obj" data-k="${k}">${ART.objects[o]}</span>`).join('')}<span class="sh-obj sh-cat" data-k="cat">${ART.objects.cat}</span></div></div>
    <div class="sh-tabs" id="sh-tabs"><span class="sh-ink" aria-hidden="true"></span><button type="button" class="btn sh-back" id="sh-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Today</button>${SHELF_BOXES.map(([k, l, v], i) => `<button type="button" class="shelf-tab" data-k="${k}" data-v="${v}" data-i="${i}"><b class="st-ic">${pic(k)}</b><span>${TAB_NAME[k] || l}</span><i></i></button>`).join('')}</div>
    <div class="sh-art" id="sh-art"></div><div class="sh-plank" aria-hidden="true"></div>`;
  S.hidden = false;
  const T = $('view-today');
  if (!$('shelf-boxes')) {
    const b = document.createElement('div'); b.id = 'shelf-boxes'; b.className = 'shelf-boxes';
    b.innerHTML = SHELF_BOXES.map(([k, l, v], i) => `<button type="button" class="shelf-box" data-k="${k}" data-v="${v}" data-i="${i}">${ART.boxes[k]}<b>${l}</b><span></span></button>`).join('');
    const c = document.createElement('div'); c.id = 'shelf-covered'; c.className = 'shelf-covered';
    c.innerHTML = '<span>Everything else is covered. Nothing is lost.</span><button type="button" class="btn">Show Everything</button>';
    c.querySelector('button').onclick = () => $('today-focusmode').click();
    $('today-lanes').before(b, c);
    b.querySelectorAll('.shelf-box').forEach((x) => (x.onclick = () => openBox(x)));
  }
  S.querySelectorAll('.shelf-tab').forEach((x) => (x.onclick = () => openBox(x)));
  $('sh-back').onclick = () => { const k = TAB_OF[view]; document.querySelectorAll('.shelf-box').forEach((x) => x.classList.toggle('back', x.dataset.k === k)); shelfMove(() => go('today'), S.querySelector('.shelf-tab.on')); };
  // The list and notes keep their own elements (and what's typed in them); they only change place.
  $('sidepad').append(T.querySelector('.panel.checklist') || '', T.querySelector('.panel.notes') || ''); $('sidepad').hidden = false;
  $('sidepad').querySelectorAll('.fcover').forEach((x) => x.remove()); $('sidepad').querySelectorAll('.covered').forEach((x) => x.classList.remove('covered'));   // never covered here, also in Focus mode
  { const cl = $('sidepad').querySelector('.checklist'); if (cl && !cl.querySelector('.pad-clip')) cl.insertAdjacentHTML('afterbegin', `<span class="pad-clip">${ART.clip}</span><span class="pad-plant" id="pad-plant"></span>`); shelfPlant(); }
  if (window.ResizeObserver) new ResizeObserver(shelfInk).observe($('sh-tabs'));
  shelf.sig = ''; shelf.done = null; shelf.sky = '';
  shelfSky(); clearInterval(shelfClock); shelfClock = setInterval(shelfSky, 60000);
  shelfRest(); shelfView(view); shelfBoxes(); applyFocus();
}
// From Today a box grows into its page. From tab to tab the teal slides across and the page follows (no second picture of the
// tab over it: that's what clipped the colour).
function openBox(b) { const f = () => goTodo(b.dataset.v); if (document.documentElement.dataset.shelf === 'tabs') f(); else shelfMove(f, b); }
// The teal behind the open tab: one piece that slides and stretches from tab to tab.
function shelfInk() {
  if (typeof picTabs === 'function') picTabs();   // the pictures stay whenever they really fit
  const T = $('sh-tabs'), on = T && T.querySelector('.shelf-tab.on'), k = T && T.querySelector('.sh-ink'); if (!k) return;
  k.classList.toggle('none', !on); if (!on || !on.offsetWidth) return;
  const first = !k.dataset.x; k.dataset.x = on.offsetLeft; if (first) k.classList.add('still');
  T.style.setProperty('--ink-x', on.offsetLeft + 'px'); T.style.setProperty('--ink-w', on.offsetWidth + 'px'); if (first) requestAnimationFrame(() => requestAnimationFrame(() => k.classList.remove('still')));
}
// The plant on the checklist grows with the list.
function shelfPlant(done = 0, all = 0) {
  const el = $('pad-plant'); if (!el) return; const n = all ? (done >= all ? 5 : Math.min(4, Math.ceil(done / all * 5))) : 1;
  if (el.dataset.n === String(n)) return; const grew = el.dataset.n != null && n > +el.dataset.n; el.dataset.n = n; el.innerHTML = ART.sprout(n); el.title = all ? `${done} of ${all} done today` : 'Your list'; if (grew) shelfPlay(el, 'grow', 900);
}
// Every page change: which drawing, tabs or scene stands on the shelf.
function shelfView(v) {
  const H = document.documentElement, mode = v === 'today' ? 'scene' : 'tabs', was = H.dataset.shelf;
  H.dataset.shelf = mode; H.dataset.view = v;
  H.dataset.pad = v === 'today' || TAB_OF[v] || v === 'chat' ? 'on' : 'off';   // the list and notes: Today and the Inbox pages only (Almas, Dec 26)
  $('shelf').querySelectorAll('.shelf-tab').forEach((x) => { const on = x.dataset.k === TAB_OF[v]; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  const p = SHELF_PAGES[v], a = $('sh-art'); if (a && a.dataset.p !== (p || '')) { a.dataset.p = p || ''; a.innerHTML = p ? ART.pages[p] : ''; }
  if (mode === 'tabs' && was !== 'tabs') { const k = $('sh-tabs').querySelector('.sh-ink'); if (k) delete k.dataset.x; shelfPlay($('sh-tabs'), 'hop', 900); }
  if (p) shelfPlay(a, 'hop', 900);
  shelfInk();
  if (was && v !== shelf.at && v !== 'today') shelfPlay(document.getElementById('view-' + (v === 'calendar' ? 'visits' : v)), 'arrive', 560); shelf.at = v;
  if (mode === 'scene') { shelfLand(); if (was && was !== 'scene') shelfPlay($('shelf'), 'unfold', 900); }
}
// Today was read: the counts, and which boxes couldn't be checked (never shown as Done).
function shelfToday(d, counts) {
  shelf.counts = counts; shelf.unsure = {};
  const A = ((typeof todaySync !== 'undefined' && todaySync) || {}).accounts || {};
  for (const [k, src] of [['calls', 'ringrx'], ['texts', 'ringrx'], ['portal', 'rxnt'], ['faxes', 'doximity'], ['emails', 'gmail'], ['rxnt', 'rxnt']]) { const a = A[src]; if (!shelfN(counts, k) && a && !['ok', 'off'].includes(a.state)) shelf.unsure[k] = true; }
  shelfBoxes();
}
function shelfBoxes() {
  const c = shelf.counts; if (!c || !$('shelf-boxes')) return;
  const state = Object.fromEntries(SHELF_BOXES.map(([k]) => [k, shelfN(c, k) > 0 ? 'wait' : shelf.unsure[k] ? 'unsure' : 'done']));
  for (const el of document.querySelectorAll('.shelf-box, .shelf-tab')) {
    const k = el.dataset.k, n = shelfN(c, k), s = state[k], num = el.querySelector('i'), txt = el.querySelector('span');
    if (s === 'done' && el.dataset.was === 'wait') shelfPlay(el, 'cleared', 700); el.dataset.was = s; el.classList.toggle('done', s === 'done'); el.classList.toggle('unsure', s === 'unsure');
    if (num) { const t = n ? String(n) : ''; if (num.textContent !== t) { const had = num.textContent; num.textContent = t; if (had && t) shelfPlay(num, 'count-up', 360); } num.hidden = !t; continue; }
    const t = s === 'wait' ? `${n} waiting` : s === 'unsure' ? 'Not checked yet' : 'Done';
    if (txt.textContent !== t) { const had = txt.textContent; txt.textContent = t; if (had) shelfPlay(txt, 'tick', 400); }
  }
  const done = new Set(Object.keys(state).filter((k) => state[k] === 'done')); if (done.size === SHELF_BOXES.length) done.add('cat');
  shelf.next = done; if (view === 'today') shelfLand(); requestAnimationFrame(shelfInk);
}
// A finished box puts its object on the shelf: it drops in when you're looking at Today, or as you come back to it.
function shelfLand() {
  const next = shelf.next; if (!next) return;
  const first = !shelf.done;
  $('shelf').querySelectorAll('.sh-obj[data-k]').forEach((o) => { const on = next.has(o.dataset.k); if (on && !first && !shelf.done.has(o.dataset.k)) shelfPlay(o, 'land', 1300); o.classList.toggle('on', on); });
  shelf.done = new Set(next);
}

/* ---------- The window: the real time of day ---------- */
// Sunrise and sunset for College Station (simple solar sum, a few minutes off at most), on this computer's clock.
function sunTimes(d) {
  const start = new Date(d.getFullYear(), 0, 0), n = Math.floor((d - start) / 864e5), rad = Math.PI / 180, lat = 30.6 * rad;
  const dec = 23.44 * rad * Math.sin(2 * Math.PI * (284 + n) / 365), H = Math.acos((Math.sin(-.83 * rad) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec))) / rad / 15;
  const B = 2 * Math.PI * (n - 81) / 364, eot = (9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B)) / 60;
  const std = Math.max(new Date(d.getFullYear(), 0, 1).getTimezoneOffset(), new Date(d.getFullYear(), 6, 1).getTimezoneOffset()) / 60, dst = std - d.getTimezoneOffset() / 60;
  const lon = std === 6 ? 96.3 : std * 15, noon = 12 + dst - eot + (lon - std * 15) / 15;
  return { rise: noon - H, set: noon + H };
}
const moonPhase = (d) => { const p = ((d - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1; return p < 0 ? p + 1 : p; };
function skyAt(d) {
  const h = d.getHours() + d.getMinutes() / 60, { rise, set } = sunTimes(d);
  const sky = h < rise - .5 || h > set + .6 ? 'night' : h < rise + .5 || h > set - 1 ? 'dusk' : 'day';
  const part = sky === 'night' ? ((h > set ? h - set : h + 24 - set) / (24 - set + rise)) : (h - rise) / (set - rise), p = Math.max(0, Math.min(1, part));
  return { sky, x: 34 + p * 202, y: 172 - Math.sin(p * Math.PI) * 108 + (sky === 'dusk' ? Math.max(0, h - set, rise - h) * 85 : 0), moon: sky === 'night', phase: moonPhase(d) };
}
let skyFake = null; function shelfTime(k) { const { rise, set } = sunTimes(new Date()), d = new Date(), h = { morning: 9, evening: set - .3, night: 21 }[k]; if (h == null) skyFake = null; else { d.setHours(Math.floor(h), (h % 1) * 60); skyFake = d; } shelfSky(); }   // for looking at each time of day in tests
function shelfSky() {
  const now = skyFake || new Date(), s = skyAt(now), sig = [s.sky, Math.round(s.x), Math.round(s.y)].join('|');
  document.documentElement.dataset.sky = s.sky;
  if (sig !== shelf.sky) { shelf.sky = sig; $('sh-window').innerHTML = ART.window(s); }
  // A new day while the app stayed open: the list and today's notes, wherever you are.
  const day = ymd(); if (shelf.day && shelf.day !== day && view !== 'today') { loadChecklist(); loadNotes(); } shelf.day = day;
}

// Picking another conversation, email or fax slides it in (a refresh of the same one doesn't move).
// The opened conversation slides in once, when it's really there: not the old one on its way out, not the "Opening…" line.
document.addEventListener('click', (e) => { const r = e.target.closest('.trow-btn:not(.active), .prow:not(.active)'), p = r && r.closest('.split'), c = p && p.querySelector('.convo, .compose'); if (!c) return; c.turnAt = Date.now();
  if (!c.turnEye) (c.turnEye = new MutationObserver(() => { if (!c.turnAt || c.classList.contains('opening') || !c.firstElementChild || c.querySelector(':scope > .fx-loading')) return; const ok = Date.now() - c.turnAt < 8000; c.turnAt = 0; if (ok) shelfPlay(c, 'swap', 260); })).observe(c, { childList: true }); }, true);
