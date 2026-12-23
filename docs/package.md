# Relay · private evaluation candidate

Relay is an independent Claude Code Mod and companion skill for interactive
terminal sessions. This candidate is restricted to disposable synthetic
projects on Claude Code **2.1.353 or 2.1.357**. Linux support is
**experimental**. Linux live verification is deferred. Keep Relay out
of real workspaces.
It requires an operator-provisioned private fixture, verified storage,
a matching initial session ID and foreground-only execution. Installing
the plugin alone does not arm a conversation.

## Before enabling

Automatic handoffs are enabled by default inside an armed fixture. Relay
can replace the conversation **in the same terminal** and start a **billable
turn without another confirmation**. The default allowance is three
automatic handoffs per task. Manual transfers also use model capacity.
Native compaction stays available. Relay has no demonstrated quality
advantage over native compaction.

A handoff requires a ready note, a successful main turn, idle state and
verified ownership. The successor receives the note as a tool result and
must check the work before accepting. Ordinary tool permissions still
apply. An approval dialog can pause work. Relay grants no permissions.
The Mod uses native host APIs and has no runtime npm dependencies.
It reads lifecycle and usage metadata and its own handoff records. It
does not search history, contact external services or collect telemetry.

## Stop or recover

Use `/handoff status` at idle. If Relay announces a command conflict,
use `/relay-handoff` as the prefix throughout. Use `off` to disable
automatic handoffs, `cancel` to stop a pending transfer and Esc to
interrupt Claude. A successor may already be running. Inspect the current
session and stop other writers before `retry`. A review can rearm the
next human prompt. It never resends a prompt. An uncertain clear stays
blocked. Never grant extra permissions to force recovery.

## Removal and retained data

While enabled, `/handoff cleanup` previews one retired task and requires
confirmation. It leaves active or unresolved tasks alone. Quit trial
sessions before disabling, updating or removing the plugin through Claude
Code's plugin manager. Restart before checking the change.

Private notes, checkpoints and binding markers under the trial's
`data/chains/` directory are separate from the plugin cache. They may
contain project information. Uninstalling leaves these files and the
synthetic working tree in place. After any needed recovery, remove only
the verified disposable trial directory. Claude Code's own conversation
history, workspace trust, cached plugins and marketplace registration
have separate lifetimes.

[Project and operator documentation](https://github.com/Abstract-Dex/relay).
Copyright 2026 Rajdeep Basu. Apache License 2.0. See the included `LICENSE` file.
