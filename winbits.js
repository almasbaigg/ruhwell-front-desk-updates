// Sign-in windows (RxNT, Doximity, Gmail). On a Mac a "modal" child window is a sheet with no title bar, so at
// RxNT's code step there was no way to close it or go back (Dec 1). Sign-in windows are normal windows there
// (close button), and every visible one gets a small Back / Close bar plus the usual shortcuts.
const { BrowserWindow } = require('electron');
const isMac = process.platform === 'darwin';
const modalFor = (parent) => !!parent && !isMac;
const BAR = `(() => { if (document.getElementById('rfd-bar')) return;
  const b = document.createElement('div'); b.id = 'rfd-bar';
  b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;display:flex;gap:6px;font:600 13px -apple-system,Segoe UI,sans-serif';
  const mk = (t, f) => { const x = document.createElement('button'); x.textContent = t; x.onclick = f; x.style.cssText = 'padding:7px 12px;border-radius:999px;border:1px solid #cfd8d6;background:#fff;color:#0f4d4b;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.12)'; return x; };
  b.appendChild(mk('‹ Back', () => history.back())); b.appendChild(mk('Close', () => window.close()));
  document.documentElement.appendChild(b); })();`;
function addControls(win) {
  if (!win || win.isDestroyed()) return win;
  const wc = win.webContents;
  wc.on('did-finish-load', () => { if (win.isVisible()) wc.executeJavaScript(BAR, true).catch(() => {}); });
  win.on('show', () => wc.executeJavaScript(BAR, true).catch(() => {}));
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const mod = isMac ? i.meta : i.control;
    if ((mod && i.key === '[') || (i.alt && i.key === 'ArrowLeft')) { if (wc.canGoBack()) wc.goBack(); e.preventDefault(); }
    else if (mod && i.key.toLowerCase() === 'w') { win.close(); e.preventDefault(); }
  });
  return win;
}
module.exports = { modalFor, addControls, BrowserWindow };
