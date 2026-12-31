/* Sign-in, navigation, status panel and the date picker. */
/* ---------- Boot and sign-in ---------- */
function screen(id) { ['booting', 'onboarding', 'shell'].forEach((s) => $(s).classList.toggle('hidden', s !== id)); }
async function boot() {
  settings = await window.api.getSettings(); info = await window.api.info();
  $('s-login-label').textContent = info.platform === 'darwin' ? 'Open at Login' : 'Start With Windows';
  $('app-version').textContent = `Version ${info.version}`;
  $('up-ver').textContent = `Version ${info.version}`;
  $('p-kbd').textContent = isMac ? '⌘F' : 'Ctrl F';
  accounts = await window.api.accounts();
  // Check for real and sign back in quietly first; only show the sign-in screen for what still needs you.
  // If both look signed in, open straight away and check in the background.
  const verify = window.api.verifyAccounts().catch(() => null);
  // Set up before (or anything connected): straight into the app, always. A service that's down or signed out shows in
  // the status pill and its own screen; it never locks the rest of the app behind the setup screen.
  const returning = !!settings.setupDone || accounts.rxnt.connected || accounts.ringrx.connected;
  if (returning) {
    if (!settings.setupDone) window.api.setSettings({ setupDone: true }).catch(() => {});
    showShell();
    // Opening with old information (computer was off, or the app was closed for a while): show the big sync card.
    window.api.syncStatus().then((st) => { const f = (st && st.fresh) || {}; if (!f.schedule || Date.now() - f.schedule > 30 * 60000) syncEverything(null); }).catch(() => {});
    const v = await verify;
    if (v) { accounts.rxnt.connected = v.rxnt; accounts.ringrx.connected = v.ringrx; }
    return;
  }
  screen('booting');
  const v = await verify;
  if (v) { accounts.rxnt.connected = v.rxnt; accounts.ringrx.connected = v.ringrx; }
  if (allSet()) return showShell();
  showOnboarding();
}
function showOnboarding() {
  screen('onboarding');
  $('rr-user').value = ''; $('rr-pass').value = ''; $('rr-otp').classList.add('hidden'); $('rr-err').textContent = '';
  markStep('step-rxnt', accounts.rxnt.connected); markStep('step-ringrx', accounts.ringrx.connected); markStep('step-gmail', accounts.gmail && accounts.gmail.connected);
  // Returning user: hide what's already working and say plainly what still needs them.
  const returning = !!settings.currentProfile && (accounts.rxnt.connected || accounts.ringrx.connected);
  $('step-rxnt').classList.toggle('hidden', returning && accounts.rxnt.connected);
  $('step-ringrx').classList.toggle('hidden', returning && accounts.ringrx.connected);
  $('step-gmail').classList.toggle('hidden', returning);
  $('ob-title').textContent = returning ? `Sign back in to ${[!accounts.rxnt.connected && 'RxNT', !accounts.ringrx.connected && 'RingRx'].filter(Boolean).join(' and ')}` : 'Welcome';
}
const allSet = () => accounts.rxnt.connected && accounts.ringrx.connected;
function markStep(id, done) {
  $(id).classList.toggle('done', !!done); $(id).querySelector('.done-badge').classList.toggle('hidden', !done);
  $('ob-continue').disabled = !($('step-rxnt').classList.contains('done') && $('step-ringrx').classList.contains('done'));
}
$('ob-rxnt').onclick = async () => {
  $('ob-rxnt').textContent = 'Waiting for RxNT…'; $('ob-rxnt').disabled = true;
  const ok = await window.api.rxntSignIn();
  $('ob-rxnt').textContent = 'Sign in to RxNT'; $('ob-rxnt').disabled = false;
  if (ok) { accounts.rxnt.connected = true; markStep('step-rxnt', true); if (allSet()) showShell(); } else toast('RxNT sign-in was closed.');
};
$('ob-ringrx-form').onsubmit = async (e) => {
  e.preventDefault(); $('rr-err').textContent = ''; $('rr-submit').disabled = true; $('rr-submit').textContent = 'Signing in…';
  const r = await window.api.ringrxLogin({ username: $('rr-user').value.trim(), password: $('rr-pass').value, otp: $('rr-otp').value.trim() });
  $('rr-submit').disabled = false; $('rr-submit').textContent = 'Sign in to RingRx';
  if (r.ok) { $('rr-pass').value = ''; accounts.ringrx = { connected: true, username: r.username }; markStep('step-ringrx', true); if (allSet()) showShell(); return; }
  if (r.code === 'OTP_REQUIRED') { $('rr-otp').classList.remove('hidden'); $('rr-otp').focus(); }
  $('rr-err').textContent = r.error;
};
$('ob-gmail').onclick = async () => {
  $('ob-gmail').textContent = 'Waiting for Google…'; $('ob-gmail').disabled = true;
  const ok = await window.api.gmailSignIn();
  $('ob-gmail').textContent = 'Sign in to Gmail'; $('ob-gmail').disabled = false;
  if (ok) { accounts.gmail = { connected: true }; markStep('step-gmail', true); } else toast('Gmail sign-in was closed. You can do it later in Settings.');
};
$('ob-continue').onclick = showShell;

