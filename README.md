# Relay

**Continue a long Claude Code task in a fresh conversation without leaving your terminal.**

Relay carries a short handoff note from one session to the next. The new
session checks the note against your working tree before it resumes editing.
Your files, staged changes and uncommitted work stay in place.

[How it works](#how-it-works) · [Terminal controls](docs/controls.md) · [Run an evaluation](core/README.md) · [Documentation](docs/README.md)

> [!IMPORTANT]
> Relay is an experimental plugin for **private synthetic projects only**.
> The marketplace is unpublished. The adapter accepts Claude Code **2.1.353**
> and **2.1.357** in an interactive terminal. Live trials ran on macOS.
> Linux support is experimental.

## One task, three sessions

Suppose a CSV exporter sorts rows by key when it should preserve input order.
You ask Claude to write a regression test first, fix the bug and check that
JSON exports still work. Here's how the [CSV exercise](docs/evaluation.md)
splits that work across two handoffs.

```mermaid
flowchart LR
    A("Session A<br/>Reproduce the bug") -->|Failing test| B("Session B<br/>Fix row ordering")
    B -->|Fix to verify| C("Session C<br/>Check CSV and JSON")
    classDef session fill:#eaf2ff,stroke:#4876bb,color:#183762
    classDef verified fill:#dcfce7,stroke:#23825a,color:#115239
    class A,B session
    class C verified
```

Here's a short excerpt from a possible [handoff note](docs/handoff-protocol.md#example-note).

> **Progress** — The regression test fails when a row has an empty key.<br/>
> **Keep** — Preserve the user's README edit and the existing JSON behavior.<br/>
> **Next** — Reproduce the failure, then inspect the sort in the CSV writer.

Session B can now check the failure for itself. When the last checks pass,
session C reports the result and the conversation stays open.

## How it works

1. **Request.** Relay monitors the main agent's context usage. At a threshold,
   it asks the agent to find a stopping point. The agent can defer while work
   is in flight or finish the task in place.
2. **Prepare.** The agent records the goal, constraints, corrections, progress
   and next action. Relay validates the note and saves it locally.
3. **Switch.** After a successful turn, Relay checks that the terminal is idle,
   the session still owns the task and no new input is pending. It opens a
   fresh conversation in the same folder and verifies the new session ID.
4. **Resume.** The new session reads the note, inspects the files and accepts
   the handoff before editing. If the switch is uncertain, Relay pauses for
   [human review](docs/controls.md#recover-a-handoff).

A native TypeScript [Mod](docs/architecture.md) manages the switch. A
[skill](core/skills/prepare-handoff/SKILL.md) guides the agent's decisions.
Relay has no runtime npm dependencies, separate service or transcript search.

## Controls and defaults

**Automatic handoffs are on by default once Relay starts monitoring a task.** A switch
can start a billable model turn without another confirmation. Normal tool
permissions still apply. Relay announces `/relay-handoff` if `/handoff` is
already taken. Use the command name shown in your terminal.

| Action | Command |
| --- | --- |
| Check context, remaining handoffs and blockers | `/handoff status` |
| Request a manual handoff | `/handoff` |
| Stop a pending handoff | `/handoff cancel` |
| Turn off automatic handoffs for this task | `/handoff off` |

By default, the first reminder comes at **60%** of the context window or
**200,000 tokens**, whichever comes first. The urgent reminder comes at
**80%** or **250,000 tokens**. Each task starts with **three automatic handoffs**.
Manual handoffs use model capacity and leave that allowance intact.
[All commands and settings](docs/controls.md)

## What the trials show

- **Continuity.** On macOS, both Claude Code builds completed the CSV
  exercise from one prompt across three sessions. The exercise
  used calibrated thresholds to trigger the switches. [Live results](docs/phase6.md#successful-macos-runs)
- **Quality.** Relay, default native compaction and earlier native compaction
  each passed 8 of 8 tasks. Both Relay requests ended with the agent finishing
  in place. The benefit of switching sessions remains unproven. [Comparison](docs/phase5.md)

## Explore Relay

- [Run offline checks](core/README.md#offline-checks) or [reproduce the macOS exercise](core/README.md#repeat-the-live-check-on-macos).
- [Review privacy and storage](docs/privacy.md). Notes enter model context and local records survive plugin removal.
- [Browse the guides, design decisions and trial reports](docs/README.md).

## License

[Apache License 2.0](LICENSE) · Copyright 2026 Rajdeep Basu

Relay is an independent project and is unaffiliated with Anthropic.
