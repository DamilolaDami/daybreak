# Building a signed Daybreak release

Run `pnpm typecheck && pnpm lint && pnpm test` before distribution. Update the desktop package version and add an entry in `apps/desktop/src/renderer/features/releases/notes.ts` for that exact version. Keep entries newest first. Entries are bundled and validated; they do not fetch a remote changelog. Users acknowledge each version independently and can reopen it from About or the command palette.

On macOS with a Developer ID Application certificate installed, run `pnpm --filter @daybreak/desktop release:mac`. Supply `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, and `APPLE_TEAM_ID` in the environment, or set `DAYBREAK_SIGNING_CONFIG` to a user-owned file containing those three values. The default file is `apps/desktop/.signing.env`, which is ignored by Git. Never add passwords or certificate exports to the repository.

The app-specific notarization password is read from Keychain service `dev.daybreak.notarize`, scoped to `APPLE_ID`. Set `DAYBREAK_NOTARIZATION_SERVICE` to reuse an existing authorized service, or provide `APPLE_APP_SPECIFIC_PASSWORD` securely in the environment. Do not enable shell tracing. No certificate is exported or uploaded by the script.

Outputs are under `apps/desktop/dist`: `mac-arm64/Daybreak.app`, `Daybreak-VERSION-arm64.dmg` and `Daybreak-VERSION-arm64.zip`. The app and DMG are notarized and stapled. The script verifies the app with codesign, stapler and Gatekeeper. It does not create a GitHub release or enable automatic updates. To install, copy `Daybreak.app` to Applications and launch that bundle. Launching `Electron.app` from node_modules will still identify the development host as Electron.

## Public update feed

`DamilolaDami/daybreak-releases` is the public distribution repository. Keep application source in the private `daybreak` repository. After signing/notarizing a release, generate `latest.json` with `node scripts/create-update-feed.mjs`, then publish it alongside the exact-version DMG and ZIP as a non-prerelease GitHub release. The feed contains version, platform, architecture, publication time, summary, installer URL and SHA-256. Never publish an unsigned or unstapled installer. The installed app checks the latest release asset without a token; About and the command palette allow a manual check. Newer compatible releases get a Download update card above What’s new and Plans. This opens the installer and does not silently install it.
