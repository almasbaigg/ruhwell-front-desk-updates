<!-- AGENTS.md: the same rules as CLAUDE.md, for Codex and any other coding agent. Kept identical (test/v394 checks). -->
# Ruhwell Front Desk

A local Electron desktop app for Ruhwell Med (telehealth psychiatry, Texas). Maria Baig PA-C uses it every day on her
MacBook; Almas Baig MD develops and tests it on Windows. It reads RxNT (schedule, prescriptions, To-Do, billing),
RingRx (texts and calls) and Gmail, and puts the day's work in one calm, color-coded place.

## Rules that never change
- **Patient data stays on the computer.** Nothing patient-related is sent anywhere except texts and emails the user sends on purpose.
- **Patient email only from hello@ruhwellmed.com.** The app checks Gmail lists it as a verified Send-as address and refuses to send otherwise (never falls back to admin@).
- **Sending hours.** Texts/emails to patients go out only in Settings → Sending hours (default 8 AM–8 PM Mon–Sat) unless the user picks "Send now anyway". Scheduled items are never sent twice; one caught mid-send is shown as "Check this one".
- **RxNT is read-only, with one exception.** The app never writes prescriptions, charts, payments or anything else into RxNT. Every item has "Open in RxNT". The writes allowed: uploading a received fax PDF to a patient's Documents, one at a time, after Maria confirms the patient name and DOB shown from RxNT (Almas, 2026-11-20); and a Patient Portal reply Maria types and confirms (Almas). Nothing else.
- **Alert texts never include patient names** (or drug names).
- **No passwords handled by Claude.** The user signs in to RxNT, RingRx, Gmail and Doximity themselves (the app may save them encrypted, as asked).
- **Updates keep the user's sign-ins, settings and data.** They live outside the app (Mac: ~/Library/Application Support/Ruhwell Front Desk; Windows: %APPDATA%\Ruhwell Front Desk).
- Name is always **Ruhwell Front Desk** (and the practice is **Ruhwell Med**).

## Where the code lives (one repo, Almas, Dec 14)
- Everything is in the public repo `almasbaigg/ruhwell-front-desk-updates`: the code and the build workflows on branch `source`,
  the update feed (`latest.yml`, `latest-mac.yml`, Windows setup) on branch `main`, installers on GitHub Releases.
- Work on `source`, commit and push there. `main` is written only by the release workflow (never edit it by hand).
- The old private repo `ruhwell-messenger` is retired (archived; its history stays there). `ruhwell-diagnostics` stays private and separate.
- The repo is public: never commit patient details, keys, tokens or the Google key file.
- Back end layout (3.9.4): `main.js` wires things up (window, tray, accounts, settings, start-up); its parts are in
  `main/*.js` (sync planner in `main/sync.js`, RxNT reading queue in `main/reader.js`, sending, faxes, email, comms, reminders, …), each `module.exports = function setup($)` called once from main.js with what it uses. Shared helpers in
  `shared.js`; what an RxNT status means in `renderer/js/visit-status.js` (used by both the back end and the screens).

## Releases: Windows and Mac are always the exact same version
- Changes are logged in `CHANGES.md` and committed, but **nothing is built or published until Almas asks for a build.**
- A release builds Windows and Mac from the same commit and version (`.github/workflows/release.yml`, run manually in the
  public repo `almasbaigg/ruhwell-front-desk-updates`, branch `source`). The update feed is only updated if **both** succeed.
