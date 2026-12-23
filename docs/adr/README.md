# Architecture decisions

Accepted decisions describe the intended design. They carry no claim of
runtime validation. Append a new numbered record when a decision changes
and link the superseding record from the old one.

| Record | Question |
| --- | --- |
| [0001](0001-standalone-mod.md) | Why a standalone TypeScript Mod and skill? |
| [0002](0002-native-measurement.md) | Where does usage come from and when should Relay intervene? |
| [0003](0003-handoff-in-place.md) | Who authorizes a clear and how do we establish success? |
| [0004](0004-structured-notes.md) | Why structured notes delivered through tools? |
| [0005](0005-durable-chains.md) | How do allowance and ownership survive interruptions? |
| [0006](0006-user-authority.md) | What does installing Relay authorize? |
| [0007](0007-proof-before-release.md) | What evidence is required before distribution? |
| [0008](0008-apache-2-only.md) | Which license applies to Relay? |
| [0009](0009-recovery-checkpoints.md) | How do partial writes and restarts affect recovery? |
| [0010](0010-terminal-controls.md) | How are terminal actions authorized and separate tasks kept apart? |
| [0011](0011-distribution-candidate.md) | What belongs in the local marketplace candidate and how is it tested? |

The original cctop idea proposed adding CLI commands, parsing transcripts,
launching terminal windows and sharing a project-local note. The standalone
design replaces those proposed changes. Existing cctop behavior and its
decision records remain independent.