/* ---------- Shell & navigation ---------- */
let view = 'today', schedMode = 'visits';
// Opening greeting: logo, "Good morning, Maria" and the day in one line, for about 1.2 s. Click or any key skips it.
// Greeting moments (each can be turned off in Settings → You & Alerts → Greetings):
//  · Morning brief: the first time the window is seen each day: greeting + a one-line look at the day; "Let's Go".
//  · Welcome back: after 3+ hours away, a small banner on Today with what came in meanwhile.
//  · Wrap-up: near closing time, a small card with what got done and what's left.
// Never right before a visit (10 minutes), never patient names; Reduce Motion keeps them still.
const dayKey = () => new Date().toDateString();
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const greetingsOn = () => settings.greetings !== false;
function visitSoon() { try { const it = ((dayStore[ymd()] || {}).items || []); return it.some((v) => { const t = new Date(v.start) - Date.now(); return t > -5 * 60000 && t < 10 * 60000 && category(v) !== 'cancelled'; }); } catch { return false; } }
function dayLine() {
  const parts = [];
  try {
    const it = ((dayStore[ymd()] || {}).items || []).filter((v) => category(v) !== 'cancelled');
    const next = it.filter((v) => new Date(v.start) > Date.now()).sort((a, b) => new Date(a.start) - new Date(b.start))[0];
    if (it.length) parts.push(`${it.length} visit${it.length > 1 ? 's' : ''} today${next ? `, next at ${fmtTime(new Date(next.start))}` : ''}`); else if (dayStore[ymd()]) parts.push('No visits today');
  } catch {}
  try {
    const items = todayItems || [];
    const tx = items.filter((i) => i.kind === 'text').length, cl = items.filter((i) => i.kind === 'call').length, fx = items.filter((i) => i.sec === 'faxes').length;
    if (tx) parts.push(`${tx} text${tx > 1 ? 's' : ''}`); if (cl) parts.push(`${cl} missed call${cl > 1 ? 's' : ''}`); if (fx) parts.push(`${fx} fax${fx > 1 ? 'es' : ''} waiting`);
  } catch {}
  return parts.join(' · ');
}
function greet(force) {
  if (!(settings || {}).userName) setTimeout(() => { if (!$('greet')) askWhoUses(); }, 1500);
  if (!greetingsOn() && !force) return;
  if (document.hidden) return;   // started in the background: greeted the first time the window is seen
  if (!force && lsGet('briefDay') === dayKey()) return;
  if (visitSoon()) return;
  if ($('greet')) return;
  lsSet('briefDay', dayKey());
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const full = typeof smartHello === 'function' ? smartHello() : 'Welcome';
  const ci = full.indexOf(', '), word = ci > 0 ? full.slice(0, ci) : full, n = ci > 0 ? full.slice(ci + 2).replace(/\?$/, '') : '', q = /\?$/.test(full) ? '?' : '';
  const el = document.createElement('div'); el.id = 'greet'; el.className = reduce ? 'still' : '';
  el.innerHTML = `<div class="g-card"><img src="../assets/logo.svg" alt="" class="g-logo"><h1>${esc(word)}${n ? `,<br><em>${esc(n)}</em>${q}` : q}</h1><p>${esc(new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}</p><i class="g-line"></i><div class="g-brief" id="g-brief"></div><button class="g-go" id="g-go">Let's Go</button></div>`;
  document.body.appendChild(el);
  const end = () => { if (!el.isConnected || el.classList.contains('out')) return; el.classList.add('out'); setTimeout(() => { el.remove(); if (!(settings || {}).userName) askWhoUses(); }, 650); removeEventListener('keydown', end, true); };
  el.onclick = end; addEventListener('keydown', end, true);
  // The day's line appears once Today has loaded (usually within a second).
  let tries = 0; const fillBrief = () => { const t = dayLine(); if (t) { $('g-brief').textContent = t; $('g-brief').classList.add('in'); } else if (tries++ < 12) setTimeout(fillBrief, 250); };
  setTimeout(fillBrief, 300);
  setTimeout(end, reduce ? 2500 : 4200);
  uiLog && uiLog('greet', { kind: 'morning' });
}
// Welcome back after 3+ hours away (window hidden or the computer unused): a banner on Today, not a takeover.
let awaySince = null;
document.addEventListener('visibilitychange', () => { if (document.hidden) awaySince = Date.now(); else onBack(); });
window.addEventListener('blur', () => { awaySince = awaySince || Date.now(); });
window.addEventListener('focus', () => onBack());
function onBack() {
  const since = awaySince; awaySince = null;
  if (lsGet('briefDay') !== dayKey()) { greet(); return; }
  if (!greetingsOn() || !since || Date.now() - since < 3 * 3600e3) return;
  setTimeout(() => welcomeBack(since), 1200);
}
function welcomeBack(since) {
  if (view !== 'today' || $('wb-banner')) return;
  const newer = (todayItems || []).filter((i) => i.at && new Date(i.at) > since);
  const tx = newer.filter((i) => i.kind === 'text').length, cl = newer.filter((i) => i.kind === 'call').length, other = newer.length - tx - cl;
  const bits = [tx && `${tx} new text${tx > 1 ? 's' : ''}`, cl && `${cl} missed call${cl > 1 ? 's' : ''}`, other && `${other} other thing${other > 1 ? 's' : ''}`].filter(Boolean);
  const nm = ((settings || {}).userName || '').trim();
  const b = document.createElement('div'); b.id = 'wb-banner'; b.className = 'wb-banner';
  b.innerHTML = `<span class="wb-wave">👋</span><span><b>Welcome back${nm ? ', ' + esc(nm) : ''}</b> · ${bits.length ? esc(bits.join(', ')) + ' since ' + esc(fmtTime(new Date(since))) : 'nothing new came in while you were away'}</span><button class="icon-btn" title="Close">${I.x || '×'}</button>`;
  b.querySelector('button').onclick = () => { b.classList.add('out'); setTimeout(() => b.remove(), 300); };
  const hero = document.querySelector('#view-today .hero'); if (hero) hero.after(b);
  setTimeout(() => { if (b.isConnected) { b.classList.add('out'); setTimeout(() => b.remove(), 300); } }, 20000);
}
// Wrap-up near closing time: once a day, a small card (bottom left) with what got done and what's left.
setInterval(async () => {
  try {
    if (!greetingsOn() || document.hidden || lsGet('wrapDay') === dayKey() || visitSoon()) return;
    const end = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number), now = new Date(), endAt = new Date(); endAt.setHours(end[0], end[1] || 0, 0, 0);
    if (now < endAt - 20 * 60000 || now > +endAt + 3 * 3600e3) return;
    lsSet('wrapDay', dayKey());
    const h = await window.api.historyAll({ days: 1 }).catch(() => []), today = new Date().toDateString();
    const done = h.filter((x) => new Date(x.at).toDateString() === today && x.ok);
    const txt = done.filter((x) => x.cat === 'Texts' || x.cat === 'Reviews').length, em = done.filter((x) => x.cat === 'Emails').length, fx = done.filter((x) => /saved to chart|sorted/i.test(x.title)).length;
    const left = (todayItems || []).filter((i) => i.urg !== 'green').length;
    const card = document.createElement('div'); card.className = 'wrap-card';
    card.innerHTML = `<button class="icon-btn wc-x" title="Close">${I.x || '×'}</button><b>Nice work today${(settings || {}).userName ? ', ' + esc((settings || {}).userName) : ''}</b>
      <div class="wc-stats"><span><em>${txt}</em>texts sent</span><span><em>${em}</em>emails</span><span><em>${fx}</em>faxes handled</span></div>
      <p>${left ? `${left} thing${left > 1 ? 's' : ''} left before you go.` : 'Nothing left. Have a good evening!'}</p>${left ? '<button class="btn primary small wc-go">Show Me</button>' : ''}`;
    document.body.appendChild(card);
    const close = () => { card.classList.add('out'); setTimeout(() => card.remove(), 350); };
    card.querySelector('.wc-x').onclick = close;
    if (card.querySelector('.wc-go')) card.querySelector('.wc-go').onclick = () => { close(); go('today'); };
    setTimeout(() => card.isConnected && close(), 60000);
  } catch {}
}, 60000);
// Asked once per computer (after the update): who uses it. Sets the name in greetings and in the activity log.
// Changeable later in Settings → You & Alerts → Your Name.
function askWhoUses() {
  if ((settings || {}).userName || $('overlay').classList.contains('hidden') === false) return;
  openModal(`<div class="who-ask"><img src="../assets/logo.svg" alt="" class="who-logo"><h2>Who uses this computer?</h2><p class="muted">So the app can greet you by name. You can change it later in Settings.</p>
    <div class="who-pick"><button class="who-btn" data-n="Maria"><span>M</span>Maria</button><button class="who-btn" data-n="Almas"><span>A</span>Almas</button></div>
    <div class="who-other"><input id="who-name" placeholder="Someone else? Type a name" maxlength="40"><button class="btn" id="who-ok">Save</button></div></div>`);
  const save = async (n) => { n = String(n || '').trim().slice(0, 40); if (!n) return; settings.userName = n; await window.api.setSettings({ userName: n }); closeModal(); toast(`Hi ${n}!`); if (view === 'today') loadToday(); };
  document.querySelectorAll('.who-btn').forEach((b) => (b.onclick = () => save(b.dataset.n)));
  $('who-ok').onclick = () => save($('who-name').value);
  $('who-name').onkeydown = (e) => { if (e.key === 'Enter') save($('who-name').value); };
}
function showShell() {
  greet();
  screen('shell'); paintConnections(); go('today');
  window.api.spamReview().then((l) => { if (l && l.length) toast(`${l.length === 1 ? 'A number' : l.length + ' numbers'} on your spam list now belong to a patient, so ${l.length === 1 ? 'it was' : 'they were'} taken off: ${l.map(fmtPhone).join(', ')}`); }).catch(() => {});
  window.api.ringrxFrom().then((n) => { sendFrom = n || ''; paintAccountNames(); }).catch(() => {});
}
document.querySelectorAll('.nav[data-view]').forEach((b) => (b.onclick = () => lookMove(() => go(b.dataset.view === 'schedule' ? schedMode : b.dataset.view))));
document.querySelectorAll('.sched-toggle button').forEach((b) => (b.onclick = () => { schedMode = b.dataset.mode; if (schedMode === 'calendar') weekStart = mondayOf(currentDate); go(schedMode); }));
function go(v) {
  if (v === 'alerts' || v === 'desk') v = 'today';
  if (typeof uiLog === 'function') { uiLog('screen', { name: v }); clearTimeout(go._lc); go._lc = setTimeout(() => layoutCheck(v), 2000); }
  if (view === 'faxes' && v !== 'faxes') leaveFaxes();
  view = v; hidePopover();
  // Lists slide in one after another when a screen opens (skipped with Reduce Motion).
  try { const el = document.getElementById('view-' + v); if (el) { el.classList.remove('entering'); void el.offsetWidth; el.classList.add('entering'); clearTimeout(go._en); go._en = setTimeout(() => el.classList.remove('entering'), 900); } } catch {}
  if (v === 'visits' || v === 'calendar') schedMode = v;
  const navKey = v === 'visits' || v === 'calendar' ? 'schedule' : v === 'portal' ? 'texts' : v;   // Messages = Texts + Patient Portal
  paintMsgSwitch(v);
  if (v !== 'chat' && window.api.chatViewing) window.api.chatViewing(false);
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === navKey));
  document.querySelectorAll('.sched-toggle button').forEach((b) => b.classList.toggle('on', b.dataset.mode === v));
  document.querySelectorAll('.view').forEach((x) => x.classList.toggle('hidden', x.id !== 'view-' + v));
  $('actionbar').style.display = v === 'visits' ? '' : 'none';
  lookView(v);
  $('content').scrollTop = 0; document.querySelectorAll('.view:not(.hidden) .vscroll').forEach((x) => { x.scrollTop = 0; });
  ({ today: loadToday, visits: () => loadDay(currentDate), calendar: () => loadWeek(weekStart || mondayOf(currentDate)), patients: () => loadPatients(), history: () => loadHistory(), tracking: () => loadTracking(), chat: () => loadChat(), texts: loadTexts, portal: loadPortal, emails: () => loadEmails(), calls: loadCalls, rx: loadRx, faxes: loadFaxes, settings: () => { if (typeof showSettingsTab === 'function') showSettingsTab('connections'); return loadSettings(); } }[v] || (() => {}))();
}
window.api.onNav((v) => { if (v === 'checkout') { go('today'); openCheckout(); } else go(v); });   // Wrap Up waits for Today itself (3.10)
window.api.onNavDate((d) => openDay(d));
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    const box = { texts: 'tx-search', calls: 'ca-search', emails: 'em-search' }[view];
    if (box) $(box).focus(); else { if (view !== 'patients') go('patients'); setTimeout(() => $('p-search').focus(), 30); }
  }
  // Escape closes only the top layer: a menu first, then the sync card, then the box (an email asks first).
  if (e.key === 'Escape') {
    if (document.querySelector('.ask-overlay')) return;   // the app's own question box handles its own Escape
    if (!$('popover').classList.contains('hidden')) { hidePopover(); return; }
    if (document.querySelector('.more-menu:not(.hidden)')) return;   // closed by core.js
    if ($('sync-veil').classList.contains('show')) { syncSmall(); return; }
    if (!$('overlay').classList.contains('hidden')) { if ($('ec-x') && $('modal').querySelector('.em-compose')) $('ec-x').click(); else if (!modalLocked()) closeModal(); }
  }
});

