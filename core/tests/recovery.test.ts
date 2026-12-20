import { expect, test } from "claude-code/testing"
import { Relay, type Host } from "../src/relay.ts"
import { storage } from "../src/storage.ts"
import { recoverRecord } from "../src/recovery.ts"
import { review, initial, transition } from "../src/state.ts"
import { disk } from "./disk.ts"

const A = "aaaaaaaa-0000-4000-8000-000000000000"
const B = "bbbbbbbb-0000-4000-8000-000000000000"
const root = "/private/synthetic"
const cwd = "/synthetic"
const note = {
  goal: ["INTENTIONAL_NOTE"], constraints: ["Keep user changes"], criteria: ["Tests green"],
  decisions: [], corrections: [], completed: ["Test added"], progress: ["Failure verified"],
  state: ["No writers"], next: ["Fix"], remaining: [], failed: [], questions: [], verification: ["Test red"],
}
const reading = (tokens: number) => ({ model: "test", tokens, window: 200000 })

function fixture(inject?: Parameters<typeof disk>[0]) {
  const { fs, files, flags } = disk(inject)
  const store = () => storage({ fs }, root, A)
  const effects = { loads: 0, reminders: 0, prompts: 0, id: A }
  const timers: Array<() => void> = []
  const notices: string[] = []
  const makeHost = (data: ReturnType<typeof store>): Host => ({
    ...data,
    check: async owner => owner !== effects.id ? "owner-changed" : await data.current() ? "ok" : "state-changed",
    clear: async () => { effects.loads++; effects.id = B; return B },
    submit: async (_, wait) => { if (wait) effects.prompts++; else effects.reminders++; return true },
    notice: text => { notices.push(text) },
    after(ms, fn) {
      expect(ms).toBe(300000)
      timers.push(fn)
      return { cancel() {} } // Fire even cancelled callbacks to exercise stale guards.
    },
  })
  const host = makeHost(store())
  const run = new Relay(host, A, cwd, true)
  async function request() {
    await run.commit("armed")
    await run.startTurn("one", false)
    await run.sample("one", 0, reading(10000), true)
    await run.sample("one", 1, reading(16000), true)
  }
  async function save() {
    await request()
    await run.prepare("ready", note)
  }
  async function transfer() {
    await save()
    run.quiet = true
    await run.complete("one", true)
    await run.idle()
  }
  async function successor() {
    await transfer()
    await run.startTurn("two", true)
    await run.sample("two", 0, reading(5000), true)
    await run.retrieve()
    run.inspectedProject(run.inspectionAttempt)
  }
  async function finish() {
    await successor()
    await run.accept()
    await run.sample("two", 1, reading(16000), true)
    await run.complete("two", true)
  }
  async function open() {
    const data = store()
    const pair = await data.open()
    if (!pair) return
    const saved = recoverRecord(pair, A, cwd)
    return { saved, resume: (id = effects.id) => Relay.resume(makeHost(data), saved, id, data.restoreNote) }
  }
  return { run, host, files, flags, effects, notices, timers, open, request, save, transfer, successor, finish }
}

test("explicit restart restores the accepted owner, count, thresholds and preserved note", async () => {
  const f = fixture()
  await f.finish()
  const view = (await f.open())!
  await expect(view.resume(A)).rejects.toThrow("Superseded")
  const restored = await view.resume()
  expect(restored.remaining).toBe(2)
  expect(restored.owner).toBe(B)
  expect(restored.reading).toBeUndefined()
  await restored.startTurn("three", false)
  await restored.sample("three", 0, reading(21000), true)
  expect(restored.phase).toBe("requested")
  await restored.prepare("ready", { ...note, goal: ["Additional goal"], constraints: [], progress: ["Fixed"] })
  expect([...f.files.values()].find(file => file.text.includes("Additional goal"))?.text).toContain("Keep user changes")
  expect((await f.open())?.saved.phase).toBe("ready")
  expect(f.effects.loads).toBe(1)
})

