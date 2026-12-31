let esTplOpen = null;
let esSavedFiles = [];
/* Settings → Email (connection, sender name, signature, welcome packet, email templates) and Sending hours. */
async function loadEmailSettings() {
  if ($('em-pane') && $('em-pane').querySelector('#em-key')) $('em-pane').innerHTML = '';
  const st = await window.api.emailStatus();
  // Gmail's own row above says Connected; this only shows the two setup steps, or a problem to fix.
  $('es-conn').innerHTML = st.connected
    ? (st.error === 'failed' || (st.sendAs && st.sendAs.ok) ? '' : `<div class="conn-note">hello@ruhwellmed.com isn't set up as a "Send mail as" address in Gmail, so emails can't be sent.</div>`)
    : emConnectHTML(st);
  bindConnect();
  if ($('es-reconnect')) $('es-reconnect').onclick = async () => { const r = await window.api.emailConnect(); toast(r.ok ? 'Gmail connected' : 'Sign-in didn’t finish'); loadEmailSettings(); paintConnections(); };
  if ($('es-out')) $('es-out').onclick = async () => { if (!(await askConfirm('Disconnect Gmail on this computer? Scheduled emails will wait until it is connected again.', { ok: 'Disconnect', danger: true }))) return; await window.api.gmailSignOut(); loadEmailSettings(); paintConnections(); };
  $('es-name').value = settings.emailFromName || (st.sendAs && st.sendAs.name) || 'Ruhwell Med';
  $('es-name').onchange = async () => { settings.emailFromName = $('es-name').value.trim().slice(0, 60); await window.api.setSettings({ emailFromName: settings.emailFromName }); toast('Saved'); };
  $('es-sig').innerHTML = cleanHtml(settings.emailSignature || '');
  $('es-sig').onblur = async () => { const h = cleanHtml($('es-sig').innerHTML).trim(); if (h === (settings.emailSignature || '')) return; settings.emailSignature = $('es-sig').innerText.trim() ? h : ''; await window.api.setSettings({ emailSignature: settings.emailSignature }); toast('Signature saved'); };
  const pk = await window.api.emailPacketInfo();
  $('es-packet-name').textContent = pk.name; $('es-packet-sub').textContent = `${pk.custom ? 'Replaced ' + (pk.at ? fmtDateShort(pk.at) : '') : 'Original'} · ${fmtSize(pk.size)}`;
  $('es-packet-reset').classList.toggle('hidden', !pk.custom);
  $('es-packet-open').onclick = () => window.api.emailPacketOpen();
  $('es-packet-replace').onclick = async () => { const r = await window.api.emailPacketReplace(); if (r.error) toast(r.error); else if (r.ok) toast('Welcome packet replaced'); loadEmailSettings(); };
  $('es-packet-reset').onclick = async () => { await window.api.emailPacketReset(); toast('Back to the original packet'); loadEmailSettings(); };
  // Saved files library.
  const files = await window.api.filesList().catch(() => []);
  esSavedFiles = files;
  // Grouped by category (Forms, Policies, Directions…); each file has a name you choose. Edit renames or moves it.
  const cats = [...new Set(files.map((f) => f.category || 'Other'))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
  $('es-files').innerHTML = files.length ? cats.map((c) => `<div class="fl-cat">${esc(c)}</div>` + files.filter((f) => (f.category || 'Other') === c).map((f) => `<div class="file-row"><span class="fr-ic">${I.mail}</span><span class="fr-main"><b>${esc(f.name)}</b><em>${esc(fmtSize(f.size))} · added ${esc(fmtDateShort(f.at))}</em></span><button class="btn small" data-edit="${esc(f.id)}">Edit</button><button class="btn small" data-open="${esc(f.id)}">Open</button><button class="icon-btn" title="Remove" data-rm="${esc(f.id)}">${I.x}</button></div>`).join('')).join('') : '';
  $('es-files').querySelectorAll('[data-open]').forEach((b) => (b.onclick = async () => { if (!(await window.api.filesOpen(b.dataset.open))) toast("Only documents and pictures open from here."); }));
  $('es-files').querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => editSavedFile(files.find((f) => f.id === b.dataset.edit), files)));
  $('es-files').querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => { if (!(await askConfirm('Remove this saved file? Templates that attach it will stop attaching it.', { ok: 'Remove', danger: true }))) return; await window.api.filesRemove(b.dataset.rm); loadEmailSettings(); }));
  $('es-files-add').onclick = async () => { const before = new Set(files.map((f) => f.id)); const r = await window.api.filesAdd(); if (r.skipped && r.skipped.length) toast(`Too large (over 20 MB): ${r.skipped.length} file(s)`); const now = await window.api.filesList().catch(() => []); const added = now.filter((f) => !before.has(f.id)); loadEmailSettings(); if (added.length === 1) setTimeout(() => editSavedFile(added[0], now, true), 300); };
  emTemplates = await window.api.emailTemplates();
  // Same pattern as text templates: a row per template; open it to see a preview, then Edit, Duplicate or Delete.
  $('es-tpls').innerHTML = emTemplates.map((t, i) => { const open = esTplOpen === t.id;
    return `<div class="tpl ${open ? 'open' : ''}" data-i="${i}"><button class="tpl-row" type="button"><b>${esc(t.name)}</b><span class="tpl-type">Email</span>${t.packet ? '<span class="tpl-type">Welcome packet</span>' : ''}<i class="chev"></i></button>
      ${open ? `<div class="tpl-view"><div class="em-prev"><div class="em-prev-subj">${esc(t.subject)}</div><div class="em-prev-body">${cleanHtml(t.html)}</div></div>
        <div class="tpl-acts"><button class="btn primary e-edit" type="button">Edit</button><button class="btn e-dup" type="button">Duplicate</button><span style="flex:1"></span><button class="btn e-del" type="button">Delete</button></div></div>` : ''}</div>`; }).join('') || '<p class="muted small">No email templates yet.</p>';
  $('es-tpls').querySelectorAll('.tpl').forEach((el) => { const i = +el.dataset.i, t = emTemplates[i];
    el.querySelector('.tpl-row').onclick = () => { esTplOpen = esTplOpen === t.id ? null : t.id; loadEmailSettings(); };
    const q = (c) => el.querySelector(c);
    if (q('.e-edit')) q('.e-edit').onclick = () => editEmailTemplate(i);
    if (q('.e-dup')) q('.e-dup').onclick = async () => { emTemplates.splice(i + 1, 0, { ...t, id: 'em-' + Date.now().toString(36), name: t.name + ' (copy)' }); await window.api.emailTemplatesSave(emTemplates); toast('Template duplicated'); loadEmailSettings(); };
    if (q('.e-del')) q('.e-del').onclick = async () => { if (!(await askConfirm(`Delete the "${t.name}" email template?`, { ok: 'Delete', danger: true }))) return; emTemplates.splice(i, 1); await window.api.emailTemplatesSave(emTemplates); toast('Template deleted'); loadEmailSettings(); }; });
  $('es-tpl-add').onclick = () => editEmailTemplate(-1);
  // Sending hours
  const q = await window.api.outboxQuiet();
  const hours = Array.from({ length: 33 }, (_, i) => 6 + i * 0.5).filter((h) => h <= 22);
  const opt = (sel) => hours.map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${esc(fmtTime(new Date(2000, 0, 1, Math.floor(h), (h % 1) * 60)))}</option>`).join('');
  $('qh-start').innerHTML = opt(q.start); $('qh-end').innerHTML = opt(q.end);
  $('qh-days').innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<button class="chip ${q.days.includes(i) ? 'on' : ''}" data-d="${i}">${d}</button>`).join('');
  const saveQ = async () => {
    const start = +$('qh-start').value, end = +$('qh-end').value, days = [...$('qh-days').querySelectorAll('.chip.on')].map((b) => +b.dataset.d);
    if (end <= start) { toast('"Until" has to be after "From".'); return loadEmailSettings(); }
    if (!days.length) { toast('Pick at least one day.'); return loadEmailSettings(); }
    await window.api.setSettings({ quietHours: { start, end, days } }); toast('Sending hours saved');
  };
  $('qh-start').onchange = $('qh-end').onchange = saveQ;
  $('qh-days').querySelectorAll('.chip').forEach((b) => (b.onclick = () => { b.classList.toggle('on'); saveQ(); }));
}
function editEmailTemplate(i) {
  const t = i >= 0 ? { ...emTemplates[i] } : { id: 'em-' + Date.now().toString(36), name: '', subject: '', html: '<p>Hello {first},</p><p><br></p>', packet: false };
  openModal(`<div class="em-compose"><div class="send-head"><h2>${i >= 0 ? 'Edit email template' : 'New email template'}</h2><button class="icon-btn" id="et-x">${I.x}</button></div>
    <div class="ec-fields"><label><span>Name</span><input id="et-name" value="${esc(t.name)}" placeholder="e.g. Records request"></label><label><span>Subject</span><input id="et-subject" value="${esc(t.subject)}"></label></div>
    <div class="ec-tools">
      <button data-c="bold"><b>B</b></button><button data-c="italic"><i>I</i></button><button data-c="underline"><u>U</u></button><span class="sep"></span>${COLORS.map(([v, n]) => `<button class="sw" data-color="${v}" title="${n}" style="--c:${v}"></button>`).join('')}
      <span class="sep"></span><button data-c="h">H</button><button data-c="insertOrderedList">1.</button><button data-c="insertUnorderedList">•</button><button data-c="link">Link</button><button data-c="removeFormat">Tx</button>
    </div>
    <div class="ec-body" id="et-body" contenteditable="true">${cleanHtml(t.html)}</div>
    <p class="muted small">Write <b>{first}</b> where the patient's first name goes.</p>
    <label class="welcome-row on"><input type="checkbox" id="et-packet" ${t.packet ? 'checked' : ''}><span>Attach the welcome packet</span></label>
    ${esSavedFiles.length ? `<div class="et-files"><span class="muted small">Also attach</span>${esSavedFiles.map((f) => `<label class="welcome-row ${ (t.files || []).includes(f.id) ? 'on' : ''}"><input type="checkbox" class="et-file" value="${esc(f.id)}" ${(t.files || []).includes(f.id) ? 'checked' : ''}><span>${esc(f.name)}</span></label>`).join('')}</div>` : ''}
    <div class="actions"><span style="flex:1"></span><button class="btn" id="et-cancel">Cancel</button><button class="btn primary" id="et-save">Save template</button></div></div>`);
  const body = $('et-body');
  document.querySelectorAll('.em-compose .ec-tools button').forEach((b) => (b.onmousedown = (e) => {
    e.preventDefault(); body.focus();
    if (b.dataset.color) return document.execCommand('foreColor', false, b.dataset.color);
    const k = b.dataset.c;
    if (k === 'h') return document.execCommand('formatBlock', false, 'h3');
    if (k === 'link') { const sel0 = window.getSelection(), rng = sel0 && sel0.rangeCount ? sel0.getRangeAt(0).cloneRange() : null; askText('Link address (https://…, mailto: or tel:)', 'https://', { ok: 'Add Link' }).then((u) => { if (!u || !/^(https?:|mailto:|tel:)/i.test(u.trim())) { if (u) toast('Links start with https://, mailto: or tel:'); return; } const s2 = window.getSelection(); if (rng) { s2.removeAllRanges(); s2.addRange(rng); } document.execCommand('createLink', false, u.trim()); }); return; }
    document.execCommand(k);
  }));
  $('et-x').onclick = $('et-cancel').onclick = closeModal;
  $('et-save').onclick = async () => {
    t.name = $('et-name').value.trim(); t.subject = $('et-subject').value.trim(); t.html = cleanHtml(body.innerHTML); t.packet = $('et-packet').checked; t.files = [...document.querySelectorAll('.et-file:checked')].map((x) => x.value);
    if (!t.name || !t.subject) return toast('Add a name and a subject.');
    if (i >= 0) emTemplates[i] = t; else emTemplates.push(t);
    await window.api.emailTemplatesSave(emTemplates); closeModal(); toast('Template saved'); loadEmailSettings();
  };
}
// Settings in four tabs, one at a time: Connections · Messages · Alerts · App.
function showSettingsTab(t) {
  t = ['connections', 'messages', 'alerts', 'app'].includes(t) ? t : 'connections'; remember('set-tab', t);
  document.querySelectorAll('#view-settings .card[data-tab]').forEach((c) => c.classList.toggle('hidden', c.dataset.tab !== t));
  document.querySelectorAll('#set-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); paintSave();
}
document.querySelectorAll('#set-tabs button').forEach((b) => (b.onclick = () => showSettingsTab(b.dataset.t)));
showSettingsTab(recall('set-tab', 'connections'));

const FILE_CATS = ['Forms', 'Policies', 'Directions', 'Welcome', 'Other'];
function editSavedFile(f, files, isNew) {
  if (!f) return;
  const cats = [...new Set([...FILE_CATS, ...(files || []).map((x) => x.category).filter(Boolean)])];
  openModal(`<h2>${isNew ? 'Name This File' : 'Edit Saved File'}</h2>
    <label class="fx-field">Name (what you'll see when attaching)<input id="sf-name" value="${esc(f.name)}" maxlength="120"></label>
    <label class="fx-field">Category<input id="sf-cat" value="${esc(f.category || '')}" placeholder="e.g. Forms" maxlength="40"></label>
    <div class="sf-picks">${cats.map((c) => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="modal-actions"><button class="btn" id="sf-cancel">Cancel</button><button class="btn primary" id="sf-save">Save</button></div>`);
  document.querySelectorAll('.sf-picks [data-c]').forEach((b) => (b.onclick = () => { $('sf-cat').value = b.dataset.c; }));
  $('sf-cancel').onclick = closeModal;
  $('sf-save').onclick = async () => { await window.api.filesUpdate(f.id, { name: $('sf-name').value.trim() || f.name, category: $('sf-cat').value.trim() }); closeModal(); toast('Saved'); loadEmailSettings(); };
  setTimeout(() => $('sf-name') && $('sf-name').select(), 50);
}
