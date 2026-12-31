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
// Later opens as a small floating window under the Later tab (same in every section), with a close button.
// It opens already filled (from the last Today data, which every sync refreshes) and quietly updates if anything
// changed — no empty window that fills in a moment later.
let laterCounts0 = {};
{ const gt0 = gatherToday; gatherToday = async (...a) => { const d = await gt0(...a); window.__lastGather = d; return d; }; }
function laterHTML(rows, counts) {
  return rows.length ? rows.map((it, i) => {
    const n = (counts[it.key] || {}).n || 1;
    return `<div class="lp-row" data-i="${i}"><div class="lp-t"><b>${esc(it.title)}</b><span>${esc(String(it.sub || '').slice(0, 110))}</span><small>${I.clock || ''}Back ${esc(laterWhen(it.until))}${n > 1 ? ` · put off ${n}×` : ''}</small></div>
      <div class="lp-acts"><button class="btn soft small" data-a="back">Bring Back Now</button>${it.done || it.doneHere ? `<button class="btn small" data-a="done">${it.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}</div></div>`; }).join('')
    : `<div class="lp-empty">${I.check}<b>Nothing put off here</b><span>Use Later on anything you want to come back to; it shows up here until its time.</span></div>`;
}
let laterSeq = 0;   // a newer press, another tab or another page cancels an opening that is still waiting for its data
async function showLater(sec, keepOpen) {
  const S = LATER_SECS[sec], tab = document.querySelector(`#${S.f} [data-f="later"]`);
  let pane = keepOpen && document.querySelector(`.later-pop[data-sec="${sec}"]`);
  const fill = (d, counts) => {
    const rows = (d.later || []).filter(S.pick), html = laterHTML(rows, counts), body = pane.querySelector('.lp-body');
    if (body.dataset.html === html) return; const first = !body.dataset.html; body.dataset.html = html;
    if (first) body.innerHTML = html; else { body.classList.add('swap'); setTimeout(() => { body.innerHTML = html; body.classList.remove('swap'); bind(rows); }, glide() === 'auto' ? 0 : 120); return; }
    bind(rows);
  };
  const bind = (rows) => pane.querySelectorAll('.lp-row').forEach((row) => {
    const it = rows[+row.dataset.i];
    row.querySelector('[data-a="back"]').onclick = async () => { await window.api.snooze(it.key, 0); toast('Back on your list'); paintLaterCounts(); refresh(); if (typeof refreshTodayBadge === 'function') refreshTodayBadge(); };
    const dn = row.querySelector('[data-a="done"]'); if (dn) dn.onclick = async () => {
      const r = await (it.done ? it.done() : window.api.snooze(it.key, DONE_HERE()));
      if (r === false || (r && r.error)) { toast("Couldn't mark that done. It's still on your list.", null, 'bad'); return; }
      toast(it.done ? 'Marked done' : 'Dismissed here. Still open in RxNT.'); paintLaterCounts(); refresh(); };
    row.querySelector('.lp-t').onclick = () => { const f = it.open || (it.action && it.action[1]); closeLater(sec); if (f) f(it); };
  });
  const fresh = () => Promise.all([gatherToday(loadToday.seq || 0).then((d) => d || { later: todayLater || [] }).catch(() => ({ later: [] })), window.api.laterCounts().catch(() => ({}))]);
  const refresh = async () => { const [d, c] = await fresh(); laterCounts0 = c; if (pane && pane.isConnected) fill(d, c); };
  if (!pane) {
    hideLater(); const my = laterSeq;
    // Nothing cached yet (first open after starting): wait for the data before showing the window at all.
    let d = window.__lastGather, c = laterCounts0; if (!d) { [d, c] = await fresh(); if (my !== laterSeq || !tab.classList.contains('on') || !tab.offsetWidth) return; }
    pane = document.createElement('div'); pane.className = 'later-pop'; pane.dataset.sec = sec;
    pane.innerHTML = `<div class="lp-head"><div><b>Waiting until later</b><span>Each comes back to To Do by itself at its time.</span></div><button class="lp-x" title="Close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div><div class="lp-body"></div>`;
    const place = () => { const r = tab.getBoundingClientRect(), w = Math.min(460, innerWidth - 24); pane.style.width = w + 'px'; pane.style.left = Math.max(12, Math.min(r.right - w, innerWidth - w - 12)) + 'px'; pane.style.top = (r.bottom + 10) + 'px'; pane.style.maxHeight = (innerHeight - r.bottom - 30) + 'px'; };
    place(); pane._place = place; pane.querySelector('.lp-x').onclick = () => closeLater(sec);
    fill(d, c); document.body.appendChild(pane);
  }
  refresh();
}
function hideLater() { laterSeq++; document.querySelectorAll('.later-pop').forEach((p) => { p.classList.add('closing'); setTimeout(() => p.remove(), 180); }); }
// Closing returns the tabs to what you were looking at before.
function closeLater(sec) { hideLater(); const f = $(LATER_SECS[sec].f); if (!f) return; const prev = f.dataset.prev || 'needs'; f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.f === prev)); }
addEventListener('resize', () => document.querySelectorAll('.later-pop').forEach((p) => p._place && p._place()));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const p = document.querySelector('.later-pop:not(.closing)'); if (p) closeLater(p.dataset.sec); } });
document.addEventListener('mousedown', (e) => { const p = document.querySelector('.later-pop:not(.closing)'); if (p && !p.contains(e.target) && !e.target.closest('[data-f="later"]')) closeLater(p.dataset.sec); }, true);
for (const [sec, S] of Object.entries(LATER_SECS)) {
  const f = $(S.f); if (!f) continue;
  // Capture first: "Later" is handled here (the section's own handler never sees it); any other tab closes it.
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-f]'); if (!b) return;
    if (b.dataset.f === 'later') { e.stopImmediatePropagation(); e.preventDefault(); if (document.querySelector(`.later-pop[data-sec="${sec}"]:not(.closing)`)) return;   /* already open: it stays, like any tab (Almas, Dec 31); ×, Esc, another tab or a press outside closes it */ const cur = f.querySelector('button.on'); f.dataset.prev = cur && cur.dataset.f !== 'later' ? cur.dataset.f : f.dataset.prev || 'needs'; f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); showLater(sec); return; }
    hideLater(); if (sec === 'rx') f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  }, true);
}
paintLaterCounts(); setInterval(paintLaterCounts, 60000);
// Opening a section always starts on its To Do tab (Almas, Dec 2), not on whatever tab was left open.
const TODO_TAB = { calls: 'ca-filter', texts: 'tx-filter', portal: 'pm-filter', faxes: 'fx-filter', emails: 'em-filter', rx: 'rx-filter' };
{ const go0 = go; go = function (v, ...a) { hideLater(); const was = typeof view !== 'undefined' ? view : ''; const r = go0(v, ...a); paintLaterCounts();
  if (v !== was && TODO_TAB[v]) { const b = document.querySelector(`#${TODO_TAB[v]} [data-f="needs"]`); if (b && !b.classList.contains('on')) b.click(); }
  return r; }; }
