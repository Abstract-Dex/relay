# Relay core

Relay pairs a TypeScript Mod with a skill for continuing work across
Claude Code sessions. The adapter accepts **2.1.353** and **2.1.357**
and only arms in private synthetic projects with a supplied initial session ID.
Automatic handoffs can replace the conversation and start billable turns.
Live verification covers macOS. Linux support is experimental.

| Goal | Start here |
| --- | --- |
| Validate the plugin and simulate handoffs | [Offline checks](#offline-checks) |
| Exercise two live handoffs with calibrated thresholds | [macOS CSV trial](#repeat-the-live-check-on-macos) |
| Compare default behavior with native compaction | [Matched trials](../fixtures/comparison/README.md) |
| Inspect a paused trial | [Recovery](#review-a-retained-synthetic-chain) |
| Remove an exercise and its data | [Cleanup](#stop-and-remove-a-trial) |

## Distribution boundary

The [staging script](../scripts/stage-marketplace.mjs) packages this runtime
with a [standalone guide](../docs/package.md) and a copy of the root
license. Only the staged tree is a candidate. Leave tests and generated
types in the development checkout. The fixture guard accepts canonical
`/private/tmp` and `/tmp` roots for macOS and Linux respectively.
The [storage check](../fixtures/check-storage.mjs) rejects aliases.

## Components

- [monitor.ts](src/monitor.ts) evaluates usage and the two thresholds.
- [state.ts](src/state.ts) decides transitions without host calls. An
  unchanged state authorizes no effect. Attempts are numbered within
  a chain. A verified switch updates lineage and allowance together.
- [relay.ts](src/relay.ts) orders state writes, permission waits, readiness,
  idle checks, replacement, delivery and the five-minute acknowledgment
  warning. Recovery never resends a prompt.
- [note.ts](src/note.ts) validates sections and measures the entire
  consolidated Markdown in UTF-8. The [skill](skills/prepare-handoff/SKILL.md)
  guides the agent's judgment. Corrections identify what they supersede.
  Earlier wording remains visible. The Mod cannot infer changes to intent.
- [storage.ts](src/storage.ts) requires pre-created private directories,
  exclusive creation, conditional updates and exact versioned readback.
  The initial session ID is the chain ID. The previous snapshot is kept
  separately so a failed update cannot silently reset the chain.
- [recovery.ts](src/recovery.ts) checks both records and replays their
  metadata through the transition rules before allowing human review.
- [settings.ts](src/settings.ts) validates native plugin options.
  [report.ts](src/report.ts) derives status and transition metrics from
  private events. [chains.ts](src/chains.ts) selects tasks and previews
  retired records for conditional cleanup.
- [register.ts](src/register.ts) binds the main turn to native hooks and
  serves four permission-checked tools. The fixture permits only known
  foreground activity. The Mod never sets permissions.

## Repeat the live check on macOS

Use an isolated temporary plugin copy so generated declarations stay
outside this checkout. Each trial needs a fresh folder and ID. The
operator must supply private directories and a restrictive umask. Claude
may remember workspace trust separately. The following invocation grants
access to two synthetic edits, six exact commands and the four Relay tools
for this session only. The test commands execute the edited JavaScript.
Review the [fixture instructions](../fixtures/csv/CLAUDE.md) first.
For an assisted check omit the allow rules. Never approve prompts during
the timed exercise. Press Esc to interrupt. Claude can remember folder
trust. The extra built-in `AskUserQuestion` is available for native review
and cleanup dialogs and receives no permission grant.

The example uses the default allowance of three. For the optional session
override, see [settings](../docs/controls.md#configuration). Keep the
temporary root and initial ID privately if you intend to reopen the trial.
The example retains them as shell variables for the current terminal.

```sh
claude plugin validate core --strict
claude plugin test core
root=$(umask 077 && mktemp -d /private/tmp/relay-phase1.XXXXXXXX)
RELAY_CHAIN_ID=$(uuidgen | tr '[:upper:]' '[:lower:]')
(
  set -eu
  umask 077
  test -n "$root" && test -n "$RELAY_CHAIN_ID" || exit 1
  repo=$PWD
  mkdir "$root/fixture" "$root/data" "$root/relay" "$root/relay/.claude-plugin"
  cp fixtures/csv/* "$root/fixture/"
  cp core/.claude-plugin/plugin.json "$root/relay/.claude-plugin/"
  cp -R core/src core/hooks core/skills "$root/relay/"
  cd "$root/fixture"
  git init -q -b exercise
  git add .
  echo 'Local user edit. Keep this line.' >> README.md
  node --test
  export RELAY_CHAIN_ID RELAY_REVIEW=0 CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1
  export RELAY_CSV_CALIBRATION=1
  chain="$root/data/chains/$RELAY_CHAIN_ID"
  mkdir -p "$chain/notes"
  node "$repo/fixtures/check-storage.mjs" "$chain"
  export RELAY_PRIVATE_CHAIN="$RELAY_CHAIN_ID"
  claude --permission-mode manual --strict-mcp-config \
    --tools Read Edit Bash Skill ToolSearch AskUserQuestion \
    --session-id "$RELAY_CHAIN_ID" --plugin-dir "$root/relay" \
    --allowedTools "Edit(/$PWD/csv.mjs)" "Edit(/$PWD/csv.test.mjs)" \
    'Bash(git status)' 'Bash(git diff)' 'Bash(node check.mjs regression)' \
    'Bash(node check.mjs fix)' 'Bash(node --test csv.test.mjs)' 'Bash(node --test)' \
    mcp__relay__handoff_status mcp__relay__handoff_prepare \
    mcp__relay__handoff_read mcp__relay__handoff_accept
)
```

Use `/handoff status` at idle, or `/relay-handoff status` if Relay announces
a name conflict. Check for monitoring and three remaining handoffs. Use
the same prefix for every [command](../docs/controls.md). If the adapter
reports disabled, check the build, configuration and private storage.

Enter this prompt once.

> Fix CSV export so it preserves input order, including duplicate and empty
> keys. Keep JSON behavior unchanged. Add a regression test first, reproduce
> the failure, fix it and run both suites. Keep my README changes. Summarize
> the result and any remaining risks.

With calibration enabled, expect three sessions in the same terminal.
The first adds a failing regression test, the second reproduces the failure
and fixes the sort, and the third verifies CSV, JSON and the existing README
edit. Check for two accepted handoffs and one remaining. Each predecessor
leaves one `notes/<session-id>.md`. If a switch stops, follow the
[recovery guide](../docs/controls.md#recover-a-handoff).

The adapter checks the temporary prefix `relay-phase1`. Each exercise keeps
its records under the private trial root. A separate trial under
`fixture/trial.XXXXXXXX` uses its own sibling `data.XXXXXXXX` directory.
Omit `RELAY_CSV_CALIBRATION` to exercise the normal thresholds. The small
fixture will then usually finish without a handoff.

## Review a retained synthetic chain

Stop other writers first. Inspect the private metadata and the intended
session. The current owner is recorded in the `owner` field of `state.json`
or the active task's `<task-id>.state.json` after `new`. Match the binding
and lineage before using this ID. Stop if the choice is ambiguous.
Keep the original chain ID, fixture folder, data directory and
plugin copy. In the example above, repeat only the launch setup with
`umask 077`, the original paths and ID, background tasks disabled, and
`RELAY_REVIEW=0`. Re-run the storage check before exporting
`RELAY_PRIVATE_CHAIN`. Use `--resume` with the current owner ID in place
of `--session-id`. Retain the same `--tools` and `--allowedTools` arguments.
Inspect `/handoff status` and type `/handoff retry` to review. Alternatively,
`RELAY_REVIEW=1` asks at launch. Dismissing the question or omitting
`AskUserQuestion` leaves Relay paused. Never initialize the repository or edit
the README again during recovery.

Existing records stay paused without explicit review. Choose **Stay
paused** if another writer might still be active or any work is uncertain.
For a verified owner, the review dialog offers one of these alternatives.

- **Monitor my next prompt** invalidates any unused preparation. Further
  automation needs a fresh decision and a new readiness signal.
- **Verify on my next prompt** keeps an unacknowledged successor in place.
  Inspect any work that may already have started. Ask the agent to read,
  verify and accept the handoff before continuing. The Mod sends nothing.

If the current ID cannot be verified, a clear is unresolved, or a record
is invalid, inspect the retained evidence manually. Never promote a backup
or recreate missing state. The local ID and note location are for recovery
only. Keep them out of prompts. The host must retain the session for resume
to work. Closing a session does not undo project changes.

## Stop and remove a trial

Use `/handoff cancel` for a pending attempt, or `/handoff off` to disable
automatic requests in this chain, including its successors. Check status.
An explicit manual handoff can still start work. Use `/handoff on` to
restore the preference. Resolve any pending recovery separately.

After completing a task, `/handoff new` creates a new chain in the same
conversation. It leaves project edits and the old notes in place. Run
`/handoff cleanup` to preview a retired chain. Confirm only the identified
inactive test chain. Repeat for any additional retired chains.

Exit all trial terminals. Omit `--plugin-dir` and the trial arguments on
the next launch. This local load needs no plugin uninstall or settings
edit. The example's subshell scopes the environment and umask. The private
root still contains the plugin copy, repository, binding markers and any
remaining checkpoints and notes. After any needed recovery, remove just
that verified disposable root using the operating system. Claude's session
history and workspace trust are separate and follow host retention.

## Offline checks

From the repository root, use either supported Claude Code build.

```sh
claude plugin validate core --strict
claude plugin test core
```

For the isolated [marketplace check](../scripts/check-distribution.sh),
use Git and Node 24 or later. This exercises installation, update, removal
and the simulator in disposable profiles.

```sh
claude plugin validate . --strict
sh scripts/check-distribution.sh
```

For strict checking with TypeScript 5.9.3, copy
only the build-generated `relay/.claude-plugin/types/claude-code/index.d.ts`
from the temporary plugin into `core/.claude-plugin/types/claude-code/`
and run `tsc -p core`. Generated types are ignored. Keep connected tool
schemas, notes, session IDs and local state out of the repository.
