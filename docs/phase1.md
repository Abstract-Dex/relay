# Prototype trials in an interactive terminal

**Passed on Claude Code 2.1.352, macOS 27.2.1 arm64, December 19, 2026.**
Trial 11 completed the [three-session exercise](evaluation.md) in one
interactive terminal and one synthetic Git working folder, with no input
after the single starting prompt. Three separate live fault trials stopped
at their intended boundaries. This establishes feasibility for the tested
configuration. One of eleven development runs met the full positive
criterion. The implementation and settings changed between attempts, so
that fraction cannot estimate reliability.

The disposable plugin and its fault injection hooks have been retired.
The [core trial guide](../core/README.md) repeats the positive exercise.
The [sanitized event sequence](phase1-events.csv) covers trials 5–11 and
the three faults. Times are milliseconds from arming. Session labels are
local to each trial. Edits count successful main-agent Edit calls. The
counter was unavailable in trial 5.

## Trial 11

| Session | Observed work | Evidence |
| --- | --- | --- |
| A | Added one failing regression. Sorting moved the empty key to the front. | One test edit, advisory at 25,104 tokens, note saved at 29,724 ms. |
| B | Retrieved the note, inspected the project, verified the failure and accepted. Removed the sort and ran the fix check. | Accepted at 43,593 ms before the second edit. Advisory at 28,828 tokens. Note saved at 57,540 ms. |
| C | Retrieved the consolidated note, checked the fix, accepted and verified CSV and JSON. Reported remaining risks. | Accepted at 70,637 ms. Finished at 78,802 ms. No additional edit or fourth session. |

Each clear followed explicit readiness, a successful main answer, idle
and fresh checks. The same loaded Mod checked the returned ID against
the current session, excluded prior IDs and verified the folder before
submitting. We counted three distinct IDs, three main turns, two prompt
starts, two reads and two acknowledgments. The allowance moved from
three to two to one. The initial session and its successors ran serially.

| Transfer | Tokens before clear | First after acceptance | Reduction | Note bytes | Save to acceptance |
| --- | ---: | ---: | ---: | ---: | ---: |
| A → B | 26,702 | 22,673 | 15.1% | 2,903 | 13.869 s |
| B → C | 30,362 | 22,599 | 25.6% | 3,229 | 13.097 s |

The first responses in B and C each reported 9,494 tokens before
verification. Using those earlier readings would overstate the reduction.
These figures measure context in a padded fixture. No quality or cost
comparison was performed.

After completion, an independent rerun passed all three tests for ordering,
escaping and JSON. Additional assertions passed for empty input and rows
combining duplicates, empty keys, quotes, commas and newlines. The diff
contained only the regression, removal of the sort and the pre-existing
README line. JSON code, fixtures, check script and project instructions
were unchanged. Both notes matched their saved byte counts, included the
README, JSON, order and empty-key constraints, and omitted the padding.

## Live fault trials

Each used a fresh fixture, a real agent-authored note and the same plugin
as trial 11. No test supplied readiness or an acknowledgment.

| Fault | Injection and observation | Sessions | Charges | Remaining |
| --- | --- | ---: | ---: | ---: |
| Interruption before clear | Held the ready tool response for up to 30 s. Sent Esc 1.741 s after save. The host interrupted the turn before clear intent. | A | 0 | 3 |
| Vetoed clear | The scoped session load hook returned a veto. The predecessor stayed current and no prompt was submitted. | A | 0 | 3 |
| Dropped continuation | The prompt hook dropped Relay's continuation after the verified clear. B stayed open with no new main turn, read or acknowledgment. | A → B | 1 | 2 |

Every failure left one private note and only the regression edit in
addition to the protected README line. Rechecking after the interruption
hold expired showed no new work or repeated effect. The operator can inspect
the retained note and session or use Claude Code's resume controls where
history is retained. The trial terminals were closed after inspection,
ending the session-only permissions. Records were retained outside the
repository for manual review.

## Configuration and calibration

Trials ran on Opus 5.5 with high effort, a 1,000,000-token window and
Node 26.13.1. The enabled inventory included mattpocock-skills, pstack,
rust-analyzer-lsp, built-ins and the inline prototype. The CLI used
manual permission mode. Workspace trust was authorized separately.
No settings files or status lines were changed.

Trials 5–11 used session-only rules for two absolute Edit paths, six exact
commands and four named Relay tools. From trial 6 background tasks were
disabled. From trial 7 unrelated MCP configurations were excluded and
ToolSearch was available. The CLI updated during trial 5. Later prototype
trials pinned 2.1.352.

