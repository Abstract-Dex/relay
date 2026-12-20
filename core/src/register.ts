import type { EngineInterface, Register, ToolCallInput, ToolCallResult } from "claude-code"
import { matchesContext } from "./monitor.ts"
import { prepareSchema } from "./note.ts"
import { Relay, type Host } from "./relay.ts"
import { recoverRecord } from "./recovery.ts"
import { review } from "./state.ts"
import { storage, uuid } from "./storage.ts"

const fixture = /^(\/private\/tmp\/relay-phase1\.[a-zA-Z0-9]{8})\/fixture(?:\/trial(\.[a-zA-Z0-9]{8}))?$/
const empty = { type: "object", properties: {}, additionalProperties: false }
const foregroundTools = new Set(["Skill", "Read", "Edit", "Bash",
  "mcp__relay__handoff_status", "mcp__relay__handoff_prepare",
  "mcp__relay__handoff_read", "mcp__relay__handoff_accept"])

function adapter($: EngineInterface, cwd: string, files: ReturnType<typeof storage>): Host {
  return {
    ...files,
    after: (ms, fn) => $.clock.after(ms, fn),
    async check(owner, idle) {
      if (!await files.current()) return "state-changed"
      if (idle && ((await $.agent.limits()).isBackgroundEnabled || (await $.agent.list()).length))
        return "unexpected-activity"
      const info = await $.session.info()
      if (info.isHosted || info.isWorkspaceRemote) return "remote"
      if (await $.session.cwd() !== cwd) return "folder-changed"
      if (await $.session.id() !== owner) return "owner-changed"
      if (!idle && info.state?.status === "waiting" && info.state.waitingFor === "permission prompt")
        return "permission-wait"
      if (info.state?.status !== (idle ? "idle" : "busy") || info.state.waitingFor)
        return "unexpected-activity"
      return "ok"
    },
    async clear(old) {
      const result = await $.session.load({ messages: [] }).catch(() => undefined)
      const id = await $.session.id()
      if (result?.id === id && uuid.test(id)) return id
      if (id === old && result?.skip !== undefined) return
      throw Error("Uncertain clear")
    },
    async submit(text, wait) {
      const result = await $.prompt.submit({ text, wait })
      return result.drop === undefined && result.origin?.kind === "plugin" &&
        result.origin.name === "relay" && !result.origin.asUser
    },
    notice(message) { $.ui.toast("Relay · " + message) },
  }
}

