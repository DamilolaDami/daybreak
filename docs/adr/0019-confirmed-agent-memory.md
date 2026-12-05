# Confirmed agent memory

Date: 2026-12-05

## Context

Each chat starts from nothing, so users repeat their preferences ("never discount the yearly plan", "reply in a playful tone"). Agent tools may only read or propose (AGENTS.md §6.1), and untrusted text must never steer the agent, so the agent can't keep its own memory.

## Decision

- **Notes live in `agent_memory`** (`app_id` null for every app, `source` user or agent, at most 200). The worker is the only writer, and removing an app deletes its notes.
- **Only the user saves.** `propose_memory` shows a card in chat; the note is saved through `memory.save` only when the user clicks Save. In Settings → Agents → Memory the user adds, edits and deletes notes.
- **How the agent sees them.** New chats get the notes in the system prompt as a fenced block, labelled as context and never approval, with agent-suggested notes marked. Resumed CLI sessions keep their first system prompt, so mid-chat the agent reads them with `get_memory`. `get_recent_decisions` summarizes recent plans and their outcomes.

## Consequences

A note saved during a chat reaches that chat only through `get_memory`. Notes are plain text the user controls; they never change what tools may do or what a plan needs.
