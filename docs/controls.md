# User controls

Relay runs only in [private synthetic fixtures](../core/README.md). Automatic
handoffs are enabled by default. Relay can replace the active conversation
and start billable work without further confirmation. It stores local notes
and metadata. Normal tool approvals and organization policy still apply.

## Commands

Use the terminal composer. Relay registers `/handoff`. If Claude refuses
that name, Relay announces **`/relay-handoff`**. Substitute that name throughout
the table. On the [tested host](phase4.md) another skill already used
`/handoff`. Typing that name could send work to the other skill.

Only local composer commands can change a chain. Status is display-only.
The agent, a note, a bridge or a plugin cannot authorize a command.

| Command | Effect |
| --- | --- |
| `/handoff` | Start a manual handoff, even below threshold or with no automatic allowance. Use the same safety checks. Never replenish or consume the allowance. |
| `/handoff status` | Show context, thresholds, chain position, remaining allowance, current phase and any blocker. |
| `/handoff off` | Disable automatic requests in this session and its successors. Cancel pending automation where still possible. |
| `/handoff on` | Re-enable monitoring in this chain. Preserve usage and unresolved recovery state. |
| `/handoff cancel` | Cancel the pending attempt. After a clear, keep the fresh conversation and show any outstanding recovery step. |
| `/handoff extend` | Explicitly grant another configured batch of automatic handoffs to this chain. Display the revised balance. |
| `/handoff new` | Start a separate chain for a new task from the current session. Leave the conversation and files alone. Require resolution of an active transition first. |
| `/handoff retry` | Review a paused attempt and choose how Relay handles your next prompt. |
| `/handoff cleanup` | Preview inactive chains eligible for removal, then require explicit confirmation. |

Type commands at idle where possible. Even typing a draft during an active
turn can stop pending automation. Cancel stops Relay, and Claude may still
finish an operation already in progress. Use Esc to interrupt Claude.
A manual request starts a billable preparation turn. The agent can decline
if there is no safe unfinished step. At zero allowance a manual transfer
is still available.

Cleanup shows one retired chain ID and file counts per confirmation.
Choose **Keep files** to decline. An unavailable question tool prevents
approval. See [review and removal](../core/README.md#review-a-retained-synthetic-chain).

A user returning to a superseded session sees the successor ID and can
explicitly start a separate chain. No language-based task detection or
calendar reset. A manual handoff still needs a safe stopping point and a
verified current owner.

## Recover a handoff

If work stops during a switch, check `/handoff status` and stop any other
writers. Inspect the working tree for edits that may have already landed.
Use `/handoff retry` to review the last confirmed state.

```mermaid
flowchart TD
    R{"Switch status?"}
    R -->|Before switching| A("Prepare again")
    R -->|New session verified| B("Verify the note again")
    R -->|Outcome unknown| C("Stay paused")
    classDef review fill:#eaf2ff,stroke:#4876bb,color:#183762
    classDef paused fill:#fff1d6,stroke:#af7012,color:#6d4207
    class A,B review
    class C paused
```

- **Original session.** If the switch was cancelled or vetoed, choose
  **Monitor my next prompt**. A new handoff needs a fresh note.
- **New session awaiting acceptance.** Choose **Verify on my next prompt**.
  Ask the agent to read the note, check the files and accept before editing.
  A verified automatic switch has already used one handoff.
- **Uncertain outcome.** Leave Relay paused. Inspect both sessions and
  [review the retained records](../core/README.md#review-a-retained-synthetic-chain)
  before doing more work.

Retry never clears the conversation or submits a prompt. A five-minute
warning means acknowledgment is overdue. Check for a running turn before
deciding whether to intervene.

## Configuration

The manifest declares `userConfig` defaults. Claude supplies scoped options
through `pluginConfigs.relay.options` in user or project settings. The
fixture uses a session-only override. For example, add this argument to the
[trial command](../core/README.md#repeat-the-live-check-on-macos) to test
manual transfer with two automatic handoffs reserved.

```text
--settings '{"pluginConfigs":{"relay":{"options":{"automatic":false,"allowance":2,"indicator":true,"advisoryPercent":50}}}}'
```

| Option | Default |
| --- | --- |
| `automatic` | `true` |
| `advisoryPercent` and `advisoryTokens` | 60 and 200000 |
| `urgentPercent` and `urgentTokens` | 80 and 250000 |
| `allowance` per new chain or extension | 3 |
| `timeoutMinutes` | 5 |
| `indicator` | `false` |

Counts and percentages must be positive safe integers. Percentages stop
at 100. Each urgent limit must be at least its advisory counterpart.
The timeout must fit a signed 32-bit millisecond timer. Invalid settings
disable the adapter. A simultaneous crossing produces only the urgent request.

Keep effective allowance on the chain across restarts. Changing defaults
does not restore spent allowance or override the chain's on/off preference.
An extension adds one batch without switching automation on. See [measurement rules](architecture.md)
for the effect of token ceilings and missing data.

## Notices

Relay uses brief notices for requests, saved notes, acceptance and
blockers. Ordinary monitoring is silent. Enable `indicator` to show the
phase and balance via the host's plugin status area. Relay leaves the
user's status line alone.

Status shows current measurements, thresholds, session position, phase,
balance and recovery guidance. It also shows the context before each clear
and after acceptance, reduction, note size and time from save to acceptance.
For example, the live manual transfer produced this line.

```text
Handoff 1 · manual · 29502 → 25121 · Reduction 14.8% · 3894 bytes · 16352 ms
```

An acknowledgment warning does not establish failure. Show recovery
identifiers only where needed. Keep note contents, raw errors and project
details out of routine notices. A settings screen is deferred.
