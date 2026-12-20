import type { Level } from "./monitor.ts"

type Phase = "monitoring" | "requested" | "ready" | "clearing" | "continuing" | "awaiting" | "recovery" | "retired"
type Mode = "automatic" | "manual"
type Attempt = {
  id: number, predecessor: string, turn: string, mode: Mode, level: Level,
  clearing?: boolean, note?: { version: number, bytes: number }, successor?: string, charged?: boolean,
  timedOut?: boolean, read?: boolean, inspected?: boolean, accepted?: boolean
}
export type Chain = {
  owner: string, lineage: string[], turn: string, answered: boolean, phase: Phase,
  automatic: boolean, remaining: number, attempt?: Attempt
}

export function initial(owner: string, automatic = true, remaining = 3): Chain {
  return { owner, lineage: [owner], turn: "", answered: false, phase: "monitoring",
    automatic, remaining }
}

export type Control = "on" | "off" | "retire"

type Event =
  | { type: Control }
  | { type: "extend", grant: number }
  | { type: "start", turn: string, continuation: boolean }
  | { type: "request", mode: Mode, level: Level }
  | { type: "saved", version: number, bytes: number }
  | { type: "replace", id: string }
  | { type: "compact" | "timeout" | "defer" | "finishing" | "blocked" | "answered" | "idle" | "read" | "inspect" | "accept" | "stop" }

// No host effects. A rejected or repeated event never authorizes a dispatch.
export function transition(s: Chain, e: Event): Chain {
  if (s.phase === "retired") return s
  const a = s.attempt
  if (e.type === "on" || e.type === "off") {
    const automatic = e.type === "on"
    if (s.automatic === automatic) return s
    const cancel = !automatic && a?.mode === "automatic" && s.phase !== "monitoring"
    return { ...s, automatic, phase: cancel ? "recovery" : s.phase }
  }
  if (e.type === "extend" && Number.isSafeInteger(e.grant) && e.grant > 0 &&
      Number.isSafeInteger(s.remaining + e.grant))
    return { ...s, remaining: s.remaining + e.grant }
  if (e.type === "retire" && s.phase === "monitoring" && (!s.turn || s.answered))
    return { ...s, phase: "retired" }
  const bound = !!s.turn && a?.turn === s.turn && a.predecessor === s.owner
  const receiving = s.phase === "awaiting" && a?.successor === s.owner && !!s.turn
  if (e.type === "replace" && (s.phase === "clearing" || s.phase === "recovery") &&
      bound && a.clearing && a.note && s.answered && !a.successor && e.id && !s.lineage.includes(e.id)) {
    const charged = a.mode === "automatic"
    if (charged && s.remaining <= 0) return s
    return { ...s, owner: e.id, turn: "", answered: false, lineage: [...s.lineage, e.id],
      attempt: { ...a, successor: e.id, charged }, remaining: s.remaining - Number(charged),
      phase: s.phase === "recovery" ? "recovery" : "continuing" }
  }
  if (s.phase === "recovery") return s
  switch (e.type) {
    case "compact":
      if (s.phase === "monitoring") return s
      if (s.phase === "requested")
        return a?.mode === "manual" ? s : { ...s, phase: "monitoring" }
      return { ...s, phase: "recovery" }
    case "timeout":
      if (!receiving || a.timedOut) return s
      return { ...s, attempt: { ...a, timedOut: true } }
    case "stop": return { ...s, phase: "recovery" }
    case "start":
      if (!e.turn || (s.turn && !s.answered) || e.turn === s.turn ||
          (e.continuation ? s.phase !== "continuing" || a?.successor !== s.owner : s.phase !== "monitoring")) return s
      return { ...s, turn: e.turn, answered: false, phase: e.continuation ? "awaiting" : "monitoring" }
    case "request":
      if (!s.turn || s.answered || (e.mode === "automatic" && !s.automatic)) return s
      if (s.phase === "requested" && bound && a.mode === e.mode && a.level === "advisory" && e.level === "urgent")
        return { ...s, attempt: { ...a, level: "urgent" } }
      if (s.phase !== "monitoring") return s
      return { ...s, phase: "requested", attempt: { id: (a?.id ?? 0) + 1, mode: e.mode,
        level: e.level, turn: s.turn, predecessor: s.owner } }
    case "blocked":
    case "finishing":
    case "defer":
      return s.phase === "requested" && bound ? { ...s, phase: "monitoring" } : s
    case "saved": {
      if (!bound || s.phase !== "requested" || e.bytes <= 0 || e.bytes > 12000 || !e.version) return s
      const exhausted = a.mode === "automatic" && !s.remaining
      return { ...s, phase: exhausted ? "monitoring" : "ready", automatic: s.automatic && !exhausted,
        attempt: { ...a, note: { version: e.version, bytes: e.bytes } } }
    }
    case "answered":
      if (s.answered || !s.turn) return s
      if (s.phase === "ready" && bound) return { ...s, answered: true }
      if (s.phase === "requested" || s.phase === "monitoring")
        return { ...s, answered: true, phase: "monitoring" }
      return s
    case "idle":
      if (!s.answered || !bound || !a.note || s.phase !== "ready" ||
          (a.mode === "automatic" && (!s.automatic || s.remaining <= 0))) return s
      return { ...s, phase: "clearing", attempt: { ...a, clearing: true } }
    case "read":
      return receiving && !a.read ? { ...s, attempt: { ...a, read: true } } : s
    case "inspect":
      return receiving && a.read && !a.inspected ? { ...s, attempt: { ...a, inspected: true } } : s
    case "accept":
      if (!receiving || !a.read || !a.inspected) return s
      return { ...s, phase: "monitoring", attempt: { ...a, timedOut: false, accepted: true } }
    default: return s
  }
}

// Reopening never dispatches a prompt or a clear. An unacknowledged
// successor can only receive verification tools in a new human-led turn.
export function review(chain: Chain, action: string) {
  const a = chain.attempt
  if (chain.phase === "retired") return "uncertain"
  if (a?.successor === chain.owner && !a.accepted) return "verify"
  if (a?.clearing && !a.successor && action !== "no-replacement") return "uncertain"
  return "monitor"
}

export function reopen(chain: Chain, action: string): Chain {
  const choice = review(chain, action)
  if (choice === "uncertain") throw Error("Uncertain replacement")
  const a = chain.attempt
  const attempt = choice === "verify" && a
    ? { ...a, read: false, inspected: undefined, timedOut: false }
    : a && !a.successor ? { ...a, clearing: false, note: undefined } : a
  return { ...chain, attempt, turn: "", answered: false,
    phase: choice === "verify" ? "continuing" : "monitoring" }
}
