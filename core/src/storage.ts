interface FileHost {
  fs: {
    stat(path: string, options: { resolve: true }): Promise<{
      realPath?: string, isLink: boolean, kind: string, size: number, version?: number
    }>
    read(path: string): Promise<string>
    write(path: string, text: string, options: { ifVersion: number }): Promise<{ isSet: boolean, version: number }>
  }
}

export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

// Phase 2 only opens a fresh, pre-provisioned private chain. No adoption
// of records on disk. The first ifVersion: 0 is also the ownership claim.
export function storage($: FileHost, root: string, chainId: string) {
  if (!uuid.test(chainId)) throw Error("Invalid chain")
  const directory = root + "/chains/" + chainId
  const notes = directory + "/notes"
  const state = directory + "/state.json"
  const versions = new Map<string, number>()
  let snapshot = ""

  function note(owner: string) {
    if (!uuid.test(owner)) throw Error("Invalid owner")
    return notes + "/" + owner + ".md"
  }
  async function safeDirectory(path: string) {
    const dir = await $.fs.stat(path, { resolve: true })
    if (dir.isLink || dir.kind !== "dir" || dir.realPath !== path) throw Error("Invalid storage")
  }
  async function matches(path: string, text: string) {
    const stat = await $.fs.stat(path, { resolve: true })
    return stat.kind === "file" && !stat.isLink && stat.realPath === path &&
      stat.size === new TextEncoder().encode(text).length && stat.version !== undefined &&
      versions.get(path) === stat.version && await $.fs.read(path) === text
  }
  async function write(path: string, text: string, ifVersion: number) {
    await safeDirectory(path === state ? directory : notes)
    const result = await $.fs.write(path, text, { ifVersion })
    if (!result.isSet) throw Error("Conflict")
    versions.set(path, result.version)
    if (!await matches(path, text)) throw Error("Readback failed")
    return result.version
  }
  return {
    async record(text: string) {
      if (!snapshot) await safeDirectory(notes)
      await write(state, text, versions.get(state) ?? 0)
      snapshot = text
    },
    current: () => matches(state, snapshot),
    save: (owner: string, text: string) => write(note(owner), text, 0),
    verify: (owner: string, text: string) => matches(note(owner), text),
  }
}
