import { expect, test } from "claude-code/testing"
import { matchesContext, measure, thresholds, type Cycle } from "../src/monitor.ts"
import { Relay, type Host } from "../src/relay.ts"

const reading = (tokens: number, window = 200000) => ({ tokens, window, model: "test" })
const start: Cycle = { step: 0, baseline: 1000 }

test("the idle window must still match the last main step before a clear", () => {
  const step = reading(25000)
  expect(matchesContext(step, step)).toBe(true)
  expect(matchesContext(step, undefined)).toBe(false)
  expect(matchesContext(step, { window: step.window })).toBe(false)
  expect(matchesContext(undefined, step)).toBe(false)
  expect(matchesContext(step, reading(24999))).toBe(false)
  expect(matchesContext(step, reading(25000, 1000000))).toBe(false)
})

function step(c: Cycle, tokens: number, window?: number) {
  return measure(c, c.step + 1, reading(tokens, window), false, false, false, true)
}

for (const [window, advisory, urgent] of [[200000, 120000, 160000],
    [1000000, 200000, 250000], [200001, 120001, 160001]] as const) {
  test("inclusive unrounded percentage and ceiling crossings for " + window, () => {
    expect(thresholds(window)).toEqual({ advisory, urgent })
    expect(step(start, advisory - 1, window).level).toBeUndefined()
    for (const delta of [0, 1]) {
      expect(step(start, advisory + delta, window).level).toBe("advisory")
      expect(step(start, urgent + delta, window).level).toBe("urgent")
    }
    expect(step(start, urgent - 1, window).level).toBe("advisory")
  })
}

test("invalid and missing samples expire usage and displace older callbacks", () => {
  for (const r of [undefined, reading(NaN), reading(0), reading(-1), reading(1.5),
      reading(1, 0), reading(500, 499), reading(999, Infinity)]) {
    const { cycle, level } = measure({ ...start, reading: reading(1200) }, 3, r, false, false, false, true)
    expect(cycle.reading).toBeUndefined()
    expect(level).toBeUndefined()
    expect(measure(cycle, 2, reading(170000), false, false, false, true).cycle).toBe(cycle)
  }
})

test("successors require growth after acceptance and suspend on a crowded baseline", () => {
  expect(measure(start, 1, reading(150000), true, false, false, true).level).toBeUndefined()
  const crowded = measure(start, 1, reading(120000), true, true, false, true).cycle
  expect(crowded.suspended).toBe(true)
  expect(measure(crowded, 2, reading(170000), true, true, false, true).level).toBeUndefined()
  expect(measure(start, 1, reading(160000), false, false, false, false).level).toBeUndefined()
})

function monitor() {
  const sent: string[] = []
  const host: Host = {
    record: async () => {}, check: async () => "ok", notice() {},
    submit: async text => { sent.push(text); return true },
    save: async () => { throw Error("unexpected save") },
    verify: async () => false, clear: async () => { throw Error("unexpected clear") },
  }
  const t = new Relay(host, "A", "fixture")
  let n = 0
  const sample = (tokens: number) => t.sample(t.turn, n++, reading(tokens), true)
  return { t, sent, sample }
}

test("urgent jump sends once, stale and duplicate steps stay silent until a meaningful drop", async () => {
  const { t, sent, sample } = monitor()
  await t.startTurn("one", false)
  await sample(1000)
  await sample(160000)
  await sample(160001)
  await t.sample("one", 2, reading(5000), true)
  await t.sample("one", 4, undefined, true)
  await sample(5000)
  expect(t.status()).toContain('"usage":null')
  await sample(159999)
  await sample(160000)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain("urgent")
  await t.complete("one", true)
  await t.startTurn("two", false)
  await t.complete("one", false)
  await sample(117999)
  await sample(120000)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toContain("advisory")
})

test("finishing still allows urgent reassessment and repeated decisions cost nothing", async () => {
  const { t, sent, sample } = monitor()
  await t.startTurn("one", false)
  await sample(1000)
  await sample(120000)
  const response = await t.prepare("finishing", undefined)
  expect(await t.prepare("finishing", undefined)).toBe(response)
  await sample(159999)
  expect(sent).toHaveLength(1)
  await sample(160000)
  await t.prepare("blocked", undefined)
  await sample(180000)
  await t.complete("one", true)
  await t.idle()
  expect(sent).toHaveLength(2)
  expect(t.remaining).toBe(3)
})

test("defer requires fresh work and reopens a new attempt", async () => {
  const { t, sent, sample } = monitor()
  await t.startTurn("one", false)
  await sample(1000)
  await sample(120000)
  await t.prepare("defer", undefined)
  await sample(120999)
  expect(sent).toHaveLength(1)
  await sample(121000)
  expect(sent).toHaveLength(2)
  expect(t.attempt).toBe(2)
  await sample(160000)
  expect(t.attempt).toBe(2)
  expect(sent).toHaveLength(3)
  expect(sent[2]).toContain("urgent")
})
