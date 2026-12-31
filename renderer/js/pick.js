/* Our own drop-downs and date/time pickers (Almas, Dec 31: the computer's blue list looked like another app).
   The real <select> and <input type="date|time|datetime-local"> stay on the page and keep their value, label, keyboard typing
   and change events, so nothing that uses them had to change. Only the list that opens is ours. How it looks and moves is in
   renderer/looks/new. */
let pickOpen = null;   // { el, box, close }
const PICK_DATE = /^(date|time|datetime-local)$/;
const pickable = (t) => t && t.closest && t.closest('select:not([multiple]), input[type=date], input[type=time], input[type=datetime-local]');
const pickSet = (el, v) => { if (el.value !== v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
const pad2 = (n) => String(n).padStart(2, '0');

function closePick(focus) {
  const p = pickOpen; if (!p) return; pickOpen = null; p.el.classList.remove('pick-on'); p.el.setAttribute('aria-expanded', 'false'); p.box.classList.add('gone'); setTimeout(() => p.box.remove(), 140);
  if (focus && p.el.isConnected) p.el.focus();
}
function openPick(el) {
  if (el.disabled || el.readOnly) return; const again = pickOpen && pickOpen.el === el; closePick(); if (again) return;
  const box = document.createElement('div'); box.className = 'pick-pop'; box.setAttribute('role', 'listbox'); box.tabIndex = -1;
  pickOpen = { el, box }; el.classList.add('pick-on'); el.setAttribute('aria-expanded', 'true');
  document.body.append(box); (el.tagName === 'SELECT' ? pickList : pickWhen)(el, box); placePick(el, box);
}
// Under the control, or above it when there's no room; never past the window's edge.
function placePick(el, box) {
  const r = el.getBoundingClientRect(), w = Math.max(box.dataset.w || 0, r.width), gap = 4; box.style.minWidth = w + 'px';
  const h = box.offsetHeight, bw = box.offsetWidth, below = innerHeight - r.bottom - gap - 8, up = below < h && r.top > below;
  box.classList.toggle('up', up); box.style.maxHeight = Math.max(120, (up ? r.top : innerHeight - r.bottom) - gap - 8) + 'px';
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - bw - 8)) + 'px';
  if (up) box.style.bottom = innerHeight - r.top + gap + 'px'; else box.style.top = r.bottom + gap + 'px';
  const on = box.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}

/* ---------- Drop-downs ---------- */
function pickList(el, box) {
  const opts = [...el.options];
  box.innerHTML = opts.map((o, i) => (o.hidden ? '' : `<button type="button" role="option" data-i="${i}" aria-selected="${o.selected}" class="${o.selected ? 'on cur' : ''}" ${o.disabled ? 'disabled' : ''}><span>${esc(o.textContent.trim())}</span>${I.check}</button>`)).join('');
  box.addEventListener('mousemove', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) pickMark(b); });
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) pickTake(b); });
}
const pickMark = (b) => { pickOpen.box.querySelectorAll('.cur').forEach((x) => x.classList.remove('cur')); b.classList.add('cur'); };
function pickTake(b) { const { el } = pickOpen; closePick(true); if (el.selectedIndex !== +b.dataset.i) { el.selectedIndex = +b.dataset.i; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } }
let pickTyped = '', pickTypedAt = 0;
function pickKey(e) {
  const { box } = pickOpen, all = [...box.querySelectorAll('button[role=option]:not(:disabled)')], i = all.findIndex((b) => b.classList.contains('cur'));
  const to = (n) => { const b = all[Math.max(0, Math.min(all.length - 1, n))]; if (b) { pickMark(b); b.scrollIntoView({ block: 'nearest' }); } };
  if (e.key === 'ArrowDown') to(i + 1); else if (e.key === 'ArrowUp') to(i - 1); else if (e.key === 'Home') to(0); else if (e.key === 'End') to(all.length - 1);
  else if ((e.key === 'Enter' || e.key === ' ') && all[i]) pickTake(all[i]);
  else if (e.key.length === 1) { pickTyped = Date.now() - pickTypedAt < 700 ? pickTyped + e.key.toLowerCase() : e.key.toLowerCase(); pickTypedAt = Date.now(); const n = all.findIndex((b) => b.textContent.trim().toLowerCase().startsWith(pickTyped)); if (n >= 0) to(n); }
  else return false;
  return true;
}

