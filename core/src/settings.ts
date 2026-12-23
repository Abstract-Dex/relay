import type { PluginOptions } from "claude-code"

// Staging checks the manifest against this exact set of tested builds.
export const supportedBuilds: readonly string[] = ["2.1.353", "2.1.357"]

export const defaults = {
  automatic: true, advisoryPercent: 60, advisoryTokens: 200000,
  urgentPercent: 80, urgentTokens: 250000, allowance: 3,
  timeoutMinutes: 5, indicator: false,
}

export type Settings = typeof defaults

export function settings(options: PluginOptions): Settings {
  const values = { ...defaults, ...options }
  for (const [key, value] of Object.entries(values)) {
    const expected = defaults[key as keyof Settings]
    if (typeof value !== typeof expected || (typeof value === "number" &&
        (!Number.isSafeInteger(value) || value <= 0))) throw Error("Invalid Relay option")
  }
  if (values.advisoryPercent > values.urgentPercent || values.urgentPercent > 100 ||
      values.advisoryTokens > values.urgentTokens || values.timeoutMinutes * 60000 > 2147483647)
    throw Error("Invalid Relay limits")
  return values
}