/* ---------- Status: one quiet line; details on click ---------- */
const minsAgo = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago`; };
// Badges: a small roll when the number changes (not on first paint).
function navBadge(id, n) { const el = $(id); if (!el) return; const was = el.textContent; el.textContent = n || ''; el.classList.toggle('hidden', !n); if (was && String(n || '') !== was) { el.classList.remove('roll'); void el.offsetWidth; el.classList.add('roll'); } }
// Emails waiting = inbox emails from the last 14 days that aren't ours or promotions (same as Emails → To Do and Today's Emails lane).
const emailTodo = (st) => { const G = (st && st.gmail) || {}; return G.connected && G.hasKey ? (G.todo != null ? G.todo : G.unread || 0) : 0; };
function paintSync(st) {
  if (st) lastSync = st; st = lastSync; if (!st) return;
  const N = st.needs || {};
  // While Today's numbers are fresh, the sidebar shows exactly those (same counts as the lanes); otherwise the sync's.
  if (!(typeof laneCounts !== 'undefined' && laneCounts && Date.now() - laneCounts.at < 5 * 60000)) {
    navBadge('nb-calls', N.calls); navBadge('nb-rx', ((st.rx || {}).count || 0) + ((st.rx || {}).work || 0)); navBadge('nb-faxes', (st.faxes || {}).count || 0); navBadge('nb-emails', emailTodo(st)); msgCounts.portal = (st.portal || {}).waiting || 0; msgCounts.texts = N.texts || 0; navBadge('nb-texts', msgCounts.texts + msgCounts.portal); paintMsgSwitch();
  }
  paintSchedCount({ email: st.outboxEmail, text: st.outboxText });
  window.__lastSync = st;
  const G = st.gmail || {}, P = st.patients || {};
  // The one line: green when all is well, otherwise the first thing that needs you.
  const backupFailed = st.backup && st.backup.ok === false && st.backup.failedAt && Date.now() - new Date(st.backup.failedAt) < 2 * 864e5;
  const problem = st.locked ? 'Saved data locked · restart the app' : !st.rxnt ? 'RxNT sign-in needed' : !st.ringrx ? 'RingRx sign-in needed' : !G.connected ? 'Gmail sign-in needed' : (st.alerts || {}).lastError ? 'Can\'t reach RxNT · retrying' : (st.messages || {}).error === 'failed' ? 'Can\'t reach RingRx · retrying' : backupFailed ? 'Backup failed · see Settings' : null;
  // Same source as Settings → Connections: the real checks. Red first, then amber; a source that isn't set up is named.
  const A = st.accounts || {}, NAMES = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity' };
  const red = Object.keys(NAMES).find((k) => (A[k] || {}).level === 'red'), amber = Object.keys(NAMES).find((k) => (A[k] || {}).level === 'amber');
  // The one status per account (worked out in the app's main process): needs you first, then can't confirm.
  const off = Object.keys(NAMES).find((k) => (A[k] || {}).state === 'offline');
  const accProblem = st.locked ? '' : red ? (A[red].short || `${NAMES[red]} sign-in needed`) : amber ? (A[amber].short || `${NAMES[amber]}: ${A[amber].why || 'needs a look'}`) : off ? A[off].short : '';
  const notSetUp = Object.keys(NAMES).filter((k) => (A[k] || {}).why === 'not set up').map((k) => NAMES[k]);
  // The long patient-list refresh runs quietly (its progress is in Settings → Accounts), so it never holds "Syncing…".
  const working = busy.high || (busy.low && !P.running) || (st.messages || {}).running;
  const issue = (st.locked && problem) || accProblem || problem;
  $('status-line').className = 'status-line ' + (issue ? 'warn' : working ? 'busy' : 'on');
  // "Synced" only with a real, confirmed read behind it; until then it says it's still checking.
  const proven = (st.fresh || {}).schedule, pendingAcc = Object.keys(NAMES).find((k) => ['checking', 'retrying'].includes((A[k] || {}).state));
  $('status-text').textContent = issue || (working ? 'Syncing…' : !proven ? 'Checking connections…' : pendingAcc ? (A[pendingAcc].short || 'Checking…') : `${notSetUp.length ? 'Synced · ' + notSetUp.join(', ') + ' not set up' : 'Synced'} · ${minsAgo(new Date(proven).toISOString())}`); $('status-line').title = $('status-text').textContent;
}
async function paintConnections() { const st = await window.api.syncStatus(); accounts.rxnt.connected = st.rxnt; accounts.ringrx.connected = st.ringrx; paintSync(st); }
window.api.onSync((st) => { paintSync(st); if (view === 'today' && typeof paintNeeds === 'function') paintNeeds(st); if (!st.patients.running && view === 'patients') loadPatients(true); if (view === 'settings') paintSyncTimes(); });
setInterval(() => paintSync(), 30000);
// The status line only shows status; details and resync live in Settings → Sync.
// Sync / Check everything: a small card with the Ruhwell mark filling with teal as each part finishes,
// and a checklist beside it. Progress is real (parts done), not a guessed percentage. Never blocks the app.
const MARK = '<rect y="43.34" width="43.16" height="43.16" rx="2.88"/><rect x="47.48" y="87.31" width="43.16" height="43.16" rx="2.88"/><path d="m131.62,43.56h-34.99s-2.43,0-2.43,0c-.04,0-.08,0-.13.01h-3.15v-3.17s.01-.07.01-.11v-.99s0-36.43,0-36.43C90.93,1.28,89.65,0,88.06,0h-37.42c-.92,0-1.73.43-2.24,1.1v.02c-.35.41-.61.93-.61,1.51,0,25.41,2.98,43.69,21.68,62.39s37.39,21.67,62.44,21.67c.56,0,1.06-.26,1.45-.6h.02c.67-.51,1.1-1.32,1.1-2.24v-37.41c.01-1.59-1.28-2.88-2.87-2.88Z"/>';
const SYNC_PARTS = [['schedule', 'RxNT schedule'], ['rx', 'Prescriptions & To-Do'], ['portal', 'Portal messages'], ['comms', 'Texts & calls'], ['gmail', 'Email'], ['faxes', 'Faxes']];
let syncCardBusy = null, syncTimers = [];
$('side-sync').onclick = async () => { const b = $('side-sync'); if (b.classList.contains('spin')) return; b.classList.add('spin'); try { await syncEverything(null, { big: false }); } finally { b.classList.remove('spin'); } };
// Big sync card: centered over a soft blur so it's obvious something is happening. "Keep Working" (or a click
// anywhere outside it, or Escape) tucks it into the corner; it never stops you from working.
function syncSmall() { $('sync-card').classList.remove('big'); $('sync-veil').classList.remove('show'); }
$('sync-veil').onclick = syncSmall;
// The status line opens the connection details (Settings → Connections).
// The status sits inside the activity pill; clicking the pill opens its list (no jump to Settings).
async function syncEverything(only, opts = {}) {
  if (syncCardBusy) { if (opts.big) { $('sync-card').classList.add('show', 'big'); $('sync-veil').classList.add('show'); } return syncCardBusy; }
  const parts = SYNC_PARTS.filter(([k]) => !only || only.includes(k));
  const card = $('sync-card');
  // A new run cancels the previous run's hide timers and its click action.
  syncTimers.forEach(clearTimeout); syncTimers = []; card.onclick = null;
  card.innerHTML = `<div class="sc-mark"><svg viewBox="-4 -4 142.5 138.5" aria-hidden="true"><defs><clipPath id="sc-clip">${MARK}</clipPath><linearGradient id="sc-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b8d86"/><stop offset="1" stop-color="#7c9a57"/></linearGradient></defs>
      <g class="sc-base">${MARK}</g><g clip-path="url(#sc-clip)"><g class="sc-fill" style="transform:translateY(131px)"><path class="sc-wave" d="M-140 0 q17.5 -7 35 0 t35 0 t35 0 t35 0 t35 0 t35 0 t35 0 t35 0 V140 H-140Z"/></g></g></svg></div>
    <div class="sc-body"><b class="sc-title">Syncing…</b><ul>${parts.map(([k, l]) => `<li data-k="${k}"><i></i><span>${l}</span><em></em></li>`).join('')}</ul><button class="btn small sc-keep" type="button">Keep Working</button></div>`;
  // One place for status (3.9.9): a quick sync shows only in the activity pill; the card appears when it was asked for big
  // (start-up, Sync Everything), or if a quick sync finds a problem.
  card.className = 'sync-card' + (opts.big ? ' show big' : '');
  $('sync-veil').classList.toggle('show', !!opts.big);
  card.querySelector('.sc-keep').onclick = (e) => { e.stopPropagation(); syncSmall(); };
  const fill = card.querySelector('.sc-fill');
  let done = 0; const total = parts.length, bad = [];
  const sjob = jobStart('sync', only && only.length === 1 ? `Checking ${(SYNC_PARTS.find(([k]) => k === only[0]) || [, 'one source'])[1]}` : 'Syncing everything', null); jobStep(sjob, `Syncing · 0 of ${total}`);
  const level = () => { fill.style.transform = `translateY(${131 - (131 + 8) * (done / total)}px)`; jobStep(sjob, done < total ? `Syncing · ${done} of ${total}` : "Syncing · finishing"); };
  // Running starts now; only the slide-in is staggered, so a row that finished early never starts spinning again.
  card.querySelectorAll('li').forEach((li) => li.classList.add('run'));
  requestAnimationFrame(() => card.querySelectorAll('li').forEach((li, i) => setTimeout(() => li.classList.add('in'), i * 70)));
  window.api.syncPatients();
  syncCardBusy = Promise.all(parts.map(async ([k, label]) => {
    let r; try { r = await window.api.syncPart(k); } catch { r = { ok: false, reason: "couldn't load" }; }
    const li = card.querySelector(`li[data-k="${k}"]`);
    li.classList.remove('run'); li.classList.add(r.off ? 'off' : r.ok ? 'ok' : r.soft ? 'off' : 'bad');
    if (r.off) li.querySelector('em').textContent = 'not set up';
    else if (r.soft) li.querySelector('em').textContent = r.reason || 'still checking';   // nothing proven yet, not a failure
    else if (!r.ok) { li.querySelector('em').textContent = r.reason || "couldn't load"; bad.push(label); }
    done++; level();
  })).then(() => {
    const t = card.querySelector('.sc-title');
    const soft = card.querySelectorAll('li.off em').length && [...card.querySelectorAll('li.off em')].some((e) => e.textContent && e.textContent !== 'not set up');
    t.textContent = bad.length ? `${bad.length} need${bad.length === 1 ? 's' : ''} attention` : soft ? 'Still checking' : 'All up to date';
    jobEnd(sjob, bad.length ? 'failed' : 'ok', bad.length ? `${bad.join(', ')} couldn't load` : soft ? 'Some still checking' : 'All up to date');
    card.classList.add(bad.length ? 'warn' : 'done'); if (bad.length) card.classList.add('show');
    paintConnections(); if (view === 'today') loadToday();
    syncTimers.push(setTimeout(syncSmall, bad.length ? 2500 : 1400), setTimeout(() => card.classList.remove('show'), bad.length ? 9000 : 3200));
    card.onclick = () => { syncSmall(); card.classList.remove('show'); if (bad.length) { go('settings'); setTimeout(() => typeof showSettingsTab === 'function' && showSettingsTab('connections'), 50); } };
  }).finally(() => { syncCardBusy = null; });
  return syncCardBusy;
}

