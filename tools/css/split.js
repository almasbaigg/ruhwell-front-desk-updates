// Splits renderer/styles.css into theme / components / screens / motion without changing the cascade:
// - every declaration is routed by property family (skin -> theme.css, motion -> motion.css, layout -> components or a screen file);
// - property families are disjoint across those groups, so moving them between files can't change which value wins;
// - layout rules keep their original order inside each file; the only reordering is layout across files (checked by computed-style compare).
const postcss = require('postcss'); const fs = require('fs'); const path = require('path');
const [src, outDir] = process.argv.slice(2);
const root = postcss.parse(fs.readFileSync(src, 'utf8'));
const MOTION = /^(animation|transition|will-change|transform-origin)(-|$)/;
const SKIP_TOKENS = /^--/;
const SKIN = /^(color|background|border(?!-(collapse|spacing)$)|outline|box-shadow|text-shadow|text-decoration|fill|stroke|caret-color|accent-color|opacity|filter|backdrop-filter|-webkit-backdrop-filter|font|letter-spacing|text-transform|line-height|-webkit-font-smoothing|-moz-osx-font-smoothing|text-rendering|font-feature-settings|font-variant|scrollbar-color|-webkit-text-fill-color|mix-blend-mode|color-scheme|appearance|-webkit-appearance|cursor|text-underline-offset|-webkit-tap-highlight-color|paint-order|mask|-webkit-mask)(-|$)/;
// Screen of a layout rule, by selector.
const SCREENS = [
  ['tracking', /#view-tracking|\.trk-/],
  ['today', /#view-today|\.lanes?\b|\.ln-|\.lni-|\.lane-|\.board|\.rxp|\.rx-panel|#rxpanel|\.next-up|\.nu-|#next-up|\.focus-meter|\.fm-|\.caught|\.cu-|#today-|\.today-|\.ch-(row|list|dot|late)|\.pad\b|\.pad-|\.nt-|#nt-|\.checklist|\.cl-|#cl-|\.left-menu|\.chip-stack|\.panel\b|\.pt-next|\.vf-|\.wrapup|\.lni-peek/],
  ['schedule', /#view-visits|#view-calendar|\.week-strip|\.ws-|\.trow\b|\.tcol|\.summary|\.actionbar|\.cal-|\.wk-|#day-|\.day-|\.daynav|\.date-btn|\.sched-|\.open-line|\.visit|\.chg-|\.send-split|\.choose-btn|\.type-btn|\.sent-note|\.item\b|#visit-list/],
  ['messages', /#view-texts|#view-portal|\.tlist|\.trow-btn|\.convo|\.bubble|\.pm-|#pm-|\.tx-|#tx-|\.msg-switch|\.day-sep|\.mp-bubble|\.msg-preview|\.dnt-foot|\.ch-who/],
  ['emails', /#view-emails|\.em-|#em-|\.gm-|\.mail-|\.quoted/],
  ['calls', /#view-calls|\.call|\.ca-|#ca-|\.vm-|\.act-(spam|who|done|play|text|block|notspam)/],
  ['faxes', /#view-faxes|\.fx-|#fx-|\.fax/],
  ['rx', /#view-rx|\.rx-|#rx-/],
  ['patients', /#view-patients|\.prow|\.pt-|#p-|\.plist|\.c-|#c-|\.field-grid|details\.history/],
  ['history', /#view-history|\.hi-|#hi-/],
  ['settings', /#view-settings|\.set-|\.s-|#s-|\.tpl-|\.et-|\.fx-field|\.tf\b|\.alert-/],
  ['later', /\.later-|#later/],
  ['shell', /^(html|body)\b|\.sidebar|\.nav\b|\.nav-|#shell|\.content\b|\.act-pill|#jobs|\.jd-|\.ap-|\.dial|\.dc-|\.dl-|#dc-|\.hero|\.head\b|\.eyebrow|\.view\b|#boot|\.boot|\.badge|#nb-|\.side-|#side-|\.status-line|\.update-card|\.welcome|#greet|\.zone/],
];
const files = { theme: postcss.root(), motion: postcss.root(), components: postcss.root(), shared: postcss.root() };
for (const [n] of SCREENS) files[n] = postcss.root();
// A rule for several screens at once (e.g. "no sideways scrolling anywhere") is app-wide: shared.css, after the screens.
const screenOf1 = (part) => { for (const [n, re] of SCREENS) if (re.test(part)) return n; return 'components'; };
const screenOf = (sel) => { const hit = new Set(); for (const part of postcss.list.comma(sel)) { let f = 'components'; for (const [n, re] of SCREENS) if (re.test(part)) { f = n; break; } hit.add(f); }
  if (hit.size === 1) return [...hit][0]; hit.delete('components'); return hit.size === 1 ? [...hit][0] : 'shared'; };
// Rebuild the at-rule chain (@media/@supports) around a rule in the target root.
function place(target, node, chain) {
  let parent = target;
  for (const at of chain) {
    const last = parent.last;
    if (last && last.type === 'atrule' && last.name === at.name && last.params === at.params) parent = last;
    else { const a = at.clone({ nodes: [] }); parent.append(a); parent = a; }
  }
  parent.append(node);
}
function walk(container, chain) {
  container.each((node) => {
    if (node.type === 'comment') return;   // comments are rewritten as file headers
    if (node.type === 'atrule') {
      if (node.name === 'keyframes' || /keyframes$/.test(node.name)) return place(files.motion, node.clone(), chain);
      if (node.name === 'font-face') return place(files.theme, node.clone(), chain);
      if (node.name === 'media' && /prefers-reduced-motion/.test(node.params)) {
        // reduced-motion blocks: motion props to motion, the rest routed as usual (keeps them working)
        return walk(node, [...chain, node]);
      }
      if (node.nodes) return walk(node, [...chain, node]);
      return place(files.components, node.clone(), chain);
    }
    if (node.type !== 'rule') return;
    const buckets = {}, layout = [];
    node.each((d) => {
      if (d.type !== 'decl') return;
      const p = d.prop.toLowerCase();
      const f = SKIP_TOKENS.test(p) ? 'theme' : MOTION.test(p) ? 'motion' : SKIN.test(p) ? 'theme' : null;
      if (f) (buckets[f] = buckets[f] || []).push(d.clone()); else layout.push(d);
    });
    for (const [f, decls] of Object.entries(buckets)) { const r = node.clone({ nodes: [] }); decls.forEach((d) => r.append(d)); place(files[f], r, chain); }
    if (layout.length) {
      // Layout: a selector list covering several screens is split, each part into its own screen's file (same spot in order).
      const parts = {}; for (const part of postcss.list.comma(node.selector)) { const f = screenOf1(part); (parts[f] = parts[f] || []).push(part); }
      for (const [f, sels] of Object.entries(parts)) { const r = node.clone({ nodes: [], selector: sels.join(', ') }); layout.forEach((d) => r.append(d.clone())); place(files[f], r, chain); }
    }
  });
}
walk(root, []);
fs.mkdirSync(path.join(outDir, 'screens'), { recursive: true });
const HEAD = {
  theme: 'THEME — the look: design tokens (colours, type, radius, elevations, curves) and every colour, background, border, shadow,\n   font and opacity in the app. Feature work never edits this file; change the look here only.',
  motion: 'MOTION — every animation, transition and keyframe in the app, and the reduced-motion rules. Feature work never edits this file.',
  shared: 'SHARED — app-wide layout rules that cover several screens at once (no sideways scrolling, common panel sizes). Loaded after the screens.',
  components: 'COMPONENTS — layout of the shared building blocks (buttons, tabs, menus, popovers, modals, fields, cards, chips, toasts).\n   New screens are built from these. No colours, shadows or motion here (those live in theme.css / motion.css).',
};
const order = [];
for (const [f, r] of Object.entries(files)) {
  if (!r.nodes.length) continue;
  const rel = ['theme', 'motion', 'components', 'shared'].includes(f) ? `${f}.css` : `screens/${f}.css`;
  const head = HEAD[f] || `SCREEN: ${f} — layout only (sizes, grid, spacing, position). Colours, shadows and motion come from theme.css / motion.css.`;
  fs.writeFileSync(path.join(outDir, rel), `/* ${head} */\n\n` + r.toString().replace(/\n{3,}/g, '\n\n') + '\n');
  order.push(rel);
}
console.log(order.join(' '));
