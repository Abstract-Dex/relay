# Terminal controls and manual handoff trials

**Scope.** Disposable CSV repositories on macOS 27.2.1 arm64, Claude Code
2.1.353, Claude Opus 5.5, a 1,000,000-token window and Node 26.13.1.
The [trial procedure](../core/README.md#repeat-the-live-check-on-macos)
uses a temporary plugin copy, private storage, test-only calibration,
manual permission mode and session-only rules for two edits, six exact
commands and four Relay tools. Workspace trust was confirmed for these
fixtures. AskUserQuestion was available without an allow rule. No changes
to persistent Claude settings or the user's status line were required.

## Live terminal

The host refused the preferred command name. An early `/handoff status`
invoked a different skill and was interrupted. Relay now names its skill
`relay:prepare-handoff` and announces `/relay-handoff` on registration
failure. All successful live commands below used the fallback name.

Two automatic runs each crossed three distinct sessions in one terminal
without input between the initial task and completion. Each transfer
recorded one saved note, one clear intent, a verified replacement, one
continuation intent, a start, a read and an acceptance. A added the
regression, B verified it and fixed the exporter, and C verified the fix
and finished. Each run ended with two edits and one automatic handoff
remaining. The final run passed all three tests, extra CSV cases, private
file and checkpoint checks, and checks for preserved README and JSON files.

| Trial and transition | Before clear | After acceptance | Reduction | Note bytes | Save to acceptance |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial automatic A → B | 28,665 | 24,416 | 14.8% | 4,037 | 15,686 ms |
| Initial automatic B → C | 32,720 | 24,476 | 25.2% | 4,573 | 15,703 ms |
| Final automatic A → B | 28,446 | 24,658 | 13.3% | 3,885 | 17,024 ms |
| Final automatic B → C | 32,852 | 24,763 | 24.6% | 4,431 | 18,077 ms |
| Manual A → B | 29,502 | 25,121 | 14.8% | 3,894 | 16,352 ms |

The separate manual trial used [session options](controls.md#configuration)
with automation off and an initial balance of two. The task asked Claude
to pause after reproducing the failure. The operator requested a handoff.
B verified and accepted the note, fixed the exporter and passed all tests.
Status reported automation off and both handoffs still available.

Early manual diagnostics stopped when the host reported a busy command
or a main turn started before its submission receipt. A repeated attempt
ended without a ready note. None cleared or spent allowance. The adapter
now checks idle again after the command returns and binds preparation only
after observing both the receipt and start. See [ADR 0010](adr/0010-terminal-controls.md).

## Assisted controls

- Entering `cancel` during a request triggered the draft guard. The same
  session stayed open with no note, clear or charge. `off` and `on`
  preserved the stop. Reviewing `retry` and choosing **Monitor my next
  prompt** rearmed monitoring without submitting any work.
- After a restart in C, review restored the recorded balance. `extend`
  changed one to four. `new` started a separate chain at three without
  transferring notes or metrics. Declining cleanup preserved both notes.
  Confirmation removed the retired chain's two notes and two checkpoints.
- Repeating `new` and confirmed cleanup after the final automatic run
  preserved the fresh chain. A second cleanup found no eligible chain.
  Reopening the same terminal session selected the fresh task and remained
  paused with three available. While paused, `off` and `extend` changed the
  preference and balance to off and six. Only an explicit `retry` review
  restored monitoring. The preference stayed off and no new turn started.

## Offline checks and limits

Strict TypeScript 5.9.3 passed against the installed build's declarations.
Strict plugin validation passed with one directory warning for the missing
listing icon. All 86 tests passed across eight files. The native plugin
simulator covers composer origin, the preferred command name, bad
configuration and version diagnostics, stale writes and notes, allowance
replay, manual handoff at zero and missing or negative metrics. See the
[offline checks](../core/README.md#offline-checks).

Only the pinned macOS terminal build was exercised live. The normal
thresholds and persistent configuration scopes were not evaluated on real
projects. Cleanup is conditional per file and can stop partway. Uncertain
state requires inspection. The fixture still depends on an operator-side
private-mode check. These measurements describe transfers only. See the
[compaction comparison](phase5.md) and [distribution checks](phase6.md)
for the other exercises.
