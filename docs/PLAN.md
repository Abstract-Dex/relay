# Plan

**Status** — Phases 1 and 2 passed the isolated macOS exercise.
See the [prototype results](phase1.md) and [core results](phase2.md).
Phase 3 passed the [live and simulated recovery checks](phase3.md).
Phase 4 passed the [interface checks](phase4.md) in private fixtures.
Phase 5 completed the [24-run comparison](phase5.md). All three arms
passed their tasks. No transfer occurred at the default thresholds.
Phase 6 has a [local marketplace candidate](phase6.md). Offline checks
passed on macOS and on the earlier Linux candidate. The macOS three-session
exercise passed on Claude Code 2.1.353 and 2.1.357 using the installed cache.
Linux is experimental and its live check is deferred. Automatic discovery
in a clean authenticated profile remains unverified. No publication or tag
is authorized.

Relay should let a person leave a long coding task running and return to
work that still respects their instructions. Two questions determine whether
it is worth shipping. Can it transfer control reliably? Does doing so improve
outcomes compared with earlier native compaction?

## 1. Prove the lifecycle

Build the smallest disposable Mod and companion skill needed for this
experiment. Use an isolated test folder, synthetic task and interactive
terminal. Keep test data separate from normal chains.
Preserve the user's existing settings, permissions and status line.

1. Record the host version, OS, model, window, enabled plugins and effective
   permission mode. Check the [host contract](architecture.md). Verify that
   installation can authorize Relay's own operations without widening access.
2. Validate the local plugin with `claude plugin validate <path>`. Load it
   for one session with `claude --plugin-dir <path>` and inspect the host's
   generated declarations. See [Anthropic's Mod setup guide](https://code.claude.com/docs/en/plugins/mods/create).
   See the [original trial results](phase1.md) for the tested setup.
3. Run the [three-session exercise](evaluation.md). Use a test-only low
   threshold above the measured starting context, with controlled input
   growth to force two crossings. Keep the normal readiness checks.
4. Record the ordered events from request to acknowledgment. Confirm the
   successor has a new ID, the same working folder and access to its one
   note. Check that the Mod survives the switch or safely restores its state.
5. Repeat in the successor. Verify both acceptance calls, final work, the
   remaining allowance and the absence of duplicate prompts or edits.
6. Repeat with an interruption before clear, a vetoed clear and a dropped
   prompt after clear. Prove the original session or a usable recovery path
   survives. Confirm no fresh work starts after an explicit stop.

**Exit criteria** — Three distinct sessions in one terminal, two successful
automatic handoffs, no user action between the initial prompt and completion,
all task checks passing and one automatic handoff remaining. Negative runs
must stop at their intended boundary. Record failures as well as passes.
If a required API or permission behavior is missing, document the exact
blocker before expanding the design. No shell-based fallback.

## 2. Implement the core

Build strict TypeScript around the verified host behavior. Separate the
transition rules from host effects. Implement the [protocol](handoff-protocol.md),
main-agent monitoring, note validation, private local persistence, chain
ownership and allowance accounting. Package the skill with the Mod.

**Exit criteria** — Synthetic tests cover the threshold boundaries,
missing usage, stale events, preservation of constraints, multibyte note
limits and repeated calls. The real three-session exercise still passes.

See the [core and reproduction instructions](../core/README.md).
The Phase 2 adapter remains restricted to the synthetic fixture.

## 3. Make failures recoverable

Implement the [state machine](state-machine.md) and [storage rules](data-storage.md)
for interruptions, compaction, restart, timeouts and concurrent sessions.
Enforce the [privacy checks](privacy.md).

**Exit criteria** — Inject failures on either side of every durable transition.
Two competing writers cannot both advance a chain. Recovery requires human
action, never consumes an allowance twice and never silently restarts work.

## 4. Finish the interface

Implement [controls](controls.md), settings, notices, local metrics and
confirmed cleanup. Document setup, permission prompts, disablement and
removal using the actual build.

**Exit criteria** — A user can inspect, stop, extend and recover a chain
without editing state files. An incompatible host gets an actionable message.
The terminal remains quiet during normal work.

## 5. Evaluate the benefit

Follow the [evaluation plan](evaluation.md) against default and earlier native
compaction. Publish aggregate results and limitations with synthetic examples.

**Exit criteria** — Report task quality, effort and intervention rates for all
three approaches. Do not claim better reasoning from reduced context alone.

## 6. Distribute

Target the [Relay repository](https://github.com/Abstract-Dex/relay) and a
self-hosted Claude Code plugin marketplace. Check name availability, package
layout, the license file, setup disclosures and the supported version range.
Test installation, update, disablement, uninstallation and retained-data
cleanup on each platform before advertising installation there. Linux stays
experimental until its deferred live exercise passes.

**Exit criteria** — A clean environment can install the released plugin,
run the exercise and remove it. Document which data remains. Publishing
and tagging require a separate release decision.

## Out of scope for v1

Cloud, headless, background-agent, Desktop and editor hosts, cross-machine
or cross-agent transfers, parallel successors, automatic crash recovery,
custom templates, Git automation, independent summarization calls, a
standalone dashboard, a settings UI and cctop integration.
