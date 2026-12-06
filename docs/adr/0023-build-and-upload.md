# Build and upload for testers

Date: 2026-12-06

## Context

ADR 0022 lets agents run the user's commands, but a build that should reach testers needs two more things: signing files that git ignores (`android/key.properties`, a keystore path), and a store key to upload with. ADR 0022 deliberately keeps ignored files out of the checks worktree, and a fastlane lane would need its own copy of the store keys in the user's environment, which Daybreak never forwards.

## Decision

- **The user sets the build per store** (Settings → Apps → Commands → Build and upload): argv, folder, a 1–90 minute limit, the output (`.ipa` / `.aab`, or the folder it lands in), and up to 10 ignored files to copy in. Daybreak suggests Flutter and Gradle builds; it never sets one itself, and no agent tool can.
- **The agent can only propose.** `propose_build_upload` drafts a one-step plan (`release.build.upload`) pinned to the current HEAD commit. Nothing runs before approval, and the step stops if HEAD moved.
- **Where it builds.** The ADR 0022 checks worktree at the approved commit. Listed ignored files are copied from the user's checkout (small regular files only) for the build and deleted afterwards, whether it passed or not.
- **How it uploads.** With the store keys Daybreak already holds, brokered to the worker for this one step:
  - **App Store → TestFlight:** `xcrun altool --upload-app` with `--apiKey/--apiIssuer`. The `.p8` is written to a fresh `0700` temp folder (`API_PRIVATE_KEYS_DIR`) for the upload only and removed in `finally`. The key is redacted from any error text.
  - **Google Play → internal testing:** the Edits API, uploading the bundle, then setting it as the internal track's completed release in one committed edit.
- **Testers only.** Uploads never reach a production track or App Review. Releasing stays the existing release and rollout plans.
- **Retries are safe.** A bundle Google already has (same SHA-256) is reused, and Apple's "already uploaded" counts as done.

## Consequences

- Writing the `.p8` to disk for a few minutes is the one place a store key leaves `safeStorage` as a file. It is private to the user, lives in a temp folder Daybreak creates and deletes, and never enters the repo, logs or SQLite.
- The build runs the repo's code with the user's permissions, after an explicit approval of the exact command and commit.
- Fastlane lanes that upload by themselves stay ordinary "Asks first" commands (ADR 0022). Their credentials are the user's own setup.
