# State machine

A chain has one current session. An attempt has one predecessor and at most
one verified successor. Persist a transition before dispatching an effect
that might outlive the process. Only an explicit user action may retry an
uncertain effect.

## Normal path

| Phase | Event and guard | Next phase and effect |
| --- | --- | --- |
| Monitoring | Active work reaches a threshold, or the user requests a manual handoff | Requested. Bind a new attempt to the current main turn and notify the agent. An idle manual request can start preparation. |
| Requested | Defer, finishing or completion | Monitoring. Apply the reminder rules or end quietly. A future request starts a new attempt. |
| Requested | Further automatic work needs a handoff but the allowance is spent | Monitoring with automation suspended. Save a final recovery note and ask the user to extend or take over. |
| Requested | Manual attempt or automatic attempt within allowance with valid summary durably saved for this turn | Ready. Freeze the note and stop editing. |
| Ready | Turn ends normally and all clear conditions hold | Clearing. Save the attempt intent, recheck ownership and ask the host to clear once. |
| Clearing | Expected replacement confirmed with a different ID | Continuing. Record the new owner and any allowance charge together. Persist submission intent before prompting. |
| Continuing | Fixed prompt starts in the bound successor | Awaiting acknowledgment. Permit retrieval of this attempt's note. |
| Awaiting acknowledgment | Successor reads the note, inspects the work and accepts | Monitoring. Record acceptance, report the result and start the new measurement cycle. |
| Any phase | Uncertain owner, interrupted transition or unreconciled effect | Recovery. Suspend automation, preserve evidence and show the relevant actions. |

The host may deliver the first successor event before a submission promise
resolves. Correlate both with the same intent. Never discard a verified start
or create a second turn because events arrived out of order.

Skip automatic requests when disabled or when a successor's baseline already
meets or exceeds its advisory threshold. At the allowance limit the next eligible
crossing can request a final note only. None of these restrictions prevents
inspection or a user-requested manual handoff from a healthy current session.

## Clear conditions

Check **all** of these immediately before calling the host.

- The current session, working folder, main turn and active attempt match
  the durable record. This session still owns the chain.
- A complete, validated note exists for this attempt. The agent explicitly
  reported readiness. There is no known conflicting background work.
- The same main turn ended with an answer. It was neither interrupted,
  refused nor terminated by an error. The host is idle with no active dialog.
- No newer user instruction, pending input, cancel, session change or relevant
  work has invalidated readiness. Treat uncertainty as a reason to pause.
- The attempt is explicitly manual or automation is enabled with a positive
  allowance and the required progress checks passed.
- The Mod still supports the required host operations. The durable transition
  to clearing succeeded for the expected record version.

A fresh user instruction wins. Recheck the session and cancellation state
after each asynchronous boundary. Stop if an unexpected switch occurs.
Never infer a handoff from a human's `/clear`, `/resume` or `/branch`.

## Interruptions and recovery

For the terminal steps, see [Recover a handoff](controls.md#recover-a-handoff).

| Situation | Required behavior |
| --- | --- |
| New user message, cancellation, failed turn or later edits before clear | Invalidate readiness. Keep the current conversation. Require fresh preparation before another clear. |
| Compaction before readiness | Cancel the automatic request. Suppress stale measurements. Preserve a manual request and reassess from valid state. |
| Compaction after readiness | A prepared note may be stale. Recheck the turn and request a new note if continuity is uncertain. |
| Invalid note, write failure or competing update | No clear. Show the error, preserve the last good record and allow correction. |
| Clear vetoed or ID unchanged | Keep the original conversation. No charge. Explain why the handoff stopped. |
| Clear outcome unknown | Reconcile the bound ID and durable intent. Never assume failure implies the old session remains. No automatic retry. |
| Verified clear, then interruption, dropped prompt or submission failure | Leave the successor open. Retain the charge and note. Offer explicit continuation or return to the old conversation. |
| Five minutes without acknowledgment by default | Warn and suspend further automatic handoffs. A matching late acknowledgment can resolve an otherwise healthy attempt. Never resend on a timer. |
| Esc, cancellation or disablement after clear | Stop initiating work. Tell the user if a turn already began. Do not roll back, kill a process or claim a running turn has stopped. |
| Restart, reload or crash mid-transition | Open in recovery. Show the last confirmed phase and what remains uncertain. No background resumption. |
| Resume after successful acknowledgment | Restore settings, ownership and remaining allowance. Resuming an older session leaves its automation disabled. |

Show the predecessor ID and recovery note location locally when recovery
needs them. Never print the note body. Claude Code's
[resume command](https://code.claude.com/docs/en/commands) can recover a
retained conversation. Returning to it does not undo project edits.

## Compaction and review

Claude Code 2.1.353 can run `/compact` without a visible
`session.compact` hook. The adapter also watches that specific command
and treats its completion as a measurement reset even if the command
refused. It never reads the arguments or output. A nested manual hook
shares that reset. Compaction after readiness stops the attempt.
Before allowing an idle clear, the adapter requires the live context
count and window to match the last main step. Missing or changed usage
invalidates readiness even if the host delivered no compaction event.

The [synthetic review procedure](../core/README.md#review-a-retained-synthetic-chain)
only arms a future human turn. It does not retry an effect at startup.
Reviewing a predecessor invalidates any draft before fresh preparation.
A verified successor without acceptance must read and verify again in
the next human turn. Ambiguous ownership or a clear without a known
outcome blocks rearming. Use the [retry command](controls.md)
to review in place. A preference or allowance change preserves the
outcome of the last transition, including an uncertain clear.

## Terminal actions

A manual request needs an idle owner. The adapter waits until the command
returns, rechecks idle, and requires both a native submission receipt and
a new main turn before opening preparation. A missing start times out.
Only a verified automatic switch costs one handoff. Turning automation off
during an automatic attempt enters recovery. Enabling it again cannot
revive the attempt.

Only a quiet, resolved chain can be retired for a new task. A superseded
session can branch from a quiet chain without modifying its successor.
Retirement is terminal and makes a chain eligible for confirmed cleanup.
See [terminal controls](controls.md#commands).

## Accounting and retries

1. Record intent under a unique attempt ID. Repeated requests for the same
   operation return its recorded result. Reject mismatched data or stale
   events. An invalid submission can be corrected before readiness.
2. Charge one automatic handoff only when a **verified replacement** is
   recorded. A veto costs zero. A manual transition neither consumes nor
   replenishes automatic allowance. Acknowledgment is a separate fact.
3. A retry before replacement requires a current, verified predecessor and
   fresh readiness. After replacement, retry only the missing continuation
   in the same successor. Never clear again for that attempt.
4. If a prompt might already have started, ask the user to inspect the
   session. An ambiguous result stays unresolved until the user intervenes.
   A lost acknowledgment alone is insufficient evidence to repeat work.

See [storage](data-storage.md) for conflicting writes and [controls](controls.md)
for the available recovery actions.
