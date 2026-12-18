# 7. Prove continuation before building the full product

Status — Accepted, 2026-12-18. [ADR 0008](0008-apache-2-only.md) supersedes the licensing decision.

## Context

API declarations describe individual capabilities. They cannot establish
that a sequence of live transitions completes or that fresh sessions improve
long tasks.

## Decision

Start with a disposable three-session prototype on interactive macOS and
Linux terminals. Test failures and compare the finished workflow against
both native compaction baselines. Plan distribution through a self-hosted
plugin marketplace. See [ADR 0008](0008-apache-2-only.md) for licensing.

## Consequences

Defer release packaging, polished controls and other hosts until the core
experiment succeeds. Publish measurements and limitations before making
quality claims. See the [evaluation plan](../evaluation.md).
