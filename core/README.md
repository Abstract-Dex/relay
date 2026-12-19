# Relay core

Phase 2 is for isolated evaluations. A successful preparation can replace
the active conversation and initiate billable turns. The terminal adapter
only arms in a fresh private [CSV fixture](../fixtures/csv/CLAUDE.md)
with an explicitly supplied initial session ID. Keep it out of real
projects. No script, service, build step or runtime npm package is needed.

## Components

- [monitor.ts](src/monitor.ts) evaluates usage and the two thresholds.
- [state.ts](src/state.ts) decides transitions without host calls. An
  unchanged state authorizes no effect. Attempts are numbered within
  a chain. A verified switch updates lineage and allowance together.
- [relay.ts](src/relay.ts) orders state writes, permission waits, readiness,
  idle checks, replacement and delivery. No timeout or automatic retry.
- [note.ts](src/note.ts) validates sections and measures the entire
  consolidated Markdown in UTF-8. The [skill](skills/handoff/SKILL.md)
  guides the agent's judgment. Corrections identify what they supersede.
  Earlier wording remains visible. The Mod cannot infer changes to intent.
- [storage.ts](src/storage.ts) requires pre-created private directories,
  exclusive creation, conditional updates and exact versioned readback.
  The initial session ID is the chain ID. Existing state blocks startup.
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
  export RELAY_CHAIN_ID=$(uuidgen | tr '[:upper:]' '[:lower:]')
  export CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1
  export RELAY_CSV_CALIBRATION=1
  mkdir -p "$root/data/chains/$RELAY_CHAIN_ID/notes"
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

## Offline checks

Run `claude plugin validate core --strict` and `claude plugin test core`
from the repository root. For strict checking with TypeScript 5.9.3, copy
only the build-generated `relay/.claude-plugin/types/claude-code/index.d.ts`
from the temporary plugin into `core/.claude-plugin/types/claude-code/`
and run `tsc -p core`. Generated types are ignored. Keep connected tool
schemas, notes, session IDs and local state out of the repository.

See the [Phase 2 results](../docs/phase2.md) for measured behavior and limits.
