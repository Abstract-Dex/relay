import { initial, reopen, transition, type Chain } from "./state.ts"
import { valid, type Cycle, type Reading, type Level } from "./monitor.ts"
import { uuid } from "./storage.ts"

const reasons = [
  "cancelled", "unexpected-start", "new-input", "draft", "interrupted", "session-ended", "compaction",
  "external-switch", "unbound-start", "start-error", "measurement-error", "unknown-activity",
  "edit-before-acceptance", "later-work", "tool-or-storage-error", "completion-error", "reminder-error",
  "transition-error", "start-timeout", "unexpected-turn", "reminder-dropped", "changed-preparation",
  "save-failed", "unsuccessful-turn", "unconfirmed-stop", "incomplete", "unsafe-clear", "clear-unknown",
  "no-replacement", "unsafe-submit", "prompt-dropped", "submission-unknown", "note-changed",
  "unbound-read", "unverified-acceptance", "state-changed", "remote", "folder-changed",
  "owner-changed", "unexpected-activity",
] as const
export type StopReason = typeof reasons[number]
const stopReasons = new Set<string>(reasons)

export type Entry = {
  ms: number, phase: Chain["phase"], action: string, owner: string, turn: string,
  edits: number, attempt: number, remaining: number, reading?: Reading,
  grant?: number, enabled?: boolean, bytes?: number, noteVersion?: number, level?: Level, mode?: "manual" | "automatic"
}

export type Snapshot = Chain & {
  version: 2 | 3, chainId: string, cwd: string, createdAt: number, cycle: Cycle,
  calibrated: boolean, events: Entry[]
}

export function lastAction(events: readonly Entry[], end = events.length) {
  for (let i = end - 1; i >= 0; i--) {
    const action = events[i]!.action
    if (action !== "on" && action !== "off" && action !== "extend") return action
  }
  throw Error("Missing initial event")
}

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid chain record")
}

function keys(value: object, fields: string) {
  const allowed = fields.split(" ")
  return Object.keys(value).every(k => allowed.includes(k))
}

function checkReading(r?: Reading) {
  if (r !== undefined) requireValid(valid(r) && keys(r, "tokens window model") &&
    typeof r.model === "string" && r.model.length < 256)
}

