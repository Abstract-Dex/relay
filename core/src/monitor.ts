import { defaults } from "./settings.ts"

export type Reading = { tokens: number, window: number, model: string }
export type Level = "advisory" | "urgent"
export type Cycle = {
  step: number
  reading?: Reading
  baseline?: number
  fresh?: number
  suspended?: boolean
  advisory?: boolean
  urgent?: boolean
  finishing?: boolean
  blocked?: boolean
  deferredAt?: number
}

export function thresholds(window: number, calibration?: number, config = defaults) {
  const advisory = Math.min(Math.ceil(window * config.advisoryPercent / 100), config.advisoryTokens)
  return {
    advisory: calibration === undefined ? advisory : Math.min(advisory, calibration + 4500),
    urgent: Math.min(Math.ceil(window * config.urgentPercent / 100), config.urgentTokens),
  }
}

export function valid(r?: Reading): r is Reading {
  return !!r && Number.isSafeInteger(r.tokens) && r.tokens > 0 &&
    Number.isSafeInteger(r.window) && r.window >= r.tokens
}

// A compacted window can lose its live count without a compaction hook.
export function matchesContext(reading: Reading | undefined, context?: { tokens?: number, window: number }) {
  return valid(reading) && context?.tokens === reading.tokens && context.window === reading.window
}

export function measure(previous: Cycle, index: number, reading: Reading | undefined,
  successor: boolean, accepted: boolean, calibrated: boolean, active: boolean, config = defaults):
  { cycle: Cycle, level?: Level } {
  if (!Number.isSafeInteger(index) || index <= previous.step) return { cycle: previous }
  const cycle = { ...previous, step: index, reading: valid(reading) ? reading : undefined }
  if (!cycle.reading) return { cycle }
  const { tokens, window } = cycle.reading
  if (cycle.baseline === undefined) {
    cycle.baseline = tokens
    cycle.suspended = tokens >= thresholds(window, undefined, config).advisory
  }
  if (accepted && cycle.fresh === undefined) {
    cycle.fresh = tokens
    if (tokens >= thresholds(window, undefined, config).advisory) cycle.suspended = true
  }
  const start = successor ? cycle.fresh : cycle.baseline
  const limits = thresholds(window, calibrated ? start : undefined, config)
  const drop = Math.min(4500, Math.ceil(window / 100))
  if (tokens <= limits.advisory - drop) cycle.advisory = false
  if (tokens <= limits.urgent - drop) cycle.urgent = false
  if (!active || cycle.blocked || cycle.suspended || start === undefined || tokens <= start) return { cycle }
  if (cycle.deferredAt !== undefined && tokens >= cycle.deferredAt + 1000) {
    cycle.advisory = cycle.urgent = false
    cycle.deferredAt = undefined
  }
  if (tokens >= limits.urgent && !cycle.urgent) return { cycle, level: "urgent" }
  if (tokens >= limits.advisory && !cycle.advisory && !cycle.finishing) return { cycle, level: "advisory" }
  return { cycle }
}
