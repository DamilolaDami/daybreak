# A masked field for API keys that aren't files (RevenueCat)

Date: 2026-11-29

## Context

AGENTS.md §6.2 says keys are chosen with a native file dialog and never pasted into a text field. That fits App Store Connect (.p8) and Google Play (.json). RevenueCat's v2 secret keys are strings, with no file to pick; asking users to save one into a .txt first is friction with no real safety gain.

## Decision

String API keys may be entered once in a masked field (`type="password"`, no autofill or spell-check) in Settings → Store keys. The value is sent renderer → main once over `credentials.connectRevenueCat`, verified with the provider, then stored only in the safeStorage-backed secret store. It is cleared from the field as it is sent, never returned over IPC, never written to SQLite or logs, and never given to agents or the worker (RevenueCat reads happen in main). Agents still never ask for keys in chat.

## Consequences

The renderer briefly holds the typed key in memory. Store keys (.p8, service-account JSON) still go through the native file dialog. Any other string key needs the same treatment and a mention here.
