// 3.14: two looks. The New look's files stay apart (colours, layout, motion, drawings, behaviour), load only when it's on,
// and never change what the app does. Classic loads nothing of it.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = R('renderer/index.html'), look = R('renderer/js/look.js'), D = 'renderer/looks/new/';

// ---- Separate files ----
assert.ok(!/(href|src)="looks\//.test(html), 'Classic loads none of the New look (added by look.js only when it is on)');
for (const f of [...look.match(/LOOK_CSS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g), ...look.match(/LOOK_JS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)]) assert.ok(fs.existsSync(path.join(__dirname, '..', D, f[1])), `${f[1]} exists`);
const props = (css) => { css = css.replace(/\/\*[\s\S]*?\*\//g, ''); const out = []; let buf = ''; for (const ch of css) { if (ch === ';' || ch === '}') { const m = /^\s*(?:&[^;{}]*\s)?(--[\w-]+|-?[a-z][a-z-]*)\s*:\s*([\s\S]+)$/.exec(buf); if (m) out.push([m[1], m[2]]); buf = ''; } else if (ch === '{') buf = ''; else buf += ch; } return out; };
const MOTION = /^(animation|transition|will-change|transform-origin|view-transition-name)(-|$)/, SKIN = /^(color|background|border|outline|box-shadow|fill|stroke|font|letter-spacing|text-transform|line-height)(-|$)/, COLOR = /#[0-9a-f]{3,8}\b|\brgba?\(/i;
const C = props(R(D + 'colors.css')), L = props(R(D + 'layout.css')), M = R(D + 'motion.css');
assert.ok(C.length > 150 && L.length > 150, 'the files were read');
// Text (3.14.1): one file decides it. Four sizes, and no other New-look file sets a font or a size.
{ const T = R(D + 'type.css'); assert.deepEqual([...T.matchAll(/--t\d: ([\d.]+)px/g)].map((m) => +m[1]), [25, 16, 14, 12.5]); assert.ok(!/font-size: (?!var\(--t[1-4]\))/.test(T), 'type.css: only the four sizes');
  for (const f of ['colors.css', 'layout.css', 'motion.css']) assert.ok(!/font-size\s*:|font-family\s*:|\bfont\s*:/.test(R(D + f)), `${f} sets text; that belongs in type.css`); }
for (const [p] of C) { assert.ok(!MOTION.test(p), `colors.css has motion (${p})`); assert.ok(!/^(display|position|width|height|padding|margin|grid|flex|gap|inset|top|left|right|bottom)(-|$)/.test(p), `colors.css has layout (${p})`); }
for (const [p, v] of L) { assert.ok(!MOTION.test(p), `layout.css has motion (${p})`); assert.ok(!COLOR.test(v), `layout.css has a colour (${p}: ${v})`); if (p !== 'font-size') assert.ok(!SKIN.test(p), `layout.css has a look (${p})`); }
assert.ok(!COLOR.test(M) && !/@keyframes (?!nl-)/.test(M), 'motion.css: no colours, its own names');
for (const m of M.matchAll(/animation: nl-[\w-]+ ([\d.]+)s/g)) assert.ok(+m[1] <= .76 || /infinite/.test(M.slice(m.index, m.index + 90)), `a move of ${m[1]}s is too long`);
assert.ok(/prefers-reduced-motion: reduce/.test(M) && /shelf-rest/.test(M), 'off with Reduce Motion; rests when hidden or on low battery');
for (const f of ['colors.css', 'layout.css', 'motion.css']) assert.ok(!/^\s*(?!html\[data-look="new"\]|@|\}|\/\*|&|--|[a-z-]+\s*:|from|to|\d)[.#a-z]/m.test(R(D + f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => /^\S/.test(l)).join('\n')), `${f}: every rule belongs to the New look`);
assert.ok(!/style=/.test(R(D + 'art.js') + R(D + 'shelf.js')), 'no inline styles');

// ---- The art and the sky ----
const ctx = vm.createContext({ Math, Date, Object, String, Number, Set, Map, console, document: { addEventListener() {}, documentElement: { dataset: {} } }, setInterval() {}, clearInterval() {}, lookNew: () => false, ymd: () => '2026-12-23' });
vm.runInContext(R(D + 'art.js') + '\n' + R(D + 'shelf.js') + '\nthis.X = { ART, SHELF_BOXES, SHELF_PAGES, TAB_OF, sunTimes, skyAt, moonPhase };', ctx);
const { ART, SHELF_BOXES, SHELF_PAGES, TAB_OF, sunTimes, skyAt, moonPhase } = ctx.X;
for (const [k, , , o] of SHELF_BOXES) assert.ok(ART.boxes[k] && ART.objects[o], `${k} has its drawings`);
for (const p of Object.values(SHELF_PAGES)) assert.ok(ART.pages[p], `${p} has a drawing`);
for (const v of [...html.matchAll(/id="view-([a-z]+)"/g)].map((m) => m[1])) assert.ok(v === 'today' || SHELF_PAGES[v] || TAB_OF[v], `the ${v} page has a place on the shelf`);
{ const s = sunTimes(new Date(2026, 11, 23, 12)); assert.ok(s.set - s.rise > 9.8 && s.set - s.rise < 10.6, 'a December day is about 10 hours'); const j = sunTimes(new Date(2026, 5, 21, 12)); assert.ok(j.set - j.rise > 13.7 && j.set - j.rise < 14.4, 'a June day about 14'); }
assert.strictEqual(skyAt(new Date(2026, 11, 23, 12)).sky, 'day'); assert.strictEqual(skyAt(new Date(2026, 11, 23, 23)).sky, 'night'); assert.strictEqual(skyAt(new Date(2026, 11, 23, 3)).moon, true);
assert.ok(Math.abs(moonPhase(Date.UTC(2026, 11, 24, 1, 28)) - .5) < .03, 'full moon on Dec 24, 2026'); assert.ok(!/NaN|undefined/.test(ART.window(skyAt(new Date(2026, 11, 23, 22)))));

// ---- Behaviour ----
const shelf = R(D + 'shelf.js'), motion = R(D + 'motion.js');
assert.ok(/c\[k\] > 0 \? 'wait' : shelf\.unsure\[k\] \? 'unsure' : 'done'/.test(shelf), 'a box that could not be checked never says Done');
assert.ok(!/api\.(snooze|markDone|send|rx|fax|outbox)/i.test(shelf + motion), 'the look never changes anything');
assert.ok(/sidepad'\)\.querySelectorAll\('\.panel'\)\.forEach\(\(p\) => col\.append\(p\)\)/.test(shelf), 'the list and notes go back to Today in Classic');
assert.ok(/elementFromPoint/.test(motion) && /skipTransition/.test(motion), 'a click during a move ends it and is handed on');
assert.ok(/lookLoad\.catch/.test(look) && /return false/.test(look), 'if its files cannot load, the app stays in Classic');
assert.ok(/\(settings \|\| \{\}\)\.look \|\| !\(settings \|\| \{\}\)\.userName/.test(look), 'asked once, after the name');
const shell = R('renderer/js/shell.js');
assert.ok(/lookView\(v\);/.test(shell) && /lookStart\(\);/.test(shell) && /lookToday\(d, counts\);/.test(R('renderer/js/today-lanes.js')), 'the hooks are in place');
// The second clock is readable at every hour (it was near-white on beige from 6 PM).
assert.ok(!/\.dc-zone\.late b/.test(R('renderer/styles/theme/base.css')) && /late = isNight\(h\)/.test(shell));
// The same patient's two pending prescriptions, minutes apart, are one row with ×2.
{ const m = R('renderer/js/today-lanes.js').match(/function mergeDups\(list\) \{[\s\S]*?\n\}/)[0]; const f = new Function(m + ' return mergeDups;')();
  const rx = (sub) => ({ lane: 'rxnt', title: 'A B', tag: 'Pending Rx', sub }); assert.strictEqual(f([rx('waiting 2 h · X'), rx('waiting 125 min · X')]).length, 1); assert.strictEqual(f([rx('waiting 2 h · X'), rx('waiting 2 h · Y')]).length, 2); }
// The RxNT/Doximity window's bar: its buttons reach the app (a data: page can't change its own address).
{ const w = R('inapp.js'); assert.ok(/document\.title='do:'/.test(w) && /page-title-updated/.test(w) && !/location\.hash/.test(w) && /will-prevent-unload/.test(w)); }
// A visit that happened counts as seen though RxNT still says Booked; a cancel or no-show in RxNT always wins.
{ const V = require('../renderer/js/visit-status.js');
  assert.strictEqual(V.statusOf({ statusText: 'Booked' }), 'booked'); assert.strictEqual(V.statusOf({ statusText: 'Booked', seenHere: 'signed' }), 'seen'); assert.ok(V.attended({ statusCode: 'PNF', seenHere: 'staff' }));
  for (const s of ['No Show', 'Canceled', 'Late Cancellation', 'Rescheduled']) assert.notStrictEqual(V.statusOf({ statusText: s, seenHere: 'staff' }), 'seen'); assert.strictEqual(V.rxntStatus({ statusText: 'Booked', seenHere: 'staff' }), 'booked');
  const c = R('main/reader.js'); const f = c.slice(c.indexOf('  const seenMap ='), c.indexOf('  // "Mark as Seen"')); let st = {};
  const { mark, keep } = new Function('store', 'rxtasks', 'ymd', f + ' return { mark: markSeenHere, keep: keepSeen };')({ syncState: { get: () => st, set: (x) => { st = { ...st, ...x }; } } }, { extras: () => ({ unsigned: [{ chart: '7', at: new Date(Date.now() - 864e5).toISOString() }] }) }, (d) => d.toISOString().slice(0, 10));
  const y = new Date(Date.now() - 864e5).toISOString(), n = new Date(Date.now() + 864e5).toISOString();
  const L = [{ appointmentId: 1, start: y, encounter: { started: true, signed: true } }, { appointmentId: 2, start: y, chart: '7' }, { appointmentId: 3, start: n }]; keep(3, 'staff'); mark(L);
  assert.strictEqual(L[0].seenHere, 'signed'); assert.ok(!L[1].seenHere && L[1].noteOpen, 'a note only started is shown, not taken as proof'); assert.ok(!L[2].seenHere, 'never before the visit time');
  const later = [{ appointmentId: 1, start: y }]; mark(later); assert.strictEqual(later[0].seenHere, 'signed', 'kept for later days'); assert.ok(!/first|last|name/.test(JSON.stringify(st)), 'ids only'); }
assert.ok(!/Not Checked In/i.test(R('renderer/js/core.js').replace(/\/\/.*$/gm, '') + R('renderer/index.html')), 'never says "Not Checked In"');
console.log('v314 ok');
