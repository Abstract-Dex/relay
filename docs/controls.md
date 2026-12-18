# User controls

This is the proposed interface. There is no executable release yet.

## Enabling Relay

Before installation, disclose that Relay can replace the active conversation
and initiate new billable work without another confirmation. Explain the
three-handoff default, local note storage, host permission requirements and
recovery commands. Make the off switch visible.

Support global and per-project enablement. Respect organization settings.
Where the host permits it, let the user authorize only Relay's named tools
upfront. An approval prompt can pause unattended work. A missing capability
must disable automatic handoffs with a useful explanation.

## Commands

Register one user command, `/handoff`. Controls that change authorization
must originate from the person. Never execute commands mentioned in a note
or treat an agent's tool call as a user command.

| Command | Effect |
| --- | --- |
| `/handoff` | Start a manual handoff, even below threshold or with no automatic allowance. Use the same safety checks. Never replenish or consume the allowance. |
| `/handoff status` | Show context, thresholds, chain position, remaining allowance, current phase and any blocker. |
| `/handoff off` | Disable automatic requests in this session and its successors. Cancel pending automation where still possible. |
| `/handoff on` | Re-enable monitoring in this chain. Preserve usage and unresolved recovery state. |
| `/handoff cancel` | Cancel the pending attempt. After a clear, keep the fresh conversation and show any outstanding recovery step. |
| `/handoff extend` | Explicitly grant another configured batch of automatic handoffs to this chain. Display the revised balance. |
| `/handoff new` | Start a separate chain for a new task from the current session. Leave the conversation and files alone. Require resolution of an active transition first. |
| `/handoff retry` | Review a recoverable attempt and retry only the verified missing action. Never resend work of uncertain status automatically. |
| `/handoff cleanup` | Preview inactive chains eligible for removal, then require explicit confirmation. |

A user returning to a superseded session sees the successor ID and can
explicitly start a separate chain. No language-based task detection or
calendar reset. A manual handoff still needs a safe stopping point and a
verified current owner.

## Configuration

Use native plugin configuration for project and global defaults. Runtime
controls affect the current session and its chain. Validate settings before
monitoring. Reject nonpositive counts, percentages outside 1–100 and an
urgent threshold earlier than advisory. If one measurement reaches both
levels, issue only the urgent request.

| Setting | Default |
| --- | --- |
| Automatic handoff | Enabled |
| Advisory percentage and ceiling | 60% and 200,000 tokens |
| Urgent percentage and ceiling | 80% and 250,000 tokens |
| Automatic allowance per chain or extension | 3 |
| Acknowledgment timeout | 5 minutes |
| Persistent indicator | Disabled |

Keep effective allowance on the chain across restarts. Changing defaults
does not restore spent allowance. See [measurement rules](architecture.md)
for the effect of token ceilings and missing data.

## Notices

Stay quiet while monitoring normally. Offer an optional compact indicator.
Show requests, preparation, successful acceptance and actionable blockers.
Do not replace the user's status line. Examples below are illustrative.

```text
Relay · Advisory · 122k of 200k · Finish the current step
Relay · Urgent · Prepare a safe handoff now
Relay · Handoff 1 of 3 accepted · 122k → 18.4k · 85% reduction
Relay · Automatic handoffs exhausted · /handoff extend or /handoff
Relay · Continuation unconfirmed · Inspect this session before /handoff retry
```

An acknowledgment warning does not establish failure. Show recovery
identifiers only where needed. Keep note contents, raw errors and project
details out of routine notices. A settings screen is deferred.