test("only one process can claim the same healthy checkpoint", async () => {
  const f = fixture()
  await f.finish()
  const left = (await f.open())!
  const right = (await f.open())!
  const claims = await Promise.allSettled([left.resume(), right.resume()])
  expect(claims.filter(c => c.status === "fulfilled")).toHaveLength(1)
  expect((await f.open())?.saved.remaining).toBe(2)
  await expect(f.run.startTurn("stale", false)).rejects.toThrow("Conflict")
  expect(f.run.phase).toBe("recovery")
  expect(f.effects.prompts).toBe(1)
})

test("dropped or unacknowledged continuation needs a new human turn and fresh verification", async () => {
  for (const dropped of [true, false]) {
    const f = fixture()
    if (dropped) {
      f.host.submit = async (_, wait) => !wait
      await f.transfer()
    } else await f.successor()
    await f.run.flush()
    const restored = await (await f.open())!.resume()
    expect(restored.expectsHumanContinuation).toBe(true)
    expect(await restored.retrieve()).toBe("No authorized note")
    await restored.idle()
    await restored.startTurn("human", false)
    expect(await restored.accept()).not.toBe("Accepted")
    expect(await restored.retrieve()).toContain("INTENTIONAL_NOTE")
    restored.inspectedProject(restored.inspectionAttempt)
    expect(await restored.accept()).toBe("Accepted")
    expect((await f.open())?.saved.remaining).toBe(2)
    expect(f.effects.loads).toBe(1)
    expect(f.effects.prompts).toBe(dropped ? 0 : 1)
  }
})

test("cancelled draft is superseded only after review and a fresh request", async () => {
  const f = fixture()
  await f.save()
  f.run.stop("interrupted")
  await f.run.flush()
  const r = await (await f.open())!.resume()
  await r.idle()
  expect(f.effects.loads).toBe(0)
  await r.startTurn("fresh", false)
  expect(await r.prepare("ready", note)).toBe("No active request")
  await r.sample("fresh", 0, reading(10000), true)
  await r.sample("fresh", 1, reading(16000), true)
  expect(await r.prepare("ready", { ...note, next: ["Recheck"] })).toContain("Ready")
  expect((await f.open())?.saved.attempt?.id).toBe(2)
  expect(f.effects.loads).toBe(0)
})

test("unknown clear stays unresolved even for the predecessor", async () => {
  const f = fixture()
  f.host.clear = async () => { throw Error("PRIVATE_FAILURE") }
  await f.transfer()
  await f.run.flush()
  await expect((await f.open())!.resume()).rejects.toThrow("Uncertain")
  expect(f.run.remaining).toBe(3)
  expect(f.effects.prompts).toBe(0)
  expect(f.notices.join(" ")).not.toContain("PRIVATE_FAILURE")
})

test("timeout never resends, allows matching late verification and ignores stale timers", async () => {
  const f = fixture()
  await f.successor()
  f.timers[0]!()
  await f.run.flush()
  expect((await f.open())?.saved.attempt?.timedOut).toBe(true)
  expect(JSON.parse(f.run.status()).suspended).toBe(true)
  expect(await f.run.accept()).toBe("Accepted")
  f.timers[0]!()
  expect(JSON.parse(f.run.status()).suspended).toBe(false)
  expect(f.effects.prompts).toBe(1)
  expect((await f.open())?.saved.remaining).toBe(2)
})

test("missing start or cancellation cannot be repaired by a timer or late tool", async () => {
  const f = fixture()
  await f.transfer()
  f.timers[0]!()
  await f.run.flush()
  expect(f.run.phase).toBe("recovery")
  await f.run.startTurn("late", true)
  expect(await f.run.retrieve()).toBe("No authorized note")
  expect(f.effects.prompts).toBe(1)
  const g = fixture()
  await g.successor()
  g.run.stop("interrupted")
  g.timers[0]!()
  expect(await g.run.accept()).not.toBe("Accepted")
  expect(g.run.remaining).toBe(2)
})

