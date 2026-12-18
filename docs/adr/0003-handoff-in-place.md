# 3. Replace the conversation at a safe boundary

Status — Accepted, 2026-12-18

## Context

A fork inherits the history we want to shed. A second terminal introduces
two potential writers and a launch result cannot prove takeover. Claude Code
offers a conversation change between turns.

## Decision

The Mod requests preparation. The main agent may defer, finish or save a
ready note. Require a successful end to that turn and an idle, unchanged
session. Clear in place, verify the new ID and submit one fixed prompt.
Require a read and explicit acknowledgment from the successor.

## Consequences

The terminal stays visible. The previous conversation leaves the screen.
Clearing and continuing are separate operations that can fail independently.
The [state machine](../state-machine.md) favors stopping for recovery over
duplicating work. A user interruption invalidates pending readiness.
