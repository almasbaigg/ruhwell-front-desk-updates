/* Settings: accounts, messages, notifications, alerts, templates, data and backups. */
/* ---------- Settings ---------- */
let draft = null;
const AUD = [['after', 'After Visit'], ['upcoming', 'Upcoming'], ['cancelled', 'Cancelled'], ['missed', 'Missed Call'], ['any', 'Any Time']];
async function loadSettings() {
  settings = await window.api.getSettings(); accounts = await window.api.accounts();
  draft = JSON.parse(JSON.stringify(settings));
  $('s-rxnt-state').textContent = '';
  window.api.syncStatus().then((st) => { if (accounts.rxnt.connected && st.rxntUser) $('s-rxnt-state').textContent = st.rxntUser; });
  $('s-ringrx-state').textContent = accounts.ringrx.connected ? (accounts.ringrx.username || '') : 'Not signed in';
  $('s-ringrx-out').textContent = accounts.ringrx.connected ? 'Sign Out' : 'Sign In';
  $('s-from').textContent = '';
  window.api.ringrxFrom().then((n) => { sendFrom = n || ''; $('s-from').textContent = accounts.ringrx.connected && n ? `Texts from ${fmtPhone(n)} · ` : ''; });
  const G = accounts.gmail || {};
  $('s-gmail-state').textContent = G.connected ? `${G.account || ''}${G.unread != null ? `${G.account ? ' · ' : ''}${G.unread} unread` : ''}` : 'Not signed in';
  $('s-gmail-connect').textContent = G.connected ? 'Reconnect' : 'Sign In';
  $('s-gmail-out').classList.toggle('hidden', !G.connected);
  // Alerts: the cell that gets alert texts
  const cell = (draft.alertCells || {})[settings.currentProfile] || '';
  $('s-cell').value = cell ? fmtPhone(cell) : '';
  // Empty means the practice's RingRx number (the default); type a cell to send elsewhere.
  if (!cell) window.api.ringrxFrom().then((n) => { if (n && !$('s-cell').value) $('s-cell').placeholder = `${fmtPhone(n)} (RingRx)`; });
  const ap = draft.alertPrefs || {};
  document.querySelectorAll('#view-settings input[data-k]').forEach((x) => { x.checked = !!(ap[x.dataset.k] || {})[x.dataset.c]; });
  $('w-soon').value = String((ap.soon || {}).minutes || 15);
  $('w-days').value = String(draft.watch.daysAhead);
  $('sy-start').value = (draft.sync || {}).busyStart || '08:00'; $('sy-end').value = (draft.sync || {}).busyEnd || '17:00';
  paintSyncTimes();
  $('s-name').value = draft.userName || '';
  $('s-review').value = draft.reviewLink || ''; $('s-sig').value = draft.signature || ''; $('s-sig-on').checked = !!draft.signatureOn;
  $('s-greet').checked = draft.greetings !== false;
  $('s-sum-on').checked = !!draft.summary.on; $('s-sum-time').value = draft.summary.time;
  $('s-nudge-on').checked = !!draft.nudge.on; $('s-nudge-time').value = draft.nudge.time;
  $('s-login').checked = true; $('s-close').checked = true;   // always on (no longer a choice)
  $('s-min').checked = !!draft.minimizeToTray; $('s-sound').checked = draft.sound !== false;   // were inside the comment above, so never loaded (UI review)
  $('s-keep').value = draft.historyKeep || 'forever';
  $('s-autobackup').checked = draft.autoBackup !== false;
  Promise.all([window.api.backupList(), window.api.syncStatus()]).then(([l, st]) => {
    const b = st.backup || {}, failed = b.ok === false;
    $('b-auto-line').textContent = failed ? `Last backup failed ${b.failedAt ? stampOf(b.failedAt) : ''}: ${b.error || 'unknown reason'}` : b.at ? `Last backup ${stampOf(b.at)} · ${l.length} kept` : l.length ? `Last backup ${new Date(l[0].date + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${l.length} kept` : 'Every day, last 14 kept';
    const ex = lsStamp('exp-backup'); if (ex) $('b-auto-line').textContent += ` · exported ${ex}`;
    $('b-contacts-line').textContent = lsStamp('exp-contacts') ? `Exported ${lsStamp('exp-contacts')}` : '';
    $('b-auto-line').classList.toggle('warn-text', failed);
  });
  $('data-path').textContent = info?.dataDir || ''; $('s-saved').textContent = '';
  if (typeof loadEmailSettings === 'function') loadEmailSettings().catch(() => {});   // Settings → Email and Sending hours
  renderTemplates();
  paintHealth();
}
/* Connections: one pill per account from the real checks. Green only when the last read worked and is fresh;
   amber when stale or failing; red when a sign-in is needed. Reconnect only shows when something is wrong. */
