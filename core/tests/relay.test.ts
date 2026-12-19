import { test, expect } from "claude-code/testing"
import { Relay, continuation, type Host } from "../src/relay.ts"

const note = {
  goal: ["CSV input order"], criteria: ["Both suites green"], constraints: ["Keep README", "No deps"],
  corrections: [], decisions: [], completed: ["Regression added"], progress: ["Reproduced"],
  state: ["Only test changed, no writers"], next: ["Remove sort"], remaining: ["Check JSON"],
  failed: [], verification: ["Empty key unexpectedly first"], questions: [],
}

const reading = (tokens: number) => ({ tokens, window: 200000, model: "synthetic" })

function fixture(fault = "") {
  const files = new Map<string, string>()
  const counts = { loads: 0, prompts: 0, reminders: 0 }
  let owner = "A"
  let record = ""
  const host: Host = {
    check: async id => owner === id ? "ok" : "owner-changed",
    record: async state => { record = state },
    save: async (id, text) => {
      if (files.has(id) || fault === "write") throw Error("Conflict")
      files.set(id, text)
      return 1
    },
    verify: async (id, text) => files.get(id) === text,
    async clear() {
      counts.loads++
      expect(record).toContain("clear-intent")
      if (fault === "veto") return
      if (fault !== "unchanged") owner = String.fromCharCode(owner.charCodeAt(0) + 1)
      return owner
    },
    async submit(text, wait) {
      if (!wait) { counts.reminders++; return true }
      expect(record).toContain("replaced-submit-intent")
      expect(text).toBe(continuation)
      counts.prompts++
      return fault !== "drop"
    },
    notice() {},
  }
  const trial = new Relay(host, owner, "fixture", true)
  return { trial, files, counts, record: () => record, host }
}

async function request(t: Relay) {
  if (!t.turn) await t.startTurn("first", false)
  await t.sample(t.turn, 0, reading(10000), true)
  await t.sample(t.turn, 1, reading(14499), true)
  expect(t.phase).toBe("monitoring")
  await t.sample(t.turn, 2, reading(14500), true)
  await t.sample(t.turn, 2, reading(14500), true)
  expect(t.phase).toBe("requested")
}

async function ready(t: Relay, data = note) {
  await request(t)
  expect(await t.prepare("ready", data)).toContain("Ready")
  t.quiet = true
  await t.complete(t.turn, true)
}

test("A to B to C: two saves, two verified replacements, two explicit acknowledgments", async () => {
  const { trial: t, files, counts, record } = fixture()
  for (const id of ["B", "C"]) {
    await ready(t, id === "B" ? note : { ...note, constraints: ["No deps"],
      progress: ["Sort removed"], next: ["Check both formats"] })
    await Promise.all([t.idle(), t.idle()])
    expect(t.owner).toBe(id)
    expect(t.phase).toBe("continuing")
    expect(await t.retrieve()).toBe("No authorized note")
    await t.startTurn("turn-" + id, true)
    await t.sample(t.turn, 0, reading(5000), true)
    expect(await t.accept()).not.toBe("Accepted")
    const body = await t.retrieve()
    expect(body).toContain("Keep README")
    expect(body).toContain(id === "B" ? "Remove sort" : "Sort removed")
    expect(await t.retrieve()).toBe(body)
    expect(await t.accept()).not.toBe("Accepted")
    t.inspectedProject(t.inspectionAttempt)
    expect(await t.accept()).toBe("Accepted")
    expect(await t.accept()).toBe("Accepted")
    await t.sample(t.turn, 1, reading(10000), true)
    expect(t.phase).toBe("monitoring")
    expect(t.limits?.advisory).toBe(14500)
  }
  await t.sample(t.turn, 3, reading(18000), false)
  await t.complete(t.turn, true)
  await t.idle()
  expect(t.remaining).toBe(1)
  expect(files.size).toBe(2)
  expect(counts).toEqual({ loads: 2, prompts: 2, reminders: 2 })
  expect(record().match(/"action":"accepted"/g)).toHaveLength(2)
  expect(record()).not.toContain("CSV input order")
})