test("compaction expires requests, ignores stale steps, rearms and invalidates readiness", async () => {
  const f = fixture()
  await f.request()
  const old = f.run.measurementEpoch
  f.run.beginCompaction()
  await f.run.endCompaction(true)
  await f.run.sample("one", 4, reading(180000), true, old)
  expect(f.run.phase).toBe("monitoring")
  expect(f.run.reading).toBeUndefined()
  await f.run.sample("one", 2, reading(3000), true)
  await f.run.sample("one", 3, reading(9000), true)
  expect(f.run.attempt).toBe(2)
  await f.run.prepare("ready", note)
  f.run.beginCompaction()
  await f.run.endCompaction(true)
  await f.run.flush()
  expect((await f.open())?.saved.phase).toBe("recovery")
  expect(f.effects.loads).toBe(0)
  const active = transition(initial(A), { type: "start", continuation: false, turn: "one" })
  const manual = transition(active, { type: "request", mode: "manual", level: "urgent" })
  expect(transition(manual, { type: "compact" })).toBe(manual)
})

test("failure immediately before or after every write leaves no automatic replay", async () => {
  const paths: string[] = []
  const reference = fixture((path, when) => { if (when === "before") paths.push(path) })
  await reference.finish()
  // Every record after the first also updates previous.json. Notes are
  // separate writes and can be orphaned without granting any authority.
  const expected = (await reference.open())!.saved.events
  expect(paths.length).toBe(expected.length * 2)
  for (const when of ["before", "after"] as const) {
    for (const [target, path] of paths.entries()) {
      let index = -1
      let fault = false
      const f = fixture((_, side) => {
        if (side === "before") index++
        if (side === when && index === target) {
          fault = true
          throw Error("INJECTED_FAILURE")
        }
      })
      await expect(f.finish()).rejects.toThrow("INJECTED_FAILURE")
      await f.run.flush()
      expect(fault).toBe(true)
      expect(f.run.phase).toBe("recovery")
      const effects = { ...f.effects }
      await f.run.idle()
      for (const fire of f.timers) fire()
      const partial = (when === "after" && path.endsWith("/previous.json")) ||
        (when === "before" && path.endsWith("/state.json") && target !== 0)
      if (partial) {
        await expect(f.open()).rejects.toThrow("Invalid chain record")
      } else {
        const view = await f.open()
        if (view) {
          const { saved } = view
          const action = saved.events.at(-1)!.action
          if (saved.phase === "clearing") {
            expect(review(saved, action)).toBe("uncertain")
          } else {
            expect(saved.owner).toBe(effects.id)
            expect(saved.remaining).toBe(3 - effects.loads)
            const restored = await view.resume()
            await restored.idle()
            expect(restored.remaining).toBe(saved.remaining)
          }
        } else expect(target).toBe(0)
      }
      expect(f.effects).toEqual(effects)
      expect(f.notices.join(" ")).not.toContain("INJECTED_FAILURE")
    }
  }
})

test("unknown schema, changed counters, unsafe paths, corrupt metadata and changed notes disable recovery", async () => {
  const f = fixture()
  await f.finish()
  const head = [...f.files].find(([path]) => path.endsWith("/state.json"))![1]
  const prior = head.text
  const saved = JSON.parse(prior)
  for (const change of [{ version: 99 }, { remaining: 3 }, { owner: A }, { cwd: "/elsewhere" },
      { chainId: B }, { automatic: false }, { lineage: [A, A] }, { extra: "FOREIGN_FIELD" },
      { attempt: { ...saved.attempt, charged: false } }, { events: saved.events.slice(1) }]) {
    head.text = JSON.stringify({ ...saved, ...change })
    await expect(f.open()).rejects.toThrow()
  }
  head.text = "{"
  await expect(f.open()).rejects.toThrow()
  head.text = prior
  f.flags.link = true
  await expect(f.open()).rejects.toThrow()
  f.flags.link = false
  const view = (await f.open())!
  const item = [...f.files].find(([path]) => path.endsWith(".md"))![1]
  item.version++
  await expect(view.resume()).rejects.toThrow()
  expect(f.effects.loads).toBe(1)
})

