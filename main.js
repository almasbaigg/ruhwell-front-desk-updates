const { app, BrowserWindow, ipcMain, shell, nativeImage, Tray, Menu, dialog, Notification, powerMonitor, powerSaveBlocker, net, globalShortcut, session } = require('electron');
// Requests from the app's screens are answered only for the app's own pages: the main page gets everything, the
// quick-capture page only its three. Anything else asking (another page, a frame inside a page) is refused.
{
  const { pathToFileURL } = require('url'), pth = require('path');
  const MAIN_PAGE = pathToFileURL(pth.join(__dirname, 'renderer', 'index.html')).href, CAP_PAGE = pathToFileURL(pth.join(__dirname, 'renderer', 'capture.html')).href;
  const CAP_OK = new Set(['capture:close', 'checklist:add', 'checklist:parse']);
  const pageOf = (e) => { try { const f = e.senderFrame; if (!f || f.parent) return ''; return String(f.url || '').split('#')[0].split('?')[0]; } catch { return ''; } };
  const allowed = (e, ch) => { const u = pageOf(e); return u === MAIN_PAGE || (u === CAP_PAGE && CAP_OK.has(ch)); };
  const h = ipcMain.handle.bind(ipcMain), o = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (ch, fn) => h(ch, (e, ...a) => { if (!allowed(e, ch)) throw new Error('Not allowed'); return fn(e, ...a); });
  ipcMain.on = (ch, fn) => o(ch, (e, ...a) => { if (allowed(e, ch)) return fn(e, ...a); });
}
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
// 3.11.1: a size limit for the website caches (Almas, Dec 21). The hidden RxNT and Doximity windows reload their pages
// every few minutes, and each partition's HTTP cache grew to hundreds of MB within days (1.5 GB on Maria's Mac, mostly
// Partitions/rxnt-*/Cache/Cache_Data). 80 MB each is plenty for fast page loads; sign-ins and cookies are separate.
app.commandLine.appendSwitch('disk-cache-size', String(80 * 1048576));

// App data lives in "Ruhwell Front Desk Data" next to the .exe on Windows (standard Application
// Support folder on Mac). Data from the old "Ruhwell Messenger" name is carried over once.
function migrateFrom(oldDirs, newDir) {
  if (fs.existsSync(path.join(newDir, 'settings.json'))) return;
  const old = oldDirs.find((d) => fs.existsSync(path.join(d, 'settings.json')));
  if (!old) return;
  try { fs.mkdirSync(newDir, { recursive: true }); fs.cpSync(old, newDir, { recursive: true }); } catch {}
}
if (process.platform === 'win32' && app.isPackaged) {
  // Data lives in the Windows profile (AppData), so installs and automatic updates never touch it.
  // Older versions kept it next to the .exe (zip builds) with a safety copy in AppData: bring that over once.
  const dataDir = path.join(app.getPath('appData'), 'Ruhwell Front Desk', 'Data');
  const base = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  migrateFrom([
    path.join(base, 'Ruhwell Front Desk Data'),
    path.join(app.getPath('appData'), 'Ruhwell Front Desk', 'Data copy'),
    path.join(base, 'Ruhwell Messenger Data'),
  ], dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  app.setPath('userData', dataDir);
} else if (app.isPackaged) {
  const dataDir = path.join(app.getPath('appData'), 'Ruhwell Front Desk');
  migrateFrom([path.join(app.getPath('appData'), 'Ruhwell Messenger')], dataDir);
  app.setPath('userData', dataDir);
}

const store = require('./store');
// 3.9.8: saved data is unlocked (and older files moved to the new keychain format, once) before anything else
// starts, so every "when ready" step below runs after it.
{ const ready0 = app.whenReady.bind(app), unlocked = ready0().then(() => store.raw.unlock()).then(() => {}, () => {}); app.whenReady = () => unlocked; }
const { ymd, d10, attended, cxOrMissed } = require('./shared');
const rxnt = require('./rxnt-reader');
const ringrx = require('./ringrx');
const watcher = require('./watcher');
const changes = require('./changes');
const textSender = require('./outbox-text');
const tracking = require('./tracking');
const comms = require('./comms');
const activity = require('./activity');
// Safety net: a background failure (OCR, a site reader) should never put an error box in front of Maria.
process.on('uncaughtException', (e) => { try { diag('app', 'error', { msg: String(e && e.message || e).slice(0, 200), at: where(e) }); console.error(e); activity.add('app', 'error', { msg: String(e && e.message || e).slice(0, 200) }, false); } catch {} });
// Where it happened: the first app file and line in the stack (file names only, never data).
const where = (e) => { const m = String((e && e.stack) || '').split('\n').map((l) => l.match(/([\w.-]+\.js):(\d+)/)).find(Boolean); return m ? `${m[1]}:${m[2]}` : ''; };
process.on('unhandledRejection', (e) => { try { console.error(e); diag('app', 'error', { msg: String((e && e.message) || e).slice(0, 160), at: where(e), kind: 'promise' }); } catch {} });
const faxes = require('./faxes');
const inapp = require('./inapp');
const ocr = require('./ocr');
const gapi = require('./gmailapi');
// Emails from patients always count as To Do, whatever Gmail's category (kept for a minute; the list is local).
{ let kc = null, kAt = 0; gapi.setKnown(() => { if (kc && Date.now() - kAt < 60000) return kc; kAt = Date.now(); kc = new Set();
  try { for (const p of Object.values(store.patients.all() || {})) for (const e of [p.email, p.emailTyped]) if (e) kc.add(String(e).trim().toLowerCase()); } catch {} return kc; }); }
const outbox = require('./outbox');
const { diag, prune: pruneDiag, scrub, rawLines: diagLines } = require('./diag');
require('./main/actionlog')(ipcMain, diag);   // 3.13: every request from a screen is logged (name, time, worked or not; never what was in it)
// Email: Google's own sign-in (read, reply, send from hello@). Without the key file it reports "no key" (Settings → Email
// loads it). The old browser-window inbox count (gmail.js) was retired in 3.9.4: both computers have the key.
const mail = {
  check: () => gapi.check(),
  status: () => gapi.status(),
  signIn: async () => (gapi.hasKey() ? !!(await gapi.signIn()).ok : false),
  signOut: async () => gapi.signOut(),
};
const checklist = require('./checklist');
const rxtasks = require('./rxtasks');
const backups = require('./backups');
const timer = require('./timer');
const migrations = require('./migrations');
const updater = require('./updater');

let win, tray, quitting = false;
const startHidden = process.argv.includes('--hidden');
const isMac = process.platform === 'darwin';
const icon = () => nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon-256.png'));

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWindow());