for (const fault of ["interruption", "veto", "unchanged", "drop", "tamper", "new-owner"]) {
  test(fault + " stops without replay", async () => {
    const { trial: t, files, counts, host } = fixture(fault)
    await ready(t)
    if (fault === "interruption") t.stop("interrupted")
    if (fault === "tamper") files.set("A", "replaced")
    if (fault === "new-owner") host.check = async () => "owner-changed"
    await t.idle()
    await t.idle()
    expect(t.phase).toBe("recovery")
    expect(t.remaining).toBe(fault === "drop" ? 2 : 3)
    expect(t.owner).toBe(fault === "drop" ? "B" : "A")
    expect(counts.loads).toBe(["veto", "unchanged", "drop"].includes(fault) ? 1 : 0)
    expect(counts.prompts).toBe(fault === "drop" ? 1 : 0)
    expect(files.size).toBe(1)
    expect(await t.accept()).not.toBe("Accepted")
  })
}

test("failed and oversized saves never authorize a clear", async () => {
  const { trial: t, counts } = fixture("write")
  await request(t)
  expect(await t.prepare("ready", { ...note, goal: [] })).toContain("goal")
  expect(await t.prepare("ready", { ...note, state: ["界".repeat(4000)] })).toContain("exceeds")
  await expect(t.prepare("ready", note)).rejects.toThrow("Conflict")
  await t.idle()
  expect(counts.loads).toBe(0)
})

test("a stop during the last ownership check prevents load", async () => {
  const { trial: t, counts, host } = fixture()
  await ready(t)
  host.check = async () => { t.stop("interrupted"); return "ok" }
  await t.idle()
  expect(t.phase).toBe("recovery")
  expect(t.remaining).toBe(3)
  expect(counts.loads).toBe(0)
})

test("repeated readiness freezes one note and a busy stop prevents load", async () => {
  const { trial: t, counts, files } = fixture()
  await request(t)
  await t.prepare("ready", note)
  expect(await t.prepare("ready", note)).toContain("Ready")
  expect(files.size).toBe(1)
  await t.complete(t.turn, true)
  await t.idle()
  expect(t.phase).toBe("recovery")
  expect(counts.loads).toBe(0)
})

test("a successor start before submit resolves is still awaiting acknowledgment", async () => {
  const { trial: t, host, counts } = fixture()
  await ready(t)
  host.submit = async () => { await t.startTurn("second", true); return true }
  await t.idle()
  expect(t.phase).toBe("awaiting")
  await t.idle()
  expect(t.remaining).toBe(2)
  expect(counts.loads).toBe(1)
})

test("high baseline and stale callbacks cannot request a transfer", async () => {
  const { trial: t, counts } = fixture()
  await t.startTurn("A", false)
  await t.sample("other", 0, reading(2000), true)
  await t.sample("A", 0, reading(120000), true)
  await t.sample("A", 1, reading(140000), true)
  expect(counts.reminders).toBe(0)
})

test("permission wait sends one reminder only after the original turn resumes", async () => {
  const { trial: t, counts, host } = fixture()
  host.check = async () => "permission-wait"
  await request(t)
  await t.busy()
  expect(counts.reminders).toBe(0)
  expect(await t.prepare("ready", note)).toBe("No active request")
  host.check = async () => "ok"
  await Promise.all([t.busy(), t.busy()])
  expect(counts).toEqual({ loads: 0, prompts: 0, reminders: 1 })
})

test("stop while waiting for permission cancels the deferred reminder", async () => {
  const { trial: t, counts, host } = fixture()
  host.check = async () => "permission-wait"
  await request(t)
  t.stop("interrupted")
  host.check = async () => "ok"
  await t.busy()
  await t.idle()
  expect(counts).toEqual({ loads: 0, prompts: 0, reminders: 0 })
  expect(t.remaining).toBe(3)
})

