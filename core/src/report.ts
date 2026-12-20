import { lastAction, type Entry } from "./recovery.ts"
import type { Chain } from "./state.ts"
import { thresholds, type Reading } from "./monitor.ts"
import type { Settings } from "./settings.ts"

export function metrics(events: readonly Entry[]) {
  const results = []
  for (const e of events) {
    if (e.action !== "accepted") continue
    const same = (event: Entry) => event.attempt === e.attempt
    const saved = events.find(x => same(x) && x.action === "saved")
    const previous = events.find(x => same(x) && x.action === "clear-intent")?.reading?.tokens
    const fresh = events.find(x => same(x) && x.action === "fresh")?.reading?.tokens
    const reduction = previous && fresh ? Math.round(1000 * (previous - fresh) / previous) / 10 : undefined
    results.push({ previous, fresh, reduction, bytes: saved?.bytes, mode: e.mode,
      ms: saved && saved.ms <= e.ms ? e.ms - saved.ms : undefined })
  }
  return results
}

export function report(chain: Chain, events: readonly Entry[], reading: Reading | undefined,
    config: Settings, calibration?: number, paused = false) {
  const limits = reading && thresholds(reading.window, calibration, config)
  const context = reading ? reading.tokens + " of " + reading.window + " tokens (" +
    (100 * reading.tokens / reading.window).toFixed(1) + "%)" : "unavailable"
  const boundary = limits ? limits.advisory + " / " + limits.urgent + " tokens" :
    config.advisoryPercent + "% or " + config.advisoryTokens + " / " +
    config.urgentPercent + "% or " + config.urgentTokens
  const a = chain.attempt
  const blocker = paused || chain.phase === "recovery" ?
    "Paused (" + lastAction(events) +
      "). Inspect the session before /handoff retry." :
    a?.timedOut ? "Acknowledgment overdue. Check progress before /handoff retry." :
    chain.phase === "continuing" || chain.phase === "awaiting" ? "Awaiting verification and acceptance." :
    !chain.remaining ? "No automatic handoffs left. Use /handoff extend or /handoff." :
    !chain.automatic ? "Automatic requests disabled. Use /handoff on." : ""
  const lines = [
    "Relay · Session " + chain.lineage.length + " · " + chain.phase +
      " · Automatic " + (chain.automatic ? "on" : "off") + " · " + chain.remaining + " remaining",
    "Context " + context + " · Advisory / urgent " + boundary,
    blocker,
  ]
  for (const [i, m] of metrics(events).entries()) {
    lines.push("Handoff " + (i + 1) + " · " + m.mode + " · " +
      (m.previous ?? "unavailable") + " → " + (m.fresh ?? "unavailable") +
      " · Reduction " + (m.reduction === undefined ? "unavailable" : m.reduction + "%") +
      " · " + (m.bytes ?? "unknown") + " bytes · " + (m.ms === undefined ? "unknown time" : m.ms + " ms"))
  }
  return lines.filter(Boolean).join("\n")
}
