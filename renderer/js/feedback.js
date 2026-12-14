/* ---------- Feedback for every action ----------
   Every call that changes something (send, save, file, mark done, back up, sign in…) is reported by the bridge
   (preload) when it starts and ends. If it came from a button press, that button is the main feedback, because
   that's where your eyes are: it can't be pressed twice, fills while it works, then says what happened
   ("✓ Sent 2:14 PM", or "Didn't send · Try again" in terracotta). The activity pill (top-right) shows what's
   running; a short card under it confirms the result (failures stay until dismissed). Nothing ends silently. */
const FB = { btn: null, at: 0, ops: new Map(), toastAt: 0, badAt: 0 };
document.addEventListener('click', (e) => {
  const b = e.target.closest('button, .btn'); if (!b || b.closest('#act-pill, #jobs-pane, .ap-cards')) return;
  // A hidden button pressed by code (e.g. the clock's Stop pressing the old timer's Stop) is not what you clicked.
  if (!e.isTrusted || !b.getClientRects().length) return;
  // Moving around (sections, tabs, rows, days) isn't an action, even when opening a screen starts a quiet check.
  if (b.closest('.nav, nav, .seg-toggle, .msg-switch, .ln-switch, .trow-btn, .ln-item, .ln-head, .ln-more, .lane-chip, .tile, .cat-chip, .pt-fold, .daynav, .week-strip, [data-view], .menu .grp, .lni-more, .row-more, .pane-back') || b.matches('[data-view], .trow-btn')) { FB.btn = null; return; }
  FB.btn = b; FB.at = Date.now(); FB.label = (b.textContent || '').replace(/\s+/g, ' ').trim();
}, true);
// Enter in a form presses its main button.
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { FB.btn = null; } }, true);

