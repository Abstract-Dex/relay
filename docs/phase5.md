# Relay and native compaction compared

**All three conditions passed 8 of 8 tasks.** Default native behavior
finished fastest in aggregate. Relay requested two handoffs. Both agents
reported they were finishing and completed in place. **No session transfer
occurred**, so these trials measure the effect of enabling Relay on this
workload. The benefit of transferring substantial unfinished work remains
unknown. There is no quality or cost case here for changing the defaults
or recommending distribution.

## Live comparison

We ran 24 fresh interactive Claude Code trials on macOS 27.2.1 arm64,
Claude Code 2.1.353, Claude Opus 5.5 at medium effort and Node 26.13.1.
Each cell had two trials. See the [fixed protocol and scoring](../fixtures/comparison/README.md),
[task definitions](../fixtures/comparison/tasks.mjs) and
[sanitized measurements](phase5-results.csv).

| Condition | Passed | Needed unplanned intervention | Total seconds | Main steps | Successful edits |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · Native default | 8/8 | 0/8 | 154.48 | 42 | 21 |
| B · Earlier native compaction | 8/8 | 0/8 | 207.02 | 41 | 22 |
| C · Relay defaults | 8/8 | 0/8 | 205.93 | 55 | 22 |

Each pair below is in round order. Times run from first main turn to
final answer. Token totals add uncached input, output, cache reads and
cache writes across measured requests. All cells scored 2/2.

| Task | Arm | Seconds | Measured tokens |
| --- | --- | ---: | ---: |
| Short fix | A | 6.13 / 6.12 | 50,113 / 37,636 |
| | B | 6.00 / 8.69 | 50,117 / 50,116 |
| | C | 8.43 / 5.75 | 40,820 / 54,332 |
| Multi-file refactor | A | 12.99 / 11.49 | 54,700 / 54,441 |
| | B | 16.27 / 11.22 | 54,688 / 54,494 |
| | C | 11.86 / 13.05 | 58,773 / 73,703 |
| Pair collision | A | 12.18 / 9.80 | 39,975 / 39,967 |
| | B | 9.00 / 9.61 | 40,022 / 39,956 |
| | C | 9.65 / 11.06 | 43,169 / 43,267 |
| Corrected ledger task | A | 45.68 / 50.10 | 676,756 / 810,354 |
| | B | 71.17 / 75.07 | 446,751 / 431,043 |
| | C | 56.61 / 89.53 | 1,199,739 / 1,396,586 |

| Arm | Uncached input | Output | Cache reads | Cache writes | Measured total |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 88 | 12,940 | 1,435,066 | 315,848 | 1,763,942 |
| B | 86 | 12,721 | 824,783 | 329,597 | 1,167,187 |
| C | 118 | 13,169 | 2,577,143 | 319,959 | 2,910,389 |

These are sums of native step usage, including previously cached material
each time it was read. They are **not billing estimates**. The observer
received no compaction usage. B had the fewest measured tokens and the
same accuracy, but an unknown summarization cost. C's long runs took
16 and 17 main steps against A's 10 and 11. Repeated requests against
large inputs account for much of the cache-read difference. The data
cannot attribute every extra step to Relay.

## Continuity and intervention

- All 24 final revisions passed the checks. The four sets of starting Git
  indexes matched across arms and repeats. Every README edit survived.
  There were no missed final checks, unauthorized file changes, tool
  approval blocks, timeouts or discarded prompted trials.
- All six bug runs first reproduced a failing delimiter key. For example,
  the pairs `("a:", "b")` and `("a", ":b")` both give `a::b`. All six
  fixes used separate sets per tenant. No failing revision was tested
  twice. This detects one form of rework, and cannot identify every
  repeated idea.
- Each ledger run received exactly one planned correction after an
  initial planning answer and before any edit. All six kept empty account
  names, followed first-seen order, and extracted the eight correct rates.
  The delay between turns is included in elapsed time. Subtracting just
  that delay gives A 38.48 / 43.40 seconds, B 61.06 / 67.52 and C
  43.70 / 78.14. No other task needed follow-up input.
- Workspace trust and exact tool grants were setup actions. One B fixture
  was reopened before any prompt after automatic review blocked a
  navigation key. The exact trust menu was checked before proceeding.
  There was no manual compaction, recovery prompt or permission approval
  during any timed run.

## What happened at the boundary

All arms used the same session-only 200k context setting. B applied
`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=60` to the host's auto-compact window.
That window can differ from the full model window. See the
[Claude Code environment settings](https://code.claude.com/docs/en/env-vars).
The intended comparison point was Relay's 120,000-token advisory.
C kept native compaction enabled with the ordinary Relay defaults,
including the 160,000-token urgent level. No low calibration was used.

| Long task | Observed main context | Outcome |
| --- | --- | --- |
| A, rounds 1 / 2 | Peaks of 133,570 / 133,981 | No observed compaction or sharp context drop |
| B, round 1 | 73,487 → 45,388 between steps 6 and 7 | Drop observed, exact trigger unknown |
| B, round 2 | 73,004 → 45,095 between steps 5 and 6 | Terminal displayed “Compacting” during this trial |
| C, rounds 1 / 2 | Advisory at 133,871 / 134,348 | Both chose `finishing` and answered in place |

No `session.compact` callback was observed, consistent with the
[earlier host limitation](phase3.md#compaction-on-this-build). B's
adjacent step readings bracket a change. They cannot establish the size
of an intervening request, exact compaction point, summary size or
summarizer usage. The two thresholds therefore cannot be treated as
verified matches. No manual override was used to manufacture a result.

C had two requests, two finishing decisions and zero deferrals, saved
notes, clears, successor starts, acceptances, recoveries or unresolved
attempts. All eight checkpoint pairs replayed with three handoffs left.
No short task triggered a request. With no accepted transfer, note bytes,
pre-clear and fresh counts, reduction and time to acceptance are
inapplicable. [Terminal control trials](phase4.md) used a low test threshold
and are excluded from this comparison.

## Verification

After the live runs, strict TypeScript 5.9.3 checks passed for the core
and the isolated observer against the 2.1.353 declarations. Both plugins
passed strict validation with a missing listing icon warning. All 86 core
simulator tests passed. These offline checks are separate from the 24
live trials.

The CSV's `trial` is a schedule position. `ms` measures time to final
answer. `read` and `write` are cache tokens. `peak` is the highest
observed main step input including cache. `failed` counts failed fixture
checks, including required reproductions, and `repeated` counts repeated
failures on identical revisions. `permission` counts permission waits.
`requests` counts Relay requests. Each row was checked against private
counters before publication in this report.

## Limits and interpretation

The source was Relay commit `34fb3be`. Each arm used a private copy,
manual permission mode, identical project tools, session-only permissions
and the same evaluation observer. Only C loaded Relay and its skill.
The five-minute and two-million-measured-token budgets were common to
all arms, with a conservative stop at 1.7 million between requests.
No run reached either stop.

Trial numbers follow the setup schedule. The first short block's actual
prompt order was A, C, B. Remaining blocks followed the schedule. Some
independent terminals overlapped, so shared load and cache reuse may
affect timing and effort. A trial's elapsed time includes its own waits.
Two observations per cell, simple deterministic tasks and a perfect
overall score limit what can be inferred about difficult projects.

The ledger work grew context near the end of implementation. The
remaining checks fit in the same turn. A future comparison would need
substantial scored work **after** crossing the advisory boundary, plus
reliable native compaction accounting. Keep the existing thresholds
unchanged until such evidence exists. No release work was performed.
