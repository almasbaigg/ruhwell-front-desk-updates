// Today screen, part 2 of 3: Next up, the lanes, focus meter, caught up, Later. The three today-*.js files load in order and share one scope (split from today.js in 3.9.4, no change).
/* ---------- Today: Next up, the five lanes, focus meter, all caught up ---------- */
// Lanes always in this order. Counts here are the sidebar badges too (one source, so they never disagree).
// Lanes open their section on To Do (whatever filter was left on), and an item opens that exact item.
const FILTER_OF = { calls: 'ca-filter', texts: 'tx-filter', emails: 'em-filter', faxes: 'fx-filter', portal: 'pm-filter' };
function goTodo(v) { go(v); const f = FILTER_OF[v]; if (!f) return; const b = document.querySelector(`#${f} [data-f="needs"]`); if (b && !b.classList.contains('on')) setTimeout(() => b.click(), 30); }
function focusCall(phone) { goTodo('calls'); let n = 0; const t = setInterval(() => { const r = document.querySelector(`#view-calls .call-row[data-phone="${phone}"]`); if (r || ++n > 20) { clearInterval(t); if (r) { r.scrollIntoView({ block: 'center', behavior: glide() }); r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); } } }, 150); }
// Same order as the sidebar (Almas, Dec 2): Calls, Messages (Texts | Patient Portal), Faxes, Emails, RxNT Tasks.
const LANES_ALL = [
  { k: 'calls', name: 'Calls', ic: () => I.phone, view: 'calls' },
  { k: 'texts', name: 'Texts', ic: () => I.msg, view: 'texts' },
  { k: 'faxes', name: 'Faxes', ic: () => FAX_IC, view: 'faxes' },
  { k: 'emails', name: 'Emails', ic: () => I.mail, view: 'emails' },
  { k: 'rxnt', name: 'RxNT Tasks', ic: () => I.pill, view: 'rx' },
];
// Top row = the inbox (what came in). RxNT Tasks is our own work, so it sits in the bottom row with Patients Today.
const LANES = LANES_ALL.filter((L) => L.k !== 'rxnt');
let msgTab = null, lnSwPrev = null;   // Messages lane: 'text' or 'portal' (null = whichever has the longest wait)
// Texts and Portal are counted apart everywhere (Almas, Dec 31).
function laneBadges(c) { for (const L of LANES_ALL) navBadge(LANE_BADGE[L.k], L.k === 'texts' ? c.textsOnly : c[L.k]); navBadge('nb-portal', c.portal); msgCounts.texts = c.textsOnly; msgCounts.portal = c.portal; }
const LANE_BADGE = { calls: 'nb-calls', texts: 'nb-texts', faxes: 'nb-faxes', rxnt: 'nb-rx', emails: 'nb-emails' };
// Rough minutes each kind of item takes, for "about 15 min to catch up" (rounded so it feels doable).
const MINS = { unsure: 1, call: 3, text: 2, email: 3, fax: 1.5, rx: 2, portal: 2, change: 2, batch: 3, fix: 2 };
let laneForce = false, laneCounts = null, todayLater = [], laneHold = null, lanePending = null, laneGen = 0;
function laneCountsFrom(d) {
  const by = {}; for (const L of LANES_ALL) by[L.k] = d.items.filter((i) => i.lane === L.k && !i.info).length;   // info lines (spam count, other emails) never count
  // Emails: everything in the inbox (not only the newest few shown), less what's on Later.
  const G = (d.st || {}).gmail || {};
  if (G.connected && G.todo != null) by.emails = Math.max(by.emails, G.todo - d.later.filter((i) => i.lane === 'emails').length);
  by.portal = d.items.filter((i) => i.chan === 'portal' && !i.info).length; by.textsOnly = (by.texts || 0) - by.portal;
  return by;
}
function paintToday(d, doneN) {
  const counts = laneCountsFrom(d); laneCounts = { at: Date.now(), ...counts };
  laneBadges(counts);
  const dayItems = d.items.filter((i) => i.lane === 'day');   // fixes count only as tags on the visit (not in the totals)
  const older = d.items.filter((i) => i.old && i.lane !== 'day').length;   // over a week old: shown quietly, not in "things left" (3.12.1)
  const total = Math.max(0, LANES_ALL.reduce((n, L) => n + counts[L.k], 0) - older) + dayItems.filter((i) => i.sec !== 'fix').length;
  d.older = older;
  navBadge('nb-today', total);
  paintFocus(d, counts, total, doneN);
  // Lanes repaint only when the mouse isn't over them (nothing moves under your cursor); a waiting repaint runs on leave.
  const lanesEl = $('today-lanes');
  try { paintRxPanel(d, counts); } catch (e) { console.error(e); }
  // Every paint has a number; a held paint runs only if nothing newer was drawn meanwhile (a done item never comes back).
  const gen = ++laneGen;
  if (lanesEl.matches(':hover') && lanesEl.dataset.ready && !laneForce) { lanePending = () => { if (gen === laneGen) paintLanes(d, counts); }; clearTimeout(laneHold); laneHold = setTimeout(() => { if (lanePending) { const f = lanePending; lanePending = null; f(); } }, 20000); }
  else { lanePending = null; clearTimeout(laneHold); paintLanes(d, counts); }
  laneForce = false;
  paintNext(d);
  paintLaterLine();
  paintDay(d, dayItems);
  lookToday(d, counts);
}
lanesHoverInit();
function lanesHoverInit() { const el = $('today-lanes'); if (el) el.addEventListener('mouseleave', () => { if (lanePending) { const f = lanePending; lanePending = null; clearTimeout(laneHold); setTimeout(f, 250); } }); }

