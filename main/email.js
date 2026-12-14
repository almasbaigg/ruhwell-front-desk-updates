// Email: Google sign-in, inbox, the welcome packet, the saved files library, templates and opening files safely.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { activity, app, dialog, fs, gapi, ipcMain, mail, path, send, shell, store, syncStatus } = $;
  // Each confirmed send carries an operation id; a second request with the same id gets the first result
  // instead of sending again (double clicks, retries). A deliberately new message gets a new id.
  const sendOps = new Map();
  /* ---------- Email (Gmail through Google's sign-in) and the outbox (send later / quiet hours) ---------- */
  ipcMain.handle('email:loadKey', async () => {
    const r = await dialog.showOpenDialog($.win, { title: 'Pick the Google key file (.json)', properties: ['openFile'], filters: [{ name: 'Google key file', extensions: ['json'] }] });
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
      const r = await dialog.showSaveDialog($.win, { defaultPath: path.join(app.getPath('downloads'), String(att.name || 'attachment').replace(/[\\/:*?"<>|]+/g, ' ')) });
      if (r.canceled || !r.filePath) return { canceled: true };
      fs.writeFileSync(r.filePath, Buffer.from(b64, 'base64')); return { ok: true, path: r.filePath };
    } catch (e) { return mailErr(e); }
  });
  ipcMain.handle('email:pickFiles', async () => {
    const r = await dialog.showOpenDialog($.win, { title: 'Attach files', properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    return r.filePaths.map((f) => { const b = fs.readFileSync(f); return { name: path.basename(f), size: b.length, mime: MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', b64: b.toString('base64') }; });
  });
  // The welcome packet: the bundled PDF until a newer one is chosen in Settings.
  const PACKET = 'welcome-packet.bin';
  function packet() {
    const own = store.raw.readSecure(PACKET, null);
    // A chosen packet that can't be opened (locked or damaged) is never swapped for the bundled one without a word (3.9.6).
    if (!own && store.raw.lockedFiles().includes(PACKET)) throw Object.assign(new Error("The saved welcome packet can't be opened, so nothing was sent. Choose it again in Settings → Email."), { code: 'ATTACH' });
    if (own && own.b64) return { name: own.name, b64: own.b64, mime: 'application/pdf', custom: true, at: own.at };
    const b = fs.readFileSync(path.join(__dirname, '..', 'assets', 'welcome-packet.pdf'));   // main/ is one folder down
    return { name: 'Ruhwell Med - New Patient Welcome Packet.pdf', b64: b.toString('base64'), mime: 'application/pdf', custom: false };
  }
  ipcMain.handle('email:packetInfo', () => { let p; try { p = packet(); } catch (e) { return { name: '', size: 0, custom: true, locked: true, error: e.message }; } return { name: p.name, size: Buffer.byteLength(p.b64, 'base64'), custom: p.custom, at: p.at || null }; });
  ipcMain.handle('email:packetReplace', async () => {
    const r = await dialog.showOpenDialog($.win, { title: 'Choose the new welcome packet (PDF)', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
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
    const r = await dialog.showOpenDialog($.win, { title: 'Save files for emails', properties: ['openFile', 'multiSelections'] });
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
  return { packet, savedLoad, sendOps };
};
