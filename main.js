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
let sleptAt = 0;
const where = (e) => { const m = String((e && e.stack) || '').split('\n').map((l) => l.match(/([\w.-]+\.js):(\d+)/)).find(Boolean); return m ? `${m[1]}:${m[2]}` : ''; };
process.on('unhandledRejection', (e) => { try { console.error(e); diag('app', 'error', { msg: String((e && e.message) || e).slice(0, 160), at: where(e), kind: 'promise' }); } catch {} });
const faxes = require('./faxes');
const inapp = require('./inapp');
const ocr = require('./ocr');
const gmail = require('./gmail');
const gapi = require('./gmailapi');
// Emails from patients always count as To Do, whatever Gmail's category (kept for a minute; the list is local).
{ let kc = null, kAt = 0; gapi.setKnown(() => { if (kc && Date.now() - kAt < 60000) return kc; kAt = Date.now(); kc = new Set();
  try { for (const p of Object.values(store.patients.all() || {})) for (const e of [p.email, p.emailTyped]) if (e) kc.add(String(e).trim().toLowerCase()); } catch {} return kc; }); }
const outbox = require('./outbox');
const { diag, prune: pruneDiag, bundle: diagBundle, scrub, rawLines: diagLines } = require('./diag');
// Email: Google's own sign-in once the key file is loaded (read, reply, send from hello@); before that, the old inbox count.
const mail = {
  check: () => (gapi.hasKey() ? gapi.check() : gmail.check()),
  status: () => (gapi.hasKey() ? gapi.status() : gmail.status()),
  signIn: async () => (gapi.hasKey() ? !!(await gapi.signIn()).ok : gmail.signIn(win)),
  signOut: async () => { if (gapi.hasKey()) return gapi.signOut(); return gmail.signOut(); },   // was calling itself forever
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
    titleBarOverlay: isMac ? undefined : { color: '#f1eae1', symbolColor: '#00444a', height: 40 },   // same colour as the page, so the window buttons sit on it seamlessly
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
ipcMain.handle('rx:list', () => rxtasks.list());
ipcMain.handle('rx:refresh', async () => { await runPart('rx', 'manual'); return rxtasks.list(); });
// "Open in RxNT": inside the app, already signed in (the app's own RxNT session).
const RX_URLS = { todo: 'https://app2.rxnt.com/ehrv9/dashboard', billing: 'https://app2.rxnt.com/BillingV2/#/', messages: 'https://app2.rxnt.com/dashboard/', unsigned: 'https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/encounters/unsigned' };
const openRxntIn = (url) => { watchMsgCalls(); return inapp.open('rxnt', rxnt.partitionFor(pid()), url, win) || shell.openExternal(url); };
// Learning step for "start a new portal message": while RxNT is open in the app, note which address RxNT's own page
// calls when a message is sent, and the names of the fields it sends. Never values, never text: address + field names.
const msgWatched = new Set();
function watchMsgCalls() {
  const part = rxnt.partitionFor(pid()); if (msgWatched.has(part)) return; msgWatched.add(part);
  const keys = (o, pre = '', out = []) => { if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) { if (!/^[\w$-]{1,40}$/.test(k)) continue; out.push(pre + k); if (out.length < 40 && v && typeof v === 'object' && !Array.isArray(v) && pre.split('.').length < 3) keys(v, pre + k + '.', out); } return out; };
  session.fromPartition(part).webRequest.onBeforeRequest({ urls: ['https://messaging.rxnt.com/*'] }, (d, cb) => {
    try {
      if (/^(POST|PUT|PATCH)$/.test(d.method)) {
        const u = new URL(d.url), where = u.pathname.replace(/\/[0-9a-f-]{6,}(?=\/|$)/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 120);
        let fields = '';
        try { const raw = (d.uploadData || []).map((x) => (x.bytes ? x.bytes.toString('utf8') : '')).join(''); fields = keys(JSON.parse(raw)).join(',').slice(0, 300); } catch { fields = (d.uploadData || []).length ? 'not-json' : 'none'; }
        diag('rxnt', 'msg call', { method: d.method, where, fields });
      }
    } catch {}
    cb({});
  });
}
ipcMain.handle('rx:open', (_e, where) => openRxntIn(RX_URLS[where] || RX_URLS.todo));
async function refreshRx() {
  if (!store.settings.get().rxntConnected?.[pid()]) return { skipped: 'RxNT not connected' };
  // Its own hidden window, so prescriptions never hold up or reset the schedule reader.
  const r = await rxtasks.refresh(() => rxnt.readPendingOnce(pid()));
  rxWaitingAlerts();
  send('sync', syncStatus());
  return r;
}
// Prescriptions are time-sensitive: once one has waited an hour during office hours, alert (once per item).
// Texts say only how many are waiting, never a name or a drug.
function rxWaitingAlerts() {
  if (!watcher.officeHours()) return;
  // Which ones were already alerted is saved as a one-way hash (this file isn't encrypted, so no names or drugs in it);
  // older readable keys are converted the first time through.
  const hk = (x) => require('crypto').createHash('sha256').update(x).digest('hex').slice(0, 20);
  const st = store.syncState.get(), seen = {};
  for (const [k, t] of Object.entries(st.rxAlerted || {})) seen[k.includes('|') ? hk(k) : k] = t;
  const key = (i) => hk(`${i.kind}|${i.patient}|${i.med || ''}|${i.at || ''}`);
  // A failed send counts even when RxNT only gave a number (no row with a time).
  const due = rxtasks.list().items.filter((i) => ['pending', 'refill', 'failed'].includes(i.kind) && (i.kind === 'failed' || (i.at && Date.now() - new Date(i.at) >= 36e5)));
  const fresh = due.filter((i) => !seen[key(i)]);
  if (!fresh.length) { if (Object.keys(st.rxAlerted || {}).some((k) => k.includes('|'))) store.syncState.set({ rxAlerted: seen }); return; }
  fresh.forEach((i) => { seen[key(i)] = Date.now(); });
  for (const k of Object.keys(seen)) if (Date.now() - seen[k] > 14 * 864e5) delete seen[k];
  store.syncState.set({ rxAlerted: seen });
  const c2 = fresh.filter((i) => rxtasks.needsPhysician(i));
  const text = c2.length ? `${fresh.length} prescription${fresh.length > 1 ? 's' : ''} waiting (${c2.length} Schedule II, needs Dr. Baig)` : `${fresh.length} prescription${fresh.length > 1 ? 's' : ''} waiting over an hour`;
  watcher.deliver([{ kind: 'rx', text }]);
}
// Checklist reminders: desktop notification, and a text if chosen. Texts never include the task wording (it may name a patient).
setInterval(() => {
  if (!pid()) return;
  const hits = checklist.dueNow(pid()); if (!hits.length) return;
  const pref = { desk: true, text: false, ...((store.settings.get().alertPrefs || {}).task || {}) };
  for (const i of hits) {
    if (pref.desk) notify('Reminder', 'A checklist reminder is due.', () => { showWindow(); send('nav', 'today'); });
    if (pref.text) {
      const at = new Date(i.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      ringrx.alertNumber(pid()).then((to) => to && ringrx.sendSms(pid(), to, `Ruhwell Front Desk: a checklist reminder is due (${at}).`)).catch(() => {});
    }
  }
  send('checklist-updated', true);
}, 30000);

ipcMain.handle('rxnt:signin', async () => {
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
// ---------- One shared RxNT reader window, with a queue so jobs never collide ----------
const rx = { win: null, pid: null, high: [], low: [], busy: false };
function reader() {
  const id = pid();
  if (!rx.win || rx.win.isDestroyed() || rx.pid !== id) {
    if (rx.win && !rx.win.isDestroyed()) rx.win.destroy();
    rx.win = rxnt.openReader(id); rx.pid = id;
    // If the hidden page crashes or hangs, throw it away so the next job gets a fresh one (same saved session).
    const w = rx.win, drop = (why) => { diag('rxnt', 'reader rebuilt', { why }); if (rx.win === w) rx.win = null; if (!w.isDestroyed()) w.destroy(); };
    w.webContents.on('render-process-gone', (_e, d) => drop((d && d.reason) || 'crashed'));
    w.webContents.on('unresponsive', () => drop('unresponsive'));
  }
  return rx.win;
}
// Two lanes: things you click ("high") always run before background work ("low").
function rxQueue(job, priority = 'low') {
  const lane = priority === 'high' ? 'high' : 'low';
  return new Promise((resolve, reject) => { rx[lane].push({ job, resolve, reject, priority: lane }); pump(); });
}
async function pump() {
  if (rx.busy) return;
  const next = rx.high.shift() || rx.low.shift();
  if (!next) return;
  rx.busy = true; rx.current = next.priority;
  send('rx-busy', { high: rx.high.length + (next.priority === 'high' ? 1 : 0), low: rx.low.length + (next.priority === 'low' ? 1 : 0) });
  let timer;
  const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('RxNT took too long. Retrying shortly.')), 90000); });
  try { next.resolve(await Promise.race([next.job(reader()), limit])); }
  catch (e) {
    // A stuck page: throw away the hidden RxNT window so the next job starts fresh.
    if (rx.win && !rx.win.isDestroyed() && (/too long/.test(e.message) || rx.win.webContents.isCrashed())) { rx.win.destroy(); rx.win = null; }
    next.reject(e);
  }
  clearTimeout(timer);
  rx.busy = false;
  if (!rx.high.length && !rx.low.length) send('rx-busy', { high: 0, low: 0 });
  pump();
}
const inFlight = {};

// Day cache: visits + provider blocks per date, refreshed in the background.
// Days read from RxNT. The last good copy of the coming week is kept (encrypted) so the app opens with the
// schedule right away, marked with when it was read, while it refreshes.
const dayCache = {};
let dayCacheTimer = null;
const attended = (a) => /^(completed|check-?in completed)$/i.test(String(a.statusText || '').trim()) || (!a.statusText && /^(CKC|COM|CMP)/i.test(String(a.statusCode || '')));
const cxOrMissed = (a) => /cancel|delet|no.?show|missed/i.test(String(a.statusText || '')) || (!a.statusText && /^(CAN|CNL|CXL|CC|DEL|LC|NS|MIS)/i.test(String(a.statusCode || '')));
function saveDayCache() { clearTimeout(dayCacheTimer); dayCacheTimer = setTimeout(() => { try { const from = ymd(new Date(Date.now() - 864e5)), out = {}; for (const [d, v] of Object.entries(dayCache)) if (d >= from && d <= addDays(ymd(new Date()), 8) && v.items) out[d] = { items: v.items, blocks: v.blocks, at: v.at }; store.raw.writeSecure('daycache.bin', out); } catch {} }, 2000); }
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d + n); return ymd(x); };
function loadDayCacheFile() { try { const saved = store.raw.readSecure('daycache.bin', {}); const keepFrom = ymd(new Date(Date.now() - 864e5)); for (const [d, v] of Object.entries(saved || {})) if (d >= keepFrom && v && v.items && !dayCache[d]) dayCache[d] = { ...v, saved: true }; } catch {} }
app.whenReady().then(loadDayCacheFile);
async function loadDay(date, priority = 'low') {
  if (userOut('rxnt') || rxnt.blockedAuth(pid())) return { needsLogin: true };
  const key = date + priority;
  if (isMac && dozing && !recentMacInput()) return { error: 'waiting for wake' };
  if (inFlight[key]) return inFlight[key];
  return (inFlight[key] = loadDayNow(date, priority).finally(() => delete inFlight[key]));
}
const dropSeen = {};   // date -> when a sudden drop was first seen (believed on the next read)
async function loadDayNow(date, priority) {
  const id = pid();
  let r = await rxQueue((w) => rxnt.fetchDay(id, date, w), priority);
  if (r.needsLogin) { rxntSignedOut(id); return r; }
  // Check the day before it replaces what's on screen.
  if (r.items && r.date && r.date !== date) return { error: `RxNT showed ${r.date} instead of ${date}` };
  if (r.items) {
    const prev = dayCache[date];
    // Availability view didn't load: keep the visits only it had shown, so portal-confirmed visits don't vanish.
    if ((r.incomplete || []).includes('availability') && prev && prev.items) {
      const have = new Set(r.items.map((i) => String(i.appointmentId)));
      const keep = prev.items.filter((i) => !have.has(String(i.appointmentId)) && (i.seenIn || []).length === 1 && i.seenIn[0] === 'availability');
      if (keep.length) r = { ...r, items: [...r.items, ...keep].sort((a, b) => String(a.start).localeCompare(String(b.start))) };
    }
    // Compare the same sources on both sides. dayCache already includes today's EHR rows.
    if (date === ymd(new Date())) mergeEhrToday(r);
    // A day that suddenly lost most of its visits is read again before it's believed (a half-loaded page looks the same).
    // Believed only when a second read shows exactly the same visits as the first suspicious one.
    const before = prev && prev.items ? prev.items.length : 0, ids = r.items.map((i) => String(i.appointmentId)).sort().join(',');
    if (!r.closed && before >= 2 && r.items.length <= Math.floor(before / 2)) {
      const seen = dropSeen[date];
      if (!(seen && Date.now() - seen.at < 20 * 60000 && seen.ids === ids)) {
        dropSeen[date] = { at: Date.now(), ids }; diag('schedule', 'sudden drop held', { from: before, to: r.items.length, day: Math.round((new Date(date) - new Date(ymd(new Date()))) / 864e5), sched: r.items.filter((i) => !(i.seenIn || []).includes('ehr') || (i.seenIn || []).length > 1).length, ehrOnly: r.items.filter((i) => (i.seenIn || []).length === 1 && i.seenIn[0] === 'ehr').length, availOnly: r.items.filter((i) => (i.seenIn || []).length === 1 && i.seenIn[0] === 'availability').length });
        return { error: 'fewer visits than before; checking again before showing it' };
      }
    }
    delete dropSeen[date];
  }
  if (r.items) {
    if (!userOut('rxnt')) setRxntFlag(id, true);   // a read that finishes after a sign-out doesn't sign back in
    dayCache[date] = { ...r, at: Date.now() }; saveDayCache();
    store.patients.upsert(r.items.filter((i) => i.patientId).map((i) => ({
      patientId: i.patientId, chart: i.chart, first: i.first, last: i.last, dob: i.dob, age: i.age,
      cell: i.cell, home: i.home, preferred: i.preferred, email: i.email, visitType: i.visitType,
      // A visit counts as "last visit" only once it really happened (checked in / completed); a cancelled or missed one
      // never does. Upcoming ones still set the next visit.
      ...(attended(i) ? { visitAt: i.start, seenAt: i.start } : new Date(i.start) > Date.now() && !cxOrMissed(i) ? { visitAt: i.start } : {}),
    })));
    store.syncState.set({ schedule: { at: new Date().toISOString() } });
    send('day', { date, ...dayCache[date] }); send('sync', syncStatus());
  }
  return r;
}
// Third source for today: the EHR's "Today's Appointments" (read with prescriptions). A visit any source lists
// is real; one only the EHR has is added, so a portal-confirmed visit never looks cancelled.
function mergeEhrToday(r) {
  const t = rxtasks.extras().today;
  if (!t || t.date !== ymd(new Date()) || Date.now() - new Date(t.at) > 30 * 60000) return;
  const have = new Map(r.items.map((i) => [String(i.appointmentId), i]));
  for (const e of t.items) {
    const x = have.get(String(e.appointmentId));
    if (x) { x.seenIn = [...new Set([...(x.seenIn || []), 'ehr'])]; if (!x.statusText && e.statusText) x.statusText = e.statusText; if (e.encounter) x.encounter = e.encounter; continue; }
    const rec = Object.values(store.patients.all()).find((p) => String(p.patientId) === String(e.patientId));
    const phone = String(e.preferred || (rec && (rec.cell || rec.preferred || rec.home)) || '').replace(/\D/g, '').slice(-10);
    r.items.push({ ...e, chart: (rec && rec.chart) || '', cell: (rec && rec.cell) || '', home: (rec && rec.home) || '', phone, phoneSource: phone ? 'Preferred' : '' });
  }
  r.items.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}
async function preload(center) {
  const c = center || ymd(new Date());
  const order = [0, 1, -1, 2, -2, 3, -3, 4];   // nearest days first
  for (const n of order) { const d = addDays(c, n); if (!dayCache[d] || Date.now() - dayCache[d].at > 5 * 60000) await loadDay(d); }
}
ipcMain.handle('rxnt:day', async (_e, date, force) => {
  const c = dayCache[date];
  if (c && !force) {
    if (Date.now() - c.at > 3 * 60000) loadDay(date, 'high');   // stale: show cached, refresh quietly
    setTimeout(() => preload(date), 500);
    return { ...c, cached: true };
  }
  const r = await loadDay(date, 'high');
  setTimeout(() => preload(date), 500);
  return r.items ? { ...dayCache[date] } : r;
});
ipcMain.handle('rxnt:range', async (_e, from, days) => {
  const out = {};
  for (let i = 0; i < days; i++) { const d = addDays(from, i); if (dayCache[d]) out[d] = dayCache[d]; }
  // Fill gaps right away (ahead of background work); each finished day is pushed to the window.
  for (let i = 0; i < days; i++) { const d = addDays(from, i); if (!dayCache[d] || Date.now() - dayCache[d].at > 5 * 60000) loadDay(d, 'high'); }
  return out;
});

ipcMain.handle('ringrx:login', async (_e, { username, password, otp }) => {
  try { const r = { ok: true, ...(await ringrx.login(pid(), username, password, otp)) }; activity.add('RingRx', 'sign-in', {}, true); setTimeout(() => runPart('comms', 'sign-in'), 500); return r; }
  catch (e) { activity.add('RingRx', 'sign-in', { reason: e.code || 'failed' }, false); return { ok: false, error: e.message, code: e.code }; }
});
ipcMain.handle('ringrx:logout', () => { ringrx.logout(pid()); return true; });