// Focus meter: done today out of done + left, and how long the rest should take.
function paintFocus(d, counts, total, doneN) {
  const el = $('today-focus'); el.classList.remove('hidden');
  const mins = d.items.reduce((m, i) => m + (MINS[i.kind] || 2), 0) + Math.max(0, counts.emails - d.items.filter((i) => i.lane === 'emails').length) * MINS.email;
  const done = doneN || 0, all = done + total, pct = all ? done / all : 1;
  const C = 2 * Math.PI * 18; $('fm-fg').style.strokeDasharray = `${C}`; $('fm-fg').style.strokeDashoffset = `${C * (1 - pct)}`;
  $('fm-n').textContent = all ? `${done}/${all}` : '✓';
  // Never "All caught up" while a source is out of date or still being checked (same words as the lanes).
  const stl = staleSources(todaySync), chk = Object.values((todaySync || {}).accounts || {}).some((a) => a && ['checking', 'retrying'].includes(a.state));
  $('fm-left').textContent = total ? `${total} thing${total > 1 ? 's' : ''} left` : stl.length ? `${stl.map((x) => x.name).join(', ')} not updated` : chk ? 'Checking…' : 'All caught up';
  const putOff = d.items.filter((i) => (i.laterN || 0) >= 2).length;
  if (putOff) $('fm-left').textContent += ` · ${putOff} put off twice`;
  if (d.older) $('fm-left').textContent += ` · ${d.older} older`;
  const td = ((d.range[ymd()] || {}).items || []).filter((v) => category(v) !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const nextV = td.find((v) => new Date(v.start) > Date.now());
  // Time before the next visit (3.10): how many of the next things in line fit, using the same rough minutes as above.
  // Urgent ones stay first; the order is Today's own, so nothing reshuffles.
  let fitN = 0;
  if (nextV) { const gap = (new Date(nextV.start) - Date.now()) / 60000 - 2;
    if (gap >= 3 && gap <= 60) { let t = 0; for (const i of d.items.filter((x) => x.lane !== 'day' && !x.info && !x.old)) { t += MINS[i.kind] || 2; if (t > gap) break; fitN++; } } }
  // The next visit is already on the sidebar card and in Visits: here only how long the work takes (3.12.1).
  const workMin = Math.round(d.items.filter((i) => !i.old && !i.info && i.lane !== 'day').reduce((m, i) => m + (MINS[i.kind] || 2), 0));
  const workTxt = workMin < 60 ? `${Math.max(5, Math.round(workMin / 5) * 5)} min` : `${Math.round(workMin / 30) / 2} h`;
  $('fm-sub').textContent = total ? `about ${workTxt} of work${fitN ? ` · ${fitN} quick one${fitN > 1 ? 's' : ''} fit${fitN > 1 ? '' : 's'} before the next visit` : ''}`
    : td.length ? `${td.length} visit${td.length > 1 ? 's' : ''} today` : 'No visits today';
  // Click: what the "things left" are, by section; each line opens that section's To Do.
  el.title = 'What\'s left';
  el.onclick = (e) => { e.stopPropagation(); const P = $('popover'), r = el.getBoundingClientRect();
    // New and over-a-week-old are two numbers, the same two the line above says (3.16). Warm only when something in it is late.
    const old = (f) => d.items.filter((i) => i.old && !i.info && f(i)).length, late = (f) => d.items.some((i) => !i.old && !i.info && i.urg === 'red' && f(i)), lane = (k) => (i) => i.lane === k, isP = (i) => i.chan === 'portal';
    const rows = [['Calls', counts.calls, 'calls', lane('calls')], ['Texts', counts.textsOnly, 'texts', (i) => i.lane === 'texts' && !isP(i)], ['Portal', counts.portal, 'portal', isP], ['Faxes', counts.faxes, 'faxes', lane('faxes')], ['Emails', counts.emails, 'emails', lane('emails')], ['RxNT Tasks', counts.rxnt, 'rx', lane('rxnt')], ['Schedule changes', d.items.filter((i) => i.lane === 'day' && i.sec !== 'fix').length, 'visits', () => false]].filter(([, n]) => n).map(([l, n, v, f]) => { const o = Math.min(n, old(f)); return [l, n - o, o, v, late(f)]; });
    P.innerHTML = `<div class="menu left-menu"><div class="menu-title">Left today</div>${rows.map(([l, n, o, v, hot]) => `<button data-v="${v}"><span>${l}</span>${n ? `<b class="${hot ? 'hot' : ''}">${n}</b>` : ''}${o ? `<small>${n ? '· ' : ''}${o} older</small>` : ''}</button>`).join('') || '<p class="muted small" style="padding:8px 10px">Nothing left.</p>'}</div>`;
    P.style.width = '240px'; P.style.left = `${Math.min(r.left, innerWidth - 252)}px`; P.style.top = `${r.bottom + 6}px`; P.classList.remove('hidden');
    P.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { hidePopover(); P.style.width = ''; goTodo(b.dataset.v); })); };
}

