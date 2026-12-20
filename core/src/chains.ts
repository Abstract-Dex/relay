import { recoverRecord, type Snapshot } from "./recovery.ts"
import { storage, type FileHost } from "./storage.ts"

type Files = ReturnType<typeof storage>
type Retained = { files: Files, saved: Snapshot }

// Each synthetic exercise has one independently provisioned private directory.
// A new task gets its own checkpoint pair and note namespace within that slot.
export function chains($: FileHost, root: string, slot: string, cwd: string) {
  const base = storage($, root, slot)
  async function retained(id: string): Promise<Retained> {
    const files = storage($, root, slot, id)
    const pair = await files.open()
    if (!pair) throw Error("Missing chain")
    return { files, saved: recoverRecord(pair, id, cwd) }
  }
  async function select(owner: string) {
    const binding = await base.binding(owner)
    if (binding.id) {
      const item = await retained(binding.id)
      if (!item.saved.lineage.includes(owner) || item.saved.phase === "retired") throw Error("Stale binding")
      return item
    }
    const ids = await base.tasks()
    if (!ids.length) {
      if ((await base.open()) || owner !== slot) throw Error("Missing chain")
      return
    }
    let found: Retained | undefined
    for (const id of ids) {
      const item = await retained(id)
      if (item.saved.phase === "retired" || !item.saved.lineage.includes(owner)) continue
      if (found) throw Error("Ambiguous owner")
      found = item
    }
    if (!found) throw Error("Unknown session")
    return found
  }
  return {
    base, select, retained,
    async separate(owner: string, previous: Files, retire?: () => Promise<boolean>) {
      const binding = await base.binding(owner)
      if ((binding.id && binding.id !== previous.chainId) || !await previous.current())
        throw Error("Stale owner")
      const id = crypto.randomUUID()
      const files = storage($, root, slot, id)
      if (await files.open()) throw Error("Conflict")
      if (retire && !await retire()) throw Error("Busy")
      if (!await previous.current()) throw Error("Conflict")
      await binding.claim(id)
      return files
    },
    async preview(active: Files) {
      const candidates = []
      for (const id of await base.tasks()) {
        if (id === active.chainId) continue
        const { files, saved } = await retained(id)
        if (saved.phase !== "retired" || saved.events.at(-1)?.action !== "retire") continue
        const notes = new Map<string, { version: number, bytes: number }>()
        for (const event of saved.events) {
          if ((event.action === "saved" || event.action === "recovery-note") && event.noteVersion && event.bytes)
            notes.set(event.owner, { version: event.noteVersion, bytes: event.bytes })
        }
        const owners = await files.noteOwners()
        if (owners.length !== notes.size) throw Error("Unexpected notes")
        for (const owner of owners) {
          const expected = notes.get(owner)
          if (!expected) throw Error("Unknown note")
          await files.checkNote(owner, expected)
        }
        candidates.push({ id, notes: owners.length, async remove() {
          if (!await active.current() || !await files.current()) throw Error("Conflict")
          for (const [owner, expected] of notes) await files.checkNote(owner, expected)
          await files.removeRetired(owners)
        } })
      }
      return candidates
    },
  }
}
