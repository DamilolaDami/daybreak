# 0006: Bundled agent sound cues

Agent completion and question sounds are presentation, played by HTML audio in the renderer from a fixed set of bundled CC0 media assets. No remote URLs, file paths or audio data are accepted from an agent. The existing validated agent events trigger playback; preferences are validated in contracts and persisted through settings IPC by the worker.

Completion and question cues have independent sound choices, including Off, and share a volume setting. Canceled or failed turns stay silent. Event IDs deduplicate repeated notifications. Playback failures never interrupt agent work; manual previews report failure in settings. The app retains its self-only content security policy for media.
