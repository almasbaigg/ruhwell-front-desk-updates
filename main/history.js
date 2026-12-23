// History screen and activity log: the combined list, exports, test alerts, tracking lists and Undo for Done.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
function reviewer(m) {
  if (!/@([a-z0-9-]+\.)*google\.com$/i.test(String((m.from && m.from.email) || ''))) return '';
  for (const t of [m.subject, m.snippet]) { const x = String(t || '').match(/(?:^|[.!:]\s+)((?:\p{L}\.|\p{L}[\p{L}'’-]*)(?: (?:\p{L}\.|\p{L}[\p{L}'’-]*)){1,3}) (?:just )?(?:left|wrote|posted|gave|added)\b[^.]{0,40}\breview/u); if (x) return x[1]; }
  return '';
}
module.exports = function setup($) {
  const { activity, comms, dialog, fs, ipcMain, pid, ringrx, send, shell, store, tracking, watcher } = $;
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
    const r = await dialog.showSaveDialog($.win, { title: 'Export Activity Log', defaultPath: `Ruhwell Activity Log ${new Date().toISOString().slice(0, 10)}.csv`, filters: [{ name: 'Spreadsheet (CSV)', extensions: ['csv'] }] });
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
    const r = await dialog.showSaveDialog($.win, { title: 'Export activity log', defaultPath: `Ruhwell activity ${new Date().toISOString().slice(0, 10)}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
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
  ipcMain.handle('watch:check', () => $.runPart('schedule', 'manual'));   // shared with the timer and Sync now
  ipcMain.handle('watch:alerts', () => watcher.alerts());
  ipcMain.handle('track:get', () => { try { tracking.backfill(watcher.alerts()); tracking.reconcile((store.watchState.get() || {}).snapshot); } catch {} return tracking.get(); });
  // Google emails the practice when someone leaves a review ("Jane Doe left a review ..."). Only the reviewer's name and
  // date are taken, to suggest who it is in Tracking. Checked at most every 30 minutes; nothing is stored.
  let rvAt = 0, rvList = [];
  ipcMain.handle('track:googleReviews', async () => {
    const g = $.gapi; if (!g || !g.connected() || Date.now() - rvAt < 30 * 60000) return rvList;
    rvAt = Date.now();
    try { const r = await g.list({ folder: 'all', q: 'from:google.com review newer_than:1y', max: 50 });
      rvList = (r.items || []).map((m) => ({ name: reviewer(m), at: m.at })).filter((x) => x.name);
      if ($.diag) $.diag('reviews', 'google emails', { found: (r.items || []).length, named: rvList.length }); } catch {}
    return rvList;
  });
  ipcMain.handle('track:update', (_e, kind, id, patch) => tracking.update(kind, id, patch));
  ipcMain.handle('watch:read', () => { watcher.markRead(); return true; });
  ipcMain.handle('watch:handle', (_e, id, on) => { watcher.handle(id, on !== false); return true; });
  // Undo for "Done" on Today: t:/c:/p: are texts, calls, portal messages; a: is a schedule alert.
  ipcMain.handle('undo:done', (_e, key) => {
    const [kind, ...rest] = String(key || '').split(':'), id = rest.join(':');
    if (kind === 'a') watcher.handle(id, false); else if (['t', 'c', 'p'].includes(kind)) comms.unmarkDone(kind, id);
    send('sync', $.syncStatus()); return true;
  });
};
module.exports.reviewer = reviewer;
