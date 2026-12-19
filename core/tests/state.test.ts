import { expect, test } from "claude-code/testing"
import { initial, transition, type Chain } from "../src/state.ts"

function prepare(s: Chain, mode: "manual" | "automatic") {
  s = transition(s, { type: "request", mode, level: "urgent" })
  return transition(s, { type: "saved", bytes: 100, version: 10 })
}

const active = transition(initial("A"), { type: "start", turn: "first", continuation: false })
const replace = { type: "replace", id: "B" } as const

test("manual attempts with no automatic allowance transfer without a charge", () => {
  const ready = prepare({ ...active, remaining: 0, automatic: false }, "manual")
  expect(ready.phase).toBe("ready")
  const clearing = transition(transition(ready, { type: "answered" }), { type: "idle" })
  const successor = transition(clearing, replace)
  expect(successor.owner).toBe("B")
  expect(successor.attempt?.charged).toBe(false)
  expect(successor.remaining).toBe(0)
  expect(successor.automatic).toBe(false)
  expect(transition(successor, replace)).toBe(successor)
})

test("only a bound clear intent can transfer ownership, even on cancellation", () => {
  const ready = prepare(active, "automatic")
  expect(transition(ready, { type: "idle" })).toBe(ready)
  const answered = transition(ready, { type: "answered" })
  const stopped = transition(answered, { type: "stop" })
  expect(transition(stopped, replace)).toBe(stopped)
  for (const state of [{ ...answered, owner: "C" }, { ...answered, turn: "stale" },
      { ...answered, automatic: false }, { ...answered, remaining: 0 }])
    expect(transition(state, { type: "idle" })).toBe(state)
  const clearing = transition(answered, { type: "idle" })
  expect(transition(clearing, { type: "replace", id: "A" })).toBe(clearing)
  const cancelled = transition(clearing, { type: "stop" })
  const switched = transition(cancelled, replace)
  expect(switched.phase).toBe("recovery")
  expect(switched.owner).toBe("B")
  expect(switched.remaining).toBe(2)
  expect(transition(switched, replace)).toBe(switched)
  expect(transition(switched, { type: "start", turn: "next", continuation: true })).toBe(switched)
})

test("disabled automation and stale predecessor events leave the owner unchanged", () => {
  const disabled = { ...active, automatic: false }
  expect(prepare(disabled, "automatic")).toBe(disabled)
  const ready = prepare(active, "automatic")
  const clearing = transition(transition(ready, { type: "answered" }), { type: "idle" })
  const successor = transition(clearing, replace)
  expect(transition(successor, { type: "answered" })).toBe(successor)
  expect(transition(successor, { type: "read" })).toBe(successor)
  expect(transition(successor, { type: "accept" })).toBe(successor)
  expect(transition(successor, { type: "start", turn: "next", continuation: false })).toBe(successor)
})