function createWindow() {
  // Roomy by default (about 90% of the screen, centered); after that, the size and place you left it.
  const { screen } = require('electron');
  const wa = screen.getPrimaryDisplay().workArea, saved = store.settings.get().windowBounds;
  const onScreen = saved && screen.getAllDisplays().some((d) => saved.x >= d.workArea.x - 40 && saved.y >= d.workArea.y - 40 && saved.x + 200 < d.workArea.x + d.workArea.width && saved.y + 100 < d.workArea.y + d.workArea.height);
  // Never bigger than the screen's usable area (high display scaling can make that smaller than our minimum).
  const minW = Math.min(1040, wa.width), minH = Math.min(660, wa.height);
  // Default shape (Almas, Dec 2): 16:10, about 92% of the screen, centered.
  const def = defaultSize(wa, minW, minH), w0 = def.width, h0 = def.height;
  const fit = (b) => ({ ...b, width: Math.min(b.width, wa.width), height: Math.min(b.height, wa.height) });
  const bounds = onScreen ? fit(saved) : { width: w0, height: h0, x: wa.x + Math.round((wa.width - w0) / 2), y: wa.y + Math.round((wa.height - h0) / 2) };
  win = new BrowserWindow({
    ...bounds, minWidth: minW, minHeight: minH, show: !startHidden,
    // Mac: a translucent native sidebar (like Finder and Mail); the content area paints its own background.
    backgroundColor: isMac ? '#00000000' : '#f1eae1', title: 'Ruhwell Front Desk', icon: icon(),
    ...(isMac ? { vibrancy: 'sidebar', visualEffectState: 'active' } : {}),
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    titleBarOverlay: isMac ? undefined : { color: '#00000000', symbolColor: '#00444a', height: 40 },   // see-through, so the window buttons sit on whatever is behind them in either look
    trafficLightPosition: { x: 18, y: 16 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, plugins: true },   // plugins: the built-in PDF viewer for fax previews
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Mac screens show everything larger than a Windows PC at the same window size; scale the app down a touch
  // there so it has the same breathing room (Almas: it looked oversized on the MacBook).
  if (isMac) win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(store.settings.get().macZoom || 0.9));
  if (startHidden) win.once('ready-to-show', () => win.hide());
  win.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
  // The main window only ever shows the app's own page (it has the full bridge); any other file or web address is
  // blocked here, and web links open in the browser.
  const own = require('url').pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href;
  win.webContents.on('will-navigate', (e, url) => { if (url.split('#')[0].split('?')[0] === own) return; e.preventDefault(); if (/^https?:/i.test(url)) openLink(url); });
  // Tray options: close and/or minimize keep the app running in the tray (alerts keep working).
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });   // always keeps running (alerts and sends continue)
  win.on('minimize', (e) => { if (store.settings.get().minimizeToTray) { e.preventDefault(); win.hide(); } });
  win.on('focus', () => syncSoon());   // coming back to the app catches up anything stale
  let saveT = null;
  const remember = () => { clearTimeout(saveT); saveT = setTimeout(() => { if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return; const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds(); store.settings.set({ ...store.settings.get(), windowBounds: b, windowMax: win.isMaximized() }); }, 600); };
  win.on('resize', remember); win.on('move', remember); win.on('maximize', remember); win.on('unmaximize', remember);
  // Window size and screen scaling in the diagnostics log (helps with layout problems on each computer).
  let sizeT = null;
  const logSize = () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (!win || win.isDestroyed()) return; const [w, h] = win.getSize(), d = screen.getDisplayMatching(win.getBounds()); diag('app', 'window', { w, h, scale: d.scaleFactor, screen: `${d.workArea.width}x${d.workArea.height}`, max: win.isMaximized(), dark: require('electron').nativeTheme.shouldUseDarkColors }); }, 1500); };
  win.on('resize', logSize); win.once('ready-to-show', logSize);
  // Which screen the window is on, and screens appearing, disappearing or changing (helps explain a window
  // jumping between monitors). Moves are logged once they settle; ids are the OS's display numbers.
  let moveT = null, lastDisp = null;
  win.on('move', () => { clearTimeout(moveT); moveT = setTimeout(() => { if (!win || win.isDestroyed()) return; const d = screen.getDisplayMatching(win.getBounds()); if (d.id !== lastDisp) { diag('app', 'window on screen', { display: d.id, scale: d.scaleFactor, from: lastDisp == null ? 'start' : lastDisp }); lastDisp = d.id; } }, 1500); });
  if (!createWindow.screensWatched) {
    createWindow.screensWatched = true;
    screen.on('display-added', (_e, d) => diag('app', 'screen added', { display: d.id, scale: d.scaleFactor, n: screen.getAllDisplays().length }));
    screen.on('display-removed', (_e, d) => diag('app', 'screen removed', { display: d.id, n: screen.getAllDisplays().length }));
    // macOS fires this in bursts (13 in one second seen Dec 2): log one line per real change, after it settles.
    let scT = null, scLast = '';
    screen.on('display-metrics-changed', (_e, d, what) => { clearTimeout(scT); scT = setTimeout(() => { const k = `${d.id}|${d.scaleFactor}|${d.bounds.width}x${d.bounds.height}`; if (k === scLast) return; scLast = k; diag('app', 'screen changed', { display: d.id, scale: d.scaleFactor, size: `${d.bounds.width}x${d.bounds.height}`, what: (what || []).join('+') }); }, 800); });
  }
  if (store.settings.get().windowMax) win.maximize();
}
// "This needs you now" while the app is in the background: the Dock icon bounces once (Mac) or the taskbar
// button flashes until the window is opened (Windows). Nothing when the window is already in front.
function attention() { try { if (!win || win.isDestroyed() || (win.isFocused() && win.isVisible())) return; if (isMac && app.dock) app.dock.bounce('informational'); else { win.flashFrame(true); win.once('focus', () => { try { win.flashFrame(false); } catch {} }); } } catch {} }
function showWindow() { if (!win || win.isDestroyed()) createWindow(); win.show(); win.focus(); }

