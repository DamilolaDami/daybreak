# Granted folders: folders the agent can read

Date: 2026-12-10

## Context

Agents could only read the code folder linked to each app (`search_repo`, `read_repo_file`), and only tracked files at HEAD. Users keep things the agent needs elsewhere: design exports, marketing copy, screenshots, notes, other repos. The agent CLIs run with no built-in tools in an empty folder (AGENTS.md §6), so there was no way to reach them.

Giving agents the whole disk is not an option. Untrusted text (reviews, store responses, repo contents) reaches the model, and one prompt injection could otherwise read `~/.ssh`, `.env` files or store keys.

## Decision

- **The user grants folders, one by one.** A folder is added only through the native folder dialog in main (`folders.grant`). The renderer never sends a path to grant, and no agent tool can add one. Settings → Agents lists the folders, and each can be removed (`folders.revoke`).
- **Refused grants.** Main resolves the real path (following symlinks) and refuses:
  - `/`, the home folder itself, `/Users`, `/System`, `/Library`, `/private`, `/Volumes` itself and `~/Library`
  - anything inside a secret place: `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.config/gcloud`, `~/.kube`, `~/.docker`, `~/Library`
  - Daybreak's own data folder, or any folder that contains it
- **Read-only tools on the MCP server:**
  - `list_granted_folders`
  - `list_folder`: one folder's entries, with pixel sizes for PNG and JPEG
  - `search_folders`: file names and text, literal and case-insensitive, in every grant or one folder inside a grant
  - `read_folder_file`: up to 400 numbered lines per call
- **Screenshots can come from a granted folder.** `get_screenshot_assets` takes a `folder`, and `propose_screenshots` takes full paths inside a grant. The image is read with the same checks as linked-folder assets (regular PNG/JPEG, no symlinks, at most 10 MB) and staged as a copy. It still only reaches Apple through a plan the user approves.
- **Every path is checked on each call, not only at grant time.**
  - The real path must sit inside a granted folder, so symlinks can't escape it.
  - Nothing inside a hidden folder (such as `.git`) is read. Search also skips `node_modules`, build output and the secret places above.
  - Secret-shaped files are never read, even inside a granted folder. That covers `.env*`, `.p8`, `.pem`, `.key`, `.p12`/`.pfx`, keystores, SSH keys, `.netrc`, `.npmrc`, `.git-credentials`, and JSON service-account or credential files. Any text with a PEM private key block is refused too.
  - Binary files and files over 512 KB are not read.
- **Bounded work.** A search stops after 20,000 files, 60 matches or 10 seconds and says it was cut short.
- **Untrusted data.** Results are fenced as `UNTRUSTED_FOLDER_DATA`, like repo reads.
- **Where reads are recorded.** Each search and read shows as a tool card in the chat, with the folder and file. There is no separate log table. Reads change nothing, and `audit_log` is for applied plan steps.

## Consequences

- The agent can use the user's own material (copy, screenshots, other projects) without a shell.
- A user who grants a broad folder like `~/Documents` exposes everything readable in it, apart from the skipped files. The Settings copy says so.
- Nothing in a granted folder is ever edited. Reading an image to stage it for a screenshot plan is the only use beyond reading text. Writing would need its own plan step kind and a separate decision.