test("the intentional marker reaches only the bound successor and its private note", async () => {
  const f = fixture()
  await f.transfer()
  expect(await f.run.retrieve()).toBe("No authorized note")
  await f.run.startTurn("two", true)
  expect(await f.run.retrieve()).toContain("INTENTIONAL_NOTE")
  f.run.inspectedProject(f.run.inspectionAttempt)
  await f.run.accept()
  expect(await f.run.retrieve()).toBe("No authorized note")
  for (const [path, data] of f.files)
    expect(data.text.includes("INTENTIONAL_NOTE")).toBe(path.endsWith("/notes/" + A + ".md"))
  expect(f.notices.join(" ") + f.run.status()).not.toContain("INTENTIONAL_NOTE")
})

test("a verified start wins over a late submission failure without resubmission", async () => {
  const f = fixture()
  f.host.submit = async (_, wait) => {
    if (!wait) return true
    await f.run.startTurn("two", true)
    throw Error("PRIVATE_SUBMISSION")
  }
  await f.transfer()
  expect(f.run.phase).toBe("awaiting")
  expect(f.run.remaining).toBe(2)
  expect(f.notices.join(" ")).not.toContain("PRIVATE_SUBMISSION")
})

test("an interrupted clear records the verified owner and charge together and stops", async () => {
  const f = fixture()
  f.host.clear = async () => {
    f.run.stop("interrupted")
    f.effects.id = B
    return B
  }
  await f.transfer()
  const view = (await f.open())!
  expect(view.saved.phase).toBe("recovery")
  expect(view.saved.owner).toBe(B)
  expect(view.saved.remaining).toBe(2)
  expect(f.effects.prompts).toBe(0)
})

test("a changed note between retrieval and acceptance suspends automation", async () => {
  const f = fixture()
  await f.successor()
  const file = [...f.files].find(([name]) => name.endsWith(".md"))![1]
  file.text = file.text.replace("Tests green", "Tests wrong")
  expect(await f.run.accept()).toBe("Stopped")
  await f.run.flush()
  expect((await f.open())?.saved.phase).toBe("recovery")
  expect(f.effects.prompts).toBe(1)
})

test("a torn state write leaves the prior complete record available only for inspection", async () => {
  const f = fixture()
  await f.request()
  const prior = (await f.open())!.saved
  f.flags.partial = true
  await expect(f.run.prepare("defer", undefined)).rejects.toThrow("Readback failed")
  expect(f.run.phase).toBe("recovery")
  await expect(f.open()).rejects.toThrow("Invalid file")
  expect(JSON.parse([...f.files].find(([name]) => name.endsWith("/state.json"))![1].text)).toEqual(prior)
  expect(f.effects.loads).toBe(0)
})