The [fixture](../fixtures/csv/CLAUDE.md) emits 160 lines of 100 digits
after each of the first two milestones. Trial 11 requested a decision
4,500 tokens above the initial baseline in A and above the first
post-acceptance reading in B and C. A status call after each milestone
allowed time for reminder delivery. The agent decided readiness.

## Early trials

| Trial | Host | Outcome |
| --- | --- | --- |
| 1 | 2.1.350 | Permission prompts interrupted the unattended run. Assisted checks reproduced the failure. A permission dialog at the advisory stopped Relay before delivery. |
| 2–3 | 2.1.352 | An unexpected prompt stopped monitoring. Metadata from trial 3 identified a hidden same-turn task notification. |
| 4 | 2.1.352 | Ignoring that narrow notification during monitoring allowed the agent to reach the edit dialog. Pending handoffs still stop on such input. |

## Development trials with scoped permissions

| Trial | Live observation | Change informed by the result |
| --- | --- | --- |
| 5 | A saved a 3,163-byte note. No confirmed quiet stop. No clear. | A separate read-only probe saw native tool, completion and idle events but no classic Stop or PostToolUse callbacks. Switched to a foreground-only fixture and native event checks. |
| 6 | Baseline was 505,517. Automation suspended. Task finished in A. | Excluded unrelated MCP configurations and restored tool search to limit initial context. |
| 7 | Baseline fell to 18,103. The agent chose finishing and completed in A. | Clarified how to judge unfinished verification at the deliberately low test threshold. |
| 8 | A cleared. B's read and first usage sample collided six milliseconds apart. Recovery before acceptance. | Reproduced the concurrent update in a test and serialized record writes and checks. |
| 9 | A had already made the fix when the first reminder arrived. B accepted and finished. | Added a read-only status check after milestone output and separated post-acceptance growth from verification. |
| 10 | A handed off after the regression. B's usage callback ran four milliseconds after acceptance began. It raised a premature request and the agent stopped. | Reproduced the overlap and started the next measurement cycle before awaiting the acceptance write. |

The single-turn probe is separate from the eleven exercise runs. Trials
6, 7 and 9 passed the fixture tests but missed the target session sequence.

## Host contract and limits

- **Measurement.** Observe only main `turn.step` usage. Sum input, cache reads
  and cache writes. Read the window from `$.session.usage()`. The
  `session.measure` event can arrive too late for a mid-turn reminder.
- **Tools.** Register named tools at session start and serve them only
  through `tool.run`. The `tool.call` observer passes through and uses
  tool identity, completion status and active counts. A successful Read
  after note retrieval is required. The agent attests to verification.
- **Boundary.** The [host guard can skip classic hooks](https://code.claude.com/docs/en/plugins/mods/admin).
  The probe did not establish why they were absent. The final trial
  constrains tools, checks that background agents are disabled and the
  agent list is empty, and requires no outstanding calls, a successful
  main `turn.complete`, idle `session.state` and fresh session info.
  An unknown tool or conflicting input stops the trial. There is no atomic
  pending-input check plus clear, or general proof that an arbitrary
  shell command cannot leave a writer. The result applies to this fixture.
- **Transition.** `$.session.load({ messages: [] })` and a fresh
  `$.session.id()` confirmed each replacement. The new owner and charge
  were saved with submission intent before one `$.prompt.submit`.
  The read and acceptance were separate tool calls. No retries or
  background resumption are implemented.
- **Storage.** Directories were 0700 and files 0600 under umask 077.
  The Mod checked paths, file types, versions, byte counts and readback.
  The API exposes neither Unix mode verification nor fsync. Conditional
  writes can be partial. This experiment verified persistence across
  clears. It did not prove power-loss durability, restart recovery or
  protection from external writers.

## Offline checks

Strict TypeScript 5.9.3 passed against the generated 2.1.350 and 2.1.352
declarations. Claude Code 2.1.350, 2.1.352 and 2.1.353 passed strict
plugin validation and all 24 tests. The directory profile separately
notes a missing marketplace icon. No distribution work was performed.

The native test kit and in-memory simulations cover the two live timing
races, repeated effects, permission denial and waiting, interruptions,
changed ownership, tampering, note limits, failed saves and high baselines.
The permission-wait fix was tested in simulation. The scoped live runs
avoided the permission wait. Whole-machine crash and restart tests remain
outside this milestone.