/* ---------- Date popover ---------- */
let popMonth = null;
const knownDays = {}, knownCancels = {};   // visits per day (dots) and days with cancellations, from what the app has read
function hidePopover() { $('popover').classList.add('hidden'); $('popover').classList.remove('cal-pop'); delete $('popover').dataset.owner; }
function showDatePopover(anchor) {
  const [y, m] = popMonth.split('-').map(Number), first = new Date(y, m - 1, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  let cells = ''; for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const s = ymd(d); cells += `<button data-d="${s}" class="${d.getMonth() !== m - 1 ? 'out' : ''} ${s === ymd() ? 'today' : ''} ${s === currentDate ? 'sel' : ''} ${d.getDay() === 0 || d.getDay() === 6 ? 'wkend' : ''} ${knownCancels[s] ? 'has-cancel' : ''}">${d.getDate()}${knownDays[s] > 0 ? `<span class="dots">${'<i></i>'.repeat(Math.min(3, Math.ceil(knownDays[s] / 3)))}</span>` : ''}</button>`; }
  const P = $('popover');
  P.innerHTML = `<div class="mini-head"><button id="pm-prev"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><b>${first.toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><button id="pm-next"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></div>
    <div class="mini-grid">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<span>${x}</span>`).join('')}${cells}</div>
    <div class="popover-actions"><button class="btn link" id="pm-today">Today</button></div>`;
  P.firstElementChild.closest('#popover').classList.add('cal-pop');
  const r = anchor.getBoundingClientRect(); P.style.top = `${r.bottom + 6}px`; P.style.left = `${Math.max(12, r.left + r.width / 2 - 134)}px`; P.classList.remove('hidden');
  $('pm-prev').onclick = () => { popMonth = ymd(new Date(y, m - 2, 1)).slice(0, 7); showDatePopover(anchor); };
  $('pm-next').onclick = () => { popMonth = ymd(new Date(y, m, 1)).slice(0, 7); showDatePopover(anchor); };
  $('pm-today').onclick = () => { hidePopover(); loadDay(ymd()); };
  P.querySelectorAll('.mini-grid button').forEach((b) => (b.onclick = () => { hidePopover(); loadDay(b.dataset.d); }));
}
document.addEventListener('mousedown', (e) => { if (!$('popover').contains(e.target) && !e.target.closest('#day-pick')) hidePopover(); });
$('day-pick').onclick = (e) => { if (!$('popover').classList.contains('hidden')) return hidePopover(); popMonth = currentDate.slice(0, 7); showDatePopover(e.currentTarget); };


/* ---------- Automatic updates: a quiet note when a new version is ready ---------- */
function paintUpdate(st) {
  const b = $('update-ready'), ready = st && st.status === 'ready', avail = st && st.status === 'available';
  b.classList.toggle('hidden', !(ready || avail));
  if (ready) b.innerHTML = `${I.check}<span>Update ready (${esc(st.version)})<small>Restart to finish</small></span>`;
  if (avail) b.innerHTML = `${I.check}<span>Update available (${esc(st.version)})<small>Download, then drag to Applications</small></span>`;
  // Settings > Updates
  const MSG = { checking: 'Checking…', downloading: `Downloading version ${st && st.version}…`, current: "You're on the latest version.",
    ready: `Version ${st && st.version} is ready. Restart to finish.`, available: `Version ${st && st.version} is out. Download it, quit this app, then drag the new one to Applications.`, error: `Couldn't check for updates${st && st.error ? ` (${String(st.error).split('\n')[0].slice(0, 90)})` : ''}. It tries again on its own.`,
    idle: 'The app checks on its own every few hours and downloads quietly.' };
  if ($('up-msg')) {
    $('up-msg').textContent = (st && st.status === 'unavailable') ? st.error : MSG[(st && st.status) || 'idle'] || MSG.idle;
    $('up-restart').classList.toggle('hidden', !(ready || avail));
    $('up-restart').textContent = avail ? 'Download update' : 'Restart to update';
    $('up-check').disabled = !!st && (st.status === 'checking' || st.status === 'downloading');
  }
}
if ($('up-ver')) {
  $('up-check').onclick = async () => paintUpdate(await window.api.updateCheck());
  $('up-restart').onclick = () => window.api.updateRestart();
}
// A ready update asks once, clearly: "Restart Now" or "Later" (Later asks again the next morning; it also installs
// whenever the app restarts). The small sidebar button stays as a reminder.
function updateCard(st) {
  if (!st || st.status !== 'ready') return;
  let snooze = ''; try { snooze = localStorage.getItem('upLater') || ''; } catch {}
  const today = new Date().toDateString();
  if (snooze === `${st.version}|${today}` || document.getElementById('up-card')) return;
  const c = document.createElement('div'); c.id = 'up-card';
  c.innerHTML = `<div class="uc-ic">${I.check}</div><div class="uc-w"><b>Version ${esc(st.version)} is ready</b><small>Restart to finish updating. It takes a few seconds.</small></div><button class="btn" id="uc-later">Later</button><button class="btn primary" id="uc-now">Restart Now</button>`;
  document.body.appendChild(c); requestAnimationFrame(() => c.classList.add('show'));
  $('uc-now').onclick = () => window.api.updateRestart();
  $('uc-later').onclick = () => { try { localStorage.setItem('upLater', `${st.version}|${today}`); } catch {} c.classList.remove('show'); setTimeout(() => c.remove(), 200); };
}
window.api.onUpdate((st) => { paintUpdate(st); updateCard(st); });
window.api.updateStatus().then((st) => { paintUpdate(st); updateCard(st); });
$('update-ready').onclick = () => window.api.updateRestart();

