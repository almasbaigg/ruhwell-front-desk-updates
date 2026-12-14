// Timer, quick capture (Cmd/Ctrl+Shift+Space), patient timeline and the done-today count.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { BrowserWindow, Notification, app, attention, comms, dayCache, globalShortcut, icon, ipcMain, isMac, path, pid, rxtasks, send, showWindow, store, timer, ymd } = $;
  // Timer: one at a time. When it ends: a gentle chime, a pop-up, and an in-app "Time's up" with +5 min / Done.
  ipcMain.handle('timer:start', (_e, min, label) => timer.start(min, label));
  ipcMain.handle('timer:pause', () => timer.pause());
  ipcMain.handle('timer:resume', () => timer.resume());
  ipcMain.handle('timer:add', (_e, m) => timer.add(m || 5));
  ipcMain.handle('timer:stop', () => timer.stop());
  ipcMain.handle('timer:get', () => timer.state());
  app.whenReady().then(() => timer.init({
    onChange: (st) => send('timer', st),
    menuBar: (txt) => { if (!$.tray || $.tray.isDestroyed()) return; if (isMac) $.tray.setTitle(txt ? ` ${txt}` : ''); $.tray.setToolTip(txt ? `Ruhwell Front Desk · timer ${txt}` : 'Ruhwell Front Desk'); },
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
      webPreferences: { preload: path.join(__dirname, '..', 'preload-capture.js'), contextIsolation: true, sandbox: true } });
    capWin.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    capWin.loadFile(path.join(__dirname, '..', 'renderer', 'capture.html'));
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
  return { openCapture };
};