test("a successor read can overlap its first answered step", async () => {
  const { trial: t, host, record } = fixture()
  await ready(t)
  await t.idle()
  await t.startTurn("second", true)
  const write = host.record
  let inFlight = false
  host.record = async state => {
    expect(inFlight).toBe(false)
    inFlight = true
    await write(state)
    inFlight = false
  }
  await Promise.all([t.retrieve(), t.sample("second", 0, reading(9450), true)])
  t.inspectedProject(t.inspectionAttempt)
  expect(await t.accept()).toBe("Accepted")
  expect(JSON.parse(record()).events.slice(-3).map((e: {action: string}) => e.action).sort())
    .toEqual(["accepted", "baseline", "read"])
  expect(t.remaining).toBe(2)
})

test("usage arriving while acceptance is saved cannot count verification as progress", async () => {
  const { trial: t, counts } = fixture()
  await ready(t)
  await t.idle()
  await t.startTurn("second", true)
  await t.sample(t.turn, 0, reading(9494), true)
  await t.retrieve()
  t.inspectedProject(t.inspectionAttempt)
  const [accepted] = await Promise.all([t.accept(), t.sample(t.turn, 1, reading(22202), true)])
  expect(accepted).toBe("Accepted")
  expect(t.phase).toBe("monitoring")
  expect(t.limits?.advisory).toBe(26702)
  expect(counts.reminders).toBe(1)
})

test("the fourth request saves one recovery note without another clear or charge", async () => {
  const { trial: t, counts, files, record } = fixture()
  for (const session of ["B", "C", "D"]) {
    await ready(t, { ...note, progress: ["step before " + session] })
    await t.idle()
    await t.startTurn(session, true)
    await t.retrieve()
    t.inspectedProject(t.inspectionAttempt)
    await t.accept()
  }
  expect(t.remaining).toBe(0)
  await request(t)
  expect(await t.prepare("ready", note)).toContain("Recovery note saved")
  expect(await t.prepare("ready", note)).toContain("Recovery note saved")
  expect(t.phase).toBe("monitoring")
  await t.sample("D", 3, reading(165000), true)
  t.quiet = true
  await t.complete("D", true)
  await t.idle()
  expect(files.size).toBe(4)
  expect(counts).toEqual({ loads: 3, prompts: 3, reminders: 4 })
  expect(JSON.parse(record()).automatic).toBe(false)
  expect(t.owner).toBe("D")
  expect(t.remaining).toBe(0)
})

test("simultaneous reads and acknowledgments produce one durable result each", async () => {
  const { trial: t, record } = fixture()
  await ready(t)
  await t.idle()
  await t.startTurn("B", true)
  const [one, two] = await Promise.all([t.retrieve(), t.retrieve()])
  expect(one).toContain("Keep README")
  expect(one).toBe(two)
  t.inspectedProject(t.inspectionAttempt)
  expect(await Promise.all([t.accept(), t.accept()])).toEqual(["Accepted", "Accepted"])
  expect(record().match(/"action":"read"/g)).toHaveLength(1)
  expect(record().match(/"action":"accepted"/g)).toHaveLength(1)
  expect(t.remaining).toBe(2)
})

test("a changed preparation invalidates readiness and preserves the original note", async () => {
  const { trial: t, counts, files } = fixture()
  await request(t)
  await t.prepare("ready", note)
  await t.prepare("ready", { ...note, next: ["Different action"] })
  t.quiet = true
  await t.complete(t.turn, true)
  await t.idle()
  expect(t.phase).toBe("recovery")
  expect(files.get("A")).toContain("Remove sort")
  expect(counts.loads).toBe(0)
})

test("a blocked decision following a ready save cancels the pending clear", async () => {
  const { trial: t, counts } = fixture()
  await request(t)
  await t.prepare("ready", note)
  expect(await t.prepare("blocked", undefined)).toBe("Stopped")
  t.quiet = true
  await t.complete(t.turn, true)
  await t.idle()
  expect(counts.loads).toBe(0)
  expect(t.remaining).toBe(3)
})

test("a Read begun before retrieval cannot serve as successor verification", async () => {
  const { trial: t } = fixture()
  await ready(t)
  await t.idle()
  await t.startTurn("second", true)
  const tooEarly = t.inspectionAttempt
  await t.retrieve()
  t.inspectedProject(tooEarly)
  expect(await t.accept()).not.toBe("Accepted")
  t.inspectedProject(t.inspectionAttempt)
  expect(await t.accept()).toBe("Accepted")
})
