// In-app browser: "Open in RxNT" and "Open in Doximity" open here, in a Ruhwell Front Desk window that uses
// the app's own saved sign-in (the same session the app reads with), so it's already signed in.
// A slim bar on top: back, forward, reload, the site name, and "Open in my browser".
const { BrowserWindow, WebContentsView, shell, dialog } = require('electron');
const path = require('path');

const SITES = {
  rxnt: { name: 'RxNT', ok: /^https:\/\/([\w-]+\.)*rxnt\.com(\/|$)/i },
  doximity: { name: 'Doximity', ok: /^https:\/\/([\w-]+\.)*doximity\.com(\/|$)/i },
};
const BAR = 44;
const wins = {};   // one window per site, reused

function barHTML(site) {
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{margin:0;height:${BAR}px;display:flex;align-items:center;gap:6px;padding:0 10px;background:#f6f1eb;font:600 13px system-ui,sans-serif;color:#005758;-webkit-app-region:drag;border-bottom:1px solid #e6ded3}
button{-webkit-app-region:no-drag;border:0;background:transparent;color:#005758;font:600 13px system-ui;padding:6px 10px;border-radius:8px;cursor:pointer}button:hover{background:#e7efec}button:disabled{opacity:.35;cursor:default;background:transparent}
.t{flex:1;text-align:center;opacity:.8}</style>
<button id="back" title="Back" disabled>&#8592;</button><button id="fwd" title="Forward" disabled>&#8594;</button><button id="reload" title="Refresh">&#8635;</button>
<span class="t">${site.name} · signed in through Ruhwell Front Desk</span><button id="ext">Open in my browser</button>
<script>let n=0;for(const b of document.querySelectorAll('button'))b.onclick=()=>{document.title='do:'+b.id+':'+(++n)}</script>`;
}

function open(siteKey, partition, url, parent) {
  const site = SITES[siteKey]; if (!site || !site.ok.test(String(url))) return false;
  let w = wins[siteKey];
  if (w && !w.win.isDestroyed()) { w.view.webContents.loadURL(url).catch(() => {}); w.win.show(); w.win.focus(); return true; }
  const win = new BrowserWindow({ width: 1280, height: 860, title: `${site.name} · Ruhwell Front Desk`, autoHideMenuBar: true, backgroundColor: '#f6f1eb', icon: path.join(__dirname, 'assets', 'icon.png'), webPreferences: { contextIsolation: true, sandbox: true } });
  const view = new WebContentsView({ webPreferences: { partition, contextIsolation: true, sandbox: true } });
  win.contentView.addChildView(view);
  const fit = () => { const [cw, ch] = win.getContentSize(); view.setBounds({ x: 0, y: BAR, width: cw, height: Math.max(0, ch - BAR) }); };
  win.on('resize', fit); fit();
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(barHTML(site)));
  // The bar talks through its page title (do:back:1 …), numbered so every click is a new one. (3.14: it used the page's
  // address, which the browser blocks on a page like this, so none of its buttons did anything.)
  const wc = view.webContents, H = wc.navigationHistory;
  const act = (cmd) => {
    if (wc.isDestroyed()) return;
    if (cmd === 'back' && H.canGoBack()) H.goBack();
    else if (cmd === 'fwd' && H.canGoForward()) H.goForward();
    else if (cmd === 'reload') wc.reload();
    else if (cmd === 'ext') shell.openExternal(wc.getURL());
  };
  win.on('page-title-updated', (e, t) => { e.preventDefault(); const m = /^do:(\w+):\d+$/.exec(String(t)); if (m) act(m[1]); });
  // Back and Forward are grey when there's nowhere to go.
  const paint = () => { if (win.isDestroyed() || wc.isDestroyed()) return; win.webContents.executeJavaScript(`document.getElementById('back').disabled=${!H.canGoBack()};document.getElementById('fwd').disabled=${!H.canGoForward()};0`).catch(() => {}); };
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'did-stop-loading']) wc.on(ev, paint);
  win.webContents.on('did-finish-load', paint);
  // The usual keys too: F5 / Ctrl or Cmd+R, Alt+arrows, Cmd+[ and ].
  const keys = (e, k) => { if (k.type !== 'keyDown') return; const m = k.control || k.meta, c = k.key === 'F5' || (m && k.key.toLowerCase() === 'r') ? 'reload' : (k.alt && k.key === 'ArrowLeft') || (k.meta && k.key === '[') ? 'back' : (k.alt && k.key === 'ArrowRight') || (k.meta && k.key === ']') ? 'fwd' : ''; if (c) { e.preventDefault(); act(c); } };
  wc.on('before-input-event', keys); win.webContents.on('before-input-event', keys);
  // A page with unsaved work asks before leaving; without this, Back and Refresh just did nothing there.
  wc.on('will-prevent-unload', (e) => { const n = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Stay on This Page', 'Leave'], defaultId: 0, cancelId: 0, message: `Leave this ${site.name} page?`, detail: "Anything you haven't saved there will be lost." }); if (n === 1) e.preventDefault(); });
  // Stay on the site; anything else (and new windows) goes to the normal browser.
  view.webContents.setWindowOpenHandler(({ url: u }) => { if (site.ok.test(u)) view.webContents.loadURL(u).catch(() => {}); else if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  view.webContents.on('will-navigate', (e, u) => { if (!site.ok.test(u) && !/^https:\/\/([\w-]+\.)*(auth0|okta|microsoftonline|google)\.com\//i.test(u)) { e.preventDefault(); if (/^https:\/\//.test(u)) shell.openExternal(u); } });
  view.webContents.loadURL(url).catch(() => {});
  win.on('closed', () => { delete wins[siteKey]; });
  wins[siteKey] = { win, view };
  return true;
}

module.exports = { open };