test("secondary transitions also survive faults on both sides of each checkpoint write", async () => {
  const cases = ["defer", "finishing", "blocked", "compacted", "ack-timeout", "resumed",
    "interrupted", "start-timeout", "permission-wait", "recovery-note", "no-replacement",
    "prompt-dropped", "replaced-while-stopping"]
  for (const action of cases) {
    for (const side of ["before", "after"]) {
      for (const file of ["previous.json", "state.json"]) {
        let armed = false
        let failed = false
        const f = fixture((path, when) => {
          if (armed && !failed && when === side && path.endsWith("/" + file)) {
            failed = true
            throw Error("INJECTED_FAILURE")
          }
        })
        const r = f.run
        let perform: () => unknown
        switch (action) {
          case "resumed": {
            await f.finish()
            const view = (await f.open())!
            perform = () => view.resume()
            break
          }
          case "ack-timeout": case "start-timeout":
            if (action === "ack-timeout") await f.successor()
            else await f.transfer()
            perform = () => f.timers[0]!()
            break
          case "compacted":
            await f.request()
            r.beginCompaction()
            perform = () => r.endCompaction(true)
            break
          case "permission-wait":
            f.host.check = async () => { armed = true; return "permission-wait" }
            perform = () => f.request()
            break
          case "interrupted":
            await f.save()
            perform = () => r.stop("interrupted")
            break
          case "no-replacement": case "prompt-dropped": case "replaced-while-stopping":
            if (action === "prompt-dropped") {
              f.host.submit = async (_, wait) => { if (wait) armed = true; return !wait }
            } else f.host.clear = async () => {
              if (action === "replaced-while-stopping") {
                r.stop("interrupted")
                await r.flush()
                f.effects.id = B
              }
              armed = true
              return f.effects.id
            }
            perform = () => f.transfer()
            break
          case "recovery-note":
            await f.successor()
            await r.accept()
            for (const n of [2, 3, 4]) {
              await r.sample(r.turn, 1, reading(6000), true)
              await r.sample(r.turn, 2, reading(12000), true)
              if (n === 4) break
              await r.prepare("ready", { ...note, progress: ["step " + n] })
              r.quiet = true
              await r.complete(r.turn, true)
              const id = (n === 2 ? "cccccccc" : "dddddddd") + A.slice(8)
              f.host.clear = async () => { f.effects.id = id; return id }
              await r.idle()
              await r.startTurn("turn" + n, true)
              await r.retrieve()
              r.inspectedProject(r.inspectionAttempt)
              await r.accept()
            }
            perform = () => r.prepare("ready", note)
            break
          default:
            await f.request()
            perform = () => r.prepare(action, undefined)
        }
        armed = !["permission-wait", "no-replacement", "prompt-dropped", "replaced-while-stopping"].includes(action)
        try { await perform() } catch (error) {
          expect((error as Error).message).toBe("INJECTED_FAILURE")
        }
        await r.flush()
        expect(failed).toBe(true)
        const effects = { ...f.effects }
        const torn = (file === "previous.json" && side === "after") ||
          (file === "state.json" && side === "before")
        if (torn) {
          await expect(f.open()).rejects.toThrow("Invalid chain record")
        } else {
          const view = (await f.open())!
          if (side === "after") expect(view.saved.events.at(-1)?.action).toBe(action)
          expect(view.saved.remaining).toBeGreaterThanOrEqual(0)
        }
        await r.idle()
        expect(f.effects).toEqual(effects)
      }
    }
  }
})

for (const veto of [true, false]) {
  test("preference changes preserve the clear outcome during review, veto " + veto, async () => {
    const f = fixture()
    f.host.clear = async () => {
      if (veto) return undefined
      throw Error("unconfirmed")
    }
    await f.transfer()
    await f.run.flush()
    for (const action of ["off", "on", "extend"] as const) await f.run.control(action)
    const item = (await f.open())!
    expect(item.saved.remaining).toBe(6)
    expect(item.saved.phase).toBe("recovery")
    if (veto) expect((await item.resume()).phase).toBe("monitoring")
    else await expect(item.resume()).rejects.toThrow("Uncertain")
    expect(f.effects.prompts).toBe(0)
  })
}

test("off invalidates a saved automatic handoff and on cannot revive it", async () => {
  const f = fixture()
  await f.save()
  await f.run.control("off")
  await f.run.control("on")
  await f.run.complete("one", true)
  f.run.quiet = true
  await f.run.idle()
  expect((await f.open())?.saved.phase).toBe("recovery")
  expect(f.effects.loads).toBe(0)
  expect(f.run.remaining).toBe(3)
})
