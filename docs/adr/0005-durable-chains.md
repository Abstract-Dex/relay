# 5. Keep allowance and ownership per chain

Status — Accepted, 2026-12-18

## Context

A process can restart between a clear and the continuation prompt. An older
session can be resumed. A folder alone cannot identify a single task.

## Decision

Use private versioned [chain records](../data-storage.md) with unique
attempts, one current owner and conditional writes. Charge each verified
automatic replacement once. Keep manual transitions exempt. Persist intents
before effects. Require human recovery for uncertain outcomes.

## Consequences

The default limit survives restarts. Resuming an older session cannot spend
another session's allowance. Storage and cleanup need explicit safeguards.
A crash may require manual reconciliation even when most work succeeded.
