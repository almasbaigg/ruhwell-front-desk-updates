/* Activity Log: everything done in the app (texts and emails sent, faxes filed, calls and texts handled, schedule
   changes, patient and settings edits, sign-ins), newest first, with search, a few categories, a date range and
   export. Things the app does on its own (syncs, automatic sign-ins, read receipts) are hidden unless "Show app
   activity" is on. Repeats in a row are grouped. Everything stays on this computer. */
let hiAll = [], hiCat = 'All', hiDays = 7, hiOpen = null, hiSys = false;
const HI_GROUP = { Texts: 'Texts & Calls', Calls: 'Texts & Calls', Reviews: 'Texts & Calls', Emails: 'Emails', Faxes: 'Faxes', Schedule: 'Schedule', Patients: 'Patients & Tasks', Tasks: 'Patients & Tasks', Settings: 'Settings & Sign-ins', 'Sign-ins': 'Settings & Sign-ins' };
const HI_CATS = ['All', 'Texts & Calls', 'Emails', 'Faxes', 'Schedule', 'Patients & Tasks', 'Settings & Sign-ins', 'App'];
const hiGroupOf = (x) => (x.sys ? 'App' : HI_GROUP[x.cat] || 'App');
const HI_IC = { Texts: () => pic('texts'), Emails: () => pic('emails'), Reviews: () => pic('review'), Faxes: () => pic('faxes'), Calls: () => pic('calls'), Schedule: () => pic('schedule'), Patients: () => pic('person'), Tasks: () => I.check, Settings: () => I.gear || I.bell, 'Sign-ins': () => I.lock, App: () => I.bell, Sync: () => I.bell };
const HI_KEY = { to: 'To', number: 'Number', message: 'Message', error: 'Problem', patient: 'Patient', visit: 'Visit', reason: 'Reason', part: 'What', manual: 'How', waiting: 'Status', fax: 'Fax', from_number: 'From', pages: 'Pages', chart: 'Chart', title: 'Title', description: 'Description', task: 'Task', settings: 'Changed', templates: 'Templates', document: 'Document', rows: 'Rows' };
async function loadHistory() {
  hiAll = await window.api.historyAll({ days: hiDays }).catch(() => []);
  renderHistory();
}
function hiMatches(x, q) {
  const g = hiGroupOf(x);
  if ((g === 'App') !== hiSys) return false;   // People or App, one at a time
  if (hiCat !== 'All' && g !== hiCat) return false;
  if (!q) return true;
  const hay = `${x.title} ${x.who} ${Object.values(x.detail || {}).join(' ')}`.toLowerCase();
  const qd = q.replace(/\D/g, '');
  // Digits match inside one field (a phone fragment never matches pieces of two different fields).
  return q.split(/\s+/).every((w) => hay.includes(w)) || (qd.length >= 4 && [x.title, ...Object.values(x.detail || {})].some((v) => String(v).replace(/\D/g, '').includes(qd)));
}
// Same action by the same person, one after another on the same day → one line ("× 12").
function hiGroupRows(rows) {
  const out = [];
  for (const x of rows) {
    const last = out[out.length - 1], day = new Date(x.at).toDateString();
    const main = hiMain(x);
    if (last && last.title === x.title && last.who === x.who && last.day === day && last.ok === x.ok && (!main || last.main === main || x.sys)) { last.items.push(x); continue; }
    out.push({ title: x.title, who: x.who, day, ok: x.ok, main, cat: x.cat, sys: x.sys, items: [x] });
  }
  return out;
}
const hiMain = (x) => { const d = x.detail || {}; return String(d.to || d.patient || d.who_contact || d.task || d.settings || d.templates || d.document || d.chart || d.title || '').slice(0, 120); };
const hiVal = (v) => { const s = String(v); if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s)) { const d = new Date(s); if (!isNaN(d)) return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + fmtTime(d); } return s; };
const hiDet = (x) => Object.entries(x.detail || {}).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<dt>${esc(HI_KEY[k] || k.replace(/_/g, ' '))}</dt><dd>${esc(hiVal(v))}</dd>`).join('');
function renderHistory() {
  const q = $('hi-q').value.trim().toLowerCase();
  const counts = {}; for (const x of hiAll) { const g = hiGroupOf(x); counts[g] = (counts[g] || 0) + 1; }
  $('hi-cats').innerHTML = (hiSys ? ['All'] : HI_CATS.filter((c) => c === 'All' || (counts[c] && c !== 'App'))).map((c) => `<button class="cat-chip ${hiCat === c ? 'on' : ''}" data-c="${esc(c)}">${c === 'All' ? '' : `<span class="hc-ic">${(HI_IC[{ 'Texts & Calls': 'Texts', 'Patients & Tasks': 'Tasks', 'Settings & Sign-ins': 'Sign-ins' }[c] || c] || HI_IC.App)()}</span>`}${esc(c)}${c !== 'All' ? ` <b>${counts[c]}</b>` : ''}</button>`).join('');
  $('hi-cats').querySelectorAll('.cat-chip').forEach((b) => (b.onclick = () => { hiCat = b.dataset.c; hiOpen = null; renderHistory(); }));
  const rows = hiAll.filter((x) => hiMatches(x, q));
  hiRows = rows;
  const groups = hiGroupRows(rows);
  let last = '';
  const dayName = (d) => { const t = new Date(); const y = new Date(Date.now() - 864e5); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }); };
  const perDay = {}; for (const g of groups) { const k = dayName(new Date(g.items[0].at)); perDay[k] = (perDay[k] || 0) + g.items.length; }
  $('hi-list').innerHTML = groups.length ? groups.slice(0, 600).map((g, i) => {
    const d = new Date(g.items[0].at), d2 = new Date(g.items[g.items.length - 1].at);
    const day = dayName(d);
    const head = day !== last ? `<div class="hi-day">${esc(day)}<span>${perDay[day]} ${perDay[day] === 1 ? 'action' : 'actions'}</span></div>` : ''; last = day;
    const why = !g.ok ? String(((g.items[0].detail || {}).error) || '').slice(0, 90) : '';
    const res = g.ok ? `<span class="hi-res ok">${I.check}Done</span>` : `<span class="hi-res bad" title="${esc(why)}"><svg viewBox="0 0 24 24"><path d="M12 7v6M12 16.5v.5"/></svg>${why ? esc(why) : "Didn't work"}</span>`;
    const who = g.who ? `<span class="hi-who" title="${esc(g.who)}"><i>${esc(g.who.trim().slice(0, 1).toUpperCase())}</i>${esc(g.who)}</span>` : '';
    const n = g.items.length, open = hiOpen === i;
    const time = fmtTime(d);   // the latest; each time is listed when the group is opened
    const det = !open ? '' : n === 1 ? `<dl class="hi-det">${hiDet(g.items[0]) || '<dd class="muted">No more details.</dd>'}</dl>`
      : `<div class="hi-sub">${g.items.map((x) => `<div><span>${esc(fmtTime(new Date(x.at)))}</span><dl class="hi-det">${hiDet(x) || '<dd class="muted">No more details.</dd>'}</dl></div>`).join('')}</div>`;
    return `${head}<div class="hi-row ${g.ok ? '' : 'bad'} ${g.sys ? 'sys' : ''} ${open ? 'open' : ''}" data-i="${i}">
      <span class="hi-time">${esc(time)}</span>
      <span class="hi-ic c-${esc(g.cat.replace(/\W/g, ''))}">${(HI_IC[g.cat] || HI_IC.App)()}</span>
      <div class="hi-t"><b>${esc(g.title)}${n > 1 ? ` <em class="hi-n">× ${n}</em>` : ''}</b>${g.main ? `<span>${esc(g.main)}</span>` : ''}</div>
      <span class="hi-end">${who}${res}</span>
      ${det}
    </div>`; }).join('') : `<div class="empty-state">${emptyArt('none')}<b>Nothing here</b><span>${q ? 'No actions match that search.' : 'Nothing recorded in this period yet.'}</span></div>`;
  $('hi-list').querySelectorAll('.hi-row').forEach((el) => (el.onclick = (e) => { if (e.target.closest('.hi-det, .hi-sub')) return; const i = +el.dataset.i; hiOpen = hiOpen === i ? null : i; renderHistory(); }));
}
let hiRows = [];
$('hi-q').oninput = () => { hiOpen = null; renderHistory(); };
document.querySelectorAll('#hi-who button').forEach((b) => (b.onclick = () => { hiSys = b.dataset.w === 'app'; hiCat = 'All'; hiOpen = null; document.querySelectorAll('#hi-who button').forEach((x) => x.classList.toggle('on', x === b)); renderHistory(); }));
document.querySelectorAll('#hi-days button').forEach((b) => (b.onclick = () => { hiDays = +b.dataset.d; hiCat = 'All'; document.querySelectorAll('#hi-days button').forEach((x) => x.classList.toggle('on', x === b)); hiOpen = null; loadHistory(); }));
$('hi-export').onclick = async () => { const r = await window.api.historyExport(hiRows); if (r && r.ok) toast('Exported ' + hiRows.length + ' entries'); };
