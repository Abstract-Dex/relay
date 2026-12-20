# 9. Validate paired checkpoints before human recovery

Status — Accepted for the synthetic core. Extends [ADR 0005](0005-durable-chains.md).

## Context

Claude Code 2.1.353 supports conditional file writes. A write can fail
after truncating its target. Conversation replacement and prompt delivery
cannot be committed atomically with a file update. Falling back to an older
balance could spend the same allowance twice.

## Decision

Keep two bounded metadata files in each private chain. After the initial
exclusive claim, conditionally copy the verified current snapshot to
`previous.json` before conditionally replacing `state.json`. Check both
versions and contents. Reconstruct ownership and charges by replaying
metadata through the transition rules without dispatching effects.
Require consecutive histories, a matching folder and the current session.
Never promote the previous file automatically.

An explicit review may rearm a verified owner for the person's next prompt.
An unacknowledged successor must retrieve and verify its note again. A
restart never submits work, repeats a clear or increments the allowance.
Refuse automation on an unresolved clear or an inconsistent record pair.

## Consequences

A failed update retains evidence for inspection but can require manual
reconciliation. Two writers starting from the same checkpoint contend
on the previous file before either can advance the current file. This
relies on cooperating conditional writers under one Claude configuration.
It does not provide protection against arbitrary external writers,
deliberate local tampering or power loss. See the [tests](../phase3.md).
