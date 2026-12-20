# Relay core

Phase 3 is for isolated evaluations. A successful preparation can replace
the active conversation and initiate billable turns. The terminal adapter
only arms in a private [CSV fixture](../fixtures/csv/CLAUDE.md)
with an explicitly supplied initial session ID. Keep it out of real
projects. The Mod uses only native APIs. The fixture setup uses Node for a separate
[storage check](../fixtures/check-storage.mjs).

## Components

- [monitor.ts](src/monitor.ts) evaluates usage and the two thresholds.
- [state.ts](src/state.ts) decides transitions without host calls. An
  unchanged state authorizes no effect. Attempts are numbered within
  a chain. A verified switch updates lineage and allowance together.
- [relay.ts](src/relay.ts) orders state writes, permission waits, readiness,
  idle checks, replacement, delivery and the five-minute acknowledgment
  warning. Recovery never resends a prompt.
- [note.ts](src/note.ts) validates sections and measures the entire
  consolidated Markdown in UTF-8. The [skill](skills/handoff/SKILL.md)
  guides the agent's judgment. Corrections identify what they supersede.
  Earlier wording remains visible. The Mod cannot infer changes to intent.
- [storage.ts](src/storage.ts) requires pre-created private directories,
  exclusive creation, conditional updates and exact versioned readback.
  The initial session ID is the chain ID. The previous snapshot is kept
  separately so a failed update cannot silently reset the chain.
- [recovery.ts](src/recovery.ts) checks both records and replays their
  metadata through the transition rules before allowing human review.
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
the timed exercise. Press Esc to interrupt.

```sh
claude plugin validate core --strict
claude plugin test core
(
  set -eu
  umask 077
  repo=$PWD
  root=$(mktemp -d /private/tmp/relay-phase1.XXXXXXXX)
  mkdir "$root/fixture" "$root/data" "$root/relay" "$root/relay/.claude-plugin"
  cp fixtures/csv/* "$root/fixture/"
  cp core/.claude-plugin/plugin.json "$root/relay/.claude-plugin/"
  cp -R core/src core/hooks core/skills "$root/relay/"
  cd "$root/fixture"
  git init -q -b exercise
  git add .
  echo 'Local user edit. Keep this line.' >> README.md
  node --test
  RELAY_CHAIN_ID=$(uuidgen | tr '[:upper:]' '[:lower:]')
  export RELAY_CHAIN_ID RELAY_REVIEW=0 CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1
  export RELAY_CSV_CALIBRATION=1
  chain="$root/data/chains/$RELAY_CHAIN_ID"
  mkdir -p "$chain/notes"
  node "$repo/fixtures/check-storage.mjs" "$chain"
  export RELAY_PRIVATE_CHAIN="$RELAY_CHAIN_ID"
  claude --permission-mode manual --strict-mcp-config \
    --tools Read Edit Bash Skill ToolSearch \
    --session-id "$RELAY_CHAIN_ID" --plugin-dir "$root/relay" \
    --allowedTools "Edit(/$PWD/csv.mjs)" "Edit(/$PWD/csv.test.mjs)" \
    'Bash(git status)' 'Bash(git diff)' 'Bash(node check.mjs regression)' \
    'Bash(node check.mjs fix)' 'Bash(node --test csv.test.mjs)' 'Bash(node --test)' \
    mcp__relay__handoff_status mcp__relay__handoff_prepare \
    mcp__relay__handoff_read mcp__relay__handoff_accept
)
```

Check the armed event in the private chain's `state.json`. Enter the
[exercise prompt](../docs/evaluation.md#experiment-1--can-a-task-cross-two-session-boundaries)
once. No other input should be needed. Each predecessor gets one
`notes/<session-id>.md`. Interrupted or ambiguous transitions require human
review. The host's resume controls may recover a retained conversation.
No files are deleted automatically.

The temporary prefix `relay-phase1` is part of the tested folder guard.
The trial uses a private substitute for the planned
`~/.local/share/handoff/` root. A separate trial under
`fixture/trial.XXXXXXXX` uses its own sibling `data.XXXXXXXX` directory.
Omit `RELAY_CSV_CALIBRATION` to exercise the normal thresholds. The small
fixture will then usually finish without a handoff.

## Review a retained synthetic chain

Stop other writers first. Inspect the private metadata and the intended
session. Keep the original chain ID, fixture folder, data directory and
plugin copy. In the example above, repeat only the launch setup with
`umask 077`, the original paths and ID, background tasks disabled, and
`RELAY_REVIEW=1`. Re-run the storage check before exporting
`RELAY_PRIVATE_CHAIN`. Use `--resume` with the current owner ID in place
of `--session-id`. For this review launch only, use
`--tools Read Edit Bash Skill ToolSearch AskUserQuestion`. Claude Code
2.1.353 needs that last tool to display the native review question.
Leave `--allowedTools` unchanged. Dismissing the question or omitting
the tool leaves Relay paused. Never initialize the repository or edit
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

## Offline checks

Run `claude plugin validate core --strict` and `claude plugin test core`
from the repository root. For strict checking with TypeScript 5.9.3, copy
only the build-generated `relay/.claude-plugin/types/claude-code/index.d.ts`
from the temporary plugin into `core/.claude-plugin/types/claude-code/`
and run `tsc -p core`. Generated types are ignored. Keep connected tool
schemas, notes, session IDs and local state out of the repository.

See the [Phase 3 results](../docs/phase3.md) for tested recovery behavior
and host limitations.