/* ---------- Clock (approved Dec 2): a porcelain dial with all minute marks, the home city and date under it, up to two
   other cities in sage boxes (deep teal after 6 PM there), and the timer living in the dial: a terracotta ring that
   shrinks, the time left in the lower half, and a terracotta "Timer" pill (hourglass + "left") so it never reads as
   another city's time. Brand colours only. ---------- */
const CITIES = [['Las Vegas', 'America/Los_Angeles'], ['Los Angeles', 'America/Los_Angeles'], ['Phoenix', 'America/Phoenix'], ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'], ['New York', 'America/New_York'], ['Honolulu', 'Pacific/Honolulu'], ['London', 'Europe/London'], ['Dubai', 'Asia/Dubai'], ['Lahore', 'Asia/Karachi'], ['Karachi', 'Asia/Karachi'], ['Islamabad', 'Asia/Karachi'], ['Delhi', 'Asia/Kolkata'], ['Toronto', 'America/Toronto'], ['Houston', 'America/Chicago'], ['Dallas', 'America/Chicago'], ['Seattle', 'America/Los_Angeles'], ['Riyadh', 'Asia/Riyadh'], ['Paris', 'Europe/Paris']];
const HOURGLASS = '<svg viewBox="0 0 24 24"><path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/></svg>';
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
      + (c.zones.length ? '' : `<button class="dc-zone dc-addcity" id="dc-addcity" title="Show another city's time"><small>City</small><b>+ Add</b></button>`)
      + `<button class="dc-timer" id="dc-timer" title="Start a timer">${HOURGLASS}<span class="lbl">Timer</span></button>`;
  const was = $('clock').classList.contains('timing');
  $('clock').classList.toggle('timing', !!st.running); $('clock').classList.toggle('paused', !!(st.running && st.paused));
  // Clock → timer: the face warms to terracotta while the wedge sweeps open to the time left; back again on stop.
  if (!!st.running !== was) { $('clock').classList.remove('to-timer', 'to-clock'); void $('clock').offsetWidth; $('clock').classList.add(st.running ? 'to-timer' : 'to-clock'); if (st.running) wedgeAnim = Date.now(); clearTimeout(paintZones.t); paintZones.t = setTimeout(() => $('clock').classList.remove('to-timer', 'to-clock'), 800); }
  if ($('dc-row').dataset.k !== html2) { $('dc-row').dataset.k = html2; $('dc-row').innerHTML = html2;
    const tap = (b) => { b.classList.remove('tapped'); void b.offsetWidth; b.classList.add('tapped'); };
    if ($('dc-add')) { $('dc-add').onclick = (e) => { tap(e.currentTarget); $('tm-add').click(); }; $('dc-pause').onclick = (e) => { tap(e.currentTarget); $('tm-pause').click(); }; $('dc-stop').onclick = (e) => { tap(e.currentTarget); $('tm-stop').click(); }; }
    $('dc-row').querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => zoneMenu(b, +b.dataset.z)));
    if ($('dc-timer')) $('dc-timer').onclick = (e) => timerMenu(e.currentTarget);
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
function timerMenu(btn) {
  const st = typeof tmLast !== 'undefined' ? tmLast : { running: false };
  if (!st.running) { $('tm-start').onclick({ currentTarget: btn }); return; }
  const P = $('popover'), r = btn.getBoundingClientRect();
  P.dataset.owner = 'timer-run';
  P.innerHTML = `<div class="menu"><button data-a="p">${st.paused ? 'Resume' : 'Pause'}</button><button data-a="stop">Stop Timer</button></div>`;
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

// Narrow windows: clicking a row in a list opens the item full width; "← Back" returns to the list.
document.querySelectorAll('.split.comms, #view-patients .split').forEach((sp) => {
  const back = document.createElement('button'); back.className = 'pane-back'; back.type = 'button'; back.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Back';
  back.onclick = () => sp.classList.remove('open-item'); sp.appendChild(back);
  const list = sp.firstElementChild;
  list.addEventListener('click', (e) => { if (e.target.closest('button[data-id], .trow-btn, .em-row, [data-key], [data-phone], .pt-row')) sp.classList.add('open-item'); });
});

// Every sidebar button keeps its name for screen readers and as a hover label, also in the compact (icons-only) sidebar.
document.querySelectorAll('.sidebar .nav').forEach((b) => { const n = (b.querySelector('.nl') || {}).textContent; if (n) { b.setAttribute('aria-label', n); if (!b.title) b.title = n; } });
// The sync line's text is also its hover label (the compact sidebar shows only the dot).
new MutationObserver(() => { const t = $('status-text'); if (t) $('status-line').title = t.textContent; }).observe($('status-text'), { childList: true, characterData: true, subtree: true });

setInterval(() => window.api.updateStatus().then(updateCard).catch(() => {}), 36e5);

/* Messages (Almas, Dec 2): one sidebar entry; a switch at the top of the page moves between Texts and Patient Portal,
   each with its own count. */
const msgCounts = { texts: 0, portal: 0 };
// Texts | Patient Portal: one switch, same size on both pages; the white thumb slides from the old side to the new.
let msgPrev = null;
function paintMsgSwitch(v) {
  v = v || (typeof view !== 'undefined' ? view : ''); const from = msgPrev && msgPrev !== v ? msgPrev : v; msgPrev = v;
  for (const id of ['tx-msgsw', 'pm-msgsw']) { const el = $(id); if (!el) continue;
    el.dataset.on = from;
    el.innerHTML = `<button data-v="texts" class="${v === 'texts' ? 'on' : ''}">Texts${msgCounts.texts ? ` <i>${msgCounts.texts}</i>` : ''}</button><button data-v="portal" class="${v === 'portal' ? 'on' : ''}">Patient Portal${msgCounts.portal ? ` <i>${msgCounts.portal}</i>` : ''}</button>`;
    el.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { if (b.dataset.v !== view) go(b.dataset.v); }));
    if (from !== v) requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.on = v; })); }
}
// Each section's subtitle names the account it reads (Almas, Dec 2): Doximity sign-in, RingRx login, Gmail address.
function paintAccountNames(st) {
  st = st || window.__lastSync || {}; const rr = (typeof accounts !== 'undefined' && accounts.ringrx && accounts.ringrx.username) || '';
  const set = (id, v) => { const e = $(id); if (e) { if (v) e.dataset.acct = v; else delete e.dataset.acct; } };
  set('fx-sub', st.faxUser ? `Doximity · ${st.faxUser}` : '');
  // RingRx texts and calls go out from the practice number, not the login (Almas, Dec 14): show the number, the login only until it's known.
  const rx = sendFrom ? `RingRx · ${fmtPhone(sendFrom)}` : rr ? `RingRx · ${rr}` : '';
  set('cl-range-label', rx); set('tx-range-label', rx);
}
window.api.onSync((st) => { paintAccountNames(st); if (st && st.ringrx && !sendFrom && !paintAccountNames.asking) { paintAccountNames.asking = true; window.api.ringrxFrom().then((n) => { sendFrom = n || ''; if (n) paintAccountNames(); }).catch(() => {}).finally(() => setTimeout(() => { paintAccountNames.asking = false; }, 60000)); } });
window.api.syncStatus().then(paintAccountNames).catch(() => {});

// A pop-up the computer refused (Mac without a developer signature): shown here instead, so nothing is missed.
window.api.onNotice((n) => { if (n && n.title) toast(`${n.title}: ${n.body || ''}`.replace(/:\s*$/, '')); });
