import { disk } from "./disk.ts"
import { expect, test } from "claude-code/testing"
import { storage } from "../src/storage.ts"

const id = "aaaa0000-0000-4000-8000-000000000000"
const root = "/private/synthetic"

test("one fresh claim, conditional updates and immutable versioned notes", async () => {
  const { files, fs } = disk()
  const first = storage({ fs }, root, id)
  const other = storage({ fs }, root, id)
  await first.record("initial")
  await expect(other.record("new chain")).rejects.toThrow("Conflict")
  await first.record("updated")
  expect(await first.current()).toBe(true)
  await first.save(id, "界")
  await expect(first.save(id, "other")).rejects.toThrow("Conflict")
  expect(await first.verify(id, "界")).toBe(true)
  expect(await other.verify(id, "界")).toBe(false)
  const state = root + "/chains/" + id + "/state.json"
  files.set(state, { text: "updated", version: 3 })
  expect(await first.current()).toBe(false)
  await expect(first.record("stale")).rejects.toThrow("Conflict")
})

test("reject aliases, links, invalid IDs and partial writes before readiness", async () => {
  const { flags, files, fs } = disk()
  expect(() => storage({ fs }, root, "../escaped")).toThrow("Invalid chain")
  const store = storage({ fs }, root, id)
  expect(() => store.save("../escaped", "text")).toThrow("Invalid owner")
  flags.link = true
  await expect(store.record("claim")).rejects.toThrow("Invalid storage")
  flags.link = false
  flags.alias = true
  await expect(store.record("claim")).rejects.toThrow("Invalid storage")
  expect(files.size).toBe(0)
  flags.alias = false
  await store.record("claim")
  flags.partial = true
  await expect(store.save(id, "note")).rejects.toThrow("Readback failed")
  expect(await store.verify(id, "note")).toBe(false)
})
