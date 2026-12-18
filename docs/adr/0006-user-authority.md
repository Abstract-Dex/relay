# 6. Bound automation by user consent

Status — Accepted, 2026-12-18

## Context

A Mod can affect user work and spend model usage. Unattended operation is
valuable only if users can understand, limit and interrupt it.

## Decision

Disclose automatic behavior at installation. Enable it by default in the
chosen scope. Apply ordinary permissions. Reserve configuration of authority,
extensions, retries and confirmed cleanup for the user. Keep all Mod-owned
data local and avoid independent model calls or telemetry.

## Consequences

A task requiring approval may pause. The Mod never grants approval itself.
The user can disable automatic handoffs while retaining the manual workflow.
Local summaries still enter the model through Claude Code as described in
the [privacy model](../privacy.md).
