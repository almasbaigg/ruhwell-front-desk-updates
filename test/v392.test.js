// 3.9.2: look and feel stand apart from features. This check runs before every build; if it fails, nothing ships.
//  - theme.css owns every colour, background, border, shadow, font and opacity; motion.css owns every animation,
//    transition and keyframe; components.css and screens/*.css hold layout only.
//  - feature code (renderer/js) doesn't set its own colours, shadows or animations;
//  - !important can't grow outside theme/motion (the existing ones are counted and can only go down).
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ORDER = R('renderer/styles/ORDER').trim().split(/\r?\n/).map((x) => x.trim()), html = R('renderer/index.html');

// Loaded in this order, and nothing else.
const links = [...html.matchAll(/<link rel="stylesheet" href="styles\/([^"]+)">/g)].map((m) => m[1]);
assert.deepStrictEqual(links, ORDER, 'index.html loads exactly the files in styles/ORDER, in order');
assert.strictEqual(ORDER[0], 'theme/tokens.css'); assert.ok(ORDER.slice(0, 4).every((f) => f.startsWith('theme/'))); assert.strictEqual(ORDER[ORDER.length - 1], 'motion.css');
assert.ok(!fs.existsSync(path.join(__dirname, '..', 'renderer/styles.css')), 'no single stylesheet any more');
for (const f of fs.readdirSync(path.join(__dirname, '..', 'renderer/styles/screens'))) assert.ok(ORDER.includes('screens/' + f), `screens/${f} is loaded`);

// Every declaration, with the file it's in.
const decls = (css) => { const out = []; css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (m) => { out.push(['@keyframes', m]); return ''; })
  .replace(/\{([^{}]*)\}/g, (_m, body) => { body.split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) out.push([d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()]); }); return ''; }); return out; };
const MOTION = /^(animation|transition|will-change|transform-origin)(-|$)|^@keyframes$/;
const SKIN = /^(color|background|border(?!-(collapse|spacing)$)|outline|box-shadow|text-shadow|text-decoration|fill|stroke|caret-color|accent-color|opacity|filter|backdrop-filter|-webkit-backdrop-filter|font|letter-spacing|text-transform|line-height|-webkit-font-smoothing|-moz-osx-font-smoothing|text-rendering|font-feature-settings|font-variant|scrollbar-color|-webkit-text-fill-color|mix-blend-mode|color-scheme|appearance|-webkit-appearance|cursor|text-underline-offset|-webkit-tap-highlight-color|paint-order|mask|-webkit-mask)(-|$)/;
const COLOR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
for (const f of ORDER) {
  const css = R('renderer/styles/' + f), D = decls(css);
  if (f.startsWith('theme/')) { for (const [p] of D) assert.ok(!MOTION.test(p), `theme.css has motion (${p}); it goes in motion.css`); continue; }
  if (f === 'motion.css') { for (const [p] of D) assert.ok(MOTION.test(p) || p === 'src', `motion.css has ${p}; only animation/transition/keyframes belong there`); continue; }
  for (const [p, v] of D) {
    assert.ok(!p.startsWith('--'), `${f}: design tokens (${p}) belong in theme/tokens.css`);
    assert.ok(!MOTION.test(p), `${f}: ${p} is motion; it belongs in motion.css`);
    assert.ok(!SKIN.test(p), `${f}: ${p} is part of the look; it belongs in the theme files (layout files hold layout only)`);
    assert.ok(!COLOR.test(v), `${f}: a colour value in ${p}; use theme values`);
  }
}
// !important outside theme/motion: counted per file, may only go down.
const IMPORTANT_MAX = {'components.css': 12, 'screens/shell.css': 18, 'screens/today.css': 16, 'screens/schedule.css': 4, 'screens/messages.css': 1, 'screens/emails.css': 2, 'screens/patients.css': 3, 'screens/settings.css': 10};
for (const f of ORDER) { if (f.startsWith('theme/') || f === 'motion.css') continue; const n = (R('renderer/styles/' + f).match(/!important/g) || []).length; assert.ok(n <= (IMPORTANT_MAX[f] || 0), `${f}: ${n} !important (max ${IMPORTANT_MAX[f] || 0}); fix the order or the selector instead`); }

// Feature code doesn't style itself: no inline colours, shadows or animations, except the few known places
// (the motion helpers in feedback.js, the modal restart in core.js, and the HTML of outgoing emails).
const ALLOW = { 'feedback.js': 3, 'core.js': 2, 'emails.js': 2, 'send.js': 1 };
const INLINE = /style=\\?"[^"]*(color|background|box-shadow|animation|transition|shadow)[^"]*"|\.style\.(color|background|backgroundColor|boxShadow|animation|transition|cssText)\b|style\.setProperty\(['"](color|background|box-shadow|animation|transition)/g;
for (const f of fs.readdirSync(path.join(__dirname, '..', 'renderer/js'))) {
  const n = (R('renderer/js/' + f).match(INLINE) || []).length;
  assert.ok(n <= (ALLOW[f] || 0), `renderer/js/${f} sets its own colours/shadows/animation inline (${n}); use classes from the theme`);
}
assert.ok(fs.existsSync(path.join(__dirname, '..', 'renderer/styles/README.md')), 'styles/README.md explains the rules');

// The 3.9.2/3.9.3 fixes are tested by what they do, in test/v393.test.js.
console.log('v392 ok');

// 3.9.6: the theme is split by job. Tokens are defined only in theme/tokens.css (one :root), nowhere else at top level.
for (const f of ORDER.filter((x) => x.startsWith('theme/') && x !== 'theme/tokens.css')) assert.ok(!/(^|\})\s*:root\s*\{/.test(R('renderer/styles/' + f)), `${f}: top-level :root tokens belong in theme/tokens.css`);
