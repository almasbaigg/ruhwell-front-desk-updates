/* ---------- Later tab in every section (Almas, Dec 2) ----------
   Next to To Do / All: what was put off in this section, when it comes back, how many times it was put off,
   with Bring Back Now and Done. It sits over the list (the section keeps its own list underneath), so the
   section's refreshes never mix with it. Today keeps its "N waiting until later" line. */
const LATER_SECS = {
  calls: { f: 'ca-filter', pick: (i) => i.lane === 'calls', host: '#view-calls .list-pane' },
  texts: { f: 'tx-filter', pick: (i) => i.lane === 'texts' && i.chan !== 'portal', host: '#view-texts .list-pane' },
  portal: { f: 'pm-filter', pick: (i) => i.chan === 'portal', host: '#view-portal .list-pane' },
  faxes: { f: 'fx-filter', pick: (i) => i.lane === 'faxes', host: '#view-faxes .list-pane' },
  emails: { f: 'em-filter', pick: (i) => i.lane === 'emails', host: '#view-emails .list-pane' },
  rx: { f: 'rx-filter', pick: (i) => i.lane === 'rxnt', host: '#view-rx' },
};
const LATER_PREFIX = { calls: ['c:'], texts: ['t:'], portal: ['p:'], faxes: ['fx:', 'ref:'], emails: ['em:'], rx: ['rx:', 'flag:', 'todo:'] };
const laterWhen = (t) => { const d = new Date(t), today = new Date().toDateString(), tom = new Date(Date.now() + 864e5).toDateString();
  return d.toDateString() === today ? fmtTime(d) : d.toDateString() === tom ? 'tomorrow ' + fmtTime(d) : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + fmtTime(d); };
// The count on each Later tab (cheap: only the snooze list).
async function paintLaterCounts() {
  const sn = await window.api.snoozes().catch(() => ({})), soon = Date.now() + 365 * 864e5;
  for (const [sec, S] of Object.entries(LATER_SECS)) {
    const n = Object.entries(sn).filter(([k, t]) => t < soon && LATER_PREFIX[sec].some((p) => k.startsWith(p))).length;
    const b = document.querySelector(`#${S.f} [data-f="later"]`); if (!b) continue;
    b.querySelector('i').textContent = n || ''; b.classList.toggle('has', n > 0);
  }
}
async function showLater(sec) {
  const S = LATER_SECS[sec], host = document.querySelector(S.host); if (!host) return;
  let pane = host.querySelector(':scope > .later-pane');
  if (!pane) { pane = document.createElement('div'); pane.className = 'later-pane'; host.appendChild(pane); host.classList.add('has-later'); }
  pane.innerHTML = '<div class="lp-load"><span class="spin"></span>Loading…</div>';
  const [d, counts] = await Promise.all([gatherToday().catch(() => ({ later: [] })), window.api.laterCounts().catch(() => ({}))]);
  if (!pane.isConnected) return;
  const rows = (d.later || []).filter(S.pick);
  pane.innerHTML = `<div class="lp-head"><b>Waiting until later</b><span>Each comes back to To Do by itself at its time.</span></div>` + (rows.length ? rows.map((it, i) => {
    const n = (counts[it.key] || {}).n || 1;
    return `<div class="lp-row" data-i="${i}"><div class="lp-t"><b>${esc(it.title)}</b><span>${esc(String(it.sub || '').slice(0, 110))}</span><small>${I.clock || ''}Back ${esc(laterWhen(it.until))}${n > 1 ? ` · put off ${n}×` : ''}</small></div>
      <div class="lp-acts"><button class="btn soft small" data-a="back">Bring Back Now</button>${it.done || it.doneHere ? `<button class="btn small" data-a="done">${it.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}</div></div>`; }).join('')
    : `<div class="lp-empty">${I.check}<b>Nothing put off here</b><span>Use Later on anything you want to come back to; it shows up here until its time.</span></div>`);
  pane.querySelectorAll('.lp-row').forEach((row) => {
    const it = rows[+row.dataset.i];
    row.querySelector('[data-a="back"]').onclick = async () => { await window.api.snooze(it.key, 0); toast('Back on your list'); paintLaterCounts(); showLater(sec); if (typeof refreshTodayBadge === 'function') refreshTodayBadge(); };
    const dn = row.querySelector('[data-a="done"]'); if (dn) dn.onclick = async () => {
      const r = await (it.done ? it.done() : window.api.snooze(it.key, DONE_HERE()));
      if (r === false || (r && r.error)) { toast("Couldn't mark that done. It's still on your list.", null, 'bad'); return; }
      toast(it.done ? 'Marked done' : 'Dismissed here. Still open in RxNT.'); paintLaterCounts(); showLater(sec); };
    row.querySelector('.lp-t').onclick = () => { const f = it.open || (it.action && it.action[1]); if (f) f(it); };
  });
}
function hideLater(sec) { const host = document.querySelector(LATER_SECS[sec].host); const p = host && host.querySelector(':scope > .later-pane'); if (p) p.remove(); if (host) host.classList.remove('has-later'); }
for (const [sec, S] of Object.entries(LATER_SECS)) {
  const f = $(S.f); if (!f) continue;
  // Capture first: "Later" is handled here (the section's own handler never sees it); any other tab closes it.
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-f]'); if (!b) return;
    if (b.dataset.f === 'later') { e.stopImmediatePropagation(); e.preventDefault(); f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); showLater(sec); return; }
    hideLater(sec); if (sec === 'rx') f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  }, true);
}
paintLaterCounts(); setInterval(paintLaterCounts, 60000);
{ const go0 = go; go = function (v, ...a) { const r = go0(v, ...a); paintLaterCounts(); return r; }; }
