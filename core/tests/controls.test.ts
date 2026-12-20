import { expect, test } from "claude-code/testing"
import { defaults, settings } from "../src/settings.ts"
import { thresholds, measure } from "../src/monitor.ts"
import { metrics, report } from "../src/report.ts"
import { chains } from "../src/chains.ts"
import { initial } from "../src/state.ts"
import { Relay, type Host } from "../src/relay.ts"
import type { Entry } from "../src/recovery.ts"
import { disk } from "./disk.ts"

const A = "aaaaaaaa-0000-4000-8000-000000000000"
const B = "bbbbbbbb-0000-4000-8000-000000000000"
const cwd = "/synthetic"
const note = {
  goal: ["Export"], criteria: ["Tests pass"], constraints: ["Keep user edits"],
  corrections: [], decisions: [], completed: ["Repro"], progress: ["New failure"],
  state: ["Only tests changed"], next: ["Fix"], remaining: ["Verify"],
  failed: [], verification: ["Test red"], questions: [],
}

test("configuration validates each boundary and preserves explicit false", () => {
  expect(settings({})).toEqual(defaults)
  const invalid: Parameters<typeof settings>[0][] = [{ allowance: 0 }, { allowance: 2.5 }, { automatic: "false" }, { timeoutMinutes: 0 },
      { timeoutMinutes: 99999999 }, { urgentTokens: -1 }, { advisoryPercent: 0 }, { urgentPercent: 101 },
      { advisoryPercent: 81 }, { advisoryTokens: 250001 }, { indicator: 1 }, { extra: true }]
  for (const config of invalid)
    expect(() => settings(config)).toThrow()
  const config = settings({ automatic: false, advisoryPercent: 35, urgentPercent: 35, urgentTokens: 200000 })
  expect(config.automatic).toBe(false)
  expect(thresholds(200000, undefined, config)).toEqual({ advisory: 70000, urgent: 70000 })
  expect(measure({ step: 1, baseline: 100 }, 2, { tokens: 70000, window: 200000, model: "mock" },
    false, false, false, true, config).level).toBe("urgent")
})

test("local report counts preparation to acceptance and preserves negative reductions and missing values", () => {
  const event = (action: string, ms: number, tokens?: number): Entry => ({
    action, ms, attempt: 1, remaining: 1, edits: 0, owner: B, turn: "", phase: "monitoring",
    mode: "automatic", bytes: 80, reading: tokens ? { tokens, window: 200000, model: "mock" } : undefined,
  })
  const log = [event("saved", 5), event("clear-intent", 6, 100), event("accepted", 50)]
  expect(metrics(log)[0]!.reduction).toBeUndefined()
  expect(report(initial(B), log, undefined, defaults)).toContain("Reduction unavailable")
  log.push(event("fresh", 55, 130))
  expect(metrics(log)[0]).toMatchObject({ previous: 100, fresh: 130, ms: 45, bytes: 80, reduction: -30 })
  expect(report(initial(B), log, undefined, defaults)).not.toContain(B)
})

async function trial(allowance = 2) {
  const { fs, files } = disk()
  const dir = chains({ fs }, "/private/synthetic", A, cwd)
  let owner = A
  let delay = 0
  const host: Host = {
    ...dir.base, check: async id => id === owner ? "ok" : "owner-changed",
    submit: async () => true, clear: async () => owner = B, notice() {},
    after(ms) { delay = ms; return { cancel() {} } },
  }
  const config = settings({ allowance, automatic: false, timeoutMinutes: 2 })
  const r = new Relay(host, A, cwd, false, config)
  await r.commit("armed")
  const restore = async () => {
    const item = (await dir.select(owner))!
    return Relay.resume({ ...host, ...item.files }, item.saved, owner, item.files.restoreNote)
  }
  return { r, dir, host, files, restore, delay: () => delay, switchTo: (id: string) => { owner = id } }
}

test("on, off and configured extensions replay without refilling on restart", async () => {
  const { r, restore } = await trial()
  expect(r.remaining).toBe(2)
  expect(await r.control("on")).toBe(true)
  expect(await r.control("on")).toBe(false)
  await r.control("extend")
  await r.control("off")
  const reopened = await restore()
  expect(reopened.remaining).toBe(4)
  expect(JSON.parse(reopened.status()).automatic).toBe(false)
  await reopened.control("extend")
  expect((await restore()).remaining).toBe(7)
})

test("manual below threshold works with automation disabled, persists and costs nothing", async () => {
  const { r, restore, delay } = await trial()
  await r.startTurn("work", false)
  await r.manual()
  await r.sample("work", 0, { tokens: 1500, window: 200000, model: "mock" }, true)
  await r.prepare("ready", note)
  r.quiet = true
  await r.complete("work", true)
  await r.idle()
  expect(delay()).toBe(120000)
  const resumed = await restore()
  expect(resumed.owner).toBe(B)
  expect(resumed.remaining).toBe(2)
  expect(resumed.expectsHumanContinuation).toBe(true)
  expect(JSON.parse(resumed.status()).automatic).toBe(false)
})