const VERBS = [
  [/^(send|reply|text|email|review & send|send now)/i, 'Sending…', 'Sent', "Didn't send", true, 'send'],
  [/^(save|keep|apply)/i, 'Saving…', 'Saved', "Didn't save", false, 'save'],
  [/^file/i, 'Filing…', 'Filed', "Didn't file", true, 'save'],
  [/^(mark done|done|mark as done|mark all done|complete)/i, 'Marking done…', 'Done', "Didn't mark done", false, 'done'],
  [/^archive/i, 'Archiving…', 'Archived', "Didn't archive", false, 'save'],
  [/^dismiss/i, 'Dismissing…', 'Dismissed', "Didn't dismiss"],
  [/^(delete|remove|forget|clear)/i, 'Removing…', 'Removed', "Didn't remove"],
  [/^back ?up/i, 'Backing up…', 'Backed up', 'Backup failed', true, 'save'],
  [/^restore/i, 'Restoring…', 'Restored', "Didn't restore"],
  [/^(sign ?in|finish sign|log ?in)/i, 'Signing in…', 'Signed in', 'Sign-in failed'],
  [/^(sign ?out|log ?out)/i, 'Signing out…', 'Signed out', "Didn't sign out"],
  [/^connect/i, 'Connecting…', 'Connected', "Didn't connect"],
  [/^(check|verify)/i, 'Checking…', 'Checked', "Couldn't check", false, 'sync'],
  [/^(sync|refresh)/i, 'Syncing…', 'Up to date', "Couldn't sync", false, 'sync'],
  [/^(send )?test/i, 'Sending test…', 'Test sent', 'Test failed', false, 'send'],
  [/^(upload|attach)/i, 'Uploading…', 'Uploaded', 'Upload failed'],
  [/^(export|download)/i, 'Exporting…', 'Exported', 'Export failed', false, 'save'],
  [/^(retry|try again)/i, 'Trying again…', 'Done', 'Still not working'],
  [/^schedul/i, 'Scheduling…', 'Scheduled', "Didn't schedule", false, 'send'],
  [/^cancel/i, 'Cancelling…', 'Cancelled', "Didn't cancel"],
  [/spam/i, 'Moving…', 'Moved', "Didn't move"],
  [/^(later|snooze|bring back|move)/i, 'Moving…', 'Moved', "Didn't move"],
  [/^(start|pause|resume|stop|\+ ?\d)/i, '', '', "Didn't work"],
  [/^(add|new|create)/i, 'Adding…', 'Added', "Didn't add"],
  [/^(update|install|restart)/i, 'Updating…', 'Updated', "Didn't update"],
];
// When the button's words don't say, the action's name does.
const BY_NAME = [[/send|Send|portalSend|ghSend|ghReport|testAlert/, 0], [/save|Save|set|Set|update|Update/, 1], [/faxFile|faxSave/, 2], [/[dD]one/, 3], [/rchive/, 4], [/ismiss/, 6], [/orget|emove|elete|Cancel/, 6], [/backup(Now|Export|Contacts)/, 7], [/estore|Import/, 8], [/SignIn|Login|Connect/, 9], [/SignOut|Logout/, 10], [/sync|Sync|Refresh|Check|verify/, 13], [/export|Export/, 16], [/Retry/, 17], [/snooze/, 21]];
function verbFor(label, name) {
  const v = VERBS.find(([re]) => re.test(label || ''));
  if (v) return v;
  const n = BY_NAME.find(([re]) => re.test(name || ''));
  return n ? VERBS[n[1]] : [null, 'Working…', 'Done', "Didn't work"];
}
const fbTime = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function fbBusy(b, v) {
  if (b._fb) return;
  const iconOnly = (b.textContent || '').trim().length <= 2;
  b._fb = { html: b.innerHTML, dis: b.disabled, w: b.style.minWidth, icon: iconOnly };
  b.classList.remove('fb-ok', 'fb-bad'); b.classList.add('fb-busy'); b.disabled = true; b.setAttribute('aria-busy', 'true');
  const ic = b.querySelector('svg'); if (v[5]) b.classList.add('v-' + v[5]); else if (/sync|refresh/i.test(b.id || '')) b.classList.add('v-sync');
  if (iconOnly) { if (ic) { ic.classList.add('fb-ic-only'); } }
  else if (v[1]) { b.style.minWidth = b.offsetWidth + 'px'; b.innerHTML = `${ic ? `<span class="fb-ic">${ic.outerHTML}</span>` : ''}<span class="fb-l">${v[1]}</span>`; b._fb.mine = b.innerHTML; }
}
function fbRestore(b) {
  const f = b._fb; if (!f) return; b._fb = null;
  b.classList.remove('fb-busy', 'fb-ok', 'fb-bad', 'v-send', 'v-save', 'v-sync', 'v-done'); b.removeAttribute('aria-busy');
  if (!f.mine || b.innerHTML === f.mine || b.classList.contains('fb-shown')) b.innerHTML = f.html;
  b.classList.remove('fb-shown'); b.disabled = f.dis; b.style.minWidth = f.w;
}
function fbResult(b, v, ok) {
  const f = b._fb; if (!f) return;
  b.classList.remove('fb-busy'); b.removeAttribute('aria-busy');
  if (ok === 'cancel' || !v[2] && ok === true) { fbRestore(b); return; }
  b.classList.add(ok === true ? 'fb-ok' : 'fb-bad');
  if (!f.icon && (!f.mine || b.innerHTML === f.mine)) {
    b.innerHTML = ok === true ? `<span class="fb-l"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${v[2]}${v[4] ? ' ' + fbTime() : ''}</span>` : `<span class="fb-l">${v[3]} · Try again</span>`;
    b.classList.add('fb-shown'); f.mine = b.innerHTML;
  }
  // Done stays locked a moment (so nobody presses it twice); a failure gives the button back sooner.
  if (ok !== true) b.disabled = f.dis;
  setTimeout(() => { if (b._fb === f) fbRestore(b); }, ok === true ? 2600 : 4500);
}

