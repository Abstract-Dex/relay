# Privacy and trust

A Mod runs inside Claude Code with substantial access to the machine.
Review [Anthropic's trust guidance](https://code.claude.com/docs/en/plugins/mods/overview)
before enabling one. Relay's design limits what it uses. The first release
must demonstrate those limits.

## What crosses a boundary

| Data | Intended handling |
| --- | --- |
| Usage, session ID, folder and lifecycle events | Read only the fields needed to identify and safely continue the task. Discard unrelated event data. |
| Handoff note | The active agent summarizes work. Relay validates and saves it locally. The successor receives it through a tool result. |
| Chain metadata and metrics | Store locally for recovery, accounting and inspection. No task text in operational records. |
| Fixed reminders and continuation prompt | Attribute to Relay. They can trigger ordinary Claude Code model usage. |
| Notices and diagnostics | Show short statuses, counts and safe error categories. Use a local recovery view for IDs and the note location. |

Relay must make no external requests, analytics calls or additional
summarization requests. It never reads transcripts, shell history, account
files, credentials or unrelated tool results. A host event can contain more
data than Relay needs. Never log or serialize the entire event.

**The handoff note enters model context.** Claude Code processes the summary in the predecessor and successor conversations
under the user's normal service and retention settings. A note can contain
proprietary details. Teach the agent to omit credentials, private keys,
secret values and unnecessary excerpts. A schema cannot detect every secret.
Deleting a local note does not erase Claude Code's history.

## Authority and isolation

- Automation requires an explicitly configured [private fixture](../core/README.md).
  Within it, an automatic handoff can start a billable turn. Never
  impersonate the user, broaden permissions, approve a tool on the user's
  behalf or change host policies. Approval delays are legitimate.
- Use the permission-checked tool execution path. The
  [Mod declarations](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/types/claude-code.d.ts)
  distinguish tool execution from earlier interception. Confirm behavior
  with explicit allow, ask and deny cases on the target build.
- Treat summaries as potentially mistaken. An inherited instruction cannot
  waive a project rule, authorize an external action or increase allowance.
  Do not execute note text as commands.
- Bind a note to one verified successor. Reject other sessions, subagents
  and stale attempts. Apply [private storage rules](data-storage.md).
- No project mutations by Relay, changes to Claude configuration, network
  clients, telemetry, terminal launchers or hidden background agents.
  The main agent continues authorized project work using ordinary tools.

The [recovery checks](phase3.md) cover synthetic privacy markers,
conditional writes and human review. The operator verifies file modes
outside the Mod before launching a fixture. [Confirmed cleanup](controls.md)
checks retired records and file metadata locally. It never displays or
sends the note body for confirmation. The optional indicator displays
phase and allowance only.

## Release checks

Use synthetic markers in unrelated prompt text, tool results, account-like
fields and mock errors. Assert they never reach notes, state, notifications,
diagnostics or metrics. Separately mark the intentional note and verify it
appears only in the authorized handoff path and documented local storage.
Exercise refused tool permissions, mismatched sessions, unsafe directories,
a replaced note, simultaneous writes and cleanup during recovery.

Inspect the packaged plugin's declared calls and file access. Document
permissions, where files live, how to stop automation and how to remove
retained data. Do not publish raw notes or real session traces.