// Rebuild authority from ordered events. Never trust a stored counter,
// phase or edited successor ID on its own.
function replay(events: Entry[], id: string, version: number) {
  const first = events[0]!
  if (version === 3 && first.enabled !== undefined) requireValid(typeof first.enabled === "boolean" &&
    Number.isSafeInteger(first.remaining) && first.remaining > 0)
  else requireValid(first.owner === id && first.enabled === undefined && first.remaining === 3)
  let s = version === 3 ? initial(first.owner, first.enabled, first.remaining) : initial(id)
  for (const [i, e] of events.entries()) {
    requireValid(keys(e, "ms phase action owner turn edits attempt remaining reading bytes noteVersion level mode enabled grant") &&
      Number.isSafeInteger(e.ms) && e.ms >= 0 && Number.isSafeInteger(e.edits) && e.edits >= 0 &&
      typeof e.turn === "string" && e.turn.length <= 256 && typeof e.owner === "string" && uuid.test(e.owner) &&
      typeof e.action === "string" && /^[a-z-]{1,48}$/.test(e.action) &&
      (i === 0) === (e.action === "armed"))
    requireValid((i === 0 || e.enabled === undefined) &&
      (e.action === "extend" || e.grant === undefined) && s.phase !== "retired")
    checkReading(e.reading)
    const before = s
    switch (e.action) {
      case "armed": break
      case "on": case "off": case "retire":
        requireValid(version === 3)
        s = transition(s, { type: e.action })
        break
      case "extend":
        requireValid(version === 3 && e.grant)
        s = transition(s, { type: "extend", grant: e.grant })
        break
      case "baseline": case "fresh":
        requireValid(e.reading && s.turn && !s.answered)
        break
      case "permission-wait": requireValid(s.phase === "requested"); break
      case "resumed": s = reopen(s, lastAction(events, i)); break
      case "turn": case "started":
        s = transition(s, { type: "start", continuation: e.action === "started", turn: e.turn })
        break
      case "request":
        requireValid((e.level === "advisory" || e.level === "urgent") &&
          (e.mode === "manual" || e.mode === "automatic"))
        s = transition(s, { type: "request", mode: e.mode, level: e.level })
        break
      case "defer": case "blocked": case "finishing": s = transition(s, { type: e.action }); break
      case "compacted": s = transition(s, { type: "compact" }); break
      case "saved": case "recovery-note":
        requireValid(e.bytes && Number.isSafeInteger(e.bytes) && e.noteVersion &&
          Number.isSafeInteger(e.noteVersion) && e.noteVersion > 0)
        s = transition(s, { type: "saved", bytes: e.bytes, version: e.noteVersion })
        requireValid(s.phase === (e.action === "saved" ? "ready" : "monitoring"))
        break
      case "answered": case "finished":
        s = transition(s, { type: "answered" })
        requireValid(s.phase === (e.action === "answered" ? "ready" : "monitoring"))
        break
      case "clear-intent":
        s = transition(s, { type: "idle" })
        requireValid(s.phase === "clearing")
        break
      case "replaced-submit-intent": case "replaced-while-stopping":
        s = transition(s, { type: "replace", id: e.owner })
        requireValid(s.phase === (e.action === "replaced-submit-intent" ? "continuing" : "recovery"))
        break
      case "read": s = transition(s, { type: "read" }); break
      case "ack-timeout": s = transition(s, { type: "timeout" }); break
      case "accepted":
        s = transition(transition(s, { type: "inspect" }), { type: "accept" })
        requireValid(s.attempt?.accepted)
        break
      default:
        requireValid(stopReasons.has(e.action))
        s = transition(s, { type: "stop" })
    }
    requireValid(s !== before || ["armed", "baseline", "fresh", "permission-wait", "compacted"].includes(e.action))
    requireValid(e.phase === s.phase && e.turn === s.turn && e.owner === s.owner &&
      e.remaining === s.remaining && e.attempt === (s.attempt?.id ?? 0) &&
      e.mode === s.attempt?.mode && e.level === s.attempt?.level &&
      e.bytes === s.attempt?.note?.bytes && e.noteVersion === s.attempt?.note?.version)
  }
  return s
}

function canonical(value: unknown) {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v)
}

function decode(text: string, id: string, cwd: string): Snapshot {
  const data = JSON.parse(text) as Snapshot
  requireValid(keys(data, "version chainId cwd createdAt calibrated cycle events owner lineage turn answered phase automatic remaining attempt") &&
    (data.version === 2 || data.version === 3) && data.chainId === id && data.cwd === cwd && uuid.test(id) &&
    typeof data.calibrated === "boolean" && Number.isSafeInteger(data.createdAt) &&
    Array.isArray(data.events) && data.events.length > 0)
  const c = data.cycle
  requireValid(keys(c, "step reading baseline fresh suspended advisory urgent finishing blocked deferredAt") &&
    Number.isSafeInteger(c.step) && c.step >= -1 &&
    [c.baseline, c.fresh, c.deferredAt].every(n => n === undefined || (Number.isSafeInteger(n) && n > 0)) &&
    [c.suspended, c.advisory, c.urgent, c.finishing, c.blocked].every(b => b === undefined || typeof b === "boolean"))
  checkReading(c.reading)
  const chain = replay(data.events, id, data.version)
  for (const key of ["phase", "owner", "lineage", "turn", "attempt", "remaining", "answered", "automatic"] as const)
    requireValid(canonical(chain[key]) === canonical(data[key]))
  return data
}

export function recoverRecord(files: { snapshot: string, backup: string }, id: string, cwd: string) {
  const head = decode(files.snapshot, id, cwd)
  if (head.events.length === 1) requireValid(!files.backup)
  else {
    const prior = decode(files.backup, id, cwd)
    requireValid(prior.createdAt === head.createdAt && prior.calibrated === head.calibrated &&
      JSON.stringify(head.events.slice(0, -1)) === JSON.stringify(prior.events))
  }
  return head
}
