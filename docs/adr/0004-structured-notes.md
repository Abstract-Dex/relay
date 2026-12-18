# 4. Exchange a bounded note through tools

Status — Accepted, 2026-12-18

## Context

Repeated summaries can lose instructions. A shared project file can be
overwritten, committed accidentally or mistaken for another task's note.

## Decision

The agent authors a [structured summary](../handoff-protocol.md). The Mod
preserves intent, validates the rendered size, saves a private note and
delivers only the latest authorized note to the successor. It never retrieves
conversation history. No automatic commit or clean working tree is required.

## Consequences

Notes stay outside the project and the successor needs no arbitrary file
path. Validation catches omissions and oversize notes. It cannot establish
the truth of claims. The successor independently checks the project and
pauses on material disagreement.
