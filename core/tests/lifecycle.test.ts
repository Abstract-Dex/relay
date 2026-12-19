import { expect, mock, test, type Engine } from "claude-code/testing"
import type { On, SessionState } from "claude-code"

async function simulation($: Engine, on: On) {
  const cwd = "/private/tmp/relay-phase1.abcdefgh/fixture"
  const owner = "aaaaaaaa-0000-4000-8000-000000000000"
  const files = new Map<string, { text: string, version: number }>()
  let state = ""
  let status: SessionState = { status: "busy" }

  on("session.start", () => ({ cwd }))
  on("tool.register", (_, e) => ({ value: { tool: "mcp__relay__" + e.name } }))
  on("turn.start", (_, e) => ({ turnId: e.turnId }))
  on("turn.complete", () => ({ text: "" }))
  on("session.state", (_, e) => ({ status: e.status }))
  on("session.stop", (_, e) => ({ isTurnRunning: e.isTurnRunning }))
  on("ui.toast", () => ({ value: undefined }))
  mock.env(on, { RELAY_CHAIN_ID: owner, RELAY_CSV_CALIBRATION: "1" })
  on("session.id", () => ({ value: owner }))
  on("session.cwd", () => ({ value: cwd }))
  on("session.info", () => ({ value: { transcriptPath: "", state: status } }))
  on("session.usage", () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on("fs.stat", (_, e) => {
    const file = files.get(e.path)
    return { value: { realPath: e.path, isLink: false, kind: file ? "file" : "dir",
      size: new TextEncoder().encode(file?.text ?? "").length, version: file?.version, mtimeMs: 1 } }
  })
  on("fs.read", (_, e) => ({ value: files.get(e.path)?.text ?? "" }))
  on("fs.write", (_, e) => {
    const version = files.get(e.path)?.version ?? 0
    if (version !== e.ifVersion)
      return { value: { isSet: false, version } }
    files.set(e.path, { text: e.text, version: version + 1 })
    state = e.text
    return { value: { isSet: true, version: version + 1 } }
  })
  on("turn.step", async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: "", toolUses: [],
      stopReason: "tool_use", usage: { model: "synthetic", input_tokens: 1000,
        cache_read_input_tokens: e.index ? 4500 : 0, cache_creation_input_tokens: 1000, output_tokens: 1 } }
  })
  on("prompt.submit", (_, e) => ({ text: e.text, origin: e.origin }))
  await $.session.start({ cwd, surface: "terminal", isInteractive: true })
  expect(state).toContain("armed")
  await $.prompt.submit({ text: "UNRELATED_MARKER", wait: false, origin: { kind: "composer" } })
  let turnId = ""
  async function step(index: number, agentId?: string) {
    const stream = $.turn.step({ turnId, agentId, index, model: "synthetic", messageCount: 1 })
    for await (const _ of stream) { /* drain */ }
  }
  return {
    snapshot: () => state,
    async setStatus(next: SessionState) {
      status = next
      await $.session.state(next)
    },
    events: () => JSON.parse(state).events as { action: string, remaining: number, phase: string }[],
    async start(id: string) {
      turnId = id
      await $.turn.start({ turnId, text: "UNRELATED_MARKER" })
      await step(0)
    },
    step,
    tool: (name: string, input = {}, agentId?: string) =>
      $.tool.run({ tool: `mcp__relay__handoff_${name}`, tool_use_id: "call", ...input, agentId }),
  }
}

test("unexpected input stops with origin metadata only", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await $.prompt.submit({ origin: { kind: "plugin", name: "PRIVATE_PLUGIN" },
    text: "PRIVATE_BODY", turnId: "A", wait: false, isMeta: true })
  await sim.step(1)
  expect(sim.events().at(-1)).toMatchObject({
    phase: "recovery", action: "new-input", remaining: 3,
  })
  expect(sim.snapshot()).not.toContain("PRIVATE_")
  expect(sim.snapshot()).not.toContain("UNRELATED_MARKER")
})

test("a hidden same-turn task notification during monitoring does not cancel work", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await $.prompt.submit({ origin: { kind: "task-notification" },
    text: "UNRELATED_MARKER", turnId: "A", wait: false, isMeta: true })
  await sim.step(1)
  expect(sim.events().map(e => e.action)).toContain("request")
  expect(sim.snapshot()).not.toContain("UNRELATED_MARKER")
})

test("even a hidden same-turn task notification stops a pending request", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await sim.setStatus({ status: "waiting", waitingFor: "permission prompt" })
  await sim.step(1)
  await $.prompt.submit({ origin: { kind: "task-notification" },
    text: "UNRELATED_MARKER", turnId: "A", wait: false, isMeta: true })
  await sim.setStatus({ status: "busy" })
  expect(sim.events().at(-1)?.action).toBe("new-input")
})

test("composer input still stops monitoring", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await $.prompt.submit({ origin: { kind: "composer" }, text: "UNRELATED_MARKER", turnId: "A", wait: false })
  await sim.step(1)
  expect(sim.events().at(-1)?.action).toBe("new-input")
})

test("a permission dialog at the crossing defers the advisory until the same turn resumes", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await sim.setStatus({ status: "waiting", waitingFor: "permission prompt" })
  await sim.step(1)
  expect(sim.events().map(e => e.action)).toEqual(["armed", "baseline", "request", "permission-wait"])
  await sim.setStatus({ status: "busy" })
  await sim.step(2)
  // Delivery still fails closed because the kit has no real active turn.
  expect(sim.events().at(-1)?.action).toBe("reminder-dropped")
})

test("native hooks ignore subagents, reject a stale reminder and stop", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await sim.step(1, "subagent")
  expect(sim.events().map(e => e.action)).toEqual(["armed", "baseline"])
  expect((await sim.tool("status", {}, "subagent")).deny).toBeDefined()
  expect((await sim.tool("status")).result).toContain("2000")
  await sim.step(1)
  // The test kit has no running terminal turn to stamp on the queued reminder.
  await sim.step(1)
  expect(sim.events().map(e => e.action)).toEqual(["armed", "baseline", "request", "reminder-dropped"])
})

test("denied prepare never reaches readiness", async ($, on) => {
  const tool = "mcp__relay__handoff_prepare"
  on("tool.check", { tool }, () => ({ decision: "deny", reason: "synthetic refusal" }))
  const sim = await simulation($, on)
  await sim.start("A")
  const result = await $.tool.call({ tool, decision: "ready" })
  expect(result.deny ?? result.text).toContain("synthetic refusal")
  expect(sim.events().at(-1)?.action).toBe("baseline")
})

test("the host asking about a Relay tool cannot produce an acknowledgment", async ($, on) => {
  const tool = "mcp__relay__handoff_accept"
  on("tool.check", { tool }, () => ({ decision: "ask", reason: "synthetic dialog" }))
  const sim = await simulation($, on)
  await sim.start("A")
  const result = await $.tool.call({ tool })
  expect(result.deny ?? result.text).toContain("denied")
  expect(sim.events().at(-1)?.action).toBe("baseline")
})
