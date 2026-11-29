# Daybreak 0.1.0

The first release of Daybreak: a desktop agent for indie mobile developers. Each morning it tells you what changed across your apps, drafts the work, and changes nothing in a store until you approve a plan.

This is a developer preview. Run it from source with `pnpm install && pnpm dev` (macOS first). Signed builds and auto-update come later.

## Highlights

### A morning brief, everywhere you look
- **Today** is a written brief: a headline, what changed since yesterday, your three most important things, a short story per app with a two-week download trend, and recent five-star reviews. It's written at a time you choose, with a notification.
- **App Review comes first.** Daybreak watches App Store Connect every few minutes. A rejection becomes the brief's headline and top task, and in review, approved and rejected each send a notification.
- **Menu bar brief.** A sun icon shows how many things are waiting. Click it for a compact view of what needs you and each app at a glance; any row opens the right screen.
- **Friday recap.** Every Friday afternoon: downloads against last week, reviews and rating, replies sent and changes shipped.
- **Mute rules** keep an app out for a week or ignore very short reviews.

### Reviews
- One inbox for App Store and Google Play reviews, classified (bug, request, praise, spam) and translated automatically.
- Reply drafts in your tone, prepared overnight for the brief's review tasks. Nothing is posted until you approve the plan.

### Releases and the store
- **A processed build drafts its release plan**: attach the build to its version, ready for you to review.
- **Store setup by plan**: subscriptions and prices, listing text, builds and TestFlight, and full releases up to App Review submission. Each plan shows a diff, asks again for destructive steps, and logs every applied step.
- **Screenshot manager**: from the Preview section of an app's page, add, remove and reorder screenshots per device size and language, with size warnings, then approve the changes as a plan.
- **Undo listing edits** with one click. It drafts a plan that puts the old text back.

### Numbers
- **Sales**: daily first-time downloads and estimated proceeds from Apple's reports, Google Play installs, and RevenueCat subscription metrics.
- **Search & ASO**: App Store impressions, product page views and Get taps by traffic source (from Apple analytics, turned on through an approved plan), daily ranks for the search terms you track, and the competitors you keep meeting in search.
- **Your changes on the chart**: every store change you applied is marked on the sales and funnel charts.
- **Release impact**: equal before/after windows around a release, with honest limits on what they can prove.
- **Crashes**: spiking and new Sentry issues per app, linked to releases.

### The agent
- Chat with Claude Code or Codex on your existing subscription, or bring your own API key.
- The agent reads your apps, reviews, sales, funnel, keyword ranks, crashes and listings, and compares your listing with competitors. It only ever proposes changes; you approve them in a plan.
- Answers can include charts, comparison tables and checklists.

### Everything else
- ⌘K command palette for every action, keyboard support throughout, and native notifications with a Dock badge for plans that need you.
- Appearance settings with original backgrounds, accent color and glass or plain surfaces.

## Good to know
- **Your data stays on your Mac.** Store keys are encrypted with the macOS Keychain and never reach the UI, a chat or the database.
- **Turning on App Store analytics needs an Admin key.** Apple publishes the first reports 1–2 days later.
- **Keyword ranks come from public App Store search**, once a day per term. Apple doesn't publish search volume, so Daybreak doesn't estimate it.
- **App Review states are App Store only.** Google Play's API doesn't expose them.