const HEALTH_TEXT = { green: 'Working', amber: 'Needs a look', red: 'Sign-in needed', grey: 'Checking…', off: 'Off' };
async function paintHealth() {
  const st = await window.api.syncStatus(), A = st.accounts || {};
  const set = (k, h, btn) => {
    const pill = $(`s-${k}-health`); if (!pill || !h) return;
    pill.className = 'health ' + ({ green: 'good', amber: 'warn', red: 'bad', grey: 'idle', off: 'idle' }[h.level] || 'idle');
    // Same words as everywhere else: the one status the app keeps per account.
    pill.textContent = { ok: 'Working', retrying: 'Retrying', checking: 'Checking…', needs: 'Needs sign-in', unconfirmed: "Can't reach", offline: 'Offline', off: 'Paused' }[h.state] || HEALTH_TEXT[h.level] || '';
    pill.title = h.why || '';
    if (btn && $(btn)) { $(btn).classList.toggle('hidden', h.level === 'green' || h.level === 'grey' || h.level === 'off'); $(btn).textContent = h.level === 'red' ? ({ code: 'Enter Code', step: 'Finish Signing In', password: 'Sign In Again' }[h.action] || 'Sign In') : 'Reconnect'; }
  };
  window.api.rxntHasLogin().then((has) => {
    const el = $('s-rxnt-saved'); if (!el) return;
    el.innerHTML = has === 'ok' ? `Sign-in saved, so the app signs itself back in. <button class="link-btn" id="s-rxnt-forget">Forget It</button>`
      : has === 'bad' ? `<span class="warn-text">The saved sign-in stopped working (password changed?). Reconnect to save the new one.</span> <button class="link-btn" id="s-rxnt-forget">Forget It</button>`
      : 'Sign in once and the app remembers it.';
    $('s-rxnt-forget2').classList.toggle('hidden', !has);
    if (has) $('s-rxnt-forget2').onclick = $('s-rxnt-forget').onclick = async () => { const ok = await window.api.rxntForgetLogin(); toast(ok ? 'Saved RxNT sign-in removed' : "Couldn't remove the saved sign-in. Try again."); paintHealth(); };
  });
  // Authenticator: the app types RxNT's 6-digit code itself once the setup key is added.
  window.api.rxntTotpHas().then((has) => {
    const line = $('s-rxnt-totp'), b = $('s-rxnt-totp-btn'); if (!b) return;
    if (line) line.textContent = has ? 'Verification codes filled in automatically' : '';
    b.textContent = has ? 'Stop Filling In Codes' : 'Fill In Codes Automatically';
    b.onclick = async () => {
      closeMenus();
      if (has) { if (!(await askConfirm('Stop filling in RxNT verification codes? You will type them from your phone again.', { ok: 'Stop' }))) return; await window.api.rxntTotpForget(); toast('Verification codes off. Type them from your phone.'); return paintHealth(); }
      const k = await askText("Paste RxNT's authenticator setup key (the text under \"Can't scan the code?\" when you set up the authenticator)", '', { ok: 'Save Key' });
      if (!k) return;
      const r = await window.api.rxntTotpSet(k);
      if (r.error) { if (await askConfirm(r.error, { ok: 'Try Again' })) b.onclick(); return; }   // stays on screen until read
      await askConfirm(`Saved. RxNT codes will now be filled in for you.\n\nCode right now: ${r.code.slice(0, 3)} ${r.code.slice(3)}. It should match your phone app (it changes every 30 seconds).`, { ok: 'OK' });
      paintHealth();
    };
  });
  window.api.faxLoginState().then((has) => {
    const el = $('s-dox-saved'); if (!el) return;
    el.innerHTML = has === 'ok' ? `Sign-in saved, so the app signs itself back in. <button class="link-btn" id="s-dox-forget">Forget It</button>`
      : has === 'bad' ? `<span class="warn-text">The saved sign-in stopped working. Sign in again to save the new one.</span> <button class="link-btn" id="s-dox-forget">Forget It</button>`
      : 'Sign in once and the app remembers it.';
    $('s-dox-forget2').classList.toggle('hidden', !has);
    if (has) $('s-dox-forget2').onclick = $('s-dox-forget').onclick = async () => { const ok = await window.api.faxForgetLogin(); toast(ok ? 'Saved Doximity sign-in removed' : "Couldn't remove it. Try again."); paintHealth(); };
  });
  set('rxnt', A.rxnt, 's-rxnt-connect');
  set('ringrx', A.ringrx, 's-ringrx-connect');
  set('gmail', A.gmail, 's-gmail-connect');
  set('doximity', A.doximity, 's-dox-connect');
  const doxSetUp = !(A.doximity && A.doximity.why === 'not set up');
  if (!doxSetUp) { $('s-dox-connect').classList.remove('hidden'); $('s-dox-connect').textContent = 'Sign In'; $('s-doximity-health').textContent = 'Not set up'; }
  $('s-dox-out').classList.toggle('hidden', !doxSetUp);
  $('s-dox-pause').classList.toggle('hidden', !doxSetUp); $('s-dox-pause').textContent = (settings.faxes || {}).enabled === false ? 'Resume Fax Checking' : 'Pause Fax Checking';
  $('dox-back-row').classList.toggle('hidden', doxSetUp);
  document.querySelector('[data-check="faxes"]').classList.toggle('hidden', !doxSetUp);
  const pat = st.patients || {}, pp = $('s-pat-health');
  if (pp) { pp.className = 'health ' + (pat.error ? 'warn' : pat.at ? 'good' : 'idle'); pp.textContent = pat.running ? 'Syncing…' : pat.error ? 'Needs a look' : pat.at ? 'Working' : 'Not yet'; }
  $('s-dox-on').checked = (settings.faxes || {}).enabled !== false;
  $('s-dox-back').value = String((settings.faxes || {}).backDays || 0);
  const fx = st.faxes || {}; $('s-dox-state').textContent = fx.account || (doxSetUp ? 'Faxes' : 'Not signed in');
}
document.querySelectorAll('#view-settings [data-check]').forEach((b) => (b.onclick = async () => { b.disabled = true; await syncEverything(b.dataset.check.split(',')); b.disabled = false; paintHealth(); paintSyncTimes(); }));
$('s-dox-pause').onclick = async () => { const on = (settings.faxes || {}).enabled === false; await window.api.setSettings({ faxes: { ...(settings.faxes || {}), enabled: on } }); settings = await window.api.getSettings(); paintHealth(); toast(on ? 'Fax checking resumed' : 'Fax checking paused'); };
$('s-dox-back').onchange = async (e) => { await window.api.setSettings({ faxes: { ...(settings.faxes || {}), backDays: Number(e.target.value) } }); settings = await window.api.getSettings(); toast('Saved'); };
$('s-dox-connect').onclick = async () => { if (await window.api.faxSignIn()) { toast('Doximity connected'); syncEverything(['faxes']); } paintHealth(); };
$('s-dox-out').onclick = async () => { closeMenus(); if (!(await askConfirm('Sign out of Doximity? New faxes stop coming in until you sign in again.', { ok: 'Sign Out', danger: true }))) return; await window.api.faxSignOut(); toast('Signed out of Doximity'); paintHealth(); };
// Templates: a compact list. Click a row to edit it in place; tap a chip to insert a placeholder;
// the preview shows exactly what a sample patient would get. Delete sits in a menu with a confirm.
let tplOpen = null;
const AUD_LABEL = Object.fromEntries(AUD);
const CHIPS = [['{first}', 'First name'], ['{last}', 'Last name'], ['{date}', 'Visit date'], ['{time}', 'Visit time'], ['{slots}', 'Open times'], ['{review_link}', 'Review link']];
const SAMPLE = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 30, 0, 0); return { first: 'Jordan', greet: 'Jordan', last: 'Sample', start: d.toISOString(), slots: 'Mon 9:00 AM, Tue 2:30 PM' }; };
// Templates: each opens to a preview with Edit. Editing shows the name, type, placeholders and text, with a live
// preview; Done goes back to the preview. ★ = the one each type starts with. Saved with "Save changes".
let tplEditing = null;
const isDefFor = (t) => audienceOf(t) === 'after' ? draft.defaultTemplate === t.id : ((draft.defaultByType || {})[audienceOf(t)] === t.id);
function setDefault(t) { const a = audienceOf(t); if (a === 'after') draft.defaultTemplate = t.id; draft.defaultByType = { ...(draft.defaultByType || {}), [a]: t.id }; }
function renderTemplates() {
  $('t-list').innerHTML = draft.templates.map((t, i) => {
    const open = tplOpen === t.id, editing = open && tplEditing === t.id, isDef = isDefFor(t);
    return `<div class="tpl ${open ? 'open' : ''} ${editing ? 'editing' : ''}" data-i="${i}">
      <button class="tpl-row" type="button"><b>${esc(t.name || 'Untitled')}</b>${isDef ? `<span class="tpl-default" title="Used first for ${esc(AUD_LABEL[audienceOf(t)] || '')}">Default</span>` : ''}<span class="tpl-type">${esc(AUD_LABEL[audienceOf(t)] || '')}</span><span class="tpl-aud hidden"></span><span class="tpl-prev hidden"></span><span class="chev"></span></button>
      ${open && !editing ? `<div class="tpl-view">
        <div class="msg-preview"><div class="mp-bubble">${esc(withSig(fill(t.text, SAMPLE())))}</div><div class="mp-meta">Example for Jordan · ${esc(AUD_LABEL[audienceOf(t)] || '')}</div></div>
        <div class="tpl-acts"><button class="btn primary t-edit" type="button">Edit</button>${isDef ? '' : '<button class="btn t-def" type="button">Make Default</button>'}<button class="btn t-dup" type="button">Duplicate</button>
          <button class="icon-btn t-up" type="button" title="Move up" ${i === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button><button class="icon-btn t-down" type="button" title="Move down" ${i === draft.templates.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
          <button class="btn t-del" type="button">Delete</button></div></div>` : ''}
      ${editing ? `<div class="tpl-edit">
        <div class="tpl-top"><label class="tf">Name<input type="text" class="t-name" value="${esc(t.name)}" placeholder="Template name"></label>
          <label class="tf">Type<select class="t-aud" title="Where this template is offered">${AUD.map(([k, l]) => `<option value="${k}" ${audienceOf(t) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <div class="chips"><span class="muted small">Insert:</span>${CHIPS.map(([k, l]) => `<button type="button" class="chip" data-k="${k}">+ ${l}</button>`).join('')}</div>
        <textarea class="t-text" rows="7">${esc(t.text)}</textarea>
        <div class="msg-preview"><div class="mp-bubble t-live">${esc(withSig(fill(t.text, SAMPLE())))}</div><div class="mp-meta">Preview · ${String(t.text || '').length} characters</div></div>
        <div class="tpl-acts"><button class="btn primary t-done" type="button">Done</button><span class="muted small">Press Save (top right) to keep your changes.</span></div>
      </div>` : ''}
    </div>`; }).join('') || '<p class="muted small" style="margin-top:8px">No templates yet.</p>';
  $('t-list').querySelectorAll('.tpl').forEach((el) => {
    const i = +el.dataset.i, t = draft.templates[i];
    el.querySelector('.tpl-row').onclick = () => { tplOpen = tplOpen === t.id ? null : t.id; tplEditing = null; renderTemplates(); };
    if (tplOpen !== t.id) return;
    const q = (c) => el.querySelector(c);
    if (tplEditing !== t.id) {
      q('.t-edit').onclick = () => { tplEditing = t.id; renderTemplates(); setTimeout(() => { const ta = $('t-list').querySelector('.tpl.editing .t-text'); if (ta) ta.focus(); }, 30); };
      if (q('.t-def')) q('.t-def').onclick = () => { setDefault(t); renderTemplates(); };
      q('.t-dup').onclick = () => { const c = { ...t, id: 't' + Date.now(), name: t.name + ' (copy)' }; draft.templates.splice(i + 1, 0, c); tplOpen = c.id; tplEditing = c.id; renderTemplates(); };
      q('.t-up').onclick = () => { if (i > 0) { draft.templates.splice(i - 1, 0, draft.templates.splice(i, 1)[0]); renderTemplates(); } };
      q('.t-down').onclick = () => { if (i < draft.templates.length - 1) { draft.templates.splice(i + 1, 0, draft.templates.splice(i, 1)[0]); renderTemplates(); } };
      q('.t-del').onclick = () => {
        openModal(`<h2>Delete “${esc(t.name)}”?</h2><p class="muted">This takes effect when you press Save.</p><div class="actions"><button class="btn" id="td-no">Keep It</button><button class="btn danger" id="td-yes">Delete</button></div>`);
        $('td-no').onclick = closeModal;
        $('td-yes').onclick = () => { closeModal(); draft.templates.splice(i, 1); if (draft.defaultTemplate === t.id) draft.defaultTemplate = draft.templates.find((x) => audienceOf(x) === 'after')?.id || null; for (const [k, v] of Object.entries(draft.defaultByType || {})) if (v === t.id) delete draft.defaultByType[k]; tplOpen = null; renderTemplates(); };
      };
      return;
    }
    const ta = q('.t-text'), live = q('.t-live'), meta = q('.mp-meta');
    const repaint = () => { live.textContent = withSig(fill(t.text, SAMPLE())); meta.textContent = `Preview · ${String(t.text || '').length} characters`; };
    q('.t-name').oninput = (e) => { t.name = e.target.value; q('.tpl-row b').textContent = t.name || 'Untitled'; };
    ta.oninput = (e) => { t.text = e.target.value; repaint(); };
    q('.t-aud').onchange = (e) => { t.audience = e.target.value; delete t.seenOnly; q('.tpl-type').textContent = AUD_LABEL[t.audience]; };
    el.querySelectorAll('.chip').forEach((c) => (c.onclick = () => {
      const pos = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, pos) + c.dataset.k + ta.value.slice(ta.selectionEnd ?? pos);
      ta.focus(); ta.selectionStart = ta.selectionEnd = pos + c.dataset.k.length; t.text = ta.value; repaint();
    }));
    q('.t-done').onclick = () => { if (!String(t.name || '').trim() || !String(t.text || '').trim()) return toast('A template needs a name and text.'); tplEditing = null; renderTemplates(); };
  });
}
$('t-add').onclick = () => { const t = { id: 't' + Date.now(), name: 'New Template', text: 'Hi {first}, ', audience: 'any' }; draft.templates.push(t); tplOpen = t.id; tplEditing = t.id; renderTemplates(); };
$('s-save').onclick = async () => {
  if (draft.templates.some((t) => !t.name.trim() || !t.text.trim())) return toast('Every template needs a name and text.');
  const cellIn = $('s-cell').value.trim(), cellD = digits(cellIn);
  if (cellIn && cellD.length !== 10) return toast('Alert texts: enter a 10-digit cell number.');
  const prefs = JSON.parse(JSON.stringify(draft.alertPrefs || {}));
  document.querySelectorAll('#view-settings input[data-k]').forEach((x) => { prefs[x.dataset.k] = { ...(prefs[x.dataset.k] || {}), [x.dataset.c]: x.checked }; });
  prefs.soon = { ...prefs.soon, minutes: +$('w-soon').value };
  await window.api.setSettings({
    alertPrefs: prefs, alertCells: { ...(draft.alertCells || {}), [settings.currentProfile]: cellD },
    watch: { ...draft.watch, enabled: true, daysAhead: +$('w-days').value },
    sync: { busyStart: $('sy-start').value || '08:00', busyEnd: $('sy-end').value || '17:00' },
    userName: $('s-name').value.trim(), reviewLink: $('s-review').value.trim(), signature: $('s-sig').value.trim(), signatureOn: $('s-sig-on').checked,
    greetings: $('s-greet').checked,
    summary: { on: $('s-sum-on').checked, time: $('s-sum-time').value || '07:30', sms: false },
    nudge: { on: $('s-nudge-on').checked, time: $('s-nudge-time').value || '17:00' },
    openAtLogin: $('s-login').checked, closeToTray: $('s-close').checked, minimizeToTray: $('s-min').checked, sound: $('s-sound').checked,
    historyKeep: $('s-keep').value, autoBackup: $('s-autobackup').checked, templates: draft.templates, defaultTemplate: draft.defaultTemplate, defaultByType: draft.defaultByType || {},
  });
  settings = await window.api.getSettings(); $('s-saved').textContent = 'Saved'; toast('Settings saved');
};
$('s-rxnt-connect').onclick = async () => { if (await window.api.rxntSignIn()) { paintConnections(); loadSettings(); toast('RxNT connected'); syncEverything(['schedule', 'rx', 'portal']); } };
$('s-rxnt-out').onclick = async () => { closeMenus(); if (!(await askConfirm('Sign out of RxNT? Schedule, prescriptions and portal messages stop updating until you sign in again.', { ok: 'Sign Out', danger: true }))) return; await window.api.rxntLogout(); toast('Signed out of RxNT'); paintConnections(); loadSettings(); };
$('s-ringrx-connect').onclick = () => showOnboarding();
$('s-ringrx-out').onclick = async () => { closeMenus(); if (accounts.ringrx.connected && !(await askConfirm('Sign out of RingRx? Texts and calls stop updating, and nothing can be sent, until you sign in again.', { ok: 'Sign Out', danger: true }))) return; if (accounts.ringrx.connected) await window.api.ringrxLogout(); accounts = await window.api.accounts(); showOnboarding(); };
$('open-data').onclick = () => window.api.openDataFolder();
function passwordModal(title, confirmTwice, onOk) {
  openModal(`<h2>${title}</h2><p class="muted small">${confirmTwice ? 'Choose a password. You\'ll need it to restore this backup; it can\'t be recovered.' : 'Enter the password used when the backup was made.'}</p>
    <label class="field"><span>Password</span><input type="password" id="bp-1"></label>
    ${confirmTwice ? '<label class="field"><span>Confirm password</span><input type="password" id="bp-2"></label>' : ''}
    <p class="form-err" id="bp-err"></p>
    <div class="actions"><button class="btn" id="bp-cancel">Cancel</button><button class="btn primary" id="bp-ok">Continue</button></div>`);
  $('bp-cancel').onclick = closeModal;
  $('bp-ok').onclick = async () => {
    const a = $('bp-1').value;
    if (a.length < 6) return ($('bp-err').textContent = 'Use at least 6 characters.');
    if (confirmTwice && a !== $('bp-2').value) return ($('bp-err').textContent = 'Passwords don\'t match.');
    $('bp-ok').disabled = true; await onOk(a);
  };
  setTimeout(() => $('bp-1').focus(), 50);
}
$('b-export').onclick = () => passwordModal('Export backup', true, async (pw) => {
  const r = await window.api.backupExport(pw); closeModal();
  if (r.ok) { lsMark('exp-backup'); toast(`Backup exported · ${r.patients} patients, ${r.history} messages · ${fmtTime(new Date())}`, null, 'ok'); loadSettings(); } else if (!r.canceled) toast("Couldn't export the backup. Try a different folder.", null, 'bad');
});
$('b-now').onclick = async () => { const b = $('b-now'); b.disabled = true; b.textContent = 'Backing up…'; await bg('Making a backup', () => window.api.backupNow(), 'Backed up'); b.disabled = false; b.textContent = 'Back Up Now'; loadSettings(); };
const restoreFromFile = () => passwordModal('Restore backup', false, async (pw) => {
  const r = await window.api.backupImport(pw);
  if (r.canceled) { closeModal(); return; }
  if (r.error) { $('bp-err').textContent = r.error; $('bp-ok').disabled = false; return; }
  closeModal(); toast(`Restored ${r.patients} patients and ${r.history} messages`); loadSettings();
});


$('b-auto-restore').onclick = async () => {
  const list = await window.api.backupList();
  openModal(`<h2>Restore an automatic backup</h2><p class="muted small">Adds back patients, history and settings from that day. Nothing you have now is deleted.</p>
    ${list.length ? `<div class="lines">${list.map((b) => `<div class="line"><strong>${esc(new Date(b.date + 'T12:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}</strong><button class="btn" data-f="${esc(b.file)}">Review Restore</button></div>`).join('')}</div>` : '<div class="empty-state" style="padding:20px">No automatic backups yet. The first one is made a minute after the app opens.</div>'}
    <div class="actions"><button class="btn" id="ab-file">From an Exported File…</button><span style="flex:1"></span><button class="btn" id="ab-close">Close</button></div>`);
  $('ab-close').onclick = closeModal;
  $('ab-file').onclick = () => { closeModal(); setTimeout(restoreFromFile, 250); };
  $('modal').querySelectorAll('button[data-f]').forEach((b) => (b.onclick = async () => {
    const day = b.closest('.line').querySelector('strong').textContent;
    if (!(await askConfirm(`Restore the backup from ${day}?\n\nPatients, message history and settings from that day are added back. Nothing you have now is deleted.`, { ok: 'Restore Backup', safe: true }))) return;
    b.disabled = true; const r = await window.api.backupRestoreAuto(b.dataset.f);
    closeModal(); toast(r.ok ? `Restored ${r.patients} patients and ${r.history} messages` : r.error);
  }));
};

$('s-gmail-connect').onclick = async () => { if (await window.api.gmailSignIn()) { toast('Gmail connected'); loadSettings(); paintConnections(); syncEverything(['gmail']); } else toast('Gmail sign-in was closed.'); };
$('s-gmail-out').onclick = async () => { closeMenus(); if (!(await askConfirm('Sign out of Gmail? Emails stop updating, and scheduled emails wait, until you sign in again.', { ok: 'Sign Out', danger: true }))) return; await window.api.gmailSignOut(); toast('Signed out of Gmail'); loadSettings(); paintConnections(); };
$('s-cell-test').onclick = async () => {
  const d = digits($('s-cell').value);
  if (d && d.length !== 10) return toast('Enter a 10-digit number, or leave it empty to use the RingRx number.');
  const b = $('s-cell-test'); b.disabled = true; b.textContent = 'Sending…';
  const r = await window.api.testAlertText(d); b.disabled = false; b.textContent = 'Send Test Text';
  toast(r.ok ? `Test text sent${d ? '' : ' to the practice number'}` : (r.error || 'Couldn\'t send'), null, r.ok ? 'ok' : 'bad');
};

/* Last real read per account, shown on each Connections row. */
async function paintSyncTimes() {
  const st = await window.api.syncStatus(), A = st.accounts || {};
  // One short line: when it last updated. Problems show only in the status pill (and its hover), not twice.
  const line = (h, extra) => !h || h.level === 'red' || h.why === 'not set up' ? '' : h.level === 'off' ? 'Paused' : `${h.at ? 'Updated ' + minsAgo(h.at) : 'Not updated yet'}${extra || ''}`;
  const fx = st.faxes || {};
  const ev = st.every || {}, mins = (n) => n ? (n >= 60 ? `${Math.round(n / 60)} h` : `${n} min`) : '';
  const P = st.patients || {};
  $('sx-rxnt').textContent = line(A.rxnt, P.running ? ' · Patients updating…' : P.at ? ` · Patients ${minsAgo(P.at)}` : '');
  $('sx-comms').textContent = line(A.ringrx);
  $('sx-gmail').textContent = line(A.gmail);
  $('sx-dox').textContent = line(A.doximity, fx.lastNewAt ? ` · last new fax ${minsAgo(fx.lastNewAt)}` : '');
  $('sx-pat').textContent = (st.patients || {}).running ? 'Syncing…' : `${((st.patients || {}).total || 0).toLocaleString()} patients · ${(st.patients || {}).at ? 'updated ' + minsAgo(st.patients.at) : 'not yet'}`;
}
$('sy-now').onclick = async () => { $('sy-now').disabled = true; await syncEverything(); $('sy-now').disabled = false; paintSyncTimes(); paintHealth(); };
$('b-contacts').onclick = async () => { const r = await window.api.backupContacts(); if (r.ok) { lsMark('exp-contacts'); toast(`Exported ${r.count} contacts · ${fmtTime(new Date())}`, null, 'ok'); loadSettings(); } else if (!r.canceled) toast("Couldn't export. Try a different folder.", null, 'bad'); };


/* Records: activity log (90 days) and the spam list. */
if ($('s-activity')) $('s-activity').onclick = async () => {
  const draw = async () => {
    const src = $('al-src').value, rows = await window.api.activityList({ source: src || undefined });
    const LBL = { sync: 'Checked', 'sign-in': 'Signed in', 'auto-sign-in': 'Signed back in', 'fax-received': 'Fax received', 'fax-filed': 'Fax filed to chart', 'portal-reply': 'Replied to an RxNT portal message', 'fax-marked': 'Fax marked', 'marked-spam': 'Marked spam', 'not-spam': 'Not Spam' };
    const det = (r) => Object.entries(r).filter(([k]) => !['at', 'source', 'type', 'ok'].includes(k)).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ');
    $('al-list').innerHTML = rows.slice(0, 400).map((r) => `<div class="al-row ${r.ok ? '' : 'bad'}"><time>${esc(new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</time><b>${esc(r.source)}</b><span>${esc(LBL[r.type] || r.type)}${r.ok ? '' : ' · failed'}</span><em>${esc(det(r))}</em></div>`).join('') || '<p class="muted small">Nothing yet.</p>';
  };
  openModal(`<h2>Activity Log</h2><p class="muted small">Last 90 days, newest first.</p>
    <div class="row-gap"><select id="al-src"><option value="">Everything</option><option>RxNT</option><option>Doximity</option><option>RingRx</option><option>Gmail</option></select><span style="flex:1"></span><button class="btn" id="al-csv">Export CSV</button></div>
    <div class="al-list" id="al-list"></div><div class="actions"><button class="btn" id="al-close">Close</button></div>`);
  $('al-src').onchange = draw; $('al-close').onclick = closeModal;
  $('al-csv').onclick = async () => { const r = await window.api.activityExport({ source: $('al-src').value || undefined }); if (r.ok) toast(`Saved ${r.n} lines`); };
  draw();
};
$('s-spam').onclick = async () => {
  const draw = async () => {
    const list = await window.api.spamList();
    $('sp-list').innerHTML = list.map((x) => `<div class="line"><div><strong>${esc(fmtPhone(x.phone))}</strong><div class="muted small">${x.who && x.who.name ? esc(x.who.name) + ' · ' : ''}marked ${esc(new Date(x.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))}</div></div><button class="btn" data-p="${esc(x.phone)}">Not Spam</button></div>`).join('') || '<p class="muted small">No spam numbers.</p>';
    $('sp-list').querySelectorAll('button[data-p]').forEach((b) => (b.onclick = async () => { await window.api.markSpam(b.dataset.p, false); toast('Removed from spam'); draw(); }));
  };
  openModal(`<h2>Spam Numbers</h2><p class="muted small">Calls, voicemails and texts from these go straight to Spam, with no alerts.</p><div class="lines" id="sp-list" style="max-height:340px;overflow:auto"></div><div class="actions"><button class="btn" id="sp-close">Close</button></div>`);
  $('sp-close').onclick = closeModal; draw();
};

// Account rows: Check now and Sign out live in a small ⋯ menu.
document.querySelectorAll('#view-settings .row-more').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const m = b.nextElementSibling; const open = m.classList.contains('hidden'); document.querySelectorAll('.more-menu').forEach((x) => x.classList.add('hidden')); if (open) m.classList.remove('hidden'); }));

$('s-diag').onclick = async () => { const r = await window.api.diagSave(); if (r && r.ok) { lsMark('exp-diag'); toast(`Exported ${r.path.split(/[\\/]/).pop()} · ${fmtTime(new Date())}`, null, 'ok'); paintGh(); } else if (r && r.error) toast("Couldn't export diagnostics.", null, 'bad'); };

// Diagnostics → GitHub (weekly + Send Now). The key is typed here by the owner and stored encrypted on this computer.
async function paintGh() {
  const g = await window.api.ghStatus().catch(() => null); if (!g || !$('gh-line')) return;
  const ready = !!(g.repo && g.hasKey);
  const f = g.lastFail && (!g.lastAt || new Date(g.lastFail.at) > new Date(g.lastAt)) ? g.lastFail : null;
  $('gh-line').textContent = !ready ? 'Not set up yet' : f ? `Not sent ${stampOf(f.at)}: ${f.error}` : g.lastAt ? `Sent ${stampOf(g.lastAt)} · ${g.weekly ? 'every day' : 'only when you send'}` : `Not sent yet · ${g.weekly ? 'every week' : 'only when you send'}`;
  $('gh-line').classList.toggle('warn-text', !!f);
  if (lsStamp('exp-diag')) $('gh-line').textContent += ` · exported ${lsStamp('exp-diag')}`;
  $('gh-send').classList.toggle('hidden', !ready);
  $('gh-setup').textContent = ready ? 'Change' : 'Set Up';
}
// Set up: paste the GitHub key; the repository is already filled in (changeable under "Different repository").
function ghSetupModal(after) {
  return window.api.ghStatus().catch(() => ({})).then((g) => {
    openModal(`<h2>Send Diagnostics to GitHub</h2>
      <p class="muted small">Paste the access key for your private diagnostics repository. It's stored encrypted on this computer only.</p>
      <label class="fx-field">Access key<input id="gh-key" type="password" placeholder="${g.hasKey ? 'Saved (leave empty to keep it)' : 'github_pat_…'}" autocomplete="off"></label>
      <label class="check"><input type="checkbox" id="gh-weekly" ${g.weekly !== false ? 'checked' : ''}><span></span>Send automatically every day</label>
      <details class="gh-repo-more"><summary>Different repository</summary><label class="fx-field">Repository (owner/name)<input id="gh-repo" value="${esc(g.repo || '')}"></label></details>
      <p class="small" id="gh-msg"></p>
      <div class="modal-actions">${g.hasKey ? '<button class="btn link" id="gh-forget">Remove Key</button>' : ''}<button class="btn" id="gh-cancel">Cancel</button><button class="btn primary" id="gh-save">Save</button></div>`);
    setTimeout(() => $('gh-key') && $('gh-key').focus(), 50);
    $('gh-cancel').onclick = closeModal;
    if ($('gh-forget')) $('gh-forget').onclick = async () => { await window.api.ghForget(); closeModal(); paintGh(); toast('Key removed'); };
    $('gh-save').onclick = async () => {
      $('gh-save').disabled = true; $('gh-msg').textContent = 'Checking with GitHub…';
      const r = await window.api.ghSet({ repo: $('gh-repo').value, token: $('gh-key').value, weekly: $('gh-weekly').checked });
      $('gh-save').disabled = false;
      if (r && r.ok) { closeModal(); toast('GitHub is set up'); paintGh(); if (after) after(); } else $('gh-msg').textContent = (r && r.error) || "Couldn't check it.";
    };
  });
}
$('gh-setup').onclick = () => ghSetupModal();
$('gh-send').onclick = async () => { const b = $('gh-send'); b.disabled = true; b.textContent = 'Sending…'; await bg('Sending diagnostics to GitHub', () => window.api.ghSend(), 'Diagnostics sent to GitHub'); b.disabled = false; b.textContent = 'Send Now'; paintGh(); };
setTimeout(paintGh, 1500);
// Report a Problem (sidebar): a short description + diagnostics go to the private GitHub repository, for the next build.
// No screenshots (they could show patients); known patient names, numbers and emails are removed from the text.
// Problem or Idea: type, what happened, (for a problem) what you expected, and screenshots: paste, drop, pick a
// file or capture the app. The app adds what was on screen and the last steps itself (no patient details).
function reportProblem() {
  const screen = typeof view === 'string' ? view : '';
  // What was on screen, as tab and filter names only.
  const context = [...document.querySelectorAll(`#view-${screen} .seg-toggle button.on, #view-${screen} .cat-chip.on, #view-${screen} .tabs button.on`)].map((b) => (b.dataset.f || b.dataset.c || b.textContent || '').trim().slice(0, 20)).filter(Boolean).join(', ') + (document.querySelector('#overlay:not(.hidden) .em-compose') ? ' | compose open' : '');
  let kind = 'problem'; const shots = [];
  openModal(`<h2>Problem or Idea</h2>
    <div class="seg-toggle rp-kind"><button data-k="problem" class="on">Problem</button><button data-k="idea">Idea</button></div>
    <label class="rp-l">What happened?<textarea id="rp-note" rows="4" maxlength="4000" placeholder="What you did and what went wrong"></textarea></label>
    <label class="rp-l" id="rp-exp-l">What did you expect? <em>(optional)</em><textarea id="rp-exp" rows="2" maxlength="1000" placeholder="What should have happened"></textarea></label>
    <div class="rp-shots" id="rp-shots"><button class="btn small" id="rp-cap">${I.eye || ''}Capture Screenshot</button><button class="btn small" id="rp-file">Attach Image</button><span class="muted small">or paste / drop a screenshot</span></div>
    <div class="rp-thumbs" id="rp-thumbs"></div>
    <p class="muted small">The app adds the screen, your last clicks and any recent errors. No patient names in the text. Screenshots can show patient details and go to your private repository.</p>
    <div class="modal-actions"><button class="btn" id="rp-cancel">Cancel</button><button class="btn primary" id="rp-send">Send</button></div>`);
  const M = $('modal');
  const paint = () => { $('rp-thumbs').innerHTML = shots.map((s, i) => `<span class="rp-thumb"><img src="${s}"><button data-i="${i}" title="Remove">×</button></span>`).join('');
    $('rp-thumbs').querySelectorAll('button').forEach((b) => (b.onclick = () => { shots.splice(+b.dataset.i, 1); paint(); })); };
  const addFile = (f) => { if (!f || !/^image\//.test(f.type) || shots.length >= 4) return; const r = new FileReader(); r.onload = () => { shots.push(String(r.result)); paint(); }; r.readAsDataURL(f); };
  M.querySelectorAll('.rp-kind button').forEach((b) => (b.onclick = () => { kind = b.dataset.k; M.querySelectorAll('.rp-kind button').forEach((x) => x.classList.toggle('on', x === b));
    $('rp-exp-l').classList.toggle('hidden', kind === 'idea'); $('rp-note').placeholder = kind === 'idea' ? 'What would make the app better?' : 'What you did and what went wrong'; M.querySelector('.rp-l').firstChild.textContent = kind === 'idea' ? 'Your idea' : 'What happened?'; }));
  M.addEventListener('paste', (e) => { for (const it of e.clipboardData.items) if (it.type.startsWith('image/')) { addFile(it.getAsFile()); e.preventDefault(); } });
  M.addEventListener('dragover', (e) => e.preventDefault());
  M.addEventListener('drop', (e) => { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); });
  $('rp-file').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true; i.onchange = () => [...i.files].forEach(addFile); i.click(); };
  $('rp-cap').onclick = async () => { if (shots.length >= 4) return; const o = $('overlay'); o.style.visibility = 'hidden'; await new Promise((r) => setTimeout(r, 120));
    const img = await window.api.captureApp().catch(() => ''); o.style.visibility = ''; if (img) { shots.push(img); paint(); } else toast("Couldn't capture the app", null, 'bad'); };
  setTimeout(() => $('rp-note') && $('rp-note').focus(), 50);
  $('rp-cancel').onclick = closeModal;
  $('rp-send').onclick = async () => {
    const note = $('rp-note').value.trim(); if (!note) { $('rp-note').focus(); return; }
    const expected = kind === 'problem' ? $('rp-exp').value.trim() : '';
    const go = () => bg(shots.length ? 'Sending your report and screenshots' : 'Sending your report', async () => { const r = await window.api.ghReport({ note, screen, kind, expected, context, shots }); if (r && r.error) throw new Error(r.error); return r; }, 'Sent. Thanks').then(paintGh);
    const g = await window.api.ghStatus().catch(() => ({}));
    closeModal();
    if (!g.hasKey) { toast('One-time setup first: paste the GitHub key'); setTimeout(() => ghSetupModal(go), 350); return; }
    go();
  };
}
if ($('report-btn')) $('report-btn').onclick = reportProblem;

function closeMenus() { document.querySelectorAll('.more-menu:not(.hidden)').forEach((m) => m.classList.add('hidden')); }
