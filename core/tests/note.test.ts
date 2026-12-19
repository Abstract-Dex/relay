import { test, expect } from "claude-code/testing"
import { render } from "../src/note.ts"

const note = {
  goal: ["G"], criteria: ["C"], constraints: ["Keep user file"], corrections: [],
  decisions: ["Reuse writer to preserve escaping"], completed: ["Test added"],
  progress: ["Failure verified"], state: ["No writers"], next: ["Fix writer"],
  remaining: [], failed: [], verification: ["Test red"], questions: [],
}

test("12,000 rendered UTF-8 bytes including inherited text fit exactly, one more fails", () => {
  const current = { ...note, constraints: [], decisions: [], progress: ["Fixed"], state: ["界🔧"] }
  const padding = "a".repeat(12000 - render(current, note).bytes)
  const input = { ...current, state: ["界🔧" + padding] }
  const result = render(input, note)
  expect(result.bytes).toBe(12000)
  expect(result.text).toContain("界🔧")
  expect(() => render({ ...input, state: ["界🔧" + padding + "a"] }, note)).toThrow("1 byte")
  expect(() => render({ ...input, state: ["界🔧" + padding + "界"] }, note)).toThrow("3 bytes")
})

test("consolidation preserves instructions, attributed corrections and rationale independently of current work", () => {
  const second = render({ ...note, constraints: ["No dependencies"], progress: ["Fixed"],
    corrections: ["User replaced G with G2"], goal: ["G2"], decisions: [] }, note)
  const third = render({ ...note, progress: ["Verified both"], goal: ["G2"], next: ["Report"] }, second.note)
  expect(third.note.goal).toEqual(["G", "G2"])
  expect(third.note.constraints).toEqual(["Keep user file", "No dependencies"])
  expect(third.note.corrections).toEqual(["User replaced G with G2"])
  expect(third.note.decisions).toEqual(note.decisions)
  expect(third.note.progress).toEqual(["Verified both"])
  expect(third.note.next).toEqual(["Report"])
  expect(note.constraints).toEqual(["Keep user file"])
  expect(() => render(note, note)).toThrow("new progress")
})

test("invalid or ambiguous notes cannot be rendered", () => {
  for (const input of [{}, { ...note, goal: [" "] }, { ...note, criteria: [] },
      { ...note, progress: [] }, { ...note, next: ["one", "two"] }, { ...note, next: [] },
      { ...note, state: ["line\n##"] }, { ...note, failed: [0] }, { ...note, questions: ["Blocked"] },
      { ...note, path: "not a parameter" }, { ...note, remaining: undefined }]) {
    expect(() => render(input)).toThrow()
  }
  expect(() => render({ ...note, constraints: ["界".repeat(4100)] })).toThrow("user review")
})
