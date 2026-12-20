export function disk(inject?: (path: string, when: "before" | "after") => void) {
  const files = new Map<string, { text: string, version: number }>()
  const flags = { link: false, partial: false, alias: false }
  const fs = {
    async list(dir: string) {
      return [...files.keys()].filter(p => p.startsWith(dir + "/") && !p.slice(dir.length + 1).includes("/"))
        .map(p => ({ name: p.slice(dir.length + 1), kind: "file", isLink: false }))
    },
    async stat(path: string) {
      const file = files.get(path)
      return { realPath: flags.alias ? "/outside" : path, isLink: flags.link,
        kind: file ? "file" : "dir", version: file?.version,
        size: new TextEncoder().encode(file?.text ?? "").length }
    },
    async read(path: string) { return files.get(path)?.text ?? "" },
    async remove(path: string, { ifVersion }: { ifVersion: number }) {
      const file = files.get(path)
      return { isDeleted: file?.version === ifVersion && files.delete(path) }
    },
    async write(path: string, text: string, { ifVersion }: { ifVersion: number }) {
      inject?.(path, "before")
      const version = files.get(path)?.version ?? 0
      if (version !== ifVersion) return { isSet: false, version }
      files.set(path, { text: flags.partial ? "" : text, version: version + 1 })
      inject?.(path, "after")
      return { isSet: true, version: version + 1 }
    },
  }
  return { fs, files, flags }
}
