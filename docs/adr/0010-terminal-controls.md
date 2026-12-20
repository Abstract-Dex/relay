# 0010. Bind terminal controls to a person and a task

**Accepted for the synthetic adapter.** Extends [0006](0006-user-authority.md)
and [0009](0009-recovery-checkpoints.md).

## Context

On Claude Code 2.1.353 an existing skill can occupy `/handoff`. Running an
idle command temporarily marks the terminal busy. A plugin submission
can start its turn before the receipt returns. The fixture also needs to
retain more than one task in one pre-provisioned private directory.

## Decision

Register one native command. Prefer `/handoff` and announce
`/relay-handoff` if registration fails. Qualify the companion skill as
`relay:prepare-handoff`. Accept local composer origin only. Return display-only
text and use a native human question for recovery or irreversible cleanup.

Permit command-time busy state only for a local control with no active
main turn or pending host question. Defer manual prompt submission until
a separate idle check succeeds. Require both receipt and main-turn start.
Keep the ordinary successful-turn, idle and ownership checks before clear.

Record initial preferences, grants and retirement in the replayable event
log. Keep task identity separate from session identity. A conditional
binding selects a fresh task after `new`. Retire only a resolved current
owner. Starting a task from an older session leaves its successor intact.

## Consequences

A failed question leaves data in place. A stale binding, conflicting
checkpoint or uncertain clear requires inspection. Creating a new task
and removing a retired one require several conditional writes or deletes.
An interruption can leave partial evidence. Never infer a valid new chain
from a partial write or retry a deletion automatically. Keep binding
markers until the disposable directory is removed.
