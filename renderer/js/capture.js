// Quick capture: a small box over any app. Type a task (times like "at 3" set a reminder), press Return.
const t = document.getElementById('t'), h = document.getElementById('h');
const fmt = (iso) => { const d = new Date(iso), now = new Date(), tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? tm : `${d.toLocaleDateString([], { weekday: 'short' })} ${tm}`; };
let timer = null, saving = false;
t.oninput = () => { clearTimeout(timer); timer = setTimeout(async () => {
  const v = t.value.trim(); if (!v) { h.textContent = 'Return to add to your checklist · Esc to close'; return; }
  const p = await window.api.checklistParse(v);
  if (t.value.trim() !== v) return;   // typed on meanwhile: the newer preview will come (3.10)
  h.innerHTML = p.due || p.repeat ? `Reminder: <b>${p.due ? fmt(p.due) : ''}${p.repeat ? (p.due ? ' · ' : '') + 'repeats ' + p.repeat : ''}</b> · Return to add` : 'Return to add to your checklist · Esc to close';
}, 120); };
t.onkeydown = async (e) => {
  if (e.key === 'Escape') return window.api.captureClose();
  // One task per Return (3.10, review 7): a held or repeated Return, or Return while typing with an input method, adds nothing more.
  // 3.11 (review 8): Return that picks an input-method suggestion is left alone; if more was typed while saving, the
  // box keeps it and stays open.
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter') { e.preventDefault(); if (e.repeat || saving || !t.value.trim()) return;
    const sent = t.value; saving = true;
    try { await window.api.checklistAdd(sent.trim(), {}); if (t.value === sent) { t.value = ''; window.api.captureClose(true); } else h.textContent = 'Added. Return to add this one too.'; }
    catch { h.textContent = "Couldn't add it. Try again."; } finally { saving = false; } }
};
window.addEventListener('blur', () => window.api.captureClose());
