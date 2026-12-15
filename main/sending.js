// Sending: the outbox (scheduled texts and emails), Send now, and the text sender with its last-moment checks.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
const { d10 } = require('../shared');
module.exports = function setup($) {
  const { activity, app, changes, checklist, comms, diag, gapi, ipcMain, outbox, packet, pid, powerMonitor, ringrx, savedLoad, send, sendOps, sendsScheduledTexts, store, syncStatus, textSender, watcher } = $;
  // "Remind me if no reply" (3.11, review 8): made here, once RingRx accepted the text, for every way a text goes out
  // (now, scheduled, held for sending hours). Never for a failed or "not sure" one. Due from when it actually went;
  // one reminder per text (key), and a reminder that can't be saved never changes what happened to the text.
  const followMade = new Set();
  function followUp(it, key) {
    if (!it || !it.follow || !checklist || followMade.has(key)) return;
    const due = it.follow === 't' ? (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); })() : new Date(Date.now() + Number(it.follow) * 36e5).toISOString();
    try { checklist.add(pid(), `Follow up: no reply from ${it.name || 'patient'}`, { raw: true, due, link: { phone: it.phone }, followUp: it.phone }); followMade.add(key); }
    catch (e) { diag('send', 'follow-up reminder not saved', { code: (e && e.code) || 'error' }); it.followFailed = true; }
  }
  // Outbox
  const outboxEvent = () => { const c = outbox.counts(); send('outbox', c); send('sync', syncStatus(c)); };
  const packetHash = (pk) => require('crypto').createHash('sha256').update(String(pk.b64 || '')).digest('hex').slice(0, 16);
  async function sendEmailNow(p, item) {
    // What was confirmed is what goes: every attachment must load, and the welcome packet must be the one it was set
    // up with. Otherwise nothing is sent and it says why (never a quiet send without the file).
    const saved = (p.savedFiles || []).map(savedLoad);
    if (saved.some((f) => !f)) return { ok: false, code: 'ATTACH', error: "An attached file couldn't be opened, so nothing was sent. Check the attachments and send again." };
    const files = [...(p.files || []), ...saved];
    if (p.packet) { let pk; try { pk = packet(); } catch (e) { return { ok: false, code: 'ATTACH', error: e.message }; } if (p.packetHash && packetHash(pk) !== p.packetHash) return { ok: false, code: 'ATTACH', error: 'The welcome packet changed since this was set up, so nothing was sent. Check it and send again.' }; files.unshift(pk); }
    try {
      // Sending hours are checked again right before Gmail gets it: the sign-in and mailbox check can take a while (3.9.7).
      const beforeSend = () => { if (item && item.respectQuiet !== false && !outbox.allowed()) throw Object.assign(new Error('Held for sending hours'), { code: 'HELD' }); };
      const r = await gapi.send({ to: p.to, cc: p.cc, subject: p.subject, html: p.html, files, threadId: p.threadId, inReplyTo: p.inReplyTo, refs: p.refs, beforeSend });
      // Once Gmail has it, a local logging hiccup must never turn it into a "failed" (and a second send).
      try { activity.add('Gmail', 'email-sent', { files: files.length, reply: !!p.threadId }, true); } catch {}
      if (p.patientKey) try { store.log.add({ name: p.name || '', phone: p.phone || '', template: p.templateName || 'Email', templateId: p.templateId || null, ok: true, error: '', message: `Email: ${p.subject}`, channel: 'email' }); } catch {}
      return { ok: true, id: r.id, threadId: r.threadId };
    } catch (e) { if (e.code === 'HELD') return { ok: false, code: 'HELD', error: 'Waiting for sending hours' }; activity.add('Gmail', 'email-sent', { code: e.code || '' }, false); return { ok: false, error: e.message, code: e.code }; }
  }
  ipcMain.handle('outbox:add', async (_e, item) => {
    if (!item || !['text', 'email'].includes(item.kind)) return { error: 'bad' };
    if (item.kind === 'text' && !sendsScheduledTexts()) return { error: "Texts that wait go from Maria's Mac." };
    if (item.kind === 'text') {
      const list = item.payload.items || [];
      if (list.length > 200) return { error: 'Too many texts in one batch (over 200). Split it into smaller batches.' };   // never quietly cut
      // Each recipient row gets its own id, so its "sent" / "not sure" mark can never land on a twin row (3.9.6). The same
      // text to the same number is kept once before it's saved, so no retry or restart can bring a twin back (3.9.7).
      const seen = new Set(), uniq = list.filter((x) => { const k = `${d10(x.phone)}|${String(x.message || '').trim()}`; if (seen.has(k)) return false; seen.add(k); return true; });
      item.payload = { items: uniq.map((x, i) => ({ ...x, rid: x.rid || `r${i}-${Math.random().toString(36).slice(2, 8)}` })) };
    }
    if (item.kind === 'email' && item.payload && item.payload.packet) { let pk; try { pk = packet(); } catch (e) { return { error: e.message }; } item.payload = { ...item.payload, packetHash: packetHash(pk) }; }   // the packet as it is now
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
        email: (p, item) => sendEmailNow(p, item),
      },
      onChange: () => { try { outboxEvent(); } catch {} },
    });
    powerMonitor.on('resume', () => setTimeout(() => outbox.tick().catch(() => {}), 8000));
  });

  // Texts sent right away are written down before each one goes (3.9.8): if the app closes mid-send, the next start
  // shows the one that was going as "Check this one" (never re-sent), instead of forgetting it.
  const JOURNAL = 'sendjournal.bin';
  const journal = { get: () => { try { return store.raw.readSecure(JOURNAL, { ops: {} }) || { ops: {} }; } catch { return { ops: {} }; } },
    set: (j) => { try { store.raw.writeSecure(JOURNAL, j); return true; } catch { return false; } } };
  // Moves a batch's unfinished recipients into the outbox for a person to check (never sent by themselves):
  // "sending" may have gone out; "waiting" never went (3.9.9: these were dropped). True only once that is saved.
  const outboxHas = (id) => { try { return outbox.list().some((x) => x.id === id); } catch { return false; } };
  function keepUnfinished(opId, op, why) {
    const list = (st) => (op.items || []).filter((x) => x.state === st);
    const unsure = list('sending'), waiting = list('waiting');
    const strip = ({ state, ...x }) => x;
    if (unsure.length && !outboxHas(`jr-${opId}`)) outbox.addUncertain({ id: `jr-${opId}`, kind: 'text', label: why, to: unsure.length === 1 ? unsure[0].name : `${unsure.length} patients`,
      payload: { items: unsure.map((x) => ({ ...strip(x), uncertainAt: new Date().toISOString() })) }, error: "Couldn't confirm this text went out. Check Sent before sending again." });
    if (waiting.length && !outboxHas(`jw-${opId}`)) outbox.addUncertain({ id: `jw-${opId}`, kind: 'text', label: 'Not sent: the app closed first', to: waiting.length === 1 ? waiting[0].name : `${waiting.length} patients`,
      payload: { items: waiting.map((x) => ({ ...strip(x), uncertainAt: new Date().toISOString() })) }, error: 'The app closed before these were sent. Nothing went to them; send again if still needed.' });
    return (!unsure.length || outboxHas(`jr-${opId}`)) && (!waiting.length || outboxHas(`jw-${opId}`));
  }
  function recoverJournal() {
    if (store.raw.lockedFiles().includes(JOURNAL)) return;   // can't be read yet: tried again once it opens
    const j = journal.get(), ops = Object.entries(j.ops || {}); if (!ops.length) return;
    let changed = false;
    for (const [opId, op] of ops) {
      try { if (keepUnfinished(opId, op, 'Sending when the app closed')) { delete j.ops[opId]; changed = true; activity.add('RingRx', 'send-interrupted', { texts: (op.items || []).filter((x) => x.state !== 'sent' && x.state !== 'failed').length }, false); } } catch {}
    }
    if (changed) journal.set(j);   // an op stays in the journal until its texts are safely in the outbox
  }
  app.whenReady().then(() => { try { recoverJournal(); } catch {} });
  // Saved data that opens later (after "Try again") gets the same recovery (3.9.9).
  if (store.raw.onOpened) store.raw.onOpened((names) => { if (names.includes(JOURNAL)) try { recoverJournal(); } catch {} });
  ipcMain.handle('send:batch', async (e, items, opId, opts) => {
    if (opId) { if (sendOps.has(opId)) return sendOps.get(opId); const p = sendBatch(e, items, opts); sendOps.set(opId, p); setTimeout(() => sendOps.delete(opId), 10 * 60000); return p; }
    return sendBatch(e, items, opts);
  });
  // Immediate sends follow sending hours too (unless "Send now anyway"): anyone not reached before closing goes to the outbox for the morning.
  async function sendBatch(e, items, opts = {}) {
    const jid = opts.opId || `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const res = await sendTexts(items, (d) => { try { e.sender.send('send:progress', d); } catch {} }, { respectQuiet: opts.respectQuiet !== false, journal: jid });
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
  // A text that went out answers that patient's own open schedule change (rules in changes.js).
  function clearChangesFor(results, sentAt = Date.now()) { for (const id of changes.toClear(results, watcher.alerts(), Object.values(store.patients.all()), sentAt)) watcher.handle(id); }
  async function sendTexts(items, progress = () => {}, opts = {}) {
    const id = pid();
    // Blocked numbers, read fresh before every single text (a STOP can arrive mid-batch): anyone marked
    // do-not-text (main or extra numbers) and every number that replied STOP. All compared as 10 digits.
    // If the patient list or the STOP list can't be unlocked, nothing is sent (an unreadable list must never read as "nobody opted out").
    const unreadable = () => { const l = store.raw.lockedFiles(); return l.includes('patients.bin') || l.includes('inbound.bin'); };
    const blocked = () => { const b = new Set(Object.values(store.patients.all()).filter((p) => p.dnt).flatMap((p) => [p.phone, p.cell, p.home, p.preferred, p.listedPhone, ...(p.otherPhones || [])]).map(d10).filter((x) => x.length === 10)); Object.keys(store.inbound.get().optOut || {}).forEach((ph) => b.add(d10(ph))); return b; };
    const results = [], seen = new Set();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let res;
      // The same text to the same number twice in one batch (e.g. two patients sharing a phone) goes once (3.9.6).
      const twin = `${d10(it.phone)}|${String(it.message || '').trim()}`;
      if (seen.has(twin)) { res = { ...it, ok: false, code: 'DUPLICATE', error: 'Same text to the same number is already in this batch, so it went once.' }; results.push(res); progress({ done: i + 1, total: items.length, last: res }); continue; }
      seen.add(twin);
      try {
        // Read both lists, then check that both reads worked: a read is what discovers a lock.
        const may = () => {
          const b = blocked(); if (unreadable()) throw Object.assign(new Error("Saved data is locked, so the do-not-text list can't be checked. Nothing was sent."), { code: 'LOCKED' });
          if (b.has(d10(it.phone))) throw Object.assign(new Error('Marked do-not-text'), { code: 'DNT' });
          // A text for a known patient: that patient, now. Marked do-not-text, or this number is no longer theirs
          // (changed since the text was set up): held for a person to check.
          if (it.key) { const all = store.patients.all(); let rec = all[it.key];
            // A scheduled text whose patient record is gone (merged or removed): only the single patient who owns this
            // number can stand in for it; otherwise a person checks it first (3.9.6, never the old number blindly).
            // 3.9.7: the stand-in must be the same patient (same chart or RxNT id from the text's key), never just whoever
            // has the number now; a key made from the phone alone (a typed contact) may be matched by that phone.
            if (!rec && opts.queued) { const own = Object.values(all).filter((p) => [p.phone, p.cell, p.home, p.preferred, p.listedPhone, ...(p.otherPhones || [])].map(d10).includes(d10(it.phone)));
              const k = String(it.key), same = (p) => (k.startsWith('ch:') ? String(p.chart || '') === k.slice(3) : k.startsWith('rx:') ? String(p.patientId || '') === k.slice(3) : k.startsWith('ph:'));
              if (own.length !== 1 || !same(own[0])) throw Object.assign(new Error("This patient isn't in Contacts any more. Check the number before sending."), { code: 'CHANGED' });
              rec = own[0]; }
            if (rec && rec.dnt) throw Object.assign(new Error('Marked do-not-text'), { code: 'DNT' });
            if (rec && opts.queued && ![rec.phone, rec.cell, rec.home, rec.preferred, rec.listedPhone, ...(rec.otherPhones || [])].map(d10).includes(d10(it.phone))) throw Object.assign(new Error("This number isn't on the patient's contact any more. Check it before sending."), { code: 'CHANGED' }); }
        };
        const hours = () => { if (opts.respectQuiet && !outbox.allowed()) throw Object.assign(new Error('Held for sending hours'), { code: 'HELD' }); };
        may(); hours();
        // Checked again right before RingRx gets it: sign-in and the history read can take a while.
        // Written down before it goes; if that can't be saved, nothing is sent (3.9.9).
        const right = () => { may(); hours(); if (opts.journal && !jmark(opts.journal, items, i, 'sending')) throw Object.assign(new Error("Couldn't save a note of this send first, so nothing was sent."), { code: 'JOURNAL' }); };
        try { await ringrx.sendSms(id, it.phone, it.message, right); }
        catch (err) {
          if (err.code !== 'RETRY') throw err;
          right();   // re-check before the retry too
          await ringrx.sendSms(id, it.phone, it.message, right);
        }
        res = { ...it, ok: true };
        if (opts.journal) jmark(opts.journal, items, i, 'sent');
        followUp(res, `${opts.journal || opts.opId || 'now'}:${it.rid || it.phone}:${i}`); if (res.followFailed) res.followNote = "Text sent. Couldn't save the follow-up reminder.";
      } catch (err) {
        if (opts.journal) jmark(opts.journal, items, i, err.code === 'UNCERTAIN' ? 'sending' : 'failed');   // "not sure" stays for the next start only if the app dies now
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
      if (res.code === 'SIGNED_OUT' || res.code === 'LOCKED' || res.code === 'NO_STOP_CHECK' || res.code === 'JOURNAL' || (opts.stopIf && opts.stopIf())) break;
      if (i < items.length - 1) await new Promise((r) => setTimeout(r, 1500));
    }
    // Finished: a text that may have gone out ("not sure") moves to the outbox to be checked, and only then does the
    // journal entry go (3.9.9: it was deleted, so a "not sure" text was forgotten).
    if (opts.journal) { const j = journal.get(), op = (j.ops || {})[opts.journal];
      if (op) { op.items.forEach((x) => { if (x.state === 'waiting') x.state = 'skipped'; });
        let kept = false; try { kept = keepUnfinished(opts.journal, op, 'Not sure it went out'); } catch {}
        if (kept) { delete j.ops[opts.journal]; journal.set(j); } } }
    return results;
  }
  function jmark(id, items, i, state) {
    const j = journal.get(); j.ops = j.ops || {};
    const op = j.ops[id] || (j.ops[id] = { at: new Date().toISOString(), items: items.map((x) => ({ phone: x.phone, name: x.name, key: x.key || null, message: x.message, templateName: x.templateName, state: 'waiting' })) });
    if (op.items[i]) op.items[i].state = state; return journal.set(j);
  }
};