// Next up: the single most urgent thing, with its channel shown by the icon (message, phone, envelope, fax).
const ACT_IC = { msg: () => I.msg, phone: () => I.phone, mail: () => I.mail, fax: () => FAX_IC, link: () => I.ext || '' };
let nextPick = null;   // one of the "Then" rows was clicked: it moves up. It never does the action by itself.
// Which drawing stands for a thing to do: where it came from, or what kind of task it is.
const itemPic = (i) => pic(i.voicemail ? 'voicemail' : i.kind === 'call' ? 'calls' : i.chan === 'portal' ? 'portal' : /^note:/.test(i.key || '') ? 'sign' : /^todo:(unposted|unbilled|bill|pay)/i.test(i.key || '') || /payment/i.test(i.tag || '') ? 'billing' : { calls: 'calls', texts: 'texts', faxes: 'faxes', emails: 'emails', rxnt: 'rxnt', day: 'schedule' }[i.lane] || 'checklist');
function paintNext(d) {
  const el = $('today-next'), waiting = d.items.filter((i) => i.lane !== 'day' && !i.info), top = waiting.find((i) => nextPick && i.key === nextPick) || waiting[0] || null;
  const then = waiting.filter((i) => i !== top && i.key).slice(0, Math.max(3, Math.min(16, Math.floor((innerHeight - 560) / 36))));
  if (!top) { el.innerHTML = ''; el.dataset.sig = ''; el.dataset.top = ''; return; }
  const quick = MINS[top.kind] && MINS[top.kind] <= 2 ? 'about 2 min' : '';
  const waited = top.at && !top.noAge && hoursSince(top.at) >= 2 ? `waiting ${waitLabel(top.at)}` : '';
  const sig = [top.key, top.title, top.sub, waited || quick, !!top.action, !!top.done, !!top.doneHere, ...then.map((i) => i.key + i.title + waitLabel(i.at))].join('|');
  if (el.dataset.sig === sig && el.firstElementChild) return; el.dataset.sig = sig; const fresh = el.dataset.top !== top.key; el.dataset.top = top.key || '';   // it moves in only when it's a different task, not when a waiting time changes
  el.innerHTML = `<div class="next-strip u-${top.urg}${fresh ? ' moves-in' : ''}"><span class="ns-tag">${itemPic(top)}Next up</span><span class="ns-ic">${top.icon || ''}</span><div class="ns-w"><div class="ns-top"><b>${esc(top.title)}</b>${quick || waited ? `<em>${esc(waited || quick)}</em>` : ''}</div><span>${esc(nextSub(top.sub, waited))}</span></div>${then.length ? `<div class="ns-then">${then.map((i) => `<button type="button" data-n="${esc(i.key)}">${itemPic(i)}<span>${esc(i.title)}</span><em>${i.at && !i.noAge ? esc(waitLabel(i.at)) : ''}</em></button>`).join('')}</div>` : ''}
    <div class="ns-acts">${top.action ? `<button class="btn primary act">${(ACT_IC[top.action[2]] || (() => ''))()}${esc(top.action[0])}</button>` : ''}${top.key && !top.unsure ? `<button class="btn soft later">${I.clock || ''}Later</button>` : ''}${top.done || top.doneHere ? `<button class="btn soft done">${I.check}${top.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}</div></div>`;
  el.querySelectorAll('.ns-then button').forEach((b) => (b.onclick = () => { nextPick = b.dataset.n; paintNext(d); }));
  if (top.action) el.querySelector('.act').onclick = top.action[1];
  if (top.key && !top.unsure) el.querySelector('.later').onclick = (e) => laterMenu(e.currentTarget, top);
  if (top.done || top.doneHere) el.querySelector('.done').onclick = (e) => markTodayDone(top, e.currentTarget, el.firstElementChild);
}

// The lanes: fixed order; an empty lane becomes a slim "✓ clear" chip in its place; each shows up to 5 items
// (full names, two-line previews) and "See all N" opens the section. Everything clear → "All caught up".
function paintLanes(d, counts) {
  const el = $('today-lanes'), stale = staleSources(todaySync), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const first = !el.dataset.ready; el.dataset.ready = '1';
  const busy = LANES.filter((L) => counts[L.k] > 0);
  const checking = Object.entries((todaySync || {}).accounts || {}).filter(([, a]) => a && ['checking', 'retrying'].includes(a.state)).length;
  if (!busy.length) {
    el.className = 'lanes all-clear-mode';
    if (stale.length || checking) { el.innerHTML = `<div class="caught partial"><div class="cu-ic">${I.clock || I.bell}</div><div class="cu-t"><b>Nothing waiting so far</b><p>${stale.length ? `Couldn't check ${esc(stale.map((x) => x.name).join(', '))} yet. The app keeps trying.` : 'Still checking a few places.'}</p></div></div>`; return; }
    paintCaughtUp(el, d, laneGen);
    return;
  }
  el.className = 'lanes';
  const prevKeys = new Set([...el.querySelectorAll('.ln-item')].map((x) => x.dataset.key));
  const html = groupChips(LANES.map((L, li) => {
    const n = counts[L.k];
    // "Clear" only when that service was actually read; otherwise say it couldn't be checked (3.9.7).
    if (!n) { const acc = ((todaySync || {}).accounts || {})[{ calls: 'ringrx', texts: 'ringrx', faxes: 'doximity', emails: 'gmail', rxnt: 'rxnt' }[L.k]];
      const unsure = acc && !['ok', 'off'].includes(acc.state);
      return `<button class="lane-chip lc-${L.k}${unsure ? ' unsure' : ''}" data-view="${L.view}"><span class="lc-ic">${unsure ? (I.clock || I.bell) : I.check}</span>${esc(L.name)} ${unsure ? 'not checked' : 'clear'}</button>`; }
    let all = d.items.filter((i) => i.lane === L.k), sw = '', view = L.view;
    // Messages: texts and portal messages never mixed; a switch shows one kind (opens on the longest wait).
    if (L.k === 'texts') { const tx = all.filter((i) => i.chan !== 'portal'), pm = all.filter((i) => i.chan === 'portal');
      const oldest = (a) => Math.min(...a.filter((i) => !i.info).map((i) => +new Date(i.at || Date.now())), Infinity);
      const tab = msgTab || (pm.length && (!tx.length || oldest(pm) < oldest(tx)) ? 'portal' : 'text');
      all = tab === 'portal' ? pm : tx; view = tab === 'portal' ? 'portal' : 'texts';
      sw = `<div class="ln-switch" role="tablist" data-on="${lnSwPrev || tab}" data-to="${tab}"><button data-tab="text" class="${tab === 'text' ? 'on' : ''}">Texts <i>${tx.filter((i) => !i.info).length}</i></button><button data-tab="portal" class="${tab === 'portal' ? 'on' : ''}">Portal <i>${pm.length}</i></button></div>`; }
    // Next Up isn't repeated in its own box; the same thing twice (same name and line) shows once with ×2 (3.12.1).
    const topKey = (d.items.find((i) => i.lane !== 'day' && !i.info) || {}).key;
    const list = mergeDups(all.filter((i) => !topKey || i.key !== topKey).sort((a, b) => (a.info ? 1 : 0) - (b.info ? 1 : 0))).slice(0, 10);
    const emptyTab = L.k === 'texts' && !list.length ? `<div class="ln-empty">${I.check}<span>${view === 'portal' ? 'No portal messages waiting' : 'No texts waiting'}</span></div>` : '';   // trimmed to what fits after drawing (fitLanes)
    const shown = all.filter((i) => !i.info).length;
    return `<section class="lane ln-${L.k}" style="--i:${li}"><button class="ln-head" data-view="${view}"><span class="ln-ic">${L.ic()}</span><b>${esc(L.name)}</b><em>${n}</em></button>${sw}
      <div class="ln-items">${emptyTab}${list.map((it) => laneItemHTML(it, prevKeys)).join('')}</div>
      <button class="ln-more" data-view="${view}" data-n="${shown}">View all ${shown} →</button></section>`;
  }));
  morphLanes(el, html);
  // Something marked done in the last 2 minutes that's on screen again: the screen and the real state disagree.
  for (const [k, at] of recentlyDone) { if (Date.now() - at > 120000) { recentlyDone.delete(k); continue; } if (el.querySelector(`.ln-item[data-key="${CSS.escape(k)}"]`)) { recentlyDone.delete(k); uiMismatch('today', 'done item shown again'); } }
  requestAnimationFrame(fitLanes);
  if (first && !reduce) el.classList.add('enter');
  el.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => goTodo(b.dataset.view)));
  el.querySelectorAll('.ln-switch [data-tab]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); if (b.classList.contains('on')) return; msgTab = b.dataset.tab; laneForce = true; paintLanes(d, counts);
    const items = el.querySelector('.ln-texts .ln-items, [data-lane="texts"] .ln-items'); if (items) { items.classList.remove('swap-in'); void items.offsetWidth; items.classList.add('swap-in'); } }));
  // The thumb starts where it was and slides to the chosen tab (same motion as every other switch).
  el.querySelectorAll('.ln-switch[data-to]').forEach((w) => { lnSwPrev = w.dataset.to; if (w.dataset.on !== w.dataset.to) requestAnimationFrame(() => requestAnimationFrame(() => { w.dataset.on = w.dataset.to; })); });
  bindLaneItems(el, d);
}

// Refresh in place: cards that didn't change stay the same elements (so a card under the mouse keeps its hover
// and its open preview); only changed or new ones are swapped in. A different set of lanes redraws as before.
function morphLanes(el, html) {
  // Keyboard focus survives a refresh (3.9.8): the focused card (by its key) gets focus back after the repaint.
  const fk = document.activeElement && el.contains(document.activeElement) ? (document.activeElement.closest('.ln-item') || {}).dataset?.key : null;
  try { morphLanesNow(el, html); } finally { if (fk && !el.contains(document.activeElement)) { const t = [...el.querySelectorAll('.ln-item')].find((x) => x.dataset.key === fk); if (t) t.focus({ preventScroll: true }); } }
}
function morphLanesNow(el, html) {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const sig = (root) => [...root.children].map((c) => c.className.replace(/\s+(enter|swap-in)\b/g, '')).join('|');
  if (!el.children.length || sig(el) !== sig(tpl.content)) { el.innerHTML = html; return; }
  const clean = (n) => { const c = n.cloneNode(true); c.classList.remove('new', 'beat2'); c.removeAttribute('data-hb'); c.removeAttribute('style'); return c.outerHTML; };
  [...tpl.content.children].forEach((nu, i) => {
    const old = el.children[i];
    if (!nu.classList.contains('lane') || old.children.length !== nu.children.length) { if (old.outerHTML !== nu.outerHTML) old.replaceWith(nu); return; }
    // Everything but the cards: head, switch and "View all" are small, so they're replaced only if different.
    [...nu.children].forEach((part, j) => { if (part.classList.contains('ln-items')) return; const o = old.children[j]; if (o && o.outerHTML !== part.outerHTML) o.replaceWith(part); });
    const oi = old.querySelector('.ln-items'), ni = nu.querySelector('.ln-items'); if (!oi || !ni) return;
    const byKey = new Map([...oi.children].filter((c) => c.dataset.key).map((c) => [c.dataset.key, c]));
    const next = [...ni.children].map((c) => { const o = c.dataset.key && byKey.get(c.dataset.key); return o && clean(o) === clean(c) ? o : c; });
    if (next.length !== oi.children.length || next.some((c, k) => c !== oi.children[k])) oi.replaceChildren(...next);
  });
}
// One card look for every lane (and the RxNT Tasks panel): name, one tag, how long it waited, a one-line preview.
function laneItemHTML(it, prevKeys) {
  return `<div class="ln-item ${it.woke && Date.now() - (window.beatWokeAt || 0) < 20000 ? 'beat2' : ''} u-${it.urg} ${it.old ? 'old' : ''} ${it.dup > 1 ? 'dup' : ''} ${it.info ? 'info' : ''} ${prevKeys.size && !prevKeys.has(it.key) ? 'new' : ''}" data-key="${esc(it.key || '')}" role="button" tabindex="0">
        <div class="lni-t"><b>${esc(it.title)}</b>${it.dup > 1 ? `<i class="lni-tag">×${it.dup}</i>` : ''}${it.tag ? `<i class="lni-tag">${tagIcon(it.tag)}${esc(it.tag)}</i>` : ''}${ageTag(it)}</div><p>${esc(ageTag(it) ? String(it.sub).replace(/\s*·\s*(\d+\s?(m|min|h|d|w)|just now|yesterday)( ago)?$/i, '') : it.sub)}</p>
        ${it.key || it.done || it.doneHere ? `<button class="lni-more" title="More" aria-label="More options">⋯</button>` : ''}</div>`;
}
function bindLaneItems(scope, d) {
  // Hover (after a short pause): if the name or preview is cut off, an exact copy of the card opens over it and
  // grows to show everything; on leaving it shrinks back to the card's size and only then disappears, so there's
  // never a fade with two layers of text showing through each other.
  scope.querySelectorAll('.ln-item:not([data-hb])').forEach((row) => {
    row.dataset.hb = '1';
    let t = null, pk = null;
    const close = () => { clearTimeout(t); const el = pk; pk = null; if (!el) return;
      el.classList.remove('open'); el.style.height = el.dataset.h + 'px'; el.style.top = el.dataset.top + 'px';
      const done = () => el.remove(); el.addEventListener('transitionend', done, { once: true }); setTimeout(done, 300); };
    row.onmouseenter = () => { close(); t = setTimeout(() => {
      const p = row.querySelector('p'), b = row.querySelector('.lni-t b'); if (!p || !row.isConnected || !row.matches(':hover')) return;
      if (p.scrollWidth <= p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 1 && (!b || b.scrollWidth <= b.clientWidth + 1)) return;   // two-line previews are cut off vertically (3.9.6)
      const r = row.getBoundingClientRect(); pk = row.cloneNode(true); pk.classList.add('lni-peek'); pk.removeAttribute('data-key');
      Object.assign(pk.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      pk.dataset.h = r.height; pk.dataset.top = r.top;
      document.body.appendChild(pk);
      const m = pk.cloneNode(true); m.classList.add('measure'); m.style.visibility = 'hidden'; document.body.appendChild(m); const full = m.offsetHeight; m.remove(); void pk.offsetHeight;   // measured on a hidden copy, so the real one only ever animates between two fixed heights
      const room = innerHeight - 10, top = r.top + full > room ? Math.max(10, room - full) : r.top;
      requestAnimationFrame(() => { if (!pk) return; pk.classList.add('open'); pk.style.height = full + 'px'; pk.style.top = top + 'px'; });
    }, 380); };
    row.onmouseleave = close; row.addEventListener('mousedown', () => { clearTimeout(t); if (pk) { pk.remove(); pk = null; } });
  });
  scope.querySelectorAll('.ln-item').forEach((row) => {
    const it = d.items.find((x) => x.key === row.dataset.key); if (!it) return;
    row.onclick = (e) => { if (e.target.closest('.lni-more')) return; (it.open || (it.action && it.action[1]) || (() => {}))(it); };
    row.onkeydown = (e) => { if (e.key === 'Enter') row.onclick(e); };
    // One always-visible ⋯ per card (Later / Mark Done or Dismiss Here) instead of hover buttons over the text.
    const mo = row.querySelector('.lni-more'); if (mo) mo.onclick = (e) => { e.stopPropagation(); const btn = e.currentTarget, P = $('popover'), r = btn.getBoundingClientRect();
      P.innerHTML = `<div class="menu lni-menu">${it.key && !it.unsure ? '<button data-a="later">Later…</button>' : ''}${it.done || it.doneHere ? `<button data-a="done">${it.done ? 'Mark Done' : 'Dismiss Here'}</button>` : ''}${it.action ? `<button data-a="act">${esc(it.action[0])}</button>` : ''}</div>`;
      P.style.width = '190px'; P.style.left = `${Math.max(8, Math.min(r.right - 190, innerWidth - 198))}px`; P.style.top = `${r.bottom + 4}px`; P.classList.remove('hidden');
      P.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { const a = b.dataset.a; hidePopover(); P.style.width = '';
        if (a === 'later') setTimeout(() => laterMenu(btn, it), 30); else if (a === 'done') markTodayDone(it, btn, row); else it.action[1](it); })); };
  });
}
// RxNT Tasks (bottom row): the same calm cards; overdue ones still go to Next Up.
function paintRxPanel(d, counts) {
  const box = $('today-rx'); if (!box) return;
  const all = d.items.filter((i) => i.lane === 'rxnt'), n = counts.rxnt || 0;
  $('rxp-n').textContent = n ? `${n} waiting` : '';
  $('rxp-all').onclick = () => goTodo('rx');
  const prevKeys = new Set([...box.querySelectorAll('.ln-item')].map((x) => x.dataset.key));
  box.innerHTML = all.length ? mergeDups(all).slice(0, 12).map((it) => laneItemHTML(it, prevKeys)).join('') : `<div class="rxp-empty">${I.check}<b>RxNT Tasks clear</b><span>Refill requests and RxNT to-dos show up here.</span></div>`;
  bindLaneItems(box, d);
}

function mergeDups(list) {
  const seen = new Map(), out = [];
  for (const it of list) { const k = `${it.lane}|${it.title}|${String(it.sub || '').replace(/waiting [^·]+/, '')}|${it.tag || ''}`;   /* how long each waited doesn't make them different (3.14) */ const f = seen.get(k);
    if (f && !it.info) { f.dup = (f.dup || 1) + 1; continue; } const c = { ...it }; seen.set(k, c); out.push(c); }
  return out;
}
// How long it has waited, as a small tag: terracotta only when overdue (the card itself stays the same).
function ageTag(it) {
  if (it.info || !it.at) return ''; const m = (Date.now() - new Date(it.at)) / 60000; if (m < 30 || it.kind === 'rx') return '';
  const t = m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
  return `<i class="lni-age a-${it.urg || 'green'}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 1.5"/></svg>${t}</i>`;
}
// Each lane shows as many items as fit in its half of the page (no empty gaps, nothing cut off); the rest are behind "See all".
function fitLanes() {
  document.querySelectorAll('#today-lanes .lane').forEach((ln) => {
    const box = ln.querySelector('.ln-items'); if (!box) return; const bottom = box.getBoundingClientRect().bottom;
    const items = [...box.children]; items.forEach((x) => (x.style.display = ''));
    items.forEach((x, i) => { if (i >= 4 || (i > 0 && x.getBoundingClientRect().bottom > bottom + 1)) x.style.display = 'none'; });   // at most 4, never cut off
    // "View N more" only when something is actually hidden; the heading still opens the section.
    const more = ln.querySelector('.ln-more'); if (more) { const n = +more.dataset.n || 0, shown = items.filter((x) => x.style.display !== 'none' && !x.classList.contains('info')).length, hid = n - shown;
      more.textContent = hid > 0 ? `View ${hid} more →` : ''; more.style.visibility = hid > 0 ? '' : 'hidden'; }
  });
}
addEventListener('resize', () => { if (view === 'today') requestAnimationFrame(fitLanes); });
// How many items a lane shows so Today fits one window: more on tall screens, fewer when lanes wrap to two rows.
// Cleared lanes next to each other stack into one small column (in their place), so busy lanes get the width.
function groupChips(parts) { let out = '', run = []; const flush = () => { if (run.length) out += `<div class="chip-stack">${run.join('')}</div>`; run = []; };
  for (const p of parts) { if (p.startsWith('<button class="lane-chip')) run.push(p); else { flush(); out += p; } } flush(); return out; }
// All caught up: a calm card with today's totals and one encouraging line (rotates; never names patients).
const CHEERS = [
  "That's everything. Patients heard back fast today.", 'Inbox zero. Nicely done.', 'All handled. Take a breath.', 'Clear desk, clear head.',
  'Nothing waiting. Good time for a stretch.', 'Everyone has an answer. Well done.', 'Caught up. The next thing can wait for you.', 'All clear. Steady work today.',
];
async function paintCaughtUp(el, d, gen) {
  const h = await window.api.historyAll({ days: 1 }).catch(() => []), today = new Date().toDateString();
  // A newer paint (new work arrived while this was loading) wins: "All caught up" never covers newer work (3.9.7).
  if (gen !== undefined && gen !== laneGen) return;
  const done = h.filter((x) => new Date(x.at).toDateString() === today && x.ok && !x.sys);
  const n = { texts: done.filter((x) => x.cat === 'Texts' || x.cat === 'Reviews').length, faxes: done.filter((x) => /saved to chart|filed/i.test(x.title)).length, calls: done.filter((x) => x.cat === 'Calls').length, emails: done.filter((x) => x.cat === 'Emails').length };
  const line = CHEERS[(new Date().getDate() + new Date().getHours()) % CHEERS.length];
  const stats = [[n.texts, 'texts sent'], [n.faxes, 'faxes filed'], [n.calls, 'calls handled'], [n.emails, 'emails']].filter(([c]) => c);
  const cheer = todayHadItems && !matchMedia('(prefers-reduced-motion: reduce)').matches ? ' cheer' : '';
  el.innerHTML = `<div class="caught${cheer}"><div class="cu-ic">${I.check}</div><div class="cu-t"><b>All caught up</b><p>${esc(line)}</p></div>${stats.length ? `<div class="cu-stats">${stats.map(([c, l]) => `<button class="cu-stat"><em>${c}</em>${esc(l)}</button>`).join('')}</div>` : ''}</div>`;
  el.querySelectorAll('.cu-stat').forEach((b) => (b.onclick = () => go('history')));
  todayHadItems = false;
}

// "3 waiting until later": opens the list, each with when it comes back and Bring Back Now.
function paintLaterLine() {
  const el = $('today-later'), L = todayLater;
  el.classList.toggle('hidden', !L.length); if (!L.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<button class="ll-btn">${I.clock || ''}${L.length} waiting until later</button>`;
  el.querySelector('.ll-btn').onclick = (e) => {
    const P = $('popover'), r = e.currentTarget.getBoundingClientRect();
    const when = (t) => (new Date(t).toDateString() === new Date().toDateString() ? fmtTime(new Date(t)) : new Date(t).toLocaleDateString([], { weekday: 'short' }) + ' ' + fmtTime(new Date(t)));
    P.innerHTML = `<div class="menu later-list"><div class="menu-title">Waiting until later</div>${L.map((it, i) => `<div class="ll-row"><span><b>${esc(it.title)}</b><small>Back ${esc(when(it.until))}</small></span><button class="btn soft small" data-i="${i}">Bring Back</button></div>`).join('')}</div>`;
    P.style.left = `${Math.max(12, r.left)}px`; P.style.top = `${r.bottom + 6}px`; P.style.width = '340px'; P.classList.remove('hidden');
    P.querySelectorAll('[data-i]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'Bringing back…'; await window.api.snooze(L[+b.dataset.i].key, 0); hidePopover(); P.style.width = ''; toast('Back on your list'); (laneForce = true, loadToday()); }));
  };
}

// "Later": snooze an item, or for numbers not in your patients, ignore them for good.
function laterMenu(anchor, it) {
  const P = $('popover'), inHours = (h) => Date.now() + h * 36e5;
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
  // Snoozing hides it for a while; "add to checklist" turns it into a task with a reminder and a link back.
  // "In 3 hours", or "Before closing" when closing comes sooner; each choice shows the exact time.
  const close = (() => { const [h, m] = ((settings.sync || {}).busyEnd || '17:00').split(':').map(Number); const d = new Date(); d.setHours(h, m - 30, 0, 0); return d.getTime(); })();
  const mid = close > inHours(1) && close < inHours(3) ? ['Before Closing', close] : ['In 3 Hours', inHours(3)];
  const at = (t) => `<small>${esc(fmtTime(new Date(t)))}</small>`;
  const nextWeek = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(8, 0, 0, 0); return d.getTime(); })();
  const n = it.laterN || 0;
  // Put off twice already: no more Later, just the ways to settle it. Once: no "Next week".
  if (n >= 2) P.innerHTML = `<div class="menu when-menu"><div class="menu-title">Put off ${n}× already</div>${it.action ? '<button data-now="1"><i></i>Do It Now</button>' : ''}<button data-cl="1"><i></i>Add to Checklist With a Time</button>${it.doneHere || it.done ? '<button data-dh="1"><i></i>Done</button>' : ''}${it.unk && it.phone ? '<button data-ignore="1"><i></i>Ignore This Number</button>' : ''}</div>`;
  else P.innerHTML = `<div class="menu when-menu"><div class="menu-title">Bring it back</div><button data-t="${inHours(1)}"><i></i>In 1 Hour${at(inHours(1))}</button><button data-t="${mid[1]}"><i></i>${mid[0]}${at(mid[1])}</button><button data-t="${tomorrow()}"><i></i>Tomorrow Morning<small>8:00 AM</small></button>${n >= 1 ? '' : `<button data-t="${nextWeek}"><i></i>Next Week<small>Mon 8:00 AM</small></button>`}<button data-pick="1"><i></i>Pick a Time…</button><hr><button data-cl="1"><i></i>Add to Checklist</button>${it.doneHere ? '<button data-dh="1"><i></i>Done Here<small>stays in RxNT</small></button>' : ''}${it.unk && it.phone ? '<button data-ignore="1"><i></i>Ignore This Number</button>' : ''}</div>`;
  const r = anchor.getBoundingClientRect(); P.style.top = `${r.bottom + 6}px`; P.style.left = `${Math.max(12, r.right - 270)}px`; P.style.width = '270px'; P.classList.remove('hidden');
  P.querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    hidePopover(); P.style.width = '';
    if (b.dataset.now) { it.action[1](); return; }
    if (b.dataset.dh && it.done) { markTodayDone(it, b, document.createElement('div')); return; }
    if (b.dataset.cl && (it.laterN || 0) >= 2) { whenMenu(anchor, async (due) => { await addToChecklist(it, due); await window.api.snooze(it.key, DONE_HERE()); laneForce = true; loadToday(); }); return; }
    if (b.dataset.cl) { await addToChecklist(it); await window.api.snooze(it.key, tomorrow()); (laneForce = true, loadToday()); return; }
    if (b.dataset.dh) { await window.api.snooze(it.key, DONE_HERE()); toast('Done here. It stays in RxNT, and comes back only if it changes.', async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); (laneForce = true, loadToday()); return; }
    if (b.dataset.pick) { pickLaterTime(it); return; }
    if (b.dataset.ignore) { await window.api.ignoreNumber(it.phone, true); toast('Number ignored. It won\'t show here again.'); }
    else { const until = Number(b.dataset.t); document.querySelectorAll(`[data-key="${CSS.escape(it.key || '')}"]`).forEach((r) => r.classList.add('leaving')); await window.api.snooze(it.key, until); toast(`Later · back ${fmtTime(new Date(until))}`, async () => { await window.api.snooze(it.key, 0); (laneForce = true, loadToday()); }); }
    (laneForce = true, loadToday());
  }));
}

// "waiting 3 d" already stands beside the name: the line under it says only what's left.
function nextSub(sub, waited) { const t = String(sub || '').replace(/ · \d+\s?\w+ ago$/, ''); return waited && t.startsWith(waited) ? t.slice(waited.length).replace(/^ · /, '') : t; }