- Update feed (main branch of that repo): `latest.yml`, which points Windows at `RuhwellFrontDesk-Setup.exe` on the GitHub Release (over 100 MB since 3.9.5, so it can't live on main; Windows installs on restart),
  `latest-mac.yml` (Mac downloads `RuhwellFrontDesk-<arch>.zip` from the GitHub Release `v<version>`, unpacks it and swaps
  itself in on "Restart to update"; downloads made by the app aren't flagged by macOS). DMGs and zips are attached to the Release.

## Building the Mac version on Maria's MacBook (only when GitHub's Mac machines are stuck)
Do this only for a version Almas has already asked to release, so both computers stay on the same version.
1. Get the code for that version: `git clone --branch source https://github.com/almasbaigg/ruhwell-front-desk-updates.git` into the connected
   `RuhwellBuild` folder (or `git pull` if it's already there). Check `package.json` "version" matches the version asked for.
2. Needs Node 22 and Apple's Command Line Tools (already installed on her Mac). Then: `npm ci && npm test`.
3. Build: `npx electron-builder --mac dmg zip --arm64 --x64 --publish never` → `dist/RuhwellFrontDesk-arm64.dmg`/`.zip`, `-x64.dmg`/`.zip`, `latest-mac.yml`.
4. Publish: attach both DMGs, both zips and `latest-mac.yml` to the GitHub Release `v<version>` (the Windows part should already be
   there), and commit `latest-mac.yml` to the main branch of `ruhwell-front-desk-updates` (normal push, never force-push).
5. Install on her Mac: open the arm64 DMG, drag to Applications (replace), then double-click "First open on Mac" once.
   If macOS asks to allow Keychain access, click "Always Allow". Her sign-ins and data stay.
Don't change app code from the Mac build chat. Code changes happen in Almas's chat and come through a release.

## Code map
- `main.js`: app shell, window, accounts, settings, start-up. `main/*.js`: its parts (see "Where the code lives").
- `watcher.js`: schedule alerts (confirmed cancellations, corrections, cancel+rebook = reschedule, delivery tiers, click targets).
- `rxnt-reader.js`: hidden RxNT windows (schedule, EHR To-Do counts, prescriber dashboard, Billing alerts and unposted payments, portal messages).
- `faxrecords.js`: what was done with each fax, for backups (no fax content). `main/reader.js` `closeIdle`: closes the hidden RxNT window when quiet.
- `rxtasks.js`: prescriptions/To-Do/billing state, Schedule II flag, payment review flags.
- `timer.js`: the sidebar timer (runs in the background, menu-bar countdown). `updater.js`: Windows and Mac self-updates.
- `store.js`: encrypted, crash-safe saving; data that can't be unlocked is never overwritten.
- `faxes.js`: Doximity fax inbox (hidden signed-in window, PDFs encrypted on disk). Filing into a chart: `rxnt-reader.findChart` + `uploadToChart` (the only RxNT write; needs Maria's pick + confirmation, then verifies).
- `activity.js`: 90-day activity log (no names, no secrets). Settings → Records.
- `gmailapi.js`: Gmail through Google's sign-in (internal OAuth app in Google Cloud project `ruhwell-front-desk`; key .json loaded once per computer in Settings, kept encrypted, never in the repo). Inbox, threads, mark read, archive, send with attachments. `outbox.js`: Send later + sending hours for texts and emails. `renderer/js/emails/`: text (cleaning), schedule (when to send, Scheduled list), compose, read-style (how a received email looks), view; `emailsettings.js`: Settings → Email + Sending hours.
- RingRx read sync: reading in the app PATCHes `/voicemails/<id>` `{voicemail:{status:'read'}}` (what RingRx's site does); RingRx "read" shows as read/listened in the app. RingRx voicemail `duration` is milliseconds.
- `comms.js`, `ringrx.js`, `gmail.js`: texts, calls (spam list, listened/answered marks, voicemail audio via `/voicemails/<id>/voice_payload`), email. `checklist.js`: checklist (plain-language times, repeats, Top 3) and day-page notes.
- Shared UI rules: Texts/Emails/Calls/Faxes use the same filters (Needs you · Unread · All · Sent/Done · Spam) and show Read/Done times; one Message window (Text | Email tabs). Settings has four tabs (Connections · Messages · Alerts · App). Today shows saved data first with per-panel freshness.
- `tracking.js`: Tracking lists (no-shows/courtesy, reviews, billing notes), encrypted, never logged. `renderer/js/tracking.js` is its screen.
- `main/cleanup.js`: website files of the hidden windows (caches only, never sign-ins). `main/actionlog.js`: logs every screen request (never its contents). `main/daytext.js`: the day's schedule by text (no names). `main/chat.js`, `main/followups.js`: Team Chat, new-account follow-ups.
- With each release: read the daily checks and Problem or Idea reports, build what they ask for, then remove the addressed reports from `ruhwell-diagnostics`. GitHub Releases are deleted by Almas only.
- `renderer/js/pick.js` (3.15): our own list for every `<select>` and picker for date/time inputs; the real control keeps its value and events, so write plain `<select>`/`<input type=date>` as usual. `openModal` in core.js sets where a window grows from; the movement is in `looks/new/motion.css`. Lists animate by themselves (`looks/new/motion.js` watches rows by `data-id`/`data-p`/`data-phone`).
- Spacing: use `--s1..--s5` (4/8/12/16/24) and `--ctl` (32) from `looks/new/layout.css`; every page has the same shelf + header frame.
- `renderer/js/touches.js` (3.14.1): switch squash, `holdConfirm` (hold to delete / send at odd hours), `skeletonRows` + hand-over, `progressButton` (done only after the sender or RxNT confirmed), menus that grow from the button pressed. Behaviour only; movement is in `styles/motion.css`, colours in `styles/theme/base.css`.
- Look: one look since 3.14.2 (Classic removed, Almas, Dec 26). `renderer/js/look.js` = the hooks features call (`lookMove`, `lookView`, `lookToday`). The look is in `renderer/looks/new/`, one job per file: `type.css` (all text, macOS-style: one font, three sizes 20/13/12, two weights 400/600), `colors.css`, `layout.css`, `motion.css`, `art.js` (drawings), `motion.js`, `shelf.js` (behaviour); linked in index.html after the base styles, `test/v314.test.js` enforces the split. The checklist and notes live in the right panel (`#sidepad`), shown on Today and the Inbox pages only (Almas, Dec 26). Teal sidebar, sage right panel and top strip, the work area always the lightest; the shelf stays, out of focus, until a box is finished. No pure white: warm cream page and cards (Almas, Dec 30). The open Inbox tab is solid teal. Keep it quiet: cards with a hairline, one accent (teal), terracotta only for urgent, no boxes inside boxes.
- `renderer/looks/new/`: the look. type/colors/layout/motion .css (each only its own thing), `art.js` (big drawings), `icons.js` (small drawings, one per meaning), `pictures.js` (puts them on buttons, tabs and menus by their words; screens never do it themselves), `motion.js`, `shelf.js`. `renderer/js/resize.js`: panel widths.
- `renderer/styles/`: theme/ (tokens.css = the one :root of colours and fonts, base.css, ios.css, brand.css = the look), motion.css (all motion), components.css, screens/*.css (layout only). Feature work never edits theme/motion; `test/v392.test.js` enforces it. See `renderer/styles/README.md`.
- `renderer/`: one page app. `js/today-data.js` + `js/today-lanes.js` + `js/today.js` (home, one scope, loaded in that order), `js/pad.js` (checklist + notes), `js/rx.js` (RxNT), `js/faxes/` (list, preview, filing, print, open; loaded in that order), `js/clock.js`, `js/peek.js` (patient side panel, read only), `js/texts.js`, `js/calls.js`, `js/settings.js`.
- Electron 45 (3.9.5). safeStorage's sync methods are deprecated (removed in 46): move to the async ones before upgrading again. The Mac app is self-signed ("-"): macOS can refuse its pop-ups; main.js shows refused ones inside the app.
- Tests: `npm test` (must pass before any release). `test/e-*.test.js` run the real code with fakes (sending, fax filing, reminders); add one for any risky change.

## Style
iOS look (Almas, Dec 14, 3.9.5): Apple system font (SF Pro on Mac, Segoe UI on Windows), page #f2f2f7 with white cards, hairlines, capsule buttons, iOS status colours (red #ff3b30, orange #ff9500, green #34c759), no bounces. Ruhwell teal (#006d70) is the one accent. Colours and fonts live in theme/tokens.css; the iOS structure in theme/ios.css; Ruhwell identity in theme/brand.css (Ruhwell iOS, 3.9.6). Outgoing patient emails keep the Ruhwell brand fonts.
Built for an ADHD-friendly day: urgency colors (red → amber → green), the most urgent thing first, few things at once, visible time, no clutter.
