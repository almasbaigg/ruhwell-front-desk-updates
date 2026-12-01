/* History: every recorded action (texts and emails sent, faxes filed and sorted, calls and texts marked done,
   schedule changes seen, patient and settings edits, sign-ins), newest first, with search, categories, a date
   range and export. Everything stays on this computer. */
let hiAll = [], hiCat = 'All', hiDays = 7, hiOpen = null;
const HI_CATS = ['All', 'Texts', 'Emails', 'Reviews', 'Faxes', 'Calls', 'Schedule', 'Patients', 'Tasks', 'Settings', 'Sign-ins', 'App', 'Sync'];
const HI_IC = { Texts: () => I.msg, Emails: () => I.mail, Reviews: () => I.msg, Faxes: () => I.fax || I.printer, Calls: () => I.phone, Schedule: () => I.cal, Patients: () => I.user || I.msg, Tasks: () => I.check, Settings: () => I.gear || I.bell, 'Sign-ins': () => I.lock, App: () => I.bell, Sync: () => I.bell };
async function loadHistory() {
  hiAll = await window.api.historyAll({ days: hiDays }).catch(() => []);
  renderHistory();
}
function hiMatches(x, q) {
  if (hiCat === 'All' ? x.cat === 'Sync' : x.cat !== hiCat) return false;   // routine syncs only under "Sync"
  if (!q) return true;
  const hay = `${x.title} ${x.who} ${Object.values(x.detail || {}).join(' ')}`.toLowerCase();
  const qd = q.replace(/\D/g, '');
  return q.split(/\s+/).every((w) => hay.includes(w)) || (qd.length >= 4 && hay.replace(/\D/g, '').includes(qd));
}
function renderHistory() {
  const q = $('hi-q').value.trim().toLowerCase();
  const counts = {}; for (const x of hiAll) counts[x.cat] = (counts[x.cat] || 0) + 1;
  $('hi-cats').innerHTML = HI_CATS.filter((c) => c === 'All' || counts[c]).map((c) => `<button class="cat-chip ${hiCat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}${c !== 'All' ? ` <b>${counts[c]}</b>` : ''}</button>`).join('');
  $('hi-cats').querySelectorAll('.cat-chip').forEach((b) => (b.onclick = () => { hiCat = b.dataset.c; renderHistory(); }));
  const rows = hiAll.filter((x) => hiMatches(x, q));
  hiRows = rows;
  let last = '';
  $('hi-list').innerHTML = rows.length ? rows.slice(0, 800).map((x, i) => {
    const d = new Date(x.at), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    const head = day !== last ? `<div class="hi-day">${esc(day)}</div>` : ''; last = day;
    const main = x.detail && (x.detail.to || x.detail.patient || x.detail.who_contact || x.detail.task || x.detail.settings || x.detail.templates || x.detail.document || x.detail.chart) || '';
    const det = Object.entries(x.detail || {}).filter(([, v]) => v !== '' && v != null);
    return `${head}<div class="hi-row ${x.ok ? '' : 'bad'} ${hiOpen === i ? 'open' : ''}" data-i="${i}">
      <span class="hi-ic c-${esc(x.cat.replace(/\W/g, ''))}">${(HI_IC[x.cat] || HI_IC.App)()}</span>
      <div class="hi-t"><b>${esc(x.title)}</b><span>${esc(String(main).slice(0, 120))}</span></div>
      <span class="hi-meta">${x.who ? `<em>${esc(x.who)}</em>` : ''}${esc(fmtTime(d))}</span>
      ${hiOpen === i ? `<dl class="hi-det">${det.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl>` : ''}
    </div>`; }).join('') : `<div class="empty-state"><b>Nothing here</b><span>${q ? 'No actions match that search.' : 'Nothing recorded in this period yet.'}</span></div>`;
  $('hi-list').querySelectorAll('.hi-row').forEach((el) => (el.onclick = () => { const i = +el.dataset.i; hiOpen = hiOpen === i ? null : i; renderHistory(); }));
}
let hiRows = [];
$('hi-q').oninput = () => { hiOpen = null; renderHistory(); };
document.querySelectorAll('#hi-days button').forEach((b) => (b.onclick = () => { hiDays = +b.dataset.d; document.querySelectorAll('#hi-days button').forEach((x) => x.classList.toggle('on', x === b)); hiOpen = null; loadHistory(); }));
$('hi-export').onclick = async () => { const r = await window.api.historyExport(hiRows); if (r && r.ok) toast('Exported ' + hiRows.length + ' entries'); };
