# App behavior and agent defaults

Date: 2026-11-30

## Decision

Persist startup, close behavior, per-source automatic sync intervals, quiet hours
and agent/model defaults in the existing typed app settings. Old settings get
current behavior as defaults. Patch schemas contain no defaults, so saving one
field cannot reset another.

Main owns native login-item registration and window lifecycle. Login registration
is available only for installed macOS/Windows builds; development bundles are
disposable. The OS is authoritative for actual login-item state. Apply the native
change before persisting it and restore the previous state if persistence fails.
Closing the main window can keep it running, minimize it, or quit. Explicit Quit
always bypasses the close preference; Dock activation restores a hidden window.

Worker-owned scheduling reads current settings on each scheduling pass. Zero
means automatic sync is off, while manual refresh and already queued work remain
unchanged. Sales and ASO share a conservative report schedule because Apple
publishes them daily. Store-status polling in main observes its own interval.

Quiet hours use local wall-clock time, including overnight ranges. Equal endpoints
mean all day. They silence native notifications and agent cues, including urgent
store notices, while work and Dock badges continue. Nothing is replayed later.

The default chat agent applies to new chats, not restored conversations. Optional
model IDs are passed as separate CLI arguments only for new CLI sessions. Review
drafting uses its explicitly chosen engine and that engine's model preference.
Empty model overrides defer to CLI defaults. Approval rules do not change.
