# Store status watcher, weekly recap and listing undo

Date: 2026-11-29

## Context

Daybreak only learned about App Store Connect when the user opened a screen. A processed build, an App Review decision or a rejection could sit unseen for hours. Two smaller asks rode along: a recap at the end of the week, and a way to see (and take back) your own store changes next to the sales they might have moved.

## Decision

- **Main polls, the worker remembers.** Every 5 minutes main reads each App Store-connected app's 10 newest builds and versions (`readStoreStatus`, sparse fields) with the key it already holds, and sends the read to the worker (`store.recordStatus`, Zod-validated). The worker keeps one snapshot per app in settings (`store.status:<appId>`), diffs it in `core` (`diffStoreStatus`) and returns transitions. The first read of an app only sets a baseline.
- **A processed build drafts a release plan, once.** For `PROCESSING → VALID` (or a build uploaded and processed between two reads), main claims the build (`store.markDrafted`, so it is never drafted twice) and drafts the ordinary release plan: attach the build to its version, creating the version if needed, no submission. Nothing is applied without approval. If the plan can't be drafted (no export compliance answer, another version open), the user still gets a notification that opens the Builds tab.
- **App Review moves notify.** In review, approved and rejected each send a notification (`notifyStore`, on by default). A jump from in review straight to live counts as approved. A rejection notifies even while Daybreak is focused.
- **Rejections top the brief.** The brief reads the current rejected versions from the snapshots; a `rejection` task scores 200 and becomes the headline. When the set of rejections changes, the worker rewrites the brief (no notification) so it shows up right away and goes away after resubmitting. App Review's notes aren't in the API, so the task points to App Store Connect.
- **Menu bar brief** is a popover window under a tray icon (sun glyph drawn in code as a template image, with the count of things waiting). It loads the same renderer with `?surface=menubar` and shows the Today hero, tasks and app stories at popover size. Anything that navigates calls `menubar.openMain`, which closes the popover and opens the main window on that screen (or sends an agent prompt there). Right-click gives a short native menu (Open, Hide from the menu bar, Quit). `menuBarBrief` setting, on by default.
- **Friday recap** is composed from facts like the brief (`composeRecap`): downloads against the previous week, reviews and rating, replies sent and plans applied (from the audit log). It's written on Friday at 16:00 local, or on the weekend if Daybreak was closed then, never later. Stored as `recap.latest`, notified like the brief, and shown in a dialog and a banner on Today.
- **Change markers and undo** come from the audit log: applied steps carry `<appId>/<planId>/<stepId>`, so they group back into plans per app (`changes.list`). The sales chart draws a dashed line on each day with a change. Listing plans can be undone: `plans.revert` drafts a new listing plan with before and after swapped. The executor's stale check still refuses if the text changed in App Store Connect since, and the user approves it like any plan. An undo can't itself be undone from the list, and a change already put back loses its Undo.

## Consequences

- Polling costs 2 requests per App Store-connected app every 5 minutes, well inside Apple's hourly limit. Google Play has no equivalent review state in its API, so this is App Store only.
- Snapshots live in the settings table (no migration). If one fails to parse, the next read sets a fresh baseline and nothing is announced.
- The app shows as "Daybreak" (menus, About panel, app bundle) but its internal Electron name stays `@daybreak/desktop`. macOS stores the safeStorage key in a Keychain item named after the app, so renaming it would make every saved store key unreadable. In development, `pnpm dev` renames the local Electron.app bundle so the macOS menu bar shows "Daybreak".
