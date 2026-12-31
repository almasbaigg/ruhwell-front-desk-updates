# Ruhwell Front Desk — changes

## OPEN LIST (not built yet; kept current)
Still to build:
- NEXT BUILD (Almas, Dec 14): the unfinished items from 3.9.3. Each with a behaviour test; risky ones in their own small build.
  1. RxNT prescription tabs: make sure the rows read belong to the tab that was asked for (a slow tab could show the previous tab's rows); if not sure, keep the counts and mark details incomplete (review 3 #22). Needs a live RxNT check.
  2. Patient Portal: built in 3.9.8 (reads every unread or recent conversation; an incomplete read keeps what was there). Still needs a live RxNT check with more than 300 conversations.
  3. Backups: fax filing records built in 3.14.3. Still to do by hand: test a restore into a clean profile on a real computer (with the encryption recovery).
  4. Outbox: done in 3.14.3 (counts and lists no longer unlock attachments).
  5. Connection status per part: done (Settings in 3.14.3).
  6. !important: 67 left in layout files (most in states the automatic checks can't reach: menus, timer, peek); remove the rest by hand, checking each state.
  7. From reviews 4–5: done in 3.9.8.
  8. Before Electron 46: done in 3.9.8 (new keychain calls). Still check pop-ups on Maria's Mac.
  9. Clock city: done in 3.11.
  10. From review 7, left: visual checks at 1024/1280/1440 as screens change. File splits: faxes, emails and the clock done in 3.14.3; settings, texts and main/sync.js stay whole until one needs real work.
  11. RxNT sign-in: 3.11 handles the "back to sign-in" stop, narrows "wrong password", fills and submits the sign-in window, and logs each session end. Next: read a week of session-end logs; ask RxNT (Almas emailed; ticket #531332 pending a reply from him).
     Almas, Dec 14: nobody used the admin RxNT login elsewhere today, so these sign-outs aren't a second session. More likely RxNT ending the session on its own (idle limit, or while the Mac sleeps and the keep-alive can't run), so the fix is quiet sign-in getting back in reliably; the next build also logs when and why each sign-out happens (time since last keep-alive, Mac asleep or not), no patient data.
     Almas chose (Dec 14): smarter quiet sign-in + one-click recovery for the next build; he is asking RxNT about API access and session limits.
     Dec 14 evening: a third sign-in by hand; RxNT asked for no code, but Maria had to type the password herself: the visible sign-in window fills only the code, never the saved username/password (rxnt-reader signIn). Next build: it fills the saved sign-in too and submits it by itself (once), so no click is needed; only if RxNT's last answer looked like a wrong password does it fill and wait for Maria's click (repeated wrong tries can lock the account). Almas, Dec 14: why press Sign In at all?
     Plan (Almas, Dec 14): (a) quiet sign-in handles the "back to sign-in with her email" page and retries a few times with growing pauses, backing off if it keeps getting signed out; (b) narrower "wrong password" check, still stopping for a real one; (c) an "Open RxNT" button that opens full RxNT inside the app (same sign-in as the app, like the existing Open in RxNT buttons), so using RxNT never signs the app out; (d) Almas asks RxNT about one-session-per-login, a staff user for the app, and "remember this device".
  12. From Maria's Mac daily check (Dec 15): done in 3.11 (wrong-password check, email count, website cache).
  13. Done in 3.11.1 (cache cap, Today fix, diagnostics breakdown). Still open: (d) slow reads, after the next daily check shows the breakdown; check the 80 MB cap applies to the hidden windows.
  14. Done in 3.11.1: feedback logging and resend. Ask Maria how she sends ideas (sidebar Problem or Idea?) and whether she sees "Sent. Thanks".
  15. Team chat: done in 3.12 (Google Cloud set up Dec 23). Next: check it live on both computers.
  16. New-account follow-ups: done in 3.12. Next: check the first runs on Maria's Mac (diagnostics show whether RxNT's chart data lists appointments: 'followups chart checked'). If it never does, every follow-up waits for her OK; find another way to confirm no booking.
  18. Read receipts in Team Chat: built in 3.14.3 (a small eyes reaction, also visible in the Google Chat app; both computers need 3.14.3). Next: check it live on both.
  21. Drawings on empty and welcome screens: done in 3.14.3.
  22. One look since 3.14.2. Next: watch smoothness and memory on Maria's MacBook in the daily checks. Later: the base styles still carry rules only Classic showed; thin them out carefully, screen by screen.
  25. Spacing review (Dec 30): built in 3.14.3, except opening the first fax by itself (left out: opening a fax marks it as read).
  26. Fax downloads that fail: 3.14.3 says and records why. Next: read the reasons in the daily check (Almas's PC had 4, Dec 10-18) and fix the cause.
  27. From ChatGPT's second review (Dec 30), checked against the code. All built in 3.14.3. To watch in the next daily checks on Maria's Mac: how long Contacts takes now (does going back bring the letter's list again?), whether closing the idle RxNT window lowers memory, and 'idle close off' (it stops itself for a week if a sign-in is asked right after).
  28-39. Built in 3.15.0 (tabs, text sizes, fax rows, sync line, switch colours, more life, spacing, RxNT Tasks, Settings, windows and pickers, Texts and Portal apart, right panel). To watch: smoothness and memory on Maria's MacBook with the new animations; the four faxes on Almas's PC (what reason Retry gives); re-read fax senders with missing first letters.
  40. Top tabs: bring the pictures back (Almas, Dec 31, on 3.15.0; logged only). They hide in any window under 1400 px wide, which is too early. Keep them at every size where they fit: go by the room the tabs really have, not the window's width; make them a little smaller (about 18 px) and tighten the gaps first, and drop them only when the six tabs would otherwise be cut off. Check with two-digit counts at 1040, 1180, 1280 and 1400, checklist panel open.
  41. Foot of the sidebar looks cluttered (Almas, Dec 31, on 3.15.0; logged only). Seen: two logos one above the other while syncing (the small filling one and the real one), "Version 3.15.0" broken over two lines, and three different left edges. Plan: the status line uses the same icon column and text start as Problem or Idea and Settings; while syncing a small ring fills where the dot is, no second logo; a thin line and 12 px of space, then the logo alone; the version goes to Settings, App (and shows when pointing at the logo). "Restart to update" keeps its place above. Check at narrow and short windows and on the Mac.
      Also (Dec 31, second screenshot): a problem is cut off ("RxNT: can't confirm ..."). The line gets short wordings that always fit: "Synced 2 min ago", "Syncing 5 of 6", "RxNT is late", "RxNT sign-in needed", "Offline". Pressing it opens a small card above it with each account and each RxNT part, when it was last read, what's wrong in plain words, and Check Now or Sign In. "Late" is amber and only here; a sign-in is terracotta and also shows at the top of the page.
      MERGED (Almas, Dec 31: "could these two be merged, the logo area serves the purpose for both"; replaces the separate status line and the lone logo above): one block at the foot. The logo mark is the status: it fills like a cup while syncing, is whole when synced, has a small amber or terracotta dot when something is late or needs you. Beside it "Ruhwell Med", and under that the short status in small text. Press the block for the details card (accounts, Check Now or Sign In, version at the bottom); the round arrow stays at the right. Narrow sidebar: the mark with its dot. The logo keeps its own colours and shape, only the fill level moves. Sidebar text can't be selected by dragging (the version was highlighted in his screenshot).
  42. Icons everywhere (Almas, Dec 31, on 3.15.0; logged only: "more icons, icons everywhere please"). One set, one line weight, one size (15 px in buttons and switches), the same icon for the same thing in the whole app.
      Switches: To Do, All/Inbox, Sent/Outgoing, Done, Spam, Later; Day/Week; Settings tabs; Contacts, Tracking and New Message switches. Buttons: Scheduled texts/emails, Archive, Reply, Retry, Open in RxNT, Preview, Fix It, Open Contact, Cancel stays plain. Page titles: the page's own drawing beside the title. Fax types and email groups (referral, insurance, pharmacy, records...), RxNT Tasks groups, Next up rows (call, text, portal, fax, email, note), menu items, window titles, patient panel rows (visit, phone, email).
      Words always stay beside the icons, except where there's really no room (then a tooltip and a label for screen readers). Drawings in colour only for places (tabs, boxes, titles); everything else is a plain line icon, so it doesn't get busy. Goes with 40. Test: no switch or main button without an icon; widths still fit at 1040.
  43. The icons in 42 are little drawings like the shelf, not line icons (Almas, Dec 31; replaces "plain line icon" in 42). His reason: teach people each picture now, with its word beside it, so later the picture can stand in for the button.
      One family in its own file (`looks/new/icons.js`): flat shapes, the shelf's colours, drawn for 18-20 px (3 or 4 shapes at most, no thin detail), each with its own outline so it's told apart by shape and not only colour. One meaning per picture, in the whole app: e.g. To Do = tray with a paper, Sent = paper plane, Done = stamped check, Spam = bin with a lid, Later = moon (the hourglass means Timer only, 44), Reply = curved letter, Archive = box, Retry = watering can or round arrow, Open in RxNT = the pill bottle with an arrow, New Text / New Email = bubble / envelope with a pencil, Scheduled = calendar with a clock.
      Must read on cream, sage, teal and the dark sidebar, and when greyed out. Show Almas the whole sheet first, at real size, before it goes in.
      Later step (not now): pictures only, one place at a time, starting with the ones used most (Reply, Done, Later), with a tooltip and a setting to show the words again. Always keep the word on: Send, Delete, Save to Chart, Sign Out, and anything that can't be undone.
  44. Timer, picture only, beside the clock (Almas, Dec 31: "closer to the clock"; replaces the checklist-card idea). An hourglass drawing stands just right of the clock face, at its foot, about 30 px; the clock stays centred. Press it: the same timer choices open. Running: the sand falls, the minutes left show under it, and a thin teal arc on the clock's rim shows the time left; the last minute turns terracotta; done: it tips over once with the usual alert. On every page, since the clock is. Las Vegas gets the whole row under the date. Narrow sidebar: the hourglass sits under the small clock. Tooltip and label "Timer"; Mac menu-bar countdown unchanged; the sand stops with Reduce Motion.
  45. Where the drawings go, page by page (Almas, Dec 31: "where else do you plan to put in vectors and icons?"; adds to 42 and 43). Sidebar: small versions of the box drawings for every page. Today: one per Next up row (call, voicemail, text, portal, fax, email, note to sign, payment); To send; visits by state (confirmed, checked in, seen, no-show). Calls: missed, answered, outgoing, voicemail. Texts/Portal: templates each with their own. Faxes: one per type, on the row and its filter. Emails: groups, attachments by kind. RxNT Tasks: groups and each task kind. Schedule: visit states, telehealth. Contacts: parent, do not text, birthday, phone, email, next/last visit (also in the patient panel). Tracking: no-show, review, billing note. Activity Log: one per kind of event. Settings: each account and section. Windows: one beside each title. Pop-ups: the drawing of where it came from.
      Not here: message and email text, patient names, warnings about safety or signing in (plain words with one warning sign), and never two pictures on one row. A row's picture takes the place of the initials circle or a word tag, not an extra thing beside them.
  46. Settings becomes just the gear (Almas, Dec 31; asked, proposal): out of the menu list, into the merged block at the foot (41), at the right after the round arrow. Same gear drawing as the Settings page title; lit while Settings is open; turns a little on hover; tooltip and label "Settings"; keyboard reach kept. Problem or Idea keeps its words, so Maria keeps using it. Narrow sidebar: gear, arrow and logo one above the other. Links that open Settings unchanged.
  47. Switch drawings (Almas, Dec 31, on the Calls switch; details for 42 and 43). To Do = tray with a paper, All/Inbox = stacked papers, Outgoing/Sent = paper plane, Done = stamped check, Spam = bin with a lid, Later = moon. On Calls, Outgoing = handset with an arrow. Order and place the same on every page. Now: drawing and word on all of them. Where there's no room (and later everywhere, once people know them): only the open one shows its word, the others are drawings that open to their word when pointed at or reached by keyboard; the switch keeps its total width so nothing beside it moves. A count always stays visible, words or not. Drawings read on sage and on the teal pill.
  48. FIRST in the next build: menus are a box inside a box (Almas, Dec 31, on "Left today"; logged only). Cause: brand.css styles both the pop-up (`.popover`) and the list in it (`.menu`) as a card with a border, shadow and blur, so every menu opened through `#popover` shows two edges: Left today, templates, reminder and Later times, timer, clock cities, visit actions, Next up "more", email templates. Missed in 3.15 because the window pictures opened only the `.more-menu` kind.
      Make every menu one kind, the same as the drop-downs in pick.js: one card, 4 px inside, rows 32 high, the picture on the left, the count on the right, sage under the pointer, small muted title. Counts in plain teal; terracotta only for what's late (pink bubbles on every row say everything is urgent). The seven duplicate menu animation rules in styles/motion.css become one.
      Left today: rows split what's new from older ("Faxes 2 · 22 older"), so it adds up with "14 things left · 32 older" above it. "Schedule changes" keeps its row.
      The picture check opens every place that uses `#popover`, `.more-menu`, `.later-pop` and the date pickers.
  Not doing: keyboard focus trap in dialogs (Almas, Dec 2). Ask the vendors (not code): official RxNT/Doximity API or sign-in options.
- Repos: review-1.5.0 and review-1.5.2 branches still in the public updates repo (delete by hand on GitHub; my delete was blocked).
- New portal conversation from the app: 3.9.2 notes RxNT's own "send" call (address + field names only) while RxNT messages are open in the app. Next step for you: Messages → Patient Portal → New Message, send one new message in RxNT; the next daily check shows the call, then the app can do it itself.
- After each release, delete reports/diagnostics in ruhwell-diagnostics that the release addressed (none open for 3.9.3).
STANDING RULE (Almas, Dec 5): feature changes never touch theme/motion; new screens use the shared components and theme values only (enforced by test/v392.test.js before every build).
Scratched by Almas (Dec 1): durable outbox, recipient model, backups review, two-computer duplicate reminders, cancel+rebook across restarts. Dec 2: Mac pass closed (Almas: Mac check done).

## 3.15.0 (released Dec 31): one design (Almas, Dec 31)
- Every page has the same frame: the same shelf with tabs, the title on the left, its controls on the right (all 32 high), cards of one kind. One spacing scale (4, 8, 12, 16, 24). Left edges and heights are measured on every page at five window sizes.
- Texts and Portal are two places, each with its own box, tab, sidebar line and count. The switch between them is gone.
- Windows grow out of the button you pressed and fold back into it. All of them share one title, field, button and footer style. New Email laid out again.
- The app's own drop-downs and date/time pickers instead of the computer's. Keyboard works as before (arrows, Enter, Escape, typing a letter).
- Right panel: the checklist hangs on a clip with a plant that grows as tasks are done; notes are a pad whose page turns when the day changes. Smaller text there (12).
- Text: 20 / 13 / 12 (was 22 / 14 / 12).
- The sync line is at the foot of the sidebar. When an account needs you, a slim line says so at the top of every page, with Fix It.
- Switches (To Do / All / Done...): sage strip, solid teal pill, count bubble.
- Top tabs: the teal slides from tab to tab; tabs keep their width and never overlap.
- Lists: the new list comes from the side you're heading to; a finished row folds away (only once it's really gone); a new one eases in with a glow. Voicemail has small bars that follow the voice. The next visit warms up in its last 10 minutes. Everything is off with Reduce Motion; the quiet movement rests when the window is hidden.
- Today fills the window: Next up shows as many as fit; six boxes.
- RxNT Tasks: each group on its own panel, the busiest one widest; three or more payments to review fold under one line. "Charged twice" only when the amounts match, otherwise "2 charges on 12/23". Clicking a name there opens the patient panel (RxNT writes the last name first).
- Next up no longer says "0 min" for billing: the real age when RxNT gives one, otherwise nothing.
- Faxes: the row shows its date next to Retry; the same printer picture on every row is gone. A sender missing its first letters is read again, and until then the city is shown.
- Settings: one centred column. Team Chat's hint goes once you're signed in; Doximity shows its account; "faxes not downloaded" opens Faxes.
- Cold greys left from older designs are warm now.

## 3.14.3 (released Dec 30): polish pass and faxes that didn't download (Almas, Dec 30)
- Softer: no pure white. Page, cards, windows, menus and writing boxes are warm cream, a step apart.
- The open tab at the top is a solid teal tab instead of an underline.
- Text, macOS-style (Almas): one font everywhere (no serif titles), three sizes (22, 14, 12) instead of four, two weights instead of six, even letter and word spacing. Headings inside a page are the normal size in semibold.
- Today: Next up lists the next three things; a click moves one up (it never does the action by itself). The five boxes are smaller. "Review & Send" stays on the "To send" line when there's room.
- Faxes: the biggest groups and More instead of four rows of filters; the date is on the row, so about ten fit instead of four.
- Messages: full names in To Do (the "Needs Reply" tag is gone there, since everything in that list needs one). Lists start level with the open item.
- Team Chat: shows "Maria" instead of "Teammate" when only one other person is on the team. Check Now sits by Send.
- Settings, Accounts: two lines per account, a narrower card. Save Changes shows there only when something was changed.
- Checklist: circles line up with the title; "since" stays on the line when it fits. More room around "Las Vegas".
- Faxes that didn't download: the row says so with a Retry button; the app says why (asked to sign in, page didn't open, no download button, took too long, not a PDF or TIF, no longer there). Doximity shows "Working · 4 faxes not downloaded". The daily check counts them and the reasons, no patient details. A second way to find Doximity's download button.
- Emails: newsletter-style emails fell apart into loose white boxes with big gaps. They now show as clean text in one column; hidden preview lines are left out, real tables stay tables. An email always opens at the sender's line.
- From ChatGPT's second review (all confirmed in the code first):
  - Faxes: a file that arrived late, for a fax no longer open, could be kept and printed under the open one. It's now dropped. (Saving to a chart always used the right file.)
  - Notes: typing right after switching days could save that text under the new day. The box now waits for the new day's page, saves run one at a time, and a failed save keeps its day.
  - Emails: an empty cell in a real table keeps its place (values could slide under the wrong heading); the message no longer leaves a growing blank space.
  - Schedule: a slow, older day could wipe the newer one and leave it "Loading". Opening a day reads it once, not twice.
  - A click during a page change is only handed on to the app's own tabs and text boxes, never to Send, Delete, Done, a checkbox or Save to Chart.
  - RxNT: one read per day shared by the background and a click; clicking through days doesn't pile up read-aheads; a schedule time-out no longer closes the window while Contacts is using it; Contacts keeps finished letters even when it stops on an error.
  - Memory: fax pages far from the screen give their picture back, and leaving Faxes frees the document. The daily check now says which read was running at the memory peak (looked at every 20 seconds).
  - Doximity: the list moves on as soon as older faxes appear (up to 1.2 s saved per step); Retry and the regular check never download the same fax at once.
  - Tabs fit with three-digit counts at every width from 1040; Contacts keeps two columns in small windows; clearer keyboard outline; the clock works once a minute instead of every second.
- A fax sender's capital C read as "(" is put back (new faxes).
- The rest of the list, all in this build (Almas, Dec 30: "do everything"):
  - Patient side panel: click a patient's name (Today, Schedule, Texts, Portal, Calls, Emails, RxNT Tasks) and their details slide in: next and last visit, phone, email, what's waiting, the last contacts, Message and Open Contact. It only shows; it changes nothing. A name two patients share isn't clickable where the app can't be sure.
  - Team Chat: "Seen" under your newest message once the other person has had the chat open in front of them. It uses a small eyes reaction, which also shows in the Google Chat app.
  - Contacts: opens charts from the letter's list already on screen instead of searching the letter again for each one. The chart number is still checked every time; if RxNT doesn't bring the list back, it searches as before.
  - The hidden RxNT window closes after 3 quiet minutes outside office hours when nobody is in the app, and when the computer sleeps. If RxNT asks for a sign-in right after, it stops doing that for a week.
  - Backups keep what was done with each fax (filed, done, not for a patient, spam, not sure), never the fax or its text. After a restore a filed fax isn't offered again and an unsure one says to check the chart first.
  - Settings, Accounts: RxNT shows each part with its own time (Schedule, Prescriptions, Portal messages, Patients), the late one marked.
  - Drawings on empty screens and the welcome screen.
  - Faster badges: counting scheduled messages no longer unlocks email attachments.
  - Code: faxes, emails and the clock split into smaller files; the prescription reader and received-email styles moved to their own places; unused .tile and .fx-bg styles removed.

## 3.14.2 (released Dec 26): one look; the shelf comes back, softly; colour on the left (Almas, Dec 26)
- The Classic look is gone, with its start-up question and the Look card in Settings (Almas: "delete the old design and keep this one"). A computer still on Classic opens in this look after the update. Its code stays in git history (3.14.1).
- Left panel is teal with light text and the open page in ivory, so it no longer blends into the page. The right panel and the top strip are one soft sage; the work area in the middle is the lightest.
- The shelf, window and objects are back in a short strip. They're out of focus with soft lights behind them, so they read as background. An object turns sharp when its box is finished; the cat comes when all are.
- Counts on the Inbox tabs are in small round bubbles (teal on the open tab, none at zero).
- Today: the five boxes are larger in a tall window (less blank space below). Next up no longer says "waiting" twice.
- Windows: the minimize and close buttons no longer sit in their own beige box. Check on Almas's PC.

## 3.14.1 (released Dec 26): a calmer New look and five small touches (Almas, Dec 26)
- Colours: one quiet wall all day (the time of day shows only in the window), white cards with a thin line, teal for actions, terracotta only for urgent. The peach, yellow, blue and green boxes are gone.
- Text: 27 sizes cut to four (25, 16, 14, 12.5), one font; the serif is used only for the page title. All in one new file, `type.css`, with a test that keeps other files from setting text.
- Top: about half as tall on Today and the Inbox pages. No light beams, no lamp, no faded objects; an object appears on the shelf only when that box is finished. The date shows once. Tabs are a small icon and a name with a line under the open one.
- Right panel: only on Today, Calls, Messages, Faxes, Emails, Team Chat and RxNT Tasks. Hidden on Schedule, Contacts, Tracking, Activity Log and Settings. The checklist is a white card and the notes a sheet of lined paper, so it no longer blends into the page.
- Buttons: white with a thin line instead of beige pills. RxNT Tasks cards: no icon box, buttons side by side.
- Fixed: the clock's edges were cut off; the search button in Notes was cut off; the "7 days" menu had no arrow; "1 cancelled" was cut off in Visits & Follow-ups; the sun stayed above the hills after sunset.
- Classic keeps its look (it gets the touches below too).
- Five touches from a video Almas liked, in both looks. Behaviour in `js/touches.js`, movement in `motion.css`, colours in the theme:
  1. Switches stretch a little as they slide.
  2. Hold to confirm: delete a template (with Undo), delete a billing note, "Hold to Send Now Anyway" outside sending hours. A quick click does nothing. Works with Space or Enter held; a screen reader gets a question instead.
  3. Grey placeholder rows while a page loads, which hand over softly to the real rows.
  4. A button becomes its own progress bar: sending several texts, saving a fax to a chart. It says done only after the sender or RxNT confirmed. "Keep Working" closes the window and the sending goes on.
  5. Menus grow from the button that opened them. The white pill on tabs glides a little smoother.
- Not taken from the video: magnetic buttons, a search box that hides, tilting sliders, the heart.
- Daily checks Dec 23–26 read: Patient Portal and schedule reads failed after the Mac slept and recovered by themselves; website files stay under their limit. Keep watching: app memory on Maria's Mac (typical 1.3 GB, highest 3 GB) and slow reads (faxes 98 s, contacts 104 s).

## 3.14.0 (released Dec 23)
Almas, Dec 23: "you can go ahead with the build ... on the start up give option to change look ... better animations ... keep the animations, styling, vectors, layout in separate files".
- Two looks: Classic (as before) and New. Asked once when the app opens (clicking one tries it on; Keep This Look saves it), and in Settings → You & Alerts → Look. Per computer. Classic loads nothing of the New look.
- New look, Today: a wall with a window (the sun where it really is, sunset and night by the real time in College Station, the moon in its real phase), a shelf, Next Up, the visits, and five drawn boxes with one count each and no red. A finished box puts its object on the shelf; all five done brings the cat. A box that couldn't be checked says "Not checked yet", never Done.
- New look, other pages: the inbox pages keep the five boxes as tabs with a Today button; Schedule, Contacts, Tracking, Team Chat, Activity Log and Settings each have their own drawing.
- The checklist and notes are a full-height panel on the right on every page except Settings (Almas), also in Focus mode.
- Movement: the box you click grows into its page and folds back, tabs hop up, the next conversation slides in, objects land on the shelf; leaves, steam, clouds and the cat move quietly. A click during a move ends it and still counts. The quiet movement rests when the window is hidden or the battery is at 30% or less; all off with Reduce Motion.
- Files: renderer/looks/new/ (colors, layout, motion, drawings, behaviour apart), checked by test/v314.
- The app's RxNT and Doximity window (Almas: "back and refresh not working"): none of the buttons on its bar ever worked, because the browser blocked the way it passed clicks on. Back, Forward, Refresh and Open in My Browser now work, are grey when there's nowhere to go, and have the usual keys (F5, Alt+arrows, Cmd+R). A page with unsaved work asks before leaving.
- Both looks: a small sun or moon on the sidebar clock and on the second city; the second city's time is readable in the evening (it was near-white); Focus and Wrap Up no longer overlap; the same patient's two pending prescriptions show once with ×2.
- Schedule (Almas: "why does it say Not Checked In, we saw this guy"): RxNT stays on Booked when nobody presses check-in, and the app's "Not Checked In" read as if they weren't seen. Now it says "Still Booked in RxNT" with a hover explanation and a Mark as Seen button (this app only; nothing is written to RxNT; ids only, kept 120 days). A visit whose note is signed in RxNT shows as Seen by itself; the app can read that only on the visit day, so older days need Mark as Seen. A cancel or no-show in RxNT always wins. A note only started shows "Note started" and isn't taken as proof.
- Tracking (Almas: captions confusing, hover help): No-shows says the rule at the top, asks one plain question ("Did they tell you at least 24 hours ahead?") with Yes, No Charge / No, It Was Late, and says what the answer leads to. "Courtesy Used" is now "Free One Used". An (i) beside the tabs explains the chosen tab on every Tracking page.
- The Review request button on the Schedule was cut off and sat too low; past days said "Seen today".
Tested in the real app with made-up patients: every page in the New look, 1040 to 1728 px wide, real clicks, switching both ways. Not yet seen on a real MacBook.

## 3.13.0 (released Dec 23)
Almas, Dec 23: "release the new version and add the chat animations like iOS ... aggressively log pretty much everything ... clean up the mess ... make sure the website doesn't pile up".
- Team Chat like Messages: a sent message leaves the box at once, rises into place with a soft whoosh and says "Sending…" until Google has it; a received one pops in with two soft notes while the chat is open. One that fails stays with Try Again / Remove (same message id, never posted twice). Follows Settings → Alert Sound and the computer's Reduce Motion.
- Text Me My Schedule (Maria's idea, Dec 23): visit times by text, no names, to the alert number. In the morning (Morning Summary time, the default), the night before at 8 PM, both, or off (Settings → You & Alerts). Once a day, only from the computer that sends scheduled texts. A sleeping Mac can't send in the morning; up to 3 hours late it still goes, after that it's skipped.
- Website files: the weekly clean never ran since 3.11.1 (its first line had ended up inside a comment, so it stopped with an error that was swallowed). Rewritten (main/cleanup.js) and tested on real folders: at start-up when over 250 MB or a week old, and every 6 hours while running when over 250 MB. Only throwaway page copies go; sign-ins and cookies stay.
- Action log: every request a screen makes is logged (name, time, worked or why not; never what was in it), plus button clicks (ids only), chat, schedule texts and clean-ups. Repeats are counted; routine reads only when slow or failed. The daily check has a new "What was done (last 3 days)" part. Limits: 6 MB a day, 60 MB and 30 days in all.
Tracking made clearer (Almas, Dec 23: "this tracking thing is confusing me").
- No-shows follow the written policy (welcome packet: 24 hours' notice, $75, first one waived). Before, every cancellation and reschedule counted, however early, so people could show under To Charge by mistake. Now a no-show or RxNT "late cancellation" counts; a change the app saw 24+ hours ahead doesn't; a shorter gap, or an old reschedule whose original time wasn't kept, asks "Was it late?" (the app only knows when it noticed). Reschedules now keep the original visit time. Tabs: Needs You / Courtesy Used / No Charge. "Mark as Charged" makes clear the app doesn't charge.
- New Accounts: plain wording (Welcome, Check-in, Last note), three tabs instead of four, nobody listed twice, and anyone who booked or got in touch leaves In Progress right away. On a computer that doesn't send texts it's a preview with no buttons (Stop there never reached Maria's Mac).
- Reviews: a line with how many were asked and reviewed; reviews Google emails about (admin@ Gmail) are matched to a contact or parent by full name and suggested, never marked by themselves. Google's email wording is not confirmed yet: check the "reviews google emails" log line.
- Billing Notes: the empty screen says they're separate from RxNT billing.
- Tabs with no count are even on both sides.
Tests: v3122, v313 (v3111 updated).

## 3.12.1 (released Dec 23)
Everything from Dec 23 is in (Almas: "make sure all the changes are done in the next build"). All tests pass.
- Focus mode: a Focus switch at the top of Today. On: every box (Calls, Messages, Faxes, Emails, Visits, RxNT Tasks, Checklist, Notes) is covered by its own big icon and one count; only Next Up shows in full. Click a box to open just that one; Cover All covers them again. If more comes in under a cover, its count turns red ("new"); nothing opens by itself. Off again the next morning.
- Calmer Today:
  - Red is for today: faxes are never red just for waiting (amber after a day). Anything over a week old (not a patient's own call or text) goes quiet: grey, at the end of its box, and not in "things left" ("· 20 older" instead). A patient's call or text over a week old is amber, not red.
  - Newsletters and mass mail (sent to a list) aren't To Do unless starred or from someone we know; they stay in Inbox, counted.
  - Each thing once: Next Up isn't repeated in its own box; the same item twice (same name and line, e.g. two identical RxNT rows) shows once with ×2; the progress line no longer repeats the next visit (it's on the sidebar card and in Visits) and says how long the work takes instead ("about 25 min of work · 3 quick ones fit before the next visit").
- Settings always opens on Connections (sign-ins) from the sidebar.
- Team Chat: no more check loop after an error (the screen asked for a new check after each failed one); the log says why a check failed.
Not changed: empty Checklist/Notes boxes keep their size (Focus mode covers them).
Tests: v3121; v3100 updated.

## 3.12.0 (released Dec 22)
Two new features (Almas, Dec 22: "add those two features however you like and release it"; everything already there keeps working, all tests pass).
Team Chat:
- New Team Chat in the sidebar: everyone who has the app can message each other. A Google Chat space on the practice's Google Workspace ("Ruhwell Front Desk Team"), so the history is kept and it also shows in the Google Chat app on phones.
- Its own sign-in (Settings → Connections → Team Chat), separate from Email: each person signs in with their own @ruhwellmed.com account (Almas: almas.baig@, Maria: admin@). It asks Google for chat permissions only, so it can't read or send email; the Emails screen stays on admin@ / hello@.
- The first person to sign in makes the space and adds the other; "Add a Teammate" adds someone new. Sends go once (a retry after a timeout can't post twice).
- Checked every 15 s while open, every minute otherwise. Unread count on the sidebar; pop-ups say who wrote, never what. Recent messages kept encrypted on the computer.
- One-time setup in Google Cloud (project ruhwell-front-desk): turn on the Google Chat API and fill in its Configuration page (name, avatar, description).
New-account follow-ups:
- For people who made an RxNT account but never booked (new charts the app noticed, last 4 months). A kind text, or email if there's no phone, at about 3 days, 2 weeks and 4 weeks; the last one gives a date two weeks later when the new-patient file is closed. Then they're listed as ready to close.
- Stops by itself when they book (a visit anywhere, or an appointment in RxNT), text or call us, or reply STOP. Texts Maria sent them herself count as earlier follow-ups.
- Goes out by itself only when RxNT's own appointment list for that chart was just read and is empty; otherwise it waits for Maria's OK (one pop-up, no names). Sending hours, do-not-text and "never twice" all apply (through the outbox). Only from the computer that sends scheduled texts (Maria's Mac).
- Tracking → New Accounts: each person, when the account appeared, every follow-up (when, text or email, status), what's next, and Stop / Resume / Send. Ready to Close: Open in RxNT and Closed / Mark All Closed (Maria makes them inactive in RxNT herself; the app doesn't change RxNT).
- Monday weekly report pop-up (counts only). Settings → Messages → New-Account Follow-ups switches it off.
Tests: e-chat, e-followups.

## 3.11.1 (released Dec 21)
Fixes from Maria's Dec 21 daily check and Almas's PC (Almas: "fix the bugs and release a better version").
- Today: the "hasn't updated since" line no longer crashes when a part has never updated (13 crashes Dec 15-17).
- Disk space: each website cache (the hidden RxNT and Doximity windows) is capped at 80 MB. The cache clean also clears service workers, runs once right away, and clears all website data of older RxNT logins (never the current one; sign-ins and cookies kept). Cause found on Almas's PC: the RxNT window's cache was 340+ MB in 2,000+ small files and refilled within days.
- Diagnostics: website data listed by owner (this RxNT login, older RxNT login, Doximity, other) with the biggest storage kinds; memory logged by process kind with windows open/hidden.
- Problem or Idea: every report is logged (sent, or why not). A report that can't be sent is saved, encrypted, and sent with the next check, marked as written earlier. Maria said she kept sending ideas, but none arrived after Dec 8 and her logs show no failed sends.
- Gmail and Faxes wait quietly while the saved data is still locked (Mac keychain not answered yet), instead of logging "nokey" and "failed" (Dec 15 and 17).
Tests: v3111.

## 3.11.0 (released Dec 15)
Includes everything planned for 3.10.1. Review 8 (ChatGPT, Dec 15; each finding checked against the code; tests e-review8, v231, v240) and Maria's Dec 15 daily check. Almas: "go for 3.11 and release it".
Conversation safety:
- The reply box belongs to one number. Opening B while a refresh of B was running could leave A's reply box under B's conversation (3.10.0). Now a refresh only keeps a reply box that belongs to that number, and Send checks that the reply box, the conversation on screen and the recipient are the same number, or sends nothing.
- A refresh no longer takes the reply box out of the page: typing, input methods, the cursor and the selection carry on.
- Drafts are kept as you type, under the number they belong to, with a revision, so a late "sent" only clears what was sent, and never another conversation's text. A failed refresh keeps everything and says "Your reply is still here."
- Mark Done (Messages, Today, Calls, Done & Next, a sent reply) covers only up to the newest message that was on screen; one that arrived meanwhile stays new.
- Done & Next: one press at a time; if Maria moved to another conversation meanwhile, it leaves her there; the next one is chosen after the save. It's the one main button when another conversation is waiting (Mark Done is in More then).
- Follow-up reminders are made by the sender once RingRx accepted the text, for texts sent now, scheduled or held for sending hours, once per text. A reminder that can't be saved never changes "Text sent". The follow-up tick clears after that send.
RxNT sign-in:
- The scheduler passes through RxNT's sign-in address on the way in; only a sign-in page that stays 8 s counts as signed out (it counted at once).
- When RxNT sends the app back to sign-in with her email (the stop in the diagnostics), the saved login is filled in right there and the schedule checked again, in the same window. Still stuck: retried after 15 s, then 45 s.
- "Wrong password" only from RxNT's own error message on the form (help text about locked accounts set it off: 3x on Dec 14). Old marks from the broad check are cleared once.
- The sign-in window fills the saved login and submits it by itself, once; after a real "wrong password" it only fills it in and waits for the click.
- Keep-alive keeps its answer (ok, sent to sign-in, error, timeout) and logs changes; each session end is logged with minutes since sign-in and since the last good keep-alive, online and asleep or not. Errors in sign-in diagnostics are fixed kinds only, never error text.
Today, Wrap Up and more:
- Status by part: when a part hasn't updated (or keeps failing), one line says which and since when, that the rest is current, and offers Retry or Sign In. Wrap Up uses the same list.
- Wrap Up: no all-clear while tomorrow's schedule hasn't loaded; schedule changes and account status reads are named when they fail; an older Today refresh can't replace the last good answers. "A few things need checking".
- Email: Today's count and the To Do list agree (the count included mail from other @ruhwellmed.com addresses).
- Quick Capture: Return that picks an input-method suggestion is left alone; text typed while saving stays.
- Scheduled: skipped duplicates aren't counted.
- Clock: when the computer is in another time zone, the big clock is labelled with that city (e.g. New York) and College Station shows next to Las Vegas; at home, as before.
- Website data for the RxNT and Doximity windows (1.3 GB on Maria's Mac) is trimmed once a week; sign-ins kept.
- 1024 px: the conversation header always shows the patient's name and number; the follow-up choice keeps its words ("Remind me tomorrow if they don't reply"). "Link Contact" instead of "Identify Number". Empty Contacts filters are hidden.
- GitHub: build copies are kept 1 day (3 for test builds); they had filled the free storage.
Not taken from review 8 (with reason):
- Turning off the 30-day keep of RxNT's sign-in cookies: it's what keeps Maria signed in across restarts; the new session-end log will show whether RxNT ends sessions anyway.
- One recovery "controller" rewrite: the same rules were added to the existing pieces (one sign-in at a time, sign-out cancels, wrong password stops); a full rewrite later if the logs show a need.
- Patient side panel: later, on the open list.

## 3.10.0 (released Dec 14)
Review 7 (ChatGPT, Dec 14; each finding checked against the code; tests e-review7, v3100) and Almas's go-ahead ("go for 3.10 and release").
Steadier:
- Messages: a refresh of the open conversation keeps the reply box itself, so letters typed while it loads, the cursor and the selection stay (letters typed during a refresh could vanish).
- Drafts are kept per conversation: switch to another and back, and what you typed is still there until it's sent.
- Only the newest Messages read fills the list (a slow older one could put rows back).
- Wrap Up never says "all caught up" if Scheduled or part of Today couldn't be read, or tomorrow's schedule hasn't loaded; it says which. Opened from the evening pop-up, it waits for Today instead of a fixed delay.
- Today: each source stands alone. One that fails keeps its last good answer and is named in Wrap Up; the rest still updates.
- Quick Capture adds one task per Return (holding Return could add two).
- Moving old saved files: the original comes back on any failed check after the move (one kind of failure skipped it).
- Outbox counts come from one read (was six reads of the same file per change).
Look:
- Welcome greeting is white on teal again (a general heading colour made it dark).
- Messages tabs: one highlight (two slid at once).
- Switches: whole-pixel 2 px inset, 160 ms glide, keyboard focus ring. Tabs glide under labels that stay still.
- Wording: "Select a conversation/email/fax", "Delivery unconfirmed", "Send Feedback". Wrap Up: "You're all caught up" / "Still checking" / "Before you go". Fax reader empty state uses a fax icon.
New:
- Done & Next in a conversation: marks it done (with Undo) and opens the next one waiting for a reply, in the order shown. Never sends.
- "Follow up tomorrow if no reply" in the reply box (the same checklist reminder as the send window; it checks itself off when they reply).
- Today's visit line says how long until the next visit and how many quick ones fit.
Not taken from review 7 (with reason):
- Colder wording ("7 items remaining", "deferred twice", no "Working late, Maria?"): keeps Ruhwell's warmer voice.
- Patient side panel in conversations: a bigger build; needs the strict patient matching from 3.9.9 first. On the open list.
- More file splits (shell, core, emails, settings, sync, texts): next cleanup build, one at a time with a test per seam.

## 3.9.9 (released Dec 14)
Almas's test notes (Dec 14) and review 6 (ChatGPT, Dec 14; each checked against the code; tests e-crypto, e-sending, e-review4, v399).
From testing:
- Activity pill: a white block covered part of it (the sidebar status style leaked in). Fixed. A quick sync now shows only in the pill ("Syncing · 3 of 7"); the sync card appears when you ask for a full sync or if something fails.
- Texts / Patient Portal switch sized to its labels like the other tab groups.
- Messages and Calls show the RingRx number texts go out from, not the login.
Sending safety:
- STOP: if replies haven't been fully checked on this computer (or not for over 30 days), nothing is sent until the full 90-day reply check finishes.
- A text is sent only after a note of it is saved; if that note can't be saved, nothing goes and the batch stops.
- A "not sure" text sent right away is kept in Scheduled as "Check this one" (it was forgotten once the batch ended). The message says "Couldn't confirm it went out. Check Sent", never "didn't send".
- If the app closes mid-batch, the texts it never reached are listed as not sent (they were dropped). After "Try again" on locked data, this recovery runs too.
- Backups include sends in progress and unfinished immediate texts; a restore brings them back as "check this one".
- Gmail: a retry after an expired sign-in re-checks sending hours and the sign-in; a check that finishes after a sign-out can't show "connected".
- Signing out of Doximity or RxNT closes a sign-in window that's still open; it can't report success afterwards.
Saved data:
- A missing key file next to saved files never gets a new key (they'd never open again): everything stays locked and nothing new is saved until the key is back.
- A saved file is opened before it is first written over; if it won't open, it's locked, not replaced.
- Moving old files: the new copy is checked before it replaces the file, and the original comes back if anything is off. Very old files with no header move too.
- The upgrade backup is deleted only 30 days after a start where everything moved with the key open (a Keychain refusal could have deleted it).
- Anything read before the key opened is read again once it does.
Today:
- Visit briefings only when the number or name belongs to that visit's own patient (RxNT id or chart).
- An older refresh can't replace the patient list a newer one is using.
- A conversation counts as read once it's on screen; if it can't load, the pane says so and works again.
- Wrap Up: never "All done" while an account is still checking; a send to check is counted once. The evening pop-up uses the same email count as Today (starred included).
- A send to check can't be put off with Later.
Look (review 6): section icons in one quiet teal (colour now means urgency), conversation text 15 px on a warm background with teal sent bubbles, grouped Wrap Up list, one empty-state style, one motion rhythm (messages fade in without the header or reply box moving, rows fade without sliding, dialogs 200/190 ms).
Cleanup: 787 CSS settings that were always overridden by a later identical rule removed (screens compared pixel for pixel). RxNT reader split into rxnt/ (prescriptions, EHR extras, chart upload, portal); starting texts and settings in defaults.js. No change in behaviour.
Not taken from review 6 (with reason):
- Keyboard focus trap in send and filing dialogs: Almas decided against it (Dec 2); every send and filing still needs its own confirm click.
- Narrow fax-card layout: the cards already fit at 1024 px in our checks; will revisit with a screenshot from Maria's MacBook.

## 3.9.8 (released Dec 14)
One larger build so everything can be tested in one sitting (Almas, Dec 14). Tests: e-sending, e-faxes, e-review4, v398.
Safety and reliability:
- Sending: each text in a batch is written to a small send journal on disk before it goes. If the app or computer stops mid-send, the next start shows those as "not sure" (never re-sent by themselves).
- Gmail: an older sign-in can't overwrite a newer one; signing out cancels a sign-in in progress.
- Doximity: signing in or out stops a fax check in progress; no background check runs during a manual sign-in.
- Fax filing: if the chart couldn't be read before uploading, nothing is uploaded and it says to try again.
- Backups also keep scheduled and "not sure" sends (restored as "check before sending"), email templates and saved files.
- Patient Portal: every unread or recent conversation is read; if the list looks cut off, what was there is kept.
- Gmail To Do: if some emails couldn't be read, the list counts as not checked (never "Emails clear").
Today and Schedule:
- "Not sure it went out" sends stay on Today in red until checked in Scheduled.
- Morning line under the greeting until the first visit: accounts ready or which need a look, visits and first time, sends to check, charts missing info.
- End of day: a "Wrap Up" button from 30 minutes before closing, and the evening pop-up opens the same screen: what's left by section (each opens it), sends to check, accounts that couldn't be checked, what's scheduled, tomorrow's first visit.
- A To-send row is removed only after "done" is saved. Only the newest Today refresh paints. The item you were on keeps focus when lanes refresh.
- Visit briefings use only sure matches (a shared phone number or shared name adds nothing).
- Schedule: a visit that moved gets its reminder text refilled with the new time (unless edited by hand) and is unticked; a corrected (typed) number is used to check earlier texts and reviews.
- Contacts lists every patient (was cut at 600).
- Texts: opening a conversation no longer flashes "Opening…"; the old one dims and can't be used while the new one loads. A refresh keeps your place when reading older texts.
- Reduce Motion: the visit timer ring appears and clears at once.
Saved data encryption (needed before Electron 46, which removes the old keychain calls; Almas, Dec 14: do it now):
- One random data key, locked by the Mac Keychain / Windows with the new calls (datakey.bin). Every saved file is locked with that key (AES-256-GCM, "RFE3").
- On the first start, older files are moved over one by one and each is checked after writing. The originals stay in "Encryption upgrade backup" for 30 days. A file that can't be moved stays as it was and still opens.
- If the Keychain says no, everything stays locked and nothing is saved over it; the key is never replaced. "Try again" opens it.
- The Mac may ask once to allow the Keychain ("Always Allow"). Signing in again is not needed, but any sign-in that doesn't open can simply be redone.
- Going back to 3.9.7 or older after this: those versions can't open the new files (they show as locked, nothing is lost).

## 3.9.7 (released Dec 14)
From review 5 (ChatGPT, Dec 14; each checked against the code; tests e-review4, e-sending, v397):
- STOP: one definition of a STOP reply everywhere ("STOP!!" counts). The STOP check is now the last thing read before a text goes (a STOP that came in during the history read was missed). It looks back to the last time replies were actually processed and saved (30 days if never), not just to the last time the list arrived.
- Scheduled batches: the same text to the same number is removed before the batch is saved, so no retry or restart can send a twin; a skipped twin is marked so it's never retried.
- A scheduled text whose patient record is gone only goes to the same patient (same chart or RxNT id), never to whoever has the number now.
- Damaged settings: every save keeps a last-good copy, which is used if the settings file is damaged (also valid JSON that isn't settings); with no good copy, only a save made in Settings can write over it, so start-up bookkeeping can't save defaults.
- Only a Mac sends scheduled texts (Windows can't be switched on).
- Today: "All caught up" can't cover newer work that arrived while it was loading. "Emails clear" (and the others) only when that service was actually read; otherwise "not checked". A count-only RxNT group ("3 labs") marked done comes back the next morning.
- End of day: runs once in the 90 minutes after closing (the Mac may sleep through the minute), and counts portal messages, faxes, emails, sends to check and accounts that couldn't be checked (then never "All done"). Tomorrow's reminder pop-up counts only visits that will happen.
- Scheduled emails check sending hours right before Gmail gets them. A welcome email that couldn't be scheduled with its text now says so. A second Send while one is still going leaves the window usable. "N of M sent" no longer counts "not sure" ones as sent. RxNT sign-out closes a quiet sign-in under way.
- Problem reports: short and non-English names and any 4+ digit numbers are removed; if the patient list can't be read, the typed text stays on the computer. The dialog says exactly what's removed.
- Today shows email subjects without &amp; and similar codes.
- Look: calmer shadows (one plane; depth for menus and dialogs), warmer frosted sidebar and menus (plain under Reduce Transparency), readable badges, placeholders, small text and avatar initials, one quiet teal icon style for the lower Today panels, quieter Next up time, warm unchecked-in visits, calmer chips, Settings status badges and Tracking rows. Menus open from their anchor, a done row fades up, busy icons stay still, all off with Reduce Motion.
Not taken from review 5 (with reason):
- Portal replies as a second RxNT write: Almas allowed them (each after confirmation); CLAUDE.md now says so.
- Two columns up to 1360 px instead of 1440: four columns at 1360–1440 were the cramped look Almas reported; kept 1440.
- Watcher pop-ups on a computer without system notifications: the same alerts are already in the app's alert list.

## 3.9.6 (released Dec 14)
Ruhwell iOS look and the theme in four files:
- The iOS layout, icons and calm motion in Ruhwell's colours: warm page, teal accent, terracotta/amber/sage urgency, Ruhwell serif for the greeting and welcome, section icons in the palette.
- Theme split by job: styles/theme/tokens.css (the one place colours and fonts are defined), base.css, ios.css, brand.css. Same look, checked screen by screen.
Safety fixes from review 4 (ChatGPT, Dec 14; each checked against the code, tested in e-review4 / e-sending / v396):
- STOP: the check right before a text goes must succeed (if RingRx's inbox can't be read, nothing is sent and it says so), and it reaches back to the last good read (3 days if unknown), so a STOP that came in while the Mac slept still blocks the text.
- Signing out of RingRx while a text is being checked stops it.
- The send window: Send, Schedule and Cancel switch each other off at once (mouse or keyboard), so a text can't be both sent and scheduled, and "Nothing was sent" is only said when true.
- The same text to the same number twice in one batch goes once; each scheduled recipient has its own id for its sent/not-sure mark.
- A scheduled text whose patient record is gone is held for a person, unless exactly one patient owns that number.
- Restoring a backup keeps a do-not-text from either copy, and never brings another computer's settings (who sends scheduled texts, who uses it, window, sign-in state).
- "Send now anyway" counts for that moment only: an automatic retry later follows sending hours. The welcome email that goes with a text follows sending hours unless "Send now anyway" was picked.
- RingRx: an older sign-in or refresh can never change the saved sign-in after a newer sign-in or sign-out. RxNT: a quiet sign-in waiting for the network is cancelled by a sign-out or by the person signing in, and the person's sign-in closes any hidden quiet sign-in window.
- A send whose result couldn't be saved becomes "not sure" (never re-sent) on the next check, instead of sitting stuck until a restart.
- A chosen welcome packet that can't be opened blocks the email instead of quietly sending the bundled one.
- Damaged settings are kept aside and scheduled sending waits (sending hours could otherwise fall back to the defaults).
- Pop-ups on a computer with no system notifications show inside the app. "New" tag on new patients now really set. Scheduled counts show what's still to go. A batch over 200 is refused, not cut. Two-line previews that are cut off open on hover.
Design and motion fixes from review 4:
- Search fields are one capsule (the field inside drew a second grey fill). Secondary text, times and placeholders darker (readable). Empty panes without boxes. List section headers calm grey. Today's banner without the square behind it; Next up tag dark text on a soft tint. Schedule's today ring teal (no orange). Clearer primary button hover/press.
- No bounce left: presses settle without growing, icons don't pop on hover, the shared --spring curve no longer overshoots, filter changes only fade slightly (nothing when the tab is already shown or with Reduce Motion), segmented controls move in 0.2 s, fold-outs open at once with Reduce Motion.
Not taken from review 4 (with reason):
- Gmail alias with no verification status: that is how Google Workspace reports a domain alias, and hello@ is one; refusing it would stop patient email. Kept the exact-address, same-domain check.
- Names in the Activity log: Almas decided (Dec 13) the log keeps names; it stays local and encrypted.
- Problem report text: it already removes known names and numbers; still asks people not to type patient details. Left as is.

## 3.9.5 (released Dec 14)
- Update feed: with Electron 45 the Windows installer is 125 MB, over GitHub's 100 MB file limit, so it now stays on the GitHub Release and latest.yml points there (the first 3.9.5 run built fine but couldn't publish the feed, and the workflow hid that; it now fails loudly).
- Electron 33 → 45 (33 was out of support with known security problems) and electron-builder 26. Checked: tests, every screen (same pixels apart from text smoothing), quick capture, backups, diagnostics, fax PDF preview, a packaged build. On the Mac, Electron 42+ sends pop-ups through Apple's notification centre, which can refuse an app without a developer signature: if a pop-up is refused, it shows inside the app instead, the Dock icon bounces, and diagnostics note it.
- RxNT sign-in loop fixed (Maria, Dec 14): while someone signs in, nothing else touches RxNT (start-up checks, cookie refresh, keep-alive pings and queued reads wait; the hidden reader closes). The sign-in window takes RxNT to the schedule at most twice by itself, then only when left alone, so a page RxNT shows in between (terms, password notice, practice) can be clicked through. Its steps are logged (pages only, no data).
- Narrow windows: the four bottom cards become 2×2 below 1440 px; tags are whole or just their icon (never cut mid-word); the small sidebar shows the timer as an icon.
- iOS look for the whole app (Almas, Dec 14): Apple's system font, light grey page with white cards, hairline separators, capsule buttons, grey-filled fields and search capsules, iOS segmented controls, frosted sidebar with plain tinted icons, iOS colours for status (red, orange, green), flat coloured section icons, Messages-style rows (two-line preview, time on the right, small urgency dot), no bouncy animations. Ruhwell teal stays the accent colour. New Text / New Message / New Email use the compose icon.

## 3.9.4 (released Dec 14) — code audit and clean-up (Almas, Dec 14). No change to what the app does.
Phase A, safety:
- The quick-capture box gets only the three things it uses (add a task, read a task, close), not the whole app.
- Requests are answered only for the app's own window (and the capture box for its three); anything else is refused.
- Saved files open only if they're documents or pictures (PDF, Word, Excel, images, text…); anything that could run is refused with a message.
- Screens can't change the app's own bookkeeping settings (update history, diagnostics state, one-time markers).
- Old one-time switches retired (they had already run on both computers).
- One repo: code and build on `source` in ruhwell-front-desk-updates; ruhwell-messenger retired. CLAUDE.md/AGENTS.md updated.
Phase B, one copy of each rule:
- What an RxNT status means (seen, no-show, cancelled, moved, confirmed, booked) is now defined once (renderer/js/visit-status.js) and used by the screens, the schedule watcher, tracking and the patient list. Before, four places had their own copy.
- Small helpers (date, phone digits, wait) defined once in shared.js.
- The old browser-window Gmail inbox count (gmail.js) removed: both computers use Google sign-in.
- Unused exports removed.
Phase C, main.js split (2,083 → 549 lines; what's left is the window, accounts, settings and start-up), moved as-is into main/:
- diagnostics, faxes, comms (calls, texts, portal reading), email (Gmail, packet, saved files, templates), sending (outbox and the text sender), backup, reminders (pop-ups), sync (the sync planner and status), reader (the RxNT reading queue and day loading), prescriptions, history, tools (timer, quick capture, patient timeline).
- A leftover second copy of the problem-report text builder removed (the later one was always the one used).
- Today screen split into three files (today-data.js, today-lanes.js, today.js), same order, same behaviour.
Phase E, tests that run the code (not just read it):
- Sending: do-not-text on every number, STOP (also one arriving mid-send or before a retry), locked data stops the batch, failed history write keeps "sent", sending hours (held on Maria's Mac, refused on the other computer), double click sends once, scheduled text to a number no longer on the contact is held; scheduled email with a missing file or changed packet sends nothing; hello@ send-as check.
- Fax filing (the only RxNT write): only after confirming, only into the chart just shown, once, two clicks = one filing, an unconfirmed save is never uploaded again by itself, an unreadable chart never counts as "not there".
- Pop-up reminders: no names in any pop-up, each fires once, cancelled visits skipped.
Checked: all tests (plus new test/v394 and e-*), app start-up and every screen, 64 screenshots at 4 sizes (only the clock differs), quick capture, account/fax/sync/outbox/backup/history reads, the diagnostics file (same output, line for line), backup export/import, and a send attempt (same answer before and after).

## 3.9.3 (released Dec 14)
Safety fixes from the review (ChatGPT, Dec 13; each checked against the code and tested by what it does, test/v393):
- Texts never go twice: in a scheduled batch, a text the app isn't sure went out is never sent again on its own (even if the batch is retried after a sign-out); the item ends as "check this one". A scheduled item is claimed as "sending" and read back before anything goes; if that can't be saved, nothing is sent.
- Do-not-text, STOP and sending hours are checked again right before RingRx gets the text (after sign-in and the history read), and a STOP that arrived minutes ago but wasn't processed yet still counts.
- A scheduled text remembers which patient it's for: if they're marked do-not-text, or the number is no longer theirs, it's held for a person to check.
- Only one computer sends scheduled and held texts (Maria's Mac; Settings → App → "This computer sends scheduled texts"). On the other computer, Send Later for texts isn't offered and an after-hours text isn't queued.
- Patient Portal: a reply RxNT didn't confirm shows "not confirmed, check the conversation", and sending another reply there asks first.
- Restoring a backup never undoes a newer do-not-text or a typed number/email; it only fills in what's missing.
- "Try again" on locked saved data unlocks only files that really open, and reloads them before anything is saved.
- Signing out stops sign-ins and RingRx token refreshes that were already under way.
- Gmail: patient email only when Gmail lists hello@ruhwellmed.com as accepted, primary, or a Workspace alias on the same domain.
- Problem reports no longer take screenshots (they could show patients). Describe it in words.
- Callbacks/snooze data is now encrypted; RxNT item keys no longer contain names (hashed).
Lists:
- Tracking: no 3,000 cap; an RxNT correction (visit back on the schedule) takes the no-show off the count; shared phone numbers are never guessed; To Ask lists only patients who were actually checked in (fills in from now on).
- Schedule changes are cleared only for the exact patient/appointment texted (scheduled texts too), never a sibling on the same number.
- "Done here" on an RxNT item lasts only while RxNT still shows that item; a new request that looks the same shows up.
- Today: a held refresh can't bring back something you just marked done.
- Emails To Do reads every unread/starred email from the last 2 weeks (no 100 limit).
- Scheduled emails: if an attached file can't be opened, or the welcome packet changed since it was set up, nothing is sent and it says why. Template attachments are now saved.
- Billing note edits survive changing the patient; new-patient alerts aren't lost when a contacts read stops early; a schedule refresh re-works who needs a text (a cancelled visit is never left ticked).
Diagnostics, complete (same privacy rules):
- Findings split into "Needs a person" and "Fixed itself"; each with this week vs the week before; "better than the week before" list.
- Computer gone quiet: another computer's daily check 2+ days late.
- Errors say where (file:line), on which screen and after which button; "Screen didn't match" checks (sent text still in the box, done item back on Today, email list vs Gmail count).
- App memory and CPU over the day, sleep stretches, settings changed (names), version and since when, update state, which computer sends scheduled texts.
Sign-in and design fixes (ChatGPT review 2, Dec 13, checked against the code):
- The app never sends a returning user back to the setup screen: if RxNT or RingRx is down or signed out, the app opens anyway and that part shows "needs sign-in" (before, one failed check could lock Maria out of everything).
- Start-up never waits for Gmail.
- RxNT signs back in by itself after an accidental sign-out: 15 s, 1, 3, 5, then every 10 minutes, and soon after the computer wakes (before, only once at start-up, so it could stay "sign-in needed" for days, as the daily checks showed). Never after a deliberate sign-out, a code/extra step, or a wrong password; never while someone is signing in by hand.
- Doximity signed out keeps its Sign In button (it said "Paused" with no way back).
- Gmail: a To Do list that didn't load shows as a problem instead of "connected"; RingRx's account check asks RingRx now, not a 30-minute-old answer; a token refresh that finishes after a sign-out saves nothing.
- Pop-ups about schedule changes say what happened and when, never a patient's name (same rule as system notifications).
- Narrow windows: header buttons wrap instead of running off the edge (New Text was cut off at 1040 px); the Texts/Portal switch shrinks. Today cards give the name the room ("Quest Dia…" instead of "Qu…").
- Contrast: counters and the selected To Do / Sent / Spam tabs use the darker end of their colours (white text readable), counters no smaller than 11 px.
- Sync card rows stop spinning once they're done; opening Changes (or Refresh) no longer makes the whole schedule glide; Reduce Motion now wins over every menu and popover.
From ChatGPT review 3 (56 findings, Dec 14; most repeat reviews 1–2 and were already fixed above; the new ones checked against the code):
- Do-not-text blocks every number the patient has (cell, home, preferred, listed, others), in New Text too; before, a blocked patient's home number could get a text.
- A visit never borrows another patient's typed number through a shared phone when its RxNT id or chart differs.
- No patient names in any pop-up: "Text sent", "Email sent", "Reply sent", "Fax saved to the chart" (the name stays in the conversation or list).
- Fax filing: a title you type gets the fax reference added, so "already in the chart?" can't match an unrelated document with the same name and call it filed without uploading.
- Backups: today's backup that can't be read is kept aside, never written over; Export refuses while any saved data is locked (it would be incomplete) and checks the file before replacing the one you picked; a restore never makes a second copy of the same RxNT no-show (which would show as "To Charge").
- Updates: no saved-data change unless the backup just before it worked (tried again next start). Mac: the old app is removed only by the update script after the new one proved it runs, and is only put back if it still exists (an update can't leave neither).
- Gmail: a token refresh that began before a sign-out or new sign-in can't erase or replace the new sign-in.
- Schedule alerts: a no-show stays a no-show when a new visit is booked; a second move of the same visit shows; a cancellation after a visit was put back shows; an incomplete read no longer counts as a good read; "tomorrow" is a calendar day (the night the clocks change was 25 hours).
- A "C" reply confirms only the visit the reminder was about. STOP then START in one read: the message says if the contact is still blocked in the app.
- Prescription alerts: failed sends alert even when RxNT gives only a count; which ones were alerted is saved as a hash (no names in that plain file).
- "Back from Later" notices aren't lost when you put off something else at the same moment.
- The main window only ever shows the app's own page; opened files go to a private temp folder, one subfolder each (same-named files can't overwrite each other), emptied at start-up.
Not done (logged): RxNT Rx-tab timing check (#22) and portal lists over 300 (#24) need live RxNT to test; backups including scheduled items, templates and saved files (#35); fewer outbox reads (#50, minor). Activity log keeps names (Almas, Dec 13).
Cleanup (nothing looks or works differently):
- Unused code removed (old lane sizing, time strip, unused app connections); unused logo file removed.
- Styles: duplicate declarations and unused rules removed (incl. the old time strip and screenshot styles); !important cut from 237 to 67 (each removal checked element by element against the old look in 21 screen states at 4 window sizes, Mac and Windows, plus 64 screenshots; the ones in states those checks can't reach were left in).

## 3.9.2 (released Dec 13)
Fixes from Maria's reports (Dec 7–8):
- Texts: the reply box empties after a text goes out (the refresh used to put the sent text back).
- Emails: To Do now shows unread and starred email (like Gmail's count); a line says how many read ones are still in the inbox, one click away, and what Gmail's own count is.
- Schedule: a Changes button on the Schedule page lists cancellations, no-shows, new bookings and moves still open, each with Done, plus Mark All Done (with Undo). Texting a patient clears their change automatically.
New: Tracking (sidebar, under Look up), all stored encrypted on the computer, never in reports or logs, included in backups:
- Reviews: To Ask (seen in the last 4 months, not asked), Asked (with date; Ask Again after 2 weeks), Reviewed (marked by hand; Google doesn't tell the app).
- No-shows: filled in from RxNT schedule changes (no-shows, late cancellations, cancellations, reschedules), per patient; the first is the courtesy, later ones show under To Charge with Charged / Waive; wrong ones can be removed; Add for one RxNT didn't show.
- Billing Notes: notes with or without a patient, Open / Resolved, edit and delete.
From the daily checks:
- Contacts: when 3 letters in a row don't load (RxNT signed out or slow), the read stops and picks up there next time, instead of failing all 26.
- RxNT quiet sign-in waits for the network after the computer wakes, allows 90 s, and tries once more if RxNT was slow; the daily check now shows the last steps of a failed sign-in.
- Startup error ("userName" of nothing) fixed. Fax files that keep failing are retried every 6 hours after 10 tries (they kept retrying every 5 minutes). The daily check lists the biggest folders in the data folder (Maria's is 1.1 GB).
Left from earlier:
- Today: a refresh while you hover a lane keeps the cards that didn't change (the preview under the mouse stays open); only changed cards swap.
- Schedule page no longer scrolls a few pixels (the hidden selection bar sat 110 px below the panel).
- Patient Portal: New Message opens RxNT messages in the app (see open list).
Look and feel, separated (nothing looks different):
- The one style file is now theme.css (every colour, background, border, shadow, font, opacity and token), motion.css (every animation, transition, keyframe), components.css and one layout file per screen (layout only). See renderer/styles/README.md.
- Checked: computed styles of every element in 21 screen states identical before/after; 64 screenshots (Mac and Windows, 1300 and 1800 wide, hover, menus, timer, Later) identical except the clock.
- Guard test (test/v392.test.js) fails the build if a layout file or feature code sets a colour, shadow, font, animation or transition, if a screen's file isn't loaded, or if !important grows.

## 1.0.1
- New look in the Ruhwell Med palette (teal, sage, terracotta on ivory) with the website's fonts (DM Serif Display, Plus Jakarta Sans); one clean stylesheet.
- Today: balanced layout — summary tiles, Needs attention (first 6, "Show all"), Today's visits, Schedule changes, Checklist, Notes and Inbox (newest unread emails). Texts from unknown numbers are grouped into one item.
- Prescriptions: reads RxNT's Pending, Pharmacy Requests and Rx Tasks (read-only). Filters: All / Pending / Refills / Tasks. "Dr. Baig" filter removed.
- Texts: Needs reply / Inbox / Sent. Opening a conversation clears its dot.
- Calls: Missed filter and missed counts removed (the callback list covers them).
- Gmail opens on admin@ruhwellmed.com, not whichever Google account is first in the browser.
- Alert texts go to the practice's RingRx number unless another number is set.
- Checklist reminder times, Notes, Settings → Sync (intervals, resync per source), contacts file export, fuller backups.
- No user picker: one shared desk; logins and data carry over.
- Settings icon is a gear; sidebar status line opens Settings → Sync.
- Code cleanup: removed unused code and APIs, grouped modules.

## 1.0.2
- Today: Schedule changes / Recent changes panel removed.
- Needs attention more compact (smaller rows, first 5 shown).
- Home page in three clear rows: summary tiles; Needs attention beside Today's visits; Checklist, Notes, Inbox.
- Texts badge counts unread conversations that need a reply and drops as soon as one is opened.
- Prescriptions read in their own hidden RxNT window (max 75 s), so they can't stall the schedule reader or cause "Can't reach RxNT".
- Schedule: days with no visits lay out blocks on the timeline correctly; the empty Clear/Send bar no longer appears; no yellow focus outline on buttons.
- Today fits the normal window with no page scrolling: tiles on top, then Needs attention | Today's visits + Inbox | Checklist + Notes. Each panel scrolls on its own; no "Show all".
- Schedule: message menu is just the templates plus one "Edit message" (or "Write my own"); Custom/Preview removed.
- Bulk-send bar is fully hidden (not just moved off-screen) unless visits are selected.
- Checklist looks like a to-do list (ruled rows, round check circles, "+ Add a task" line); Notes look like lined notepad paper with a margin rule.
- Each Today panel has an icon; Inbox shows the 2 newest unread plus "+N more unread" (opens Gmail).
- Prescriptions fix: RxNT's EHR side must be opened from the dashboard's "Electronic Health Records" card (it sits inside an iframe, which the old reader missed), so the reader now does that whenever the Rx list doesn't load directly, every time, within a 90-second limit. Clear messages instead of an endless "Checking RxNT…": "Couldn't read RxNT · retrying" or "Sign in to RxNT".
- Gmail: one place only — the unread tile (now shows the latest sender). Inbox panel removed; Today's visits gets the full column.
- Prescriptions read from RxNT's EHR dashboard (the same Sent / Failed / Pending / Pharmacy Request tiles you see), then names for pending and refill requests when there are any. Failed sends now show too (tile, Needs attention, and a Failed filter). Tested against the live dashboard: Failed 0, Pending 0, Pharmacy Request 0.
- Sidebar status line is plain status (no click).

## 1.0.3
- One sync clock: schedule, texts and calls, prescriptions and Gmail all update together on the interval set in Settings → Sync (10 min to 1 hour, default 15). No separate faster timers; patient list stays once a day. Sync now button for an on-demand pull.
- Sign-in screen: Gmail step no longer shows the email address.

## 1.0.4

- New patients: RxNT patient list checked every 4 hours; anyone new (portal sign-ups) raises a "New patient registered" alert (computer and/or text, no names in texts) and a Needs attention item with Open patient.
- Alert texts default to the practice line (979) 205-5460 if RingRx doesn't report a number.
- Prescriptions: "Sent" filter shows RxNT's recently sent prescriptions (patient, provider, pharmacy, status) for reference; the count shows on the tile and page header but isn't counted as waiting.
- Prescriptions: Voided list (with reason) and named Failed sends (from RxNT's Recent list) added; filters All / Pending / Refills / Failed / Sent / Voided. Tested against live RxNT: Recent 18, Voided 3 read correctly.
- RxNT To-Do (critical only): lab results to review, unsigned encounters and patient tasks appear in Needs attention when above 0, with Open in RxNT. Read from the same EHR dashboard, no extra syncing.
- Smart sync (replaces fixed intervals): appointments and texts/calls every 15 min in office hours, hourly otherwise; email 30 min / 2 h; prescriptions and RxNT To-Do 1 h / 4 h; patient list 4 h / 12 h. Office hours set in Settings → Sync (weekdays, default 8 AM–5 PM). Opening or focusing the app catches up anything older than 15 minutes. Tray menu: Sync now.

## 1.0.5
- Stays signed in to RxNT: RxNT's sign-in cookies are kept across restarts and updates (they used to be thrown away when the app closed), and RxNT's own keep-alive page is pinged every 10 minutes so the session doesn't time out between syncs.
- No false sign-outs: a single RxNT login page during a sync no longer signs the app out; it re-checks first and only asks you to sign in if RxNT really ended the session.

## 1.2.0
- Needs attention grouped: Prescriptions & RxNT · Patients waiting · Schedule changes · Ready to send · New callers · Patient info to fix. Each group shows 3 with "Show N more". Unknown numbers older than a week drop off here (still in Texts/Calls).
- A cancellation plus a new booking for the same patient at the same time (RxNT moving a visit) is treated as one edit, not two alerts; existing pairs are hidden.
- Notifications show "Ruhwell Front Desk" with the app icon (Start-menu shortcut with the app's ID) instead of "com.ruhwellmed.messenger". Morning note reads "No visits today. Since yesterday: 2 new bookings, 1 cancellation."
- GitHub: every push builds Windows only; Mac builds only when asked (Run workflow → Mac), on the Intel Mac runner because Apple Silicon runners were unavailable.

## 1.1.0
- Windows installer instead of a zip (per-user, no admin, Start-menu entry). Data moves to AppData (copied once from the old folder or its safety copy) so installs and updates never touch it.
- Automatic updates (Windows): checks at start and every 4 hours from the public installers-only repo, downloads quietly, then "Update ready – Restart" in the sidebar; installs on quit if you don't restart. Mac updater to follow once Mac builds work.
- Installer is built on GitHub's Windows machine (needs Windows tools); publish to the public repo once it exists.

## 1.2.0 (also)
- Trustworthy alerts: cancellations/removals must be seen on two reads a few minutes apart; half-loaded reads (a day suddenly losing most visits) are re-checked, not believed; a reported cancellation that turns out still scheduled gets a "Correction" alert. Covered by a new automated test.
- Three alert levels: Now (visit soon; confirmed change today/tomorrow) pops up at once and may text during office hours; Soon is bundled into one notification every 30 min, never texted; FYI stays in the app.
- Urgency colors (red/amber/green edge) on every Needs attention item by type and waiting time; red first; "Next up" card for the single most urgent thing.
- Later button on items: snooze 1 h / later today / tomorrow; numbers not in your patients can be ignored for good.
- Sidebar clock with "Next visit in N min" countdown (amber at 10, red at 5).
- "RxNT work" tab (was Prescriptions): Encounters to sign, Not billed yet (Maria's part, from RxNT Billing), Lab results, Patient tasks as color tiles, then prescriptions.
- Update-ready button in the sidebar.

## Logged (not built)
- RxNT work: Voided list doesn't match RxNT (RxNT shows 3 voided; app shows none). Check the Voided tab read and count; show the voided count in the header like sent.
- RxNT work: the filter bar (All / Pending / Refills / Failed / Sent / Voided) is confusing. Replace with plain sections: "Needs action" (pending, refills, failed — only when there are any) and a collapsed "History" with Sent and Voided underneath.
- Checklist reminder: replace the browser's blue time picker with the app's own small menu (bell button → quick picks: In 30 min, In 1 hour, End of day, Tomorrow 9 AM, plus a styled "Pick a time" with simple hour/minute steppers), in the app's colors.
- [done in code] RxNT patient portal messages: read from RxNT's Messaging sidebar (messaging.rxnt.com conversation list); patient messages waiting for a reply show in Needs attention (Patients waiting, "RxNT portal" tag) and on the RxNT work tab; new ones alert as Soon; checked every 15 min in office hours. Settings shows "RxNT: Signed in as <name>". Previously: They live in RxNT's right-hand sidebar chat panel (Tasks · Chat/Support area, per-patient conversations). Needs mapping that panel (signed-in RxNT in the built-in browser). Then: show them in Needs attention ("Patients waiting") and Texts with an "RxNT portal" tag, alert as Soon, reply opens RxNT.

## 1.3.0
- RxNT work: one "Needs you" list ordered by urgency (encounters to sign, labs, portal messages, prescriptions, patient tasks, not billed yet), an "All clear" line for what's empty, and a collapsed History (sent + voided with counts). Filter bar and tiles removed. Voided shown from RxNT's count, with "Open RxNT for the full list" when rows can't be read.
- Alerts simplified: one "Schedule changes" setting (new, cancelled, no-show, rescheduled) and one "Patient messages" (texts + RxNT portal). Existing choices carried over.
- Cancel + rebook = one "Rescheduled" alert: cancellations for later visits wait 20 minutes so a rebooking can pair with them; a new booking right after a cancellation (same patient, within a day) becomes "rescheduled" and retires the earlier cancellation. Tested.
- Sidebar: clock on top, New message, Today (badge counts only red items), "Needs you" (Texts, Calls, RxNT work), "Look up" (Schedule, Patients); Settings, status and a small logo at the bottom.
- Settings → Updates: current version, status (checking / downloading / latest / ready), "Check for updates" and "Restart to update".
- Updates read from the updates repo's files (not GitHub Releases, which this setup can't create). One manual install of the next build, then automatic.
- Mac: checks for new versions and shows "Update available" with a download button (Mac can't self-install without paid signing).

## 1.3.1
- Status line says "Syncing…" instead of "Updating…".
- Settings → Accounts: each account shows a health pill (green "Connected · checked 2 min ago", amber "Can't reach · retrying", red "Signed out"). Reconnect only appears when something is wrong.
- Updates card shows the actual reason when a check fails.

## 1.3.2
- First release built for Windows and Mac together from the same code.

### Also in 1.3.2
- App is ~40 MB smaller: only the English language pack is included (Electron ships 50+ by default).
- Name: app ID is now com.ruhwellmed.frontdesk; Windows keeps its existing install key so updates still replace the app in place. Remaining "Messenger" mentions are only the one-time data carry-over from the old name.

## 1.4.0
- RxNT work grouped like RxNT: Clinical (encounters to sign, labs, documents to review, referrals, portal messages, patient tasks) · Prescriptions · Billing. Counts or "All clear" per group, red first, sent/voided in History.
- Prescriptions are time-sensitive: "waiting 2 h" on every one; amber after 1 hour, red after 3 hours or after closing; failed = red. Schedule II (stimulants, opioids) tagged "needs Dr. Baig, see patient first". Visit-today time shown. Pop-up (and optional text) once one waits over an hour in office hours; texts give only counts.
- Billing: "Payments to post" (unposted patient payments from RxNT Billing, with the oldest age), "Review payment" when the same patient is charged twice within 2 days, "awaiting billing" from the EHR To-Do (Maria's part). The biller's unbilled queue shows as information only.
- Today: the day as a time strip (visits as blocks, gaps labeled "Free 1h 20m", "Free now"), "6 done today" progress, and after closing time "Before you go …" or "All done for today".
- Wrap-up pop-up 5 minutes before the next visit while one is still going; "Chart this visit?" when a visit ends (opens RxNT). End-of-day pop-up at closing time. New alert rows: Prescriptions waiting, Wrap-up & chart reminders.
- Clicking a notification opens the exact place: the text conversation, the visit's day, RxNT work, or Patients.
- Checklist: plain-language times ("call pharmacy at 3", "payroll tomorrow", "fax check every day at 9"), a live hint of the reminder time, quick reminder picks (In 1 hour, In 3 hours, After visits, Tomorrow 8 AM, or a time), Top 3 stars, overdue amber → red, daily/weekly repeats, drag to reorder, friendly empty state. "Later → Add to checklist" on any Today item, with a link back.
- Notes: a page per day (older days kept), search all notes, pin a page, @ to link a patient (opens their record), "Line → task". The old single notes pad is kept as a pinned "Earlier notes" page.
- Texts: grouped by day; Needs reply shows how long each has waited (green → amber → red). Calls: callbacks show waiting time with urgency; today open, earlier days folded.
- Templates: compact list, click to edit in place, tap-to-insert chips, live preview with a sample patient, delete in a ⋯ menu with confirm, duplicate.
- CLAUDE.md: instructions for any Claude (including Maria's) to build the Mac version and keep both versions identical.

## 1.5.3 (Windows test build)
- Saved RxNT sign-in made safe (from the 1.5.2 review, verified): saved only after RxNT lets you in (a typo never replaces a good one); each sign-in step is submitted once, and a "wrong password" stops it immediately (no repeated attempts that could lock the account) and Settings says the saved sign-in needs updating; it only fills in on RxNT's own pages; nothing goes through the page console; "Forget it" deletes the file and confirms.
- RingRx: a dropped connection no longer signs you out (only a truly expired login does), and the password is kept encrypted so the app can sign back in once by itself.
- Gmail: the Google sign-in is kept for 6 months instead of ending with the session (no password stored; Google blocks automated sign-ins).
- STOP/START: replies are handled oldest-first, and START only counts if it came after the STOP. The retry after a RingRx session refresh re-checks STOP too.
- Mac self-update: the new version is staged on the same disk, must report it started fine within 3 minutes, otherwise the old version is put back automatically.
- Home screen: Needs attention is wider; names and details use up to two lines instead of being cut off; tags sit beside or under the title; more spacing. Visits show the status under the name. "Before you go" shows counts (2 texts · 1 call · 3 prescriptions). Notes header never gets cut off.
- RxNT history rows are numbered.

## 1.5.2 (Windows test build)
- RxNT stays signed in: the app remembers your RxNT sign-in (encrypted on this computer) the next time you sign in, and if RxNT ever signs it out, it signs itself back in quietly (also when the app opens). Only a verification-code step needs you. Session kept alive every 5 minutes. Settings → Your accounts shows "Sign-in saved" with Forget it.
- (Verified from the 1.5.0 review) Reschedule pairing only within 2 weeks; a same-slot replacement is a quiet edit; "Back on the schedule" alerts right away for today/tomorrow.
- STOP is separate from the Do-not-text switch: a number that replied STOP stays blocked until they text START (automatic) or you confirm they opted back in. The block is re-checked before every single text, with all numbers compared as 10 digits.
- Saving: written to disk before swapping in; an existing file that can't be read, or is empty, is locked (never treated as "no data").
- Mac self-update: the download must match the release checksum; the old app is kept until the new one runs (and put back if it doesn't); no shell tricks with file paths.

## 1.5.1 (Windows test build)
- Fix: RxNT work and dashboard counts failed to load (an empty value broke the reader). Regression test added.
- Fix: Schedule day view showed "undefined" cards on days with closed or out-of-office blocks.
- Timer: a clean pie that empties as time runs out.

## 1.5.0 (first Windows test build)
- Mac updates install themselves (needs the Mac build of 1.5.0 installed once): the app downloads the new version, replaces itself and restarts. Files the app downloads itself aren't flagged by macOS, so no "damaged" warning and no Terminal command after this first install.
- Timer (for anything she's doing): a timer button under the sidebar clock. Quick picks (5, 10, 15, 25, 45 min, or type a time) and an optional label ("Charting", "Call pharmacy"). While running, the sidebar clock becomes a big shrinking disc with the time left (teal → amber at 5 min → terracotta at 1 min), plus Pause, +5 min and Stop. At the end: a soft chime and a pop-up "Time's up: Charting" with +5 min / Done. The time left also shows in the Mac menu bar so she sees it while working in RxNT. One timer at a time, nothing to set up.
- (From code review, all verified in the code) Data safety: if saved data can't be decrypted (e.g. Mac Keychain access denied after an update), never treat it as empty and never overwrite it. Show a clear "Can't unlock your data" message instead. Refuse to save patient data unencrypted.
- Sync retries: a failed sync retries within a few minutes instead of waiting for the full interval (track last success separately from last attempt).
- RingRx: a failed pull is reported as failed, so old texts/calls are labeled stale instead of looking current.
- RxNT portal: fix new-message alerts when the inbox was empty before (the first message after an empty inbox could be missed).
- Prescriptions: if RxNT shows counts but the patient details didn't load, say "3 pending, details didn't load" instead of a short list that looks complete.
- Links: only open https links to known sites (RxNT, RingRx, Google, GitHub, review link) from the app.
- Today: the Next up item no longer repeats in the list below it. "Later today" becomes "In 3 hours" (or "Before closing" when that's sooner).
- Never show "All caught up" while a source failed to load; show which source is stale and when it last worked, right on Today.
- (From ChatGPT ideas, checked against the app) Wake from sleep: when the laptop wakes, catch up right away (today's schedule and messages first) and send one summary, not a replay of every change.
- Source health on Today: a small line per source (RxNT schedule, prescriptions, RingRx, Gmail) with when it last worked; stale ones amber with "check RxNT directly".
- Patient timeline: in a patient's record, one list of visits, texts, calls and prescriptions in time order (from what's already on the computer).
- Texts: if a send times out, check whether it actually went out before allowing a retry (no duplicate texts).
- Follow-up on outreach: when sending a text that needs an answer, optionally "remind me if no reply by …"; clears itself when they reply.
- (Verified from the ChatGPT backlog) Safe saving: write each data file to a temporary copy and swap it in, so a crash or power loss mid-save can't corrupt it.
- Automatic backups: if the daily backup fails, say so (Settings and the status line) instead of failing silently.
- Templates: if a text would go out with a blank where the date, time or name should be (e.g. "your appointment on  at "), stop and point it out before sending.
- Internet back: when the connection returns, catch up right away (same as waking from sleep).
- Schedule alerts (from a targeted review of watcher.js / rxnt-reader.js, each verified in the code), with regression tests:
  - A visit moved to a new time without a status change (same appointment, new time) now alerts as "Rescheduled". Today it's missed.
  - Cancel/rebook pairing becomes one-to-one and nearest-in-time, so a patient with several bookings can't get a wrong "rescheduled from…".
  - A day RxNT won't open is "couldn't read", not "closed". Only weekends/hidden days count as closed. (A failed weekday read could otherwise look like every visit was cancelled.)
  - A visit that disappears outright (RxNT normally keeps cancelled visits visible with a Canceled status) must stay gone across more reads before alerting, even on a day with a single visit.
  - A visit rebooked into the same slot after its cancellation was already reported alerts "Back on the schedule" instead of staying silent.
  - Small: the schedule-loaded check also compares visit times; the watched date range uses calendar days (daylight-saving edge).
- Texting safety (from a targeted review of comms.js / ringrx.js / send.js, verified in the code), with tests:
  - STOP blocks the phone number itself, for everyone who uses it. Today it marks only the first matching patient, and the send-time block checks only main phone numbers, so a sibling or a patient listed under the parent's number could still be texted after STOP.
  - Shared family numbers: a reply or "C" confirmation isn't pinned on one child. It names everyone on that number and confirms only the visit that was actually reminded. The send countdown says "Shared number: Jordan, Sam" so the recipient is clear.
- RxNT reading (verified from review 2): a failed portal-inbox read is "couldn't read", never an empty inbox (today a failed read wipes the known conversations); read all recent portal conversations, not just 40; the prescription counts are accepted only when all prescription tiles (Pending, Pharmacy Request, Failed) are present; prescription lists say "details for 2 of 3" when the grid shows fewer rows than the count; one bad payment date can't throw away the whole payments read.
- Data safety (verified from review 3): restoring a backup also restores reply/confirmation state (it's saved but was never restored); the checklist's size cap only trims old finished tasks, never unfinished ones.
- Quick capture from anywhere: a keyboard shortcut (Cmd+Shift+Space on Mac, Ctrl+Shift+Space on Windows) opens a small box over any app; type a task (times like "at 3" work), press Return, it's on the checklist.
- One-line brief before each visit, in Next up and the visit list: open items for that patient (pending prescription, unanswered text, missed call) and last visit.
- Undo for a few seconds after Done, snooze or delete.
- Tomorrow preview in the end-of-day check: first visit time, number of visits, new patients.
- Background reliability on Mac: keep macOS from putting the app to sleep (App Nap) during office hours, so checks and alerts stay on time while the window is hidden; pop-ups use the app's own icon, a short title saying what happened, one line of detail, and open the right place when clicked. On first run on the Mac, a one-time tip to set Ruhwell Front Desk's notifications to "Alerts" (they stay on screen until dismissed) in System Settings.
- Intuitive without a tutorial (applies to the whole build, checked screen by screen before release):
  - Every action says what it does in words (icon-only buttons get a label or a hover hint); same action, same place and wording everywhere.
  - Every empty area says what will show there and how to add it.
  - New features teach themselves with one small, dismissible tip the first time they appear (e.g. "Tip: type 'at 3' to set a reminder"), never more than one tip at a time, never a tour.
  - Settings reorganized around plain questions: "Who are you?" (name for the greeting, office hours), "How should we reach you?" (alerts, sounds), "Your messages" (templates), "Your accounts", "Your data". Each setting has one line explaining it, good defaults, and shows its effect right away.
  - Personal touch: Today greets her by name ("Good morning, Maria"), uses her office hours everywhere, and remembers her choices (filters, last view).

### Deferred
- Splitting main.js into smaller files (no behavior change): saved for a quiet release, so it can't mix with these fixes.

## Logged for later (not built)
- **Templates (Almas):**
  - Include ready-made templates from Maria's texts: Missed Call, Voicemail, Referral Outreach, Google Review Request (already there), Waiting Room Message, Appointment Reminder, Welcome.
  - All fully changeable: name/title, text, type; rename, duplicate, delete, reorder; choose the default per type.
  - The defaults get settled over time.
- "Wants a call back" for CALL replies: not now (Almas). Just the missed-call template wording for now; revisit later.
- **Usage in diagnostics (Almas):** for improving the app.
  - Daily counts of each feature used: buttons, screens, templates, filters, sort options, shortcuts.
  - Features never used.
  - Time spent per screen.
  - A snapshot of settings choices (on/off and option values only; no names, numbers, message text or keys).
  - Included in Save Diagnostics (and the automatic upload when that's built).
- **History section (Almas): like Photoshop's History, for bookkeeping.**
  - Its own screen in the sidebar.
  - Every action logged with time and who (Maria / Almas), grouped by category:
    - texts sent
    - emails sent
    - faxes filed / marked done / spam
    - calls returned
    - review requests
    - reminders
    - schedule changes seen
    - patients edited
    - templates and settings changed
    - sign-ins
    - backups
  - A search bar (name, number, text), category chips, date range.
  - Open an entry to see details; export to CSV/PDF for bookkeeping.
  - Builds on the existing Activity log.
  - Stays on the computer, encrypted.
- **Save to Chart worked (Nov 30, Mac, 3.1.0)** but took a long time with the side sheet showing a spinner.
  - **Run filing in the background:** after confirming, the sheet closes and Maria keeps working.
  - A small working indicator (the Ruhwell mark rotating) sits in a corner while anything long runs.
  - Clicking it opens an **Activity list** like a downloads list: each job (fax filing, sending a batch, a sync) with its step ("Opening chart…", "Uploading…", "Checking it's there…"), done ✓ or failed with the reason, and a retry where safe.
  - A pop-up (no names) when a fax is filed or fails.
- **Fax title and description fully editable before filing** (Almas: give it any name and description). Prefilled as now. The fax's own reference moves into the uploaded file's name (not shown in the app), so the app can still recognise it in the chart and avoid filing it twice. If RxNT doesn't show file names to the app, it checks by the exact title used instead.
- **Missed-call template from Maria's voicemail text:**
  - Missed calls: "Hello! This is Ruhwell Med. We saw we missed your call and wanted to follow up. How can we help you today? If you'd like to schedule an appointment or have any questions, you're welcome to reply directly to this text. We're happy to assist you here! If you'd prefer a phone call, simply reply CALL, and we'll give you a call back. We look forward to helping you! — Ruhwell Med, ruhwellmed.com"
  - Voicemails: her voicemail text as is.
  - The text-back picks the right one per caller.
  - Her other texts (Referral Outreach, Waiting Room Message) could become templates too.
- **Settings → Templates (Almas, Nov 30):**
  - **No Missed Calls template in the list.** It only exists as a type when adding a new one. Add a ready-made "Missed Call" template to the list (the built-in text), editable like the others, and pick it by default for the text-back.
  - **Show the preview only, with an Edit button.** No editor and preview side by side. Edit opens the editor (name, text, placeholders); Save / Cancel returns to the preview.
  - **Placeholder buttons (+ First name, + Visit date…) only while editing**, not in the preview view.
- **Fixed (not released): Needs Attention no longer collapses.** 3.1.0 misread Maria's request and folded everything except Next Up behind "See N More"; that's removed, and all sections show again as before.
- **Next Up: no expand/collapse (Almas, Nov 30).** Maria's question was just whether she could postpone the notification and see the next one: she can (the clock button). Idea dropped; the 3.0 layout stays.
- "Next Up" keeps its name (Almas).
- **Second outside review (sending, data, alerts, two computers), checked against the code. Plan: a patient-safety release (3.1) before any new features.**
  - Already fixed on `sync-review`, from its notes on my two fax changes:
    - A lost reply after pressing Save now counts as "uncertain" and is never retried. Before, a failed call looked like "still loading", so a reloaded page could be clicked again.
    - An unsettled try in chart A now blocks uploading the same fax into chart B.
  - **Confirmed in the code, must fix:**
    - **S3:** after RingRx accepts a text, the history write isn't protected. If it throws (disk full or locked), the send can look failed and be retried, so a duplicate text. Email already guards this.
    - **S4:** a batch with one "uncertain" text can come back as a plain failure, and a later failure in the batch can make the whole batch retryable. Each message needs its own state: sent and uncertain are never retried.
    - **S9:** Send Now texts aren't in the durable outbox (in-memory only), so a restart mid-send leaves no record. Route every send through the outbox.
    - **S12:** RingRx sign-in failures before sending are lumped with "maybe sent". Get the token before the send call.
    - **S10:** quiet hours are checked before sign-in/token refresh, not right before the actual send. Use practice time (America/Chicago).
    - **S11:** a Gmail "accepted" reply without an id gives a plain failure instead of "uncertain".
    - **S7:** RingRx "did it go out?" matching (same number and text within 2 min) can mistake an earlier send for this one. Compare message ids before and after.
    - **S6:** a phone number removed in RxNT stays in the app (empty fields are ignored on update; only email has the exception).
    - **S14:** `recordFor` falls back to the phone number, so siblings sharing a parent's phone can be mixed up (wrong name or template). Match by patient id or chart only; with a shared number, ask which patient.
    - **S1:** a scheduled text keeps its number. If the number changes in RxNT before it goes, hold it for review instead of sending to the old number.
    - **S8:** scheduled email attachments are loaded at send time, and a missing one is silently dropped. Save the approved files with the scheduled email, and don't send if one is missing.
    - **S13 / R3 / R4:** changing an email's recipient after a personalized template keeps the old patient's text. Clear it or confirm. The final check must show every recipient (To, Cc) and every attachment, and send exactly what was confirmed.
    - **R1 / R2:** switching text conversations keeps the previous conversation's composer usable while the new one loads. Clear it at once, and use one patient identity per conversation.
    - **A1:** the timer pop-up shows its label ("Time's up: <label>"), which could be a patient name on the lock screen. Make it generic.
    - **A2 / A3:** checklist reminders are marked "reminded" before the pop-up or text is delivered, and schedule alert texts that fail are dropped. Track delivery separately and show failures.
    - **A4:** a cancel → restore → cancel again can suppress the second alert (dedupe by kind + appointment). Dedupe by state change instead.
    - A5 / A6: the timer is lost on restart; recurring tasks drop their patient link.
    - **D1 / D2:** backups leave out the outbox, fax attempts, saved files and the activity log. Restoring old backups can overwrite newer phone numbers or a STOP. On restore: keep the newer values, never clear a STOP, and hold restored scheduled sends for review.
    - **D3:** a locked encrypted file (e.g. a Keychain prompt denied) reads as empty. Make it a clear "locked" state and pause sending.
    - D4: callbacks are stored in plain JSON (phone numbers); the contacts CSV export and attachment temp files are unencrypted. Warn, and clean up.
    - D5: the activity log silently drops entries on write errors.
    - **D6 / D7:** an update can't roll back data, and an install isn't blocked by a failed pre-update backup. Releases are unsigned (ad hoc on Mac, none on Windows).
  - **Two computers (the big one):** both run the same accounts with separate records, so reminders, review requests, schedule alert texts and faxes can be done twice, and a STOP seen on one isn't known on the other. Options:
    1. One computer does all outgoing actions (texts, emails, fax filing, alert texts); the other is read-and-reply only. This fits "who uses this computer".
    2. Use RingRx and Gmail themselves as the shared record: before any automatic or scheduled send, check the account's own sent history for that item.
    - Likely both: 1 for automatic and scheduled sends and fax filing, 2 as a safety check.
  - Missing regression tests listed by the review (15 scenarios) to add with these fixes.
- **Outside review (ChatGPT, Nov 30), checked against the code. Confirmed:**
  - **Faxes stuck:** faxes.js keeps its own `running` flag, cleared only in the worker's `finally`. abort() destroys the window, but if an await never settles, `running` stays on forever. `syncAbort` is declared and unused. The Doximity sign-in window isn't owned by the run either.
  - **RxNT "304 retries" were mostly cached answers**, not 304 password submissions. The code latch was already respected; Today's refresh kept triggering `rxntSignedOut`, which re-checked and logged the cached "code" every 3 min. The real failure is that a 4-day "needs a code" state was easy to miss (pop-up limited to once per 30 min, no lasting banner) and kept work scheduled against a blocked account.
  - **RxNT "landed" detection bug:** rxnt-reader.js tests `/app2\.rxnt\.com/` against the whole URL, so an auth page with an app2 return address counts as "landed" (matches the Mac's "landed:auth.rxnt.com"). Check the page's host instead.
  - **Schedule 4 → 2 loop: found the cause.** The fresh read is compared with the cache before today's EHR-only visits are merged in, but the cache already holds the merged list. 2 scheduler visits + 2 EHR-only ones loop forever. Fix: merge first, then compare.
  - **Window restore** clamps saved size to the primary display even when the window was on another monitor (likely part of the monitor bouncing; needs logging before changing).
  - **A failed weekly read can look fresh:** watcher.js saves lastOkAt and clears the error before returning the "Availability didn't load" error.
  - **runPart accepts a result that finishes after its deadline** (an Rx read logged OK after 970 s).
  - comms and patients set their busy flags just before `try`; an error at the wrong moment could strand them like faxes.
  - Some entry points (tray Sync, patients start-up, watcher timers) bypass runPart.
- **Plan from the review:**
  - One owner per run (id, deadline, cancel) that every window, flag and write checks; nothing commits after its deadline.
  - "Needs a person" as a stored account state that every trigger respects, with a lasting Today banner and one Finish Sign-in button.
  - Prove the RxNT session in a second window on the same profile.
  - Clock-gap check at dispatch.
  - Schedule accepted by one component comparing like with like.
  - Diagnostics with fixed allowlisted fields per event (run lifecycle, auth steps, schedule source counts, fax filing steps, window/display/power) instead of free text plus a scrubber.
- **ChatGPT's patch reviewed and staged on branch `sync-review`** (not merged, not released). It applies cleanly, all tests pass (two old tests updated for the renamed functions) and the app starts.
  - **Taken as is:**
    - fax run owned by an AbortController (fixes the stuck "already running")
    - RxNT "needs a code / password" state checked before every RxNT read, probe and keep-alive
    - landing check by real origin
    - sign-in proof in a separate window
    - EHR rows merged before the drop comparison (4 → 2 loop)
    - late results rejected after the deadline
    - Mac clock gap treated like sleep
    - tray Sync goes through runPart
    - filed faxes protected from pruning
  - **Changed, 1 — Save to Chart:** the patch clicked Save in a single try and treated "form not ready" as "uncertain". Combined with change 2 below, a fax could get stuck for good. Kept the old short retry (the page's one-click guard still prevents a second click), and "not ready" means nothing was saved.
  - **Changed, 2 — re-upload:** the patch removed the "It's not there, upload again" path completely. Kept it, but only after Maria confirms and at least 15 minutes after the earlier try (RxNT can be slow to list a document).
  - **Still to add on top:** the loud "RxNT needs your code" banner with one button, the new diagnostics fields, and "who uses this computer" (filing only on Maria's).
- **Who's using this computer (decided by Almas):**
  - The app asks once, on first start after the update: "Who uses this computer? Maria / Almas".
  - It remembers the answer and never asks again; it can be changed in Settings.
  - It drives:
    - the greeting name
    - Save to Chart: only on Maria's computer, so the same fax can't be filed from both (Almas's computer shows the fax but says "Filing happens on Maria's computer")
    - who "confirmed_by" is in the activity log.
- **Smarter greetings (Almas):** time- and situation-aware, with the person's name.
  - "Good morning, Maria" / "Good afternoon" / "Good evening".
  - "Burning the midnight oil, Almas?" after 11 PM; "Early start, Maria" before 7 AM.
  - "Happy Friday", "Welcome back" after a few days away.
  - A light nod to the day when it's useful: "Quiet day: 3 visits".
  - Varied so it doesn't repeat every time; never names patients; on the opening screen and the Today header.
- **From Maria (Nov 30 note):**
  - **Save Fax to Chart isn't working (Mac).** The diagnostics don't show why: fax filing results aren't logged at all, only the activity log has them.
    - Log every filing attempt and its outcome in the diagnostics (step reached, error code such as signin / confirm-expired / nochart / busy / uncertain / upload failed; no names).
    - Check the Mac case specifically: RxNT was often signed out or stuck after sleep there, a "filing" flag could stay on and block every later try ("busy"), and the chart confirmation expires after 20 minutes.
    - Ask Maria what she sees when it fails (message or nothing).
  - **Automatic text-back for missed calls.** When a call goes to voicemail, the caller automatically gets a text from the office (e.g. "Sorry we missed your call…"). To decide with Almas:
    - Who gets it: everyone, or only known patients and new callers, never spam numbers.
    - When: office hours only, or after hours with different wording.
    - Wording: a template editable in Settings.
    - Only once per caller per day.
    - It shows as "Auto-texted" in Calls and Texts, and counts as answered or not.
  - **Checklist: "Add a task" box at the bottom of the list**, not at the top.
- **Fixed (not released): sidebar footer spilling into the page.** A long sync message (e.g. "RxNT: can't confirm schedule and prescriptions") stretched Settings, the status pill and Sync Now past the sidebar edge. The footer is now locked to the sidebar width; long messages end in "…" with the full text on hover. This is likely the same break Maria saw on the Mac.
- **Fixed (not released): Schedule send buttons.** "Send Message" and its ▾ opened the same menu, which was confusing.
  - When no message is suggested yet, the row shows one calm outline button, "Choose Message ▾".
  - When a message is ready (e.g. "Send Google Review Request"), the solid teal button sends exactly that, and ▾ means "Send a different message".
- **Wording and button pass across the whole app (Almas):** go screen by screen so every button says exactly what it does, no two buttons do the same thing, and one main action per row or window (solid teal) with the rest calmer (outline or text). Same verbs everywhere (Send, Reply, Text Back, Save to Chart, Done, Later), Title Case on buttons, short helper text where an action isn't obvious.
- **Fixed (not released): Notes header.** The date now sits on one line in a pill with its arrows ("‹ Mon, Nov 23 ›"). When you're looking back, a "Today" button sits next to it (replacing the "Back to today" chip on its own line). Search and pin are on the right.
- **Fixed (not released): A–Z strip in Patients.** The teal bar beside the letters was the strip's own scrollbar (stopping at "V"). It has no scrollbar now, and the letters share the height evenly.
- **From the Windows log (Nov 24–30, 3.0.1):**
  - **RxNT was disconnected on Windows for 4 days** (Nov 26, 5:26 PM to Nov 30, 6:54 PM). RxNT asked for an authenticator code, and the app retried the quiet sign-in every 3 minutes, 304 times, each ending "needs a code". Nobody entered a code, so schedule, prescriptions and patient checks were all skipped until Almas signed in by hand. Fix:
    - Once RxNT asks for a code, stop retrying.
    - Show a clear, hard-to-miss "RxNT needs a code" prompt (Today banner, sidebar, a pop-up with no names, optionally a text to Your Cell), with one click to enter it.
    - Remind again after a while if it's still waiting.
    - Retrying every 3 minutes might also get the account flagged by RxNT.
  - **Quiet sign-in that "lands" but doesn't stick (Nov 25 and 26):** username and password went through and it reached app2.rxnt.com, but both checks then bounced back to the sign-in page. The session isn't being kept between the landing page and the schedule. Look at which cookies/host the landing sets versus what the schedule page needs.
  - **Window jumping between screens every ~2.5 minutes (Nov 30, 5:52 to 6:38 PM):** the window kept switching between the big monitor (1.25 scale) and the smaller one (1.5625 scale) and back, 2 seconds apart, about 20 times. Check whether the app's own "keep the window on screen / restore position" code fights with a display change (monitor sleeping or reconnecting). If it's the app, stop moving the window when a display briefly disappears.
  - Same "sudden drop held" as on the Mac (5 → 2 visits on Nov 30).
  - One "RxNT reader rebuilt why=killed" (Nov 28): the hidden RxNT window crashed or was closed and rebuilt itself; fine, keep watching.
- **From the Mac log (Nov 24–30, 3.0.1):**
  - **Faxes stopped syncing for the whole day on Nov 30** (from about 5 AM; every check after that said "already running"). A fax check was cut off after a sleep, but faxes.js kept its own "running" flag set, so every later check was skipped. Fix: cancelling a fax check must clear that flag, and the flag should expire on its own after a few minutes.
  - **Schedule "sudden drop" loop:** all day the schedule read went back and forth between 4 and 2 visits for the same day. Every few minutes the app held the drop, read twice more, accepted it, then saw 4 again. That's about three times as many RxNT reads, and the count may flicker. Likely cause: 2 visits that only show in one RxNT view (probably Availability) appear in some reads and not others, without being flagged as an incomplete read. Find which view the 2 come from, and stop re-holding the same drop.
  - **Overnight runs while the Mac is idle:** dozens of checks between midnight and 8 AM were cut off as "stopped after a sleep", with "timers were paused" every 10–20 minutes. The Mac is napping without sending a sleep event, so the doze guard never turns on. Fix: treat a timer pause longer than 2 minutes like a sleep (wait until someone's back), and check much less often outside office hours when nobody has used the computer for 15+ minutes.
  - **Mac: every screen scrolls by 28 px** (layout checker at 1376×846). 28 px is the height of the macOS title bar, so the window content is probably sized to the full window, not the area below the title bar. Fix the Mac window height.
  - **RxNT quiet sign-in at start-up (Nov 30):** after the password step it landed back on the RxNT sign-in page (steps: username, password, then auth.rxnt.com/auth twice). Maria then signed in by hand. Possibly RxNT asking for a code or a fresh device check. Next: log which fields that page shows (code box, error text; no values).
- **Automatic diagnostics → improvements (Almas chose GitHub):**
  - The app uploads the diagnostics file on its own to a small private GitHub repository used only for this: once a day, plus right after a failure (no patient details, as now).
  - It writes with a key Almas creates that can only write to that one repository, stored encrypted on the computer.
  - The logs must actually drive fixes: a scheduled review (e.g. daily) reads new uploads, compares Windows and Mac, and adds what it finds to "Logged for later" here, flagging anything urgent (like faxes stopping).
  - Nothing is built or released without Almas asking.
- **Fuller diagnostics for a feedback / self-improvement loop (Almas):**
  - Every sync step timed (each RxNT view, each page load), so slow parts show exactly where.
  - Start-up time, memory and CPU, and any screen that freezes or stutters.
  - Every button used (button name and screen only), time spent per screen, features never used.
  - Frustration signals: repeated clicks, back-and-forth between screens, windows opened then cancelled, undo right after an action.
  - All errors with their code location; when RxNT, RingRx or Doximity pages change shape, record what changed (structure only).
  - The layout checker on every screen and window size.
  - Optional layout snapshots with all text blurred out (shapes only).
  - Daily numbers only: texts sent, faxes filed, average reply time, items left at closing.
  - **Feedback button / shortcut:** Maria or Almas types a note ("this is confusing") and it's attached with the screen name, window size and a blurred snapshot.
  - **Hard limit:** no patient names, phone numbers, DOBs, message, email or fax text, ever (GitHub isn't covered for patient data). Everything is scrubbed before upload, and a test blocks any upload that looks like patient data.
- **Mac: left sidebar broken.** Buttons spilled out of the narrow icon sidebar on Maria's MacBook (3.0.1, window about 1239 px wide, so the narrow icon sidebar is used). The 3.0.1 sidebar fix was only checked on the Windows-style layout; the Mac styles (translucent sidebar, 90% zoom, window-button spacing) likely override it. Check the narrow sidebar with the Mac styles on, at Maria's window size. A screenshot would help.
- **Faxes: Print button.** Print the open fax from the app (the system print dialog; all pages, as received).
- From the Windows log (Nov 24, 3.0.0): one schedule read ran 76 s and failed with "RxNT didn't finish loading" (the next one worked). Schedule reads are 14–20 s and Prescriptions 18–40 s; still the slowest parts (see the speed-up item below). The 3.0 sign-in step trace hasn't fired yet because no quiet sign-in has failed on 3.0; check the next log after a restart.
- Speed up the schedule read (all 7 days in one pass, Availability only for today and tomorrow) and the Prescriptions read further.
- **Week view overlaps (checked in the code).** The Week grid draws every visit in its original slot, including cancelled, no-show and moved ones (moved visits appear twice: the old slot and the new one). When a new patient is booked into a freed slot, the blocks stack and one hides the other. Fix:
  - Leave cancelled and moved visits out of the Week grid (they stay in Changes Today and the Day view).
  - If two active visits still overlap, mark it "Double-booked" in terracotta instead of stacking (one provider, so it's a real conflict).
  - A long visit running into the next one (e.g. a 40-min intake at 9:00 with the next patient at 9:20): shorten the first block to end at the next start so both stay readable.
- **RxNT authenticator codes filled in automatically.** Almas: one-time setup, then no typing. Plan:
  - The user re-sets up RxNT's authenticator and pastes the setup key into Settings → Accounts → RxNT. It's stored encrypted, like the password.
  - When RxNT asks for a code, the app makes the 6-digit code and finishes signing in. The phone authenticator keeps working (same key).
  - Trade-off accepted for later: the password and code key live on the same computer.
- If RingRx or Doximity ask for codes: handle them the same way once we know how the codes arrive.
- Optionally: tick "Remember this device" automatically on sign-in pages.
- Optionally: a one-time "copy sign-ins from my other computer" step.
- **Future project:** a browser/iPhone companion served by an always-on computer (e.g. a Mac mini), reached privately (e.g. Tailscale). Start read-only (Today, texts, alerts). Cloud hosting was ruled out for now (about $50–150/month on AWS doing the security ourselves, or $550+/month on a managed medical host, and RxNT sign-ins from a data center).
- Connections stage 3: "Check connections" self-test, office-hours watchdog, stricter diagnostics.

## 3.7.0 (Windows + Mac)
- Sidebar: never shifts sideways or clips (a badge sticking out let it scroll and cut off the clock and labels on wide windows); long names shorten with "…" and counts stay inside; smaller clock; narrow windows show a mini dial and the timer only. Wide screens use more of the width.
- Names and order (one order everywhere): Calls, Texts, Patient Portal, Faxes, Emails, RxNT Tasks in the sidebar; Today lanes Calls, Messages, Faxes, Emails, RxNT Tasks. "RxNT" is now "RxNT Tasks" (page and lane); "RxNT Portal Messages" is "Patient Portal" in the sidebar.
- Messages lane: texts and portal messages share one lane but never mix: a "Texts 2 | Portal 1" switch in the lane header (opens on whichever has the longest wait). Portal messages left the RxNT Tasks lane. Sidebar Texts and Patient Portal keep their own counts.
- Lane cards are two lines (name, one tag, how long it waited / a one-line preview); hovering a card shows the whole text in place. More cards fit in each lane.
- Patient Portal: an open conversation shows the patient's name and Mark Done (it showed "Patient" and no button).
- Today: the pale box with a hard edge behind the lanes is gone (the lane row was clipping the lanes' shadows).
- Bottom row: soft washes — Patients Today teal mist, Checklist light sage, Notes a warm cream-yellow notebook page with faint rules and the red margin line (the strip on top is gone).
- Patients Today: a thin terracotta "now" line between visits at the current time; the next visit is highlighted; earlier ones are quieter.
- Checklist: a progress ring "2 of 5 done" in the header; ticking a task draws a sage pen line through it; times late by an hour turn terracotta.
- Timer: a visible "+5" button next to the running timer; pause and stop are behind a tap on the timer.
- Schedule send buttons no longer flash on hover (they just darken a little), and read "Review: Ask for a Google Review" (they open a review).
- Problem or Idea: one box, "What's on your mind?", then screenshots and Send.

## 3.6.0 (Windows + Mac)
- Clock: a porcelain analogue dial with all 60 minute marks (teal 12/3/6/9 and numerals, teal hands, sweeping terracotta second hand; brand colours only). Under it the home city (tap to rename; College Station) and the day and date in terracotta. Below, a sage box with another city's time (Las Vegas; deep teal after 6 PM there); tap it to change the city, add a second one, or remove it. The office-hours bar is gone.
- Timer moved into the clock: a terracotta "Timer" button (hourglass) beside the city box opens the timer menu. While running, a terracotta ring around the dial shrinks with the time left, the time left shows in the lower half of the dial (bouncing in the last minute), and the button turns solid terracotta reading "12:04 left" (never mistaken for a city's time). Tap it or the dial to pause, add 5 minutes or stop. The separate Timer at the top is gone. Timer menu: the custom minutes box has room ("20 min") and the button just says Start.
- RxNT Portal Messages: its own section in the sidebar (with a count of messages waiting for a reply), laid out like Texts: To Do / All, search, the whole conversation, Mark Done. Reply here: write → Review Reply → Send Reply. It's sent into RxNT as the admin account only after you confirm, and it counts as sent only when RxNT shows it in the conversation; if not, it says it wasn't sent and offers Open in RxNT. Portal messages no longer appear in the RxNT section; on Today they open here with "Reply".
- Problem or Idea / Diagnostics: if GitHub doesn't answer clearly (the 522 Maria got, when it had actually saved), the app checks whether the report arrived and tries once more if it didn't, before saying it failed.
- Updates: checked hourly; when one is ready a card says "Version X is ready" with Restart Now / Later (Later asks again tomorrow; it also installs whenever the app restarts).
- Daily: Diagnostics go up automatically every day (turned on once for each computer; each keeps its last 3); daily backup turned on once for every computer.
- Greeting always has the name ("Night owl hours, Almas").
- Mac: screen changes are logged once per real change (was 13 lines in a second).

## 3.5.0 (Windows + Mac)
- Look: one colour system. Terracotta = overdue/blocked, sage = done/healthy, teal = action/selection, ivory = waiting. Lanes keep their colours; Emails is now warm sand (not terracotta like Calls).
- No pure white anywhere: cards, boxes, menus and fields are porcelain (#fbf8f3).
- Lane cards all look the same (no red stripe or red names); a small "waiting 5h" tag shows how long, terracotta only when overdue (the "· 5h ago" in the text is dropped then). Info lines (other emails, spam calls) are dashed and quieter.
- One always-visible ⋯ per card (Later… / Mark Done or Dismiss Here / the main action) instead of hover buttons covering the text.
- "View N more" only when cards are actually hidden.
- Patients Today (was Your Day): one "To send" line (welcomes, new-time offers, new patients, reminders, review requests) with Review & Send, which lists each with its own button; then the visits with up to two tags (not checked in, checked in, confirmed, no phone on file, parent not set, first visit); seen and cancelled/moved fold into one line each; after office hours it shows the next day ("Patients Tomorrow"). Scheduled sends, checklist reminders and Wrap-up no longer appear in it; "Changes Today" moved out (Schedule / Activity Log).
- Notes: tap the date for a calendar (days with notes dotted, today ringed, later days greyed).
- Faxes list: one status per fax; read/filed times moved into the fax reader.
- Schedule: rows don't stretch on quiet days; the visit count leaves out cancelled; week view: closures sit behind visits, cancelled visits readable (struck through).
- Template menu fits its box and scrolls when long.
- Motion: no bouncing badges or staggered lanes; boxes open with less travel; buttons respond in 0.1 s; Reduce Motion turns animation off. Kept (Almas): the bouncing timer and the pulsing logo while loading.
- Running timer is bigger (larger time and disc).
- Sending: a progress bar across the top while texts or emails go out (fills per text in batches), ending sage "Sent" or terracotta "Didn't send".

## 3.4.4 (Windows + Mac)
- Task box no longer shows the quick-task shortcut text (Almas: remove it).
- Settings: Minimize to Tray and Alert Sound now load their saved values (the line was inside a comment, so Save could switch them off).
- Restore backup asks first ("Review Restore" → date and what's added back; Cancel focused).
- Send Later: the newest choice always wins (an older lookup can't replace it); Schedule waits until it's worked out; quick picks moved by sending hours show the real send time first with "adjusted for sending hours".
- Welcome packet email line follows the template (no longer left ticked after switching templates) and is listed in the review.
- Bulk text review shows the actual words each person gets (identical ones grouped); the button says "Send N Texts"; outside sending hours the main button is "Schedule for [time]" and the other "Send Now Anyway"; review opens on its heading, not on Send.
- Email box: closing (× or Escape) asks before discarding any change (recipient, subject, text, attachments), not only text over 20 characters.
- Scheduled list: Send Now asks first (who, instead of when); × is "Cancel scheduled send"; "Got it" → "Dismiss Notice"; "Done" → "Close".
- New Text: picking a patient keeps what you wrote; "Save to contacts after sending" is off by default and saves only after the text was really sent or scheduled; the button is "Review Text".
- Faxes: a name read from the fax with no match says "No verified patient match" and puts you in search; New Referral stays in the ⋯ menu.
- Alert test uses the typed number once; saving the number stays with Save Changes.
- Escape closes only the top layer (menu, then sync card, then box; an email asks first).
- RxNT and Next Up: "Mark Done" vs "Dismiss Here" (still open in RxNT) as words, not one checkmark; Emails: a visible "Archive" button ("Archived in Gmail").
- Today never says "All caught up" while a source is out of date or being checked; the header shows "N things left" (no minutes guess).
- Wording: Review Text Replies, Awaiting Response, Identify Number, Review Reply, Choose Template, Clear Selection, All Templates, Add Patient Contact / Save Contact (Front Desk, not RxNT), Staff Actions, Export Entries, Export Backup, Restore Backup…, Send Diagnostics, Save Diagnostics File, Export Contacts, Check for Updates, Save Changes, Start Custom Timer, Add Line to Checklist, Send Test Text, Capture Screenshot, Attach Image.

## 3.4.3 (Windows + Mac)
- Problem or Idea, better reports: Problem / Idea switch; "What happened?" plus "What did you expect?" for problems; screenshots (Capture the App, Add Picture, paste or drop; up to 4, thumbnails with remove) uploaded next to the report as "… – 1.png". The app adds on its own: screen and its selected tabs/filters, the last clicks of the past 30 minutes (button names only), account states, log lines of the past 30 minutes, OS, window size and zoom. Text still scrubbed of patient names, emails and numbers; the box says screenshots can show patient details and go to the private repository.
- Diagnostics tidy themselves: after a Diagnostics or Weekly check is sent, that computer's older ones beyond the newest 3 are removed from the repository. Problem or Idea reports stay until a release addresses them (Claude removes those).
- Templates renamed (texts): Ask for a Google Review, Visit Reminder, Welcome, New Patient, Offer a New Time, Sorry We Missed You, Got Your Voicemail, Referral Introduction, Join the Waiting Room; email: Welcome & Next Steps. Only renamed where the old built-in name was never changed. Any template's title can be changed in Settings → Communication (texts) / Email (emails). Audience tags shortened: After Visit, Upcoming, Cancelled, Missed Call, Any Time.
- More Templates menu redone: one line per template, audience as a small tag, aligned title, not selectable.
- Email box: Templates is a normal row lined up with From / To / Subject; Reply has templates too (keeps its "Re:" subject).
- Closing any box no longer jumps: the closing state shared a class name with a Today banner, which shifted the box sideways while it faded.
- Alerts on by default: pop-up and text alerts for schedule changes, patient replies, new patients, prescriptions, faxes, reminders and starting-soon; turned on once for existing computers, later choices kept.

## 3.4.2 (Windows + Mac)
- Emails: To Do now uses Gmail's own sorting plus a safety net: Primary, starred, anything Gmail marked important (not promotions), anything from a patient in any category, and clinic business (prior auths, refills, pharmacy, insurance, denials, records, subpoenas, referrals, labs...) unless it reads as an ad. The rest of the last 2 weeks is counted, never hidden: a line at the bottom of To Do and on Today ("12 other emails · Look"). Chips in Emails are Gmail's categories (Primary, Updates, Promotions, Social, Forums). Free, all on this computer.
- Emails: the To Do tab's number was the Inbox's count while Inbox was open (read 25, opened to 0). Fixed.
- Spam line: Today shows once a week "3 calls and 1 text from spam numbers · Look", so a number marked spam by mistake gets noticed. Info lines like this never count in the badges.
- Authenticator key: every save attempt is logged (never the key); a refused key says exactly why (a 6-digit code instead of the setup key, too short, wrong characters) in a box that stays until read; success shows the current code to compare with the phone.
- RxNT sign-out/sign-in: reads from the old session are stopped at once (not counted as failures) and fresh ones start 2 seconds later (a schedule read had waited out its 4-minute limit).
- Startup check: a part that fails is tried once more quietly before it shows as needing attention; RxNT being slow reads "RxNT was slow to answer. Trying again shortly." instead of blaming the internet.
- Sign-in windows (RxNT, Doximity, Gmail): on a Mac they're normal windows with a close button (were title-less sheets with no way out at the code step); every visible one has a small "‹ Back / Close" bar, plus Cmd/Ctrl+[ to go back and Cmd/Ctrl+W to close.
- Sidebar number circles: digits exactly centered.

## 3.4.1 (Windows + Mac)
- RxNT verification codes filled in automatically: Settings → Accounts → RxNT ⋯ → Fill In Codes Automatically, paste the authenticator setup key once (saved encrypted on this computer). The quiet sign-in and the Sign In window then type the 6-digit code themselves (and tick "remember this device" if RxNT offers it). If RxNT refuses a code, it stops and asks, never retries in a loop. Stop Filling In Codes removes the key.
- Faster: long faxes draw the first two pages at once and the rest as you scroll; unchanged portal conversations aren't reopened on each check; the last portal and prescription lists show right after a restart (with their real time) instead of blank.
- Wording: task box shows the quick-task shortcut (Ctrl+Shift+Space / ⌘⇧Space from anywhere); "Moved out of Spam"; "Later · back …"; "Prescription didn't send"; "No 10-digit phone number on file"; "This patient isn't loaded from RxNT yet".

## 3.4.0 (Windows + Mac)
- Later done gently: items on Later leave each section's To Do too (Calls, Texts, Faxes, Emails); they come back marked "Back · put off 2×" with when first put off; 2nd time no "Next week"; 3rd time no Later, only Do It Now / Add to Checklist With a Time / Done; focus meter notes "N put off twice".
- Today reads the same 7 days of texts and calls as the sections.
- Prescription, payment and RxNT count rows on Today open the RxNT page at that row (highlighted).
- Emails search: typing part of a phone finds that contact's emails. Activity Log: digits match within one field only.
- Schedule day: "Open until…" only after the last visit (it appeared after the last visit with an earlier time). Week view: cancelled/moved visits are a thin striped tab at the edge, so booked visits keep the width; two real visits at one time share it side by side.
- Diagnostics are a findings report: sign-in problems, failed reads, pauses, fax/send problems, layout problems, technical errors (each with count, first and last time), slow reads, data to check (no phone, bad phones, minors without parent, shared phones, bad emails), failed prescriptions; then usage; then only the last 100 log lines.
- Browser cache cleared once after each update; data-folder size in diagnostics.

## 3.3.2 (Windows + Mac)
- Today: lanes and the bottom row share the height equally; Next up is one slim line (name, a small "waiting 13 h" tag, one-line preview); each lane shows exactly as many items as fit, then "See all".
- Emails To Do uses Gmail's own sorting: only Primary (Promotions, Social, Updates, Forums don't count).
- Problem or Idea (was Report a Problem): feedback from Maria or Almas for future builds; sends only the note, screen and version (no logs). Files: Reports/… – Feedback – Almas PC.txt.
- RxNT: once a code or extra step is needed, the app stops retrying quiet sign-in (it had retried ~300 times over 5 days); the Finish Sign-in banner stays until done.

## Next build
- After each update the app clears its browser cache once (saved data untouched); diagnostics show the data-folder and cache size so growth is visible.
- Planned: Diagnostics become a findings report, not a raw log: sign-in problems (what, since when, how many times), technical errors, failed/uncertain faxes and sends, data that looks wrong (phones, duplicates, minors without a parent, mismatched counts), encounters/visits that don't add up, and each with a count and time. Raw log only as a short appendix.
- Diagnostics repo: two folders only, Diagnostics and Reports, no subfolders; plain names that sort by date, e.g. "2026-12-01 9.19 AM – Problem report – Almas PC.txt" or "… – Weekly check – Maria Mac.txt".
- (Process) Once a report or diagnostics file has been addressed in a released build, it's deleted from the repo (needs Claude's GitHub access to ruhwell-diagnostics).
- From 3.3.1 list: Later items stop counting in each section's To Do; Today and sections both read 7 days of texts/calls.

## 3.3.1 (Windows + Mac): fix "683 things left"
- Emails counted the whole inbox (646 old threads), so Today said 683 things and 33 hours. Emails "To Do" is now inbox email from the last 14 days that isn't ours or promotions/social: the same number on the sidebar badge, the Emails lane, and Emails → To Do.
- Your Day shows at most 3 schedule items to handle, with "Show N more", so the timeline stays in view.

**From the outside review (3.3.0):**
- Faxes: Print draws every page fresh from the open fax and checks the page count first (no missing or blank pages); switching faxes clears the old controls at once, so Print/Save can't act on the previous fax.
- Confirm boxes: risky ones (Delete, Discard, Disconnect) start on Cancel; Enter acts on the button that has focus.
- Lane titles, "See all" and clear chips open the section on To Do; a call opens Calls and highlights that call.
- Duplicate-charge flags show in Today's RxNT lane (same as the RxNT page).
- Menus never run off the bottom or right edge; Escape closes ⋯ menus too.
- Calls/Texts search with no results says "No matches for …" (not "Nothing waiting").
- Activity Log: changing the date range resets the category (no hidden filter).
- Timer: an empty or invalid custom time shakes the box and says 1–240 min.
- Emails: "All" is now "Inbox" (it never included archived mail).
- Focus meter: "last was 4:00 PM" instead of "all done" when visits have passed.
**From ChatGPT's live pass:**
- Sign Out (RingRx, RxNT, Gmail, Doximity) now asks first; ⋯ menus close when an item is picked or you click elsewhere, so an open menu can't catch a click meant for the next row.
- Keys and tokens in email previews are hidden ("[hidden key]") on Today and in the Emails list.
- Later / Done / Bring Back update the lane at once (no waiting for the next refresh).
- Previews end with "…" at a word break.
- Lanes: all five fit side by side down to ~1280 px wide; items use the full width (Later/Done appear on hover); "See all" sits right under the items.
- Compact sidebar: buttons keep their names (hover and screen readers), the sync status shows on hover, smaller badges.
- Logged for later: section To Do counts don't yet subtract items put on Later; Today reads 30 days of texts/calls while sections default to 7.

## 3.3.0 (Windows + Mac): new Today, one look everywhere, clear feedback
**Today**
- Next up across the top: the one most urgent thing, with its channel shown by the icon (Text Back with the message icon, Reply with the envelope, Open Fax…), Later and Done.
- Five lanes in a fixed order: Calls, Texts, Faxes, RxNT, Emails. Up to 5 items each with full names and two-line previews; "See all N →" opens the section; click any item to open it. Lanes never squeeze (they wrap and grow downward; the page scrolls).
- A cleared lane becomes a small "✓ Faxes clear" chip in its place; everything clear becomes "All caught up" with today's totals and a short encouraging line.
- Focus meter: done today out of the total, "8 things left · about 15 min", today's visits and the next one.
- Lane counts are the sidebar badges (one source). Spam, done, answered and outgoing are never counted. Emails badge = what's in the inbox.
- Later on every item: 1 hour, before closing, tomorrow, next week, or pick a time; "N waiting until later" lists them with Bring Back. Done Here for RxNT items the app can't clear (billing, payments): hidden until they change in RxNT.
- Your Day: schedule things to handle, then one timeline (visits, texts and emails going out, checklist times, wrap-up), a "Now" line, and tomorrow when today is light. Checklist and Notes as before.
- Nothing moves under the mouse: new items wait until you move away from the lanes.

**One look, and clear feedback**
- The app's own confirm and text boxes everywhere (no Windows/Mac pop-ups); the email Link button works again.
- Toasts say clearly: green tick for done, red for didn't work, with the time ("Email sent to … · 1:42 PM", "Fax saved to …'s chart", "Diagnostics sent").
- The Ruhwell activity mark sits in the top bar next to Timer, only while something is working (spinning, with what it's doing), then shows the result for a few seconds.
- Window buttons sit on the page colour (no lighter block).

**Contacts** (was Patients)
- Clean card: Phone, Texts to (Patient / Parent), Email with one Email button (Welcome is a template in the email window).
- Do Not Text in red, with a clear red bar when on. Tags sized properly. "Timeline" is now Contact History.
- Templates: the 3 most likely for the situation (missed call, voicemail, visit today, upcoming, cancelled, then most used) and "More".

**Texts, Calls, Emails, Faxes, RxNT, Activity Log**
- Texts: click the name to open the contact (no "Open Patient" button); same smart templates.
- Calls: small search box; Text Back All in the header when 2+ missed calls wait.
- Emails: opening an email no longer grows downward after it appears.
- Faxes ⋯ menu: plain "Download PDF" and "Move to Spam".
- RxNT: Done here for billing, payments and other RxNT counts.
- Activity Log: People or App (one at a time), not an add-on switch.

**Settings**
- Data: Backup row with Back Up Now, Export, Restore… (exact last backup time); Diagnostics with Send Now, Export, Set Up and the exact time it was last sent (or why it failed); Contacts Export. No "More" fold.
- Start at login and keep running when closed are always on (no switches).
- Templates show a "Default" label (no ★); "Make Default".
- Emails: one Attachments list (welcome packet first); email templates open, preview, edit, duplicate and delete like text templates.
- Report a Problem: one box, one line.

## Logged for 3.3 (done in 3.3.0): premium UI overhaul, one theme everywhere (Almas, Dec 1)
**Philosophy:** one look (Today's gradients, colour coding, soft shadows) on every element; every action gives clear feedback (Sending… → Sent 1:42 PM / Failed, with reason); no repeated or redundant controls; short labels, no explanations unless asked (hover).
**Feedback everywhere**
- Buttons that start work show progress and a clear result: Send Now (diagnostics), Back Up Now, Export, Save to Chart (Saved ✓), texts/emails (Sent ✓ / Failed), Do Not Text, etc. Bookkeeping lines show exact date and time ("Sent Dec 1, 1:14 AM").
- No system dialogs (e.g. "Close without sending?" is a Windows box): use the app's own confirm window everywhere.
- The Ruhwell activity badge (bottom right) only appears while something is working, animated; hides when idle; never covers content.
**Today (home)**
- Rebalance: Needs Attention column too heavy, Visits/Checklist/Notes too empty. New arrangement and smarter top tiles (Visits, Texts, Calls, Emails, Prescriptions).
- Schedule pill in Today's Visits header is clipped (broken).
- Next up "Reply" doesn't say it's a text: show channel icon/word ("Reply by Text").
- Billing items on Today and RxNT need a way to mark Done.
**Texts / Calls / Emails / Faxes**
- Texts: show 3–4 likely templates for the situation + "More", not all 8. Contact name/avatar opens the patient (drop "Open Patient").
- Calls: much smaller search box.
- Emails: opening an email, the preview jumps/expands downward; fix.
- Faxes ⋯ menu: no explanation under Move to Spam; no arrow before Download PDF.
**Patients (rename in sidebar, e.g. "Contacts" / "Patient Directory")**
- Redo layout and wording: phone line, "Texts go to", "Email · from RxNT" read badly; fix spacing.
- One Email button (drop separate "Welcome email"; welcome is a template in the email window).
- Templates only on demand, not always shown.
- Remove or rename "Timeline" (unclear).
- Do Not Text: red, serious; "Marked in app" pill is broken (huge circle); Google review / last contact pills sized wrong.
**Activity Log**
- "Show app activity" switch is misleading: make it a choice (People / App / Both) not an add-on switch.
**Settings**
- No "More" fold: everything visible.
- Daily Backup row: Back Up Now in front; drop the separate Backup File Save/Restore row (Restore stays).
- "Save" → "Export" for backup, diagnostics, contacts.
- Remove Start With Windows / Keep Running When Closed toggles (always on).
- Templates: explain or drop the ★ (default for its type) — make it a clear "Default" label.
- Emails card: one "Attachments" list (welcome packet is one of the files); email templates edited the same way as text templates.
- Report a Problem: much less text.
**Security note**: a GitHub key was emailed (visible in the Emails list); delete that email.

## 3.2.1 (Windows + Mac): simpler Settings, Activity Log, Report a Problem, fixes
**Activity Log** (was History)
- Renamed, and the old log from Settings is merged in. Time on the left, newest first, no gap under the filters.
- Things the app does by itself (syncs, read receipts, automatic sign-ins) are hidden unless "Show app activity" is on. Repeats in a row are one line ("× 8"); open it to see each time.
- Fewer categories (Texts & Calls, Emails, Faxes, Schedule, Patients & Tasks, Settings & Sign-ins). Details in plain words.

**Settings, simple and minimal**
- Cards at a readable width; buttons look like buttons and sit next to their labels; nothing cut off at the edge; (i) hints no longer clipped.
- Accounts: name + one status (Working / Needs sign-in / Retrying / Can't reach), the email, "Updated 2 min ago". A button only when something needs doing; the rest under ⋯ (Check Now, Forget Saved Sign-in, Pause Fax Checking, Sign Out). No sentences.
- Alerts: one table with Pop-up and Text me checkboxes.
- Data: Diagnostics in one row (Send Now, Set Up, Save to File); rarely used rows under "More".
- GitHub setup: paste the key only; the repository is already filled in.

**Report a Problem** (sidebar, above Settings): type what happened; it goes with the diagnostics to the private GitHub repository. Known patient names, phone numbers and emails are removed from the text; no screenshots.

**Saved files for email**: name and categorize each file (Forms, Policies, Directions…); Attach shows them by category, with search.

**Fixes and polish**
- ⋯ / More menus on Faxes and Texts no longer open behind the fax or conversation.
- Calls → All: every day listed (no folded "Earlier"); Texts and Calls default to the last 7 days.
- Gmail "quota exceeded": the app waits and retries, keeps thread details so lists cost Gmail far less, and shows "Gmail is busy, trying again in a minute" instead of Google's message.
- To Do / All / Sent / Done / Spam each have their own colour on Texts, Emails, Calls and Faxes.
- Faxes: coloured icon per kind of fax; category chips styled like the home screen.
- Today: the missed-call bar doesn't repeat the call shown in Next up ("1 more missed call"); one wording: Text Back.
- Today's Visits: "Schedule ›" pill; a moved visit shows the name in full with "Moved to …" under it.
- Sidebar: Calls above Texts; sync status centered; fits 13" screens (tighter spacing on short windows).
- Timer: a second click closes the picker.
- Removed the settings button from the Texts and Emails headers.

**Saved data carries forward**: before a new version first changes saved data, a full backup is made and checked. Upgrades only add; patients, checklist, notes, templates and settings are never dropped. A test now opens an older version's data with this build and checks everything is still there.

## Logged for 3.2.1 (from Almas, Nov 30) — done in 3.2.1 except where noted
- History: rename to **Activity Log** (don't confuse with medical history), in the sidebar, title and CSV name.
- Activity Log: strange gap between the TODAY label and the search/filter panel; remove it.
- Activity Log: the expanded "Waiting 50" detail is meaningless; show details in plain words (or hide internal counts like this).
- Activity Log: entries sorted by date/time, newest first, with the time shown on the left of each row.
- Move the activity log out of Settings and merge it into the Activity Log (one place for everything).
- Activity Log: rows like "Marked read · RingRx" repeat many times; consider grouping repeats.
- **Bug (Mac, Settings → App → Data):** the buttons on the right of each row (Backup File, Contacts, Keep Sent History, Activity Log, Spam Numbers, Diagnostics, GitHub) don't show; only the labels do. The (i) tooltip is cut off on the left edge. Likely from 3.2's new card/overflow styles; check every Settings card on Mac sizes.
- **Settings: simple and minimal** (Almas). Today rows put the label far left and the controls far right with a big empty middle; buttons look like faint plain text (Restore, View, Manage, Set Up, Open), and some are cut off at the right edge (Backup File, Contacts, Keep Sent History). Redo Settings as compact cards: label + one-line hint on the left, clear buttons right next to it, fewer rows (group or hide rarely used ones under "More"), nothing off the edge at any window size.
- **Alerts settings too complicated** (Almas). Now: 8 rows × two coloured pill buttons each, plus cell number, test button, visit-minutes field and a separate Reminders Nudge card. Simplify: one plain table with two checkbox columns (Pop-up, Text to my cell), short row names, no descriptions under each row (hover hint only), cell number and Send Test in one line at the top, and fold Reminders Nudge into the same card. Consider a simple preset at the top ("Pop-ups only" / "Pop-ups + texts for patients" / "Custom").
- Sidebar footer: "Synced · just now" is left-aligned while Sync Now is centered; center it to match (or merge both into one button: "Synced just now · Sync Now").
- Today: Next Up and the missed-call bar can show the same call twice ("Text Back" and "Text Them Back"). If Next Up is already that missed call/voicemail, hide the bar (or count only the others: "1 more missed call"). Use one wording everywhere: "Text Back".
- **Accounts settings (Windows screenshot): simplify.** RxNT says "Connected" and "Can't confirm" and "signed out" at once; pick one plain status per account. One line each: name, status dot, "Last checked just now", one main button (Reconnect only when needed), ⋯ for the rest (Forget sign-in, check frequency). Patient List sub-row folded into RxNT's status. Doximity's unlabeled switch gets a label or moves into ⋯; "First import: whole inbox" moves into ⋯. Status pill sits next to the name, not in a far-left column.
- Accounts, less text (Almas): show just the email (no "Signed in as"), no "checks every N min", no "Sign-in saved…" sentence. Doximity's switch (turns fax checking on/off) moves into ⋯ as "Pause fax checking"; no unexplained switch on the row.
- Today's Visits header: the "Schedule" link looks off (plain teal text jammed against "Updated…"). Make it a small button/arrow ("Schedule →") with breathing room, or drop it (sidebar already has Schedule). Same check on other panel headers.
- Today's Visits row: a long status pill ("Cancelled · moved to Tue, Dec 8") squeezes the patient name to one letter. Name always wins: pill shortens to "Moved → Dec 8" or wraps under the name.
- Accounts page layout and wording (Almas: "better wording and button placement"). One row per account: [icon] Name · email/number · status dot ("Working" / "Needs sign-in" / "Checking…"), small grey "Updated 2 min ago" under it. Right side, always in the same spot: one button only when action is needed ("Sign In"), then ⋯ (Sign In Again, Forget Sign-in, Pause Checking where relevant). RingRx shows "Texts from (979) …" as its second line. RxNT's Patient List shown as "Patients updated 3 h ago". No sentences.
- Sidebar order: Calls above Texts (Inbox: Calls, Texts, Emails, Faxes, RxNT). Keyboard shortcuts follow the new order.
- **Saved attachments, organized** (Almas): save a file once in Settings, give it a name and a category (e.g. Forms, Policies, Directions, Welcome packet), then pick it from an "Attach saved file" list (grouped by category, searchable) when writing an email. Rename, recategorize, replace or remove anytime. The welcome packet becomes one of these saved files.
- **Saved data must never be lost across builds:** patients, checklist, notes, templates, settings, history. Data lives in the app's own data folder (never inside the app install, kept on uninstall). Every build: migrations only add, never drop; a backup is taken before any migration; a test checks that a copy of the previous version's data opens with everything intact.

## 3.2.0 (Windows + Mac): work never waits, History, templates, greetings, new look
**Nothing waits anymore**
- Fax filing, batch texts, syncing, retry downloads, referral checks and Send Now run in the background. A spinning Ruhwell mark (bottom of the sidebar) shows something is working; click it for the Activity list (like downloads), with each step and the result.
- Filing a fax asks for a **title and description** (filled in for you, change them if you like). The duplicate check looks for both the custom and the standard title.
- Fax **Print** button.

**Templates**
- Shown as previews; **Edit** opens the editor (name, type, insert chips, live preview). Placeholders only show while editing.
- New ready-made templates: Missed Call (from Maria's voicemail wording), Voicemail, Referral Outreach, Waiting Room. All can be renamed, retyped, duplicated, reordered, deleted, and set as the **default for their type** (★).
- Text Them Back on a missed call uses the Missed Calls default; voicemail callers get the Voicemail template.

**History** (new, in the sidebar)
- Every action in one place, by category (texts, emails, faxes, calls, schedule, patients, tasks, settings, sign-ins), with who did it, full details, search, and CSV export. Kept 400 days.

**Greetings**
- Morning brief the first time the app is seen each day: greeting plus the day in one line (visits, next one, texts, missed calls, faxes) and Let's Go.
- Welcome back after 3+ hours away: a small banner with what came in.
- Wrap-up near closing time: texts, emails and faxes handled today, and what's left.
- Never within 10 minutes of a visit, no patient names. Settings → You & Alerts → Greetings.

**Diagnostics**
- Usage counts (which features are used, which aren't) and a settings snapshot (no patient details).
- Send Diagnostics to GitHub: weekly automatically, or Send Now. Private repo only; the key is stored encrypted on the computer.

**Look and feel**
- Today's look carried everywhere: soft white cards, teal selection edges, terracotta section labels, rounded fields with teal focus, airy dropdown menus that pop from where they open, windows with a Ruhwell colour line.
- Smoother animations: views ease in, buttons press, ticks pop, windows open and close softly. Reduce Motion keeps everything still.

**Also**
- Needs Attention back to normal (no collapse). Next Up unchanged.
- Asked once per computer who uses it (Maria or Almas); the name is used in greetings and History.

## 3.1.0 (Windows + Mac): patient safety, sync reliability, Maria's requests
**Syncing and sign-in** (from the outside review, checked and adjusted)
- Faxes can't get stuck on "already running": each fax check owns its windows, and a cut-off check ends cleanly.
- RxNT "needs a code / password": every RxNT check stops until someone signs in (no repeated tries). A banner on Today says what's paused and since when, with one **Finish Sign-in** button. It works the same for RingRx, Gmail and Doximity.
- RxNT sign-in: "landed" now means really on RxNT's app (not a sign-in page carrying it as a return address). The session is proven in a separate window.
- The schedule no longer flips between visit counts (today's EHR-only visits were compared before being added back).
- A check finishing after its time limit no longer counts as success. On a napping Mac, a long pause counts as sleep (no checks until someone's back). Tray "Sync Now" goes through the normal checks.

**Save to Chart** (Maria: it kept saying "Try again")
- Every filing is logged step by step: how far it got and which form fields RxNT still called invalid (field names only), so the next diagnostics show the cause.
- The form is filled the way RxNT's date field expects (it now also gets a "leave the field" signal), with one more fill before giving up.
- Before uploading, the app checks whether that exact fax is already in the chart (e.g. filed from the other computer); if so it's marked filed, not uploaded again.
- A lost reply after pressing Save counts as "not sure" and is never retried automatically.
- An unconfirmed try in one chart blocks filing the same fax into a different chart.
- After a "not found", uploading again needs Maria's confirmation and 15 minutes.

**Patient safety** (texts and emails)
- If saving the history fails after RingRx accepted a text, the text still counts as sent (no resend).
- Sign-in problems before a text is sent are clear failures, not "maybe sent".
- "Did it go out?" only counts a new text, not an identical one sent earlier.
- Sending hours are checked again right before a retry.
- Gmail accepting an email without confirming it counts as "not sure, check Sent".
- Timer pop-ups say "Time's up" without the label (no patient names on a lock screen).
- A phone number removed in RxNT is removed here too.
- Switching text conversations clears the previous message box at once, so the wrong conversation can't be answered.
- An email filled in for one patient can't go to a different recipient until it's filled in again, or you confirm you checked it.

**Maria's requests**
- **Missed calls:** a bar in Needs Attention, "3 missed calls not answered yet · Text Them Back". Pick who gets it (all ticked), see the message, then the usual review and send; answered calls are marked done. New template type in Settings → Templates: **Missed Calls** (a built-in message is used until one is added).
- **Next Up** shows on its own, with **See N More** to open the rest (remembered). Before You Go chips still jump straight to their section.
- The **Add a task** box is at the bottom of the checklist.
- Faxes have a **Print** button (all pages, the normal print window).
- Notes: the date sits on one line in a pill with its arrows, and **Today** appears when looking back. "Line → task" is now a button, **Make Line a Task**.

**Who uses this computer**
- Asked once ("Maria / Almas / someone else"); changeable in Settings → Your Name.
- Used in greetings and in the activity log ("confirmed by").
- Greetings fit the moment: "Good morning, Maria", "Happy Friday", "Burning the midnight oil?", "Welcome back" after a few days away.

**Look and motion**
- The sidebar's bottom (status, Sync Now) no longer spills out with a long sync message.
- The window can't scroll at all (the Mac's extra 28 px).
- The A–Z strip in Patients lost its stray scrollbar.
- Schedule rows show one "Choose Message" button when nothing is suggested yet.
- Motion:
  - lists cascade in when a screen opens
  - Today's numbers count up when they change
  - buttons give a little when pressed
  - a checklist tick pops and strikes through
  - reading panes ease in
  - Needs Attention items drop in when expanded
  - all of it is off with Reduce Motion

**Diagnostics** (no patient details)
- Fax filing steps.
- Which screen the window is on, and screens added, removed or changed (for the window jumping between monitors).
- Where each schedule "drop" came from (scheduler / EHR / Availability counts).
- What sticks out when the page is too tall.

**Tests:** a new 3.1 test covering the safety fixes and Maria's changes (also checked with Windows line endings).

## 3.0.1 (Windows + Mac): fixes from testing 3.0.0
- Calls and Texts: the grey "Not a Patient" tag was drawn as a tiny circle, with its text spilling over the call details. It shared a class name with the (i) info icons. The info-icon style now applies only to the icons.
- Settings → Accounts: the Patient List's status pill was squeezed the same way, so "Working" overlapped "Patient List". Fixed.
- Settings → Communication and App: a stray closing tag from the 3.0 Alerts redesign left those cards outside the scrolling panel, leaving a big empty gap above them on tall windows. Fixed; every Settings tab now starts right under the header.
- Settings → App: labels in Title Case (Daily Backup, Backup File, Keep Sent History, Activity Log, Spam Numbers, Data Folder).
- Narrow windows (icon rail): the sync status pill and the Sync button spilled past the rail, and the logo was cut off. They now fit, and the logo is hidden in the rail.
- Today on narrower windows: Needs Attention keeps the full height on the left; Today's Visits, Checklist and Notes stack on the right (it used to squeeze Needs Attention to make room for a second row).
- Opening greeting lasts about 2.8 s instead of 1.3 s, with slower, calmer motion (still skippable with a click or any key).
- Before You Go: the "to Send or Fix" chip lumped two unrelated things together and clicking it did nothing (it opened Today, where you already are). Now:
  - It's split into "Ready to Send" (tomorrow's reminders, Google review requests) and "Patients Missing Info" (an upcoming patient with no phone, or a minor without a parent set).
  - Clicking those chips, or "Schedule Changes", opens that section in Needs Attention, scrolls to it and briefly highlights it.
  - Needs Attention section names now match the chips ("Ready to Send", "Patients Missing Info").
- Text preview window redesigned:
  - The message shows as a light outgoing bubble in a phone-style thread (not a solid teal block), with a character count and how many parts it goes as.
  - "Remind Me If No Reply" sits on one line with the menu on the right.
  - The outside-sending-hours note is one line with its icon centred.
  - "Send now anyway" is now "Send Now".
- Motion:
  - Windows spring open and shrink away when closed; the backdrop fades.
  - Sending one text stays on the preview ("Sending…" on the button), then the bubble flies off before the window closes.
  - All instant with Reduce Motion.
- Diagnostics: the layout checker no longer reports the closed Faxes picker (it sits off screen on purpose); the closed picker is now hidden properly.
- **Email categories simplified** (Almas: the old set was confusing). Now just three:
  - **Appointments** (first): real booking events only, like a patient who booked, requested, moved or cancelled a visit through ZocDoc, Psychology Today, Headway or another booking service, or a patient emailing to reschedule or cancel. Judged from the sender and subject, so newsletters or emails that merely mention a "schedule" no longer count. These rows also get a teal "Appointment" flag.
  - **Billing & Payments**: insurance, claims and EOBs, invoices, receipts, payouts, bank statements, payroll and tax.
  - **Other**: everything else. Bounced emails stay in Other with a terracotta "Not Delivered" flag on the row.

## 3.0.0 (Windows + Mac): one big release of everything from testing 2.4.1
**RxNT sign-in and syncing**
- Quiet RxNT sign-in now logs each step (page host only), proves itself with a second schedule read, and keeps the session cookies for every rxnt.com host so it survives restarts.
- Code waits are remembered across restarts; an authenticator request says "needs a code", not "failed".
- Mac sleep fixes:
  - No catch-up during a dark wake; syncing waits until you're actually using the computer.
  - Wall-clock time limits: a run that's too old after wake is cancelled at once.
  - Hidden reader windows are closed when a run is cancelled, so nothing stays "busy".
  - App Nap is blocked only while a sync runs.
- Billing is read at most every 25 minutes and remembers which route worked (faster Prescriptions).
- Timer runs are labelled "timer", not "catch-up".

**Layout**
- The window never scrolls. Every screen fits, and each panel scrolls on its own with slim scrollbars.
- Narrow windows: the sidebar becomes an icon rail below 1280 px; lists open items full width with a Back button; names never wrap mid-word.
- A sensible minimum window size.
- Checked at 1040×660, 1280×720, 1440×900, 1512×982 and 1728×1117.
- Mac: translucent sidebar, tighter scale (90%), proper spacing around the window buttons.

**Look and colour**
- One colour system across the app:
  - terracotta: urgent or late only
  - teal: patients and normal actions
  - sage: done
  - grey: information
- Patient names stay dark.
- Darker text, stronger cards and fields (no more pale on pale), readable tags and buttons, a single clean outline on every search bar, hover colours fixed.
- Title Case and spelling fixed throughout.

**Today**
- Checklist and Notes are separate cards again.
- Before You Go is a terracotta card with a clickable chip per item.
- Changes Today is coloured by type, and the "While disconnected" prefix is replaced by a small tag.
- Visit strip coloured by status.
- Notes search sits inside the Notes card.
- **Do Later follow-through:**
  - A pop-up (no names) when a snoozed item is due.
  - A "Back from Later" tag.
  - A Later section listing what's snoozed and until when, with Bring Back Now and Change Time.
  - The count shows "3 · 1 later".
- Reminder and Later menus: one line per option, label left, time right.

**Clock and timer**
- The timer moves to the top right as a pill.
- The clock's day line shows visit dots: sage for done, teal for to come, terracotta for next.
- The next visit is a highlighted card that turns terracotta in the last 5 minutes.

**Texts, Emails, Calls, Faxes**
- Wider lists so full names fit. The search bar is at the top in Calls.
- Answered threads show "Replied 9:07 PM". Conversations that just end ("thanks!") get a Mark Done hint and don't count as needing a reply.
- Emails:
  - Category chips: Appointments (incl. ZocDoc), Patients, Pharmacy, Insurance & Billing, Records & Labs, Delivery Problems, Updates, Other.
  - Readable reading pane on a paper card (capped line length, darker text, teal links).
  - Sent emails use the official fonts.
- **Saved Files library:**
  - Keep any number of files.
  - Templates choose which files they attach.
  - The composer's Attach menu offers them.
- Faxes:
  - Category chips wrap so all are visible.
  - The sender is taken from the cover page when Doximity only shows a city.
  - The received time is read more reliably.
- Save to Chart:
  - Suggestions from the name and DOB on the fax, with match strength.
  - **Mark as New Referral**: the app checks RxNT every 20 minutes during office hours and offers to file the fax once the new patient appears.
  - "Done · No Chart Needed".
  - A tidier ⋯ menu (File / Sort / Junk).

**Schedule**
- One date pill with arrows built in, a Today button, and the Day/Week switch.
- No separate refresh button.
- A week strip under the header (date, visit count, cancellation dot); arrow keys move days or weeks.
- Week labels: This Week / Next Week / Last Week.
- Date picker:
  - Teal header.
  - Weekends tinted.
  - Today ringed in terracotta.
  - Visit dots; "Tomorrow" removed.
- One split Send button per row.
- Selected rows have a teal edge.
- The summary strip is evenly spaced, with Select All Who Need a Text outside it.
- A visit moved within the same day shows once.
- A second real visit gets a "2nd visit today" note.

**Patients**
- Sort by First Name (default), Last Name or DOB, remembered; names always show First Last.
- Letter headers and an A–Z jump strip.
- ALL-CAPS names shown in normal case.
- A "New" tag for a week on patients who just signed up.

**Settings**
- Alerts redesigned: grouped Patients / Schedule / Work, labelled Pop-up and Text toggles, and a Your Cell block.
- Template rows show just the name, ★ for the default and an (i).
- The Patient List sits inside the RxNT row.
- Each account shows how often it's checked right now.

**Motion**
- An opening greeting (logo, "Good evening, Maria", date; about 1.3 s, click or any key skips).
- iOS-style feedback for Sent / Done / Spam / Later / Filed / Back to To Do: a small centred card with an animated icon, and the row slides away.
- The date picker springs in.
- Everything respects Reduce Motion.

**Diagnostics** (still no patient details)
- Logged: sign-in steps, power and wake events, window size and display, screens and buttons used, renderer errors, and a layout checker that logs anything cut off or overflowing.
- The saved file starts with a summary.

**Tests:** new 3.0 test (snooze wake-up, nameless pop-up, name case, sort, alert keys, no window scroll).

## 2.4.1 (Windows + Mac): fixes from ChatGPT's review of 2.4.0, plus pop-ups without names
- **RxNT quiet sign-in (important):** 2.4.0 closed the hidden window before the "schedule really loads" check finished, so a sign-in that worked could be reported as "needs you to finish signing in". Fixed (the check now finishes first).
- **No late overwrite:** a read that timed out can no longer write older data over a newer read (portal), and every new run invalidates older ones.
- **Patient email:** removed only when the chart actually has an email field left blank. A chart that didn't fully load never deletes a good address.
- **Schedule:** a day missing the Availability view counts as "can't confirm" (shown, retried) instead of "up to date". A sudden drop is believed only when a second read shows exactly the same visits. If RxNT won't say whether it's still loading, an empty screen must stay unchanged longer before it counts.
- **Patient list:** finished letters aren't read again, so even a slow list completes a full pass. Charts that didn't open are counted and retried.
- **Verification codes:** "RxNT/Doximity is waiting for a code" is saved and survives restarts. The saved password isn't used again until you sign in yourself.
- **Doximity:** "You have no access" is no longer mistaken for an empty inbox.
- **Same status everywhere:**
  - The sidebar only says "Synced" when every account is confirmed; otherwise it shows what's still checking.
  - Today says "Nothing waiting so far · Still checking …" instead of "All caught up" until everything is confirmed.
  - The sync card says "Still checking" when a part hasn't answered yet.
  - A part never confirmed since opening shows "can't confirm" after a while, instead of "checking" forever.
- **Gmail:**
  - Sign-in must be the practice mailbox (admin@ruhwellmed.com), and the new sign-in is kept only if the inbox really loads; otherwise the old one is put back.
  - The "emails didn't load" warning adds up across pages.
- Refresh buttons (Today, prescriptions, texts, email) use the same shared check as the timer, so they always update the status.
- No syncing while the computer is offline. After waking, only parts not read in the last 2 minutes are read again.
- **Diagnostics:** any capitalized word that isn't one of the app's own words is hidden, so a name can't end up in the log. The saved file's header lists each account's status without raw text.
- **Desktop pop-ups never show patient names** (see below).

## Desktop pop-ups never show patient names (in 2.4.1)
Almas: pop-ups can show on a locked screen, so names stay in the app only.
- Schedule changes, texts, portal messages, new patients, prescriptions: the pop-up says what happened and when ("New booking: Tue 3:00 PM"). The click opens the details in the app.
- Checklist reminder: "A checklist reminder is due." (the task text is only in the app).
- Wrap up / Chart this visit: the time only, no name.

## 2.4.0 (Windows + Mac): connections stages 1 and 2, from the Codex reliability review
Stage 2: data is checked before it replaces what's on screen; sign-in is one careful attempt; one status per account.
- **Schedule:** a day is checked before it's shown. The wrong date is refused. An empty screen still loading is not an empty day. If the Availability view didn't load, visits only it had shown are kept. A day that suddenly loses most of its visits is read once more before it's believed.
- **Patient list:**
  - A chart's details are only used when its chart number matches (never mixes two people). A blank chart number isn't proof.
  - A search that timed out is not "no patients".
  - Charts that didn't open are retried next run.
  - The list picks up where it stopped and retries letters that didn't load; a full pass is complete only when every letter loaded.
  - An email removed in RxNT is removed here (typed-in addresses are kept).
- **RxNT sign-in:**
  - Only one quiet sign-in at a time (start-up, a sign-out noticed by a read, and the start-up timer share it), so the saved password is sent once.
  - "Signed in" only after the schedule really loads.
  - A page that needs a click (security check, notice) gets one notice: "RxNT needs you to finish signing in" (click opens it).
  - After a code is asked for, no more quiet attempts until it's entered.
- **Doximity:** after a code is asked for, one notice and no more quiet sign-ins with the saved password until it's done.
- **Signing out on purpose** (RxNT, Doximity) stays signed out: no quiet sign-in until you sign in again.
- **Gmail sign-in:** proved before it's kept. It must read the practice mailbox (@ruhwellmed.com); the wrong account is refused and the old sign-in stays.
- **RingRx:** "needs a verification code" shows as its own state instead of a plain "not connected".
- **One status per account,** worked out in one place and shown the same way in Settings, the sidebar, Today and the sync card:
  - Working · checked 9:42
  - Retrying
  - Needs you (with the exact step: sign in, enter code, finish signing in, password changed)
  - Can't confirm · last checked (after two failed reads, or no confirmed read for about three missed checks)
  - Offline · showing saved information
- RxNT's status now includes portal messages, not just schedule and prescriptions.
- Today never says "All caught up" while any account needs you, can't confirm, or is offline.
- The hidden RxNT window is rebuilt automatically if it crashes or stops responding.

### Stage 1 (connections)
A sync now only counts when real data actually came in. Before, "nothing crashed" counted as success.
- Every part reports what that attempt proved: worked, failed (with the reason) or skipped (busy / not signed in). Only "worked" updates "last checked". Skipped never counts as success or failure.
- One run per part at a time. The timer, Sync now, waking up and the sync card all share it and get its real result (the sync card no longer reports an older result).
- Every part has a time limit (2 to 8 minutes; patient list 35). A stuck read counts as failed and is retried, so nothing holds "Syncing…" forever. RingRx sign-in, refresh and reads, the RxNT portal read and Doximity file downloads all have their own time limits too.
- Prescriptions: when RxNT has signed out (or the page fails), the old list stays with its real time and is no longer marked as just checked.
- RingRx: a reply in an unexpected format is a failed read; saved texts and calls are kept instead of being replaced with nothing. Signing in or out of RingRx forgets the previous account's number.
- Gmail: sign-out works (it was calling itself forever). Sending needs a check that worked just now. Emails that didn't load are retried once, and if some still fail the list says so with "Try again" (never a quietly shorter list).
- Doximity: an empty inbox counts as signed in (it used to wait up to 15 minutes). The fax screen refreshes when an earlier failed download comes through.
- Sign-in: "incorrect verification code" is treated as a code step, not as a wrong saved password (RxNT and Doximity).
- After waking up or Wi-Fi coming back: waits for the internet, then reads every overdue part (not just schedule/texts/portal). A failed forced run keeps its short retry.
- A failure while opening a hidden window can no longer leave prescriptions or faxes stuck as "busy" until restart.
- Sidebar says "Synced" only with a real read behind it; otherwise "Checking connections…". The sync card shows "still checking" (not a failure) when a part was already running.
- Diagnostics log now records start, ok, failed (with reason and attempt) and skipped for each part, and how it was started (timer, manual, catch-up).
- Test names replaced with made-up ones.

## 2.3.0 (built into the code, not released yet; waiting on the ChatGPT test pass)
Everything listed below is done, except the RxNT/Doximity "extra page" detection (still to do). Summary of how:
- Today: wider page; two main columns plus a Checklist | Notes card with tabs; visit status pill on the name line; faxes are their own group with the fax icon; Next up wraps cleanly; one action-button width; shorter checklist placeholder; unread-emails tile shows "—" until Gmail is read.
- Emails: one reading surface (no box in a box, natural height, system font); header is the subject + Done icon + ⋯ + Reply; read time on hover; list newest first, grouped by day, initials, unread dot at the left edge, HTML codes decoded, patient names for known addresses; both sides scroll on their own.
- "Scheduled emails" / "Scheduled texts" show only their own kind, with the count.
- Composer: borderless To/Subject fields; the app's own recipient list (name, email, next visit or DOB; starts-with matches first; top 6; arrow keys).
- Texts: New text button; compact Needs reply pill on the name line; range picker moved next to search. Sidebar: New text | New email.
- Faxes: list + full-width document; "Add to chart" opens as a side sheet (opens by itself when a likely patient was found); Read/Done/Filed times under each fax; chips in one scrolling row; simpler header.
- Sync: checks centered; Sync now (and opening with old information) shows a big centered card over a soft blur, with Keep working; it tucks into the corner when done or when clicked away.
- Clock: next visit on two lines. Settings: "Communication" tab (also reachable from Texts/Emails), drawn (i) icon, aligned template rows, signature placeholder, wider cards.
- Motion: view fade, sheet-style windows, Done check drawn + row slides out, badge roll, button press, gentle blur on panels still updating, a small celebration when To do reaches zero. All off with the system's Reduce motion.
- Focus rings show only when using the keyboard.

### 2.3.0 fixes from ChatGPT's test pass (each checked against the code)
- Email: the patient picked in To stays picked; typing a different address clears it; an address shared by two patients is never matched to one of them (composer, list names, replies, outgoing record).
- Email: switching threads clears the old one first, and a late answer for the previous thread can't take over the pane. Opening an email no longer cancels "Load older emails" (separate request counters).
- Email: read time is per newest message, so a new reply in an old thread gets its own time. Older messages expand with the keyboard. Long emails re-measure on expand and window resize.
- Scheduled: Cancel / Send now / Change time say what really happened ("Too late: it's already being sent") and refresh only that window, never over a composer. Scheduled texts count messages, not batches.
- Faxes: a late RxNT answer for a fax you've left can't change the fax on screen (a background success just updates the list). A refresh keeps the patient pick/confirmation and doesn't reopen a closed sheet. Read/unread failures are shown and undone. Closed sheet can't take keyboard focus.
- Sync card: a new run cancels the previous run's timers and click action.
- Today: Done counts once, and if saving fails the row comes back. Checklist: unchecking takes it off the Done count.
- Reduce motion: no button scaling, check mark still shows. Headings in Emails/Faxes use the serif font (wrong variable name before).

### Logged items (for reference)
**Cosmetic issues from Almas's Today screenshot (2.2.0, wide Windows screen)**
- On a wide window the page sits in a narrow centered column with large empty space beside the sidebar; use the width (or align left with a sensible max).
- Today's visits header is crowded: the title wraps to two lines next to "Updating…" and "Schedule". Keep the title on one line; move the freshness label under it or make it a small dot.
- While updating, Today's visits shows "No visits today" and the tile "0 visits today", which reads as fact. Show the saved schedule, or "Checking…", until RxNT has answered.
- Next up card: a long title wraps and the "· 12h ago" falls onto its own line.
- "New faxes" sits under "Prescriptions & RxNT" with the prescription icon; faxes should be their own group with the fax icon.
- Counts disagree: Today badge vs Needs attention count, and Texts nav badge vs the "texts to answer" tile. One definition per count, everywhere.
- Patient rows: the "RxNT portal" tag sometimes drops to its own line; keep tags on the name line or truncate the name.
- Row action buttons vary in width ("Open in RxNT", "Reply", "Send welcome"); align them in one column with a consistent width.
- Unread emails tile icon is a filled teal square, unlike the other tiles' soft icons.
- Checklist placeholder is cut off; use a shorter one.
- Notes header controls look off-center; the last Needs attention row is cut at the panel's bottom edge.
- General spacing and button alignment pass across all screens.
**Emails screen looks weird/cheap (Almas's screenshot)**
- Reading pane: the message sits in a box inside a box, on a white iframe block with a fixed height and empty space below; the email text uses Arial while the app uses its own font. Make it one clean reading surface (like Apple Mail): sender row with avatar, subject as the title, the body flowing naturally with comfortable margins and height that fits the content.
- Header is heavy: four buttons (Mark unread, More, Done, Reply) plus "1 message" and a letter avatar. Keep Reply as the one primary action, Done as a quiet icon button, the rest in a ⋯ menu.
- "Read 6:22 AM · Done archives it in Gmail" line looks like debug text; show the read time subtly (or on hover), drop the explanation.
- List rows: snippets show raw HTML codes (e.g. &#39;); decode them. The unread dot sits inside the subject line; move it to the left edge with a bold sender. Add small avatars/initials, tidy the date column, and keep long sender names from crowding.
- Selected row looks like a plain box; give it a clear but soft selected state.
- The eyebrow line in capitals with two email addresses is long and loud; shorten (e.g. "hello@ruhwellmed.com").

- Emails: both sides should be the same height and scroll on their own (the list runs past the window while the reading side is short). The message itself should scroll inside the reading side, not in a small inner box with its own scrollbar.
- Emails list sorting: newest first everywhere (Sent included), grouped by day like Faxes (Today, Yesterday, Nov 21…), with a clear count; "Load older emails" at the bottom.
- Sent list: show the recipient's name when known instead of "To: email@address"; decode HTML codes in snippets (&#39;).

- The "Scheduled" button says what it holds: "Scheduled emails" on Emails (shows only emails) and "Scheduled texts" on Texts (only texts), with the count.

- Composer fields: the Subject field shows a boxed input with a focus ring that overflows the right edge and doesn't match the borderless To line; the To field shows a dark ▼ (browser datalist arrow). Make To and Subject the same: borderless lines, soft focus underline, no browser arrow (own suggestion list for patients).

- Recipient suggestions use the browser's black dropdown (email first, name tiny and grey). Replace with the app's own list: light card under the field, patient name first in bold with initials, email underneath, next visit or DOB on the right; matches the start of first/last name or email (typing "a" shouldn't list everyone with an "a" anywhere); arrow keys + Enter; top 6 only. Practice addresses (@ruhwellmed.com) are never suggested as a patient's email (one patient record carries admin@ as its email).

- Texts gets its own **New text** button (like New email). The sidebar's "New message" becomes a split choice: **New text** and **New email** (two compact buttons, or one button with a small menu), both opening the same Message window on the right tab.
- Texts list polish: the "Needs reply" pill stretches across the row; make it a compact pill. The selected sidebar item shows a heavy dark focus outline after clicking; keep the outline for keyboard focus only.

**Faxes screen (Almas's screenshots)**
- Read/Done time belongs under each fax in the list (like Calls: "Done 6:23 AM"), not only in the header line.
- Three columns feel unbalanced: the document is small (53%) with empty space around it, the patient column is a long plain list, and in Done view the right column only says "Not filed to a chart." Plan: list (about 300 px) + the document filling the rest; the patient picker opens as a side sheet only when you choose "Add to chart" (search on top, this week's patients as compact cards, the chosen one shows name/DOB/chart with the confirm step). Done/filed faxes show their status as a pill in the header and no right column.
- Category chips take three rows at the top of the list; make them one compact scrolling row (or a dropdown).
- Header extras: drop the repeated "Done and Spam stay in this app" line (keep it in the (i) of More); shorten "received Thursday · 11:46 AM".
- List rows: the time gets cut off ("1:…"); give time its own spot next to the age badge, and keep the "Possibly <patient>" suggestion as a small second line.

**Sync card (loved, keep it)**
- The check marks sit off-center inside their filled circles (nudged left/down); center them exactly. Also check the spinner rings line up with the checks.

- Make syncing more visible without stopping work. Plan: (1) When it matters (app start with nothing fresh, or Sync now): the sync card appears larger in the middle over a soft blur of the page, with a "Keep working" button that shrinks it into the sidebar; it never blocks clicks for long and closes itself when done. (2) Background syncs: only the small sidebar status, no blur. (3) A panel whose information is old and being replaced gets a gentle blur with "Updating…" on it, while everything else stays usable.

**Settings → Messages**
- Rename the tab **Communication** (texts, emails, templates, sending hours belong together). Also reachable from where they're used: a small "Templates & settings" button in the Texts and Emails headers opens this same tab.
- Polish seen in the screenshot: template rows' chevrons don't line up (long previews push them); the empty Signature box is large and unlabeled (add a placeholder such as "Add your email signature"); cards stop at 860 px leaving empty space on wide screens.

**To investigate**
- Patient emails from RxNT aren't showing. The reader only looks for fields named Email/EmailAddress on the person record; RxNT may use another name (e.g. PatientEmail, PrimaryEmail) or another place. Next build: search the whole patient record for any field with "mail" in its name holding a valid address, and confirm the real field on a sanitized record.
- Record the actual error for each part (schedule, prescriptions, portal) and show it in Accounts and the sync card, so "couldn't load" always says what failed and why.
- RxNT shows "Needs a look · couldn't load" right after signing in (2.2.0, Windows), with Today's visits stuck on Updating and prescriptions "Checking RxNT…". Need which part failed (schedule or prescriptions) and why; the Accounts row should name the part and the reason instead of "couldn't load", and a successful sign-in should clear old failure counts and re-run both parts at once.

**Connection stability plan** (RxNT fixed itself a few minutes after sign-in: the first read failed, the retry worked)
- Right after a successful sign-in or Reconnect: clear old failures and read schedule, prescriptions and portal straight away (after a short pause so the new session settles).
- First failure retries in about 40 seconds (then 2, 5, 10 minutes) and shows "Retrying…", not "Needs a look". Amber only after two failures in a row; red only when sign-in is really needed.
- After sleep/wake or Wi-Fi coming back: wait until the internet is actually reachable and a few seconds have passed before syncing, so it doesn't fail on the first try.
- Keep one signed-in hidden RxNT window warm (light keep-alive every ~10 minutes, rebuilt if it misbehaves or grows), instead of starting fresh windows that each have to sign in.
- Recognize RxNT/Doximity extra pages (security check, notice, "continue") and say so with a one-click "Open RxNT to finish", instead of a vague failure.
- Save what was read even if one part times out, and record the exact reason for each failure (shown in Accounts and the sync card).

**Diagnostics log** (asked by Almas)
- A technical log kept on the computer for troubleshooting: each sync part (start, finish, how long, exact error), sign-ins and reconnects, sleep/wake and network changes, updates, crashes and background errors.
- No patient names, phone numbers, emails, message text or passwords/tokens: only part names, counts, timings and error reasons (scrubbed before writing).
- In the data folder under Logs/, one file per day, kept 30 days.
- Settings → App → "Save diagnostics" makes one file to send to Claude (or ChatGPT) when something goes wrong.

**Notes card (Almas's screenshot)**
- The day controls (‹ Today › search pin) drop to a second row, floating right and not lined up with the "Notes" title. Put them on the title row (compact) or as one tidy row under it aligned to the left edge.
- The writing doesn't sit on the ruled lines: the placeholder and text float between lines, and the first ruled lines are spaced unevenly. Match the line height to the ruling exactly so every line of text sits on a line.
- The margin line and the bottom rule use different colors from the other lines; make them consistent and lighter.

**Today feels crammed (Almas's screenshot)**
- Bug: the same new booking shows twice in Schedule changes (one "2m ago", one "12h ago"); one alert per patient + appointment.
- Four columns fight for space: Today's visits is narrow (title wraps, "Schedule" link cut off, time-strip hours squeezed), while Checklist sits mostly empty. Plan: Needs attention (wide) + Today's visits (wider) side by side; Checklist and Notes become one card with two tabs (Checklist | Notes) so they take one column, or move under on smaller windows.
- Visit rows are tall: time, name, type, note, then the status pill on its own line. Put the status pill on the right of the name line; keep the note line short.
- Needs attention rows: more breathing room between groups, quieter group headers, and one action column so buttons line up; show at most 3 per group with "Show more" (already) but keep the counts visible in the group header.
- Header row of each panel: title on one line, freshness as a small dot + time, actions right.

**Clock card**
- "Next visit in 8 h 25 min · Fi…" is cut off. Show it on two lines: "Next visit 3:00 PM" (bold) and "in 8 h 25 min · patient name" underneath; far-off visits (over 2 hours) can show just the time.

**"Syncing…" stuck in the sidebar**
- Cause: the patient-list refresh (every 4 hours) reads RxNT letter by letter, A to Z, plus patient details, which takes many minutes, and the sidebar counts it as "Syncing…" the whole time. Keep the sidebar on "Synced · 2 min ago" during that background refresh; show its progress ("Patient list 12 of 26") only in Settings → Accounts. Add a time limit so a stuck letter can't hold it forever.
- Also why patient emails are missing: patient details are only re-read every 14 days, so records read before email support haven't been re-read. Re-read details once for every patient that has never had its email checked (then back to every 14 days).

**Settings (i) buttons look off**
- The italic serif "i" in a thin ring sits slightly high/off-center and doesn't match the app's icons. Replace with a proper info icon (circle + dot + stem, same stroke as other icons), sized and vertically centered with the label text; tooltip opens on hover/focus with a short delay.

**Planned with it**: subtle macOS-style motion (view transitions, Done slide-out with a drawn check, count roll, sheet-style windows, list collapse, button press, Today panels fading from Updating to fresh, small celebration at To do = 0), short and quiet, honoring "Reduce motion". Then a ChatGPT test-and-debug pass on that version before release.

## 2.2.0 (Windows + Mac, Nov 24)
**Asked for**
- **No more 5-second auto-send.** The confirm window waits for you: Send, Send later, or Cancel (outside sending hours: "Send today at 8:00 AM" or "Send now anyway").
- **Simpler filters, the same everywhere**: To do · All · Sent (Done for faxes) · Spam. Unread is shown in the list itself (dot + bold), not as its own filter. The sidebar group is now "Inbox".
- **Email writing area**: a clean sheet with a quiet header (From / To / Subject), a soft toolbar, the body as a white page, and the actions in a footer that always stays visible.
- **Premium pass** across the app: softer layered shadows, finer borders, warmer background light, refined buttons and toggles, blurred backdrop behind windows, slimmer scrollbars.
- **Clock**: big serif time with small AM/PM, the full date, and a thin line showing how far through office hours the day is.
- **Settings, reorganized and shorter**: four tabs (Accounts · You & alerts · Messages · App). Explanations moved into a small (i) you can hover; each account row has one main button and a ⋯ menu (Check now, Sign out). Texts and Emails each have one card (sign-off, review link, templates / sender name, welcome packet, signature, templates). Data, backups, activity log and spam numbers are together under App.
- Faxes: one Done button; Download, Open in Doximity, Mark unread, Not patient-related and Spam are under More.

## 2.2.0 also includes: fixes from ChatGPT's second review, each checked against the code
- **Reply to the right number**: replying in a conversation from a patient's second number now goes to that number (it could use their main number). The number is shown next to Send. A slow-loading conversation can't paint over the one you just opened.
- **STOP check order**: both the patient list and STOP list are read first, then checked for a lock, before every text and its retry (the first text after a new lock could still go).
- **STOP never skipped after a crash**: replies are marked "processed" in the same save as the STOP itself, separate from the text history.
- **Fax chart match**: a matching chart number no longer passes when the DOB or name disagrees; names with accents compare correctly; no names at all isn't enough. Maria's confirmation is still required.
- **Failed or scheduled replies stay in Needs you**: only a reply that really went out clears the draft and marks the conversation done (Texts and Patients).
- **Siblings on one number**: a pending patient is merged into a chart only when it's clearly the same person (one pending record on that number and the name/DOB agree).
- **Back up now / before update**: the new backup is built and checked first, then replaces today's file; works even with daily backups off; reports the real result.
- **Emails don't count as text replies** (and don't show in the text thread or count as appointment reminders).
- **Scheduling IDs**: each Message window has its own random ID (two different texts at the same time can't collide); the welcome email gets its own ID from the same action.
- **Notes**: if a day's text can't save, the app stays on that day and retries, instead of moving on.
- **Fax download temp files** are removed at every start (a crash mid-download can't leave a copy).
- **Scheduled batch interrupted** by a lock or sign-out is tried again later; patients already texted are skipped; counts show all intended recipients.
- **Mark unread** on a text sticks even if RingRx already has it as read.
- **Emails**: "Load older emails" always shows when there are more; fixed a duplicate button id.
- **Slow sign-in pages** (RxNT, Doximity) no longer mark a saved password as wrong; only an explicit error does.
- **RingRx read retries**: up to 5,000 kept; ones that keep failing move to the back.
- Handled faxes stay handled for good (no 400-day expiry).
- Faster lists and badges: the combined text/call timeline is reused until something is saved.
- Alert clicks open the visit's local date (an evening visit no longer opens the next day).
- **Small windows / high scaling**: the window never opens bigger than the screen; Today's tiles stay on one row and drop their second line; Needs attention and Today's visits get more room; the sidebar tightens so Sync now stays visible; the fax side panel narrows.
- Texts: Mark unread, Spam and Block moved into one More menu. Calls: search also filters the callback list. Today panels stay clickable while updating.
- Settings loads its Email section directly (no longer depends on script order).
- Not taken: removing the send countdown (kept as before); renaming Emails "All" or Calls "Unread" (kept the same filter names on every screen, as asked).

## 2.1.0 (Windows + Mac, Nov 23)
**Same everywhere**
- Texts, Emails, Calls and Faxes share one set of filters: **Needs you · Unread · All · Sent (or Done) · Spam**, with counts.
- **Read and Done carry a time everywhere** ("Read 9:42 PM", "Done 9:50 PM", "Listened 9:44 PM"). Faxes now have Read/Unread (opening marks read, Mark unread), a **Done** button, and Spam / Not patient-related under More. Emails: Done = archive in Gmail, Report spam / Not spam, Spam folder.
- **One Message window**: Text and Email are two tabs of the same window, with the same **Send later** and **Send** buttons, from Today, the visit list, Patients and New message.
**Today and layout**
- Today opens with the last saved schedule right away. Each panel says **Updated 9:42** or **Updating…**; while it re-reads and what's shown is over 10 minutes old, the panel dims, then repaints when fresh.
- **Sync now** is in the sidebar under the status line ("Synced · 2 min ago"; click it for details). Duplicate refresh buttons removed.
- **Settings in four tabs**: Connections · Messages · Alerts · App.
**Safety fixes (from the code review, checked against the code)**
- If the patient list or STOP list can't be unlocked, no text is sent. Restoring a backup keeps every STOP (a later START still counts).
- Sending hours are checked for each patient in a batch; anyone not reached before closing goes to the morning. Scheduled batches remember who was already texted, so a retry never texts anyone twice.
- A double click or repeated request queues a message only once.
- An email whose sending was cut off (timeout, server error after submitting) is marked **Check this one** and never re-sent on its own. A sent email is never turned into "failed" by a logging hiccup.
- Notes: typing then switching days can no longer save one day's text onto another.
- Faxes already handled stay handled after the PDF is cleared (a small record is kept for a year).
- Shortening the schedule look-ahead no longer looks like cancellations.
- RingRx and Gmail: one sign-in refresh at a time; an expired access is refreshed and the read retried once; RingRx needing a code keeps the saved sign-in and stops retrying the password. Reads marked in the app that RingRx didn't take are retried after each sync.
- Visible keyboard focus.
**Not taken from the review (on purpose)**: removing the 5-second send countdown (kept; it already pauses for warnings and outside sending hours), per-item Done for texts (the current per-conversation Done works with the new Read/Done times).

## 2.0.0 (Windows + Mac, Nov 23)
- **Emails section**: the practice Gmail in the app. Read, reply, write, archive, mark unread; reading here marks it read in Gmail (and the other way round). Attachments can be saved.
- **Email composer**: formatting (bold, brand colors, headings, lists, links), templates, attachments, preview, signature. The Welcome template matches the practice's Gmail welcome, with the New Patient Welcome Packet attached by default (replaceable in Settings → Email).
- **Patients get email only from hello@ruhwellmed.com** ("Name patients see" in Settings). Sending is refused if Gmail doesn't list hello@ as a Send-as address.
- **Welcome email with the welcome text**: when RxNT has the patient's email, the welcome text window offers "Also email the welcome packet". Patient pages show the email (from RxNT, editable) with Email and Welcome email buttons.
- **Send later** for texts and emails (quick picks or a custom time) and **Sending hours** (default 8 AM–8 PM Mon–Sat): outside them the app offers "Send tomorrow at 8 AM" first; "Send now anyway" is still there. **Scheduled** list (Texts and Emails) to send now, change the time or cancel. Nothing is sent twice.
- **Read sync with RingRx**: a voicemail played or a text read in the app is marked read in RingRx; anything read in RingRx shows as read here.
- Google sign-in: Google Cloud project "Ruhwell Front Desk" (internal app, Gmail only). Load the key .json once per computer in Settings → Email, then Sign in with Google.
- Faxes: Download button saves a copy of the PDF (Downloads by default, named with the date and sender). The app's own copy stays encrypted; each save is in the activity log.
- Calls, calmer layout: time | name with one status chip ("Not called back", "Called back 4:54 PM", "New voicemail") | one short detail line | buttons on the right that never wrap (Text always last). Back-and-forth with the same number within an hour (missed → voicemail → call back) is one card with a small timeline. Voicemail text is one line; tap to read it all. The phone number no longer shows twice for unknown callers.
- Fix: voicemail length showed "268:48". RingRx gives it in milliseconds; it now reads "0:16".

## 1.6.4 (Windows + Mac, Nov 23)
- Fix: the app crashed with "Only absolute URLs are supported" when it started reading faxes. Inside Electron the reading library treated its language file as a web address. The file is now placed where the library always looks first, so it never goes online. Tested in a packaged build.
- Safety net: a background error is now written to the activity log instead of showing an error box.

## 1.6.3 (Windows + Mac, Nov 23)
Everything below (the 1.6.2 work plus the fixes from both reviews). 1.6.2 was a Windows-only test build.

### 1.6.2 work
Everything logged below is now in the code, tested (`npm test`) and smoke-run, except where noted: "cancelled & moved" is in Today and the Day view (not yet in the Week view or patient timeline), and the startup cleanup still needs a look at the names and paths of the entries on Almas's PC. The Windows installer script can only be compiled on the Windows build machine (CI).

### Installer and startup
- Installer takes care of processes: closes Ruhwell Front Desk (and any older Ruhwell app, e.g. Ruhwell Messenger) gently, then for sure, before installing (no locked files, nothing mid-save) and copies the saved data to "%APPDATA%\Ruhwell Front Desk Backup (before update)" before installing.
- "Restart to update" makes a fresh backup of today's data first (Windows and Mac).
- Installer takes care of startup: it removes every old or duplicate Ruhwell entry from Windows Startup apps (current user only; only entries with "Ruhwell" in the name or path). The app then registers itself once as "Ruhwell Front Desk", and also cleans leftovers on each start.

## 1.6.1 (Windows + Mac)
- Fix: 1.6.0 crashed on start ("Cannot find module './activity'"): two new files were left out of the installer. Added them, plus a test that fails the build if any file the app needs isn't packaged.

## 1.6.0 (Windows + Mac)
What's new, in short (details of each item are logged below):
- **Faxes from Doximity**, right in the app. Maria picks the patient, checks the name, DOB and chart # read fresh from RxNT, confirms, and the app files it into that chart and checks it arrived. This is the only thing the app ever writes to RxNT.
- **Schedule from three places**: Appointments + Availability (portal-confirmed visits, PNF) + the EHR's Today list, so confirmed visits never look cancelled. Cancel + rebook across a duplicate chart pairs as one reschedule; same-slot rebooks are visible; changes found after a gap say "While disconnected".
- **Real connection checks** every 5 min in office hours (10 after), and on start, wake and reconnect. Pills are green only after a real read; amber when stale; red when sign-in is needed. Start-up checks and quietly signs back in first, and only asks for what still needs you.
- **Settings → Connections** at the top (RxNT, RingRx, Gmail, Doximity, patient list) with Check & sync per row and Check everything now.
- **Sync card**: the Ruhwell mark fills with teal as each part finishes, with a live checklist; respects Reduce motion.
- **Calls & texts**: voicemail playback (1×/1.5×/2×), listened/read marks, Answered / Unanswered, a Spam button that remembers numbers for good (patients' numbers protected), Block in RingRx.
- **RxNT**: unsigned notes listed one by one (red), "Chart not started" on checked-in visits, the signed-in account name as RxNT shows it, sent & voided history inside Prescriptions. Sidebar says just "RxNT".
- **Schedule**: nothing is pre-ticked; one "Select all who need a text" button with the reason on each visit. "Review request" is now "Google Review Request".
- **Today**: "Schedule not checked since …" banner, a "Changes today" list, unsigned notes and new faxes in Needs attention, and a layout that fits smaller windows.
- **Window**: opens at about 90% of the screen and remembers its size; content never sits under the window buttons.
- **Activity log** (90 days, chart numbers only, CSV export) in Settings → Records, plus the spam list.

### Logged for 1.6.0
- RxNT work: prescription History (sent and voided) moves inside the Prescriptions group, as a collapsed "Sent & voided" line under the prescriptions that need you, instead of a separate section at the bottom.
- Bug (seen Nov 20): RxNT work said "Sign in to RxNT · RxNT signed you out" while the app showed RxNT as connected. Cause: the sign-in check only looks at RxNT's Scheduler page, but prescriptions/To-Do are read from the EHR pages, so when only the EHR side has signed out (or the check times out), the two disagree and the automatic re-sign-in never starts. Fix: check sign-in on the page that actually failed, start the saved-sign-in automatically whenever any RxNT read hits a login page, and when it truly needs you, show one clear "Sign in to RxNT" button (not "Check now") everywhere.
- Bug (seen Nov 20): RingRx asked to sign in again. Likely causes: the saved password only exists after signing in once on 1.5.3 or later, and a RingRx account with a 6-digit authenticator code can't be signed back in without that code. Fix: say exactly why ("RingRx needs your 6-digit code" vs "sign in once to save it"), keep the sign-in alive by refreshing it well before it expires (also while the app sits idle), and log (without passwords) why a refresh failed so the next case can be pinned down.
- Bug (seen Nov 20, after force-closing the app): the start-up sign-in screen asked only for RingRx; RxNT's sign-out only showed up later in Settings. Fixes: (1) on start-up, actually check every account (RxNT, RingRx, Gmail), quietly sign back in with saved sign-ins first, and show one screen listing only what still needs you; (2) write sign-in cookies to disk right after they're refreshed, so a force-close or crash can't lose the RxNT session; (3) never show RxNT as connected from a stale flag: trust only a real check.
- Real connection checks: every 10 minutes (5 during office hours, and right after start-up, waking or reconnecting) the app actually tests each account: RxNT on both the Scheduler and the EHR side, RingRx with a real request, Gmail by opening the inbox feed. The green/amber/red pills in Settings and the status line show the result of that test (with "checked 2 min ago"), not a remembered flag. A failed test starts the quiet re-sign-in right away; you're only asked when that can't work.
- Settings: one compact "Connections" card at the very top, merging Your accounts and Staying up to date. One row per account: RxNT (appointments, prescriptions & To-Do, portal), RingRx (texts and calls), Gmail, plus Patient list. Each row shows its health pill and when it last actually worked, with a "Check & sync" button that tests the sign-in and pulls fresh data right then. A "Check everything now" button at the top does all of them, always available. The long smart-sync explanation moves behind a small "How syncing works" link.
- Bug (seen Nov 20): RingRx showed green "Connected · checked 2 d ago" while texts and calls hadn't updated in 2 days. A pill must never be green when the last success is old: amber after 1 hour in office hours (4 hours otherwise), red when sign-in is needed.
- Bug (seen Nov 20): signing in (RxNT or RingRx) didn't refresh anything; only the manual Sync button brought the data in. Fix: a successful sign-in (manual or the quiet automatic one) immediately runs a full sync of that account's data (appointments, prescriptions & To-Do, portal / texts and calls) and updates the pills and screens.
- Window and layout fit (seen Nov 20): open at a roomier default size (about 90% of the screen, centered, remembered after you resize), and the Today board adapts to the window width instead of squeezing text: on narrower windows Next up puts its buttons under the text, checklist and notes stack under the visits, and the Needs attention column keeps enough width for names and actions on one line. Time strip labels that don't fit are hidden instead of being cut ("F…").
- Status line said "All connected" while Today showed "Couldn't check the RxNT schedule": both come from the same real check now (see Real connection checks).
- Window frame (seen Nov 20): the Windows minimize/maximize/close buttons sit on top of the page with a mismatched band, crowding the refresh button. Fix: a proper title strip the same color as the page, the same height as the drag area, with page content and header buttons starting below it (Mac: traffic lights lined up with the sidebar clock).
- Small layout fixes on Today: Next up keeps the full title ("Cancelled: Randy …" was cut), the checklist box hint fits ("e.g. call pharmacy at 3"), and the Notes header lines up (title left, day buttons right, no empty gap).
- Sync progress: pressing Sync / Check everything shows a small card with the Ruhwell cross mark filling up in teal as each part finishes, and a checklist beside it: RxNT schedule ✓ · Prescriptions & To-Do ✓ · Portal messages … · Texts & calls · Email · Patient list. Each line turns green ✓, or amber with the reason ("sign-in needed", "couldn't load") when it fails. Progress is real (parts finished), not a guessed percentage. The card closes by itself a few seconds after "All up to date", and doesn't block the app.
- Sync animation polish: the cross mark fills with teal like liquid rising from the bottom, easing smoothly toward each new step (no jumps). When everything finishes, it settles with a soft glow and the checkmarks pop in one after another. Checklist lines fade in as each part starts. If a part fails, that line turns terracotta gently instead of flashing. Animations stay subtle and short, and switch off when the computer's "Reduce motion" setting is on.
- RxNT schedule bug: appointments a patient confirms through the portal disappear from Scheduler → Appointments but still show under Availability (SchedulerV2/#/availabilitycalendar), with a status code badge. PNF = patient confirmed. Fix: also read the Availability calendar for each day, merge with the Appointments list by appointment (no duplicates), and never treat "missing from Appointments" as cancelled while it's still on Availability. Read the status badges (PNF, PND, CKC, etc.) and map them using RxNT's own status legend rather than guessing; show "Patient confirmed" on the visit card and count it as confirmed (no reminder text needed). Unknown codes show as-is. Add a test so a portal-confirmed visit never triggers a "cancelled" alert.
- Schedule cross-check (3 sources): for today, also read EHR → Today's Appointments (ehrv9/legacy/prescriberDashboard#/dashboard/appt, Individual tab), which correctly lists portal-confirmed visits. Merge Scheduler Appointments + Scheduler Availability + EHR Today's Appointments by patient + time; a visit counts as real if any source has it. "Cancelled" only when it's gone from all sources that cover that day (confirmed over 3 reads / 10 min as now). If sources disagree, trust the visit exists and note which source missed it in the log (no names). Future days use Scheduler Appointments + Availability; EHR list is today-only.
- RxNT account title wrong in the app: after sign-in, read the account name exactly as RxNT shows it in its top-right header (practice name + signed-in user, e.g. "Ruhwell Med · Almas Muhammad Baig"), save it, and show that in Settings → Connections and the status line. Refresh it on every successful sign-in/check; never show a stale or guessed name, a username/email, or a placeholder.
- Texts: one-tap "Spam" button on every incoming text/thread from a number that isn't a known patient (also in the ⋯ menu for any thread). It moves the thread to a collapsed "Spam" list, mutes alerts and badges for that number, keeps it out of counts and follow-ups, and shows a toast with Undo. Spam list is local; "Not spam" restores. If RingRx supports blocking a number, also offer "Block in RingRx" (opens RingRx; nothing blocked silently). Known patients' numbers ask "This is a patient's number — mark as spam anyway?" first.
- Voicemail playback: a ▶ Play button on each voicemail (Calls tab and patient timeline) with a slim progress bar, 1×/1.5×/2× speed, and the transcript underneath. Audio is fetched from RingRx on tap with the signed-in session, played from memory, and never saved to disk. Playing marks it "listened" (dims the badge). If RingRx doesn't give the recording for a message, show "Listen in RingRx" instead. First verify which field/endpoint on the RingRx voicemail record carries the audio before building.
- Schedule: stop pre-selecting patients. Currently visits are auto-checked when they look eligible (seen today → after-visit text; upcoming → reminder), which feels random and risks an unintended send. New: nothing is selected on open; a clear "Select all who need a text (N)" button checks the eligible ones in one tap, with the reason under each ("Seen today · no review ask yet", "Tomorrow · not confirmed"). Selections reset when switching days.
- Missed reschedule (today, patient cancelled + rebooked, no alert). Likely causes in current code, fix all:
  1. RxNT reads were failing today while the pill said "connected" → watcher saw nothing. Fix with the real connection checks above, plus: if the schedule hasn't been read successfully for 20+ min in office hours, show an amber "Schedule not checked since 2:10" banner on Today and in the menu bar. After reads recover, diff against the last good snapshot and report anything missed as "While disconnected: …".
  2. Portal-confirmed visits vanish from the Appointments list (see 3-source fix). The "suspect day" guard (count dropped by half → assume bad read) can then hide a real cancel. Use the merged 3-source list for counts and diffs.
  3. Cancel + rebook into the same slot, or a new record with the same time, is reported as quiet "rebooked". Make it a visible "Rebooked" alert when the old one was cancelled by the patient/portal.
  4. Matching uses patientId only; a duplicate chart under the same name gives "new" + "removed" (or nothing if held). Also pair by normalized name + DOB.
  5. Changes for later days wait 20 min to merge cancel+rebook; if the app sleeps/quits in that window the pending change can be lost. Persist pending changes and flush them on next start.
- "Changes today" list on Today (collapsed): every schedule change seen today, including quiet ones, so nothing depends on catching a notification. Each schedule read logs a no-PHI line (time, source, count, ok/fail) for troubleshooting; Settings → "Copy diagnostics".
- Rename "Review request" → "Google Review Request" everywhere: template name (default + migrate existing saved template if still named "Review request"/"Review"), Today batch ("Send 3 Google Review Requests"), pills ("Google review asked Nov 20"), history/log labels. Keep id 'review' so past history still counts.
- Unsigned encounters get real attention (count is read today but only sits in the To-Do list):
  - Top of Today as a red "Sign 1 note" card with patient + visit date per note, oldest first, age shown ("from yesterday", "3 days"), and "Open in RxNT" per note (read from the Unsigned Encounters list).
  - Nudges: after each visit's wrap-up time, "Sign today's note?" if still unsigned; at end of day the closing card won't say "all done" while any are unsigned; any note unsigned 24h+ gets one desktop notification next morning (no names in notification text) and shows on the menu-bar badge.
  - Visit checked in ("Check-In Completed") with no encounter started (RxNT shows the "+") → "Chart not started" on that visit.
- EHR dashboard appointment Status column gives full words (Pending / Patient Confirmed / Check-In Completed) — use it as the source of truth for status mapping instead of guessing codes (PND/PNF/CKC).
- NEW: Faxes (Doximity). Doximity has no public API, so read the Doximity fax inbox the same way as RxNT: hidden signed-in window (sign-in saved locally/encrypted like the others; Doximity may ask for a code → notify). Every sync: list new received faxes, download each as PDF (Doximity offers "Download PDF"), store encrypted in the app, never in plain files.
  - Faxes tab + Today card "2 new faxes": preview pages in-app, sender fax/name, received time, page count.
  - Patient pick (Almas, 2026-11-20 — safest approach): the app does NOT guess or pre-select a patient. Each new fax shows its preview and "Which patient is this for?" with a searchable patient list (type a few letters of name or DOB; today's/this week's patients listed first for speed). Maria picks the patient herself.
  - "Add to chart" uploads directly (Almas approved 2026-11-20: the ONE exception to RxNT read-only). Flow: confirm screen shows the fax preview next to the RxNT patient's name + DOB + chart # (read fresh from RxNT, not from the fax) → Maria taps "Yes, this is the right patient" → app uploads the PDF to that patient's Documents with a clear name (Type – Sender – Date) → reads the chart back to verify the document is there → marks "Filed to chart ✓" with an "Open in RxNT" link. The patient shown is always the one she picked; if that chart can't be read from RxNT, upload is blocked. No upload without that tap; never in bulk; if upload/verification fails, nothing is marked filed and she gets "Didn't upload — try again / open in RxNT". Each upload logged locally (time, chart #, doc name). Add tests: no-confirm = no upload; no pick = no upload; chart unreadable = blocked; failed verify = not marked filed.
  - Also: "Not patient-related"/spam, link to open the fax in Doximity, filed faxes auto-cleared from the app after 30 days. Alert text: "New fax" only, no names.
- Sidebar: rename "RxNT work" → "RxNT" (nav label, page title, tooltips, notification click targets that say "RxNT work").
- Activity log (RxNT + Doximity), kept 90 days then auto-pruned: one line per action the app takes — fax received (sender fax #, pages, time), fax filed (chart #, document name, who confirmed, verified ✓/✗), upload failures, sign-ins/sign-in failures, sync reads (ok/fail, counts), schedule alerts sent. Chart # instead of patient names; no fax content, no passwords. Stored encrypted locally, append-only (app can't edit old lines). Settings → Activity log: filter by date/type, "Export CSV" for bookkeeping.
- Read/listen + answered status (in-app only; nothing is sent to the patient):
  - Voicemails: "New" → "Listened" (played ≥5s, or transcript opened) with time. Incoming texts: "New" → "Read" when the thread is opened. Bold/dot until read; counts on sidebar and Today use unread only.
  - Every incoming call/voicemail/text also shows "Unanswered" (amber) until there's a later call out, text out, or "Mark handled"; then "Answered · called back 3:40" / "texted back 3:42" / "handled". Filter chips: Unread · Unanswered · All.
  - Mark unread / un-handle available (with Undo). Status kept per item locally on that computer; logged in the activity log.
- Calls: same "Spam" button as Texts on every call/voicemail from a non-patient number. Shares one spam list with Texts (marking a caller spam also covers their texts and vice versa): hides from Calls, mutes alerts/badges, never counts as "Unanswered" or "needs callback". Undo + "Not spam"; patient numbers ask first; "Block in RingRx" link if RingRx supports blocking.
- Spam is remembered permanently: numbers marked spam are saved (encrypted, included in backups, survive updates/restarts). Any future call, voicemail or text from that number goes straight to Spam automatically — no alert, no badge, not Unanswered. Settings → Spam numbers: list with date marked, "Not spam" to remove. A patient's number is never auto-spammed (if a saved spam number later becomes a patient's number, it's un-spammed and flagged once for review).
- Doximity sign-in follows the exact same rules as RxNT/RingRx/Gmail: sign-in saved locally (encrypted) only after a successful login; quiet automatic re-sign-in (single submit, origin-checked) when the session drops; keep-alive + session cookies persisted; code/2FA prompt → one notification "Doximity needs a code"; wrong password → mark bad, stop retrying, ask once; "Forget sign-in" in Settings. Included in the periodic real connection checks (pill green only on a successful fax-inbox read, amber when stale, red when sign-in needed), the startup "check all, sign back in quietly, show only what still needs you", the Connections card with "Check & sync", and the sync progress checklist ("Faxes").
- Sync settings: add Doximity (Faxes) alongside RxNT, RingRx and Gmail — on/off toggle, how often to check (same choices as the others; default every 10 min, 5 in office hours), last checked / last new fax time, per-row "Check & sync", and included in "Sync now" / "Check everything".

## Next release (logged)
- Schedule: a cancelled visit whose patient is booked again (same chart, or same name + DOB; same day or within 14 days) is a **move**, not a cancellation (seen Nov 20: a patient cancelled at 10:00, was rebooked at 1:20 and checked in, but the 10:00 card still showed "Cancelled" with Message/Send).
  - The old card turns muted and compact: "Cancelled · moved to 1:20 PM" (or "Cancelled · moved to Mon, Nov 23"; wording chosen by Almas), with no Message/Send and no "Offer new time" anywhere (Day view, Today, alerts).
  - The new card says "Moved from 10:00 AM".
  - The day summary says "1 cancelled & moved" instead of a plain "1 cancelled"; the time strip and "not checked in" counts ignore the old one.
  - Same linking in the Week view and the patient's timeline. Add a test with this exact case.
- Today's visits: redo the time strip (current one reads as a "blob": back-to-back visits merge into one shape, no hours, cancelled/moved visits confuse it).
  - Each visit is its own small block with a 2px gap, colored by status (green checked in, teal confirmed, sand booked, grey not checked in); cancelled and moved visits are left out.
  - Hour ticks along the bottom (8, 9, 10 …) from office hours; a thin terracotta "now" line during the day.
  - Free time shows as a soft label only when the gap is 30 min or more ("Free until 12:40"), never squeezed or cut.
  - Hover or tap a block: name, time, status; click opens that visit.
  - If the day has no open gaps worth showing, the strip hides instead of drawing something meaningless.
- Fix (seen Nov 20 on 1.6.1): voicemail didn't play, and "Listen in RingRx" opened a page that doesn't exist.
  - Calls RingRx marks as voicemail now always find their recording (voicemail messages are kept with the calls and matched by number and time); before, some calls had no recording id and the app asked RingRx for the wrong one.
  - A failed play is written to the activity log with the reason (status and type only) so it can be traced.
  - "Listen in RingRx" and other RingRx links open the RingRx dashboard (its Activity list has voicemails and texts) instead of a missing page.
- In-app browser (seen Nov 20: "Open in Doximity" opened a normal browser that wasn't signed in). Every "Open in Doximity" and "Open in RxNT" opens inside the app, in a Ruhwell Front Desk window that uses the app's own saved sign-in (the same hidden session that reads faxes and the schedule), so it's already signed in. Back/forward/reload buttons and a "Open in my browser" option for anything else. Links to other sites still open in the normal browser.
- Fax preview (seen Nov 20: fax wouldn't open in the app): render the PDF pages in-app with a bundled PDF viewer (pdf.js) instead of relying on the built-in PDF plugin; page thumbnails, zoom, rotate. Still kept only in memory and the encrypted store.
- Fax pickup accuracy (seen Nov 20: "not picking up the right faxes"): verify each fax against its own page (sender, fax number, pages, received date and time) instead of guessing the date from the inbox's day headings; never treat an older fax as new; on the first run, show what was found and let Maria choose how far back to bring in (today / 3 days / 7 days). Recheck against what Maria saw before building.
- Voicemail (checked on RingRx's website Nov 23): Maria has only her own mailbox, no shared one, so that wasn't the cause. RingRx's own player uses /voicemails/<id>/voice_payload with the same sign-in the app uses, and it returns the MP3 fine. So the problem is the app picking the wrong recording id for some calls (fixed above); the activity log will now show the reason if one still fails. The voicemail record's "voicemail" field is the MP3 file name, not a link.
  - Reported Nov 20: faxes were missing (not wrong). To discuss in detail before building. Likely suspects: only the first page of the inbox list is read (Doximity loads more as you scroll), the first-run 3-day cutoff hides recent ones whose day heading wasn't read, and a fax whose PDF download fails is skipped silently. Fix all: scroll to load the full list back to the cutoff, show a fax even if its PDF didn't download yet ("Retry download"), and log each missed one.

- Fix (found Nov 23): fax preview was blocked by the app's own security setting (object-src 'none' stops the built-in PDF viewer). Allow it for the in-memory fax only (object-src blob:), on top of the bundled PDF viewer planned above.
- Fax dates (found Nov 23 on Doximity): the inbox groups recent faxes under weekday names ("Thursday", "Tuesday", "Monday"), not dates. The app couldn't read those and treated them as "now", so recent faxes got the wrong day. Fixed: a weekday means the most recent past one. (Still to confirm with Almas which faxes were missing.)

### From ChatGPT's review of 1.6.1 (Nov 23), each checked against the code
- **Missing faxes, root cause confirmed:** weekday headings ("Thursday") were read as Jan 1, 2026, so on the first run those faxes counted as older than 3 days and were put on the ignore list for good. The weekday fix is in. Also needed: on update, clear that ignore list and re-read the inbox so the skipped faxes come in; treat a date the app can't read as "unknown", never as old.
- **Faxes whose download fails** are saved in the list as "Download failed · Retry" instead of vanishing. Retries rotate, so a few bad ones can't block the rest.
- **Download button bug:** a script error on the fax page counted as "clicked". Only an actual click counts, and the TIF fallback runs whenever the PDF doesn't arrive. The download catcher only accepts files from that fax's own window.
- **Fax type from the file itself:** a PDF that Doximity sends as generic data was labeled TIF with no preview. The app now checks the first bytes (PDF or TIFF), stores the real type, rejects anything else (an HTML error page, for example), and fixes existing faxes when they're opened.
- **Read the whole inbox:** scroll the sidebar until no new faxes load, back to the cutoff.
- **"Open in Doximity"** uses the app's signed-in window (in-app browser above) with Doximity's own link format.
- **Fax list race:** clicking faxes quickly could show fax A's filing controls while fax B is highlighted. Each open is numbered and stale ones are dropped.
- **Filing to RxNT, safety fixes (must be in before filing is used on real charts):**
  - Document title includes the fax's own ID, and verification needs an exact match on that title in that chart after refresh. Two faxes from the same sender on the same day can't stand in for each other.
  - No double uploads: the fax is claimed before the upload starts, and the attempt (fax, confirmed chart, state) is saved before Save is pressed. After a crash or an uncertain result the app only re-checks the chart; it never presses Save again on its own. One filing at a time.
  - Right patient: if RxNT opens a chart directly from the search, its chart number, name and DOB must match the picked patient. Missing DOB, more than one match, or anything conflicting stops it. The main process re-checks the confirmed chart right before Save.
  - "Filled" and "saved" only count when they really happened: create the file with the RxNT page's own File/DataTransfer objects and the real file type, check that RxNT's form shows the attachment, title and category, check that Save is enabled, and treat clicking Save as an attempt, not a success.
  - Before 1.6.2 goes to Maria, test filing once on a test patient chart.
- **Voicemail:**
  - Play only shows when the call has a real recording id; it never falls back to the call's own id.
  - If reading voicemails fails during a sync, keep the existing voicemail-to-call matches instead of wiping them.
  - Match voicemails to calls only when it's one-to-one (an unclaimed call that went to the mailbox); otherwise the voicemail gets its own row.
  - Give clear failure reasons (no recording id, HTTP status, wrong file type, playback blocked) in the activity log, including when play() fails.
- **Installer:** do the close-the-app + backup in the customCheckAppRunning hook (runs right where electron-builder checks for the running app, before the old version is removed). Back up to a dated folder, verify the copy, and stop the update if copying existing data fails; a first install with no data is fine. Local `dist:win` builds the NSIS installer too (it was building the portable version, so the installer was never exercised locally).
- **Startup entries:** one stable name and the installed exe path. Remove only confirmed old Ruhwell entries (check names and paths on Almas's PC before writing the cleanup), then check the result: one entry when on, none when off.
- Voicemail labels (seen Nov 23 on Almas's PC): two calls showed "New voicemail · Play" (1 min, 31 sec), but RingRx's own list has no message for them (its 4 voicemails are 15–39 sec). RingRx sends a call to the mailbox ("mbx-" in its call path) whether or not the caller leaves a message, and the app took that as a voicemail. New rule: it's a voicemail only when RingRx has the message. Otherwise the call shows as "Missed · went to voicemail, no message" (still a missed call that may need a callback), with no Play button and no "New voicemail" badge.
- Faxes page wording: when Doximity isn't signed in on this computer, say so plainly with a "Sign in to Doximity" button right there, instead of "No faxes waiting".
- Status line (seen Nov 23: it said "All connected" while Doximity wasn't signed in in the app and the Faxes page said to sign in): the line now comes from the same real checks as Settings → Connections. A red account says "<name> sign-in needed", amber says what's wrong, and a source that isn't set up is named ("Connected · Doximity not set up"). It never says "All connected" unless every set-up account passed its last real read.
- Settings, simplified (asked Nov 23: "super complicated"):
  - Settings becomes 4 short sections with a small menu on the left: **Connections · Alerts · Messages · App**. Each opens on its own; nothing else on screen.
  - **Connections:** one line per account, like "● RxNT · Working · 5 min ago". Click a line to see the details (signed in as, saved sign-in / Forget it, Doximity on/off, how far back faxes go, Sign out). One "Check everything" button at the top. The explanation text goes into a small (i) tooltip. The patient list folds into the RxNT line.
  - **Alerts:** instead of a grid of checkboxes, a short list where each alert has one simple choice: **Pop-up · Pop-up + text · Off**. The alert-cell number only appears once something is set to text. "Visit starting in 15 min" stays as a single line.
  - **Messages:** your name/signature, templates (compact list as now), Google review link.
  - **App:** updates, start with Windows/Mac, backups, activity log, spam numbers.
  - Same look as now (Ruhwell colors), just fewer things at once. Nothing is removed, only tucked one click deeper.
- Modular app (asked Nov 23: "so future changes don't break the whole app"):
  - Split by feature. Each section (Schedule, Texts, Calls, Faxes, RxNT, Timer, Checklist & notes, Settings, Updates) gets its own folder with its main-process part, its screen and its tests. main.js keeps only start-up, the window, and wiring the sections in.
  - Each section registers its own IPC channels under its own name (e.g. "faxes:…"), and the window only talks to a section through its small preload API.
  - Fault isolation: if a section fails to load or throws, only that section shows "This part had a problem · Retry"; the rest of the app keeps working. Background syncs run per section with their own error handling, so one failing source never stops the others.
  - Shared pieces stay in one place: storage, activity log, notifications, sign-in helpers, colors and components.
  - Each section can be switched off with a setting, so a new feature can ship turned off and be tried first on Windows.
  - Tests per section plus the packaging check. A build only goes out if every section's tests pass.
  - Do this as its own release with no new features in it, then confirm everything behaves exactly the same before adding anything new.
- Fixes from the first look at 1.6.2 on Windows (Nov 23):
  - Fax preview showed the page turned sideways and zoomed into the margin: the viewer ignored the page's own rotation (faxes are often stored turned). It now keeps it, opens at "Fit width", and Zoom/Rotate/Fit width work from there.
  - Monday's fax (5 pages) was missing: "last 7 days" counted back from this exact minute, so a fax from that morning fell just outside. It now counts whole days, and the ignore list is cleared once more so it comes in.
  - "Which patient is this for?" showed "No matches" with nothing typed: "this week's patients" now come from each patient's last/next visit. Clearer hint when a search finds nothing.
- Faxes, round 2 (Nov 23, after comparing with Doximity):
  - Everything in the Doximity inbox comes into the app (not just the last few days); the first full import doesn't send alerts. Settings can still limit it.
  - Sorting help: each fax's first pages are read on this computer (OCR, bundled; nothing leaves the computer) and get a category: Prior authorization, Pharmacy, Lab results, Records, Referral, Insurance, Notice, Other or Unreadable. Category chips above the list filter by type.
  - Possible patients found on the fax (name and/or DOB) show under the fax and at the top of "Which patient is this for?" with what matched. Still only a suggestion: Maria picks and confirms the chart before anything is filed. Only the category and suggestions are kept, never the fax text.
  - "Which patient is this for?" search box: one clean border (the double box is gone).
- Calls, RingRx-style timing: the time and day are on the left of every row, and each row says exactly what happened, e.g. "Inbound · 0:43 · Left voicemail 0:16 at 4:53 PM", "Inbound · 0:04 · Hung up at voicemail, no message", "Outbound · 4:09". The voicemail's own length and time come from RingRx, so a voicemail never seems missing just because it's shown on its call.

### From ChatGPT's hands-on test of 1.6.2 on Windows (Nov 23), checked against the code
Passed there: voicemail playback (2 recordings, speeds), "no message" labels, installer backup + kept sign-ins, Open in Doximity in-app, moved visits, quick capture.
Fixed now:
- **Release blocker: filing never pressed Save.** The save step was lost when the fill/ready checks were rewritten. Restored, with the checks repeated right before a single click (right chart, one file, title, valid form, Save enabled) and a guard against a second click. Test added.
- A chart re-check that couldn't read the chart now counts as "unknown", never as "not there", so it can't lead to a second upload.
- No chart number from RxNT: filing is blocked (on the screen and in the main process).
- STOP no longer overwrites a do-not-text Maria set by hand, so a later START can't undo her choice.
- A "YES" on a shared or reused number only confirms when exactly one person got an appointment reminder there (sent texts now store the appointment id). Otherwise: "Reply needs review".
- One confirmed send = one operation id; a duplicate request returns the first result instead of texting twice.
- Two cancellations/bookings with no patient id are never paired as one reschedule (all three pairing paths). Test added.
- RxNT shows green only when every part is fresh (schedule AND prescriptions); otherwise "checking prescriptions…".
- A fax date the app can't read shows "Date unavailable", never "Today".
- A Front Desk text hides its RingRx copy only when the words match too.
- RingRx: a dropped connection during re-sign-in keeps the saved sign-in.
- Fax viewer: every fax opens upright and fit to the pane (rotation/zoom no longer carry over); the previous fax is released when switching.
Logged for later (not done yet):
- Today: one count per queue everywhere (tile, summary and sidebar agree, e.g. "10 need a reply · 3 unread"), one clear next action on the top card.
- Speed: draw only visible fax pages; RxNT portal messages only re-read changed conversations; show the last snapshot instead of blank screens while syncing; record time-to-first-screen.
- Small polish: "Quick task · Ctrl+Shift+Space" hint next to the checklist; "Line → task" becomes "Add this line to checklist"; fall back to another shortcut if that one is taken; time strip after hours says "Today's visits have ended" / "First visit at …"; keep "Needs callback" separate from "Unheard".
- Bigger ideas, ranked by time saved: one follow-up per patient across calls/texts/portal; pre-visit readiness line; refill follow-through; a "waiting on" queue; end-of-day handoff to tomorrow.
- Startup entry count: Windows blocked ChatGPT from reading it; check by hand in Task Manager.

## 3.8.0 (Windows + Mac)
- **Feedback for every action.** Every button that sends, saves, files, marks done, archives, backs up, signs in or syncs now shows it right where you clicked: it can't be pressed twice, fills while it works ("Sending…", "Filing…", "Saving…"), then says "✓ Sent 2:14 PM" (sage) or "Didn't send · Try again" (terracotta). It works through the app's bridge, so no button is missed (a test checks the list of actions).
- **Activity pill (top-right).** Always there: idle it shows the sync status ("Synced 2 min ago", or what needs you); while something runs it says what, with the Ruhwell mark filling with teal; then the result for a few seconds. Click for recent jobs, Sync Now and Open Activity Log. A small sync button sits next to it. The sidebar's status line and Sync Now are gone.
- **Confirmation cards** under the pill replace the bottom pop-ups and the centre animation: done cards tuck into the pill after a few seconds; problems stay until dismissed. A failed action always gets a card with the reason.
- **Activity Log clearer:** one line per action (what, the patient or item), who did it, and the result (✓ Done, or ✗ with the reason); days are labelled Today / Yesterday with how many actions; filter chips have icons; "By Staff" / "By the App".
- **Today layout:** top row is the inbox only (Calls, Messages, Faxes, Emails); bottom row is our work: Patients Today, RxNT Tasks (same calm cards), Checklist, Notes. A soft divider between the two rows, no labels. Two by two on small windows.
- **Checklist** looks like a to-do pad (fine dotted lines between tasks).
- **Clock v2:** more delicate (no numerals, hairline marks, thin deep-teal hands, fine terracotta second hand). A running timer inverts the dial: terracotta face with a darker wedge shrinking as time runs out, the time left inside the dial only, and +5 min / Pause / Stop as small buttons under it (city and date hide meanwhile). A little more space under the dial for "College Station". Clicking the dial pauses/resumes.
- **Time's up** no longer opens a window over your work: the dial says "Time's up" with +5 min and Done, beats softly every 4 s with a thin terracotta glow along the top of the window, and goes still after 5 minutes if ignored.
- **Heartbeat** (the one "needs you now" signal): two soft beats with a terracotta glow. Back from Later: Today refreshes, the returning cards beat twice with their "Back" tag, the Today count beats once. With the app in the background, the Dock icon bounces once (Mac) or the taskbar button flashes until opened (Windows).
- **Later tab** in Calls, Messages, Patient Portal, Faxes, Emails and RxNT Tasks (with its count): what was put off there, when it comes back, how many times it was put off, with Bring Back Now and Mark Done / Dismiss Here.
- **Patient Portal:** opens on All when nothing is waiting; the empty To Do says "Earlier conversations are under All" with Show All.
- **Schedule send button** is compact and quiet: porcelain with teal text, an icon for the kind of message and a short word (Review request, Reminder, Welcome, New time); the full template name is in the hover hint.
- **Small icons** in tags (clock for how long it waited, flask for labs, pill for pharmacy, shield for insurance, $ for billing, arrow for referrals, page for records).
- **Sidebar:** the New Text / New Email buttons are gone (each section has its own).
- From the last few days (in code since 3.7.0): Messages lane Texts tab opens again (and says "No texts waiting" when empty); one "Messages" entry in the sidebar with a Texts | Patient Portal switch; Notes header strip removed.

## 3.8.1 (Windows + Mac)
- More room for the bottom row (Almas, Dec 2, Maria's Mac): the activity pill now sits at the right end of every page's header (on Today, right of "things left") instead of a strip of its own; the space above the greeting is about 26px smaller; the bottom row gets that height.
- Bottom row a little taller than the inbox lanes (about 42/58 of the space), and Checklist and Notes wider (Patients Today 27%, RxNT Tasks 23%, Checklist 25%, Notes 25%). When Patients Today is narrow, its Schedule link becomes just the arrow and "Updating…" just the spinner.
- Next Up is one slim line (name, wait tag and the message on one row; smaller buttons) instead of wrapping to two lines.
- Mac and Windows match: the page starts near the top on both (Windows used to keep a 40px strip); on Windows the header row leaves room on the right for the window buttons, and the header itself is where you drag the window.

## 3.8.2 (Windows + Mac)
- Settings → Accounts → RxNT shows the sign-in used (the email/username saved in the app), not the practice and doctor name. Patient Portal's heading says "RxNT portal · <that sign-in>" instead of "admin account".
- Top bar no longer jumps: the activity pill has a fixed size and its own place, so status changes (Syncing… → Synced · just now) never move the buttons next to it.
- Messages: a conversation marked do not text now has "Allow Texts Again" at the bottom (with Undo). If the number itself replied STOP, it opens the contact, which asks before turning texts back on.
- Today panels clickable again: Patients and RxNT Tasks rows ignored clicks while "Updating…" showed (which in practice was most of the time). Rows lift on hover; the Patients and RxNT Tasks headings open their sections.
- Patients panel always shows today (no more "Patients Monday"); after the last visit a small line says "Next visits: Monday, Dec 7 · 4" and opens that day.
- Lane cards: at most 4 per lane, never cut off at the bottom; the hover preview opens from the card's own size and grows smoothly (moves up if it would run off the bottom), and fades away.
- Lane icons grow and tilt a little on hover (the heading opens the section); the bottom row's icons are now the same coloured tiles (Patients teal, RxNT Tasks plum, Checklist sage, Notes gold).
- The activity pill no longer jumps to Settings when clicked; it opens its list (recent jobs, Sync Now, Activity Log). The pill lifts on hover; the sync button turns.
- Notes search: the × sits inside the box; the "Today" button is readable.
- Timer buttons fixed (Almas, Dec 2): after the first press, +5 min / Pause / Stop stopped working (the feedback system locked the hidden timer buttons the clock presses for you). Each clock button now gives a small press and a soft ring when tapped; switching clock ↔ timer has a smooth turn, the face warming to terracotta while the wedge sweeps open.
- The activity pill has one fixed place for the whole app: top-right corner (Windows: just left of the window buttons; Mac: far right). Page headers line up under it.
- No strip of another colour at the top on Mac (the page reaches the top edge).
- Lane cards: a smooth lift on hover; when a name or message is cut off, a floating card shows all of it over the card after a short pause (instead of the card expanding and breaking the lane).
- Patients panel slimmer (24/24/26/26); after hours, when the next visits aren't tomorrow, it says "Next Visits · Mon, Dec 7" instead of "Patients Monday".
- Notes: the hint text and your writing use a readable warm ink on the yellow page.
- Sync card: lighter, the mark fills teal→sage, sage ticks, serif title, soft Keep Working button.
- Today: inbox lanes and the bottom row back to 50/50 (Almas, Dec 2).
- Windows: the right side of every header (with the activity pill at the far right) sits just under the minimise/maximise/close buttons instead of leaving an empty column for them.
- Emails: earlier replies quoted at the bottom of a message fold behind "••• Show earlier messages" (no more thin column of nested quotes); the subject and Reply/Archive stay at the top while you scroll.
- Sidebar: the open section is a soft teal wash instead of a white box; hover is smooth.
- Schedule send button: icons drawn in teal (they showed as blank discs) and a fixed 36px height.

## 3.8.3 (Windows + Mac)
- Every page: the title comes first and its subtitle sits under it in plain small text ("Faxes / From Doximity", "Good evening / Wednesday, December 2"), instead of a capitalised line above the title.
- Calls and RxNT Tasks: rows keep a readable width (up to 1120px), so Text / identify / dismiss sit near the name instead of across a wide window; on narrow windows the buttons move under the details.
- Texts and Patient Portal: the button under the reply says "Send"; pressing it asks "Send to <name>?" / "Send this reply?" with Cancel and Send (was "Review Reply").
- Do not text turned on or off on a contact shows straight away in their open conversation (composer back, or "Allow Texts Again").
- Templates menu ("All Templates"): wider, and the when-to-use labels (Cancelled, Missed Call, Any Time…) show in full instead of tiny cut-off dots; stays inside the window.

## 3.8.4 (Windows + Mac)
- Activity pill text no longer clipped at the bottom.
- One hover for every tile, card and icon: a gentle lift (no tilt, no underline, no colour change); the Patients Today icon no longer breaks on hover; email cards no longer flash when the mouse leaves.
- Later list: a soft rounded panel like the rest (was a hard white box).
- No sideways scrolling anywhere (Patients Today, Faxes, lists); slim, quiet scrollbars (the thick teal bar behind the Contacts letters is gone). Patients Today hides tags when the panel is narrow.
- Checklist reminder menu: hovering an option no longer re-wraps the text.
- Timer: the time left is a terracotta wedge on the normal clock face (elapsed time shows the clock underneath); hands stay deep teal.
- "N things left" opens a small breakdown (Calls, Messages, Faxes, Emails, RxNT Tasks, Schedule changes), each opening its To Do — no longer jumps to the Schedule.
- Clock no longer flickers every second (the row under it was being redrawn each second).
- Next Up only redraws when what it shows changes (no flashing on each sync).
- Patient Portal: plainer empty-state wording; Texts | Patient Portal counts look the same on both sides.
- Sync: always the small card in the corner (never the full-screen one); the extra refresh buttons on Faxes and Schedule are gone — the one by the pill does it all.
- Contacts sorted by DOB: groups every 5 years (1980–84, 1985–89…).

## 3.8.5 (Windows + Mac)
- Timer: the terracotta wedge sweeps open smoothly when a timer starts and folds away when it stops (was an abrupt jump).
- Lane cards: hover is a soft shadow only (no lift); the full-text preview closes with a fade and shrink — no terracotta flicker on Windows.
- Default window shape 16:10 (about 92% of the screen, centered); every computer starts from it once; tray menu → "Default window size" brings it back any time.
- RxNT Tasks as lanes: Clinical · Prescriptions · Billing side by side (each tinted, same cards), stacked on narrow windows.
- Calls: cards flow in two (or three) columns across the page, so a wide window isn't half empty.
- Later: a small floating window under the Later tab, with ×, Esc or a click outside to close (returns to the tab you were on); the same in every section.
- Later menu ("Bring it back"): clean label-left / time-right rows, nothing shifts on hover.
- Empty lists (e.g. "No spam calls") are soft rounded cards like the rest.
- Opening any section starts on its To Do tab.
- Texts | Patient Portal switch: even spacing.
- Patient Portal says "Replies as <the RxNT sign-in>" instead of "the RxNT admin account".
- Section subtitles name the account: Faxes "Doximity · <sign-in>", Calls and Messages "RingRx · <login>" (Emails and Patient Portal already did).

## 3.8.6 (Windows + Mac) — style cleanup, nothing new
- The style file (colours, sizes, hovers, animations) cleaned up: 3,434 → 3,034 lines; forced overrides ("!important") 598 → 397.
- Removed: rules overridden by a later identical rule (205), rules for things no longer in the app (~300: the old centre animation and bottom pop-ups, old sidebar status, old timer pill, old Today layouts), and empty rules.
- Hand-merged into one definition each (where most of the recent breakage came from): lane cards (was 13 hover rules → 1), the activity pill (58 rules → one block), the clock dial and timer (49 → one block), the Later / reminder menu (11 → one block).
- Checked: computed styles of each merged part identical before and after (idle, hover, busy/done/failed, timer running/paused/time's up); 64 screenshots (11 screens + hover, Later menu, timer, Later window, activity list; Mac and Windows layouts; 1300 and 1800 wide) compared pixel by pixel — the only differences are clock times and text that changes with time. Tests pass.
- Small intended change: a lane card that's marked done now fades out instead of vanishing.
- The checking tools are kept in tools/ (not part of the app) so every release can be compared the same way.

## 3.9.0 (Windows + Mac) — Depth & Motion, plus fixes
- Clock: the thick dark ring around the dial in 3.8.6 is gone (an unused timer ring lost its hiding rule in the cleanup; the ring itself is now removed). The cleanup checks now include the clock area (hands and times held still) so this can't slip through again.
- City menu: short list (Las Vegas, Los Angeles, Chicago, New York, Lahore, London) with each city's time now and the current one ticked; "Other city…" finds any city by name; "Remove <city>" in terracotta at the bottom; no "City" title. With two cities, both fit (Timer shows as its icon) instead of "Las Veg… 1:52 PN".
- Lane card full-text preview rebuilt: an exact copy of the card grows over it and shrinks back to the card's size before disappearing — no fade, so no doubled/ghost text when the mouse leaves.
- Later window opens already filled (from the last synced data) and updates quietly if something changed — no empty window that fills in a moment later.
- Depth: one three-level shadow scale used everywhere (big panels, cards inside them, floating menus/windows) with soft two-layer shadows and a faint top highlight; RxNT Tasks lanes' shadow no longer cut off at the bottom.
- Every press: buttons, cards, rows, sidebar items and chips shrink softly while held and spring back on release.
- Buttons show what they're doing: while sending, the paper plane flies off and comes back; saving/filing/archiving bob; syncing spins; Mark Done pulses; then the tick draws itself and the button springs; a failure gives a small shake. (Also fixed: buttons placed at a fixed spot on screen didn't show their working state.)
- Icons pop a little when the pointer arrives (buttons, sidebar, lane headings).
- Tabs (To Do / All / Sent / Spam, Day / Week, and every other tab group): one coloured pill slides and stretches to the chosen tab, changing colour on the way, with a slight spring.
- Texts | Patient Portal: fixed size on both pages; the white thumb slides from the side you came from.
- Switching a tab or mode: the content glides in instead of jumping.
- Menus open from where they were clicked with a small spring; fold-outs (Contact History, Sent & voided) open and close smoothly.
- Notes: the arrows step one day at a time (no longer jump back to today); the day shows at least "Fri 4" on narrow panels (Today button hides there; it's in the date menu); Pin removed; the search × sits centred inside the box.
- "Patients Today" renamed "Visits & Follow-ups" (it holds today's visits and what we owe patients in writing: welcomes, new-time offers, reminders, review requests for seen patients).
- All motion uses only movement and fading (smooth on Windows); people who switch motion off in their system get none.

## 3.9.1 (Windows + Mac)
- Clock: with no cities left there was no way to add one back (Almas removed both). Now a "City + Add" box sits next to Timer when there are none (adds Las Vegas and opens the city menu); removing a city has Undo.
- Messages lane switch (Texts | Portal) slides exactly like the page switch and the tab pills; the lane's list glides in when switching.
- Lane card hover: the full-text card now grows open smoothly (it was measured on itself, which skipped the opening motion; it now measures a hidden copy). Closing already shrank smoothly.
- Big rows and cards (Calls, RxNT, Later rows, lane cards) press gently with no overshoot, so they never grow past their list's edges (the clipped Calls row). Small buttons keep the spring.
- Notes: the separate Today button removed (the date opens the calendar, which has Today); the search × is now an icon centred in the box (the × character sat low).
- Kept: the spring as sections open (Almas likes it).