window.addEventListener('rw-act', (ev) => {
  let d; try { d = JSON.parse(ev.detail); } catch { return; }
  if (d.ph === 'start') {
    const b = FB.btn && Date.now() - FB.at < 900 && FB.btn.isConnected ? FB.btn : null;
    // Calls made in the same moment by the same press are one action.
    let op = b && [...FB.ops.values()].find((o) => o.btn === b && !o.closed);
    if (!op) {
      if (!b) return; // background work (timers, auto-sync) has its own status
      const v = verbFor(FB.label, d.name);
      op = { btn: b, v, n: 0, worst: true, why: '', label: FB.label, t0: Date.now(), job: null };
      fbBusy(b, v);
      // A pill line for anything that isn't already tracked there (sends and filing make their own).
      if (Date.now() - (jobStart.at || 0) > 400) op.jobT = setTimeout(() => { if (!op.closed) op.job = jobStart('task', (v[1] || 'Working…').replace(/…$/, ''), null); }, 350);
    }
    op.n++; FB.ops.set(d.id, op);
    return;
  }
  const op = FB.ops.get(d.id); if (!op) return; FB.ops.delete(d.id);
  if (d.ok === false || d.ok === 'some') { op.worst = d.ok === 'some' && op.worst !== false ? 'some' : false; op.why = op.why || d.why || ''; }
  else if (d.ok === 'cancel' && op.worst === true) op.worst = 'cancel';
  if (--op.n > 0) return;
  op.closed = true; clearTimeout(op.jobT);
  const ok = op.worst === 'some' ? false : op.worst, v = op.v;
  if (op.job) jobEnd(op.job, ok === true || ok === 'cancel' ? 'ok' : 'failed', ok === true ? `${v[2] || 'Done'} · ${fbTime()}` : ok === 'cancel' ? 'Cancelled' : `${v[3]}${op.why ? ': ' + op.why : ''}`);
  const visible = op.btn.isConnected && op.btn.getClientRects().length > 0;
  if (visible) fbResult(op.btn, v, ok); else fbRestore(op.btn);
  // The card: always for a failure (unless the screen already said why), and for success only when the button
  // that would have shown it has gone (closed with its window or menu) and nothing else said so.
  setTimeout(() => {
    if (ok === false && FB.badAt < op.t0) fbCard(`${v[3]}${op.why ? ' — ' + op.why : ''}`, { tone: 'bad' });
    else if (ok === true && !visible && FB.toastAt < op.t0 && v[2]) fbCard(`${v[2]} · ${fbTime()}`, { tone: 'ok' });
  }, 450);
});

