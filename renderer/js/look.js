/* The shelf at the top (renderer/looks/new). There is one look (Almas, Dec 26: Classic is gone). Its styles are linked in
   index.html after the base ones. Features only call these small hooks; a drawing that fails never stops the app. */
const shelfSafe = (f) => { try { return f(); } catch (e) { console.error(e); } };
document.addEventListener('DOMContentLoaded', () => shelfSafe(shelfOn));

// A click that changes the page moves from what was clicked to where it opens.
function lookMove(fn, from) { shelfMove(fn, from); }
function lookView(v) { if ($('sh-art')) shelfSafe(() => shelfView(v)); }
function lookToday(d, counts) { shelfSafe(() => shelfToday(d, counts)); }