/* ---------- Date and time ---------- */
function pickWhen(el, box) {
  const type = el.type, hasD = type !== 'time', hasT = type !== 'date', now = new Date();
  let [d, t] = type === 'time' ? ['', el.value] : type === 'date' ? [el.value, ''] : (el.value || 'T').split('T'); t = (t || '').slice(0, 5);
  let ym = (d || ymd(now)).slice(0, 7);
  const put = () => { if (type === 'date') pickSet(el, d); else if (type === 'time') pickSet(el, t); else if (d) { if (!t) t = '09:00'; pickSet(el, `${d}T${t}`); } };
  box.classList.add('when'); box.setAttribute('role', 'dialog'); box.dataset.w = hasD ? 264 : 120;
  const step = 15, times = Array.from({ length: 1440 / step }, (_, i) => `${pad2(Math.floor(i * step / 60))}:${pad2((i * step) % 60)}`);
  const lab = (v) => new Date(`2000-01-01T${v}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const lo = el.min || '', hi = el.max || '';
  const paint = () => {
    const [y, m] = ym.split('-').map(Number), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate(), key = (i) => `${ym}-${pad2(i)}`;
    box.innerHTML = (hasD ? `<div class="pw-cal"><div class="pw-head"><button type="button" class="icon-btn" data-m="-1" aria-label="Earlier month">‹</button><b>${esc(first.toLocaleDateString([], { month: 'long', year: 'numeric' }))}</b><button type="button" class="icon-btn" data-m="1" aria-label="Later month">›</button></div>
      <div class="pw-grid">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(first.getDay())}${Array.from({ length: n }, (_, i) => { const k = key(i + 1), off = (lo && k < lo.slice(0, 10)) || (hi && k > hi.slice(0, 10)); return `<button type="button" data-d="${k}" class="${k === d ? 'on' : ''} ${k === ymd(now) ? 'today' : ''}" ${off ? 'disabled' : ''}>${i + 1}</button>`; }).join('')}</div></div>` : '')
      + (hasT ? `<div class="pw-times">${times.map((x) => `<button type="button" data-t="${x}" class="${x === t ? 'on' : ''}">${esc(lab(x))}</button>`).join('')}</div>` : '');
    if (hasT) { const near = t || (type === 'time' ? '09:00' : `${pad2(now.getHours())}:00`), b = box.querySelector(`[data-t="${times.filter((x) => x <= near).pop() || times[0]}"]`); if (b) box.querySelector('.pw-times').scrollTop = b.offsetTop - 70; }
  };
  paint();
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
    if (b.dataset.m) { const x = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + +b.dataset.m, 1); ym = `${x.getFullYear()}-${pad2(x.getMonth() + 1)}`; return paint(); }
    if (b.dataset.d) { d = b.dataset.d; put(); if (!hasT) return closePick(true); return paint(); }
    if (b.dataset.t) { t = b.dataset.t; if (hasD && !d) d = ymd(now); put(); closePick(true); } });
}

/* ---------- What opens them ---------- */
document.addEventListener('mousedown', (e) => {
  if (pickOpen && pickOpen.box.contains(e.target)) { if (!e.target.closest('input')) e.preventDefault(); return; }
  const el = pickable(e.target); if (!el) { if (pickOpen) closePick(); return; }
  if (e.button) return;
  if (el.tagName === 'SELECT') { e.preventDefault(); el.focus(); openPick(el); }   // the computer's own list never opens
  else if (!pickOpen || pickOpen.el !== el) openPick(el);                          // a date can still be typed in the box
}, true);
document.addEventListener('keydown', (e) => {
  if (pickOpen) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return closePick(true); }
    if (e.key === 'Tab') return closePick();
    if (pickOpen.el.tagName === 'SELECT' && pickKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
    else if (e.key === 'Enter') closePick();   // a typed date: Enter keeps it
    return;
  }
  const el = pickable(e.target); if (!el) return;
  if (el.tagName === 'SELECT' ? ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(e.key) : e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); openPick(el); }
}, true);
document.addEventListener('click', (e) => { const el = pickable(e.target); if (el && PICK_DATE.test(el.type)) e.preventDefault(); }, true);   // keeps the computer's own calendar shut
addEventListener('blur', () => closePick()); addEventListener('resize', () => closePick());
document.addEventListener('scroll', (e) => { if (pickOpen && !pickOpen.box.contains(e.target) && e.target.contains && e.target.contains(pickOpen.el)) closePick(); }, true);
new MutationObserver(() => { if (pickOpen && !pickOpen.el.isConnected) closePick(); }).observe(document.body, { childList: true, subtree: true });
