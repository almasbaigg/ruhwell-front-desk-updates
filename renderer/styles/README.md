# Styles: look and feel, kept apart from features

The look of the app lives in its own files. Feature work (new screens, new buttons, changes to how something works)
doesn't touch them, so a feature change can't break the theme or the animations, and the theme can be changed
without touching features.

| File | What's in it | Who edits it |
|---|---|---|
| `theme/tokens.css` | The one `:root`: every design token (colours, fonts, radii, shadows, curves) and the font files | Changing the palette or fonts |
| `theme/base.css` | The look of every part of the app (colours, backgrounds, borders, shadows, fonts, opacity) | Look-and-feel changes |
| `theme/ios.css` | The iOS structure of the look: white cards, hairlines, capsules, grey fields, segmented controls, frosted sidebar, Messages-style rows | Look-and-feel changes |
| `theme/brand.css` | Ruhwell identity on top: warm page, teal accent, terracotta/amber/sage urgency, serif greeting, section icon colours | Re-branding |
| `motion.css` | Every animation, transition, keyframe and transform origin, plus the reduced-motion rules | Only a look-and-feel change |
| `components.css` | Layout of shared building blocks: buttons, tabs (`seg-toggle`), menus, popovers, modals, fields, cards, chips, toasts | Rarely; new shared pieces only |
| `screens/*.css` | Layout of one screen each: sizes, grids, spacing, position | Feature work |

Files load in the order in `ORDER` (the four theme files first: tokens, base, ios, brand; motion last; later files win), and `index.html` loads exactly that list.

## Rules (checked by `test/v392.test.js` before every build; a failed check means nothing ships)

- `components.css` and `screens/*.css` hold layout only: no colours, backgrounds, borders, shadows, fonts, opacity,
  animations or transitions. Use the components and the theme's classes and tokens instead.
- Feature code in `renderer/js` doesn't set colours, shadows or animations inline.
- `!important` outside theme/motion is counted per file and can only go down.
- A new screen gets its own `screens/<name>.css`, added to `ORDER` and `index.html`.
- Motion is the app's own: `--spring` for things arriving, `--glide` for things moving, three shared speeds (`--quick`, `--move`, `--open`),
  transform and opacity only. The press, tab thumb, peek and section-entry springs come from `motion.css` and
  `renderer/js/feedback.js`.

## The look (`renderer/looks/new/`)

The app has one look since 3.14.2. These files sit on top of the ones above, after `motion.css`:
`type.css` (all text sizes and fonts), `colors.css` (colours, surfaces), `layout.css` (sizes and places), `motion.css` (movement),
`art.js` (drawings), `motion.js` and `shelf.js` (behaviour). Every rule starts with `html[data-look="new"]`.
`test/v314.test.js` checks the split before every build.
