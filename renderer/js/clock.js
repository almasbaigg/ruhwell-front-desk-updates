/* ---------- Clock (approved Dec 2): a porcelain dial with all minute marks, the home city and date under it, up to two
   other cities in sage boxes (deep teal after 6 PM there), and the timer living in the dial: a terracotta ring that
   shrinks, the time left in the lower half, and a terracotta "Timer" pill (hourglass + "left") so it never reads as
   another city's time. Brand colours only. ---------- */
const CITIES = [['Las Vegas', 'America/Los_Angeles'], ['Los Angeles', 'America/Los_Angeles'], ['Phoenix', 'America/Phoenix'], ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'], ['New York', 'America/New_York'], ['Honolulu', 'Pacific/Honolulu'], ['London', 'Europe/London'], ['Dubai', 'Asia/Dubai'], ['Lahore', 'Asia/Karachi'], ['Karachi', 'Asia/Karachi'], ['Islamabad', 'Asia/Karachi'], ['Delhi', 'Asia/Kolkata'], ['Toronto', 'America/Toronto'], ['Houston', 'America/Chicago'], ['Dallas', 'America/Chicago'], ['Seattle', 'America/Los_Angeles'], ['Riyadh', 'Asia/Riyadh'], ['Paris', 'Europe/Paris']];
const clockCfg = () => { const c = (typeof settings !== 'undefined' && settings && settings.clock) || {}; return { home: c.home || 'College Station', homeTz: c.homeTz || 'America/Chicago', zones: Array.isArray(c.zones) ? c.zones.slice(0, 2) : [['Las Vegas', 'America/Los_Angeles']] }; };
// Away from home (3.11, Almas in New York): the big clock follows this computer's time, so it's labelled with where the
// computer is, and the home city appears as a small clock next to the first one (Las Vegas stays). At home: as before.
const hereTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
const tzCity = (tz) => String(tz || '').split('/').pop().replace(/_/g, ' ');
function clockAway(c) { const here = hereTz(); if (!here || here === c.homeTz) return false;
  const t = (tz) => new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: false }); try { return t(here) !== t(c.homeTz); } catch { return false; } }
async function saveClock(c) { await window.api.setSettings({ clock: c }); settings = await window.api.getSettings(); paintClock(); }
(() => { let t = ''; for (let i = 0; i < 60; i++) { const a = i * 6 * Math.PI / 180, q = false, hr = i % 5 === 0, r1 = hr ? 40.2 : 42.4;
  t += `<line class="${q ? 'tq' : hr ? 'th' : 'tm'}" x1="${(50 + r1 * Math.sin(a)).toFixed(2)}" y1="${(50 - r1 * Math.cos(a)).toFixed(2)}" x2="${(50 + 44.6 * Math.sin(a)).toFixed(2)}" y2="${(50 - 44.6 * Math.cos(a)).toFixed(2)}"/>`; }
  $('dl-ticks').innerHTML = t; })();