ipcMain.handle('settings:get', () => store.settings.get());
// Settings the screens may change; the app's own bookkeeping (versions, sign-in state, diagnostics setup) can't be
// changed from a screen.
const INTERNAL_SETTINGS = ['ghDiag', 'lastVersion', 'prevVersion', 'versionAt', 'lastRunVersion', 'schemaVersion', 'cacheClearedFor', 'rxntConnected', 'migratedV2', 'alertsOn343', 'backupOn360', 'dailyOn360', 'winShape385'];
ipcMain.handle('settings:set', (_e, s0) => {
  const s = Object.fromEntries(Object.entries(s0 && typeof s0 === 'object' ? s0 : {}).filter(([k]) => !INTERNAL_SETTINGS.includes(k)));
  const cur = store.settings.get();
  store.settings.set({ ...cur, ...s, watch: { ...cur.watch, ...(s.watch || {}) }, sync: { ...(cur.sync || {}), ...(s.sync || {}) } });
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
// ---------- Calls & texts (RingRx) ----------
async function syncComms(force) {
  const st = comms.status();
  if (!force && st.at && Date.now() - new Date(st.at) < 4 * 60000) return { skipped: 'checked recently' };
  send('sync', syncStatus());
  const r = await comms.sync(pid());
  if (r && r.ok) setTimeout(retryRingrxReads, 1000);
  if (r && r.fresh) {
    comms.handleReplies(r.fresh, (ev) => watcher.addEvents(ev));
    let n = 0; for (const m of r.fresh) n += checklist.resolveFollowUps(pid(), m.phone, m.at);
    if (n) send('checklist-updated', true);
  }
  send('sync', syncStatus()); send('comms-updated', true);
  if (!r) return { error: 'no answer' };
  if (r.skipped) return { skipped: 'not signed in or already running' };
  return r.ok ? { ok: true } : { error: r.error || "texts or calls didn't load" };
}
// Sent texts (Front Desk + RingRx app) used for "already messaged" and "review already asked" checks.
function historyForChecks() {
  const local = store.log.all();
  const rr = (store.ringrxHistory.get().items || []).filter((m) => !m.inbound && !local.some((h) => h.phone === m.phone && Math.abs(new Date(h.at) - new Date(m.at)) < 10 * 60000))
    .map((m) => ({ at: m.at, phone: m.phone, ok: true, message: m.body, source: 'ringrx', template: 'Sent from RingRx' }));
  return [...local, ...rr].sort((a, b) => new Date(b.at) - new Date(a.at));
}
ipcMain.handle('comms:sync', async () => { const o = await runPart('comms', 'manual'); return o.kind === 'verified'; });
ipcMain.handle('comms:texts', (_e, days) => comms.textThreads(days || 30));
ipcMain.handle('comms:calls', (_e, days) => comms.callList(days || 30));
ipcMain.handle('comms:thread', (_e, phone) => comms.thread(phone));
ipcMain.handle('comms:seen', (_e, phone) => { const ph = String(phone || '').replace(/\D/g, '').slice(-10); comms.markSeen(ph); send('sync', syncStatus()); ringrxRead(comms.unreadRingrxTexts(ph)); return true; });
// Read in the app → read in RingRx (in the background; if RingRx refuses, the app still shows it read).
// Ones that don't go through (offline, RingRx busy) wait in a small list and are retried after each sync and restart.
function ringrxRead(ids) {
  const id = pid(); if (!id || !ids || !ids.length) return;
  const cb = store.callbacks.get(); cb.rrPending = [...new Set([...(cb.rrPending || []), ...ids.map(String)])].slice(-5000); store.callbacks.set(cb);
  ringrx.markRead(id, ids).then((done) => {
    // Confirmed ones leave the list; the rest move to the back so one stubborn id can't block the others.
    const c2 = store.callbacks.get(), left = (c2.rrPending || []).filter((x) => !done.includes(x)), failed = new Set(ids.map(String).filter((x) => !done.includes(x)));
    c2.rrPending = [...left.filter((x) => !failed.has(x)), ...left.filter((x) => failed.has(x))]; store.callbacks.set(c2);
    if (done.length) { comms.setRingrxRead(done); send('sync', syncStatus()); }
    if (done.length < ids.length) activity.add('RingRx', 'mark-read', { waiting: ids.length - done.length }, false);
  }).catch(() => {});
}
function retryRingrxReads() { const p = store.callbacks.get().rrPending || []; if (p.length) ringrxRead(p.slice(0, 50)); }
// RxNT portal messages (sidebar chat): read-only, alert on new patient messages.
let portal = { at: null, error: null, me: null, conversations: [] };
// Speed: the last portal read is kept (encrypted, on this computer) so after a restart the list shows at once
// instead of blank until RxNT answers.
function loadPortalFile() { try { const v = store.raw.readSecure('portal.bin', null); if (v && Array.isArray(v.conversations) && (!portal.at || (v.at && v.at > portal.at))) portal = { ...v, error: null }; } catch {} }
app.whenReady().then(loadPortalFile);
const savePortal = () => { try { store.raw.writeSecure('portal.bin', { at: portal.at, me: portal.me, conversations: portal.conversations, seeded: portal.seeded }); } catch {} };
async function refreshPortal() {
  const id = pid(); if (!id || !store.settings.get().rxntConnected?.[id]) return { skipped: 'RxNT not connected' };
  const gen = runGen.portal || 0;   // a read that timed out (or was replaced by a newer one) must not write over newer data
  try {
    const r = await rxnt.readMessages(id);
    if (gen !== (runGen.portal || 0)) return { skipped: 'superseded by a newer read' };
    // A failed read keeps what we knew (it's not an empty inbox) and says so.
    if (r.error) { portal = { ...portal, error: r.error, failedAt: new Date().toISOString() }; return portal; }
    const before = new Map(portal.conversations.map((c) => [c.id, c.at])), seeded = portal.seeded;
    portal = { at: new Date().toISOString(), error: null, me: r.me, conversations: r.conversations, seeded: true };
    if (seeded) {   // after the first successful read, anything new or updated that needs a reply alerts (even if the inbox was empty before)
      const fresh = r.conversations.filter((c) => c.needsReply && c.unread && before.get(c.id) !== c.at);
      const nowIso = new Date().toISOString();
    for (const p of fresh) store.patients.update(p.key, { firstSeenAt: nowIso });   // shows a "New" tag in Patients for a week
    if (fresh.length) watcher.addEvents(fresh.map((c) => ({ kind: 'portal', text: `RxNT portal message from ${c.title}` })));
    }
    savePortal(); send('comms-updated', true); send('sync', syncStatus());
  } catch (e) { portal = { ...portal, error: 'failed', failedAt: new Date().toISOString() }; }
  return portal;
}
ipcMain.handle('portal:list', () => ({ ...portal, conversations: portal.conversations.map((c) => ({ ...c, done: comms.doneSince('p:' + c.id, c.at) })) }));
ipcMain.handle('portal:done', (_e, id) => { comms.markDone('p', String(id)); return true; });
ipcMain.handle('portal:thread', async (_e, id) => { try { return await rxnt.msgThread(pid(), String(id)); } catch (e) { return { error: "Couldn't open this conversation." }; } });
ipcMain.handle('portal:send', async (_e, id, text) => {
  let r; try { r = await rxnt.msgSend(pid(), String(id), String(text || '').slice(0, 4000)); } catch (e) { r = { error: "Couldn't reach RxNT. It wasn't sent." }; }
  diag('portal', r.ok ? 'reply sent' : 'reply not sent', { status: r.status, shape: r.shape });   // never the text
  if (r.ok) { activity.add('RxNT', 'portal-reply', {}); comms.markDone('p', String(id)); setTimeout(() => runPart('portal', 'after reply').catch(() => {}), 1500); }
  return r;
});
ipcMain.handle('portal:refresh', async () => { const o = await runPart('portal', 'manual'); return o.kind === 'verified'; });
ipcMain.handle('comms:laterCounts', () => comms.laterCounts());
ipcMain.handle('comms:snooze', (_e, key, until) => { comms.snooze(String(key), Number(until)); return true; });
ipcMain.handle('comms:snoozes', () => comms.snoozes());
ipcMain.handle('comms:woke', () => comms.woke());
// Every minute: anything snoozed whose time came back gets a pop-up (no names) and a "Back from Later" tag on Today.
setInterval(() => { try {
  const n = comms.snoozeTick(); if (!n) return;
  diag('snooze', 'back from later', { n });
  notify(n === 1 ? 'Back from Later' : `${n} items back from Later`, 'Something you postponed is due now. Open Today to see it.', () => { showWindow(); send('nav', 'today'); });
  send('comms-updated'); send('back-from-later', n); attention();
} catch {} }, 60000);
ipcMain.handle('comms:ignore', (_e, phone, on) => { comms.ignore(String(phone || '').replace(/\D/g, '').slice(-10), on !== false); send('sync', syncStatus()); return true; });
ipcMain.handle('comms:done', (_e, kind, phone) => { comms.markDone(kind, phone); try { const p = Object.values(store.patients.all()).find((x) => x.phone === String(phone).replace(/\D/g, '').slice(-10)); activity.add(kind === 'c' ? 'RingRx' : 'RingRx', kind === 'c' ? 'call-done' : 'text-done', { who_contact: p ? `${p.first || ''} ${p.last || ''}`.trim() : phone }); } catch {} send('sync', syncStatus()); return true; });
const ph10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
ipcMain.handle('comms:spam', (_e, phone, on, force) => { const p = ph10(phone); comms.markSpam(p, on !== false, !!force); activity.add('RingRx', on !== false ? 'marked-spam' : 'not-spam', { number: p }); send('sync', syncStatus()); send('comms-updated', true); return true; });
ipcMain.handle('comms:spamList', () => comms.spamList());
/* ---------- Faxes (Doximity) ---------- */
// Doximity asked for a code: saved (survives restarts); no quiet sign-in with the saved password until the user
// signs in themselves (fax:signin clears it).
let faxCodeAt = Date.parse((store.settings.get().faxes || {}).codeWaitAt || '') || 0;
function setFaxCodeWait(v) { faxCodeAt = v ? Date.now() : 0; const f = store.settings.get().faxes || {}; store.settings.set({ ...store.settings.get(), faxes: { ...f, codeWaitAt: v ? new Date().toISOString() : null } }); }
async function syncFaxes() {
  if (faxCodeAt) return { skipped: 'waiting for the Doximity code' };
  const r = await faxes.sync();
  if (r && r.added) {
    for (const f of r.fresh || []) activity.add('Doximity', 'fax-received', { fax: f.id.slice(0, 12), from_number: f.number, pages: f.pages });
    if (!r.firstRun) watcher.addEvents([{ kind: 'fax', text: r.added === 1 ? 'New fax' : `${r.added} new faxes` }]);   // no names, ever; the first full import isn't an alert
  }
  // Refresh the fax screen whenever something changed, including an earlier download that finally came through.
  if (r && (r.added || r.downloaded)) send('faxes-updated', true);
  if (r && r.ok && r.failed) diag('faxes', 'files retrying', { n: r.failed });
  // A code is needed: say so once, then stop signing in with the saved password until the user finishes it.
  if (r && r.needsLogin && faxes.status().error === 'code' && !faxCodeAt) { setFaxCodeWait(true); notify('Doximity needs a code', 'Click to finish signing in (one time).', () => { showWindow(); send('nav', 'settings'); }); }
  send('sync', syncStatus());
  return r;
}
ipcMain.handle('fax:list', () => faxes.list());
// Sorting help: the window sends rendered pages; text is read here (OCR, on this computer) into a category
// and up to three possible patients. Only the category and the suggestions are kept, not the text.
ipcMain.handle('fax:sort', async (_e, id, pages) => {
  const f = faxes.list().find((x) => x.id === String(id)); if (!f) return null;
  try {
    const text = await ocr.read(pages);
    const pats = Object.entries(store.patients.all()).map(([key, p]) => ({ key, first: p.first, last: p.last, dob: p.dob }));
    const fd = ocr.found(text);
    const meta = { category: ocr.categorize(text, f.from), suggest: ocr.suggest(text, pats), found: fd.name || fd.dob ? { name: fd.name, dob: fd.dob } : null, senderName: fd.sender || null, sentAt: fd.sentAt || null, ocrAt: new Date().toISOString(), ocrV: 2 };
    faxes.setMeta(String(id), meta); return meta;
  } catch (e) { faxes.setMeta(String(id), { ocrAt: new Date().toISOString(), ocrError: String(e.message || e).slice(0, 80), category: 'Unreadable' }); return null; }
});
ipcMain.handle('fax:pdf', (_e, id) => faxes.pdf(String(id)));
// New referral: the fax names a patient who isn't in RxNT yet. Marked, it becomes a Needs Attention item; the app
// then looks the patient up in RxNT by last name (quick search, not the full list) until they appear, and says so.
ipcMain.handle('fax:referral', (_e, id, on) => {
  const f = faxes.list().find((x) => x.id === String(id)); if (!f) return false;
  faxes.setMeta(String(id), { referral: on ? { at: new Date().toISOString(), status: 'waiting' } : null, ...(on ? { category: 'Referral' } : {}) });
  diag('faxes', on ? 'marked new referral' : 'referral cleared'); send('faxes-updated', true); return true;
});
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
async function referralCheck(onlyId) {
  const id = pid(); if (!id || !store.settings.get().rxntConnected?.[id]) return { skipped: 'RxNT not connected' };
  const open = faxes.list().filter((f) => f.referral && f.referral.status === 'waiting' && f.status === 'new' && f.found && f.found.name && (!onlyId || f.id === onlyId));
  let ready = 0;
  for (const f of open) {
    const parts = f.found.name.split(' '), last = parts[parts.length - 1], first = parts[0];
    if (!last || last.length < 2) continue;
    const r = await rxQueue((w) => rxnt.listLetter(w, last)).catch(() => null);
    if (!r || r.needsLogin || r.timedOut) continue;
    if (r.rows && r.rows.length) store.patients.upsert(r.rows);
    const all = Object.entries(store.patients.all()).map(([key, p]) => ({ key, ...p }));
    const hit = all.find((p) => normName(p.last) === normName(last) && (f.found.dob ? String(p.dob || '').slice(0, 10) === f.found.dob : normName(p.first).startsWith(normName(first).slice(0, 3))));
    if (hit) { faxes.setMeta(f.id, { referral: { ...f.referral, status: 'ready', key: hit.key, readyAt: new Date().toISOString() } }); ready++; }
  }
  if (ready) { notify('A referred patient is in RxNT now', 'Their fax is ready to save to the chart.', () => { showWindow(); send('nav', 'faxes'); }); send('faxes-updated', true); }
  diag('faxes', 'referral check', { open: open.length, ready });
  return { ok: true, ready };
}
ipcMain.handle('fax:referralCheck', (_e, id) => referralCheck(id ? String(id) : null));
setInterval(() => { if (busyNow() && faxes.list().some((f) => f.referral && f.referral.status === 'waiting')) referralCheck().catch(() => {}); }, 20 * 60000);
// Save a copy of a fax wherever Maria picks (the app's own copy stays encrypted). Logged for bookkeeping.
ipcMain.handle('fax:save', async (_e, id) => {
  const f = faxes.pdf(String(id)); if (!f) return { error: 'notdownloaded' };
  const it = (faxes.list ? faxes.list() : []).find((x) => x.id === String(id)) || {};
  const day = it.at ? new Date(it.at).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const ext = f.mime === 'application/pdf' ? 'pdf' : 'tif';
  const name = `Fax ${day} ${String(it.from || it.number || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 40)}`.trim() + '.' + ext;
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, Buffer.from(f.data, 'base64'));
  activity.add('Doximity', 'fax-saved', { fax: String(id).slice(0, 12) }, true);
  return { ok: true, path: r.filePath };
});
// Notes from the screens (errors, which screen is open, layout problems). Only short plain values go in, and
// the log's own scrubber hides anything that could be a name or a number.
ipcMain.on('diag:ui', (_e, what, info) => {
  const safe = {};
  for (const [k, v] of Object.entries(info || {}).slice(0, 8)) {
    if (typeof v === 'number' || typeof v === 'boolean') safe[String(k).slice(0, 20)] = v;
    else if (typeof v === 'string') safe[String(k).slice(0, 20)] = v.replace(/[^\w .:#>\-\/×,()]/g, '').slice(0, 160);
  }
  diag('ui', String(what).replace(/[^\w .:-]/g, '').slice(0, 40), safe);
});
// Usage counts for improving the app: which screens and buttons are used (ids only, never names or text),
// per day, kept 60 days; plus a snapshot of settings choices (on/off and option values, no numbers or keys).
const USAGE_FILE = 'usage.json';
let usage = null, usageT = null;
const recentSteps = [];   // the last 40 clicks/screens with times (button ids only), for Problem or Idea reports
const usageLoad = () => usage || (usage = (() => { try { return store.raw.readPlain(USAGE_FILE, {}) || {}; } catch { return {}; } })());
ipcMain.on('usage', (_e, k) => {
  if (typeof k !== 'string' || !/^[\w:.\- ]{1,60}$/.test(k)) return;
  recentSteps.push([Date.now(), k]); if (recentSteps.length > 40) recentSteps.shift();
  const u = usageLoad(), d = ymd(new Date()); (u.days = u.days || {})[d] = u.days[d] || {}; u.days[d][k] = (u.days[d][k] || 0) + 1;
  clearTimeout(usageT); usageT = setTimeout(() => { try { const cut = ymd(new Date(Date.now() - 60 * 864e5)); for (const x of Object.keys(u.days)) if (x < cut) delete u.days[x]; store.raw.writePlain(USAGE_FILE, u); } catch {} }, 5000);
});
ipcMain.on('usage-inventory', (_e, ids) => { if (!Array.isArray(ids)) return; const u = usageLoad(); u.inventory = ids.filter((x) => typeof x === 'string' && /^[\w:.\- ]{1,60}$/.test(x)).slice(0, 600); });
function usageSummary() {
  const u = usageLoad(), cut = ymd(new Date(Date.now() - 7 * 864e5)), tot = {};
  for (const [d, m] of Object.entries(u.days || {})) if (d >= cut) for (const [k, n] of Object.entries(m)) tot[k] = (tot[k] || 0) + n;
  const top = Object.entries(tot).sort((a, b) => b[1] - a[1]);
  const screens = top.filter(([k]) => k.startsWith('screen:')).map(([k, n]) => `${k.slice(7)} ${n}`).join(', ');
  const buttons = top.filter(([k]) => !k.startsWith('screen:') && !k.startsWith('time:')).slice(0, 40).map(([k, n]) => `${k} ${n}`).join(', ');
  const time = top.filter(([k]) => k.startsWith('time:')).map(([k, n]) => `${k.slice(5)} ${Math.round(n / 2)}m`).join(', ');
  const used = new Set(Object.values(u.days || {}).flatMap((m) => Object.keys(m)));
  const never = (u.inventory || []).filter((k) => !used.has(k)).slice(0, 80).join(', ');
  const st = store.settings.get(), on = (v) => (v ? 'on' : 'off');
  const snap = [`sending hours ${(st.quietHours || {}).start || '?'}-${(st.quietHours || {}).end || '?'}`, `office hours ${(st.sync || {}).busyStart || '?'}-${(st.sync || {}).busyEnd || '?'}`, `signature ${on(st.signatureOn)}`, `morning summary ${on((st.summary || {}).on)}`, `wrap-up nudge ${on((st.nudge || {}).on)}`, `start at login ${on(st.openAtLogin)}`, `keep running ${on(st.closeToTray)}`, `sound ${on(st.sound)}`, `daily backup ${on(st.autoBackup)}`, `templates ${(st.templates || []).length}`, `greetings ${on(st.greetings !== false)}`, `alerts ${Object.entries(st.alertPrefs || {}).map(([k, v]) => `${k}:${v && v.desk ? 'P' : ''}${v && v.text ? 'T' : ''}`).join(' ')}`, `mac zoom ${st.macZoom || 'default'}`].join(' · ');
  return `Usage (last 7 days):\n  screens: ${screens || '—'}\n  time on screens: ${time || '—'}\n  buttons: ${buttons || '—'}\n  never used (60 days): ${never || '—'}\nSettings: ${snap}\n\n`;
}
// A problem report carries only what's needed for that moment: the accounts and the last 2 hours of the log
// (the weekly check carries the full week).
function reportText() {
  const acc = Object.entries(accountHealth()).map(([k, a]) => `  ${k}: ${a.state || a.level}${a.why ? ' · ' + scrub(a.why) : ''}`).join('\n');
  const since = Date.now() - 2 * 3600e3, recent = [];
  for (const l of diagBundle(1).split('\n')) { const m = l.match(/^(\d\d):(\d\d):(\d\d) /); if (!m) continue; const t = new Date(); t.setHours(+m[1], +m[2], +m[3], 0); if (+t >= since) recent.push(l); }
  return `Ruhwell Front Desk ${app.getVersion()} · ${process.platform}\nAccounts:\n${acc}\n\nLast 2 hours:\n${recent.slice(-300).join('\n') || '(nothing logged)'}\n`;
}
// Findings: what went wrong this week, counted and dated, instead of a raw log. Sign-in problems, failed reads,
// failed or uncertain sends and faxes, slow reads, layout problems, and data that looks wrong. No patient details.
function findings(quiet = []) {
  // Two weeks of log, so this week can be compared with the week before.
  const L = diagLines(14), groups = new Map(), slow = {}, slowPrev = {}, out = [], wk = Date.now() - 7 * 864e5;
  const lastOk = {}, mem = [], cpu = [], sleeps = [], settingsChanged = new Set();
  const stamp = (d, t) => new Date(`${d}T${t}:00`).getTime();
  // kind: 'person' (someone needs to do something) or 'self' (it recovered by itself); decided below.
  const add = (k, d, t, kind = 'person', part = '') => { const at = stamp(d, t), g = groups.get(k) || { n: 0, prev: 0, first: '', last: '', lastAt: 0, kind, part };
    if (at < wk) { g.prev++; groups.set(k, g); return; }
    g.n++; if (!g.first) g.first = `${d} ${t}`; g.last = `${d} ${t}`; g.lastAt = at; groups.set(k, g); };
  for (const { day: d, line } of L) {
    const m = line.replace(/\r$/, '').match(/^(\d\d:\d\d):\d\d (\S+)\s+(.*)$/); if (!m) continue; const [, t, part, rest] = m;
    const at = stamp(d, t), recent = at >= wk;
    const why = ((rest.match(/why=(.*?)(?: tries=|$)/) || [])[1] || '').replace(/\s*ms=\d+/g, '').trim();
    if (/^ok /.test(rest) && recent) lastOk[part] = Math.max(lastOk[part] || 0, at);
    if (/^msg call /.test(rest)) add(`RxNT message call · ${rest.replace(/^msg call\s*/, '').slice(0, 220)}`, d, t, 'self');
    else if (/quiet sign-in steps result=(failed|step)/.test(rest)) add(`Sign-in detail · ${part}: ${((rest.match(/steps=(.*)$/) || [])[1] || '').split(' > ').slice(-3).join(' > ').slice(0, 120)}`, d, t, 'self', part);
    else if (/quiet sign-in result=(code|failed|step|bad)/.test(rest)) add(`Sign-in · ${part}: quiet sign-in stopped (${rest.match(/result=(\w+)/)[1] === 'code' ? 'needs a verification code' : rest.match(/result=(\w+)/)[1]})`, d, t, 'person', part);
    else if (/^failed /.test(rest) && !/cancelled/.test(why)) add(`Read failed · ${part}: ${why.trim() || 'no reason given'}`, d, t, 'person', part);
    else if (/^skipped /.test(rest) && /not connected/.test(why)) add(`Paused · ${part}: ${why.trim()}`, d, t, 'person', part);
    else if (/file stopped|file uncertain|upload.*(failed|uncertain)/.test(rest)) add(`Fax not filed · ${rest.replace(/\s+/g, ' ').slice(0, 90)}`, d, t);
    else if (/(send|sent|text|email).*(failed|uncertain)/.test(rest) && part !== 'ui') add(`Send problem · ${part}: ${rest.replace(/\s+/g, ' ').slice(0, 90)}`, d, t);
    else if (part === 'ui' && /^mismatch /.test(rest)) add(`Screen didn't match · ${(rest.match(/where=(\S+)/) || [])[1] || '?'}: ${((rest.match(/what=(.*?)(?: \w+=|$)/) || [])[1] || '').slice(0, 90)}`, d, t);
    else if (part === 'ui' && /^layout /.test(rest)) add(`Layout problem · ${(rest.match(/screen=(\S+)/) || [])[1] || '?'}: ${(rest.match(/issues=(.*)$/) || [])[1] || ''}`.slice(0, 160), d, t);
    else if (/^(usage|sleep|woke|unlocked|locked) ?/.test(rest) && part === 'app') {
      if (recent && /^usage /.test(rest)) { const mm = +((rest.match(/memMB=(\d+)/) || [])[1] || 0), cc = +((rest.match(/cpu=(\d+)/) || [])[1] || 0); if (mm) mem.push(mm); cpu.push(cc); }
      if (recent && /^woke /.test(rest)) sleeps.push(+((rest.match(/mins=(\d+)/) || [])[1] || 0));
    }
    else if (part === 'settings' && /^changed /.test(rest)) { if (recent) ((rest.match(/keys=(\S+)/) || [])[1] || '').split(',').filter(Boolean).forEach((k) => settingsChanged.add(k)); }
    else if (/reader rebuilt|crash|uncaught|error/i.test(rest)) {
      // Errors say where (file:line) and on which screen, so they can be found.
      const msg = ((rest.match(/msg=(.*?)(?: at=| kind=| screen=| last=|$)/) || [])[1] || rest).replace(/\s+/g, ' ').slice(0, 80);
      const loc = [(rest.match(/at=(\S+)/) || [])[1], (rest.match(/screen=(\S+)/) || [])[1] && `on ${(rest.match(/screen=(\S+)/) || [])[1]}`, (rest.match(/last=(\S+)/) || [])[1] && `after ${(rest.match(/last=(\S+)/) || [])[1]}`].filter(Boolean).join(', ');
      add(`Technical · ${part}: ${msg}${loc ? ` (${loc})` : ''}`, d, t);
    }
    const ok = rest.match(/^ok .*ms=(\d+)/); if (ok) { const ms = +ok[1], bucket = recent ? slow : slowPrev; bucket[part] = Math.max(bucket[part] || 0, ms); }
  }
  // A read or sign-in problem counts as "fixed itself" when that part read fine afterwards.
  for (const g of groups.values()) if (g.kind === 'person' && g.part && lastOk[g.part] > g.lastAt) g.kind = 'self';
  const line = ([k, g]) => `  ${k} — ${g.n}× (first ${g.first}, last ${g.last})${g.prev ? ` · week before: ${g.prev}×` : ' · new this week'}`;
  const rows = [...groups.entries()].filter(([, g]) => g.n).sort((a, b) => b[1].n - a[1].n);
  const person = rows.filter(([, g]) => g.kind === 'person'), self = rows.filter(([, g]) => g.kind === 'self');
  const gone = [...groups.entries()].filter(([, g]) => !g.n && g.prev).map(([k, g]) => `  ${k} — ${g.prev}× the week before, none this week`);
  out.push('Needs a person:');
  out.push([...quiet.map((q) => `  Computer gone quiet · ${q}`), ...person.slice(0, 20).map(line)].join('\n') || '  Nothing.');
  out.push('Fixed itself (no action needed):');
  out.push(self.slice(0, 15).map(line).join('\n') || '  Nothing.');
  if (gone.length) { out.push('Better than the week before:'); out.push(gone.slice(0, 10).join('\n')); }
  out.push('This computer:');
  if (mem.length) out.push(`  App memory: typical ${mem.sort((a, b) => a - b)[Math.floor(mem.length / 2)]} MB, highest ${Math.max(...mem)} MB · CPU highest ${Math.max(...cpu)}%`);
  if (sleeps.length) out.push(`  Computer asleep: ${sleeps.length}× this week, longest ${Math.round(Math.max(...sleeps) / 6) / 10} h`);
  if (settingsChanged.size) out.push(`  Settings changed this week: ${[...settingsChanged].slice(0, 15).join(', ')}`);
  const sl = Object.entries(slow).filter(([, ms]) => ms > 20000).map(([k, ms]) => `${k} ${Math.round(ms / 1000)}s${slowPrev[k] ? ` (week before ${Math.round(slowPrev[k] / 1000)}s)` : ''}`);
  if (sl.length) out.push(`  Slow reads (slowest this week): ${sl.join(', ')}`);
  // Data that looks wrong (counts only).
  try {
    const P = Object.values(store.patients.all()), d10 = (x) => String(x || '').replace(/\D/g, '');
    const byPhone = {}; P.forEach((p) => { const ph = d10(p.phone); if (ph) byPhone[ph] = (byPhone[ph] || 0) + 1; });
    const data = [[P.filter((p) => !d10(p.phone)).length, 'patients with no phone'], [P.filter((p) => d10(p.phone) && d10(p.phone).length !== 10).length, 'phones that are not 10 digits'],
      [P.filter((p) => p.age != null && p.age < 18 && p.contactType !== 'parent').length, 'minors with no parent set'], [Object.values(byPhone).filter((n) => n > 1).length, 'phone numbers shared by 2+ patients'],
      [P.filter((p) => (p.emailTyped || p.email) && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test((p.emailTyped || p.email).trim())).length, 'emails that look wrong']].filter(([n]) => n);
    if (data.length) out.push('  Data to check: ' + data.map(([n, l]) => `${n} ${l}`).join(', '));
  } catch {}
  try { const rx = rxtasks.list(); const f = (rx.items || []).filter((i) => i.kind === 'failed').length; if (f) out.push(`  Prescriptions that failed to send (in RxNT): ${f}`); } catch {}
  return `===== Findings (last 7 days) =====\n${out.join('\n')}\n`;
}
function diagText(quiet = []) {
  // Header from safe fields only (state + scrubbed reason), never raw text.
  const acc = Object.entries(accountHealth()).map(([k, a]) => `  ${k}: ${a.state || a.level}${a.action ? ' (' + a.action + ')' : ''}${a.why ? ' · ' + scrub(a.why) : ''}${a.at ? ' · last confirmed ' + a.at : ''}`).join('\n');
  const size = (d) => { let n = 0; try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); n += f.isDirectory() ? size(p) : fs.statSync(p).size; } } catch {} return n; };
  const mb = (b) => (b / 1048576).toFixed(1) + ' MB', ud = app.getPath('userData');
  // The biggest top-level folders (app folder names only), to see what fills the data folder.
  let big = ''; try { big = fs.readdirSync(ud, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => [f.name, size(path.join(ud, f.name))]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, b]) => `${n.replace(/[^\w .-]/g, '').slice(0, 24)} ${mb(b)}`).join(', '); } catch {}
  const head = `Ruhwell Front Desk ${app.getVersion()} · ${process.platform} ${process.arch} · saved ${new Date().toISOString()}\nData folder: ${mb(size(ud))} (cache ${mb(size(path.join(ud, 'Cache')) + size(path.join(ud, 'Code Cache')))})${big ? `\nBiggest: ${big}` : ''}\nAccounts:\n${acc}\n\n`;
  const st = store.settings.get(), up = (() => { try { return updater.status(); } catch { return {}; } })();
  const ver = `Version ${app.getVersion()}${st.versionAt ? ` since ${String(st.versionAt).slice(0, 10)}` : ''}${st.prevVersion ? ` (was ${st.prevVersion})` : ''} · update check: ${up.status || '?'}${up.version ? ` ${up.version}` : ''} · sends scheduled texts: ${sendsScheduledTexts() ? 'yes' : 'no'}\n`;
  return head + ver + findings(quiet) + '\n' + usageSummary() + '\n===== Last 100 log lines (for detail) =====\n' + diagLines(1).slice(-100).map((x) => x.line).join('\n') + '\n';
}
ipcMain.handle('diag:save', async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), `Ruhwell Front Desk diagnostics ${ymd(new Date())}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, diagText()); return { ok: true, path: r.filePath };
});
// Diagnostics to GitHub: weekly (if on) and on demand, into a PRIVATE repository Almas owns, with an access key he
// creates and enters himself (stored encrypted). The file is the same scrubbed text as Save Diagnostics (no
// patient details). The repository is checked to be private before anything is sent.
const GH_REPO = 'almasbaigg/ruhwell-diagnostics';   // the private diagnostics repository (changeable in Settings)
const ghCfg = () => { const c = store.settings.get().ghDiag || {}; return { ...c, repo: c.repo || GH_REPO }; };
const ghToken = () => { try { return (store.raw.readSecure('gh-diag.bin', {}) || {}).token || ''; } catch { return ''; } };
async function gh(pathname, opts = {}) {
  const t = ghToken(); if (!t) throw new Error('no key');
  const r = await fetch(`https://api.github.com${pathname}`, { ...opts, headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Ruhwell-Front-Desk', ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) });
  const body = await r.json().catch(() => ({})); return { status: r.status, body };
}
async function ghCheck() {
  const repo = ghCfg().repo; if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return { error: 'Enter the repository as owner/name.' };
  if (!ghToken()) return { error: 'Add the access key first.' };
  let r; try { r = await gh(`/repos/${repo}`); } catch { return { error: "Couldn't reach GitHub." }; }
  if (r.status === 401) return { error: 'GitHub refused the key (expired or mistyped).' };
  if (r.status === 404) return { error: "Repository not found, or the key can't see it." };
  if (r.status !== 200) return { error: `GitHub answered ${r.status}.` };
  if (!r.body.private) return { error: 'That repository is public. Diagnostics only go to a private repository.' };
  return { ok: true };
}
// A problem report typed by the user: known patient names, long numbers and email addresses are removed before upload.
function scrubNote(t) {
  let s = String(t || '').slice(0, 4000);
  try { const names = new Set(); for (const p of Object.values(store.patients.all())) for (const n of [p.first, p.last]) { const x = String(n || '').trim(); if (x.length >= 3) names.add(x.toLowerCase()); }
    s = s.replace(/[A-Za-z][A-Za-z'\-]{2,}/g, (w) => (names.has(w.toLowerCase()) ? '[name]' : w)); } catch {}
  return s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\d[\d\s().-]{5,}\d/g, '[number]');
}
// Each computer keeps only its last 3 Diagnostics files in the repo; older ones go when a new one is sent.
// Problem or Idea reports are never removed here (they're removed once a release addresses them).
async function ghTidy(who, dev) {
  const repo = ghCfg().repo, r = await gh(`/repos/${repo}/contents/Diagnostics`); if (r.status !== 200 || !Array.isArray(r.body)) return;
  const mine = r.body.filter((f) => f.type === 'file' && f.name.endsWith(` – ${who} ${dev}.txt`)).map((f) => {
    const m = f.name.match(/^(\d{4}-\d\d-\d\d) (\d{1,2})\.(\d\d) (AM|PM)/); if (!m) return null;
    const h = (+m[2] % 12) + (m[4] === 'PM' ? 12 : 0); return { f, t: Date.parse(`${m[1]}T${String(h).padStart(2, '0')}:${m[3]}:00`) };
  }).filter(Boolean).sort((a, b) => b.t - a.t);
  for (const { f } of mine.slice(3)) {
    try { await gh(`/repos/${repo}/contents/${['Diagnostics', f.name].map(encodeURIComponent).join('/')}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `Tidy: older diagnostics (${who} ${dev})`, sha: f.sha }) }); } catch {}
  }
  if (mine.length > 3) diag('diag', 'github tidied', { removed: mine.length - 3 });
}
// Problem or Idea: the note (scrubbed) plus context that helps fix it without patient details: what was on screen,
// the last steps (button names only), recent errors from the log, account states, window size.
function reportText(note, screen, extra) {
  // One box (Almas, Dec 2): no problem/idea label.
  const t0 = Date.now() - 30 * 60000, fmt = (t) => new Date(t).toTimeString().slice(0, 8);
  const steps = recentSteps.filter(([t]) => t >= t0).slice(-25).map(([t, k]) => `  ${fmt(t)} ${k}`).join('\n') || '  (none)';
  let logs = ''; try { const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, from = new Date(t0), fhm = `${String(from.getHours()).padStart(2, '0')}:${String(from.getMinutes()).padStart(2, '0')}`;
    logs = diagLines(1).map((x) => x.line.replace(/\r$/, '')).filter((l) => l.slice(0, 5) >= fhm && l.slice(0, 5) <= hm && !/^\S+ ui +(screen|display)/.test(l)).slice(-40).join('\n'); } catch {}
  let accts = ''; try { const st = syncStatus(); accts = Object.entries(st.accounts || {}).map(([k, a]) => `  ${k}: ${a && a.state}`).join('\n'); } catch {}
  const ctx = String(extra.context || '').replace(/[^\w :=,.\-|/]/g, '').slice(0, 300);
  return [`PROBLEM OR IDEA`, `Screen: ${String(screen).replace(/[^\w -]/g, '').slice(0, 30)}${ctx ? ` · ${ctx}` : ''}`,
    `What happened / idea:\n${scrubNote(note)}`, extra.expected ? `What was expected:\n${scrubNote(extra.expected)}` : '',
    `Version ${app.getVersion()} · ${process.platform === 'darwin' ? 'Mac' : 'PC'} ${require('os').release()} · window ${win && !win.isDestroyed() ? win.getSize().join('x') : '?'} · zoom ${win && !win.isDestroyed() ? win.webContents.getZoomFactor() : '?'}`,
    `\nLast steps (30 min):\n${steps}`, `\nAccounts:\n${accts}`, `\nLog (30 min, no screen changes):\n${logs || '  (nothing)'}`].filter(Boolean).join('\n') + '\n';
}
// Every try is recorded (when, and why it failed), so Settings can say exactly what happened and when.
async function ghSend(why = 'manual', note = '', screen = '', extra = {}) {
  const r = await ghSendOnce(why, note, screen, extra), at = new Date().toISOString();
  store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), ...(r && r.ok ? { lastAt: at, lastFail: null } : { lastFail: { at, error: String((r && r.error) || 'Not sent').slice(0, 160) } }) } });
  return { ...r, at };
}
// Other computers whose daily check is 2+ days late (from the file names in the private diagnostics folder only).
async function quietComputers(me, dev) {
  const r = await gh(`/repos/${ghCfg().repo}/contents/Diagnostics`); if (r.status !== 200 || !Array.isArray(r.body)) return [];
  const last = {};
  for (const f of r.body) { const m = String(f.name).match(/^(\d{4}-\d\d-\d\d) .* – (?:Daily check|Diagnostics) – (.+)\.txt$/); if (m && (!last[m[2]] || m[1] > last[m[2]])) last[m[2]] = m[1]; }
  const today = new Date(), out = [];
  for (const [who, day] of Object.entries(last)) { if (who === `${me} ${dev}`) continue; const days = Math.floor((today - new Date(`${day}T12:00:00`)) / 864e5); if (days >= 2) out.push(`${who}: last daily check ${day} (${days} days ago). Is the app open there?`); }
  return out;
}
async function ghSendOnce(why = 'manual', note = '', screen = '', extra = {}) {
  const c = await ghCheck(); if (!c.ok) { diag('diag', 'github not sent', { why: c.error }); return c; }
  const who = String(store.settings.get().userName || process.platform).replace(/[^\w-]/g, '').slice(0, 20) || 'computer';
  const d = new Date(), stamp = `${ymd(d)}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  // Two folders, no subfolders; plain file names that sort by date: "Reports/2026-12-01 9.19 AM – Problem report – Almas PC.txt".
  const h12 = d.getHours() % 12 || 12, ampm = d.getHours() < 12 ? 'AM' : 'PM', dev = process.platform === 'darwin' ? 'Mac' : 'PC';
  const nice = `${ymd(d)} ${h12}.${String(d.getMinutes()).padStart(2, '0')} ${ampm} – ${note ? 'Feedback' : why === 'daily' || why === 'weekly' ? 'Daily check' : 'Diagnostics'} – ${who} ${dev}.txt`;
  const file = `${note ? 'Reports' : 'Diagnostics'}/${nice}`;
  const body = note ? reportText(note, screen, extra) : diagText(note ? [] : await quietComputers(who, dev).catch(() => []));   // never screenshots (they can show patients)
  let r; try { r = await gh(`/repos/${ghCfg().repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `${note ? 'Problem report' : 'Diagnostics'} ${stamp} (${who}, ${app.getVersion()}, ${why})`, content: Buffer.from(body, 'utf8').toString('base64') }) }); }
  catch { r = { status: 0 }; }
  // GitHub sometimes saves the file but times out answering (522 seen Dec 2): look before calling it failed,
  // and try once more if it really isn't there.
  if (r.status !== 201 && r.status !== 200) {
    const url = `/repos/${ghCfg().repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}`;
    const there = async () => { try { return (await gh(url)).status === 200; } catch { return false; } };
    await new Promise((res) => setTimeout(res, 3000));
    if (!(await there())) {
      diag('diag', 'github retry', { status: r.status });
      try { r = await gh(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `${note ? 'Problem report' : 'Diagnostics'} ${stamp} (${who}, ${app.getVersion()}, ${why})`, content: Buffer.from(body).toString('base64') }) }); } catch { r = { status: 0 }; }
      if (r.status !== 201 && r.status !== 200) { await new Promise((res) => setTimeout(res, 3000)); if (!(await there())) { diag('diag', 'github not sent', { status: r.status }); return { error: r.status ? `GitHub answered ${r.status}. Try again in a minute.` : "Couldn't reach GitHub." }; } }
    }
  }
  if (!note) ghTidy(who, dev).catch(() => {});
  store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), lastAt: d.toISOString() } });
  diag('diag', 'github sent', { why }); activity.add('App', 'diagnostics-sent', { to: 'GitHub', why });
  return { ok: true, file };
}
ipcMain.handle('diag:gh:status', () => ({ repo: ghCfg().repo || 'almasbaigg/ruhwell-diagnostics', weekly: ghCfg().weekly !== false, hasKey: !!ghToken(), lastAt: ghCfg().lastAt || null, lastFail: ghCfg().lastFail || null }));
ipcMain.handle('diag:gh:set', async (_e, { repo, token, weekly }) => {
  if (typeof token === 'string' && token.trim()) store.raw.writeSecure('gh-diag.bin', { token: token.trim() });
  store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), ...(repo != null ? { repo: String(repo).trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '') } : {}), ...(weekly != null ? { weekly: !!weekly } : {}) } });
  return ghCheck();
});
ipcMain.handle('diag:gh:forget', () => { try { store.raw.writeSecure('gh-diag.bin', {}); } catch {} store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), weekly: false } }); return true; });
ipcMain.handle('diag:gh:send', () => ghSend('manual'));
ipcMain.handle('diag:gh:report', (_e, { note, screen, kind, expected, context } = {}) => ghSend('report', String(note || '').trim() || '(no description)', screen, { kind, expected: String(expected || '').trim(), context }));
// "Capture the App": a picture of the main window (behind the report box) for Problem or Idea.
// (diag:capture removed: problem reports carry no screenshots.)
// Daily (Almas, Dec 1): checked every 2 hours; sends when the last upload is 20+ hours old (key + repo set). Turned on
// once for computers set up before (the setting keeps its old name "weekly" = automatic). Old ones are tidied (last 3 kept).
setInterval(() => { const c = ghCfg(); if (c.weekly === false || !c.repo || !ghToken()) return; if (c.lastAt && Date.now() - new Date(c.lastAt) < 20 * 3600e3) return; ghSend('daily').catch(() => {}); }, 2 * 3600e3);
ipcMain.handle('fax:read', (_e, id, read) => { try { const f = faxes.update(String(id), { readAt: read === false ? null : new Date().toISOString() }); send('sync', syncStatus()); return !!f; } catch { return false; } });
ipcMain.handle('fax:mark', (_e, id, st) => { if (!['new', 'notpatient', 'spam', 'done'].includes(st)) return false; let f = null; try { f = faxes.update(String(id), { status: st, doneAt: st === 'new' ? null : new Date().toISOString() }); } catch { return false; } activity.add('Doximity', 'fax-marked', { fax: String(id).slice(0, 12), as: st }); send('sync', syncStatus()); return !!f; });
ipcMain.handle('fax:signin', async () => {
  const ok = await faxes.signIn(win);
  activity.add('Doximity', 'sign-in', {}, !!ok);
  if (ok) { setUserOut('faxes', false); setFaxCodeWait(false); const f = store.settings.get().faxes || {}; store.settings.set({ ...store.settings.get(), faxes: { ...f, signedIn: true } }); }
  send('sync', syncStatus()); return ok;
});
ipcMain.handle('fax:signout', async () => { await faxes.signOut(); setUserOut('faxes', true); const f = store.settings.get().faxes || {}; store.settings.set({ ...store.settings.get(), faxes: { ...f, signedIn: false } }); send('sync', syncStatus()); return true; });
ipcMain.handle('fax:loginState', () => faxes.loginState());
ipcMain.handle('fax:forgetLogin', () => faxes.forgetLogin());
ipcMain.handle('fax:open', (_e, id) => { const f = faxes.list().find((x) => x.id === String(id)); return inapp.open('doximity', faxes.PART, f ? faxes.faxUrl(f) : 'https://www.doximity.com/inbox/faxes', win); });
ipcMain.handle('fax:retry', async (_e, id) => { const ok = await faxes.retryDownload(String(id)); activity.add('Doximity', 'fax-download', { fax: String(id).slice(0, 12), retry: true }, ok); send('sync', syncStatus()); return ok; });
// Step 1 of filing: find the chart for the patient Maria picked and read it fresh from RxNT (for her to confirm).
// The chart she's shown is remembered here, so step 2 can only file into exactly that chart.
const shownChart = {};   // fax id -> { internalId, chart, key, at }
ipcMain.handle('fax:findChart', async (_e, key, faxId) => {
  const p = store.patients.all()[key]; if (!p) return { error: 'nopatient' };
  if (!store.settings.get().rxntConnected?.[pid()]) return { error: 'signin' };
  const profile = pid();
  const r = await rxnt.findChart(profile, { patientId: p.patientId, first: p.first, last: p.last, dob: p.dob });
  if (r.needsLogin) { rxntSignedOut(pid()); return { error: 'signin' }; }
  if (r.patient && faxId) shownChart[String(faxId)] = { profile, internalId: String(r.patient.internalId), chart: r.patient.chart, key, at: Date.now() };
  return r;
});
// Step 2: file it. One filing at a time; the fax is claimed and the attempt saved before anything is pressed
// in RxNT. If a past attempt ended uncertain (crash, timeout), the app only checks the chart; it never
// presses Save again by itself.
let filingNow = false;
const faxTitle = (f) => {
  const d = new Date(f.at || Date.now());
  const date = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
  return { date, title: `Fax ${String(f.id).replace(/[^a-z0-9]/gi, '').slice(0, 8)} – ${String(f.from || f.number || 'Doximity').replace(/\s+/g, ' ').slice(0, 36)} – ${date}` };
};
// The suggested title and description for a fax (Maria can change both before filing).
const faxRef = (f) => String(f.id).replace(/[^a-z0-9]/gi, '').slice(0, 8);
ipcMain.handle('fax:titleFor', (_e, id) => { const f = faxes.list().find((x) => x.id === String(id)); if (!f) return null; return { title: faxTitle(f).title, description: 'Fax received by Doximity, filed by Ruhwell Front Desk' }; });
// Every filing attempt is logged with how far it got and why it stopped (no names, chart numbers or titles).
ipcMain.handle('fax:file', async (_e, args) => {
  const t0 = Date.now(), aid = Math.random().toString(36).slice(2, 7);
  diag('fax', 'file start', { attempt: aid, again: !!(args && args.again) });
  let r;
  try { r = await fileFax(args || {}); } catch (e) { r = { error: 'exception', why: { msg: String(e && e.message || e).slice(0, 80) } }; }
  const w = r && r.why ? Object.entries(r.why).map(([k, v]) => `${k}:${v}`).join(' ') : '';
  diag('fax', r && r.ok ? 'file ok' : 'file stopped', { attempt: aid, result: r && r.ok ? 'ok' : (r && r.error) || 'unknown', step: (r && r.step) || '', why: w, ms: Date.now() - t0 });
  // A pop-up when it finishes (no names), since filing now runs in the background.
  try { if (r && r.ok) notify('Fax filed', r.already ? 'It was already in the chart, so it wasn\'t uploaded again.' : 'Saved to the chart and checked.', () => { showWindow(); send('nav', 'faxes'); });
        else if (r && !['confirm', 'busy', 'already'].includes(r.error)) notify('Fax not filed', 'Open Faxes to see why.', () => { showWindow(); send('nav', 'faxes'); }); } catch {}
  if (r) { delete r.why; delete r.step; }
  return r;
});
async function fileFax({ id, internalId, category, confirmed, again, title: wantTitle, description }) {
  id = String(id);
  if (confirmed !== true || !internalId) return { error: 'confirm' };
  const shown = shownChart[id];
  if (!shown || shown.profile !== pid() || shown.internalId !== String(internalId) || Date.now() - shown.at > 20 * 60000) return { error: 'confirm' };   // must be the chart she just saw
  if (!shown.chart) return { error: 'nochart' };   // no chart number from RxNT: don't file
  if (filingNow) return { error: 'busy' };
  const f = faxes.list().find((x) => x.id === id); const file = faxes.pdf(id);
  if (!f || !file) return { error: 'nofile' };
  if (f.status === 'filed' || f.filed || f.attempt?.state === 'done') return { error: 'already' };
  filingNow = true;   // claimed (synchronously, before any await)
  try {
    const { date, title: autoTitle } = faxTitle(f);
    // Maria's own title and description if she changed them (one line, trimmed). The fax's reference also goes in the
    // uploaded file's name, so the document can still be recognised.
    const clean = (v, n) => String(v || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    // The title must point to this fax alone: checking "is it in the chart?" by title would otherwise match an unrelated
    // document with the same name (e.g. "Labs") and call it filed. A title Maria types gets the fax reference added.
    const ref = faxRef(f), typed = clean(wantTitle, 110);
    const title = typed ? (typed.includes(ref) ? typed : `${typed} · fax ${ref}`) : autoTitle, desc = clean(description, 250) || 'Fax received by Doximity, filed by Ruhwell Front Desk';
    const prev = f.attempt;
    if (prev && ['saving', 'uncertain'].includes(prev.state)) {   // a past attempt may have saved: check only
      // An unsettled try in one chart blocks uploading into a different chart until it's sorted out.
      if (String(prev.internalId) !== String(internalId)) return { error: 'previous-chart', chart: prev.chart };
      const v = await rxnt.verifyInChart(prev.profile || shown.profile, prev.internalId, prev.title);
      if (v.needsLogin) { rxntSignedOut(pid()); return { error: 'signin' }; }
      if (v.unknown) return { error: 'uncertain' };   // couldn't read the chart: never treat that as "not there"
      if (v.found) { faxes.update(id, { status: 'filed', doneAt: new Date().toISOString(), filed: { chart: prev.chart, title: prev.title, at: new Date().toISOString() }, attempt: { ...prev, state: 'done' } }); activity.add('RxNT', 'fax-filed', { fax: id.slice(0, 12), chart: prev.chart, document: prev.title, verified: 'yes', note: 'found on re-check' }); send('sync', syncStatus()); return { ok: true, title: prev.title }; }
      // A negative search can't rule out a delayed Save. Upload again only when Maria says it's really not there
      // (after looking in RxNT) and at least 15 minutes after the earlier try; never automatically.
      activity.add('RxNT', 'fax-filed', { fax: id.slice(0, 12), chart: prev.chart, verified: 'no', note: 'earlier attempt not found in chart' }, false);
      if (again !== true || Date.now() - new Date(prev.at || 0) < 15 * 60000) return { error: 'notfound-after', chart: prev.chart, waitMin: Math.max(0, Math.ceil((15 * 60000 - (Date.now() - new Date(prev.at || 0))) / 60000)) };
    }
    // Before any first upload: is this exact fax (its title carries the fax id) already in the chart? It may have been
    // filed from the other computer. Found: mark filed, no upload. Can't tell: go ahead (nothing points to a copy).
    if (!prev) {
      // Look for both the title chosen now and the standard one (the other computer may have used it).
      let v0 = await rxnt.verifyInChart(shown.profile, String(internalId), title).catch(() => ({ unknown: true }));
      if (!v0.found && !v0.needsLogin && title !== autoTitle && autoTitle.includes(ref)) v0 = await rxnt.verifyInChart(shown.profile, String(internalId), autoTitle).catch(() => ({ unknown: true }));
      if (v0.needsLogin) { rxntSignedOut(pid()); return { error: 'signin', step: 'precheck' }; }
      if (v0.found) { faxes.update(id, { status: 'filed', doneAt: new Date().toISOString(), filed: { chart: shown.chart, title, at: new Date().toISOString() }, attempt: { state: 'done', internalId: String(internalId) } }); activity.add('RxNT', 'fax-filed', { fax: id.slice(0, 12), chart: shown.chart, document: title, verified: 'yes', note: 'already in chart, not uploaded again' }); send('sync', syncStatus()); return { ok: true, title, already: true }; }
    }
    faxes.update(id, { attempt: { state: 'uploading', profile: shown.profile, internalId: String(internalId), chart: shown.chart, title, at: new Date().toISOString() } });
    const ext = file.mime === 'image/tiff' ? 'tif' : 'pdf';
    const r = await rxnt.uploadToChart(shown.profile, internalId, file.data, { fileName: `Fax ${faxRef(f)} ${date.replace(/\//g, '-')}.${ext}`, title, description: desc, category: category || 'Other', docDate: date, mime: file.mime,
      onStep: (x) => send('fax-step', { id, step: x }),
      onSaving: () => {
        const attempt = { state: 'saving', profile: shown.profile, internalId: String(internalId), chart: shown.chart, title, at: new Date().toISOString() };
        if (!faxes.update(id, { attempt })) throw new Error('Unable to record fax attempt');
      } });
    activity.add('RxNT', 'fax-filed', { fax: id.slice(0, 12), chart: shown.chart, document: title, confirmed_by: `${(store.settings.get().userName || 'Staff').slice(0, 20)} (in app)`, verified: r.ok ? 'yes' : 'no', reason: r.error || '' }, !!r.ok);
    if (r.needsLogin) { faxes.update(id, { attempt: null }); rxntSignedOut(pid()); return { error: 'signin' }; }
    if (r.ok) {
      faxes.update(id, { status: 'filed', doneAt: new Date().toISOString(), filed: { chart: shown.chart, title, at: new Date().toISOString() }, attempt: { state: 'done', internalId: String(internalId), chart: shown.chart, title } });
      delete shownChart[id]; send('sync', syncStatus());
      return { ok: true, title };
    }
    if (r.error === 'uncertain') { diag('fax', 'file uncertain', { step: r.step || '', reply: (r.why && r.why.reply) || '' }); faxes.update(id, { attempt: { state: 'uncertain', profile: shown.profile, internalId: String(internalId), chart: shown.chart, title, at: new Date().toISOString() } }); return { error: 'uncertain' }; }
    faxes.update(id, { attempt: null });   // nothing was saved (stopped before Save)
    return { error: r.error || 'failed', step: r.step, why: r.why };
  } finally { filingNow = false; }
}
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
ipcMain.handle('comms:unseen', (_e, phone) => { comms.unmarkSeen(ph10(phone)); send('sync', syncStatus()); return true; });
ipcMain.handle('activity:list', (_e, f) => activity.list(f || {}));
// History screen: every recorded action in one list (activity log + sent texts/emails + schedule changes seen),
// with a category each. Stays on this computer.
ipcMain.handle('history:all', (_e, { days } = {}) => {
  const since = days ? Date.now() - days * 864e5 : 0, out = [];
  const CAT = (x) => /^fax/.test(x.type) ? 'Faxes' : x.type === 'email-sent' ? 'Emails' : /sign|key-loaded|signed-out/.test(x.type) ? 'Sign-ins' : x.type === 'settings-changed' ? 'Settings' : x.type === 'patient-edited' ? 'Patients' : /task/.test(x.type) ? 'Tasks' : /call-done|voicemail/.test(x.type) ? 'Calls' : x.type === 'text-done' || x.type === 'mark-read' ? 'Texts' : x.type === 'sync' ? 'Sync' : x.type === 'update' || x.type === 'error' ? 'App' : x.source || 'App';
  const LABEL = { 'fax-filed': 'Fax saved to chart', 'fax-received': 'Fax received', 'fax-marked': 'Fax sorted', 'fax-download': 'Fax downloaded', 'fax-saved': 'Fax saved as PDF', 'email-sent': 'Email sent', 'sign-in': 'Signed in', 'auto-sign-in': 'Signed in automatically', 'signed-out': 'Signed out', 'settings-changed': 'Settings changed', 'patient-edited': 'Patient edited', 'task-added': 'Task added', 'call-done': 'Call marked done', 'text-done': 'Text marked done', 'voicemail-play': 'Voicemail played', 'mark-read': 'Marked read', sync: 'Synced', update: 'App updated', error: 'Error', 'key-loaded': 'Gmail key loaded' };
  // "App" entries are things the app did on its own (syncs, automatic sign-ins, read receipts, downloads); hidden unless asked for.
  const SYS = new Set(['sync', 'auto-sign-in', 'key-loaded', 'mark-read', 'fax-received', 'fax-download', 'error', 'update', 'diagnostics-sent', 'history-export', 'signed-out', 'scheduled']);
  const PLAIN = { waiting: (v) => `${v} not marked read in RingRx yet (will retry)`, part: (v) => ({ rx: 'Prescriptions', gmail: 'Email', faxes: 'Faxes', comms: 'Texts and calls', schedule: 'Schedule', portal: 'RxNT messages', patients: 'Patient list' })[v] || v, manual: () => 'Started by hand' };
  const LABEL2 = { 'mark-read': "Couldn't mark texts read", 'marked-spam': 'Marked as spam', 'not-spam': 'Not spam', 'diagnostics-sent': 'Diagnostics sent', 'history-export': 'Activity Log exported', scheduled: 'Text scheduled' };
  try { for (const x of activity.list({})) { if (new Date(x.at) < since) continue; const { at, source, type, ok, who, ...rest } = x;
    const detail = {}; for (const [k, v] of Object.entries(rest)) { if (v === '' || v == null) continue; detail[k] = PLAIN[k] ? PLAIN[k](v) : v; }
    out.push({ at, cat: CAT(x), type, sys: SYS.has(type), title: `${LABEL2[type] || LABEL[type] || type} · ${source}`, ok, who: who || '', detail }); } } catch {}
  try { for (const h of store.log.all()) { if (new Date(h.at) < since) continue; const email = /email/i.test(h.template || '') || h.email; out.push({ at: h.at, cat: email ? 'Emails' : /review/i.test(h.template || '') ? 'Reviews' : 'Texts', title: `${email ? 'Email' : 'Text'} ${h.ok ? 'sent' : 'not sent'} · ${h.template || 'Message'}`, ok: h.ok !== false, who: h.by || '', detail: { to: h.name || '', number: h.phone || '', message: h.message || '', error: h.error || '' } }); } } catch {}
  try { for (const a of (store.watchState.get().alerts || [])) { if (new Date(a.at || 0) < since || !a.appt) continue; out.push({ at: a.at, cat: 'Schedule', title: ({ new: 'New visit booked', cancelled: 'Visit cancelled', noshow: 'No-show', rescheduled: 'Visit moved', checkin: 'Patient checked in', backon: 'Visit back on', rebooked: 'Visit rebooked', correction: 'Schedule corrected', status: 'Visit status changed' })[a.kind] || `Schedule: ${a.kind}`, ok: true, who: '', detail: { patient: `${a.appt.first || ''} ${a.appt.last || ''}`.trim(), visit: a.appt.start || '' } }); } } catch {}
  return out.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)).slice(0, 5000);
});
ipcMain.handle('history:export', async (_e, rows) => {
  const r = await dialog.showSaveDialog(win, { title: 'Export Activity Log', defaultPath: `Ruhwell Activity Log ${new Date().toISOString().slice(0, 10)}.csv`, filters: [{ name: 'Spreadsheet (CSV)', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  const q = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const keys = [...new Set((rows || []).flatMap((x) => Object.keys(x.detail || {})))];
  const lines = [['Date', 'Time', 'Category', 'Action', 'Result', 'By', ...keys].map(q).join(',')];
  for (const x of rows || []) { const d = new Date(x.at); lines.push([d.toLocaleDateString(), d.toLocaleTimeString(), x.cat, x.title, x.ok ? 'OK' : 'Failed', x.who, ...keys.map((k) => (x.detail || {})[k])].map(q).join(',')); }
  fs.writeFileSync(r.filePath, lines.join('\r\n'));
  activity.add('App', 'history-export', { rows: (rows || []).length });
  return { ok: true, path: r.filePath };
});
ipcMain.handle('activity:export', async (_e, f) => {
  const rows = activity.list(f || {});
  const r = await dialog.showSaveDialog(win, { title: 'Export activity log', defaultPath: `Ruhwell activity ${new Date().toISOString().slice(0, 10)}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  require('fs').writeFileSync(r.filePath, activity.csv(rows)); return { ok: true, n: rows.length };
});
ipcMain.handle('ringrx:openPortal', (_e, page) => shell.openExternal('https://portal.ringrx.com/' + ({ contacts: 'contacts', block: 'my-phone' }[page] || '')));
ipcMain.handle('alerts:test', async (_e, typed) => {
  // A typed number is used for this one test only; saving it stays with Save.
  const d = String(typed || '').replace(/\D/g, ''), to = d.length === 10 ? d : await ringrx.alertNumber(pid());
  if (!to) return { error: 'Add a number first.' };
  try { await ringrx.sendSms(pid(), to, 'Ruhwell Front Desk: alert texts are working.'); return { ok: true }; } catch (e) { return { error: e.message }; }
});
ipcMain.handle('watch:check', () => runPart('schedule', 'manual'));   // shared with the timer and Sync now
ipcMain.handle('watch:alerts', () => watcher.alerts());
ipcMain.handle('track:get', () => { try { tracking.backfill(watcher.alerts()); tracking.reconcile((store.watchState.get() || {}).snapshot); } catch {} return tracking.get(); });
ipcMain.handle('track:update', (_e, kind, id, patch) => tracking.update(kind, id, patch));
ipcMain.handle('watch:read', () => { watcher.markRead(); return true; });
ipcMain.handle('watch:handle', (_e, id, on) => { watcher.handle(id, on !== false); return true; });
// Undo for "Done" on Today: t:/c:/p: are texts, calls, portal messages; a: is a schedule alert.
ipcMain.handle('undo:done', (_e, key) => {
  const [kind, ...rest] = String(key || '').split(':'), id = rest.join(':');
  if (kind === 'a') watcher.handle(id, false); else if (['t', 'c', 'p'].includes(kind)) comms.unmarkDone(kind, id);
  send('sync', syncStatus()); return true;
});

// ---------- Sync status + patient directory sync ----------
let patientSync = { running: false, progress: null };
function syncStatus() {
  const st = store.syncState.get(), id = pid(), all = Object.values(store.patients.all());
  return {
    rxnt: !!store.settings.get().rxntConnected?.[id],
    ringrx: id ? ringrx.status(id).connected : false,
    patients: { ...(st.patients || {}), total: all.length, noPhone: all.filter((p) => !p.phone).length, running: patientSync.running, progress: patientSync.progress },
    schedule: st.schedule || null,
    alerts: watcher.status(),
    gmail: mail.status(),
    outbox: outbox.pending(), outboxEmail: outbox.pending('email'), outboxText: outbox.pending('text'),
    // What each part last read and whether it's reading right now (Today shows "Updated 9:42" / "Updating…").
    fresh: { schedule: (dayCache[ymd(new Date())] || {}).at || null, comms: Date.parse(store.ringrxHistory.get().at || '') || null, rx: lastOk.rx || null, gmail: lastOk.gmail || null, faxes: lastOk.faxes || null, portal: lastOk.portal || null },
    running: { ...syncRunning },
    rx: rxtasks.status(),
    needs: (() => { try { return comms.counts(); } catch { return { texts: 0, calls: 0 }; } })(),
    messages: comms.status(),
    portal: { at: portal.at, error: portal.error, waiting: portal.conversations.filter((c) => c.needsReply && !comms.doneSince('p:' + c.id, c.at)).length },
    faxUser: (() => { try { const c = faxes.savedLogin(); return c && c.u ? String(c.u) : ''; } catch { return ''; } })(),
    rxntUser: (() => { try { const u = rxnt.loginUser(pid()); if (u) return u; } catch {} const a = rxtasks.extras().account; return a && a.name ? [a.practice, `${a.name}${a.cred ? ', ' + a.cred : ''}`].filter(Boolean).join(' · ') : ''; })(),
    unsigned: rxtasks.extras().unsigned,
    locked: store.raw.lockedFiles().length > 0,
    health: Object.fromEntries(Object.keys(PLAN).filter((k) => k !== 'patients').map((k) => [k, { ok: lastOk[k] || null, failing: (fails[k] || 0) > 0 }])),
    accounts: accountHealth(),
    every: (() => { try { return Object.fromEntries(Object.keys(PLAN).map((k) => [k, normalEvery(k)])); } catch { return {}; } })(),   // minutes between checks right now, shown in Settings
    scheduleStale: scheduleStale(),
    faxes: faxes.status(),
    backup: backups.status(),
  };
}
async function syncPatientsNow() {
  const id = pid();
  if (patientSync.running || !id || !store.settings.get().rxntConnected?.[id]) return { skipped: patientSync.running ? 'already running' : 'RxNT not connected' };
  patientSync = { running: true, progress: { done: 0, total: 26, count: 0 } }; send('sync', syncStatus());
  const db = store.patients.all();
  const byChart = {}; Object.values(db).forEach((p) => { if (p.chart) byChart[p.chart] = p; });
  const knownCharts = new Set(Object.keys(byChart));
  const FRESH = 14 * 864e5;
  // Details are re-read every 14 days, and once for anyone whose email hasn't been looked for yet.
  const needsDetail = (row) => { const c = byChart[row.chart]; return !c || !c.detailAt || !c.emailChecked || Date.now() - c.detailAt > FRESH || (row.listedPhone && row.listedPhone !== c.listedPhone); };
  let count = 0, error = null;
  try {
    const started = Date.now(), LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    // Picks up where the last run stopped (a slow day can't keep skipping the later letters), and letters that
    // timed out last time are tried again first. A full pass is complete only when every letter really loaded.
    const prevState = store.syncState.get().patients || {};
    const startAt = Math.max(0, LETTERS.indexOf(prevState.cursor || 'A'));
    const doneLetters = new Set(prevState.cursor ? prevState.doneLetters || [] : []), missed = [];
    // Only letters still outstanding in this pass (missed ones first); finished letters aren't read again.
    const order = [...new Set([...(prevState.missed || []), ...LETTERS.slice(startAt), ...LETTERS.slice(0, startAt)])].filter((L) => !doneLetters.has(L));
    let pendingCharts = 0;
    let cursor = null, streak = 0;
    for (const [i, L] of order.entries()) {
      if (Date.now() - started > 30 * 60000) { error = 'took too long; continues next time'; cursor = L; diag('patients', 'time limit', { letter: L }); break; }
      let list = await rxQueue((w) => rxnt.listLetter(w, L));
      if (list.needsLogin) { if (await rxntSignedOut(id)) { error = 'RxNT signed out'; cursor = L; break; } list = await rxQueue((w) => rxnt.listLetter(w, L)); }   // signed back in: read this letter again
      if (list.needsLogin || list.timedOut) {
        missed.push(L); streak++; diag('patients', 'letter not loaded', { letter: L, why: list.needsLogin ? 'signin' : 'timeout' });
        // Three in a row means RxNT isn't answering (signed out or very slow): stop here and pick up from this
        // letter next time, instead of failing all 26.
        if (streak >= 3) { error = list.needsLogin ? 'RxNT signed out' : 'RxNT is slow right now; continues next time'; cursor = missed[missed.length - streak]; missed.splice(missed.length - streak, streak); break; }
        continue;
      }
      streak = 0;
      const quick = [];
      for (const [ri, row] of list.rows.entries()) {
        if (row.done || !needsDetail(row)) { quick.push(row); continue; }
        let r = await rxQueue((w) => rxnt.openPatient(w, L, ri, row));   // one chart per job
        if (r.needsLogin) { if (await rxntSignedOut(id)) { error = 'RxNT signed out'; cursor = L; break; } r = await rxQueue((w) => rxnt.openPatient(w, L, ri, row)); }
        if (r.failed || r.needsLogin) { quick.push({ ...row, emailChecked: false }); pendingCharts++; continue; }   // chart didn't open or didn't match: retried next run
        if (r.patient) store.patients.upsert([r.patient]);
        count++;
      }
      if (quick.length) store.patients.upsert(quick);
      count += quick.length;
      if (error) break;
      doneLetters.add(L);
      patientSync.progress = { letter: L, done: i + 1, total: order.length, count }; send('sync', syncStatus());
    }
    const complete = !error && LETTERS.every((L) => doneLetters.has(L));
    store.syncState.set({ patients: { ...(store.syncState.get().patients || {}), pendingCharts, ...(complete ? { at: new Date().toISOString(), cursor: null, doneLetters: [] } : { cursor: cursor || LETTERS.find((L) => !doneLetters.has(L)) || 'A', doneLetters: [...doneLetters] }), missed, error: error || (missed.length ? `${missed.length} letter${missed.length > 1 ? 's' : ''} didn't load; tried again next time` : null) } });
    if (!error && missed.length) error = `${missed.length} letters didn't load`;
  } catch (e) { error = e.message; store.syncState.set({ patients: { ...(store.syncState.get().patients || {}), error } }); }
  patientSync = { running: false, progress: null }; send('sync', syncStatus());
  // Patients sign themselves up through the RxNT portal: alert on anyone new since the last check. Also after a read
  // that stopped early: the new charts it found are real, and the next read would count them as already known.
  if (knownCharts.size) {
    const fresh = Object.values(store.patients.all()).filter((p) => p.chart && !knownCharts.has(p.chart));
    if (fresh.length) watcher.addEvents(fresh.slice(0, 10).map((p) => ({ kind: 'newpatient', key: p.key, text: `New patient in RxNT: ${`${p.first || ''} ${p.last || ''}`.trim() || 'chart ' + p.chart}` })));
  }
  return error ? { error: String(error).slice(0, 120) } : { ok: true };
}
/* ---------- Smart sync ----------
   What matters most is fast: new / cancelled appointments and texts / calls. The rest is slower.
   Office hours (Settings → Sync, weekdays) use the busy rate; evenings and weekends the quiet rate.
   Opening or focusing the app catches up anything older than 15 minutes. */
// Every run is also the real connection check for its account (a pill only turns green on a successful read).
const PLAN = {           // minutes: [busy, quiet]
  schedule: [5, 10],     // RxNT appointments: new, cancelled, rescheduled
  comms: [5, 10],        // RingRx texts and calls
  portal: [10, 20],      // RxNT portal messages
  gmail: [10, 30],
  rx: [10, 30],          // prescriptions and RxNT To-Do
  faxes: [5, 10],        // Doximity fax inbox
  patients: [240, 720],  // patient list (portal sign-ups)
};
const lastSync = { schedule: 0, comms: 0, portal: 0, gmail: 0, rx: 0, faxes: 0, patients: Date.now() };
function busyNow(d = new Date()) {
  const s = store.settings.get().sync || {}, hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.getDay() >= 1 && d.getDay() <= 5 && hm >= (s.busyStart || '08:00') && hm < (s.busyEnd || '17:00');
}
// Every part returns what this attempt proved: { ok: true } (real data read), { error } / { needsLogin }
// (failed), or { skipped } (busy, not connected, checked a moment ago: proves nothing either way).
const RUN = {
  schedule: () => watcher.check(),
  comms: () => syncComms(true),
  portal: async () => { const r = await refreshPortal(); return r.skipped ? r : r.error ? { error: r.error } : { ok: true }; },
  gmail: async () => { const st = await mail.check(); send('sync', syncStatus()); if (st && st.connected && !st.error && st.todoFailed) return { error: "the To Do list didn't load" }; return st && st.error ? { error: st.error === 'signin' ? 'sign-in needed' : st.error, needsLogin: st.error === 'signin' } : st && st.connected ? { ok: true } : { error: 'not connected' }; },
  rx: () => refreshRx(),
  patients: () => syncPatientsNow(),
  faxes: async () => { const r = await syncFaxes(); return r && (r.busy || r.off) ? { skipped: r.busy ? 'already running' : 'off' } : r; },
};
// Longest a part may take before it counts as failed (and is retried); nothing can hold "Syncing…" forever.
const DEADLINE_MIN = { schedule: 4, comms: 3, portal: 3, gmail: 2, rx: 5, faxes: 8, patients: 35 };
// The user can switch a source off in Settings → Connections (Faxes only for now).
const sourceOn = (k) => { if (k !== 'faxes') return true; const f = store.settings.get().faxes || {}; return f.enabled !== false && !userOut('faxes') && (!!f.signedIn || !!faxes.savedLogin()); };
// Did a run work? A failure is retried within minutes (3, then 6, 12…) instead of waiting the full interval.
const lastOk = {}, fails = {}, syncRunning = {}, lastErr = {};
// A short, plain reason for a failed run (shown in Accounts and the sync card, and written to the diagnostics log).
function whyFailed(k, r) {
  if (r && r.needsLogin) return 'sign-in needed';
  if (r && r.error) return String(r.error).slice(0, 120);
  if (r === false) return 'no answer';
  if (k === 'rx' && rxtasks.list().available === false) return (rxtasks.list().error || 'prescriptions page did not load');
  if (k === 'gmail' && mail.status().error) return mail.status().error;
  return '';
}
// Only an explicit success counts. Skipped, busy, empty or unknown answers never move "last checked".
function outcomeOf(k, r) {
  if (r && (r.skipped || r.busy)) return { kind: 'skipped', why: String(r.skipped || 'already running') };
  if (r && r.ok === true && !r.error && !r.needsLogin) return { kind: 'verified' };
  return { kind: 'failed', why: whyFailed(k, r) || 'no confirmed result' };
}
const normalEvery = (k) => (busyNow() ? PLAN[k][0] : PLAN[k][1]);
// One run per part at a time: the timer, Sync now, wake and the sync card all share it and get its real result.
const inflight = {}, runGen = {};   // runGen: bumped when a run starts or times out; late results from an older run are dropped
// When a part gives up (time limit or a long sleep), its hidden window is closed so the next run isn't "busy".
const ABORT = { rx: () => rxnt.abortPending(), faxes: () => faxes.abort(), schedule: () => { if (rx.win && !rx.win.isDestroyed()) rx.win.destroy(); rx.win = null; } };
// Signing RxNT out or in: reads already running belong to the old session and would wait out their time limit
// (4 min seen Dec 1). They're ended at once (not counted as failures) so fresh reads can start right away.
function restartRxntReads(why) { for (const k of ['schedule', 'rx', 'portal']) { const m = runMeta[k]; if (m && m.expire) { diag(k, 'stopped', { why }); m.expire(why, true); } } }
// Keep macOS from napping the app while a sync runs (App Nap froze hidden windows for minutes).
let napBlock = null;
function napGuard() { const busy = Object.keys(inflight).length > 0; if (busy && napBlock === null) napBlock = powerSaveBlocker.start('prevent-app-suspension'); else if (!busy && napBlock !== null) { try { powerSaveBlocker.stop(napBlock); } catch {} napBlock = null; } }
const runMeta = {};   // k -> { t0, expire } so a wall-clock check can end runs that a sleep froze
function runPart(k, how = 'timer') {
  if (SOURCE_OF[k] === 'RxNT' && (userOut('rxnt') || rxnt.blockedAuth(pid()))) return Promise.resolve({ kind: 'skipped', why: 'RxNT sign-in needed' });
  if (inflight[k]) return inflight[k];
  syncRunning[k] = true; lastSync[k] = Date.now(); runGen[k] = (runGen[k] || 0) + 1;
  const t0 = Date.now(); let timer;
  const deadline = new Promise((res) => {
    let expired = false;
    const expire = (why, quiet) => {
      if (expired || runMeta[k]?.expire !== expire) return;
      expired = true;
      runGen[k] = (runGen[k] || 0) + 1;
      res(quiet ? { skipped: why } : { error: why });
      try { ABORT[k]?.(); } catch {}
    };
    runMeta[k] = { t0, expire };
    timer = setTimeout(() => expire(`timed out after ${DEADLINE_MIN[k]} min`), DEADLINE_MIN[k] * 60000);
  });
  diag(k, 'start', { how });
  inflight[k] = Promise.race([Promise.resolve().then(RUN[k]).catch((e) => ({ error: String((e && e.message) || e || 'error').slice(0, 120) })), deadline]).then((r) => {
    clearTimeout(timer); delete runMeta[k];
    if (r?.ok && Date.now() - t0 >= DEADLINE_MIN[k] * 60000) {
      r = { error: 'result arrived after deadline' };
    }
    const o = outcomeOf(k, r), every = normalEvery(k);
    syncRunning[k] = false; delete inflight[k];
    if (o.kind === 'skipped') {
      diag(k, 'skipped', { how, why: o.why, ms: Date.now() - t0 });
      if (/running|busy/.test(o.why)) lastSync[k] = Date.now() - every * 60000 + 60000;   // busy: look again in a minute (not signed in: the normal interval)
    } else if (o.kind === 'verified') {
      lastOk[k] = Date.now(); fails[k] = 0; lastErr[k] = '';
      activity.add(SOURCE_OF[k], 'sync', { part: k, ...(how === 'timer' ? {} : { manual: true }) }, true);
      diag(k, 'ok', { how, ms: Date.now() - t0 });
    } else {
      lastErr[k] = o.why; fails[k] = (fails[k] || 0) + 1;
      activity.add(SOURCE_OF[k], 'sync', { part: k, ...(how === 'timer' ? {} : { manual: true }) }, false);
      diag(k, 'failed', { how, ms: Date.now() - t0, why: o.why, tries: fails[k] });
      // Quick first retry (most failures are a slow page or a session settling), then backing off. Based on the
      // normal interval, so a forced run (wake, Sync now) keeps its short retry.
      const retry = Math.min([0.67, 2, 5, 10][Math.min(fails[k], 4) - 1], every) * 60000;
      lastSync[k] = Date.now() - every * 60000 + retry;
    }
    send('sync', syncStatus()); napGuard();
    return o;
  });
  napGuard();
  return inflight[k];
}
// Wall-clock check (timers pause while a Mac sleeps): any run older than its limit ends now, so a wake never
// leaves everything hanging for 15 minutes. Also notices when timers were frozen (sleep or App Nap).
let lastTick = Date.now(), dozing = false;   // dozing: went to sleep and nobody has used the computer since
function recentMacInput() {
  try { return powerMonitor.getSystemIdleState(120) === 'active'; }
  catch { return false; }
}
function staleRunCheck(reason) {
  const now = Date.now();
  if (now - lastTick > 60000) {
    diag('app', 'timers were paused', { s: Math.round((now - lastTick) / 1000), reason });
    if (isMac && !recentMacInput()) dozing = true;
  }
  lastTick = now;
  for (const [k, m] of Object.entries(runMeta)) if (now - m.t0 > DEADLINE_MIN[k] * 60000) { diag(k, 'ended stale run', { reason, min: Math.round((now - m.t0) / 60000) }); m.expire(`stopped after a sleep (${reason})`); }
}
setInterval(() => {
  staleRunCheck('tick');
  if (dozing && recentMacInput() && net.isOnline()) {
    dozing = false;
    syncDue(2);
  }
}, 15000);
function syncDue(maxAgeMin) {
  staleRunCheck('dispatch');   // the planner timer can fire before the watchdog after wake
  if (!net.isOnline()) return;   // offline: nothing to read; saved data stays on screen and catch-up runs when it's back
  if (dozing) return;            // after a sleep, wait for a real wake (see catchUp)
  const busy = busyNow(), now = Date.now();
  for (const [k, [b, q]] of Object.entries(PLAN)) {
    if (inflight[k] || !sourceOn(k) || (SOURCE_OF[k] === 'RxNT' && (userOut('rxnt') || rxnt.blockedAuth(pid())))) continue;   // never two runs of the same source at once
    // After wake / back online (maxAgeMin given), every part that's overdue is read now, not just a few.
    const every = maxAgeMin != null && k !== 'patients' ? Math.min(maxAgeMin, b) : busy ? b : q;
    if (now - lastSync[k] < every * 60000) continue;
    runPart(k, maxAgeMin != null ? 'catch-up' : 'timer');
  }
}
setInterval(() => syncDue(), 20000);
const SOURCE_OF = { schedule: 'RxNT', rx: 'RxNT', portal: 'RxNT', patients: 'RxNT', comms: 'RingRx', gmail: 'Gmail', faxes: 'Doximity' };
// Why a part didn't work, in plain words.
function partReason(k) {
  const id = pid();
  if (SOURCE_OF[k] === 'RxNT' && !store.settings.get().rxntConnected?.[id]) return 'sign-in needed';
  if (k === 'comms' && !(id && ringrx.status(id).connected)) return 'sign-in needed';
  if (k === 'gmail' && mail.status().error === 'signin') return 'sign-in needed';
  if (k === 'faxes' && faxes.status().error === 'signin') return 'sign-in needed';
  if (k === 'faxes' && faxes.status().error === 'code') return 'needs a code';
  if (!net.isOnline()) return 'no internet';
  return lastErr[k] ? `couldn't load: ${lastErr[k]}` : "couldn't load";
}
// Manual "Sync" / "Check everything": runs one part now and reports how it went (the sync card shows each).
ipcMain.handle('sync:part', async (_e, k) => {
  if (!RUN[k] || k === 'patients') return { ok: false, reason: 'unknown' };
  if (!sourceOn(k)) return { ok: true, off: true };
  if (partReason(k) === 'sign-in needed') { fails[k] = (fails[k] || 0) + 1; return { ok: false, reason: 'sign-in needed' }; }
  // Joins a run already in progress and reports that run's real result.
  let o = await runPart(k, 'manual');
  // One quiet retry before showing a problem (RxNT is often just slow on the first read after a restart);
  // sign-in problems are shown at once, since a retry can't fix them.
  if (o.kind === 'failed' && !/sign|password|code|step/i.test(o.why || '')) o = await runPart(k, 'retry');
  if (o.kind === 'verified') return { ok: true, reason: '' };
  if (o.kind === 'skipped') return { ok: false, soft: true, reason: o.why === 'already running' ? 'still checking' : o.why };
  return { ok: false, reason: partReason(k) };
});
// Health for each account: green only when the last real read is fresh; amber when stale; red when sign-in is needed.
// One status per account, worked out here only; Settings, the sidebar, Today and the sync card all show this.
//   ok         Working · checked 9:42           (every part had a verified read recently)
//   retrying   Retrying                         (one failed read; the last verified data is still shown)
//   needs      Needs you · exact step           (sign in / code / a page to click / password changed)
//   unconfirmed Can't confirm · last checked X   (two or more failed reads, or nothing verified for too long)
//   offline    Offline · showing saved information
// `level` (green/grey/red/amber/off) and `why` are kept for the existing screens; `short` is the one-line text.
function accountHealth() {
  const w = watcher.status() || {}; if (w.lastRun && !w.lastError) lastOk.schedule = Math.max(lastOk.schedule || 0, Date.parse(w.lastRun) || 0);
  const busy = busyNow(), id = pid(), now = Date.now(), online = net.isOnline();
  const NAMES = { schedule: 'schedule', rx: 'prescriptions', portal: 'portal messages', comms: 'texts and calls', gmail: 'email', faxes: 'faxes' };
  const t = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const NEED = { signin: 'sign-in needed', code: 'needs a verification code', step: 'needs you to finish signing in', password: 'saved password stopped working', account: 'signed in to the wrong account' };
  const lvl = (name, keys, need) => {
    const at = Math.min(...keys.map((k) => lastOk[k] || 0)), atIso = at ? new Date(at).toISOString() : null;
    if (need) return { level: 'red', state: 'needs', action: need, why: NEED[need], short: `${name} ${NEED[need]}`, at: atIso };
    if (!online) return { level: 'grey', state: 'offline', why: 'offline · showing saved information', short: 'Offline · showing saved information', at: atIso };
    // Too old = about three missed reads at the normal pace (and at least an hour in office hours, four after).
    const tooOld = (k) => now - (lastOk[k] || 0) > Math.max(3 * normalEvery(k) * 60000, (busy ? 1 : 4) * 3600e3);
    const bad = keys.filter((k) => (fails[k] || 0) >= 2), retrying = keys.filter((k) => (fails[k] || 0) === 1);
    const stale = keys.filter((k) => lastOk[k] && tooOld(k));
    if (bad.length || stale.length) {
      const which = (bad.length ? bad : stale).map((k) => NAMES[k] || k).join(' and ');
      const why = bad.length ? `${which} couldn't load${lastErr[bad[0]] ? ' · ' + lastErr[bad[0]] : ''}` : `${which} not confirmed lately`;
      return { level: 'amber', state: 'unconfirmed', why, short: `${name}: can't confirm ${which}${at ? ' · last checked ' + t(at) : ''}`, at: atIso };
    }
    if (retrying.length) return { level: 'grey', state: 'retrying', why: 'retrying…', short: `${name}: retrying`, at: atIso };
    const waiting = keys.filter((k) => !lastOk[k]);
    // Never confirmed since the app opened, for longer than about three checks: can't confirm (not "checking" forever).
    const overdue = waiting.filter((k) => now - appStarted > Math.max(3 * normalEvery(k) * 60000, 15 * 60000));
    if (overdue.length) { const which = overdue.map((k) => NAMES[k] || k).join(' and '); return { level: 'amber', state: 'unconfirmed', why: `${which} not confirmed yet${lastErr[overdue[0]] ? ' · ' + lastErr[overdue[0]] : ''}`, short: `${name}: can't confirm ${which} yet`, at: atIso }; }
    if (waiting.length) return { level: 'grey', state: 'checking', why: `checking ${waiting.map((k) => NAMES[k] || k).join(', ')}…`, short: `${name}: checking…`, at: atIso };
    return { level: 'green', state: 'ok', why: '', short: `${name} · checked ${t(at)}`, at: atIso };
  };
  const g = mail.status(), fx = faxes.status(), rr = id ? ringrx.status(id) : { connected: false };
  const rxOn = !!store.settings.get().rxntConnected?.[id];
  const fxSet = (store.settings.get().faxes || {}).signedIn || faxes.savedLogin();
  return {
    rxnt: lvl('RxNT', ['schedule', 'rx', 'portal'], rxnt.blockedAuth(id) || (rxOn ? '' : rxntNeeds || 'signin')),
    ringrx: lvl('RingRx', ['comms'], rr.connected ? '' : rr.needsCode ? 'code' : 'signin'),
    gmail: lvl('Gmail', ['gmail'], g.error === 'signin' || (!g.connected && !lastOk.gmail) ? 'signin' : ''),
    doximity: userOut('faxes') ? { level: 'off', state: 'off', why: 'signed out', short: '' } : !fxSet ? { level: 'off', state: 'off', why: 'not set up', short: '' }
      : sourceOn('faxes') ? lvl('Doximity', ['faxes'], fx.error === 'code' || faxCodeAt ? 'code' : fx.error === 'signin' ? 'signin' : '') : { level: 'off', state: 'off', why: 'off', short: '' },
  };
}
// The schedule hasn't been read for 20+ minutes in office hours: Today shows a banner.
function scheduleStale() { const w = watcher.status() || {}; const last = Math.max(lastOk.schedule || 0, !w.lastError && w.lastRun ? Date.parse(w.lastRun) || 0 : 0); return busyNow() && pid() && store.settings.get().rxntConnected !== undefined && Date.now() - last > 20 * 60000 && Date.now() - appStarted > 20 * 60000 ? (last ? new Date(last).toISOString() : 'never') : null; }
const appStarted = Date.now();

// Waking from sleep or getting the internet back: catch up right away (schedule, texts and portal first).
let wasOnline = true;
// After waking or Wi-Fi coming back, wait until the internet actually answers (up to a minute) before syncing.
function catchUp(why = 'wake') {
  staleRunCheck(why);
  diag('app', 'wake/online: catching up', { why });
  const t0 = Date.now();
  // Wait until the internet is actually back; while offline, keep waiting (saved sign-ins are untouched).
  // Once online: everything not read in the last 2 minutes.
  // A Mac can wake briefly with the lid closed (Power Nap): don't start syncing then. Wait until someone is
  // actually using the computer (idle under 2 minutes) or the screen is unlocked.
  const active = recentMacInput;
  const tryNow = () => { if (net.isOnline() && active()) { dozing = false; setTimeout(() => syncDue(2), 3000); } else if (Date.now() - t0 < 30 * 60000) setTimeout(tryNow, Date.now() - t0 > 60000 ? 15000 : 3000); };
  setTimeout(tryNow, 4000);
}
app.whenReady().then(() => {
  powerMonitor.on('resume', () => catchUp('resume'));
  powerMonitor.on('unlock-screen', () => { staleRunCheck('unlock'); dozing = false; diag('app', 'unlocked'); syncDue(15); });
  powerMonitor.on('suspend', () => { dozing = true; sleptAt = Date.now(); diag('app', 'sleep'); });
  powerMonitor.on('resume', () => { if (sleptAt) diag('app', 'woke', { mins: Math.round((Date.now() - sleptAt) / 60000) }); sleptAt = 0; });
  // How heavy the app is over the day (memory and CPU, totals only), every 15 minutes.
  setInterval(() => { try { const m = app.getAppMetrics(); diag('app', 'usage', { memMB: Math.round(m.reduce((n, x) => n + ((x.memory && x.memory.workingSetSize) || 0), 0) / 1024), cpu: Math.round(m.reduce((n, x) => n + ((x.cpu && x.cpu.percentCPUUsage) || 0), 0)) }); } catch {} }, 15 * 60000);
  powerMonitor.on('lock-screen', () => diag('app', 'locked'));
  try { powerMonitor.on('user-did-become-active', () => { staleRunCheck('active'); dozing = false; syncDue(15); }); } catch {}
  setInterval(() => { const on = net.isOnline(); if (on && !wasOnline) catchUp(); wasOnline = on; }, 20000);
  // Mac: keep macOS from napping the app while its window is hidden during office hours, so checks
  // and alerts stay on time. Released outside office hours to save battery.
  if (process.platform === 'darwin') {
    let napBlock = null;
    const nap = () => {
      const want = busyNow();
      if (want && napBlock === null) napBlock = powerSaveBlocker.start('prevent-app-suspension');
      else if (!want && napBlock !== null) { powerSaveBlocker.stop(napBlock); napBlock = null; }
    };
    nap(); setInterval(nap, 5 * 60000);
  }
});
function syncSoon() { syncDue(15); }   // on open / focus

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
// ---------- Morning summary and evening reminder nudge ----------
const dayStamp = {};
function hhmm(d = new Date()) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
function notify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: icon(), silent: !store.settings.get().sound });
  if (onClick) n.on('click', onClick);
  n.show();
}
async function dailyTasks() {
  const s = store.settings.get(), now = new Date(), today = ymd(now), t = hhmm(now);
  if (!pid() || !s.rxntConnected?.[pid()]) return;
  if (s.summary.on && t >= s.summary.time && dayStamp.summary !== today && t < '23:00') {
    dayStamp.summary = today;
    const r = await loadDay(today);
    if (r.items) {
      const items = r.items.filter((v) => !/cancel|deleted|no ?show|missed|rescheduled/i.test(v.statusText || '')), since = Date.now() - 24 * 36e5;
      const alerts = watcher.alerts().filter((a) => new Date(a.at) > since && !a.quiet && !a.handled);
      const nw = alerts.filter((a) => a.kind === 'new').length, cx = alerts.filter((a) => a.kind === 'cancelled' || a.kind === 'noshow').length;
      const first = items.map((v) => v.start).sort()[0];
      const day = items.length ? `${items.length} visit${items.length === 1 ? '' : 's'} today, first at ${new Date(first).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'No visits today.';
      const changes = [nw && `${nw} new booking${nw === 1 ? '' : 's'}`, cx && `${cx} cancellation${cx === 1 ? '' : 's'}`].filter(Boolean).join(', ');
      const body = changes ? `${day} Since yesterday: ${changes}.` : day;
      notify('Good morning', body, () => { showWindow(); send('nav-date', today); });
    }
  }
  if (s.nudge.on && t >= s.nudge.time && dayStamp.nudge !== today && t < '23:00') {
    dayStamp.nudge = today;
    const tm = addDays(today, 1), r = await loadDay(tm);
    if (r.items && r.items.length && !r.closed) notify('Tomorrow\'s reminders', `${r.items.length} visit${r.items.length === 1 ? '' : 's'} tomorrow. Tap to send reminders.`, () => { showWindow(); send('nav-date', tm); });
  }
}
setInterval(() => dailyTasks().catch(() => {}), 60000);
// "Starts in 15 minutes" heads-up for booked visits today (desktop and/or text, per Alert settings).
const soonSent = new Set();
function soonCheck() {
  const s = store.settings.get(), pref = (s.alertPrefs || {}).soon || {};
  if (!pref.desk && !pref.text) return;
  const day = dayCache[ymd(new Date())]; if (!day || !day.items) return;
  const lead = Number(pref.minutes) || 15, now = Date.now(), evs = [];
  for (const a of day.items) {
    const t = new Date(a.start).getTime(), mins = (t - now) / 60000;
    if (soonSent.has(a.appointmentId) || mins > lead || mins < lead - 2) continue;
    if (/cancel|delet|no.?show|missed|resched|complet/i.test(a.statusText || '')) continue;
    soonSent.add(a.appointmentId);
    const tm = new Date(a.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    evs.push({ kind: 'soon', appt: a, text: `Starts in ${lead} min: ${`${a.first || ''} ${a.last || ''}`.trim()} · ${tm}${a.visitType ? ' · ' + a.visitType : ''}` });
  }
  if (evs.length) watcher.addEvents(evs);
}
setInterval(soonCheck, 60000);

// Wrap-up and charting nudges (pop-ups only, never texts):
//  - 5 minutes before the next visit, while a visit is still going: "Wrap up".
//  - Right after a visit ends: "Chart this visit?", which opens RxNT.
const nudged = new Set();
const liveVisit = (a) => !/cancel|delet|no.?show|missed|resched/i.test(a.statusText || '');
function nudgeCheck() {
  const pref = (store.settings.get().alertPrefs || {}).nudge || { desk: true };
  if (!pref.desk) return;
  const day = dayCache[ymd(new Date())]; if (!day || !day.items) return;
  const now = Date.now(), visits = day.items.filter(liveVisit).sort((a, b) => new Date(a.start) - new Date(b.start));
  const tm = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const nm = (a) => `${a.first || ''} ${a.last || ''}`.trim();
  for (const a of visits) {
    const start = new Date(a.start).getTime(), end = a.end ? new Date(a.end).getTime() : start + 30 * 60000;
    const inVisit = visits.some((b) => b !== a && new Date(b.start).getTime() <= now && (b.end ? new Date(b.end).getTime() : new Date(b.start).getTime() + 30 * 60000) > now);
    const mins = (start - now) / 60000;
    if (inVisit && mins <= 5 && mins > 3 && !nudged.has('w' + a.appointmentId)) {
      nudged.add('w' + a.appointmentId);
      notify('Wrap up', `Next visit at ${tm(a.start)}.`, () => { showWindow(); send('nav-date', ymd(new Date())); });
    }
    const after = (now - end) / 60000;
    if (after >= 0 && after < 3 && !nudged.has('c' + a.appointmentId)) {
      nudged.add('c' + a.appointmentId);
      notify('Chart this visit?', `The ${tm(a.start)} visit ended.`, () => openRxntIn('https://app2.rxnt.com/ehrv9/dashboard'));
    }
  }
}
setInterval(nudgeCheck, 60000);

// End of day: at closing time on weekdays, one check of what's still open (or a clear "all done").
let eodStamp = '';
function endOfDay() {
  const s = store.settings.get(), now = new Date(), end = (s.sync || {}).busyEnd || '17:00';
  if (now.getDay() < 1 || now.getDay() > 5 || hhmm(now) !== end || eodStamp === ymd(now) || !pid()) return;
  eodStamp = ymd(now);
  const st = syncStatus(), c = (rxtasks.list().counts) || {}, N = st.needs || {};
  const left = [
    c.unsigned && `${c.unsigned} note${c.unsigned > 1 ? 's' : ''} to sign`,
    (rxtasks.status().count) && `${rxtasks.status().count} prescription${rxtasks.status().count > 1 ? 's' : ''} waiting`,
    N.texts && `${N.texts} text${N.texts > 1 ? 's' : ''} unanswered`,
    N.calls && `${N.calls} call${N.calls > 1 ? 's' : ''} to return`,
    c.labs && `${c.labs} lab${c.labs > 1 ? 's' : ''} to review`,
    c.unposted && `${c.unposted} payment${c.unposted > 1 ? 's' : ''} to post`,
  ].filter(Boolean);
  // Tomorrow at a glance, so the next day doesn't start with a surprise.
  const tm = new Date(now); tm.setDate(tm.getDate() + 1);
  const tv = ((dayCache[ymd(tm)] || {}).items || []).filter(liveVisit).sort((a, b) => new Date(a.start) - new Date(b.start));
  const tomorrow = tv.length ? `Tomorrow: first visit ${new Date(tv[0].start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${tv.length} visit${tv.length > 1 ? 's' : ''}${tv.filter((v) => /new/i.test(v.visitType || '')).length ? ` · ${tv.filter((v) => /new/i.test(v.visitType || '')).length} new` : ''}` : '';
  notify(left.length ? 'Before you go' : 'All done for today', [left.length ? left.join(' · ') : 'Nothing left waiting. Nice work.', tomorrow].filter(Boolean).join('\n'), () => { showWindow(); send('nav', 'today'); });
}
setInterval(endOfDay, 30000);

// "Done today": a running count of things finished, for a visible sense of progress.
// Timer: one at a time. When it ends: a gentle chime, a pop-up, and an in-app "Time's up" with +5 min / Done.
ipcMain.handle('timer:start', (_e, min, label) => timer.start(min, label));
ipcMain.handle('timer:pause', () => timer.pause());
ipcMain.handle('timer:resume', () => timer.resume());
ipcMain.handle('timer:add', (_e, m) => timer.add(m || 5));
ipcMain.handle('timer:stop', () => timer.stop());
ipcMain.handle('timer:get', () => timer.state());
app.whenReady().then(() => timer.init({
  onChange: (st) => send('timer', st),
  menuBar: (txt) => { if (!tray || tray.isDestroyed()) return; if (isMac) tray.setTitle(txt ? ` ${txt}` : ''); tray.setToolTip(txt ? `Ruhwell Front Desk · timer ${txt}` : 'Ruhwell Front Desk'); },
  onEnd: (label) => {
    if (Notification.isSupported()) {
      const n = new Notification({ title: "Time's up", body: 'Open to add 5 minutes or finish.', icon: icon(), silent: false, sound: isMac ? 'Glass' : undefined });
      n.on('click', () => { showWindow(); send('timer-end', label); });
      n.show();
    }
    send('timer-end', label); attention();
  },
}));
// Quick capture from anywhere: Cmd/Ctrl+Shift+Space opens a small box over any app; Return adds the task.
let capWin = null;
function openCapture() {
  if (!pid()) return;
  if (capWin && !capWin.isDestroyed()) { capWin.show(); capWin.focus(); return; }
  const { screen } = require('electron');
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  capWin = new BrowserWindow({ width: 560, height: 118, x: Math.round(area.x + (area.width - 560) / 2), y: Math.round(area.y + area.height * 0.22),
    frame: false, transparent: true, resizable: false, movable: true, alwaysOnTop: true, skipTaskbar: true, show: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload-capture.js'), contextIsolation: true, sandbox: true } });
  capWin.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
  capWin.loadFile(path.join(__dirname, 'renderer', 'capture.html'));
  capWin.once('ready-to-show', () => { capWin.show(); capWin.focus(); });
  capWin.on('closed', () => { capWin = null; });
}
ipcMain.handle('capture:close', (_e, added) => { if (capWin && !capWin.isDestroyed()) capWin.close(); if (added) send("checklist-updated", true); return true; });
const CAPTURE_KEY = 'CommandOrControl+Shift+Space';
app.whenReady().then(() => { try { globalShortcut.register(CAPTURE_KEY, openCapture); } catch {} });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });
// Patient timeline: visits, schedule changes, texts, calls and prescriptions in one list, newest first.
// Built only from what's already on this computer.
ipcMain.handle('patient:timeline', (_e, key) => {
  const p = store.patients.all()[key]; if (!p) return [];
  const phones = new Set([p.phone, ...(p.otherPhones || [])].filter(Boolean)), name = `${p.first || ''} ${p.last || ''}`.trim().toLowerCase();
  const out = [], since = Date.now() - 180 * 864e5, hm = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  for (const e of comms.events()) {
    if (!phones.has(e.phone) || new Date(e.at) < since) continue;
    if (e.type === 'text') out.push({ at: e.at, kind: 'text', title: e.inbound ? 'Text from them' : `Text sent${e.via ? ' · ' + e.via : ''}`, detail: String(e.body || '').slice(0, 160) });
    else out.push({ at: e.at, kind: 'call', title: e.voicemail ? 'Voicemail' : e.inbound ? (e.missed ? 'Missed call' : 'Call in') : 'Call out', detail: e.transcription ? String(e.transcription).slice(0, 160) : e.secs ? `${Math.round(e.secs / 60) || '<1'} min` : '' });
  }
  const seen = new Set();
  for (const day of Object.values(dayCache)) for (const a of (day && day.items) || []) {
    if (String(a.patientId) !== String(p.patientId || '') && `${a.first} ${a.last}`.toLowerCase() !== name) continue;
    if (seen.has(a.appointmentId)) continue; seen.add(a.appointmentId);
    out.push({ at: a.start, kind: 'visit', title: `Visit ${new Date(a.start) > new Date() ? 'booked' : ''}`.trim() + ` · ${hm(a.start)}`, detail: [a.visitType, a.statusText].filter(Boolean).join(' · ') });
  }
  for (const al of store.watchState.get().alerts || []) if (al.appt && (String(al.appt.patientId) === String(p.patientId || '') || phones.has(al.appt.phone)) && !al.quiet && new Date(al.at) >= since) out.push({ at: al.at, kind: 'change', title: al.text, detail: '' });
  for (const r of [...rxtasks.list().items, ...(rxtasks.list().sent || [])]) if (String(r.patient || '').toLowerCase() === name) out.push({ at: r.at || new Date().toISOString(), kind: 'rx', title: { pending: 'Prescription pending', refill: 'Refill request', failed: 'Prescription failed to send', sent: 'Prescription sent', voided: 'Prescription voided' }[r.kind] || 'Prescription', detail: [r.med, r.pharmacy].filter(Boolean).join(' · ') });
  return out.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 80);
});
ipcMain.handle('done:get', () => { const d = store.syncState.get().doneToday || {}; return d.day === ymd(new Date()) ? d.n : 0; });
ipcMain.handle('done:bump', (_e, by = 1) => { const d = store.syncState.get().doneToday || {}, day = ymd(new Date()); const n = Math.max(0, (d.day === day ? d.n : 0) + by); store.syncState.set({ doneToday: { day, n } }); return n; });
// Keep the Windows safety copy fresh (small files only; browser caches are skipped).

// ---------- Backup: one password-protected file (works on any computer) ----------
function encrypt(obj, password) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(password, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from('RFD2'), salt, iv, c.getAuthTag(), data]);
}
function decrypt(buf, password) {
  if (buf.slice(0, 4).toString() !== 'RFD2') throw new Error('Not a Ruhwell Front Desk backup.');
  const salt = buf.slice(4, 20), iv = buf.slice(20, 32), tag = buf.slice(32, 48), data = buf.slice(48);
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32), iv);
  d.setAuthTag(tag);
  try { return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8')); }
  catch { throw new Error('Wrong password, or the file is damaged.'); }
}
ipcMain.handle('backup:export', async (_e, password) => {
  // Never a partial backup: with any saved data locked, the export would quietly miss it.
  if (store.raw.lockedFiles().length) return { error: "Some saved data can't be opened right now, so a backup would be incomplete. Unlock it first (restart the app), then export." };
  const payload = backups.snapshot();
  if (store.raw.lockedFiles().length) return { error: "Some saved data couldn't be read, so nothing was exported." };
  const r = await dialog.showSaveDialog(win, { title: 'Save backup', defaultPath: `Ruhwell Front Desk backup ${ymd(new Date())}.rfdbackup`, filters: [{ name: 'Ruhwell backup', extensions: ['rfdbackup'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  // Written next to the chosen file first, checked, then put in place (a good older file is never replaced by a bad one).
  const tmp = `${r.filePath}.new`; fs.writeFileSync(tmp, encrypt(payload, password));
  try { decrypt(fs.readFileSync(tmp), password); } catch { try { fs.unlinkSync(tmp); } catch {} return { error: "The backup couldn't be checked, so nothing was saved." }; }
  fs.renameSync(tmp, r.filePath);
  return { ok: true, path: r.filePath, patients: Object.keys(payload.patients).length, history: payload.history.length };
});
ipcMain.handle('backup:import', async (_e, password) => {
  const r = await dialog.showOpenDialog(win, { title: 'Restore backup', properties: ['openFile'], filters: [{ name: 'Ruhwell backup', extensions: ['rfdbackup'] }] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  try { return { ok: true, ...backups.restore(decrypt(fs.readFileSync(r.filePaths[0]), password)) }; } catch (e) { return { error: /auth|decrypt|bad/i.test(e.message) ? 'Wrong password, or the file is damaged.' : e.message }; }
});
ipcMain.handle('backup:contacts', async () => {
  const { csv, count } = backups.contactsCsv();
  const r = await dialog.showSaveDialog(win, { title: 'Save contacts', defaultPath: `Ruhwell contacts ${ymd(new Date())}.csv`, filters: [{ name: 'Spreadsheet (CSV)', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, csv, 'utf8');
  return { ok: true, count };
});
ipcMain.handle('backup:list', () => backups.list());
ipcMain.handle('backup:restoreAuto', (_e, file) => { try { return { ok: true, ...backups.restoreAuto(file) }; } catch (e) { return { error: e.message }; } });
ipcMain.handle('backup:now', () => { try { return backups.autoDaily(true) ? { ok: true } : { error: backups.status().error || "The backup couldn't be made." }; } catch (e) { return { error: e.message }; } });
setInterval(() => { try { backups.autoDaily(); activity.prune(); } catch {} }, 60 * 60 * 1000);

// Each confirmed send carries an operation id; a second request with the same id gets the first result
// instead of sending again (double clicks, retries). A deliberately new message gets a new id.
const sendOps = new Map();
/* ---------- Email (Gmail through Google's sign-in) and the outbox (send later / quiet hours) ---------- */
ipcMain.handle('email:loadKey', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pick the Google key file (.json)', properties: ['openFile'], filters: [{ name: 'Google key file', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const out = gapi.loadKeyFile(fs.readFileSync(r.filePaths[0], 'utf8'));
  activity.add('Gmail', 'key-loaded', {}, !!out.ok); send('sync', syncStatus());
  return out;
});
ipcMain.handle('email:connect', async () => { const r = await gapi.signIn(); activity.add('Gmail', 'sign-in', {}, !!r.ok); send('sync', syncStatus()); return r; });
ipcMain.handle('email:status', () => gapi.status());
const mailErr = (e) => ({ error: e.message, code: e.code });
ipcMain.handle('email:list', async (_e, o) => { try { return await gapi.list(o || {}); } catch (e) { return mailErr(e); } });
ipcMain.handle('email:thread', async (_e, id) => { try { return await gapi.thread(String(id)); } catch (e) { return mailErr(e); } });
ipcMain.handle('email:read', async (_e, id, read) => { try { await gapi.markRead(String(id), read !== false); mail.check().then(() => send('sync', syncStatus())); return true; } catch (e) { return mailErr(e); } });
ipcMain.handle('email:spam', async (_e, id, on) => { try { await (on ? gapi.spam(String(id)) : gapi.notSpam(String(id))); return true; } catch (e) { return mailErr(e); } });
ipcMain.handle('email:archive', async (_e, id, undo) => { try { await (undo ? gapi.unarchive(String(id)) : gapi.archive(String(id))); return true; } catch (e) { return mailErr(e); } });
ipcMain.handle('email:saveAttachment', async (_e, msgId, att) => {
  try {
    const b64 = await gapi.attachment(String(msgId), String(att.id));
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), String(att.name || 'attachment').replace(/[\\/:*?"<>|]+/g, ' ')) });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, Buffer.from(b64, 'base64')); return { ok: true, path: r.filePath };
  } catch (e) { return mailErr(e); }
});
ipcMain.handle('email:pickFiles', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Attach files', properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return [];
  const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  return r.filePaths.map((f) => { const b = fs.readFileSync(f); return { name: path.basename(f), size: b.length, mime: MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', b64: b.toString('base64') }; });
});
// The welcome packet: the bundled PDF until a newer one is chosen in Settings.
const PACKET = 'welcome-packet.bin';
function packet() {
  const own = store.raw.readSecure(PACKET, null);
  if (own && own.b64) return { name: own.name, b64: own.b64, mime: 'application/pdf', custom: true, at: own.at };
  const b = fs.readFileSync(path.join(__dirname, 'assets', 'welcome-packet.pdf'));
  return { name: 'Ruhwell Med - New Patient Welcome Packet.pdf', b64: b.toString('base64'), mime: 'application/pdf', custom: false };
}
ipcMain.handle('email:packetInfo', () => { const p = packet(); return { name: p.name, size: Buffer.byteLength(p.b64, 'base64'), custom: p.custom, at: p.at || null }; });
ipcMain.handle('email:packetReplace', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose the new welcome packet (PDF)', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const b = fs.readFileSync(r.filePaths[0]);
  if (b.slice(0, 4).toString() !== '%PDF') return { error: "That file isn't a PDF." };
  store.raw.writeSecure(PACKET, { name: path.basename(r.filePaths[0]), b64: b.toString('base64'), at: new Date().toISOString() });
  return { ok: true };
});
ipcMain.handle('email:packetReset', () => { store.raw.writeSecure(PACKET, null); return true; });
// Files opened for viewing go into the app's own private temp folder, each in its own new subfolder (two files with the
// same name never overwrite each other); the folder is emptied at start-up.
const viewDir = () => { const d = path.join(app.getPath('temp'), 'Ruhwell Front Desk view'); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return fs.mkdtempSync(path.join(d, 'f-')); };
app.whenReady().then(() => { try { fs.rmSync(path.join(app.getPath('temp'), 'Ruhwell Front Desk view'), { recursive: true, force: true }); } catch {} });
ipcMain.handle('email:packetOpen', () => { const p = packet(); const f = path.join(viewDir(), 'Ruhwell welcome packet.pdf'); fs.writeFileSync(f, Buffer.from(p.b64, 'base64')); shell.openPath(f); return true; });
// Saved files library (Settings → Communication → Emails): any number of files kept encrypted on this
// computer, attachable from any email or template. The welcome packet stays its own item.
const FILES_IDX = 'saved-files.bin';
const savedIdx = () => store.raw.readSecure(FILES_IDX, []) || [];
const savedLoad = (id) => { const m = savedIdx().find((x) => x.id === id); const b64 = m && store.raw.readSecure(`savedfile-${id}.bin`, null); return m && b64 ? { name: m.name, size: m.size, mime: m.mime, b64 } : null; };
ipcMain.handle('files:list', () => savedIdx());
ipcMain.handle('files:add', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Save files for emails', properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return { ok: false };
  const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };
  const idx = savedIdx(), skipped = [];
  for (const f of r.filePaths) {
    const b = fs.readFileSync(f); if (b.length > 20 * 1024 * 1024) { skipped.push(path.basename(f)); continue; }
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    store.raw.writeSecure(`savedfile-${id}.bin`, b.toString('base64'));
    idx.push({ id, name: path.basename(f), size: b.length, mime: MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', at: new Date().toISOString() });
  }
  store.raw.writeSecure(FILES_IDX, idx);
  return { ok: true, skipped };
});
ipcMain.handle('files:remove', (_e, id) => { store.raw.writeSecure(FILES_IDX, savedIdx().filter((x) => x.id !== id)); store.raw.writeSecure(`savedfile-${id}.bin`, null); return true; });
ipcMain.handle('files:update', (_e, id, o = {}) => { store.raw.writeSecure(FILES_IDX, savedIdx().map((x) => (x.id === id ? { ...x, ...(o.name ? { name: String(o.name).trim().slice(0, 120) } : {}), ...(o.category != null ? { category: String(o.category).trim().slice(0, 40) } : {}) } : x))); return true; });
ipcMain.handle('files:rename', (_e, id, name) => { store.raw.writeSecure(FILES_IDX, savedIdx().map((x) => (x.id === id ? { ...x, name: String(name || x.name).slice(0, 120) } : x))); return true; });
// Saved files open only if they're documents or pictures; anything that could run (an .exe, .command, .app, script…)
// is refused, whatever it's called.
const SAFE_OPEN = /\.(pdf|png|jpe?g|gif|heic|tiff?|bmp|webp|txt|rtf|docx?|xlsx?|csv|pptx?|odt|ods)$/i;
ipcMain.handle('files:open', (_e, id) => { const f = savedLoad(id); if (!f || !SAFE_OPEN.test(String(f.name || ''))) return false; const t = path.join(viewDir(), f.name.replace(/[\\/:*?"<>|]/g, '_')); fs.writeFileSync(t, Buffer.from(f.b64, 'base64')); shell.openPath(t); return true; });
// Email templates (HTML) and the signature.
ipcMain.handle('email:templates', () => store.emailTemplates.get());
ipcMain.handle('email:templatesSave', (_e, list) => { store.emailTemplates.set(list); return true; });
// Outbox
const outboxEvent = () => { send('outbox', { pending: outbox.pending(), email: outbox.pending('email'), text: outbox.pending('text') }); send('sync', syncStatus()); };
const packetHash = (pk) => require('crypto').createHash('sha256').update(String(pk.b64 || '')).digest('hex').slice(0, 16);
async function sendEmailNow(p) {
  // What was confirmed is what goes: every attachment must load, and the welcome packet must be the one it was set
  // up with. Otherwise nothing is sent and it says why (never a quiet send without the file).
  const saved = (p.savedFiles || []).map(savedLoad);
  if (saved.some((f) => !f)) return { ok: false, code: 'ATTACH', error: "An attached file couldn't be opened, so nothing was sent. Check the attachments and send again." };
  const files = [...(p.files || []), ...saved];
  if (p.packet) { const pk = packet(); if (p.packetHash && packetHash(pk) !== p.packetHash) return { ok: false, code: 'ATTACH', error: 'The welcome packet changed since this was set up, so nothing was sent. Check it and send again.' }; files.unshift(pk); }
  try {
    const r = await gapi.send({ to: p.to, cc: p.cc, subject: p.subject, html: p.html, files, threadId: p.threadId, inReplyTo: p.inReplyTo, refs: p.refs });
    // Once Gmail has it, a local logging hiccup must never turn it into a "failed" (and a second send).
    try { activity.add('Gmail', 'email-sent', { files: files.length, reply: !!p.threadId }, true); } catch {}
    if (p.patientKey) try { store.log.add({ name: p.name || '', phone: p.phone || '', template: p.templateName || 'Email', templateId: p.templateId || null, ok: true, error: '', message: `Email: ${p.subject}`, channel: 'email' }); } catch {}
    return { ok: true, id: r.id, threadId: r.threadId };
  } catch (e) { activity.add('Gmail', 'email-sent', { code: e.code || '' }, false); return { ok: false, error: e.message, code: e.code }; }
}
ipcMain.handle('outbox:add', async (_e, item) => {
  if (!item || !['text', 'email'].includes(item.kind)) return { error: 'bad' };
  if (item.kind === 'text' && !sendsScheduledTexts()) return { error: "Texts that wait go from Maria's Mac." };
  if (item.kind === 'text') item.payload = { items: (item.payload.items || []).slice(0, 200) };
  if (item.kind === 'email' && item.payload && item.payload.packet) item.payload = { ...item.payload, packetHash: packetHash(packet()) };   // the packet as it is now
  const it = outbox.add(item);
  activity.add(item.kind === 'email' ? 'Gmail' : 'RingRx', 'scheduled', { kind: item.kind, at: it.sendAt }, true);
  // "Now": wait for it, so the window can say Sent or what went wrong.
  if (new Date(it.sendAt) <= new Date(Date.now() + 1000)) { await outbox.tick(); const done = outbox.list().find((x) => x.id === it.id) || it; return done; }
  return it;
});
ipcMain.handle('outbox:list', () => outbox.list());
ipcMain.handle('outbox:cancel', (_e, id) => outbox.cancel(String(id)));
ipcMain.handle('outbox:sendNow', (_e, id) => outbox.sendNow(String(id)));
ipcMain.handle('outbox:reschedule', (_e, id, when) => outbox.reschedule(String(id), when));
ipcMain.handle('outbox:dismiss', (_e, id) => outbox.dismiss(String(id)));
ipcMain.handle('outbox:quiet', () => ({ ...outbox.quiet(), allowedNow: outbox.allowed(), next: outbox.nextAllowed().toISOString() }));
ipcMain.handle('outbox:nextAllowed', (_e, when) => outbox.nextAllowed(new Date(when || Date.now())).toISOString());
app.whenReady().then(() => {
  outbox.start({
    canSend: (kind) => kind === 'email' || sendsScheduledTexts(),
    senders: {
      // Each patient is marked as sent in the item as soon as it goes, so a retry or restart never texts them twice.
      text: textSender({ outbox, sendTexts: (...x) => sendTexts(...x), sendsScheduledTexts: () => sendsScheduledTexts(), clearChangesFor: (r) => clearChangesFor(r) }),
      email: (p) => sendEmailNow(p),
    },
    onChange: () => { try { outboxEvent(); } catch {} },
  });
  powerMonitor.on('resume', () => setTimeout(() => outbox.tick().catch(() => {}), 8000));
});

ipcMain.handle('send:batch', async (e, items, opId, opts) => {
  if (opId) { if (sendOps.has(opId)) return sendOps.get(opId); const p = sendBatch(e, items, opts); sendOps.set(opId, p); setTimeout(() => sendOps.delete(opId), 10 * 60000); return p; }
  return sendBatch(e, items, opts);
});
// Immediate sends follow sending hours too (unless "Send now anyway"): anyone not reached before closing goes to the outbox for the morning.
async function sendBatch(e, items, opts = {}) {
  const res = await sendTexts(items, (d) => { try { e.sender.send('send:progress', d); } catch {} }, { respectQuiet: opts.respectQuiet !== false });
  // A text that went out to a patient answers their open schedule change (cancellation, no-show, new booking).
  try { clearChangesFor(res); } catch {}
  const held = res.filter((r) => r.held);
  if (held.length && !sendsScheduledTexts()) { held.forEach((r) => { r.held = false; r.error = "Not sent: after sending hours. Texts that wait go from Maria's Mac."; }); return res; }
  if (held.length) {
    const it = outbox.add({ kind: 'text', label: 'Held for sending hours', to: held.length === 1 ? held[0].name : `${held.length} patients`, payload: { items: held.map(({ held: _h, ok: _o, error: _e, ...x }) => x) }, sendAt: outbox.nextAllowed().toISOString(), id: opts.opId ? opts.opId + ':held' : undefined });
    held.forEach((r) => { r.error = `Will send ${new Date(it.sendAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`; });
  }
  return res;
}
// Only one computer sends scheduled and held texts (Almas, Dec 13): Maria's Mac by default, so the two computers can
// never both send the same reminder. Settings → App can move it.
function sendsScheduledTexts() { const v = store.settings.get().sendsScheduledTexts; return v == null ? isMac : !!v; }
ipcMain.handle('outbox:sender', () => sendsScheduledTexts());
// A text that went out answers that patient's own open schedule change (rules in changes.js).
function clearChangesFor(results, sentAt = Date.now()) { for (const id of changes.toClear(results, watcher.alerts(), Object.values(store.patients.all()), sentAt)) watcher.handle(id); }
async function sendTexts(items, progress = () => {}, opts = {}) {
  const id = pid();
  // Blocked numbers, read fresh before every single text (a STOP can arrive mid-batch): anyone marked
  // do-not-text (main or extra numbers) and every number that replied STOP. All compared as 10 digits.
  const d10 = (x) => String(x || '').replace(/\D/g, '').slice(-10);
  // If the patient list or the STOP list can't be unlocked, nothing is sent (an unreadable list must never read as "nobody opted out").
  const unreadable = () => { const l = store.raw.lockedFiles(); return l.includes('patients.bin') || l.includes('inbound.bin'); };
  const blocked = () => { const b = new Set(Object.values(store.patients.all()).filter((p) => p.dnt).flatMap((p) => [p.phone, p.cell, p.home, p.preferred, p.listedPhone, ...(p.otherPhones || [])]).map(d10).filter((x) => x.length === 10)); Object.keys(store.inbound.get().optOut || {}).forEach((ph) => b.add(d10(ph))); return b; };
  const results = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    let res;
    try {
      // Read both lists, then check that both reads worked: a read is what discovers a lock.
      const may = () => {
        const b = blocked(); if (unreadable()) throw Object.assign(new Error("Saved data is locked, so the do-not-text list can't be checked. Nothing was sent."), { code: 'LOCKED' });
        if (b.has(d10(it.phone))) throw Object.assign(new Error('Marked do-not-text'), { code: 'DNT' });
        // A text for a known patient: that patient, now. Marked do-not-text, or this number is no longer theirs
        // (changed since the text was set up): held for a person to check.
        if (it.key) { const rec = store.patients.all()[it.key];
          if (rec && rec.dnt) throw Object.assign(new Error('Marked do-not-text'), { code: 'DNT' });
          if (rec && opts.queued && ![rec.phone, rec.cell, rec.home, rec.preferred, rec.listedPhone, ...(rec.otherPhones || [])].map(d10).includes(d10(it.phone))) throw Object.assign(new Error("This number isn't on the patient's contact any more. Check it before sending."), { code: 'CHANGED' }); }
      };
      const hours = () => { if (opts.respectQuiet && !outbox.allowed()) throw Object.assign(new Error('Held for sending hours'), { code: 'HELD' }); };
      may(); hours();
      // Checked again right before RingRx gets it: sign-in and the history read can take a while.
      const right = () => { may(); hours(); };
      try { await ringrx.sendSms(id, it.phone, it.message, right); }
      catch (err) {
        if (err.code !== 'RETRY') throw err;
        right();   // re-check before the retry too
        await ringrx.sendSms(id, it.phone, it.message, right);
      }
      res = { ...it, ok: true };
    } catch (err) {
      res = err.code === 'HELD' ? { ...it, ok: false, held: true, error: 'Held for sending hours' } : { ...it, ok: false, error: err.message, code: err.code };
      if (res.held) { results.push(res); progress({ done: i + 1, total: items.length, last: res }); continue; }
    }
    // The history write can fail (disk full, locked file). That must never change what happened to the text: a text
    // RingRx accepted stays "sent" and is never sent again; the failed write is logged separately.
    try { store.log.add({ name: it.name, phone: it.phone, key: it.key || null, template: it.templateName, templateId: it.templateId, apptId: it.apptId || null, ok: res.ok, error: res.error || '', message: it.message }); }
    catch (e) { diag('send', 'history write failed', { code: (e && e.code) || 'error' }); res.historyNotSaved = true; }
    try { comms.bust(); } catch {}
    results.push(res);
    progress({ done: i + 1, total: items.length, last: res });
    if (res.code === 'SIGNED_OUT' || res.code === 'LOCKED' || (opts.stopIf && opts.stopIf())) break;
    if (i < items.length - 1) await new Promise((r) => setTimeout(r, 1500));
  }
  return results;
}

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
    const opts = { openAtLogin: true, args: ['--hidden'], openAsHidden: true };   // always opens at login
    if (process.platform === 'win32') Object.assign(opts, { name: LOGIN_NAME, path: process.execPath });
    app.setLoginItemSettings(opts);
  } catch {}
}

// Saved data that can't be unlocked (e.g. the Mac Keychain said no after an update) is never treated
// as empty or overwritten. Ask the user to allow access, then try again.
function unlockCheck() {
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
    const opened = store.raw.retryLocked(); touch();
    if (opened.includes('daycache.bin')) loadDayCacheFile(); if (opened.includes('portal.bin')) loadPortalFile();
  }
}

app.whenReady().then(() => {
  // When this computer got this version (for the daily check: who is on what, since when).
  try { const st = store.settings.get(), v = app.getVersion(); if (st.lastVersion !== v) store.settings.set({ ...st, prevVersion: st.lastVersion || null, lastVersion: v, versionAt: new Date().toISOString() }); } catch {}
  applyLoginItem();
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
  unlockCheck();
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
function rxntKeepAlive() { const id = pid(); if (id && !dozing && !userOut('rxnt') && !rxnt.blockedAuth(id) && store.settings.get().rxntConnected?.[id]) { rxnt.keepSignedIn(id); rxnt.ping(id); } }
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
  if (!net.isOnline() || dozing) return rxRecoverPlan(60e3);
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