// Links leave the app only if they're https and go to a site we expect.
const LINK_OK = /^https:\/\/([\w-]+\.)*(rxnt\.com|ringrx\.com|google\.com|g\.page|goo\.gl|github\.com|ruhwellmed\.com)(\/|$)/i;
function openLink(url) {
  const review = store.settings.get().reviewLink;
  if (/^https:\/\/([\w-]+\.)*rxnt\.com(\/|$)/i.test(String(url))) return openRxntIn(String(url));   // RxNT opens inside the app, signed in
  if (LINK_OK.test(String(url)) || (review && url === review && /^https:/i.test(url))) shell.openExternal(url);
}
function defaultSize(wa, minW = 1040, minH = 660) {
  let w = Math.min(Math.round(wa.width * 0.92), 2240), h = Math.round(w / 1.6);
  if (h > wa.height * 0.94) { h = Math.round(wa.height * 0.94); w = Math.round(h * 1.6); }
  return { width: Math.max(minW, Math.min(w, wa.width)), height: Math.max(minH, Math.min(h, wa.height)) };
}
function resetWindowSize() { try { const { screen } = require('electron'); const d = screen.getDisplayMatching(win.getBounds()).workArea, s = defaultSize(d); if (win.isMaximized()) win.unmaximize(); win.setBounds({ ...s, x: d.x + Math.round((d.width - s.width) / 2), y: d.y + Math.round((d.height - s.height) / 2) }, true); } catch {} }
function createTray() {
  tray = new Tray(icon().resize({ width: 16, height: 16 }));
  tray.setToolTip('Ruhwell Front Desk');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Ruhwell Front Desk', click: showWindow },
    { label: 'Quick task…', accelerator: 'CommandOrControl+Shift+Space', click: () => openCapture() },
    { label: 'Sync now', click: () => Object.keys(RUN).filter(sourceOn).forEach((k) => runPart(k, 'tray').catch(() => {})) },
    { label: 'Default window size', click: () => { showWindow(); resetWindowSize(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
}

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
// Pop-ups that the computer refuses (3.9.5, Electron 45). On the Mac, Electron 42+ shows notifications through Apple's
// notification centre, which can refuse an app without a developer signature. Then the same message (titles and text
// never carry names) shows inside the app, the Dock icon bounces, and it's logged once per kind. Covers every pop-up.
const notifFails = {};
{ const show = Notification.prototype.show;
  Notification.prototype.show = function () {
    if (!this.__rfWatch) { this.__rfWatch = true;
      this.on('failed', (_e, err) => {
        const k = String(err || 'failed').slice(0, 60); if (!notifFails[k]) { notifFails[k] = 1; diag('notify', 'pop-up refused by the computer', { why: k }); } else notifFails[k]++;
        send('notice', { title: this.title, body: this.body });
        try { if (process.platform === 'darwin' && app.dock) app.dock.bounce('informational'); } catch {}
      });
    }
    return show.call(this);
  }; }
const pid = () => store.settings.get().currentProfile;
// A single "sign in" page can be a blip (RxNT bouncing through its login server). Only treat RxNT as
// signed out after a fresh check agrees, so you aren't asked to sign in again for nothing.
let confirming = null;
// If RxNT really did sign us out, sign back in with the saved sign-in first; only ask when that can't work.
async function rxntSignedOut(id) {
  if (rxnt.blockedAuth(id) || userOut('rxnt')) return true;
  if (!confirming) confirming = (async () => {
    const r = await rxnt.status(id);
    if (r.connected || r.unknown) return false;
    // 3.11: a record of each RxNT sign-out (when, how long after the last sign-in and keep-alive, asleep or offline), no details.
    try { diag('rxnt', 'session ended', { ...rxnt.sessionFacts(), online: net.isOnline(), dozing: !!(typeof isDozing === 'function' && isDozing()) }); } catch {}
    const saved = rxnt.savedLogin(id);
    // Once RxNT has asked for a code or an extra step, quiet sign-in stops (it can't get past that by itself and
    // was retrying every 3 minutes for days); the Finish Sign-in banner stays until someone completes it.
    if (saved && !saved.bad && !userOut('rxnt') && !['code', 'step'].includes(rxntNeeds)) {
      const a = await rxnt.autoSignIn(id);
      diag('rxnt', 'quiet sign-in', { result: a });
      if (a === 'ok' && userOut('rxnt')) return true;   // signed out while it was signing in: stays out
      if (a === 'ok') { setRxntFlag(id, true); send('sync', syncStatus()); return false; }
      rxntNeeds = a === 'code' ? 'code' : a === 'step' ? 'step' : a === 'bad' ? 'password' : '';
      if (a === 'code' || a === 'step') rxStepNotice(a);
      if (a === 'bad') notify("Saved RxNT sign-in didn't work", 'The password may have changed. Sign in again once from Settings.', () => { showWindow(); send('nav', 'settings'); });
    }
    setRxntFlag(id, false); send('sync', syncStatus());
    return true;
  })().finally(() => { setTimeout(() => (confirming = null), 60000); });
  return confirming;
}
// Signed out on purpose (Settings → Sign out): no quiet sign-in until the user signs in again.
const userOut = (k) => !!((store.settings.get().signedOut || {})[k]);
function setUserOut(k, v) { const s = store.settings.get(); store.settings.set({ ...s, signedOut: { ...(s.signedOut || {}), [k]: !!v } }); }
let rxStepNotified = 0;
function rxStepNotice(a) {   // tell the user once (per 30 min) when RxNT needs them, with the exact step
  if (Date.now() - rxStepNotified < 30 * 60000) return; rxStepNotified = Date.now();
  if (a === 'code') notify('RxNT needs a verification code', 'Click to finish signing in (one time).', () => { showWindow(); send('nav', 'settings'); });
  if (a === 'step') notify('RxNT needs you to finish signing in', 'RxNT is showing a page that needs a click. Click to open it.', () => { showWindow(); openRxntIn(RX_URLS.todo); });
}
function setRxntFlag(id, v) { const s = store.settings.get(); s.rxntConnected = { ...(s.rxntConnected || {}), [id]: v }; store.settings.set(s); }

// A number that replied STOP stays blocked until someone confirms the person asked for texts again (e.g. replied START).
ipcMain.handle('optout:status', (_e, phone) => { const d = String(phone || '').replace(/\D/g, '').slice(-10); return (store.inbound.get().optOut || {})[d] || null; });
ipcMain.handle('optout:clear', (_e, phone) => { comms.clearOptOut([String(phone || '').replace(/\D/g, '').slice(-10)]); return true; });
ipcMain.handle('rxnt:forgetLogin', () => rxnt.forgetLogin(pid()));
// Authenticator setup key: saved encrypted; the app then types RxNT's 6-digit code itself. Returns the current code
// so it can be compared with the phone app once.
ipcMain.handle('rxnt:totp:has', () => !!rxnt.savedTotp(pid()));
ipcMain.handle('rxnt:totp:set', (_e, key) => {
  const id = pid();
  if (!rxnt.parseTotpKey(key)) { const p = rxnt.totpProblem(key); diag('rxnt', 'authenticator key refused', { shape: p.shape }); return { error: p.why }; }
  let code = ''; try { code = rxnt.saveTotp(id, key); } catch (e) { diag('rxnt', 'authenticator key not saved', { why: e.message }); }
  if (!code) { diag('rxnt', 'authenticator key not saved', { why: 'not stored' }); return { error: "The key couldn't be saved on this computer. Try again, or send a Problem report." }; }
  diag('rxnt', 'authenticator key saved'); rxnt.clearCodeWait(id);
  if (!store.settings.get().rxntConnected?.[id] && rxnt.savedLogin(id)) rxnt.autoSignIn(id).catch(() => {});
  return { ok: true, code };
});
ipcMain.handle('rxnt:totp:forget', () => rxnt.forgetTotp(pid()));
ipcMain.handle('rxnt:hasLogin', () => { const c = rxnt.savedLogin(pid()); return c ? (c.bad ? 'bad' : 'ok') : ''; });
ipcMain.handle('app:info', () => ({ platform: process.platform, version: app.getVersion(), dataDir: store.dataDir() }));
ipcMain.handle('update:status', () => updater.status());
ipcMain.handle('update:check', () => updater.checkNow());
// Before installing an update: a fresh backup of today's data, then quit cleanly (the installer also closes
// any copy still running and keeps its own safety copy).
ipcMain.handle('update:restart', () => {
  const st = updater.status();
  if (st.status === 'ready') {
    try { backups.autoDaily(true); } catch {}
    activity.add('App', 'update', { to: st.version || '' }, true);
    quitting = true;
  }
  return updater.restart();
});
ipcMain.handle('app:openData', () => shell.openPath(store.dataDir()));

// At start-up: really check every account, sign back in quietly where a saved sign-in exists, and only
// then tell the window what still needs the user. Never trusts an old "connected" flag.
let verifying = null, rxntNeeds = '';   // rxntNeeds: what RxNT is waiting on from the user (code / step / password)
ipcMain.handle('accounts:verify', () => {
  if (!verifying) verifying = (async () => {
    const id = pid(); if (!id) return { rxnt: false, ringrx: false };
    const rxCheck = (async () => {
      if (rxnt.blockedAuth(id) || userOut('rxnt')) return false;
      let r = await rxnt.status(id).catch(() => ({ connected: false, unknown: true }));
      if (r.connected) { setRxntFlag(id, true); return true; }
      if (r.unknown) return !!store.settings.get().rxntConnected?.[id];   // couldn't tell (offline): don't ask yet
      const c = rxnt.savedLogin(id);
      if (c && !c.bad && !userOut('rxnt')) {
        const a = await rxnt.autoSignIn(id).catch(() => '');
        diag('rxnt', 'quiet sign-in (start-up)', { result: a || 'error' });
        if (a === 'ok') { setRxntFlag(id, true); activity.add('RxNT', 'auto-sign-in', {}, true); return true; }
        rxntNeeds = a === 'code' ? 'code' : a === 'step' ? 'step' : a === 'bad' ? 'password' : '';
        if (a === 'code' || a === 'step') rxStepNotice(a);
      }
      setRxntFlag(id, false); return false;
    })();
    const rrCheck = (async () => {
      if (!ringrx.status(id).connected) return false;
      try { await ringrx.me(id, true); return true; } catch (e) { return e.code !== 'SIGNED_OUT'; }   // a real check now; offline isn't signed out
    })();
    const [rxOk, rrOk] = await Promise.all([rxCheck, rrCheck]);
    send('sync', syncStatus());
    if (rxOk || rrOk) setTimeout(() => syncDue(0), 1500);
    return { rxnt: rxOk, ringrx: rrOk };
  })().finally(() => setTimeout(() => (verifying = null), 30000));
  return verifying;
});
ipcMain.handle('accounts:status', async () => {
  const id = pid();
  // Never waits for Gmail: the last known state now, a fresh check in the background.
  const g = mail.status(); if (!g.at) mail.check().then(() => send('sync', syncStatus())).catch(() => {});
  return { profile: id, rxnt: { connected: !!store.settings.get().rxntConnected?.[id] }, ringrx: id ? ringrx.status(id) : { connected: false }, gmail: g };
});
// ---------- Gmail, checklist, prescriptions ----------
ipcMain.handle('gmail:signin', async () => { const ok = await mail.signIn(); send('sync', syncStatus()); return ok; });
ipcMain.handle('gmail:signout', async () => { await mail.signOut(); send('sync', syncStatus()); return true; });
ipcMain.handle('checklist:list', () => checklist.list(pid()));
ipcMain.handle('checklist:add', (_e, t, opts) => { const r = checklist.add(pid(), t, opts || {}); try { activity.add('App', 'task-added', { task: String(t || '').slice(0, 120) }); } catch {} return r; });
ipcMain.handle('checklist:restore', (_e, item) => checklist.restore(pid(), item));
ipcMain.handle('checklist:star', (_e, id) => checklist.star(pid(), id));
ipcMain.handle('checklist:due', (_e, id, due) => checklist.setDue(pid(), id, due));
ipcMain.handle('checklist:reorder', (_e, ids) => checklist.reorder(pid(), ids));
ipcMain.handle('checklist:parse', (_e, t) => checklist.parse(t));
ipcMain.handle('notes:get', (_e, day) => checklist.notes.get(pid(), day || checklist.dayKey()));
ipcMain.handle('notes:set', (_e, day, text) => checklist.notes.set(pid(), day, text));
ipcMain.handle('notes:pin', (_e, day, on) => checklist.notes.pin(pid(), day, on));
ipcMain.handle('notes:search', (_e, q) => checklist.notes.search(pid(), q));
ipcMain.handle('checklist:toggle', (_e, id) => checklist.toggle(pid(), id));
ipcMain.handle('checklist:remove', (_e, id) => checklist.remove(pid(), id));
const { refreshRx, openRxntIn, RX_URLS } = require('./main/prescriptions')({ checklist, diag, inapp, ipcMain, notify, pid, ringrx, rxnt, rxtasks, send, session, shell, showWindow, store, watcher, get runPart() { return runPart; }, get win() { return win; }, get syncStatus() { return syncStatus; } });   // Prescriptions: RxNT To-Do/prescription reads, waiting alerts, the portal-message learning step, and checklist reminders.

ipcMain.handle('rxnt:signin', async () => {
  // The hidden reader window may be sitting on RxNT's sign-in page; close it so only one sign-in is going on.
  if (!rx.busy && rx.win && !rx.win.isDestroyed()) { rx.win.destroy(); rx.win = null; }
  const ok = await rxnt.signIn(pid(), win);
  activity.add('RxNT', 'sign-in', {}, !!ok);
  diag('rxnt', ok ? 'signed in' : 'sign-in not finished');
  if (ok) {
    rxntNeeds = ''; rxStepNotified = 0; setUserOut('rxnt', false); rxnt.clearCodeWait(pid()); restartRxntReads('signed in again');
    setRxntFlag(pid(), true); rxnt.keepSignedIn(pid()); if (rx.win && !rx.win.isDestroyed()) rx.win.destroy(); rx.win = null; watcher.reschedule();
    // Fresh start for RxNT: old failures cleared, schedule + prescriptions + portal read once the session settles.
    for (const k of ['schedule', 'rx', 'portal']) { fails[k] = 0; lastErr[k] = ''; lastSync[k] = 0; }
    setTimeout(() => preload(), 1500); setTimeout(() => syncDue(0), 2000); setTimeout(syncPatientsNow, 8000);
  }
  return ok;
});
ipcMain.handle('rxnt:logout', async () => { restartRxntReads('signed out'); await rxnt.logout(pid()); setRxntFlag(pid(), false); setUserOut('rxnt', true); return true; });
const { closeIdle, dayCache, rx, rxQueue, addDays, loadDay, preload, loadDayCacheFile } = require('./main/reader')({ app, attended, cxOrMissed, diag, ipcMain, isMac, pid, rxnt, rxntSignedOut, rxtasks, send, setRxntFlag, store, userOut, ymd, get isDozing() { return isDozing; }, get recentMacInput() { return recentMacInput; }, get syncStatus() { return syncStatus; }, get busyNow() { return busyNow; }, inUse: () => !!(win && !win.isDestroyed() && win.isVisible() && win.isFocused()) });   // RxNT reading: one shared hidden RxNT window with a job queue, and loading a day's schedule (with the saved copy for a fast start).
ipcMain.handle('ringrx:login', async (_e, { username, password, otp }) => {
  try { const r = { ok: true, ...(await ringrx.login(pid(), username, password, otp)) }; activity.add('RingRx', 'sign-in', {}, true); setTimeout(() => runPart('comms', 'sign-in'), 500); return r; }
  catch (e) { activity.add('RingRx', 'sign-in', { reason: e.code || 'failed' }, false); return { ok: false, error: e.message, code: e.code }; }
});
ipcMain.handle('ringrx:logout', () => { ringrx.logout(pid()); return true; });

ipcMain.handle('settings:get', () => store.settings.get());
// Settings the screens may change; the app's own bookkeeping (versions, sign-in state, diagnostics setup) can't be
// changed from a screen.
const INTERNAL_SETTINGS = ['ghDiag', 'siteCacheTrimAt', 'siteCacheTrimV', 'lastVersion', 'prevVersion', 'versionAt', 'lastRunVersion', 'schemaVersion', 'cacheClearedFor', 'rxntConnected', 'migratedV2', 'alertsOn343', 'backupOn360', 'dailyOn360', 'winShape385', 'chat', 'followUpState', 'dayTextSent'];
ipcMain.handle('settings:set', (_e, s0) => {
  const s = Object.fromEntries(Object.entries(s0 && typeof s0 === 'object' ? s0 : {}).filter(([k]) => !INTERNAL_SETTINGS.includes(k)));
  const cur = store.settings.get();
  store.settings.set({ ...cur, ...s, watch: { ...cur.watch, ...(s.watch || {}) }, sync: { ...(cur.sync || {}), ...(s.sync || {}) } }, { byPerson: true });   // a save in Settings may repair damaged settings
  if (s.watch) watcher.reschedule();
  if ('openAtLogin' in s) applyLoginItem();
  // History: which settings changed (names only, never values like numbers or keys); template changes by name.
  try {
    const changed = Object.keys(s || {}).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(cur[k]) && !/token|key|password|secret/i.test(k));
    if (changed.length) {
      const tpl = changed.includes('templates') ? (() => { const a = new Map((cur.templates || []).map((t) => [t.id, t])), b = new Map((s.templates || []).map((t) => [t.id, t])); const out = []; for (const [id, t] of b) { const o = a.get(id); if (!o) out.push(`added ${t.name}`); else if (o.text !== t.text || o.name !== t.name || o.audience !== t.audience) out.push(`edited ${t.name}`); } for (const [id, t] of a) if (!b.has(id)) out.push(`deleted ${t.name}`); return out.join('; '); })() : '';
      activity.add('App', 'settings-changed', { settings: changed.filter((k) => k !== 'templates').join(', '), templates: tpl });
      diag('settings', 'changed', { keys: changed.join(',').slice(0, 200) });
    }
  } catch {}
  return true;
});
ipcMain.handle('patients:list', () => Object.values(store.patients.all()));
ipcMain.handle('patients:update', (_e, key, fields) => {
  const before = store.patients.all()[key] || {};
  const r = store.patients.update(key, fields);
  try { activity.add('App', 'patient-edited', { patient: `${before.first || ''} ${before.last || ''}`.trim(), fields: Object.keys(fields || {}).join(', ') }); } catch {}
  return r;
});
ipcMain.handle('sync:status', () => syncStatus());
ipcMain.handle('sync:patients', () => { syncPatientsNow(); return true; });
ipcMain.handle('patients:add', (_e, p) => { const db = store.patients.upsert([p]); send('sync', syncStatus()); return Object.values(db).find((x) => x.phone === p.phone && (x.first || '') === (p.first || '') && (x.last || '') === (p.last || ''))?.key || null; });
ipcMain.handle('history:list', () => historyForChecks());
// Voicemail audio. Finds the recording's message id if the call doesn't have it yet; failures are logged
// (status and type only) so a "didn't play" can be traced.
ipcMain.handle('comms:vmAudio', async (_e, vmId, media) => {
  try {
    if (!vmId) { activity.add('RingRx', 'voicemail-play', { reason: 'no recording id' }, false); return { error: 'noid' }; }
    const r = await ringrx.voicemailAudio(pid(), String(vmId), String(media || ''));
    if (!r || r.error) { activity.add('RingRx', 'voicemail-play', { reason: (r && r.error) || 'failed' }, false); return { error: (r && r.error) || 'failed' }; }
    return r;
  } catch (e) { activity.add('RingRx', 'voicemail-play', { reason: e.code || 'error' }, false); return { error: 'failed' }; }
});
ipcMain.handle('comms:vmPlayFailed', (_e, why) => { activity.add('RingRx', 'voicemail-play', { reason: 'player: ' + String(why || '').slice(0, 80) }, false); return true; });
ipcMain.handle('comms:spamReview', () => { const c = store.callbacks.get(), r = c.spamReview || []; if (r.length) { c.spamReview = []; store.callbacks.set(c); } return r; });
ipcMain.handle('comms:heard', (_e, id, on, vmId) => { on === false ? comms.unmarkHeard(String(id)) : comms.markHeard(String(id)); send('sync', syncStatus()); if (on !== false && vmId) ringrxRead([String(vmId)]); return true; });
ipcMain.handle('comms:unseen', (_e, phone) => { comms.unmarkSeen(d10(phone)); send('sync', syncStatus()); return true; });
require('./main/history')({ diag, get gapi() { return gapi; }, activity, comms, dialog, fs, ipcMain, pid, ringrx, send, shell, store, tracking, watcher, get win() { return win; }, get runPart() { return runPart; }, get syncStatus() { return syncStatus; } });   // History screen and activity log: the combined list, exports, test alerts, tracking lists and Undo for Done.

const { runPart, syncStatus, accountHealth, busyNow, syncSoon, RUN, sourceOn, syncDue, restartRxntReads, syncPatientsNow, fails, lastErr, lastSync, isDozing, recentMacInput, runGen } = require('./main/sync')({ activity, app, backups, comms, dayCache, diag, faxes, ipcMain, isMac, mail, net, outbox, pid, powerMonitor, powerSaveBlocker, refreshRx, ringrx, rx, rxQueue, rxnt, rxntSignedOut, rxtasks, send, store, userOut, watcher, ymd, get portalNow() { return portalNow; }, get syncComms() { return syncComms; }, get refreshPortal() { return refreshPortal; }, get syncFaxes() { return syncFaxes; }, get rxntNeeds() { return rxntNeeds; }, get faxCodeWaiting() { return faxCodeWaiting; } });   // Sync planner: what to read when (schedule, prescriptions, portal, texts, faxes, patients), retries, sleep/wake, and the status shown in the app.
const { historyForChecks, ringrxRead, portalNow, syncComms, refreshPortal, loadPortalFile } = require('./main/comms')({ activity, app, attention, checklist, comms, d10, diag, ipcMain, notify, pid, ringrx, runPart, rxnt, send, showWindow, store, syncStatus, watcher, get runGen() { return runGen; } });   // Calls, texts and RxNT portal messages: reading RingRx and the portal, marking read, snoozes and spam.
require('./main/diagnostics')({ accountHealth, activity, app, diag, diagLines, dialog, faxes, fs, ipcMain, path, pid: () => pid(), rxtasks, scrub, sendsScheduledTexts, store, syncStatus, updater, ymd, get win() { return win; } });   // Diagnostics: screen notes, usage counts, findings, problem reports and the daily upload to the private diagnostics repo.
const { syncFaxes, faxCodeWaiting } = require('./main/faxes')({ activity, app, busyNow, diag, dialog, faxes, fs, inapp, ipcMain, notify, ocr, path, pid, rxQueue, rxnt, rxntSignedOut, send, setUserOut, showWindow, store, syncStatus, watcher, get win() { return win; } });   // Faxes (Doximity): sync, sorting, referrals, saving, and filing a fax into a patient's RxNT chart.

// ---------- RingRx extras: sending number, replies (STOP opt-out, C confirm) ----------
const fromCache = {};
ipcMain.handle('ringrx:from', async () => {
  const id = pid();
  if (!id || !ringrx.status(id).connected) return '';
  if (fromCache[id] && Date.now() - fromCache[id].at < 6 * 36e5) return fromCache[id].num;
  const num = await ringrx.sendingNumber(id);
  fromCache[id] = { num, at: Date.now() };
  return num;
});
ipcMain.handle('replies:confirmed', () => store.inbound.get().confirmed || {});
// A system pop-up (titles and text never carry patient or drug names).
function notify(title, body, onClick) {
  if (!Notification.isSupported()) { send('notice', { title, body }); return; }   // no system pop-ups here: show it in the app (3.9.6)
  const n = new Notification({ title, body, icon: icon(), silent: !store.settings.get().sound });
  if (onClick) n.on('click', onClick);
  n.show();
}
require('./main/reminders')({ addDays, dayCache, loadDay, notify, openRxntIn, outbox, pid, rxtasks, send, showWindow, store, syncStatus, watcher, ymd });   // Pop-up reminders: morning summary, evening nudge, visit-soon, wrap-up and charting nudges, and the end-of-day check.

// "Done today": a running count of things finished, for a visible sense of progress.
const { openCapture } = require('./main/tools')({ BrowserWindow, Notification, app, attention, comms, dayCache, globalShortcut, icon, ipcMain, isMac, path, pid, rxtasks, send, showWindow, store, timer, ymd, get tray() { return tray; } });   // Timer, quick capture (Cmd/Ctrl+Shift+Space), patient timeline and the done-today count.
// Keep the Windows safety copy fresh (small files only; browser caches are skipped).

require('./main/backup')({ activity, backups, crypto, dialog, fs, ipcMain, store, ymd, get win() { return win; } });   // Backup: the password-protected backup file (export and import) and the automatic daily copies.

const { packet, savedLoad, sendOps } = require('./main/email')({ activity, app, dialog, fs, gapi, ipcMain, mail, path, send, shell, store, syncStatus, get win() { return win; } });   // Email: Google sign-in, inbox, the welcome packet, the saved files library, templates and opening files safely.
// Team Chat (3.12): its own Google sign-in (chat only, no email), a shared space, checked every 15 s while open and
// every minute otherwise. Alerts say who wrote, never what.
const chat = require('./main/chat')({ store, shell });
let chatViewing = false, chatLast = 0, chatBusy = false;
ipcMain.handle('chat:status', () => chat.status());
ipcMain.handle('chat:signIn', async () => { const r = await chat.signIn(); if (r && r.ok) chatTick(true); return r; });
ipcMain.handle('chat:signOut', () => { chat.signOut(); send('chat', { unread: 0 }); return { ok: true }; });
ipcMain.handle('chat:list', () => chat.list());
ipcMain.handle('chat:post', async (_e, text, clientId) => { const r = await chat.post(text, clientId); send('chat', { unread: chat.unread() }); return r; });
// A receipt goes out only when the chat is really on screen and the window is in front.
const chatInFront = () => chatViewing && !!(win && !win.isDestroyed() && win.isFocused());
ipcMain.handle('chat:read', () => { chat.markRead(); if (chatInFront()) chat.sendSeen().catch(() => {}); send('chat', { unread: 0 }); return { ok: true }; });
ipcMain.handle('chat:addMember', (_e, email) => chat.addMember(email));
ipcMain.on('chat:viewing', (_e, on) => { chatViewing = !!on; if (chatViewing) chatTick(true); });
async function chatTick(now) {
  if (chatBusy || !chat.connected()) return;
  const focused = !!(win && !win.isDestroyed() && win.isFocused());
  const every = chatViewing && focused ? 15000 : (typeof isDozing === 'function' && isDozing()) ? 300000 : 60000;
  if (!now && Date.now() - chatLast < every) return;
  chatBusy = true; chatLast = Date.now();
  try {
    const r = await chat.sync();
    if (r && r.ok) {
      if (r.fresh.length) diag('chat', 'received', { n: r.fresh.length, open: chatViewing && focused });
      if (chatInFront()) await chat.sendSeen().catch(() => {});
      const seen = chatViewing ? await chat.checkSeen().catch(() => false) : false;
      send('chat', { ok: true, unread: r.unread, fresh: r.fresh.length, seen });
      if (r.fresh.length && !(chatViewing && focused)) {
        const from = [...new Set(r.fresh.map((m) => m.from))].join(' and ');
        notify(r.fresh.length > 1 ? `${r.fresh.length} new team messages` : 'New team message', `From ${from}`, () => { showWindow(); send('nav', 'chat'); });
      }
    } else if (r && r.error) { send('chat', { error: r.error, code: r.code }); diag('chat', 'sync failed', { code: r.code || 'error', why: String(r.error).slice(0, 120) }); }
  } catch {} finally { chatBusy = false; }
}
app.whenReady().then(() => { setInterval(() => chatTick(false), 15000); setTimeout(() => chatTick(true), 20000); });

// Only one computer sends scheduled and held texts (Almas, Dec 13): Maria's Mac by default, so the two computers can
// never both send the same reminder. Settings → App can move it.
function sendsScheduledTexts() { if (!isMac) return false; const v = store.settings.get().sendsScheduledTexts; return v == null ? true : !!v; }   // only a Mac (Maria's), never Windows (3.9.7)
ipcMain.handle('outbox:sender', () => sendsScheduledTexts());
require('./main/sending')({ activity, app, changes, checklist, comms, diag, gapi, ipcMain, outbox, packet, pid, powerMonitor, ringrx, savedLoad, send, sendOps, sendsScheduledTexts, store, syncStatus, textSender, watcher });   // Sending: the outbox (scheduled texts and emails), Send now, and the text sender with its last-moment checks.
const cleanup = require('./main/cleanup')({ app, diag, fs, partitionFor: rxnt.partitionFor, path, pid: () => pid(), session, store });
// The day's schedule by text (3.13, Maria): once a day, from the computer that sends scheduled texts.
const dayText = require('./main/daytext')({ diag, loadDay, pid: () => pid(), ringrx, sendsScheduledTexts, store });
app.whenReady().then(() => setInterval(() => dayText.tick().catch(() => {}), 60000));
// New-account follow-ups (3.12): patients who made an RxNT account but never booked. Hourly, on the computer that sends scheduled texts.
const followups = require('./main/followups')({ store, outbox, notify, send, diag, sendsScheduledTexts, rxQueue, rxnt, dayCache, showWindow, ipcMain });
app.whenReady().then(() => { setTimeout(() => followups.tick().catch(() => {}), 5 * 60000); setInterval(() => followups.tick().catch(() => {}), 60 * 60000); });

// Present a standard Chrome user agent; some sign-in pages stall on "Electron".
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(/\s(ruhwell-messenger|Ruhwell Messenger|Ruhwell Front Desk)\/\S+/i, '');

// Start with Windows / Open at login. Exactly one entry: older versions and older names left extra startup
// entries behind (some pointing at programs that no longer exist), so those are cleaned up first.
const LOGIN_NAME = 'Ruhwell Front Desk';
function cleanOldLoginItems() {
  if (process.platform !== 'win32') return;
  const { execFile } = require('child_process');
  const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', OK = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
  execFile('reg', ['query', RUN], { windowsHide: true }, (err, out) => {
    if (err || !out) return;
    for (const line of String(out).split(/\r?\n/)) {
      const m = /^\s{4}(.+?)\s{4}REG_\w+\s{4}(.*)$/.exec(line); if (!m) continue;
      const [, name, data] = m;
      if (!/ruhwell/i.test(name + ' ' + data) || name === LOGIN_NAME) continue;   // only ours, never anything else
      execFile('reg', ['delete', RUN, '/v', name, '/f'], { windowsHide: true }, () => {});
      execFile('reg', ['delete', OK, '/v', name, '/f'], { windowsHide: true }, () => {});
    }
  });
}
function applyLoginItem() {
  if (!app.isPackaged) return;
  try {
    cleanOldLoginItems();
    const opts = { openAtLogin: true, args: ['--hidden'] };   // always opens at login (openAsHidden was removed in Electron 44; --hidden does it)
    if (process.platform === 'win32') Object.assign(opts, { name: LOGIN_NAME, path: process.execPath });
    app.setLoginItemSettings(opts);
  } catch {}
}

// Saved data that can't be unlocked (e.g. the Mac Keychain said no after an update) is never treated
// as empty or overwritten. Ask the user to allow access, then try again.
async function unlockCheck() {
  const touch = () => { store.patients.all(); store.syncState.get(); store.inbound.get(); store.ringrxHistory.get(); store.calls.get(); };
  touch();
  while (store.raw.lockedFiles().length) {
    const r = dialog.showMessageBoxSync({
      type: 'warning', buttons: ['Try again', 'Continue without it', 'Quit'], defaultId: 0, cancelId: 2,
      title: 'Ruhwell Front Desk', message: "Can't unlock your saved data",
      detail: isMac ? 'Your Mac needs to let Ruhwell Front Desk use its saved key. Click "Try again", then choose "Always Allow" when macOS asks (you may need your Mac password).\n\nNothing has been lost. The app won\'t save over it until it can be unlocked.'
        : 'Windows could not unlock the saved data for this account. Make sure you are signed in to the same Windows account, then click "Try again".\n\nNothing has been lost. The app won\'t save over it until it can be unlocked.',
    });
    if (r === 2) { quitting = true; app.exit(0); return; }
    if (r === 1) return;   // stays locked: shows in the status line, nothing is overwritten
    // Files that open now are read back into memory before anything can be saved over them.
    const opened = await store.raw.retryKey(); touch();
    if (opened.includes('daycache.bin')) loadDayCacheFile(); if (opened.includes('portal.bin')) loadPortalFile();
  }
}

app.whenReady().then(async () => {
  // When this computer got this version (for the daily check: who is on what, since when).
  try { const st = store.settings.get(), v = app.getVersion(); if (st.lastVersion !== v) store.settings.set({ ...st, prevVersion: st.lastVersion || null, lastVersion: v, versionAt: new Date().toISOString() }); } catch {}
  applyLoginItem();
  try { const id0 = pid(); if (id0 && rxnt.clearOldBadMark(id0)) diag('rxnt', 'old wrong-password mark cleared', {}); } catch {}   // 3.11
  // Website files of the hidden RxNT and Doximity windows (main/cleanup.js): cleaned here, before any of those windows opens.
  try { await cleanup.atStart(); } catch (e) { diag('app', 'website clean stopped', { why: String((e && e.message) || e).slice(0, 80) }); }
  cleanup.oldLogins().catch(() => {});
  setInterval(() => cleanup.whileRunning().catch(() => {}), 6 * 3600e3);
  store.log.migrate();
  store.log.prune(store.settings.get().historyKeep);
  activity.prune();
  try { faxes.cleanTmp(); pruneDiag(); diag('app', `start ${app.getVersion()}`, { os: process.platform }); faxes.repairOnce(); } catch {}
  migrations.run(() => backups.autoDaily(true), app.getVersion());
  // After an update (first start of a new version), clear the browser cache of old app files so nothing stale piles up.
  // Saved data (patients, notes, settings, sign-ins) is in separate files and is never touched by this.
  try { const v = store.settings.get().cacheClearedFor; if (v !== app.getVersion()) { session.defaultSession.clearCache().catch(() => {}); session.defaultSession.clearCodeCaches({}).catch(() => {}); store.settings.set({ ...store.settings.get(), cacheClearedFor: app.getVersion() }); diag('app', 'cache cleared after update'); } } catch {}
  if (process.platform === 'win32') {
    // Windows names notifications after a Start-menu shortcut with the same app ID; without one it shows
    // the raw app ID. Keep a shortcut so they read "Ruhwell Front Desk" with our icon.
    const AUMID = 'RuhwellMed.FrontDesk';
    app.setAppUserModelId(AUMID);
    if (app.isPackaged) {
      try {
        const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Ruhwell Front Desk.lnk');
        shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'update' : 'create', { target: process.execPath, appUserModelId: AUMID, icon: process.execPath, iconIndex: 0, description: 'Ruhwell Front Desk' });
      } catch {}
    }
  }
  if (isMac) app.dock?.setIcon(path.join(__dirname, 'assets', 'icon-256.png'));
  await unlockCheck();
  createWindow();
  createTray();
  updater.init((st) => send('update', st));
  watcher.init({
    getProfile: pid,
    loadDay,
    afterCheck: () => { preload(); },
    onEvent: (ev) => {
      if (ev.type === 'open-alerts') { showWindow(); const t = ev.target || { view: 'today' }; if (t.date) send('nav-date', t.date); else send('nav', t.view); if (t.phone) send('open-thread', t.phone); return; }
      send('watch', ev);
      if (ev.type === 'alerts') { try { if (tracking.fromEvents(ev.events)) send('tracking', true); } catch {} }
      if (ev.type === 'watch-status' && !ev.running) { if (!ev.lastError) store.syncState.set({ schedule: { at: new Date().toISOString() } }); send('sync', syncStatus()); }
    },
  });
  setTimeout(() => preload(), 3000);
  setTimeout(rxntKeepAlive, 5000);
  setTimeout(() => { lastSync.schedule = Date.now(); syncDue(); try { backups.autoDaily(); } catch {} }, 8000);   // schedule's first check runs from the watcher
  // First patient sync shortly after launch if never synced or older than 6 hours.
  setTimeout(() => { const at = store.syncState.get().patients?.at; if (!at || Date.now() - new Date(at) > 4 * 36e5) syncPatientsNow(); }, 15000);
  app.on('activate', showWindow);
});
app.on('before-quit', () => { quitting = true; });

// Stay signed in to RxNT across restarts and updates, and keep the session alive between syncs.
app.whenReady().then(() => powerMonitor.on('suspend', () => { try { closeIdle('sleep'); } catch {} }));
function rxntKeepAlive() { const id = pid(); if (id && !isDozing() && !userOut('rxnt') && !rxnt.blockedAuth(id) && store.settings.get().rxntConnected?.[id]) { rxnt.keepSignedIn(id); rxnt.ping(id); } }
setInterval(rxntKeepAlive, 5 * 60000);
// RingRx: refresh the sign-in before it expires, every 10 minutes, even when idle. A real sign-out is logged
// (reason only) and shows as "Sign-in needed" right away.
setInterval(async () => {
  const id = pid(); if (!id || !ringrx.status(id).connected) return;
  const r = await ringrx.keepFresh(id);
  if (r.state === 'signedout') { activity.add('RingRx', 'signed-out', { reason: r.code }, false); send('sync', syncStatus()); }
}, 10 * 60000);
// RxNT recovery: while RxNT is "not connected" by accident (not signed out on purpose, no code/extra step/password
// needed, nobody signing in by hand), sign back in quietly with growing gaps: 15 s, 1, 3, 5, then every 10 minutes
// (plus a few random seconds so the two computers don't line up), and again soon after the computer wakes.
// Before 3.9.3 this ran once at start-up only, so RxNT could stay "sign-in needed" for days.
const rxRecover = { tries: 0, timer: null, busy: false }, RX_GAPS = [15e3, 60e3, 180e3, 300e3, 600e3];
function rxRecoverPlan(delay) { clearTimeout(rxRecover.timer); rxRecover.timer = setTimeout(() => rxRecoverRun().catch(() => {}), delay + Math.random() * 5000); }
async function rxRecoverRun() {
  const id = pid(), c = id && rxnt.savedLogin(id);
  const hold = !c || c.bad || userOut('rxnt') || ['code', 'step', 'password'].includes(rxntNeeds) || rxnt.manualActive(id);
  if (hold || store.settings.get().rxntConnected?.[id]) { rxRecover.tries = 0; return rxRecoverPlan(600e3); }
  if (!net.isOnline() || isDozing()) return rxRecoverPlan(60e3);
  if (rxRecover.busy) return; rxRecover.busy = true;
  try {
    const a = await rxnt.autoSignIn(id);   // shares any attempt already running, so the password is sent once
    diag('rxnt', 'recovery', { result: a, attempt: rxRecover.tries + 1 });
    if (a === 'ok' && !userOut('rxnt')) { rxntNeeds = ''; setRxntFlag(id, true); rxRecover.tries = 0; send('sync', syncStatus()); syncDue(0); return rxRecoverPlan(600e3); }
    if (a === 'code' || a === 'step' || a === 'bad') { rxntNeeds = a === 'bad' ? 'password' : a; if (a !== 'bad') rxStepNotice(a); send('sync', syncStatus()); return rxRecoverPlan(600e3); }
  } finally { rxRecover.busy = false; }
  rxRecover.tries++; rxRecoverPlan(RX_GAPS[Math.min(rxRecover.tries, RX_GAPS.length - 1)]);
}
app.whenReady().then(() => { rxRecoverPlan(6000); powerMonitor.on('resume', () => { rxRecover.tries = 0; rxRecoverPlan(20000); }); });
app.on('before-quit', () => { const id = pid(); if (id) rxnt.keepSignedIn(id); });
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
