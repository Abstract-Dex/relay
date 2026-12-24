# Relay documentation

[Relay](../README.md) moves an unfinished Claude Code task into a fresh
session in the same terminal. Start with the [example handoff](handoff-protocol.md#example-note)
to see what the next session receives.

## Run an isolated exercise

Use disposable synthetic projects only. The adapter accepts Claude Code
2.1.353 and 2.1.357. Live session switches have been verified on macOS.
Linux support is experimental.

| I want to… | Guide |
| --- | --- |
| Check the plugin without a model call | [Offline checks](../core/README.md#offline-checks) |
| Follow one task across three sessions | [macOS exercise](../core/README.md#repeat-the-live-check-on-macos) |
| Inspect usage, stop a transfer or change thresholds | [Commands and settings](controls.md) |
| Continue after an interruption | [Recovery](controls.md#recover-a-handoff) |
| Understand what Claude receives and what stays on disk | [Privacy](privacy.md) · [Storage](data-storage.md) |
| Retire a task and remove its data | [Cleanup](../core/README.md#stop-and-remove-a-trial) |

## Understand the design

- [Architecture](architecture.md) shows how the Mod, skill and Claude Code interact.
- [Handoff protocol](handoff-protocol.md) defines readiness, note fields and acceptance.
- [State machine](state-machine.md) lists the checks before a switch and the outcomes of interruptions.
- [Glossary](../GLOSSARY.md) defines the terms used in the guides and the code.

## Review the evidence

The [evaluation guide](evaluation.md) explains the exercises and scoring.
Each report records the builds, conditions and limitations of its own trials.

| Question | Report |
| --- | --- |
| Does Relay improve outcomes over native compaction? | [24 matched runs](phase5.md) |
| Which hosts and packaging paths were tested? | [Marketplace rehearsal](phase6.md) |
| How do manual transfers, settings and cleanup behave? | [Terminal controls](phase4.md) |
| What happens after a crash or a dropped prompt? | [Recovery checks](phase3.md) |
| How does Relay decide when to request a handoff? | [Core evaluation](phase2.md) |
| Can Claude Code switch sessions in place? | [Prototype trials](phase1.md) |

## Contribute

Read the [contributor guide](../AGENTS.md), [implementation map](../core/README.md#components)
and [design decisions](adr/README.md). The [project plan](PLAN.md) lists
the acceptance criteria and remaining release checks.