const zoneNow = (tz) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false }).formatToParts(new Date()); return +p.find((x) => x.type === 'hour').value % 24; };
function paintZones() {
  if (typeof tmUp !== 'undefined' && tmUp) return;   // "Time's up" owns the dial until +5 min or Done
  const c = clockCfg(), st = typeof tmLast !== 'undefined' ? tmLast : { running: false };
  const s = st.running ? Math.ceil(st.left / 1000) : 0, tleft = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  // While a timer runs, the row under the dial is three small buttons (the time left is inside the dial only).
  const html2 = st.running ? `<button class="dc-btn" id="dc-add" title="Add 5 minutes">+5 min</button><button class="dc-btn" id="dc-pause">${st.paused ? 'Resume' : 'Pause'}</button><button class="dc-btn stop" id="dc-stop">Stop</button>`
    : (clockAway(c) ? [...c.zones.slice(0, 1), [c.home, c.homeTz, 'home']] : c.zones).map(([n, tz, kind], i) => { const h = zoneNow(tz), late = isNight(h);
      if (kind === 'home') return `<span class="dc-zone home" title="Home"><small>${esc(n)}</small><b>${esc(new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }))}</b></span>`;
      return `<button class="dc-zone ${late ? 'late' : ''}" data-z="${i}" title="Change or remove this city"><small><svg class="dz-sky" viewBox="0 0 20 20" aria-hidden="true">${skyIcon(late, 10, 10, 6, new Date())}</svg>${esc(n)}</small><b>${esc(new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }))}</b></button>`; }).join('')
      + (c.zones.length ? '' : `<button class="dc-zone dc-addcity" id="dc-addcity" title="Show another city's time"><small>City</small><b>+ Add</b></button>`);
  const was = $('clock').classList.contains('timing');
  $('clock').classList.toggle('timing', !!st.running); $('clock').classList.toggle('paused', !!(st.running && st.paused));
  // Clock → timer: the face warms to terracotta while the wedge sweeps open to the time left; back again on stop.
  if (!!st.running !== was) { $('clock').classList.remove('to-timer', 'to-clock'); void $('clock').offsetWidth; $('clock').classList.add(st.running ? 'to-timer' : 'to-clock'); if (st.running) wedgeAnim = Date.now(); clearTimeout(paintZones.t); paintZones.t = setTimeout(() => $('clock').classList.remove('to-timer', 'to-clock'), 800); }
  if ($('dc-row').dataset.k !== html2) { $('dc-row').dataset.k = html2; $('dc-row').innerHTML = html2;
    const tap = (b) => { b.classList.remove('tapped'); void b.offsetWidth; b.classList.add('tapped'); };
    if ($('dc-add')) { $('dc-add').onclick = (e) => { tap(e.currentTarget); $('tm-add').click(); }; $('dc-pause').onclick = (e) => { tap(e.currentTarget); $('tm-pause').click(); }; $('dc-stop').onclick = (e) => { tap(e.currentTarget); $('tm-stop').click(); }; }
    $('dc-row').querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => zoneMenu(b, +b.dataset.z)));
    if ($('dc-addcity')) $('dc-addcity').onclick = (e) => { const c2 = clockCfg(); c2.zones.push(['Las Vegas', 'America/Los_Angeles']); saveClock(c2); setTimeout(() => { const z = document.querySelector('.dc-zone[data-z="' + (c2.zones.length - 1) + '"]'); if (z) zoneMenu(z, c2.zones.length - 1); }, 60); }; }
}
// City menu (Almas, Dec 5): a short list with each city's time now, the current one ticked; "Other city…" finds any
// other; adding a second city and removing sit apart at the bottom.
const CITY_SHORT = ['Las Vegas', 'Los Angeles', 'Chicago', 'New York', 'Lahore', 'London'];
function zoneMenu(btn, i) {
  const c = clockCfg(), P = $('popover'), r = btn.getBoundingClientRect(), cur = c.zones[i] && c.zones[i][0];
  const list = CITY_SHORT.map((n) => CITIES.find((x) => x[0] === n)).filter(Boolean);
  if (cur && !list.some((x) => x[0] === cur)) list.unshift(c.zones[i]);
  const tnow = (tz) => { try { return new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  P.innerHTML = `<div class="menu zone-menu">${list.map(([n, tz]) => `<button data-c="${esc(n)}|${tz}" class="${cur === n ? 'on' : ''}"><span class="zm-tick">${cur === n ? I.check : ''}</span><span class="zm-n">${esc(n)}</span><small>${esc(tnow(tz))}</small></button>`).join('')}
    <button data-a="other"><span class="zm-tick"></span><span class="zm-n">Other city…</span></button>
    <hr>${c.zones.length < 2 ? '<button data-a="add"><span class="zm-tick">+</span><span class="zm-n">Add a second city</span></button>' : ''}<button data-a="rm" class="zm-rm"><span class="zm-tick"></span><span class="zm-n">Remove ${esc(cur || '')}</span></button></div>`;
  P.style.width = '230px'; P.style.left = `${Math.max(8, r.left)}px`; P.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - 360))}px`; P.classList.remove('hidden');
  const set = (n, tz) => { c.zones[i] = [n, tz]; hidePopover(); P.style.width = ''; saveClock(c); };
  P.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { const [n, tz] = b.dataset.c.split('|'); set(n, tz); }));
  P.querySelector('[data-a="other"]').onclick = async () => { hidePopover(); P.style.width = '';
    const q = await askText('Which city? (for example Dubai, Toronto, Karachi)', '', { ok: 'Use This City' }); if (!q || !q.trim()) return;
    const hit = findCity(q.trim()); if (!hit) { toast(`Couldn't find a time zone for "${q.trim()}". Try a bigger city nearby.`, null, 'bad'); return; } set(hit[0], hit[1]); };
  const add = P.querySelector('[data-a="add"]'); if (add) add.onclick = () => { c.zones.push(['New York', 'America/New_York']); hidePopover(); P.style.width = ''; saveClock(c); };
  P.querySelector('[data-a="rm"]').onclick = () => { const gone = c.zones.splice(i, 1)[0]; hidePopover(); P.style.width = ''; saveClock(c); toast(`Removed ${gone[0]}`, () => { const c3 = clockCfg(); c3.zones.splice(i, 0, gone); saveClock(c3); }); };
}
// Any city: the known list first, then every time zone name the computer knows (e.g. "Toronto" → America/Toronto).
function findCity(q) {
  const k = q.toLowerCase(), known = CITIES.find(([n]) => n.toLowerCase() === k); if (known) return known;
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch {}
  const z = zones.find((tz) => tz.split('/').pop().replace(/_/g, ' ').toLowerCase() === k) || zones.find((tz) => tz.toLowerCase().includes(k.replace(/ /g, '_')));
  if (!z) return null; const name = q.replace(/\b\w/g, (m) => m.toUpperCase()).slice(0, 18); return [name, z];
}
// The hourglass beside the dial: starts a timer; it runs while one is going (pictures and movement: looks/new).
let tmWas = false; $('dc-timer').addEventListener('pointerdown', () => { const P = $('popover'); tmWas = !P.classList.contains('hidden') && /^timer/.test(P.dataset.owner || ''); }, true);
$('dc-timer').onclick = (e) => { if (tmWas) { tmWas = false; hidePopover(); return; } timerMenu(e.currentTarget); };
function timerMenu(btn) {
  const st = typeof tmLast !== 'undefined' ? tmLast : { running: false };
  if (!st.running) { $('tm-start').onclick({ currentTarget: btn }); return; }
  const P = $('popover'), r = btn.getBoundingClientRect();
  P.dataset.owner = 'timer-run';
  P.innerHTML = `<div class="menu"><button data-a="add">Add 5 Minutes</button><button data-a="p">${st.paused ? 'Resume' : 'Pause'}</button><button data-a="stop">Stop Timer</button></div>`;
  P.style.width = '180px'; P.style.left = `${Math.max(8, r.left)}px`; P.style.top = `${r.bottom + 6}px`; P.classList.remove('hidden');
  P.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { hidePopover(); P.style.width = ''; ({ p: $('tm-pause'), add: $('tm-add'), stop: $('tm-stop') })[b.dataset.a].click(); }));
}
$('dial').onclick = () => { if (typeof tmLast !== 'undefined' && tmLast.running) $('tm-pause').click(); };
$('dc-city').onclick = async () => { const c = clockCfg(); const n = await askText('Home city name (shown under the clock)', c.home, { ok: 'Save' }); if (n && n.trim()) { c.home = n.trim().slice(0, 24); saveClock(c); } };
// The timer on the dial: a terracotta ring for the time left and the minutes in the lower half (bouncing in the last minute).
// Timer on: the dial inverts — terracotta face, a darker wedge for the time left shrinking clockwise, porcelain hands.
let wedgeAnim = 0, wedgeFrac = 0, wedgeOut = 0;
// The terracotta wedge (time left) sweeps open when a timer starts and folds away when it stops — never pops.
const wedgePath = (frac) => { const r = 47.2, a = frac * 2 * Math.PI, x = (50 + r * Math.sin(a)).toFixed(2), y = (50 - r * Math.cos(a)).toFixed(2);
  return frac >= .9999 ? `M50 ${50 - r}A${r} ${r} 0 1 1 49.99 ${50 - r}Z` : frac <= .001 ? '' : `M50 50L50 ${50 - r}A${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y}Z`; };
