# Recovery after interrupted handoffs

The synthetic core passed the [recovery checks](PLAN.md#3-make-failures-recoverable)
on Claude Code 2.1.353, macOS 27.2.1 arm64. Only disposable projects
are supported. The [trial guide](../core/README.md) covers setup and review.

## Live CSV exercise

Three unattended runs completed [Experiment 1](evaluation.md) in one
interactive terminal each. Each used a private Git fixture, Opus 5.5
with high effort, a 1,000,000-token window, Node 26.13.1 and the
fixture advisory threshold of 4,500 tokens above baseline or fresh
usage. All used manual permissions, disabled background tasks and
excluded unrelated MCP servers. Setup included trust for the fixture
and session-only rules for two edits, six exact commands and four
Relay tools. No settings files were changed. Claude can retain trust.

The initial run took 95.630 seconds from arming. The run after the
manual compaction fix took 89.195 seconds. The final core with the idle
context check took 97.254 seconds. Times include the wait for the
first prompt. No run required further input.
The [sanitized events](phase3-events.csv) use session letters within
each trial and elapsed milliseconds from arming. Recovery trials include
time spent stopped. Empty cells mean unavailable or inapplicable.

| Final run | Request tokens | Saved bytes | Verified switch | Accepted | Remaining |
| --- | ---: | ---: | ---: | ---: | ---: |
| A → B | 23,842 | 3,432 | 50.642 s | 60.071 s | 2 |
| B → C | 29,064 | 3,395 | 79.814 s | 90.811 s | 1 |

A added the failing regression. B accepted before changing CSV ordering.
C accepted and finished verification. Each run had three distinct owners,
two successful edits and no fourth turn. Independent checks replayed both
records, decoded the notes, checked their byte counts and constraints,
verified private file modes and compared the protected README and other
fixture files. All three tests passed, along with extra empty-input,
duplicate-key, quoting and multiline cases.

## Live failure and recovery checks

Faults used temporary plugin copies and disposable Claude processes.
Each row describes a separate trial. The user authorized the recovery
choices in advance. The test operator selected them after checking
ownership and stopping the old writer. Relay never submitted a prompt
or repeated a clear on restart.

| Trial | Injection and observation |
| --- | --- |
| Interrupt | Held the preparation result and pressed Esc after save. A stopped with one note, one edit and all three handoffs. |
| Veto | The load hook refused replacement. A stayed current with three handoffs. |
| Crash before clear | Killed A after the save. Selecting **Monitor my next prompt** on restart invalidated readiness. No work started and three remained. |
| Crash after clear | Killed B after the first read. The reopened owner still had two handoffs. The operator chose **Verify on my next prompt** and sent a new prompt. B read and verified again before acceptance. |
| Drop | The submit hook dropped the continuation in B. No turn began. Review and a new human prompt in B started verification. |
| Missing start | The adapter simulated successful submission without delivery. After 300.013 s the real timer stopped automation. B had two handoffs and no turn. |
| Missing acknowledgment | Omitted the session allow rule for acceptance. With the question unanswered, the real timer warned after 300.011 s. Cancelling the question left B stopped with two handoffs. No resend. |
| Late acceptance | A four-second test timer expired in both successors. Both accepted in their original turns after verification. No extra prompt or charge. |
| Tool delay | A separate attempt to hold the tool for 305 seconds ended early. B stopped incomplete. This did not test the five-minute warning. |

The drop and post-clear crash recoveries both finished in C, passed the
same independent checks and ended with one handoff. The extra read in
the crash trial repeated verification only. Neither repeated the
regression edit or the implementation edit. Reopening a superseded A
left the record unchanged. Reviewing a completed C did not start work.

The native review question initially failed before display. This build
requires `AskUserQuestion` in the available tools for review. Exposing
it on restart worked without adding an allow rule. Relay now reports
a dismissed or unavailable question separately from storage failure.

Two independent Claude processes opened the same initial record version
in a dedicated storage harness. Both called the unchanged storage
adapter in the same millisecond after a shared signal. One write won,
one reported a conflict and the resulting pair replayed with one new
event and the original balance. This tested conditional writes under
one configuration, without model turns or concurrent project edits.

## Compaction on this build

Manual `/compact` succeeded without an observed `session.compact` event.
The adapter now watches `command.run` for that command. It invalidates
measurements without reading the arguments or output. The repeat trial
recorded one reset and established a fresh baseline of 19,716 tokens on
the next turn. In a separate trial with idle processing delayed, typing
`/compact` after readiness stopped Relay at the draft event. The note
survived and all three handoffs remained.

An early injection of `$.session.compact()` after readiness failed to
prevent the clear. That diagnostic run reached C and included a later
manual status check. A separate diagnostic Mod confirmed that native
compaction can complete without observing the declared hook. The final
adapter now compares the live context count and window at idle with
the last main-step measurement. Repeating the native injection after
the answer triggered `measurement-error` before clear intent. A kept
its note, one edit and all three handoffs.

The automatic context limit was never reached. The tests for compaction
in the middle of a request use synthetic events. A matching usage
sample cannot establish that every possible compaction was observed.

## Verified in simulation

The native plugin runner passed 69 tests in seven suites. The tests use
synthetic hook events, timers, files and session IDs. The [failure matrix](../core/tests/recovery.test.ts)
interrupts a single handoff before and after each of 28 writes, including
the initial claim, note, readiness, answer, clear intent, successor and
charge, submission intent, start, read, acceptance and completion. These
are 56 injected failures. Another 52 faults cover both sides of each
checkpoint write across 13 secondary transitions, including review,
compaction, timeouts, interrupted switches, permission waits and the
recovery-only note. The two sweeps cover 108 injection points. No
restart submits a prompt or clears a session. An incomplete record pair
stays paused.

| Condition | Observed behavior |
| --- | --- |
| Two writers open one checkpoint | One conditional claim succeeds. A stale writer cannot advance it. |
| Compaction during preparation | An automatic request expires. Old step callbacks are ignored. A saved note loses readiness. The transition rules preserve manual intent. |
| Veto, unchanged ID or uncertain clear | No retry. A confirmed veto leaves the allowance unchanged. An unresolved switch blocks automated recovery. |
| Stop during a verified switch | The successor and one charge are recorded together. Continuation stays stopped. |
| Missing start or missing acknowledgment | A five-minute timer never resends. Only a matching, still-active turn can accept late after verification. |
| Restart before readiness or after acceptance | Review requires the bound owner and explicit confirmation. Unused drafts require a new request. Accepted constraints and the balance survive. |
| Dropped or unacknowledged continuation | After review, a new human prompt in the same successor can start verification. Earlier reads and inspections do not count. |
| Corruption or changed note | Unknown schemas, mismatched histories, changed ownership, replaced notes and partial writes block progress. |

Tests put synthetic markers in unrelated prompts, compaction inputs,
tool arguments and results, host metadata and exceptions. The markers
did not appear in the checked files or notices. The intentional note
marker reached the private note and authorized tool result only. The
permission tests cover denied and waiting calls. The review tests mock
the native question and check that unrelated answers leave the chain
paused. The agent remains responsible for excluding secrets from notes.

## Local checks and limits

Strict TypeScript 5.9.3 and plugin validation passed. The separate marketplace check still
flags the missing icon. Inspection of the declared calls found no network,
subprocess, transcript, permission-grant or deletion APIs. The adapter
uses native hooks, conditional file operations, a timer and local UI.

On a temporary macOS filesystem, the [operator check](../fixtures/check-storage.mjs)
accepted fresh and retained private storage and rejected a permissive
umask, directory or file mode, hard link and symlink. A Node filesystem
adapter exercised writing and reopening two records and a multibyte note.
That check exercised actual files with simulated host versioning.

The live process kills tested restart at saved boundaries. The 108 write
faults were simulated. Linux and power loss remain untested.
The file API cannot inspect Unix modes or request fsync. The setup
check only observes the filesystem before launch. These constraints
keep the adapter restricted to synthetic projects.