// Confirmation cards: under the activity pill. Done cards tuck into the pill after a few seconds; problems stay
// until dismissed. At most three at a time.
function fbCard(msg, { undo, tone } = {}) {
  FB.toastAt = Date.now(); if (tone === 'bad') FB.badAt = Date.now();
  const host = $('ap-cards'); if (!host) return;
  // The same words twice in a row just refresh the card.
  const same = [...host.children].find((c) => c.dataset.msg === msg && !c.classList.contains('tuck'));
  if (same) same.remove();
  const c = document.createElement('div'); c.className = 'ap-card' + (tone ? ' t-' + tone : ''); c.dataset.msg = msg; c.setAttribute('role', tone === 'bad' ? 'alert' : 'status');
  const ic = tone === 'bad' ? '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 16.5v.5"/></svg>' : tone === 'ok' ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M12 8v.5M12 11v5"/></svg>';
  c.innerHTML = `<span class="apc-ic">${ic}</span><span class="apc-t"></span>`;
  c.querySelector('.apc-t').textContent = msg;
  if (undo) { const b = document.createElement('button'); b.className = 'apc-undo'; b.textContent = 'Undo'; b.onclick = async () => { tuck(c); await undo(); }; c.append(b); }
  const x = document.createElement('button'); x.className = 'apc-x'; x.title = 'Dismiss'; x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>'; x.onclick = () => tuck(c); c.append(x);
  host.prepend(c);
  while (host.children.length > 3) { const old = [...host.children].reverse().find((k) => !k.classList.contains('t-bad')) || host.lastElementChild; old.remove(); }
  if (tone !== 'bad') { let t = setTimeout(() => tuck(c), undo ? 6500 : 3800); c.onmouseenter = () => clearTimeout(t); c.onmouseleave = () => { t = setTimeout(() => tuck(c), 1800); }; }
  function tuck(el) { if (el.classList.contains('tuck')) return; el.classList.add('tuck'); setTimeout(() => el.remove(), 380); }
}
window.addEventListener('load', () => { try { paintJobs(); } catch {} });
// The one attention signal ("this needs you now"): two soft beats — a slight swell with a terracotta glow — then rest.
function heartbeat(el) { if (!el) return; el.classList.remove('beat'); void el.getBoundingClientRect(); el.classList.add('beat'); setTimeout(() => el.classList.remove('beat'), 1100); }
// Back from Later: Today refreshes, the returning cards beat twice with their "Back" tag, the Today count beats once.
if (window.api.onBackFromLater) window.api.onBackFromLater(() => { window.beatWokeAt = Date.now(); try { if (view === 'today') { laneForce = true; loadToday(); } else refreshTodayBadge(); } catch {} setTimeout(() => heartbeat($('nb-today')), 600); });
// The pill has one fixed place for the whole app (Almas, Dec 2): the top-right corner — on Windows just left of the
// window buttons, on Mac at the far right. Pages keep their own buttons below it. Cards and the jobs list open under it.
function dockPill() { const pill = $('act-pill'); if (pill && pill.parentElement !== $('shell')) $('shell').prepend(pill); if (pill) pill.classList.remove('docked'); requestAnimationFrame(placeUnderPill); }
function placeUnderPill() {
  const r = $('act-pill').getBoundingClientRect(), right = Math.max(12, innerWidth - r.right), top = r.bottom + 8;
  for (const el of [$('ap-cards'), $('jobs-pane')]) if (el) { el.style.setProperty('top', top + 'px', 'important'); el.style.setProperty('right', right + 'px', 'important'); }
}
addEventListener('load', () => { const go1 = go; go = function (...a) { const r = go1(...a); dockPill(); return r; }; dockPill(); });
addEventListener('resize', () => requestAnimationFrame(placeUnderPill));
new MutationObserver(() => { if ($('jobs-pane')) placeUnderPill(); }).observe(document.body, { childList: true });

// Press feel for everything you can click: a soft shrink while held, a spring back on release.
{ const PRESSABLE = 'button, .btn, [role="button"], .ln-item, .pt-row, .nav, .trow-btn, .call-row, .cat-chip, .lp-row';
  let held = null;
  document.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; const el = e.target.closest(PRESSABLE); if (!el || el.disabled || el.closest('.lni-peek')) return;
    // Big rows and cards press gently (no overshoot), so they never grow past their list's edges.
    el.classList.toggle('press-big', el.offsetWidth > 260); held = el; el.classList.remove('was-pressed'); el.classList.add('is-pressing'); }, true);
  const release = () => { const el = held; held = null; if (!el) return; el.classList.remove('is-pressing'); void el.offsetWidth; el.classList.add('was-pressed');
    setTimeout(() => el.classList.remove('was-pressed'), 420); };
  document.addEventListener('pointerup', release, true); document.addEventListener('pointercancel', release, true);
  document.addEventListener('dragstart', release, true); }
