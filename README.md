# Relay

Relay is an experimental Claude Code plugin for continuing a long task in a fresh
conversation, in the same terminal. The agent chooses a safe place to stop.
Relay saves a short handoff note, switches conversations and asks the next
agent to verify the work before continuing.

**Phase 6 is a local distribution rehearsal.** The [candidate](docs/phase6.md)
is limited to private synthetic projects on Claude Code 2.1.353 or 2.1.357.
Both builds passed the three-session exercise on macOS using the installed
cache. **Linux support is experimental.** Live verification on Linux is
deferred. The marketplace is unpublished.

**Phase 5 compared Relay with two native compaction settings.** All three
conditions passed 8 of 8 synthetic trials. Relay requested two handoffs.
Both agents were finishing and stayed in place. The benefit of switching
sessions remains unproven. See the [results and limits](docs/phase5.md)
and [reproduction guide](fixtures/comparison/README.md).

**Phase 4 added [terminal controls](docs/controls.md) for isolated CSV trials.**
On Claude Code 2.1.353 the [live checks](docs/phase4.md) covered automatic
and manual transfers, recovery, allowance changes and confirmed cleanup.
Relay uses `/relay-handoff` if the host refuses `/handoff`.

**Phase 3 passed the [live and simulated recovery checks](docs/phase3.md).**
Three unattended CSV runs crossed three sessions each. After a crash or
dropped prompt, the verified successor continued only after human review
and a new prompt. No recovery repeated an edit or charged a handoff twice.

**Phase 2 passed in the isolated CSV exercise.** The [core](core/README.md)
ran the task across three sessions in one Claude Code 2.1.353 terminal.
The [results and limits](docs/phase2.md) separate live observations from
synthetic checks. The adapter is restricted to disposable fixtures.

The [Phase 1 report](docs/phase1.md) records the original feasibility
test, three live failure cases and the lessons that shaped the core.
The [CSV fixture](fixtures/csv/CLAUDE.md) was used for the lifecycle trials.
There is no release or evidence of a quality advantage over compaction.
See the [plan](docs/PLAN.md) and [evaluation](docs/evaluation.md).

## What a handoff should feel like

Imagine Claude is halfway through a refactor. It has used 122,000 tokens
of a 200,000-token window. It finishes the test it's writing, records the
failing assertion and saves the next step. After the turn ends, a fresh
conversation opens in place. The successor checks the working tree,
reproduces the failure and continues the refactor.

The intended terminal notices are brief.

```text
Relay · 61% of 200k · Handoff requested
Relay · Note saved · Waiting for the current turn to finish
Relay · Handoff 1 of 3 accepted · Continuing in a fresh session
```

If the agent finishes the task, the conversation stays open. If the user
changes direction, the pending handoff is cancelled. If a transition breaks,
Relay shows how to recover. The previous conversation remains available
through Claude Code's [resume controls](https://code.claude.com/docs/en/commands)
subject to local history retention.

## What enabling Relay will authorize

**Automatic handoff will be on by default** in the scope where the user
installs and enables Relay. It can clear the current conversation, start
another model turn and consume additional usage without a confirmation for
each transition. An urgent warning alone can never clear a conversation.
Ordinary tool permissions still apply. Unattended work may pause for approval.

| Default | Value |
| --- | --- |
| Advisory | 60% of the model window or 200,000 tokens, whichever comes first |
| Urgent | 80% or 250,000 tokens, whichever comes first |
| Automatic allowance | Three handoffs per chain, up to four sessions without an extension |
| Handoff note | Target about 2,000 tokens, maximum 12,000 UTF-8 bytes |
| Acknowledgment warning | Five minutes |
| Always-visible indicator | Off |

The [user controls](docs/controls.md) include `/handoff` for a manual
handoff, `/handoff off` to disable automation and `/handoff cancel` to stop a
pending transition. Use the command name shown by Relay in the fixture.

Relay uses a TypeScript Mod and a skill in an interactive Claude Code
terminal. No cctop installation, status line changes,
separate server or terminal launcher are required by the design.

## Privacy

The [test setup](core/README.md) keeps agent-authored notes and chain
metadata in a private temporary directory. The planned release location
is `~/.local/share/handoff/`. Notes may contain private project information.
The successor receives the note as a tool result in the normal Claude Code
conversation. Relay will make no independent network requests, collect no
telemetry and perform no transcript searches. Read the [privacy model](docs/privacy.md)
before running the exercise.

## Design documents

| If you want to… | Read |
| --- | --- |
| Understand the terms | [Glossary](GLOSSARY.md) |
| See the milestones and first experiment | [Plan](docs/PLAN.md) |
| Understand the Mod, skill and host requirements | [Architecture](docs/architecture.md) |
| Follow one handoff and see a sample note | [Handoff protocol](docs/handoff-protocol.md) |
| Check cancellation, retries and recovery | [State machine](docs/state-machine.md) |
| Understand chain ownership and durable records | [Data storage](docs/data-storage.md) |
| Review the candidate, compatibility and removal checks | [Distribution rehearsal](docs/phase6.md) |
| Review commands, settings and notices | [User controls](docs/controls.md) |
| Review the design rationale | [Decision records](docs/adr/README.md) |
| Test the product hypothesis | [Evaluation](docs/evaluation.md) |
| Contribute to the repository | [Contributor instructions](AGENTS.md) |

## License

Copyright (c) 2026 Rajdeep Basu

Relay is licensed under the [Apache License, Version 2.0](LICENSE).

Relay is an independent project and is unaffiliated with Anthropic.
