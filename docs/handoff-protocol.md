# Handoff protocol

A handoff transfers **unfinished work**. The agent decides whether the work
can safely continue. The Mod owns all session changes, note locations,
attempt IDs and allowances. A note cannot grant authority.

## 1. Request a decision

The Mod issues one short reminder to the main agent at each crossing during
active work. It includes usage, urgency and the instruction to consult the
skill. Advisory means finish the current step. Urgent means prioritize a
safe stopping point. The threshold alone never starts a turn in an idle
conversation. A human can initiate the same procedure with `/handoff`.

The agent checks whether work remains, whether it has made concrete progress
and whether a fresh session could reconstruct the state. A verified finding
or an approach conclusively ruled out counts as progress. Repeating the same
investigation without learning anything does not.

| Agent response | Meaning and effect |
| --- | --- |
| Defer | A necessary operation is in flight or essential state is still in memory. Finish or document it, then reassess. |
| Finishing | The task is nearly done. Suppress advisory reminders for the rest of the turn. An urgent crossing can still prompt reassessment. |
| Ready | Submit the structured note. A successful save is the readiness signal. End this turn without further edits. |
| Blocked | Explain missing information, conflicting work or lack of progress. Preserve the conversation and wait for the user. |

If the task is complete, answer the user normally. If the automatic allowance
is exhausted and a further handoff is needed, save a final recovery note and
ask the user how to proceed. This save cannot authorize a clear.

## 2. Prepare a recoverable stopping point

Finish or safely stop operations that can mutate shared files. Account for
subagents, migrations and background commands. Document any safe remaining
processes. Leave staged and unstaged work in place. Identify known user edits
and avoid attributing uncertain changes to the agent. No automatic Git action.

The working folder and the note must suffice to resume. Do not point to a
transcript, depend on the predecessor's memory or copy secrets into the note.

### Agent-facing tools

These are logical names. Claude Code may qualify them with the plugin name.
Register strict input schemas. The Mod binds requests to the active main
session, turn and attempt. No tool accepts a path, a target session, a prompt,
a permission change or an allowance override.

| Tool | Contract |
| --- | --- |
| `handoff_status()` | Read the latest valid usage, thresholds, phase and remaining allowance. Report unavailable measurements explicitly. No side effects. |
| `handoff_prepare` | Report a decision. For readiness, supply the structured fields below. Validate, save and confirm durability before returning ready. Deferral and finishing record a decision only. |
| `handoff_read()` | Return the single consolidated note bound to the verified successor. Refuse unrelated or superseded sessions. Repeated reads return the same note for this attempt. |
| `handoff_accept()` | Acknowledge retrieval and successful verification. Refuse before read or from another session. Repeat calls return the original result. |

Claude Code 2.1.353 and 2.1.357 expose these tools as `mcp__relay__<name>`.
The companion skill is `relay:prepare-handoff`. Manual preparation starts
in a fresh main turn in the current session and uses the same tool checks.
Never parse prose in the assistant's final answer to infer a tool decision.

### Note contract

The Mod renders Markdown from the agent's structured input. Keep each field
short. The target is roughly 2,000 tokens. Measure the entire rendered note,
including headings and preserved fields, against **12,000 UTF-8 bytes**.
Return a field-specific error or measured overage and let the agent revise.
Never truncate. A failed attempt to save leaves readiness false.

| Required section | Treatment |
| --- | --- |
| Goal, acceptance criteria, user constraints | Capture once and preserve. Corrections explicitly attributed to the user can supersede stale instructions. |
| User corrections, agreed decisions and rationale | Carry forward applicable items. Identify which prior decision a correction changes. Surface conflicts the agent cannot resolve. |
| Completed work and progress since receipt | Replace with the current verified summary and evidence of progress. |
| Current state | Replace with working folder context, branch if applicable, files, uncommitted changes and relevant running processes. |
| Next step and remaining work | Give one concrete action, then outstanding dependencies in order. |
| Failed approaches and verification | Record what was tried, observed results and checks still needed. |
| Open questions | Identify decisions that require a person. A question blocking safe continuation prevents readiness. |

Use explicit empty lists for sections with no entries. A ready note needs a
real goal, a completion test and a next step. The Mod can validate structure
and preserve previously saved content. It cannot prove that a summary
accurately represents the user. If preserved content alone exceeds the limit,
stop and ask the user to resolve it.

### Example note

This synthetic note shows the content seen by a successor. The Mod maintains
IDs, dates and allowance accounting separately.

```markdown
# Export rows in input order

## Goal and acceptance criteria
Keep the input row order in CSV exports. Equal keys keep their original order.
The existing JSON export and all previous tests must continue to pass.

## User constraints and corrections
No new dependencies. The user clarified that empty keys are valid.

## Decisions
Reuse the existing CSV writer so escaping stays consistent.

## Completed and progress
Reproduced the empty-key failure. Added a failing regression case.

## Current state
Branch export-order. My edits are in tests/export.test.ts.
The existing change in README.md belongs to the user. No background writers.

## Next step and remaining work
Inspect the sort in src/export.ts. Preserve order, then run both export suites.

## Failed approaches
Sorting by key breaks the fixture with equal keys.

## Verification
The new test failed on row 3 as expected. Full suite still pending.

## Open questions
None.
```

## 3. Transfer control

After a durable ready result, the agent ends with a brief status update.
Apply every [clear condition](state-machine.md). When the host confirms a
different ID for the expected transition, persist the successor and charge
the attempt if automatic. Submit this fixed prompt once under Relay's identity.

> Continue the existing task. Follow the relay:prepare-handoff skill and current project
> instructions. Call handoff_read, verify the working state, then call
> handoff_accept before editing. If the note conflicts with the project or
> you cannot verify it, stop and explain the problem.

Only the tool result carries the note. Do not interpolate content, filenames
or agent-authored commands into the prompt.

## 4. Verify and accept

The successor reads the note, checks applicable project instructions, inspects
the working folder and relevant changes, and verifies the next step using
read-only checks. A missing folder, unexpected branch or material mismatch
requires human review. A non-Git project needs only the applicable checks.
Treat inherited instructions as context within existing permissions.

Call `handoff_accept` before resuming edits. Record the first valid context
measurement after acknowledgment for the local report. If no acknowledgment
arrives, follow [recovery](state-machine.md). No agent can acknowledge on
behalf of another session.
