# Styles: look and feel, kept apart from features

The look of the app lives in its own files. Feature work (new screens, new buttons, changes to how something works)
doesn't touch them, so a feature change can't break the theme or the animations, and the theme can be changed
without touching features.

| File | What's in it | Who edits it |
|---|---|---|
| `theme.css` | Design tokens (`--teal`, `--e2`, `--r-md`, `--spring`…) and every colour, background, border, shadow, radius, font and opacity in the app | Only a look-and-feel change |
| `motion.css` | Every animation, transition, keyframe and transform origin, plus the reduced-motion rules | Only a look-and-feel change |
| `components.css` | Layout of shared building blocks: buttons, tabs (`seg-toggle`), menus, popovers, modals, fields, cards, chips, toasts | Rarely; new shared pieces only |
| `screens/*.css` | Layout of one screen each: sizes, grids, spacing, position | Feature work |

Files load in the order in `ORDER` (theme first, motion last), and `index.html` loads exactly that list.

## Rules (checked by `test/v392.test.js` before every build; a failed check means nothing ships)

- `components.css` and `screens/*.css` hold layout only: no colours, backgrounds, borders, shadows, fonts, opacity,
  animations or transitions. Use the components and the theme's classes and tokens instead.
- Feature code in `renderer/js` doesn't set colours, shadows or animations inline.
- `!important` outside theme/motion is counted per file and can only go down.
- A new screen gets its own `screens/<name>.css`, added to `ORDER` and `index.html`.
- Motion is the app's own: `--spring` for things arriving, `--glide` for things moving, short durations,
  transform and opacity only. The press, tab thumb, peek and section-entry springs come from `motion.css` and
  `renderer/js/feedback.js`.
