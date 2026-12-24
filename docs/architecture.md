# Architecture

Relay runs inside an interactive Claude Code terminal. The main agent uses
a [skill](../core/skills/prepare-handoff/SKILL.md) to decide when another
session could pick up the task. A TypeScript Mod validates the note, manages
the switch and tracks which session owns the task.

## One successful handoff

```mermaid
sequenceDiagram
    participant A as Current session
    participant R as Relay Mod
    participant B as Fresh session
    R->>A: Request a stopping point
    A->>R: handoff_prepare
    R-->>A: Note saved
    A-->>R: Turn succeeds, terminal idle
    Note over R: Check ownership and input
    R->>B: Switch, verify ID, submit prompt
    B->>R: handoff_read
    R-->>B: Return the saved note
    Note over B: Inspect the working tree
    B->>R: handoff_accept
```

The sessions share a folder and run one at a time. The [continuation prompt](handoff-protocol.md#3-transfer-control)
is fixed. Relay returns the note only to the verified successor through
`handoff_read`. A submitted prompt can still be dropped, so Relay waits for
explicit acceptance. See the [state machine](state-machine.md) for interrupted
transfers.

## Responsibilities

| Component | Owns |
| --- | --- |
| Host adapter | Subscribe to events, register commands and tools, read measurements, run approved host actions and display notices. |
| Transition rules | Given a state and an event, decide the next state and allowed effects. Keep this independent of host callbacks for replay testing. |
| Local storage | Persist versioned metadata and immutable notes. Reject stale writes and mismatched owners. |
| Skill | Decide when to defer, finish or prepare. Capture intent accurately, account for background work and verify the project on arrival. |
| User | Set defaults, stop automation, extend the allowance, retry uncertain work and approve cleanup. |

The [Relay plugin](../core/README.md) keeps its manifest, native hooks,
TypeScript sources, skill and tests under `core/`. The
[synthetic project](../fixtures/csv/CLAUDE.md) lives outside the plugin.
Claude Code loads the Mod directly without a build step or runtime npm
dependencies. The adapter accepts Claude Code 2.1.353 and 2.1.357.

## Claude Code integration

The [terminal adapter](../core/src/register.ts) connects the
[Mod API](https://code.claude.com/docs/en/plugins/mods/api) to the
[state machine](state-machine.md).

| Host event or method | Relay behavior |
| --- | --- |
| `turn.step` and `$.session.usage()` | Measure the active main conversation and ignore subagent steps. |
| `turn.complete`, `session.state` and `$.session.info()` | Wait for a successful answer and an idle terminal with no pending dialog. |
| `$.session.load({ messages: [] })` | Request one switch. Check the result against the active session ID. |
| `$.prompt.submit` | Submit a reminder or continuation under the plugin's identity. Track the start and acceptance separately. |
| `$.command.register` and `$.tool.register` | Expose [terminal controls](controls.md) and [handoff tools](handoff-protocol.md#agent-facing-tools). |
| `$.fs` | Save notes and checkpoints with conditional writes and verify the saved versions. |

The host can [reset session state on clear](https://code.claude.com/docs/en/plugins/mods/interface#keep-state).
Relay records its intent before switching. If a reload leaves the outcome
uncertain, automation pauses for [review](controls.md#recover-a-handoff).

## Measuring context

The [adapter](../core/src/register.ts) sums main
`turn.step` input, cache reads and cache writes, then uses
`$.session.usage().context.window` for capacity. Compare unrounded counts against the full
model window. The [status line percentage](https://code.claude.com/docs/en/statusline#context-window-fields)
may instead use an auto-compact window. Never infer capacity from model names
or read transcripts. A missing reading, invalid window or post-compaction gap
suppresses warnings until a valid response arrives.

For each level, trigger when tokens reach **either** the configured fraction
of the window **or** the absolute ceiling. Given the [defaults](controls.md),
the two example windows produce these boundaries.

| Model window | Advisory | Urgent |
| --- | ---: | ---: |
| 200,000 | 120,000 | 160,000 |
| 1,000,000 | 200,000 | 250,000 |

If a single response jumps past both levels, deliver only the urgent reminder.
Track delivery per session. Re-arm after compaction, an explicit deferral
followed by further work, or a meaningful drop below the relevant threshold.
A successor must show real progress and growth from its baseline before
another automatic request. A baseline already at advisory or higher suspends
automatic handoffs in that session. Manual handoff stays available.

The [monitor](../core/src/monitor.ts) allows another reminder after a
deferral once usage grows by 1,000 tokens. A drop below a threshold by
at least 1% of the window or 4,500 tokens, whichever is smaller, also
resets that reminder.