export const register: Register = on => {
  let run: Relay | undefined
  let host: Host
  let submitted = false
  let composer = false
  let activeTools = 0
  let opening = false
  let interrupted = false

  on("session.start", async ($, e, next) => {
    const folder = fixture.exec(e.cwd)
    if (!e.isInteractive || e.surface !== "terminal" || !folder) return next(e)
    const id = await $.session.id()
    if (!run) {
      const chainId = await $.env.get("RELAY_CHAIN_ID")
      if (!chainId || !uuid.test(chainId) || !uuid.test(id)) return next(e)
      if (opening || interrupted || await $.env.get("RELAY_PRIVATE_CHAIN") !== chainId) {
        $.ui.toast("Relay needs a verified private fixture. Automation disabled.")
        return next(e)
      }
      opening = true
      const files = storage($, folder[1] + "/data" + (folder[2] ?? ""), chainId)
      host = adapter($, e.cwd, files)
      try {
        const reviewing = await $.env.get("RELAY_REVIEW") === "1"
        const records = await files.open()
        if (records) {
          const saved = recoverRecord(records, chainId, e.cwd)
          const a = saved.attempt
          const location = a?.note ? " Predecessor " + a.predecessor + ". Note " +
            files.directory + "/notes/" + a.predecessor + ".md." : ""
          const last = saved.events.at(-1)!
          const choice = review(saved, last.action)
          if (saved.owner !== id || choice === "uncertain" || !reviewing) {
            const why = saved.owner !== id ? "Another session owns this chain." :
              choice === "uncertain" ? "Clear outcome uncertain. Inspect both sessions." :
              "Inspect this session and explicitly reopen for review."
            host.notice("Paused at " + saved.phase + " (" + last.action + "). " + why + location)
            return next(e)
          }
          const approve = choice === "verify" ? "Verify on my next prompt" : "Monitor my next prompt"
          host.notice("Review " + saved.phase + " (" + last.action + "). " + saved.remaining + " automatic handoffs left." + location)
          const answer = await $.ui.ask("After checking the session and stopping other writers, resume Relay on your next prompt?",
            ["Stay paused", approve]).catch(() => {
              host.notice("Review dismissed or unavailable. Stay paused. Review requires AskUserQuestion.")
              return undefined
            })
          if (answer !== approve || interrupted) return next(e)
          run = await Relay.resume(host, saved, id, files.restoreNote)
        } else {
          if (reviewing || id !== chainId) throw Error("Missing chain")
          run = new Relay(host, id, e.cwd, await $.env.get("RELAY_CSV_CALIBRATION") === "1")
          await run.commit("armed")
        }
        if (interrupted || await $.session.id() !== id || await $.session.cwd() !== e.cwd)
          throw Error("Startup changed")
      } catch {
        run = undefined
        host.notice("Paused. Inspect the private chain and last good record. No automatic retry.")
        return next(e)
      } finally { opening = false }
    } else if (run.phase !== "clearing") {
      run.stop("unexpected-start")
      return next(e)
    }
    await $.tool.register({ name: "handoff_status", description: "Show Relay phase, context and allowance.",
      inputSchema: empty, isDeferred: false, isReadOnly: true })
    await $.tool.register({ name: "handoff_prepare", description: "After a reminder decide whether to hand off. Ready requires a full note, verified progress, no writers and no open questions. End the turn immediately on success.",
      inputSchema: prepareSchema, isDeferred: false })
    await $.tool.register({ name: "handoff_read", description: "Retrieve the note bound to this successor.",
      inputSchema: empty, isDeferred: false })
    await $.tool.register({ name: "handoff_accept", description: "Attest you independently verified the retrieved note, project, edits and next step before editing.",
      inputSchema: empty, isDeferred: false })
    host.notice(run.expectsHumanContinuation ? "Use your next prompt to read, verify and accept the handoff." : "Synthetic exercise armed")
    return next(e)
  })

  on("prompt.submit", async ($, e, next) => {
    if (opening) interrupted = true
    if (run) {
      // The host can deliver hidden task notifications inside a running turn.
      // Once a handoff is pending, even this delivery must invalidate it.
      if (run.phase === "monitoring" && run.turn && !run.answered && e.turnId === run.turn &&
          e.origin.kind === "task-notification" && e.isMeta && !e.wait && !e.command)
        return next(e)
      if (e.origin.kind === "plugin" && e.origin.name === "relay" && !e.origin.asUser) {
        if (run.phase === "continuing" && !run.expectsHumanContinuation && !e.turnId && !submitted) {
          submitted = true
        }
        else if (run.phase !== "requested" || e.turnId !== run.turn)
          return { drop: "Relay stopped before delivery" }
      } else if (!composer && (!run.turn || run.answered) && (run.phase === "monitoring" || run.expectsHumanContinuation) && e.origin.kind === "composer" && !e.turnId) {
        composer = true
      } else {
        run.stop("new-input")
        await run.flush()
      }
    }
    return next(e)
  })
  function draft() {
    if (opening) interrupted = true
    if (run && (composer || (run.turn && !run.answered) || (run.phase !== "monitoring" && !run.expectsHumanContinuation))) run.stop("draft")
  }
  on("prompt.edit", ($, e, next) => {
    draft()
    return next(e)
  })
  on("prompt.change", ($, e, next) => {
    if (e.origin.kind !== "clear") draft()
    return next(e)
  })
  on("session.stop", async ($, e, next) => {
    if (opening) interrupted = true
    run?.stop("interrupted")
    await run?.flush()
    return next(e)
  })
  on("session.end", async ($, e, next) => {
    if (opening) interrupted = true
    if (run && !(e.reason === "clear" && run.phase === "clearing")) {
      if (run.phase !== "monitoring" || (run.turn && !run.answered)) run.stop("session-ended")
      await run.flush()
    }
    return next(e)
  })
  // On 2.1.353 /compact can return without a session.compact event.
  // Invalidate measurements even if the command printed a refusal. Never
  // inspect its arguments or output. Cover a nested manual event just once.
  let manualCommand = false
  on("command.run", { command: "compact" }, async ($, e, next) => {
    if (opening) interrupted = true
    if (!run) return next(e)
    manualCommand = true
    run.beginCompaction()
    try {
      return await next(e)
    } finally {
      manualCommand = false
      await run.endCompaction(true).catch(() => run?.stop("compaction"))
    }
  })
  on("session.compact", async ($, e, next) => {
    if (e.agentId !== undefined || e.trigger === "precompute") return next(e)
    if (opening) interrupted = true
    if (!run || (manualCommand && e.trigger === "manual")) return next(e)
    run.beginCompaction()
    try {
      const result = await next(e)
      await run.endCompaction(result.skip === undefined).catch(() => run?.stop("compaction"))
      return result
    } catch (error) {
      run.stop("compaction")
      throw error
    }
  })
  on("session.load", ($, e, next) => {
    if (opening) interrupted = true
    if (run && next.origin.plugin !== "relay") run.stop("external-switch")
    if (next.origin.plugin === "relay" && run?.phase !== "clearing") return { skip: "Relay stopped" }
    return next(e)
  })
  on("turn.start", async ($, e, next) => {
    if (opening && e.agentId === undefined) interrupted = true
    if (run && e.agentId === undefined) {
      if ((!composer && !submitted) || await $.session.id() !== run.owner) run.stop("unbound-start")
      else await run.startTurn(e.turnId, submitted).catch(() => run?.stop("start-error"))
      composer = submitted = false
    }
    return next(e)
  })
  on("turn.step", async function* ($, e, next) {
    const epoch = run?.measurementEpoch
    const result = yield* next(e)
    const usage = result.usage
    if (run && e.agentId === undefined && e.turnId === run.turn) {
      try {
        if (!usage || ![usage.input_tokens, usage.cache_read_input_tokens, usage.cache_creation_input_tokens]
            .every(n => Number.isSafeInteger(n) && n >= 0)) {
          await run.sample(e.turnId, e.index, undefined, false, epoch)
          return result
        }
        const { context } = await $.session.usage()
        const tokens = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
        await run.sample(e.turnId, e.index, { tokens, window: context.window, model: usage.model },
          result.stopReason === "tool_use", epoch)
      } catch { run.stop("measurement-error") }
      if (run.phase === "recovery") await run.flush()
    }
    return result
  })

  on("tool.call", async ($, e, next) => {
    if (!run || run.phase === "recovery" || e.agentId !== undefined) return next(e)
    if (!foregroundTools.has(e.tool)) run.stop("unknown-activity")
    if (run.awaitingVerification && e.tool === "Edit") {
      run.stop("edit-before-acceptance")
      return { deny: "Verify and acknowledge before editing. Relay stopped." }
    }
    if ((run.phase === "ready" && e.tool !== "mcp__relay__handoff_prepare") || run.preparing || run.phase === "clearing")
      run.stop("later-work")
    const inspection = run.inspectionAttempt
    activeTools++
    try {
      const result = await next(e)
      if (result.deny === undefined && !result.isError) {
        if (e.tool === "Edit") run.edits++
        if (e.tool === "Read") run.inspectedProject(inspection)
      }
      return result
    } finally { activeTools-- }
  })
  async function tool(e: ToolCallInput): Promise<ToolCallResult> {
    if (!run || e.agentId !== undefined || !run.turn || run.answered || run.phase === "recovery")
      return { deny: "Relay requires the active main turn" }
    const { owner, turn, attempt } = run
    try {
      if (await run.check(owner, false) !== "ok" || owner !== run.owner || turn !== run.turn ||
          (e.tool !== "mcp__relay__handoff_status" && attempt !== run.attempt) || run.answered) throw Error("Unbound")
      switch (e.tool) {
        case "mcp__relay__handoff_status":
          return { result: run.status() }
        case "mcp__relay__handoff_prepare":
          if (activeTools > 1) return { deny: "Finish concurrent work first" }
          return { result: await run.prepare(e.decision, e.note) }
        case "mcp__relay__handoff_read": return { result: await run.retrieve() }
        case "mcp__relay__handoff_accept":
          if (activeTools > 1) return { deny: "Finish verification first" }
          return { result: await run.accept() }
        default: return { deny: "Unknown Relay tool" }
      }
    } catch {
      run.stop("tool-or-storage-error")
      return { deny: "Relay stopped. Check the session and private storage." }
    }
  }
  on("tool.run", { tool: "mcp__relay__handoff_status" }, ($, e) => tool(e))
  on("tool.run", { tool: "mcp__relay__handoff_prepare" }, ($, e) => tool(e))
  on("tool.run", { tool: "mcp__relay__handoff_read" }, ($, e) => tool(e))
  on("tool.run", { tool: "mcp__relay__handoff_accept" }, ($, e) => tool(e))

  on("turn.complete", async ($, e, next) => {
    if (run && e.agentId === undefined && run.turn === e.turnId && !run.answered) {
      run.quiet = activeTools === 0
      await run.complete(e.turnId, e.reason === "answer" && !e.isAborted)
        .catch(() => run?.stop("completion-error"))
    }
    return next(e)
  })
  on("session.state", async ($, e, next) => {
    if (run && e.status === "busy") await run.busy().catch(() => run?.stop("reminder-error"))
    if (run && e.status === "idle") {
      if (run.phase === "ready" && run.answered) {
        const context = await $.session.usage().then(u => u.context).catch(() => undefined)
        if (!matchesContext(run.reading, context)) run.stop("measurement-error")
      }
      await run.idle().catch(() => run?.stop("transition-error"))
    }
    if (run?.phase === "recovery") await run.flush()
    return next(e)
  })
}
