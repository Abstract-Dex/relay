import type { EngineInterface, Register, ToolCallInput, ToolCallResult } from "claude-code"
import { matchesContext } from "./monitor.ts"
import { prepareSchema } from "./note.ts"
import { Relay, type Host } from "./relay.ts"
import { lastAction, type Snapshot } from "./recovery.ts"
import { report } from "./report.ts"
import { chains } from "./chains.ts"
import { settings, supportedBuilds, type Settings } from "./settings.ts"
import { review } from "./state.ts"
import { storage, uuid } from "./storage.ts"

const fixture = /^((?:\/private)?\/tmp\/relay-phase1\.[a-zA-Z0-9]{8})\/fixture(?:\/trial(\.[a-zA-Z0-9]{8}))?$/
const empty = { type: "object", properties: {}, additionalProperties: false }
const foregroundTools = new Set(["Skill", "Read", "Edit", "Bash",
  "mcp__relay__handoff_status", "mcp__relay__handoff_prepare",
  "mcp__relay__handoff_read", "mcp__relay__handoff_accept"])

function adapter($: EngineInterface, cwd: string, files: ReturnType<typeof storage>, command: string): Host {
  return {
    ...files,
    after: (ms, fn) => $.clock.after(ms, fn),
    async check(owner, idle, localCommand = false) {
      if (!await files.current()) return "state-changed"
      if (idle && ((await $.agent.limits()).isBackgroundEnabled || (await $.agent.list()).length))
        return "unexpected-activity"
      const info = await $.session.info()
      if (info.isHosted || info.isWorkspaceRemote) return "remote"
      if (await $.session.cwd() !== cwd) return "folder-changed"
      if (await $.session.id() !== owner) return "owner-changed"
      if (!idle && info.state?.status === "waiting" && info.state.waitingFor === "permission prompt")
        return "permission-wait"
      // Claude marks even an idle slash command busy while its handler runs.
      // This exception never applies to a clear or a continuation.
      if (localCommand && idle && info.state?.status === "busy" && !info.state.waitingFor) return "ok"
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
    async confirm(question, approve) {
      return await $.ui.ask(question, [approve === "Delete this inactive chain" ? "Keep files" : "Stay paused", approve]).catch(() => undefined) === approve
    },
    indicator(text) { $.ui.status(text) },
    notice(message) { $.ui.toast("Relay · " + message.replaceAll("/handoff", "/" + command)) },
  }
}

async function registerTools($: EngineInterface) {
  await $.tool.register({ name: "handoff_status", description: "Show Relay phase, context and allowance.",
    inputSchema: empty, isDeferred: false, isReadOnly: true })
  await $.tool.register({ name: "handoff_prepare", description: "After a reminder decide whether to hand off. Ready requires a full note, verified progress, no writers and no open questions. End the turn immediately on success.",
    inputSchema: prepareSchema, isDeferred: false })
  await $.tool.register({ name: "handoff_read", description: "Retrieve the note bound to this successor.",
    inputSchema: empty, isDeferred: false })
  await $.tool.register({ name: "handoff_accept", description: "Attest you independently verified the retrieved note, project, edits and next step before editing.",
    inputSchema: empty, isDeferred: false })
}

export const register: Register = (on, options) => {
  let run: Relay | undefined
  let host: Host
  let submitted = false
  let composer = false
  let activeTools = 0
  let opening = false
  let interrupted = false

  let config: Settings
  let directory: ReturnType<typeof chains>
  let files: ReturnType<typeof storage>
  let paused: Snapshot | undefined
  let cwd = ""
  let enabled = false
  let command = "handoff"
  let controlling = false
  let mainTurn: string | undefined
  // A timer's submission can start the main turn before the native receipt
  // returns, without echoing prompt.submit. Require both before requesting.
  type Manual = { sending: boolean, delivered: boolean, turn?: string }
  let manual: Manual | undefined
  async function bindManual(ticket: Manual) {
    if (ticket !== manual || !ticket.delivered || !ticket.turn || !run) return
    manual = undefined
    if (ticket.turn !== run.turn || run.answered || run.phase !== "monitoring")
      return run.stop("unbound-start")
    await run.manual()
  }

  async function confirmResume(saved: Snapshot, id: string) {
    const a = saved.attempt
    const last = lastAction(saved.events)
    const choice = review(saved, last)
    if (saved.owner !== id || choice === "uncertain") return
    const approve = choice === "verify" ? "Verify on my next prompt" : "Monitor my next prompt"
    host.notice("Review " + saved.phase + " (" + last + "). " + saved.remaining +
      " automatic handoffs left." + (a?.note ? " Note " + files.notePath(a.predecessor) : ""))
    if (!await host.confirm?.("After checking the session and stopping other writers, resume Relay on your next prompt?", approve) ||
        interrupted || !await files.current()) return
    const resumed = await Relay.resume(host, saved, id, files.restoreNote, config, controlling)
    if (interrupted || mainTurn) {
      resumed.stop("new-input")
      await resumed.flush()
      throw Error("Interrupted review")
    }
    return resumed
  }

  on("session.start", async ($, e, next) => {
    const folder = fixture.exec(e.cwd)
    if (!e.isInteractive || e.surface !== "terminal" || !folder) return next(e)
    const slot = await $.env.get("RELAY_CHAIN_ID")
    if (!slot) return next(e)
    if (opening || interrupted || !uuid.test(slot) || await $.env.get("RELAY_PRIVATE_CHAIN") !== slot) {
      $.ui.toast("Relay needs a verified private fixture. Automation disabled.")
      return next(e)
    }
    if (enabled && run?.phase !== "clearing") {
      run?.stop("unexpected-start")
      return next(e)
    }
    if (!enabled) opening = true
    const hosts = supportedBuilds.join(" or ")
    let problem = "Use Claude Code " + hosts + " with native terminal commands and tools."
    try {
      if (!supportedBuilds.includes((await $.session.version()).version)) throw Error("Unsupported build")
      const id = await $.session.id()
      if (!uuid.test(id)) throw Error("Unsupported session")
      problem = "Correct the Relay plugin settings and restart. Check counts and threshold order."
      config = settings(options)
      problem = "Check command conflicts and native tool support on Claude Code " + hosts + "."
      const spec = { description: "Transfer unfinished work or manage Relay",
        argumentHint: "[status|off|on|cancel|extend|new|retry|cleanup]", immediate: true, isTerminalOnly: true } as const
      if (command === "handoff") {
        try { await $.command.register({ name: "handoff", ...spec }) }
        catch {
          await $.command.register({ name: "relay-handoff", ...spec })
          command = "relay-handoff"
          $.ui.toast("Relay · /handoff unavailable. Use /relay-handoff status.")
        }
      } else await $.command.register({ name: "relay-handoff", ...spec })
      await registerTools($)
      if (!enabled) {
        problem = "Check private storage, the session ID and the last good checkpoint. No automatic retry."
        cwd = e.cwd
        directory = chains($, folder[1] + "/data" + (folder[2] ?? ""), slot, cwd)
        const item = await directory.select(id)
        files = item?.files ?? directory.base
        host = adapter($, cwd, files, command)
        const reviewing = await $.env.get("RELAY_REVIEW") === "1"
        if (item) {
          paused = item.saved
          if (reviewing) run = await confirmResume(paused, id)
          if (!run) host.notice(paused.owner !== id ? "Superseded. Current session " + paused.owner +
            ". Use /handoff new for a separate task." : "Paused. Inspect /handoff status before /handoff retry.")
          else paused = undefined
        } else {
          if (reviewing || id !== slot) throw Error("Missing chain")
          run = new Relay(host, id, cwd, await $.env.get("RELAY_CSV_CALIBRATION") === "1", config)
          await run.commit("armed")
        }
        if (interrupted || await $.session.id() !== id || await $.session.cwd() !== cwd) throw Error("Changed")
        enabled = true
        if (run?.expectsHumanContinuation) host.notice("Use your next prompt to read, verify and accept the handoff.")
      }
    } catch {
      run?.stop("unexpected-start")
      enabled = false
      run = undefined
      $.ui.toast("Relay disabled. " + problem)
    } finally { opening = false }
    return next(e)
  })

  on("command.run", { command: ["handoff", "relay-handoff"] }, async ($, e, next) => {
    if (!enabled || e.command !== command) return next(e)
    const reply = (text: string) => ({ text: text.replaceAll("/handoff", "/" + command), isTextDisplayOnly: true as const })
    if (e.origin.kind !== "composer") return reply("Type /handoff in this terminal.")
    const action = e.args.trim()
    if (controlling) return reply("A review is in progress. Dismiss it first.")
    controlling = true
    try {
      const id = await $.session.id()
      if (await $.session.cwd() !== cwd || id !== (run?.owner ?? (paused?.lineage.includes(id) ? id : "")))
        return reply("Session changed. Inspect the current owner.")
      if (action === "cancel") {
        if (!run || (!manual && run.phase === "monitoring")) return reply("No pending transition.")
        manual = undefined
        submitted = false
        run.stop("cancelled")
        await run.flush()
        return reply("Stopped. Check any work in progress before /handoff retry.")
      }
      await run?.flush()
      if (!await files.current()) return reply("Checkpoint changed. Stop other writers and reopen the current owner.")
      const superseded = paused && paused.owner !== id
      if (superseded && action !== "new") return reply("Superseded by " + paused!.owner + ". Use /handoff new for a separate task.")
      if (action === "status") {
        if (paused) return reply(report(paused, paused.events, undefined, config, undefined, true))
        return reply(run!.describe() + (manual ? "\nWaiting for manual preparation. Use /handoff cancel to stop." : ""))
      }
      if (action === "off" || action === "on" || action === "extend") {
        if (!run) {
          if (!paused) return reply("Unavailable. Reopen the retained session.")
          await Relay.configurePaused(host, paused, config, action)
          paused = (await directory.retained(files.chainId)).saved
          return reply(report(paused, paused.events, undefined, config, undefined, true))
        }
        if (action !== "off" && (manual || run.phase !== "monitoring" && run.phase !== "recovery"))
          return reply("Finish the current handoff first.")
        const changed = await run.control(action)
        return reply((changed ? "Updated. " : "Unchanged. ") + run.describe())
      }
      if (manual || submitted || composer || activeTools || mainTurn || await host.check(id, true, true) !== "ok" || mainTurn)
        return reply("Wait for idle and check ownership. Use /handoff cancel to stop a pending attempt.")
      if (action === "retry") {
        if (run && run.phase !== "recovery" && !run.expectsHumanContinuation)
          return reply("No stopped attempt. Check /handoff status.")
        const saved = (await directory.retained(files.chainId)).saved
        if (review(saved, lastAction(saved.events)) === "uncertain")
          return reply("Clear outcome uncertain. Inspect both sessions. No automatic retry.")
        interrupted = false
        opening = true
        const resumed = await confirmResume(saved, id)
        if (!resumed) return reply("Still paused. Review requires AskUserQuestion.")
        run = resumed
        paused = undefined
        composer = submitted = false
        return reply(run.expectsHumanContinuation ?
          "On your next prompt ask the agent to read, verify and accept the note before editing." :
          "Monitoring your next prompt. A new handoff needs fresh preparation.")
      }
      if (action === "new") {
        const source = superseded ? paused : run
        if (!source || source.phase !== "monitoring" || (source.turn && !source.answered))
          return reply("Resolve the current transition with /handoff retry first.")
        opening = true
        interrupted = false
        const old = run
        const calibrated = source.calibrated
        const fresh = await directory.separate(id, files, old && (() => old.control("retire")))
        files = fresh
        host = adapter($, cwd, files, command)
        run = new Relay(host, id, cwd, calibrated, config, files.chainId)
        await run.commit("armed")
        paused = undefined
        if (interrupted || mainTurn || await $.session.id() !== id) {
          run.stop("new-input")
          return reply("New chain paused. Inspect /handoff status before retrying.")
        }
        return reply("New chain. " + run.describe())
      }
      if (!run || run.phase !== "monitoring") return reply("Inspect /handoff status and use /handoff retry.")
      if (action === "cleanup") {
        const items = await directory.preview(files)
        if (!items.length) return reply("No confirmed inactive chains.")
        const item = items[0]!
        const summary = "Inactive chain " + item.id + " · " + item.notes + " notes and two checkpoints"
        if (!await host.confirm?.(summary + ". Permanently delete these files?", "Delete this inactive chain"))
          return reply("Kept. " + summary + ". Confirmation requires AskUserQuestion.")
        if (run.phase !== "monitoring" || mainTurn || await host.check(id, true, true) !== "ok" || mainTurn) return reply("Session changed. Cleanup stopped.")
        await item.remove()
        return reply("Removed " + summary + ". " + (items.length - 1) + " inactive chains left.")
      }
      if (action) return reply("Use /handoff [status|off|on|cancel|extend|new|retry|cleanup].")
      const ticket: Manual = { sending: false, delivered: false }
      manual = ticket
      const current = run
      const dropped = () => {
        if (manual === ticket && run === current) {
          manual = undefined
          current.stop("prompt-dropped")
        }
      }
      $.clock.after(config.timeoutMinutes * 60000, () => {
        if (manual === ticket && run === current) {
          manual = undefined
          current.stop("start-timeout")
        }
      })
      // A slash command itself can hold the busy state. Submit only after
      // the handler has returned and the same owner is verifiably idle.
      $.clock.after(100, async () => {
        if (manual !== ticket || run !== current) return
        try {
          if (await current.check(id, true) !== "ok" || mainTurn || composer || activeTools ||
              manual !== ticket || current.phase !== "monitoring") return dropped()
          ticket.sending = true
          const ok = await host.submit("Manual handoff requested. Follow the relay:prepare-handoff skill. Decide via handoff_prepare. " +
            "Only prepare verified unfinished work. If ready, end the turn immediately.", true)
          if (!ok) return dropped()
          ticket.delivered = true
          await bindManual(ticket)
        } catch { current.stop("prompt-dropped"); dropped() }
      })
      return reply("Manual preparation requested. Automatic allowance unchanged.")
    } catch {
      run?.stop("tool-or-storage-error")
      return reply("Stopped. Check ownership and private storage before retrying.")
    } finally {
      controlling = opening = false
    }
  })

  on("prompt.submit", async ($, e, next) => {
    if (opening) interrupted = true
    if (e.command?.name === command && e.origin.kind === "composer") return next(e)
    if (run) {
      // The host can deliver hidden task notifications inside a running turn.
      // Once a handoff is pending, even this delivery must invalidate it.
      if (run.phase === "monitoring" && run.turn && !run.answered && e.turnId === run.turn &&
          e.origin.kind === "task-notification" && e.isMeta && !e.wait && !e.command)
        return next(e)
      if (e.origin.kind === "plugin" && e.origin.name === "relay" && !e.origin.asUser) {
        if (manual?.sending && !manual.turn && run.phase === "monitoring" && !e.turnId && !submitted)
          return next(e)
        if (run.phase === "continuing" && !run.expectsHumanContinuation && !e.turnId && !submitted) {
          submitted = true
        }
        else if (run.phase !== "requested" || e.turnId !== run.turn)
          return { drop: "Relay stopped before delivery" }
      } else if (!manual && !composer && (!run.turn || run.answered) && (run.phase === "monitoring" || run.expectsHumanContinuation) && e.origin.kind === "composer" && !e.turnId) {
        composer = true
      } else {
        manual = undefined
        run.stop("new-input")
        await run.flush()
      }
    }
    return next(e)
  })
  function draft() {
    if (opening) interrupted = true
    if (manual) {
      manual = undefined
      run?.stop("cancelled")
    }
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
    manual = undefined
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
    if (e.agentId === undefined) mainTurn = e.turnId
    if (opening && e.agentId === undefined) interrupted = true
    if (run && e.agentId === undefined) {
      const ticket = manual
      if (ticket?.sending && !ticket.turn && !composer && !submitted && await $.session.id() === run.owner) {
        await run.startTurn(e.turnId, false).then(async () => {
          ticket.turn = e.turnId
          await bindManual(ticket)
        }).catch(() => run?.stop("start-error"))
      } else if ((!composer && !submitted) || await $.session.id() !== run.owner) run.stop("unbound-start")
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
          !manual && result.stopReason === "tool_use", epoch)
      } catch { run.stop("measurement-error") }
      if (run.phase === "recovery") await run.flush()
    }
    return result
  })

  on("tool.call", async ($, e, next) => {
    if (!run || run.phase === "recovery" || e.agentId !== undefined) return next(e)
    if (controlling && e.tool === "AskUserQuestion") return next(e)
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
    if (e.agentId === undefined && mainTurn === e.turnId) mainTurn = undefined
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
