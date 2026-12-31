/* The shelf at the top (renderer/looks/new). There is one look (Almas, Dec 26: Classic is gone). Its styles are linked in
   index.html after the base ones. Features only call these small hooks; a drawing that fails never stops the app. */
const shelfSafe = (f) => { try { return f(); } catch (e) { console.error(e); } };
// On an empty right side: one press opens the first one in the list (not in Faxes: opening a fax marks it read, so that stays a choice).
const OPEN_FIRST = '<button class="btn small" type="button" data-open-first>Open the First One</button>';
document.addEventListener('click', (e) => { const b = e.target.closest('[data-open-first]'), r = b && b.closest('.split').querySelector('.trow-btn, .em-row'); if (r) r.click(); });
document.addEventListener('DOMContentLoaded', () => { shelfSafe(shelfOn); shelfSafe(() => { $('dc-timer').innerHTML = pic('timer'); picturesOn(); }); });

// A click that changes the page moves from what was clicked to where it opens.
function lookMove(fn, from) { shelfMove(fn, from); }
// A drawing for an empty screen; if drawings didn't load, the words are enough.
const emptyArt = (k) => { try { return `<span class="empty-art">${ART.empty[k] || ''}</span>`; } catch { return ''; } };
document.addEventListener('DOMContentLoaded', () => shelfSafe(() => document.querySelectorAll('.gate-art').forEach((el) => { el.innerHTML = ART.welcome; })));
function lookView(v) { if ($('sh-art')) shelfSafe(() => shelfView(v)); }
function lookToday(d, counts) { shelfSafe(() => shelfToday(d, counts)); }

// The checklist changed: the plant beside it grows.
function lookList(done, all) { shelfSafe(() => shelfPlant(done, all)); }
function lookPlay(el, cls, ms) { shelfSafe(() => shelfPlay(el, cls, ms)); }
