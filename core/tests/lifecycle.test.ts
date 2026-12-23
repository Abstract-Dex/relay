import { expect, mock, test, type Engine } from "claude-code/testing"
import type { On, PromptOrigin, SessionState } from "claude-code"
import { initial } from "../src/state.ts"

async function simulation($: Engine, on: On, review?: string, root = "/private/tmp/relay-phase1.abcdefgh", version = "2.1.353") {
  const cwd = root + "/fixture"
  const owner = "aaaaaaaa-0000-4000-8000-000000000000"
  const files = new Map<string, { text: string, version: number }>()
  let state = ""
  const notices: string[] = []
  let status: SessionState = { status: review ? "idle" : "busy" }
  let questions = 0
  if (review) {
    state = JSON.stringify({ ...initial(owner), version: 2, chainId: owner, cwd,
      createdAt: 1, calibrated: true, cycle: { step: -1 },
      events: [{ ms: 0, phase: "monitoring", action: "armed", owner, turn: "", edits: 0, attempt: 0, remaining: 3 }] })
    files.set(root + "/data/chains/" + owner + "/state.json", { text: state, version: 1 })
    on("agent.list", () => ({ value: [] }))
    on("agent.limits", () => ({ value: { concurrent: 1, depth: 1, isBackgroundEnabled: false } }))
    on("tool.call", { tool: "AskUserQuestion" }, () => {
      questions++
      return { result: { answers: { "After checking the session and stopping other writers, resume Relay on your next prompt?": review } } }
    })
  }

  on("session.start", () => ({ cwd }))
  on("session.version", () => ({ value: { version } }))
  on("command.register", (_, e) => ({ value: { command: e.name } }))
  on("tool.register", (_, e) => ({ value: { tool: "mcp__relay__" + e.name } }))
  on("turn.start", (_, e) => ({ turnId: e.turnId }))
  on("turn.complete", () => ({ text: "" }))
  on("session.state", (_, e) => ({ status: e.status }))
  on("session.stop", (_, e) => ({ isTurnRunning: e.isTurnRunning }))
  on("ui.toast", (_, e) => { notices.push(JSON.stringify(e)); return { value: undefined } })
  mock.env(on, { RELAY_CHAIN_ID: owner, RELAY_PRIVATE_CHAIN: owner, RELAY_CSV_CALIBRATION: "1", RELAY_REVIEW: review ? "1" : "0" })
  on("session.id", () => ({ value: owner }))
  on("session.cwd", () => ({ value: cwd }))
  on("session.info", () => ({ value: { transcriptPath: "FOREIGN_ACCOUNT", state: status } }))
  on("session.usage", () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on("fs.list", () => ({ value: review ? [{ name: "state.json", kind: "file", size: state.length, mtimeMs: 1, isLink: false }] : [] }))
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
    if (e.path.endsWith("/state.json")) state = e.text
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
  if (!review) await $.prompt.submit({ text: "UNRELATED_MARKER", wait: false, origin: { kind: "composer" } })
  let turnId = ""
  async function step(index: number, agentId?: string) {
    const stream = $.turn.step({ turnId, agentId, index, model: "synthetic", messageCount: 1 })
    for await (const _ of stream) { /* drain */ }
  }
  return {
    command: (args: string, origin: PromptOrigin = { kind: "composer" }) => $.command.run({
      command: "handoff", args, origin, presentation: { isFullscreen: false, columns: 80 },
    }),
    questions,
    snapshot: () => state,
    output: () => notices.join(" ") + [...files.values()].map(f => f.text).join(" "),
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

test("2.1.357 arms in a private macOS fixture and samples only the main turn", async ($, on) => {
  const sim = await simulation($, on, undefined, undefined, "2.1.357")
  await sim.start("A")
  await sim.step(1, "subagent")
  expect(sim.events().map(e => e.action)).toEqual(["armed", "turn", "baseline"])
  expect((await sim.command("status")).text).toContain("3 remaining")
})

test("a verified private Linux fixture can arm with the same defaults", async ($, on) => {
  const sim = await simulation($, on, undefined, "/tmp/relay-phase1.abcdefgh")
  expect(sim.events()).toMatchObject([{ action: "armed", remaining: 3 }])
})

test("a lookalike fixture outside a temporary root stays inert", async ($, on) => {
  const cwd = "/work/tmp/relay-phase1.abcdefgh/fixture"
  const id = "aaaaaaaa-0000-4000-8000-000000000000"
  mock.env(on, { RELAY_CHAIN_ID: id, RELAY_PRIVATE_CHAIN: id })
  on("session.start", () => ({ cwd }))
  let registrations = 0
  on("command.register", (_, e) => { registrations++; return { value: { command: e.name } } })
  await $.session.start({ cwd, surface: "terminal", isInteractive: true })
  expect(registrations).toBe(0)
})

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
  expect(sim.events().map(e => e.action)).toEqual(["armed", "turn", "baseline", "request", "permission-wait"])
  await sim.setStatus({ status: "busy" })
  await sim.step(2)
  // Delivery still fails closed because the kit has no real active turn.
  expect(sim.events().at(-1)?.action).toBe("reminder-dropped")
})

test("native hooks ignore subagents, reject a stale reminder and stop", async ($, on) => {
  const sim = await simulation($, on)
  await sim.start("A")
  await sim.step(1, "subagent")
  expect(sim.events().map(e => e.action)).toEqual(["armed", "turn", "baseline"])
  expect((await sim.tool("status", {}, "subagent")).deny).toBeDefined()
  expect((await sim.tool("status")).result).toContain("2000")
  await sim.step(1)
  // The test kit has no running terminal turn to stamp on the queued reminder.
  await sim.step(1)
  expect(sim.events().map(e => e.action)).toEqual(["armed", "turn", "baseline", "request", "reminder-dropped"])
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

test("main compaction alone expires usage and no unrelated marker reaches storage or notices", async ($, on) => {
  on("session.compact", () => ({ messages: [{toolUses: [], role: "user", text: "FOREIGN_SUMMARY"}] }))
  on("tool.call", { tool: "Read" }, () => ({ result: "FOREIGN_RESULT" }))
  const sim = await simulation($, on)
  await sim.start("A")
  await $.tool.call({ tool: "Read", file_path: "FOREIGN_PATH" })
  const input = { messages: [{toolUses: [], role: "user" as const, text: "FOREIGN_BODY"}], instructions: "FOREIGN_INSTRUCTION" }
  await $.session.compact({ ...input, trigger: "precompute" })
  await $.session.compact({ ...input, trigger: "auto", agentId: "FOREIGN_AGENT" })
  expect((await sim.tool("status")).result).toContain("2000")
  await $.session.compact({ ...input, trigger: "auto" })
  expect((await sim.tool("status")).result).toContain('"usage":null')
  expect(sim.events().at(-1)?.action).toBe("compacted")
  await sim.step(1)
  expect(sim.events().at(-1)?.action).toBe("baseline")
  expect(sim.output()).not.toContain("FOREIGN_")
  expect(sim.output()).not.toContain("UNRELATED_MARKER")
})

for (const nested of [false, true]) {
  test("manual compact expires the request once, nested hook " + nested, async ($, on) => {
    const messages = [{ role: "user" as const, text: "FOREIGN_BODY", toolUses: [] }]
    on("session.compact", () => ({ messages }))
    on("command.run", async () => {
      if (nested) await $.session.compact({ trigger: "manual", messages })
      return { text: "FOREIGN_RESULT" }
    })
    const sim = await simulation($, on)
    await sim.start("A")
    await sim.setStatus({ status: "waiting", waitingFor: "permission prompt" })
    await sim.step(1)
    expect(sim.events().at(-1)?.action).toBe("permission-wait")
    await $.command.run({ command: "compact", args: "FOREIGN_INSTRUCTIONS",
      origin: { kind: "composer" }, presentation: { isFullscreen: false, columns: 80 } })
    await sim.setStatus({ status: "busy" })
    expect(sim.events().map(e => e.action)).toEqual(["armed", "turn", "baseline", "request", "permission-wait", "compacted"])
    expect(sim.events().at(-1)).toMatchObject({ phase: "monitoring", remaining: 3 })
    await sim.step(2)
    expect(sim.events().at(-1)?.action).toBe("baseline")
    expect(sim.output()).not.toContain("FOREIGN_")
  })
}

test("missing private storage confirmation leaves the plugin inert", async ($, on) => {
  const owner = "aaaaaaaa-0000-4000-8000-000000000000"
  const cwd = "/private/tmp/relay-phase1.abcdefgh/fixture"
  let notices = 0
  mock.env(on, { RELAY_CHAIN_ID: owner })
  on("session.id", () => ({ value: owner }))
  on("session.start", () => ({ cwd }))
  on("ui.toast", () => { notices++; return { value: undefined } })
  await $.session.start({ cwd, surface: "terminal", isInteractive: true })
  expect(notices).toBe(1)
})

for (const answer of ["Stay paused", "Other text", "Monitor my next prompt"]) {
  test("review on restart needs the exact human choice — " + answer, async ($, on) => {
    const sim = await simulation($, on, answer)
    expect(sim.questions).toBe(1)
    expect(sim.events().map(e => e.action)).toEqual(answer === "Monitor my next prompt"
      ? ["armed", "resumed"] : ["armed"])
  })
}

test("only a local composer can change the allowance or settings", async ($, on) => {
  const sim = await simulation($, on)
  const before = sim.snapshot()
  const origins: PromptOrigin[] = [{ kind: "plugin", name: "relay", asUser: true },
    { kind: "sdk" }, { kind: "bridge" }, { kind: "unclassified" }]
  for (const origin of origins) {
    for (const action of ["off", "extend", "retry", "new", "cleanup", "cancel", ""]) {
      expect((await sim.command(action, origin)).text).toContain("Type /handoff")
    }
  }
  expect(sim.snapshot()).toBe(before)
  const status = await sim.command("status")
  expect(status.text).toContain("3 remaining")
  expect(status.text).toContain("unavailable")
  expect(status.isTextDisplayOnly).toBe(true)
  expect(sim.snapshot()).toBe(before)
  expect((await sim.command("off")).text).toContain("Automatic off")
  expect((await sim.command("extend")).text).toContain("6 remaining")
  expect((await sim.command("on")).text).toContain("Automatic on")
})

test("native defaults are read from the plugin manifest and scope", {
  options: { automatic: false, advisoryPercent: 42, allowance: 7, indicator: true },
}, async ($, on) => {
  let count = 0
  on("ui.status", () => { count++; return { value: undefined } })
  const sim = await simulation($, on)
  const status = (await sim.command("status")).text
  expect(status).toContain("Automatic off")
  expect(status).toContain("7 remaining")
  expect(status).toContain("42%")
  expect(count).toBe(1)
  await sim.start("A")
  await sim.step(1)
  expect(sim.events().at(-1)?.action).toBe("baseline")
})

for (const version of ["2.1.357", "2.0.0", "2.1.356", "2.1.358", "2.1.357-beta.1"]) {
  const invalidConfig = version === "2.1.357"
  test(invalidConfig ? "invalid limits explain the settings failure" : "unverified build stays disabled: " + version, {
    options: { allowance: invalidConfig ? 0 : 3 },
  }, async ($, on) => {
    const owner = "aaaaaaaa-0000-4000-8000-000000000000"
    const cwd = "/private/tmp/relay-phase1.abcdefgh/fixture"
    const notices: string[] = []
    mock.env(on, { RELAY_CHAIN_ID: owner, RELAY_PRIVATE_CHAIN: owner })
    on("session.id", () => ({ value: owner }))
    on("session.start", () => ({ cwd }))
    on("session.version", () => ({ value: { version } }))
    on("ui.toast", (_, e) => { notices.push(JSON.stringify(e)); return { value: undefined } })
    let registrations = 0
    on("command.register", (_, e) => { registrations++; return { value: { command: e.name } } })
    await $.session.start({ cwd, surface: "terminal", isInteractive: true })
    expect(notices.join(" ")).toContain(invalidConfig ? "plugin settings" : "2.1.353 or 2.1.357")
    expect(registrations).toBe(0)
  })
}