test("new chain retires only a quiet owner and cleanup removes just the previewed retired files", async () => {
  const { r, dir, host, files } = await trial()
  await r.startTurn("active", false)
  expect(await r.control("retire")).toBe(false)
  await r.complete("active", true)
  const next = await dir.separate(A, dir.base, () => r.control("retire"))
  const fresh = new Relay({ ...host, ...next }, A, cwd, false, defaults, next.chainId)
  await fresh.commit("armed")
  expect((await dir.select(A))?.saved.remaining).toBe(3)
  expect((await dir.select(A))?.saved.chainId).toBe(next.chainId)
  const items = await dir.preview(next)
  expect(items.length).toBe(1)
  expect(items[0]!.id).toBe(A)
  const before = files.size
  await items[0]!.remove()
  expect(files.size).toBe(before - 2)
  expect(await next.current()).toBe(true)
  expect((await dir.preview(next)).length).toBe(0)
  await expect(items[0]!.remove()).rejects.toThrow()
})

test("a change after cleanup preview prevents removal", async () => {
  const { r, dir, host, files } = await trial()
  const next = await dir.separate(A, dir.base, () => r.control("retire"))
  await new Relay({ ...host, ...next }, A, cwd, false, defaults, next.chainId).commit("armed")
  const items = await dir.preview(next)
  const before = files.size
  files.get(dir.base.directory + "/state.json")!.version++
  await expect(items[0]!.remove()).rejects.toThrow()
  expect(files.size).toBe(before)
})

test("manual preparation at zero still clears once and records no charge", async () => {
  const { r, dir, host, switchTo } = await trial(1)
  await r.control("on")
  await r.startTurn("auto", false)
  await r.sample("auto", 0, { tokens: 10000, window: 200000, model: "mock" }, true)
  await r.sample("auto", 1, { tokens: 121000, window: 200000, model: "mock" }, true)
  await r.prepare("ready", note)
  r.quiet = true
  await r.complete("auto", true)
  await r.idle()
  await r.startTurn("verify", true)
  await r.retrieve()
  r.inspectedProject(r.inspectionAttempt)
  await r.accept()
  await r.complete("verify", true)
  expect(r.remaining).toBe(0)
  await r.startTurn("manual", false)
  await r.manual()
  await r.sample("manual", 0, { tokens: 10000, window: 200000, model: "mock" }, true)
  expect(await r.prepare("ready", { ...note, progress: ["Second failure"] })).toContain("Ready")
  r.quiet = true
  await r.complete("manual", true)
  const C = "cccccccc-0000-4000-8000-000000000000"
  host.clear = async () => { switchTo(C); return C }
  await r.idle()
  const { saved } = await dir.retained(A)
  expect(saved.remaining).toBe(0)
  expect(saved.lineage).toEqual([A, B, C])
  expect(saved.attempt?.charged).toBe(false)
})

test("changed note after preview protects both checkpoints and the replacement", async () => {
  const { r, dir, host, files } = await trial()
  await r.startTurn("first", false)
  await r.manual()
  await r.prepare("ready", note)
  r.stop("cancelled")
  await r.flush()
  const pending = (await dir.retained(A)).saved
  await Relay.configurePaused(host, pending, defaults, "extend")
  const saved = (await dir.retained(A)).saved
  expect(saved.phase).toBe("recovery")
  expect(saved.remaining).toBe(5)
  const resumed = await Relay.resume(host, saved, A, dir.base.restoreNote)
  const next = await dir.separate(A, dir.base, () => resumed.control("retire"))
  await new Relay({ ...host, ...next }, A, cwd, false, defaults, next.chainId).commit("armed")
  const [item] = await dir.preview(next)
  expect(item!.notes).toBe(1)
  const before = files.size
  files.get(dir.base.notePath(A))!.version++
  await expect(item!.remove()).rejects.toThrow()
  expect(files.size).toBe(before)
  expect(await next.current()).toBe(true)
})

test("a separate task in an older session preserves the successor and its note", async () => {
  const { r, dir, host, files } = await trial()
  await r.startTurn("prepare", false)
  await r.manual()
  await r.prepare("ready", note)
  r.quiet = true
  await r.complete("prepare", true)
  await r.idle()
  await r.startTurn("receive", true)
  await r.retrieve()
  r.inspectedProject(r.inspectionAttempt)
  await r.accept()
  await r.complete("receive", true)
  const previous = (await dir.select(A))!
  expect(previous.saved.owner).toBe(B)
  const next = await dir.separate(A, previous.files)
  await new Relay({ ...host, ...next }, A, cwd, false, defaults, next.chainId).commit("armed")
  expect((await dir.select(A))!.saved.chainId).toBe(next.chainId)
  expect((await dir.select(B))!.saved).toEqual(previous.saved)
  expect(await dir.preview(next)).toEqual([])
  expect(files.has(dir.base.notePath(A))).toBe(true)
  await expect(dir.separate(A, previous.files)).rejects.toThrow()
})

test("a missing new checkpoint or an orphaned note never initializes a blank chain", async () => {
  const { r, dir } = await trial()
  await dir.separate(A, dir.base, () => r.control("retire"))
  await expect(dir.select(A)).rejects.toThrow()
  const orphan = disk()
  const empty = chains(orphan, "/private/synthetic", A, cwd)
  orphan.files.set(empty.base.directory + "/notes/" + B + "." + A + ".md", { text: "private", version: 1 })
  await expect(empty.select(A)).rejects.toThrow()
})
