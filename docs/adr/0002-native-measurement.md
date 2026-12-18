# 2. Measure the main session directly

Status — Accepted, 2026-12-18

## Context

Transcript-based detection can misidentify large windows. Status line
scripts would require integration with a user's existing configuration and
could deliver a stale reading.

## Decision

Use the main agent's native context counts. Apply an advisory threshold and
an urgent threshold, each with a percentage and absolute ceiling. Skip
missing readings. Suppress duplicate reminders and high-baseline loops.
Keep the [threshold rules](../architecture.md) explicit.

## Consequences

Relay can observe long turns without polling the filesystem or changing the
status line. A percentage may differ from a display based on the compaction
window. Thresholds are hypotheses to evaluate. Neither crossing authorizes
a clear.
