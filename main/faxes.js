// Faxes (Doximity): sync, sorting, referrals, saving, and filing a fax into a patient's RxNT chart.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { activity, app, busyNow, diag, dialog, faxes, fs, inapp, ipcMain, notify, ocr, path, pid, rxQueue, rxnt, rxntSignedOut, send, setUserOut, showWindow, store, syncStatus, watcher } = $;
  /* ---------- Faxes (Doximity) ---------- */
  // Doximity asked for a code: saved (survives restarts); no quiet sign-in with the saved password until the user
  // signs in themselves (fax:signin clears it).
  let faxCodeAt = Date.parse((store.settings.get().faxes || {}).codeWaitAt || '') || 0;
  const faxCodeWaiting = () => !!faxCodeAt;   // read by Accounts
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
    if (r && r.ok && r.failed) diag('faxes', 'files retrying', { n: r.failed, step: Object.entries(r.why || {}).map(([k, n]) => `${k}:${n}`).join(',') });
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
    const r = await dialog.showSaveDialog($.win, { defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, Buffer.from(f.data, 'base64'));
    activity.add('Doximity', 'fax-saved', { fax: String(id).slice(0, 12) }, true);
    return { ok: true, path: r.filePath };
  });
  ipcMain.handle('fax:read', (_e, id, read) => { try { const f = faxes.update(String(id), { readAt: read === false ? null : new Date().toISOString() }); send('sync', syncStatus()); return !!f; } catch { return false; } });
  ipcMain.handle('fax:mark', (_e, id, st) => { if (!['new', 'notpatient', 'spam', 'done'].includes(st)) return false; let f = null; try { f = faxes.update(String(id), { status: st, doneAt: st === 'new' ? null : new Date().toISOString() }); } catch { return false; } activity.add('Doximity', 'fax-marked', { fax: String(id).slice(0, 12), as: st }); send('sync', syncStatus()); return !!f; });
  ipcMain.handle('fax:signin', async () => {
    const ok = await faxes.signIn($.win);
    activity.add('Doximity', 'sign-in', {}, !!ok);
    if (ok) { setUserOut('faxes', false); setFaxCodeWait(false); const f = store.settings.get().faxes || {}; store.settings.set({ ...store.settings.get(), faxes: { ...f, signedIn: true } }); }
    send('sync', syncStatus()); return ok;
  });
  ipcMain.handle('fax:signout', async () => { await faxes.signOut(); setUserOut('faxes', true); const f = store.settings.get().faxes || {}; store.settings.set({ ...store.settings.get(), faxes: { ...f, signedIn: false } }); send('sync', syncStatus()); return true; });
  ipcMain.handle('fax:loginState', () => faxes.loginState());
  ipcMain.handle('fax:forgetLogin', () => faxes.forgetLogin());
  ipcMain.handle('fax:open', (_e, id) => { const f = faxes.list().find((x) => x.id === String(id)); return inapp.open('doximity', faxes.PART, f ? faxes.faxUrl(f) : 'https://www.doximity.com/inbox/faxes', $.win); });
  ipcMain.handle('fax:retry', async (_e, id) => { const ok = await faxes.retryDownload(String(id)); activity.add('Doximity', 'fax-download', { fax: String(id).slice(0, 12), retry: true }, ok); { const g = faxes.list().find((x) => x.id === String(id)); diag('faxes', 'retry by hand', { result: ok ? 'ok' : 'no', step: (g && g.dlWhy) || '' }); } send('sync', syncStatus()); return ok; });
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
        // Couldn't tell whether it's already there (the other computer may have filed it): ask first (3.9.8; before, it
        // uploaded anyway). The person looks in RxNT and then chooses Upload, which comes back with again: true.
        if (v0.unknown && again !== true) return { error: 'notfound-after', unknownPrecheck: true, chart: shown.chart, waitMin: 0 };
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
  return { syncFaxes, faxCodeWaiting };
};