// Fold-outs (Contact History, Sent & voided…) open and close smoothly instead of snapping.
document.addEventListener('click', (e) => {
  const sum = e.target.closest('details.history > summary'); if (!sum) return; const d = sum.parentElement; e.preventDefault();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { d.open = !d.open; return; }   // Reduce Motion: open or close at once (3.9.6)
  if (d.dataset.anim) return; d.dataset.anim = 1; const closed = sum.offsetHeight + 'px';
  if (d.open) { d.style.height = d.offsetHeight + 'px'; requestAnimationFrame(() => { d.style.height = closed; }); setTimeout(() => { d.open = false; d.style.height = ''; delete d.dataset.anim; }, 310); }
  else { d.style.height = closed; d.open = true; const full = d.scrollHeight + 'px'; requestAnimationFrame(() => { d.style.height = full; }); setTimeout(() => { d.style.height = ''; delete d.dataset.anim; }, 310); }
}, true);

// Switching a view mode (Day/Week, To Do/All/Sent…, Texts/Portal, filter chips): the content glides in instead of jumping.
document.addEventListener('click', (e) => {
  const b = e.target.closest('.seg-toggle button, .comm-filter button, .cat-chip, .msg-switch button, #view-visits header button');
  if (!b || b.dataset.f === 'later' || ['day-changes', 'refresh', 'day-pick'].includes(b.id)) return;   // menus and refresh: the menu moves, not the page
  if (b.classList.contains('on') || b.classList.contains('active') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;   // the tab already shown, or Reduce Motion: nothing moves (3.9.6)
  setTimeout(() => { const v = document.querySelector('.view:not(.hidden)'); if (!v) return;
    v.querySelectorAll(':scope > :not(header)').forEach((x) => { x.classList.remove('swap-in'); void x.offsetWidth; x.classList.add('swap-in'); setTimeout(() => x.classList.remove('swap-in'), 320); }); }, 0);
}, true);
// Tab groups (To Do / All / Sent…, Day / Week, settings tabs): one coloured thumb slides and stretches from the old tab
// to the new one, taking on the new tab's colour on the way, like iOS segmented controls.
function segThumb(g) {
  if (!g.isConnected || !g.getClientRects().length) return;
  let th = g.querySelector(':scope > .seg-thumb'); const on = g.querySelector(':scope > button.on');
  if (!th) { th = document.createElement('rw-thumb'); th.className = 'seg-thumb'; g.append(th); g.classList.add('has-thumb'); th.dataset.first = 1; }
  if (!on) { th.style.opacity = '0'; return; }
  const bg = getComputedStyle(on, null).getPropertyValue('--thumb-bg') || '';
  const x = on.offsetLeft, w = on.offsetWidth, h = on.offsetHeight, y = on.offsetTop;
  if (th.dataset.first) { th.style.transition = 'none'; delete th.dataset.first; }
  Object.assign(th.style, { opacity: '1', transform: `translate(${x}px, ${y}px)`, width: w + 'px', height: h + 'px' });
  th.dataset.f = on.dataset.f || on.dataset.v || ''; th.className = 'seg-thumb ' + (g.classList.contains('comm-filter') ? 'tone-' + (on.dataset.f || 'x') : 'tone-plain');
  if (th.style.transition === 'none') requestAnimationFrame(() => { th.style.transition = ''; });
  void bg;
}
const segObs = new MutationObserver((ms) => { const gs = new Set(); for (const m of ms) { if (m.target.classList && m.target.classList.contains('seg-thumb')) continue; if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((n) => n.classList && n.classList.contains('seg-thumb'))) continue; const g = m.target.closest && m.target.closest('.seg-toggle'); if (g) gs.add(g); } gs.forEach(segThumb); });
function segAll() { document.querySelectorAll('.seg-toggle').forEach((g) => { segThumb(g); if (!g.dataset.obs) { g.dataset.obs = 1; segObs.observe(g, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true }); } }); }
addEventListener('load', () => { segAll(); const go2 = go; go = function (...a) { const r = go2(...a); requestAnimationFrame(segAll); return r; }; });
addEventListener('resize', () => requestAnimationFrame(segAll));
