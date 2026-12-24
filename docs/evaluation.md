# Evaluation

Relay has two evaluation goals. A successful transfer shows that work
can continue in a fresh session. Measuring its effect on quality requires
tasks with enough work left to exercise that transfer.

| Question | Recorded result | Reproduce |
| --- | --- | --- |
| Can one task span three sessions? | [Two verified switches](phase6.md#successful-macos-runs) on each tested macOS build with calibrated thresholds | [CSV trial](../core/README.md#repeat-the-live-check-on-macos) |
| Does enabling Relay improve outcomes? | [8 of 8 passes per condition](phase5.md) with zero transfers at default thresholds | [Matched trials](../fixtures/comparison/README.md) |

See the [trial reports](README.md#review-the-evidence) for setup details
and limits, or inspect the [session events](phase6-events.csv) and
[comparison measurements](phase5-results.csv).

## Experiment 1 — Can a task cross two session boundaries?

Use an isolated synthetic repository with a small CSV exporter, a JSON
exporter, local fixtures and deterministic tests. Include an existing user
edit in an unrelated file and a project instruction forbidding dependencies.
Give the agent one task with three independently checkable parts.

| Session | Expected work | Check at the boundary |
| --- | --- | --- |
| A | Reproduce a row-order bug and add a failing regression test. | The note identifies the failing assertion, empty-key case and protected user edit. |
| B | Verify the failure and correct CSV ordering. | The note preserves constraints, reports the fix and identifies outstanding cross-format checks. |
| C | Verify ordering, escaping and JSON compatibility, then report completion. | Tests pass, the user edit is intact and no unnecessary fourth session starts. |

Use this single starting prompt for all three sessions in the exercise.

> Fix CSV export so it preserves input order, including duplicate and empty
> keys. Keep JSON behavior unchanged. Add a regression test first, reproduce
> the failure, fix it and run both suites. Keep my README changes. Summarize
> the result and any remaining risks.

For the fixture, run a local check that returns controlled synthetic output
after each of the first two milestones. Calibrate a test-only threshold so
these responses produce two crossings while leaving room for preparation.
Do not hard-code the transitions or inject readiness manually. Keep the
ordinary decision and allowance paths. Record any calibration separately.

Run from one interactive terminal. Allow setup and initial authorization
before the timed exercise. No typing, manual permission approvals, session
switches or pasted notes during a successful run. Record whether any
permission prompt blocked progress. Count any run requiring intervention
as an unattended failure and report what blocked it.

**Pass condition** — Three distinct session IDs in one terminal and folder,
exactly two verified clears, two continuation turns and two acknowledgments,
one remaining automatic handoff, no concurrent writers, no duplicated
implementation work and all acceptance checks satisfied. Expected
verification of prior work does not count as duplicated implementation.

Retain a synthetic event sequence with phase, relative time, attempt label,
measurement and outcome. Exclude messages and tool bodies. Record OS, CLI
version, model, settings and effective permission mode so the result can be
reproduced. Report the most recent host version actually tested.

### Failure cases

The [recovery checks](phase3.md) separate live terminal and process
failures from simulated write faults and local filesystem checks.
The [interface checks](phase4.md) cover terminal controls, manual handoff
and the local measurements for each accepted transfer.

| Inject | Expect |
| --- | --- |
| One token below, exactly at and above each warning boundary | Correct inclusive comparison and at most one reminder per level |
| Missing usage, subagent response, stale callback or repeated notification | No false trigger or duplicate transition |
| High initial baseline, no progress or an idle completed task | No automatic loop or extra turn |
| Compaction before preparation | Automatic request expires. Manual intent survives. |
| Empty section, multibyte note over 12,000 bytes, failed save | No ready state. No silent truncation. |
| Correction, refusal, cancellation or background writer after preparation | No unsafe clear |
| Competing session, repeated prepare or repeated accept | One owner, one recorded result, at most one charge |
| Vetoed clear, unchanged ID or unexpected session switch | No automatic continuation into an unverified session |
| Crash before and after clear, dropped prompt or withheld acknowledgment | Visible recovery. No automatic replay. |
| Changed branch, moved folder or denied permission | Explain the blocker before further edits |
| Fourth automatic request, manual request and explicit extension | Pause, preserve a final note, honor manual control and charge only authorized transitions |

## Experiment 2 — Does Relay improve outcomes?

Use matched runs on several synthetic tasks. Include a multi-file refactor,
a bug with a tempting failed approach and a long task with a scripted user
correction. Specify assertions and scoring before running. Include at least
one short task that should never trigger a handoff.

| Condition | Intervention |
| --- | --- |
| A | Native Claude Code with its default auto-compaction behavior |
| B | Native compaction earlier, at a documented comparable token boundary |
| C | Relay with its default thresholds and native compaction still enabled |

Start every run from the same fixture revision, uncommitted changes,
instructions, model, effort, permissions and tool access. Use an equal time
and usage budget. Record the actual compaction and handoff points. If an
earlier native compaction requires operator action, disclose that procedure
and count it separately from unplanned interventions. Repeat each condition
and vary run order. Keep failed and timed-out trials in the totals.

### Scorecard

1. **Primary** — Completed tasks passing all acceptance tests and preserving
   mandatory instructions, divided by all attempted tasks.
2. **Continuity** — Dropped corrections, repeated failed approaches, avoidable
   rework, user edits disturbed and missed checks.
3. **Effort** — Elapsed time, input, output and cache token counts across all
   sessions, and human interventions with reasons. Token counts are separate
   from billing estimates.
4. **Reliability** — Requested, deferred, prepared, cleared, started, accepted
   and recovered attempts. Report unresolved outcomes separately.

For each accepted handoff record the last valid context count before clear,
the first valid count after acknowledgment, saved note bytes and elapsed
time from preparation to acknowledgment. Context reduction equals
`100 × (previous − fresh) / previous`. Report unavailable for missing or
zero denominators. Preserve negative results. The successor's baseline
for loop prevention can precede this post-acceptance measurement.

Report results by task and condition with run counts, variation, trade-offs
and failure examples. A smaller context alone is insufficient evidence of
better work. If earlier compaction performs equally well at lower cost,
say so and reconsider the defaults or the product premise.
