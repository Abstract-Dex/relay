# Local marketplace rehearsal and host compatibility

**The macOS installed-cache exercise passed on Claude Code 2.1.353 and
2.1.357. Linux support is experimental.** Linux live verification is deferred.
There is no published candidate or release tag. The [compaction comparison](phase5.md)
established no quality advantage. This package remains restricted to private
synthetic fixtures. Review the [setup and removal disclosures](package.md) before
enabling it.

## Candidate

| Property | Tested value |
| --- | --- |
| Target repository | [Abstract-Dex/relay](https://github.com/Abstract-Dex/relay) |
| Marketplace | [abstract-dex-relay](../.claude-plugin/marketplace.json) |
| Qualified ID | `relay@abstract-dex-relay` |
| Manifest version | [0.0.6-rc.2](../core/.claude-plugin/plugin.json), local candidate only |
| Compatible host | Claude Code 2.1.353 or 2.1.357 only, interactive terminal |
| License | [Apache-2.0](../LICENSE) |
| Runtime | Native TypeScript Mod and one skill, no runtime npm dependencies |

Both clean profiles accepted the names. No exact `relay` entry appeared
in the [official catalog](https://github.com/anthropics/claude-plugins-official/blob/main/.claude-plugin/marketplace.json)
at review time. [Other products use Relay](https://docs.relay.md/mcp/connect-claude/).
This is a check of a scoped identifier, with no claim of exclusive use.
The [marketplace reference](https://code.claude.com/docs/en/plugins/create-marketplace)
explains entry and manifest names. The manifest's
[engine constraint](https://code.claude.com/docs/en/plugins/manifest-reference)
matches the adapter's version check. No wider version range was tested.

The [staging script](../scripts/stage-marketplace.mjs) creates a new
directory containing the catalog, license and a 15-file plugin under
`core/`. The plugin contains the manifest, hooks declaration, ten source
modules, one skill, the standalone guide and license. It excludes development
tests, generated declarations, evaluation code, working projects and all
local records. The repository checkout contains additional development
files. Only the staged tree was tested for distribution. See [ADR 0011](adr/0011-distribution-candidate.md).

## Offline check

Run this local maintainer test from the repository root for each accepted
Claude Code build. Use Git and Node 24 or later on PATH. Staging imports
the TypeScript list of accepted builds and checks it against the manifest.

```sh
sh scripts/check-distribution.sh
```

The [test](../scripts/check-distribution.sh) creates a private disposable
home and two fresh Claude profiles. It stages the candidate and commits
two synthetic revisions in a temporary Git repository. The CLI receives
a reserved example URL. A process-local Git rewrite routes it to the
temporary repository and Git accepts only file transport. This exercises
the cached installation path without a remote push, release tag, model
call or change to the operator's settings. A plain local-directory
marketplace can read from the checkout instead.

| Check | macOS 27.2.1 arm64 | Linux arm64, Debian Bookworm container |
| --- | --- | --- |
| Local candidate | 0.0.6-rc.2 | 0.0.6-rc.1 |
| Claude Code / Node | 2.1.353 and 2.1.357 / 26.13.1 | 2.1.353 / 24.24.0 |
| Strict catalog and plugin validation | Passed | Passed |
| Fresh install and content comparison | Passed | Passed |
| Local update from a synthetic older revision | Passed | Passed |
| Disable and re-enable across CLI processes | Passed | Passed |
| Simulator on installed code, including A → B → C | 92 passed per build | 88 passed |
| Unmodified CSV baseline | Passed | Passed |
| Uninstall and separate marketplace removal | Passed | Passed |
| Retained test markers and explicit teardown | Passed | Passed |

Each install and update matched the staged files, allowing Claude's
`.in_use` directory. Simulator tests ran on a copy of the installed
package with development tests added separately. The simulator uses
mock turns and host operations. The CSV baseline verifies the two
existing tests before any coding work. Neither check establishes live
continuation. Strict TypeScript 5.9.3 passed against the build-generated
macOS declarations for each build. Only comments changed between the two
declaration files. The previous simulator mocked the older version even
on a new host. New cases cover startup and main-session measurement on
2.1.357 and rejection of adjacent builds and a prerelease. Validation still
advises adding a directory listing icon. No directory submission was attempted.

## Live exercise

The empty macOS profile required sign-in. For the authorized trials,
the operator loaded the installed cache via `--plugin-dir` with the
existing macOS login. Only the [CSV exercise](evaluation.md#experiment-1--can-a-task-cross-two-session-boundaries)
used the approved session-only edit, command and Relay tool rules. Claude
may remember trust for that disposable workspace. The Mod armed and
announced `/relay-handoff` because the preferred name was occupied.

On the first attempt Claude reported its five-hour usage limit before returning the first
model result. The recorded sequence was armed → turn → unsuccessful
turn. Relay entered recovery with zero edits, notes, clears or charges.
Three automatic handoffs remained. The terminal was closed. This attempt
preceded the addition of the Linux temporary-root spelling.

### Successful macOS runs

The 2.1.353 retry used 0.0.6-rc.1. The 2.1.357 compatibility check used
0.0.6-rc.2. Each run used Opus 5.5 and a fresh private CSV fixture. The
operator installed each package through local Git in a disposable profile
and compared its cached files to the staged package. Loading the installed
files via `--plugin-dir` leaves automatic discovery in a clean authenticated
profile unverified.

With `RELAY_CSV_CALIBRATION=1` and manual permission mode, one prompt led
to three distinct sessions in one terminal per run. No further input or
permission decision was needed. Elapsed time from the first turn to
completion was 89.493 seconds on 2.1.353 and 90.675 seconds on 2.1.357.
A added the regression test. B verified the failure and fixed CSV ordering.
C verified the result. Each boundary had one saved note, a successful
answer, a verified switch, one continuation start, retrieval and acceptance.

The [sanitized events](phase6-events.csv) use local session labels and
milliseconds since arming. The token counts below use the last sample
before clearing and the first fresh sample after acknowledgment.

| Host | Switch | Before clear | After acceptance | Note bytes | Save to acceptance | Remaining |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2.1.353 | A → B | 28,642 | 25,182 | 3,881 | 17,674 ms | 2 |
| 2.1.353 | B → C | 33,491 | 24,423 | 4,605 | 16,431 ms | 1 |
| 2.1.357 | A → B | 28,620 | 24,986 | 3,873 | 18,560 ms | 2 |
| 2.1.357 | B → C | 33,534 | 24,683 | 4,465 | 15,733 ms | 1 |

Each run made exactly two edits. All three fixture tests and additional
CSV edge cases passed. The README edit and JSON files were preserved.
After the terminal closed, the operator disabled and uninstalled the
plugin and removed the marketplace in the disposable profile. Both notes
and both checkpoints remained byte-for-byte unchanged. Private file modes,
checkpoint replay and acceptance checks passed again after removal.

### Experimental Linux support

The Linux container ran offline checks only, on 2.1.353 with 0.0.6-rc.1.
Linux live verification is deferred. There is no Linux result for 2.1.357
or for a real session switch. No Linux sign-in is needed for this phase.

## Removal and remaining gates

Disabling the plugin leaves its installed files and Relay records in
place. Uninstall removed the plugin from the CLI inventory. The separate
marketplace registration remained until explicitly removed. Cached files
can remain after removal. Two synthetic markers standing in for a
checkpoint and note survived both operations on each OS. The test then
removed those markers and verified that its data directory was gone.
Real recovery records are never used for this test.

For operator-managed trials, the private working tree, checkpoints, notes
and binding markers live outside the plugin cache. After verified recovery
or retirement, follow [the cleanup guide](../core/README.md#stop-and-remove-a-trial).
Claude's workspace trust and conversation history have independent retention.

Before advertising macOS installation, verify automatic plugin discovery
in a clean authenticated profile. Keep Linux experimental until a separate
Linux trial verifies both handoffs and removal with actual synthetic records.
A hosted fetch has not been tested. Publishing and tagging each require
explicit approval.
