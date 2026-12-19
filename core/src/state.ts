import type { Level } from "./monitor.ts"

type Phase = "monitoring" | "requested" | "ready" | "clearing" | "continuing" | "awaiting" | "recovery"
type Mode = "automatic" | "manual"
type Attempt = {
  id: number, predecessor: string, turn: string, mode: Mode, level: Level,
  clearing?: boolean, note?: { version: number, bytes: number }, successor?: string, charged?: boolean,
  read?: boolean, inspected?: boolean, accepted?: boolean
}
export type Chain = {
  owner: string, lineage: string[], turn: string, answered: boolean, phase: Phase,
  automatic: boolean, remaining: number, attempt?: Attempt
}

export function initial(owner: string): Chain {
  return { owner, lineage: [owner], turn: "", answered: false, phase: "monitoring",
    automatic: true, remaining: 3 }
}

type Event =
  | { type: "start", turn: string, continuation: boolean }
  | { type: "request", mode: Mode, level: Level }
  | { type: "saved", version: number, bytes: number }
  | { type: "replace", id: string }
  | { type: "defer" | "finishing" | "blocked" | "answered" | "idle" | "read" | "inspect" | "accept" | "stop" }

// No host effects. A rejected or repeated event never authorizes a dispatch.
export function transition(s: Chain, e: Event): Chain {
  const a = s.attempt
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
    case "stop": return { ...s, phase: "recovery" }
    case "start":
      if (!e.turn || (s.turn && !s.answered) || e.turn === s.turn ||
          (e.continuation ? s.phase !== "continuing" || a?.successor !== s.owner : s.phase !== "monitoring")) return s
      return { ...s, turn: e.turn, answered: false, phase: e.continuation ? "awaiting" : "monitoring" }
    case "request":
      if (!s.turn || s.answered || (e.mode === "automatic" && !s.automatic)) return s
      if (s.phase === "requested" && bound && a.level === "advisory" && e.level === "urgent")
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
      return { ...s, phase: "monitoring", attempt: { ...a, accepted: true } }
    default: return s
  }
}
