# Glossary

A [handoff](docs/handoff-protocol.md) connects two sessions. A chain
groups all the sessions that work on one task.

| Term | Meaning |
| --- | --- |
| **Mod** | The TypeScript component that runs inside Claude Code. It measures context, enforces the protocol, saves records and switches conversations. |
| **Skill** | Instructions teaching the agent how to judge readiness, summarize work and verify a predecessor's claims. |
| **Session** | A Claude Code conversation identified by its session ID. Several sessions can occupy the same terminal over time. |
| **Main agent** | The agent handling the user's conversation. Only this agent participates in a handoff. |
| **Subagent** | A helper with its own context. It cannot initiate or accept the main agent's handoff. |
| **Turn** | Work following one prompt through the final answer, interruption, refusal or error. A turn may contain many model requests. |
| **Context in use** | Input tokens of the last main-agent model response, including uncached input, cache reads and cache writes. |
| **Context window** | The full model capacity reported by Claude Code. The auto-compact window can be smaller. |
| **Context %** | Context in use divided by the context window, expressed as a percentage. |
| **Compaction** | Claude Code summarizing history within a session. |
| **Handoff** | Moving unfinished work to a fresh session in the same terminal using a handoff note. |
| **Chain** | A sequence of sessions continuing the same task. One session is current. The chain keeps its identity across restarts. |
| **Allowance** | Number of automatic handoffs still authorized in the chain. Only the user can grant more. |
| **Attempt** | One request to hand off, identified independently of the session. It may stop before a successor exists. |
| **Predecessor** | The session preparing to pass on work. |
| **Successor** | The fresh session created by a confirmed handoff transition. |
| **Handoff note** | The latest consolidated record of intent, working state and next steps, authored by the agent and saved by the Mod. |
| **Readiness** | Successful preparation of a valid, durable note for the current attempt and turn. Further checks still precede the clear. |
| **Acknowledgment** | The successor explicitly confirming that it retrieved the note, checked the work and can continue. |
| **Baseline** | First valid main-agent context measurement in the successor. Used to detect sessions that start crowded. |
| **Recovery** | An explicit user decision about how to proceed after a failed or uncertain transition. |
