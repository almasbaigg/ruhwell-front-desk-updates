/* NEW LOOK · where the drawings go (3.16). One place reads a button's own words and puts the matching drawing (icons.js) in
   front of them: tabs, buttons, menus, headings. Screens don't know about it, so a screen can't break it and it can't break a
   screen: it only adds a picture, never changes words, and never presses anything. A label with no match stays plain. */
const PIC_WORDS = [
  [/^to.?do$/i, 'todo'], [/^(all|inbox|show in inbox)$/i, 'all'], [/^outgoing$/i, 'out'], [/^(spam|spam numbers|mark as spam|report spam|move to spam)$/i, 'spam'], [/^(not spam|move back|bring back|undo|restore|review restore|use original|they opted back)/i, 'undo'],
  [/^(later|put off|send later|schedule$|schedule for|scheduled|waiting until later|bring it back)/i, 'later'], [/^(day|pick a time|schedule changes|visits|after visits)/i, 'schedule'], [/^(week|this week|next week)$/i, 'week'],
  [/^(done|dismiss here|mark done|mark all done|mark as done|mark closed|i checked it|mark reviewed|yes, mark reviewed|mark as seen|got it|select all)/i, 'done'], [/^archive/i, 'archive'], [/^(mark unread|mark as unread)/i, 'unread'],
  [/^(reviews?|left a review)$/i, 'review'], [/^no-shows?$/i, 'noshow'], [/^(billing|mark as charged|waive|yes, no charge|payment|card|unposted)/i, 'billing'], [/^(new accounts?|new-account)/i, 'sprout'], [/^(do not text|block|keep blocked|ignore this)/i, 'block'],
  [/^(by staff|you$|link contact|save contact|open contact|add patient|new patient|parent|patient$|who is this|pick a different patient)/i, 'person'], [/^(by the app|this computer|from this computer)/i, 'computer'], [/^contacts/i, 'contacts'],
  [/^(accounts|sign ?in|sign in to|let's go|fill in codes)/i, 'signin'], [/^sign ?out/i, 'signout'], [/^(you & alerts|alerts|send test text)/i, 'bell'], [/^(review text|communication|texts?|add text|message|new text)$/i, 'text'], [/^(app)$/i, 'computer'], [/^portal/i, 'portal'], [/^(new message|new email|new note|compose|write my own)/i, 'write'], [/^emails?$/i, 'email'],
  [/^reply/i, 'reply'], [/^(call|call back|open in ringrx|calls to)/i, 'call'], [/^listen/i, 'voicemail'], [/^(sent|send|review & send|text back|resend)/i, 'send'], [/^(more templates|choose template|save template|template$|templates)/i, 'template'], [/^(attach|attach a saved file)/i, 'attach'], [/^print/i, 'print'], [/^(preview|show me)$/i, 'preview'],
  [/^(edit|rename)$/i, 'edit'], [/^(save|yes, add to this chart|file |filed|data folder|from an exported)/i, 'save'], [/^(open|show in rxnt)/i, 'open'], [/^(back ?up|data$|export|diagnostics|keep sent)/i, 'data'], [/^(check\b|sync|refresh|try again|retry|reconnect)/i, 'sync'],
  [/^(updates?$|restart|check for updates|download update)/i, 'update'], [/^(problem|send feedback)/i, 'idea'], [/^(sending hours|in \d+ hours?|remind)/i, 'clock'], [/^tomorrow/i, 'sun'], [/^(this evening|tonight)/i, 'later'], [/^panel widths|^reset widths/i, 'widths'], [/^(another|other|add a second) city|^other city/i, 'city'],
  [/^(checklist|add to checklist|add line to|clinical)/i, 'checklist'], [/^notes?$/i, 'log'], [/^pin/i, 'pin'], [/^(play|resume|start|do it now)$/i, 'play'], [/^pause/i, 'pause'], [/^stop/i, 'stop'], [/^(prescriptions?|pending)/i, 'rxnt'], [/^(rxnt|ehr)/i, 'rxnt'], [/^faxes?/i, 'faxes'], [/^calls?$/i, 'calls'], [/^add$|^add /i, 'add'],
];
const PIC_VIEW = { today: 'today', calls: 'calls', texts: 'texts', portal: 'portal', faxes: 'faxes', emails: 'emails', chat: 'chat', rx: 'rxnt', schedule: 'schedule', visits: 'schedule', patients: 'contacts', tracking: 'tracking', history: 'log', settings: 'gear' };
const picWords = (el) => { let t = ''; const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.nodeValue; else if (c.nodeType === 1 && !/^(svg|I|EM|SMALL|RW-THUMB)$/.test(c.tagName) && !c.classList.contains('info')) walk(c); } }; walk(el); return t.replace(/\s+/g, ' ').replace(/[\d\s·…]+$/, '').trim(); };
const picFor = (words) => { const m = words && PIC_WORDS.find(([re]) => re.test(words)); return m ? m[1] : ''; };
// Faxes by their type, templates by what they say.
const PIC_FAX = [[/^lab/i, 'lab'], [/^imaging/i, 'imaging'], [/^(patient chart|external|records?|medical rec)/i, 'chart'], [/^insurance/i, 'card'], [/^(patient consent|advanced dir|prior auth|forms?)/i, 'sign'], [/^(consult|referral)/i, 'person'], [/^notice/i, 'bell'], [/^refill|pharmacy/i, 'pharmacy'], [/./, 'faxes']];
const PIC_TPL = [[/review/i, 'review'], [/remind/i, 'bell'], [/welcome|new patient|next steps/i, 'sprout'], [/voicemail/i, 'voicemail'], [/missed/i, 'missed'], [/new time|resched|book/i, 'schedule'], [/waiting room|join/i, 'signin'], [/referral|introduc/i, 'person'], [/form|consent/i, 'sign'], [/bill|payment|balance/i, 'billing'], [/./, 'template']];
const picOf = (list, w) => (list.find(([re]) => re.test(w)) || [])[1] || '';
const PIC_AT = '.em-av, .trow-btn .avatar, .dot-new, .tpl-chip:not(.more), .fx-chips button[data-c], .fx-cat-tag, .seg-toggle > button, .chan-tabs > button, .btn, #popover .menu > button, .more-menu > button, .nav, .icon-btn[title], #modal h2, .view .card h3, #rx-groups h2, .sidepad .ph';
// A few buttons are plain on purpose: Cancel and Close, number ranges, and anything that is working or showing its result.
const picSkip = (b) => b._fb || b.closest('#hi-days, .daynav, .tm-picks, .popover-actions, .ap-cards, #jobs-pane, .sh-tabs, .pick-pop, .zone-menu, .pt-card .linkbtn, .nt-cal') || 'openFirst' in b.dataset;
const TITLE_PIC = [[/^spam/i, 'spam'], [/^(save as a patient|link)/i, 'person'], [/^done/i, 'done'], [/^print/i, 'print'], [/^(refresh|sync)/i, 'sync']];
function picPut(b) {
  if (!b.isConnected || picSkip(b)) return; let name = '';
  if (b.matches('.em-av, .avatar')) name = b.closest('.unread') ? 'unread' : '';   // not read yet: a sealed letter on the initials
  else if (b.classList.contains('dot-new')) name = b.closest('.trow-btn') && !b.closest('.trow-btn').querySelector('.avatar') ? 'unread' : '';
  else if (b.classList.contains('nav')) name = b.id === 'report-btn' ? 'idea' : PIC_VIEW[b.dataset.view];
  else if (b.classList.contains('tpl-chip')) name = b.dataset.more || b.dataset.clear || !(b.dataset.tpl || b.dataset.t) ? '' : picOf(PIC_TPL, picWords(b));
  else if (b.classList.contains('fx-cat-tag') || b.closest('.fx-chips')) name = b.dataset.c === '' ? 'all' : picOf(PIC_FAX, picWords(b));
  else if (b.classList.contains('icon-btn')) { const t = TITLE_PIC.find(([re]) => re.test(b.title)); if (!t || picWords(b)) return; name = t[1]; }
  else if (b.closest('.left-menu')) name = PIC_VIEW[b.dataset.v];
  else if (b.dataset.t && b.closest('.menu') && !b.closest('.when-menu')) { if (b.classList.contains('on')) return; name = picOf(PIC_TPL, picWords(b)); }
  else { const w = picWords(b); name = b.closest('.seg-toggle') && /^(open|resolved)$/i.test(w) ? (/^o/i.test(w) ? 'todo' : 'done') : picFor(w); }
  const first = b.firstElementChild, has = first && first.classList.contains('dw') ? first : null;
  if (!name) { if (has) has.remove(); return; }
  if (has && has.classList.contains('dw-' + name)) return;
  const old = has || (first && first.tagName === 'svg' && !(first.previousSibling && String(first.previousSibling.nodeValue || '').trim()) ? first : null);
  const t = document.createElement('template'); t.innerHTML = pic(name); const s = t.content.firstChild; if (!s) return;
  if (old) old.replaceWith(s); else b.prepend(s);
}
function picAll(root) { try { if (root.matches && root.matches(PIC_AT)) picPut(root); root.querySelectorAll(PIC_AT).forEach(picPut); } catch {} }
// A page's top line, when it would wrap, gives things up in this order and stops as soon as it fits: the small text beside the
// title, the word on the scheduled button, then the words of the closed tabs (each keeps its word as the hover label).
function picFit(h) {
  const T = h.querySelectorAll('.comm-filter, #trk-tabs, #set-tabs'); if (!T.length || !h.offsetWidth) return;
  T.forEach((s) => s.classList.remove('tight')); h.classList.remove('lean', 'lean2'); const full = () => h.offsetHeight > 48;
  if (full()) h.classList.add('lean'); if (full()) { h.classList.add('lean2'); h.querySelectorAll('.sched-count').forEach((b) => { if (!b.title) b.title = picWords(b); }); }
  if (full()) T.forEach((s) => { s.classList.add('tight'); s.querySelectorAll('button').forEach((b) => { if (!b.title) b.title = picWords(b); }); });
}
// The tabs on the shelf keep their pictures whenever they really fit.
function picTabs() { const T = $('sh-tabs'); if (!T || !T.offsetWidth) return; T.classList.remove('tight', 'tight2'); const over = () => T.scrollWidth > T.clientWidth + 1; if (over()) T.classList.add('tight'); if (over()) T.classList.add('tight2'); }
function picturesOn() {
  picAll(document.body);
  new MutationObserver((ms) => { const seen = new Set();
    for (const m of ms) { const t = m.target; if (t.nodeType !== 1 || t.closest('svg')) continue;
      const own = t.closest(PIC_AT); if (own && !seen.has(own)) { seen.add(own); picPut(own); }
      for (const n of m.addedNodes) if (n.nodeType === 1 && !(n instanceof SVGElement) && !seen.has(n)) { seen.add(n); picAll(n); } }
  }).observe(document.body, { childList: true, subtree: true });
  if (!window.ResizeObserver) return;
  const last = new WeakMap(), RO = new ResizeObserver((es) => { for (const e of es) { const w = Math.round(e.contentRect.width); if (!w) { last.delete(e.target); continue; } if (last.get(e.target) === w) continue; last.set(e.target, w); requestAnimationFrame(() => (e.target.id === 'sh-tabs' ? shelfInk() : picFit(e.target))); } });
  document.querySelectorAll('.view > header').forEach((h) => RO.observe(h)); if ($('sh-tabs')) RO.observe($('sh-tabs'));
}
