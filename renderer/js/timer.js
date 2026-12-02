/* Timer: for anything she's doing. One click to start; time shown as a disc that empties (easier to read at a
   glance than numbers), teal → amber at 5 min → terracotta at the last minute. Keeps running when the window is
   hidden (it lives in the background) and shows in the Mac menu bar. Ends gently: chime + "Time's up". */
const PAUSE_I = '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>', PLAY_I = '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>';
let tmLast = { running: false };
function paintTimer(st) {
  tmLast = st; if (typeof paintZones === 'function') { paintZones(); paintDialTimer(); }
  $('tm-start').classList.toggle('hidden', st.running);
  $('tm-run').classList.toggle('hidden', !st.running);
  if (!st.running) return;
  const frac = Math.max(0, Math.min(1, st.left / st.total)), mins = st.left / 60000;
  $('tm-disc').style.setProperty('--p', `${(frac * 360).toFixed(2)}deg`);   // the colored slice is the time left
  const cls = mins <= 1 ? 'last' : mins <= 5 ? 'soon' : '';
  $('tm-disc').className = 'disc ' + cls + (st.paused ? ' paused' : '');
  $('tm-left').className = 'timer-left ' + cls;
  const s = Math.ceil(st.left / 1000);
  $('tm-left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('tm-label').textContent = st.paused ? `Paused${st.label ? ' · ' + st.label : ''}` : st.label || 'Timer';
  $('tm-pause').innerHTML = st.paused ? PLAY_I : PAUSE_I;
  $('tm-pause').title = st.paused ? 'Resume' : 'Pause';
}
// Start: quick lengths, or any number of minutes, and an optional label.
// A second click on Timer closes the picker (checked on press, before the click-outside handler closes it).
let tmWasOpen = false;
$('tm-start').addEventListener('pointerdown', () => { const P = $('popover'); tmWasOpen = !P.classList.contains('hidden') && P.dataset.owner === 'timer'; }, true);
$('tm-start').onclick = (e) => {
  const P = $('popover'), r = e.currentTarget.getBoundingClientRect();
  if (tmWasOpen || (!P.classList.contains('hidden') && P.dataset.owner === 'timer')) { tmWasOpen = false; hidePopover(); P.style.width = ''; return; }
  P.dataset.owner = 'timer';
  P.innerHTML = `<div class="menu timer-menu"><input id="tmp-label" placeholder="What for? (optional)" maxlength="40" autocomplete="off">
    <div class="tm-picks">${[5, 10, 15, 30, 45].map((m) => `<button data-m="${m}">${m} min</button>`).join('')}</div>
    <div class="when-pick tm-custom"><label class="tm-min"><input id="tmp-min" type="number" min="1" max="240" placeholder="20"><span>min</span></label><button class="btn soft" id="tmp-go">Start</button></div></div>`;
  P.style.top = `${Math.min(r.bottom + 6, innerHeight - 260)}px`; P.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 262))}px`; P.style.width = '250px'; P.classList.remove('hidden');
  const go = async (m) => { if (!(m > 0)) return; const label = $('tmp-label').value; hidePopover(); P.style.width = ''; paintTimer(await window.api.timerStart(m, label)); };
  P.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(+b.dataset.m)));
  $('tmp-go').onclick = () => { const m = +$('tmp-min').value; if (!(m >= 1 && m <= 240)) { const i = $('tmp-min'); i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); i.placeholder = '1–240 min'; i.focus(); return; } go(m); };
  $('tmp-min').onkeydown = (k) => { if (k.key === 'Enter') go(+$('tmp-min').value); };
  setTimeout(() => $('tmp-label').focus(), 30);
};
$('tm-pause').onclick = async () => paintTimer(await (tmLast.paused ? window.api.timerResume() : window.api.timerPause()));
$('tm-add').onclick = async () => paintTimer(await window.api.timerAdd(5));
$('tm-stop').onclick = async () => paintTimer(await window.api.timerStop());
window.api.onTimer(paintTimer);
window.api.timerGet().then(paintTimer);
// Time's up (Dec 2): no window over your work. The dial stays terracotta and says "Time's up", with +5 min and
// Done under it; it beats softly every 4 s (and a thin glow runs along the top of the window) until you choose.
// Ignored for 5 minutes: one last beat, then it stays still (still saying Time's up).
let tmUp = null;
window.api.onTimerEnd((label) => { tmUp = { label, at: Date.now() }; paintTimeUp(); });
function paintTimeUp() {
  const c = $('clock'); if (!c) return;
  c.classList.toggle('timeup', !!tmUp); document.body.classList.toggle('timeup-glow', !!tmUp);
  clearInterval(paintTimeUp.t); clearTimeout(paintTimeUp.q);
  if (!tmUp) { $('dl-left').textContent = ''; if (typeof paintZones === 'function') paintZones(); return; }
  $('clock').classList.add('timing'); $('dl-wedge').setAttribute('d', ''); $('dl-left').textContent = "Time's up";
  $('dc-row').innerHTML = `<button class="dc-btn" id="tu-more">+5 min</button><button class="dc-btn done" id="tu-done">Done</button>`;
  $('tu-more').onclick = async () => { const l = tmUp && tmUp.label; tmUp = null; paintTimeUp(); paintTimer(await window.api.timerStart(5, l)); };
  $('tu-done').onclick = () => { tmUp = null; paintTimeUp(); bumpDone(); toast('Timer done'); };
  const beat = () => heartbeat($('dial'));
  beat(); paintTimeUp.t = setInterval(beat, 4000);
  paintTimeUp.q = setTimeout(() => { clearInterval(paintTimeUp.t); beat(); document.body.classList.remove('timeup-glow'); }, 5 * 60000);
}
