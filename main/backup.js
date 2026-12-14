// Backup: the password-protected backup file (export and import) and the automatic daily copies.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { activity, backups, crypto, dialog, fs, ipcMain, store, ymd } = $;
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
    const r = await dialog.showSaveDialog($.win, { title: 'Save backup', defaultPath: `Ruhwell Front Desk backup ${ymd(new Date())}.rfdbackup`, filters: [{ name: 'Ruhwell backup', extensions: ['rfdbackup'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    // Written next to the chosen file first, checked, then put in place (a good older file is never replaced by a bad one).
    const tmp = `${r.filePath}.new`; fs.writeFileSync(tmp, encrypt(payload, password));
    try { decrypt(fs.readFileSync(tmp), password); } catch { try { fs.unlinkSync(tmp); } catch {} return { error: "The backup couldn't be checked, so nothing was saved." }; }
    fs.renameSync(tmp, r.filePath);
    return { ok: true, path: r.filePath, patients: Object.keys(payload.patients).length, history: payload.history.length };
  });
  ipcMain.handle('backup:import', async (_e, password) => {
    const r = await dialog.showOpenDialog($.win, { title: 'Restore backup', properties: ['openFile'], filters: [{ name: 'Ruhwell backup', extensions: ['rfdbackup'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try { return { ok: true, ...backups.restore(decrypt(fs.readFileSync(r.filePaths[0]), password)) }; } catch (e) { return { error: /auth|decrypt|bad/i.test(e.message) ? 'Wrong password, or the file is damaged.' : e.message }; }
  });
  ipcMain.handle('backup:contacts', async () => {
    const { csv, count } = backups.contactsCsv();
    const r = await dialog.showSaveDialog($.win, { title: 'Save contacts', defaultPath: `Ruhwell contacts ${ymd(new Date())}.csv`, filters: [{ name: 'Spreadsheet (CSV)', extensions: ['csv'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, csv, 'utf8');
    return { ok: true, count };
  });
  ipcMain.handle('backup:list', () => backups.list());
  ipcMain.handle('backup:restoreAuto', (_e, file) => { try { return { ok: true, ...backups.restoreAuto(file) }; } catch (e) { return { error: e.message }; } });
  ipcMain.handle('backup:now', () => { try { return backups.autoDaily(true) ? { ok: true } : { error: backups.status().error || "The backup couldn't be made." }; } catch (e) { return { error: e.message }; } });
  setInterval(() => { try { backups.autoDaily(); activity.prune(); } catch {} }, 60 * 60 * 1000);
};
