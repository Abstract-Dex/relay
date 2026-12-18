# Working on Relay

Relay is an independent Claude Code Mod and skill. This repository is in
the design phase. The user has authorized documentation only. Wait for a
separate implementation request before adding an executable prototype,
plugin manifest, dependencies or automation.

## Read first

1. [README](README.md), [glossary](GLOSSARY.md) and [plan](docs/PLAN.md).
2. [Architecture](docs/architecture.md) and [decision records](docs/adr/README.md).
3. [Protocol](docs/handoff-protocol.md), [state machine](docs/state-machine.md)
   and [storage](docs/data-storage.md) together for any lifecycle change.
4. [Privacy](docs/privacy.md), [controls](docs/controls.md) and
   [evaluation](docs/evaluation.md) before changing public behavior.

## Design constraints

- Use strict TypeScript and native Mod APIs. No runtime npm dependencies.
  Keep state transitions testable independently of the host.
- Read usage and lifecycle metadata only. Never fetch conversation history,
  user prompts, tool payloads from unrelated calls, credentials or account data.
  The agent supplies its own structured summary.
- No Relay network requests, telemetry, independent model calls, subprocess
  launchers or automatic permission grants.
- Protect existing work. Never commit, stash, reset or rewrite the user's
  project as part of a handoff. Relay-owned writes stay in its data directory.
- Only a ready main-agent turn that ended successfully may lead to a clear.
  Recheck ownership and user activity immediately beforehand. Stop on ambiguity.
- Keep allowance changes, cleanup and recovery under human control.
  Never equate prompt submission with acknowledgment.
- Synthetic fixtures only. Keep real conversation data, local chain records,
  private paths and credentials out of the repository and test output.

## Making changes

Prefer a small explicit transition table and plain typed data. Keep the skill
responsible for judgment and the Mod responsible for enforcement. Document
changes to the contract in the same change. Add a numbered ADR for lasting
design changes, and link it from the [index](docs/adr/README.md).

Check relative links, examples and agreement between defaults after editing
documents. There is no build or test command yet. When implementation is
authorized, start with the first experiment in the plan. Validate against
the installed host's types and record the observed version and outcomes.
Keep proposed behavior distinct from measured results.

`CLAUDE.md` imports this file so both assistants use the same instructions.