const ease = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
function paintDialTimer() {
  if (typeof tmUp !== 'undefined' && tmUp) return;
  const st = typeof tmLast !== 'undefined' ? tmLast : { running: false }, w = $('dl-wedge');
  if (!st.running) {
    $('dl-left').textContent = ''; $('dl-left').classList.remove('last');
    if (wedgeFrac > .001 && !wedgeOut && matchMedia('(prefers-reduced-motion: reduce)').matches) { w.setAttribute('d', ''); wedgeFrac = 0; return; }   // Reduce Motion: gone at once (3.9.8)
    if (wedgeFrac > .001 && !wedgeOut) { wedgeOut = Date.now(); const from = wedgeFrac;
      const step = () => { const k = (Date.now() - wedgeOut) / 520; w.setAttribute('d', wedgePath(from * (1 - ease(k)))); w.style.opacity = String(1 - ease(k) * .6); if (k < 1) requestAnimationFrame(step); else { w.setAttribute('d', ''); w.style.opacity = ''; wedgeFrac = 0; wedgeOut = 0; } };
      requestAnimationFrame(step); }
    return;
  }
  wedgeOut = 0;
  let frac = Math.max(0, Math.min(1, st.left / st.total)); const s = Math.ceil(st.left / 1000);
  const k = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : (Date.now() - wedgeAnim) / 900; if (k < 1) { w.style.opacity = String(.25 + .75 * ease(k)); frac *= ease(k); requestAnimationFrame(paintDialTimer); } else w.style.opacity = '';
  wedgeFrac = frac; w.setAttribute('d', wedgePath(frac));
  $('dl-left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; $('dl-left').classList.toggle('last', s <= 60 && !st.paused);
}
// A small sun or moon on the dial (3.14, Almas): the moon in its real phase; hidden while the timer has the dial.
const moonFrac = (d) => { const p = ((d - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1; return p < 0 ? p + 1 : p; };
const isNight = (h) => h >= 19 || h < 6;
function moonShape(x, y, r, p) { const lit = (1 - Math.cos(p * 2 * Math.PI)) / 2, k = Math.max(.01, Math.abs(1 - 2 * lit) * r), wax = p < .5; return `M${x} ${y - r}A${r} ${r} 0 0 ${wax ? 1 : 0} ${x} ${y + r}A${k.toFixed(2)} ${r} 0 0 ${(lit > .5) === wax ? 1 : 0} ${x} ${y - r}Z`; }
const skyIcon = (night, x, y, r, now) => (night ? `<circle class="ds-moon0" cx="${x}" cy="${y}" r="${r}"/><path class="ds-moon" d="${moonShape(x, y, r, moonFrac(now))}"/>`
  : `<circle class="ds-sun" cx="${x}" cy="${y}" r="${r * .72}"/><path class="ds-rays" d="${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const s = Math.sin(a * Math.PI / 180), c = Math.cos(a * Math.PI / 180); return `M${(x + s * r * 1.05).toFixed(2)} ${(y - c * r * 1.05).toFixed(2)}L${(x + s * r * 1.4).toFixed(2)} ${(y - c * r * 1.4).toFixed(2)}`; }).join('')}"/>`);
function paintDialSky(now) { const g = $('dl-sky'); if (!g) return; const night = isNight(now.getHours()), k = `${night}|${now.toDateString()}`; if (g.dataset.k === k) return; g.dataset.k = k; g.innerHTML = skyIcon(night, 50, 70, 6, now); $('clock').classList.toggle('night', night); }
function paintClock() {
  const now = new Date(), c = clockCfg();
  const h = now.getHours(), m = now.getMinutes(), sec = now.getSeconds();
  const rot = (id, d) => $(id).setAttribute('transform', `rotate(${d.toFixed(2)} 50 50)`);
  rot('dl-h', (h % 12) * 30 + m / 2); rot('dl-m', m * 6 + sec / 10); rot('dl-s', sec * 6);
  paintDialSky(now);
  { const lbl = clockAway(c) ? tzCity(hereTz()) : c.home; if ($('dc-city').textContent !== lbl) $('dc-city').textContent = lbl; }
  // Everything below changes with the minute, the day's schedule or the clock's settings, not every second.
  const today = ((typeof dayStore !== 'undefined' && dayStore[ymd()]) || {}), tl = typeof tmLast !== 'undefined' ? tmLast : {};
  paintDialTimer(); if (tl.running) paintZones();
  const sig = [Math.floor(now / 60000), JSON.stringify(c), !!tl.running, !!tl.paused, typeof tmUp !== 'undefined' && !!tmUp].join('|');
  if (paintClock.sig === sig && paintClock.day === today.items) return; paintClock.sig = sig; paintClock.day = today.items;
  $('clock-date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  paintZones();
  const next = (today.items || [])
    .filter((v) => ['booked', 'confirmed'].includes(stateOf(v)) && new Date(v.start) > now - 5 * 60000)
    .sort((a, b) => new Date(a.start) - new Date(b.start))[0];
  const el = $('clock-next');
  if (!next) { el.textContent = ''; el.className = ''; return; }
  const mins = Math.round((new Date(next.start) - now) / 60000);
  const left = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
  el.innerHTML = mins <= 0 ? `<b>Visit now</b><span>${esc(fullName(next))}</span>` : `<b>Next visit ${esc(fmtTime(next.start))}</b><span>in ${esc(left)} · ${esc(fullName(next))}</span>`;
  el.className = mins <= 5 ? 'u-red' : mins <= 10 ? 'u-amber' : '';
  el.title = typeof visitBrief === 'function' ? visitBrief(next) : '';
}
paintClock();
setInterval(paintClock, 1000);   // the second hand sweeps
