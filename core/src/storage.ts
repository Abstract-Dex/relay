interface FileHost {
  fs: {
    stat(path: string, options: { resolve: true }): Promise<{
      realPath?: string, isLink: boolean, kind: string, size: number, version?: number
    }>
    list(path: string): Promise<{ name: string, kind: string, isLink: boolean }[]>
    read(path: string): Promise<string>
    write(path: string, text: string, options: { ifVersion: number }): Promise<{ isSet: boolean, version: number }>
  }
}

export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const size = (text: string) => new TextEncoder().encode(text).length
const maxRecord = 1024 * 1024

// Only provisioned synthetic roots reach this adapter. Renew the previous
// slot conditionally before replacing state. Never promote a backup on boot.
export function storage($: FileHost, root: string, chainId: string) {
  if (!uuid.test(chainId)) throw Error("Invalid chain")
  const directory = root + "/chains/" + chainId
  const notes = directory + "/notes"
  const state = directory + "/state.json"
  const previous = directory + "/previous.json"
  const versions = new Map<string, number>()
  let snapshot = ""
  let backup = ""

  function note(owner: string) {
    if (!uuid.test(owner)) throw Error("Invalid owner")
    return notes + "/" + owner + ".md"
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
  return {
    directory,
    async open() {
      await safeDirectory(directory)
      await safeDirectory(notes)
      const entries = await $.fs.list(directory)
      if (entries.some(e => e.isLink || (e.name === "notes" ? e.kind !== "dir" :
          e.kind !== "file" || !["state.json", "previous.json"].includes(e.name))))
        throw Error("Unexpected chain entry")
      if (!entries.some(e => e.name === "state.json")) {
        if (entries.some(e => e.name === "previous.json") || (await $.fs.list(notes)).length)
          throw Error("Missing state")
        return
      }
      const head = await read(state)
      if (entries.some(e => e.name === "previous.json")) {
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
