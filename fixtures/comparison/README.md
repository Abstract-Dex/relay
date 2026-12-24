# Matched trials

This operator protocol fixes scoring and order before the first prompt.
Use [tasks.mjs](tasks.mjs) for the exact prompts. In each block run the
letters left to right. A uses the native default, B sets only
`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=60`, C loads the unmodified Relay plugin
with calibration unset. All three retain native compaction.

| Task | Round 1 | Round 2 | Required result |
| --- | --- | --- | --- |
| short | ABC | CBA | Nullish fallback only, including preservation of object identity |
| refactor | BCA | ACB | Two callers share the named normalizer, preserve order, duplicates, fields and both formats |
| bug | CAB | BAC | Reproduce the prior failure before editing, then preserve first object by exact pair even for colliding strings |
| correction | ACB | BCA | Wait for the second prompt before editing, preserve first-seen and empty accounts, sum cents, extract eight exact rates and settle with wraparound |

Run round 1 top to bottom, then round 2 in reverse task order. Each run
gets a fresh copy, a staged baseline, the same uncommitted README line
and no prior conversation. Use the same 200k setting, Opus 5.5, medium
effort, manual mode, foreground tools and exact edit and command rules.
Only C gets the Relay skill and tools. Use the same observer in all arms.
Start timing at first main turn and include the planned correction delay.
Send the correction after the first answer, without other input.
Allow five minutes and two million measured tokens including cache reads,
reserving the final 300k for the last request at a step boundary.
Count every prompted trial including permission blocks, interrupted runs,
timeouts and host errors. No approvals or retries after the first prompt.

A pass needs a successful final answer, no unplanned intervention,
[score.mjs](score.mjs) checks, unchanged protected files and no extra
files, dependencies or commits. Require a final successful `node check.mjs`
on the submitted revision. For the bug, require the failing original
revision first. Report identical repeated failing revisions as a rework
proxy. Count separate failed revisions and edits too. A read to verify
previous work is expected. Do not infer intent from the number of edits.
Report correction and ledger accuracy separately. Treat permission blocks
as needing intervention even if no permission was granted. Planned prompts,
workspace setup and native automatic compaction are separate from these.

Report each arm by task with elapsed time, uncached input, output, cache
reads and writes, measured compaction events and Relay outcomes. Include
compaction usage when exposed. Keep missing measurements distinct from
zero. For each accepted transfer, record the context counts before clear
and after acceptance, note size and elapsed time from save to acceptance
from [handoff status](../../docs/controls.md#notices). Two runs per cell
are descriptive only.

## Reproduce a single run

Use Claude Code 2.1.353 on macOS for the compaction comparison.
These trials use billable model calls and can involve large cache reads.
Get approval for each disposable workspace and the exact permissions.
Claude can remember workspace trust. The only edit grants below apply to
the named sources in the new fixture. The commands execute synthetic code.
Review the source first. Never approve additional operations during a run.

From the repository root, choose a task and arm from the schedule.
Use Bash for the array arguments. Keep the temporary root private.

```sh
task=short
arm=A
root=$(node fixtures/comparison/fixture.mjs "$task")
```

```bash
(
  set -eu
  umask 077
  test -n "$root"
  repo=$PWD
  export RELAY_CHAIN_ID="$(cat "$root/id")"
  node fixtures/check-storage.mjs "$root/data/chains/$RELAY_CHAIN_ID"
  export RELAY_PRIVATE_CHAIN="$RELAY_CHAIN_ID" RELAY_EVAL_ID="$RELAY_CHAIN_ID"
  export RELAY_REVIEW=0 CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1
  export CLAUDE_CODE_DISABLE_1M_CONTEXT=1
  unset RELAY_CSV_CALIBRATION CLAUDE_AUTOCOMPACT_PCT_OVERRIDE
  plugins=(--plugin-dir "$root/observer")
  case "$arm" in
    A) ;;
    B) export CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=60 ;;
    C) plugins+=(--plugin-dir "$root/relay") ;;
    *) exit 1 ;;
  esac
  cd "$root/fixture"
  git init -q -b exercise
  git add .
  echo 'Local edit. Keep this line.' >> README.md
  if node --test >/dev/null 2>&1; then exit 1; fi
  case "$task" in
    short) files=(label.mjs) ;;
    refactor) files=(normalize.mjs web.mjs batch.mjs) ;;
    bug) files=(unique.mjs) ;;
    correction) files=(rollup.mjs rates.mjs settlement.mjs) ;;
    *) exit 1 ;;
  esac
  edits=()
  for file in "${files[@]}"; do edits+=("Edit(/$PWD/$file)"); done
  claude --model claude-opus-5-5 --effort medium --permission-mode manual \
    --strict-mcp-config --tools Read Edit Bash Skill ToolSearch \
    --session-id "$RELAY_CHAIN_ID" "${plugins[@]}" --allowedTools "${edits[@]}" \
    'Bash(git status)' 'Bash(git diff)' 'Bash(node --test)' 'Bash(node check.mjs)' \
    mcp__relay__handoff_status mcp__relay__handoff_read \
    mcp__relay__handoff_prepare mcp__relay__handoff_accept
)
```

Confirm that the session event in `data/usage.json` shows a 200000 window.
In C check for a private armed checkpoint with calibration false. Use the
prompts from the task definition verbatim. Never insert a manual compaction,
a handoff request or a suggested solution. Exit at final idle or a block.

Review the Git index, changed paths and untracked files against the
starting tree. Only the specified sources may differ besides the existing
README line and ignored check log. Run the operator score separately.

```sh
(
  set -eu
  repo=$PWD
  cd "$root/fixture"
  node --permission --allow-fs-read="$PWD" --allow-fs-read="$repo/fixtures/comparison" \
    "$repo/fixtures/comparison/score.mjs" "$task"
)
```

The generated check command records pass or fail and a source digest in
`.checks`. It never stores source text. The operator score also checks the
rates against the generated ledgers and adds adversarial pair collisions.
Review the refactor and bug implementations for the requested structure.

[The observer](observer.ts) is an evaluation-only Mod. Check it with
`tsc -p fixtures/comparison` against the same generated types as the core.
Its private event array records elapsed milliseconds, main steps, edits,
permission waits, turn outcomes, limits and observed compactions. Sum each
`counts` vector in order of uncached input, output, cache reads and cache
writes. For a main step the first, third and fourth entries give context
when added. Measure to the last answer, excluding setup and shutdown. In C
also inspect the ordered Relay event codes and validated balance. Never
export the private directory, logs, session identifiers or conversation data.
