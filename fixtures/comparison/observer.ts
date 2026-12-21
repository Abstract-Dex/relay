import type { EngineInterface, ModelUsage, Register } from "claude-code"

// Operator-only test plugin, loaded in all arms. Never load in the Relay package.
let path = ""
let version = 0
let started = 0
let active = ""
let total = 0
let limit = ""
let queue = Promise.resolve()
const events: object[] = []
function record($: EngineInterface, kind: string, detail = {}) {
  events.push({ kind, ms: started ? Date.now() - started : 0, ...detail })
  const text = JSON.stringify(events)
  queue = queue.then(async () => {
    const saved = await $.fs.write(path, text, { ifVersion: version })
    if (!saved.isSet) throw Error("Observer conflict")
    version = saved.version
  })
  return queue
}
async function stop($: EngineInterface, reason: string) {
  if (limit) return
  limit = reason
  await record($, "limit", { reason })
  if (active) await $.turn.abort({ turnId: active }).catch(() => {})
}
async function usage($: EngineInterface, kind: string, u?: ModelUsage | null, detail = {}) {
  const counts = u && [u.input_tokens, u.output_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens]
  if (counts) total += counts.reduce((sum, n) => sum + n, 0)
  await record($, kind, { counts, ...detail })
  // Reserve room for the final in-flight request, including its output.
  if (total >= 1700000) await stop($, "tokens")
}

export const register: Register = on => {
  on("session.start", async ($, e, next) => {
    const root = /^(\/private\/tmp\/relay-phase1\.[A-Za-z0-9]{8})\/fixture$/.exec(e.cwd)?.[1]
    if (!root || !e.isInteractive || e.surface !== "terminal") return next(e)
    if (!path) {
      if (await $.env.get("RELAY_EVAL_ID") !== await $.session.id()) return next(e)
      const dir = root + "/data"
      const stat = await $.fs.stat(dir, { resolve: true })
      if (stat.isLink || stat.realPath !== dir || stat.kind !== "dir") return next(e)
      path = dir + "/usage.json"
    }
    await record($, "session", { window: (await $.session.usage()).context.window })
    return next(e)
  })
  on("turn.start", async ($, e, next) => {
    if (path && e.agentId === undefined) {
      active = e.turnId
      if (!started) {
        started = Date.now()
        $.clock.after(300000, () => stop($, "time"))
      }
      await record($, "start")
      if (limit) await $.turn.abort({ turnId: active })
    }
    return next(e)
  })
  on("turn.step", async function* ($, e, next) {
    const r = yield* next(e)
    if (path && e.agentId === undefined)
      await usage($, "step", r.usage, { model: r.usage?.model, window: (await $.session.usage()).context.window })
    return r
  })
  on("session.compact", async ($, e, next) => {
    if (!path || e.agentId !== undefined) return next(e)
    await record($, "compact-start", { trigger: e.trigger, at: (await $.session.usage()).context.tokens })
    const r = await next(e)
    if (r.skip === undefined)
      await usage($, "compact", r.usage, { trigger: e.trigger, before: r.tokensBefore, after: r.tokensAfter })
    else await record($, "compact-skip", { trigger: e.trigger })
    return r
  })
  on("tool.call", { tool: "Edit" }, async ($, e, next) => {
    const result = await next(e)
    if (path && e.agentId === undefined && !result.isError && result.deny === undefined)
      await record($, "edit")
    return result
  })
  on("turn.complete", async ($, e, next) => {
    if (path && e.agentId === undefined) {
      active = ""
      await record($, "end", { reason: e.reason })
    }
    return next(e)
  })
  on("session.state", async ($, e, next) => {
    if (path && e.status === "waiting" && e.waitingFor === "permission prompt")
      await record($, "permission")
    if (path && e.status === "idle" && started) await record($, "idle")
    return next(e)
  })
}
