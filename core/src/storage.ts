export interface FileHost {
  fs: {
    stat(path: string, options: { resolve: true }): Promise<{
      realPath?: string, isLink: boolean, kind: string, size: number, version?: number
    }>
    list(path: string): Promise<{ name: string, kind: string, isLink: boolean }[]>
    read(path: string): Promise<string>
    remove(path: string, options: { ifVersion: number }): Promise<{ isDeleted: boolean }>
    write(path: string, text: string, options: { ifVersion: number }): Promise<{ isSet: boolean, version: number }>
  }
}

export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const size = (text: string) => new TextEncoder().encode(text).length
const maxRecord = 1024 * 1024

// Only provisioned synthetic roots reach this adapter. Renew the previous
// slot conditionally before replacing state. Never promote a backup on boot.
export function storage($: FileHost, root: string, slot: string, chainId = slot) {
  if (!uuid.test(slot) || !uuid.test(chainId)) throw Error("Invalid chain")
  const directory = root + "/chains/" + slot
  const prefix = chainId === slot ? "" : chainId + "."
  const notes = directory + "/notes"
  const state = directory + "/" + prefix + "state.json"
  const previous = directory + "/" + prefix + "previous.json"
  const versions = new Map<string, number>()
  let snapshot = ""
  let backup = ""

  function note(owner: string) {
    if (!uuid.test(owner)) throw Error("Invalid owner")
    return notes + "/" + prefix + owner + ".md"
  }
  async function safeDirectory(path: string) {
    const dir = await $.fs.stat(path, { resolve: true })
    if (dir.isLink || dir.kind !== "dir" || dir.realPath !== path) throw Error("Invalid storage")
  }
  async function read(path: string, version?: number) {
    const before = await $.fs.stat(path, { resolve: true })
    const limit = path === state || path === previous ? maxRecord : 12000
    if (before.kind !== "file" || before.isLink || before.realPath !== path ||
        before.size <= 0 || before.size > limit || !before.version ||
        (version !== undefined && version !== before.version)) throw Error("Invalid file")
    const text = await $.fs.read(path)
    const after = await $.fs.stat(path, { resolve: true })
    if (after.version !== before.version || after.isLink || after.realPath !== path ||
        after.kind !== "file" || after.size !== before.size || size(text) !== before.size)
      throw Error("Unstable file")
    return { text, version: before.version }
  }
  async function matches(path: string, text: string) {
    const version = versions.get(path)
    if (!version) return false
    try { return (await read(path, version)).text === text }
    catch { return false }
  }
  async function write(path: string, text: string, ifVersion: number) {
    await safeDirectory(path === state || path === previous ? directory : notes)
    const result = await $.fs.write(path, text, { ifVersion })
    if (!result.isSet || !result.version) throw Error("Conflict")
    versions.set(path, result.version)
    if (!await matches(path, text)) throw Error("Readback failed")
    return result.version
  }
  async function current() {
    return !!snapshot && await matches(state, snapshot) && (!backup || await matches(previous, backup))
  }
  async function entries() {
    await safeDirectory(directory)
    await safeDirectory(notes)
    const items = await $.fs.list(directory)
    for (const e of items) {
      const name = e.name
      if (e.isLink || (name === "notes" ? e.kind !== "dir" : e.kind !== "file" ||
          !["state.json", "previous.json"].includes(name) && !(uuid.test(name.slice(0, 36)) &&
          [".state.json", ".previous.json", ".binding"].includes(name.slice(36)))))
        throw Error("Unexpected chain entry")
    }
    return items.map(e => e.name)
  }
  async function noteOwners() {
    await safeDirectory(notes)
    const owners: string[] = []
    for (const e of await $.fs.list(notes)) {
      const name = e.name
      const id = name.length === 76 ? name.slice(0, 36) : undefined
      const owner = id ? name.slice(37, -3) : name.slice(0, -3)
      if (e.isLink || e.kind !== "file" || !name.endsWith(".md") || !uuid.test(owner) ||
          (id && (!uuid.test(id) || name[36] !== "."))) throw Error("Unexpected note")
      if ((id ?? slot) === chainId && name === prefix + owner + ".md") owners.push(owner)
    }
    return owners
  }
  return {
    directory, notePath: note, noteOwners, chainId,
    async tasks() {
      const names = await entries()
      const ids = names.filter(n => n === "state.json" || n.endsWith(".state.json"))
        .map(n => n === "state.json" ? slot : n.slice(0, 36))
      if (!ids.length && (names.some(name => name !== "notes") || (await $.fs.list(notes)).length))
        throw Error("Missing state")
      return ids
    },
    async binding(owner: string) {
      if (!uuid.test(owner)) throw Error("Invalid owner")
      const file = owner + ".binding"
      const path = directory + "/" + file
      const existing = (await entries()).includes(file) ? await read(path) : undefined
      if (existing && !uuid.test(existing.text)) throw Error("Invalid binding")
      return {
        id: existing?.text,
        async claim(id: string) {
          if (!uuid.test(id)) throw Error("Invalid binding")
          await safeDirectory(directory)
          const result = await $.fs.write(path, id, { ifVersion: existing?.version ?? 0 })
          if (!result.isSet || (await read(path, result.version)).text !== id) throw Error("Conflict")
        },
      }
    },
    async open() {
      const names = await entries()
      if (!names.includes(prefix + "state.json")) {
        if (names.includes(prefix + "previous.json") || (await noteOwners()).length)
          throw Error("Missing state")
        return
      }
      const head = await read(state)
      if (names.includes(prefix + "previous.json")) {
        const old = await read(previous)
        backup = old.text
        versions.set(previous, old.version)
      }
      snapshot = head.text
      versions.set(state, head.version)
      if (!await current()) throw Error("Concurrent startup")
      return { snapshot, backup }
    },
    async record(text: string) {
      if (size(text) > maxRecord) throw Error("Record limit")
      if (snapshot) {
        if (!await current()) throw Error("Conflict")
        await write(previous, snapshot, versions.get(previous) ?? 0)
        backup = snapshot
      } else await safeDirectory(notes)
      await write(state, text, versions.get(state) ?? 0)
      snapshot = text
    },
    current,
    async checkNote(owner: string, expected: { version: number, bytes: number }) {
      await safeDirectory(notes)
      const path = note(owner)
      const file = await $.fs.stat(path, { resolve: true })
      if (file.isLink || file.kind !== "file" || file.realPath !== path ||
          file.version !== expected.version || file.size !== expected.bytes) throw Error("Changed note")
      versions.set(path, file.version)
    },
    // Only a replayed, retired chain reaches this operation. Check versions
    // captured before confirmation. Never delete recursively or by glob.
    async removeRetired(owners: string[]) {
      const remove = async (path: string) => {
        const version = versions.get(path)
        if (!version) throw Error("Unknown file")
        await safeDirectory(path === state || path === previous ? directory : notes)
        if (!(await $.fs.remove(path, { ifVersion: version })).isDeleted) throw Error("Conflict")
      }
      if (!backup || !await current() ||
          (await noteOwners()).sort().join() !== [...owners].sort().join()) throw Error("Conflict")
      for (const owner of owners) {
        if (!await current()) throw Error("Conflict")
        await remove(note(owner))
      }
      if (!await current()) throw Error("Conflict")
      await remove(previous)
      await remove(state)
    },
    save: (owner: string, text: string, draftVersion = 0) => write(note(owner), text, draftVersion),
    verify: (owner: string, text: string) => matches(note(owner), text),
    async restoreNote(owner: string, expected: { version: number, bytes: number }) {
      const path = note(owner)
      const result = await read(path, expected.version)
      if (size(result.text) !== expected.bytes || !await current()) throw Error("Changed note")
      versions.set(path, result.version)
      return result.text
    },
  }
}
